/**
 * LegendLink — Firestore rules tests for Becoming Legends communities.
 *
 * Run against the Firestore emulator:
 *   firebase emulators:exec --only firestore "npx jest --config jest.config.cjs tests/communities.rules.test.ts"
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'legendlink-communities-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await testEnv.cleanup(); });
afterEach(async () => { await testEnv.clearFirestore(); });

const db = (uid: string) => testEnv.authenticatedContext(uid).firestore();
async function seed(path: string, data: object) {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
}
async function community(id: string, privacy: 'public' | 'private', owner = 'owner') {
  await seed(`communities/${id}`, { ownerUid: owner, title: 'Midnight Creators', privacy, createdAt: 1 });
  await seed(`communities/${id}/members/${owner}`, { uid: owner, role: 'owner', joinedAt: 1 });
}
const member = (uid: string, role: string) => ({ uid, role, joinedAt: Date.now() });

describe('communities', () => {
  test('anyone signed in can read and create their own', async () => {
    await community('c1', 'public');
    await assertSucceeds(getDoc(doc(db('alice'), 'communities/c1')));
    await assertSucceeds(setDoc(doc(db('alice'), 'communities/c2'), { ownerUid: 'alice', title: 'Alice Club', privacy: 'public', createdAt: 2 }));
    await assertFails(setDoc(doc(db('alice'), 'communities/c3'), { ownerUid: 'bob', title: 'Not mine', privacy: 'public', createdAt: 2 }));
  });

  test('owner and admins can edit, nobody can change the owner', async () => {
    await community('c1', 'public');
    await seed('communities/c1/members/adam', member('adam', 'admin'));
    await assertSucceeds(updateDoc(doc(db('owner'), 'communities/c1'), { title: 'Renamed' }));
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1'), { title: 'Renamed again' }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1'), { ownerUid: 'adam' }));
    await assertFails(updateDoc(doc(db('alice'), 'communities/c1'), { title: 'Hijacked' }));
    await assertFails(deleteDoc(doc(db('adam'), 'communities/c1')));
    await assertSucceeds(deleteDoc(doc(db('owner'), 'communities/c1')));
  });
});

describe('members', () => {
  test('creator can write their owner row after creating the community', async () => {
    await seed('communities/c1', { ownerUid: 'owner', title: 'New', privacy: 'public', createdAt: 1 });
    await assertSucceeds(setDoc(doc(db('owner'), 'communities/c1/members/owner'), member('owner', 'owner')));
  });

  test('joining a public community as a member, but not as staff', async () => {
    await community('c1', 'public');
    await assertSucceeds(setDoc(doc(db('alice'), 'communities/c1/members/alice'), member('alice', 'member')));
    await assertFails(setDoc(doc(db('bob'), 'communities/c1/members/bob'), member('bob', 'admin')));
    await assertFails(setDoc(doc(db('bob'), 'communities/c1/members/bob'), member('bob', 'owner')));
    await assertFails(setDoc(doc(db('bob'), 'communities/c1/members/carol'), member('carol', 'member')));
  });

  test('private community: request, invite and accept', async () => {
    await community('c1', 'private');
    await assertFails(setDoc(doc(db('alice'), 'communities/c1/members/alice'), member('alice', 'member')));
    await assertSucceeds(setDoc(doc(db('alice'), 'communities/c1/members/alice'), member('alice', 'pending')));
    // Owner approves.
    await assertSucceeds(setDoc(doc(db('owner'), 'communities/c1/members/alice'), member('alice', 'member')));
    // Invite → accept.
    await assertSucceeds(setDoc(doc(db('owner'), 'communities/c1/members/bob'), member('bob', 'invited')));
    await assertSucceeds(setDoc(doc(db('bob'), 'communities/c1/members/bob'), member('bob', 'member')));
  });

  test('admins manage members but cannot create admins', async () => {
    await community('c1', 'public');
    await seed('communities/c1/members/adam', member('adam', 'admin'));
    await seed('communities/c1/members/alice', member('alice', 'member'));
    await assertSucceeds(setDoc(doc(db('adam'), 'communities/c1/members/alice'), member('alice', 'moderator')));
    await assertFails(setDoc(doc(db('adam'), 'communities/c1/members/alice'), member('alice', 'admin')));
    await assertSucceeds(setDoc(doc(db('owner'), 'communities/c1/members/alice'), member('alice', 'admin')));
    await assertFails(deleteDoc(doc(db('adam'), 'communities/c1/members/owner')));
  });

  test('members can leave; others cannot remove them', async () => {
    await community('c1', 'public');
    await seed('communities/c1/members/alice', member('alice', 'member'));
    await assertFails(deleteDoc(doc(db('bob'), 'communities/c1/members/alice')));
    await assertSucceeds(deleteDoc(doc(db('alice'), 'communities/c1/members/alice')));
  });
});

describe('posts', () => {
  const post = (authorId: string, extra: object = {}) => ({ authorId, channelId: 'general', text: 'hi', createdAt: Date.now(), reactions: {}, ...extra });

  test('public posts are readable by everyone; private ones by members only', async () => {
    await community('pub', 'public');
    await community('priv', 'private');
    await seed('communities/priv/members/alice', member('alice', 'member'));
    await seed('communities/priv/members/pete', member('pete', 'pending'));
    await assertSucceeds(getDocs(collection(db('stranger'), 'communities/pub/posts')));
    await assertFails(getDocs(collection(db('stranger'), 'communities/priv/posts')));
    await assertFails(getDocs(collection(db('pete'), 'communities/priv/posts')));
    await assertSucceeds(getDocs(collection(db('alice'), 'communities/priv/posts')));
  });

  test('members post as themselves; announcements are staff-only', async () => {
    await community('c1', 'public');
    await seed('communities/c1/members/alice', member('alice', 'member'));
    await assertSucceeds(setDoc(doc(db('alice'), 'communities/c1/posts/p1'), post('alice')));
    await assertFails(setDoc(doc(db('alice'), 'communities/c1/posts/p2'), post('bob')));
    await assertFails(setDoc(doc(db('stranger'), 'communities/c1/posts/p3'), post('stranger')));
    await assertFails(setDoc(doc(db('alice'), 'communities/c1/posts/p4'), post('alice', { announcement: true })));
    await assertSucceeds(setDoc(doc(db('owner'), 'communities/c1/posts/p5'), post('owner', { announcement: true })));
  });

  test('members may only change reactions; authors and moderators may delete', async () => {
    await community('c1', 'public');
    await seed('communities/c1/members/alice', member('alice', 'member'));
    await seed('communities/c1/members/bob', member('bob', 'member'));
    await seed('communities/c1/members/mod', member('mod', 'moderator'));
    await seed('communities/c1/posts/p1', post('alice'));
    await seed('communities/c1/posts/p2', post('alice'));
    await assertSucceeds(updateDoc(doc(db('bob'), 'communities/c1/posts/p1'), { reactions: { '🔥': ['bob'] } }));
    await assertFails(updateDoc(doc(db('bob'), 'communities/c1/posts/p1'), { text: 'edited' }));
    await assertFails(deleteDoc(doc(db('bob'), 'communities/c1/posts/p1')));
    await assertSucceeds(deleteDoc(doc(db('alice'), 'communities/c1/posts/p1')));
    await assertSucceeds(deleteDoc(doc(db('mod'), 'communities/c1/posts/p2')));
  });
});
