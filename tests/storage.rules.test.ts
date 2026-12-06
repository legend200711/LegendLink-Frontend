/**
 * Legends Hangout — Storage Security Rules Test Suite
 *
 * Uses @firebase/rules-unit-testing v3 against the local Storage emulator.
 *
 * Prerequisites:
 *   1. `npm install --save-dev @firebase/rules-unit-testing firebase jest ts-jest @types/jest`
 *   2. Firebase emulators running: `firebase emulators:start --only storage`
 *   3. Run tests: `jest tests/storage.rules.test.ts`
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
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RULES_PATH = resolve(__dirname, '../storage.rules');
const PROJECT_ID = 'legends-hangout-storage-rules-test';

let testEnv: RulesTestEnvironment;

// 1-pixel transparent PNG (valid image for MIME type tests)
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function makeFile(content: Uint8Array, type: string): Blob {
  return new Blob([content], { type });
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    storage: {
      rules: readFileSync(RULES_PATH, 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

// ─── Chat Media ───────────────────────────────────────────────────────────────

describe('media/{ownerUid}/{conversationId}/{filename}', () => {
  test('owner can upload a valid image', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'media/userA/conv1/photo.jpg');
    const blob = makeFile(TINY_PNG, 'image/jpeg');
    await assertSucceeds(uploadBytes(storageRef, blob));
  });

  test('non-owner cannot upload to another user media path', async () => {
    const storage = testEnv.authenticatedContext('userB').storage();
    const storageRef = ref(storage, 'media/userA/conv1/evil.jpg'); // userA's path
    const blob = makeFile(TINY_PNG, 'image/jpeg');
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('unauthenticated user cannot upload', async () => {
    const storage = testEnv.unauthenticatedContext().storage();
    const storageRef = ref(storage, 'media/userA/conv1/anon.jpg');
    const blob = makeFile(TINY_PNG, 'image/jpeg');
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('owner cannot upload an unsupported MIME type (PDF)', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'media/userA/conv1/document.pdf');
    const blob = makeFile(TINY_PNG, 'application/pdf'); // wrong type
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('owner cannot upload file exceeding 20 MB image limit', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'media/userA/conv1/huge.jpg');
    const oversized = new Uint8Array(21 * 1024 * 1024); // 21 MB
    const blob = makeFile(oversized, 'image/jpeg');
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('authenticated user can read (download URL requires auth)', async () => {
    // First upload as owner
    const ownerStorage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(ownerStorage, 'media/userA/conv1/readable.jpg');
    await uploadBytes(storageRef, makeFile(TINY_PNG, 'image/jpeg'));

    // Different authenticated user should be able to read
    const readerStorage = testEnv.authenticatedContext('userB').storage();
    const readRef = ref(readerStorage, 'media/userA/conv1/readable.jpg');
    await assertSucceeds(getDownloadURL(readRef));
  });

  test('unauthenticated user cannot read (download) media', async () => {
    // Upload as owner
    const ownerStorage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(ownerStorage, 'media/userA/conv1/private.jpg');
    await uploadBytes(storageRef, makeFile(TINY_PNG, 'image/jpeg'));

    // Unauthenticated attempt to read
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const anonRef = ref(anonStorage, 'media/userA/conv1/private.jpg');
    await assertFails(getDownloadURL(anonRef));
  });

  test('owner can delete their own media', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'media/userA/conv1/todelete.jpg');
    await uploadBytes(storageRef, makeFile(TINY_PNG, 'image/jpeg'));
    await assertSucceeds(deleteObject(storageRef));
  });

  test('non-owner cannot delete another user media', async () => {
    const ownerStorage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(ownerStorage, 'media/userA/conv1/owned.jpg');
    await uploadBytes(storageRef, makeFile(TINY_PNG, 'image/jpeg'));

    const attackerStorage = testEnv.authenticatedContext('userB').storage();
    const attackRef = ref(attackerStorage, 'media/userA/conv1/owned.jpg');
    await assertFails(deleteObject(attackRef));
  });
});

// ─── Avatars ──────────────────────────────────────────────────────────────────

describe('avatars/{ownerUid}/{filename}', () => {
  test('owner can upload a valid image as avatar', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'avatars/userA/avatar.png');
    const blob = makeFile(TINY_PNG, 'image/png');
    await assertSucceeds(uploadBytes(storageRef, blob));
  });

  test('owner cannot upload a video as avatar', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'avatars/userA/clip.mp4');
    const blob = makeFile(TINY_PNG, 'video/mp4'); // not image
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('non-owner cannot upload to another user avatar path', async () => {
    const storage = testEnv.authenticatedContext('userB').storage();
    const storageRef = ref(storage, 'avatars/userA/avatar.png');
    const blob = makeFile(TINY_PNG, 'image/png');
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('authenticated user can read any avatar', async () => {
    const ownerStorage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(ownerStorage, 'avatars/userA/pub.png');
    await uploadBytes(storageRef, makeFile(TINY_PNG, 'image/png'));

    const readerStorage = testEnv.authenticatedContext('userB').storage();
    const readRef = ref(readerStorage, 'avatars/userA/pub.png');
    await assertSucceeds(getDownloadURL(readRef));
  });

  test('unauthenticated user cannot read an avatar', async () => {
    const ownerStorage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(ownerStorage, 'avatars/userA/pub2.png');
    await uploadBytes(storageRef, makeFile(TINY_PNG, 'image/png'));

    const anonStorage = testEnv.unauthenticatedContext().storage();
    const anonRef = ref(anonStorage, 'avatars/userA/pub2.png');
    await assertFails(getDownloadURL(anonRef));
  });
});

// ─── Moment Media ─────────────────────────────────────────────────────────────

describe('moments/{ownerUid}/{filename}', () => {
  test('owner can upload valid moment media', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'moments/userA/clip.mp4');
    // Minimal MP4 buffer (just enough bytes; size matters, not validity for emulator)
    const blob = makeFile(new Uint8Array(100), 'video/mp4');
    await assertSucceeds(uploadBytes(storageRef, blob));
  });

  test('non-owner cannot upload to another user moments path', async () => {
    const storage = testEnv.authenticatedContext('userB').storage();
    const storageRef = ref(storage, 'moments/userA/clip.mp4');
    const blob = makeFile(new Uint8Array(100), 'video/mp4');
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('unauthenticated user cannot upload moment media', async () => {
    const storage = testEnv.unauthenticatedContext().storage();
    const storageRef = ref(storage, 'moments/userA/clip.mp4');
    const blob = makeFile(new Uint8Array(100), 'video/mp4');
    await assertFails(uploadBytes(storageRef, blob));
  });
});

// ─── Catch-all Deny ───────────────────────────────────────────────────────────

describe('catch-all deny rule', () => {
  test('no user can write to an arbitrary storage path', async () => {
    const storage = testEnv.authenticatedContext('userA').storage();
    const storageRef = ref(storage, 'arbitrary/path/file.txt');
    const blob = makeFile(new Uint8Array(10), 'text/plain');
    await assertFails(uploadBytes(storageRef, blob));
  });

  test('unauthenticated user cannot write anywhere', async () => {
    const storage = testEnv.unauthenticatedContext().storage();
    const storageRef = ref(storage, 'media/anything/file.jpg');
    const blob = makeFile(TINY_PNG, 'image/jpeg');
    await assertFails(uploadBytes(storageRef, blob));
  });
});
