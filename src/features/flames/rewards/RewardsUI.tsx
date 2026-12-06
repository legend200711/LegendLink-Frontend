/**
 * Flame Rewards screens inside Friends → Flame Wallet:
 *   /friends/wallet                      wallet (FlameWallet.tsx) + earning rules + histories
 *   /friends/wallet/frames               Profile Frames
 *   /friends/wallet/companions           Legendary Companions collection
 *   /friends/wallet/companions/:id       companion details, feeding, progression, display
 * Plus the public showcase shown on profiles.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Award, Camera, Check, Crown, Eye, Film, Image as ImageIcon, Lock, PawPrint, ShoppingBag, Sparkles, Star, Utensils } from 'lucide-react';
import { Avatar, DemoBadge, EmptyState, Panel, Pill } from '../../../components/ui';
import { useConfirm, useToast } from '../../../components/feedback';
import { navigate } from '../../../lib/router';
import { cx } from '../../../lib/util';
import { useStore } from '../../../state/store';
import { useFlames } from '../FlamesProvider';
import { ACHIEVEMENTS, APPEARANCES, COMPANION_BY_ID, COMPANIONS, FOOD_BY_ID, FOODS, FRAMES, PROGRESSION, type CompanionDef } from './catalog';
import { CompanionArt } from './CompanionArt';
import { priceOf, unlockEarnedOf } from './economy';
import { FrameArt, FramedAvatar } from './FrameArt';
import {
  appearanceLevel, appearanceUnlocked, cosmetics, earnedAchievements, fullness, happinessNow, levelInfo, moodLabel, type OwnedItem, type Showcase,
} from './logic';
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
  const comps = COMPANIONS.filter(c => r.owned[`companion_${c.id}`]).length;
  return (
    <div className="rw-spend">
      <a className="rw-spend-card" href="#/friends/wallet/frames">
        <FrameArt style="legendary_crown" size={64} />
        <span><b>Profile Frames</b><small>{frames} of {FRAMES.length} unlocked</small></span>
      </a>
      <a className="rw-spend-card" href="#/friends/wallet/companions">
        <CompanionArt species="wolf" size={64} animations={[]} />
        <span><b>Legendary Companions</b><small>{comps} of {COMPANIONS.length} unlocked</small></span>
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
      await r.setShowcase({ frameId: id, companionId: r.showcase.companionId, appearance: r.showcase.appearance });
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

// ─── Legendary Companions ─────────────────────────────────────────────────────

function companionLook(r: ReturnType<typeof useRewards>, c: CompanionDef, owned?: OwnedItem) {
  const xp = owned?.xp ?? 0;
  const lvl = levelInfo(r.eco, xp).level;
  const appearance = r.showcase.companionId === c.id && r.showcase.appearance ? r.showcase.appearance : 'classic';
  return { xp, lvl, appearance, ...cosmetics(owned ? lvl : 1) };
}

export function CompanionsTab({ id }: { id?: string }) {
  if (id && COMPANION_BY_ID.has(id)) return <CompanionDetail id={id} />;
  return <CompanionCollection />;
}

function CompanionCollection() {
  const r = useRewards();
  const flames = useFlames();
  const ownedCount = COMPANIONS.filter(c => r.owned[`companion_${c.id}`]).length;
  const active = r.showcase.companionId ? COMPANION_BY_ID.get(r.showcase.companionId) : undefined;
  return (
    <div className="rw-root">
      <section className="rw-hero" aria-label="Legendary Companions">
        <div>
          <small className="rw-eyebrow">LEGENDARY COMPANIONS {r.mode === 'demo' && <DemoBadge />}</small>
          <h2>Collect, feed and raise your legends</h2>
          <p>Save Flame Points to unlock the companion you want. Feed them to earn XP, level up and unlock new looks, animations, accessories and effects. Companions never leave, even if you take a break.</p>
          <div className="chip-row"><Pill tone="blue">{ownedCount} of {COMPANIONS.length} unlocked</Pill><Pill tone="muted">{pts(flames.wallet.balance)} available</Pill>{active && <Pill tone="green">Displaying {active.name}</Pill>}</div>
        </div>
        <CompanionArt species={(active ?? COMPANIONS[0]).species} appearance={active ? r.showcase.appearance ?? 'classic' : 'classic'} size={150} animations={['breathe', 'pulse']} effects={['embers']} />
      </section>

      <Panel title="Companion Collection" subtitle="Tap a companion to see their details.">
        <ul className="rw-grid companions" aria-label="Companions">
          {COMPANIONS.map(c => {
            const owned = r.owned[`companion_${c.id}`];
            const look = companionLook(r, c, owned);
            const price = priceOf(r.eco, 'companion', c.id);
            return (
              <li key={c.id}>
                <a className={cx('rw-card rw-comp-card', owned && 'owned', r.showcase.companionId === c.id && 'equipped')} href={`#/friends/wallet/companions/${c.id}`} data-testid={`companion-${c.id}`}>
                  <CompanionArt species={c.species} appearance={look.appearance} size={108} locked={!owned} animations={owned ? look.animations : []} accessory={owned ? look.accessory : undefined} effects={owned ? look.effects : []} />
                  <span className="rw-card-body">
                    <b>{c.name}</b>
                    <small>{c.title}</small>
                  </span>
                  <span className="rw-card-foot">
                    {owned ? <Pill tone="green">Level {look.lvl}</Pill> : price > 0 ? <span className="rw-price"><Lock size={12} aria-hidden="true" /> {pts(price)}</span> : <span className="muted small">Not available yet</span>}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        <p className="rw-fine">Unlock prices are set by Legends Hangout and may change. Unlocked companions are yours to keep.</p>
      </Panel>
    </div>
  );
}

function CompanionDetail({ id }: { id: string }) {
  const r = useRewards();
  const flames = useFlames();
  const confirm = useConfirm();
  const toast = useToast();
  const onError = useBuyErrors();
  const c = COMPANION_BY_ID.get(id)!;
  const owned = r.owned[`companion_${id}`];
  const look = companionLook(r, c, owned);
  const info = levelInfo(r.eco, look.xp);
  const displayed = r.showcase.companionId === id;
  const [preview, setPreview] = useState<string>(look.appearance);
  const [busy, setBusy] = useState('');
  const [eating, setEating] = useState<{ food: string; xp: number } | null>(null);
  const eatTimer = useRef<number>();
  useEffect(() => setPreview(look.appearance), [look.appearance]);
  useEffect(() => () => window.clearTimeout(eatTimer.current), []);

  const price = priceOf(r.eco, 'companion', id);
  const block = owned ? null : r.blocker('companion', id);
  const happiness = owned ? happinessNow(owned, flames.now) : 0;
  const full = owned ? fullness(owned, flames.now) : null;
  const achievements = owned ? earnedAchievements(r.eco, owned) : [];
  const myFeedings = r.feedings.filter(f => f.companionId === id).slice(0, 8);

  const unlock = async () => {
    const ok = await confirm({ title: `Unlock ${c.name} the ${c.title}?`, body: `${pts(price)} will be taken from your Flame Wallet. ${c.name} will be yours to keep.`, confirmLabel: `Unlock for ${pts(price)}` });
    if (!ok) return;
    setBusy('unlock');
    try { await r.buy('companion', id); toast(`${c.name} joined your companions!`, 'success'); } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const display = async (on: boolean, appearance = preview) => {
    setBusy('display');
    try {
      await r.setShowcase({ frameId: r.showcase.frameId, companionId: on ? id : null, appearance: on ? appearance : null });
      toast(on ? `${c.name} is now on your profile.` : `${c.name} is no longer on your profile.`, 'success');
    } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const buyFood = async (foodId: string, qty: number) => {
    setBusy(`buy-${foodId}`);
    try { await r.buyFood(foodId, qty); toast(`Bought ${qty} ${FOOD_BY_ID.get(foodId)?.name}.`, 'success'); } catch (err) { onError(err); } finally { setBusy(''); }
  };
  const feedNow = async (foodId: string) => {
    setBusy(`feed-${foodId}`);
    try {
      const res = await r.feed(id, foodId);
      const xp = r.eco.food[foodId]?.xp ?? 0;
      setEating({ food: foodId, xp });
      window.clearTimeout(eatTimer.current);
      eatTimer.current = window.setTimeout(() => setEating(null), 1800);
      if (res.levelUp) {
        const fresh = PROGRESSION.filter(u => u.level === res.levelUp).map(u => u.name);
        toast(`Level up! ${c.name} reached level ${res.levelUp}${fresh.length ? ` · Unlocked ${fresh.join(', ')}` : ''}`, 'success');
      }
    } catch (err) { onError(err); } finally { setBusy(''); }
  };

  return (
    <div className="rw-root">
      <a className="btn btn-ghost btn-sm rw-back" href="#/friends/wallet/companions"><ArrowLeft size={15} aria-hidden="true" /> All companions</a>

      <section className={cx('rw-detail', owned && 'owned')} aria-label={`${c.name} the ${c.title}`}>
        <div className="rw-stage">
          <CompanionArt species={c.species} appearance={preview} size={220} locked={!owned} eating={Boolean(eating)}
            animations={owned ? look.animations : ['breathe']} accessory={owned ? look.accessory : undefined} effects={owned ? look.effects : []}
            label={`${c.name}, ${APPEARANCES.find(a => a.id === preview)?.name ?? 'Classic'} appearance`} />
          {eating && (
            <span className="rw-eat" aria-live="polite">
              <span className="rw-eat-food" aria-hidden="true">{FOOD_BY_ID.get(eating.food)?.emoji}</span>
              <span className="rw-eat-xp">+{eating.xp} XP</span>
            </span>
          )}
        </div>
        <div className="rw-detail-info">
          <small className="rw-eyebrow">{c.title.toUpperCase()}</small>
          <h2>{c.name}</h2>
          <p>{c.personality}</p>
          <div className="chip-row">{c.traits.map(t => <Pill key={t} tone="muted">{t}</Pill>)}<Pill tone="blue">Loves {FOOD_BY_ID.get(c.favoriteFood)?.name}</Pill></div>
          {owned ? (
            <>
              <div className="rw-stats">
                <div><small>Level</small><b data-testid="companion-level">{info.level}</b></div>
                <div><small>Experience</small><b data-testid="companion-xp">{info.xp} XP</b></div>
                <div><small>Happiness</small><b>{happiness}%</b><em>{moodLabel(happiness)}</em></div>
                <div><small>Hunger</small><b>{full?.label}</b></div>
              </div>
              <div className="rw-bar-label"><span>Level {info.level}</span><span>{info.next - info.xp} XP to level {info.level + 1}</span></div>
              <div className="rw-meter xp"><span style={{ width: `${info.progress * 100}%` }} /></div>
              <div className="rw-bar-label"><span>Happiness</span><span>{happiness}%</span></div>
              <div className="rw-meter happy"><span style={{ width: `${happiness}%` }} /></div>
              <div className="rw-bar-label"><span>Fullness</span><span>{full?.label}</span></div>
              <div className="rw-meter full"><span style={{ width: `${(full?.meter ?? 0) * 100}%` }} /></div>
              <div className="rw-actions">
                {displayed
                  ? <button type="button" className="btn btn-ghost" disabled={busy !== ''} onClick={() => display(false)}>Hide from profile</button>
                  : <button type="button" className="btn btn-primary" disabled={busy !== '' || !appearanceUnlocked(r.eco, preview, look.xp)} onClick={() => display(true)}><Eye size={15} aria-hidden="true" /> Show on my profile</button>}
                {displayed && <Pill tone="green"><Check size={12} aria-hidden="true" /> On your profile</Pill>}
              </div>
            </>
          ) : (
            <div className="rw-unlock">
              {price > 0 ? (
                <>
                  <span className="rw-price big"><Sparkles size={16} aria-hidden="true" /> {pts(price)}</span>
                  <button type="button" className="btn btn-primary" disabled={Boolean(block) || busy !== ''} onClick={unlock}>{block === 'locked' ? <><Lock size={15} aria-hidden="true" /> Locked</> : `Unlock ${c.name}`}</button>
                  {block === 'insufficient' && <small className="rw-req">You have {pts(flames.wallet.balance)} · {pts(price - flames.wallet.balance)} more needed. Keep your Flame Streaks going and share photos and videos to earn more.</small>}
                  {block === 'locked' && <small className="rw-req">Earn {pts(unlockEarnedOf(r.eco, 'companion', id))} in total to unlock.</small>}
                </>
              ) : <span className="muted">Not available yet.</span>}
            </div>
          )}
        </div>
      </section>

      {owned && <FeedPanel companion={c} busy={busy} onBuy={buyFood} onFeed={feedNow} />}

      <Panel title="Appearances" subtitle="Preview every look. New ones unlock as your companion levels up.">
        <ul className="rw-looks" aria-label="Appearances">
          {APPEARANCES.map(a => {
            const unlocked = Boolean(owned) && appearanceUnlocked(r.eco, a.id, look.xp);
            const lvl = appearanceLevel(r.eco, a.id);
            const isOn = displayed && r.showcase.appearance === a.id;
            return (
              <li key={a.id}>
                <button type="button" className={cx('rw-look', preview === a.id && 'active', !unlocked && 'locked')} aria-pressed={preview === a.id} onClick={() => setPreview(a.id)}>
                  <CompanionArt species={c.species} appearance={a.id} size={64} animations={[]} />
                  <b>{a.name}</b>
                  <small>{unlocked ? (isOn ? 'On your profile' : 'Unlocked') : <><Lock size={11} aria-hidden="true" /> Level {Number.isFinite(lvl) ? lvl : '—'}</>}</small>
                </button>
              </li>
            );
          })}
        </ul>
        {owned && displayed && preview !== r.showcase.appearance && appearanceUnlocked(r.eco, preview, look.xp) && (
          <button type="button" className="btn btn-primary btn-sm" disabled={busy !== ''} onClick={() => display(true, preview)}>Use this look on my profile</button>
        )}
      </Panel>

      <Panel title="Progression" subtitle="Unlocked automatically as your companion levels up.">
        <ol className="rw-track">
          {PROGRESSION.map(u => {
            const got = Boolean(owned) && info.level >= u.level;
            return (
              <li key={u.id} className={cx(got && 'got')}>
                <span className="rw-track-lvl">Lv {u.level}</span>
                <span><b>{u.name}</b><small>{u.kind === 'animation' ? 'Animation' : u.kind === 'accessory' ? 'Accessory' : 'Visual effect'}</small></span>
                {got ? <Check size={15} aria-label="Unlocked" /> : <Lock size={14} aria-label="Locked" />}
              </li>
            );
          })}
        </ol>
      </Panel>

      <Panel title={<><Award size={16} aria-hidden="true" /> Achievements</>}>
        <ul className="rw-achievements">
          {ACHIEVEMENTS.map(a => (
            <li key={a.id} className={cx(achievements.includes(a.id) && 'got')}>
              <Star size={16} aria-hidden="true" />
              <span><b>{a.name}</b><small>{a.description}</small></span>
            </li>
          ))}
        </ul>
      </Panel>

      {owned && (
        <Panel title="Feeding history">
          {myFeedings.length ? (
            <ul className="fz-ledger">
              {myFeedings.map(f => (
                <li key={f.id}>
                  <span className="rw-food-emoji" aria-hidden="true">{FOOD_BY_ID.get(f.foodId)?.emoji ?? '🍽️'}</span>
                  <span className="fz-tx-main"><b>Fed {FOOD_BY_ID.get(f.foodId)?.name ?? f.foodId}</b><small>{new Date(f.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
                  <span className="fz-amount">+{f.xp} XP</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState compact icon={<Utensils size={22} />} title={`${c.name} hasn’t eaten yet`} body="Buy some food below and give them their first meal." />}
        </Panel>
      )}
    </div>
  );
}

function FeedPanel({ companion, busy, onBuy, onFeed }: { companion: CompanionDef; busy: string; onBuy: (food: string, qty: number) => void; onFeed: (food: string) => void }) {
  const r = useRewards();
  const flames = useFlames();
  return (
    <Panel title={<><Utensils size={16} aria-hidden="true" /> Feed {companion.name}</>} subtitle={`Food is bought with Flame Points and kept in your inventory. You have ${pts(flames.wallet.balance)}.`}>
      <ul className="rw-foods" aria-label="Food inventory and shop">
        {FOODS.map(f => {
          const have = r.pantry[f.id] ?? 0;
          const price = priceOf(r.eco, 'food', f.id);
          const effect = r.eco.food[f.id];
          const blocked1 = r.blocker('food', f.id, 1);
          const blocked5 = r.blocker('food', f.id, 5);
          if (!effect) return null;
          return (
            <li key={f.id} className={cx('rw-food', companion.favoriteFood === f.id && 'fav')} data-testid={`food-${f.id}`}>
              <span className="rw-food-emoji" aria-hidden="true">{f.emoji}</span>
              <span className="rw-food-main">
                <b>{f.name} {companion.favoriteFood === f.id && <Pill tone="green">Favourite</Pill>}</b>
                <small>{f.description} +{effect.xp} XP · +{effect.happiness} happiness</small>
              </span>
              <span className="rw-food-have" data-testid={`have-${f.id}`}>×{have}</span>
              <span className="rw-food-actions">
                <button type="button" className="btn btn-primary btn-sm" disabled={have < 1 || busy !== ''} onClick={() => onFeed(f.id)} aria-label={`Feed ${f.name} to ${companion.name}`}><Utensils size={13} aria-hidden="true" /> Feed</button>
                {price > 0 && <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(blocked1) || busy !== ''} onClick={() => onBuy(f.id, 1)} aria-label={`Buy 1 ${f.name} for ${price} points`}><ShoppingBag size={13} aria-hidden="true" /> 1 · {price}</button>}
                {price > 0 && <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(blocked5) || busy !== ''} onClick={() => onBuy(f.id, 5)} aria-label={`Buy 5 ${f.name} for ${price * 5} points`}>5 · {price * 5}</button>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="rw-fine">Food prices are set by Legends Hangout and may change. Feeding is always optional: companions never get sick, run away or disappear.</p>
    </Panel>
  );
}

// ─── Showcase on profiles ─────────────────────────────────────────────────────

/** A member's displayed companion (profile page). Visible to everyone; no wallet data. */
export function CompanionShowcase({ uid, isMe }: { uid: string; isMe: boolean }) {
  const r = useRewards();
  const s = useShowcase(uid);
  const c = s?.companionId ? COMPANION_BY_ID.get(s.companionId) : undefined;
  const info = useMemo(() => levelInfo(r.eco, s?.xp ?? 0), [r.eco, s?.xp]);
  if (!c || !s) {
    if (!isMe) return null;
    return (
      <Panel title={<><PawPrint size={16} aria-hidden="true" /> Legendary Companion</>}>
        <EmptyState compact icon={<PawPrint size={22} />} title="No companion on your profile yet" body="Unlock a Legendary Companion with Flame Points and show it off here."
          action={<button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('/friends/wallet/companions')}>Explore companions</button>} />
      </Panel>
    );
  }
  const cos = cosmetics(info.level);
  const got = earnedAchievements(r.eco, s);
  return (
    <section className="rw-showcase glass" aria-label={`${c.name}, Legendary Companion`} data-testid="companion-showcase">
      <CompanionArt species={c.species} appearance={s.appearance ?? 'classic'} size={132} animations={cos.animations} accessory={cos.accessory} effects={cos.effects} label={`${c.name} the ${c.title}`} />
      <div className="rw-showcase-info">
        <small className="rw-eyebrow">LEGENDARY COMPANION</small>
        <h3>{c.name} <span className="muted">· {c.title}</span></h3>
        <p>{c.personality}</p>
        <div className="chip-row">
          <Pill tone="blue">Level {info.level}</Pill>
          <Pill tone="muted">{APPEARANCES.find(a => a.id === s.appearance)?.name ?? 'Classic'} look</Pill>
          {ACHIEVEMENTS.filter(a => got.includes(a.id)).map(a => <Pill key={a.id} tone="green"><Award size={11} aria-hidden="true" /> {a.name}</Pill>)}
        </div>
        {isMe && <a className="btn btn-ghost btn-sm" href={`#/friends/wallet/companions/${c.id}`}>Manage companion</a>}
      </div>
    </section>
  );
}

/** Small companion chip for the user sheet. */
export function CompanionChip({ uid }: { uid: string }) {
  const r = useRewards();
  const s = useShowcase(uid);
  const c = s?.companionId ? COMPANION_BY_ID.get(s.companionId) : undefined;
  if (!c || !s) return null;
  return (
    <span className="rw-chip" title={`${c.name} the ${c.title}`}>
      <CompanionArt species={c.species} appearance={s.appearance ?? 'classic'} size={26} animations={[]} />
      {c.name} · Lv {levelInfo(r.eco, s.xp).level}
    </span>
  );
}

/** Wraps an avatar with the member's equipped frame (if any). */
export function ProfileFrame({ uid, children }: { uid: string; children: React.ReactNode }) {
  const s: Showcase | null = useShowcase(uid);
  return <FramedAvatar frameId={s?.frameId}>{children}</FramedAvatar>;
}

