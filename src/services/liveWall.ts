/**
 * Friend walls on Firestore (live mode only). Every write here is checked by the rules in
 * firestore.rules ("Friend walls") and exercised in tests/wall.rules.test.ts.
 *
 *   walls/{owner}                         { allowPosts, requireApproval, updatedAt }
 *   walls/{owner}/private/blocked         { uids }       people blocked from this wall (owner only)
 *   walls/{owner}/posts/{id}              published posts (owner + owner's friends)
 *   walls/{owner}/posts/{id}/comments/{id}  comments; replies carry parentId
 *   walls/{owner}/pending/{id}            waiting for approval (owner + author)
 *   walls/{owner}/hidden/{id}             hidden by the owner (owner + author)
 *   reports/{reporter_target}             write-only reports
 *
 * Queries use only automatic single-field indexes, so nothing needs deploying besides the rules.
 * Media is uploaded through the same path as feed posts (uploadSharedMedia).
 */
import {
  arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp,
  setDoc, updateDoc, where, writeBatch, type DocumentData, type DocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import { uploadSharedMedia } from './liveHangout';
import type { UploadOptions } from '../types';
import type { HangoutNotificationKind, WallComment, WallOccasion, WallPost, WallPostState, WallSettings } from '../models';
import { checkWallMedia, DEFAULT_WALL_SETTINGS, WALL_REACTIONS, type WallReportReason } from '../features/wall/wallModel';

type Unsub = () => void;

/** My display name, used in the notifications I send (set by the wall screens). */
let actorName = '';
export function setWallActorName(name: string): void { actorName = name; }
const myName = () => actorName || auth.currentUser?.displayName || 'A friend';
const COLL: Record<WallPostState, string> = { published: 'posts', pending: 'pending', hidden: 'hidden' };

function me(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

const millis = (v: unknown): number => (typeof v === 'number' ? v : (v as { toMillis?: () => number })?.toMillis?.() ?? Date.now());
const optMillis = (v: unknown): number | undefined => (v == null ? undefined : millis(v));

function toPost(d: DocumentSnapshot<DocumentData>, state: WallPostState): WallPost {
  const x = d.data() ?? {};
  const reactions: Record<string, string> = {};
  for (const [uid, e] of Object.entries((x.reactions ?? {}) as Record<string, unknown>)) if (typeof e === 'string') reactions[uid] = e;
  return {
    id: d.id, ownerId: x.ownerId, authorId: x.authorId, occasion: x.occasion ?? 'message',
    text: typeof x.text === 'string' && x.text ? x.text : undefined,
    mediaUrl: typeof x.mediaUrl === 'string' ? x.mediaUrl : undefined,
    mediaKind: x.mediaKind === 'image' || x.mediaKind === 'video' ? x.mediaKind : undefined,
    createdAt: millis(x.createdAt), editedAt: optMillis(x.editedAt), reactions, state,
  };
}

const postRef = (p: Pick<WallPost, 'ownerId' | 'id' | 'state'>) => doc(db, 'walls', p.ownerId, COLL[p.state], p.id);

/** One notification per action: a fixed id means a repeat is refused instead of duplicated. */
async function notifyOnce(id: string, toUid: string, kind: HangoutNotificationKind, title: string, body: string, route: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid || toUid === uid) return;
  await setDoc(doc(db, 'users', toUid, 'notifications', id), {
    fromUid: uid, kind, title: title.slice(0, 140), body: body.slice(0, 280), route, createdAt: Date.now(), read: false,
  }).catch(() => { /* already sent, or notifications not allowed: never block the action */ });
}

const wallRoute = (owner: string) => `/people/${encodeURIComponent(owner)}/wall`;
const ownWallRoute = '/profile/wall';

// ─── Settings ────────────────────────────────────────────────────────────────

export function subscribeWallSettings(owner: string, onChange: (s: WallSettings) => void): Unsub {
  return onSnapshot(doc(db, 'walls', owner), snap => {
    const x = snap.data();
    onChange({
      allowPosts: typeof x?.allowPosts === 'boolean' ? x.allowPosts : DEFAULT_WALL_SETTINGS.allowPosts,
      requireApproval: typeof x?.requireApproval === 'boolean' ? x.requireApproval : DEFAULT_WALL_SETTINGS.requireApproval,
    });
  }, () => onChange(DEFAULT_WALL_SETTINGS));
}

export async function saveWallSettings(s: WallSettings): Promise<void> {
  await setDoc(doc(db, 'walls', me()), { allowPosts: s.allowPosts, requireApproval: s.requireApproval, updatedAt: serverTimestamp() });
}

export function subscribeWallBlocked(onChange: (uids: string[]) => void): Unsub {
  return onSnapshot(doc(db, 'walls', me(), 'private', 'blocked'), snap => onChange((snap.data()?.uids as string[] | undefined) ?? []), () => onChange([]));
}

/** Stop (or allow again) one person posting, commenting and reacting on my wall. */
export async function setWallBlocked(uid: string, blocked: boolean): Promise<void> {
  await setDoc(doc(db, 'walls', me(), 'private', 'blocked'), { uids: blocked ? arrayUnion(uid) : arrayRemove(uid) }, { merge: true });
}

// ─── Reading posts ───────────────────────────────────────────────────────────

/** Published posts on a wall, newest first. Raise `max` to load more. */
export function subscribeWallPosts(owner: string, max: number, onChange: (posts: WallPost[], more: boolean) => void, onError?: (e: Error) => void): Unsub {
  return onSnapshot(query(collection(db, 'walls', owner, 'posts'), orderBy('createdAt', 'desc'), limit(max + 1)),
    snap => onChange(snap.docs.slice(0, max).map(d => toPost(d, 'published')), snap.docs.length > max),
    e => onError?.(e));
}

/** The owner's approval queue and hidden posts. */
export function subscribeOwnerQueue(state: 'pending' | 'hidden', onChange: (posts: WallPost[]) => void): Unsub {
  return onSnapshot(query(collection(db, 'walls', me(), COLL[state]), orderBy('createdAt', 'desc'), limit(100)),
    snap => onChange(snap.docs.map(d => toPost(d, state))), () => onChange([]));
}

/** My own posts on someone's wall that are waiting for approval or were hidden. */
export function subscribeMyHeldPosts(owner: string, onChange: (posts: WallPost[]) => void): Unsub {
  const uid = me();
  const lists: Partial<Record<'pending' | 'hidden', WallPost[]>> = {};
  const emit = () => onChange([...(lists.pending ?? []), ...(lists.hidden ?? [])].sort((a, b) => b.createdAt - a.createdAt));
  const unsubs = (['pending', 'hidden'] as const).map(state => onSnapshot(
    query(collection(db, 'walls', owner, COLL[state]), where('authorId', '==', uid), limit(50)),
    snap => { lists[state] = snap.docs.map(d => toPost(d, state)); emit(); },
    () => { lists[state] = []; emit(); },
  ));
  return () => unsubs.forEach(u => u());
}

/** Recent published posts from several walls (mine and my friends'), for the home feed. */
export function subscribeFeedWalls(owners: string[], perWall: number, onChange: (posts: WallPost[]) => void): Unsub {
  const unique = Array.from(new Set(owners));
  const buckets = new Map<string, WallPost[]>();
  const answered = new Set<string>();
  // Wait until every wall has answered once, so a growing page never flickers half-empty.
  const emit = () => { if (answered.size === unique.length) onChange(Array.from(buckets.values()).flat().sort((a, b) => b.createdAt - a.createdAt)); };
  const unsubs = unique.map(o => onSnapshot(
    query(collection(db, 'walls', o, 'posts'), orderBy('createdAt', 'desc'), limit(perWall)),
    snap => { answered.add(o); buckets.set(o, snap.docs.map(d => toPost(d, 'published'))); emit(); },
    () => { answered.add(o); buckets.delete(o); emit(); },
  ));
  if (!unsubs.length) onChange([]);
  return () => unsubs.forEach(u => u());
}

// ─── Writing posts ───────────────────────────────────────────────────────────

export interface NewWallPost { occasion: WallOccasion; text?: string; file?: File }

/**
 * Posts on a wall. A friend's post goes straight on the wall, or into the owner's approval
 * queue when they asked to approve posts first. Returns where it went.
 */
export async function createWallPost(owner: string, input: NewWallPost, settings: WallSettings, options?: UploadOptions & { signal?: AbortSignal }): Promise<WallPostState> {
  const uid = me();
  const text = input.text?.trim().slice(0, 2000) || null;
  if (!text && !input.file) throw new Error('Write something or add a photo or video.');
  let media: { url: string; kind: 'image' | 'video' } | null = null;
  if (input.file) {
    const kind = checkWallMedia(input.file);
    const up = await uploadSharedMedia(input.file, `wall_${owner}`, options);
    media = { url: up.url, kind };
  }
  const state: WallPostState = owner !== uid && settings.requireApproval ? 'pending' : 'published';
  const ref = doc(collection(db, 'walls', owner, COLL[state]));
  await setDoc(ref, {
    ownerId: owner, authorId: uid, occasion: input.occasion, text,
    mediaUrl: media?.url ?? null, mediaKind: media?.kind ?? null, createdAt: serverTimestamp(), reactions: {},
  });
  const me_ = myName();
  const preview = text ?? (media?.kind === 'video' ? 'Shared a video' : 'Shared a photo');
  if (state === 'pending') await notifyOnce(`wall_${ref.id}`, owner, 'wall_pending', `${me_} wants to post on your wall`, preview, `${ownWallRoute}/pending`);
  else await notifyOnce(`wall_${ref.id}`, owner, 'wall_post', `${me_} posted on your wall`, preview, ownWallRoute);
  return state;
}

export async function editWallPost(post: WallPost, text: string, occasion: WallOccasion): Promise<void> {
  const t = text.trim().slice(0, 2000) || null;
  if (!t && !post.mediaUrl) throw new Error('A post needs words or a photo or video.');
  await updateDoc(postRef(post), { text: t, occasion, editedAt: serverTimestamp() });
}

export async function deleteWallPost(post: WallPost): Promise<void> {
  await deleteDoc(postRef(post));
  // The wall's owner also clears the comments, so nothing is left behind.
  if (post.ownerId === auth.currentUser?.uid && post.state !== 'pending') {
    const snap = await getDocs(commentsOf(post)).catch(() => null);
    if (snap && !snap.empty) {
      const b = writeBatch(db);
      snap.docs.slice(0, 450).forEach(d => b.delete(d.ref));
      await b.commit().catch(() => {});
    }
  }
}

/** Owner only: move a post between published, pending and hidden (unchanged, in one batch). */
async function moveWallPost(post: WallPost, to: WallPostState): Promise<void> {
  if (post.ownerId !== me()) throw new Error('Only the wall’s owner can do that.');
  const from = postRef(post);
  const target = doc(db, 'walls', post.ownerId, COLL[to], post.id);
  const snap = await getDoc(from);
  if (!snap.exists()) throw new Error('This post is no longer there.');
  const b = writeBatch(db);
  b.set(target, snap.data());
  b.delete(from);
  await b.commit();
}

export async function approveWallPost(post: WallPost): Promise<void> {
  await moveWallPost(post, 'published');
}
export const hideWallPost = (post: WallPost) => moveWallPost(post, 'hidden');
export const unhideWallPost = (post: WallPost) => moveWallPost(post, 'published');

// ─── Reactions ───────────────────────────────────────────────────────────────

/** Sets my one reaction (or removes it with null). Returns the new reaction. */
export async function setWallReaction(post: WallPost, emoji: string | null): Promise<string | null> {
  const uid = me();
  if (emoji !== null && !WALL_REACTIONS.some(r => r.emoji === emoji)) throw new Error('That reaction isn’t available.');
  await updateDoc(postRef(post), { [`reactions.${uid}`]: emoji === null ? deleteField() : emoji });
  if (emoji) {
    const name = myName();
    await notifyOnce(`wallreact_${post.id}_${uid}`, post.ownerId, 'wall_reaction', `${name} reacted ${emoji} to a post on your wall`, post.text?.slice(0, 120) ?? 'A post on your wall', ownWallRoute);
  }
  return emoji;
}

// ─── Comments and replies ────────────────────────────────────────────────────

const commentsOf = (post: Pick<WallPost, 'ownerId' | 'id'>) => collection(db, 'walls', post.ownerId, 'posts', post.id, 'comments');

export function subscribeWallComments(post: Pick<WallPost, 'ownerId' | 'id'>, onChange: (c: WallComment[]) => void): Unsub {
  return onSnapshot(query(commentsOf(post), orderBy('createdAt', 'asc'), limit(300)), snap => onChange(snap.docs.map(d => {
    const x = d.data();
    return { id: d.id, authorId: x.authorId, text: x.text ?? '', parentId: typeof x.parentId === 'string' ? x.parentId : null, createdAt: millis(x.createdAt), editedAt: optMillis(x.editedAt) };
  })), () => onChange([]));
}

export async function addWallComment(post: WallPost, text: string, parent?: WallComment | null): Promise<void> {
  const uid = me();
  const t = text.trim().slice(0, 1000);
  if (!t) throw new Error('Write a comment first.');
  const ref = doc(commentsOf(post));
  await setDoc(ref, { authorId: uid, text: t, parentId: parent?.id ?? null, createdAt: serverTimestamp() });
  const name = myName();
  await notifyOnce(`wallcmt_${ref.id}`, post.ownerId, 'wall_comment', `${name} commented on a post on your wall`, t, ownWallRoute);
  if (parent && parent.authorId !== post.ownerId) {
    await notifyOnce(`wallreply_${ref.id}`, parent.authorId, 'reply', `${name} replied to your comment`, t, wallRoute(post.ownerId));
  }
}

export async function editWallComment(post: WallPost, comment: WallComment, text: string): Promise<void> {
  const t = text.trim().slice(0, 1000);
  if (!t) throw new Error('A comment can’t be empty.');
  await updateDoc(doc(commentsOf(post), comment.id), { text: t, editedAt: serverTimestamp() });
}

export async function deleteWallComment(post: WallPost, comment: WallComment): Promise<void> {
  await deleteDoc(doc(commentsOf(post), comment.id));
}

// ─── Reports ─────────────────────────────────────────────────────────────────

/** Reports a post or comment once. Returns false if you had already reported it. */
export async function reportWall(post: WallPost, reason: WallReportReason, comment?: WallComment): Promise<boolean> {
  const uid = me();
  const targetId = comment ? `${post.id}_${comment.id}` : post.id;
  try {
    await setDoc(doc(db, 'reports', `${uid}_${targetId}`), {
      reporterUid: uid, kind: comment ? 'wall_comment' : 'wall_post', ownerId: post.ownerId, postId: post.id,
      commentId: comment?.id ?? null, targetId, authorId: comment?.authorId ?? post.authorId, reason, createdAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if ((err as { code?: string }).code === 'permission-denied') return false;
    throw err;
  }
}
