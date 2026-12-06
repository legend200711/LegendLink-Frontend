/**
 * Live Nexus Moments on Firestore (frontend-owned, live mode only).
 *
 * Built strictly within IBM Bob's existing firestore.rules and indexes. No rule changes.
 *
 * Moments  moments/{id}: { ownerId, mediaUrl, mediaKind, mediaName, caption?, audience, storagePath,
 *          createdAt, expiresAt }. Audience is 'friends' or 'private': under Bob's rules any other
 *          value is readable by every signed-in user, so 'selected' is refused here. Only the owner
 *          may update a Moment, so views and reactions are not stored on it.
 *
 * Flames   superseded by Flame Streaks (src/features/flames, server-validated by firestore.rules).
 *          Existing flames/{id} documents are left untouched.
 */
import {
  addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, where,
  type DocumentData, type Query, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { MediaKind, MomentAudience, UploadOptions, UploadResult } from '../types';
import type { NexusMoment } from '../models';
import { DAY } from '../lib/util';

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
