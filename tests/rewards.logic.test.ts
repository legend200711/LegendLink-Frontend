/**
 * Flame Points spending, profile frames and Legendary Companions — pure logic (mirrors the rules).
 */
import { EMPTY_WALLET, walletFromLedger } from '../src/features/flames/core';
import { readFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_ECONOMY as ECO, evoReq, mergeEconomy, priceOf, rarityOf, unlockEarnedOf, unlockStreakOf } from '../src/features/flames/rewards/economy';
import { COMPANIONS, FRAME_COLLECTIONS, FRAMES, RARITIES, STAGE_COUNT } from '../src/features/flames/rewards/catalog';
import {
  careBlocker, careFor, categoryFor, companionOf, earnedAchievements, earnMedia, emptyRewards, evolutionProgress, evolve, feed, giveAccessory,
  metersNow, nameProblem, normalizeName, purchase, purchaseBlocker, rename, renameBlocker, safeName, setShowcase, type RewardsState,
} from '../src/features/flames/rewards/logic';

const __dirname = dirname(fileURLToPath(import.meta.url));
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
    const eco = mergeEconomy({ earn: { video: 12, photo: 'x' }, prices: { frame_blue_flame: 99, frame_new_one: 10 }, maxCompanions: 'two', care: { water: { xp: 'x', cooldownMin: 5 } } });
    expect(eco.earn).toEqual({ video: 12, photo: 5, camera_filter: 20 });
    expect(priceOf(eco, 'frame', 'blue_flame')).toBe(99);
    expect(priceOf(eco, 'frame', 'new_one')).toBe(10);
    expect(eco.maxCompanions).toBe(1);
    expect(eco.care.water).toEqual({ ...ECO.care.water, cooldownMin: 5 });
    expect(mergeEconomy(null)).toBe(ECO);
  });
});

describe('profile frames', () => {
  test('buying deducts the configured price; it unlocks once and can be equipped and changed', () => {
    let st = rich(1000);
    st = ok(purchase(st, ECO, { type: 'frame', itemId: 'blue_flame', at: T }));
    expect(st.wallet).toEqual({ balance: 850, earned: 1000, spent: 150 });
    expect(purchase(st, ECO, { type: 'frame', itemId: 'blue_flame', at: T })).toEqual({ ok: false, reason: 'owned' });
    expect(setShowcase(st, ECO, { frameId: 'electric_blue', companionId: null, form: null })).toEqual({ ok: false, reason: 'frame_locked' });
    st = ok(setShowcase(st, ECO, { frameId: 'blue_flame', companionId: null, form: null }));
    st = ok(purchase(st, ECO, { type: 'frame', itemId: 'electric_blue', at: T }));
    st = ok(setShowcase(st, ECO, { frameId: 'electric_blue', companionId: null, form: null }));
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

describe('legendary profile frame expansion', () => {
  const REQUESTED: Record<string, string[]> = {
    shadow_nexus: ['Blue Flame', 'Shadow Reaper', 'Toxic Lightning', 'Frozen Kingdom', 'Raven Wings', 'Legendary Royalty', 'Dragon Inferno', 'Cosmic Legend', 'Midnight Guardian', 'Electric Storm', 'Blue Phoenix', 'Eternal Shadow'],
    halloween: ['Haunted Graveyard', 'Pumpkin King', 'Phantom Spirit', 'Haunted Forest', 'Skeleton King', 'Midnight Witch'],
    christmas: ['Frozen Christmas', 'Blue Winter Star', 'Snowflake Crown', 'Holiday Lights', 'Ice Kingdom', 'Winter Guardian'],
    birthday: ['Birthday Royalty', 'Celebration Fireworks', 'Legendary Birthday', 'Birthday Flame', 'Diamond Celebration'],
    animal: ['Wolf Spirit', 'Phoenix Wings', 'Dragon Guardian', 'Tiger Fury', 'Panther Shadow', 'Arctic Fox', 'Raven Spirit', 'Lion King'],
    exclusive: ['Founder Frame', 'OG Legend', 'Eternal Flame', 'Legendary Guardian', '100-Day Legend', '365-Day Legend', '1,000-Day Legend'],
  };
  const artSrc = readFileSync(resolve(__dirname, '../src/features/flames/rewards/FrameArt.tsx'), 'utf8');
  const rulesSrc = readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8');

  test('every requested frame is in its collection; ids are unique; original frames are kept', () => {
    for (const [coll, names] of Object.entries(REQUESTED)) {
      expect(FRAMES.filter(f => f.collection === coll).map(f => f.name)).toEqual(names);
    }
    expect(new Set(FRAMES.map(f => f.id)).size).toBe(FRAMES.length);
    expect(FRAMES.length).toBe(51);
    for (const id of ['blue_flame', 'electric_blue', 'shadow_wolf', 'midnight_dragon', 'neon_phoenix', 'legendary_crown', 'eternal_blaze', 'nexus_storm']) {
      expect(FRAMES.some(f => f.id === id)).toBe(true); // owned frames keep their ids
    }
    expect(FRAMES.every(f => FRAME_COLLECTIONS.some(c => c.id === f.collection))).toBe(true);
    expect(FRAMES.every(f => RARITIES.some(r => r.id === f.rarity))).toBe(true);
  });

  test('every frame has its own artwork (no shared or copied design)', () => {
    const blocks = new Map<string, string>();
    const re = /^ {2}([a-z0-9_]+): \{\n([\s\S]*?)\n {2}\},$/gm;
    for (const m of artSrc.matchAll(re)) blocks.set(m[1], m[2].replace(/\s+/g, ' '));
    for (const f of FRAMES) expect(blocks.has(f.id)).toBe(true);
    const bodies = [...blocks.values()];
    expect(new Set(bodies).size).toBe(bodies.length);
  });

  test('server default prices and unlock rules match the app defaults exactly', () => {
    const map = (fn: string) => {
      const body = rulesSrc.slice(rulesSrc.indexOf(`function ${fn}`));
      const obj = body.slice(body.indexOf('{', body.indexOf('return')), body.indexOf('}', body.indexOf('return')) + 1);
      return Object.fromEntries([...obj.matchAll(/'([a-z0-9_]+)':\s*(\d+)/g)].map(m => [m[1], Number(m[2])]));
    };
    const framePrices = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith('frame_')));
    expect(framePrices(map('flameDefaultPrices'))).toEqual(framePrices(ECO.prices));
    for (const f of FRAMES) {
      expect(rulesSrc.includes(`'frame_${f.id}'`) || priceOf(ECO, 'frame', f.id) === 0).toBe(true);
    }
    expect(rulesSrc).toContain("{'frame_legend_100': 100, 'frame_legend_365': 365, 'frame_legend_1000': 1000}");
    expect(ECO.unlockStreak).toEqual({ frame_legend_100: 100, frame_legend_365: 365, frame_legend_1000: 1000 });
  });

  test('awarded frames are never for sale', () => {
    for (const f of FRAMES.filter(x => x.awardedTo)) {
      expect(priceOf(ECO, 'frame', f.id)).toBe(0);
      expect(purchaseBlocker(rich(99_999), ECO, { type: 'frame', itemId: f.id, at: T })).toBe('not_for_sale');
    }
    expect(FRAMES.filter(x => x.awardedTo).map(f => f.id)).toEqual(['founder_frame', 'og_legend']);
  });

  test('streak frames need a long enough best Flame Streak; earned frames need lifetime points', () => {
    const st = rich(5000);
    expect(purchaseBlocker(st, ECO, { type: 'frame', itemId: 'legend_100', at: T, bestStreak: 99 })).toBe('streak_locked');
    expect(purchaseBlocker(st, ECO, { type: 'frame', itemId: 'legend_100', at: T })).toBe('streak_locked');
    expect(purchaseBlocker(st, ECO, { type: 'frame', itemId: 'legend_100', at: T, bestStreak: 100 })).toBeNull();
    expect(purchaseBlocker(st, ECO, { type: 'frame', itemId: 'legend_365', at: T, bestStreak: 364 })).toBe('streak_locked');
    expect(purchaseBlocker(st, ECO, { type: 'frame', itemId: 'legend_1000', at: T, bestStreak: 1000 })).toBeNull();
    const after = ok(purchase(st, ECO, { type: 'frame', itemId: 'legend_100', at: T, bestStreak: 120 }));
    expect(after.wallet.balance).toBe(5000 - priceOf(ECO, 'frame', 'legend_100'));
    expect(purchaseBlocker(rich(2999), ECO, { type: 'frame', itemId: 'eternal_flame', at: T })).toBe('locked');
    expect(unlockEarnedOf(ECO, 'frame', 'legendary_guardian')).toBe(5000);
    expect(unlockStreakOf(mergeEconomy({ unlockStreak: { frame_legend_100: 30 } }), 'frame', 'legend_100')).toBe(30);
  });

  test('rarity is configurable and never sets a price', () => {
    const f = FRAMES.find(x => x.id === 'holiday_lights')!;
    const eco = mergeEconomy({ rarity: { holiday_lights: 'mythic', blue_flame: 'not-a-rarity' } });
    expect(rarityOf(ECO, f)).toBe(f.rarity);
    expect(rarityOf(eco, f)).toBe('mythic');
    expect(rarityOf(eco, FRAMES[0])).toBe(FRAMES[0].rarity); // invalid override ignored
    expect(priceOf(eco, 'frame', 'holiday_lights')).toBe(priceOf(ECO, 'frame', 'holiday_lights'));
    // Same rarity, different prices: price is not derived from rarity.
    const legendary = FRAMES.filter(x => x.rarity === 'legendary' && priceOf(ECO, 'frame', x.id) > 0).map(x => priceOf(ECO, 'frame', x.id));
    expect(new Set(legendary).size).toBeGreaterThan(1);
  });

  test('new frames can be bought, equipped, switched and removed; unowned ones cannot be equipped', () => {
    let st = rich(2000);
    st = ok(purchase(st, ECO, { type: 'frame', itemId: 'shadow_reaper', at: T }));
    st = ok(purchase(st, ECO, { type: 'frame', itemId: 'pumpkin_king', at: T }));
    expect(st.wallet.balance).toBe(2000 - priceOf(ECO, 'frame', 'shadow_reaper') - priceOf(ECO, 'frame', 'pumpkin_king'));
    expect(setShowcase(st, ECO, { frameId: 'cosmic_legend', companionId: null, form: null })).toEqual({ ok: false, reason: 'frame_locked' });
    st = ok(setShowcase(st, ECO, { frameId: 'shadow_reaper', companionId: null, form: null }));
    st = ok(setShowcase(st, ECO, { frameId: 'pumpkin_king', companionId: null, form: null }));
    expect(st.showcase.frameId).toBe('pumpkin_king');
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: null, form: null }));
    expect(st.showcase.frameId).toBeNull();
    expect(st.owned.frame_shadow_reaper).toBeTruthy(); // ownership stays
  });
});

describe('companions', () => {
  const owned = (st = rich(2000)) => ok(purchase(st, ECO, { type: 'companion', itemId: 'frost_fox', name: 'Rime', at: T }));
  const comp = (st: RewardsState, id = 'frost_fox') => companionOf(st.owned[`companion_${id}`], ECO);
  const LOW = mergeEconomy({
    evolution: { all: { s2: { totalXp: 25, feedXp: 15, waterXp: 10, careXp: 0, careDays: 2 }, s3: { totalXp: 27, feedXp: 15, waterXp: 10, careXp: 2, careDays: 2 } } },
  });
  let n = 0;
  const id = () => `care_test${String(++n).padStart(4, '0')}`;

  test('every companion has four named stages and a final legendary form', () => {
    expect(COMPANIONS).toHaveLength(10);
    for (const c of COMPANIONS) {
      expect(c.stages).toHaveLength(STAGE_COUNT);
      expect(new Set(c.stages.map(s => s.name)).size).toBe(STAGE_COUNT);
      expect(c.stages.every(s => s.ability && s.description)).toBe(true);
    }
    expect(COMPANIONS[0].stages.map(s => s.name)).toEqual(['Baby Wolf', 'Shadow Wolf', 'Electric Wolf', 'Legendary Flame Wolf']);
  });

  test('adopting deducts the price once and starts at stage 1 with fresh meters', () => {
    const st = owned();
    expect(st.wallet).toEqual({ balance: 1600, earned: 2000, spent: 400 });
    expect(st.txs[0]).toMatchObject({ id: 'buy_companion_frost_fox', amount: -400 });
    expect(comp(st)).toMatchObject({ stage: 1, xp: 0, feedXp: 0, waterXp: 0, careXp: 0, happiness: 80, fullness: 50, hydration: 50, careDays: 0, accessory: null });
    expect(purchaseBlocker(st, ECO, { type: 'companion', itemId: 'frost_fox', at: T })).toBe('owned');
    expect(purchase(st, ECO, { type: 'companion', itemId: 'frost_fox', at: T })).toEqual({ ok: false, reason: 'owned' });
  });

  test('one companion at first; the limit is configurable', () => {
    const st = owned();
    expect(purchaseBlocker(st, ECO, { type: 'companion', itemId: 'ice_bear', at: T })).toBe('companion_limit');
    const two = mergeEconomy({ maxCompanions: 2 });
    expect(purchaseBlocker(st, two, { type: 'companion', itemId: 'ice_bear', at: T })).toBeNull();
    expect(purchaseBlocker(rich(100), ECO, { type: 'companion', itemId: 'ice_bear', at: T })).toBe('insufficient');
  });

  test('feeding uses food bought with points and adds feeding experience', () => {
    let st = owned();
    st = ok(purchase(st, ECO, { type: 'food', itemId: 'starlight_cake', qty: 3, nonce: 'nonce0001', at: T }));
    expect(st.wallet.balance).toBe(1600 - 3 * 60);
    const r = ok(feed(st, ECO, { companionId: 'frost_fox', foodId: 'starlight_cake', feedId: 'feed_aaaaaaaa', at: T + 1000 }));
    expect(r.pantry.starlight_cake).toBe(2);
    expect(comp(r)).toMatchObject({ xp: 120, feedXp: 120, waterXp: 0, feeds: 1, happiness: 100, fullness: 75, lastFedAt: T + 1000, careDays: 1 });
    expect(r.care[0]).toMatchObject({ kind: 'feed', companionId: 'frost_fox', foodId: 'starlight_cake', xp: 120 });
    expect(r.wallet.balance).toBe(1600 - 180);
    expect(feed(r, ECO, { companionId: 'frost_fox', foodId: 'starlight_cake', feedId: 'feed_aaaaaaaa', at: T })).toEqual({ ok: false, reason: 'duplicate' });
    expect(feed(r, ECO, { companionId: 'frost_fox', foodId: 'frost_fish', feedId: 'feed_b', at: T })).toEqual({ ok: false, reason: 'no_food' });
    expect(feed(r, ECO, { companionId: 'ice_bear', foodId: 'starlight_cake', feedId: 'feed_c', at: T })).toEqual({ ok: false, reason: 'not_owned' });
  });

  test('water is separate from food: hydration and watering experience, free, with a cooldown', () => {
    let st = owned();
    st = ok(careFor(st, ECO, { companionId: 'frost_fox', kind: 'water', careId: id(), at: T }));
    expect(comp(st)).toMatchObject({ xp: 10, waterXp: 10, feedXp: 0, waters: 1, hydration: 85, lastWateredAt: T });
    expect(st.care[0]).toMatchObject({ kind: 'water', xp: 10 });
    expect(st.wallet.balance).toBe(1600);
    expect(careBlocker(st, ECO, { companionId: 'frost_fox', kind: 'water', at: T + 59 * 60_000 })).toBe('cooldown');
    expect(careBlocker(st, ECO, { companionId: 'frost_fox', kind: 'water', at: T + 60 * 60_000 })).toBeNull();
  });

  test('play and petting add happiness and care experience', () => {
    let st = owned();
    st = ok(careFor(st, ECO, { companionId: 'frost_fox', kind: 'play', careId: id(), at: T }));
    st = ok(careFor(st, ECO, { companionId: 'frost_fox', kind: 'pet', careId: id(), at: T }));
    expect(comp(st)).toMatchObject({ xp: 8, careXp: 8, plays: 1, pets: 1, happiness: 98 });
    expect(careFor(st, ECO, { companionId: 'frost_fox', kind: 'pet', careId: id(), at: T + 1000 })).toEqual({ ok: false, reason: 'cooldown' });
  });

  test('evolution needs every configured requirement and keeps all progress', () => {
    let st = owned();
    st = ok(purchase(st, LOW, { type: 'food', itemId: 'ember_berries', qty: 5, nonce: 'nonce0004', at: T }));
    st = ok(feed(st, LOW, { companionId: 'frost_fox', foodId: 'ember_berries', feedId: 'feed_d0000001', at: T }));
    expect(evolutionProgress(comp(st), LOW)).toMatchObject({ next: 2, ready: false });
    expect(evolve(st, LOW, { companionId: 'frost_fox', careId: id(), at: T })).toEqual({ ok: false, reason: 'not_ready' });
    st = ok(careFor(st, LOW, { companionId: 'frost_fox', kind: 'water', careId: id(), at: T }));
    expect(evolve(st, LOW, { companionId: 'frost_fox', careId: id(), at: T })).toEqual({ ok: false, reason: 'not_ready' }); // only 1 care day
    // A missed week doesn't erase anything; the next day of care counts.
    const later = T + 8 * 86_400_000;
    st = ok(careFor(st, LOW, { companionId: 'frost_fox', kind: 'pet', careId: id(), at: later }));
    expect(comp(st).careDays).toBe(2);
    const p = evolutionProgress(comp(st), LOW);
    expect(p).toMatchObject({ next: 2, ready: true, progress: 1 });
    const before = comp(st);
    const evolved = ok(evolve(st, LOW, { companionId: 'frost_fox', careId: id(), at: later }));
    expect(evolved.stage).toBe(2);
    expect(comp(evolved)).toEqual({ ...before, stage: 2 });
    expect(evolved.care[0]).toMatchObject({ kind: 'evolve', stage: 2, xp: 0 });
    // Stage 3 has its own requirement (play/pet experience 2: already met by the pet).
    expect(evolutionProgress(comp(evolved), LOW)).toMatchObject({ next: 3, ready: true });
  });

  test('requirements are configurable per companion and default for all', () => {
    expect(evoReq(ECO, 'frost_fox', 2)).toEqual({ totalXp: 150, feedXp: 50, waterXp: 40, careXp: 0, careDays: 2 });
    const eco = mergeEconomy({ evolution: { frost_fox: { s2: { totalXp: 999 } }, all: { s3: { careDays: 9 } } } });
    expect(evoReq(eco, 'frost_fox', 2)).toEqual({ totalXp: 999, feedXp: 50, waterXp: 40, careXp: 0, careDays: 2 });
    expect(evoReq(eco, 'ice_bear', 2).totalXp).toBe(150);
    expect(evoReq(eco, 'ice_bear', 3).careDays).toBe(9);
    expect(evoReq(eco, 'ice_bear', 3).totalXp).toBe(600);
  });

  test('the final stage cannot evolve further', () => {
    const st = owned();
    const maxed = { ...st, owned: { ...st.owned, companion_frost_fox: { ...st.owned.companion_frost_fox, stage: 4 } } };
    expect(evolutionProgress(comp(maxed), ECO).next).toBeNull();
    expect(evolve(maxed, ECO, { companionId: 'frost_fox', careId: id(), at: T })).toEqual({ ok: false, reason: 'max_stage' });
  });

  test('accessories unlock by stage; profile display shows reached forms only', () => {
    let st = owned();
    expect(giveAccessory(st, ECO, 'frost_fox', 'storm_scarf')).toEqual({ ok: false, reason: 'accessory_locked' });
    st = ok(giveAccessory(st, ECO, 'frost_fox', 'rune_collar'));
    expect(comp(st).accessory).toBe('rune_collar');
    expect(setShowcase(st, ECO, { frameId: null, companionId: 'frost_fox', form: 2 })).toEqual({ ok: false, reason: 'form_locked' });
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: 'frost_fox', form: 1 }));
    expect(st.showcase).toEqual({ frameId: null, companionId: 'frost_fox', form: 1, accessory: 'rune_collar', stats: expect.objectContaining({ name: 'Rime', stage: 1 }) });
    expect(setShowcase(st, ECO, { frameId: null, companionId: 'ice_bear', form: 1 })).toEqual({ ok: false, reason: 'companion_locked' });
  });

  test('records from before evolution keep their progress as feeding experience', () => {
    const legacy = { key: 'companion_mystic_cat', type: 'companion' as const, itemId: 'mystic_cat', at: T, xp: 240, feeds: 3, happiness: 90 };
    expect(companionOf(legacy, ECO)).toMatchObject({ stage: 1, xp: 240, feedXp: 240, waterXp: 0, hydration: 50, fullness: 50 });
    expect(companionOf({ ...legacy, xp: 250, waterXp: 10 }, ECO).feedXp).toBe(240);
  });

  test('never punishing: meters drift slowly to a floor and care restores them', () => {
    let st = owned();
    const c = comp(st);
    const year = T + 365 * 86_400_000;
    expect(metersNow(c, ECO, c.at)).toEqual({ fullness: 50, hydration: 50, happiness: 80 });
    expect(metersNow(c, ECO, year)).toEqual({ fullness: 20, hydration: 20, happiness: 40 });
    st = ok(careFor(st, ECO, { companionId: 'frost_fox', kind: 'water', careId: id(), at: year }));
    expect(metersNow(comp(st), ECO, year).hydration).toBe(55);
    expect(st.owned.companion_frost_fox).toBeDefined(); // never lost
    expect(earnedAchievements(comp(st))).toEqual(['first_drink']);
  });
});

describe('companion names', () => {
  const adopt = (name?: string, st = rich(2000)) => purchase(st, ECO, { type: 'companion', itemId: 'blue_flame_wolf', name, at: T });
  const wolf = (st: RewardsState) => companionOf(st.owned.companion_blue_flame_wolf, ECO);
  let n = 0;
  const id = () => `care_name${String(++n).padStart(4, '0')}`;

  test('names are tidied and checked the same way as the server', () => {
    expect(normalizeName('  Shadow   Wolf \n')).toBe('Shadow Wolf');
    for (const good of ['Shadow', 'Reaper', 'Blaze', 'Storm', 'R2', 'Zoë', 'Ryū the Bold', 'Mr. Fluffy', "D'Artagnan", 'Jean-Luc', 'S'.repeat(20), '影']) {
      expect([good, nameProblem(normalizeName(good))]).toEqual([good, null]);
    }
    expect(nameProblem('')).toBe('name_required');
    expect(nameProblem('S'.repeat(21))).toBe('name_too_long');
    for (const bad of ['<b>Shadow</b>', 'a&b', '-Shadow', 'Shadow.', 'Two  spaces', 'tab\tname', 'emoji 🐺', 'line\nbreak', '"quoted"', '\u202Eevil']) {
      expect([bad, nameProblem(bad)]).toEqual([bad, expect.stringMatching(/^name_/)]);
    }
    expect(safeName('<script>')).toBeNull();
    expect(safeName(42)).toBeNull();
    expect(safeName('Shadow')).toBe('Shadow');
  });

  test('adopting needs a valid name and saves it with the companion', () => {
    expect(adopt()).toEqual({ ok: false, reason: 'name_required' });
    expect(adopt('<b>x</b>')).toEqual({ ok: false, reason: 'name_invalid' });
    const st = ok(adopt('Shadow'));
    expect(wolf(st)).toMatchObject({ name: 'Shadow', customName: 'Shadow', previousNames: [], stage: 1 });
    expect(st.wallet.spent).toBe(priceOf(ECO, 'companion', 'blue_flame_wolf'));
    expect(adopt('Shadow', st)).toEqual({ ok: false, reason: 'owned' }); // never charged twice
  });

  test('the name stays through every evolution', () => {
    const LOW = mergeEconomy({ evolution: { all: { s2: { totalXp: 1, feedXp: 0, waterXp: 0, careXp: 0, careDays: 0 }, s3: { totalXp: 1, feedXp: 0, waterXp: 0, careXp: 0, careDays: 0 }, s4: { totalXp: 1, feedXp: 0, waterXp: 0, careXp: 0, careDays: 0 } } } });
    let st = ok(adopt('Shadow'));
    st = ok(careFor(st, LOW, { companionId: 'blue_flame_wolf', kind: 'pet', careId: id(), at: T }));
    for (const stage of [2, 3, 4]) {
      st = ok(evolve(st, LOW, { companionId: 'blue_flame_wolf', careId: id(), at: T }));
      expect(wolf(st)).toMatchObject({ stage, name: 'Shadow' });
    }
  });

  test('renaming keeps the adoption date, care and evolution, and records previous names', () => {
    let st = ok(adopt('Shadow'));
    st = ok(careFor(st, ECO, { companionId: 'blue_flame_wolf', kind: 'water', careId: id(), at: T }));
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: 'blue_flame_wolf', form: 1 }));
    const spent = st.wallet.spent;
    expect(renameBlocker(st, ECO, 'blue_flame_wolf', 'Shadow')).toBe('same_name');
    expect(renameBlocker(st, ECO, 'frost_fox', 'Rime')).toBe('not_owned');
    expect(rename(st, ECO, { companionId: 'blue_flame_wolf', name: '', careId: id(), at: T })).toEqual({ ok: false, reason: 'name_required' });
    st = ok(rename(st, ECO, { companionId: 'blue_flame_wolf', name: 'Reaper', careId: id(), at: T + 1000 }));
    expect(wolf(st)).toMatchObject({ name: 'Reaper', previousNames: ['Shadow'], at: T, waters: 1, waterXp: 10, lastRenamedAt: T + 1000 });
    expect(st.care[0]).toMatchObject({ kind: 'rename', from: 'Shadow', to: 'Reaper', xp: 0 });
    expect(st.care.filter(c => c.kind === 'water')).toHaveLength(1);
    expect(st.wallet.spent).toBe(spent); // free
    expect(st.showcase.stats).toMatchObject({ name: 'Reaper', waters: 1, adoptedAt: T });
    for (let i = 1; i <= 12; i++) st = ok(rename(st, ECO, { companionId: 'blue_flame_wolf', name: `Name ${i}`, careId: id(), at: T }));
    expect(wolf(st).previousNames).toEqual(['Name 2', 'Name 3', 'Name 4', 'Name 5', 'Name 6', 'Name 7', 'Name 8', 'Name 9', 'Name 10', 'Name 11']);
    expect(wolf(st).previousNames).toHaveLength(10);
    expect(wolf(st).previousNames.at(-1)).toBe('Name 11');
  });

  test('profile details follow the companion; hiding clears them', () => {
    let st = ok(adopt('Blaze'));
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: 'blue_flame_wolf', form: 1 }));
    expect(st.showcase.stats).toEqual({ name: 'Blaze', stage: 1, adoptedAt: T, xp: 0, careDays: 0, feeds: 0, waters: 0 });
    st = ok(careFor(st, ECO, { companionId: 'blue_flame_wolf', kind: 'play', careId: id(), at: T }));
    expect(st.showcase.stats).toMatchObject({ xp: ECO.care.play.xp, careDays: 1 });
    st = ok(setShowcase(st, ECO, { frameId: null, companionId: null, form: null }));
    expect(st.showcase).toMatchObject({ companionId: null, stats: null });
  });

  test('companions adopted before names use their catalog name', () => {
    const legacy = { key: 'companion_mystic_cat', type: 'companion' as const, itemId: 'mystic_cat', at: T, xp: 10 };
    expect(companionOf(legacy, ECO)).toMatchObject({ name: 'Luma', previousNames: [] });
    expect(companionOf({ ...legacy, customName: '<b>bad</b>' }, ECO).name).toBe('Luma'); // unsafe stored text is never shown
  });
});
