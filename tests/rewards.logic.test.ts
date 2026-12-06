/**
 * Flame Points spending, profile frames and Legendary Companions — pure logic (mirrors the rules).
 */
import { EMPTY_WALLET, walletFromLedger } from '../src/features/flames/core';
import { DEFAULT_ECONOMY as ECO, mergeEconomy, priceOf } from '../src/features/flames/rewards/economy';
import {
  appearanceUnlocked, categoryFor, cosmetics, earnedAchievements, earnMedia, emptyRewards, feed, fullness, happinessNow, HAPPINESS_FLOOR,
  levelInfo, purchase, purchaseBlocker, setShowcase, xpForLevel, type RewardsState,
} from '../src/features/flames/rewards/logic';

const T = Date.UTC(2026, 11, 6, 12);
const H = 'a'.repeat(64), H2 = 'b'.repeat(64), H3 = 'c'.repeat(64);
const earn = (st: RewardsState, msg: string, category: 'video' | 'photo' | 'camera_filter', hash: string, day = 100) =>
  earnMedia(st, ECO, { convId: 'u1_u2', messageId: msg, category, mediaHash: hash, day, at: T });
const rich = (points: number): RewardsState => emptyRewards({ balance: points, earned: points, spent: 0 });
const ok = <T>(r: { ok: true; state: T } | { ok: false; reason: string }): T => { if (!r.ok) throw new Error(r.reason); return r.state; };

describe('earning', () => {
  test('categories: video, gallery photo, filtered camera photo; audio earns nothing', () => {
    expect(categoryFor('video', false)).toBe('video');
    expect(categoryFor('video', true)).toBe('video');
    expect(categoryFor('image', false)).toBe('photo');
    expect(categoryFor('image', true)).toBe('camera_filter');
    expect(categoryFor('audio', false)).toBeNull();
    expect(categoryFor(undefined, false)).toBeNull();
  });

  test('video earns 10, gallery photo 5, filtered camera photo 20', () => {
    let st = emptyRewards(EMPTY_WALLET);
    st = ok(earn(st, 'm1', 'video', H));
    expect(st.wallet.balance).toBe(10);
    st = ok(earn(st, 'm2', 'photo', H2));
    expect(st.wallet.balance).toBe(15);
    st = ok(earn(st, 'm3', 'camera_filter', H3));
    expect(st.wallet).toEqual({ balance: 35, earned: 35, spent: 0 });
    expect(st.txs[0]).toMatchObject({ id: 'media_u1_u2_m3', kind: 'media', amount: 20, category: 'camera_filter', messageId: 'm3', mediaHash: H3 });
  });

  test('the same message cannot claim twice; the same media resent earns nothing', () => {
    let st = ok(earn(emptyRewards(EMPTY_WALLET), 'm1', 'photo', H));
    expect(earn(st, 'm1', 'photo', H2)).toEqual({ ok: false, reason: 'already_rewarded' });
    expect(earn(st, 'm9', 'photo', H)).toEqual({ ok: false, reason: 'duplicate_media' });
    st = ok(earn(st, 'm2', 'photo', H2));
    expect(st.wallet.balance).toBe(10);
  });

  test('daily limits (awards and points) are enforced and reset the next day', () => {
    const eco = mergeEconomy({ limits: { dailyAwards: 2, dailyPoints: 25 } });
    let st = emptyRewards(EMPTY_WALLET);
    const e = (m: string, c: 'video' | 'photo' | 'camera_filter', h: string, day = 100) => earnMedia(st, eco, { convId: 'c', messageId: m, category: c, mediaHash: h, day, at: T });
    st = ok(e('1', 'video', '1'.repeat(64)));
    expect(e('2', 'camera_filter', '2'.repeat(64))).toEqual({ ok: false, reason: 'daily_limit' }); // 10+20 > 25 points
    st = ok(e('3', 'video', '3'.repeat(64)));
    expect(e('4', 'photo', '4'.repeat(64))).toEqual({ ok: false, reason: 'daily_limit' }); // 3rd award
    st = ok(e('5', 'photo', '5'.repeat(64), 101));
    expect(st.wallet.balance).toBe(25);
  });

  test('wallet always equals its ledger', () => {
    let st = emptyRewards(EMPTY_WALLET);
    st = ok(earn(st, 'm1', 'video', H));
    st = ok(earn(st, 'm2', 'camera_filter', H2));
    st = ok(purchase(st, ECO, { type: 'food', itemId: 'ember_berries', qty: 2, nonce: 'abcdefgh1', at: T }));
    expect(st.wallet).toEqual(walletFromLedger([...st.txs].reverse()));
    expect(st.wallet).toEqual({ balance: 10, earned: 30, spent: 20 });
  });
});

describe('economy config', () => {
  test('owner overrides merge over defaults; malformed values are ignored', () => {
    const eco = mergeEconomy({ earn: { video: 12, photo: 'x' }, prices: { frame_blue_flame: 99, frame_new_one: 10 }, levelXp: [0, 'bad'] });
    expect(eco.earn).toEqual({ video: 12, photo: 5, camera_filter: 20 });
    expect(priceOf(eco, 'frame', 'blue_flame')).toBe(99);
    expect(priceOf(eco, 'frame', 'new_one')).toBe(10);
    expect(eco.levelXp).toEqual(ECO.levelXp);
    expect(mergeEconomy(null)).toBe(ECO);
  });
});

describe('profile frames', () => {
  test('buying deducts the configured price; it unlocks once and can be equipped and changed', () => {
    let st = rich(1000);
    st = ok(purchase(st, ECO, { type: 'frame', itemId: 'blue_flame', at: T }));
    expect(st.wallet).toEqual({ balance: 850, earned: 1000, spent: 150 });
    expect(purchase(st, ECO, { type: 'frame', itemId: 'blue_flame', at: T })).toEqual({ ok: false, reason: 'owned' });
    expect(setShowcase(st, ECO, { frameId: 'electric_blue', companionId: null, appearance: null })).toEqual({ ok: false, reason: 'frame_locked' });
    st = ok(setShowcase(st, ECO, { frameId: 'blue_flame', companionId: null, appearance: null }));
    st = ok(purchase(st, ECO, { type: 'frame', itemId: 'electric_blue', at: T }));
    st = ok(setShowcase(st, ECO, { frameId: 'electric_blue', companionId: null, appearance: null }));
    expect(st.showcase.frameId).toBe('electric_blue');
  });

  test('not enough points, exclusive requirements, unpriced and unknown items are refused', () => {
    expect(purchaseBlocker(rich(100), ECO, { type: 'frame', itemId: 'blue_flame', at: T })).toBe('insufficient');
    expect(purchaseBlocker(rich(900), ECO, { type: 'frame', itemId: 'eternal_blaze', at: T })).toBe('locked'); // needs 1000 earned
    expect(purchaseBlocker(rich(1000), ECO, { type: 'frame', itemId: 'eternal_blaze', at: T })).toBeNull();
    expect(purchaseBlocker(rich(9999), mergeEconomy({ prices: { frame_blue_flame: 0 } }), { type: 'frame', itemId: 'blue_flame', at: T })).toBe('not_for_sale');
    expect(purchaseBlocker(rich(9999), ECO, { type: 'frame', itemId: 'gold_frame', at: T })).toBe('unknown_item');
  });
});

describe('companions', () => {
  const owned = () => ok(purchase(rich(2000), ECO, { type: 'companion', itemId: 'frost_fox', at: T }));

  test('unlocking deducts the price and starts at level 1, happy', () => {
    const st = owned();
    expect(st.wallet.balance).toBe(1600);
    const c = st.owned.companion_frost_fox;
    expect(c).toMatchObject({ xp: 0, feeds: 0, happiness: 80 });
    expect(levelInfo(ECO, 0).level).toBe(1);
  });

  test('feeding uses food bought with points, adds XP and happiness, and is recorded', () => {
    let st = owned();
    st = ok(purchase(st, ECO, { type: 'food', itemId: 'starlight_cake', qty: 3, nonce: 'nonce0001', at: T }));
    expect(st.wallet.balance).toBe(1600 - 3 * 60);
    expect(st.pantry.starlight_cake).toBe(3);
    const r = ok(feed(st, ECO, { companionId: 'frost_fox', foodId: 'starlight_cake', feedId: 'feed_aaaaaaaa', at: T + 1000 }));
    expect(r.pantry.starlight_cake).toBe(2);
    expect(r.owned.companion_frost_fox).toMatchObject({ xp: 120, feeds: 1, happiness: 100, lastFedAt: T + 1000 });
    expect(r.levelUp).toBe(true);
    expect(r.feedings[0]).toMatchObject({ companionId: 'frost_fox', foodId: 'starlight_cake', xp: 120 });
    expect(r.wallet.balance).toBe(1600 - 180); // feeding itself costs nothing extra
  });

  test('cannot feed without food, a companion you do not own, or the same feeding twice', () => {
    let st = owned();
    expect(feed(st, ECO, { companionId: 'frost_fox', foodId: 'frost_fish', feedId: 'feed_x0000001', at: T })).toEqual({ ok: false, reason: 'no_food' });
    st = ok(purchase(st, ECO, { type: 'food', itemId: 'frost_fish', qty: 2, nonce: 'nonce0002', at: T }));
    expect(feed(st, ECO, { companionId: 'ice_bear', foodId: 'frost_fish', feedId: 'feed_x0000001', at: T })).toEqual({ ok: false, reason: 'not_owned' });
    st = ok(feed(st, ECO, { companionId: 'frost_fox', foodId: 'frost_fish', feedId: 'feed_x0000001', at: T }));
    expect(feed(st, ECO, { companionId: 'frost_fox', foodId: 'frost_fish', feedId: 'feed_x0000001', at: T })).toEqual({ ok: false, reason: 'duplicate' });
  });

  test('progression: levels, appearances, accessories, effects, achievements', () => {
    expect(xpForLevel(ECO, 1)).toBe(0);
    expect(levelInfo(ECO, 49).level).toBe(1);
    expect(levelInfo(ECO, 50).level).toBe(2);
    expect(levelInfo(ECO, 5000).level).toBe(15);
    expect(levelInfo(ECO, 6000).level).toBe(16); // past the table: +1000 per level
    expect(appearanceUnlocked(ECO, 'ember', 119)).toBe(false);
    expect(appearanceUnlocked(ECO, 'ember', 120)).toBe(true);
    expect(cosmetics(1)).toEqual({ accessory: undefined, effects: [], animations: ['breathe'] });
    expect(cosmetics(10).accessory).toBe('crown');
    expect(cosmetics(10).effects).toEqual(['embers', 'sparks', 'halo']);
    expect(earnedAchievements(ECO, { xp: 360, feeds: 26 })).toEqual(['first_meal', 'well_fed', 'level_5']);
  });

  test('display: active companion and appearance must be unlocked; XP follows feeding', () => {
    let st = owned();
    expect(setShowcase(st, ECO, { frameId: null, companionId: 'frost_fox', appearance: 'ember' })).toEqual({ ok: false, reason: 'appearance_locked' });
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: 'frost_fox', appearance: 'classic' }));
    st = ok(purchase(st, ECO, { type: 'food', itemId: 'starlight_cake', qty: 1, nonce: 'nonce0003', at: T }));
    st = ok(feed(st, ECO, { companionId: 'frost_fox', foodId: 'starlight_cake', feedId: 'feed_b0000001', at: T }));
    expect(st.showcase).toMatchObject({ companionId: 'frost_fox', xp: 120, feeds: 1 });
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: 'frost_fox', appearance: 'ember' }));
    expect(setShowcase(st, ECO, { frameId: null, companionId: 'ice_bear', appearance: 'classic' })).toEqual({ ok: false, reason: 'companion_locked' });
  });

  test('taking a break is never punishing: happiness only drifts to a floor, nothing is lost', () => {
    const c = { happiness: 100, lastFedAt: T, at: T };
    expect(happinessNow(c, T)).toBe(100);
    expect(happinessNow(c, T + 24 * 3_600_000)).toBe(88);
    expect(happinessNow(c, T + 365 * 24 * 3_600_000)).toBe(HAPPINESS_FLOOR);
    expect(fullness({ lastFedAt: T }, T + 365 * 24 * 3_600_000).state).toBe('hungry');
    expect(fullness({ lastFedAt: T }, T + 3_600_000).state).toBe('full');
  });
});
