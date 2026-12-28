/**
 * Legends Hangout push Worker: wakes phones for calls and messages when the app is closed.
 *
 *   GET    /key      → { key }   the public key browsers subscribe with
 *   POST   /device   { subscription, prefs }   register this device for me
 *   POST   /device   { fcm, prefs }            the same for the Android app
 *   DELETE /device   { endpoint }              forget it (`fcm:<token>` for the Android app)
 *   POST   /notify   { type: 'call', id } | { type: 'call-over', id } | { type: 'message', id, conversationId, callId? }
 *
 * Every request but /key carries the person's Firebase ID token. /notify never trusts the app for what to announce:
 * it reads the call or message from Firestore WITH THE SENDER'S OWN TOKEN, so firestore.rules decide what they may
 * reach, and it only announces something they sent moments ago, once. It holds no admin access to Firebase.
 * The optional FCM_SERVICE_ACCOUNT secret may only send notifications to the Android app (see docs/ANDROID_APP.md).
 *
 * Stored per person: device addresses, their notification choices, and the ids of recent alerts. No messages.
 */
import { newSigningKey, push } from './webpush.js';
import { pushAndroid } from './fcm.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
const MAX_DEVICES = 10;
const CALL_TTL = 45;
const FRESH_MS = 2 * 60_000;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createApp({ verify = verifyFirebaseToken, firestore = 'https://firestore.googleapis.com/v1' } = {}) {
  return {
    async fetch(request, env, ctx) {
      const { pathname } = new URL(request.url);
      const cors = corsHeaders(request.headers.get('Origin'), env);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      try {
        const route = `${request.method} ${pathname}`;
        if (route === 'GET /') return new Response('Legends Hangout notifications are running.', { headers: { 'Content-Type': 'text/plain' } });
        if (route === 'GET /key') return json({ key: (await signingKey(env)).publicKey }, 200, cors);
        if (!['POST /device', 'DELETE /device', 'POST /notify'].includes(route)) throw new HttpError(404, 'Not found.');

        const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '')?.[1]?.trim();
        if (!token) throw new HttpError(401, 'Sign in first.');
        const uid = await verify(token, env.FIREBASE_PROJECT_ID);
        const body = await readBody(request);

        if (body.fcm && route === 'POST /device' && !env.FCM_SERVICE_ACCOUNT) throw new HttpError(503, 'The Android app isn’t set up yet.');
        if (route === 'POST /device') await inbox(env, uid, 'add', cleanDevice(body));
        else if (route === 'DELETE /device') await inbox(env, uid, 'remove', { endpoint: String(body.endpoint ?? '') });
        else {
          const read = path => readDoc(`${firestore}/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`, token);
          const { to, alert } = await prepare(body, uid, read);
          const signing = await signingKey(env);
          ctx.waitUntil(Promise.allSettled(to.map(person => inbox(env, person, 'deliver', { alert, signing }))));
        }
        return json({ ok: true }, 200, cors);
      } catch (err) {
        const status = err instanceof HttpError ? err.status : 500;
        if (status === 500) console.error(err);
        return json({ error: status === 500 ? 'Notification service error.' : err.message }, status, cors);
      }
    },
  };
}

export default createApp();

// ─── What to announce ─────────────────────────────────────────────────────────

const ID = /^[A-Za-z0-9_-]{1,200}$/;

/** Reads what was sent, as the sender, and works out who to tell and what to say. */
export async function prepare(body, uid, read) {
  if (!ID.test(body.id ?? '')) throw new HttpError(400, 'Bad request.');
  const refuse = new HttpError(403, 'Nothing to announce.');
  const fresh = at => Math.abs(Date.now() - Date.parse(at)) < FRESH_MS;

  if (body.type === 'call') {
    const [call, me] = await Promise.all([read(`calls/${body.id}`), read(`users/${uid}`)]);
    if (call?.callerId !== uid || call.status !== 'ringing' || !fresh(call.createdAt)) throw refuse;
    return {
      to: [call.calleeId],
      alert: {
        id: `call:${body.id}`, kind: 'call', from: uid, ttl: CALL_TTL, title: me?.displayName || 'Legends Hangout',
        body: call.kind === 'video' ? 'Incoming video call' : 'Incoming voice call', tag: `call:${body.id}`, route: '/calls',
      },
    };
  }

  if (body.type === 'call-over') {
    const call = await read(`calls/${body.id}`);
    if (![call?.callerId, call?.calleeId].includes(uid) || call.status === 'ringing' || !fresh(call.endedAt ?? call.answeredAt)) throw refuse;
    return { to: [call.calleeId], alert: { id: `over:${body.id}:${call.status}`, kind: 'over', from: uid, ttl: CALL_TTL, closes: `call:${body.id}` } };
  }

  if (body.type !== 'message' || !ID.test(body.conversationId ?? '')) throw new HttpError(400, 'Bad request.');
  const chat = `conversations/${body.conversationId}`;
  const [message, conversation, me] = await Promise.all([read(`${chat}/messages/${body.id}`), read(chat), read(`users/${uid}`)]);
  if (message?.senderId !== uid || message.deletedAt || !fresh(message.createdAt) || !conversation?.participantIds?.includes(uid)) throw refuse;
  const name = me?.displayName || 'New message';
  return {
    to: conversation.participantIds.filter(id => id !== uid).slice(0, 50),
    alert: {
      id: `message:${body.id}`, kind: 'message', from: uid, conversationId: body.conversationId, ttl: 86_400,
      title: conversation.kind === 'group' ? `${name} in ${conversation.name}` : name,
      body: preview(message), text: String(message.text ?? '').slice(0, 1000), tag: `/messages/${body.conversationId}`, route: `/messages/${body.conversationId}`,
      ...(ID.test(body.callId ?? '') ? { closes: `call:${body.callId}` } : {}),
    },
  };
}

/** Same wording as messagePreview() in the app. */
export function preview(m) {
  const text = String(m.text ?? '').slice(0, 300);
  if (m.sticker) return `${text} Sticker`.trim();
  if (m.announcement) return `📣 ${text}`;
  if (m.voice) return '🎤 Voice message';
  if (text) return text;
  if (m.mediaKind === 'image') return /\.gif$/i.test(m.mediaName ?? '') ? 'GIF' : '📷 Photo';
  if (m.mediaKind === 'video') return '🎥 Video';
  if (m.mediaKind === 'audio') return '🎵 Audio';
  return 'New message';
}

/** Whether a device wants this alert. Mirrors alertMessage() in the app. */
export function wants(prefs, alert, now = Date.now()) {
  if (prefs.blocked.includes(alert.from)) return false;
  if (alert.kind === 'over') return false;
  if (alert.kind === 'call') return true;
  if (!prefs.messages) return false;
  const until = prefs.muted[alert.conversationId];
  if (until === -1 || until > now) return false;
  if (prefs.mentions.includes(alert.conversationId)) {
    const words = alert.text.toLowerCase().match(/@[a-z0-9_.]+/g) ?? [];
    return words.some(w => [`@${prefs.username}`, '@everyone'].includes(w.replace(/\.+$/, '')));
  }
  return true;
}

/** Only the Android app can be told quietly that a call is over: browsers must show something for every push. */
function reaches(device, alert) {
  return device.subscription.fcm ? !!alert.closes || wants(device.prefs, alert) : alert.kind !== 'over' && wants(device.prefs, alert);
}

// ─── Devices ──────────────────────────────────────────────────────────────────

export function cleanDevice({ subscription, fcm, prefs = {} }) {
  const bad = new HttpError(400, 'This device can’t get notifications.');
  if (fcm !== undefined) {
    if (typeof fcm !== 'string' || !/^[\w:-]{50,600}$/.test(fcm)) throw bad;
    return { subscription: { endpoint: `fcm:${fcm}`, fcm }, prefs: cleanPrefs(prefs) };
  }
  let url;
  try { url = new URL(subscription.endpoint); } catch { throw bad; }
  const { p256dh, auth } = subscription.keys ?? {};
  // Only real push services: the Worker must not be usable to send requests anywhere else.
  if (url.protocol !== 'https:' || url.port || !PUSH_HOSTS.some(h => h.test(url.hostname)) || url.href.length > 2000) throw bad;
  if (!/^[\w-]{80,100}$/.test(p256dh ?? '') || !/^[\w-]{16,40}$/.test(auth ?? '')) throw bad;
  return { subscription: { endpoint: url.href, keys: { p256dh, auth } }, prefs: cleanPrefs(prefs) };
}

function cleanPrefs(prefs) {
  const ids = v => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.length <= 200).slice(0, 500) : []);
  return {
    messages: prefs.messages !== false, blocked: ids(prefs.blocked), mentions: ids(prefs.mentions),
    username: String(prefs.username ?? '').toLowerCase().slice(0, 60),
    muted: Object.fromEntries(Object.entries(prefs.muted ?? {}).filter(([k, v]) => k.length <= 200 && Number.isFinite(v)).slice(0, 500)),
  };
}

function inbox(env, name, action, data) {
  return env.INBOX.get(env.INBOX.idFromName(name)).fetch(`https://inbox/${action}`, { method: 'POST', body: JSON.stringify(data) });
}

let keyCache = null;
async function signingKey(env) {
  // ':' never appears in a Firebase uid, so this can't collide with a person.
  keyCache ??= await (await inbox(env, ':signing-key', 'key', {})).json();
  return keyCache;
}

/** One per person, so changes to their devices never overwrite each other. */
export class Inbox {
  constructor(state, env) { this.state = state; this.env = env; }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    const data = await request.json();
    if (action === 'key') return Response.json(await this.state.blockConcurrencyWhile(() => this.key()));
    if (action === 'add') await this.state.storage.transaction(tx => this.add(tx, data));
    if (action === 'remove') await this.state.storage.transaction(tx => this.forget(tx, [data.endpoint]));
    if (action === 'deliver') await this.deliver(data);
    return Response.json({ ok: true });
  }

  async key() {
    let key = await this.state.storage.get('signing');
    if (!key) { key = await newSigningKey(); await this.state.storage.put('signing', key); }
    return key;
  }

  async add(tx, device) {
    const others = ((await tx.get('devices')) ?? []).filter(d => d.subscription.endpoint !== device.subscription.endpoint);
    await tx.put('devices', [device, ...others].slice(0, MAX_DEVICES));
  }

  async forget(tx, endpoints) {
    const devices = (await tx.get('devices')) ?? [];
    const left = devices.filter(d => !endpoints.includes(d.subscription.endpoint));
    if (left.length !== devices.length) await tx.put('devices', left);
  }

  async deliver({ alert, signing }) {
    const isNew = await this.state.storage.transaction(async tx => {
      const recent = (await tx.get('recent')) ?? [];
      if (recent.includes(alert.id)) return false;
      await tx.put('recent', [alert.id, ...recent].slice(0, 100));
      return true;
    });
    if (!isNew) return;
    const devices = ((await this.state.storage.get('devices')) ?? []).filter(d => reaches(d, alert));
    const { title = '', body, tag, route, closes, kind } = alert;
    const payload = { title: title.slice(0, 120), body, tag, route, closes, ringing: kind === 'call' };
    const results = await Promise.allSettled(devices.map(d => (d.subscription.fcm
      ? pushAndroid(d.subscription.fcm, wants(d.prefs, alert) ? payload : { closes }, { account: this.env.FCM_SERVICE_ACCOUNT, ttl: alert.ttl })
      : push(d.subscription, payload, { signing, contact: this.env.CONTACT, ttl: alert.ttl }))));
    const gone = devices.filter((_, i) => [404, 410].includes(results[i].value)).map(d => d.subscription.endpoint);
    if (gone.length) await this.state.storage.transaction(tx => this.forget(tx, gone));
    results.forEach(r => { if (r.status === 'rejected' || (r.value >= 400 && ![404, 410].includes(r.value))) console.warn('Push refused:', r.value ?? r.reason?.message); });
  }
}

// ─── Firestore, as the sender ─────────────────────────────────────────────────

async function readDoc(url, token) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if ([400, 401, 403, 404].includes(res.status)) return null;
  if (!res.ok) throw new Error(`Firestore answered ${res.status}`);
  return Object.fromEntries(Object.entries((await res.json()).fields ?? {}).map(([k, v]) => [k, value(v)]));
}

function value(v) {
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(value);
  if ('mapValue' in v || 'nullValue' in v) return null; // not needed here
  return Object.values(v)[0];
}

// ─── Firebase ID token verification (same checks as workers/media) ────────────

let jwksCache = { keys: null, expires: 0 };

async function googleKeys() {
  if (jwksCache.keys && Date.now() < jwksCache.expires) return jwksCache.keys;
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error(`Could not load Firebase signing keys (${res.status}).`);
  const { keys } = await res.json();
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('Cache-Control') ?? '')?.[1] ?? 3600);
  jwksCache = { keys, expires: Date.now() + maxAge * 1000 };
  return keys;
}

const b64urlBytes = part => Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const b64urlJson = part => JSON.parse(new TextDecoder().decode(b64urlBytes(part)));

export async function verifyFirebaseToken(token, projectId, keys) {
  const invalid = new HttpError(401, 'Your session has expired. Sign in again.');
  const parts = token.split('.');
  if (parts.length !== 3 || !projectId) throw invalid;
  let header, payload, sig;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); sig = b64urlBytes(parts[2]); } catch { throw invalid; }
  if (header.alg !== 'RS256' || !header.kid) throw invalid;
  const jwk = (keys ?? (await googleKeys())).find(k => k.kid === header.kid);
  if (!jwk) throw invalid;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, sig, new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) throw invalid;
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) throw invalid;
  if (typeof payload.sub !== 'string' || !ID.test(payload.sub) || payload.sub.length > 128) throw invalid;
  if (typeof payload.exp !== 'number' || payload.exp <= now || typeof payload.iat !== 'number' || payload.iat > now + 300) throw invalid;
  return payload.sub;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function readBody(request) {
  const raw = await request.text();
  if (raw.length > 100_000) throw new HttpError(413, 'Request is too large.');
  try { const body = JSON.parse(raw); if (body && typeof body === 'object') return body; } catch { /* below */ }
  throw new HttpError(400, 'Bad request.');
}

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim());
  if (!origin || !allowed.includes(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin',
  };
}

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
}
