/**
 * Legends Hangout Conversations Service
 * Manages direct-message conversation documents in Firestore.
 *
 * Data layout:
 *   conversations/{conversationId}  → Conversation
 *     participantIds: [uid, uid]  (always sorted, makes DM IDs deterministic)
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  serverTimestamp,
  Timestamp,
  type DocumentData,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import type { Conversation } from '../types';

function requireAuth(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in.');
  return user.uid;
}

// ─── Deterministic DM conversation ID ────────────────────────────────────────

function dmConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

// ─── Get or create a DM conversation ─────────────────────────────────────────

export async function getOrCreateConversation(otherUid: string): Promise<Conversation> {
  const uid = requireAuth();
  const convoId = dmConversationId(uid, otherUid);
  const ref = doc(db, 'conversations', convoId);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    return docToConversation(convoId, snap.data());
  }

  const payload = {
    participantIds: [uid, otherUid].sort(),
    title: '',
    preview: '',
    updatedAt: serverTimestamp(),
    unreadCount: 0,
    createdAt: serverTimestamp(),
  };
  await setDoc(ref, payload);
  return {
    id: convoId,
    participantIds: [uid, otherUid].sort(),
    title: '',
    preview: '',
    updatedAt: Date.now(),
    unreadCount: 0,
  };
}

// ─── List conversations for current user ─────────────────────────────────────

export async function listConversations(): Promise<Conversation[]> {
  const uid = requireAuth();
  // Requires the composite index on participantIds + updatedAt in firestore.indexes.json.
  const q = query(
    collection(db, 'conversations'),
    where('participantIds', 'array-contains', uid),
    orderBy('updatedAt', 'desc'),
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => docToConversation(d.id, d.data({ serverTimestamps: 'estimate' })));
}

// ─── Real-time conversations listener ────────────────────────────────────────

export function onConversationsChanged(
  callback: (convos: Conversation[]) => void,
): () => void {
  const uid = requireAuth();
  const q = query(
    collection(db, 'conversations'),
    where('participantIds', 'array-contains', uid),
    orderBy('updatedAt', 'desc'),
  );
  return onSnapshot(q, (snap) => {
    callback(snap.docs.map(d => docToConversation(d.id, d.data({ serverTimestamps: 'estimate' }))));
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function docToConversation(id: string, data: DocumentData): Conversation {
  const updatedAt = data.updatedAt instanceof Timestamp
    ? data.updatedAt.toMillis()
    : typeof data.updatedAt === 'number'
      ? data.updatedAt
      : 0;

  return {
    id,
    participantIds: (data.participantIds as string[]) ?? [],
    title: (data.title as string) ?? '',
    preview: (data.preview as string) ?? '',
    updatedAt,
    unreadCount: (data.unreadCount as number) ?? 0,
  };
}
