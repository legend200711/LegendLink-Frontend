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
import {
  awardMedia, buyFood, buyItem, careForCompanion, evolveCompanion, feedCompanion, getEconomy, recordCapture, renameCompanion, saveShowcase, setCompanionAccessory,
} from '../src/features/flames/rewards/liveRewards';
import { DEFAULT_ECONOMY, mergeEconomy, priceOf, type EarnCategory } from '../src/features/flames/rewards/economy';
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
const utcDay = () => Math.floor(Date.now() / 86_400_000);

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
    await buyItem(as(A), A, ECO, 'companion', 'frost_fox', 'Testy');
    expect(await read(`flameWallets/${A}/owned/companion_frost_fox`)).toMatchObject({
      type: 'companion', stage: 1, xp: 0, feedXp: 0, waterXp: 0, careXp: 0, feeds: 0, waters: 0, happiness: 80, fullness: 50, hydration: 50, careDays: 0, accessory: null,
    });
    await buyFood(as(A), A, ECO, 'storm_steak', 3);
    expect(await wallet()).toEqual({ balance: 1000 - 400 - 105, earned: 1000, spent: 505 });
    expect((await read(`flameWallets/${A}/pantry/storm_steak`))?.count).toBe(3);
    await feedCompanion(as(A), A, ECO, 'frost_fox', 'storm_steak');
    await feedCompanion(as(A), A, ECO, 'frost_fox', 'storm_steak');
    const c = await read(`flameWallets/${A}/owned/companion_frost_fox`);
    expect(c).toMatchObject({ xp: 130, feedXp: 130, feeds: 2, fullness: 100, careDays: 1 });
    expect((await read(`flameWallets/${A}/pantry/storm_steak`))?.count).toBe(1);
    expect((await wallet()).balance).toBe(495); // feeding uses food, not extra points
    let feedings: Record<string, unknown>[] = [];
    await env.withSecurityRulesDisabled(async ctx => { feedings = (await getDocs(collection(ctx.firestore(), 'flameWallets', A, 'feedings'))).docs.map(d => d.data()); });
    expect(feedings).toHaveLength(2);
    expect(feedings[0]).toMatchObject({ companionId: 'frost_fox', foodId: 'storm_steak', xp: 65 });
  });

  test('forged feedings, XP and pantry changes are refused', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'ice_bear', 'Testy');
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
      b.update(doc(base, 'owned', 'companion_ice_bear'), { xp, feedXp: xp, feeds: 1, happiness: 90, fullness: 80, lastFedAt: serverTimestamp(), lastFeed: 'feed_forged0001', careDays: 1, lastCareDay: utcDay() });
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

describe('legendary frame expansion (server)', () => {
  const fund = (points: number, uid = A) => seed(`flameWallets/${uid}`, { uid, balance: points, earned: points, spent: 0, lastTx: 'seed', updatedAt: Timestamp.now() });
  const PAIR = [A, B].sort().join('__');
  const streak = (pairId: string, best: number, ids = pairId.split('__')) =>
    seed(`flameStreaks/${pairId}`, { participantIds: ids, count: best, best, lastDay: 0, last: {}, updatedAt: Timestamp.now() });

  test('new frames cost their configured price, once, and the history keeps every purchase', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'frame', 'shadow_reaper');
    await buyItem(as(A), A, ECO, 'frame', 'holiday_lights');
    const spent = priceOf(ECO, 'frame', 'shadow_reaper') + priceOf(ECO, 'frame', 'holiday_lights');
    expect(await wallet()).toEqual({ balance: 2000 - spent, earned: 2000, spent });
    await expect(buyItem(as(A), A, ECO, 'frame', 'shadow_reaper')).rejects.toThrow('owned');
    await assertFails(buyItem(as(A), A, { ...ECO, prices: { ...ECO.prices, frame_cosmic_legend: 1 } }, 'frame', 'cosmic_legend'));
    const txs = await ledger(A);
    expect(txs.map(t => t.id).sort()).toEqual(['buy_frame_holiday_lights', 'buy_frame_shadow_reaper']);
    expect((await wallet()).balance).toBe(2000 - spent);
  });

  test('configured prices apply to new frames too', async () => {
    await fund(500);
    await seed('flameConfig/economy', { prices: { frame_tiger_fury: 40 } });
    const eco = mergeEconomy((await read('flameConfig/economy')) ?? null);
    await assertSucceeds(buyItem(as(A), A, eco, 'frame', 'tiger_fury'));
    expect((await wallet()).balance).toBe(460);
  });

  test('streak frames need proof of a long enough Flame Streak the buyer is part of', async () => {
    await fund(5000);
    await streak(PAIR, 120);
    await streak('bob__carol', 2000);
    await assertFails(buyItem(as(A), A, ECO, 'frame', 'legend_100')); // no proof
    await assertFails(buyItem(as(A), A, ECO, 'frame', 'legend_100', undefined, 'bob__carol')); // someone else's streak
    await assertFails(buyItem(as(A), A, ECO, 'frame', 'legend_100', undefined, 'alice__nobody')); // no such streak
    await assertFails(buyItem(as(A), A, ECO, 'frame', 'legend_365', undefined, PAIR)); // 120 < 365
    await assertSucceeds(buyItem(as(A), A, ECO, 'frame', 'legend_100', undefined, PAIR));
    expect((await wallet()).balance).toBe(5000 - priceOf(ECO, 'frame', 'legend_100'));
    await streak(PAIR, 400);
    await assertSucceeds(buyItem(as(A), A, ECO, 'frame', 'legend_365', undefined, PAIR));
  });

  test('earned-only and awarded frames are refused unless the conditions are met', async () => {
    await fund(2999);
    await assertFails(buyItem(as(A), A, { ...ECO, unlockEarned: {} }, 'frame', 'eternal_flame')); // needs 3000 earned
    await fund(9000);
    await assertSucceeds(buyItem(as(A), A, ECO, 'frame', 'eternal_flame'));
    // Awarded frames have no price: no forged price or ownership gets them.
    await assertFails(buyItem(as(A), A, { ...ECO, prices: { ...ECO.prices, frame_founder_frame: 100 } }, 'frame', 'founder_frame'));
    await assertFails(buyItem(as(A), A, { ...ECO, prices: { ...ECO.prices, frame_og_legend: 1 } }, 'frame', 'og_legend'));
    await assertFails(setDoc(doc(as(A), 'flameWallets', A, 'owned', 'frame_founder_frame'), { type: 'frame', itemId: 'founder_frame', txId: 'buy_frame_founder_frame', at: serverTimestamp() }));
  });

  test('only owned frames can be equipped; awarded frames equip once granted', async () => {
    await fund(1000);
    await assertFails(saveShowcase(as(A), A, { frameId: 'pumpkin_king', companionId: null, form: null }));
    await buyItem(as(A), A, ECO, 'frame', 'pumpkin_king');
    await assertSucceeds(saveShowcase(as(A), A, { frameId: 'pumpkin_king', companionId: null, form: null }));
    await assertFails(saveShowcase(as(A), A, { frameId: 'founder_frame', companionId: null, form: null }));
    await seed(`flameWallets/${A}/owned/frame_founder_frame`, { type: 'frame', itemId: 'founder_frame', txId: 'award_founder', at: Timestamp.now() }); // granted by the owner
    await assertSucceeds(saveShowcase(as(A), A, { frameId: 'founder_frame', companionId: null, form: null }));
    expect((await read(`flameShowcase/${A}`))?.frameId).toBe('founder_frame');
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: null, form: null }));
    expect(await read(`flameWallets/${A}/owned/frame_pumpkin_king`)).toBeTruthy(); // ownership stays
  });
});

describe('profile display', () => {
  const fund = (points: number) => seed(`flameWallets/${A}`, { uid: A, balance: points, earned: points, spent: 0, lastTx: 'seed', updatedAt: Timestamp.now() });

  test('equip owned frames and companions; others can see the display but not the wallet', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'frame', 'shadow_wolf');
    await buyItem(as(A), A, ECO, 'companion', 'midnight_dragon', 'Testy');
    await saveShowcase(as(A), A, { frameId: 'shadow_wolf', companionId: 'midnight_dragon', form: 1 });
    const seen = await assertSucceeds(getDoc(doc(as(B), 'flameShowcase', A)));
    expect(seen.data()).toMatchObject({ frameId: 'shadow_wolf', companionId: 'midnight_dragon', form: 1, accessory: null });
    await assertFails(getDoc(doc(as(B), 'flameWallets', A)));
    await assertFails(getDoc(doc(as(B), 'flameWallets', A, 'owned', 'frame_shadow_wolf')));
    await assertFails(setDoc(doc(as(B), 'flameShowcase', A), { frameId: null, companionId: null, form: null, accessory: null, updatedAt: serverTimestamp() }));
    await saveShowcase(as(A), A, { frameId: null, companionId: 'midnight_dragon', form: 1 });
  });

  test('locked frames, companions, unreached forms and other accessories are refused', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'companion', 'neon_tiger', 'Testy');
    await assertFails(saveShowcase(as(A), A, { frameId: 'legendary_crown', companionId: null, form: null }));
    await expect(saveShowcase(as(A), A, { frameId: null, companionId: 'ice_bear', form: 1 })).rejects.toThrow('companion_locked');
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { frameId: null, companionId: 'ice_bear', form: 1, accessory: null, updatedAt: serverTimestamp() }));
    await expect(saveShowcase(as(A), A, { frameId: null, companionId: 'neon_tiger', form: 4 })).rejects.toThrow('form_locked');
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { frameId: null, companionId: 'neon_tiger', form: 4, accessory: null, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { frameId: null, companionId: 'neon_tiger', form: 1, accessory: 'legend_crown', updatedAt: serverTimestamp() }));
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: 'neon_tiger', form: 1 }));
  });
});

describe('companion adoption, care and evolution', () => {
  const fund = (points: number) => seed(`flameWallets/${A}`, { uid: A, balance: points, earned: points, spent: 0, lastTx: 'seed', updatedAt: Timestamp.now() });
  const owned = (id: string) => read(`flameWallets/${A}/owned/companion_${id}`);
  /** Requirements low enough to reach in a test. */
  const LOW = { s2: { totalXp: 25, feedXp: 15, waterXp: 10, careXp: 0, careDays: 1 }, s3: { totalXp: 40, feedXp: 15, waterXp: 10, careXp: 6, careDays: 1 } };
  const noCooldown = { water: { cooldownMin: 0 }, play: { cooldownMin: 0 }, pet: { cooldownMin: 0 } };

  test('one companion per member: the second adoption and double charges are refused', async () => {
    await fund(2000);
    await buyItem(as(A), A, ECO, 'companion', 'frost_fox', 'Testy');
    await expect(buyItem(as(A), A, ECO, 'companion', 'frost_fox', 'Testy')).rejects.toThrow('owned');
    await expect(buyItem(as(A), A, ECO, 'companion', 'ice_bear', 'Testy')).rejects.toThrow('companion_limit');
    expect(await wallet()).toEqual({ balance: 1600, earned: 2000, spent: 400 }); // charged once
    expect((await read(`flameWallets/${A}/slots/companion`))?.count).toBe(1);
    // A modified client that skips the check is refused by the server.
    await assertFails(buyItem(as(A), A, { ...ECO, maxCompanions: 5 }, 'companion', 'ice_bear', 'Testy'));
    // Forged: a companion without the slot counter.
    const db = as(A);
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'transactions', 'buy_companion_ice_bear'), { kind: 'purchase', amount: -500, itemType: 'companion', itemId: 'ice_bear', qty: 1, at: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A, 'owned', 'companion_ice_bear'), { type: 'companion', itemId: 'ice_bear', txId: 'buy_companion_ice_bear', at: serverTimestamp(), stage: 1, xp: 0, feedXp: 0, waterXp: 0, careXp: 0, feeds: 0, waters: 0, plays: 0, pets: 0, happiness: 80, fullness: 50, hydration: 50, careDays: 0, accessory: null });
    b.set(doc(db, 'flameWallets', A), { uid: A, balance: increment(-500), spent: increment(500), lastTx: 'buy_companion_ice_bear', updatedAt: serverTimestamp() }, { merge: true });
    await assertFails(b.commit());
    // Owner raises the limit: a second companion can be adopted (multiple ownership is built in).
    await seed('flameConfig/economy', { maxCompanions: 2 });
    await assertSucceeds(buyItem(as(A), A, await getEconomy(as(A)), 'companion', 'ice_bear', 'Testy'));
    expect((await read(`flameWallets/${A}/slots/companion`))?.count).toBe(2);
  });

  test('a new companion cannot start with progress', async () => {
    await fund(2000);
    const db = as(A);
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'transactions', 'buy_companion_frost_fox'), { kind: 'purchase', amount: -400, itemType: 'companion', itemId: 'frost_fox', qty: 1, at: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A, 'owned', 'companion_frost_fox'), { type: 'companion', itemId: 'frost_fox', txId: 'buy_companion_frost_fox', at: serverTimestamp(), stage: 4, xp: 0, feedXp: 0, waterXp: 0, careXp: 0, feeds: 0, waters: 0, plays: 0, pets: 0, happiness: 80, fullness: 50, hydration: 50, careDays: 0, accessory: null });
    b.set(doc(db, 'flameWallets', A, 'slots', 'companion'), { count: 1, lastTx: 'buy_companion_frost_fox', updatedAt: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A), { uid: A, balance: increment(-400), spent: increment(400), lastTx: 'buy_companion_frost_fox', updatedAt: serverTimestamp() }, { merge: true });
    await assertFails(b.commit());
  });

  test('water, play and pet give their configured experience, with cooldowns', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'frost_fox', 'Testy');
    await careForCompanion(as(A), A, ECO, 'frost_fox', 'water');
    await careForCompanion(as(A), A, ECO, 'frost_fox', 'play');
    await careForCompanion(as(A), A, ECO, 'frost_fox', 'pet');
    expect(await owned('frost_fox')).toMatchObject({ xp: 18, waterXp: 10, careXp: 8, feedXp: 0, waters: 1, plays: 1, pets: 1, hydration: 85, careDays: 1, lastCareDay: utcDay() });
    // Cooldown: the client says so, and a client that ignores it is refused.
    await expect(careForCompanion(as(A), A, ECO, 'frost_fox', 'water')).rejects.toThrow('cooldown');
    const noWait = { ...ECO, care: { water: { ...ECO.care.water, cooldownMin: 0 }, play: { ...ECO.care.play, cooldownMin: 0 }, pet: { ...ECO.care.pet, cooldownMin: 0 } } };
    await assertFails(careForCompanion(as(A), A, noWait, 'frost_fox', 'water'));
    await assertFails(careForCompanion(as(A), A, noWait, 'frost_fox', 'play'));
    // More XP than configured is refused.
    await seed('flameConfig/economy', { care: noCooldown });
    await assertFails(careForCompanion(as(A), A, { ...noWait, care: { ...noWait.care, water: { ...noWait.care.water, xp: 500 } } }, 'frost_fox', 'water'));
    await assertSucceeds(careForCompanion(as(A), A, await getEconomy(as(A)), 'frost_fox', 'water'));
    expect(await owned('frost_fox')).toMatchObject({ xp: 28, waterXp: 20, waters: 2, careDays: 1, hydration: 100 });
    expect((await wallet()).balance).toBe(600); // care is free
  });

  test('food and water are separate: watering does not count as feeding', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'frost_fox', 'Testy');
    await careForCompanion(as(A), A, ECO, 'frost_fox', 'water');
    const db = as(A);
    // Forged: watering that also adds feeding experience.
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'care', 'care_forged0001'), { companionId: 'frost_fox', kind: 'pet', xp: 2, at: serverTimestamp() });
    b.update(doc(db, 'flameWallets', A, 'owned', 'companion_frost_fox'), { xp: 12, careXp: 2, feedXp: 2, pets: 1, happiness: 80, lastPettedAt: serverTimestamp(), lastCare: 'care_forged0001' });
    await assertFails(b.commit());
    const c = await owned('frost_fox');
    expect(c).toMatchObject({ feedXp: 0, waterXp: 10 });
  });

  test('evolution needs its configured requirements, goes one stage at a time and keeps all progress', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'frost_fox', 'Testy');
    await buyFood(as(A), A, ECO, 'ember_berries', 2);
    await feedCompanion(as(A), A, ECO, 'frost_fox', 'ember_berries');
    await expect(evolveCompanion(as(A), A, ECO, 'frost_fox')).rejects.toThrow('not_ready');
    // A modified client with low requirements is refused by the server (defaults apply).
    await assertFails(evolveCompanion(as(A), A, mergeEconomy({ evolution: { all: { s2: { ...LOW.s2, waterXp: 0, totalXp: 15 } } } }), 'frost_fox'));
    await seed('flameConfig/economy', { evolution: { all: LOW }, care: noCooldown });
    const eco = await getEconomy(as(A));
    await expect(evolveCompanion(as(A), A, eco, 'frost_fox')).rejects.toThrow('not_ready'); // no water yet
    await assertFails(evolveCompanion(as(A), A, mergeEconomy({ evolution: { all: { s2: { ...LOW.s2, waterXp: 0, totalXp: 15 } } } }), 'frost_fox'));
    await careForCompanion(as(A), A, eco, 'frost_fox', 'water');
    expect(await evolveCompanion(as(A), A, eco, 'frost_fox')).toBe(2);
    expect(await owned('frost_fox')).toMatchObject({ stage: 2, xp: 25, feedXp: 15, waterXp: 10, feeds: 1, waters: 1 });
    let care: Record<string, unknown>[] = [];
    await env.withSecurityRulesDisabled(async ctx => { care = (await getDocs(collection(ctx.firestore(), 'flameWallets', A, 'care'))).docs.map(d => d.data()); });
    expect(care.filter(c => c.kind === 'evolve')).toEqual([expect.objectContaining({ companionId: 'frost_fox', stage: 2, xp: 0 })]);
    // Skipping a stage or editing the stage directly is refused.
    const db = as(A);
    const skip = writeBatch(db);
    skip.set(doc(db, 'flameWallets', A, 'care', 'care_forged0002'), { companionId: 'frost_fox', kind: 'evolve', xp: 0, stage: 4, at: serverTimestamp() });
    skip.update(doc(db, 'flameWallets', A, 'owned', 'companion_frost_fox'), { stage: 4, lastCare: 'care_forged0002' });
    await assertFails(skip.commit());
    await assertFails(updateDoc(doc(db, 'flameWallets', A, 'owned', 'companion_frost_fox'), { stage: 3 }));
    // Stage 3 also needs play experience.
    await expect(evolveCompanion(as(A), A, eco, 'frost_fox')).rejects.toThrow('not_ready');
    await careForCompanion(as(A), A, eco, 'frost_fox', 'play');
    await feedCompanion(as(A), A, eco, 'frost_fox', 'ember_berries');
    expect(await evolveCompanion(as(A), A, eco, 'frost_fox')).toBe(3);
    await saveShowcase(as(A), A, { frameId: null, companionId: 'frost_fox', form: 3 });
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: 'frost_fox', form: 2 })); // earlier forms stay available
  });

  test('evolution requirements can be set per companion', async () => {
    await fund(1000);
    await seed('flameConfig/economy', { evolution: { all: LOW, frost_fox: { s2: { totalXp: 500 } } }, care: noCooldown });
    const eco = await getEconomy(as(A));
    await buyItem(as(A), A, eco, 'companion', 'frost_fox', 'Testy');
    await buyFood(as(A), A, eco, 'ember_berries', 1);
    await feedCompanion(as(A), A, eco, 'frost_fox', 'ember_berries');
    await careForCompanion(as(A), A, eco, 'frost_fox', 'water');
    await expect(evolveCompanion(as(A), A, eco, 'frost_fox')).rejects.toThrow('not_ready');
    await assertFails(evolveCompanion(as(A), A, mergeEconomy({ evolution: { all: LOW } }), 'frost_fox'));
  });

  test('accessories unlock by stage; the profile shows the companion’s own accessory', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'ice_bear', 'Testy');
    await saveShowcase(as(A), A, { frameId: null, companionId: 'ice_bear', form: 1 });
    await expect(setCompanionAccessory(as(A), A, ECO, 'ice_bear', 'legend_crown')).rejects.toThrow('accessory_locked');
    await assertFails(setCompanionAccessory(as(A), A, { ...ECO, accessoryStage: { legend_crown: 1 } }, 'ice_bear', 'legend_crown'));
    await setCompanionAccessory(as(A), A, ECO, 'ice_bear', 'rune_collar');
    expect(await owned('ice_bear')).toMatchObject({ accessory: 'rune_collar' });
    expect(await read(`flameShowcase/${A}`)).toMatchObject({ accessory: 'rune_collar', form: 1 });
    await setCompanionAccessory(as(A), A, ECO, 'ice_bear', null);
    expect((await read(`flameShowcase/${A}`))?.accessory).toBeNull();
  });

  test('companions adopted before evolution keep working and keep their progress', async () => {
    await fund(1000);
    // A record from the earlier companion version: XP from feeding only.
    await seed(`flameWallets/${A}/owned/companion_mystic_cat`, { type: 'companion', itemId: 'mystic_cat', txId: 'buy_companion_mystic_cat', at: Timestamp.now(), xp: 120, feeds: 1, happiness: 80 });
    await seed(`flameShowcase/${A}`, { frameId: null, companionId: 'mystic_cat', appearance: 'classic', xp: 120, feeds: 1, updatedAt: Timestamp.now() });
    await careForCompanion(as(A), A, ECO, 'mystic_cat', 'water');
    await buyFood(as(A), A, ECO, 'ember_berries', 1);
    await feedCompanion(as(A), A, ECO, 'mystic_cat', 'ember_berries');
    expect(await owned('mystic_cat')).toMatchObject({ xp: 145, feedXp: 135, waterXp: 10, feeds: 2, waters: 1 });
    await seed('flameConfig/economy', { evolution: { all: LOW } });
    expect(await evolveCompanion(as(A), A, await getEconomy(as(A)), 'mystic_cat')).toBe(2);
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: 'mystic_cat', form: 2 }));
  });
});

describe('companion names', () => {
  const fund = (points: number, uid = A) => seed(`flameWallets/${uid}`, { uid, balance: points, earned: points, spent: 0, lastTx: 'seed', updatedAt: Timestamp.now() });
  const owned = (id: string, uid = A) => read(`flameWallets/${uid}/owned/companion_${id}`);
  const careDocs = async (uid = A) => {
    let out: Record<string, unknown>[] = [];
    await env.withSecurityRulesDisabled(async ctx => { out = (await getDocs(collection(ctx.firestore(), 'flameWallets', uid, 'care'))).docs.map(d => d.data()); });
    return out;
  };
  const LOW = { totalXp: 25, feedXp: 15, waterXp: 10, careXp: 0, careDays: 1 };
  /** A hand-written adoption, to check what the server accepts in the owned record. */
  function forgedAdoption(db: Firestore, extra: Record<string, unknown>) {
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'transactions', 'buy_companion_blue_flame_wolf'), { kind: 'purchase', amount: -400, itemType: 'companion', itemId: 'blue_flame_wolf', qty: 1, at: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A, 'owned', 'companion_blue_flame_wolf'), { type: 'companion', itemId: 'blue_flame_wolf', txId: 'buy_companion_blue_flame_wolf', at: serverTimestamp(), stage: 1, xp: 0, feedXp: 0, waterXp: 0, careXp: 0, feeds: 0, waters: 0, plays: 0, pets: 0, happiness: 80, fullness: 50, hydration: 50, careDays: 0, accessory: null, ...extra });
    b.set(doc(db, 'flameWallets', A, 'slots', 'companion'), { count: 1, lastTx: 'buy_companion_blue_flame_wolf', updatedAt: serverTimestamp() });
    b.set(doc(db, 'flameWallets', A), { uid: A, balance: increment(-400), spent: increment(400), lastTx: 'buy_companion_blue_flame_wolf', updatedAt: serverTimestamp() }, { merge: true });
    return b.commit();
  }

  test('adoption saves the chosen name; missing or unsafe names are refused by the app and the server', async () => {
    await fund(1000);
    await expect(buyItem(as(A), A, ECO, 'companion', 'blue_flame_wolf')).rejects.toThrow('name_required');
    await expect(buyItem(as(A), A, ECO, 'companion', 'blue_flame_wolf', '   ')).rejects.toThrow('name_required');
    await expect(buyItem(as(A), A, ECO, 'companion', 'blue_flame_wolf', '<b>Shadow</b>')).rejects.toThrow('name_invalid');
    await expect(buyItem(as(A), A, ECO, 'companion', 'blue_flame_wolf', 'S'.repeat(21))).rejects.toThrow('name_too_long');
    expect(await wallet()).toEqual({ balance: 1000, earned: 1000, spent: 0 });
    // The server checks the name too, whatever the app sends.
    for (const bad of [{}, { customName: '' }, { customName: '<b>Shadow</b>' }, { customName: ' Shadow' }, { customName: 'Two  spaces' }, { customName: 'S'.repeat(21) },
      { customName: 'Line\nbreak' }, { customName: 'Shadow', previousNames: ['Old'] }, { customName: 'Shadow' }]) {
      await assertFails(forgedAdoption(as(A), bad));
    }
    expect(await wallet()).toEqual({ balance: 1000, earned: 1000, spent: 0 });
    await assertSucceeds(forgedAdoption(as(A), { customName: 'Shadow', previousNames: [] })); // the same request with a valid name
    expect(await owned('blue_flame_wolf')).toMatchObject({ customName: 'Shadow', previousNames: [], stage: 1 });
    // Names are tidied before saving; letters from any language are welcome.
    await fund(1000, B);
    await buyItem(as(B), B, ECO, 'companion', 'midnight_dragon', '  Ryū   the  Bold ');
    expect(await owned('midnight_dragon', B)).toMatchObject({ customName: 'Ryū the Bold', previousNames: [] });
    const dragon = priceOf(ECO, 'companion', 'midnight_dragon');
    expect(await wallet(B)).toEqual({ balance: 1000 - dragon, earned: 1000, spent: dragon });
  });

  test('a double adoption request is charged once', async () => {
    await fund(1000);
    const results = await Promise.allSettled([
      buyItem(as(A), A, ECO, 'companion', 'electric_phoenix', 'Blaze'),
      buyItem(as(A), A, ECO, 'companion', 'electric_phoenix', 'Blaze'),
    ]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    const price = priceOf(ECO, 'companion', 'electric_phoenix');
    expect(await wallet()).toEqual({ balance: 1000 - price, earned: 1000, spent: price });
    expect((await ledger(A)).filter(t => t.kind === 'purchase')).toHaveLength(1);
  });

  test('the name stays the same through every evolution and all care', async () => {
    await fund(1000);
    await seed('flameConfig/economy', { evolution: { all: { s2: LOW, s3: LOW, s4: LOW } }, care: { water: { cooldownMin: 0 }, play: { cooldownMin: 0 }, pet: { cooldownMin: 0 } } });
    const eco = await getEconomy(as(A));
    await buyItem(as(A), A, eco, 'companion', 'blue_flame_wolf', 'Shadow');
    await buyFood(as(A), A, eco, 'ember_berries', 1);
    await feedCompanion(as(A), A, eco, 'blue_flame_wolf', 'ember_berries');
    await careForCompanion(as(A), A, eco, 'blue_flame_wolf', 'water');
    // An evolution that also changes the name is refused.
    const db = as(A);
    const b = writeBatch(db);
    b.set(doc(db, 'flameWallets', A, 'care', 'care_forged0003'), { companionId: 'blue_flame_wolf', kind: 'evolve', xp: 0, stage: 2, at: serverTimestamp() });
    b.update(doc(db, 'flameWallets', A, 'owned', 'companion_blue_flame_wolf'), { stage: 2, lastCare: 'care_forged0003', customName: 'Other' });
    await assertFails(b.commit());
    for (const stage of [2, 3, 4]) {
      expect(await evolveCompanion(as(A), A, eco, 'blue_flame_wolf')).toBe(stage);
      expect(await owned('blue_flame_wolf')).toMatchObject({ stage, customName: 'Shadow', previousNames: [] });
      await careForCompanion(as(A), A, eco, 'blue_flame_wolf', 'pet');
    }
    expect(await owned('blue_flame_wolf')).toMatchObject({ stage: 4, customName: 'Shadow' });
  });

  test('renaming is free, keeps everything else and records the previous names', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'shadow_panther', 'Storm');
    await buyFood(as(A), A, ECO, 'ember_berries', 1);
    await feedCompanion(as(A), A, ECO, 'shadow_panther', 'ember_berries');
    await careForCompanion(as(A), A, ECO, 'shadow_panther', 'water');
    const before = await owned('shadow_panther');
    const balance = await wallet();
    expect(await renameCompanion(as(A), A, ECO, 'shadow_panther', ' Night  Storm ')).toBe('Night Storm');
    const after = await owned('shadow_panther');
    expect(after).toMatchObject({ customName: 'Night Storm', previousNames: ['Storm'], xp: before!.xp, feeds: 1, waters: 1, stage: 1 });
    expect((after!.at as Timestamp).toMillis()).toBe((before!.at as Timestamp).toMillis()); // adoption date kept
    expect(after!.lastRenamedAt).toBeInstanceOf(Timestamp);
    expect(await wallet()).toEqual(balance); // free
    expect((await careDocs()).filter(c => c.kind === 'rename')).toEqual([expect.objectContaining({ companionId: 'shadow_panther', from: 'Storm', to: 'Night Storm', xp: 0 })]);
    expect((await careDocs()).filter(c => c.kind === 'water')).toHaveLength(1); // history kept
    await expect(renameCompanion(as(A), A, ECO, 'shadow_panther', 'Night Storm')).rejects.toThrow('same_name');
    await expect(renameCompanion(as(A), A, ECO, 'shadow_panther', '<img src=x>')).rejects.toThrow('name_invalid');
    // Forged renames are refused: no history entry, a bad name, a wrong old name, rewritten previous names, other changes.
    const db = as(A);
    const ref = doc(db, 'flameWallets', A, 'owned', 'companion_shadow_panther');
    await assertFails(updateDoc(ref, { customName: 'Sneaky' }));
    const forge = (id: string, entry: Record<string, unknown>, update: Record<string, unknown>) => {
      const b = writeBatch(db);
      b.set(doc(db, 'flameWallets', A, 'care', id), { companionId: 'shadow_panther', kind: 'rename', xp: 0, at: serverTimestamp(), ...entry });
      b.update(ref, { lastCare: id, lastRenamedAt: serverTimestamp(), ...update });
      return b.commit();
    };
    await assertFails(forge('care_forged0004', { from: 'Night Storm', to: '<b>x</b>' }, { customName: '<b>x</b>', previousNames: ['Storm', 'Night Storm'] }));
    await assertFails(forge('care_forged0005', { from: 'Somebody', to: 'Onyx' }, { customName: 'Onyx', previousNames: ['Storm', 'Somebody'] }));
    await assertFails(forge('care_forged0006', { from: 'Night Storm', to: 'Onyx' }, { customName: 'Onyx', previousNames: [] }));
    await assertFails(forge('care_forged0007', { from: 'Night Storm', to: 'Onyx' }, { customName: 'Onyx', previousNames: ['Storm', 'Night Storm'], xp: 9999 }));
    await assertSucceeds(forge('care_forged0008', { from: 'Night Storm', to: 'Onyx' }, { customName: 'Onyx', previousNames: ['Storm', 'Night Storm'] }));
    // Only the newest 10 previous names stay on the record; every rename stays in the history.
    for (let i = 1; i <= 10; i++) await renameCompanion(as(A), A, ECO, 'shadow_panther', `Storm ${i}`);
    const prev = (await owned('shadow_panther'))!.previousNames as string[];
    expect(prev).toHaveLength(10);
    expect(prev[0]).toBe('Onyx');
    expect(prev[9]).toBe('Storm 9');
    expect((await careDocs()).filter(c => c.kind === 'rename')).toHaveLength(12);
  });

  test('another member cannot rename or change my companion', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'blue_flame_wolf', 'Shadow');
    await assertFails(renameCompanion(as(B), A, ECO, 'blue_flame_wolf', 'Stolen'));
    const db = as(B);
    await assertFails(updateDoc(doc(db, 'flameWallets', A, 'owned', 'companion_blue_flame_wolf'), { customName: 'Stolen' }));
    await assertFails(setDoc(doc(db, 'flameWallets', A, 'care', 'care_forged0009'), { companionId: 'blue_flame_wolf', kind: 'rename', xp: 0, from: 'Shadow', to: 'Stolen', at: serverTimestamp() }));
    await assertFails(getDoc(doc(db, 'flameWallets', A, 'owned', 'companion_blue_flame_wolf')));
    await assertFails(setDoc(doc(db, 'flameShowcase', A), { frameId: null, companionId: null, form: null, accessory: null, updatedAt: serverTimestamp() }));
    expect(await owned('blue_flame_wolf')).toMatchObject({ customName: 'Shadow' });
  });

  test('the profile shows the name, stage, adoption date and care, kept up to date; it can be hidden', async () => {
    await fund(1000);
    await buyItem(as(A), A, ECO, 'companion', 'electric_phoenix', 'Blaze');
    await saveShowcase(as(A), A, { frameId: null, companionId: 'electric_phoenix', form: 1 });
    const show = async () => (await assertSucceeds(getDoc(doc(as(B), 'flameShowcase', A)))).data()!;
    const adoptedAt = (await owned('electric_phoenix'))!.at as Timestamp;
    let s = await show();
    expect(s).toMatchObject({ companionId: 'electric_phoenix', name: 'Blaze', stage: 1, form: 1, xp: 0, feeds: 0, waters: 0, careDays: 0 });
    expect((s.adoptedAt as Timestamp).toMillis()).toBe(adoptedAt.toMillis());
    await buyFood(as(A), A, ECO, 'ember_berries', 1);
    await feedCompanion(as(A), A, ECO, 'electric_phoenix', 'ember_berries');
    await careForCompanion(as(A), A, ECO, 'electric_phoenix', 'water');
    await renameCompanion(as(A), A, ECO, 'electric_phoenix', 'Volt');
    s = await show();
    expect(s).toMatchObject({ name: 'Volt', xp: 25, feeds: 1, waters: 1, careDays: 1 });
    // The profile can only copy the companion's real details.
    const fake = { frameId: null, companionId: 'electric_phoenix', form: 1, accessory: null, name: 'Volt', stage: 1, adoptedAt, xp: 25, careDays: 1, feeds: 1, waters: 1, updatedAt: serverTimestamp() };
    await assertSucceeds(setDoc(doc(as(A), 'flameShowcase', A), fake));
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { ...fake, name: 'Fake' }));
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { ...fake, xp: 9999 }));
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { ...fake, stage: 4, form: 4 }));
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { ...fake, adoptedAt: Timestamp.fromMillis(0) }));
    // Hidden: nothing about the companion is left on the profile.
    await saveShowcase(as(A), A, { frameId: null, companionId: null, form: null });
    s = await show();
    expect(s).toMatchObject({ companionId: null, name: null, stage: null, xp: null });
    await assertFails(setDoc(doc(as(A), 'flameShowcase', A), { frameId: null, companionId: null, form: null, accessory: null, name: 'Volt', updatedAt: serverTimestamp() }));
  });

  test('companions adopted before names show their catalog name and can be named later', async () => {
    await seed(`flameWallets/${A}/owned/companion_mystic_cat`, { type: 'companion', itemId: 'mystic_cat', txId: 'buy_companion_mystic_cat', at: Timestamp.now(), stage: 2, xp: 120, feeds: 1, happiness: 80 });
    await assertSucceeds(saveShowcase(as(A), A, { frameId: null, companionId: 'mystic_cat', form: 2 }));
    expect(await read(`flameShowcase/${A}`)).toMatchObject({ name: null, stage: 2 });
    await renameCompanion(as(A), A, ECO, 'mystic_cat', 'Nova');
    expect(await owned('mystic_cat')).toMatchObject({ customName: 'Nova', previousNames: ['Luma'], stage: 2, xp: 120 });
    expect(await read(`flameShowcase/${A}`)).toMatchObject({ name: 'Nova', stage: 2 });
  });
});
