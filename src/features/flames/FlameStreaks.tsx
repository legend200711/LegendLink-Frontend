/**
 * Flame Streaks screen (Friends → Flame Streaks), the streak pill used in chats and profiles,
 * the progression legend and the per-friend history.
 */
import { SOCIAL_ENABLED } from '../../lib/features';
import { useEffect, useState } from 'react';
import { Check, CircleHelp, Clock, Globe, History, Hourglass, MessageCircle, ShieldCheck, TriangleAlert, X } from 'lucide-react';
import { Avatar, DemoBadge, EmptyState, Panel, Segmented, Spinner } from '../../components/ui';
import { Modal } from '../../components/Modal';
import { useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { navigate } from '../../lib/router';
import { countdown, cx, errorMessage, timeAgo, timeAgoLong } from '../../lib/util';
import { FlameIcon, type FlameLook } from './FlameIcon';
import { useFlames, useFlamesOptional } from './FlamesProvider';
import {
  contributed, dayLabel, dayNumber, dayStartMs, FLAME_LEVELS, formatOffset, levelProgress, type StreakDoc, type StreakStatus,
} from './core';
import './flames.css';

const lookOf = (st: StreakStatus | null): FlameLook => (st?.level ? st.level.id : st?.wentOut ? 'out' : 'idle');

/** Small streak badge for chat headers and profiles. Renders nothing without an active streak. */
export function StreakPill({ friendId }: { friendId: string }) {
  const flames = useFlamesOptional();
  const st = flames?.statusWith(friendId) ?? null;
  if (!SOCIAL_ENABLED || !st || !st.alive || st.count < 1) return null;
  return (
    <span className={cx('streak-pill', `fz-level-${st.level?.id}`, st.expiring && 'expiring')} title={`${st.count}-day Flame Streak · ${st.level?.name}${st.expiring ? ` · expires in ${countdown(st.msLeft)}` : ''}`}>
      <FlameIcon level={lookOf(st)} size={18} />
      {st.count}
      {st.expiring && <Hourglass size={12} className="fz-hourglass" aria-label="Expiring soon" />}
    </span>
  );
}

type Filter = 'all' | 'needs' | 'expiring' | 'out';

interface Row { s: StreakDoc; friend: string; st: StreakStatus; starting: boolean }

export function FlameStreaksTab() {
  const { state, actions, mode } = useStore();
  const flames = useFlames();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('all');
  const [historyFor, setHistoryFor] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const me = state.me.uid;
  const now = flames.now;

  const rows: Row[] = flames.streaks.map(s => {
    const friend = s.participantIds.find(p => p !== me) ?? me;
    const st = flames.statusWith(friend)!;
    const theirToday = dayNumber(now, flames.offsets[friend] ?? 0);
    const starting = !st.alive && !st.wentOut && (contributed(s, me, st.myToday) || contributed(s, friend, theirToday));
    return { s, friend, st, starting };
  });
  const active = rows.filter(r => r.st.alive).sort((a, b) => b.st.count - a.st.count);
  const starting = rows.filter(r => r.starting);
  const out = rows.filter(r => r.st.wentOut);
  const needs = active.filter(r => !r.st.mine && !r.st.securedToday);
  const expiring = active.filter(r => r.st.expiring);
  const list = filter === 'needs' ? needs : filter === 'expiring' ? expiring : filter === 'out' ? out : [...active, ...starting];
  const best = Math.max(0, ...flames.streaks.map(s => s.best));

  const message = async (friend: string) => {
    setBusy(friend);
    try { navigate(`/messages/${await actions.startDirect(friend)}`); } catch (err) { toast(errorMessage(err, 'Could not open the chat.'), 'error'); } finally { setBusy(null); }
  };

  return (
    <div className="fz-root">
      {mode === 'demo' && <p className="fz-notice"><CircleHelp size={16} aria-hidden="true" /><span>Demo mode: streaks and points are simulated in this browser. <DemoBadge /></span></p>}
      {flames.rulesMissing && (
        <p className="fz-notice warn" role="alert"><TriangleAlert size={16} aria-hidden="true" /><span>Flame Streaks are waiting for the updated Firestore security rules to be published. Messaging works as usual; streaks start counting once the rules are live.</span></p>
      )}

      <div className="fz-stats">
        <div className="fz-stat"><small>Active streaks</small><b>{active.length}</b><em>{out.length ? `${out.length} went out` : 'None lost'}</em></div>
        <div className="fz-stat"><small>Longest now</small><b>{active[0]?.st.count ?? 0}</b><em>{active[0]?.st.level?.name ?? 'days'}</em></div>
        <div className="fz-stat"><small>Best ever</small><b>{best}</b><em>days</em></div>
        <button type="button" className="fz-stat points" onClick={() => navigate('/friends/wallet', { replace: true })} aria-label={`Flame Points: ${flames.wallet.balance}. Open Flame Wallet`}>
          <small>Flame Points</small><b>{flames.wallet.balance.toLocaleString()}</b><em>Open Flame Wallet →</em>
        </button>
      </div>

      {expiring.length > 0 && (
        <p className="fz-notice warn" role="status"><Hourglass size={16} aria-hidden="true" /><span>
          {expiring.length === 1 ? `Your streak with ${userOf(state, expiring[0].friend).displayName} expires in ${countdown(expiring[0].st.msLeft)}.` : `${expiring.length} streaks expire within a few hours.`}
          {' '}Both of you need to message today.
        </span></p>
      )}

      <p className="fz-notice"><Globe size={16} aria-hidden="true" /><span>
        Your streak day follows <b>{flames.myZone}</b> ({formatOffset(flames.offsets[me] ?? 0)}). Each friend’s messages count on their own calendar day.{' '}
        <button type="button" className="link" onClick={() => navigate('/settings/messaging')}>Change time zone</button>
      </span></p>

      <div className="toolbar">
        <Segmented<Filter> label="Filter streaks" value={filter} onChange={setFilter} options={[
          { value: 'all', label: `All (${active.length + starting.length})` },
          { value: 'needs', label: `Needs you (${needs.length})` },
          { value: 'expiring', label: `Expiring (${expiring.length})` },
          { value: 'out', label: `Went out (${out.length})` },
        ]} />
      </div>

      {!flames.ready ? (
        <div className="list-loading"><Spinner label="Loading Flame Streaks" /> Loading Flame Streaks…</div>
      ) : list.length ? (
        <div className="fz-grid">
          {list.map(r => <StreakCard key={r.s.id} row={r} busy={busy === r.friend} onMessage={() => message(r.friend)} onHistory={() => setHistoryFor(r.friend)} />)}
        </div>
      ) : (
        <EmptyState
          icon={<FlameIcon level="idle" size={40} />}
          title={filter === 'needs' ? 'Nothing needs you right now' : filter === 'expiring' ? 'No streaks expiring' : filter === 'out' ? 'No streaks went out' : 'No Flame Streaks yet'}
          body={filter === 'all' ? 'Message a friend and get a message back on the same day — that lights your first streak day.' : 'Nice — keep the flames going.'}
          action={filter === 'all' ? <button type="button" className="btn btn-primary" onClick={() => navigate('/friends')}><MessageCircle size={15} aria-hidden="true" /> Pick a friend</button> : undefined}
        />
      )}

      <Panel title="Flame levels" subtitle="Your flame grows as the streak gets longer.">
        <ul className="fz-levels">
          {FLAME_LEVELS.map(l => (
            <li key={l.id} className={`fz-level-${l.id}`}>
              <FlameIcon level={l.id} size={34} />
              <span><b>{l.name}</b><small>{Number.isFinite(l.max) ? `${l.min}–${l.max} days` : `${l.min}+ days`}</small></span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title={<><ShieldCheck size={16} aria-hidden="true" /> How Flame Streaks work</>} className="explainer">
        <ol className="rules">
          <li><b>Both of you message.</b> A streak day counts when you and your friend each send at least one message (text, photo, video or audio) in your chat on the same calendar day.</li>
          <li><b>One day at a time.</b> However many messages you send, a day counts once. One person messaging alone never keeps a streak going.</li>
          <li><b>Your own time zone.</b> Each person’s day follows the time zone in their settings. Miss a day and the flame goes out; the next shared day starts a new streak.</li>
          <li><b>Flame Points.</b> Every completed streak day gives both of you {flames.pointsPerDay} Flame Points.</li>
          <li><b>Checked on the server.</b> Streak days and points are verified by Legends Hangout’s database security rules, so they can’t be added from a device.</li>
        </ol>
      </Panel>

      {historyFor && <StreakHistory friendId={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  );
}

function StreakCard({ row, busy, onMessage, onHistory }: { row: Row; busy: boolean; onMessage: () => void; onHistory: () => void }) {
  const { state } = useStore();
  const flames = useFlames();
  const { s, friend, st, starting } = row;
  const user = userOf(state, friend);
  const first = user.displayName.split(' ')[0];
  const look = lookOf(st);
  const prog = levelProgress(st.count);
  const me = state.me.uid;
  const mineEnds = st.deadline !== null && st.deadline === dayStartMs(st.pendingDay + 1, flames.offsets[me] ?? 0);
  const deadlineZone = mineEnds ? flames.zones[me] : flames.zones[friend];
  const deadlineText = st.deadline !== null
    ? new Date(st.deadline).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone: safeZone(deadlineZone) })
    : '';
  const lastMine = s.last[me]?.at, lastTheirs = s.last[friend]?.at;
  const theirToday = dayNumber(flames.now, flames.offsets[friend] ?? 0);
  const mineToday = st.alive ? st.mine || st.securedToday : contributed(s, me, st.myToday);
  const theirsToday = st.alive ? st.theirs || st.securedToday : contributed(s, friend, theirToday);

  return (
    <article className={cx('fz-card', `fz-level-${look}`, st.expiring && 'expiring')} aria-label={`Flame Streak with ${user.displayName}`}>
      <div className="fz-card-top">
        <Avatar user={user} size="lg" showStatus />
        <div className="fz-who"><h3>{user.displayName}</h3><p>@{user.username}</p></div>
        <div className="fz-count" aria-label={st.alive ? `${st.count} day streak, ${st.level?.name}` : starting ? 'Streak not started yet' : `Streak went out, best ${s.best} days`}>
          <FlameIcon level={look} size={st.alive ? 52 : 44} />
          <b>{st.count}</b>
          <small>{st.count === 1 ? 'day' : 'days'}</small>
        </div>
      </div>

      {st.alive && (
        <>
          <div className="fz-levelrow">
            <span className="fz-levelname">{st.level?.name}</span>
            <span className="fz-best">Best {s.best}</span>
          </div>
          <div className="fz-progress">
            <div className="fz-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(prog.pct)} aria-label={prog.next ? `Progress to ${prog.next.name}` : 'Highest level reached'}><span style={{ width: `${prog.pct}%` }} /></div>
            <small>{prog.next ? `${prog.toNext} more day${prog.toNext === 1 ? '' : 's'} to ${prog.next.name}` : 'Highest level — keep it burning'}</small>
          </div>
        </>
      )}

      {!st.wentOut && (
        <ul className="fz-today" aria-label="Today">
          <li className={mineToday ? 'done' : 'todo'}>{mineToday ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}<span>You · {mineToday ? 'messaged today' : 'not yet today'}</span></li>
          <li className={theirsToday ? 'done' : 'todo'}>{theirsToday ? <Check aria-hidden="true" /> : <X aria-hidden="true" />}<span>{first} · {theirsToday ? 'messaged today' : 'not yet today'}</span></li>
        </ul>
      )}

      {st.alive && st.securedToday && <p className="fz-state good"><ShieldCheck size={15} aria-hidden="true" /> Secured for today. Keep it going tomorrow.</p>}
      {st.alive && !st.securedToday && st.deadline !== null && (
        <p className={cx('fz-state', st.expiring && 'warn')}>
          {st.expiring ? <TriangleAlert size={15} aria-hidden="true" /> : <Clock size={15} aria-hidden="true" />}
          Expires in {countdown(st.msLeft)} ({deadlineText} {mineEnds ? 'your time' : `${first}’s time`})
          {st.mine ? ` — waiting for ${first}` : ''}
        </p>
      )}
      {starting && <p className="fz-state"><Clock size={15} aria-hidden="true" /> {mineToday ? `Waiting for ${first} to message back today.` : `${first} messaged you today — reply today to light day 1.`}</p>}
      {st.wentOut && <p className="fz-state out"><Clock size={15} aria-hidden="true" /> Went out {st.wentOutAt ? timeAgoLong(st.wentOutAt) : ''}. Best streak: {s.best} days.</p>}

      {(lastMine || lastTheirs) ? (
        <p className="fz-last">Last streak activity: {lastMine ? `you ${timeAgo(lastMine)}` : 'you —'} · {lastTheirs ? `${first} ${timeAgo(lastTheirs)}` : `${first} —`}</p>
      ) : null}

      <div className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={onMessage} disabled={busy}>
          <MessageCircle size={15} aria-hidden="true" /> {st.wentOut ? 'Reignite' : mineToday ? 'Open chat' : 'Message'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onHistory}><History size={15} aria-hidden="true" /> History</button>
      </div>
    </article>
  );
}

function safeZone(zone?: string): string | undefined {
  if (!zone) return undefined;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return zone; } catch { return undefined; }
}

function StreakHistory({ friendId, onClose }: { friendId: string; onClose: () => void }) {
  const { state } = useStore();
  const flames = useFlames();
  const [days, setDays] = useState<{ day: number; uids: string[] }[] | null>(null);
  const me = state.me.uid;
  const user = userOf(state, friendId);
  const first = user.displayName.split(' ')[0];
  const s = flames.streakWith(friendId);
  const st = flames.statusWith(friendId);
  useEffect(() => {
    let alive = true;
    flames.history(friendId, 21).then(d => { if (alive) setDays(d); }).catch(() => { if (alive) setDays([]); });
    return () => { alive = false; };
  }, [friendId]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = st?.myToday ?? dayNumber(Date.now(), flames.offsets[me] ?? 0);
  const map = new Map((days ?? []).map(d => [d.day, d.uids]));
  const range = Array.from({ length: 14 }, (_, i) => today - 13 + i);
  return (
    <Modal open onClose={onClose} title={`Flame Streak with ${user.displayName}`} subtitle={st?.alive ? `${st.count}-day streak · ${st.level?.name}` : `Best streak: ${s?.best ?? 0} days`} size="md" variant="sheet">
      {days === null ? <div className="list-loading"><Spinner label="Loading history" /> Loading…</div> : (
        <>
          <div className="fz-history" role="list" aria-label="Last 14 days">
            {range.map(d => {
              const who = map.get(d) ?? [];
              const both = who.includes(me) && who.includes(friendId);
              const label = both ? 'Both messaged' : who.includes(me) ? 'Only you' : who.includes(friendId) ? `Only ${first}` : 'No messages';
              const date = new Date(`${dayLabel(d)}T12:00:00Z`);
              return (
                <div key={d} role="listitem" className={cx('fz-day', both ? 'both' : who.length ? 'partial' : 'none', d === today && 'today')} aria-label={`${date.toLocaleDateString([], { month: 'short', day: 'numeric', timeZone: 'UTC' })}: ${label}`} title={label}>
                  <small>{date.toLocaleDateString([], { weekday: 'narrow', timeZone: 'UTC' })}</small>
                  {both ? <FlameIcon level="rising" size={18} animated={false} /> : <span aria-hidden="true">{who.length ? '½' : '·'}</span>}
                  <small>{date.getUTCDate()}</small>
                </div>
              );
            })}
          </div>
          <ul className="legend-list">
            <li><span className="fz-day both" style={{ padding: 2 }}><FlameIcon level="rising" size={12} animated={false} /></span> Both messaged</li>
            <li><span className="fz-day partial" style={{ padding: '2px 6px' }}>½</span> One person</li>
            <li><span className="fz-day" style={{ padding: '2px 6px' }}>·</span> No messages</li>
          </ul>
          <dl className="kv">
            <div><dt>Current streak</dt><dd>{st?.alive ? `${st.count} days` : 'Not active'}</dd></div>
            <div><dt>Best streak</dt><dd>{s?.best ?? 0} days</dd></div>
            <div><dt>Last completed day</dt><dd>{s?.lastDay ? dayLabel(s.lastDay) : '—'}</dd></div>
            <div><dt>{first}’s time zone</dt><dd>{flames.zones[friendId] ?? 'Not set yet'}</dd></div>
          </dl>
        </>
      )}
    </Modal>
  );
}
