/**
 * Flame Rewards state: the economy, owned frames and companions, food pantry, care history,
 * my profile showcase and today's media earnings, plus the actions that change them.
 *
 * Live mode writes Firestore through liveRewards.ts (the security rules decide).
 * Demo mode runs the same rules locally (logic.ts) on the shared demo Flame Wallet.
 */
import { SOCIAL_ENABLED } from '../../../lib/features';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Firestore } from 'firebase/firestore';
import { useStore } from '../../../state/store';
import { useToast } from '../../../components/feedback';
import { dayNumber } from '../core';
import { onMediaSent } from '../events';
import { useFlames } from '../FlamesProvider';
import { DEFAULT_ECONOMY, unlockStreakOf, type CareKind, type EarnCategory, type Economy } from './economy';
import { cameraCaptureFor, fingerprint, onCameraCapture } from './media';
import {
  careBlocker, careFor, categoryFor, earnMedia, emptyRewards, evolve as evolveLocal, feed as feedLocal, giveAccessory, nameProblem, nonce, normalizeName,
  ownedCompanions, purchase, purchaseBlocker, REASON_TEXT, rename as renameLocal, renameBlocker, setShowcase as setShowcaseLocal, showcaseBlocker, EMPTY_SHOWCASE,
  type CareEntry, type OwnedItem, type RewardsState, type Showcase,
} from './logic';
import { COMPANION_BY_ID, FOOD_BY_ID } from './catalog';
import { AvatarFrameProvider } from '../../../lib/avatarFrame';
import { renderMemberFrame } from './AvatarFrame';

type LiveRewards = typeof import('./liveRewards');

const CATEGORY_LABEL: Record<EarnCategory, string> = { video: 'Video sent', photo: 'Photo sent', camera_filter: 'Filtered camera photo sent' };

export interface RewardsValue {
  mode: 'live' | 'demo';
  ready: boolean;
  eco: Economy;
  owned: Record<string, OwnedItem>;
  pantry: Record<string, number>;
  /** Care history (feeding, watering, play, petting, evolution, renames), newest first. */
  care: CareEntry[];
  showcase: Showcase;
  /** The companion shown in the Sanctuary: the one on my profile, else the first adopted. */
  activeCompanionId: string | null;
  today: { awards: number; points: number };
  /** My best Flame Streak with any friend, in days (unlocks streak-locked frames). */
  bestStreak: number;
  /** Why buying is blocked right now (null = can buy), using what the app knows. */
  blocker(type: 'frame' | 'companion' | 'food', itemId: string, qty?: number): string | null;
  /** Unlocks a frame, or adopts a companion with the name its owner chose. */
  buy(type: 'frame' | 'companion', itemId: string, name?: string): Promise<void>;
  buyFood(foodId: string, qty: number): Promise<void>;
  feed(companionId: string, foodId: string): Promise<void>;
  /** Why water / play / pet can't be done now (null = it can). */
  careBlocker(companionId: string, kind: CareKind): string | null;
  /** Water, play or pet. */
  careFor(companionId: string, kind: CareKind): Promise<void>;
  /** Evolves into the next stage; returns the new stage. */
  evolve(companionId: string): Promise<number>;
  setAccessory(companionId: string, accessory: string | null): Promise<void>;
  /** Renames a companion (free); returns the saved name. */
  rename(companionId: string, name: string): Promise<string>;
  setShowcase(s: Pick<Showcase, 'frameId' | 'companionId' | 'form'>): Promise<void>;
  /** Another member's public showcase (live: subscribes while used). */
  watchShowcase(uid: string, cb: (s: Showcase | null) => void): () => void;
}

const RewardsContext = createContext<RewardsValue | null>(null);

export function useRewards(): RewardsValue {
  const v = useContext(RewardsContext);
  if (!v) throw new Error('useRewards must be used inside <RewardsProvider>.');
  return v;
}

export function useRewardsOptional(): RewardsValue | null {
  return useContext(RewardsContext);
}

/** A member's displayed frame and companion (me included). */
export function useShowcase(uid: string | undefined): Showcase | null {
  const r = useRewardsOptional();
  const { state } = useStore();
  const isMe = uid === state.me.uid;
  const watch = r?.watchShowcase;
  const [other, setOther] = useState<{ uid?: string; s: Showcase | null }>({ s: null });
  useEffect(() => {
    if (!watch || !uid || isMe) return;
    return watch(uid, s => setOther({ uid, s }));
  }, [watch, uid, isMe]);
  if (!r || !uid) return null;
  return isMe ? r.showcase : other.uid === uid ? other.s : null;
}

type Unsub = () => void;
interface ShowcaseEntry { value: Showcase | null; loaded: boolean; subs: Set<(s: Showcase | null) => void>; unsub?: Unsub; timer?: ReturnType<typeof setTimeout> }

/**
 * Other members' showcases, shared by every avatar on screen: one subscription per member,
 * kept for a short while after the last avatar goes so scrolling back costs nothing.
 */
function showcaseStore(source: ((uid: string, cb: (s: Showcase | null) => void) => Unsub) | null) {
  const entries = new Map<string, ShowcaseEntry>();
  return {
    watch(uid: string, cb: (s: Showcase | null) => void): Unsub {
      let e = entries.get(uid);
      if (!e) { e = { value: null, loaded: false, subs: new Set() }; entries.set(uid, e); }
      const entry = e;
      if (entry.timer) { clearTimeout(entry.timer); entry.timer = undefined; }
      entry.subs.add(cb);
      if (!entry.unsub && source) {
        entry.unsub = source(uid, v => { entry.value = v; entry.loaded = true; entry.subs.forEach(f => f(v)); });
      } else if (entry.loaded) cb(entry.value);
      return () => {
        entry.subs.delete(cb);
        if (entry.subs.size) return;
        entry.timer = setTimeout(() => {
          if (entry.subs.size) return;
          entry.unsub?.();
          entries.delete(uid);
        }, 30_000);
      };
    },
    dispose() {
      entries.forEach(e => { if (e.timer) clearTimeout(e.timer); e.unsub?.(); });
      entries.clear();
    },
  };
}

/** Demo friends' showcases (labelled demo data, like the rest of demo mode). */
const DAY = 86_400_000;
/** Demo mode only: the sample members' profile companions. */
const DEMO_SHOWCASES: Record<string, Showcase> = {
  alex: { frameId: 'nexus_storm', companionId: 'midnight_dragon', form: 4, accessory: 'legend_crown', stats: { name: 'Reaper', stage: 4, adoptedAt: Date.now() - 64 * DAY, xp: 1720, careDays: 41, feeds: 58, waters: 47 } },
  maya: { frameId: 'neon_phoenix', companionId: 'electric_phoenix', form: 3, accessory: 'star_pendant', stats: { name: 'Blaze', stage: 3, adoptedAt: Date.now() - 23 * DAY, xp: 690, careDays: 14, feeds: 26, waters: 21 } },
  jordan: { frameId: 'shadow_wolf', companionId: 'blue_flame_wolf', form: 2, accessory: 'storm_scarf', stats: { name: 'Shadow', stage: 2, adoptedAt: Date.now() - 9 * DAY, xp: 210, careDays: 6, feeds: 9, waters: 8 } },
  riley: { frameId: 'blue_flame', companionId: null, form: null, accessory: null, stats: null },
};

export class RewardRefused extends Error {
  constructor(public reason: string) { super(REASON_TEXT[reason] ?? 'That didn’t work. Please try again.'); }
}

const reasonOf = (err: unknown): string => {
  const e = err as { reason?: string; code?: string };
  if (e?.reason) return e.reason;
  if (e?.code === 'permission-denied') return 'denied';
  return 'error';
};

export function RewardsProvider({ children }: { children: ReactNode }) {
  const { state, mode } = useStore();
  const flames = useFlames();
  const toast = useToast();
  const me = state.me.uid;
  const [eco, setEco] = useState<Economy>(DEFAULT_ECONOMY);
  const [owned, setOwned] = useState<Record<string, OwnedItem>>({});
  const [pantry, setPantry] = useState<Record<string, number>>({});
  const [care, setCare] = useState<CareEntry[]>([]);
  const [showcase, setShowcaseState] = useState<Showcase>(EMPTY_SHOWCASE);
  const [today, setToday] = useState({ awards: 0, points: 0 });
  const [ready, setReady] = useState(mode === 'demo');
  const live = useRef<{ db: Firestore; lr: LiveRewards } | null>(null);
  const captureWrites = useRef(new Map<string, Promise<boolean>>());
  const demo = useRef<RewardsState>(emptyRewards(flames.wallet));
  const flamesRef = useRef(flames);
  flamesRef.current = flames;
  const ecoRef = useRef(eco);
  ecoRef.current = eco;

  const myOffset = flames.offsets[me] ?? 0;
  const dayKey = dayNumber(flames.now, myOffset);

  // Other members' showcases (frames on avatars), shared across the app.
  const showcases = useMemo(() => showcaseStore(
    mode === 'demo' ? (uid, cb) => { cb(DEMO_SHOWCASES[uid] ?? null); return () => {}; }
      : ready && live.current ? (uid, cb) => live.current!.lr.subscribeShowcase(live.current!.db, uid, cb)
        : null,
  ), [mode, ready]);
  useEffect(() => () => showcases.dispose(), [showcases]);

  // ── Live subscriptions ──────────────────────────────────────────────────────
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    const unsubs: (() => void)[] = [];
    Promise.all([import('../../../services/firebase'), import('./liveRewards')]).then(([{ db }, lr]) => {
      if (disposed) return;
      live.current = { db, lr };
      lr.getEconomy(db).then(e => { if (!disposed) setEco(e); });
      unsubs.push(lr.subscribeOwned(db, me, o => { setOwned(o); setReady(true); }, () => setReady(true)));
      unsubs.push(lr.subscribePantry(db, me, setPantry));
      unsubs.push(lr.subscribeCare(db, me, setCare));
      unsubs.push(lr.subscribeShowcase(db, me, s => setShowcaseState(s ?? EMPTY_SHOWCASE)));
    }).catch(() => setReady(true));
    return () => { disposed = true; unsubs.forEach(u => u()); };
  }, [mode, me]);

  useEffect(() => {
    if (mode !== 'live' || !ready || !live.current) return;
    return live.current.lr.subscribeEarnDay(live.current.db, me, dayKey, setToday);
  }, [mode, me, dayKey, ready]);

  // ── Demo: keep the local engine's wallet in step with the shared demo wallet ──
  const syncDemo = useCallback(() => {
    const f = flamesRef.current;
    demo.current = { ...demo.current, wallet: f.wallet, applied: new Set(f.txs.map(t => t.id)), txs: f.txs };
    return demo.current;
  }, []);

  const commitDemo = useCallback((next: RewardsState, before: RewardsState) => {
    const added = next.txs.filter(t => !before.applied.has(t.id));
    added.reverse().forEach(t => flamesRef.current.applyLocalTx(t));
    demo.current = next;
    setOwned(next.owned);
    setPantry(next.pantry);
    setCare(next.care);
    setShowcaseState(next.showcase);
    setToday(next.earnDays[dayNumber(Date.now(), flamesRef.current.offsets[me] ?? 0)] ?? { awards: 0, points: 0 });
  }, [me]);

  // ── In-app camera captures (live: recorded so the server can verify the 20-point reward) ──
  useEffect(() => onCameraCapture(c => {
    if (mode !== 'live' || !live.current) return;
    const { db, lr } = live.current;
    captureWrites.current.set(c.hash, lr.recordCapture(db, me, c.hash, c.filterId).then(() => true, () => false));
  }), [mode, me]);

  // ── Earning for sent media ──────────────────────────────────────────────────
  const notify = useCallback((r: { status: 'awarded'; amount: number } | { status: 'skipped'; reason: string }, category: EarnCategory) => {
    if (!SOCIAL_ENABLED) return;
    if (r.status === 'awarded') toast(`+${r.amount} Flame Points · ${CATEGORY_LABEL[category]}`, 'success');
    else if (r.reason === 'duplicate_media' || r.reason === 'daily_limit') toast(REASON_TEXT[r.reason], 'info');
  }, [toast]);

  useEffect(() => onMediaSent(async e => {
    if (e.from !== me) return;
    let hash: string;
    try { hash = await fingerprint(e.file); } catch { return; }
    const capture = e.kind === 'image' ? cameraCaptureFor(hash) : undefined;

    if (e.source === 'live') {
      if (!live.current) return;
      const { db, lr } = live.current;
      // The camera reward needs the capture recorded on the server first; otherwise it counts as a photo.
      let isCamera = false;
      if (capture) isCamera = (await captureWrites.current.get(hash)) ?? (await lr.hasCapture(db, me, hash));
      const category = categoryFor(e.kind, isCamera);
      if (!category) return;
      try {
        const offset = flamesRef.current.offsets[me] ?? 0;
        notify(await lr.awardMedia(db, me, ecoRef.current, { convId: e.conversationId, messageId: e.messageId, category, mediaHash: hash, offset }), category);
      } catch { /* refused by the server (e.g. rules not published): no points */ }
      return;
    }

    const category = categoryFor(e.kind, Boolean(capture));
    if (!category) return;
    const before = syncDemo();
    const res = earnMedia(before, ecoRef.current, {
      convId: e.conversationId, messageId: e.messageId, category, mediaHash: hash,
      day: dayNumber(Date.now(), flamesRef.current.offsets[me] ?? 0), at: Date.now(),
    });
    if (res.ok) {
      commitDemo(res.state, before);
      notify({ status: 'awarded', amount: ecoRef.current.earn[category] }, category);
    } else notify({ status: 'skipped', reason: res.reason }, category);
  }), [me, notify, syncDemo, commitDemo]);

  // ── Value ───────────────────────────────────────────────────────────────────
  const value = useMemo<RewardsValue>(() => {
    const view = (): RewardsState => ({ ...emptyRewards(flames.wallet, flames.txs), owned, pantry, care, showcase });
    const runDemo = <T,>(fn: (st: RewardsState) => { ok: true; state: RewardsState & T } | { ok: false; reason: string }) => {
      const before = syncDemo();
      const res = fn(before);
      if (!res.ok) throw new RewardRefused(res.reason);
      commitDemo(res.state, before);
      return res.state;
    };
    const liveCall = async <T,>(fn: (l: { db: Firestore; lr: LiveRewards }) => Promise<T>): Promise<T> => {
      if (!live.current) throw new RewardRefused('error');
      try { return await fn(live.current); } catch (err) { throw new RewardRefused(reasonOf(err)); }
    };
    // My Flame Streak with the best run: its id is the proof for streak-locked frames.
    const proofStreak = flames.streaks.filter(x => x.participantIds.includes(me)).sort((a, b) => b.best - a.best)[0];
    const bestStreak = proofStreak?.best ?? 0;
    const companions = ownedCompanions(owned);
    const activeCompanionId = showcase.companionId && owned[`companion_${showcase.companionId}`] ? showcase.companionId : companions[0]?.itemId ?? null;
    return {
      mode, ready, eco, owned, pantry, care, showcase, today, activeCompanionId, bestStreak,
      blocker: (type, itemId, qty) => purchaseBlocker(view(), eco, { type, itemId, qty, bestStreak, at: Date.now() }),
      async buy(type, itemId, rawName) {
        const name = type === 'companion' ? normalizeName(rawName ?? '') : undefined;
        const blocked = purchaseBlocker(view(), eco, { type, itemId, bestStreak, at: Date.now() }) ?? (name !== undefined ? nameProblem(name) : null);
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => purchase(st, eco, { type, itemId, name, bestStreak, at: Date.now() })); return; }
        const proof = unlockStreakOf(eco, type, itemId) > 0 ? proofStreak?.id : undefined;
        await liveCall(({ db, lr }) => lr.buyItem(db, me, eco, type, itemId, name, proof));
      },
      async buyFood(foodId, qty) {
        const blocked = purchaseBlocker(view(), eco, { type: 'food', itemId: foodId, qty, at: Date.now() });
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => purchase(st, eco, { type: 'food', itemId: foodId, qty, nonce: nonce(), at: Date.now() })); return; }
        await liveCall(({ db, lr }) => lr.buyFood(db, me, eco, foodId, qty));
      },
      async feed(companionId, foodId) {
        if (!COMPANION_BY_ID.has(companionId) || !FOOD_BY_ID.has(foodId)) throw new RewardRefused('unknown_food');
        if ((pantry[foodId] ?? 0) < 1) throw new RewardRefused('no_food');
        if (mode === 'demo') { runDemo(st => feedLocal(st, eco, { companionId, foodId, feedId: `feed_${nonce()}`, at: Date.now() })); return; }
        await liveCall(({ db, lr }) => lr.feedCompanion(db, me, eco, companionId, foodId));
      },
      careBlocker: (companionId, kind) => careBlocker(view(), eco, { companionId, kind, at: Date.now() }),
      async careFor(companionId, kind) {
        const blocked = careBlocker(view(), eco, { companionId, kind, at: Date.now() });
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => careFor(st, eco, { companionId, kind, careId: `care_${nonce()}`, at: Date.now() })); return; }
        await liveCall(({ db, lr }) => lr.careForCompanion(db, me, eco, companionId, kind));
      },
      async evolve(companionId) {
        if (mode === 'demo') return runDemo(st => evolveLocal(st, eco, { companionId, careId: `care_${nonce()}`, at: Date.now() })).stage;
        return liveCall(({ db, lr }) => lr.evolveCompanion(db, me, eco, companionId));
      },
      async setAccessory(companionId, accessory) {
        if (mode === 'demo') { runDemo(st => giveAccessory(st, eco, companionId, accessory)); return; }
        await liveCall(({ db, lr }) => lr.setCompanionAccessory(db, me, eco, companionId, accessory));
      },
      async rename(companionId, rawName) {
        const name = normalizeName(rawName);
        const blocked = renameBlocker(view(), eco, companionId, name);
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => renameLocal(st, eco, { companionId, name, careId: `care_${nonce()}`, at: Date.now() })); return name; }
        return liveCall(({ db, lr }) => lr.renameCompanion(db, me, eco, companionId, name));
      },
      async setShowcase(s) {
        const blocked = showcaseBlocker(view(), eco, s);
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => setShowcaseLocal(st, eco, s)); return; }
        await liveCall(({ db, lr }) => lr.saveShowcase(db, me, s));
      },
      watchShowcase: showcases.watch,
    };
  }, [mode, ready, eco, owned, pantry, care, showcase, today, flames.wallet, flames.txs, me, syncDemo, commitDemo, showcases]);

  return (
    <RewardsContext.Provider value={value}>
      <AvatarFrameProvider value={renderMemberFrame}>{children}</AvatarFrameProvider>
    </RewardsContext.Provider>
  );
}

