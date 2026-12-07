/**
 * Pure rules of Flame Points spending and Legendary Companions.
 *
 * `earnMedia`, `purchase`, `feed`, `careFor`, `evolve`, `giveAccessory` and `setShowcase` mirror what firestore.rules enforces in live
 * mode. Demo mode runs them locally, and the unit tests check them. Live mode writes Firestore,
 * where the rules are what actually decide.
 */
import { applyTx, type Wallet, type WalletTx } from '../core';
import { ACHIEVEMENTS, COMPANION_BY_ID, FOOD_BY_ID, FRAME_BY_ID, STAGE_COUNT } from './catalog';
import {
  DEFAULT_ECONOMY, EVO_FIELDS, evoReq, priceOf, unlockEarnedOf,
  type CareKind, type EarnCategory, type Economy, type EvoReq, type ItemType, type Meters,
} from './economy';

const DEFAULT_FLOOR = DEFAULT_ECONOMY.meters.floor;

// ─── Earning ──────────────────────────────────────────────────────────────────

/** Which reward a sent attachment qualifies for. Audio earns nothing. */
export function categoryFor(kind: string | undefined, cameraFilterCapture: boolean): EarnCategory | null {
  if (kind === 'video') return 'video';
  if (kind === 'image') return cameraFilterCapture ? 'camera_filter' : 'photo';
  return null;
}

export const mediaTxId = (convId: string, messageId: string) => `media_${convId}_${messageId}`;
export const buyTxId = (type: 'frame' | 'companion', id: string) => `buy_${type}_${id}`;
export const ownedKey = (type: 'frame' | 'companion', id: string) => `${type}_${id}`;
export const ID_RE = /^[a-z0-9_]{2,40}$/;
export const NONCE_RE = /^[A-Za-z0-9]{8,40}$/;

export function nonce(): string {
  const a = new Uint8Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, b => (b % 36).toString(36)).join('');
}

// ─── Companions ───────────────────────────────────────────────────────────────

export interface OwnedItem {
  key: string;
  type: 'frame' | 'companion';
  itemId: string;
  at: number;
  /** Companions only (see `companionOf` for defaults of older records). */
  stage?: number;
  xp?: number;
  feedXp?: number;
  waterXp?: number;
  careXp?: number;
  feeds?: number;
  waters?: number;
  plays?: number;
  pets?: number;
  happiness?: number;
  fullness?: number;
  hydration?: number;
  lastFedAt?: number;
  lastWateredAt?: number;
  lastPlayedAt?: number;
  lastPettedAt?: number;
  careDays?: number;
  lastCareDay?: number;
  accessory?: string | null;
}

/** A companion with every field filled in. Records from before evolution count food XP as all XP. */
export type Companion = Required<Omit<OwnedItem, 'lastFedAt' | 'lastWateredAt' | 'lastPlayedAt' | 'lastPettedAt' | 'lastCareDay'>>
  & Pick<OwnedItem, 'lastFedAt' | 'lastWateredAt' | 'lastPlayedAt' | 'lastPettedAt' | 'lastCareDay'>;

export function companionOf(o: OwnedItem, eco: Economy): Companion {
  const xp = o.xp ?? 0;
  return {
    ...o,
    stage: Math.min(STAGE_COUNT, Math.max(1, o.stage ?? 1)),
    xp,
    // Total XP is always food + water + play/petting, so older records derive their food XP.
    feedXp: o.feedXp ?? Math.max(0, xp - (o.waterXp ?? 0) - (o.careXp ?? 0)),
    waterXp: o.waterXp ?? 0,
    careXp: o.careXp ?? 0,
    feeds: o.feeds ?? 0,
    waters: o.waters ?? 0,
    plays: o.plays ?? 0,
    pets: o.pets ?? 0,
    happiness: o.happiness ?? eco.meters.start.happiness,
    fullness: o.fullness ?? eco.meters.start.fullness,
    hydration: o.hydration ?? eco.meters.start.hydration,
    careDays: o.careDays ?? 0,
    accessory: o.accessory ?? null,
  };
}

export const companionKey = (id: string) => ownedKey('companion', id);
export const ownedCompanions = (owned: Record<string, OwnedItem>) => Object.values(owned).filter(o => o.type === 'companion');

/** Days are counted in UTC so the app and the server always agree. */
export const careDay = (at: number) => Math.floor(at / 86_400_000);

// ─── Meters (never punishing) ─────────────────────────────────────────────────

/** A meter drifts down slowly after care but never below its floor, and care always restores it. */
function drift(value: number, since: number | undefined, from: number, now: number, perHour: number, floor: number): number {
  const hours = Math.max(0, now - (since ?? from)) / 3_600_000;
  return Math.max(Math.min(value, floor), Math.round(value - hours * perHour));
}

export function metersNow(c: Companion, eco: Economy, now: number): Meters {
  const { decayPerHour: d, floor: f } = eco.meters;
  const lastCare = Math.max(c.lastFedAt ?? 0, c.lastWateredAt ?? 0, c.lastPlayedAt ?? 0, c.lastPettedAt ?? 0) || undefined;
  return {
    fullness: drift(c.fullness, c.lastFedAt, c.at, now, d.fullness, f.fullness),
    hydration: drift(c.hydration, c.lastWateredAt, c.at, now, d.hydration, f.hydration),
    happiness: drift(c.happiness, lastCare, c.at, now, d.happiness, f.happiness),
  };
}

export const HAPPINESS_FLOOR = DEFAULT_FLOOR.happiness;

export function moodLabel(happiness: number): string {
  if (happiness >= 90) return 'Overjoyed';
  if (happiness >= 70) return 'Happy';
  if (happiness >= 55) return 'Cheerful';
  return 'Calm';
}

export function hungerLabel(fullness: number): string {
  if (fullness >= 80) return 'Full';
  if (fullness >= 55) return 'Satisfied';
  if (fullness >= 35) return 'A little peckish';
  return 'Would love a snack';
}

export function thirstLabel(hydration: number): string {
  if (hydration >= 80) return 'Refreshed';
  if (hydration >= 55) return 'Hydrated';
  if (hydration >= 35) return 'A little thirsty';
  return 'Would love some water';
}

const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

// ─── Care cooldowns ───────────────────────────────────────────────────────────

const LAST_AT: Record<CareKind, 'lastWateredAt' | 'lastPlayedAt' | 'lastPettedAt'> = { water: 'lastWateredAt', play: 'lastPlayedAt', pet: 'lastPettedAt' };
const COUNT: Record<CareKind, 'waters' | 'plays' | 'pets'> = { water: 'waters', play: 'plays', pet: 'pets' };

/** When a free care action can be done again (0 = now). */
export function careReadyAt(c: Companion, eco: Economy, kind: CareKind): number {
  const last = c[LAST_AT[kind]];
  return last ? last + Math.max(0, eco.care[kind].cooldownMin) * 60_000 : 0;
}

// ─── Evolution ────────────────────────────────────────────────────────────────

export const EVO_LABEL: Record<keyof EvoReq, string> = {
  totalXp: 'Total experience',
  feedXp: 'Feeding experience',
  waterXp: 'Watering experience',
  careXp: 'Play and petting experience',
  careDays: 'Days cared for',
};

export interface EvoProgress {
  /** The stage it would evolve into, or null at the final stage. */
  next: number | null;
  items: { key: keyof EvoReq; label: string; have: number; need: number }[];
  ready: boolean;
  /** 0–1 overall. */
  progress: number;
}

export function evolutionProgress(c: Companion, eco: Economy): EvoProgress {
  if (c.stage >= STAGE_COUNT) return { next: null, items: [], ready: false, progress: 1 };
  const next = c.stage + 1;
  const req = evoReq(eco, c.itemId, next);
  const items = EVO_FIELDS.filter(f => req[f] > 0).map(f => ({ key: f, label: EVO_LABEL[f], have: f === 'totalXp' ? c.xp : c[f], need: req[f] }));
  const parts = items.map(i => Math.min(1, i.have / i.need));
  return { next, items, ready: items.every(i => i.have >= i.need), progress: parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 1 };
}

export const accessoryStage = (eco: Economy, id: string) => eco.accessoryStage[id] ?? Infinity;
export const accessoryUnlocked = (eco: Economy, id: string, stage: number) => stage >= accessoryStage(eco, id);

export function earnedAchievements(c: Pick<Companion, 'feeds' | 'waters' | 'plays' | 'pets' | 'careDays' | 'stage'>): string[] {
  const got: string[] = [];
  if (c.feeds >= 1) got.push('first_meal');
  if (c.waters >= 1) got.push('first_drink');
  if (c.plays + c.pets >= 25) got.push('best_friends');
  if (c.careDays >= 30) got.push('devoted');
  if (c.stage >= 2) got.push('evolved');
  if (c.stage >= STAGE_COUNT) got.push('legendary');
  return ACHIEVEMENTS.filter(a => got.includes(a.id)).map(a => a.id);
}

// ─── Local engine (demo mode, tests) ──────────────────────────────────────────

export type CareLogKind = 'feed' | CareKind | 'evolve';
export interface CareEntry { id: string; companionId: string; kind: CareLogKind; xp: number; at: number; foodId?: string; stage?: number }
/** Public profile display. `form` is the evolution stage shown (any reached stage). */
export interface Showcase { frameId: string | null; companionId: string | null; form: number | null; accessory: string | null }

export const EMPTY_SHOWCASE: Showcase = { frameId: null, companionId: null, form: null, accessory: null };

export interface RewardsState {
  wallet: Wallet;
  applied: Set<string>;
  txs: WalletTx[];
  /** Per day number: media awards and points. */
  earnDays: Record<number, { awards: number; points: number }>;
  mediaSeen: Set<string>;
  owned: Record<string, OwnedItem>;
  pantry: Record<string, number>;
  /** Care history, newest first: feeding, watering, play, petting, evolution. */
  care: CareEntry[];
  showcase: Showcase;
}

export function emptyRewards(wallet: Wallet, txs: WalletTx[] = []): RewardsState {
  return { wallet, applied: new Set(txs.map(t => t.id)), txs, earnDays: {}, mediaSeen: new Set(), owned: {}, pantry: {}, care: [], showcase: EMPTY_SHOWCASE };
}

export type Result<T = RewardsState> = { ok: true; state: T } | { ok: false; reason: string };
const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });

function withTx(st: RewardsState, tx: WalletTx): RewardsState {
  const applied = new Set(st.applied);
  return { ...st, applied, wallet: applyTx(st.wallet, applied, tx), txs: [tx, ...st.txs] };
}

export interface EarnInput {
  convId: string;
  messageId: string;
  category: EarnCategory;
  mediaHash: string;
  day: number;
  at: number;
}

export function earnMedia(st: RewardsState, eco: Economy, e: EarnInput): Result {
  const id = mediaTxId(e.convId, e.messageId);
  if (st.applied.has(id)) return fail('already_rewarded');
  if (st.mediaSeen.has(e.mediaHash)) return fail('duplicate_media');
  const amount = eco.earn[e.category] ?? 0;
  if (amount <= 0) return fail('not_rewarded');
  const d = st.earnDays[e.day] ?? { awards: 0, points: 0 };
  if (d.awards + 1 > eco.limits.dailyAwards || d.points + amount > eco.limits.dailyPoints) return fail('daily_limit');
  const tx: WalletTx = { id, kind: 'media', amount, at: e.at, category: e.category, convId: e.convId, messageId: e.messageId, mediaHash: e.mediaHash, day: e.day };
  const next = withTx(st, tx);
  return { ok: true, state: { ...next, mediaSeen: new Set([...st.mediaSeen, e.mediaHash]), earnDays: { ...st.earnDays, [e.day]: { awards: d.awards + 1, points: d.points + amount } } } };
}

export interface PurchaseInput { type: ItemType; itemId: string; qty?: number; nonce?: string; at: number }

/** Why an item can't be bought right now (null = it can). */
export function purchaseBlocker(st: RewardsState, eco: Economy, p: PurchaseInput): string | null {
  if (!ID_RE.test(p.itemId)) return 'unknown_item';
  const known = p.type === 'frame' ? FRAME_BY_ID.has(p.itemId) : p.type === 'companion' ? COMPANION_BY_ID.has(p.itemId) : FOOD_BY_ID.has(p.itemId);
  if (!known) return 'unknown_item';
  const price = priceOf(eco, p.type, p.itemId);
  if (price <= 0) return 'not_for_sale';
  const qty = p.type === 'food' ? p.qty ?? 1 : 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) return 'bad_quantity';
  if (p.type !== 'food' && st.owned[ownedKey(p.type, p.itemId)]) return 'owned';
  if (p.type === 'companion' && ownedCompanions(st.owned).length >= eco.maxCompanions) return 'companion_limit';
  if (st.wallet.earned < unlockEarnedOf(eco, p.type, p.itemId)) return 'locked';
  if (st.wallet.balance < price * qty) return 'insufficient';
  return null;
}

export function purchase(st: RewardsState, eco: Economy, p: PurchaseInput): Result {
  const blocked = purchaseBlocker(st, eco, p);
  if (blocked) return fail(blocked);
  const price = priceOf(eco, p.type, p.itemId);
  if (p.type === 'food') {
    const qty = p.qty ?? 1;
    if (!p.nonce || !NONCE_RE.test(p.nonce)) return fail('bad_nonce');
    const id = `food_${p.nonce}`;
    if (st.applied.has(id)) return fail('duplicate');
    const next = withTx(st, { id, kind: 'purchase', amount: -price * qty, at: p.at, itemType: 'food', itemId: p.itemId, qty });
    return { ok: true, state: { ...next, pantry: { ...st.pantry, [p.itemId]: (st.pantry[p.itemId] ?? 0) + qty } } };
  }
  const key = ownedKey(p.type, p.itemId);
  const next = withTx(st, { id: buyTxId(p.type, p.itemId), kind: 'purchase', amount: -price, at: p.at, itemType: p.type, itemId: p.itemId, qty: 1 });
  const item: OwnedItem = p.type === 'companion' ? newCompanion(eco, p.itemId, p.at) : { key, type: 'frame', itemId: p.itemId, at: p.at };
  return { ok: true, state: { ...next, owned: { ...st.owned, [key]: item } } };
}

/** A freshly adopted companion: stage 1, no experience, starting meters from the economy. */
export function newCompanion(eco: Economy, itemId: string, at: number): OwnedItem {
  const m = eco.meters.start;
  return {
    key: companionKey(itemId), type: 'companion', itemId, at, stage: 1,
    xp: 0, feedXp: 0, waterXp: 0, careXp: 0, feeds: 0, waters: 0, plays: 0, pets: 0,
    happiness: m.happiness, fullness: m.fullness, hydration: m.hydration, careDays: 0, accessory: null,
  };
}

/** Counts a new care day once per UTC day; never resets. */
function careDayUpdate(c: Companion, at: number): Pick<Companion, 'careDays'> & { lastCareDay: number } {
  const day = careDay(at);
  return { careDays: c.careDays + (c.lastCareDay === day ? 0 : 1), lastCareDay: day };
}

function getCompanion(st: RewardsState, eco: Economy, companionId: string): Companion | null {
  const o = st.owned[companionKey(companionId)];
  return o && o.type === 'companion' ? companionOf(o, eco) : null;
}

function putCompanion(st: RewardsState, c: OwnedItem, entry: CareEntry): RewardsState {
  return { ...st, owned: { ...st.owned, [c.key]: c }, care: [entry, ...st.care] };
}

export interface FeedInput { companionId: string; foodId: string; feedId: string; at: number }

export function feed(st: RewardsState, eco: Economy, f: FeedInput): Result {
  const c = getCompanion(st, eco, f.companionId);
  if (!c) return fail('not_owned');
  const effect = eco.food[f.foodId];
  if (!effect || !(effect.xp > 0)) return fail('unknown_food');
  if ((st.pantry[f.foodId] ?? 0) < 1) return fail('no_food');
  if (st.care.some(x => x.id === f.feedId)) return fail('duplicate');
  const m = metersNow(c, eco, f.at);
  const updated: OwnedItem = {
    ...c, xp: c.xp + effect.xp, feedXp: c.feedXp + effect.xp, feeds: c.feeds + 1,
    happiness: clamp100(m.happiness + (effect.happiness ?? 0)), fullness: clamp100(m.fullness + (effect.fullness ?? 0)),
    lastFedAt: f.at, ...careDayUpdate(c, f.at),
  };
  const next = putCompanion(st, updated, { id: f.feedId, companionId: f.companionId, kind: 'feed', foodId: f.foodId, xp: effect.xp, at: f.at });
  return { ok: true, state: { ...next, pantry: { ...st.pantry, [f.foodId]: st.pantry[f.foodId] - 1 } } };
}

export interface CareInput { companionId: string; kind: CareKind; careId: string; at: number }

/** Why a free care action can't be done right now (null = it can). */
export function careBlocker(st: RewardsState, eco: Economy, i: Omit<CareInput, 'careId'>): string | null {
  const c = getCompanion(st, eco, i.companionId);
  if (!c) return 'not_owned';
  if (!eco.care[i.kind]) return 'unknown_care';
  if (i.at < careReadyAt(c, eco, i.kind)) return 'cooldown';
  return null;
}

export function careFor(st: RewardsState, eco: Economy, i: CareInput): Result {
  const blocked = careBlocker(st, eco, i);
  if (blocked) return fail(blocked);
  if (st.care.some(x => x.id === i.careId)) return fail('duplicate');
  const c = getCompanion(st, eco, i.companionId)!;
  const e = eco.care[i.kind];
  const m = metersNow(c, eco, i.at);
  const xp = Math.max(0, e.xp);
  const updated: OwnedItem = {
    ...c, xp: c.xp + xp, [COUNT[i.kind]]: c[COUNT[i.kind]] + 1, [LAST_AT[i.kind]]: i.at, ...careDayUpdate(c, i.at),
    ...(i.kind === 'water'
      ? { waterXp: c.waterXp + xp, hydration: clamp100(m.hydration + e.hydration), happiness: clamp100(m.happiness + e.happiness) }
      : { careXp: c.careXp + xp, happiness: clamp100(m.happiness + e.happiness) }),
  };
  return { ok: true, state: putCompanion(st, updated, { id: i.careId, companionId: i.companionId, kind: i.kind, xp, at: i.at }) };
}

export interface EvolveInput { companionId: string; careId: string; at: number }

export function evolve(st: RewardsState, eco: Economy, i: EvolveInput): Result<RewardsState & { stage: number }> {
  const c = getCompanion(st, eco, i.companionId);
  if (!c) return fail('not_owned');
  const p = evolutionProgress(c, eco);
  if (p.next === null) return fail('max_stage');
  if (!p.ready) return fail('not_ready');
  const updated: OwnedItem = { ...c, stage: p.next };
  let next = putCompanion(st, updated, { id: i.careId, companionId: i.companionId, kind: 'evolve', xp: 0, stage: p.next, at: i.at });
  // A companion on the profile shows its newest form.
  if (st.showcase.companionId === i.companionId && (st.showcase.form ?? 1) === c.stage) next = { ...next, showcase: { ...st.showcase, form: p.next } };
  return { ok: true, state: { ...next, stage: p.next } };
}

export function giveAccessory(st: RewardsState, eco: Economy, companionId: string, accessory: string | null): Result {
  const c = getCompanion(st, eco, companionId);
  if (!c) return fail('not_owned');
  if (accessory !== null && !accessoryUnlocked(eco, accessory, c.stage)) return fail('accessory_locked');
  const updated: OwnedItem = { ...c, accessory };
  const showcase = st.showcase.companionId === companionId ? { ...st.showcase, accessory } : st.showcase;
  return { ok: true, state: { ...st, owned: { ...st.owned, [c.key]: updated }, showcase } };
}

/** Validates a profile display change the same way the rules do. */
export function showcaseBlocker(st: RewardsState, eco: Economy, s: Pick<Showcase, 'frameId' | 'companionId' | 'form'>): string | null {
  if (s.frameId && !st.owned[ownedKey('frame', s.frameId)]) return 'frame_locked';
  if (!s.companionId) return s.form ? 'bad_form' : null;
  const c = getCompanion(st, eco, s.companionId);
  if (!c) return 'companion_locked';
  if (!s.form || !Number.isInteger(s.form) || s.form < 1 || s.form > c.stage) return 'form_locked';
  return null;
}

export function setShowcase(st: RewardsState, eco: Economy, s: Pick<Showcase, 'frameId' | 'companionId' | 'form'>): Result {
  const blocked = showcaseBlocker(st, eco, s);
  if (blocked) return fail(blocked);
  const c = s.companionId ? getCompanion(st, eco, s.companionId) : null;
  return { ok: true, state: { ...st, showcase: { frameId: s.frameId, companionId: s.companionId, form: s.companionId ? s.form : null, accessory: c?.accessory ?? null } } };
}

export const REASON_TEXT: Record<string, string> = {
  already_rewarded: 'This message already earned its Flame Points.',
  duplicate_media: 'This media already earned Flame Points once. Sending it again doesn’t earn more.',
  daily_limit: 'You’ve reached today’s Flame Points limit for media. More tomorrow!',
  not_rewarded: 'This kind of media doesn’t earn Flame Points.',
  unknown_item: 'That item isn’t available.',
  not_for_sale: 'That item isn’t for sale yet.',
  bad_quantity: 'Choose between 1 and 20.',
  owned: 'You already own this.',
  locked: 'Earn more Flame Points in total to unlock this.',
  insufficient: 'Not enough Flame Points yet.',
  not_owned: 'Adopt this companion first.',
  companion_limit: 'You can raise one companion for now. More companion slots may open later.',
  unknown_care: 'That isn’t available.',
  cooldown: 'Your companion needs a little rest first.',
  not_ready: 'Not ready to evolve yet. Keep caring for your companion.',
  max_stage: 'Already in its final legendary form.',
  accessory_locked: 'That accessory unlocks at a later evolution stage.',
  form_locked: 'That form hasn’t been reached yet.',
  bad_form: 'Choose a companion first.',
  unknown_food: 'That food isn’t available.',
  no_food: 'You don’t have that food. Buy some first.',
  duplicate: 'That was already done.',
  frame_locked: 'Unlock this frame first.',
  companion_locked: 'Adopt this companion first.',
  bad_nonce: 'Please try again.',
};
