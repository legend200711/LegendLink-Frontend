/**
 * Live Becoming Legends communities on Firestore (frontend-owned, live mode only).
 *
 * communities/{id}           { ownerUid, title, titleLower, description, category, tag, privacy, iconSymbol,
 *                              colorScheme, channelList, rules, streamLinks, createdAt, updatedAt }
 * communities/{id}/members/{uid}
 *                            { uid, role, joinedAt, invitedBy? }
 *                            role: owner | admin | moderator | member  (full members)
 *                                  pending (asked to join a private community) | invited (invited by staff)
 * communities/{id}/posts/{postId}
 *                            { authorId, channelId, text?, attachment?, streamLink?, announcement?, createdAt, reactions }
 *
 * Access is enforced by firestore.rules (see the Communities block there).
 */
import {
  FieldPath, collection, deleteDoc, deleteField, doc, limit, onSnapshot, orderBy, query, runTransaction, setDoc, updateDoc, writeBatch,
  type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { CommunityRole, UploadOptions } from '../types';
import type { CommunityChannel, CommunityPost, CommunityPrivacy, CommunityView, MediaAttachment, StreamLink } from '../models';

export type MemberDocRole = CommunityRole | 'pending' | 'invited';
const FULL: MemberDocRole[] = ['owner', 'admin', 'moderator', 'member'];

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

const communityRef = (id: string) => doc(db, 'communities', id);
const memberRef = (id: string, uid: string) => doc(db, 'communities', id, 'members', uid);
const postsCol = (id: string) => collection(db, 'communities', id, 'posts');

/** Firestore rejects `undefined` values, so drop them before writing. */
function clean<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

// ─── Read ─────────────────────────────────────────────────────────────────────

interface MemberDoc { uid: string; role: MemberDocRole; joinedAt: number }

function toView(d: QueryDocumentSnapshot<DocumentData>, members: MemberDoc[]): CommunityView {
  const x = d.data();
  const full = members.filter(m => FULL.includes(m.role));
  const channelList = (x.channelList ?? []) as CommunityChannel[];
  return {
    id: d.id,
    title: x.title ?? 'Community',
    description: x.description ?? '',
    tag: x.tag ?? String(x.category ?? '').toUpperCase(),
    category: x.category ?? 'Community',
    iconSymbol: x.iconSymbol ?? '✦',
    colorScheme: x.colorScheme ?? 'blue',
    createdAt: x.createdAt ?? 0,
    ownerUid: x.ownerUid,
    privacy: x.privacy === 'private' ? 'private' : 'public',
    channelList,
    channels: channelList.map(c => c.name),
    rules: (x.rules ?? []) as string[],
    streamLinks: (x.streamLinks ?? []) as StreamLink[],
    members: full.map(m => ({ communityId: d.id, uid: m.uid, role: m.role as CommunityRole, joinedAt: m.joinedAt })),
    memberCount: full.length,
    joinRequests: members.filter(m => m.role === 'pending').map(m => m.uid),
    pendingInvites: members.filter(m => m.role === 'invited').map(m => m.uid),
    source: 'live',
  };
}

/**
 * Streams the newest communities plus each one's member list (roles, requests and invites).
 */
export function subscribeCommunities(
  onChange: (communities: CommunityView[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const docs = new Map<string, QueryDocumentSnapshot<DocumentData>>();
  const members = new Map<string, MemberDoc[]>();
  const memberUnsubs = new Map<string, () => void>();
  let order: string[] = [];

  const emit = () => onChange(order.filter(id => docs.has(id)).map(id => toView(docs.get(id)!, members.get(id) ?? [])));

  const unsubList = onSnapshot(
    query(collection(db, 'communities'), orderBy('createdAt', 'desc'), limit(100)),
    snap => {
      order = snap.docs.map(d => d.id);
      const live = new Set(order);
      snap.docs.forEach(d => docs.set(d.id, d));
      for (const [id, unsub] of memberUnsubs) {
        if (!live.has(id)) { unsub(); memberUnsubs.delete(id); members.delete(id); docs.delete(id); }
      }
      for (const id of order) {
        if (memberUnsubs.has(id)) continue;
        memberUnsubs.set(id, onSnapshot(
          collection(db, 'communities', id, 'members'),
          ms => { members.set(id, ms.docs.map(m => ({ uid: m.id, role: (m.data().role ?? 'member') as MemberDocRole, joinedAt: m.data().joinedAt ?? 0 }))); emit(); },
          err => onError?.(err),
        ));
      }
      emit();
    },
    err => onError?.(err),
  );

  return () => { unsubList(); memberUnsubs.forEach(u => u()); memberUnsubs.clear(); };
}

function toPost(communityId: string, d: QueryDocumentSnapshot<DocumentData>): CommunityPost {
  const x = d.data();
  return {
    id: d.id,
    communityId,
    channelId: x.channelId,
    authorId: x.authorId,
    text: x.text || undefined,
    attachment: x.attachment || undefined,
    streamLink: x.streamLink || undefined,
    announcement: Boolean(x.announcement),
    createdAt: x.createdAt ?? 0,
    reactions: (x.reactions ?? {}) as Record<string, string[]>,
  };
}

/** Streams the newest 200 posts of one community (all channels; the UI filters by channel). */
export function subscribePosts(
  communityId: string,
  onChange: (posts: CommunityPost[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(postsCol(communityId), orderBy('createdAt', 'desc'), limit(200)),
    snap => onChange(snap.docs.map(d => toPost(communityId, d))),
    err => onError?.(err),
  );
}

// ─── Communities ──────────────────────────────────────────────────────────────

export interface NewCommunity {
  title: string;
  description: string;
  category: string;
  privacy: CommunityPrivacy;
  iconSymbol: string;
  colorScheme: string;
  channelList: CommunityChannel[];
  rules: string[];
}

export async function createCommunity(id: string, input: NewCommunity): Promise<void> {
  const me = requireUid();
  const now = Date.now();
  await setDoc(communityRef(id), {
    ...input,
    ownerUid: me,
    titleLower: input.title.toLowerCase(),
    tag: input.category.toUpperCase(),
    streamLinks: [],
    createdAt: now,
    updatedAt: now,
  });
  // The members rule reads the community document, so the owner row is written once it exists.
  await setDoc(memberRef(id, me), { uid: me, role: 'owner', joinedAt: now });
  await setDoc(doc(postsCol(id)), {
    authorId: me, channelId: 'announcements', announcement: true,
    text: `Welcome to ${input.title}! This community was just created.`, createdAt: now, reactions: {},
  });
}

export async function updateCommunity(id: string, updates: Record<string, unknown>): Promise<void> {
  requireUid();
  const data: Record<string, unknown> = { ...clean(updates), updatedAt: Date.now() };
  if (typeof updates.title === 'string') data.titleLower = updates.title.toLowerCase();
  if (typeof updates.category === 'string') data.tag = updates.category.toUpperCase();
  await updateDoc(communityRef(id), data);
}

export async function deleteCommunity(id: string): Promise<void> {
  requireUid();
  await deleteDoc(communityRef(id));
}

// ─── Membership ───────────────────────────────────────────────────────────────

/** Join a public community, accept an invite, or ask to join a private one. */
export async function setMyMembership(id: string, role: 'member' | 'pending'): Promise<void> {
  const me = requireUid();
  await setDoc(memberRef(id, me), { uid: me, role, joinedAt: Date.now() });
}

/** Leave, withdraw a request, or decline an invite. */
export async function removeMyMembership(id: string): Promise<void> {
  const me = requireUid();
  await deleteDoc(memberRef(id, me));
}

export async function setMemberRole(id: string, uid: string, role: MemberDocRole): Promise<void> {
  requireUid();
  await setDoc(memberRef(id, uid), { uid, role, joinedAt: Date.now() }, { merge: true });
}

export async function removeMember(id: string, uid: string): Promise<void> {
  requireUid();
  await deleteDoc(memberRef(id, uid));
}

export async function inviteMembers(id: string, uids: string[]): Promise<void> {
  const me = requireUid();
  const batch = writeBatch(db);
  uids.forEach(uid => batch.set(memberRef(id, uid), { uid, role: 'invited', joinedAt: Date.now(), invitedBy: me }));
  await batch.commit();
}

// ─── Posts ────────────────────────────────────────────────────────────────────

export async function uploadCommunityMedia(communityId: string, file: File, options?: UploadOptions & { signal?: AbortSignal }) {
  if (import.meta.env.VITE_MEDIA_API_URL) {
    const { uploadToR2 } = await import('./r2Media');
    return uploadToR2(file, 'media', options);
  }
  const { uploadChatMedia } = await import('./storageService');
  return uploadChatMedia(file, `community_${communityId}`, options);
}

export async function createPost(input: {
  communityId: string; channelId: string; text?: string; attachment?: MediaAttachment; streamLink?: StreamLink; announcement?: boolean;
}): Promise<string> {
  const me = requireUid();
  const ref = doc(postsCol(input.communityId));
  await setDoc(ref, clean({
    authorId: me,
    channelId: input.channelId,
    text: input.text,
    attachment: input.attachment ? clean({ ...input.attachment }) : undefined,
    streamLink: input.streamLink,
    announcement: input.announcement ? true : undefined,
    createdAt: Date.now(),
    reactions: {},
  }));
  return ref.id;
}

export async function deletePost(communityId: string, postId: string): Promise<void> {
  requireUid();
  await deleteDoc(doc(postsCol(communityId), postId));
}

export async function togglePostReaction(communityId: string, postId: string, emoji: string): Promise<void> {
  const me = requireUid();
  const ref = doc(postsCol(communityId), postId);
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const list = ((snap.data().reactions ?? {})[emoji] ?? []) as string[];
    const next = list.includes(me) ? list.filter(u => u !== me) : [...list, me];
    tx.update(ref, new FieldPath('reactions', emoji), next.length ? next : deleteField());
  });
}
