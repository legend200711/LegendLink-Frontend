/**
 * Legends Hangout Auth Service
 * Wraps Firebase Authentication.
 * Registration also provisions a Firestore user profile and reserves the username.
 */
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  sendPasswordResetEmail,
  onAuthStateChanged as fbOnAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  doc,
  setDoc,
  getDoc,
  serverTimestamp,
  runTransaction,
  collection,
  query,
  where,
  getDocs,
  limit,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import type { UserProfile } from '../types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function sanitizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
}

function mapFirebaseUser(fbUser: User, profile: UserProfile): UserProfile {
  return {
    uid: fbUser.uid,
    username: profile.username,
    displayName: profile.displayName,
    avatarUrl: profile.avatarUrl,
    bio: profile.bio,
    presence: 'online',
    createdAt: profile.createdAt,
  };
}

// ─── Username availability ────────────────────────────────────────────────────

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const clean = sanitizeUsername(username);
  if (!clean || clean.length < 3) return false;
  const snap = await getDoc(doc(db, 'usernames', clean));
  return !snap.exists();
}

// ─── Registration ─────────────────────────────────────────────────────────────

export async function register(
  email: string,
  password: string,
  username: string,
  displayName: string,
): Promise<UserProfile> {
  const cleanUsername = sanitizeUsername(username);
  if (!cleanUsername || cleanUsername.length < 3) {
    throw new Error('Username must be at least 3 characters (letters, numbers, underscores only).');
  }

  // Create the Firebase Auth account first.
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  const { uid } = credential.user;

  const now = Date.now();
  const profile: UserProfile = {
    uid,
    username: cleanUsername,
    displayName: displayName.trim() || cleanUsername,
    presence: 'online',
    createdAt: now,
  };

  // Write the profile and reserve the username atomically.
  try {
    await runTransaction(db, async (tx) => {
      const usernameRef = doc(db, 'usernames', cleanUsername);
      const existing = await tx.get(usernameRef);
      if (existing.exists()) {
        throw new Error('Username is already taken. Choose another.');
      }
      tx.set(doc(db, 'users', uid), {
        ...profile,
        serverCreatedAt: serverTimestamp(),
      });
      tx.set(usernameRef, { uid, reservedAt: serverTimestamp() });
    });
  } catch (err) {
    // Clean up the Auth account if profile provisioning failed.
    await credential.user.delete();
    throw err;
  }

  return profile;
}

// ─── Sign in ──────────────────────────────────────────────────────────────────

export async function signIn(email: string, password: string): Promise<UserProfile> {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  const snap = await getDoc(doc(db, 'users', credential.user.uid));
  if (!snap.exists()) throw new Error('User profile not found.');
  return mapFirebaseUser(credential.user, snap.data() as UserProfile);
}

// ─── Sign out ─────────────────────────────────────────────────────────────────

export async function signOut(): Promise<void> {
  const user = auth.currentUser;
  if (user) {
    // Set presence to offline before signing out.
    await setDoc(doc(db, 'users', user.uid), { presence: 'offline' }, { merge: true }).catch(() => {});
  }
  await fbSignOut(auth);
}

// ─── Password reset ───────────────────────────────────────────────────────────

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

// ─── Current user (sync) ──────────────────────────────────────────────────────

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}

// ─── Auth state listener ──────────────────────────────────────────────────────

/**
 * Calls `callback` immediately with the resolved profile (or null),
 * and again on every subsequent auth state change.
 * Returns an unsubscribe function.
 */
export function onAuthStateChanged(callback: (user: UserProfile | null) => void): () => void {
  return fbOnAuthStateChanged(auth, async (fbUser) => {
    if (!fbUser) {
      callback(null);
      return;
    }
    try {
      const snap = await getDoc(doc(db, 'users', fbUser.uid));
      if (snap.exists()) {
        callback(mapFirebaseUser(fbUser, snap.data() as UserProfile));
      } else {
        callback(null);
      }
    } catch {
      callback(null);
    }
  });
}

// ─── Username search ──────────────────────────────────────────────────────────

export async function findUsersByUsername(prefix: string): Promise<UserProfile[]> {
  const clean = sanitizeUsername(prefix);
  if (!clean) return [];
  const q = query(
    collection(db, 'users'),
    where('username', '>=', clean),
    where('username', '<=', clean + '\uf8ff'),
    limit(10),
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => d.data() as UserProfile);
}
