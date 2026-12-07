/**
 * Flame Wallet (Friends → Flame Wallet): balance, totals, how to earn, where to spend
 * (Profile Frames, Legendary Companions), earning history, purchases and feeding history.
 */
import { useState } from 'react';
import { Globe, ShieldCheck, TriangleAlert, Utensils } from 'lucide-react';
import { DemoBadge, EmptyState, Panel, Segmented } from '../../components/ui';
import { useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { cx, errorMessage } from '../../lib/util';
import { FlameIcon } from './FlameIcon';
import { useFlames } from './FlamesProvider';
import { dayLabel, formatOffset, isValidZone, offsetForZone, type WalletTx } from './core';
import { COMPANION_BY_ID, FOOD_BY_ID, FRAME_BY_ID } from './rewards/catalog';
import { useRewards } from './rewards/RewardsProvider';
import { CompanionsTab, EarnPanel, FramesTab, RewardsNav, SpendPanel } from './rewards/RewardsUI';
import { companionName } from './rewards/logic';
import './flames.css';

const PAGE = 25;

export function FlameWalletTab({ sub = [] }: { sub?: string[] }) {
  const section = sub[0] === 'frames' ? 'frames' : sub[0] === 'companions' ? 'companions' : 'wallet';
  return (
    <div className="fz-root">
      <RewardsNav section={section} />
      {section === 'frames' && <FramesTab />}
      {section === 'companions' && <CompanionsTab sub={sub.slice(1)} />}
      {section === 'wallet' && <WalletView />}
    </div>
  );
}

const MEDIA_LABEL = { video: 'Video sent', photo: 'Photo sent', camera_filter: 'Filtered camera photo sent' } as const;

function txTitle(t: WalletTx, friendName?: string): string {
  if (t.kind === 'media') return t.category ? MEDIA_LABEL[t.category] : 'Media sent';
  if (t.kind === 'purchase') {
    if (t.itemType === 'frame') return `Unlocked ${FRAME_BY_ID.get(t.itemId ?? '')?.name ?? 'a frame'}`;
    if (t.itemType === 'companion') {
      const c = COMPANION_BY_ID.get(t.itemId ?? '');
      return `Adopted ${c ? `a ${c.title}` : 'a companion'}`;
    }
    return `Bought ${t.qty ?? 1} ${FOOD_BY_ID.get(t.itemId ?? '')?.name ?? 'food'}`;
  }
  if (t.kind === 'redeem') return 'Redeemed';
  return `Streak day ${t.streak ?? ''}${friendName ? ` with ${friendName}` : ''}`;
}

type HistoryTab = 'earned' | 'purchases' | 'feedings';

function WalletView() {
  const { state, mode } = useStore();
  const flames = useFlames();
  const rewards = useRewards();
  const [shown, setShown] = useState(PAGE);
  const [hist, setHist] = useState<HistoryTab>('earned');
  const w = flames.wallet;
  const list = hist === 'earned' ? flames.txs.filter(t => t.amount > 0) : flames.txs.filter(t => t.kind === 'purchase' || t.kind === 'redeem');
  const txs = list.slice(0, shown);
  const feedings = rewards.care.filter(c => c.kind === 'feed');

  return (
    <>
      {flames.rulesMissing && (
        <p className="fz-notice warn" role="alert"><TriangleAlert size={16} aria-hidden="true" /><span>Flame Points are waiting for the updated Firestore security rules to be published.</span></p>
      )}
      <section className="fz-hero" aria-label="Flame Points balance">
        <span className="fz-hero-glow" aria-hidden="true" />
        <FlameIcon level="eternal" size={84} />
        <div>
          <small>Available Flame Points {mode === 'demo' && <DemoBadge />}</small>
          <span className="fz-balance" data-testid="flame-balance">{w.balance.toLocaleString()}<span>PTS</span></span>
          <p>Earn points with Flame Streaks (+{flames.pointsPerDay} each day for you and your friend) and by sharing photos and videos in chats.</p>
        </div>
      </section>

      <div className="fz-stats">
        <div className="fz-stat points"><small>Total earned</small><b data-testid="flame-earned">{w.earned.toLocaleString()}</b><em>all time</em></div>
        <div className="fz-stat"><small>Points spent</small><b data-testid="flame-spent">{w.spent.toLocaleString()}</b><em>frames, companions, food</em></div>
        <div className="fz-stat"><small>Per streak day</small><b>+{flames.pointsPerDay}</b><em>for each of you</em></div>
        <div className="fz-stat"><small>Transactions</small><b>{flames.txs.length}</b><em>in your history</em></div>
      </div>

      <SpendPanel />
      <EarnPanel />

      <Panel title="History" subtitle="Every point is recorded and can’t be edited." action={
        <Segmented<HistoryTab> size="sm" label="History" value={hist} onChange={v => { setHist(v); setShown(PAGE); }} options={[
          { value: 'earned', label: 'Earnings' },
          { value: 'purchases', label: 'Purchases' },
          { value: 'feedings', label: 'Feedings' },
        ]} />
      }>
        {hist === 'feedings' ? (
          feedings.length ? (
            <ul className="fz-ledger" aria-label="Companion feeding history">
              {feedings.slice(0, shown).map(f => {
                const c = COMPANION_BY_ID.get(f.companionId) ? companionName(rewards.owned[`companion_${f.companionId}`] ?? { itemId: f.companionId }) : null;
                return (
                  <li key={f.id}>
                    <span className="rw-food-emoji" aria-hidden="true">{FOOD_BY_ID.get(f.foodId ?? '')?.emoji ?? '🍽️'}</span>
                    <span className="fz-tx-main"><b>Fed {c ?? 'companion'} {FOOD_BY_ID.get(f.foodId ?? '')?.name ?? ''}</b><small>{new Date(f.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
                    <span className="fz-amount">+{f.xp} XP</span>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState compact icon={<Utensils size={24} />} title="No feedings yet" body="Adopt a Legendary Companion and feed it food bought with Flame Points." />
        ) : txs.length ? (
          <>
            <ul className="fz-ledger" aria-label={hist === 'earned' ? 'Earning history' : 'Reward purchases'}>
              {txs.map(t => {
                const friend = t.friendId ? userOf(state, t.friendId) : null;
                return (
                  <li key={t.id}>
                    <FlameIcon level={t.amount < 0 ? 'idle' : t.streak && t.streak >= 100 ? 'eternal' : t.streak && t.streak >= 31 ? 'legendary' : t.streak && t.streak >= 8 ? 'blazing' : t.streak && t.streak >= 4 ? 'rising' : 'spark'} size={28} animated={false} />
                    <span className="fz-tx-main">
                      <b>{txTitle(t, friend?.displayName)}</b>
                      <small>{t.at ? new Date(t.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : t.day ? dayLabel(t.day) : 'Pending'}</small>
                    </span>
                    <span className={cx('fz-amount', t.amount < 0 && 'neg')}>{t.amount >= 0 ? '+' : '−'}{Math.abs(t.amount)}</span>
                  </li>
                );
              })}
            </ul>
            {list.length > shown && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShown(n => n + PAGE)}>Show more</button>}
          </>
        ) : (
          <EmptyState compact icon={<FlameIcon level="idle" size={34} />} title={hist === 'earned' ? 'No points yet' : 'No purchases yet'}
            body={hist === 'earned' ? 'Complete a Flame Streak day with a friend or share a photo or video in a chat to earn your first Flame Points.' : 'Spend Flame Points on Profile Frames and Legendary Companions.'} />
        )}
      </Panel>

      <p className="fz-notice" style={{ marginTop: 14 }}><ShieldCheck size={16} aria-hidden="true" /><span>Points are checked on the server: each streak day and each sent photo or video pays out once, purchases can’t take your balance below zero, and no app can change your balance by itself. Your balance is private; only your displayed frame and companion are visible to others.</span></p>
    </>
  );
}

/** Settings → Messaging: the time zone that defines my streak day. */
export function FlameZoneSetting() {
  const flames = useFlames();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const zones = allZones(flames.myZone);
  const save = async (zone: string) => {
    if (!isValidZone(zone)) return;
    setBusy(true);
    try {
      const r = await flames.setZone(zone);
      if (r.saved) toast(`Flame Streak time zone set to ${zone}.`);
      else toast(`You can change your streak time zone again ${new Date(r.retryAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. This keeps streak days fair.`, 'info');
    } catch (err) {
      toast(errorMessage(err, 'Could not save your time zone.'), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={<><Globe size={16} aria-hidden="true" /> Flame Streak time zone</>} subtitle="Your streak day runs midnight to midnight in this time zone.">
      <div className="fz-zone">
        <label htmlFor="flame-zone">Time zone</label>
        <select id="flame-zone" className="input" value={flames.myZone} disabled={busy} onChange={e => save(e.target.value)}>
          {zones.map(z => <option key={z} value={z}>{z.replace(/_/g, ' ')} ({formatOffset(offsetForZone(z))})</option>)}
        </select>
        <small>Changing to a different UTC offset is allowed once every 20 hours, so a day can’t be moved back and forth. Your friends’ messages count on their own days.</small>
      </div>
    </Panel>
  );
}

function allZones(current: string): string[] {
  let list: string[] = [];
  try { list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []; } catch { /* older browsers */ }
  if (!list.length) list = ['UTC', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Sao_Paulo', 'Europe/London', 'Europe/Paris', 'Africa/Lagos', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney', 'Pacific/Auckland'];
  if (!list.includes('UTC')) list = ['UTC', ...list];
  if (current && !list.includes(current)) list = [current, ...list];
  return list;
}
