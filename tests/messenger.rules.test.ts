/**
 * Messenger rules: private chat preferences, editing and deleting messages,
 * pinned messages and group announcements.
 *
 * Run against the Firestore emulator, like firestore.rules.test.ts.
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { arrayUnion, collection, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-hangout-messenger-rules-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env.cleanup());

const db = (uid: string) => env.authenticatedContext(uid).firestore();
const DM = 'ann_bob';
const GROUP = 'group_1';
const message = (uid: string, id = 'm1', conv = DM) => doc(db(uid), 'conversations', conv, 'messages', id);

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const f = ctx.firestore();
    await setDoc(doc(f, 'conversations', DM), { participantIds: ['ann', 'bob'], title: '', preview: '', updatedAt: 0, unreadCount: 0 });
    await setDoc(doc(f, 'conversations', GROUP), {
      kind: 'group', name: 'Crew', participantIds: ['ann', 'bob', 'cat'], adminIds: ['ann'], createdBy: 'ann', preview: '', updatedAt: 0, unreadCount: 0,
    });
    const base = { conversationId: DM, senderId: 'ann', status: 'sent', reactions: {}, createdAt: 1 };
    await setDoc(doc(f, 'conversations', DM, 'messages', 'm1'), { ...base, text: 'Hello' });
    await setDoc(doc(f, 'conversations', DM, 'messages', 'photo'), { ...base, text: 'Look', mediaUrl: 'https://x/y', mediaKind: 'image' });
    await setDoc(doc(f, 'conversations', DM, 'messages', 'gone'), { ...base, deletedAt: 5 });
  });
});

describe('chat preferences', () => {
  const prefs = (as: string, owner: string) => doc(db(as), 'users', owner, 'chatPrefs', DM);

  test('the owner can save, read and list their own', async () => {
    await assertSucceeds(setDoc(prefs('ann', 'ann'), { archived: true, pinnedAt: 3 }, { merge: true }));
    await assertSucceeds(getDoc(prefs('ann', 'ann')));
    await assertSucceeds(getDocs(collection(db('ann'), 'users', 'ann', 'chatPrefs')));
  });

  test('nobody else can read or change them, not even the other person in the chat', async () => {
    await assertFails(getDoc(prefs('bob', 'ann')));
    await assertFails(setDoc(prefs('bob', 'ann'), { muteUntil: -1 }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users', 'ann', 'chatPrefs', DM)));
  });
});

describe('editing messages', () => {
  test('the sender can edit their text', async () => {
    await assertSucceeds(updateDoc(message('ann'), { text: 'Hello there', editedAt: serverTimestamp() }));
  });
  test('the recipient and strangers cannot', async () => {
    await assertFails(updateDoc(message('bob'), { text: 'Changed', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(message('cat'), { text: 'Changed', editedAt: serverTimestamp() }));
  });
  test('an edit must be marked, with the real time', async () => {
    await assertFails(updateDoc(message('ann'), { text: 'Silent change' }));
    await assertFails(updateDoc(message('ann'), { text: 'Backdated', editedAt: 1 }));
  });
  test('an edit cannot be empty, too long, or change anything else', async () => {
    await assertFails(updateDoc(message('ann'), { text: '', editedAt: serverTimestamp() }));
    await assertFails(updateDoc(message('ann'), { text: 'x'.repeat(4001), editedAt: serverTimestamp() }));
    await assertFails(updateDoc(message('ann'), { text: 'Hi', editedAt: serverTimestamp(), createdAt: 99 }));
    await assertFails(updateDoc(message('ann', 'photo'), { text: 'Hi', editedAt: serverTimestamp(), mediaUrl: 'https://x/z' }));
  });
  test('a deleted message cannot be edited back', async () => {
    await assertFails(updateDoc(message('ann', 'gone'), { text: 'Back', editedAt: serverTimestamp() }));
  });
});

describe('deleting messages for everyone', () => {
  const gone = { text: deleteField(), mediaUrl: deleteField(), mediaKind: deleteField(), reactions: {}, deletedAt: serverTimestamp() };

  test('the sender can, and the content is gone', async () => {
    await assertSucceeds(updateDoc(message('ann', 'photo'), gone));
    const data = (await getDoc(message('bob', 'photo'))).data()!;
    expect(Object.keys(data).sort()).toEqual(['conversationId', 'createdAt', 'deletedAt', 'reactions', 'senderId', 'status']);
  });
  test('the recipient cannot', async () => {
    await assertFails(updateDoc(message('bob', 'photo'), gone));
  });
  test('content cannot be left behind, and the time cannot be forged', async () => {
    await assertFails(updateDoc(message('ann', 'photo'), { ...gone, mediaUrl: 'https://x/y' }));
    await assertFails(updateDoc(message('ann', 'photo'), { ...gone, deletedAt: 1 }));
  });
});

describe('reactions and delivery', () => {
  test('the other person can react and mark delivered, but not claim read or add fields', async () => {
    await assertSucceeds(updateDoc(message('bob'), { reactions: { '🔥': ['bob'] } }));
    await assertSucceeds(updateDoc(message('bob'), { status: 'delivered' }));
    await assertFails(updateDoc(message('bob'), { status: 'read' }));
    await assertFails(updateDoc(message('bob'), { status: 'delivered', forwarded: true }));
    await assertFails(updateDoc(message('bob'), { reactions: {}, deletedAt: serverTimestamp() }));
  });
});

describe('pins and announcements', () => {
  test('either person can pin in a direct chat; strangers cannot', async () => {
    await assertSucceeds(updateDoc(doc(db('bob'), 'conversations', DM), { pinnedIds: arrayUnion('m1') }));
    await assertFails(updateDoc(doc(db('cat'), 'conversations', DM), { pinnedIds: arrayUnion('m1') }));
  });
  test('only group admins can pin or announce', async () => {
    const announcement = { text: 'Meet at nine', by: 'ann', at: 1 };
    await assertSucceeds(updateDoc(doc(db('ann'), 'conversations', GROUP), { pinnedIds: arrayUnion('m1'), announcement }));
    await assertFails(updateDoc(doc(db('bob'), 'conversations', GROUP), { pinnedIds: arrayUnion('m2') }));
    await assertFails(updateDoc(doc(db('bob'), 'conversations', GROUP), { announcement: { ...announcement, by: 'bob' } }));
  });
});
