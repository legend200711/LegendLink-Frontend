/**
 * Flame Streaks — pure logic shared by the live service, demo mode and tests.
 *
 * Days
 *   A "day" is a whole-number day in a user's configured time zone:
 *   floor((utcMillis + offsetMinutes·60 000) / 86 400 000). Each person's messages count
 *   toward the calendar day in *their own* time zone, and a streak day D is complete when
 *   both people have sent a qualifying message on their own day D. The Firestore rules
 *   compute the same number from the message's server timestamp, so the client cannot
 *   pick the day.
 *
 * Streak
 *   flameStreaks/{uidA__uidB} { participantIds, count, best, lastDay, completedAt, createdAt,
 *   last: { [uid]: { day, prev, at } } }. `lastDay` is the last completed day; completing D
 *   gives count+1 when lastDay == D−1, otherwise the streak restarts at 1. Each day can be
 *   completed once (lastDay only increases).
 *
 * Points
 *   Every completed day awards the configured amount to both people, recorded as
 *   flameWallets/{uid}/transactions/streak_{pairId}_{day}: deterministic, create-only ids, so
 *   a day can never pay out twice.
 */

export const DAY_MS = 86_400_000;
/** Used when flameConfig/points doesn't exist. Change it there, not here (see docs/FLAME_STREAKS.md). */
export const DEFAULT_POINTS_PER_DAY = 10;
/** Warn when a streak expires within this long. */
export const WARN_MS = 4 * 3_600_000;
/** Matches the rules: a contribution must reference a message sent at most this long ago. */
export const CONTRIBUTION_WINDOW_MS = 30 * 60_000;

// ─── Days & time zones ────────────────────────────────────────────────────────

export const dayNumber = (ms: number, offsetMin: number) => Math.floor((ms + offsetMin * 60_000) / DAY_MS);
/** UTC millis when `day` begins in a zone with this offset. */
export const dayStartMs = (day: number, offsetMin: number) => day * DAY_MS - offsetMin * 60_000;
/** YYYY-MM-DD of a day number. */
export const dayLabel = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export function deviceZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export function isValidZone(zone: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}

/** Current UTC offset of an IANA zone in minutes (e.g. America/Chicago in winter → −360). */
export function offsetForZone(zone: string, at = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(new Date(at));
    const n = (t: string) => Number(parts.find(p => p.type === t)?.value ?? 0);
    const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour') % 24, n('minute'), n('second'));
    const off = Math.round((asUtc - Math.floor(at / 1000) * 1000) / 60_000);
    return Math.round(off / 15) * 15;
  } catch {
    return 0;
  }
}

export function formatOffset(offsetMin: number): string {
  const sign = offsetMin < 0 ? '−' : '+';
  const a = Math.abs(offsetMin);
  return `UTC${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`;
}

// ─── Levels ───────────────────────────────────────────────────────────────────

export type FlameLevelId = 'spark' | 'rising' | 'blazing' | 'legendary' | 'eternal';

export interface FlameLevel { id: FlameLevelId; name: string; min: number; max: number }

export const FLAME_LEVELS: FlameLevel[] = [
  { id: 'spark', name: 'New Spark', min: 1, max: 3 },
  { id: 'rising', name: 'Rising Flame', min: 4, max: 7 },
  { id: 'blazing', name: 'Blazing Flame', min: 8, max: 30 },
  { id: 'legendary', name: 'Legendary Flame', min: 31, max: 99 },
  { id: 'eternal', name: 'Eternal Flame', min: 100, max: Number.POSITIVE_INFINITY },
];

export function levelFor(count: number): FlameLevel | null {
  if (count < 1) return null;
  return FLAME_LEVELS.find(l => count >= l.min && count <= l.max) ?? FLAME_LEVELS[FLAME_LEVELS.length - 1];
}

/** Progress through the current level toward the next one. */
export function levelProgress(count: number): { level: FlameLevel | null; next: FlameLevel | null; toNext: number; pct: number } {
  const level = levelFor(count);
  const idx = level ? FLAME_LEVELS.indexOf(level) : -1;
  const next = FLAME_LEVELS[idx + 1] ?? null;
  if (!next) return { level, next: null, toNext: 0, pct: 100 };
  const from = level ? level.min - 1 : 0;
  const span = next.min - from;
  return { level, next, toNext: next.min - count, pct: Math.max(0, Math.min(100, ((count - from) / span) * 100)) };
}

// ─── Streak model ─────────────────────────────────────────────────────────────

export interface StreakActivity {
  /** My latest qualifying day. */
  day: number;
  /** The qualifying day before that (0 if none). */
  prev: number;
  /** When it was recorded (millis). */
  at: number;
}

export interface StreakDoc {
  id: string;
  participantIds: [string, string];
  count: number;
  best: number;
  /** Last completed day (0 = never). */
  lastDay: number;
  completedAt?: number;
  createdAt?: number;
  last: Record<string, StreakActivity>;
}

export const pairIdFor = (a: string, b: string) => [a, b].sort().join('__');
/** Matches conversationsService.dmConversationId. */
export const dmIdFor = (a: string, b: string) => [a, b].sort().join('_');
export const txIdFor = (pairId: string, day: number) => `streak_${pairId}_${day}`;

export function emptyStreak(a: string, b: string): StreakDoc {
  const ids = [a, b].sort() as [string, string];
  return { id: pairIdFor(a, b), participantIds: ids, count: 0, best: 0, lastDay: 0, last: {} };
}

/** Whether `uid` has a qualifying message on `day` (their own time zone), per the streak document. */
export function contributed(s: StreakDoc, uid: string, day: number): boolean {
  const l = s.last[uid];
  return !!l && (l.day === day || l.prev === day);
}

export interface Award { uid: string; friendId: string; amount: number; txId: string; day: number; streak: number }

export type ContributionResult =
  | { ok: false; reason: 'duplicate' | 'stale' }
  | { ok: true; streak: StreakDoc; completed: boolean; awards: Award[] };

/**
 * Records `me`'s qualifying message on `day`. `otherHas` says whether the friend already has a
 * qualifying message on that same day number (in their own zone). Completes the day when both
 * have one and it hasn't been completed yet, and returns the two point awards.
 */
export function applyContribution(s: StreakDoc, me: string, day: number, at: number, otherHas: boolean, pointsPerDay: number): ContributionResult {
  const mine = s.last[me];
  if (mine && mine.day === day) return { ok: false, reason: 'duplicate' };
  if (mine && mine.day > day) return { ok: false, reason: 'stale' };
  const friend = s.participantIds.find(p => p !== me) ?? me;
  const next: StreakDoc = { ...s, last: { ...s.last, [me]: { day, prev: mine?.day ?? 0, at } } };
  if (!otherHas || day <= s.lastDay) return { ok: true, streak: next, completed: false, awards: [] };
  const count = s.lastDay === day - 1 ? s.count + 1 : 1;
  const done: StreakDoc = { ...next, count, best: Math.max(s.best, count), lastDay: day, completedAt: at };
  const txId = txIdFor(s.id, day);
  const awards: Award[] = s.participantIds.map(uid => ({ uid, friendId: uid === me ? friend : me, amount: pointsPerDay, txId, day, streak: count }));
  return { ok: true, streak: done, completed: true, awards };
}

// ─── Status (what the UI shows) ───────────────────────────────────────────────

export interface StreakStatus {
  /** The streak is still going (or was completed in the last day). */
  alive: boolean;
  /** Days shown to the user (0 when the flame went out). */
  count: number;
  level: FlameLevel | null;
  /** The day that must be completed next. */
  pendingDay: number;
  myToday: number;
  /** I've sent a qualifying message for the pending day. */
  mine: boolean;
  /** My friend has sent a qualifying message for the pending day. */
  theirs: boolean;
  /** Today (my zone) is already completed. */
  securedToday: boolean;
  /** When the pending day can no longer be completed (null when there's no streak to lose). */
  deadline: number | null;
  msLeft: number;
  /** Alive and expiring within WARN_MS. */
  expiring: boolean;
  /** Expiring and waiting on me. */
  needsMe: boolean;
  /** The streak existed and went out. */
  wentOut: boolean;
  /** When it went out (approximate end of the missed day). */
  wentOutAt: number | null;
}

/**
 * Status of a streak for `me`. `offsets` holds each participant's configured UTC offset in minutes.
 * The pending day P = lastDay+1 is lost once someone who hasn't messaged on P has moved past P in
 * their own zone; until then it can still be completed.
 */
export function statusOf(s: StreakDoc, me: string, offsets: Record<string, number>, now = Date.now()): StreakStatus {
  const friend = s.participantIds.find(p => p !== me) ?? me;
  const off = (u: string) => offsets[u] ?? 0;
  const myToday = dayNumber(now, off(me));
  const started = s.count > 0 && s.lastDay > 0;
  const P = started ? s.lastDay + 1 : myToday;
  const has = (u: string) => contributed(s, u, P);
  const missing = s.participantIds.filter(u => !has(u));
  const lost = started && missing.some(u => dayNumber(now, off(u)) > P);
  const alive = started && !lost;
  const deadline = alive && missing.length ? Math.min(...missing.map(u => dayStartMs(P + 1, off(u)))) : null;
  const msLeft = deadline === null ? Number.POSITIVE_INFINITY : Math.max(0, deadline - now);
  const securedToday = alive && s.lastDay >= myToday;
  const mine = has(me);
  const theirs = has(friend);
  const expiring = alive && !securedToday && msLeft <= WARN_MS;
  let wentOutAt: number | null = null;
  if (lost) wentOutAt = Math.min(...missing.map(u => dayStartMs(P + 1, off(u))));
  return {
    alive,
    count: alive ? s.count : 0,
    level: alive ? levelFor(s.count) : null,
    pendingDay: P,
    myToday,
    mine,
    theirs,
    securedToday,
    deadline,
    msLeft,
    expiring,
    needsMe: expiring && !mine,
    wentOut: lost,
    wentOutAt,
  };
}

// ─── Wallet ───────────────────────────────────────────────────────────────────

/** `redeem` is reserved for Flame Rewards; no reward has been approved, so nothing can spend yet. */
export type WalletTxKind = 'streak_day' | 'redeem';

export interface WalletTx {
  id: string;
  kind: WalletTxKind;
  /** Positive for earnings, negative for spending. */
  amount: number;
  at: number;
  pairId?: string;
  friendId?: string;
  day?: number;
  streak?: number;
  rewardId?: string;
}

export interface Wallet { balance: number; earned: number; spent: number }

export const EMPTY_WALLET: Wallet = { balance: 0, earned: 0, spent: 0 };

/** Applies a ledger entry once. Returns the same wallet when the entry was already applied. */
export function applyTx(wallet: Wallet, applied: Set<string>, tx: WalletTx): Wallet {
  if (applied.has(tx.id)) return wallet;
  applied.add(tx.id);
  return tx.amount >= 0
    ? { balance: wallet.balance + tx.amount, earned: wallet.earned + tx.amount, spent: wallet.spent }
    : { balance: wallet.balance + tx.amount, earned: wallet.earned, spent: wallet.spent - tx.amount };
}

/** Recomputes balances from a full ledger (used to check a wallet against its history). */
export function walletFromLedger(txs: WalletTx[]): Wallet {
  const applied = new Set<string>();
  return txs.reduce((w, t) => applyTx(w, applied, t), EMPTY_WALLET);
}

// ─── Flame Rewards (future) ───────────────────────────────────────────────────

/**
 * A future reward. None are approved yet, so the catalog is empty and the rules refuse any
 * spending. Adding rewards later means: approve them, add them to flameRewards/{id}, add a
 * `redeem` path to the rules — the wallet, ledger and balances stay as they are.
 */
export interface RewardDefinition {
  id: string;
  title: string;
  description: string;
  cost: number;
  enabled: boolean;
}

export const APPROVED_REWARDS: RewardDefinition[] = [];
