/**
 * Legends Hangout Friends Service
 * Manages friend requests and friend lists in Firestore.
 *
 * Data layout:
 *   friendRequests/{requestId}  → FriendRequest
 *   users/{uid}/friends/{friendUid} → { uid, since }
 */
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  writeBatch,
  getDoc,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import type { FriendRequest, UserProfile } from '../types';

function requireAuth(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in.');
  return user.uid;
}

// ─── Send request ─────────────────────────────────────────────────────────────

export async function sendFriendRequest(toUid: string): Promise<void> {
  const fromUid = requireAuth();
  if (fromUid === toUid) throw new Error('You cannot add yourself.');

  // Firestore does not support two 'in' filters on different fields in a single
  // query. We run two separate queries — one per direction — and merge results.
  const [outgoing, incoming] = await Promise.all([
    getDocs(query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', fromUid),
      where('toUid', '==', toUid),
      where('status', '==', 'pending'),
    )),
    getDocs(query(
      collection(db, 'friendRequests'),
      where('fromUid', '==', toUid),
      where('toUid', '==', fromUid),
      where('status', '==', 'pending'),
    )),
  ]);
  if (!outgoing.empty || !incoming.empty) {
    throw new Error('A pending request already exists.');
  }

  await addDoc(collection(db, 'friendRequests'), {
    fromUid,
    toUid,
    status: 'pending',
    createdAt: serverTimestamp(),
  });
}

// ─── Respond to request ───────────────────────────────────────────────────────

export async function respondToFriendRequest(requestId: string, accept: boolean): Promise<void> {
  const uid = requireAuth();
  const reqRef = doc(db, 'friendRequests', requestId);
  const reqSnap = await getDoc(reqRef);
  if (!reqSnap.exists()) throw new Error('Request not found.');

  const req = reqSnap.data() as FriendRequest;
  if (req.toUid !== uid) throw new Error('Not authorized to respond to this request.');
  if (req.status !== 'pending') throw new Error('Request is no longer pending.');

  if (!accept) {
    await updateDoc(reqRef, { status: 'rejected' });
    return;
  }

  // Accept: mark request and create bilateral friend entries.
  const batch = writeBatch(db);
  batch.update(reqRef, { status: 'accepted' });
  const since = serverTimestamp();
  batch.set(doc(db, 'users', uid, 'friends', req.fromUid), { uid: req.fromUid, since });
  batch.set(doc(db, 'users', req.fromUid, 'friends', uid), { uid, since });
  await batch.commit();
}

// ─── List friends ─────────────────────────────────────────────────────────────

export async function listFriends(uid: string): Promise<UserProfile[]> {
  const snap = await getDocs(collection(db, 'users', uid, 'friends'));
  const friendUids = snap.docs.map(d => d.id);
  if (!friendUids.length) return [];

  const profiles = await Promise.all(
    friendUids.map(async (fuid) => {
      const profileSnap = await getDoc(doc(db, 'users', fuid));
      return profileSnap.exists() ? (profileSnap.data() as UserProfile) : null;
    }),
  );
  return profiles.filter(Boolean) as UserProfile[];
}

// ─── List incoming friend requests ────────────────────────────────────────────

export async function listFriendRequests(uid: string): Promise<FriendRequest[]> {
  const snap = await getDocs(
    query(
      collection(db, 'friendRequests'),
      where('toUid', '==', uid),
      where('status', '==', 'pending'),
    ),
  );
  return snap.docs.map(d => ({ id: d.id, ...d.data() } as FriendRequest));
}
