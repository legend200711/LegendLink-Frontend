/**
 * Push notifications through the Legends Hangout push Worker (`workers/push`), so calls and messages reach closed apps.
 * Does nothing until VITE_PUSH_API_URL is set and the Worker answers; the app works the same without it.
 */
import { auth } from './firebase';
import { deviceNotifyState, setPushWorking } from '../lib/deviceNotify';

const API = (import.meta.env.VITE_PUSH_API_URL ?? '').replace(/\/+$/, '');
const SAVED_KEY = 'legendshangout.push.saved';
const RENEW_MS = 3 * 86_400_000;

export interface PushPrefs {
  messages: boolean;
  username: string;
  blocked: string[];
  mentions: string[];
  muted: Record<string, number>;
}

async function request(method: string, path: string, body: unknown): Promise<void> {
  const user = auth.currentUser;
  if (!API || !user) return;
  const res = await fetch(`${API}${path}`, {
    method, body: JSON.stringify(body), keepalive: JSON.stringify(body).length < 60_000,
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) throw new Error(`Notifications answered ${res.status}`);
}

async function subscription(): Promise<{ reg: ServiceWorkerRegistration; sub: PushSubscription | null } | null> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? { reg, sub: await reg.pushManager.getSubscription() } : null;
}

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

let work: Promise<void> = Promise.resolve();
/** One change at a time, so turning off never races with turning on. */
const inTurn = (fn: () => Promise<void>) => { work = work.then(fn, fn).catch(() => { setPushWorking(false); }); return work; };

/** Registers this device, or keeps its choices up to date. Unregisters it when notifications are off. */
export function syncPush(prefs: PushPrefs): Promise<void> {
  return inTurn(async () => {
    if (!API || !auth.currentUser) return;
    if (deviceNotifyState() !== 'on') { await forget(); return; }
    await navigator.serviceWorker.ready;
    const found = await subscription();
    if (!found) return;
    const res = await fetch(`${API}/key`);
    if (!res.ok) throw new Error('Notifications aren’t available.');
    const { key } = await res.json() as { key: string };
    const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    let { sub } = found;
    if (sub && !sameKey(sub.options.applicationServerKey, raw)) { await sub.unsubscribe(); sub = null; }
    sub ??= await found.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    const mark = JSON.stringify([auth.currentUser?.uid, sub.endpoint, prefs]);
    const saved = JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as { mark: string; at: number } | null;
    if (saved?.mark !== mark || Date.now() - saved.at > RENEW_MS) {
      await request('POST', '/device', { subscription: sub.toJSON(), prefs });
      localStorage.setItem(SAVED_KEY, JSON.stringify({ mark, at: Date.now() }));
    }
    setPushWorking(true);
  });
}

async function forget(): Promise<void> {
  setPushWorking(false);
  try { localStorage.removeItem(SAVED_KEY); } catch { /* storage unavailable */ }
  const sub = (await subscription())?.sub;
  if (!sub) return;
  const { endpoint } = sub;
  // Ends delivery to this device even if the Worker can't be reached.
  await sub.unsubscribe();
  await Promise.race([request('DELETE', '/device', { endpoint }).catch(() => {}), new Promise(r => setTimeout(r, 2000))]);
}

/** Before signing out: the next person on this device must not get my notifications. */
export const stopPush = () => (API ? inTurn(forget) : Promise.resolve());

export function pushCall(id: string): void {
  request('POST', '/notify', { type: 'call', id }).catch(() => { /* the call still rings in an open app */ });
}

/** `callId`: this message replaces that call's ringing notification. */
export function pushMessage(conversationId: string, id: string, callId?: string): void {
  request('POST', '/notify', { type: 'message', conversationId, id, callId }).catch(() => { /* they see it when they open the app */ });
}
