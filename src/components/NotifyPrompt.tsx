import { useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useStore } from '../state/store';
import { turnOnDeviceNotify, useDeviceNotify } from '../lib/deviceNotify';
import { useToast } from './feedback';

const LATER_KEY = 'legendshangout.notifyPrompt.later';
const WEEK = 7 * 86_400_000;

/** Asks once a week, on the chat list, until notifications are turned on or refused. */
export function NotifyPrompt() {
  const { mode } = useStore();
  const toast = useToast();
  const status = useDeviceNotify();
  const [later, setLater] = useState(() => { try { return Date.now() - Number(localStorage.getItem(LATER_KEY) ?? 0) < WEEK; } catch { return false; } });
  if (mode !== 'live' || status !== 'ask' || later) return null;

  const notNow = () => {
    setLater(true);
    try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch { /* storage unavailable */ }
  };
  const turnOn = async () => {
    const result = await turnOnDeviceNotify();
    if (result === 'on') toast('Notifications are on.');
    else if (result === 'blocked') toast('Notifications are blocked. You can allow them in your phone’s settings.', 'info');
    else notNow();
  };
  return (
    <div className="notify-prompt" role="region" aria-label="Turn on notifications">
      <BellRing size={20} aria-hidden="true" />
      <span><b>Don’t miss a call</b><small>Get a notification for calls and messages while you’re using other apps.</small></span>
      <button type="button" className="btn btn-primary btn-sm" onClick={turnOn}>Turn on</button>
      <button type="button" className="icon-btn" onClick={notNow} aria-label="Not now"><X size={16} /></button>
    </div>
  );
}
