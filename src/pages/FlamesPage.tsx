import { useEffect, useState } from 'react';
import { Check, CircleHelp, Clock, Flame, History, Hourglass, ImagePlus, ShieldCheck, TriangleAlert, Trophy, X } from 'lucide-react';
import type { FlameStreak } from '../models';
import { Avatar, DemoBadge, EmptyState, PageHeader, Panel, Pill, ProgressBar, Segmented } from '../components/ui';
import { Modal } from '../components/Modal';
import { useOverlays } from '../components/overlays';
import { useStore, userOf } from '../state/store';
import { flameInfo, TIER_LABEL } from '../state/selectors';
import { countdown, cx, msUntilUtcMidnight, timeAgoLong } from '../lib/util';

type Filter = 'all' | 'needs' | 'risk' | 'out';

export function FlamesPage() {
  const { state } = useStore();
  const { openShare } = useOverlays();
  const [filter, setFilter] = useState<Filter>('all');
  const [historyFor, setHistoryFor] = useState<FlameStreak | null>(null);
  const [, tick] = useState(0);

  // Refresh the cycle countdown every minute.
  useEffect(() => {
    const t = window.setInterval(() => tick(n => n + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const active = state.flames.filter(f => f.streakCount > 0).sort((a, b) => b.streakCount - a.streakCount);
  const out = state.flames.filter(f => f.streakCount === 0);
  const infos = new Map(state.flames.map(f => [f.id, flameInfo(state, f)]));
  const needsYou = active.filter(f => !infos.get(f.id)!.mine && !infos.get(f.id)!.pending);
  const atRisk = active.filter(f => infos.get(f.id)!.atRisk);
  const longest = active[0]?.streakCount ?? 0;
  const best = Math.max(0, ...state.flames.map(f => f.bestStreak));
  const msLeft = msUntilUtcMidnight();
  const resetLocal = new Date(Date.now() + msLeft).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const list = filter === 'needs' ? needsYou : filter === 'risk' ? atRisk : filter === 'out' ? out : active;
  const send = (friendId: string) => openShare({ target: { kind: 'direct', userId: friendId }, title: `Send media to ${userOf(state, friendId).displayName.split(' ')[0]}` });

  return (
    <div className="page">
      <PageHeader
        eyebrow="LEGEND FLAMES"
        title="Keep the spark alive"
        badge={<DemoBadge hint="Streaks are validated by the backend. This screen shows demo data until the flames contract is connected." />}
        subtitle="Exchange photos, videos or audio with a friend every day. Both of you need to contribute in the same daily cycle."
      />

      <div className="stat-row">
        <div className="stat-tile static"><span className="stat-icon tone-orange" aria-hidden="true"><Flame size={18} /></span><small>Active flames</small><b>{active.length}</b><em>{out.length ? `${out.length} burned out` : 'None lost'}</em></div>
        <div className="stat-tile static"><span className="stat-icon tone-blue" aria-hidden="true"><Trophy size={18} /></span><small>Longest current</small><b>{longest}</b><em>days</em></div>
        <div className="stat-tile static"><span className="stat-icon tone-purple" aria-hidden="true"><History size={18} /></span><small>Best ever</small><b>{best}</b><em>days</em></div>
        <div className={cx('stat-tile static', atRisk.length > 0 && 'warn')}><span className="stat-icon tone-red" aria-hidden="true"><TriangleAlert size={18} /></span><small>At risk today</small><b>{atRisk.length}</b><em>{needsYou.length} need your media</em></div>
      </div>

      <div className={cx('cycle-banner', msLeft < 6 * 3_600_000 && atRisk.length > 0 && 'urgent')} role="status">
        <Hourglass size={18} aria-hidden="true" />
        <span>Today’s cycle ends in <b>{countdown(msLeft)}</b> (at {resetLocal} your time, 00:00 UTC).{atRisk.length > 0 && ` ${atRisk.length} flame${atRisk.length === 1 ? '' : 's'} still need${atRisk.length === 1 ? 's' : ''} both contributions.`}</span>
      </div>

      <div className="toolbar">
        <Segmented<Filter> label="Filter flames" value={filter} onChange={setFilter} options={[
          { value: 'all', label: `All (${active.length})` },
          { value: 'needs', label: `Needs you (${needsYou.length})` },
          { value: 'risk', label: `At risk (${atRisk.length})` },
          { value: 'out', label: `Burned out (${out.length})` },
        ]} />
      </div>

      {list.length ? (
        <div className="flame-grid">
          {list.map(f => {
            const friend = userOf(state, f.friendId);
            const info = infos.get(f.id)!;
            const done = Number(info.mine) + Number(info.theirs);
            return (
              <article key={f.id} className={cx('panel flame-card', `tier-${info.tier}`, info.urgent && 'urgent')}>
                <div className="flame-card-top">
                  <Avatar user={friend} size="lg" showStatus />
                  <div className={cx('flame-badge', `tier-${info.tier}`)} aria-label={`${f.streakCount} day streak, ${TIER_LABEL[info.tier]}`}>
                    <Flame size={info.tier === 'legendary' ? 26 : info.tier === 'blazing' ? 23 : 20} aria-hidden="true" />
                    <b>{f.streakCount}</b>
                    <small>{f.streakCount === 1 ? 'day' : 'days'}</small>
                  </div>
                </div>
                <h3>{friend.displayName}</h3>
                <Pill tone={info.tier === 'out' ? 'muted' : info.tier === 'legendary' ? 'purple' : 'orange'}>{TIER_LABEL[info.tier]}</Pill>

                {f.streakCount > 0 ? (
                  <>
                    <ul className="contrib" aria-label="Today's contributions">
                      <li className={cx(info.mine ? 'done' : info.pending ? 'pending' : 'todo')}>
                        {info.mine ? <Check size={14} aria-hidden="true" /> : info.pending ? <Clock size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                        You · {info.mine ? 'contributed' : info.pending ? 'sent — awaiting validation' : 'not yet'}
                      </li>
                      <li className={cx(info.theirs ? 'done' : 'todo')}>
                        {info.theirs ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                        {friend.displayName.split(' ')[0]} · {info.theirs ? 'contributed' : 'not yet'}
                      </li>
                    </ul>
                    <ProgressBar value={done * 50} label={`${done} of 2 contributions today`} tone={info.complete ? 'green' : info.urgent ? 'red' : 'orange'} />
                    {info.urgent && <p className="warn-text small" role="note"><TriangleAlert size={13} aria-hidden="true" /> Expires in {countdown(info.msLeft)} unless you both share media.</p>}
                    {info.complete && <p className="good-text small">Both contributed — flame secured for today.</p>}
                  </>
                ) : (
                  <p className="muted small">Went out {timeAgoLong(new Date(`${f.lastCycleDate}T23:59:59Z`).getTime())}. Best streak: {f.bestStreak} days.</p>
                )}

                <div className="btn-row">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => send(f.friendId)} disabled={info.mine}>
                    <ImagePlus size={15} aria-hidden="true" /> {f.streakCount === 0 ? 'Reignite' : info.mine ? 'Sent today' : 'Send media'}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setHistoryFor(f)}><History size={15} aria-hidden="true" /> History</button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={<Flame size={26} />}
          title={filter === 'needs' ? 'Nothing needs you right now' : filter === 'risk' ? 'No flames at risk' : filter === 'out' ? 'No burned-out flames' : 'No flames yet'}
          body={filter === 'all' ? 'Send a photo, video or audio clip to a friend and ask them to send one back today.' : 'Nice — keep it up.'}
          action={filter === 'all' ? <button type="button" className="btn btn-primary" onClick={() => openShare({ target: { kind: 'direct' } })}><ImagePlus size={15} aria-hidden="true" /> Send media</button> : undefined}
        />
      )}

      <Panel title={<><CircleHelp size={16} aria-hidden="true" /> How Legend Flames work</>} className="explainer">
        <ol className="rules">
          <li><b>Both people contribute.</b> You and your friend each send a photo, video or audio file to each other during the same daily cycle.</li>
          <li><b>Daily cycle.</b> Cycles reset at 00:00 UTC ({resetLocal} your time). If either of you misses a cycle, the flame goes out.</li>
          <li><b>Media only.</b> Text messages and reactions don’t count. Moments don’t count — flames are between two people.</li>
          <li><b>Fair by design.</b> Duplicate uploads and one-sided activity never inflate a streak.</li>
        </ol>
        <div className="notice"><ShieldCheck size={18} aria-hidden="true" /><span><b>Server-validated.</b> Your contribution shows “awaiting validation” until the LegendLink backend confirms it. The app never increases a streak on its own.</span></div>
      </Panel>

      {historyFor && <FlameHistory flame={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  );
}

function FlameHistory({ flame, onClose }: { flame: FlameStreak; onClose: () => void }) {
  const { state } = useStore();
  const friend = userOf(state, flame.friendId);
  const first = friend.displayName.split(' ')[0];
  return (
    <Modal open onClose={onClose} title={`Flame with ${friend.displayName}`} subtitle={flame.streakCount ? `${flame.streakCount}-day streak · started ${new Date(flame.startedAt).toLocaleDateString()}` : `Burned out · best ${flame.bestStreak} days`} size="md" variant="sheet">
      <div className="history-grid" role="list" aria-label="Last 14 cycles">
        {flame.history.map(d => {
          const both = d.me && d.them;
          const label = both ? 'Both contributed' : d.me ? 'Only you' : d.them ? `Only ${first}` : 'No contributions';
          const date = new Date(`${d.date}T12:00:00Z`);
          return (
            <div key={d.date} role="listitem" className={cx('history-day', both ? 'both' : d.me || d.them ? 'partial' : 'none')} aria-label={`${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}: ${label}`} title={label}>
              <small>{date.toLocaleDateString([], { weekday: 'narrow' })}</small>
              {both ? <Flame size={16} aria-hidden="true" /> : <span aria-hidden="true">{d.me || d.them ? '½' : '·'}</span>}
              <small>{date.getUTCDate()}</small>
            </div>
          );
        })}
      </div>
      <ul className="legend-list">
        <li><span className="history-day both mini"><Flame size={12} aria-hidden="true" /></span> Both contributed</li>
        <li><span className="history-day partial mini">½</span> One person contributed</li>
        <li><span className="history-day none mini">·</span> No contributions</li>
      </ul>
      <dl className="kv">
        <div><dt>Current streak</dt><dd>{flame.streakCount} days</dd></div>
        <div><dt>Best streak</dt><dd>{flame.bestStreak} days</dd></div>
        <div><dt>Last completed cycle</dt><dd>{flame.lastCycleDate}</dd></div>
      </dl>
    </Modal>
  );
}
