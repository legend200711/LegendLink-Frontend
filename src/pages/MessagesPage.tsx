import { useEffect, useMemo, useState } from 'react';
import { BellOff, Camera, MessageCircle, MessageSquarePlus, Plus, Search, Shield, Users } from 'lucide-react';
import { Avatar, CountBadge, DemoBadge, EmptyState, GroupAvatar, Segmented, Spinner } from '../components/ui';
import { Modal } from '../components/Modal';
import { PeoplePicker } from '../components/PeoplePicker';
import { useToast } from '../components/feedback';
import { ChatView, highlight } from './ChatView';
import { conversationTitle, otherParticipant, useStore, userOf } from '../state/store';
import { sortedConversations, storyGroups, hasUnseen, onlineFriends } from '../state/selectors';
import type { AppUser } from '../models';
import { navigate } from '../lib/router';
import { cx, errorMessage, timeAgo } from '../lib/util';
import { useOverlays } from '../components/overlays';

type Filter = 'all' | 'unread' | 'groups';

export function MessagesPage({ conversationId }: { conversationId?: string }) {
  const { state, actions, mode } = useStore();
  const { openShare, openStories } = useOverlays();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [newOpen, setNewOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const me = state.me.uid;
  const active = state.conversations.find(c => c.id === conversationId);

  // Mark the open conversation active (read receipts, unread reset, live listeners).
  useEffect(() => {
    actions.openConversation(active ? active.id : null);
  }, [active?.id, actions]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => actions.openConversation(null), [actions]);

  // Full-screen conversation on phones.
  useEffect(() => {
    document.body.dataset.chatOpen = active ? 'true' : 'false';
    return () => { delete document.body.dataset.chatOpen; };
  }, [active]);

  const q = query.trim().toLowerCase();
  const conversations = useMemo(() => sortedConversations(state).filter(c => {
    if (filter === 'unread' && c.unreadCount === 0) return false;
    if (filter === 'groups' && c.kind !== 'group') return false;
    if (!q) return true;
    return conversationTitle(state, c).toLowerCase().includes(q) || c.preview.toLowerCase().includes(q);
  }), [state, filter, q]);

  const messageHits = useMemo(() => {
    if (q.length < 2) return [];
    const hits: { convId: string; msgId: string; text: string; senderId: string; createdAt: number }[] = [];
    for (const c of state.conversations) {
      for (const m of state.messages[c.id] ?? []) {
        if (!m.deletedAt && !m.systemEvent && m.text?.toLowerCase().includes(q)) hits.push({ convId: c.id, msgId: m.id, text: m.text, senderId: m.senderId, createdAt: m.createdAt });
      }
    }
    return hits.sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  }, [state.conversations, state.messages, q]);

  const unreadTotal = state.conversations.reduce((n, c) => n + c.unreadCount, 0);
  const loading = state.sync.conversations === 'loading';

  // Stories data for the rail
  const groups = useMemo(() => storyGroups(state), [state]);
  const myMoments = state.moments.filter(m => m.ownerId === me && m.expiresAt > Date.now());
  const online = onlineFriends(state);

  return (
    <div className={cx('messages-page', active && 'has-active')}>
      {/* LEFT PANE — Inbox */}
      <aside className="convo-pane" aria-label="Conversations">

        {/* Story strip — Moments */}
        <div className="inbox-stories">
          <div className="story-rail">
            {/* Add Moment button */}
            <button
              type="button"
              className="story-chip add"
              onClick={() => myMoments.length
                ? openStories([{ ownerId: me, moments: [...myMoments].reverse() }], 0)
                : openShare({ target: { kind: 'moment' }, title: 'New Moment' })}
            >
              <span className={cx('story-ring', myMoments.length ? 'seen mine' : 'empty')}>
                <Avatar user={state.me} size="md" />
                {!myMoments.length && <i className="story-plus" aria-hidden="true"><Plus size={10} /></i>}
              </span>
              <b>{myMoments.length ? 'You' : 'Add'}</b>
            </button>
            {/* Friends' moments */}
            {groups.map((g, idx) => {
              const owner = userOf(state, g.ownerId);
              return (
                <button type="button" key={g.ownerId} className="story-chip" onClick={() => openStories(groups, idx)} aria-label={`View ${owner.displayName}'s Moment${hasUnseen(state, g) ? ', new' : ''}`}>
                  <span className={cx('story-ring', hasUnseen(state, g) ? 'unseen' : 'seen')}>
                    <Avatar user={owner} size="md" />
                  </span>
                  <b>{owner.displayName.split(' ')[0]}</b>
                </button>
              );
            })}
          </div>
        </div>

        {/* Online friends strip */}
        {online.length > 0 && !q && (
          <div className="inbox-online-strip">
            <span className="online-label">Online now</span>
            <div className="online-mini-rail">
              {online.slice(0, 8).map(u => (
                <button key={u.uid} type="button" className="online-mini" onClick={() => navigate(`/friends`)}>
                  <Avatar user={u} size="sm" showStatus />
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Search + filter */}
        <div className="convo-toolbar">
          <label className="search-field">
            <span className="sr-only">Search conversations and messages</span>
            <Search size={15} aria-hidden="true" />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search…" />
          </label>
          <Segmented<Filter> size="sm" label="Filter" value={filter} onChange={setFilter} options={[
            { value: 'all', label: 'All' },
            { value: 'unread', label: unreadTotal ? `Unread (${unreadTotal})` : 'Unread' },
            { value: 'groups', label: 'Groups' },
          ]} />
        </div>

        {/* Conversation list */}
        <div className="convo-list">
          {loading && <div className="list-loading"><Spinner label="Loading conversations" /> Loading…</div>}
          {state.sync.conversations === 'error' && <p className="form-error" role="alert">Could not load conversations. Check your connection.</p>}
          {!loading && conversations.map(c => {
            const other = otherParticipant(state, c);
            const members = c.participantIds.filter(p => p !== me).map(p => userOf(state, p));
            const typing = (state.typing[c.id] ?? []).length > 0;
            return (
              <a key={c.id} href={`#/messages/${c.id}`} className={cx('convo-item', c.id === active?.id && 'selected', c.unreadCount > 0 && 'unread')} aria-current={c.id === active?.id ? 'true' : undefined}>
                <div className="convo-avatar-wrap">
                  {other ? <Avatar user={other} showStatus /> : <GroupAvatar conversation={c} members={members} />}
                </div>
                <span className="convo-text">
                  <b>{q ? highlight(conversationTitle(state, c), query) : conversationTitle(state, c)}</b>
                  <small className={cx(typing && 'typing-text')}>{typing ? 'typing…' : c.preview || 'No messages yet'}</small>
                </span>
                <span className="convo-meta">
                  <time>{timeAgo(c.updatedAt)}</time>
                  {c.muted ? <BellOff size={12} aria-label="Muted" /> : <CountBadge count={c.unreadCount} />}
                </span>
              </a>
            );
          })}
          {!loading && conversations.length === 0 && (
            <EmptyState compact icon={<MessageCircle size={20} />}
              title={q ? 'No conversations match' : filter === 'unread' ? 'No unread conversations' : filter === 'groups' ? 'No group conversations' : 'No conversations yet'}
              body={q ? undefined : 'Start one with the + button.'}
            />
          )}

          {messageHits.length > 0 && (
            <div className="message-hits">
              <div className="list-heading">Messages</div>
              {messageHits.map(h => {
                const c = state.conversations.find(x => x.id === h.convId)!;
                return (
                  <button key={h.msgId} type="button" className="hit-item" onClick={() => { setHighlightId(h.msgId); navigate(`/messages/${h.convId}`); }}>
                    <b>{conversationTitle(state, c)}</b>
                    <small className="clamp-2">{h.senderId === me ? 'You' : userOf(state, h.senderId).displayName.split(' ')[0]}: {highlight(h.text, query)}</small>
                    <time>{timeAgo(h.createdAt)}</time>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="convo-foot">
          <Shield size={12} aria-hidden="true" />
          {mode === 'demo' ? <><span>Demo conversations</span> <DemoBadge /></> : 'Your conversations are private'}
        </div>

        {/* FAB — New conversation */}
        <button type="button" className="inbox-fab" onClick={() => setNewOpen(true)} aria-label="New conversation">
          <MessageSquarePlus size={22} aria-hidden="true" />
        </button>
      </aside>

      {/* RIGHT PANE — Active chat */}
      <div className="chat-pane">
        {active ? (
          <ChatView conversation={active} highlightId={highlightId} onHighlightDone={() => setHighlightId(null)} />
        ) : conversationId && !loading ? (
          <EmptyState icon={<MessageCircle size={26} />} title="Conversation not found" body="It may have been removed." action={<a className="btn btn-ghost" href="#/messages">Back to messages</a>} />
        ) : (
          <div className="chat-placeholder">
            <span className="brand-mark brand-mark-lg" aria-hidden="true"><span>LH</span><i /></span>
            <h2>Every conversation has a story.</h2>
            <p className="muted">Select a conversation or start a new one.</p>
            <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
              <MessageSquarePlus size={16} aria-hidden="true" /> New conversation
            </button>
          </div>
        )}
      </div>

      {newOpen && <NewConversation onClose={() => setNewOpen(false)} />}
    </div>
  );
}

function NewConversation({ onClose }: { onClose: () => void }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const [tab, setTab] = useState<'direct' | 'group'>('direct');
  const [selected, setSelected] = useState<string[]>([]);
  const [members, setMembers] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<AppUser[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);

  useEffect(() => {
    const term = search.trim();
    if (term.length < 2) { setResults(null); return; }
    setSearching(true);
    let cancelled = false;
    const t = setTimeout(() => {
      actions.searchUsers(term)
        .then(r => { if (!cancelled) setResults(r); })
        .catch(err => { if (!cancelled) { setResults([]); toast(errorMessage(err, 'Search failed.'), 'error'); } })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [search, actions, toast]);

  const startDirect = async () => {
    if (!selected[0]) return;
    setBusy(true);
    try {
      const id = await actions.startDirect(selected[0]);
      onClose();
      navigate(`/messages/${id}`);
    } catch (err) {
      toast(errorMessage(err, 'Could not start the conversation.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const createGroup = async () => {
    if (name.trim().length < 2) { toast('Give your group a name (at least 2 characters).', 'error'); return; }
    if (members.length < 2) { toast('Choose at least 2 friends for a group.', 'error'); return; }
    setBusy(true);
    try {
      const id = await actions.createGroup(name, members);
      onClose();
      navigate(`/messages/${id}`);
      toast(`${name.trim()} created.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not create the group.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const pool = results ?? friends;

  return (
    <Modal
      open
      onClose={onClose}
      title="New conversation"
      size="md"
      variant="sheet"
      footer={tab === 'direct'
        ? <button type="button" className="btn btn-primary" onClick={startDirect} disabled={!selected[0] || busy}><MessageCircle size={16} aria-hidden="true" /> Start chat</button>
        : <button type="button" className="btn btn-primary" onClick={createGroup} disabled={busy || !caps.groups || members.length < 2 || name.trim().length < 2}><Users size={16} aria-hidden="true" /> Create group</button>}
    >
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'direct'} className={cx('tab', tab === 'direct' && 'active')} onClick={() => setTab('direct')}>Direct message</button>
        <button role="tab" aria-selected={tab === 'group'} className={cx('tab', tab === 'group' && 'active')} onClick={() => setTab('group')}>Group</button>
      </div>
      <div className="stack" style={{ marginTop: 12 }}>
        {tab === 'direct' ? (
          <>
            <label className="search-field">
              <span className="sr-only">Search all Legends Hangout users</span>
              <Search size={16} aria-hidden="true" />
              <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or @username" />
            </label>
            <div className="list-heading">{results ? (searching ? 'Searching…' : `${results.length} result${results.length === 1 ? '' : 's'}`) : 'Your friends'}</div>
            <PeoplePicker label="Choose a person" people={pool} selected={selected} onChange={setSelected} emptyText={results ? 'No users found.' : 'No friends yet. Search for people above.'} maxHeight={300} />
          </>
        ) : caps.groups ? (
          <>
            <label className="field"><span>Group name</span><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Midnight Crew" maxLength={60} data-autofocus /></label>
            <div className="list-heading">Members · {members.length} selected</div>
            <PeoplePicker multiple label="Group members" people={friends} selected={members} onChange={setMembers} emptyText="Add friends to create a group." maxHeight={260} />
          </>
        ) : (
          <EmptyState icon={<Users size={22} />} title="Group chats aren't connected yet" body="Groups are available in demo mode." />
        )}
      </div>
    </Modal>
  );
}
