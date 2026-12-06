/**
 * Flame Streaks — pure logic (levels, days, time zones, expiry, wallet). No emulator needed.
 */
import {
  applyContribution, applyTx, contributed, dayNumber, dayStartMs, DAY_MS, emptyStreak, EMPTY_WALLET, levelFor, levelProgress,
  offsetForZone, statusOf, walletFromLedger, WARN_MS, type StreakDoc, type WalletTx,
} from '../src/features/flames/core';

const A = 'a', B = 'b';
const T0 = Date.UTC(2026, 11, 6, 15, 0, 0); // 6 Dec 2026, 15:00 UTC
const D = dayNumber(T0, 0);

function streak(count: number, lastDay: number, last: StreakDoc['last'] = {}): StreakDoc {
  return { ...emptyStreak(A, B), count, best: count, lastDay, last };
}

describe('progression levels', () => {
  test.each([
    [0, null], [1, 'New Spark'], [3, 'New Spark'], [4, 'Rising Flame'], [7, 'Rising Flame'], [8, 'Blazing Flame'],
    [30, 'Blazing Flame'], [31, 'Legendary Flame'], [99, 'Legendary Flame'], [100, 'Eternal Flame'], [5000, 'Eternal Flame'],
  ])('%i days → %s', (n, name) => {
    expect(levelFor(n)?.name ?? null).toBe(name);
  });
  test('progress toward the next level', () => {
    expect(levelProgress(5)).toMatchObject({ next: { id: 'blazing' }, toNext: 3 });
    expect(levelProgress(100)).toMatchObject({ next: null, pct: 100 });
  });
});

describe('contributions', () => {
  test('first day: my message alone does not complete it', () => {
    const r = applyContribution(emptyStreak(A, B), A, D, T0, false, 10);
    expect(r).toMatchObject({ ok: true, completed: false, awards: [] });
  });
  test('both qualifying completes and awards both, once', () => {
    const one = applyContribution(emptyStreak(A, B), A, D, T0, false, 10);
    if (!one.ok) throw new Error();
    const two = applyContribution(one.streak, B, D, T0, true, 10);
    expect(two).toMatchObject({ ok: true, completed: true, streak: { count: 1, lastDay: D } });
    if (!two.ok) throw new Error();
    expect(two.awards.map(a => a.uid).sort()).toEqual([A, B]);
    expect(new Set(two.awards.map(a => a.txId)).size).toBe(1);
    expect(applyContribution(two.streak, B, D, T0, true, 10)).toEqual({ ok: false, reason: 'duplicate' });
  });
  test('rollover continues, a missed day restarts at 1, stale days are refused', () => {
    expect(applyContribution(streak(9, D - 1), A, D, T0, true, 10)).toMatchObject({ streak: { count: 10, best: 10 } });
    expect(applyContribution(streak(9, D - 2), A, D, T0, true, 10)).toMatchObject({ streak: { count: 1, best: 9 } });
    expect(applyContribution(streak(9, D - 1, { [A]: { day: D + 1, prev: D, at: 0 } }), A, D, T0, true, 10)).toEqual({ ok: false, reason: 'stale' });
  });
  test('`prev` remembers the day before so a zone-ahead friend can still complete it', () => {
    const s = streak(2, D - 1, { [A]: { day: D + 1, prev: D, at: 0 } });
    expect(contributed(s, A, D)).toBe(true);
    expect(contributed(s, A, D - 1)).toBe(false);
  });
});

describe('status, expiry and time zones', () => {
  const both = (day: number) => ({ [A]: { day, prev: day - 1, at: 0 }, [B]: { day, prev: day - 1, at: 0 } });

  test('completed today is secured and not expiring', () => {
    const st = statusOf(streak(5, D, both(D)), A, { [A]: 0, [B]: 0 }, T0);
    expect(st).toMatchObject({ alive: true, count: 5, securedToday: true, expiring: false, level: { id: 'rising' } });
  });
  test('pending today: expires at the end of my day; warns in the last hours', () => {
    const s = streak(5, D - 1, both(D - 1));
    const early = statusOf(s, A, { [A]: 0, [B]: 0 }, T0);
    expect(early).toMatchObject({ alive: true, mine: false, theirs: false, deadline: dayStartMs(D + 1, 0), expiring: false });
    const late = statusOf(s, A, { [A]: 0, [B]: 0 }, dayStartMs(D + 1, 0) - WARN_MS + 60_000);
    expect(late).toMatchObject({ expiring: true, needsMe: true });
  });
  test('when I have sent, the deadline is my friend’s day end in their zone', () => {
    const s = streak(5, D - 1, { ...both(D - 1), [A]: { day: D, prev: D - 1, at: 0 } });
    const st = statusOf(s, A, { [A]: 0, [B]: -300 }, T0);
    expect(st).toMatchObject({ mine: true, theirs: false, deadline: dayStartMs(D + 1, -300), needsMe: false });
  });
  test('missed day: the flame goes out', () => {
    const st = statusOf(streak(12, D - 2, both(D - 2)), A, { [A]: 0, [B]: 0 }, T0);
    expect(st).toMatchObject({ alive: false, count: 0, wentOut: true });
  });
  test('daily rollover at local midnight, per zone', () => {
    const s = streak(3, D - 1, both(D - 1));
    const justBefore = dayStartMs(D + 1, 0) - 1000;
    expect(statusOf(s, A, { [A]: 0, [B]: 0 }, justBefore).alive).toBe(true);
    expect(statusOf(s, A, { [A]: 0, [B]: 0 }, justBefore + 2000).alive).toBe(false);
    // Same instant, friend in UTC−5 is still on day D: if I already sent, it's alive until their midnight.
    const mineSent = streak(3, D - 1, { ...both(D - 1), [A]: { day: D, prev: D - 1, at: 0 } });
    expect(statusOf(mineSent, A, { [A]: 0, [B]: -300 }, justBefore + 2000).alive).toBe(true);
  });
  test('time zone offsets come from IANA zones and follow DST', () => {
    expect(offsetForZone('UTC', T0)).toBe(0);
    expect(offsetForZone('Asia/Kolkata', T0)).toBe(330);
    expect(offsetForZone('America/New_York', Date.UTC(2026, 0, 15))).toBe(-300);
    expect(offsetForZone('America/New_York', Date.UTC(2026, 6, 15))).toBe(-240);
    // 23:30 UTC on the 6th is already the 7th in Tokyo.
    const t = Date.UTC(2026, 11, 6, 23, 30);
    expect(dayNumber(t, offsetForZone('Asia/Tokyo', t)) - dayNumber(t, 0)).toBe(1);
    expect(DAY_MS).toBe(86_400_000);
  });
});

describe('wallet', () => {
  const tx = (id: string, amount: number): WalletTx => ({ id, kind: amount >= 0 ? 'streak_day' : 'redeem', amount, at: 0 });
  test('each ledger entry is applied once', () => {
    const applied = new Set<string>();
    let w = applyTx(EMPTY_WALLET, applied, tx('streak_p_1', 10));
    w = applyTx(w, applied, tx('streak_p_1', 10));
    w = applyTx(w, applied, tx('streak_p_2', 10));
    expect(w).toEqual({ balance: 20, earned: 20, spent: 0 });
  });
  test('balance = earned − spent', () => {
    expect(walletFromLedger([tx('a', 10), tx('b', 15), tx('r', -5)])).toEqual({ balance: 20, earned: 25, spent: 5 });
  });
});
