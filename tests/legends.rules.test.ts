/**
 * Legends Hangout — rules for group chats, communities, home posts, saved items,
 * blocked users, notifications and community invitations.
 * Run with the Firestore emulator: npm run test:rules
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, orderBy, limit } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-hangout-features-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });
afterEach(async () => { await env.clearFirestore(); });

const as = (uid: string) => env.authenticatedContext(uid).firestore();
async function seed(path: string, data: object) {
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
}

// ─── Group chats ──────────────────────────────────────────────────────────────
describe('group conversations', () => {
  const group = { kind: 'group', name: 'Crew', participantIds: ['a', 'b', 'c'], adminIds: ['a'], createdBy: 'a', preview: '', updatedAt: 0, unreadCount: 0, title: '' };

  test('creator can create a group with themselves as the only admin', async () => {
    await assertSucceeds(setDoc(doc(as('a'), 'conversations', 'g1'), group));
  });
  test('cannot create a group claiming someone else as creator or extra admins', async () => {
    await assertFails(setDoc(doc(as('a'), 'conversations', 'g1'), { ...group, createdBy: 'b' }));
    await assertFails(setDoc(doc(as('a'), 'conversations', 'g1'), { ...group, adminIds: ['a', 'b'] }));
  });
  test('starting a new DM: reading a not-yet-existing conversation is allowed, others’ chats are not', async () => {
    await assertSucceeds(getDoc(doc(as('a'), 'conversations', 'a_b')));
    await seed('conversations/b_c', { participantIds: ['b', 'c'], preview: '', updatedAt: 0, unreadCount: 0, title: '' });
    await assertFails(getDoc(doc(as('a'), 'conversations', 'b_c')));
    await assertSucceeds(getDoc(doc(as('b'), 'conversations', 'b_c')));
  });
  test('direct chats still require exactly two people', async () => {
    await assertFails(setDoc(doc(as('a'), 'conversations', 'd1'), { participantIds: ['a', 'b', 'c'], title: '', preview: '', updatedAt: 0, unreadCount: 0 }));
  });
  test('members can update the preview but not make themselves admin or rename', async () => {
    await seed('conversations/g1', group);
    await assertSucceeds(updateDoc(doc(as('b'), 'conversations', 'g1'), { preview: 'hi', updatedAt: 1 }));
    await assertFails(updateDoc(doc(as('b'), 'conversations', 'g1'), { adminIds: ['a', 'b'] }));
    await assertFails(updateDoc(doc(as('b'), 'conversations', 'g1'), { name: 'Mine now' }));
  });
  test('admin can add members and rename', async () => {
    await seed('conversations/g1', group);
    await assertSucceeds(updateDoc(doc(as('a'), 'conversations', 'g1'), { participantIds: ['a', 'b', 'c', 'd'], name: 'Crew 2' }));
  });
  test('a member can leave but not remove others', async () => {
    await seed('conversations/g1', group);
    await assertFails(updateDoc(doc(as('b'), 'conversations', 'g1'), { participantIds: ['a', 'b'] }));
    await assertSucceeds(updateDoc(doc(as('b'), 'conversations', 'g1'), { participantIds: ['a', 'c'], adminIds: ['a'] }));
  });
  test('removed members lose access to messages', async () => {
    await seed('conversations/g1', { ...group, participantIds: ['a', 'c'] });
    await seed('conversations/g1/messages/m1', { conversationId: 'g1', senderId: 'a', text: 'x', status: 'sent', reactions: {} });
    await assertFails(getDoc(doc(as('b'), 'conversations/g1/messages/m1')));
    await assertSucceeds(getDoc(doc(as('c'), 'conversations/g1/messages/m1')));
  });
});

// ─── Message reactions (fix for text-only and media-only messages) ────────────
describe('message reactions', () => {
  beforeEach(async () => {
    await seed('conversations/a_b', { participantIds: ['a', 'b'], title: '', preview: '', updatedAt: 0, unreadCount: 0 });
    await seed('conversations/a_b/messages/t', { conversationId: 'a_b', senderId: 'a', text: 'hey', status: 'sent', reactions: {} });
    await seed('conversations/a_b/messages/p', { conversationId: 'a_b', senderId: 'a', mediaUrl: 'https://x/y.jpg', mediaKind: 'image', status: 'sent', reactions: {} });
  });
  test('can react to a text-only and a photo-only message', async () => {
    await assertSucceeds(updateDoc(doc(as('b'), 'conversations/a_b/messages/t'), { reactions: { '🔥': ['b'] } }));
    await assertSucceeds(updateDoc(doc(as('b'), 'conversations/a_b/messages/p'), { reactions: { '🔥': ['b'] } }));
  });
  test('still cannot change someone else\'s text or add text to a photo', async () => {
    await assertFails(updateDoc(doc(as('b'), 'conversations/a_b/messages/t'), { text: 'hacked' }));
    await assertFails(updateDoc(doc(as('b'), 'conversations/a_b/messages/p'), { text: 'hacked' }));
  });
});

// ─── Communities ──────────────────────────────────────────────────────────────
describe('communities', () => {
  const pub = { title: 'Legends', ownerUid: 'o', privacy: 'public', description: '' };
  async function world(privacy = 'public') {
    await seed('communities/c', { ...pub, privacy });
    await seed('communities/c/members/o', { uid: 'o', role: 'owner' });
    await seed('communities/c/members/ad', { uid: 'ad', role: 'admin' });
    await seed('communities/c/members/mo', { uid: 'mo', role: 'moderator' });
    await seed('communities/c/members/me', { uid: 'me', role: 'member' });
    await seed('communities/c/channels/general', { name: 'general', kind: 'text' });
    await seed('communities/c/channels/news', { name: 'announcements', kind: 'announcements' });
  }

  test('owner creates the community and their owner membership', async () => {
    await assertSucceeds(setDoc(doc(as('o'), 'communities', 'c'), pub));
    await seed('communities/c', pub);
    await assertSucceeds(setDoc(doc(as('o'), 'communities/c/members/o'), { uid: 'o', role: 'owner' }));
    await assertFails(setDoc(doc(as('x'), 'communities/c/members/x'), { uid: 'x', role: 'owner' }));
  });
  test('anyone can join a public community as a member, never with a higher role', async () => {
    await world();
    await assertSucceeds(setDoc(doc(as('x'), 'communities/c/members/x'), { uid: 'x', role: 'member' }));
    await assertFails(setDoc(doc(as('y'), 'communities/c/members/y'), { uid: 'y', role: 'admin' }));
  });
  test('private community: join needs an invitation or an approved request', async () => {
    await world('private');
    await assertFails(setDoc(doc(as('x'), 'communities/c/members/x'), { uid: 'x', role: 'member' }));
    await assertFails(getDocs(collection(as('x'), 'communities/c/channels/general/messages')));
    await seed('users/x/communityInvites/c', { communityId: 'c', fromUid: 'ad' });
    await assertSucceeds(setDoc(doc(as('x'), 'communities/c/members/x'), { uid: 'x', role: 'member' }));
    await assertSucceeds(setDoc(doc(as('y'), 'communities/c/joinRequests/y'), { uid: 'y' }));
    await assertFails(setDoc(doc(as('me'), 'communities/c/members/y'), { uid: 'y', role: 'member' }));
    await assertSucceeds(setDoc(doc(as('ad'), 'communities/c/members/y'), { uid: 'y', role: 'member' }));
  });
  test('only owners and admins can invite', async () => {
    await world();
    await assertSucceeds(setDoc(doc(as('ad'), 'users/x/communityInvites/c'), { communityId: 'c', fromUid: 'ad' }));
    await assertFails(setDoc(doc(as('me'), 'users/y/communityInvites/c'), { communityId: 'c', fromUid: 'me' }));
  });
  test('role management follows the hierarchy', async () => {
    await world();
    await assertFails(updateDoc(doc(as('mo'), 'communities/c/members/me'), { role: 'moderator' }));
    await assertSucceeds(updateDoc(doc(as('ad'), 'communities/c/members/me'), { role: 'moderator' }));
    await assertFails(updateDoc(doc(as('ad'), 'communities/c/members/mo'), { role: 'admin' }));
    await assertSucceeds(updateDoc(doc(as('o'), 'communities/c/members/mo'), { role: 'admin' }));
    await assertFails(updateDoc(doc(as('ad'), 'communities/c/members/o'), { role: 'member' }));
    await assertFails(updateDoc(doc(as('me'), 'communities/c/members/me'), { role: 'admin' }));
  });
  test('removal: moderators remove members, admins remove moderators, nobody removes the owner', async () => {
    await world();
    await assertSucceeds(deleteDoc(doc(as('mo'), 'communities/c/members/me')));
    await assertFails(deleteDoc(doc(as('mo'), 'communities/c/members/ad')));
    await assertSucceeds(deleteDoc(doc(as('ad'), 'communities/c/members/mo')));
    await assertFails(deleteDoc(doc(as('ad'), 'communities/c/members/o')));
    await assertFails(deleteDoc(doc(as('o'), 'communities/c/members/o')));
  });
  test('members leave; the owner cannot leave', async () => {
    await world();
    await assertSucceeds(deleteDoc(doc(as('me'), 'communities/c/members/me')));
  });
  test('only owners and admins edit the community and channels', async () => {
    await world();
    await assertSucceeds(updateDoc(doc(as('ad'), 'communities/c'), { description: 'new' }));
    await assertFails(updateDoc(doc(as('mo'), 'communities/c'), { description: 'new' }));
    await assertFails(updateDoc(doc(as('ad'), 'communities/c'), { ownerUid: 'ad' }));
    await assertSucceeds(setDoc(doc(as('ad'), 'communities/c/channels/memes'), { name: 'memes', kind: 'text' }));
    await assertFails(setDoc(doc(as('me'), 'communities/c/channels/memes'), { name: 'memes', kind: 'text' }));
    await assertFails(deleteDoc(doc(as('ad'), 'communities/c')));
    await assertSucceeds(deleteDoc(doc(as('o'), 'communities/c')));
  });
  test('channel messages: members post, announcements are staff-only, moderators delete', async () => {
    await world();
    const msg = (author: string) => ({ authorId: author, text: 'hi', createdAt: 1, reactions: {} });
    await assertSucceeds(setDoc(doc(as('me'), 'communities/c/channels/general/messages/m1'), msg('me')));
    await assertFails(setDoc(doc(as('x'), 'communities/c/channels/general/messages/m2'), msg('x')));
    await assertFails(setDoc(doc(as('me'), 'communities/c/channels/news/messages/m3'), msg('me')));
    await assertSucceeds(setDoc(doc(as('mo'), 'communities/c/channels/news/messages/m4'), msg('mo')));
    await assertSucceeds(updateDoc(doc(as('ad'), 'communities/c/channels/general/messages/m1'), { reactions: { '🔥': ['ad'] } }));
    await assertFails(updateDoc(doc(as('ad'), 'communities/c/channels/general/messages/m1'), { text: 'edited by admin' }));
    await assertSucceeds(deleteDoc(doc(as('mo'), 'communities/c/channels/general/messages/m1')));
  });
  test('events: staff create, members RSVP only', async () => {
    await world();
    const ev = { title: 'Meetup', createdBy: 'mo', startsAt: 1, goingIds: [] };
    await assertFails(setDoc(doc(as('me'), 'communities/c/events/e1'), { ...ev, createdBy: 'me' }));
    await assertSucceeds(setDoc(doc(as('mo'), 'communities/c/events/e1'), ev));
    await assertSucceeds(updateDoc(doc(as('me'), 'communities/c/events/e1'), { goingIds: ['me'] }));
    await assertFails(updateDoc(doc(as('me'), 'communities/c/events/e1'), { title: 'Mine' }));
  });
});

// ─── Home posts ───────────────────────────────────────────────────────────────
describe('home posts', () => {
  const post = (audience: string) => ({ authorId: 'a', text: 'hello', audience, createdAt: 1, reactions: {}, commentCount: 0 });
  test('author creates posts only under their own profile', async () => {
    await assertSucceeds(setDoc(doc(as('a'), 'users/a/posts/p1'), post('friends')));
    await assertFails(setDoc(doc(as('b'), 'users/a/posts/p2'), { ...post('friends'), authorId: 'b' }));
  });
  test('friends-only posts: friends can list and react, strangers cannot', async () => {
    await seed('users/a/posts/p1', post('friends'));
    await seed('users/b/friends/a', { uid: 'a' });
    await assertSucceeds(getDocs(query(collection(as('b'), 'users/a/posts'), orderBy('createdAt', 'desc'), limit(10))));
    await assertFails(getDocs(query(collection(as('x'), 'users/a/posts'), orderBy('createdAt', 'desc'), limit(10))));
    await assertSucceeds(updateDoc(doc(as('b'), 'users/a/posts/p1'), { reactions: { '💙': ['b'] } }));
    await assertFails(updateDoc(doc(as('b'), 'users/a/posts/p1'), { text: 'hacked' }));
  });
  test('public posts are readable and commentable by anyone signed in', async () => {
    await seed('users/a/posts/p1', post('public'));
    await assertSucceeds(getDoc(doc(as('x'), 'users/a/posts/p1')));
    await assertSucceeds(setDoc(doc(as('x'), 'users/a/posts/p1/comments/c1'), { authorId: 'x', text: 'nice', createdAt: 1 }));
    await assertFails(setDoc(doc(as('x'), 'users/a/posts/p1/comments/c2'), { authorId: 'a', text: 'fake', createdAt: 1 }));
    await assertSucceeds(deleteDoc(doc(as('a'), 'users/a/posts/p1/comments/c1')));
  });
});

// ─── Private user data ────────────────────────────────────────────────────────
describe('saved, blocked, notifications', () => {
  test('saved items and blocked users are owner-only', async () => {
    await assertSucceeds(setDoc(doc(as('a'), 'users/a/saved/s1'), { kind: 'post' }));
    await assertFails(getDoc(doc(as('b'), 'users/a/saved/s1')));
    await assertSucceeds(setDoc(doc(as('a'), 'users/a/blocked/b'), { uid: 'b' }));
    await assertFails(getDoc(doc(as('b'), 'users/a/blocked/b')));
  });
  test('notifications: others create as themselves; only the recipient reads and marks read', async () => {
    const n = { fromUid: 'b', kind: 'message', title: 't', body: '', createdAt: 1, read: false };
    await assertSucceeds(setDoc(doc(as('b'), 'users/a/notifications/n1'), n));
    await assertFails(setDoc(doc(as('b'), 'users/a/notifications/n2'), { ...n, fromUid: 'c' }));
    await assertFails(setDoc(doc(as('a'), 'users/a/notifications/n3'), { ...n, fromUid: 'a' }));
    await assertFails(getDoc(doc(as('b'), 'users/a/notifications/n1')));
    await assertSucceeds(updateDoc(doc(as('a'), 'users/a/notifications/n1'), { read: true }));
    await assertFails(updateDoc(doc(as('a'), 'users/a/notifications/n1'), { title: 'changed' }));
  });
});
