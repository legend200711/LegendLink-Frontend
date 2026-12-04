/**
 * LegendLink — Firestore rules tests for community spaces.
 *
 * Run against the Firestore emulator:
 *   firebase emulators:exec --only firestore "npx jest --config jest.config.cjs tests/communities.rules.test.ts"
 *
 * Ranks: 1 member · 2 moderator · 3 admin · 4 owner.
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  arrayRemove, arrayUnion, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, orderBy, query, setDoc,
  updateDoc, where, writeBatch, FieldPath,
} from 'firebase/firestore';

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
const anon = () => testEnv.unauthenticatedContext().firestore();

async function seed(path: string, data: object) {
  await testEnv.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
}

const DEFAULT_PERMS = { editProfile: 3, manageChannels: 3, manageMembers: 3, invite: 1, createEvents: 2, moderateMessages: 2, uploadMedia: 1 };
const member = (uid: string, role: string) => ({ uid, role, joinedAt: Date.now() });
const channelDoc = (name: string, categoryId: string, viewRank: number, sendRank = 1, position = 0) =>
  ({ name, kind: 'text', description: '', categoryId, position, ownViewRank: viewRank, viewRank, sendRank, createdAt: 1 });
const message = (authorId: string, text = 'hello') => ({ authorId, text, reactions: {}, createdAt: Date.now() });

/**
 * c1: public by default. owner, adam (admin), mia (moderator), mo (member).
 * Categories: info (1), general (1), staff (2), admins (3).
 * Channels: announcements (info, send 3), general (general), mods (staff, 2), admin-room (admins, 3).
 */
async function space(privacy: 'public' | 'private' = 'public', permissions: Partial<typeof DEFAULT_PERMS> = {}) {
  await seed('communities/c1', { ownerUid: 'owner', title: 'Midnight Creators', privacy, permissions: { ...DEFAULT_PERMS, ...permissions }, createdAt: 1 });
  await seed('communities/c1/members/owner', member('owner', 'owner'));
  await seed('communities/c1/members/adam', member('adam', 'admin'));
  await seed('communities/c1/members/mia', member('mia', 'moderator'));
  await seed('communities/c1/members/mo', member('mo', 'member'));
  await seed('communities/c1/categories/info', { name: 'Information', position: 0, viewRank: 1 });
  await seed('communities/c1/categories/general', { name: 'General', position: 1, viewRank: 1 });
  await seed('communities/c1/categories/staff', { name: 'Staff', position: 2, viewRank: 2 });
  await seed('communities/c1/categories/admins', { name: 'Admins', position: 3, viewRank: 3 });
  await seed('communities/c1/channels/announcements', { ...channelDoc('announcements', 'info', 1, 3), kind: 'announcements' });
  await seed('communities/c1/channels/general', channelDoc('general-chat', 'general', 1));
  await seed('communities/c1/channels/mods', channelDoc('moderators', 'staff', 2, 1));
  await seed('communities/c1/channels/admin-room', channelDoc('admin-room', 'admins', 3, 1));
}

const visibleChannels = (uid: string, rank: number) =>
  getDocs(query(collection(db(uid), 'communities/c1/channels'), where('viewRank', '<=', rank)));
const visibleCategories = (uid: string, rank: number) =>
  getDocs(query(collection(db(uid), 'communities/c1/categories'), where('viewRank', '<=', rank)));

// ─── Community profile ────────────────────────────────────────────────────────

describe('community profile', () => {
  test('anyone signed in can read and create their own', async () => {
    await space();
    await assertSucceeds(getDoc(doc(db('alice'), 'communities/c1')));
    await assertFails(getDoc(doc(anon(), 'communities/c1')));
    await assertSucceeds(setDoc(doc(db('alice'), 'communities/c2'), { ownerUid: 'alice', title: 'Alice Club', privacy: 'public', permissions: DEFAULT_PERMS, createdAt: 2 }));
    await assertFails(setDoc(doc(db('alice'), 'communities/c3'), { ownerUid: 'bob', title: 'Not mine', privacy: 'public', createdAt: 2 }));
    await assertFails(setDoc(doc(db('alice'), 'communities/c4'), { ownerUid: 'alice', title: 'Bad perms', privacy: 'public', permissions: { invite: 9 }, createdAt: 2 }));
    await assertFails(setDoc(doc(db('alice'), 'communities/c5'), { ownerUid: 'alice', title: 'Bad perms', privacy: 'public', permissions: { superpower: 1 }, createdAt: 2 }));
  });

  test('editProfile decides who edits; privacy and permissions need an admin', async () => {
    await space();
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1'), { title: 'Renamed by admin' }));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1'), { title: 'Moderator rename' }));
    await assertFails(updateDoc(doc(db('mo'), 'communities/c1'), { title: 'Member rename' }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1'), { ownerUid: 'adam' }));

    await seed('communities/c1', { ownerUid: 'owner', title: 'Midnight Creators', privacy: 'public', permissions: { ...DEFAULT_PERMS, editProfile: 2 }, createdAt: 1 });
    await assertSucceeds(updateDoc(doc(db('mia'), 'communities/c1'), { title: 'Moderators may edit now' }));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1'), { privacy: 'private' }));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1'), { permissions: { ...DEFAULT_PERMS, invite: 2 } }));
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1'), { privacy: 'private' }));
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1'), { permissions: { ...DEFAULT_PERMS, invite: 2 } }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1'), { permissions: { ...DEFAULT_PERMS, invite: 0 } }));
  });

  test('only the owner deletes the community', async () => {
    await space();
    await assertFails(deleteDoc(doc(db('adam'), 'communities/c1')));
    await assertSucceeds(deleteDoc(doc(db('owner'), 'communities/c1')));
  });
});

// ─── Members and roles ────────────────────────────────────────────────────────

describe('members', () => {
  test('creator writes their owner row once the community exists; nobody else can claim owner', async () => {
    await seed('communities/c9', { ownerUid: 'owner', title: 'New', privacy: 'public', createdAt: 1 });
    await assertFails(setDoc(doc(db('mallory'), 'communities/c9/members/mallory'), member('mallory', 'owner')));
    await assertSucceeds(setDoc(doc(db('owner'), 'communities/c9/members/owner'), member('owner', 'owner')));
  });

  test('join a public community; ask to join a private one; accept an invite', async () => {
    await space('public');
    await assertSucceeds(setDoc(doc(db('alice'), 'communities/c1/members/alice'), member('alice', 'member')));
    await assertFails(setDoc(doc(db('alice'), 'communities/c1/members/bob'), member('bob', 'member')));
    await assertFails(setDoc(doc(db('eve'), 'communities/c1/members/eve'), member('eve', 'admin')));

    await space('private');
    await assertFails(setDoc(doc(db('pat'), 'communities/c1/members/pat'), member('pat', 'member')));
    await assertSucceeds(setDoc(doc(db('pat'), 'communities/c1/members/pat'), member('pat', 'pending')));
    await assertFails(updateDoc(doc(db('pat'), 'communities/c1/members/pat'), { role: 'member' }));

    await assertSucceeds(setDoc(doc(db('mo'), 'communities/c1/members/ivy'), { ...member('ivy', 'invited'), invitedBy: 'mo' }));
    await assertFails(setDoc(doc(db('stranger'), 'communities/c1/members/zed'), member('zed', 'invited')));
    await assertSucceeds(updateDoc(doc(db('ivy'), 'communities/c1/members/ivy'), { role: 'member' }));
  });

  test('invite permission can be raised to moderators', async () => {
    await space('private', { invite: 2 });
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/members/ivy'), member('ivy', 'invited')));
    await assertSucceeds(setDoc(doc(db('mia'), 'communities/c1/members/ivy'), member('ivy', 'invited')));
    await assertSucceeds(deleteDoc(doc(db('mia'), 'communities/c1/members/ivy')));
  });

  test('roles change only below your own rank', async () => {
    await space('private');
    await seed('communities/c1/members/pat', member('pat', 'pending'));
    // Admin approves a request and promotes a member to moderator.
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1/members/pat'), { role: 'member' }));
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1/members/mo'), { role: 'moderator' }));
    // …but cannot create admins, touch the owner or another admin, or promote themselves.
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1/members/mo'), { role: 'admin' }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1/members/owner'), { role: 'member' }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1/members/adam'), { role: 'owner' }));
    // Only the owner makes admins; nobody makes owners.
    await assertSucceeds(updateDoc(doc(db('owner'), 'communities/c1/members/mia'), { role: 'admin' }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1/members/mia'), { role: 'moderator' }));
    await assertFails(updateDoc(doc(db('owner'), 'communities/c1/members/mo'), { role: 'owner' }));
    // Moderators cannot manage members by default.
    await seed('communities/c1/members/mia', member('mia', 'moderator'));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1/members/pat'), { role: 'moderator' }));
  });

  test('manageMembers can be delegated to moderators, still below their rank', async () => {
    await space('public', { manageMembers: 2 });
    await assertSucceeds(updateDoc(doc(db('mia'), 'communities/c1/members/mo'), { role: 'member' }));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1/members/mo'), { role: 'moderator' }));
    await assertSucceeds(deleteDoc(doc(db('mia'), 'communities/c1/members/mo')));
    await assertFails(deleteDoc(doc(db('mia'), 'communities/c1/members/adam')));
  });

  test('leave, remove and the owner row', async () => {
    await space();
    await assertSucceeds(deleteDoc(doc(db('mo'), 'communities/c1/members/mo')));
    await assertFails(deleteDoc(doc(db('owner'), 'communities/c1/members/owner')));
    await assertFails(deleteDoc(doc(db('adam'), 'communities/c1/members/owner')));
    await assertSucceeds(deleteDoc(doc(db('adam'), 'communities/c1/members/mia')));
    await assertFails(deleteDoc(doc(db('mia'), 'communities/c1/members/adam')));
  });

  test('a private community’s member list is visible to its members only', async () => {
    await space('private');
    await seed('communities/c1/members/pat', member('pat', 'pending'));
    await assertSucceeds(getDocs(collection(db('mo'), 'communities/c1/members')));
    await assertFails(getDocs(collection(db('stranger'), 'communities/c1/members')));
    await assertFails(getDoc(doc(db('stranger'), 'communities/c1/members/mo')));
    await assertFails(getDocs(collection(db('pat'), 'communities/c1/members')));
    await assertSucceeds(getDoc(doc(db('pat'), 'communities/c1/members/pat')));
  });

  test('a public community’s member list is visible to everyone signed in', async () => {
    await space('public');
    await assertSucceeds(getDocs(collection(db('stranger'), 'communities/c1/members')));
    await assertFails(getDocs(collection(anon(), 'communities/c1/members')));
  });

  test('“my communities” collection-group query returns only my own rows', async () => {
    await space();
    await assertSucceeds(getDocs(query(collectionGroup(db('mo'), 'members'), where('uid', '==', 'mo'))));
    await assertFails(getDocs(query(collectionGroup(db('mo'), 'members'), where('uid', '==', 'adam'))));
    await assertFails(getDocs(collectionGroup(db('mo'), 'members')));
  });
});

// ─── Categories and channels ─────────────────────────────────────────────────

describe('private categories and channels stay hidden', () => {
  test('members list only what their rank allows', async () => {
    await space();
    const forMember = await assertSucceeds(visibleChannels('mo', 1));
    expect(forMember.docs.map(d => d.id).sort()).toEqual(['announcements', 'general']);
    await assertFails(visibleChannels('mo', 2));
    await assertFails(getDocs(collection(db('mo'), 'communities/c1/channels')));
    await assertFails(getDoc(doc(db('mo'), 'communities/c1/channels/mods')));

    const forModerator = await assertSucceeds(visibleChannels('mia', 2));
    expect(forModerator.docs.map(d => d.id).sort()).toEqual(['announcements', 'general', 'mods']);
    await assertFails(visibleChannels('mia', 3));
    await assertSucceeds(visibleChannels('adam', 3));
    await assertSucceeds(visibleChannels('owner', 4));

    const cats = await assertSucceeds(visibleCategories('mo', 1));
    expect(cats.docs.map(d => d.id).sort()).toEqual(['general', 'info']);
    await assertFails(visibleCategories('mo', 2));
  });

  test('non-members see no channels, even in a public community', async () => {
    await space('public');
    await assertFails(visibleChannels('stranger', 1));
    await assertFails(getDoc(doc(db('stranger'), 'communities/c1/channels/general')));
  });

  test('admins manage channels; a channel is never less private than its category', async () => {
    await space();
    await assertSucceeds(setDoc(doc(db('adam'), 'communities/c1/channels/clips'), channelDoc('clips', 'general', 1)));
    await assertFails(setDoc(doc(db('adam'), 'communities/c1/channels/leak'), channelDoc('leak', 'staff', 1)));
    await assertSucceeds(setDoc(doc(db('adam'), 'communities/c1/channels/staff-2'), { ...channelDoc('staff-2', 'staff', 2), ownViewRank: 1 }));
    await assertFails(setDoc(doc(db('adam'), 'communities/c1/channels/x'), channelDoc('x', 'missing-category', 1)));
    await assertFails(setDoc(doc(db('mia'), 'communities/c1/channels/mine'), channelDoc('mine', 'general', 1)));
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/channels/mine'), channelDoc('mine', 'general', 1)));
    await assertSucceeds(updateDoc(doc(db('adam'), 'communities/c1/channels/general'), { description: 'New topic', position: 3 }));
    await assertFails(updateDoc(doc(db('adam'), 'communities/c1/channels/general'), { viewRank: 9 }));
    await assertSucceeds(setDoc(doc(db('adam'), 'communities/c1/categories/fun'), { name: 'Fun', position: 9, viewRank: 1 }));
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/categories/fun2'), { name: 'Fun', position: 9, viewRank: 1 }));
    await assertSucceeds(deleteDoc(doc(db('adam'), 'communities/c1/channels/clips')));
  });

  test('delegated channel managers cannot reach above their rank', async () => {
    await space('public', { manageChannels: 2 });
    await assertSucceeds(setDoc(doc(db('mia'), 'communities/c1/channels/memes'), channelDoc('memes', 'general', 1)));
    await assertFails(setDoc(doc(db('mia'), 'communities/c1/channels/secret'), channelDoc('secret', 'admins', 3)));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1/channels/admin-room'), { name: 'renamed' }));
    await assertFails(deleteDoc(doc(db('mia'), 'communities/c1/channels/admin-room')));
  });

  test('reordering six channels in one batch stays within the rules access limits', async () => {
    await space();
    for (let i = 0; i < 4; i++) await seed(`communities/c1/channels/extra-${i}`, channelDoc(`extra-${i}`, 'general', 1, 1, i + 1));
    const adam = db('adam');
    const batch = writeBatch(adam);
    ['general', 'extra-0', 'extra-1', 'extra-2', 'extra-3', 'announcements'].forEach((id, i) => {
      batch.update(doc(adam, `communities/c1/channels/${id}`), { position: 10 - i });
    });
    await assertSucceeds(batch.commit());
  });

  test('a category made private moves its channels with it in one batch', async () => {
    await space();
    const adam = db('adam');
    const batch = writeBatch(adam);
    batch.update(doc(adam, 'communities/c1/categories/general'), { viewRank: 2 });
    batch.update(doc(adam, 'communities/c1/channels/general'), { viewRank: 2 });
    await assertSucceeds(batch.commit());
    await assertFails(getDoc(doc(db('mo'), 'communities/c1/channels/general')));
  });
});

// ─── Channel messages ────────────────────────────────────────────────────────

describe('channel messages', () => {
  test('members read and post where allowed', async () => {
    await space();
    await seed('communities/c1/channels/general/messages/m1', message('mia'));
    const latest = query(collection(db('mo'), 'communities/c1/channels/general/messages'), orderBy('createdAt', 'desc'), limit(50));
    await assertSucceeds(getDocs(latest));
    await assertSucceeds(setDoc(doc(db('mo'), 'communities/c1/channels/general/messages/m2'), message('mo')));
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/channels/general/messages/m3'), message('mia')));
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/channels/general/messages/m4'), { ...message('mo'), reactions: { '🔥': ['mo', 'x'] } }));
  });

  test('staff channels are closed to lower ranks', async () => {
    await space();
    await seed('communities/c1/channels/mods/messages/m1', message('mia'));
    await assertFails(getDocs(collection(db('mo'), 'communities/c1/channels/mods/messages')));
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/channels/mods/messages/m2'), message('mo')));
    await assertSucceeds(getDocs(collection(db('mia'), 'communities/c1/channels/mods/messages')));
    await assertFails(getDocs(collection(db('mia'), 'communities/c1/channels/admin-room/messages')));
  });

  test('non-members cannot read channels, even in a public community', async () => {
    await space('public');
    await assertFails(getDocs(collection(db('stranger'), 'communities/c1/channels/general/messages')));
    await assertFails(setDoc(doc(db('stranger'), 'communities/c1/channels/general/messages/x'), message('stranger')));
  });

  test('announcements: everyone reads, only admins post', async () => {
    await space();
    await assertSucceeds(getDocs(collection(db('mo'), 'communities/c1/channels/announcements/messages')));
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/channels/announcements/messages/a1'), message('mo')));
    await assertFails(setDoc(doc(db('mia'), 'communities/c1/channels/announcements/messages/a2'), message('mia')));
    await assertSucceeds(setDoc(doc(db('adam'), 'communities/c1/channels/announcements/messages/a3'), message('adam')));
  });

  test('media needs uploadMedia', async () => {
    await space('public', { uploadMedia: 2 });
    const withMedia = (uid: string) => ({ ...message(uid, ''), attachment: { url: 'https://x/y.png', kind: 'image', name: 'y.png', size: 1, mime: 'image/png' }, mediaAt: Date.now() });
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/channels/general/messages/p1'), withMedia('mo')));
    await assertSucceeds(setDoc(doc(db('mo'), 'communities/c1/channels/general/messages/p2'), message('mo')));
    await assertSucceeds(setDoc(doc(db('mia'), 'communities/c1/channels/general/messages/p3'), withMedia('mia')));
  });

  test('reactions only; authors and moderators delete', async () => {
    await space();
    await seed('communities/c1/channels/general/messages/m1', message('mo'));
    await seed('communities/c1/channels/general/messages/m2', message('adam'));
    await assertSucceeds(updateDoc(doc(db('mia'), 'communities/c1/channels/general/messages/m1'), new FieldPath('reactions', '🔥'), arrayUnion('mia')));
    await assertSucceeds(updateDoc(doc(db('mia'), 'communities/c1/channels/general/messages/m1'), new FieldPath('reactions', '🔥'), arrayRemove('mia')));
    await assertFails(updateDoc(doc(db('mia'), 'communities/c1/channels/general/messages/m1'), { text: 'edited by someone else' }));
    await assertFails(deleteDoc(doc(db('mia'), 'communities/c1/channels/general/messages/m2')));
    await assertSucceeds(deleteDoc(doc(db('mia'), 'communities/c1/channels/general/messages/m1')));
    await assertSucceeds(deleteDoc(doc(db('adam'), 'communities/c1/channels/general/messages/m2')));
  });

  test('reactions: only your own, from the app’s set', async () => {
    await space();
    await seed('communities/c1/channels/general/messages/m1', { ...message('mo'), reactions: { '🔥': ['adam'] } });
    const ref = (uid: string) => doc(db(uid), 'communities/c1/channels/general/messages/m1');
    await assertSucceeds(updateDoc(ref('mia'), new FieldPath('reactions', '🔥'), arrayUnion('mia')));
    await assertSucceeds(updateDoc(ref('mia'), new FieldPath('reactions', '💙'), arrayUnion('mia')));
    await assertFails(updateDoc(ref('mia'), new FieldPath('reactions', '🔥'), arrayRemove('adam')));
    await assertFails(updateDoc(ref('mia'), new FieldPath('reactions', '😂'), arrayUnion('mo')));
    await assertFails(updateDoc(ref('mia'), { reactions: { '🔥': ['mia'], '💙': ['mia'] } }));
    await assertFails(updateDoc(ref('mia'), { reactions: {} }));
    await assertFails(updateDoc(ref('mia'), new FieldPath('reactions', '🦄'), arrayUnion('mia')));
    await assertSucceeds(updateDoc(ref('mia'), new FieldPath('reactions', '🔥'), arrayRemove('mia')));
    await assertFails(updateDoc(ref('stranger'), new FieldPath('reactions', '🔥'), arrayUnion('stranger')));
  });

  test('shared media query (orderBy mediaAt) is allowed for visible channels', async () => {
    await space();
    await assertSucceeds(getDocs(query(collection(db('mo'), 'communities/c1/channels/general/messages'), orderBy('mediaAt', 'desc'), limit(30))));
    await assertFails(getDocs(query(collection(db('mo'), 'communities/c1/channels/mods/messages'), orderBy('mediaAt', 'desc'), limit(30))));
  });
});

// ─── Events ──────────────────────────────────────────────────────────────────

describe('events', () => {
  const event = (createdBy: string, going: string[] = []) => ({ title: 'Showcase night', description: '', startsAt: Date.now() + 86_400_000, createdBy, createdAt: Date.now(), going });

  test('who can see events', async () => {
    await space('public');
    await seed('communities/c1/events/e1', event('mia'));
    await assertSucceeds(getDocs(collection(db('stranger'), 'communities/c1/events')));
    await space('private');
    await assertFails(getDocs(collection(db('stranger'), 'communities/c1/events')));
    await assertSucceeds(getDocs(collection(db('mo'), 'communities/c1/events')));
  });

  test('createEvents decides who schedules; RSVPs change only your own entry', async () => {
    await space();
    await assertFails(setDoc(doc(db('mo'), 'communities/c1/events/e1'), event('mo')));
    await assertSucceeds(setDoc(doc(db('mia'), 'communities/c1/events/e2'), event('mia', ['mia'])));
    await assertSucceeds(updateDoc(doc(db('mo'), 'communities/c1/events/e2'), { going: arrayUnion('mo') }));
    await assertFails(updateDoc(doc(db('mo'), 'communities/c1/events/e2'), { going: arrayRemove('mia') }));
    await assertFails(updateDoc(doc(db('mo'), 'communities/c1/events/e2'), { going: arrayUnion('someone') }));
    await assertFails(updateDoc(doc(db('mo'), 'communities/c1/events/e2'), { title: 'Hijacked' }));
    await assertSucceeds(updateDoc(doc(db('mia'), 'communities/c1/events/e2'), { title: 'Showcase night (moved)' }));
    await assertFails(deleteDoc(doc(db('mo'), 'communities/c1/events/e2')));
    await assertSucceeds(deleteDoc(doc(db('adam'), 'communities/c1/events/e2')));
  });
});

// ─── Deleting a community ────────────────────────────────────────────────────

describe('deleting a community', () => {
  test('the owner can remove everything, community document last, own row after it', async () => {
    await space();
    await seed('communities/c1/channels/general/messages/m1', message('mo'));
    await seed('communities/c1/events/e1', { title: 'Party', description: '', startsAt: 1, createdBy: 'mia', createdAt: 1, going: [] });
    const o = db('owner');
    await assertSucceeds(deleteDoc(doc(o, 'communities/c1/channels/general/messages/m1')));
    for (const id of ['announcements', 'general', 'mods', 'admin-room']) await assertSucceeds(deleteDoc(doc(o, `communities/c1/channels/${id}`)));
    for (const id of ['info', 'general', 'staff', 'admins']) await assertSucceeds(deleteDoc(doc(o, `communities/c1/categories/${id}`)));
    await assertSucceeds(deleteDoc(doc(o, 'communities/c1/events/e1')));
    for (const id of ['adam', 'mia', 'mo']) await assertSucceeds(deleteDoc(doc(o, `communities/c1/members/${id}`)));
    await assertFails(deleteDoc(doc(o, 'communities/c1/members/owner')));
    await assertSucceeds(deleteDoc(doc(o, 'communities/c1')));
    await assertSucceeds(deleteDoc(doc(o, 'communities/c1/members/owner')));
  });
});
