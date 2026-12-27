import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, ArrowLeft, BellOff, ChevronRight, EllipsisVertical, History, MessageCircle, MessageSquarePlus, Pin, Search, Shield, X } from 'lucide-react';
import { Avatar, CountBadge, DemoBadge, EmptyState, GroupAvatar, Segmented, Spinner } from '../components/ui';
import { FlameBadge } from '../features/flames/ChatFlame';
import { NotifyPrompt } from '../components/NotifyPrompt';
import { useToast } from '../components/feedback';
import { ChatView } from './ChatView';
import { conversationTitle, otherParticipant, useStore, userOf } from '../state/store';
import { onlineFriends, sortedConversations } from '../state/selectors';
import type { ChatConversation } from '../models';
import { navigate } from '../lib/router';
import { cx, errorMessage } from '../lib/util';
import { anchorOf, ignoreNextClick, type Anchor } from '../features/chat/ActionMenu';
import { ConversationMenu } from '../features/chat/ConversationMenu';
import { NewConversation } from '../features/chat/NewConversation';
import { Receipt } from '../features/chat/MessageRow';
import { highlight, listTime, summary } from '../features/chat/format';

type Filter = 'all' | 'unread' | 'groups';

export function MessagesPage({ conversationId }: { conversationId?: string }) {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [archivedView, setArchivedView] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ id: string; anchor: Anchor } | null>(null);
  const [history, setHistory] = useState<'idle' | 'loading' | 'done'>('idle');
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
  const all = useMemo(() => sortedConversations(state), [state]);
  const archived = all.filter(c => c.archived);
  const inbox = all.filter(c => !c.archived);
  const conversations = q
    ? all.filter(c => conversationTitle(state, c).toLowerCase().includes(q)
      || c.participantIds.some(p => p !== me && `${userOf(state, p).displayName} @${userOf(state, p).username}`.toLowerCase().includes(q)))
    : archivedView ? archived
    // The open chat stays listed while you read it under "Unread".
    : inbox.filter(c => (filter === 'unread' ? c.unreadCount > 0 || c.id === active?.id : filter === 'groups' ? c.kind === 'group' : true));

  const contacts = useMemo(() => {
    if (!q) return [];
    const chatting = new Set(all.filter(c => c.kind === 'direct').flatMap(c => c.participantIds));
    return state.friendIds.filter(id => !chatting.has(id) && !state.blockedIds.includes(id)).map(id => userOf(state, id))
      .filter(u => `${u.displayName} @${u.username}`.toLowerCase().includes(q));
  }, [state, all, q]);

  const messageHits = useMemo(() => {
    if (q.length < 2) return [];
    return all.flatMap(c => (state.messages[c.id] ?? [])
      .filter(m => !m.deletedAt && !m.systemEvent && !m.sticker && `${m.text ?? ''} ${m.attachment?.name ?? ''}`.toLowerCase().includes(q))
      .map(m => ({ c, m }))).sort((a, b) => b.m.createdAt - a.m.createdAt).slice(0, 40);
  }, [all, state.messages, q]);

  const unreadChats = inbox.filter(c => c.unreadCount > 0).length;
  const loading = state.sync.conversations === 'loading';
  const online = onlineFriends(state).filter(u => !state.blockedIds.includes(u.uid));

  const openDirect = (uid: string) => actions.startDirect(uid).then(id => navigate(`/messages/${id}`)).catch(err => toast(errorMessage(err, 'Could not open the chat.'), 'error'));
  const searchHistory = () => {
    setHistory('loading');
    actions.loadSearchHistory().then(() => setHistory('done')).catch(err => { setHistory('idle'); toast(errorMessage(err, 'Older messages could not be loaded.'), 'error'); });
  };
  const menuFor = menu && state.conversations.find(c => c.id === menu.id);

  return (
    <div className={cx('messages-page', active && 'has-active')}>
      {/* LEFT PANE: the chat list */}
      <aside className="convo-pane" aria-label="Chats">
        <header className="convo-head">
          <h1>Chats</h1>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}><MessageSquarePlus size={16} aria-hidden="true" /> New message</button>
        </header>

        <div className="convo-scroll">
          <div className="convo-toolbar">
            <label className="search-field">
              <span className="sr-only">Search chats, contacts and messages</span>
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setQuery(''); }} placeholder="Search chats and messages" />
              {query && <button type="button" className="search-clear" onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}
            </label>
            {!q && !archivedView && <Segmented<Filter> size="sm" label="Show" value={filter} onChange={setFilter} options={[
              { value: 'all', label: 'All' },
              { value: 'unread', label: unreadChats ? `Unread ${unreadChats}` : 'Unread' },
              { value: 'groups', label: 'Groups' },
            ]} />}
          </div>

          {!q && !archivedView && <NotifyPrompt />}

          {!q && !archivedView && filter === 'all' && online.length > 0 && (
            <section className="online-strip" aria-label="Online friends">
              {online.slice(0, 20).map(u => (
                <button key={u.uid} type="button" onClick={() => openDirect(u.uid)} aria-label={`Message ${u.displayName}, ${u.status === 'online' ? 'online' : u.status}`}>
                  <Avatar user={u} framed size="lg" showStatus />
                  <span>{u.displayName.split(' ')[0]}</span>
                </button>
              ))}
            </section>
          )}

          <div className="convo-list">
            {archivedView && !q && (
              <div className="archived-head">
                <button type="button" className="icon-btn" onClick={() => setArchivedView(false)} aria-label="Back to chats"><ArrowLeft size={19} /></button>
                <span><b>Archived</b><small>These chats don’t count toward your unread badge.</small></span>
              </div>
            )}
            {!archivedView && !q && filter === 'all' && archived.length > 0 && (
              <button type="button" className="archived-row" onClick={() => setArchivedView(true)}>
                <Archive size={18} aria-hidden="true" /><b>Archived</b>
                <span>{archived.some(c => c.unreadCount > 0) ? `${archived.filter(c => c.unreadCount > 0).length} unread` : archived.length}</span><ChevronRight size={16} aria-hidden="true" />
              </button>
            )}
            {loading && <div className="list-loading"><Spinner label="Loading chats" /> Loading…</div>}
            {state.sync.conversations === 'error' && <p className="form-error" role="alert">Could not load your chats. Check your connection.</p>}
            {q && conversations.length > 0 && <div className="list-heading">Chats</div>}
            {!loading && conversations.map(c => <ConversationRow key={c.id} conversation={c} selected={c.id === active?.id} query={query} onMenu={anchor => setMenu({ id: c.id, anchor })} menuOpen={menu?.id === c.id} />)}

            {contacts.length > 0 && <div className="list-heading">Contacts</div>}
            {contacts.map(u => (
              <button key={u.uid} type="button" className="convo-item" onClick={() => openDirect(u.uid)}>
                <Avatar user={u} framed showStatus />
                <span className="convo-text"><b>{highlight(u.displayName, query)}</b><small>@{u.username}</small></span>
              </button>
            ))}

            {messageHits.length > 0 && <div className="list-heading">Messages</div>}
            {messageHits.map(({ c, m }) => (
              <button key={m.id} type="button" className="hit-item" onClick={() => { setHighlightId(m.id); navigate(`/messages/${c.id}`); }}>
                <b>{conversationTitle(state, c)}</b>
                <time>{listTime(m.createdAt)}</time>
                <small className="clamp-2">{m.senderId === me ? 'You' : userOf(state, m.senderId).displayName.split(' ')[0]}: {highlight(m.text ?? m.attachment?.name ?? '', query)}</small>
              </button>
            ))}
            {q.length >= 2 && mode === 'live' && (history === 'done'
              ? <p className="muted small pad center">Searched up to 200 messages in each of your recent chats.</p>
              : <button type="button" className="btn btn-ghost btn-sm search-older" onClick={searchHistory} disabled={history === 'loading'}>{history === 'loading' ? <Spinner size={14} label="Loading older messages" /> : <History size={15} aria-hidden="true" />} Search older messages</button>)}

            {!loading && !conversations.length && !contacts.length && !messageHits.length && (
              <EmptyState compact icon={q ? <Search size={20} /> : <MessageCircle size={20} />}
                title={q ? `Nothing found for “${query.trim()}”` : archivedView ? 'No archived chats' : filter === 'unread' ? 'You’re all caught up' : filter === 'groups' ? 'No group chats yet' : 'No chats yet'}
                body={q || archivedView || filter === 'unread' ? undefined : filter === 'groups' ? 'Create a group from New message.' : 'Send your first message to a friend.'}
                action={q || archivedView || filter === 'unread' ? undefined : <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewOpen(true)}><MessageSquarePlus size={16} aria-hidden="true" /> New message</button>} />
            )}
          </div>
        </div>

        <div className="convo-foot">
          <Shield size={12} aria-hidden="true" />
          {mode === 'demo' ? <><span>Demo conversations</span> <DemoBadge /></> : 'Your conversations are private'}
        </div>
        <button type="button" className="new-message-fab" onClick={() => setNewOpen(true)}><MessageSquarePlus size={22} aria-hidden="true" /><span>New message</span></button>
      </aside>

      {/* RIGHT PANE: the open chat */}
      <div className="chat-pane">
        {active ? (
          <ChatView key={active.id} conversation={active} highlightId={highlightId} onHighlightDone={() => setHighlightId(null)} />
        ) : conversationId && !loading ? (
          <EmptyState icon={<MessageCircle size={26} />} title="Chat not found" body="It may have been removed." action={<a className="btn btn-ghost" href="#/messages">Back to chats</a>} />
        ) : (
          <div className="chat-placeholder">
            <span className="brand-mark brand-mark-lg" aria-hidden="true"><span>LH</span><i /></span>
            <h2>Your messages</h2>
            <p className="muted">Choose a chat, or start a new one.</p>
            <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}><MessageSquarePlus size={16} aria-hidden="true" /> New message</button>
          </div>
        )}
      </div>

      {newOpen && <NewConversation onClose={() => setNewOpen(false)} />}
      {menu && menuFor && <ConversationMenu conversation={menuFor} anchor={menu.anchor} isActive={menuFor.id === active?.id} onClose={() => setMenu(null)} />}
    </div>
  );
}

function ConversationRow({ conversation: c, selected, query, onMenu, menuOpen }: { conversation: ChatConversation; selected: boolean; query: string; onMenu: (anchor: Anchor) => void; menuOpen: boolean }) {
  const { state } = useStore();
  const me = state.me.uid;
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const other = otherParticipant(state, c);
  const members = c.participantIds.filter(p => p !== me).map(p => userOf(state, p));
  const typers = (state.typing[c.id] ?? []).filter(t => t !== me && !state.blockedIds.includes(t));
  const list = state.messages[c.id] ?? [];
  const last = list[list.length - 1];
  // The message itself is only known for chats with loaded messages; otherwise the saved preview is shown.
  const known = last && !last.systemEvent && last.createdAt >= c.updatedAt - 10_000 ? last : undefined;
  const mine = known?.senderId === me;
  const first = (uid: string) => userOf(state, uid).displayName.split(' ')[0];
  const release = () => { if (press.current) window.clearTimeout(press.current.timer); press.current = null; };

  return (
    <div className={cx('convo-row', menuOpen && 'menu-open')}
      onContextMenu={e => { e.preventDefault(); if (press.current) ignoreNextClick(); release(); onMenu({ x: e.clientX, y: e.clientY }); }}
      onPointerDown={e => {
        if (e.pointerType === 'mouse') return;
        const { clientX: x, clientY: y } = e;
        press.current = { x, y, timer: window.setTimeout(() => { press.current = null; ignoreNextClick(); navigator.vibrate?.(12); onMenu({ x, y }); }, 450) };
      }}
      onPointerMove={e => { const p = press.current; if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) release(); }}
      onPointerUp={release} onPointerCancel={release}>
      <a href={`#/messages/${c.id}`} className={cx('convo-item', selected && 'selected', c.unreadCount > 0 && 'unread')} aria-current={selected ? 'true' : undefined} draggable={false}>
        {other ? <Avatar user={other} framed size="lg" showStatus /> : <GroupAvatar conversation={c} members={members} size="lg" />}
        <span className="convo-text">
          <b>{highlight(conversationTitle(state, c), query)}</b>
          {typers.length > 0
            ? <small className="typing-text">{other ? 'typing…' : `${first(typers[0])} is typing…`}</small>
            : <small>{mine && !known.deletedAt && <Receipt status={known.status} showRead={state.settings.privacy.readReceipts} />}{known && c.kind === 'group' && !mine && `${first(known.senderId)}: `}{known?.failed ? 'Not sent' : known?.deletedAt ? summary(known) : c.preview || 'No messages yet'}</small>}
        </span>
        <span className="convo-meta">
          <time dateTime={new Date(c.updatedAt).toISOString()}>{listTime(c.updatedAt)}</time>
          <span className="convo-flags">
            {other && <FlameBadge friendId={other.uid} />}
            {c.muted && <BellOff size={13} role="img" aria-label="Muted" />}
            {c.pinned && <Pin size={13} role="img" aria-label="Pinned" />}
            <CountBadge count={c.unreadCount} />
          </span>
        </span>
      </a>
      <button type="button" className="icon-btn convo-more" onClick={e => onMenu(anchorOf(e.currentTarget))} aria-label={`Options for ${conversationTitle(state, c)}`} aria-haspopup="menu"><EllipsisVertical size={17} /></button>
    </div>
  );
}
