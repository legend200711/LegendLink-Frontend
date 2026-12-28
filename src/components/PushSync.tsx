import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../state/store';
import { useDeviceNotify } from '../lib/deviceNotify';
import { androidState, onAndroid } from '../lib/androidApp';

/** Keeps this device registered for notifications, with my current mutes and choices. */
export function PushSync() {
  const { state, mode } = useStore();
  const device = useDeviceNotify();
  const [token, setToken] = useState(() => androidState()?.token);
  useEffect(() => { const read = () => setToken(androidState()?.token); read(); return onAndroid(read); }, []);
  const ready = mode === 'live' && state.sync.conversations === 'ready';
  const prefs = useMemo(() => {
    const chats = Object.entries(state.prefs);
    return JSON.stringify({
      messages: state.settings.notifications.messages,
      username: state.me.username,
      blocked: [...state.blockedIds].sort(),
      mentions: chats.filter(([, p]) => p.notify === 'mentions').map(([id]) => id).sort(),
      muted: Object.fromEntries(chats.filter(([, p]) => p.muteUntil === -1 || (p.muteUntil ?? 0) > Date.now()).map(([id, p]) => [id, p.muteUntil!] as const).sort(([a], [b]) => a.localeCompare(b))),
    });
  }, [state.prefs, state.settings.notifications.messages, state.me.username, state.blockedIds]);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => { import('../services/push').then(p => p.syncPush(JSON.parse(prefs))).catch(() => {}); }, 1200);
    return () => clearTimeout(t);
  }, [ready, device, prefs, token]);
  return null;
}
