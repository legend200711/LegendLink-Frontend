/**
 * Legends Hangout Messages Service
 * Handles all message operations in Firestore.
 *
 * Data layout:
 *   conversations/{conversationId}/messages/{messageId}  → Message
 *   conversations/{conversationId}/typingIndicators/{uid} → TypingIndicator
 *   conversations/{conversationId}/readReceipts/{uid}     → ReadReceipt
 */
import {
  collection,
  doc,
  updateDoc,
  setDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  Timestamp,
  arrayUnion,
  arrayRemove,
  getDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import type { Message, NewMessage, MessageReaction, ReadReceipt, TypingIndicator } from '../types';

function requireAuth(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in.');
  return user.uid;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const millis = (v: unknown): number | undefined => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : undefined);

/** Read message data with `serverTimestamps: 'estimate'`, so a message still being saved keeps its place. */
export function docToMessage(id: string, data: DocumentData): Message {
  const createdAt = millis(data.createdAt) ?? 0;

  return {
    id,
    conversationId: data.conversationId as string,
    senderId: data.senderId as string,
    text: data.text as string | undefined,
    mediaUrl: data.mediaUrl as string | undefined,
    mediaKind: data.mediaKind as Message['mediaKind'],
    replyToId: data.replyToId as string | undefined,
    createdAt,
    status: (data.status as Message['status']) ?? 'sent',
    reactions: (data.reactions as Record<string, string[]>) ?? {},
    editedAt: millis(data.editedAt),
    deletedAt: millis(data.deletedAt),
    forwarded: data.forwarded === true || undefined,
    sticker: typeof data.sticker === 'string' ? data.sticker : undefined,
    voice: data.voice === true || undefined,
    durationMs: typeof data.durationMs === 'number' ? data.durationMs : undefined,
    peaks: Array.isArray(data.peaks) ? data.peaks as number[] : undefined,
    mediaName: typeof data.mediaName === 'string' ? data.mediaName : undefined,
    announcement: data.announcement === true || undefined,
  };
}

/** Conversation-list preview for a message. */
function previewOf(m: NewMessage): string {
  if (m.sticker) return `${m.text ?? ''} Sticker`.trim();
  if (m.announcement) return `📣 ${m.text ?? ''}`.slice(0, 100);
  if (m.text) return m.text.slice(0, 100);
  if (m.mediaKind === 'image') return /\.gif$/i.test(m.mediaName ?? '') ? 'GIF' : '📷 Photo';
  if (m.mediaKind === 'video') return '🎥 Video';
  return m.voice ? '🎤 Voice message' : '🎵 Audio';
}

// ─── Verify membership ────────────────────────────────────────────────────────

async function assertMember(conversationId: string, uid: string): Promise<void> {
  const snap = await getDoc(doc(db, 'conversations', conversationId));
  if (!snap.exists()) throw new Error('Conversation not found.');
  const ids = snap.data()?.participantIds as string[] ?? [];
  if (!ids.includes(uid)) throw new Error('Not a member of this conversation.');
}

// ─── Send message ─────────────────────────────────────────────────────────────

export async function sendMessage(message: NewMessage): Promise<Message> {
  const uid = requireAuth();
  if (message.senderId !== uid) throw new Error('senderId must match authenticated user.');

  await assertMember(message.conversationId, uid);

  const payload = {
    conversationId: message.conversationId,
    senderId: uid,
    ...(message.text !== undefined && { text: message.text }),
    ...(message.mediaUrl !== undefined && { mediaUrl: message.mediaUrl }),
    ...(message.mediaKind !== undefined && { mediaKind: message.mediaKind }),
    ...(message.replyToId !== undefined && { replyToId: message.replyToId }),
    ...(message.forwarded && { forwarded: true }),
    ...(message.sticker && { sticker: message.sticker }),
    ...(message.voice && { voice: true }),
    ...(message.durationMs !== undefined && { durationMs: message.durationMs }),
    ...(message.peaks?.length && { peaks: message.peaks }),
    ...(message.mediaName && { mediaName: message.mediaName.slice(0, 200) }),
    ...(message.announcement && { announcement: true }),
    reactions: {},
    status: 'sent',
    createdAt: serverTimestamp(),
  };

  const messages = collection(db, 'conversations', message.conversationId, 'messages');
  const ref = message.clientId ? doc(messages, message.clientId) : doc(messages);
  await setDoc(ref, payload);

  // Update the conversation preview and updatedAt.
  await updateDoc(doc(db, 'conversations', message.conversationId), {
    preview: previewOf(message),
    updatedAt: serverTimestamp(),
  });

  return {
    id: ref.id,
    ...message,
    createdAt: Date.now(),
    status: 'sent',
    reactions: {},
  };
}

// ─── Real-time messages listener ──────────────────────────────────────────────

export function onMessagesChanged(
  conversationId: string,
  callback: (messages: Message[]) => void,
): () => void {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc'),
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => {
      const m = docToMessage(d.id, d.data({ serverTimestamps: 'estimate' }));
      // Not acknowledged by the server yet (e.g. offline): show the clock, not a tick.
      return d.metadata.hasPendingWrites && m.senderId === auth.currentUser?.uid && d.data().createdAt === null ? { ...m, status: 'sending' as const } : m;
    }));
  });
}

// ─── Reactions ────────────────────────────────────────────────────────────────

export async function addReaction(reaction: MessageReaction): Promise<void> {
  const uid = requireAuth();
  if (reaction.uid !== uid) throw new Error('uid must match authenticated user.');
  await assertMember(reaction.conversationId, uid);

  const msgRef = doc(
    db, 'conversations', reaction.conversationId, 'messages', reaction.messageId,
  );
  await updateDoc(msgRef, {
    [`reactions.${reaction.emoji}`]: arrayUnion(uid),
  });
}

export async function removeReaction(reaction: MessageReaction): Promise<void> {
  const uid = requireAuth();
  if (reaction.uid !== uid) throw new Error('uid must match authenticated user.');
  await assertMember(reaction.conversationId, uid);

  const msgRef = doc(
    db, 'conversations', reaction.conversationId, 'messages', reaction.messageId,
  );
  await updateDoc(msgRef, {
    [`reactions.${reaction.emoji}`]: arrayRemove(uid),
  });
}

// ─── Read receipts ────────────────────────────────────────────────────────────

export async function markAsRead(conversationId: string, messageId: string): Promise<void> {
  const uid = requireAuth();
  const receipt: ReadReceipt = {
    conversationId,
    uid,
    lastReadMessageId: messageId,
    readAt: Date.now(),
  };
  await setDoc(
    doc(db, 'conversations', conversationId, 'readReceipts', uid),
    receipt,
    { merge: true },
  );
}

// ─── Typing indicators ────────────────────────────────────────────────────────

const _typingTimeouts = new Map<string, ReturnType<typeof setTimeout>>();

export async function setTyping(conversationId: string, isTyping: boolean): Promise<void> {
  const uid = requireAuth();
  const key = `${uid}:${conversationId}`;
  const existing = _typingTimeouts.get(key);
  if (existing) clearTimeout(existing);

  await setDoc(
    doc(db, 'conversations', conversationId, 'typingIndicators', uid),
    { uid, conversationId, isTyping, updatedAt: serverTimestamp() },
    { merge: true },
  );

  // Auto-clear typing indicator after 5 seconds.
  if (isTyping) {
    const t = setTimeout(() => { setTyping(conversationId, false).catch(() => {}); }, 5000);
    _typingTimeouts.set(key, t);
  } else {
    _typingTimeouts.delete(key);
  }
}

export function onTypingChanged(
  conversationId: string,
  callback: (typers: string[]) => void,
): () => void {
  const uid = requireAuth();
  let expiry: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = onSnapshot(
    collection(db, 'conversations', conversationId, 'typingIndicators'),
    (snap) => {
      clearTimeout(expiry);
      const typers = snap.docs
        .map(d => d.data({ serverTimestamps: 'estimate' }) as TypingIndicator)
        // Skip indicators left behind by a closed tab (the minute allows for clock differences).
        .filter(t => t.isTyping && t.uid !== uid && Date.now() - (millis(t.updatedAt) ?? 0) < 60_000)
        .map(t => t.uid);
      callback(typers);
      // Senders refresh the indicator every 3 seconds while typing.
      if (typers.length) expiry = setTimeout(() => callback([]), 8000);
    },
    () => {},
  );
  return () => { clearTimeout(expiry); unsubscribe(); };
}

// ─── Batch mark delivered ─────────────────────────────────────────────────────

/**
 * When a conversation is opened, mark undelivered incoming messages as delivered.
 * Called from the UI when the chat panel mounts.
 */
export async function markMessagesDelivered(
  conversationId: string,
  messages: Message[],
): Promise<void> {
  const uid = requireAuth();
  const batch = writeBatch(db);
  let count = 0;
  for (const m of messages) {
    if (m.senderId !== uid && m.status === 'sent') {
      batch.update(
        doc(db, 'conversations', conversationId, 'messages', m.id),
        { status: 'delivered' },
      );
      count++;
      if (count >= 400) break; // Firestore batch limit is 500; leave headroom.
    }
  }
  if (count > 0) await batch.commit();
}
