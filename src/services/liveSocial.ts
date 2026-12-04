/**
 * Live Nexus Moments and Legend Flames on Firestore (frontend-owned, live mode only).
 *
 * Built strictly within IBM Bob's existing firestore.rules and indexes. No rule changes.
 *
 * Moments  moments/{id}: { ownerId, mediaUrl, mediaKind, mediaName, caption?, audience, storagePath,
 *          createdAt, expiresAt }. Audience is 'friends' or 'private': under Bob's rules any other
 *          value is readable by every signed-in user, so 'selected' is refused here. Only the owner
 *          may update a Moment, so views and reactions are not stored on it.
 *
 * Flames   flames/{uidA__uidB}: { participantIds, streakCount, currentStreak, bestStreak, lastCycleDate,
 *          contributions, days, startedAt, updatedAt }. The rules let `streakCount` only stay the same
 *          or grow by one per write, so it counts completed days (monotonic). `currentStreak` is the
 *          consecutive-day streak shown in the app. Streaks are computed by the clients; a server-side
 *          check (e.g. a Cloud Function) would be needed to make them tamper-proof.
 */
import {
  addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, runTransaction, setDoc, where,
  type DocumentData, type Query, type QueryDocumentSnapshot, type Transaction,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { MediaKind, MomentAudience, UploadOptions, UploadResult } from '../types';
import type { FlameDay, FlameStreak, NexusMoment } from '../models';
import { DAY, utcDateKey } from '../lib/util';

type Upload = UploadOptions & { signal?: AbortSignal };

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in again to continue.');
  return uid;
}

async function uploadMomentFile(file: File, options?: Upload): Promise<UploadResult> {
  if (import.meta.env.VITE_MEDIA_API_URL) {
    const { uploadToR2 } = await import('./r2Media');
    return uploadToR2(file, 'moments', options);
  }
  const { uploadMomentMedia } = await import('./storageService');
  return uploadMomentMedia(file, options);
}

// ─── Moments ──────────────────────────────────────────────────────────────────

function toMoment(d: QueryDocumentSnapshot<DocumentData>): NexusMoment {
  const x = d.data();
  return {
    id: d.id,
    ownerId: x.ownerId,
    mediaUrl: x.mediaUrl,
    mediaKind: x.mediaKind as MediaKind,
    mediaName: x.mediaName,
    caption: x.caption || undefined,
    audience: x.audience === 'private' ? 'private' : 'friends',
    createdAt: x.createdAt,
    expiresAt: x.expiresAt,
    reactions: {},
    viewerIds: [],
    source: 'live',
  };
}

export async function publishMoment(
  input: { file: File; caption?: string; audience: MomentAudience },
  options?: Upload,
): Promise<NexusMoment> {
  const ownerId = requireUid();
  if (input.audience !== 'friends' && input.audience !== 'private') {
    throw new Error('Custom audiences are not available yet. Share with friends or keep it private.');
  }
  const uploaded = await uploadMomentFile(input.file, options);
  const createdAt = Date.now();
  const data = {
    ownerId,
    mediaUrl: uploaded.url,
    mediaKind: uploaded.kind,
    mediaName: input.file.name,
    storagePath: uploaded.storagePath,
    audience: input.audience,
    createdAt,
    expiresAt: createdAt + DAY,
    ...(input.caption?.trim() ? { caption: input.caption.trim() } : {}),
  };
  const ref = await addDoc(collection(db, 'moments'), data);
  return { ...data, id: ref.id, caption: data.caption, reactions: {}, viewerIds: [], source: 'live' } as NexusMoment;
}

export async function deleteMoment(momentId: string): Promise<void> {
  requireUid();
  await deleteDoc(doc(db, 'moments', momentId));
}

/**
 * Streams my own Moments (active and archived) plus each friend's friends-audience Moments
 * (newest 20 per friend). Calls `onChange` with the combined list.
 */
export function subscribeMoments(
  me: string,
  friendIds: string[],
  onChange: (moments: NexusMoment[]) => void,
  onError?: (err: Error) => void,
): () => void {
  const buckets = new Map<string, NexusMoment[]>();
  const emit = () => onChange(Array.from(buckets.values()).flat());
  const listen = (key: string, q: Query<DocumentData>) => onSnapshot(
    q,
    snap => { buckets.set(key, snap.docs.map(toMoment)); emit(); },
    err => onError?.(err),
  );
  // Every query pins `audience`: the read rule branches on it, and Firestore rejects a list query
  // whose audience is open-ended (even for the owner's own Moments).
  const mine = (audience: 'friends' | 'private') => query(
    collection(db, 'moments'), where('ownerId', '==', me), where('audience', '==', audience), orderBy('expiresAt', 'desc'),
  );
  const unsubs = [
    listen('me:friends', mine('friends')),
    listen('me:private', mine('private')),
    ...friendIds.map(f => listen(f, query(
      collection(db, 'moments'),
      where('ownerId', '==', f),
      where('audience', '==', 'friends'),
      orderBy('expiresAt', 'desc'),
      limit(20),
    ))),
  ];
  return () => unsubs.forEach(u => u());
}

// ─── Flames ───────────────────────────────────────────────────────────────────

export const flameIdFor = (a: string, b: string) => [a, b].sort().join('__');

function lastDays(n: number, now = Date.now()): string[] {
  return Array.from({ length: n }, (_, i) => utcDateKey(now - (n - 1 - i) * DAY));
}

function toFlame(d: QueryDocumentSnapshot<DocumentData>, me: string): FlameStreak {
  const x = d.data();
  const participantIds = x.participantIds as [string, string];
  const friendId = participantIds.find(p => p !== me) ?? participantIds[0];
  const today = utcDateKey();
  const yesterday = utcDateKey(Date.now() - DAY);
  const alive = x.lastCycleDate === today || x.lastCycleDate === yesterday;
  const days = (x.days ?? {}) as Record<string, Record<string, boolean>>;
  const history: FlameDay[] = lastDays(14).map(date => ({ date, me: Boolean(days[date]?.[me]), them: Boolean(days[date]?.[friendId]) }));
  return {
    id: d.id,
    participantIds,
    friendId,
    streakCount: alive ? (x.currentStreak ?? 0) : 0,
    bestStreak: x.bestStreak ?? 0,
    lastCycleDate: x.lastCycleDate ?? '',
    contributions: (x.contributions ?? {}) as Record<string, string>,
    updatedAt: x.updatedAt ?? 0,
    startedAt: x.startedAt ?? x.updatedAt ?? Date.now(),
    history,
    pendingValidation: false,
    source: 'live',
  };
}

export function subscribeFlames(me: string, onChange: (flames: FlameStreak[]) => void, onError?: (err: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, 'flames'), where('participantIds', 'array-contains', me)),
    snap => onChange(snap.docs.map(d => toFlame(d, me))),
    err => onError?.(err),
  );
}

/**
 * Records that I sent a photo or video to `friendId` today. When both people have contributed in
 * the same UTC day, the day completes and the streak grows by one.
 */
export async function contributeFlame(friendId: string): Promise<void> {
  const me = requireUid();
  if (friendId === me) return;
  const ref = doc(db, 'flames', flameIdFor(me, friendId));
  const now = Date.now();
  const today = utcDateKey(now);
  const yesterday = utcDateKey(now - DAY);
  const keep = new Set(lastDays(14, now));
  const initial = {
    participantIds: [me, friendId].sort(),
    streakCount: 0,
    currentStreak: 0,
    bestStreak: 0,
    lastCycleDate: '',
    contributions: { [me]: today },
    days: { [today]: { [me]: true } },
    startedAt: now,
    updatedAt: now,
  };

  try {
    await runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists()) { tx.set(ref, initial); return; }
      applyContribution(tx, snap.data());
    });
  } catch (err) {
    // The read rule checks resource.data.participantIds, so a flame that doesn't exist yet can't be
    // read (permission-denied). The id is derived from both uids, so create it directly.
    if ((err as { code?: string }).code !== 'permission-denied') throw err;
    await setDoc(ref, initial);
  }

  function applyContribution(tx: Transaction, x: DocumentData) {
    const contributions = { ...(x.contributions ?? {}) } as Record<string, string>;
    if (contributions[me] === today) return;
    contributions[me] = today;

    const days: Record<string, Record<string, boolean>> = {};
    for (const [date, who] of Object.entries((x.days ?? {}) as Record<string, Record<string, boolean>>)) {
      if (keep.has(date)) days[date] = who;
    }
    days[today] = { ...(days[today] ?? {}), [me]: true };

    const update: Record<string, unknown> = { contributions, days, updatedAt: now };
    if (contributions[friendId] === today && x.lastCycleDate !== today) {
      const current = (x.lastCycleDate === yesterday ? (x.currentStreak ?? 0) : 0) + 1;
      update.streakCount = (x.streakCount ?? 0) + 1;
      update.currentStreak = current;
      update.bestStreak = Math.max(x.bestStreak ?? 0, current);
      update.lastCycleDate = today;
    }
    tx.update(ref, update);
  }
}
