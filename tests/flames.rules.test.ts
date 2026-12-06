/**
 * Flame Streaks & Flame Points — server-side validation (Firestore rules) exercised with the
 * real client transaction code (src/features/flames/liveFlames.ts).
 * Run with the Firestore emulator: npm run test:rules
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { writeBatch, deleteDoc, doc, getDoc, getDocs, collection, setDoc, updateDoc, increment, serverTimestamp, Timestamp, type Firestore } from 'firebase/firestore';
import { recordQualifyingMessage, saveFlameProfile, getPointsPerDay, toStreak } from '../src/features/flames/liveFlames';
import { dayNumber, pairIdFor, txIdFor, walletFromLedger, type WalletTx } from '../src/features/flames/core';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-hangout-flames-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });
afterEach(async () => { await env.clearFirestore(); });

const A = 'alice', B = 'bob', C = 'carol';
const PAIR = pairIdFor(A, B);
const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
async function seed(path: string, data: object) {
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
}
async function read(path: string) {
  let out: Record<string, unknown> | undefined;
  await env.withSecurityRulesDisabled(async ctx => { out = (await getDoc(doc(ctx.firestore(), path))).data(); });
  return out;
}
async function ledger(uid: string): Promise<WalletTx[]> {
  let out: WalletTx[] = [];
  await env.withSecurityRulesDisabled(async ctx => {
    const snap = await getDocs(collection(ctx.firestore(), 'flameWallets', uid, 'transactions'));
    out = snap.docs.map(d => ({ id: d.id, kind: d.data().kind, amount: d.data().amount, at: 0 }));
  });
  return out;
}

async function friends(a = A, b = B) {
  await seed(`users/${a}/friends/${b}`, { uid: b });
  await seed(`users/${b}/friends/${a}`, { uid: a });
  await seed(`conversations/${[a, b].sort().join('_')}`, { participantIds: [a, b].sort(), preview: '', updatedAt: 0, unreadCount: 0, title: '' });
}
/** Pins a time zone offset directly (simulates a profile saved more than 20 h ago). */
const pinOffset = (uid: string, offset: number) => seed(`flameProfiles/${uid}`, { zone: 'Test/Zone', offset, updatedAt: Timestamp.fromMillis(Date.now() - 2 * 86_400_000) });
let n = 0;
/** Sends a real message as `from` in the DM (server timestamp, like messagesService.sendMessage). */
async function send(from: string, to: string, text = 'hey') {
  const id = `m${++n}`;
  await setDoc(doc(as(from), 'conversations', [from, to].sort().join('_'), 'messages', id), {
    conversationId: [from, to].sort().join('_'), senderId: from, text, reactions: {}, status: 'sent', createdAt: serverTimestamp(),
  });
  return id;
}
const record = (from: string, to: string, id: string) => recordQualifyingMessage(as(from), from, to, id);
const today = (offset: number) => dayNumber(Date.now(), offset);

describe('first streak day', () => {
  test('first message creates the streak and records only my contribution', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    const r = await record(A, B, await send(A, B));
    expect(r).toMatchObject({ status: 'recorded', completed: false, count: 0, points: 0 });
    const s = toStreak(PAIR, (await read(`flameStreaks/${PAIR}`))!);
    expect(s.count).toBe(0);
    expect(s.last[A].day).toBe(today(0));
    expect(s.last[B]).toBeUndefined();
  });

  test('both participants qualifying completes day 1 and pays both once', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await record(A, B, await send(A, B));
    const r = await record(B, A, await send(B, A, 'yo'));
    expect(r).toMatchObject({ status: 'recorded', completed: true, count: 1, points: 10 });
    const s = (await read(`flameStreaks/${PAIR}`))!;
    expect(s).toMatchObject({ count: 1, best: 1, lastDay: today(0) });
    for (const u of [A, B]) {
      expect(await read(`flameWallets/${u}`)).toMatchObject({ earned: 10, balance: 10 });
      expect(await read(`flameWallets/${u}/transactions/${txIdFor(PAIR, today(0))}`)).toMatchObject({ kind: 'streak_day', amount: 10, streak: 1 });
    }
  });
});

describe('one-sided activity and duplicates', () => {
  test('only one participant messaging never completes a day', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await record(A, B, await send(A, B, `msg ${i}`)));
    expect(results[0].status).toBe('recorded');
    expect(results.slice(1).every(r => r.status === 'duplicate')).toBe(true);
    expect((await read(`flameStreaks/${PAIR}`))!.count).toBe(0);
    expect(await read(`flameWallets/${A}`)).toBeUndefined();
  });

  test('duplicate messages after completion do not award again', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await record(A, B, await send(A, B));
    await record(B, A, await send(B, A));
    expect((await record(B, A, await send(B, A, 'again'))).status).toBe('duplicate');
    expect((await record(A, B, await send(A, B, 'again'))).status).toBe('duplicate');
    expect(await read(`flameWallets/${A}`)).toMatchObject({ earned: 10, balance: 10 });
    expect(await ledger(B)).toHaveLength(1);
  });
});

describe('point award duplication & manipulation', () => {
  beforeEach(async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await record(A, B, await send(A, B));
    await record(B, A, await send(B, A));
  });
  const tx = (uid: string) => doc(as(A), 'flameWallets', uid, 'transactions', txIdFor(PAIR, today(0)));

  test('the same award id cannot be written again', async () => {
    await assertFails(setDoc(tx(A), { kind: 'streak_day', amount: 10, pairId: PAIR, day: today(0), streak: 1, friendId: B, at: serverTimestamp() }));
  });
  test('a client cannot add points to a wallet directly', async () => {
    await assertFails(updateDoc(doc(as(A), 'flameWallets', A), { balance: increment(1000), earned: increment(1000) }));
    await assertFails(setDoc(doc(as(A), 'flameWallets', A), { uid: A, earned: 9999, balance: 9999, lastTx: 'x', updatedAt: serverTimestamp() }));
  });
  test('a client cannot invent an award for another day or change the amount', async () => {
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'transactions', txIdFor(PAIR, today(0) + 1)),
      { kind: 'streak_day', amount: 10, pairId: PAIR, day: today(0) + 1, streak: 2, friendId: B, at: serverTimestamp() }));
  });
  test('a client cannot change the streak count or best', async () => {
    await assertFails(updateDoc(doc(as(A), 'flameStreaks', PAIR), { count: 50, best: 50 }));
    await assertFails(updateDoc(doc(as(A), 'flameStreaks', PAIR), { lastDay: today(0) + 1, count: 2 }));
  });
  test('ledger entries are immutable and only the owner can read a wallet', async () => {
    await assertFails(updateDoc(tx(A), { amount: 500 }));
    await assertSucceeds(getDoc(doc(as(A), 'flameWallets', A)));
    await assertFails(getDoc(doc(as(B), 'flameWallets', A)));
    await assertFails(getDoc(doc(as(C), 'flameStreaks', PAIR)));
  });
});

describe('qualification checks', () => {
  test('a contribution cannot claim a day other than the message’s day', async () => {
    await friends(); await pinOffset(A, 0);
    const id = await send(A, B);
    const wrong = String(today(0) + 1);
    await assertFails(setDoc(doc(as(A), 'flameStreaks', PAIR, 'days', wrong), { [A]: { at: serverTimestamp(), msg: id } }));
  });
  test('a hand-built batch passes only with the real day (control) — a shifted day is refused', async () => {
    await friends(); await pinOffset(A, 0);
    const id = await send(A, B);
    const attempt = (day: number) => {
      const db = as(A);
      const b = writeBatch(db);
      b.set(doc(db, 'flameStreaks', PAIR), { participantIds: [A, B], count: 0, best: 0, lastDay: 0, createdAt: serverTimestamp(), last: { [A]: { day, prev: 0, at: serverTimestamp() } } });
      b.set(doc(db, 'flameStreaks', PAIR, 'days', String(day)), { [A]: { at: serverTimestamp(), msg: id } });
      return b.commit();
    };
    await assertFails(attempt(today(0) + 1));
    await assertFails(attempt(today(0) - 1));
    await assertSucceeds(attempt(today(0)));
  });
  test('a hand-built completion is refused unless the friend really messaged that day (control)', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    const D = today(0);
    await seed(`flameStreaks/${PAIR}`, { participantIds: [A, B], count: 3, best: 3, lastDay: D - 1, createdAt: Timestamp.now(),
      last: { [A]: { day: D - 1, prev: D - 2, at: Timestamp.now() }, [B]: { day: D - 1, prev: D - 2, at: Timestamp.now() } } });
    const forge = async () => {
      const id = await send(A, B);
      const db = as(A);
      const b = writeBatch(db);
      const txId = txIdFor(PAIR, D);
      b.set(doc(db, 'flameStreaks', PAIR, 'days', String(D)), { [A]: { at: serverTimestamp(), msg: id } }, { merge: true });
      b.update(doc(db, 'flameStreaks', PAIR), { [`last.${A}`]: { day: D, prev: D - 1, at: serverTimestamp() }, count: 4, best: 4, lastDay: D, completedAt: serverTimestamp() });
      for (const [u, f] of [[A, B], [B, A]]) {
        b.set(doc(db, 'flameWallets', u, 'transactions', txId), { kind: 'streak_day', amount: 10, pairId: PAIR, day: D, streak: 4, friendId: f, at: serverTimestamp() });
        b.set(doc(db, 'flameWallets', u), { uid: u, earned: increment(10), balance: increment(10), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
      }
      return b.commit();
    };
    await assertFails(forge());                     // Bob has no message on day D
    expect(await read(`flameWallets/${A}`)).toBeUndefined();
    const bobMsg = await send(B, A);                // Bob really messages
    await seed(`flameStreaks/${PAIR}/days/${D}`, { [B]: { at: Timestamp.now(), msg: bobMsg } });
    await assertSucceeds(forge());                  // the same batch is now legitimate
    expect(await read(`flameWallets/${B}`)).toMatchObject({ earned: 10, balance: 10 });
  });
  test('old messages do not qualify (sent more than 30 minutes ago)', async () => {
    await friends(); await pinOffset(A, 0);
    await seed(`conversations/${A}_${B}/messages/old`, { conversationId: `${A}_${B}`, senderId: A, text: 'old', status: 'sent', reactions: {}, createdAt: Timestamp.fromMillis(Date.now() - 2 * 3_600_000) });
    await expect(record(A, B, 'old')).rejects.toMatchObject({ code: 'permission-denied' });
  });
  test('messages to someone who is not a friend do not qualify', async () => {
    await friends(); await pinOffset(A, 0);
    await env.withSecurityRulesDisabled(async ctx => { await deleteDoc(doc(ctx.firestore(), `users/${A}/friends/${B}`)); });
    await expect(record(A, B, await send(A, B))).rejects.toMatchObject({ code: 'permission-denied' });
  });
  test('a reversed or non-canonical pair id is refused', async () => {
    await friends(); await pinOffset(A, 0);
    const id = await send(A, B);
    const reversed = `${B}__${A}`;
    await assertFails(setDoc(doc(as(A), 'flameStreaks', reversed), { participantIds: [B, A], count: 0, best: 0, lastDay: 0, createdAt: serverTimestamp(), last: { [A]: { day: today(0), prev: 0, at: serverTimestamp() } } }));
    expect(id).toBeTruthy();
  });
  test('without a time-zone profile nothing is recorded', async () => {
    await friends();
    expect((await record(A, B, await send(A, B))).status).toBe('no-profile');
  });
});

describe('time zones', () => {
  test('each person’s message counts toward their own calendar day', async () => {
    // UTC+14 and UTC−12 are always on different calendar days.
    await friends(); await pinOffset(A, 840); await pinOffset(B, -720);
    const ra = await record(A, B, await send(A, B));
    const rb = await record(B, A, await send(B, A));
    expect(ra.status === 'recorded' && rb.status === 'recorded').toBe(true);
    if (ra.status === 'recorded' && rb.status === 'recorded') {
      expect(ra.day).toBe(today(840));
      expect(rb.day).toBe(today(-720));
      expect(ra.day).not.toBe(rb.day);
      expect(rb.completed).toBe(false); // different days → not the same daily window
    }
  });

  test('time zone changes are limited to once every 20 hours', async () => {
    const db = as(A);
    const first = await saveFlameProfile(db, A, 'Asia/Tokyo');
    expect(first.saved).toBe(true);
    await assertFails(setDoc(doc(db, 'flameProfiles', A), { zone: 'America/Los_Angeles', offset: -480, updatedAt: serverTimestamp() }));
    const second = await saveFlameProfile(db, A, 'Pacific/Honolulu');
    expect(second.saved).toBe(false);
    // Same offset, different label: allowed.
    await assertSucceeds(setDoc(doc(db, 'flameProfiles', A), { zone: 'Asia/Seoul', offset: 540, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'flameProfiles', A), { zone: 'Bad', offset: 7, updatedAt: serverTimestamp() }));
  });
});

describe('daily rollover, missed days and progression', () => {
  /** A streak whose last completed day is `lastDay` with `count` days. */
  async function existing(count: number, lastDay: number) {
    await seed(`flameStreaks/${PAIR}`, {
      participantIds: [A, B], count, best: count, lastDay, createdAt: Timestamp.now(),
      last: { [A]: { day: lastDay, prev: lastDay - 1, at: Timestamp.now() }, [B]: { day: lastDay, prev: lastDay - 1, at: Timestamp.now() } },
    });
  }

  test('completing the next day continues the streak (rollover)', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await existing(7, today(0) - 1);
    await record(A, B, await send(A, B));
    const r = await record(B, A, await send(B, A));
    expect(r).toMatchObject({ completed: true, count: 8 });
    expect(await read(`flameStreaks/${PAIR}`)).toMatchObject({ count: 8, best: 8, lastDay: today(0) });
  });

  test('after a missed day the streak restarts at 1 and best is kept', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await existing(30, today(0) - 3);
    await record(A, B, await send(A, B));
    const r = await record(B, A, await send(B, A));
    expect(r).toMatchObject({ completed: true, count: 1 });
    expect(await read(`flameStreaks/${PAIR}`)).toMatchObject({ count: 1, best: 30 });
  });

  test('a day that was already completed cannot be completed again', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await existing(5, today(0));
    // Both sent today already per the seeded streak; a fresh contribution for today is a duplicate.
    expect((await record(A, B, await send(A, B))).status).toBe('duplicate');
  });

  test('two consecutive days: balance equals the ledger and the count grows by one per day', async () => {
    await friends(); await pinOffset(A, -720); await pinOffset(B, -720);
    await record(A, B, await send(A, B));
    await record(B, A, await send(B, A));
    const d1 = today(-720);
    // Next calendar day: shift both to an offset whose day is exactly d1 + 1.
    const off = [840, 780, 720, 660, 600, 540, 480].find(o => today(o) === d1 + 1);
    expect(off).toBeDefined();
    await pinOffset(A, off!); await pinOffset(B, off!);
    await record(A, B, await send(A, B));
    const r = await record(B, A, await send(B, A));
    expect(r).toMatchObject({ completed: true, count: 2 });
    for (const u of [A, B]) {
      const w = await read(`flameWallets/${u}`);
      const fromLedger = walletFromLedger(await ledger(u));
      expect(w).toMatchObject({ earned: 20, balance: 20 });
      expect(fromLedger).toEqual({ earned: 20, balance: 20, spent: 0 });
    }
  });
});

describe('configurable award value', () => {
  test('flameConfig/points sets the amount and clients cannot change it', async () => {
    await seed('flameConfig/points', { perStreakDay: 25 });
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    expect(await getPointsPerDay(as(A))).toBe(25);
    await assertFails(setDoc(doc(as(A), 'flameConfig', 'points'), { perStreakDay: 1000 }));
    await record(A, B, await send(A, B));
    const r = await record(B, A, await send(B, A));
    expect(r).toMatchObject({ completed: true, points: 25 });
    expect(await read(`flameWallets/${A}`)).toMatchObject({ earned: 25, balance: 25 });
  });

  test('spending is not possible until rewards are approved', async () => {
    await friends(); await pinOffset(A, 0); await pinOffset(B, 0);
    await record(A, B, await send(A, B));
    await record(B, A, await send(B, A));
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'transactions', 'redeem_1'), { kind: 'redeem', amount: -10, rewardId: 'x', at: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(A), 'flameWallets', A), { balance: increment(-10), spent: increment(10) }));
  });
});
