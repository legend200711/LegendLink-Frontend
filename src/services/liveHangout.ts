/**
 * Legends Hangout social layer on Firestore (live mode only).
 *
 * Everything here runs under the rules in firestore.rules (see tests/legends.rules.test.ts).
 * Paths are chosen so that every query needs only Firestore's automatic single-field indexes:
 *
 *   users/{uid}                         presence + lastSeenAt (heartbeat), coverUrl
 *   users/{uid}/posts/{id}              home feed posts  { authorId, text, mediaUrl, mediaKind, audience, createdAt, reactions, commentCount }
 *   users/{uid}/posts/{id}/comments/{id}
 *   users/{uid}/saved/{id}              private saved items
 *   users/{uid}/blocked/{uid}           private block list
 *   users/{uid}/notifications/{id}      notifications written by other users { fromUid, kind, title, body, route, createdAt, read }
 *   users/{uid}/chatPrefs/{cid}         private chat list state (see liveMessenger.ts)
 *   users/{uid}/communityInvites/{cid}  invitations to private communities
 *   conversations/{id}                  kind 'group' adds name, description, avatarUrl, adminIds, createdBy
 *   communities/{cid}                   { title, description, category, privacy, ownerUid, avatarUrl, bannerUrl, rules, createdAt }
 *   communities/{cid}/members/{uid}     { uid, role, joinedAt }
 *   communities/{cid}/joinRequests/{uid}
 *   communities/{cid}/channels/{id}     { name, kind, description, position, createdAt }
 *   communities/{cid}/channels/{id}/messages/{id}
 *   communities/{cid}/events/{id}       { title, description, location, startsAt, createdBy, createdAt, goingIds }
 *   communities/{cid}/media/{id}        index of photos/videos posted in channels
 */
import {
  addDoc, arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, documentId, getDoc, getDocs, getCountFromServer,
  limit, onSnapshot, orderBy, query, setDoc, updateDoc, where, writeBatch,
  type DocumentData, type QueryDocumentSnapshot, type DocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { MediaKind, UploadOptions, UploadResult, UserProfile } from '../types';
import type {
  ChannelMessage, CommunityEvent, CommunityInvite, CommunityMediaItem, HangoutChannel, HangoutChannelKind,
  HangoutCommunity, HangoutMember, HangoutNotification, HangoutNotificationKind, HangoutRole, HomePost,
  JoinRequest, PostAudience, PostComment, SavedItem, CommunityPrivacy,
} from '../models';

type Upload = UploadOptions & { signal?: AbortSignal };
type Unsub = () => void;
type OnError = (err: Error) => void;

function me(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

const num = (v: unknown, fallback = 0): number => (typeof v === 'number' ? v : (v as { toMillis?: () => number })?.toMillis?.() ?? fallback);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
const reactionsOf = (v: unknown): Record<string, string[]> => (v && typeof v === 'object' ? v as Record<string, string[]> : {});

/** Upload a photo, video or audio file for a feed post, community or group (R2 when configured). */
export async function uploadSharedMedia(file: File, scope: string, options?: Upload): Promise<UploadResult> {
  if (import.meta.env.VITE_MEDIA_API_URL) {
    const { uploadToR2 } = await import('./r2Media');
    return uploadToR2(file, 'media', options);
  }
  const { uploadChatMedia } = await import('./storageService');
  return uploadChatMedia(file, scope.replace(/[^a-zA-Z0-9_-]/g, '_'), options);
}

function toggleIn(map: Record<string, string[]>, emoji: string, uid: string): Record<string, string[]> {
  const next = { ...map };
  const list = next[emoji] ?? [];
  next[emoji] = list.includes(uid) ? list.filter(x => x !== uid) : [...list, uid];
  if (!next[emoji].length) delete next[emoji];
  return next;
}

// ─── Presence ─────────────────────────────────────────────────────────────────

export const ONLINE_WINDOW_MS = 150_000;

export async function heartbeat(online: boolean): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  await setDoc(doc(db, 'users', uid), { presence: online ? 'online' : 'offline', lastSeenAt: Date.now() }, { merge: true });
}

export interface LiveProfile extends UserProfile { lastSeenAt?: number; coverUrl?: string }

function toProfile(d: DocumentSnapshot<DocumentData>): LiveProfile {
  const x = d.data() ?? {};
  return {
    uid: d.id,
    username: x.username ?? 'unknown',
    displayName: x.displayName ?? x.username ?? 'Legend',
    avatarUrl: str(x.avatarUrl),
    bio: str(x.bio),
    presence: x.presence === 'online' && Date.now() - num(x.lastSeenAt, 0) < ONLINE_WINDOW_MS ? 'online' : 'offline',
    createdAt: num(x.createdAt, 0) || undefined,
    lastSeenAt: num(x.lastSeenAt, 0) || undefined,
    coverUrl: str(x.coverUrl),
  };
}

/** Live profile + presence updates for a set of users (chunks of 30 for Firestore `in`). */
export function subscribeProfiles(uids: string[], onChange: (profiles: LiveProfile[]) => void): Unsub {
  const ids = Array.from(new Set(uids)).filter(Boolean);
  const unsubs: Unsub[] = [];
  for (let i = 0; i < ids.length; i += 30) {
    const chunk = ids.slice(i, i + 30);
    unsubs.push(onSnapshot(query(collection(db, 'users'), where(documentId(), 'in', chunk)),
      snap => onChange(snap.docs.map(toProfile)), () => {}));
  }
  return () => unsubs.forEach(u => u());
}

/** Newest members of Legends Hangout, for "Suggested connections". */
export async function listNewestUsers(max = 24): Promise<LiveProfile[]> {
  const snap = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(max)));
  return snap.docs.map(toProfile);
}

export async function setCover(url: string): Promise<void> {
  await setDoc(doc(db, 'users', me()), { coverUrl: url }, { merge: true });
}

export async function clearAvatar(): Promise<void> {
  await setDoc(doc(db, 'users', me()), { avatarUrl: deleteField() }, { merge: true });
}

// ─── Friends ──────────────────────────────────────────────────────────────────

export async function removeFriend(friendUid: string): Promise<void> {
  const uid = me();
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid, 'friends', friendUid));
  batch.delete(doc(db, 'users', friendUid, 'friends', uid));
  await batch.commit();
}

export async function listOutgoingRequests(): Promise<{ id: string; toUid: string; createdAt: number }[]> {
  const snap = await getDocs(query(collection(db, 'friendRequests'), where('fromUid', '==', me()), where('status', '==', 'pending')));
  return snap.docs.map(d => ({ id: d.id, toUid: d.data().toUid, createdAt: num(d.data().createdAt) }));
}

export async function cancelFriendRequest(requestId: string): Promise<void> {
  await deleteDoc(doc(db, 'friendRequests', requestId));
}

export function subscribeIncomingRequests(onChange: (reqs: { id: string; fromUid: string; createdAt: number }[]) => void): Unsub {
  return onSnapshot(query(collection(db, 'friendRequests'), where('toUid', '==', me()), where('status', '==', 'pending')),
    snap => onChange(snap.docs.map(d => ({ id: d.id, fromUid: d.data().fromUid, createdAt: num(d.data().createdAt) }))), () => {});
}

export function subscribeFriendIds(onChange: (ids: string[]) => void): Unsub {
  return onSnapshot(collection(db, 'users', me(), 'friends'), snap => onChange(snap.docs.map(d => d.id)), () => {});
}

// ─── Group conversations ─────────────────────────────────────────────────────

export interface GroupMeta { kind: 'group'; name: string; description?: string; adminIds: string[]; createdBy: string; avatarUrl?: string }

export function subscribeGroupMeta(onChange: (meta: Record<string, GroupMeta>) => void): Unsub {
  return onSnapshot(query(collection(db, 'conversations'), where('participantIds', 'array-contains', me())), snap => {
    const out: Record<string, GroupMeta> = {};
    snap.docs.forEach(d => {
      const x = d.data();
      if (x.kind === 'group') out[d.id] = { kind: 'group', name: x.name ?? 'Group', description: str(x.description), adminIds: x.adminIds ?? [], createdBy: x.createdBy ?? '', avatarUrl: str(x.avatarUrl) };
    });
    onChange(out);
  }, () => {});
}

export async function createGroup(name: string, memberIds: string[]): Promise<string> {
  const uid = me();
  const participantIds = Array.from(new Set([uid, ...memberIds]));
  const now = Date.now();
  const ref = await addDoc(collection(db, 'conversations'), {
    kind: 'group', name: name.trim().slice(0, 80), description: '', participantIds, adminIds: [uid], createdBy: uid,
    title: name.trim().slice(0, 80), preview: 'Group created', unreadCount: 0, createdAt: now, updatedAt: now,
  });
  return ref.id;
}

export async function updateGroup(id: string, updates: { name?: string; description?: string; avatarUrl?: string }): Promise<void> {
  const patch: Record<string, unknown> = { ...updates };
  if (updates.name) patch.title = updates.name;
  await updateDoc(doc(db, 'conversations', id), patch);
}

export async function setGroupMembers(id: string, participantIds: string[], adminIds: string[]): Promise<void> {
  await updateDoc(doc(db, 'conversations', id), { participantIds, adminIds: adminIds.filter(a => participantIds.includes(a)) });
}

export async function leaveGroup(id: string): Promise<void> {
  const uid = me();
  await updateDoc(doc(db, 'conversations', id), { participantIds: arrayRemove(uid), adminIds: arrayRemove(uid), updatedAt: Date.now() });
}

// ─── Notifications ────────────────────────────────────────────────────────────

export async function notify(toUid: string, kind: HangoutNotificationKind, title: string, body: string, route?: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || toUid === uid) return;
  await addDoc(collection(db, 'users', toUid, 'notifications'), {
    fromUid: uid, kind, title: title.slice(0, 140), body: body.slice(0, 280), route: route ?? null, createdAt: Date.now(), read: false,
  }).catch(() => { /* best effort: never block the action that triggered it */ });
}

export function subscribeNotifications(onChange: (items: HangoutNotification[]) => void, onError?: OnError): Unsub {
  return onSnapshot(query(collection(db, 'users', me(), 'notifications'), orderBy('createdAt', 'desc'), limit(100)), snap => {
    onChange(snap.docs.map(d => {
      const x = d.data();
      return { id: d.id, kind: x.kind, fromUid: x.fromUid, title: x.title ?? '', body: x.body ?? '', route: str(x.route), createdAt: num(x.createdAt), read: !!x.read };
    }));
  }, e => onError?.(e));
}

export async function markNotificationRead(id: string): Promise<void> {
  await updateDoc(doc(db, 'users', me(), 'notifications', id), { read: true });
}

export async function deleteNotification(id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', me(), 'notifications', id));
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  const uid = me();
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    ids.slice(i, i + 400).forEach(id => batch.update(doc(db, 'users', uid, 'notifications', id), { read: true }));
    await batch.commit();
  }
}

export async function clearNotifications(ids: string[]): Promise<void> {
  const uid = me();
  for (let i = 0; i < ids.length; i += 400) {
    const batch = writeBatch(db);
    ids.slice(i, i + 400).forEach(id => batch.delete(doc(db, 'users', uid, 'notifications', id)));
    await batch.commit();
  }
}

/** Notify everyone @mentioned by username in a text. */
export async function notifyMentions(text: string, resolveUsername: (name: string) => Promise<string | null>, title: string, route: string): Promise<void> {
  const names = Array.from(new Set((text.match(/@([a-zA-Z0-9_]{3,30})/g) ?? []).map(m => m.slice(1).toLowerCase()))).slice(0, 10);
  await Promise.all(names.map(async n => {
    const uid = await resolveUsername(n).catch(() => null);
    if (uid) await notify(uid, 'mention', title, text, route);
  }));
}

export async function uidForUsername(username: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'usernames', username.toLowerCase()));
  return snap.exists() ? (snap.data().uid as string) : null;
}

// ─── Home feed posts ──────────────────────────────────────────────────────────

function toPost(d: QueryDocumentSnapshot<DocumentData>): HomePost {
  const x = d.data();
  return {
    id: d.id, authorId: x.authorId, text: str(x.text), mediaUrl: str(x.mediaUrl), mediaKind: x.mediaKind as MediaKind | undefined,
    audience: x.audience === 'public' ? 'public' : 'friends', createdAt: num(x.createdAt), reactions: reactionsOf(x.reactions),
    commentCount: typeof x.commentCount === 'number' ? x.commentCount : 0,
  };
}

/** Posts from the given authors (you + friends), newest first. */
export function subscribeFeed(authorIds: string[], onChange: (posts: HomePost[]) => void, perAuthor = 20): Unsub {
  const buckets = new Map<string, HomePost[]>();
  const emit = () => onChange(Array.from(buckets.values()).flat().sort((a, b) => b.createdAt - a.createdAt));
  const unsubs = Array.from(new Set(authorIds)).map(a => onSnapshot(
    query(collection(db, 'users', a, 'posts'), orderBy('createdAt', 'desc'), limit(perAuthor)),
    snap => { buckets.set(a, snap.docs.map(toPost)); emit(); },
    () => { buckets.delete(a); emit(); },
  ));
  if (!unsubs.length) onChange([]);
  return () => unsubs.forEach(u => u());
}

/** Public posts by one user (for viewing a non-friend's profile). */
export function subscribeUserPosts(uid: string, onlyPublic: boolean, onChange: (posts: HomePost[]) => void): Unsub {
  const base = collection(db, 'users', uid, 'posts');
  const q = onlyPublic
    ? query(base, where('audience', '==', 'public'), limit(30))
    : query(base, orderBy('createdAt', 'desc'), limit(30));
  return onSnapshot(q, snap => onChange(snap.docs.map(toPost).sort((a, b) => b.createdAt - a.createdAt)), () => onChange([]));
}

export async function createPost(input: { text?: string; file?: File; audience: PostAudience }, options?: Upload): Promise<void> {
  const uid = me();
  let media: UploadResult | null = null;
  if (input.file) media = await uploadSharedMedia(input.file, `posts_${uid}`, options);
  await addDoc(collection(db, 'users', uid, 'posts'), {
    authorId: uid,
    text: input.text?.trim().slice(0, 2000) || null,
    mediaUrl: media?.url ?? null,
    mediaKind: media?.kind ?? null,
    audience: input.audience,
    createdAt: Date.now(),
    reactions: {},
    commentCount: 0,
  });
}

export async function deletePost(postId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', me(), 'posts', postId));
}

export async function togglePostReaction(post: HomePost, emoji: string): Promise<boolean> {
  const uid = me();
  const next = toggleIn(post.reactions, emoji, uid);
  await updateDoc(doc(db, 'users', post.authorId, 'posts', post.id), { reactions: next });
  return (next[emoji] ?? []).includes(uid);
}

export function subscribeComments(post: Pick<HomePost, 'id' | 'authorId'>, onChange: (c: PostComment[]) => void): Unsub {
  return onSnapshot(query(collection(db, 'users', post.authorId, 'posts', post.id, 'comments'), orderBy('createdAt', 'asc'), limit(200)),
    snap => onChange(snap.docs.map(d => ({ id: d.id, authorId: d.data().authorId, text: d.data().text ?? '', createdAt: num(d.data().createdAt) }))),
    () => onChange([]));
}

export async function addComment(post: HomePost, text: string): Promise<void> {
  const uid = me();
  await addDoc(collection(db, 'users', post.authorId, 'posts', post.id, 'comments'), { authorId: uid, text: text.trim().slice(0, 1000), createdAt: Date.now() });
  await updateDoc(doc(db, 'users', post.authorId, 'posts', post.id), { commentCount: (post.commentCount ?? 0) + 1 }).catch(() => {});
}

export async function deleteComment(post: HomePost, commentId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', post.authorId, 'posts', post.id, 'comments', commentId));
  await updateDoc(doc(db, 'users', post.authorId, 'posts', post.id), { commentCount: Math.max(0, (post.commentCount ?? 1) - 1) }).catch(() => {});
}

// ─── Saved items & blocked users ─────────────────────────────────────────────

export function subscribeSaved(onChange: (items: SavedItem[]) => void): Unsub {
  return onSnapshot(query(collection(db, 'users', me(), 'saved'), orderBy('savedAt', 'desc'), limit(200)), snap => onChange(snap.docs.map(d => {
    const x = d.data();
    return { id: d.id, kind: x.kind, authorId: x.authorId, text: str(x.text), mediaUrl: str(x.mediaUrl), mediaKind: x.mediaKind ?? undefined, context: x.context ?? '', route: x.route ?? '/home', createdAt: num(x.createdAt), savedAt: num(x.savedAt) };
  })), () => onChange([]));
}

export async function saveItem(item: Omit<SavedItem, 'savedAt'>): Promise<void> {
  await setDoc(doc(db, 'users', me(), 'saved', item.id), {
    ...item, text: item.text ?? null, mediaUrl: item.mediaUrl ?? null, mediaKind: item.mediaKind ?? null, savedAt: Date.now(),
  });
}

export async function unsaveItem(id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', me(), 'saved', id));
}

export function subscribeBlocked(onChange: (uids: string[]) => void): Unsub {
  return onSnapshot(collection(db, 'users', me(), 'blocked'), snap => onChange(snap.docs.map(d => d.id)), () => onChange([]));
}

export async function blockUser(uid: string): Promise<void> {
  await setDoc(doc(db, 'users', me(), 'blocked', uid), { uid, blockedAt: Date.now() });
}

export async function unblockUser(uid: string): Promise<void> {
  await deleteDoc(doc(db, 'users', me(), 'blocked', uid));
}

// ─── Communities ──────────────────────────────────────────────────────────────

function toCommunity(d: DocumentSnapshot<DocumentData>): HangoutCommunity {
  const x = d.data() ?? {};
  return {
    id: d.id, title: x.title ?? 'Community', description: x.description ?? '', category: x.category ?? 'General',
    privacy: x.privacy === 'private' ? 'private' : 'public', ownerUid: x.ownerUid, avatarUrl: str(x.avatarUrl), bannerUrl: str(x.bannerUrl),
    rules: Array.isArray(x.rules) ? x.rules : [], createdAt: num(x.createdAt),
  };
}

export function subscribeCommunities(onChange: (list: HangoutCommunity[]) => void, onError?: OnError): Unsub {
  return onSnapshot(query(collection(db, 'communities'), orderBy('createdAt', 'desc'), limit(200)),
    snap => onChange(snap.docs.map(toCommunity)), e => onError?.(e));
}

export function subscribeCommunity(id: string, onChange: (c: HangoutCommunity | null) => void): Unsub {
  return onSnapshot(doc(db, 'communities', id), snap => onChange(snap.exists() ? toCommunity(snap) : null), () => onChange(null));
}

/** Which of these communities I belong to, and my role in each. */
export async function myMemberships(communityIds: string[]): Promise<Record<string, HangoutRole>> {
  const uid = me();
  const out: Record<string, HangoutRole> = {};
  await Promise.all(communityIds.map(async id => {
    const snap = await getDoc(doc(db, 'communities', id, 'members', uid)).catch(() => null);
    if (snap?.exists()) out[id] = snap.data().role as HangoutRole;
  }));
  return out;
}

export async function memberCount(communityId: string): Promise<number> {
  const snap = await getCountFromServer(collection(db, 'communities', communityId, 'members')).catch(() => null);
  return snap?.data().count ?? 0;
}

const DEFAULT_CHANNELS: { name: string; kind: HangoutChannelKind; description: string }[] = [
  { name: 'general', kind: 'text', description: 'The main hangout. Say hello.' },
  { name: 'announcements', kind: 'announcements', description: 'Official news from the community team.' },
  { name: 'photos-and-videos', kind: 'media', description: 'Share your best shots and clips.' },
];

export async function createCommunity(input: { title: string; description: string; category: string; privacy: CommunityPrivacy; rules?: string[] }): Promise<string> {
  const uid = me();
  const now = Date.now();
  const ref = await addDoc(collection(db, 'communities'), {
    title: input.title.trim().slice(0, 60), description: input.description.trim().slice(0, 600), category: input.category,
    privacy: input.privacy, ownerUid: uid, rules: input.rules ?? [], createdAt: now, avatarUrl: null, bannerUrl: null,
  });
  await setDoc(doc(db, 'communities', ref.id, 'members', uid), { uid, role: 'owner', joinedAt: now });
  const batch = writeBatch(db);
  DEFAULT_CHANNELS.forEach((c, i) => batch.set(doc(collection(db, 'communities', ref.id, 'channels')), { ...c, position: i, createdAt: now + i }));
  await batch.commit();
  return ref.id;
}

export async function updateCommunity(id: string, updates: Partial<Pick<HangoutCommunity, 'title' | 'description' | 'category' | 'privacy' | 'rules' | 'avatarUrl' | 'bannerUrl'>>): Promise<void> {
  await updateDoc(doc(db, 'communities', id), updates);
}

/** Owner only. Removes the community's channels, messages, events and members, then the community. */
export async function deleteCommunity(id: string): Promise<void> {
  const channels = await getDocs(collection(db, 'communities', id, 'channels'));
  for (const ch of channels.docs) {
    const msgs = await getDocs(collection(db, 'communities', id, 'channels', ch.id, 'messages'));
    await Promise.all(msgs.docs.map(m => deleteDoc(m.ref)));
    await deleteDoc(ch.ref);
  }
  for (const sub of ['events', 'media', 'joinRequests']) {
    const docs = await getDocs(collection(db, 'communities', id, sub)).catch(() => null);
    await Promise.all((docs?.docs ?? []).map(d => deleteDoc(d.ref)));
  }
  const members = await getDocs(collection(db, 'communities', id, 'members'));
  const uid = me();
  await Promise.all(members.docs.filter(m => m.id !== uid).map(m => deleteDoc(m.ref)));
  await deleteDoc(doc(db, 'communities', id));
  await deleteDoc(doc(db, 'communities', id, 'members', uid)).catch(() => {});
}

export function subscribeMembers(id: string, onChange: (m: HangoutMember[]) => void, onError?: OnError): Unsub {
  return onSnapshot(collection(db, 'communities', id, 'members'),
    snap => onChange(snap.docs.map(d => ({ uid: d.id, role: d.data().role as HangoutRole, joinedAt: num(d.data().joinedAt) }))),
    e => onError?.(e));
}

export async function joinCommunity(id: string): Promise<void> {
  const uid = me();
  await setDoc(doc(db, 'communities', id, 'members', uid), { uid, role: 'member', joinedAt: Date.now() });
  await deleteDoc(doc(db, 'users', uid, 'communityInvites', id)).catch(() => {});
}

export async function leaveCommunity(id: string): Promise<void> {
  await deleteDoc(doc(db, 'communities', id, 'members', me()));
}

export async function requestToJoin(id: string): Promise<void> {
  const uid = me();
  await setDoc(doc(db, 'communities', id, 'joinRequests', uid), { uid, createdAt: Date.now() });
}

export async function cancelJoinRequest(id: string, uid = me()): Promise<void> {
  await deleteDoc(doc(db, 'communities', id, 'joinRequests', uid));
}

export async function hasPendingJoinRequest(id: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'communities', id, 'joinRequests', me())).catch(() => null);
  return !!snap?.exists();
}

export function subscribeJoinRequests(id: string, onChange: (r: JoinRequest[]) => void): Unsub {
  return onSnapshot(collection(db, 'communities', id, 'joinRequests'),
    snap => onChange(snap.docs.map(d => ({ uid: d.id, createdAt: num(d.data().createdAt) }))), () => onChange([]));
}

export async function approveJoinRequest(id: string, uid: string): Promise<void> {
  await setDoc(doc(db, 'communities', id, 'members', uid), { uid, role: 'member', joinedAt: Date.now() });
  await deleteDoc(doc(db, 'communities', id, 'joinRequests', uid));
}

export async function setMemberRole(id: string, uid: string, role: Exclude<HangoutRole, 'owner'>): Promise<void> {
  await updateDoc(doc(db, 'communities', id, 'members', uid), { role });
}

export async function removeMember(id: string, uid: string): Promise<void> {
  await deleteDoc(doc(db, 'communities', id, 'members', uid));
}

export async function inviteToCommunity(c: HangoutCommunity, uid: string): Promise<void> {
  await setDoc(doc(db, 'users', uid, 'communityInvites', c.id), { communityId: c.id, communityTitle: c.title, fromUid: me(), createdAt: Date.now() });
}

export function subscribeMyInvites(onChange: (i: CommunityInvite[]) => void): Unsub {
  return onSnapshot(collection(db, 'users', me(), 'communityInvites'), snap => onChange(snap.docs.map(d => ({
    communityId: d.id, communityTitle: d.data().communityTitle ?? 'a community', fromUid: d.data().fromUid, createdAt: num(d.data().createdAt),
  }))), () => onChange([]));
}

export async function declineInvite(communityId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', me(), 'communityInvites', communityId));
}

// ── Channels & messages ───────────────────────────────────────────────────────

export function subscribeChannels(id: string, onChange: (c: HangoutChannel[]) => void, onError?: OnError): Unsub {
  return onSnapshot(collection(db, 'communities', id, 'channels'), snap => onChange(snap.docs.map(d => {
    const x = d.data();
    return { id: d.id, name: x.name ?? 'channel', kind: (x.kind ?? 'text') as HangoutChannelKind, description: x.description ?? '', position: num(x.position), createdAt: num(x.createdAt) };
  }).sort((a, b) => a.position - b.position || a.createdAt - b.createdAt)), e => onError?.(e));
}

export async function createChannel(id: string, input: { name: string; kind: HangoutChannelKind; description: string }, position: number): Promise<string> {
  const ref = await addDoc(collection(db, 'communities', id, 'channels'), {
    name: input.name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, '').slice(0, 40) || 'channel',
    kind: input.kind, description: input.description.trim().slice(0, 200), position, createdAt: Date.now(),
  });
  return ref.id;
}

export async function updateChannel(id: string, channelId: string, updates: { name?: string; description?: string }): Promise<void> {
  const patch: Record<string, string> = {};
  if (updates.name !== undefined) patch.name = updates.name.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, '').slice(0, 40) || 'channel';
  if (updates.description !== undefined) patch.description = updates.description.trim().slice(0, 200);
  await updateDoc(doc(db, 'communities', id, 'channels', channelId), patch);
}

export async function deleteChannel(id: string, channelId: string): Promise<void> {
  const msgs = await getDocs(collection(db, 'communities', id, 'channels', channelId, 'messages'));
  await Promise.all(msgs.docs.map(m => deleteDoc(m.ref)));
  await deleteDoc(doc(db, 'communities', id, 'channels', channelId));
}

function toChannelMessage(channelId: string, d: QueryDocumentSnapshot<DocumentData>): ChannelMessage {
  const x = d.data();
  return {
    id: d.id, channelId, authorId: x.authorId, text: str(x.text), mediaUrl: str(x.mediaUrl), mediaKind: x.mediaKind ?? undefined,
    replyToId: str(x.replyToId), createdAt: num(x.createdAt), editedAt: num(x.editedAt, 0) || undefined, reactions: reactionsOf(x.reactions),
  };
}

export function subscribeChannelMessages(id: string, channelId: string, onChange: (m: ChannelMessage[]) => void, max = 150, onError?: OnError): Unsub {
  return onSnapshot(query(collection(db, 'communities', id, 'channels', channelId, 'messages'), orderBy('createdAt', 'desc'), limit(max)),
    snap => onChange(snap.docs.map(d => toChannelMessage(channelId, d)).reverse()), e => onError?.(e));
}

export async function sendChannelMessage(
  community: HangoutCommunity, channel: HangoutChannel,
  input: { text?: string; file?: File; replyToId?: string }, options?: Upload,
): Promise<string> {
  const uid = me();
  let media: UploadResult | null = null;
  if (input.file) media = await uploadSharedMedia(input.file, `community_${community.id}`, options);
  const now = Date.now();
  const ref = await addDoc(collection(db, 'communities', community.id, 'channels', channel.id, 'messages'), {
    authorId: uid, text: input.text?.trim().slice(0, 4000) || null, mediaUrl: media?.url ?? null, mediaKind: media?.kind ?? null,
    replyToId: input.replyToId ?? null, createdAt: now, reactions: {},
  });
  if (media && media.kind !== 'audio') {
    await addDoc(collection(db, 'communities', community.id, 'media'), {
      url: media.url, kind: media.kind, authorId: uid, channelId: channel.id, messageId: ref.id, createdAt: now,
    }).catch(() => {});
  }
  return ref.id;
}

export async function toggleChannelReaction(communityId: string, m: ChannelMessage, emoji: string): Promise<boolean> {
  const uid = me();
  const next = toggleIn(m.reactions, emoji, uid);
  await updateDoc(doc(db, 'communities', communityId, 'channels', m.channelId, 'messages', m.id), { reactions: next });
  return (next[emoji] ?? []).includes(uid);
}

export async function editChannelMessage(communityId: string, m: ChannelMessage, text: string): Promise<void> {
  await updateDoc(doc(db, 'communities', communityId, 'channels', m.channelId, 'messages', m.id), { text: text.trim().slice(0, 4000), editedAt: Date.now() });
}

export async function deleteChannelMessage(communityId: string, m: ChannelMessage): Promise<void> {
  await deleteDoc(doc(db, 'communities', communityId, 'channels', m.channelId, 'messages', m.id));
  if (m.mediaUrl) {
    const idx = await getDocs(query(collection(db, 'communities', communityId, 'media'), where('messageId', '==', m.id))).catch(() => null);
    await Promise.all((idx?.docs ?? []).map(d => deleteDoc(d.ref).catch(() => {})));
  }
}

// ── Events ────────────────────────────────────────────────────────────────────

export function subscribeEvents(id: string, onChange: (e: CommunityEvent[]) => void): Unsub {
  return onSnapshot(query(collection(db, 'communities', id, 'events'), orderBy('startsAt', 'asc'), limit(100)), snap => onChange(snap.docs.map(d => {
    const x = d.data();
    return { id: d.id, title: x.title ?? 'Event', description: x.description ?? '', location: x.location ?? '', startsAt: num(x.startsAt), createdBy: x.createdBy, createdAt: num(x.createdAt), goingIds: x.goingIds ?? [] };
  })), () => onChange([]));
}

export async function createEvent(id: string, input: { title: string; description: string; location: string; startsAt: number }): Promise<string> {
  const ref = await addDoc(collection(db, 'communities', id, 'events'), {
    title: input.title.trim().slice(0, 100), description: input.description.trim().slice(0, 1000), location: input.location.trim().slice(0, 200),
    startsAt: input.startsAt, createdBy: me(), createdAt: Date.now(), goingIds: [me()],
  });
  return ref.id;
}

export async function setRsvp(id: string, eventId: string, going: boolean): Promise<void> {
  await updateDoc(doc(db, 'communities', id, 'events', eventId), { goingIds: going ? arrayUnion(me()) : arrayRemove(me()) });
}

export async function deleteEvent(id: string, eventId: string): Promise<void> {
  await deleteDoc(doc(db, 'communities', id, 'events', eventId));
}

// ── Shared media ─────────────────────────────────────────────────────────────

export function subscribeCommunityMedia(id: string, onChange: (m: CommunityMediaItem[]) => void, max = 60): Unsub {
  return onSnapshot(query(collection(db, 'communities', id, 'media'), orderBy('createdAt', 'desc'), limit(max)), snap => onChange(snap.docs.map(d => {
    const x = d.data();
    return { id: d.id, url: x.url, kind: x.kind, authorId: x.authorId, channelId: x.channelId, createdAt: num(x.createdAt) };
  })), () => onChange([]));
}
