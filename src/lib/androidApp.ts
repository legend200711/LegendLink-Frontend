/**
 * The installed Android app (android/): the same web app inside a small native one, which rings like a phone, shows the
 * full-screen call page and keeps calls going in the background. Everywhere else `inAndroidApp` is false.
 */
interface NativePort { postMessage: (message: string) => void; onmessage: ((e: { data: string }) => void) | null }

export interface AndroidState { notify: 'on' | 'ask'; fullScreen: boolean; overLock: boolean; token: string | null }

const port = typeof window === 'undefined' ? undefined : (window as Window & { LegendsAndroid?: NativePort }).LegendsAndroid;
export const inAndroidApp = !!port;

type Heard = { type: string } & Record<string, unknown>;
const listeners = new Set<(m: Heard) => void>();
/** Unknown until the app answers, a moment after starting. */
let state: AndroidState | null = null;

export const androidState = () => state;
export const tellAndroid = (type: string, data: Record<string, unknown> = {}) => port?.postMessage(JSON.stringify({ type, ...data }));

export function onAndroid(listen: (m: Heard) => void): () => void {
  listeners.add(listen);
  return () => { listeners.delete(listen); };
}

if (port) {
  port.onmessage = e => {
    const m = JSON.parse(e.data) as Heard;
    if (m.type === 'state') state = { notify: m.notify === 'on' ? 'on' : 'ask', fullScreen: m.fullScreen === true, overLock: m.overLock === true, token: (m.token as string | null) ?? null };
    if (m.type === 'token' && state) state = { ...state, token: m.token as string };
    // The call page may not be minimised over the lock screen: that would show the chats.
    document.documentElement.classList.toggle('over-lock', !!state?.overLock);
    listeners.forEach(l => l(m));
  };
  tellAndroid('hello');
}
