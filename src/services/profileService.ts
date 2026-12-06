/**
 * Legends Hangout Profile Service
 * Reads and updates user profiles in Firestore.
 */
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import { db, auth } from './firebase';
import type { UserProfile } from '../types';

// ─── Get any profile ──────────────────────────────────────────────────────────

export async function getProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}

// ─── Update own profile ───────────────────────────────────────────────────────

export async function updateProfile(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'avatarUrl'>>,
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('Not authorized to update this profile.');
  }
  await setDoc(doc(db, 'users', uid), {
    ...updates,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

// ─── Presence ─────────────────────────────────────────────────────────────────

export async function setPresence(uid: string, status: 'online' | 'offline'): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('Not authorized to set presence for another user.');
  }
  await setDoc(doc(db, 'users', uid), { presence: status }, { merge: true });
}
