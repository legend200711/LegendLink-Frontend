/**
 * Flame Rewards on Firestore. Every write here is checked by firestore.rules ("Flame Rewards");
 * these functions only build requests the rules accept and report friendly outcomes.
 *
 *   flameConfig/economy                         owner-set numbers (see economy.ts)
 *   flameWallets/{uid}                          { balance, earned, spent, lastTx }  (private)
 *     transactions/{txId}                       media_<conv>_<msg> · buy_<type>_<id> · food_<nonce>
 *     earnDays/{day}                            { awards, points }   daily limits
 *     mediaSeen/{fingerprint}                   one reward per media file
 *     captures/{fingerprint}                    filtered photos taken with the in-app camera
 *     owned/{type_id}                           unlocked frames and companions (custom name, stage, experience, meters…)
 *     slots/companion                           { count } companions adopted (limit: maxCompanions)
 *     pantry/{foodId}                           { count }
 *     feedings/{feedId}                         feeding history
 *     care/{careId}                             watering, play, petting, evolution and rename history
 *   flameShowcase/{uid}                         public: equipped frame; displayed companion's form, name, stage and care summary
 */
import {
  collection, doc, getDoc, increment, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, Timestamp,
  type DocumentData, type Firestore,
} from 'firebase/firestore';
import { dayNumber } from '../core';
import { mergeEconomy, priceOf, unlockEarnedOf, type EarnCategory, type Economy } from './economy';
import type { CareKind } from './economy';
import {
  accessoryUnlocked, buyTxId, careDay, careReadyAt, companionKey, companionOf, evolutionProgress, mediaTxId, metersNow, nameProblem, newCompanion, nextPreviousNames,
  nonce, normalizeName, ownedKey, safeName,
  type CareEntry, type CareLogKind, type Companion, type OwnedItem, type Showcase, type ShowcaseStats,
} from './logic';

type Unsub = () => void;
const ms = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0);

export class RewardError extends Error {
  constructor(public reason: string) { super(reason); }
}

export async function getEconomy(db: Firestore): Promise<Economy> {
  try {
    const snap = await getDoc(doc(db, 'flameConfig', 'economy'));
    return mergeEconomy(snap.exists() ? snap.data() : null);
  } catch {
    return mergeEconomy(null);
  }
}

/** A camera capture taken with a filter, recorded before it is shared (id = its fingerprint). */
export async function recordCapture(db: Firestore, me: string, hash: string, filterId: string): Promise<void> {
  await setDoc(doc(db, 'flameWallets', me, 'captures', hash), { filterId: filterId.slice(0, 64), mediaHash: hash, at: serverTimestamp() });
}

export async function hasCapture(db: Firestore, me: string, hash: string): Promise<boolean> {
  try { return (await getDoc(doc(db, 'flameWallets', me, 'captures', hash))).exists(); } catch { return false; }
}

export type AwardResult = { status: 'awarded'; amount: number; txId: string } | { status: 'skipped'; reason: string };

export interface AwardInput { convId: string; messageId: string; category: EarnCategory; mediaHash: string; offset: number }

/** Awards Flame Points for a media message I just sent. Idempotent: a second call is skipped. */
export async function awardMedia(db: Firestore, me: string, eco: Economy, a: AwardInput): Promise<AwardResult> {
  const amount = eco.earn[a.category] ?? 0;
  if (amount <= 0) return { status: 'skipped', reason: 'not_rewarded' };
  const day = dayNumber(Date.now(), a.offset);
  const txId = mediaTxId(a.convId, a.messageId);
  const base = doc(db, 'flameWallets', me);
  const txRef = doc(base, 'transactions', txId);
  const seenRef = doc(base, 'mediaSeen', a.mediaHash);
  const dayRef = doc(base, 'earnDays', String(day));
  return runTransaction(db, async tx => {
    const [t, seen, d] = await Promise.all([tx.get(txRef), tx.get(seenRef), tx.get(dayRef)]);
    if (t.exists()) return { status: 'skipped', reason: 'already_rewarded' } as AwardResult;
    if (seen.exists()) return { status: 'skipped', reason: 'duplicate_media' } as AwardResult;
    const counts = d.data() ?? {};
    if ((Number(counts.awards) || 0) + 1 > eco.limits.dailyAwards || (Number(counts.points) || 0) + amount > eco.limits.dailyPoints) {
      return { status: 'skipped', reason: 'daily_limit' } as AwardResult;
    }
    tx.set(txRef, { kind: 'media', amount, category: a.category, convId: a.convId, messageId: a.messageId, mediaHash: a.mediaHash, day, at: serverTimestamp() });
    tx.set(seenRef, { txId, at: serverTimestamp() });
    tx.set(dayRef, { awards: increment(1), points: increment(amount), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
    tx.set(base, { uid: me, earned: increment(amount), balance: increment(amount), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
    return { status: 'awarded', amount, txId } as AwardResult;
  });
}

/**
 * Unlocks a profile frame or adopts a companion (with the name its owner chose). Throws RewardError
 * with a reason when refused. The transaction id is fixed per item, so it can only ever be charged once.
 */
export async function buyItem(db: Firestore, me: string, eco: Economy, type: 'frame' | 'companion', itemId: string, name?: string, proof?: string): Promise<void> {
  const price = priceOf(eco, type, itemId);
  if (price <= 0) throw new RewardError('not_for_sale');
  const customName = normalizeName(name ?? '');
  if (type === 'companion') {
    const problem = nameProblem(customName);
    if (problem) throw new RewardError(problem);
  }
  const base = doc(db, 'flameWallets', me);
  const txId = buyTxId(type, itemId);
  const ownedRef = doc(base, 'owned', ownedKey(type, itemId));
  const slotRef = doc(base, 'slots', 'companion');
  await runTransaction(db, async tx => {
    const [w, o, slot] = await Promise.all([tx.get(base), tx.get(ownedRef), type === 'companion' ? tx.get(slotRef) : null]);
    if (o.exists()) throw new RewardError('owned');
    const used = Number(slot?.data()?.count) || 0;
    if (type === 'companion' && used >= eco.maxCompanions) throw new RewardError('companion_limit');
    const wallet = w.data() ?? {};
    if ((Number(wallet.earned) || 0) < unlockEarnedOf(eco, type, itemId)) throw new RewardError('locked');
    if ((Number(wallet.balance) || 0) < price) throw new RewardError('insufficient');
    // `proof`: for streak-locked frames, my Flame Streak that meets the requirement (checked by the rules).
    tx.set(doc(base, 'transactions', txId), { kind: 'purchase', amount: -price, itemType: type, itemId, qty: 1, ...(proof ? { proof } : {}), at: serverTimestamp() });
    if (type === 'companion') {
      const { key: _k, at: _a, ...fresh } = newCompanion(eco, itemId, 0, customName);
      tx.set(ownedRef, { ...fresh, txId, at: serverTimestamp() });
      tx.set(slotRef, { count: used + 1, lastTx: txId, updatedAt: serverTimestamp() });
    } else {
      tx.set(ownedRef, { type, itemId, txId, at: serverTimestamp() });
    }
    tx.set(base, { uid: me, balance: increment(-price), spent: increment(price), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
  });
}

export async function buyFood(db: Firestore, me: string, eco: Economy, foodId: string, qty: number): Promise<void> {
  const price = priceOf(eco, 'food', foodId);
  if (price <= 0) throw new RewardError('not_for_sale');
  if (!Number.isInteger(qty) || qty < 1 || qty > 20) throw new RewardError('bad_quantity');
  const base = doc(db, 'flameWallets', me);
  const txId = `food_${nonce()}`;
  await runTransaction(db, async tx => {
    const w = await tx.get(base);
    const wallet = w.data() ?? {};
    if ((Number(wallet.earned) || 0) < unlockEarnedOf(eco, 'food', foodId)) throw new RewardError('locked');
    if ((Number(wallet.balance) || 0) < price * qty) throw new RewardError('insufficient');
    tx.set(doc(base, 'transactions', txId), { kind: 'purchase', amount: -price * qty, itemType: 'food', itemId: foodId, qty, at: serverTimestamp() });
    tx.set(doc(base, 'pantry', foodId), { count: increment(qty), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
    tx.set(base, { uid: me, balance: increment(-price * qty), spent: increment(price * qty), lastTx: txId, updatedAt: serverTimestamp() }, { merge: true });
  });
}

const clamp100 = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

/** Showcase fields for a displayed companion, copied from its record as it will be after this write. */
function companionShowFields(d: DocumentData, form: number) {
  const stage = Number(d.stage) || 1;
  return {
    companionId: String(d.itemId), form: Math.min(Math.max(1, form), stage), accessory: typeof d.accessory === 'string' ? d.accessory : null,
    name: typeof d.customName === 'string' ? d.customName : null, stage, adoptedAt: d.at,
    xp: Number(d.xp) || 0, careDays: Number(d.careDays) || 0, feeds: Number(d.feeds) || 0, waters: Number(d.waters) || 0,
  };
}
const NO_COMPANION_FIELDS = { companionId: null, form: null, accessory: null, name: null, stage: null, adoptedAt: null, xp: null, careDays: null, feeds: null, waters: null };

type Tx = Parameters<Parameters<typeof runTransaction>[1]>[0];

/** If this companion is on my profile, updates its public details in the same transaction. */
function syncShowcase(tx: Tx, showRef: ReturnType<typeof doc>, show: Showcase | null, after: DocumentData, form?: number) {
  if (!show || show.companionId !== after.itemId) return;
  tx.set(showRef, { frameId: show.frameId, ...companionShowFields(after, form ?? show.form ?? 1), updatedAt: serverTimestamp() });
}

function careDayFields(c: Companion) {
  const day = careDay(Date.now());
  return { careDays: c.careDays + (c.lastCareDay === day ? 0 : 1), lastCareDay: day };
}

/** Feeds one food from the pantry. */
export async function feedCompanion(db: Firestore, me: string, eco: Economy, companionId: string, foodId: string): Promise<void> {
  const effect = eco.food[foodId];
  if (!effect || !(effect.xp > 0)) throw new RewardError('unknown_food');
  const base = doc(db, 'flameWallets', me);
  const feedId = `feed_${nonce()}`;
  const ownedRef = doc(base, 'owned', companionKey(companionId));
  const pantryRef = doc(base, 'pantry', foodId);
  const showRef = doc(db, 'flameShowcase', me);
  await runTransaction(db, async tx => {
    const [o, p, s] = await Promise.all([tx.get(ownedRef), tx.get(pantryRef), tx.get(showRef)]);
    if (!o.exists()) throw new RewardError('not_owned');
    if ((Number(p.data()?.count) || 0) < 1) throw new RewardError('no_food');
    const c = companionOf(toOwned(o.id, o.data()), eco);
    const m = metersNow(c, eco, Date.now());
    const happiness = clamp100(m.happiness + (effect.happiness ?? 0));
    tx.set(doc(base, 'feedings', feedId), { companionId, foodId, xp: effect.xp, happiness, at: serverTimestamp() });
    tx.set(pantryRef, { count: increment(-1), lastFeed: feedId, updatedAt: serverTimestamp() }, { merge: true });
    const update = {
      xp: c.xp + effect.xp, feedXp: c.feedXp + effect.xp, feeds: c.feeds + 1, happiness,
      fullness: clamp100(m.fullness + (effect.fullness ?? 0)), lastFedAt: serverTimestamp(), lastFeed: feedId, ...careDayFields(c),
    };
    tx.update(ownedRef, update);
    syncShowcase(tx, showRef, s.exists() ? toShowcase(s.data()) : null, { ...o.data(), ...update });
  });
}

/** Water, play or pet. Free, with a cooldown. */
export async function careForCompanion(db: Firestore, me: string, eco: Economy, companionId: string, kind: CareKind): Promise<void> {
  const e = eco.care[kind];
  if (!e) throw new RewardError('unknown_care');
  const base = doc(db, 'flameWallets', me);
  const careId = `care_${nonce()}`;
  const ownedRef = doc(base, 'owned', companionKey(companionId));
  const showRef = doc(db, 'flameShowcase', me);
  await runTransaction(db, async tx => {
    const [o, s] = await Promise.all([tx.get(ownedRef), tx.get(showRef)]);
    if (!o.exists()) throw new RewardError('not_owned');
    const c = companionOf(toOwned(o.id, o.data()), eco);
    if (Date.now() < careReadyAt(c, eco, kind)) throw new RewardError('cooldown');
    const m = metersNow(c, eco, Date.now());
    const xp = Math.max(0, e.xp);
    tx.set(doc(base, 'care', careId), { companionId, kind, xp, at: serverTimestamp() });
    const common = { xp: c.xp + xp, lastCare: careId, ...careDayFields(c) };
    const update = kind === 'water'
      ? { ...common, waterXp: c.waterXp + xp, waters: c.waters + 1, hydration: clamp100(m.hydration + e.hydration), happiness: clamp100(m.happiness + e.happiness), lastWateredAt: serverTimestamp() }
      : kind === 'play'
        ? { ...common, careXp: c.careXp + xp, plays: c.plays + 1, happiness: clamp100(m.happiness + e.happiness), lastPlayedAt: serverTimestamp() }
        : { ...common, careXp: c.careXp + xp, pets: c.pets + 1, happiness: clamp100(m.happiness + e.happiness), lastPettedAt: serverTimestamp() };
    tx.update(ownedRef, update);
    syncShowcase(tx, showRef, s.exists() ? toShowcase(s.data()) : null, { ...o.data(), ...update });
  });
}

/** Evolves into the next stage once every requirement is met. Returns the new stage. */
export async function evolveCompanion(db: Firestore, me: string, eco: Economy, companionId: string): Promise<number> {
  const base = doc(db, 'flameWallets', me);
  const careId = `care_${nonce()}`;
  const ownedRef = doc(base, 'owned', companionKey(companionId));
  const showRef = doc(db, 'flameShowcase', me);
  return runTransaction(db, async tx => {
    const [o, s] = await Promise.all([tx.get(ownedRef), tx.get(showRef)]);
    if (!o.exists()) throw new RewardError('not_owned');
    const c = companionOf(toOwned(o.id, o.data()), eco);
    const p = evolutionProgress(c, eco);
    if (p.next === null) throw new RewardError('max_stage');
    if (!p.ready) throw new RewardError('not_ready');
    tx.set(doc(base, 'care', careId), { companionId, kind: 'evolve', xp: 0, stage: p.next, at: serverTimestamp() });
    tx.update(ownedRef, { stage: p.next, lastCare: careId });
    // A profile that showed the newest form keeps showing the newest form.
    const show = s.exists() ? toShowcase(s.data()) : null;
    syncShowcase(tx, showRef, show, { ...o.data(), stage: p.next }, (show?.form ?? 1) === c.stage ? p.next : undefined);
    return p.next;
  });
}

/** Gives (or takes off, with null) an accessory. */
export async function setCompanionAccessory(db: Firestore, me: string, eco: Economy, companionId: string, accessory: string | null): Promise<void> {
  const ownedRef = doc(db, 'flameWallets', me, 'owned', companionKey(companionId));
  const showRef = doc(db, 'flameShowcase', me);
  await runTransaction(db, async tx => {
    const [o, s] = await Promise.all([tx.get(ownedRef), tx.get(showRef)]);
    if (!o.exists()) throw new RewardError('not_owned');
    const c = companionOf(toOwned(o.id, o.data()), eco);
    if (accessory !== null && !accessoryUnlocked(eco, accessory, c.stage)) throw new RewardError('accessory_locked');
    tx.update(ownedRef, { accessory });
    syncShowcase(tx, showRef, s.exists() ? toShowcase(s.data()) : null, { ...o.data(), accessory });
  });
}

/**
 * Renames a companion I own. Free. Only the name changes: its adoption date, care, experience and
 * evolution stay. The old name is added to `previousNames` and a rename entry to its history.
 */
export async function renameCompanion(db: Firestore, me: string, eco: Economy, companionId: string, rawName: string): Promise<string> {
  const name = normalizeName(rawName);
  const problem = nameProblem(name);
  if (problem) throw new RewardError(problem);
  const base = doc(db, 'flameWallets', me);
  const careId = `care_${nonce()}`;
  const ownedRef = doc(base, 'owned', companionKey(companionId));
  const showRef = doc(db, 'flameShowcase', me);
  return runTransaction(db, async tx => {
    const [o, s] = await Promise.all([tx.get(ownedRef), tx.get(showRef)]);
    if (!o.exists()) throw new RewardError('not_owned');
    const c = companionOf(toOwned(o.id, o.data()), eco);
    if (name === c.name) throw new RewardError('same_name');
    const stored = o.data().previousNames;
    const update = {
      customName: name,
      previousNames: nextPreviousNames(Array.isArray(stored) ? stored : [], c.name),
      lastRenamedAt: serverTimestamp(),
      lastCare: careId,
    };
    tx.set(doc(base, 'care', careId), { companionId, kind: 'rename', xp: 0, from: c.name, to: name, at: serverTimestamp() });
    tx.update(ownedRef, update);
    syncShowcase(tx, showRef, s.exists() ? toShowcase(s.data()) : null, { ...o.data(), ...update });
    return name;
  });
}

/** Equips a frame and/or displays a companion form on my profile (null = none). */
export async function saveShowcase(db: Firestore, me: string, s: Pick<Showcase, 'frameId' | 'companionId' | 'form'>): Promise<void> {
  const showRef = doc(db, 'flameShowcase', me);
  await runTransaction(db, async tx => {
    let fields: Record<string, unknown> = NO_COMPANION_FIELDS;
    if (s.companionId) {
      const o = await tx.get(doc(db, 'flameWallets', me, 'owned', companionKey(s.companionId)));
      if (!o.exists()) throw new RewardError('companion_locked');
      const stage = Number(o.data().stage) || 1;
      if (!s.form || s.form > stage) throw new RewardError('form_locked');
      fields = companionShowFields(o.data(), s.form);
    }
    tx.set(showRef, { frameId: s.frameId, ...fields, updatedAt: serverTimestamp() });
  });
}

// ─── Reads ────────────────────────────────────────────────────────────────────

const num = (v: unknown): number | undefined => (typeof v === 'number' ? v : undefined);

export function toOwned(key: string, x: DocumentData | undefined): OwnedItem {
  const d = x ?? {};
  const base: OwnedItem = { key, type: d.type === 'companion' ? 'companion' : 'frame', itemId: String(d.itemId ?? ''), at: ms(d.at) || Date.now() };
  if (base.type !== 'companion') return base;
  return {
    ...base,
    stage: num(d.stage), xp: num(d.xp), feedXp: num(d.feedXp), waterXp: num(d.waterXp), careXp: num(d.careXp),
    feeds: num(d.feeds), waters: num(d.waters), plays: num(d.plays), pets: num(d.pets),
    happiness: num(d.happiness), fullness: num(d.fullness), hydration: num(d.hydration),
    lastFedAt: ms(d.lastFedAt) || undefined, lastWateredAt: ms(d.lastWateredAt) || undefined,
    lastPlayedAt: ms(d.lastPlayedAt) || undefined, lastPettedAt: ms(d.lastPettedAt) || undefined,
    careDays: num(d.careDays), lastCareDay: num(d.lastCareDay),
    accessory: typeof d.accessory === 'string' ? d.accessory : null,
    customName: safeName(d.customName) ?? undefined,
    previousNames: Array.isArray(d.previousNames) ? d.previousNames.filter((n: unknown): n is string => safeName(n) !== null) : undefined,
    lastRenamedAt: ms(d.lastRenamedAt) || undefined,
  };
}

export function subscribeOwned(db: Firestore, me: string, onChange: (items: Record<string, OwnedItem>) => void, onError?: (e: unknown) => void): Unsub {
  return onSnapshot(collection(db, 'flameWallets', me, 'owned'),
    snap => onChange(Object.fromEntries(snap.docs.map(d => [d.id, toOwned(d.id, d.data())]))),
    e => { onChange({}); onError?.(e); });
}

export function subscribePantry(db: Firestore, me: string, onChange: (p: Record<string, number>) => void): Unsub {
  return onSnapshot(collection(db, 'flameWallets', me, 'pantry'),
    snap => onChange(Object.fromEntries(snap.docs.map(d => [d.id, Number(d.data().count) || 0]))),
    () => onChange({}));
}

/** Care history: feedings plus watering, play, petting and evolutions, newest first. */
export function subscribeCare(db: Firestore, me: string, onChange: (c: CareEntry[]) => void, max = 60): Unsub {
  let feeds: CareEntry[] = [];
  let other: CareEntry[] = [];
  const emit = () => onChange([...feeds, ...other].sort((a, b) => b.at - a.at).slice(0, max));
  const u1 = onSnapshot(query(collection(db, 'flameWallets', me, 'feedings'), orderBy('at', 'desc'), limit(max)),
    snap => {
      feeds = snap.docs.map(d => {
        const x = d.data({ serverTimestamps: 'estimate' });
        return { id: d.id, companionId: String(x.companionId), kind: 'feed' as const, foodId: String(x.foodId), xp: Number(x.xp) || 0, at: ms(x.at) || Date.now() };
      });
      emit();
    },
    () => { feeds = []; emit(); });
  const u2 = onSnapshot(query(collection(db, 'flameWallets', me, 'care'), orderBy('at', 'desc'), limit(max)),
    snap => {
      other = snap.docs.map(d => {
        const x = d.data({ serverTimestamps: 'estimate' });
        return {
          id: d.id, companionId: String(x.companionId), kind: x.kind as CareLogKind, xp: Number(x.xp) || 0, at: ms(x.at) || Date.now(),
          ...(typeof x.stage === 'number' ? { stage: x.stage } : {}),
          ...(x.kind === 'rename' ? { from: safeName(x.from) ?? '', to: safeName(x.to) ?? '' } : {}),
        };
      });
      emit();
    },
    () => { other = []; emit(); });
  return () => { u1(); u2(); };
}

export function subscribeEarnDay(db: Firestore, me: string, day: number, onChange: (d: { awards: number; points: number }) => void): Unsub {
  return onSnapshot(doc(db, 'flameWallets', me, 'earnDays', String(day)),
    snap => { const x = snap.data() ?? {}; onChange({ awards: Number(x.awards) || 0, points: Number(x.points) || 0 }); },
    () => onChange({ awards: 0, points: 0 }));
}

export function toShowcase(x: DocumentData | undefined): Showcase | null {
  if (!x) return null;
  const companionId = typeof x.companionId === 'string' ? x.companionId : null;
  // Showcases saved before names existed have no details; they show the art and form only.
  const stats: ShowcaseStats | null = companionId && typeof x.stage === 'number' ? {
    name: safeName(x.name), stage: x.stage, adoptedAt: ms(x.adoptedAt),
    xp: Number(x.xp) || 0, careDays: Number(x.careDays) || 0, feeds: Number(x.feeds) || 0, waters: Number(x.waters) || 0,
  } : null;
  return {
    frameId: typeof x.frameId === 'string' ? x.frameId : null,
    companionId,
    form: companionId ? (typeof x.form === 'number' ? x.form : 1) : null,
    accessory: typeof x.accessory === 'string' ? x.accessory : null,
    stats,
  };
}

/** Anyone's public showcase (null when they haven't set one). */
export function subscribeShowcase(db: Firestore, uid: string, onChange: (s: Showcase | null) => void): Unsub {
  return onSnapshot(doc(db, 'flameShowcase', uid), snap => onChange(toShowcase(snap.data())), () => onChange(null));
}
