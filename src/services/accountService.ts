/**
 * Deleting your own account (live mode only).
 *
 * Order matters. The password is checked first. Then the profile, username and friendships go in one
 * all-or-nothing batch, so a refusal or a lost connection there changes nothing. Private data and groups follow,
 * and the sign-in goes last, so the whole thing can be repeated if it stops halfway.
 *
 * Kept: messages already sent, which belong to the other people's chats too, and the call history they share.
 */
import { EmailAuthProvider, deleteUser, reauthenticateWithCredential } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, query, updateDoc, where, writeBatch, type DocumentReference } from 'firebase/firestore';
import { auth, db } from './firebase';

const BATCH = 400;
const PRIVATE = ['chatPrefs', 'notifications', 'saved', 'blocked', 'communityInvites', 'posts'];

async function removeAll(refs: DocumentReference[]): Promise<void> {
  for (let i = 0; i < refs.length; i += BATCH) {
    const batch = writeBatch(db);
    refs.slice(i, i + BATCH).forEach(r => batch.delete(r));
    await batch.commit();
  }
}

async function leaveGroups(uid: string): Promise<void> {
  const chats = await getDocs(query(collection(db, 'conversations'), where('participantIds', 'array-contains', uid)));
  await Promise.allSettled(chats.docs.filter(d => d.data().kind === 'group').map(d => {
    const others = (d.data().participantIds as string[]).filter(p => p !== uid);
    const admins = ((d.data().adminIds ?? []) as string[]).filter(a => a !== uid);
    const wasAdmin = admins.length < (d.data().adminIds ?? []).length;
    // Never leave a group with nobody in charge.
    const adminIds = wasAdmin && !admins.length ? others.slice(0, 1) : admins;
    return updateDoc(d.ref, { participantIds: others, adminIds, updatedAt: Date.now() });
  }));
}

export async function deleteAccount(password: string): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw new Error('Sign in again to continue.');
  const { uid } = user;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') throw new Error('That password isn’t right.');
    throw err;
  }

  const [names, friends] = await Promise.all([
    getDocs(query(collection(db, 'usernames'), where('uid', '==', uid))),
    getDocs(collection(db, 'users', uid, 'friends')),
  ]);
  const links = friends.docs.flatMap(f => [f.ref, doc(db, 'users', f.id, 'friends', uid)]);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', uid));
  names.docs.forEach(n => batch.delete(n.ref));
  links.slice(0, BATCH).forEach(r => batch.delete(r));
  try {
    await batch.commit();
  } catch (err) {
    if ((err as { code?: string }).code === 'permission-denied') throw new Error('Deleting accounts isn’t switched on yet. Nothing was deleted.');
    throw err;
  }

  // From here on nobody can find the account. Tidy up what is left, without letting one failure stop the rest.
  const mine = (name: string, field: string) => getDocs(query(collection(db, name), where(field, '==', uid)));
  await Promise.allSettled([
    removeAll(links.slice(BATCH)),
    leaveGroups(uid),
    ...PRIVATE.map(async name => removeAll((await getDocs(collection(db, 'users', uid, name))).docs.map(d => d.ref))),
    mine('moments', 'ownerId').then(s => removeAll(s.docs.map(d => d.ref))),
    mine('friendRequests', 'fromUid').then(s => Promise.allSettled(s.docs.filter(d => d.data().status === 'pending').map(d => deleteDoc(d.ref)))),
    mine('friendRequests', 'toUid').then(s => Promise.allSettled(s.docs.filter(d => d.data().status === 'pending').map(d => updateDoc(d.ref, { status: 'rejected' })))),
  ]);

  await deleteUser(user);
}
