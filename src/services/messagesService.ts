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
  addDoc,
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
import type { Message, MessageReaction, ReadReceipt, TypingIndicator } from '../types';

function requireAuth(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in.');
  return user.uid;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function docToMessage(id: string, data: DocumentData): Message {
  const createdAt = data.createdAt instanceof Timestamp
    ? data.createdAt.toMillis()
    : typeof data.createdAt === 'number'
      ? data.createdAt
      : 0;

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
  };
}

// ─── Verify membership ────────────────────────────────────────────────────────

async function assertMember(conversationId: string, uid: string): Promise<void> {
  const snap = await getDoc(doc(db, 'conversations', conversationId));
  if (!snap.exists()) throw new Error('Conversation not found.');
  const ids = snap.data()?.participantIds as string[] ?? [];
  if (!ids.includes(uid)) throw new Error('Not a member of this conversation.');
}

// ─── Send message ─────────────────────────────────────────────────────────────

export async function sendMessage(
  message: Omit<Message, 'id' | 'createdAt' | 'status'>,
): Promise<Message> {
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
    reactions: {},
    status: 'sent',
    createdAt: serverTimestamp(),
  };

  const ref = await addDoc(
    collection(db, 'conversations', message.conversationId, 'messages'),
    payload,
  );

  // Update the conversation preview and updatedAt.
  await updateDoc(doc(db, 'conversations', message.conversationId), {
    preview: message.text
      ? message.text.slice(0, 100)
      : message.mediaKind === 'image'
        ? '📷 Photo'
        : message.mediaKind === 'video'
          ? '🎥 Video'
          : '🎵 Audio',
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
    callback(snap.docs.map(d => docToMessage(d.id, d.data())));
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
  return onSnapshot(
    collection(db, 'conversations', conversationId, 'typingIndicators'),
    (snap) => {
      const typers = snap.docs
        .map(d => d.data() as TypingIndicator)
        .filter(t => t.isTyping && t.uid !== uid)
        .map(t => t.uid);
      callback(typers);
    },
  );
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
