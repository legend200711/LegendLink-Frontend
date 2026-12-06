/**
 * Flame Wallet (Friends → Flame Wallet): balance, totals, ledger, where points will be redeemed,
 * and the FLAME REWARDS placeholder. Nothing can be spent: no reward has been approved.
 */
import { useState } from 'react';
import { Globe, Lock, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react';
import { DemoBadge, EmptyState, Panel } from '../../components/ui';
import { useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { cx, errorMessage } from '../../lib/util';
import { FlameIcon } from './FlameIcon';
import { useFlames } from './FlamesProvider';
import { APPROVED_REWARDS, dayLabel, formatOffset, isValidZone, offsetForZone } from './core';
import './flames.css';

const PAGE = 25;

export function FlameWalletTab() {
  const { state, mode } = useStore();
  const flames = useFlames();
  const [shown, setShown] = useState(PAGE);
  const w = flames.wallet;
  const txs = flames.txs.slice(0, shown);

  return (
    <div className="fz-root">
      {flames.rulesMissing && (
        <p className="fz-notice warn" role="alert"><TriangleAlert size={16} aria-hidden="true" /><span>Flame Points are waiting for the updated Firestore security rules to be published.</span></p>
      )}
      <section className="fz-hero" aria-label="Flame Points balance">
        <span className="fz-hero-glow" aria-hidden="true" />
        <FlameIcon level="eternal" size={84} />
        <div>
          <small>Available Flame Points {mode === 'demo' && <DemoBadge />}</small>
          <span className="fz-balance" data-testid="flame-balance">{w.balance.toLocaleString()}<span>PTS</span></span>
          <p>Every streak day you complete gives you and your friend +{flames.pointsPerDay} Flame Points.</p>
        </div>
      </section>

      <div className="fz-stats">
        <div className="fz-stat points"><small>Total earned</small><b data-testid="flame-earned">{w.earned.toLocaleString()}</b><em>from streak days</em></div>
        <div className="fz-stat"><small>Total spent</small><b data-testid="flame-spent">{w.spent.toLocaleString()}</b><em>nothing to spend on yet</em></div>
        <div className="fz-stat"><small>Per streak day</small><b>+{flames.pointsPerDay}</b><em>for each of you</em></div>
        <div className="fz-stat"><small>Transactions</small><b>{flames.txs.length}</b><em>in your history</em></div>
      </div>

      <Panel title="Transaction history" subtitle="Every point you receive is recorded here and can’t be edited.">
        {txs.length ? (
          <>
            <ul className="fz-ledger" aria-label="Flame Points transactions">
              {txs.map(t => {
                const friend = t.friendId ? userOf(state, t.friendId) : null;
                return (
                  <li key={t.id}>
                    <FlameIcon level={t.streak && t.streak >= 100 ? 'eternal' : t.streak && t.streak >= 31 ? 'legendary' : t.streak && t.streak >= 8 ? 'blazing' : t.streak && t.streak >= 4 ? 'rising' : 'spark'} size={28} animated={false} />
                    <span className="fz-tx-main">
                      <b>{t.kind === 'redeem' ? 'Redeemed' : `Streak day ${t.streak ?? ''}${friend ? ` with ${friend.displayName}` : ''}`}</b>
                      <small>{t.at ? new Date(t.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : t.day ? dayLabel(t.day) : 'Pending'}</small>
                    </span>
                    <span className={cx('fz-amount', t.amount < 0 && 'neg')}>{t.amount >= 0 ? '+' : '−'}{Math.abs(t.amount)}</span>
                  </li>
                );
              })}
            </ul>
            {flames.txs.length > shown && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShown(n => n + PAGE)}>Show more</button>}
          </>
        ) : (
          <EmptyState compact icon={<FlameIcon level="idle" size={34} />} title="No points yet" body="Complete a streak day with a friend — you both message on the same day — to earn your first Flame Points." />
        )}
      </Panel>

      <Panel title="Redemption destination">
        <div className="fz-dest">
          <span className="fz-lock" aria-hidden="true"><Lock size={18} /></span>
          <span><b>Flame Rewards</b><small>Your points will be redeemable in Flame Rewards once rewards are announced. Until then nothing can be spent, so your balance is safe.</small></span>
        </div>
      </Panel>

      <section className="fz-rewards" aria-labelledby="flame-rewards-title">
        <span className="fz-lock" aria-hidden="true"><Sparkles size={22} /></span>
        <h3 id="flame-rewards-title">FLAME REWARDS</h3>
        <p>Coming later. We haven’t decided what Flame Points will unlock yet. When rewards are approved they’ll appear here with their point cost — your balance carries over.</p>
        {APPROVED_REWARDS.length === 0 && <small className="muted">No rewards are available yet.</small>}
      </section>

      <p className="fz-notice" style={{ marginTop: 14 }}><ShieldCheck size={16} aria-hidden="true" /><span>Points are checked on the server: they’re only added when the database confirms both of you messaged that day, each day pays out once, and no app can add points by itself.</span></p>
    </div>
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
