/**
 * Live community spaces on Firestore (frontend-owned, live mode only).
 *
 * communities/{cid}                         profile: ownerUid, title, titleLower, description, welcomeMessage,
 *                                           category, tag, privacy, iconSymbol, colorScheme, bannerStyle,
 *                                           rules, streamLinks, permissions, featuredChannelIds, createdAt, updatedAt
 * communities/{cid}/members/{uid}           { uid, role, joinedAt, invitedBy? }
 *                                           role: owner | admin | moderator | member | pending | invited
 * communities/{cid}/categories/{catId}      { name, position, viewRank }
 * communities/{cid}/channels/{chId}         { name, kind, description, categoryId, position, ownViewRank, viewRank, sendRank }
 * communities/{cid}/channels/{chId}/messages/{id}
 *                                           { authorId, text?, attachment?, streamLink?, replyTo?, reactions, createdAt, mediaAt? }
 * communities/{cid}/events/{eventId}        { title, description, startsAt, endsAt?, location?, createdBy, createdAt, going }
 *
 * firestore.rules enforces every permission. Listing queries carry
 * `where('viewRank', '<=', myRank)` so the rules can prove a member only
 * receives the categories and channels their role may see.
 *
 * Every write goes through the Firestore SDK, which applies it to open
 * listeners immediately and reverts it if the server refuses it.
 */
import {
  FieldPath, arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query,
  setDoc, updateDoc, where, writeBatch,
  type DocumentData, type DocumentReference, type DocumentSnapshot, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { CommunityRole, UploadOptions } from '../types';
import type {
  BannerStyle,
  CommunityCategory,
  CommunityChannel,
  CommunityEvent,
  CommunityMessage,
  CommunityPermissions,
  CommunityPrivacy,
  CommunityView,
  MediaAttachment,
  RoleRank,
  StreamLink,
} from '../models';
import { DEFAULT_PERMISSIONS } from '../lib/communityAccess';

export type MemberDocRole = CommunityRole | 'pending' | 'invited';
const FULL: MemberDocRole[] = ['owner', 'admin', 'moderator', 'member'];
const MESSAGE_WINDOW = 200;

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

const communityRef = (cid: string) => doc(db, 'communities', cid);
const memberRef = (cid: string, uid: string) => doc(db, 'communities', cid, 'members', uid);
const categoriesCol = (cid: string) => collection(db, 'communities', cid, 'categories');
const channelsCol = (cid: string) => collection(db, 'communities', cid, 'channels');
const messagesCol = (cid: string, chid: string) => collection(db, 'communities', cid, 'channels', chid, 'messages');
const eventsCol = (cid: string) => collection(db, 'communities', cid, 'events');

/** Firestore rejects `undefined` values, so drop them before writing. */
function clean<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

const rank = (v: unknown, fallback: RoleRank = 1): RoleRank => (v === 1 || v === 2 || v === 3 || v === 4 ? v : fallback);

/** Commits writes in small batches so each stays well inside the rules' document-access limits. */
async function commitInChunks(writes: ((batch: ReturnType<typeof writeBatch>) => void)[], size = 8): Promise<void> {
  for (let i = 0; i < writes.length; i += size) {
    const batch = writeBatch(db);
    writes.slice(i, i + size).forEach(w => w(batch));
    await batch.commit();
  }
}

// ─── Communities and members ─────────────────────────────────────────────────

interface MemberDoc { uid: string; role: MemberDocRole; joinedAt: number }

function toView(snap: DocumentSnapshot<DocumentData>, members: MemberDoc[], membersHidden = false): CommunityView {
  const x = snap.data() ?? {};
  const full = members.filter(m => FULL.includes(m.role));
  // The owner is always a member, even if their row is missing.
  if (x.ownerUid && !full.some(m => m.uid === x.ownerUid)) full.unshift({ uid: x.ownerUid, role: 'owner', joinedAt: x.createdAt ?? 0 });
  return {
    id: snap.id,
    title: x.title ?? 'Community',
    description: x.description ?? '',
    welcomeMessage: x.welcomeMessage ?? '',
    tag: x.tag ?? String(x.category ?? '').toUpperCase(),
    category: x.category ?? 'Community',
    iconSymbol: x.iconSymbol ?? '✦',
    colorScheme: x.colorScheme ?? 'blue',
    bannerStyle: (['aurora', 'grid', 'horizon', 'nebula'].includes(x.bannerStyle) ? x.bannerStyle : 'aurora') as BannerStyle,
    createdAt: x.createdAt ?? 0,
    ownerUid: x.ownerUid,
    privacy: x.privacy === 'private' ? 'private' : 'public',
    channels: [],
    rules: (x.rules ?? []) as string[],
    streamLinks: (x.streamLinks ?? []) as StreamLink[],
    permissions: { ...DEFAULT_PERMISSIONS, ...(x.permissions ?? {}) } as CommunityPermissions,
    featuredChannelIds: (x.featuredChannelIds ?? []) as string[],
    members: full.map(m => ({ communityId: snap.id, uid: m.uid, role: m.role as CommunityRole, joinedAt: m.joinedAt })),
    memberCount: full.length,
    joinRequests: members.filter(m => m.role === 'pending').map(m => m.uid),
    pendingInvites: members.filter(m => m.role === 'invited').map(m => m.uid),
    membersHidden,
    source: 'live',
  };
}

/**
 * Streams the 100 newest communities plus every community I belong to (or
 * was invited to, or asked to join), each with the member list I may read:
 * a public community's list, or a private one's once I am a member. For a
 * private community I'm not in, only my own row (invite or request) is known.
 */
export function subscribeCommunities(
  me: string,
  onChange: (communities: CommunityView[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const docs = new Map<string, DocumentSnapshot<DocumentData>>();
  const members = new Map<string, MemberDoc[]>();
  /** My own rows, any role. `settled` once the server has the write, so the rules will see it. */
  const myRows = new Map<string, MemberDoc & { settled: boolean }>();
  const memberUnsubs = new Map<string, () => void>();
  const memberRetries = new Map<string, number>();
  const docUnsubs = new Map<string, () => void>();
  let listed: string[] = [];
  let mine: string[] = [];
  let listReady = false;
  let mineReady = false;
  let stopped = false;

  const all = () => Array.from(new Set([...mine, ...listed]));
  /** Mirrors firestore.rules: a private community's member list is for its members only. */
  const canListMembers = (id: string) => {
    const row = myRows.get(id);
    if (row?.settled && FULL.includes(row.role)) return true;
    const snap = docs.get(id);
    return Boolean(snap?.exists() && snap.data()?.privacy !== 'private');
  };
  const emit = () => {
    if (!listReady || !mineReady || stopped) return;
    onChange(all().filter(id => docs.get(id)?.exists()).map(id => {
      const list = members.get(id);
      const own = myRows.get(id);
      return toView(docs.get(id)!, list ?? (own ? [own] : []), !list && !canListMembers(id));
    }));
  };

  const sync = () => {
    if (stopped) return;
    const wanted = new Set(all());
    const inList = new Set(listed);
    // Communities I belong to that fall outside the newest 100 get their own document listener.
    for (const id of mine) {
      if (inList.has(id) || docUnsubs.has(id)) continue;
      docUnsubs.set(id, onSnapshot(communityRef(id), snap => { docs.set(id, snap); sync(); }, err => onError?.(err)));
    }
    for (const [id, unsub] of docUnsubs) {
      if (inList.has(id) || !wanted.has(id)) { unsub(); docUnsubs.delete(id); }
    }
    for (const id of wanted) {
      if (!canListMembers(id)) {
        // Not (or no longer) allowed to read the list: left, or the community went private.
        memberUnsubs.get(id)?.();
        memberUnsubs.delete(id);
        members.delete(id);
        continue;
      }
      if (memberUnsubs.has(id)) continue;
      memberUnsubs.set(id, onSnapshot(
        collection(db, 'communities', id, 'members'),
        ms => {
          memberRetries.delete(id);
          members.set(id, ms.docs.map(m => ({ uid: m.id, role: (m.data().role ?? 'member') as MemberDocRole, joinedAt: m.data().joinedAt ?? 0 })));
          emit();
        },
        err => {
          memberUnsubs.delete(id);
          members.delete(id);
          if ((err as { code?: string }).code !== 'permission-denied') { onError?.(err); return; }
          // A change of access can reach this listener before the server applies it.
          const tries = (memberRetries.get(id) ?? 0) + 1;
          memberRetries.set(id, tries);
          if (tries <= 3) setTimeout(sync, 1500 * tries);
          emit();
        },
      ));
    }
    for (const [id, unsub] of memberUnsubs) {
      if (!wanted.has(id)) { unsub(); memberUnsubs.delete(id); members.delete(id); docs.delete(id); }
    }
    emit();
  };

  const unsubList = onSnapshot(
    query(collection(db, 'communities'), orderBy('createdAt', 'desc'), limit(100)),
    snap => {
      listed = snap.docs.map(d => d.id);
      snap.docs.forEach(d => docs.set(d.id, d));
      listReady = true;
      sync();
    },
    err => onError?.(err),
  );

  const unsubMine = onSnapshot(
    query(collectionGroup(db, 'members'), where('uid', '==', me)),
    // Metadata changes too: a row stops being "pending write" once the server has it.
    { includeMetadataChanges: true },
    snap => {
      myRows.clear();
      for (const d of snap.docs) {
        const id = d.ref.parent.parent?.id;
        if (!id) continue;
        const x = d.data();
        myRows.set(id, { uid: me, role: (x.role ?? 'member') as MemberDocRole, joinedAt: x.joinedAt ?? 0, settled: !d.metadata.hasPendingWrites });
      }
      mine = Array.from(myRows.keys());
      mineReady = true;
      sync();
    },
    err => {
      // Usually a missing collection-group index (firestore.indexes.json not deployed yet).
      // Fall back to the newest-100 list rather than failing the whole directory.
      console.warn('LegendLink: could not list your community memberships.', err);
      mineReady = true;
      sync();
    },
  );

  return () => {
    stopped = true;
    unsubList();
    unsubMine();
    memberUnsubs.forEach(u => u());
    docUnsubs.forEach(u => u());
    memberUnsubs.clear();
    docUnsubs.clear();
  };
}

// ─── Inside a community ──────────────────────────────────────────────────────

function toCategory(d: QueryDocumentSnapshot<DocumentData>): CommunityCategory {
  const x = d.data();
  return { id: d.id, name: x.name ?? 'Category', position: x.position ?? 0, viewRank: rank(x.viewRank) };
}

function toChannel(d: QueryDocumentSnapshot<DocumentData>): CommunityChannel {
  const x = d.data();
  return {
    id: d.id,
    name: x.name ?? 'channel',
    kind: ['text', 'announcements', 'media', 'streams'].includes(x.kind) ? x.kind : 'text',
    description: x.description ?? '',
    categoryId: x.categoryId ?? '',
    position: x.position ?? 0,
    ownViewRank: rank(x.ownViewRank),
    viewRank: rank(x.viewRank),
    sendRank: rank(x.sendRank),
  };
}

function toEvent(cid: string, d: QueryDocumentSnapshot<DocumentData>): CommunityEvent {
  const x = d.data();
  return {
    id: d.id,
    communityId: cid,
    title: x.title ?? 'Event',
    description: x.description ?? '',
    startsAt: x.startsAt ?? 0,
    endsAt: x.endsAt || undefined,
    location: x.location || undefined,
    createdBy: x.createdBy,
    createdAt: x.createdAt ?? 0,
    going: (x.going ?? []) as string[],
  };
}

function toMessage(cid: string, chid: string, d: QueryDocumentSnapshot<DocumentData>): CommunityMessage {
  const x = d.data();
  return {
    id: d.id,
    communityId: cid,
    channelId: chid,
    authorId: x.authorId,
    text: x.text || undefined,
    attachment: x.attachment || undefined,
    streamLink: x.streamLink || undefined,
    replyTo: x.replyTo || undefined,
    reactions: (x.reactions ?? {}) as Record<string, string[]>,
    createdAt: x.createdAt ?? 0,
    pending: d.metadata.hasPendingWrites || undefined,
  };
}

/**
 * Streams the categories and channels my rank may see, plus events.
 * Re-subscribe when my rank changes: the query bound is part of the permission proof.
 */
export function subscribeSpace(
  cid: string,
  myRank: number,
  handlers: {
    categories: (list: CommunityCategory[]) => void;
    channels: (list: CommunityChannel[]) => void;
    events: (list: CommunityEvent[]) => void;
    error: (err: Error) => void;
  },
): () => void {
  const unsubs: (() => void)[] = [];
  if (myRank >= 1) {
    unsubs.push(onSnapshot(query(categoriesCol(cid), where('viewRank', '<=', myRank)), s => handlers.categories(s.docs.map(toCategory)), handlers.error));
    unsubs.push(onSnapshot(query(channelsCol(cid), where('viewRank', '<=', myRank)), s => handlers.channels(s.docs.map(toChannel)), handlers.error));
  } else {
    handlers.categories([]);
    handlers.channels([]);
  }
  unsubs.push(onSnapshot(
    query(eventsCol(cid), orderBy('startsAt', 'desc'), limit(60)),
    s => handlers.events(s.docs.map(d => toEvent(cid, d))),
    // Events of a private community are for members only.
    () => handlers.events([]),
  ));
  return () => unsubs.forEach(u => u());
}

/** The newest messages of one channel (oldest first), including my unconfirmed writes. */
export function subscribeChannelMessages(
  cid: string,
  chid: string,
  onChange: (messages: CommunityMessage[]) => void,
  onError?: (err: Error) => void,
): () => void {
  return onSnapshot(
    query(messagesCol(cid, chid), orderBy('createdAt', 'desc'), limit(MESSAGE_WINDOW)),
    { includeMetadataChanges: true },
    snap => onChange(snap.docs.map(d => toMessage(cid, chid, d)).reverse()),
    err => onError?.(err),
  );
}

/** The latest few messages of a channel: used for unread markers and Community Home activity. */
export function subscribeChannelHeads(cid: string, chid: string, onChange: (messages: CommunityMessage[]) => void): () => void {
  return onSnapshot(
    query(messagesCol(cid, chid), orderBy('createdAt', 'desc'), limit(3)),
    snap => onChange(snap.docs.map(d => toMessage(cid, chid, d)).reverse()),
    () => onChange([]),
  );
}

/** Photos, videos and audio shared in the given (visible) channels, newest first. */
export async function fetchSharedMedia(cid: string, channelIds: string[]): Promise<CommunityMessage[]> {
  const pages = await Promise.all(channelIds.map(chid =>
    // orderBy on mediaAt also filters to messages that have media.
    getDocs(query(messagesCol(cid, chid), orderBy('mediaAt', 'desc'), limit(40)))
      .then(s => s.docs.map(d => toMessage(cid, chid, d)))
      .catch(() => [] as CommunityMessage[]),
  ));
  return pages.flat().filter(m => m.attachment).sort((a, b) => b.createdAt - a.createdAt);
}

// ─── Community profile ───────────────────────────────────────────────────────

export interface NewCommunity {
  title: string;
  description: string;
  welcomeMessage: string;
  category: string;
  privacy: CommunityPrivacy;
  iconSymbol: string;
  colorScheme: string;
  bannerStyle: BannerStyle;
  rules: string[];
}

function categoryData(c: CommunityCategory) {
  return { name: c.name, position: c.position, viewRank: c.viewRank };
}

function channelData(ch: CommunityChannel) {
  return {
    name: ch.name, kind: ch.kind, description: ch.description, categoryId: ch.categoryId, position: ch.position,
    ownViewRank: ch.ownViewRank, viewRank: ch.viewRank, sendRank: ch.sendRank,
  };
}

/**
 * Creates the community, then the owner's member row (the rules read the
 * community to allow it), then the starter categories and channels, then a
 * welcome announcement.
 */
export async function createCommunity(
  cid: string,
  input: NewCommunity,
  structure: { categories: CommunityCategory[]; channels: CommunityChannel[] },
): Promise<void> {
  const me = requireUid();
  const now = Date.now();
  await setDoc(communityRef(cid), {
    ...input,
    ownerUid: me,
    titleLower: input.title.toLowerCase(),
    tag: input.category.toUpperCase(),
    streamLinks: [],
    permissions: DEFAULT_PERMISSIONS,
    featuredChannelIds: structure.channels.filter(ch => ch.viewRank === 1 && ch.kind !== 'announcements').slice(0, 3).map(ch => ch.id),
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(memberRef(cid, me), { uid: me, role: 'owner', joinedAt: now });
  await commitInChunks([
    ...structure.categories.map(c => (b: ReturnType<typeof writeBatch>) => b.set(doc(categoriesCol(cid), c.id), { ...categoryData(c), createdAt: now })),
    ...structure.channels.map(ch => (b: ReturnType<typeof writeBatch>) => b.set(doc(channelsCol(cid), ch.id), { ...channelData(ch), createdAt: now, createdBy: me })),
  ]);
  const announcements = structure.channels.find(ch => ch.kind === 'announcements');
  if (announcements) {
    await setDoc(doc(messagesCol(cid, announcements.id)), {
      authorId: me, text: `Welcome to ${input.title}! ${input.welcomeMessage || 'Introduce yourself and say hello.'}`, reactions: {}, createdAt: now,
    });
  }
}

export async function updateCommunity(cid: string, updates: Record<string, unknown>): Promise<void> {
  requireUid();
  const data: Record<string, unknown> = { ...clean(updates), updatedAt: Date.now() };
  if (typeof updates.title === 'string') data.titleLower = updates.title.toLowerCase();
  if (typeof updates.category === 'string') data.tag = updates.category.toUpperCase();
  await updateDoc(communityRef(cid), data);
}

/**
 * Deletes a community and everything in it. Firestore does not cascade, so
 * the owner removes the contents first, the community document next and
 * their own owner row last (the rules allow that once the community is gone).
 */
export async function deleteCommunity(cid: string): Promise<void> {
  const me = requireUid();
  const refs: DocumentReference[] = [];
  const channels = await getDocs(query(channelsCol(cid), where('viewRank', '<=', 4)));
  for (const ch of channels.docs) {
    const msgs = await getDocs(messagesCol(cid, ch.id));
    msgs.docs.forEach(m => refs.push(m.ref));
    refs.push(ch.ref);
  }
  (await getDocs(query(categoriesCol(cid), where('viewRank', '<=', 4)))).docs.forEach(d => refs.push(d.ref));
  (await getDocs(eventsCol(cid))).docs.forEach(d => refs.push(d.ref));
  (await getDocs(collection(db, 'communities', cid, 'members'))).docs.forEach(d => { if (d.id !== me) refs.push(d.ref); });
  await commitInChunks(refs.map(ref => (b: ReturnType<typeof writeBatch>) => b.delete(ref)), 20);
  await deleteDoc(communityRef(cid));
  await deleteDoc(memberRef(cid, me)).catch(() => {});
}

// ─── Membership ──────────────────────────────────────────────────────────────

/** Join a public community, accept an invite, or ask to join a private one. */
export async function setMyMembership(cid: string, role: 'member' | 'pending'): Promise<void> {
  const me = requireUid();
  await setDoc(memberRef(cid, me), { uid: me, role, joinedAt: Date.now() }, { merge: true });
}

/** Leave, withdraw a request, or decline an invite. */
export async function removeMyMembership(cid: string): Promise<void> {
  const me = requireUid();
  await deleteDoc(memberRef(cid, me));
}

/** Change a role, or approve a join request (pending → member). */
export async function setMemberRole(cid: string, uid: string, role: CommunityRole): Promise<void> {
  requireUid();
  await updateDoc(memberRef(cid, uid), { role, joinedAt: Date.now() });
}

/** Remove a member, decline a request or revoke an invitation. */
export async function removeMember(cid: string, uid: string): Promise<void> {
  requireUid();
  await deleteDoc(memberRef(cid, uid));
}

export async function inviteMembers(cid: string, uids: string[]): Promise<void> {
  const me = requireUid();
  await commitInChunks(uids.map(uid => (b: ReturnType<typeof writeBatch>) => b.set(memberRef(cid, uid), { uid, role: 'invited', joinedAt: Date.now(), invitedBy: me })));
}

// ─── Categories and channels ─────────────────────────────────────────────────

export async function saveCategory(cid: string, category: CommunityCategory, channelUpdates: { id: string; viewRank: RoleRank }[] = []): Promise<void> {
  requireUid();
  // The category and the channels whose effective visibility follows it change together.
  const batch = writeBatch(db);
  batch.set(doc(categoriesCol(cid), category.id), categoryData(category), { merge: true });
  channelUpdates.forEach(u => batch.update(doc(channelsCol(cid), u.id), { viewRank: u.viewRank }));
  await batch.commit();
}

/** Deletes a category. Its channels move above the categories and keep their current visibility. */
export async function deleteCategory(cid: string, categoryId: string, channels: CommunityChannel[]): Promise<void> {
  requireUid();
  await commitInChunks([
    ...channels.map(ch => (b: ReturnType<typeof writeBatch>) => b.update(doc(channelsCol(cid), ch.id), { categoryId: '', ownViewRank: ch.viewRank, position: ch.position })),
  ]);
  await deleteDoc(doc(categoriesCol(cid), categoryId));
}

export async function saveChannel(cid: string, channel: CommunityChannel, isNew: boolean): Promise<void> {
  const me = requireUid();
  if (isNew) await setDoc(doc(channelsCol(cid), channel.id), { ...channelData(channel), createdAt: Date.now(), createdBy: me });
  else await updateDoc(doc(channelsCol(cid), channel.id), channelData(channel));
}

/** Deletes a channel and its messages. */
export async function deleteChannel(cid: string, chid: string): Promise<void> {
  requireUid();
  const msgs = await getDocs(messagesCol(cid, chid));
  await commitInChunks(msgs.docs.map(m => (b: ReturnType<typeof writeBatch>) => b.delete(m.ref)), 20);
  await deleteDoc(doc(channelsCol(cid), chid));
}

export interface PositionUpdate {
  collection: 'categories' | 'channels';
  id: string;
  position: number;
  categoryId?: string;
  viewRank?: RoleRank;
}

/** Writes new positions (and, for moved channels, category and visibility). */
export async function writePositions(cid: string, updates: PositionUpdate[]): Promise<void> {
  requireUid();
  await commitInChunks(updates.map(u => (b: ReturnType<typeof writeBatch>) => {
    const ref = doc(u.collection === 'categories' ? categoriesCol(cid) : channelsCol(cid), u.id);
    b.update(ref, clean({ position: u.position, categoryId: u.categoryId, viewRank: u.viewRank }));
  }));
}

// ─── Messages ────────────────────────────────────────────────────────────────

export function newMessageId(cid: string, chid: string): string {
  return doc(messagesCol(cid, chid)).id;
}

export async function uploadCommunityMedia(cid: string, file: File, options?: UploadOptions & { signal?: AbortSignal }) {
  if (import.meta.env.VITE_MEDIA_API_URL) {
    const { uploadToR2 } = await import('./r2Media');
    return uploadToR2(file, 'media', options);
  }
  const { uploadChatMedia } = await import('./storageService');
  return uploadChatMedia(file, `community_${cid}`, options);
}

export async function sendMessage(cid: string, chid: string, input: {
  id: string;
  text?: string;
  attachment?: MediaAttachment;
  streamLink?: StreamLink;
  replyTo?: CommunityMessage['replyTo'];
}): Promise<void> {
  const me = requireUid();
  const now = Date.now();
  await setDoc(doc(messagesCol(cid, chid), input.id), clean({
    authorId: me,
    text: input.text,
    attachment: input.attachment ? clean({ ...input.attachment }) : undefined,
    streamLink: input.streamLink,
    replyTo: input.replyTo ? clean({ ...input.replyTo }) : undefined,
    reactions: {},
    createdAt: now,
    mediaAt: input.attachment ? now : undefined,
  }));
}

export async function deleteMessage(cid: string, chid: string, mid: string): Promise<void> {
  requireUid();
  await deleteDoc(doc(messagesCol(cid, chid), mid));
}

export async function setReaction(cid: string, chid: string, mid: string, emoji: string, on: boolean): Promise<void> {
  const me = requireUid();
  await updateDoc(doc(messagesCol(cid, chid), mid), new FieldPath('reactions', emoji), on ? arrayUnion(me) : arrayRemove(me));
}

// ─── Events ──────────────────────────────────────────────────────────────────

export async function createEvent(cid: string, input: { id: string; title: string; description: string; startsAt: number; endsAt?: number; location?: string }): Promise<void> {
  const me = requireUid();
  await setDoc(doc(eventsCol(cid), input.id), clean({
    title: input.title,
    description: input.description,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    location: input.location,
    createdBy: me,
    createdAt: Date.now(),
    going: [me],
  }));
}

export async function deleteEvent(cid: string, eventId: string): Promise<void> {
  requireUid();
  await deleteDoc(doc(eventsCol(cid), eventId));
}

export async function setRsvp(cid: string, eventId: string, going: boolean): Promise<void> {
  const me = requireUid();
  await updateDoc(doc(eventsCol(cid), eventId), { going: going ? arrayUnion(me) : arrayRemove(me) });
}

export function newId(kind: 'categories' | 'channels' | 'events', cid: string): string {
  const col = kind === 'categories' ? categoriesCol(cid) : kind === 'channels' ? channelsCol(cid) : eventsCol(cid);
  return doc(col).id;
}
