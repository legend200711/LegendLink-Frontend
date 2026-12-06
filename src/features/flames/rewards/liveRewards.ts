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
 *     owned/{type_id}                           unlocked frames and companions (+ xp, feeds, happiness)
 *     pantry/{foodId}                           { count }
 *     feedings/{feedId}                         feeding history
 *   flameShowcase/{uid}                         public: equipped frame, displayed companion
 */
import {
  collection, doc, getDoc, increment, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc, Timestamp,
  type DocumentData, type Firestore,
} from 'firebase/firestore';
import { dayNumber } from '../core';
import { mergeEconomy, priceOf, unlockEarnedOf, type EarnCategory, type Economy } from './economy';
import { buyTxId, happinessNow, mediaTxId, nonce, ownedKey, type Feeding, type OwnedItem, type Showcase } from './logic';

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

/** Unlocks a profile frame or companion. Throws RewardError with a reason when refused. */
export async function buyItem(db: Firestore, me: string, eco: Economy, type: 'frame' | 'companion', itemId: string): Promise<void> {
  const price = priceOf(eco, type, itemId);
  if (price <= 0) throw new RewardError('not_for_sale');
  const base = doc(db, 'flameWallets', me);
  const txId = buyTxId(type, itemId);
  const ownedRef = doc(base, 'owned', ownedKey(type, itemId));
  await runTransaction(db, async tx => {
    const [w, o] = await Promise.all([tx.get(base), tx.get(ownedRef)]);
    if (o.exists()) throw new RewardError('owned');
    const wallet = w.data() ?? {};
    if ((Number(wallet.earned) || 0) < unlockEarnedOf(eco, type, itemId)) throw new RewardError('locked');
    if ((Number(wallet.balance) || 0) < price) throw new RewardError('insufficient');
    tx.set(doc(base, 'transactions', txId), { kind: 'purchase', amount: -price, itemType: type, itemId, qty: 1, at: serverTimestamp() });
    tx.set(ownedRef, type === 'companion'
      ? { type, itemId, txId, at: serverTimestamp(), xp: 0, feeds: 0, happiness: 80 }
      : { type, itemId, txId, at: serverTimestamp() });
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

/** Feeds one food from the pantry. Returns the companion's XP before and after. */
export async function feedCompanion(db: Firestore, me: string, eco: Economy, companionId: string, foodId: string): Promise<{ before: number; after: number }> {
  const effect = eco.food[foodId];
  if (!effect || effect.xp <= 0) throw new RewardError('unknown_food');
  const base = doc(db, 'flameWallets', me);
  const feedId = `feed_${nonce()}`;
  const ownedRef = doc(base, 'owned', ownedKey('companion', companionId));
  const pantryRef = doc(base, 'pantry', foodId);
  const showRef = doc(db, 'flameShowcase', me);
  return runTransaction(db, async tx => {
    const [o, p, s] = await Promise.all([tx.get(ownedRef), tx.get(pantryRef), tx.get(showRef)]);
    if (!o.exists()) throw new RewardError('not_owned');
    if ((Number(p.data()?.count) || 0) < 1) throw new RewardError('no_food');
    const c = toOwned(o.id, o.data());
    const happiness = Math.min(100, happinessNow(c, Date.now()) + effect.happiness);
    const before = c.xp ?? 0;
    const after = before + effect.xp;
    const feeds = (c.feeds ?? 0) + 1;
    tx.set(doc(base, 'feedings', feedId), { companionId, foodId, xp: effect.xp, happiness, at: serverTimestamp() });
    tx.set(pantryRef, { count: increment(-1), lastFeed: feedId, updatedAt: serverTimestamp() }, { merge: true });
    tx.update(ownedRef, { xp: after, feeds, happiness, lastFedAt: serverTimestamp(), lastFeed: feedId });
    if (s.exists() && s.data().companionId === companionId) tx.update(showRef, { xp: after, feeds, updatedAt: serverTimestamp() });
    return { before, after };
  });
}

/** Equips a frame and/or displays a companion on my profile (null = none). */
export async function saveShowcase(db: Firestore, me: string, s: Pick<Showcase, 'frameId' | 'companionId' | 'appearance'>): Promise<void> {
  const showRef = doc(db, 'flameShowcase', me);
  await runTransaction(db, async tx => {
    let xp = 0, feeds = 0;
    if (s.companionId) {
      const o = await tx.get(doc(db, 'flameWallets', me, 'owned', ownedKey('companion', s.companionId)));
      if (!o.exists()) throw new RewardError('companion_locked');
      xp = Number(o.data().xp) || 0;
      feeds = Number(o.data().feeds) || 0;
    }
    tx.set(showRef, { frameId: s.frameId, companionId: s.companionId, appearance: s.companionId ? s.appearance : null, xp, feeds, updatedAt: serverTimestamp() });
  });
}

// ─── Reads ────────────────────────────────────────────────────────────────────

export function toOwned(key: string, x: DocumentData | undefined): OwnedItem {
  const d = x ?? {};
  return {
    key, type: d.type === 'companion' ? 'companion' : 'frame', itemId: String(d.itemId ?? ''), at: ms(d.at) || Date.now(),
    ...(d.type === 'companion' ? { xp: Number(d.xp) || 0, feeds: Number(d.feeds) || 0, happiness: Number(d.happiness) || 0, lastFedAt: ms(d.lastFedAt) || undefined } : {}),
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

export function subscribeFeedings(db: Firestore, me: string, onChange: (f: Feeding[]) => void, max = 50): Unsub {
  return onSnapshot(query(collection(db, 'flameWallets', me, 'feedings'), orderBy('at', 'desc'), limit(max)),
    snap => onChange(snap.docs.map(d => {
      const x = d.data();
      return { id: d.id, companionId: x.companionId, foodId: x.foodId, xp: Number(x.xp) || 0, happiness: Number(x.happiness) || 0, at: ms(x.at) || Date.now() };
    })),
    () => onChange([]));
}

export function subscribeEarnDay(db: Firestore, me: string, day: number, onChange: (d: { awards: number; points: number }) => void): Unsub {
  return onSnapshot(doc(db, 'flameWallets', me, 'earnDays', String(day)),
    snap => { const x = snap.data() ?? {}; onChange({ awards: Number(x.awards) || 0, points: Number(x.points) || 0 }); },
    () => onChange({ awards: 0, points: 0 }));
}

export function toShowcase(x: DocumentData | undefined): Showcase | null {
  if (!x) return null;
  return {
    frameId: typeof x.frameId === 'string' ? x.frameId : null,
    companionId: typeof x.companionId === 'string' ? x.companionId : null,
    appearance: typeof x.appearance === 'string' ? x.appearance : null,
    xp: Number(x.xp) || 0,
    feeds: Number(x.feeds) || 0,
  };
}

/** Anyone's public showcase (null when they haven't set one). */
export function subscribeShowcase(db: Firestore, uid: string, onChange: (s: Showcase | null) => void): Unsub {
  return onSnapshot(doc(db, 'flameShowcase', uid), snap => onChange(toShowcase(snap.data())), () => onChange(null));
}
