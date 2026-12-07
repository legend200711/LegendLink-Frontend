/**
 * Friend walls — Firestore rules tests (walls/{owner}/…, reports/…).
 * Run with the Firestore emulator on 127.0.0.1:8080:
 *   NODE_OPTIONS=--experimental-vm-modules npx jest --config jest.config.cjs tests/wall.rules.test.ts
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
  type Firestore,
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

const OWNER = 'owner', FRIEND = 'friend', FRIEND2 = 'friend2', STRANGER = 'stranger';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-wall-rules-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    for (const [a, b] of [[OWNER, FRIEND], [OWNER, FRIEND2]]) {
      await setDoc(doc(db, 'users', a, 'friends', b), { since: 1 });
      await setDoc(doc(db, 'users', b, 'friends', a), { since: 1 });
    }
  });
});

const as = (uid: string): Firestore => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const post = (author: string, extra: Record<string, unknown> = {}) => ({
  ownerId: OWNER, authorId: author, occasion: 'birthday', text: 'Happy birthday!', mediaUrl: null, mediaKind: null,
  createdAt: serverTimestamp(), reactions: {}, ...extra,
});
async function seed(path: string, data: Record<string, unknown>) {
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
}
const stored = (author: string, extra: Record<string, unknown> = {}) => ({ ...post(author), createdAt: new Date(1000), ...extra });

describe('posting on a wall', () => {
  test('a friend posts text, a photo or a video on an open wall', async () => {
    await assertSucceeds(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), post(FRIEND)));
    await assertSucceeds(setDoc(doc(as(FRIEND), 'walls/owner/posts/p2'), post(FRIEND, { text: 'Our trip', occasion: 'memory', mediaUrl: 'https://cdn.example/x.jpg', mediaKind: 'image' })));
    await assertSucceeds(setDoc(doc(as(FRIEND), 'walls/owner/posts/p3'), post(FRIEND, { text: null, occasion: 'congrats', mediaUrl: 'https://cdn.example/x.mp4', mediaKind: 'video' })));
  });
  test('the owner posts on their own wall', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), 'walls/owner/posts/p1'), post(OWNER, { occasion: 'message' })));
  });
  test('strangers and signed-out people cannot post', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'walls/owner/posts/p1'), post(STRANGER)));
    await assertFails(setDoc(doc(as(STRANGER), 'walls/owner/pending/p1'), post(STRANGER)));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore() as unknown as Firestore, 'walls/owner/posts/p1'), post(FRIEND)));
  });
  test('cannot post as someone else, pre-fill reactions, back-date, or use a bad shape', async () => {
    const db = as(FRIEND);
    await assertFails(setDoc(doc(db, 'walls/owner/posts/a'), post(FRIEND2)));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/b'), post(FRIEND, { reactions: { [FRIEND]: '👍' } })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/c'), post(FRIEND, { createdAt: new Date(1) })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/d'), post(FRIEND, { occasion: 'party' })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/e'), post(FRIEND, { text: null })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/f'), post(FRIEND, { text: 'x'.repeat(2001) })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/g'), post(FRIEND, { mediaUrl: 'javascript:alert(1)', mediaKind: 'image' })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/h'), post(FRIEND, { mediaUrl: 'https://cdn.example/a.mp3', mediaKind: 'audio' })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/i'), post(FRIEND, { ownerId: FRIEND2 })));
    await assertFails(setDoc(doc(db, 'walls/owner/posts/j'), post(FRIEND, { pinned: true })));
  });
  test('posting turned off stops friends but not the owner', async () => {
    await seed('walls/owner', { allowPosts: false, requireApproval: false, updatedAt: new Date() });
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), post(FRIEND)));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/pending/p1'), post(FRIEND)));
    await assertSucceeds(setDoc(doc(as(OWNER), 'walls/owner/posts/p1'), post(OWNER)));
  });
  test('blocked people cannot post, from the wall block list or an app-wide block', async () => {
    await seed('walls/owner/private/blocked', { uids: [FRIEND] });
    await seed('users/owner/blocked/friend2', { blockedAt: 1 });
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), post(FRIEND)));
    await assertFails(setDoc(doc(as(FRIEND2), 'walls/owner/posts/p2'), post(FRIEND2)));
  });
});

describe('approval', () => {
  beforeEach(() => seed('walls/owner', { allowPosts: true, requireApproval: true, updatedAt: new Date() }));

  test('friends must go through the pending queue', async () => {
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), post(FRIEND)));
    await assertSucceeds(setDoc(doc(as(FRIEND), 'walls/owner/pending/p1'), post(FRIEND)));
  });
  test('pending posts are seen only by the owner and their author', async () => {
    await seed('walls/owner/pending/p1', stored(FRIEND));
    await assertSucceeds(getDoc(doc(as(OWNER), 'walls/owner/pending/p1')));
    await assertSucceeds(getDoc(doc(as(FRIEND), 'walls/owner/pending/p1')));
    await assertFails(getDoc(doc(as(FRIEND2), 'walls/owner/pending/p1')));
    await assertSucceeds(getDocs(query(collection(as(FRIEND), 'walls/owner/pending'), where('authorId', '==', FRIEND))));
    await assertFails(getDocs(collection(as(FRIEND2), 'walls/owner/pending')));
  });
  test('the owner approves by moving the post unchanged', async () => {
    await seed('walls/owner/pending/p1', stored(FRIEND));
    const db = as(OWNER);
    const data = (await getDoc(doc(db, 'walls/owner/pending/p1'))).data()!;
    const b = writeBatch(db);
    b.set(doc(db, 'walls/owner/posts/p1'), data);
    b.delete(doc(db, 'walls/owner/pending/p1'));
    await assertSucceeds(b.commit());
  });
  test('approval cannot alter the post or keep the pending copy, and only the owner approves', async () => {
    await seed('walls/owner/pending/p1', stored(FRIEND));
    const db = as(OWNER);
    const data = (await getDoc(doc(db, 'walls/owner/pending/p1'))).data()!;
    const altered = writeBatch(db);
    altered.set(doc(db, 'walls/owner/posts/p1'), { ...data, text: 'changed' });
    altered.delete(doc(db, 'walls/owner/pending/p1'));
    await assertFails(altered.commit());
    await assertFails(setDoc(doc(db, 'walls/owner/posts/p1'), data));
    const f = as(FRIEND);
    const self = writeBatch(f);
    self.set(doc(f, 'walls/owner/posts/p1'), data);
    self.delete(doc(f, 'walls/owner/pending/p1'));
    await assertFails(self.commit());
  });
  test('the owner declines and the author withdraws', async () => {
    await seed('walls/owner/pending/p1', stored(FRIEND));
    await seed('walls/owner/pending/p2', stored(FRIEND));
    await assertSucceeds(deleteDoc(doc(as(OWNER), 'walls/owner/pending/p1')));
    await assertFails(deleteDoc(doc(as(FRIEND2), 'walls/owner/pending/p2')));
    await assertSucceeds(deleteDoc(doc(as(FRIEND), 'walls/owner/pending/p2')));
  });
});

describe('privacy', () => {
  beforeEach(() => seed('walls/owner/posts/p1', stored(FRIEND)));
  test('the owner and friends read the wall; strangers do not', async () => {
    await assertSucceeds(getDoc(doc(as(OWNER), 'walls/owner/posts/p1')));
    await assertSucceeds(getDoc(doc(as(FRIEND2), 'walls/owner/posts/p1')));
    await assertFails(getDoc(doc(as(STRANGER), 'walls/owner/posts/p1')));
    await assertFails(getDocs(collection(as(STRANGER), 'walls/owner/posts')));
  });
  test('an unfriended author loses access', async () => {
    await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), 'users/friend/friends/owner')); });
    await assertFails(getDoc(doc(as(FRIEND), 'walls/owner/posts/p1')));
  });
  test('only the owner sees or changes wall settings privately', async () => {
    await assertSucceeds(setDoc(doc(as(OWNER), 'walls/owner'), { allowPosts: true, requireApproval: true, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner'), { allowPosts: true, requireApproval: false, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(OWNER), 'walls/owner'), { allowPosts: 'yes', requireApproval: true, updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(as(OWNER), 'walls/owner/private/blocked'), { uids: [STRANGER] }));
    await assertFails(getDoc(doc(as(FRIEND), 'walls/owner/private/blocked')));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/private/blocked'), { uids: [] }));
  });
  test('hidden posts are seen only by the owner and the author', async () => {
    await seed('walls/owner/hidden/h1', stored(FRIEND));
    await assertSucceeds(getDoc(doc(as(FRIEND), 'walls/owner/hidden/h1')));
    await assertFails(getDoc(doc(as(FRIEND2), 'walls/owner/hidden/h1')));
  });
});

describe('editing, deleting, hiding', () => {
  beforeEach(() => seed('walls/owner/posts/p1', stored(FRIEND)));
  test('only the author edits, and only the words and occasion', async () => {
    await assertSucceeds(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), { text: 'Edited', occasion: 'message', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(OWNER), 'walls/owner/posts/p1'), { text: 'Owner edit', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(FRIEND2), 'walls/owner/posts/p1'), { text: 'Hijack', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), { mediaUrl: 'https://evil.example/x.jpg', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), { authorId: FRIEND2, editedAt: serverTimestamp() }));
  });
  test('the author and the wall owner delete; others cannot', async () => {
    await assertFails(deleteDoc(doc(as(FRIEND2), 'walls/owner/posts/p1')));
    await assertSucceeds(deleteDoc(doc(as(OWNER), 'walls/owner/posts/p1')));
    await seed('walls/owner/posts/p2', stored(FRIEND));
    await assertSucceeds(deleteDoc(doc(as(FRIEND), 'walls/owner/posts/p2')));
  });
  test('the owner hides and unhides; nobody else can', async () => {
    const hide = (uid: string) => {
      const db = as(uid);
      return getDoc(doc(db, 'walls/owner/posts/p1')).then(s => {
        const b = writeBatch(db);
        b.set(doc(db, 'walls/owner/hidden/p1'), s.data()!);
        b.delete(doc(db, 'walls/owner/posts/p1'));
        return b.commit();
      });
    };
    await assertFails(hide(FRIEND2));
    await assertSucceeds(hide(OWNER));
    const db = as(OWNER);
    const data = (await getDoc(doc(db, 'walls/owner/hidden/p1'))).data()!;
    const b = writeBatch(db);
    b.set(doc(db, 'walls/owner/posts/p1'), data);
    b.delete(doc(db, 'walls/owner/hidden/p1'));
    await assertSucceeds(b.commit());
  });
});

describe('reactions', () => {
  beforeEach(() => seed('walls/owner/posts/p1', stored(FRIEND, { reactions: { [FRIEND2]: '🔥' } })));
  test('one reaction per person: set, change, remove your own', async () => {
    const db = as(OWNER);
    await assertSucceeds(updateDoc(doc(db, 'walls/owner/posts/p1'), { [`reactions.${OWNER}`]: '👍' }));
    await assertSucceeds(updateDoc(doc(db, 'walls/owner/posts/p1'), { [`reactions.${OWNER}`]: '🎉' }));
    await assertSucceeds(updateDoc(doc(db, 'walls/owner/posts/p1'), { [`reactions.${OWNER}`]: deleteField() }));
    expect((await getDoc(doc(db, 'walls/owner/posts/p1'))).data()!.reactions).toEqual({ [FRIEND2]: '🔥' });
  });
  test('cannot touch someone else’s reaction, use an unknown emoji, or react as a stranger', async () => {
    await assertFails(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), { [`reactions.${FRIEND2}`]: deleteField() }));
    await assertFails(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), { [`reactions.${FRIEND}`]: '💩' }));
    await assertFails(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1'), { reactions: { [FRIEND]: '👍', [FRIEND2]: '👍' } }));
    await assertFails(updateDoc(doc(as(STRANGER), 'walls/owner/posts/p1'), { [`reactions.${STRANGER}`]: '👍' }));
  });
});

describe('comments and replies', () => {
  const c = (author: string, extra: Record<string, unknown> = {}) => ({ authorId: author, text: 'Nice!', parentId: null, createdAt: serverTimestamp(), ...extra });
  beforeEach(() => seed('walls/owner/posts/p1', stored(FRIEND)));

  test('friends comment and reply one level deep', async () => {
    await assertSucceeds(setDoc(doc(as(FRIEND2), 'walls/owner/posts/p1/comments/c1'), c(FRIEND2)));
    await assertSucceeds(setDoc(doc(as(OWNER), 'walls/owner/posts/p1/comments/c2'), c(OWNER, { parentId: 'c1' })));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1/comments/c3'), c(FRIEND, { parentId: 'c2' })));
  });
  test('strangers, impostors, empty or oversized comments are refused', async () => {
    await assertFails(setDoc(doc(as(STRANGER), 'walls/owner/posts/p1/comments/c1'), c(STRANGER)));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1/comments/c1'), c(FRIEND2)));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1/comments/c1'), c(FRIEND, { text: '' })));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/p1/comments/c1'), c(FRIEND, { text: 'x'.repeat(1001) })));
    await assertFails(setDoc(doc(as(FRIEND), 'walls/owner/posts/nope/comments/c1'), c(FRIEND)));
  });
  test('a retry cannot duplicate a comment', async () => {
    await assertSucceeds(setDoc(doc(as(FRIEND2), 'walls/owner/posts/p1/comments/c1'), c(FRIEND2)));
    await assertFails(setDoc(doc(as(FRIEND2), 'walls/owner/posts/p1/comments/c1'), c(FRIEND2)));
  });
  test('authors edit their comments; authors and the owner delete them', async () => {
    await seed('walls/owner/posts/p1/comments/c1', { authorId: FRIEND2, text: 'hi', parentId: null, createdAt: new Date(1) });
    await assertSucceeds(updateDoc(doc(as(FRIEND2), 'walls/owner/posts/p1/comments/c1'), { text: 'hello', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(FRIEND), 'walls/owner/posts/p1/comments/c1'), { text: 'mine', editedAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as(FRIEND), 'walls/owner/posts/p1/comments/c1')));
    await assertSucceeds(deleteDoc(doc(as(OWNER), 'walls/owner/posts/p1/comments/c1')));
  });
  test('comments disappear from friends while the post is hidden', async () => {
    await seed('walls/owner/posts/p2/comments/c1', { authorId: FRIEND2, text: 'hi', parentId: null, createdAt: new Date(1) });
    await assertFails(getDocs(collection(as(FRIEND2), 'walls/owner/posts/p2/comments')));
    await assertSucceeds(getDocs(collection(as(OWNER), 'walls/owner/posts/p2/comments')));
    await assertSucceeds(getDocs(collection(as(FRIEND2), 'walls/owner/posts/p1/comments')));
    await assertFails(getDocs(collection(as(STRANGER), 'walls/owner/posts/p1/comments')));
  });
  test('a wall-blocked friend cannot comment', async () => {
    await seed('walls/owner/private/blocked', { uids: [FRIEND2] });
    await assertFails(setDoc(doc(as(FRIEND2), 'walls/owner/posts/p1/comments/c1'), c(FRIEND2)));
  });
});

describe('reports', () => {
  const r = (uid: string, extra: Record<string, unknown> = {}) => ({
    reporterUid: uid, kind: 'wall_post', ownerId: OWNER, postId: 'p1', commentId: null, targetId: 'p1', authorId: FRIEND, reason: 'spam', createdAt: serverTimestamp(), ...extra,
  });
  test('report once; nobody reads reports from the app', async () => {
    await assertSucceeds(setDoc(doc(as(FRIEND2), 'reports/friend2_p1'), r(FRIEND2)));
    await assertFails(setDoc(doc(as(FRIEND2), 'reports/friend2_p1'), r(FRIEND2)));
    await assertFails(getDoc(doc(as(FRIEND2), 'reports/friend2_p1')));
    await assertFails(setDoc(doc(as(FRIEND2), 'reports/someone_p1'), r(FRIEND2)));
    await assertFails(setDoc(doc(as(FRIEND2), 'reports/friend2_p2'), r(FRIEND2, { targetId: 'p2', reason: 'boring' })));
  });
});
