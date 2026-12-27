/**
 * Flame Rewards screens inside Friends → Flame Wallet:
 *   /friends/wallet                      wallet (FlameWallet.tsx) + earning rules + histories
 *   /friends/wallet/frames               Profile Frames
 *   /friends/wallet/companions/…         Legendary Companions: Sanctuary and Shop (CompanionUI.tsx)
 * Plus the profile frame shown on avatars.
 */
import { SOCIAL_ENABLED } from '../../../lib/features';
import { useState } from 'react';
import { Camera, Check, Crown, Film, Image as ImageIcon, Lock, PawPrint, Sparkles } from 'lucide-react';
import { Avatar, DemoBadge, Panel, Pill, Segmented } from '../../../components/ui';
import { useConfirm, useToast } from '../../../components/feedback';
import { cx } from '../../../lib/util';
import { useStore } from '../../../state/store';
import { useFlames } from '../FlamesProvider';
import { Modal } from '../../../components/Modal';
import { COMPANION_BY_ID, FRAME_COLLECTIONS, FRAMES, RARITY_BY_ID, type FrameCollectionId, type FrameDef, type Rarity } from './catalog';
import { CompanionArt } from './CompanionArt';
import { priceOf, rarityOf, unlockEarnedOf, unlockStreakOf } from './economy';
import { LazyFrameArt, LazyFramedAvatar, MemberFrame } from './AvatarFrame';
import { companionOf } from './logic';
import { useRewards } from './RewardsProvider';
import './rewards.css';

export type RewardsSection = 'wallet' | 'frames' | 'companions';

export function RewardsNav({ section }: { section: RewardsSection }) {
  const items: { id: RewardsSection; label: string; route: string; icon: JSX.Element }[] = [
    { id: 'wallet', label: 'Wallet', route: '/friends/wallet', icon: <Sparkles size={15} aria-hidden="true" /> },
    { id: 'frames', label: 'Profile Frames', route: '/friends/wallet/frames', icon: <Crown size={15} aria-hidden="true" /> },
    { id: 'companions', label: 'Legendary Companions', route: '/friends/wallet/companions', icon: <PawPrint size={15} aria-hidden="true" /> },
  ];
  return (
    <nav className="rw-nav" aria-label="Flame Points">
      {items.map(i => (
        <a key={i.id} href={`#${i.route}`} className={cx('rw-nav-item', section === i.id && 'active')} aria-current={section === i.id ? 'page' : undefined}>
          {i.icon}<span>{i.label}</span>
        </a>
      ))}
    </nav>
  );
}

const pts = (n: number) => `${n.toLocaleString()} pts`;

function useBuyErrors() {
  const toast = useToast();
  return (err: unknown) => toast(err instanceof Error ? err.message : 'That didn’t work. Please try again.', 'error');
}

// ─── Earning ──────────────────────────────────────────────────────────────────

export function EarnPanel() {
  const r = useRewards();
  const { eco, today } = r;
  const rows = [
    { icon: <Film size={16} aria-hidden="true" />, label: 'Send a video', pts: eco.earn.video },
    { icon: <ImageIcon size={16} aria-hidden="true" />, label: 'Send a photo from your device', pts: eco.earn.photo },
    { icon: <Camera size={16} aria-hidden="true" />, label: 'Send a photo taken with the Legends Hangout camera and a filter', pts: eco.earn.camera_filter },
  ];
  return (
    <Panel title="Earn Flame Points" subtitle="Points are added after your message is sent. Opening, previewing or failed uploads earn nothing.">
      <ul className="rw-earn">
        {rows.map(row => (
          <li key={row.label}><span className="rw-earn-icon">{row.icon}</span><span>{row.label}</span><b>+{row.pts}</b></li>
        ))}
      </ul>
      <div className="rw-today" aria-label="Today’s media earnings">
        <div><small>Today</small><b data-testid="earn-today-points">{today.points} / {eco.limits.dailyPoints} pts</b></div>
        <div className="rw-meter" role="progressbar" aria-label="Today’s media points" aria-valuemin={0} aria-valuemax={eco.limits.dailyPoints} aria-valuenow={today.points}>
          <span style={{ width: `${Math.min(100, (today.points / Math.max(1, eco.limits.dailyPoints)) * 100)}%` }} />
        </div>
        <small className="muted">{today.awards} of {eco.limits.dailyAwards} rewarded media today. Each photo or video earns once, even if you send it again.</small>
      </div>
    </Panel>
  );
}

/** Where points can be spent (shown on the wallet). */
export function SpendPanel() {
  const r = useRewards();
  const frames = FRAMES.filter(f => r.owned[`frame_${f.id}`]).length;
  const active = r.activeCompanionId ? COMPANION_BY_ID.get(r.activeCompanionId) : undefined;
  const activeC = active ? companionOf(r.owned[`companion_${active.id}`], r.eco) : null;
  const activeStage = activeC?.stage ?? 1;
  return (
    <div className="rw-spend">
      <a className="rw-spend-card" href="#/friends/wallet/frames">
        <LazyFrameArt frameId="legendary_crown" size={64} still />
        <span><b>Profile Frames</b><small>{frames} of {FRAMES.length} unlocked</small></span>
      </a>
      <a className="rw-spend-card" href="#/friends/wallet/companions">
        <CompanionArt species={active?.species ?? 'wolf'} stage={activeStage} size={64} still />
        <span><b>Legendary Companions</b><small>{active && activeC ? `${activeC.name} · ${active.stages[activeStage - 1].name}` : 'Adopt, name and raise a companion'}</small></span>
      </a>
    </div>
  );
}

// ─── Profile Frames ───────────────────────────────────────────────────────────

type FrameFilter = 'all' | 'owned' | 'available' | 'locked';
type CollectionFilter = 'all' | FrameCollectionId;

interface FrameStatus {
  frame: FrameDef;
  owned: boolean;
  equipped: boolean;
  rarity: Rarity;
  price: number;
  /** Why it can't be bought now (null = it can, or it's owned). */
  block: string | null;
  /** What still stands between the member and this frame, in words (null = nothing). */
  requirement: string | null;
}

function useFrameStatuses(): FrameStatus[] {
  const flames = useFlames();
  const r = useRewards();
  return FRAMES.map(f => {
    const owned = Boolean(r.owned[`frame_${f.id}`]);
    const price = priceOf(r.eco, 'frame', f.id);
    const block = owned ? null : r.blocker('frame', f.id);
    let requirement: string | null = null;
    if (!owned) {
      const streak = unlockStreakOf(r.eco, 'frame', f.id);
      const earned = unlockEarnedOf(r.eco, 'frame', f.id);
      if (f.awardedTo && price <= 0) requirement = `${f.awardedTo} Not sold in the shop.`;
      else if (block === 'not_for_sale') requirement = 'Not available yet.';
      else if (block === 'locked') requirement = `Earn ${pts(earned)} in total to unlock (you’ve earned ${pts(flames.wallet.earned)}).`;
      else if (block === 'streak_locked') requirement = `Reach a ${streak.toLocaleString()}-day Flame Streak with a friend (your best: ${r.bestStreak.toLocaleString()} ${r.bestStreak === 1 ? 'day' : 'days'}).`;
      else if (block === 'insufficient') requirement = `${pts(price - flames.wallet.balance)} more needed.`;
    }
    return { frame: f, owned, equipped: r.showcase.frameId === f.id, rarity: rarityOf(r.eco, f), price, block, requirement };
  });
}

function RarityBadge({ rarity }: { rarity: Rarity }) {
  return <span className={cx('rw-rarity', `rw-rarity-${rarity}`)}>{RARITY_BY_ID.get(rarity)?.name ?? rarity}</span>;
}

/** Shared by the grid and the preview: unlock (with confirmation) and equip / remove. */
function useFrameActions() {
  const r = useRewards();
  const confirm = useConfirm();
  const toast = useToast();
  const onError = useBuyErrors();
  const flames = useFlames();
  const [busy, setBusy] = useState('');
  const unlock = async (f: FrameDef, price: number) => {
    const after = flames.wallet.balance - price;
    const ok = await confirm({
      title: `Unlock ${f.name}?`,
      body: `${pts(price)} will be taken from your Flame Wallet (${pts(after)} left). You’ll keep this frame for good and can equip it any time.`,
      confirmLabel: `Unlock for ${pts(price)}`,
    });
    if (!ok) return false;
    setBusy(f.id);
    try {
      await r.buy('frame', f.id);
      toast(`${f.name} unlocked.`, 'success');
      return true;
    } catch (err) { onError(err); return false; } finally { setBusy(''); }
  };
  const equip = async (id: string | null) => {
    setBusy(id ?? 'none');
    try {
      await r.setShowcase({ frameId: id, companionId: r.showcase.companionId, form: r.showcase.form });
      toast(id ? 'Frame equipped on your profile.' : 'Frame removed from your profile.', 'success');
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  return { busy, unlock, equip };
}

function FrameAction({ st, actions, size = 'sm' }: { st: FrameStatus; actions: ReturnType<typeof useFrameActions>; size?: 'sm' | 'md' }) {
  const { frame: f, owned, equipped, price, block } = st;
  const btn = size === 'sm' ? 'btn-sm' : '';
  const busy = actions.busy !== '';
  if (owned) {
    return equipped
      ? <button type="button" className={cx('btn btn-ghost', btn)} disabled={busy} onClick={() => actions.equip(null)} data-testid={`frame-unequip-${f.id}`}>Unequip</button>
      : <button type="button" className={cx('btn btn-primary', btn)} disabled={busy} onClick={() => actions.equip(f.id)} data-testid={`frame-equip-${f.id}`}>Equip</button>;
  }
  if (price <= 0) return <span className="muted small">{f.awardedTo ? 'Awarded only' : 'Not available yet'}</span>;
  const locked = block === 'locked' || block === 'streak_locked';
  return (
    <button type="button" className={cx('btn btn-primary', btn)} disabled={Boolean(block) || busy} onClick={() => actions.unlock(f, price)} data-testid={`frame-unlock-${f.id}`}>
      {locked ? <><Lock size={13} aria-hidden="true" /> Locked</> : `Unlock · ${pts(price)}`}
    </button>
  );
}

function FramePreview({ st, onClose, actions }: { st: FrameStatus | null; onClose: () => void; actions: ReturnType<typeof useFrameActions> }) {
  const { state } = useStore();
  const flames = useFlames();
  const collection = st ? FRAME_COLLECTIONS.find(c => c.id === st.frame.collection) : undefined;
  return (
    <Modal open={Boolean(st)} onClose={onClose} title={st?.frame.name ?? ''} subtitle={collection?.name} size="md" className="rw-frame-modal"
      footer={st && <>
        <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
        <FrameAction st={st} actions={actions} size="md" />
      </>}>
      {st && (
        <div className={cx('rw-preview', `rw-preview-${st.rarity}`)} data-testid="frame-preview">
          <div className="rw-preview-stage">
            <LazyFramedAvatar frameId={st.frame.id}><Avatar user={state.me} size="xl" /></LazyFramedAvatar>
          </div>
          <div className="rw-preview-info">
            <div className="chip-row">
              <RarityBadge rarity={st.rarity} />
              {st.frame.animated && <Pill tone="blue">Animated</Pill>}
              {st.owned && <Pill tone="green"><Check size={12} aria-hidden="true" /> Owned</Pill>}
              {st.equipped && <Pill tone="green">Equipped</Pill>}
            </div>
            <p>{st.frame.description}</p>
            {st.frame.effect && <p className="muted small">Effect: {st.frame.effect}{st.frame.animated ? ' (shown still when reduced motion is on)' : ''}</p>}
            {!st.owned && st.price > 0 && (
              <p className="rw-preview-price"><Sparkles size={14} aria-hidden="true" /> <b>{pts(st.price)}</b> <span className="muted small">· You have {pts(flames.wallet.balance)}</span></p>
            )}
            {st.requirement && <p className="rw-req" data-testid="frame-requirement"><Lock size={13} aria-hidden="true" /> {st.requirement}</p>}
            {st.owned && <p className="muted small">This frame is yours to keep. Switch frames any time.</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}

export function FramesTab() {
  const { state } = useStore();
  const flames = useFlames();
  const r = useRewards();
  const statuses = useFrameStatuses();
  const actions = useFrameActions();
  const [collection, setCollection] = useState<CollectionFilter>('all');
  const [filter, setFilter] = useState<FrameFilter>('all');
  const [previewId, setPreviewId] = useState<string | null>(null);
  const equipped = statuses.find(s => s.equipped);
  const ownedCount = statuses.filter(s => s.owned).length;

  const shown = statuses.filter(s =>
    (collection === 'all' || s.frame.collection === collection)
    && (filter === 'all' || (filter === 'owned' ? s.owned : filter === 'available' ? !s.owned && !s.block : !s.owned && Boolean(s.block))));
  const groups = (collection === 'all' ? FRAME_COLLECTIONS : FRAME_COLLECTIONS.filter(c => c.id === collection))
    .map(c => ({ c, items: shown.filter(s => s.frame.collection === c.id) }))
    .filter(g => g.items.length > 0);
  const preview = previewId ? statuses.find(s => s.frame.id === previewId) ?? null : null;

  return (
    <div className="rw-root">
      <Panel title={<><Crown size={16} aria-hidden="true" /> Profile Frames {r.mode === 'demo' && <DemoBadge />}</>}
        subtitle={`Spend Flame Points on frames for your profile photo. You have ${pts(flames.wallet.balance)} · ${ownedCount} of ${FRAMES.length} frames owned.`}>
        <div className="rw-equipped" data-testid="frame-equipped">
          <LazyFramedAvatar frameId={equipped?.frame.id}><Avatar user={state.me} size="lg" /></LazyFramedAvatar>
          <span className="rw-equipped-text"><small>On your profile</small><b>{equipped ? equipped.frame.name : 'No frame'}</b></span>
          {equipped && <button type="button" className="btn btn-ghost btn-sm" disabled={actions.busy !== ''} onClick={() => actions.equip(null)}>Unequip</button>}
        </div>

        <div className="rw-coll-bar" role="group" aria-label="Collections">
          {([{ id: 'all', name: 'All collections' }, ...FRAME_COLLECTIONS.map(c => ({ id: c.id, name: c.name.replace(/ Collection$/, '') }))] as { id: CollectionFilter; name: string }[]).map(c => (
            <button key={c.id} type="button" className={cx('rw-coll-chip', collection === c.id && 'active')} aria-pressed={collection === c.id} onClick={() => setCollection(c.id)} data-testid={`frame-coll-${c.id}`}>
              {c.name}
            </button>
          ))}
        </div>
        <Segmented<FrameFilter> label="Show" size="sm" value={filter} onChange={setFilter}
          options={[{ value: 'all', label: 'All' }, { value: 'owned', label: 'Owned' }, { value: 'available', label: 'Can unlock' }, { value: 'locked', label: 'Locked' }]} />

        {groups.length === 0 && <p className="muted rw-empty">No frames here yet.</p>}
        {groups.map(({ c, items }) => (
          <section key={c.id} className="rw-coll" aria-labelledby={`coll-${c.id}`}>
            <header><h3 id={`coll-${c.id}`}>{c.name}</h3><small className="muted">{c.description}</small></header>
            <ul className="rw-grid" aria-label={c.name}>
              {items.map(st => {
                const f = st.frame;
                return (
                  <li key={f.id} className={cx('rw-card', 'rw-frame-card', `rw-r-${st.rarity}`, st.owned && 'owned', st.equipped && 'equipped')} data-testid={`frame-${f.id}`}>
                    <button type="button" className="rw-frame-preview" onClick={() => setPreviewId(f.id)} aria-label={`Preview ${f.name}`}>
                      <LazyFramedAvatar frameId={f.id} still><Avatar user={state.me} size="xl" /></LazyFramedAvatar>
                    </button>
                    <div className="rw-card-body">
                      <b>{f.name}</b>
                      <div className="chip-row">
                        <RarityBadge rarity={st.rarity} />
                        {f.animated && <Pill tone="blue">Animated</Pill>}
                        {st.equipped ? <Pill tone="green"><Check size={12} aria-hidden="true" /> Equipped</Pill> : st.owned && <Pill tone="green">Owned</Pill>}
                      </div>
                    </div>
                    {!st.owned && st.price > 0 && <span className="rw-price"><Sparkles size={13} aria-hidden="true" /> {pts(st.price)}</span>}
                    <div className="rw-card-foot">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewId(f.id)}>Preview</button>
                      <FrameAction st={st} actions={actions} />
                    </div>
                    {st.requirement && <small className="rw-req">{st.requirement}</small>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        <p className="rw-fine">Prices and unlock requirements are set by Legends Hangout and may change. Frames you unlock are yours to keep.</p>
      </Panel>
      <FramePreview st={preview} onClose={() => setPreviewId(null)} actions={actions} />
    </div>
  );
}

export { CompanionChip, CompanionShowcase, CompanionsTab } from './CompanionUI';

// ─── Profile frame ────────────────────────────────────────────────────────────

/** Wraps a profile's large avatar with the member's equipped frame (if any). */
export function ProfileFrame({ uid, children }: { uid: string; children: React.ReactNode }) {
  if (!SOCIAL_ENABLED) return <>{children}</>;
  return <MemberFrame uid={uid} size="xl">{children}</MemberFrame>;
}

