/**
 * Legends Hangout media Worker — Cloudflare R2 storage for photos, video and audio.
 *
 *   POST /upload?folder=media|moments|avatars&name=<file name>
 *        Authorization: Bearer <Firebase ID token>   Content-Type: <file MIME type>   body: file bytes
 *        → 201 { url, key, kind }
 *   GET  /m/<key>   → the file (Range requests supported, for video seeking)
 *
 * Mirrors IBM Bob's storage.rules: only signed-in Legends Hangout users can upload, only into their own
 * folder, only the allowed media types and sizes. Keys contain a random UUID, so a file URL works
 * like a Firebase Storage download URL: anyone holding the link can view the file.
 */

const MB = 1024 * 1024;

const TYPES = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  audio: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/aac'],
};

// Video is capped at 100 MB: that is the largest request body a Worker accepts on the Free plan.
const MAX_BYTES = { image: 20 * MB, video: 100 * MB, audio: 50 * MB };

const FOLDERS = {
  media: ['image', 'video', 'audio'],
  moments: ['image', 'video', 'audio'],
  avatars: ['image'],
};

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request.headers.get('Origin'), env);

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (url.pathname === '/upload') {
        if (request.method !== 'POST') throw new HttpError(405, 'Use POST to upload.');
        return json(await upload(request, url, env), 201, cors);
      }
      if (url.pathname.startsWith('/m/')) {
        if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
        return await serve(request, url, env);
      }
      if (url.pathname === '/') return new Response('Legends Hangout media service', { headers: { 'Content-Type': 'text/plain' } });
      throw new HttpError(404, 'Not found.');
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      return json({ error: status === 500 ? 'Upload service error. Try again.' : err.message }, status, cors);
    }
  },
};

// ─── Upload ───────────────────────────────────────────────────────────────────

async function upload(request, url, env) {
  const uid = await verifyFirebaseToken(bearer(request), env.FIREBASE_PROJECT_ID);

  const folder = url.searchParams.get('folder') ?? '';
  if (!FOLDERS[folder]) throw new HttpError(400, 'Unknown upload folder.');

  const type = (request.headers.get('Content-Type') ?? '').split(';')[0].trim().toLowerCase();
  const kind = Object.keys(TYPES).find(k => TYPES[k].includes(type));
  if (!kind || !FOLDERS[folder].includes(kind)) {
    throw new HttpError(415, folder === 'avatars' ? 'Avatars must be JPEG, PNG, WebP or GIF images.' : `${type || 'This file type'} is not supported.`);
  }

  const size = Number(request.headers.get('Content-Length'));
  if (!Number.isFinite(size) || size <= 0) throw new HttpError(411, 'Upload is missing its size.');
  if (size > MAX_BYTES[kind]) throw new HttpError(413, `File exceeds the ${MAX_BYTES[kind] / MB} MB limit for ${kind}.`);

  const name = sanitizeName(url.searchParams.get('name') ?? '') || kind;
  const key = `${folder}/${uid}/${Date.now()}-${crypto.randomUUID()}-${name}`;

  await env.MEDIA.put(key, request.body, {
    httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' },
    customMetadata: { uploadedBy: uid },
  });

  return { url: `${url.origin}/m/${key.split('/').map(encodeURIComponent).join('/')}`, key, kind };
}

function sanitizeName(raw) {
  return raw.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '').slice(-80);
}

// ─── Serve ────────────────────────────────────────────────────────────────────

async function serve(request, url, env) {
  let key;
  try {
    key = decodeURIComponent(url.pathname.slice(3));
  } catch {
    throw new HttpError(400, 'Bad file path.');
  }
  const object = await env.MEDIA.get(key, { range: request.headers, onlyIf: request.headers });
  if (object === null) throw new HttpError(404, 'File not found.');

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('ETag', object.httpEtag);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Access-Control-Allow-Origin', '*');

  if (!('body' in object) || !object.body) return new Response(null, { status: 304, headers });

  let status = 200;
  if (object.range && request.headers.has('Range')) {
    const { offset, length, suffix } = object.range;
    const start = suffix !== undefined ? object.size - suffix : (offset ?? 0);
    const end = suffix !== undefined ? object.size - 1 : (length !== undefined ? start + length - 1 : object.size - 1);
    headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`);
    headers.set('Content-Length', String(end - start + 1));
    status = 206;
  } else {
    headers.set('Content-Length', String(object.size));
  }
  return new Response(request.method === 'HEAD' ? null : object.body, { status, headers });
}

// ─── Firebase ID token verification ───────────────────────────────────────────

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

function bearer(request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '');
  if (!match) throw new HttpError(401, 'Sign in to upload media.');
  return match[1].trim();
}

function b64urlBytes(part) {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0));
}

function b64urlJson(part) {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(part)));
}

/** Verifies a Firebase Auth ID token for `projectId` and returns the user's uid. */
export async function verifyFirebaseToken(token, projectId, keys) {
  const invalid = new HttpError(401, 'Your session has expired. Sign in again.');
  const parts = token.split('.');
  if (parts.length !== 3 || !projectId) throw invalid;

  let header, payload;
  try {
    header = b64urlJson(parts[0]);
    payload = b64urlJson(parts[1]);
  } catch {
    throw invalid;
  }
  if (header.alg !== 'RS256' || !header.kid) throw invalid;

  const jwk = (keys ?? (await googleKeys())).find(k => k.kid === header.kid);
  if (!jwk) throw invalid;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5', key, b64urlBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) throw invalid;

  const now = Math.floor(Date.now() / 1000);
  const skew = 300;
  if (payload.aud !== projectId) throw invalid;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw invalid;
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw invalid;
  if (typeof payload.exp !== 'number' || payload.exp <= now) throw invalid;
  if (typeof payload.iat !== 'number' || payload.iat > now + skew) throw invalid;
  if (typeof payload.auth_time === 'number' && payload.auth_time > now + skew) throw invalid;
  return payload.sub;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
