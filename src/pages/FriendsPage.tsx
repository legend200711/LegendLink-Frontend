import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Flame, History, Hourglass, ImagePlus, Inbox, MessageCircle, Search, ShieldCheck, TriangleAlert, Trophy, UserMinus, UserPlus, Users, X } from 'lucide-react';
import type { AppUser, FlameStreak } from '../models';
import { Avatar, DemoBadge, EmptyState, PageHeader, Panel, Pill, ProgressBar, SearchField, Segmented, Spinner, TabPanel, Tabs, statusLabel } from '../components/ui';
import { Modal } from '../components/Modal';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { toAppUser, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { flameInfo, suggestedUsers, TIER_LABEL } from '../state/selectors';
import { navigate } from '../lib/router';
import { countdown, cx, errorMessage, msUntilUtcMidnight, timeAgo, timeAgoLong } from '../lib/util';

type Tab = 'friends' | 'flames' | 'requests' | 'find';

export function FriendsPage({ tab: routeTab }: { tab?: string }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const tab: Tab = routeTab === 'requests' || routeTab === 'find' || routeTab === 'flames' ? routeTab : 'friends';
  const setTab = (t: Tab) => navigate(t === 'friends' ? '/friends' : `/friends/${t}`, { replace: true });
  const me = state.me.uid;
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState<string | null>(null);

  const friends = useMemo(() => state.friendIds
    .map(id => userOf(state, id))
    .filter(u => !filter || `${u.displayName} ${u.username}`.toLowerCase().includes(filter.toLowerCase().replace(/^@/, '')))
    .sort((a, b) => Number(b.status !== 'offline') - Number(a.status !== 'offline') || a.displayName.localeCompare(b.displayName)), [state, filter]);
  const incoming = state.requests.filter(r => r.status === 'pending' && r.toUid === me);
  const outgoing = state.requests.filter(r => r.status === 'pending' && r.fromUid === me);
  const onlineCount = state.friendIds.filter(id => state.users[id]?.status !== 'offline').length;

  const run = async (key: string, fn: () => Promise<unknown> | unknown, success?: string) => {
    setBusy(key);
    try {
      await fn();
      if (success) toast(success);
    } catch (err) {
      toast(errorMessage(err, 'Something went wrong.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const message = (uid: string) => run(`msg-${uid}`, async () => navigate(`/messages/${await actions.startDirect(uid)}`));

  const remove = async (u: AppUser) => {
    const ok = await confirm({ title: `Remove ${u.displayName}?`, body: 'You will no longer see each other’s friends-only Moments. Your conversation history stays.', confirmLabel: 'Remove friend', tone: 'danger' });
    if (ok) run(`rm-${u.uid}`, () => actions.removeFriend(u.uid), `${u.displayName} removed from friends.`);
  };

  return (
    <div className="page">
      <PageHeader eyebrow="YOUR PEOPLE" title="Friends" subtitle={`${state.friendIds.length} friends · ${onlineCount} online now`} actions={<button type="button" className="btn btn-primary" onClick={() => setTab('find')}><UserPlus size={16} aria-hidden="true" /> Find people</button>} />
      <Tabs idBase="friends" label="Friends sections" value={tab} onChange={setTab} tabs={[
        { value: 'friends', label: 'Friends', count: undefined },
        { value: 'flames', label: 'Legend Flames', count: undefined },
        { value: 'requests', label: 'Requests', count: incoming.length },
        { value: 'find', label: 'Find people' },
      ]} />
      <TabPanel idBase="friends" value={tab}>
        {tab === 'friends' && (
          <Panel>
            {state.sync.friends === 'loading' ? <div className="list-loading"><Spinner label="Loading friends" /> Loading friends…</div> : (
              <>
                {state.friendIds.length > 4 && <SearchField value={filter} onChange={setFilter} placeholder="Filter friends" label="Filter friends" />}
                {friends.length ? (
                  <ul className="people-rows">
                    {friends.map(u => (
                      <li key={u.uid} className="people-row">
                        <button type="button" className="people-row-main" onClick={() => openUser(u.uid)}>
                          <Avatar user={u} showStatus />
                          <span><b>{u.displayName}</b><small>@{u.username} · {statusLabel(u.status, u.lastSeenAt)}</small></span>
                        </button>
                        <div className="people-row-actions">
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => message(u.uid)} disabled={busy === `msg-${u.uid}`}><MessageCircle size={15} aria-hidden="true" /> <span className="hide-mobile">Message</span><span className="sr-only show-mobile-sr">Message {u.displayName}</span></button>
                          <button type="button" className="icon-btn" onClick={() => remove(u)} disabled={!caps.removeFriend || busy === `rm-${u.uid}`} aria-label={`Remove ${u.displayName}`} title={caps.removeFriend ? 'Remove friend' : 'Requires the removeFriend backend contract'}><UserMinus size={16} /></button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <EmptyState icon={<Users size={24} />} title={filter ? 'No friends match' : 'No friends yet'} body={filter ? 'Try another name.' : 'Find people you know and send a request.'} action={!filter && <button type="button" className="btn btn-primary" onClick={() => setTab('find')}><Search size={15} aria-hidden="true" /> Find people</button>} />
                )}
              </>
            )}
          </Panel>
        )}

        {tab === 'requests' && (
          <div className="stack">
            <Panel title="Received" subtitle={incoming.length ? `${incoming.length} waiting for you` : undefined}>
              {incoming.length ? (
                <ul className="people-rows">
                  {incoming.map(r => {
                    const u = userOf(state, r.fromUid);
                    return (
                      <li key={r.id} className="people-row">
                        <button type="button" className="people-row-main" onClick={() => openUser(u.uid)}>
                          <Avatar user={u} showStatus />
                          <span><b>{u.displayName}</b><small>@{u.username} · {timeAgo(r.createdAt)} ago</small></span>
                        </button>
                        <div className="people-row-actions">
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy === r.id} onClick={() => run(r.id, () => actions.respondFriendRequest(r.id, true), `You and ${u.displayName} are now friends.`)}><Check size={15} aria-hidden="true" /> Accept</button>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busy === r.id} onClick={() => run(r.id, () => actions.respondFriendRequest(r.id, false), 'Request declined.')}><X size={15} aria-hidden="true" /> Decline</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : <EmptyState compact icon={<Inbox size={20} />} title="No pending requests" body="New friend requests will appear here." />}
            </Panel>
            <Panel title="Sent" subtitle={outgoing.length ? `${outgoing.length} pending` : undefined}>
              {outgoing.length ? (
                <ul className="people-rows">
                  {outgoing.map(r => {
                    const u = userOf(state, r.toUid);
                    return (
                      <li key={r.id} className="people-row">
                        <button type="button" className="people-row-main" onClick={() => openUser(u.uid)}>
                          <Avatar user={u} showStatus />
                          <span><b>{u.displayName}</b><small>@{u.username} · sent {timeAgo(r.createdAt)} ago</small></span>
                        </button>
                        <div className="people-row-actions">
                          <Pill tone="muted"><Clock size={12} aria-hidden="true" /> Pending</Pill>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={!caps.cancelFriendRequest} title={caps.cancelFriendRequest ? undefined : 'Requires the cancelFriendRequest backend contract'} onClick={() => run(r.id, () => actions.cancelFriendRequest(r.id), 'Request cancelled.')}>Cancel</button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : <EmptyState compact icon={<Clock size={20} />} title="No sent requests" body={caps.cancelFriendRequest ? 'Requests you send appear here until they are answered.' : 'Outgoing requests are not yet listed by the backend.'} />}
            </Panel>
          </div>
        )}

        {tab === 'flames' && <FlamesTab />}

        {tab === 'find' && <FindPeople onOpen={openUser} />}
      </TabPanel>
    </div>
  );
}

/* ── Legend Flames tab (embedded from FlamesPage) ────────────────────────── */

function FlamesTab() {
  const { state, mode } = useStore();
  const { openShare } = useOverlays();
  const [filter, setFilter] = useState<'all' | 'needs' | 'risk' | 'out'>('all');
  const [historyFor, setHistoryFor] = useState<FlameStreak | null>(null);
  const [, tick] = useState(0);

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
  const msLeft = msUntilUtcMidnight();
  const resetLocal = new Date(Date.now() + msLeft).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const list = filter === 'needs' ? needsYou : filter === 'risk' ? atRisk : filter === 'out' ? out : active;
  const send = (friendId: string) => openShare({ target: { kind: 'direct', userId: friendId }, title: `Send media to ${userOf(state, friendId).displayName.split(' ')[0]}` });

  return (
    <div className="stack">
      <div className="stat-row">
        <div className="stat-tile static"><span className="stat-icon tone-orange" aria-hidden="true"><Flame size={18} /></span><small>Active flames</small><b>{active.length}</b><em>{out.length ? `${out.length} burned out` : 'None lost'}</em></div>
        <div className="stat-tile static"><span className="stat-icon tone-blue" aria-hidden="true"><Trophy size={18} /></span><small>Longest current</small><b>{longest}</b><em>days</em></div>
        <div className="stat-tile static"><span className="stat-icon tone-red" aria-hidden="true"><TriangleAlert size={18} /></span><small>At risk today</small><b>{atRisk.length}</b><em>{needsYou.length} need your media</em></div>
        {mode === 'demo' && <div className="stat-tile static"><span className="stat-icon tone-muted" aria-hidden="true"><DemoBadge /></span><small>Demo</small><b>Local</b><em>Simulated data</em></div>}
      </div>

      <div className={cx('cycle-banner', msLeft < 6 * 3_600_000 && atRisk.length > 0 && 'urgent')} role="status">
        <Hourglass size={18} aria-hidden="true" />
        <span>Today's cycle ends in <b>{countdown(msLeft)}</b> (at {resetLocal} your time).{atRisk.length > 0 && ` ${atRisk.length} flame${atRisk.length === 1 ? '' : 's'} need${atRisk.length === 1 ? 's' : ''} both contributions.`}</span>
      </div>

      <div className="toolbar">
        <Segmented<'all' | 'needs' | 'risk' | 'out'> label="Filter flames" value={filter} onChange={setFilter} options={[
          { value: 'all', label: `All (${active.length})` },
          { value: 'needs', label: `Needs you (${needsYou.length})` },
          { value: 'risk', label: `At risk (${atRisk.length})` },
          { value: 'out', label: `Out (${out.length})` },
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
                    {info.urgent && <p className="warn-text small" role="note"><TriangleAlert size={13} aria-hidden="true" /> Expires in {countdown(info.msLeft)}.</p>}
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

      <Panel title={<><ShieldCheck size={16} aria-hidden="true" /> How Legend Flames work</>} className="explainer">
        <ol className="rules">
          <li><b>Both people contribute.</b> You and your friend each send a photo, video or audio file to each other during the same daily cycle.</li>
          <li><b>Daily cycle.</b> Cycles reset at 00:00 UTC ({resetLocal} your time). If either of you misses a cycle, the flame goes out.</li>
          <li><b>Media only.</b> Text messages and reactions don't count. Moments don't count — flames are between two people.</li>
          <li><b>Fair by design.</b> Duplicate uploads and one-sided activity never inflate a streak.</li>
        </ol>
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

function FindPeople({ onOpen }: { onOpen: (uid: string) => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AppUser[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const me = state.me.uid;

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) { setResults(null); return; }
    setLoading(true);
    let cancelled = false;
    const t = setTimeout(() => {
      actions.searchUsers(term)
        .then(r => { if (!cancelled) setResults(r); })
        .catch(err => { if (!cancelled) { setResults([]); toast(errorMessage(err, 'Search failed.'), 'error'); } })
        .finally(() => { if (!cancelled) setLoading(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [query, actions, toast]);

  const relation = (uid: string) => {
    if (state.friendIds.includes(uid)) return 'friend';
    const r = state.requests.find(x => x.status === 'pending' && ((x.fromUid === me && x.toUid === uid) || (x.fromUid === uid && x.toUid === me)));
    if (!r) return 'none';
    return r.fromUid === me ? 'sent' : 'incoming';
  };

  const add = async (u: AppUser) => {
    setBusy(u.uid);
    try {
      await actions.sendFriendRequest(u.uid);
      toast(`Friend request sent to ${u.displayName}.`);
    } catch (err) {
      toast(errorMessage(err, 'Request could not be sent.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const hang = useHangout();
  const excluded = new Set([me, ...state.friendIds, ...state.blockedIds]);
  state.requests.filter(r => r.status === 'pending').forEach(r => { excluded.add(r.fromUid); excluded.add(r.toUid); });
  const suggestions = hang.available
    ? hang.suggestions.filter(p => !excluded.has(p.uid)).slice(0, 12).map(p => toAppUser(p, 'live', state.users[p.uid]))
    : suggestedUsers(state, 8);
  const list = (results ?? suggestions).filter(u => !state.blockedIds.includes(u.uid));

  return (
    <Panel title={results ? 'Search results' : 'Suggested for you'} subtitle={results ? undefined : hang.available ? 'Newest members of Legends Hangout' : 'People you may know'}>
      <SearchField value={query} onChange={setQuery} placeholder="Search by name or @username" label="Search users" autoFocus />
      {loading && <div className="list-loading"><Spinner label="Searching" /> Searching…</div>}
      {!loading && (
        list.length ? (
          <ul className="people-rows">
            {list.map(u => {
              const rel = relation(u.uid);
              return (
                <li key={u.uid} className="people-row">
                  <button type="button" className="people-row-main" onClick={() => onOpen(u.uid)}>
                    <Avatar user={u} showStatus />
                    <span><b>{u.displayName}</b><small>@{u.username}{u.bio ? ` · ${u.bio}` : ''}</small></span>
                  </button>
                  <div className="people-row-actions">
                    {rel === 'friend' && <Pill tone="green"><Check size={12} aria-hidden="true" /> Friends</Pill>}
                    {rel === 'sent' && <Pill tone="muted"><Clock size={12} aria-hidden="true" /> Requested</Pill>}
                    {rel === 'incoming' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('/friends/requests')}>Respond</button>}
                    {rel === 'none' && <button type="button" className="btn btn-primary btn-sm" disabled={busy === u.uid} onClick={() => add(u)}><UserPlus size={15} aria-hidden="true" /> Add</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState compact icon={<Search size={20} />} title={results ? `No one found for “${query}”` : 'No suggestions right now'} body={results ? 'Check the spelling or try their @username.' : 'Search for people by name.'} />
        )
      )}
    </Panel>
  );
}
