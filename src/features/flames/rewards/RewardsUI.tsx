/**
 * Flame Rewards screens inside Friends → Flame Wallet:
 *   /friends/wallet                      wallet (FlameWallet.tsx) + earning rules + histories
 *   /friends/wallet/frames               Profile Frames
 *   /friends/wallet/companions/…         Legendary Companions: Sanctuary and Shop (CompanionUI.tsx)
 * Plus the profile frame shown on avatars.
 */
import { useState } from 'react';
import { Camera, Check, Crown, Film, Image as ImageIcon, Lock, PawPrint, Sparkles } from 'lucide-react';
import { Avatar, DemoBadge, Panel, Pill } from '../../../components/ui';
import { useConfirm, useToast } from '../../../components/feedback';
import { cx } from '../../../lib/util';
import { useStore } from '../../../state/store';
import { useFlames } from '../FlamesProvider';
import { COMPANION_BY_ID, FRAMES } from './catalog';
import { CompanionArt } from './CompanionArt';
import { priceOf, unlockEarnedOf } from './economy';
import { FrameArt, FramedAvatar } from './FrameArt';
import { companionOf, type Showcase } from './logic';
import { useRewards, useShowcase } from './RewardsProvider';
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
        <FrameArt style="legendary_crown" size={64} />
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

export function FramesTab() {
  const { state } = useStore();
  const flames = useFlames();
  const r = useRewards();
  const confirm = useConfirm();
  const toast = useToast();
  const onError = useBuyErrors();
  const [busy, setBusy] = useState('');
  const equipped = r.showcase.frameId;

  const unlock = async (id: string, name: string, price: number) => {
    const ok = await confirm({ title: `Unlock ${name}?`, body: `${pts(price)} will be taken from your Flame Wallet. You’ll keep this frame and can equip it any time.`, confirmLabel: `Unlock for ${pts(price)}` });
    if (!ok) return;
    setBusy(id);
    try {
      await r.buy('frame', id);
      toast(`${name} unlocked.`, 'success');
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const equip = async (id: string | null) => {
    setBusy(id ?? 'none');
    try {
      await r.setShowcase({ frameId: id, companionId: r.showcase.companionId, form: r.showcase.form });
      toast(id ? 'Frame equipped on your profile.' : 'Frame removed from your profile.', 'success');
    } catch (err) { onError(err); } finally { setBusy(''); }
  };

  return (
    <div className="rw-root">
      <Panel title={<><Crown size={16} aria-hidden="true" /> Profile Frames {r.mode === 'demo' && <DemoBadge />}</>} subtitle={`Spend Flame Points to unlock frames for your profile photo. You have ${pts(flames.wallet.balance)}.`}
        action={equipped ? <button type="button" className="btn btn-ghost btn-sm" disabled={busy !== ''} onClick={() => equip(null)}>Remove frame</button> : undefined}>
        <ul className="rw-grid" aria-label="Profile frames">
          {FRAMES.map(f => {
            const owned = Boolean(r.owned[`frame_${f.id}`]);
            const price = priceOf(r.eco, 'frame', f.id);
            const need = unlockEarnedOf(r.eco, 'frame', f.id);
            const block = owned ? null : r.blocker('frame', f.id);
            const isOn = equipped === f.id;
            return (
              <li key={f.id} className={cx('rw-card', owned && 'owned', isOn && 'equipped')} data-testid={`frame-${f.id}`}>
                <div className="rw-frame-preview">
                  <FramedAvatar frameId={f.id}><Avatar user={state.me} size="xl" /></FramedAvatar>
                </div>
                <div className="rw-card-body">
                  <b>{f.name}</b>
                  <small>{f.description}</small>
                  <div className="chip-row">
                    {f.animated && <Pill tone="blue">Animated</Pill>}
                    {f.exclusive && <Pill tone="green">Exclusive</Pill>}
                    {isOn && <Pill tone="green"><Check size={12} aria-hidden="true" /> Equipped</Pill>}
                  </div>
                </div>
                <div className="rw-card-foot">
                  {owned ? (
                    <button type="button" className={cx('btn btn-sm', isOn ? 'btn-ghost' : 'btn-primary')} disabled={isOn || busy !== ''} onClick={() => equip(f.id)}>
                      {isOn ? 'Equipped' : 'Equip'}
                    </button>
                  ) : price <= 0 ? (
                    <span className="muted small">Not available yet</span>
                  ) : (
                    <>
                      <span className="rw-price"><Sparkles size={13} aria-hidden="true" /> {pts(price)}</span>
                      <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(block) || busy !== ''} onClick={() => unlock(f.id, f.name, price)}>
                        {block === 'locked' ? <><Lock size={13} aria-hidden="true" /> Locked</> : 'Unlock'}
                      </button>
                    </>
                  )}
                </div>
                {!owned && block === 'locked' && <small className="rw-req">Earn {pts(need)} in total to unlock.</small>}
                {!owned && block === 'insufficient' && <small className="rw-req">{pts(price - flames.wallet.balance)} more needed.</small>}
              </li>
            );
          })}
        </ul>
        <p className="rw-fine">Prices are set by Legends Hangout and may change. Unlocked frames are yours to keep.</p>
      </Panel>
    </div>
  );
}

export { CompanionChip, CompanionShowcase, CompanionsTab } from './CompanionUI';

// ─── Profile frame ────────────────────────────────────────────────────────────

/** Wraps an avatar with the member's equipped frame (if any). */
export function ProfileFrame({ uid, children }: { uid: string; children: React.ReactNode }) {
  const s: Showcase | null = useShowcase(uid);
  return <FramedAvatar frameId={s?.frameId}>{children}</FramedAvatar>;
}

