/**
 * Flame Rewards state: the economy, owned frames and companions, food pantry, feeding history,
 * my profile showcase and today's media earnings, plus the actions that change them.
 *
 * Live mode writes Firestore through liveRewards.ts (the security rules decide).
 * Demo mode runs the same rules locally (logic.ts) on the shared demo Flame Wallet.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Firestore } from 'firebase/firestore';
import { useStore } from '../../../state/store';
import { useToast } from '../../../components/feedback';
import { dayNumber } from '../core';
import { onMediaSent } from '../events';
import { useFlames } from '../FlamesProvider';
import { DEFAULT_ECONOMY, type EarnCategory, type Economy } from './economy';
import { cameraCaptureFor, fingerprint, onCameraCapture } from './media';
import {
  categoryFor, earnMedia, emptyRewards, feed as feedLocal, levelInfo, nonce, purchase, purchaseBlocker, REASON_TEXT, setShowcase as setShowcaseLocal,
  showcaseBlocker, EMPTY_SHOWCASE, type Feeding, type OwnedItem, type RewardsState, type Showcase,
} from './logic';
import { COMPANION_BY_ID, FOOD_BY_ID } from './catalog';

type LiveRewards = typeof import('./liveRewards');

const CATEGORY_LABEL: Record<EarnCategory, string> = { video: 'Video sent', photo: 'Photo sent', camera_filter: 'Filtered camera photo sent' };

export interface RewardsValue {
  mode: 'live' | 'demo';
  ready: boolean;
  eco: Economy;
  owned: Record<string, OwnedItem>;
  pantry: Record<string, number>;
  feedings: Feeding[];
  showcase: Showcase;
  today: { awards: number; points: number };
  /** Why buying is blocked right now (null = can buy), using what the app knows. */
  blocker(type: 'frame' | 'companion' | 'food', itemId: string, qty?: number): string | null;
  buy(type: 'frame' | 'companion', itemId: string): Promise<void>;
  buyFood(foodId: string, qty: number): Promise<void>;
  /** Feeds one food; returns the new level when the companion levelled up. */
  feed(companionId: string, foodId: string): Promise<{ levelUp: number | null }>;
  setShowcase(s: Pick<Showcase, 'frameId' | 'companionId' | 'appearance'>): Promise<void>;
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
  const [other, setOther] = useState<Showcase | null>(null);
  const isMe = uid === state.me.uid;
  useEffect(() => {
    if (!r || !uid || isMe) return;
    return r.watchShowcase(uid, setOther);
  }, [r, uid, isMe]);
  if (!r || !uid) return null;
  return isMe ? r.showcase : other;
}

/** Demo friends' showcases (labelled demo data, like the rest of demo mode). */
const DEMO_SHOWCASES: Record<string, Showcase> = {
  alex: { frameId: 'nexus_storm', companionId: 'midnight_dragon', appearance: 'legendary', xp: 3400, feeds: 140 },
  maya: { frameId: 'neon_phoenix', companionId: 'electric_phoenix', appearance: 'frost', xp: 420, feeds: 31 },
  jordan: { frameId: 'shadow_wolf', companionId: 'blue_flame_wolf', appearance: 'ember', xp: 160, feeds: 12 },
  riley: { frameId: 'blue_flame', companionId: null, appearance: null, xp: 0, feeds: 0 },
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
  const [feedings, setFeedings] = useState<Feeding[]>([]);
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
      unsubs.push(lr.subscribeFeedings(db, me, setFeedings));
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
    setFeedings(next.feedings);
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
    const view = (): RewardsState => ({ ...emptyRewards(flames.wallet, flames.txs), owned, pantry, feedings, showcase });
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
    return {
      mode, ready, eco, owned, pantry, feedings, showcase, today,
      blocker: (type, itemId, qty) => purchaseBlocker(view(), eco, { type, itemId, qty, at: Date.now() }),
      async buy(type, itemId) {
        const blocked = purchaseBlocker(view(), eco, { type, itemId, at: Date.now() });
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => purchase(st, eco, { type, itemId, at: Date.now() })); return; }
        await liveCall(({ db, lr }) => lr.buyItem(db, me, eco, type, itemId));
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
        const before = owned[`companion_${companionId}`]?.xp ?? 0;
        let after: number;
        if (mode === 'demo') {
          const st = runDemo(s => feedLocal(s, eco, { companionId, foodId, feedId: `feed_${nonce()}`, at: Date.now() }));
          after = st.owned[`companion_${companionId}`]?.xp ?? before;
        } else {
          after = (await liveCall(({ db, lr }) => lr.feedCompanion(db, me, eco, companionId, foodId))).after;
        }
        const was = levelInfo(eco, before).level, now = levelInfo(eco, after).level;
        return { levelUp: now > was ? now : null };
      },
      async setShowcase(s) {
        const blocked = showcaseBlocker(view(), eco, s);
        if (blocked) throw new RewardRefused(blocked);
        if (mode === 'demo') { runDemo(st => setShowcaseLocal(st, eco, s)); return; }
        await liveCall(({ db, lr }) => lr.saveShowcase(db, me, s));
      },
      watchShowcase(uid, cb) {
        if (mode === 'demo') { cb(DEMO_SHOWCASES[uid] ?? null); return () => {}; }
        if (!live.current) { cb(null); return () => {}; }
        return live.current.lr.subscribeShowcase(live.current.db, uid, cb);
      },
    };
  }, [mode, ready, eco, owned, pantry, feedings, showcase, today, flames.wallet, flames.txs, me, syncDemo, commitDemo]);

  return <RewardsContext.Provider value={value}>{children}</RewardsContext.Provider>;
}

