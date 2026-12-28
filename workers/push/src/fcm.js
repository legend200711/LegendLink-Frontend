/** Firebase Cloud Messaging (HTTP v1), which wakes the Android app. */
import { fromB64url, toB64url } from './webpush.js';

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
let access = { token: '', account: '', expires: 0 };

async function accessToken(raw) {
  if (access.account === raw && Date.now() < access.expires) return access.token;
  const { client_email: email, private_key: pem } = JSON.parse(raw);
  const part = v => toB64url(new TextEncoder().encode(JSON.stringify(v)));
  const now = Math.floor(Date.now() / 1000);
  const body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  const key = await crypto.subtle.importKey('pkcs8', fromB64url(pem.replace(/-----[^-]+-----|\s/g, '')), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const signed = `${body}.${toB64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(body)))}`;
  const res = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signed }) });
  if (!res.ok) throw new Error(`Google refused the Android notification key (${res.status}).`);
  const { access_token: token, expires_in: seconds } = await res.json();
  access = { token, account: raw, expires: Date.now() + (seconds - 120) * 1000 };
  return token;
}

/** Sends data only, so the app itself decides how to ring. Returns the HTTP status: 404 means the app was removed. */
export async function pushAndroid(device, payload, { account, ttl }) {
  if (!account) throw new Error('FCM_SERVICE_ACCOUNT is not set.');
  const data = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)]));
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${JSON.parse(account).project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await accessToken(account)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token: device, data, android: { priority: 'HIGH', ttl: `${ttl}s` } } }),
  });
  await res.body?.cancel();
  return res.status;
}
