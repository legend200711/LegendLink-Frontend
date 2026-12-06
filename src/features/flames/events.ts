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

/**
 * Flame Points for media: the store announces each media message that was saved (never for
 * failed uploads or unsent drafts), with the file so its fingerprint can be checked.
 */
export interface MediaSentEvent {
  from: string;
  conversationId: string;
  messageId: string;
  kind: 'image' | 'video' | 'audio';
  file: Blob;
  source: 'live' | 'demo';
}

type MediaListener = (e: MediaSentEvent) => void;
const mediaListeners = new Set<MediaListener>();

export function onMediaSent(fn: MediaListener): () => void {
  mediaListeners.add(fn);
  return () => { mediaListeners.delete(fn); };
}

export function emitMediaSent(e: MediaSentEvent): void {
  mediaListeners.forEach(fn => { try { fn(e); } catch { /* never break messaging */ } });
}
