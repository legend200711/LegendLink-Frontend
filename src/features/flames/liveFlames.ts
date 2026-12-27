/**
 * Flame Streaks and Flame Points on Firestore (live mode).
 *
 * Every write here is re-checked by firestore.rules (see the "Flame Streaks" section):
 * the rules recompute the day from the message's server timestamp and the sender's pinned
 * time zone, require both people's messages before a day completes, compute the new streak
 * count themselves, and only accept point awards written together with that completion under
 * deterministic create-only ids. The client cannot add points, change counts or pick days.
 *
 * Collections
 *   flameProfiles/{uid}                         { zone, offset, updatedAt }
 *   flameStreaks/{uidA__uidB}                   streak (see core.ts)
 *   flameStreaks/{pair}/days/{day}              { [uid]: { at, msg } }
 *   flameWallets/{uid}                          { uid, earned, balance, spent, lastTx, updatedAt }
 *   flameWallets/{uid}/transactions/{txId}      { kind, amount, pairId, day, streak, friendId, at }
 *   flameConfig/points                          { perStreakDay }   (admin-only; read by clients)
 */
import {
  collection, doc, documentId, getDoc, getDocs, increment, limit, onSnapshot, orderBy, query, runTransaction,
  serverTimestamp, setDoc, Timestamp, where,
  type DocumentData, type Firestore,
} from 'firebase/firestore';
import {
  applyContribution, dayNumber, DEFAULT_POINTS_PER_DAY, dmIdFor, emptyStreak, offsetForZone, pairIdFor,
  type StreakDoc, type Wallet, type WalletTx,
} from './core';

type Unsub = () => void;

const ms = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : typeof v === 'number' ? v : 0);

export interface FlameProfile { uid: string; zone: string; offset: number; updatedAt: number }

export function toStreak(id: string, x: DocumentData): StreakDoc {
  const last: StreakDoc['last'] = {};
  for (const [uid, l] of Object.entries((x.last ?? {}) as Record<string, DocumentData>)) {
    last[uid] = { day: Number(l.day) || 0, prev: Number(l.prev) || 0, at: ms(l.at) };
  }
  return {
    id,
    participantIds: (x.participantIds ?? id.split('__')) as [string, string],
    count: Number(x.count) || 0,
    best: Number(x.best) || 0,
    lastDay: Number(x.lastDay) || 0,
    completedAt: ms(x.completedAt) || undefined,
    createdAt: ms(x.createdAt) || undefined,
    last,
  };
}

// ─── Configuration ────────────────────────────────────────────────────────────

export async function getPointsPerDay(db: Firestore): Promise<number> {
  try {
    const snap = await getDoc(doc(db, 'flameConfig', 'points'));
    const v = snap.exists() ? Number(snap.data().perStreakDay) : NaN;
    return Number.isInteger(v) && v >= 0 ? v : DEFAULT_POINTS_PER_DAY;
  } catch {
    return DEFAULT_POINTS_PER_DAY;
  }
}

// ─── Time zone profile ────────────────────────────────────────────────────────

export async function getFlameProfile(db: Firestore, uid: string): Promise<FlameProfile | null> {
  const snap = await getDoc(doc(db, 'flameProfiles', uid));
  if (!snap.exists()) return null;
  const x = snap.data();
  return { uid, zone: String(x.zone ?? 'UTC'), offset: Number(x.offset) || 0, updatedAt: ms(x.updatedAt) };
}

export type ProfileSaveResult = { saved: true; profile: FlameProfile } | { saved: false; retryAt: number; profile: FlameProfile };

/**
 * Saves my streak time zone. The offset may change at most once every 20 hours (the rules
 * enforce this so a day can't be shifted back and forth); DST changes are picked up that way.
 */
export async function saveFlameProfile(db: Firestore, uid: string, zone: string, now = Date.now()): Promise<ProfileSaveResult> {
  const offset = offsetForZone(zone, now);
  const current = await getFlameProfile(db, uid);
  if (current && current.zone === zone && current.offset === offset) return { saved: true, profile: current };
  if (current && current.offset !== offset && now - current.updatedAt < 20 * 3_600_000) {
    return { saved: false, retryAt: current.updatedAt + 20 * 3_600_000, profile: current };
  }
  await setDoc(doc(db, 'flameProfiles', uid), { zone, offset, updatedAt: serverTimestamp() });
  return { saved: true, profile: { uid, zone, offset, updatedAt: now } };
}

export function subscribeFlameProfiles(db: Firestore, uids: string[], onChange: (profiles: FlameProfile[]) => void): Unsub {
  const ids = Array.from(new Set(uids)).filter(Boolean);
  if (!ids.length) { onChange([]); return () => {}; }
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
  const found = new Map<number, FlameProfile[]>();
  const unsubs = chunks.map((chunk, i) => onSnapshot(
    query(collection(db, 'flameProfiles'), where(documentId(), 'in', chunk)),
    snap => {
      found.set(i, snap.docs.map(d => ({ uid: d.id, zone: String(d.data().zone ?? 'UTC'), offset: Number(d.data().offset) || 0, updatedAt: ms(d.data().updatedAt) })));
      onChange(Array.from(found.values()).flat());
    },
    () => {},
  ));
  return () => unsubs.forEach(u => u());
}

// ─── Streaks ──────────────────────────────────────────────────────────────────

export function subscribeStreaks(db: Firestore, me: string, onChange: (streaks: StreakDoc[]) => void, onError?: (e: Error) => void): Unsub {
  return onSnapshot(
    query(collection(db, 'flameStreaks'), where('participantIds', 'array-contains', me)),
    snap => onChange(snap.docs.map(d => toStreak(d.id, d.data()))),
    err => onError?.(err),
  );
}

/** The last `n` days of a streak: which of us messaged on each day number. */
export async function getStreakDays(db: Firestore, pairId: string, n = 14): Promise<{ day: number; uids: string[] }[]> {
  // Day numbers all have five digits, so their ids sort like numbers. (Newest-first would need an index of its own.)
  const from = String(dayNumber(Date.now(), 0) - n);
  const snap = await getDocs(query(collection(db, 'flameStreaks', pairId, 'days'), where(documentId(), '>=', from)));
  return snap.docs.map(d => ({ day: Number(d.id), uids: Object.keys(d.data()) }));
}

export type RecordResult =
  | { status: 'recorded'; day: number; completed: boolean; count: number; points: number }
  | { status: 'duplicate' | 'stale' | 'not-qualifying' | 'no-profile'; day?: number };

/**
 * Records that `me` sent the qualifying message `messageId` to `friendId` in our DM. Safe to call
 * more than once: a second message on the same day is a no-op, and a completed day can't pay out
 * twice. When this message completes a day, the streak advances and both of us receive points in
 * the same transaction.
 */
export async function recordQualifyingMessage(db: Firestore, me: string, friendId: string, messageId: string): Promise<RecordResult> {
  if (!friendId || friendId === me) return { status: 'not-qualifying' };
  const profile = await getFlameProfile(db, me);
  if (!profile) return { status: 'no-profile' };
  const points = await getPointsPerDay(db);
  const pairId = pairIdFor(me, friendId);
  const streakRef = doc(db, 'flameStreaks', pairId);
  const msgRef = doc(db, 'conversations', dmIdFor(me, friendId), 'messages', messageId);

  return runTransaction(db, async tx => {
    const msg = await tx.get(msgRef);
    const m = msg.data();
    if (!msg.exists() || !m || m.senderId !== me || !(m.createdAt instanceof Timestamp)) return { status: 'not-qualifying' } as RecordResult;
    if (!(typeof m.text === 'string' && m.text.trim()) && !m.mediaUrl) return { status: 'not-qualifying' } as RecordResult;
    const day = dayNumber(m.createdAt.toMillis(), profile.offset);
    const dayRef = doc(db, 'flameStreaks', pairId, 'days', String(day));
    const [s, d] = await Promise.all([tx.get(streakRef), tx.get(dayRef)]);
    const dayData = d.exists() ? d.data() : {};
    if (dayData[me]) return { status: 'duplicate', day } as RecordResult;

    const current = s.exists() ? toStreak(pairId, s.data()) : emptyStreak(me, friendId);
    const res = applyContribution(current, me, day, Date.now(), !!dayData[friendId], points);
    if (!res.ok) return { status: res.reason, day } as RecordResult;

    const mine = { day, prev: res.streak.last[me].prev, at: serverTimestamp() };
    tx.set(dayRef, { [me]: { at: serverTimestamp(), msg: messageId } }, { merge: true });
    if (!s.exists()) {
      tx.set(streakRef, { participantIds: current.participantIds, count: 0, best: 0, lastDay: 0, createdAt: serverTimestamp(), last: { [me]: mine } });
    } else {
      tx.update(streakRef, {
        [`last.${me}`]: mine,
        ...(res.completed ? { count: res.streak.count, best: res.streak.best, lastDay: day, completedAt: serverTimestamp() } : {}),
      });
    }
    for (const a of res.awards) {
      tx.set(doc(db, 'flameWallets', a.uid, 'transactions', a.txId), {
        kind: 'streak_day', amount: a.amount, pairId, day, streak: a.streak, friendId: a.friendId, at: serverTimestamp(),
      });
      tx.set(doc(db, 'flameWallets', a.uid), {
        uid: a.uid, earned: increment(a.amount), balance: increment(a.amount), lastTx: a.txId, updatedAt: serverTimestamp(),
      }, { merge: true });
    }
    return { status: 'recorded', day, completed: res.completed, count: res.streak.count, points: res.completed ? points : 0 } as RecordResult;
  });
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

export function subscribeWallet(db: Firestore, me: string, onChange: (w: Wallet) => void): Unsub {
  return onSnapshot(doc(db, 'flameWallets', me), snap => {
    const x = snap.data() ?? {};
    onChange({ balance: Number(x.balance) || 0, earned: Number(x.earned) || 0, spent: Number(x.spent) || 0 });
  }, () => onChange({ balance: 0, earned: 0, spent: 0 }));
}

export function subscribeTransactions(db: Firestore, me: string, onChange: (txs: WalletTx[]) => void, max = 100): Unsub {
  return onSnapshot(query(collection(db, 'flameWallets', me, 'transactions'), orderBy('at', 'desc'), limit(max)), snap => {
    onChange(snap.docs.map(d => {
      const x = d.data();
      return {
        id: d.id, kind: (['redeem', 'media', 'purchase'].includes(x.kind) ? x.kind : 'streak_day'), amount: Number(x.amount) || 0, at: ms(x.at),
        pairId: x.pairId, friendId: x.friendId, day: Number(x.day) || undefined, streak: Number(x.streak) || undefined, rewardId: x.rewardId,
        category: x.category, convId: x.convId, messageId: x.messageId, mediaHash: x.mediaHash,
        itemType: x.itemType, itemId: x.itemId, qty: Number(x.qty) || undefined,
      } as WalletTx;
    }));
  }, () => onChange([]));
}

