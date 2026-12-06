/**
 * Pure rules of Flame Points spending and Legendary Companions.
 *
 * `earnMedia`, `purchase`, `feed` and `setShowcase` mirror what firestore.rules enforces in live
 * mode. Demo mode runs them locally, and the unit tests check them. Live mode writes Firestore,
 * where the rules are what actually decide.
 */
import { applyTx, type Wallet, type WalletTx } from '../core';
import { ACHIEVEMENTS, APPEARANCES, COMPANION_BY_ID, FOOD_BY_ID, FRAME_BY_ID, PROGRESSION, type ProgressUnlock } from './catalog';
import { priceOf, unlockEarnedOf, type EarnCategory, type Economy, type ItemType } from './economy';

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

// ─── Progression ──────────────────────────────────────────────────────────────

/** XP needed to reach `level`. */
export function xpForLevel(eco: Economy, level: number): number {
  const t = eco.levelXp;
  if (level <= 1) return 0;
  if (level <= t.length) return t[level - 1];
  return t[t.length - 1] + (level - t.length) * eco.xpPerExtraLevel;
}

export interface LevelInfo { level: number; xp: number; floor: number; next: number; progress: number }

export function levelInfo(eco: Economy, xp: number): LevelInfo {
  let level = 1;
  while (xp >= xpForLevel(eco, level + 1)) level++;
  const floor = xpForLevel(eco, level);
  const next = xpForLevel(eco, level + 1);
  return { level, xp, floor, next, progress: Math.min(1, (xp - floor) / Math.max(1, next - floor)) };
}

export const appearanceLevel = (eco: Economy, id: string) => eco.appearanceLevel[id] ?? Infinity;
export const appearanceUnlocked = (eco: Economy, id: string, xp: number) => xp >= xpForLevel(eco, appearanceLevel(eco, id));
export const unlockedAppearances = (eco: Economy, xp: number) => APPEARANCES.filter(a => appearanceUnlocked(eco, a.id, xp));

export function unlocksAt(level: number): ProgressUnlock[] {
  return PROGRESSION.filter(u => u.level <= level);
}

/** The newest unlocked accessory / effect / animation (shown automatically). */
export function cosmetics(level: number): { accessory?: string; effects: string[]; animations: string[] } {
  const got = unlocksAt(level);
  const acc = got.filter(u => u.kind === 'accessory');
  return {
    accessory: acc.length ? acc[acc.length - 1].id : undefined,
    effects: got.filter(u => u.kind === 'effect').map(u => u.id),
    animations: got.filter(u => u.kind === 'animation').map(u => u.id),
  };
}

// ─── Mood (never punishing) ───────────────────────────────────────────────────

/** Happiness drifts down slowly after a meal but never below this: companions never suffer or leave. */
export const HAPPINESS_FLOOR = 40;
const HAPPINESS_DRIFT_PER_HOUR = 0.5;

export interface OwnedItem {
  key: string;
  type: 'frame' | 'companion';
  itemId: string;
  at: number;
  xp?: number;
  feeds?: number;
  happiness?: number;
  lastFedAt?: number;
}

export function happinessNow(c: Pick<OwnedItem, 'happiness' | 'lastFedAt' | 'at'>, now: number): number {
  const base = c.happiness ?? 80;
  const since = Math.max(0, now - (c.lastFedAt ?? c.at)) / 3_600_000;
  return Math.max(Math.min(base, HAPPINESS_FLOOR), Math.round(base - since * HAPPINESS_DRIFT_PER_HOUR));
}

export type Fullness = 'full' | 'content' | 'peckish' | 'hungry';

export function fullness(c: Pick<OwnedItem, 'lastFedAt'>, now: number): { state: Fullness; label: string; meter: number } {
  if (!c.lastFedAt) return { state: 'hungry', label: 'Ready for a first meal', meter: 0.2 };
  const h = (now - c.lastFedAt) / 3_600_000;
  if (h < 8) return { state: 'full', label: 'Full and happy', meter: 1 - (h / 8) * 0.2 };
  if (h < 24) return { state: 'content', label: 'Content', meter: 0.8 - ((h - 8) / 16) * 0.3 };
  if (h < 72) return { state: 'peckish', label: 'A little peckish', meter: 0.5 - ((h - 24) / 48) * 0.25 };
  return { state: 'hungry', label: 'Would love a snack', meter: 0.2 };
}

export function moodLabel(happiness: number): string {
  if (happiness >= 90) return 'Overjoyed';
  if (happiness >= 70) return 'Happy';
  if (happiness >= 55) return 'Cheerful';
  return 'Calm';
}

export function earnedAchievements(eco: Economy, c: Pick<OwnedItem, 'xp' | 'feeds'>): string[] {
  const xp = c.xp ?? 0;
  const feeds = c.feeds ?? 0;
  const level = levelInfo(eco, xp).level;
  const got: string[] = [];
  if (feeds >= 1) got.push('first_meal');
  if (feeds >= 25) got.push('well_fed');
  if (feeds >= 100) got.push('devoted');
  if (level >= 5) got.push('level_5');
  if (level >= 10) got.push('level_10');
  if (appearanceUnlocked(eco, 'legendary', xp)) got.push('legendary_look');
  return ACHIEVEMENTS.filter(a => got.includes(a.id)).map(a => a.id);
}

// ─── Local engine (demo mode, tests) ──────────────────────────────────────────

export interface Feeding { id: string; companionId: string; foodId: string; xp: number; happiness: number; at: number }
export interface Showcase { frameId: string | null; companionId: string | null; appearance: string | null; xp: number; feeds: number }

export const EMPTY_SHOWCASE: Showcase = { frameId: null, companionId: null, appearance: null, xp: 0, feeds: 0 };

export interface RewardsState {
  wallet: Wallet;
  applied: Set<string>;
  txs: WalletTx[];
  /** Per day number: media awards and points. */
  earnDays: Record<number, { awards: number; points: number }>;
  mediaSeen: Set<string>;
  owned: Record<string, OwnedItem>;
  pantry: Record<string, number>;
  feedings: Feeding[];
  showcase: Showcase;
}

export function emptyRewards(wallet: Wallet, txs: WalletTx[] = []): RewardsState {
  return { wallet, applied: new Set(txs.map(t => t.id)), txs, earnDays: {}, mediaSeen: new Set(), owned: {}, pantry: {}, feedings: [], showcase: EMPTY_SHOWCASE };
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
  const item: OwnedItem = p.type === 'companion'
    ? { key, type: 'companion', itemId: p.itemId, at: p.at, xp: 0, feeds: 0, happiness: 80 }
    : { key, type: 'frame', itemId: p.itemId, at: p.at };
  return { ok: true, state: { ...next, owned: { ...st.owned, [key]: item } } };
}

export interface FeedInput { companionId: string; foodId: string; feedId: string; at: number }

export function feed(st: RewardsState, eco: Economy, f: FeedInput): Result<RewardsState & { levelUp: boolean }> {
  const key = ownedKey('companion', f.companionId);
  const c = st.owned[key];
  if (!c) return fail('not_owned');
  const effect = eco.food[f.foodId];
  if (!effect || effect.xp <= 0) return fail('unknown_food');
  if ((st.pantry[f.foodId] ?? 0) < 1) return fail('no_food');
  if (st.feedings.some(x => x.id === f.feedId)) return fail('duplicate');
  const happiness = Math.min(100, happinessNow(c, f.at) + effect.happiness);
  const xp = (c.xp ?? 0) + effect.xp;
  const updated: OwnedItem = { ...c, xp, feeds: (c.feeds ?? 0) + 1, happiness, lastFedAt: f.at };
  const levelUp = levelInfo(eco, xp).level > levelInfo(eco, c.xp ?? 0).level;
  const showcase = st.showcase.companionId === f.companionId ? { ...st.showcase, xp, feeds: updated.feeds ?? 0 } : st.showcase;
  return {
    ok: true,
    state: {
      ...st,
      owned: { ...st.owned, [key]: updated },
      pantry: { ...st.pantry, [f.foodId]: st.pantry[f.foodId] - 1 },
      feedings: [{ id: f.feedId, companionId: f.companionId, foodId: f.foodId, xp: effect.xp, happiness, at: f.at }, ...st.feedings],
      showcase,
      levelUp,
    },
  };
}

/** Validates a profile display change the same way the rules do. */
export function showcaseBlocker(st: RewardsState, eco: Economy, s: Pick<Showcase, 'frameId' | 'companionId' | 'appearance'>): string | null {
  if (s.frameId && !st.owned[ownedKey('frame', s.frameId)]) return 'frame_locked';
  if (!s.companionId) return s.appearance ? 'bad_appearance' : null;
  const c = st.owned[ownedKey('companion', s.companionId)];
  if (!c) return 'companion_locked';
  if (!s.appearance || !appearanceUnlocked(eco, s.appearance, c.xp ?? 0)) return 'appearance_locked';
  return null;
}

export function setShowcase(st: RewardsState, eco: Economy, s: Pick<Showcase, 'frameId' | 'companionId' | 'appearance'>): Result {
  const blocked = showcaseBlocker(st, eco, s);
  if (blocked) return fail(blocked);
  const c = s.companionId ? st.owned[ownedKey('companion', s.companionId)] : null;
  return { ok: true, state: { ...st, showcase: { ...s, xp: c?.xp ?? 0, feeds: c?.feeds ?? 0 } } };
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
  not_owned: 'Unlock this companion first.',
  unknown_food: 'That food isn’t available.',
  no_food: 'You don’t have that food. Buy some first.',
  duplicate: 'That was already done.',
  frame_locked: 'Unlock this frame first.',
  companion_locked: 'Unlock this companion first.',
  appearance_locked: 'That appearance unlocks at a higher level.',
  bad_appearance: 'Choose a companion first.',
  bad_nonce: 'Please try again.',
};
