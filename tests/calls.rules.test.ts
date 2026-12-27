/**
 * Call rules: who can ring whom, who can answer, and what each side may change.
 *
 * Run against the Firestore emulator, like firestore.rules.test.ts.
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-hangout-calls-rules-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(() => env.cleanup());

const db = (uid: string) => env.authenticatedContext(uid).firestore();
const call = (as: string, id = 'c1') => doc(db(as), 'calls', id);
const ring = (from = 'ann', to = 'bob', extra = {}) => ({ callerId: from, calleeId: to, kind: 'voice', status: 'ringing', createdAt: serverTimestamp(), offer: 'offer', callerCam: false, ...extra });
const answer = () => ({ status: 'active', answer: 'answer', answeredAt: serverTimestamp(), calleeCam: false });
const finish = (status: string) => ({
  status, endedAt: serverTimestamp(), offer: deleteField(), answer: deleteField(), callerIce: deleteField(), calleeIce: deleteField(), callerCam: deleteField(), calleeCam: deleteField(),
});
const seed = (id: string, data: object) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'calls', id), data));

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const f = ctx.firestore();
    for (const [a, b] of [['ann', 'bob'], ['bob', 'ann'], ['ann', 'dan'], ['dan', 'ann'], ['eve', 'bob']]) await setDoc(doc(f, 'users', a, 'friends', b), { at: 1 });
    await setDoc(doc(f, 'users', 'dan', 'blocked', 'ann'), { at: 1 });
  });
  await seed('c1', { ...ring(), createdAt: 1 });
});

describe('starting a call', () => {
  test('friends can call each other', async () => {
    await assertSucceeds(setDoc(call('ann', 'n'), ring()));
    await assertSucceeds(setDoc(call('bob', 'n2'), ring('bob', 'ann', { kind: 'video', callerCam: true })));
  });
  test('strangers, one-sided friends and blocked people cannot', async () => {
    await assertFails(setDoc(call('cat', 'n'), ring('cat', 'bob')));
    await assertFails(setDoc(call('eve', 'n'), ring('eve', 'bob')));
    await assertFails(setDoc(call('ann', 'n'), ring('ann', 'dan')));
  });
  test('nobody can call as someone else, call themselves, or skip ringing', async () => {
    await assertFails(setDoc(call('ann', 'n'), ring('bob', 'ann')));
    await assertFails(setDoc(call('ann', 'n'), ring('ann', 'ann')));
    await assertFails(setDoc(call('ann', 'n'), ring('ann', 'bob', { status: 'active' })));
    await assertFails(setDoc(call('ann', 'n'), ring('ann', 'bob', { createdAt: 5 })));
    await assertFails(setDoc(call('ann', 'n'), ring('ann', 'bob', { extra: 1 })));
    await assertFails(setDoc(call('ann', 'n'), ring('ann', 'bob', { offer: 'x'.repeat(60001) })));
    await assertFails(setDoc(doc(env.unauthenticatedContext().firestore(), 'calls', 'n'), ring()));
  });
});

describe('reading calls', () => {
  test('only the two people can read a call', async () => {
    await assertSucceeds(getDoc(call('ann')));
    await assertSucceeds(getDoc(call('bob')));
    await assertFails(getDoc(call('cat')));
  });
  test('each person can list their own calls and nobody else’s', async () => {
    await assertSucceeds(getDocs(query(collection(db('bob'), 'calls'), where('calleeId', '==', 'bob'), where('status', '==', 'ringing'))));
    await assertSucceeds(getDocs(query(collection(db('ann'), 'calls'), where('callerId', '==', 'ann'), limit(40))));
    await assertFails(getDocs(query(collection(db('cat'), 'calls'), where('calleeId', '==', 'bob'))));
    await assertFails(getDocs(collection(db('ann'), 'calls')));
  });
});

describe('answering and connecting', () => {
  test('only the person called can answer, once', async () => {
    await assertFails(updateDoc(call('ann'), answer()));
    await assertFails(updateDoc(call('cat'), answer()));
    await assertSucceeds(updateDoc(call('bob'), answer()));
    await assertFails(updateDoc(call('bob'), answer()));
  });
  test('each side can only change its own connection details', async () => {
    await assertSucceeds(updateDoc(call('ann'), { callerIce: arrayUnion('a') }));
    await assertSucceeds(updateDoc(call('bob'), { calleeIce: arrayUnion('b'), calleeCam: true }));
    await assertFails(updateDoc(call('ann'), { calleeIce: arrayUnion('a') }));
    await assertFails(updateDoc(call('bob'), { callerCam: true }));
    await assertFails(updateDoc(call('ann'), { offer: 'other' }));
    await assertFails(updateDoc(call('ann'), { calleeId: 'cat' }));
    await assertFails(updateDoc(call('cat'), { callerIce: arrayUnion('c') }));
  });
});

describe('finishing a call', () => {
  test('either person can end an active call', async () => {
    await updateDoc(call('bob'), answer());
    await assertFails(updateDoc(call('cat'), finish('ended')));
    await assertFails(updateDoc(call('bob'), finish('declined')));
    await assertSucceeds(updateDoc(call('ann'), finish('ended')));
  });
  test('only the person called can decline or be busy', async () => {
    await assertFails(updateDoc(call('ann'), finish('declined')));
    await assertFails(updateDoc(call('ann'), finish('ended')));
    await assertSucceeds(updateDoc(call('bob'), finish('declined')));
  });
  test('the caller can give up while it rings', () => assertSucceeds(updateDoc(call('ann'), finish('missed'))));
  test('connection details must be removed, and a finished call stays finished', async () => {
    await assertFails(updateDoc(call('ann'), { status: 'missed', endedAt: serverTimestamp() }));
    await updateDoc(call('ann'), finish('missed'));
    await assertFails(updateDoc(call('bob'), answer()));
    await assertFails(updateDoc(call('ann'), { callerIce: arrayUnion('a') }));
    await assertFails(deleteDoc(call('ann')));
  });
});
