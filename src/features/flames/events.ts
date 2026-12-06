/**
 * Tiny bridge from the chat store to Flame Streaks: the store announces each direct message
 * that was saved, and the Flames provider records it (live: Firestore transaction validated by
 * the rules; demo: local simulation). Kept dependency-free so the store doesn't load the feature.
 */
export interface DirectMessageEvent {
  from: string;
  to: string;
  messageId: string;
  source: 'live' | 'demo';
}

type Listener = (e: DirectMessageEvent) => void;
const listeners = new Set<Listener>();

export function onDirectMessage(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function emitDirectMessage(e: DirectMessageEvent): void {
  listeners.forEach(fn => { try { fn(e); } catch { /* a listener must never break messaging */ } });
}
