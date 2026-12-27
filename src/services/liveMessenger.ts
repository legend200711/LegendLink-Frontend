/**
 * Messenger extras on Firestore (live mode only): private chat list state, read positions of the
 * other members, message editing and deletion, pinned messages and group announcements.
 *
 * Builds on the same documents as conversationsService.ts / messagesService.ts:
 *
 *   users/{uid}/chatPrefs/{conversationId}   my private chat state (ChatPrefs); `_meta` holds `unreadSince`
 *   conversations/{id}                       adds pinnedIds (message ids) and announcement { text, by, at }
 *   conversations/{id}/messages/{id}         adds editedAt / deletedAt
 *   conversations/{id}/readReceipts/{uid}    written by messagesService.markAsRead
 */
import {
  arrayRemove, arrayUnion, collection, deleteField, doc, getDocs, limitToLast, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { docToMessage } from './messagesService';
import type { Message, ReadReceipt } from '../types';
import type { ChatPrefs, GroupAnnouncement } from '../models';

type Unsub = () => void;

function me(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

// ─── My chat list state ───────────────────────────────────────────────────────

const META = '_meta';

export function subscribeChatPrefs(onChange: (prefs: Record<string, ChatPrefs>, unreadSince: number | null) => void, onError: () => void): Unsub {
  return onSnapshot(collection(db, 'users', me(), 'chatPrefs'), snap => {
    const out: Record<string, ChatPrefs> = {};
    let since: number | null = null;
    snap.docs.forEach(d => {
      if (d.id === META) since = Number(d.data().unreadSince) || null;
      else out[d.id] = d.data() as ChatPrefs;
    });
    onChange(out, since);
  }, onError);
}

/** Merge a change into one conversation's state. `undefined` removes a field. */
export async function saveChatPrefs(conversationId: string, patch: Partial<ChatPrefs>): Promise<void> {
  const clean = Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? deleteField() : v]));
  await setDoc(doc(db, 'users', me(), 'chatPrefs', conversationId), clean, { merge: true });
}

/** Messages older than this never count as unread (set once, when unread counts are first used). */
export async function saveUnreadSince(at: number): Promise<void> {
  await setDoc(doc(db, 'users', me(), 'chatPrefs', META), { unreadSince: at }, { merge: true });
}

// ─── Conversation extras (all members) ────────────────────────────────────────

export interface ConversationExtras { pinnedIds: string[]; announcement?: GroupAnnouncement }

export function subscribeConversationExtras(onChange: (extras: Record<string, ConversationExtras>) => void): Unsub {
  return onSnapshot(query(collection(db, 'conversations'), where('participantIds', 'array-contains', me())), snap => {
    onChange(Object.fromEntries(snap.docs.map(d => {
      const x = d.data();
      return [d.id, { pinnedIds: Array.isArray(x.pinnedIds) ? x.pinnedIds : [], announcement: x.announcement?.text ? x.announcement : undefined }];
    })));
  }, () => {});
}

/** Direct chats: either person. Groups: admins only (enforced by the rules). */
export async function setPinned(conversationId: string, messageId: string, pinned: boolean): Promise<void> {
  await updateDoc(doc(db, 'conversations', conversationId), { pinnedIds: pinned ? arrayUnion(messageId) : arrayRemove(messageId) });
}

/** Group admins only (enforced by the rules). */
export async function setAnnouncement(conversationId: string, text: string | null): Promise<void> {
  await updateDoc(doc(db, 'conversations', conversationId), { announcement: text ? { text: text.slice(0, 1000), by: me(), at: Date.now() } : null });
}

// ─── Messages ─────────────────────────────────────────────────────────────────

const toMessage = (d: { id: string; data: (o: { serverTimestamps: 'estimate' }) => Record<string, unknown> }) => docToMessage(d.id, d.data({ serverTimestamps: 'estimate' }));

/** The newest messages of a conversation that isn't open: unread counts, previews and search. */
export function subscribeLatestMessages(conversationId: string, max: number, onChange: (messages: Message[]) => void): Unsub {
  return onSnapshot(query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'asc'), limitToLast(max)),
    snap => onChange(snap.docs.map(toMessage)), () => {});
}

export async function loadMessages(conversationId: string, max: number): Promise<Message[]> {
  const snap = await getDocs(query(collection(db, 'conversations', conversationId, 'messages'), orderBy('createdAt', 'asc'), limitToLast(max)));
  return snap.docs.map(toMessage);
}

export async function editMessage(conversationId: string, messageId: string, text: string): Promise<void> {
  await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), { text, editedAt: serverTimestamp() });
}

/** Delete for everyone: the content is removed, the placeholder stays. */
export async function deleteMessage(conversationId: string, messageId: string): Promise<void> {
  const gone = Object.fromEntries(
    ['text', 'mediaUrl', 'mediaKind', 'mediaName', 'replyToId', 'forwarded', 'sticker', 'voice', 'durationMs', 'peaks', 'announcement', 'editedAt'].map(k => [k, deleteField()]),
  );
  await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), { ...gone, reactions: {}, deletedAt: serverTimestamp() });
}

/** Keep the chat list preview right after the newest message was edited or deleted. */
export async function setPreview(conversationId: string, preview: string): Promise<void> {
  await updateDoc(doc(db, 'conversations', conversationId), { preview: preview.slice(0, 100) });
}

// ─── Read receipts ────────────────────────────────────────────────────────────

export function subscribeReadReceipts(conversationId: string, onChange: (receipts: ReadReceipt[]) => void): Unsub {
  return onSnapshot(collection(db, 'conversations', conversationId, 'readReceipts'),
    snap => onChange(snap.docs.map(d => ({ ...(d.data() as ReadReceipt), uid: d.id }))), () => {});
}
