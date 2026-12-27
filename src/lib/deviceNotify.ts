/**
 * Notifications shown by the phone or computer itself, for calls and messages that arrive while the app is running
 * behind something else. A closed app is reached by push instead (services/push.ts, public/sw.js).
 *
 * Android only allows notifications through the service worker, so that is always tried first.
 */
import { useEffect, useState } from 'react';

export type DeviceNotify = 'on' | 'off' | 'ask' | 'blocked' | 'unsupported';

const OFF_KEY = 'legendshangout.deviceNotify.off';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());
const supported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
const turnedOff = () => { try { return localStorage.getItem(OFF_KEY) === '1'; } catch { return false; } };

export function deviceNotifyState(): DeviceNotify {
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (turnedOff()) return 'off';
  return Notification.permission === 'granted' ? 'on' : 'ask';
}

/** Must run from a tap, or browsers ignore the request. */
export async function turnOnDeviceNotify(): Promise<DeviceNotify> {
  if (!supported()) return 'unsupported';
  try { localStorage.removeItem(OFF_KEY); } catch { /* storage unavailable */ }
  if (Notification.permission === 'default') await Notification.requestPermission();
  emit();
  return deviceNotifyState();
}

export function turnOffDeviceNotify(): void {
  try { localStorage.setItem(OFF_KEY, '1'); } catch { /* storage unavailable */ }
  emit();
}

export function useDeviceNotify(): DeviceNotify {
  const [value, setValue] = useState(deviceNotifyState);
  useEffect(() => {
    const check = () => setValue(deviceNotifyState());
    listeners.add(check);
    document.addEventListener('visibilitychange', check); // the permission may have changed in the phone's settings
    return () => { listeners.delete(check); document.removeEventListener('visibilitychange', check); };
  }, []);
  return value;
}

let pushWorking = false;
/** Whether calls and messages reach this device while the app is closed. */
export function setPushWorking(on: boolean): void {
  if (on !== pushWorking) { pushWorking = on; emit(); }
}

export function usePushWorking(): boolean {
  const [value, setValue] = useState(pushWorking);
  useEffect(() => {
    const check = () => setValue(pushWorking);
    check();
    listeners.add(check);
    return () => { listeners.delete(check); };
  }, []);
  return value;
}

/** Takes away the notifications for something that is now on screen. */
export function clearFromDevice(tag: string): void {
  if (!supported()) return;
  navigator.serviceWorker.getRegistration().then(reg => reg?.getNotifications({ tag })).then(list => list?.forEach(n => n.close())).catch(() => {});
}

export interface DeviceAlert {
  title: string;
  body: string;
  /** A newer alert with the same tag replaces the older one. */
  tag: string;
  route?: string;
  /** Stays on screen and buzzes like a phone call. */
  ringing?: boolean;
}

/** Shows the alert, and returns a function that takes it away again. */
export function showOnDevice({ title, body, tag, route, ringing }: DeviceAlert): () => void {
  let gone = false;
  if (deviceNotifyState() !== 'on') return () => {};
  const shown = navigator.serviceWorker.getRegistration().then(async reg => {
    if (!reg || gone) return;
    // A push may have shown the same thing already: update it without another buzz.
    const again = (await reg.getNotifications({ tag })).some(n => n.body === body);
    if (gone) return;
    const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
      body, tag, renotify: !again, icon: './icons/icon-192.png', data: { route },
      requireInteraction: ringing, vibrate: ringing ? [500, 250, 500, 250, 500, 250, 500] : [200, 100, 200],
    };
    await reg.showNotification(title, options);
  }).catch(() => { /* the in-app alert is still there */ });
  return () => {
    gone = true;
    shown.then(() => clearFromDevice(tag));
  };
}

/** Opens the right page when a notification is tapped. */
export function onNotificationTap(open: (route: string) => void): () => void {
  if (!('serviceWorker' in navigator)) return () => {};
  const listen = (e: MessageEvent) => { if (e.data?.type === 'open-route' && typeof e.data.route === 'string') open(e.data.route); };
  navigator.serviceWorker.addEventListener('message', listen);
  return () => navigator.serviceWorker.removeEventListener('message', listen);
}
