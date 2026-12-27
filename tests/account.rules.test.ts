/**
 * Account deletion rules: only your own account, and a username is freed only together with its profile.
 *
 * Run against the Firestore emulator, like firestore.rules.test.ts.
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { deleteDoc, doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-hangout-account-rules-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    for (const u of ['ann', 'bob']) {
      await setDoc(doc(ctx.firestore(), 'users', u), { uid: u, username: u });
      await setDoc(doc(ctx.firestore(), 'usernames', u), { uid: u });
    }
    await setDoc(doc(ctx.firestore(), 'users/ann/friends/bob'), { at: 1 });
    await setDoc(doc(ctx.firestore(), 'users/bob/friends/ann'), { at: 1 });
  });
});

const db = (uid: string) => env.authenticatedContext(uid).firestore();

test('you can delete your own profile, username and friendships together', async () => {
  const f = db('ann');
  const batch = writeBatch(f);
  ['users/ann', 'usernames/ann', 'users/ann/friends/bob', 'users/bob/friends/ann'].forEach(p => batch.delete(doc(f, p)));
  await assertSucceeds(batch.commit());
  await assertSucceeds(deleteDoc(doc(f, 'users/ann'))); // repeating it is harmless
  await assertSucceeds(setDoc(doc(db('bob'), 'usernames/ann'), { uid: 'bob' })); // the name is free again
});

test('nobody can delete someone else', async () => {
  await assertFails(deleteDoc(doc(db('bob'), 'users/ann')));
  await assertFails(deleteDoc(doc(db('bob'), 'usernames/ann')));
  await assertFails(deleteDoc(doc(env.unauthenticatedContext().firestore(), 'users/ann')));
  await env.withSecurityRulesDisabled(ctx => deleteDoc(doc(ctx.firestore(), 'users/bob')));
  await assertFails(deleteDoc(doc(db('bob'), 'usernames/ann')));
});

test('a username can’t be given up while its profile exists, or handed over', async () => {
  await assertFails(deleteDoc(doc(db('ann'), 'usernames/ann')));
  await assertFails(updateDoc(doc(db('ann'), 'usernames/ann'), { uid: 'bob' }));
});
