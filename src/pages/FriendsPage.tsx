import { useEffect, useMemo, useState } from 'react';
import { Check, Clock, Inbox, MessageCircle, Search, UserMinus, UserPlus, Users, X } from 'lucide-react';
import type { AppUser } from '../models';
import { Avatar, EmptyState, PageHeader, Panel, Pill, SearchField, Spinner, TabPanel, Tabs, statusLabel } from '../components/ui';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { toAppUser, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { suggestedUsers } from '../state/selectors';
import { navigate } from '../lib/router';
import { errorMessage, timeAgo } from '../lib/util';
import { FlameStreaksTab } from '../features/flames/FlameStreaks';
import { FlameWalletTab } from '../features/flames/FlameWallet';

type Tab = 'friends' | 'flames' | 'wallet' | 'requests' | 'find';

export function FriendsPage({ tab: routeTab, sub }: { tab?: string; sub?: string[] }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const tab: Tab = routeTab === 'requests' || routeTab === 'find' || routeTab === 'flames' || routeTab === 'wallet' ? routeTab : 'friends';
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
      <PageHeader eyebrow="YOUR PEOPLE" title="Friends" subtitle={`${state.friendIds.length} friends · ${onlineCount} online now`} />
      <Tabs idBase="friends" label="Friends sections" value={tab} onChange={setTab} tabs={[
        { value: 'friends', label: 'Friends', count: undefined },
        { value: 'flames', label: 'Flame Streaks', count: undefined },
        { value: 'wallet', label: 'Flame Wallet', count: undefined },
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
                          <Avatar user={u} framed showStatus />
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
                  <EmptyState icon={<Users size={24} />} title={filter ? 'No friends match' : 'No friends yet'} body={filter ? 'Try another name.' : 'Use the Find people tab to send a request.'} />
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
                          <Avatar user={u} framed showStatus />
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
                          <Avatar user={u} framed showStatus />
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

        {tab === 'flames' && <FlameStreaksTab />}

        {tab === 'wallet' && <FlameWalletTab sub={sub} />}

        {tab === 'find' && <FindPeople onOpen={openUser} />}
      </TabPanel>
    </div>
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
                    <Avatar user={u} framed showStatus />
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
