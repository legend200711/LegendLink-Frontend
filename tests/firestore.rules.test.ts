/**
 * Legends Hangout — Firestore Security Rules Test Suite
 *
 * Uses @firebase/rules-unit-testing v3 against the local Firestore emulator.
 *
 * Prerequisites:
 *   1. `npm install --save-dev @firebase/rules-unit-testing firebase jest ts-jest @types/jest`
 *   2. Firebase emulators running: `firebase emulators:start --only firestore`
 *   3. Run tests: `jest tests/firestore.rules.test.ts`
 *
 * Environment: FIRESTORE_EMULATOR_HOST is set automatically by the emulator.
 */

import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  serverTimestamp,
} from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_PATH = resolve(__dirname, '../firestore.rules');
const PROJECT_ID = 'legends-hangout-rules-test';

// ─── Shared test environment ──────────────────────────────────────────────────

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function authed(uid: string) {
  return testEnv.authenticatedContext(uid).firestore();
}

function unauthed() {
  return testEnv.unauthenticatedContext().firestore();
}

/** Seed data bypassing rules (admin SDK equivalent in test env). */
async function seed(path: string, data: object) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });
}

// ─── TEST 1: Authentication & User Profiles ───────────────────────────────────

describe('users collection', () => {
  test('authenticated user can read any profile', async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A', presence: 'online', createdAt: 0 });
    const db = authed('userB');
    await assertSucceeds(getDoc(doc(db, 'users', 'userA')));
  });

  test('unauthenticated user cannot read profiles', async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A', presence: 'online', createdAt: 0 });
    const db = unauthed();
    await assertFails(getDoc(doc(db, 'users', 'userA')));
  });

  test('user can create their own profile with valid fields', async () => {
    const db = authed('userA');
    await assertSucceeds(setDoc(doc(db, 'users', 'userA'), {
      uid: 'userA',
      username: 'usera',
      displayName: 'User A',
      presence: 'online',
      createdAt: 0,
    }));
  });

  test('user cannot create a profile with a different uid', async () => {
    const db = authed('userA');
    await assertFails(setDoc(doc(db, 'users', 'userB'), {
      uid: 'userB',
      username: 'userb',
      displayName: 'User B',
      presence: 'online',
      createdAt: 0,
    }));
  });

  test('user cannot create profile with username shorter than 3 chars', async () => {
    const db = authed('userA');
    await assertFails(setDoc(doc(db, 'users', 'userA'), {
      uid: 'userA',
      username: 'ab',
      displayName: 'User A',
      presence: 'online',
      createdAt: 0,
    }));
  });

  test('user can update their own profile (non-uid, non-username fields)', async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A', presence: 'online', createdAt: 0 });
    const db = authed('userA');
    await assertSucceeds(updateDoc(doc(db, 'users', 'userA'), {
      uid: 'userA',
      username: 'usera',
      displayName: 'User A Updated',
      bio: 'Hello world',
    }));
  });

  test('user cannot change their username on update', async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A', presence: 'online', createdAt: 0 });
    const db = authed('userA');
    await assertFails(updateDoc(doc(db, 'users', 'userA'), {
      uid: 'userA',
      username: 'newname',
      displayName: 'User A',
    }));
  });

  test('user cannot update another user profile', async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A', presence: 'online', createdAt: 0 });
    const db = authed('userB');
    await assertFails(updateDoc(doc(db, 'users', 'userA'), {
      uid: 'userA',
      username: 'usera',
      displayName: 'Hacked',
    }));
  });

  test('no user can delete someone else’s profile', async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A', presence: 'online', createdAt: 0 });
    const db = authed('userB');
    await assertFails(deleteDoc(doc(db, 'users', 'userA')));
  });
});

// ─── TEST 2: Username Reservation ─────────────────────────────────────────────

describe('usernames collection', () => {
  test('authenticated user can read (check availability)', async () => {
    await seed('usernames/taken', { uid: 'userA' });
    const db = authed('userB');
    await assertSucceeds(getDoc(doc(db, 'usernames', 'taken')));
  });

  test('unauthenticated user cannot read', async () => {
    await seed('usernames/taken', { uid: 'userA' });
    const db = unauthed();
    await assertFails(getDoc(doc(db, 'usernames', 'taken')));
  });

  test('user can reserve a username mapping to their own uid', async () => {
    const db = authed('userA');
    await assertSucceeds(setDoc(doc(db, 'usernames', 'usera'), { uid: 'userA' }));
  });

  test('user cannot reserve a username mapping to a different uid', async () => {
    const db = authed('userA');
    await assertFails(setDoc(doc(db, 'usernames', 'stealme'), { uid: 'userB' }));
  });

  test('no user can update an existing username entry', async () => {
    await seed('usernames/taken', { uid: 'userA' });
    const db = authed('userA');
    await assertFails(updateDoc(doc(db, 'usernames', 'taken'), { uid: 'userA' }));
  });

  test('no user can delete a username entry while its profile exists, or anyone else’s', async () => {
    await seed('users/userA', { uid: 'userA', username: 'taken', displayName: 'User A', presence: 'online', createdAt: 0 });
    await seed('usernames/taken', { uid: 'userA' });
    await assertFails(deleteDoc(doc(authed('userA'), 'usernames', 'taken')));
    await assertFails(deleteDoc(doc(authed('userB'), 'usernames', 'taken')));
  });
});

// ─── TEST 3: Friend Requests ──────────────────────────────────────────────────

describe('friendRequests collection', () => {
  test('sender can create a friend request', async () => {
    const db = authed('userA');
    await assertSucceeds(addDoc(collection(db, 'friendRequests'), {
      fromUid: 'userA',
      toUid: 'userB',
      status: 'pending',
      createdAt: serverTimestamp(),
    }));
  });

  test('sender cannot spoof fromUid', async () => {
    const db = authed('userA');
    await assertFails(addDoc(collection(db, 'friendRequests'), {
      fromUid: 'userC', // not userA
      toUid: 'userB',
      status: 'pending',
      createdAt: serverTimestamp(),
    }));
  });

  test('sender cannot send request to themselves', async () => {
    const db = authed('userA');
    await assertFails(addDoc(collection(db, 'friendRequests'), {
      fromUid: 'userA',
      toUid: 'userA',
      status: 'pending',
      createdAt: serverTimestamp(),
    }));
  });

  test('recipient can accept a pending request', async () => {
    await seed('friendRequests/req1', {
      fromUid: 'userA', toUid: 'userB', status: 'pending',
    });
    const db = authed('userB');
    await assertSucceeds(updateDoc(doc(db, 'friendRequests', 'req1'), {
      fromUid: 'userA', toUid: 'userB', status: 'accepted',
    }));
  });

  test('recipient can reject a pending request', async () => {
    await seed('friendRequests/req1', {
      fromUid: 'userA', toUid: 'userB', status: 'pending',
    });
    const db = authed('userB');
    await assertSucceeds(updateDoc(doc(db, 'friendRequests', 'req1'), {
      fromUid: 'userA', toUid: 'userB', status: 'rejected',
    }));
  });

  test('sender cannot change status (not the recipient)', async () => {
    await seed('friendRequests/req1', {
      fromUid: 'userA', toUid: 'userB', status: 'pending',
    });
    const db = authed('userA');
    await assertFails(updateDoc(doc(db, 'friendRequests', 'req1'), {
      fromUid: 'userA', toUid: 'userB', status: 'accepted',
    }));
  });

  test('third party cannot read the request', async () => {
    await seed('friendRequests/req1', {
      fromUid: 'userA', toUid: 'userB', status: 'pending',
    });
    const db = authed('userC');
    await assertFails(getDoc(doc(db, 'friendRequests', 'req1')));
  });

  test('sender can withdraw a pending friend request; recipient cannot delete it', async () => {
    await seed('friendRequests/req1', {
      fromUid: 'userA', toUid: 'userB', status: 'pending',
    });
    await assertFails(deleteDoc(doc(authed('userB'), 'friendRequests', 'req1')));
    await assertSucceeds(deleteDoc(doc(authed('userA'), 'friendRequests', 'req1')));
  });

  test('no one can delete an answered friend request', async () => {
    await seed('friendRequests/req2', {
      fromUid: 'userA', toUid: 'userB', status: 'accepted',
    });
    await assertFails(deleteDoc(doc(authed('userA'), 'friendRequests', 'req2')));
  });
});

// ─── TEST 4: Conversations & Messages ─────────────────────────────────────────

describe('conversations collection', () => {
  const convoId = 'userA_userB';

  beforeEach(async () => {
    await seed(`conversations/${convoId}`, {
      participantIds: ['userA', 'userB'],
      title: '',
      preview: '',
      updatedAt: 0,
      unreadCount: 0,
    });
  });

  test('participant can read their conversation', async () => {
    const db = authed('userA');
    await assertSucceeds(getDoc(doc(db, 'conversations', convoId)));
  });

  test('non-participant cannot read a conversation', async () => {
    const db = authed('userC');
    await assertFails(getDoc(doc(db, 'conversations', convoId)));
  });

  test('unauthenticated user cannot read a conversation', async () => {
    const db = unauthed();
    await assertFails(getDoc(doc(db, 'conversations', convoId)));
  });

  test('authenticated user can create a DM conversation where they are a participant', async () => {
    const db = authed('userA');
    await assertSucceeds(setDoc(doc(db, 'conversations', 'userA_userC'), {
      participantIds: ['userA', 'userC'],
      title: '',
      preview: '',
      updatedAt: serverTimestamp(),
      unreadCount: 0,
    }));
  });

  test('user cannot create a conversation they are not in', async () => {
    const db = authed('userD');
    await assertFails(setDoc(doc(db, 'conversations', 'userA_userC'), {
      participantIds: ['userA', 'userC'],
      title: '',
      preview: '',
      updatedAt: serverTimestamp(),
      unreadCount: 0,
    }));
  });

  test('participant cannot change participantIds after creation', async () => {
    const db = authed('userA');
    await assertFails(updateDoc(doc(db, 'conversations', convoId), {
      participantIds: ['userA', 'userC'], // changed
      preview: '',
    }));
  });
});

describe('messages subcollection', () => {
  const convoId = 'userA_userB';

  beforeEach(async () => {
    await seed(`conversations/${convoId}`, {
      participantIds: ['userA', 'userB'],
      title: '', preview: '', updatedAt: 0, unreadCount: 0,
    });
    await seed(`conversations/${convoId}/messages/msg1`, {
      conversationId: convoId,
      senderId: 'userA',
      text: 'Hello',
      status: 'sent',
      reactions: {},
      createdAt: 0,
    });
  });

  test('participant can read messages', async () => {
    const db = authed('userA');
    await assertSucceeds(getDoc(doc(db, 'conversations', convoId, 'messages', 'msg1')));
  });

  test('non-participant cannot read messages', async () => {
    const db = authed('userC');
    await assertFails(getDoc(doc(db, 'conversations', convoId, 'messages', 'msg1')));
  });

  test('participant can send a message as themselves', async () => {
    const db = authed('userA');
    await assertSucceeds(addDoc(collection(db, 'conversations', convoId, 'messages'), {
      conversationId: convoId,
      senderId: 'userA',
      text: 'Hi',
      status: 'sent',
      reactions: {},
      createdAt: serverTimestamp(),
    }));
  });

  test('participant cannot send a message as another user', async () => {
    const db = authed('userA');
    await assertFails(addDoc(collection(db, 'conversations', convoId, 'messages'), {
      conversationId: convoId,
      senderId: 'userB', // spoofed
      text: 'Fake message',
      status: 'sent',
      reactions: {},
      createdAt: serverTimestamp(),
    }));
  });

  test('participant B can react to participant A message', async () => {
    const db = authed('userB');
    await assertSucceeds(updateDoc(doc(db, 'conversations', convoId, 'messages', 'msg1'), {
      conversationId: convoId,
      senderId: 'userA',
      text: 'Hello',
      status: 'sent',
      reactions: { '❤️': ['userB'] },
    }));
  });

  test('participant B cannot modify A message text', async () => {
    const db = authed('userB');
    await assertFails(updateDoc(doc(db, 'conversations', convoId, 'messages', 'msg1'), {
      conversationId: convoId,
      senderId: 'userA',
      text: 'Hacked text',
      status: 'sent',
      reactions: {},
    }));
  });

  test('participant B cannot change message senderId', async () => {
    const db = authed('userB');
    await assertFails(updateDoc(doc(db, 'conversations', convoId, 'messages', 'msg1'), {
      conversationId: convoId,
      senderId: 'userB', // changed
      text: 'Hello',
      status: 'sent',
      reactions: {},
    }));
  });

  test('no one can delete a message', async () => {
    const db = authed('userA');
    await assertFails(deleteDoc(doc(db, 'conversations', convoId, 'messages', 'msg1')));
  });
});

// ─── TEST 5: Typing Indicators ────────────────────────────────────────────────

describe('typingIndicators subcollection', () => {
  const convoId = 'userA_userB';

  beforeEach(async () => {
    await seed(`conversations/${convoId}`, {
      participantIds: ['userA', 'userB'],
      title: '', preview: '', updatedAt: 0, unreadCount: 0,
    });
  });

  test('participant can write own typing indicator', async () => {
    const db = authed('userA');
    await assertSucceeds(setDoc(
      doc(db, 'conversations', convoId, 'typingIndicators', 'userA'),
      { uid: 'userA', isTyping: true, conversationId: convoId, updatedAt: serverTimestamp() },
      { merge: true },
    ));
  });

  test('participant cannot write another user typing indicator', async () => {
    const db = authed('userA');
    await assertFails(setDoc(
      doc(db, 'conversations', convoId, 'typingIndicators', 'userB'), // wrong uid
      { uid: 'userB', isTyping: true, conversationId: convoId, updatedAt: serverTimestamp() },
    ));
  });

  test('non-participant cannot write typing indicator', async () => {
    const db = authed('userC');
    await assertFails(setDoc(
      doc(db, 'conversations', convoId, 'typingIndicators', 'userC'),
      { uid: 'userC', isTyping: true },
    ));
  });
});

// ─── TEST 6: Read Receipts ────────────────────────────────────────────────────

describe('readReceipts subcollection', () => {
  const convoId = 'userA_userB';

  beforeEach(async () => {
    await seed(`conversations/${convoId}`, {
      participantIds: ['userA', 'userB'],
      title: '', preview: '', updatedAt: 0, unreadCount: 0,
    });
  });

  test('participant can write own read receipt', async () => {
    const db = authed('userB');
    await assertSucceeds(setDoc(
      doc(db, 'conversations', convoId, 'readReceipts', 'userB'),
      { uid: 'userB', conversationId: convoId, lastReadMessageId: 'msg1', readAt: Date.now() },
      { merge: true },
    ));
  });

  test('participant cannot write another user read receipt', async () => {
    const db = authed('userA');
    await assertFails(setDoc(
      doc(db, 'conversations', convoId, 'readReceipts', 'userB'),
      { uid: 'userB', conversationId: convoId, lastReadMessageId: 'msg1', readAt: Date.now() },
    ));
  });
});

// ─── TEST 7: Catch-all Deny ───────────────────────────────────────────────────

describe('catch-all deny rule', () => {
  test('authenticated user cannot read from an arbitrary collection', async () => {
    await seed('arbitrary/doc1', { data: 'secret' });
    const db = authed('userA');
    await assertFails(getDoc(doc(db, 'arbitrary', 'doc1')));
  });

  test('unauthenticated user cannot read from an arbitrary collection', async () => {
    await seed('arbitrary/doc1', { data: 'secret' });
    const db = unauthed();
    await assertFails(getDoc(doc(db, 'arbitrary', 'doc1')));
  });

  test('no one can write to an arbitrary collection', async () => {
    const db = authed('userA');
    await assertFails(setDoc(doc(db, 'arbitrary', 'doc2'), { data: 'evil' }));
  });
});

// ─── TEST 8: Friends Subcollection ────────────────────────────────────────────

describe('users/{uid}/friends subcollection', () => {
  beforeEach(async () => {
    await seed('users/userA', { uid: 'userA', username: 'usera', displayName: 'User A' });
    await seed('users/userB', { uid: 'userB', username: 'userb', displayName: 'User B' });
  });

  test('user can read own friends list', async () => {
    await seed('users/userA/friends/userB', { uid: 'userB', since: 0 });
    const db = authed('userA');
    await assertSucceeds(getDoc(doc(db, 'users', 'userA', 'friends', 'userB')));
  });

  test('user cannot read another user friends list', async () => {
    await seed('users/userA/friends/userB', { uid: 'userB', since: 0 });
    const db = authed('userC');
    await assertFails(getDoc(doc(db, 'users', 'userA', 'friends', 'userB')));
  });

  test('bilateral write allowed: B can write into A friends list (accept flow)', async () => {
    // During accept, the recipient (userB) writes into both A's and B's friends subcollections.
    const db = authed('userB');
    await assertSucceeds(setDoc(
      doc(db, 'users', 'userA', 'friends', 'userB'),
      { uid: 'userB', since: serverTimestamp() },
    ));
  });

  test('unrelated user cannot write into A friends list', async () => {
    const db = authed('userC');
    await assertFails(setDoc(
      doc(db, 'users', 'userA', 'friends', 'userD'), // neither uid is C
      { uid: 'userD', since: serverTimestamp() },
    ));
  });
});
