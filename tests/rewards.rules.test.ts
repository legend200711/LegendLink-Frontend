/**
 * Flame Rewards — server-side validation (Firestore rules) exercised with the real client code
 * (src/features/flames/rewards/liveRewards.ts) plus forged requests that must be refused.
 * Run with the Firestore emulator: npm run test:rules
 */
import { initializeTestEnvironment, RulesTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { doc, getDoc, getDocs, collection, setDoc, updateDoc, writeBatch, increment, serverTimestamp, Timestamp, type Firestore } from 'firebase/firestore';
import { awardMedia, buyFood, buyItem, feedCompanion, getEconomy, recordCapture, saveShowcase } from '../src/features/flames/rewards/liveRewards';
import { DEFAULT_ECONOMY, mergeEconomy, type EarnCategory } from '../src/features/flames/rewards/economy';
import { dayNumber, walletFromLedger, type WalletTx } from '../src/features/flames/core';

const __dirname = dirname(fileURLToPath(import.meta.url));
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'legends-hangout-rewards-test',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await env.cleanup(); });
afterEach(async () => { await env.clearFirestore(); });

const A = 'alice', B = 'bob';
const CONV = [A, B].sort().join('_');
const ECO = DEFAULT_ECONOMY;
const as = (uid: string) => env.authenticatedContext(uid).firestore() as unknown as Firestore;
const seed = (path: string, data: object) => env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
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
const wallet = async (uid = A) => {
  const w = await read(`flameWallets/${uid}`);
  return { balance: w?.balance ?? 0, earned: w?.earned ?? 0, spent: w?.spent ?? 0 };
};

async function setup() {
  await seed(`conversations/${CONV}`, { participantIds: [A, B].sort(), preview: '', updatedAt: 0, unreadCount: 0, title: '' });
  await seed(`flameProfiles/${A}`, { zone: 'UTC', offset: 0, updatedAt: Timestamp.fromMillis(Date.now() - 86_400_000) });
  await seed(`flameProfiles/${B}`, { zone: 'UTC', offset: 0, updatedAt: Timestamp.fromMillis(Date.now() - 86_400_000) });
}
let n = 0;
/** A message successfully sent through messaging (what messagesService writes). */
async function send(from: string, kind: 'image' | 'video' | 'audio' | null) {
  const id = `m${++n}`;
  await setDoc(doc(as(from), 'conversations', CONV, 'messages', id), {
    conversationId: CONV, senderId: from, reactions: {}, status: 'sent', createdAt: serverTimestamp(),
    ...(kind ? { mediaUrl: `https://media.example/${id}`, mediaKind: kind } : { text: 'hi' }),
  });
  return id;
}
const hash = (c: string) => Buffer.from(c).toString('hex').repeat(32).slice(0, 64); // a valid hex fingerprint per label
const award = (messageId: string, category: EarnCategory, h: string, uid = A, eco = ECO) =>
  awardMedia(as(uid), uid, eco, { convId: CONV, messageId, category, mediaHash: h, offset: 0 });
const today = () => dayNumber(Date.now(), 0);

/** A hand-built media award batch (what a modified client might send). */
function forgedAward(db: Firestore, o: { messageId: string; category: EarnCategory; amount: number; h: string; day?: number; uid?: string; dayAwards?: number }) {
  const uid = o.uid ?? A;
  const txId = `media_${CONV}_${o.messageId}`;
  const base = doc(db, 'flameWallets', uid);
  const day = o.day ?? today();
  const b = writeBatch(db);
  b.set(doc(base, 'transactions', txId), { kind: 'media', amount: o.amount, category: o.category, convId: CONV, messageId: o.messageId, mediaHash: o.h, day, at: serverTimestamp() });
  b.set(doc(base, 'mediaSeen', o.h), { txId, at: serverTimestamp() });
  b.set(doc(base, 'earnDays', String(day)), { awards: o.dayAwards !== undefined ? o.dayAwards : increment(1), points: increment(o.amount), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
  b.set(base, { uid, earned: increment(o.amount), balance: increment(o.amount), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
  return b.commit();
}

describe('earning Flame Points for media', () => {
  test('video earns 10, gallery photo earns 5, in-app filtered camera photo earns 20', async () => {
    await setup();
    expect(await award(await send(A, 'video'), 'video', hash('1'))).toMatchObject({ status: 'awarded', amount: 10 });
    expect(await award(await send(A, 'image'), 'photo', hash('2'))).toMatchObject({ status: 'awarded', amount: 5 });
    await recordCapture(as(A), A, hash('3'), 'electric-blue-flames');
    expect(await award(await send(A, 'image'), 'camera_filter', hash('3'))).toMatchObject({ status: 'awarded', amount: 20 });
    expect(await wallet()).toEqual({ balance: 35, earned: 35, spent: 0 });
    const tx = await read(`flameWallets/${A}/transactions/media_${CONV}_m${n}`);
    expect(tx).toMatchObject({ kind: 'media', amount: 20, category: 'camera_filter', messageId: `m${n}`, convId: CONV, mediaHash: hash('3') });
    expect(tx?.at).toBeInstanceOf(Timestamp);
  });

  test('a gallery photo cannot claim the filtered-camera reward', async () => {
    await setup();
    const m = await send(A, 'image');
    await assertFails(award(m, 'camera_filter', hash('4'))); // no camera capture of this file
    await recordCapture(as(A), A, hash('5'), 'neon');
    await assertFails(forgedAward(as(A), { messageId: m, category: 'camera_filter', amount: 20, h: hash('4') })); // capture of another file
    await assertSucceeds(forgedAward(as(A), { messageId: m, category: 'photo', amount: 5, h: hash('4') })); // control
  });

  test('unsent media earns nothing: no message, a text message, or audio', async () => {
    await setup();
    await assertFails(award('never-sent', 'photo', hash('6')));
    await assertFails(award(await send(A, null), 'photo', hash('7')));
    await assertFails(award(await send(A, 'audio'), 'video', hash('8')));
    await assertFails(award(await send(A, 'image'), 'video', hash('9'))); // wrong category for the media
    expect(await wallet()).toEqual({ balance: 0, earned: 0, spent: 0 });
  });

  test('wrong amounts, someone else’s message and old messages are refused', async () => {
    await setup();
    const m = await send(A, 'image');
    await assertFails(forgedAward(as(A), { messageId: m, category: 'photo', amount: 20, h: hash('a') }));
    await assertFails(award(await send(B, 'video'), 'video', hash('b'))); // Bob's message
    await seed(`conversations/${CONV}/messages/old`, { conversationId: CONV, senderId: A, mediaUrl: 'x', mediaKind: 'video', status: 'sent', createdAt: Timestamp.fromMillis(Date.now() - 40 * 60_000) });
    await assertFails(award('old', 'video', hash('c')));
  });

  test('the same message cannot claim twice', async () => {
    await setup();
    const m = await send(A, 'video');
    expect((await award(m, 'video', hash('d'))).status).toBe('awarded');
    expect(await award(m, 'video', hash('d'))).toEqual({ status: 'skipped', reason: 'already_rewarded' });
    await assertFails(forgedAward(as(A), { messageId: m, category: 'video', amount: 10, h: hash('e') }));
    expect(await wallet()).toEqual({ balance: 10, earned: 10, spent: 0 });
  });

  test('resending the same media earns nothing', async () => {
    await setup();
    expect((await award(await send(A, 'image'), 'photo', hash('f'))).status).toBe('awarded');
    const again = await send(A, 'image');
    expect(await award(again, 'photo', hash('f'))).toEqual({ status: 'skipped', reason: 'duplicate_media' });
    await assertFails(forgedAward(as(A), { messageId: again, category: 'photo', amount: 5, h: hash('f') }));
    expect((await wallet()).balance).toBe(5);
  });

  test('configurable daily limits are enforced by the server', async () => {
    await setup();
    await seed('flameConfig/economy', { limits: { dailyAwards: 2, dailyPoints: 100 } });
    const eco = await getEconomy(as(A));
    expect(eco.limits.dailyAwards).toBe(2);
    await award(await send(A, 'image'), 'photo', hash('g'), A, eco);
    await award(await send(A, 'image'), 'photo', hash('h'), A, eco);
    const third = await send(A, 'image');
    expect(await award(third, 'photo', hash('i'), A, eco)).toEqual({ status: 'skipped', reason: 'daily_limit' });
    await assertFails(forgedAward(as(A), { messageId: third, category: 'photo', amount: 5, h: hash('i') })); // over the limit
    await assertFails(forgedAward(as(A), { messageId: third, category: 'photo', amount: 5, h: hash('i'), dayAwards: 0 })); // counter reset
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'earnDays', String(today())), { awards: 0, points: 0, lastTx: 'x', updatedAt: serverTimestamp() }));
    expect((await wallet()).balance).toBe(10);
  });

  test('configurable earning values: the server uses flameConfig/economy', async () => {
    await setup();
    await seed('flameConfig/economy', { earn: { video: 12 } });
    const eco = await getEconomy(as(A));
    const m = await send(A, 'video');
    await assertFails(forgedAward(as(A), { messageId: m, category: 'video', amount: 10, h: hash('j') }));
    expect(await award(m, 'video', hash('j'), A, eco)).toMatchObject({ status: 'awarded', amount: 12 });
  });

  test('balances cannot be edited by the client', async () => {
    await setup();
    await award(await send(A, 'video'), 'video', hash('k'));
    await assertFails(updateDoc(doc(as(A), 'flameWallets', A), { balance: 9999 }));
    await assertFails(updateDoc(doc(as(A), 'flameWallets', A), { balance: increment(50), earned: increment(50), lastTx: 'made_up', updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'transactions', 'gift'), { kind: 'media', amount: 1000, at: serverTimestamp() }));
    await assertFails(getDoc(doc(as(B), 'flameWallets', A))); // private
  });
});

describe('spending: frames, companions, food', () => {
  const fund = (points: number, uid = A) => seed(`flameWallets/${uid}`, { uid, balance: points, earned: points, spent: 0, lastTx: 'seed', updatedAt: Timestamp.now() });

  test('frames unlock for their configured price, once', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'frame', 'blue_flame');
    expect(await wallet()).toEqual({ balance: 850, earned: 1000, spent: 150 });
    expect(await read(`flameWallets/${A}/owned/frame_blue_flame`)).toMatchObject({ type: 'frame', itemId: 'blue_flame', txId: 'buy_frame_blue_flame' });
    await expect(buyItem(as(A), A, ECO, 'frame', 'blue_flame')).rejects.toThrow('owned');
    // Forged: same purchase again, or a different price.
    const db = as(A);
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'transactions', 'buy_frame_electric_blue'), { kind: 'purchase', amount: -1, itemType: 'frame', itemId: 'electric_blue', qty: 1, at: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A, 'owned', 'frame_electric_blue'), { type: 'frame', itemId: 'electric_blue', txId: 'buy_frame_electric_blue', at: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A), { uid: A, balance: increment(-1), spent: increment(1), lastTx: 'buy_frame_electric_blue', updatedAt: serverTimestamp() }, { merge: true });
    await assertFails(b.commit());
    // Owning without paying.
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'owned', 'frame_neon_phoenix'), { type: 'frame', itemId: 'neon_phoenix', txId: 'buy_frame_neon_phoenix', at: serverTimestamp() }));
  });

  test('prices come from config; unpriced, unaffordable and exclusive items are refused by the server', async () => {
    await fund(900);
    await seed('flameConfig/economy', { prices: { frame_blue_flame: 0, frame_electric_blue: 200 } });
    const eco = mergeEconomy((await read('flameConfig/economy')) ?? null);
    // Client checks bypassed: the rules still refuse.
    await assertFails(buyItem(as(A), A, { ...eco, prices: { ...eco.prices, frame_blue_flame: 150 } }, 'frame', 'blue_flame'));
    await assertFails(buyItem(as(A), A, { ...eco, prices: { ...eco.prices, frame_electric_blue: 150 } }, 'frame', 'electric_blue'));
    await assertSucceeds(buyItem(as(A), A, eco, 'frame', 'electric_blue'));
    expect((await wallet()).balance).toBe(700);
    await assertFails(buyItem(as(A), A, { ...eco, unlockEarned: {} }, 'frame', 'eternal_blaze')); // needs 1000 earned
    await assertFails(buyItem(as(A), A, { ...eco, prices: { ...eco.prices, frame_legendary_crown: 1 } }, 'frame', 'legendary_crown')); // costs 750 > 700
    expect((await wallet()).balance).toBe(700);
  });

  test('companions unlock; food costs points; feeding deducts food and grows the companion', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'frost_fox');
    expect(await read(`flameWallets/${A}/owned/companion_frost_fox`)).toMatchObject({ type: 'companion', xp: 0, feeds: 0, happiness: 80 });
    await buyFood(as(A), A, ECO, 'storm_steak', 3);
    expect(await wallet()).toEqual({ balance: 1000 - 400 - 105, earned: 1000, spent: 505 });
    expect((await read(`flameWallets/${A}/pantry/storm_steak`))?.count).toBe(3);
    const r = await feedCompanion(as(A), A, ECO, 'frost_fox', 'storm_steak');
    expect(r).toEqual({ before: 0, after: 65 });
    await feedCompanion(as(A), A, ECO, 'frost_fox', 'storm_steak');
    const c = await read(`flameWallets/${A}/owned/companion_frost_fox`);
    expect(c).toMatchObject({ xp: 130, feeds: 2 });
    expect((await read(`flameWallets/${A}/pantry/storm_steak`))?.count).toBe(1);
    expect((await wallet()).balance).toBe(495); // feeding uses food, not extra points
    let feedings: Record<string, unknown>[] = [];
    await env.withSecurityRulesDisabled(async ctx => { feedings = (await getDocs(collection(ctx.firestore(), 'flameWallets', A, 'feedings'))).docs.map(d => d.data()); });
    expect(feedings).toHaveLength(2);
    expect(feedings[0]).toMatchObject({ companionId: 'frost_fox', foodId: 'storm_steak', xp: 65 });
  });

  test('forged feedings, XP and pantry changes are refused', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'ice_bear');
    await expect(feedCompanion(as(A), A, ECO, 'ice_bear', 'frost_fish')).rejects.toThrow('no_food');
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'pantry', 'frost_fish'), { count: 5, lastTx: 'free', updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as(A), 'flameWallets', A, 'owned', 'companion_ice_bear'), { xp: 5000 }));
    await buyFood(as(A), A, ECO, 'frost_fish', 1);
    const db = as(A);
    const base = doc(db, 'flameWallets', A);
    const forged = (xp: number, count: number | ReturnType<typeof increment>) => {
      const b = writeBatch(db);
      b.set(doc(base, 'feedings', 'feed_forged0001'), { companionId: 'ice_bear', foodId: 'frost_fish', xp, happiness: 90, at: serverTimestamp() });
      b.set(doc(base, 'pantry', 'frost_fish'), { count, lastFeed: 'feed_forged0001', updatedAt: serverTimestamp() }, { merge: true });
      b.update(doc(base, 'owned', 'companion_ice_bear'), { xp, feeds: 1, happiness: 90, lastFedAt: serverTimestamp(), lastFeed: 'feed_forged0001' });
      return b.commit();
    };
    await assertFails(forged(999, increment(-1))); // more XP than the food gives
    await assertFails(forged(35, 1)); // food not used up
    await assertSucceeds(forged(35, increment(-1))); // control
    await expect(feedCompanion(as(A), A, ECO, 'ice_bear', 'frost_fish')).rejects.toThrow('no_food'); // used up
  });

  test('a balance can never go negative', async () => {
    await fund(10);
    await expect(buyFood(as(A), A, ECO, 'frost_fish', 1)).rejects.toThrow('insufficient');
    const db = as(A);
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'transactions', 'food_forgedx01'), { kind: 'purchase', amount: -20, itemType: 'food', itemId: 'frost_fish', qty: 1, at: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A, 'pantry', 'frost_fish'), { count: increment(1), lastTx: 'food_forgedx01', updatedAt: serverTimestamp() }, { merge: true });
    b.set(doc(db, 'flameWallets', A), { uid: A, balance: increment(-20), spent: increment(20), lastTx: 'food_forgedx01', updatedAt: serverTimestamp() }, { merge: true });
    await assertFails(b.commit());
    expect((await wallet()).balance).toBe(10);
  });

  test('wallet equals its ledger after earning and spending', async () => {
    await setup();
    await award(await send(A, 'video'), 'video', hash('l'));
    await recordCapture(as(A), A, hash('m'), 'f');
    await award(await send(A, 'image'), 'camera_filter', hash('m'));
    await buyFood(as(A), A, ECO, 'ember_berries', 2);
    const w = await wallet();
    expect(w).toEqual({ balance: 10, earned: 30, spent: 20 });
    expect(walletFromLedger(await ledger(A))).toEqual(w);
  });
});

describe('profile display', () => {
  const fund = (points: number) => seed(`flameWallets/${A}`, { uid: A, balance: points, earned: points, spent: 0, lastTx: 'seed', updatedAt: Timestamp.now() });

  test('equip owned frames and companions; others can see the display but not the wallet', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'frame', 'shadow_wolf');
    await buyItem(as(A), A, ECO, 'companion', 'midnight_dragon');
    await saveShowcase(as(A), A, { frameId: 'shadow_wolf', companionId: 'midnight_dragon', appearance: 'classic' });
    const seen = await assertSucceeds(getDoc(doc(as(B), 'flameShowcase', A)));
    expect(seen.data()).toMatchObject({ frameId: 'shadow_wolf', companionId: 'midnight_dragon', appearance: 'classic', xp: 0 });
    await assertFails(getDoc(doc(as(B), 'flameWallets', A)));
    await assertFails(getDoc(doc(as(B), 'flameWallets', A, 'owned', 'frame_shadow_wolf')));
    await assertFails(setDoc(doc(as(B), 'flameShowcase', A), { frameId: null, companionId: null, appearance: null, xp: 0, feeds: 0, updatedAt: serverTimestamp() }));
    // Change frame back to none.
    await saveShowcase(as(A), A, { frameId: null, companionId: 'midnight_dragon', appearance: 'classic' });
  });

  test('locked frames, companions, appearances and inflated XP are refused', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'companion', 'neon_tiger');
    await assertFails(saveShowcase(as(A), A, { frameId: 'legendary_crown', companionId: null, appearance: null }));
    await expect(saveShowcase(as(A), A, { frameId: null, companionId: 'ice_bear', appearance: 'classic' })).rejects.toThrow('companion_locked');
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { frameId: null, companionId: 'ice_bear', appearance: 'classic', xp: 0, feeds: 0, updatedAt: serverTimestamp() }));
    await assertFails(saveShowcase(as(A), A, { frameId: null, companionId: 'neon_tiger', appearance: 'legendary' }));
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { frameId: null, companionId: 'neon_tiger', appearance: 'classic', xp: 5000, feeds: 0, updatedAt: serverTimestamp() }));
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: 'neon_tiger', appearance: 'classic' }));
  });

  test('progression: feeding levels the companion up and unlocks appearances; the display follows', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'companion', 'mystic_cat');
    await saveShowcase(as(A), A, { frameId: null, companionId: 'mystic_cat', appearance: 'classic' });
    await assertFails(saveShowcase(as(A), A, { frameId: null, companionId: 'mystic_cat', appearance: 'ember' })); // level 3 = 120 XP
    await buyFood(as(A), A, ECO, 'starlight_cake', 1);
    await feedCompanion(as(A), A, ECO, 'mystic_cat', 'starlight_cake'); // +120 XP → level 3
    expect((await read(`flameShowcase/${A}`))?.xp).toBe(120);
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: 'mystic_cat', appearance: 'ember' }));
  });
});
