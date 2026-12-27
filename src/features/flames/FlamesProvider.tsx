/**
 * Flame Streaks state for the signed-in user: streaks with friends, everyone's streak time
 * zone, the Flame Wallet and ledger, and expiry warnings.
 *
 * Live mode reads and writes Firestore through liveFlames.ts (validated by the rules).
 * Demo mode simulates the same rules locally with core.ts.
 */
import { SOCIAL_ENABLED, STREAKS_ENABLED } from '../../lib/features';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Firestore } from 'firebase/firestore';
import { useStore } from '../../state/store';
import { useToast } from '../../components/feedback';
import { STORAGE_KEYS } from '../../lib/storageKeys';
import { onDirectMessage } from './events';
import {
  applyContribution, applyTx, contributed, DAY_MS, dayNumber, dayStartMs, DEFAULT_POINTS_PER_DAY, deviceZone, EMPTY_WALLET, emptyStreak,
  levelFor, offsetForZone, pairIdFor, statusOf,
  type StreakDoc, type StreakStatus, type Wallet, type WalletTx,
} from './core';

type LiveFlames = typeof import('./liveFlames');

export type ZoneSaveResult = { saved: true } | { saved: false; retryAt: number };

export interface FlamesValue {
  mode: 'live' | 'demo';
  ready: boolean;
  /** Live: the Firestore rules for Flame Streaks haven't been published yet. */
  rulesMissing: boolean;
  streaks: StreakDoc[];
  offsets: Record<string, number>;
  zones: Record<string, string>;
  myZone: string;
  wallet: Wallet;
  txs: WalletTx[];
  pointsPerDay: number;
  /** Ticks every 30 s so countdowns stay current. */
  now: number;
  streakWith(friendId: string): StreakDoc | undefined;
  statusWith(friendId: string): StreakStatus | null;
  setZone(zone: string): Promise<ZoneSaveResult>;
  history(friendId: string, days?: number): Promise<{ day: number; uids: string[] }[]>;
  /** Demo mode only: adds a ledger entry made by Flame Rewards (once per id). */
  applyLocalTx(tx: WalletTx): boolean;
}

const FlamesContext = createContext<FlamesValue | null>(null);

export function useFlames(): FlamesValue {
  const v = useContext(FlamesContext);
  if (!v) throw new Error('useFlames must be used inside <FlamesProvider>.');
  return v;
}

/** For components that may render outside the provider (returns null there). */
export function useFlamesOptional(): FlamesValue | null {
  return useContext(FlamesContext);
}

const WARNED_KEY = `${STORAGE_KEYS.settings}:flameWarned`;

// ─── Demo world ───────────────────────────────────────────────────────────────

/** Demo friends' streak lengths, time zones and today's state (both / theirs / none / out). */
const DEMO_PLAN: Record<string, { count: number; zone: string; today: 'both' | 'theirs' | 'mine' | 'none' | 'out'; best?: number }> = {
  alex: { count: 128, zone: 'America/Los_Angeles', today: 'both' },
  maya: { count: 42, zone: 'Europe/London', today: 'theirs' },
  jordan: { count: 17, zone: 'America/New_York', today: 'none' },
  riley: { count: 5, zone: 'Asia/Tokyo', today: 'mine' },
  zoe: { count: 2, zone: 'Australia/Sydney', today: 'theirs' },
  sam: { count: 0, zone: 'America/Chicago', today: 'out', best: 21 },
};

interface DemoWorld {
  streaks: StreakDoc[];
  days: Record<string, Record<number, string[]>>;
  zones: Record<string, string>;
  wallet: Wallet;
  txs: WalletTx[];
  applied: Set<string>;
}

function createDemoWorld(me: string, friendIds: string[], myZone: string, points: number, now: number): DemoWorld {
  const zones: Record<string, string> = { [me]: myZone };
  const offsets: Record<string, number> = { [me]: offsetForZone(myZone, now) };
  const days: DemoWorld['days'] = {};
  const streaks: StreakDoc[] = [];
  const txs: WalletTx[] = [];
  const myToday = dayNumber(now, offsets[me]);
  for (const f of friendIds) {
    const plan = DEMO_PLAN[f];
    if (!plan) continue;
    zones[f] = plan.zone;
    offsets[f] = offsetForZone(plan.zone, now);
    const base = emptyStreak(me, f);
    const map: Record<number, string[]> = {};
    if (plan.today === 'out') {
      const lastDay = myToday - 3;
      for (let d = lastDay - (plan.best ?? 1) + 1; d <= lastDay; d++) map[d] = [me, f];
      map[myToday - 2] = [f];
      streaks.push({ ...base, count: plan.best ?? 1, best: plan.best ?? 1, lastDay, createdAt: now - 30 * DAY_MS,
        last: { [me]: { day: lastDay, prev: lastDay - 1, at: now - 3 * DAY_MS }, [f]: { day: myToday - 2, prev: lastDay, at: now - 2 * DAY_MS } } });
    } else {
      const completedToday = plan.today === 'both';
      const lastDay = completedToday ? myToday : myToday - 1;
      for (let d = lastDay - plan.count + 1; d <= lastDay; d++) map[d] = [me, f];
      const last: StreakDoc['last'] = {
        [me]: { day: lastDay, prev: lastDay - 1, at: now - (completedToday ? 2 : 20) * 3_600_000 },
        [f]: { day: lastDay, prev: lastDay - 1, at: now - (completedToday ? 1 : 22) * 3_600_000 },
      };
      // Friends' messages count on their own calendar day: someone in a zone that is already past
      // today has necessarily messaged on it (otherwise the streak would be gone).
      const P = lastDay + 1;
      const theirToday = dayNumber(now, offsets[f]);
      if (!completedToday && (plan.today === 'theirs' ? theirToday >= P : theirToday > P)) { map[P] = [f]; last[f] = { day: P, prev: lastDay, at: now - 3 * 3_600_000 }; }
      if (plan.today === 'mine') { map[P] = [...(map[P] ?? []), me]; last[me] = { day: P, prev: lastDay, at: now - 2 * 3_600_000 }; }
      const doneP = !completedToday && map[P]?.length === 2;
      streaks.push({ ...base, count: plan.count + (doneP ? 1 : 0), best: Math.max(plan.count + (doneP ? 1 : 0), plan.best ?? 0), lastDay: doneP ? P : lastDay,
        createdAt: now - plan.count * DAY_MS, completedAt: now - 3_600_000, last });
    }
    days[base.id] = map;
  }
  // Ledger: one award per completed day of each streak.
  for (const s of streaks) {
    const f = s.participantIds.find(p => p !== me)!;
    const map = days[s.id];
    let run = 0;
    for (const d of Object.keys(map).map(Number).sort((a, b) => a - b)) {
      if (map[d].length < 2) continue;
      run = map[d - 1]?.length === 2 ? run + 1 : 1;
      txs.push({ id: `streak_${s.id}_${d}`, kind: 'streak_day', amount: points, at: dayStartMs(d, offsets[me]) + 18 * 3_600_000, pairId: s.id, friendId: f, day: d, streak: run });
    }
  }
  txs.sort((a, b) => b.at - a.at);
  const applied = new Set<string>();
  const wallet = [...txs].reverse().reduce((w, t) => applyTx(w, applied, t), EMPTY_WALLET);
  return { streaks, days, zones, wallet, txs, applied };
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export function FlamesProvider({ children }: { children: ReactNode }) {
  const { state, mode, actions } = useStore();
  const toast = useToast();
  const me = state.me.uid;
  const [now, setNow] = useState(() => Date.now());
  const [streaks, setStreaks] = useState<StreakDoc[]>([]);
  const [zones, setZones] = useState<Record<string, string>>({});
  const [offsets, setOffsets] = useState<Record<string, number>>({});
  const [wallet, setWallet] = useState<Wallet>(EMPTY_WALLET);
  const [txs, setTxs] = useState<WalletTx[]>([]);
  const [pointsPerDay, setPointsPerDay] = useState(DEFAULT_POINTS_PER_DAY);
  const [ready, setReady] = useState(mode === 'demo');
  const [rulesMissing, setRulesMissing] = useState(false);
  const live = useRef<{ db: Firestore; lf: LiveFlames } | null>(null);
  const demo = useRef<DemoWorld | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // ── Demo ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (mode !== 'demo') return;
    const zone = deviceZone();
    const w = createDemoWorld(me, stateRef.current.friendIds, zone, DEFAULT_POINTS_PER_DAY, Date.now());
    demo.current = w;
    setStreaks(w.streaks);
    setZones(w.zones);
    setOffsets(Object.fromEntries(Object.entries(w.zones).map(([u, z]) => [u, offsetForZone(z)])));
    setWallet(w.wallet);
    setTxs(w.txs);
    setReady(true);
  }, [mode, me]);

  // ── Live ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    const unsubs: (() => void)[] = [];
    Promise.all([import('../../services/firebase'), import('./liveFlames')]).then(async ([{ db }, lf]) => {
      if (disposed) return;
      live.current = { db, lf };
      unsubs.push(lf.subscribeStreaks(db, me, list => { setStreaks(list); setReady(true); setRulesMissing(false); }, err => {
        if ((err as { code?: string }).code === 'permission-denied') setRulesMissing(true);
        setReady(true);
      }));
      unsubs.push(lf.subscribeWallet(db, me, setWallet));
      unsubs.push(lf.subscribeTransactions(db, me, setTxs));
      lf.getPointsPerDay(db).then(p => { if (!disposed) setPointsPerDay(p); });
      // My streak time zone: create it from the device on first use; follow DST changes.
      try {
        const current = await lf.getFlameProfile(db, me);
        const res = await lf.saveFlameProfile(db, me, current?.zone ?? deviceZone());
        if (!disposed) {
          setZones(z => ({ ...z, [me]: res.profile.zone }));
          setOffsets(o => ({ ...o, [me]: res.profile.offset }));
        }
      } catch { /* rules not published yet: nothing to save to */ }
    }).catch(() => setReady(true));
    return () => { disposed = true; unsubs.forEach(u => u()); };
  }, [mode, me]);

  // Live: names and photos of streak partners.
  const partnerKey = streaks.map(s => s.participantIds.find(p => p !== me)).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (mode === 'live' && partnerKey) actions.ensureProfiles(partnerKey.split(',')).catch(() => {});
  }, [mode, partnerKey, actions]);

  // Live: everyone's time zone (me, friends, streak partners).
  const peopleKey = Array.from(new Set([me, ...state.friendIds, ...streaks.flatMap(s => s.participantIds)])).sort().join(',');
  useEffect(() => {
    if (mode !== 'live' || !live.current) return;
    const { db, lf } = live.current;
    return lf.subscribeFlameProfiles(db, peopleKey.split(','), profiles => {
      setZones(z => ({ ...z, ...Object.fromEntries(profiles.map(p => [p.uid, p.zone])) }));
      setOffsets(o => ({ ...o, ...Object.fromEntries(profiles.map(p => [p.uid, p.offset])) }));
    });
  }, [mode, peopleKey, ready]);

  // ── Recording qualifying messages ───────────────────────────────────────────
  const celebrate = useCallback((friendId: string, count: number) => {
    const name = stateRef.current.users[friendId]?.displayName.split(' ')[0] ?? 'your friend';
    const level = levelFor(count);
    const text = count === 1 ? `You lit a flame with ${name}! Message each other every day to keep it going.`
      : level?.min === count ? `${level.name}! ${count} days in a row with ${name}.`
      : `Day ${count} of your flame with ${name}.`;
    toast(`🔥 ${text}${SOCIAL_ENABLED ? ` +${pointsPerDay} Flame Points` : ''}`, 'success');
  }, [toast, pointsPerDay]);

  // Celebrate a completed day for both people, whoever sent the message that completed it.
  const seenDays = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (!ready || !STREAKS_ENABLED) return;
    const before = seenDays.current;
    seenDays.current = new Map(streaks.map(s => [s.id, s.lastDay]));
    if (!before) return;
    for (const s of streaks) {
      const friend = s.participantIds.find(p => p !== me);
      if (friend && s.lastDay > (before.get(s.id) ?? 0) && stateRef.current.friendIds.includes(friend)) celebrate(friend, s.count);
    }
  }, [streaks, ready, me, celebrate]);

  // Read when a message is sent, without restarting the listener below.
  const known = useRef({ streaks, offsets });
  known.current = { streaks, offsets };

  useEffect(() => onDirectMessage(e => {
    const s = stateRef.current;
    if (e.from !== me && e.to !== me) return;
    const friend = e.from === me ? e.to : e.from;
    if (!s.friendIds.includes(friend)) return; // streaks are between friends

    if (e.source === 'live') {
      if (e.from !== me || !live.current) return; // each person's own app records their message
      const { db, lf } = live.current;
      // Today is already counted for me: nothing to save.
      const mine = known.current.streaks.find(x => x.id === pairIdFor(me, friend))?.last[me];
      if (mine && me in known.current.offsets && mine.day === dayNumber(Date.now(), known.current.offsets[me])) return;
      lf.recordQualifyingMessage(db, me, friend, e.messageId)
        .catch(err => { if ((err as { code?: string }).code === 'permission-denied') setRulesMissing(true); });
      return;
    }

    // Demo: same rules, simulated locally.
    const w = demo.current;
    if (!w) return;
    const offs = Object.fromEntries(Object.entries(w.zones).map(([u, z]) => [u, offsetForZone(z)]));
    const day = dayNumber(Date.now(), offs[e.from] ?? 0);
    const id = pairIdFor(me, friend);
    const current = w.streaks.find(x => x.id === id) ?? emptyStreak(me, friend);
    const other = e.from === me ? friend : me;
    const res = applyContribution(current, e.from, day, Date.now(), contributed(current, other, day), DEFAULT_POINTS_PER_DAY);
    if (!res.ok) return;
    w.streaks = [...w.streaks.filter(x => x.id !== id), res.streak];
    w.days[id] = { ...(w.days[id] ?? {}), [day]: Array.from(new Set([...(w.days[id]?.[day] ?? []), e.from])) };
    const mine = res.awards.find(a => a.uid === me);
    if (mine) {
      const tx: WalletTx = { id: mine.txId, kind: 'streak_day', amount: mine.amount, at: Date.now(), pairId: id, friendId: friend, day, streak: mine.streak };
      const before = w.applied.size;
      w.wallet = applyTx(w.wallet, w.applied, tx);
      if (w.applied.size > before) w.txs = [tx, ...w.txs];
    }
    setStreaks(w.streaks);
    setWallet(w.wallet);
    setTxs(w.txs);
  }), [me]);

  // ── Expiry warnings (in-app notifications, once per streak per day) ────────
  const value = useMemo<FlamesValue>(() => {
    const byFriend = new Map(streaks.map(s => [s.participantIds.find(p => p !== me) ?? me, s]));
    return {
      mode, ready, rulesMissing, streaks, offsets, zones, myZone: zones[me] ?? deviceZone(), wallet, txs, pointsPerDay, now,
      streakWith: f => byFriend.get(f),
      statusWith: f => {
        const s = byFriend.get(f);
        return s ? statusOf(s, me, offsets, now) : null;
      },
      async setZone(zone: string) {
        if (mode === 'demo') {
          const w = demo.current;
          if (w) w.zones = { ...w.zones, [me]: zone };
          setZones(z => ({ ...z, [me]: zone }));
          setOffsets(o => ({ ...o, [me]: offsetForZone(zone) }));
          return { saved: true };
        }
        if (!live.current) throw new Error('Flame Streaks are still loading.');
        const res = await live.current.lf.saveFlameProfile(live.current.db, me, zone);
        if (!res.saved) return { saved: false, retryAt: res.retryAt };
        setZones(z => ({ ...z, [me]: res.profile.zone }));
        setOffsets(o => ({ ...o, [me]: res.profile.offset }));
        return { saved: true };
      },
      async history(f: string, n = 14) {
        const id = pairIdFor(me, f);
        if (mode === 'demo') {
          const map = demo.current?.days[id] ?? {};
          return Object.keys(map).map(Number).sort((a, b) => b - a).slice(0, n).map(day => ({ day, uids: map[day] }));
        }
        if (!live.current) return [];
        return live.current.lf.getStreakDays(live.current.db, id, n);
      },
      applyLocalTx(tx: WalletTx) {
        const w = demo.current;
        if (mode !== 'demo' || !w || w.applied.has(tx.id)) return false;
        w.wallet = applyTx(w.wallet, w.applied, tx);
        w.txs = [tx, ...w.txs];
        setWallet(w.wallet);
        setTxs(w.txs);
        return true;
      },
    };
  }, [mode, ready, rulesMissing, streaks, offsets, zones, wallet, txs, pointsPerDay, now, me]);

  const warnPref = STREAKS_ENABLED && state.settings.notifications.flameWarnings;
  useEffect(() => {
    if (!warnPref) return;
    let warned: Record<string, number> = {};
    try { warned = JSON.parse(localStorage.getItem(WARNED_KEY) ?? '{}'); } catch { /* ignore */ }
    let changed = false;
    const due: { name: string; count: number; title: string; body: string; actorId: string; route: string }[] = [];
    for (const s of streaks) {
      const friend = s.participantIds.find(p => p !== me);
      if (!friend) continue;
      const st = statusOf(s, me, offsets, now);
      if (!st.expiring || !state.friendIds.includes(friend)) continue;
      const chat = state.conversations.find(c => c.kind === 'direct' && c.participantIds.includes(friend));
      if (!chat) continue; // still loading: this runs again when chats arrive
      const key = `${s.id}:${st.pendingDay}`;
      if (warned[key]) continue;
      warned[key] = now;
      changed = true;
      const name = stateRef.current.users[friend]?.displayName ?? 'your friend';
      const hours = Math.max(1, Math.round(st.msLeft / 3_600_000));
      due.push({
        name: name.split(' ')[0],
        count: s.count,
        title: `Your ${s.count}-day flame with ${name} is about to go out`,
        body: st.mine
          ? `You’ve sent today. It goes out in about ${hours} h unless ${name.split(' ')[0]} messages you back.`
          : `About ${hours} h left. Send ${name.split(' ')[0]} a message to keep it going.`,
        actorId: friend,
        route: `/messages/${chat.id}`,
      });
    }
    // Several at once become one reminder, so they never pile up on the screen.
    if (due.length === 1) {
      const { title, body, actorId, route } = due[0];
      actions.addLocalNotification({ kind: 'flame_warning', title, body, actorId, route });
    } else if (due.length) {
      const names = due.sort((a, b) => b.count - a.count).map(d => d.name);
      const shown = names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} others`] : names;
      actions.addLocalNotification({
        kind: 'flame_warning', title: `${due.length} flames are about to go out`,
        body: `Message ${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]} to keep them going.`, route: '/messages',
      });
    }
    if (changed) {
      const cutoff = now - 3 * DAY_MS;
      for (const [k, t] of Object.entries(warned)) if (t < cutoff) delete warned[k];
      try { localStorage.setItem(WARNED_KEY, JSON.stringify(warned)); } catch { /* ignore */ }
    }
  }, [streaks, offsets, now, me, warnPref, actions, state.friendIds, state.conversations]);

  return <FlamesContext.Provider value={value}>{children}</FlamesContext.Provider>;
}
