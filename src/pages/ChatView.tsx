import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  ArrowDown, ArrowLeft, BellOff, CheckCheck, ChevronDown, ChevronUp, CircleCheck, Clock, Copy, EllipsisVertical, Forward, Images, Info, Megaphone, Pencil, Pin, PinOff,
  Phone, Plus, Reply, Search, Shield, Trash2, Video, X,
} from 'lucide-react';
import type { ChatConversation, ChatMessage } from '../models';
import { Avatar, DemoBadge, GroupAvatar, Spinner, statusLabel } from '../components/ui';
import { Modal } from '../components/Modal';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { ConversationInfo } from './ConversationInfo';
import { conversationTitle, otherParticipant, useStore, userOf } from '../state/store';
import { cx, dayLabel, errorMessage } from '../lib/util';
import { navigate } from '../lib/router';
import { FlameButton } from '../features/flames/ChatFlame';
import { ActionMenu, MenuItem, anchorOf, type Anchor } from '../features/chat/ActionMenu';
import { ChatComposer, type ComposerHandle } from '../features/chat/Composer';
import { ConversationMenu } from '../features/chat/ConversationMenu';
import { EMOJI_GROUPS } from '../features/chat/ExpressionPanel';
import { ForwardDialog } from '../features/chat/ForwardDialog';
import { MessageRow } from '../features/chat/MessageRow';
import { useCalls } from '../features/calls/CallProvider';
import { summary } from '../features/chat/format';

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '😮', '😢', '👍'];
/** Messages shown at first, and added each time you scroll to the top. */
const PAGE = 80;
const NONE: ChatMessage[] = [];

export function ChatView({ conversation, highlightId, onHighlightDone }: { conversation: ChatConversation; highlightId?: string | null; onHighlightDone?: () => void }) {
  const { state, actions, caps, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const calls = useCalls();
  const me = state.me.uid;
  const id = conversation.id;
  const messages = state.messages[id] ?? NONE;
  const typers = (state.typing[id] ?? NONE as unknown as string[]).filter(t => t !== me && !state.blockedIds.includes(t));
  const other = otherParticipant(state, conversation);
  const members = conversation.participantIds.filter(p => p !== me).map(p => userOf(state, p));
  const title = conversationTitle(state, conversation);
  const loaded = conversation.source !== 'live' || !!state.loaded[id];
  const smooth: ScrollBehavior = state.settings.appearance.reduceMotion ? 'auto' : 'smooth';

  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [menu, setMenu] = useState<{ message: ChatMessage; anchor: Anchor } | null>(null);
  const [chatMenu, setChatMenu] = useState<Anchor | null>(null);
  const [forwarding, setForwarding] = useState<ChatMessage | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [atBottom, setAtBottom] = useState(true);
  const [seenCount, setSeenCount] = useState(messages.length);
  const [pinIndex, setPinIndex] = useState(0);

  const stream = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const composer = useRef<ComposerHandle>(null);
  const stick = useRef(true);
  const opened = useRef(false);
  const heightBefore = useRef<number | null>(null);
  const jumpTo = useRef<string | null>(null);

  // Where the unread messages begin, fixed at the moment the chat was opened.
  const [unread] = useState(() => {
    const count = conversation.unreadCount;
    if (!count) return null;
    if (conversation.source === 'live') return { since: state.prefs[id]?.lastReadAt ?? state.unreadSince ?? Infinity };
    const incoming = messages.filter(m => m.senderId !== me && !m.systemEvent);
    const first = incoming[Math.max(0, incoming.length - count)];
    return first ? { since: first.createdAt - 1 } : null;
  });
  const firstUnread = useMemo(() => (unread ? messages.find(m => m.senderId !== me && !m.systemEvent && m.createdAt > unread.since)?.id : undefined), [messages, unread, me]);

  const start = Math.max(0, messages.length - limit);
  const shown = messages.slice(start);
  // One section per day, so the day label can stick to the top while its messages scroll.
  const days = useMemo(() => {
    const out: { key: string; at: number; from: number; to: number }[] = [];
    messages.slice(start).forEach((m, i) => {
      const key = new Date(m.createdAt).toDateString();
      if (out[out.length - 1]?.key === key) out[out.length - 1].to = i + 1;
      else out.push({ key, at: m.createdAt, from: i, to: i + 1 });
    });
    return out;
  }, [messages, start]);

  // ── Scrolling ──────────────────────────────────────────────────────────────
  const toBottom = useCallback((behavior: ScrollBehavior = 'auto') => {
    const el = stream.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  const reveal = useCallback((msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (!el) return false;
    stick.current = false;
    el.scrollIntoView({ block: 'center', behavior: smooth });
    setFlash(msgId);
    window.setTimeout(() => setFlash(f => (f === msgId ? null : f)), 1600);
    return true;
  }, [smooth]);

  const jump = useCallback((msgId: string) => {
    if (reveal(msgId)) return;
    const index = messages.findIndex(m => m.id === msgId);
    if (index < 0) { toast('That message is no longer available.', 'info'); return; }
    jumpTo.current = msgId;
    setLimit(messages.length - index + 20);
  }, [messages, reveal, toast]);

  // First view: the first unread message, or the newest one.
  useLayoutEffect(() => {
    if (opened.current || !loaded) return;
    if (!messages.length) { opened.current = true; return; }
    if (firstUnread) {
      const index = messages.findIndex(m => m.id === firstUnread);
      if (messages.length - index > limit) { setLimit(messages.length - index + 20); return; }
      const mark = document.getElementById('first-unread');
      const el = stream.current;
      if (mark && el) { el.scrollTop = Math.max(0, mark.offsetTop - 70); stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }
    } else toBottom();
    opened.current = true;
  }, [loaded, messages, firstUnread, limit, toBottom]);

  // Stay at the newest message when something arrives, a photo finishes loading or the keyboard opens.
  useEffect(() => {
    if (!stream.current || !content.current) return;
    const ro = new ResizeObserver(() => { if (stick.current && opened.current) toBottom(); });
    ro.observe(stream.current);
    ro.observe(content.current);
    return () => ro.disconnect();
  }, [toBottom]);

  // After older messages are added above, keep what you were reading in place.
  useLayoutEffect(() => {
    const el = stream.current;
    if (el && heightBefore.current !== null) { el.scrollTop += el.scrollHeight - heightBefore.current; heightBefore.current = null; }
    if (jumpTo.current) { const target = jumpTo.current; jumpTo.current = null; reveal(target); }
  }, [limit, reveal]);

  const older = () => { if (start > 0 && heightBefore.current === null) { heightBefore.current = stream.current?.scrollHeight ?? null; setLimit(l => l + PAGE); } };
  const onScroll = () => {
    const el = stream.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    stick.current = bottom;
    setAtBottom(bottom);
    if (bottom) setSeenCount(messages.length);
    if (el.scrollTop < 160 && opened.current) older();
  };
  useEffect(() => { if (stick.current) setSeenCount(messages.length); }, [messages.length]);
  const newBelow = atBottom ? 0 : messages.slice(seenCount).filter(m => m.senderId !== me).length;

  // Phones: size the chat to the part of the screen above the keyboard.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const fit = () => { root.style.setProperty('--chat-h', `${vv.height}px`); root.style.setProperty('--chat-top', `${vv.offsetTop}px`); };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => { vv.removeEventListener('resize', fit); vv.removeEventListener('scroll', fit); root.style.removeProperty('--chat-h'); root.style.removeProperty('--chat-top'); };
  }, []);

  // ── Search in this chat (newest match first) ───────────────────────────────
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return messages.filter(m => !m.deletedAt && !m.systemEvent && (m.text?.toLowerCase().includes(q) || m.attachment?.name.toLowerCase().includes(q))).map(m => m.id).reverse();
  }, [messages, query]);
  useEffect(() => {
    if (matches.length) jump(matches[Math.min(matchIndex, matches.length - 1)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchIndex, matches.length, query]);

  useEffect(() => {
    if (!highlightId || !loaded) return;
    const t = window.setTimeout(() => { opened.current = true; jump(highlightId); onHighlightDone?.(); }, 80);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightId, loaded]);

  // ── Message actions ────────────────────────────────────────────────────────
  const clearContext = useCallback(() => { setReplyTo(null); setEditing(null); }, []);
  const reply = useCallback((m: ChatMessage) => { setEditing(null); setReplyTo(m); requestAnimationFrame(() => composer.current?.focus()); }, []);
  const edit = (m: ChatMessage) => { setReplyTo(null); setEditing(m); };
  useEffect(() => {
    const onEdit = (e: Event) => {
      const d = (e as CustomEvent<{ conversationId: string; messageId: string }>).detail;
      const m = d.conversationId === id && caps.editMessages ? messages.find(x => x.id === d.messageId) : undefined;
      if (m) edit(m);
    };
    window.addEventListener('chat:edit', onEdit);
    return () => window.removeEventListener('chat:edit', onEdit);
  }, [id, messages, caps.editMessages]);
  // A reply or edit can't outlive its message.
  useEffect(() => {
    const target = editing ?? replyTo;
    if (target && messages.find(m => m.id === target.id)?.deletedAt) clearContext();
  }, [messages, editing, replyTo, clearContext]);

  const remove = async (m: ChatMessage) => {
    const ok = await confirm({ title: 'Delete for everyone?', body: 'The message is replaced with “This message was deleted” for everyone in this chat.', confirmLabel: 'Delete', tone: 'danger' });
    if (ok) actions.deleteMessage(id, m.id).then(() => toast('Message deleted.')).catch(err => toast(errorMessage(err, 'Could not delete the message.'), 'error'));
  };
  const copy = async (m: ChatMessage) => {
    try { await navigator.clipboard.writeText(m.text ?? ''); toast('Copied.'); } catch { toast('Copy is not available in this browser.', 'error'); }
  };
  const react = useCallback((m: ChatMessage, emoji: string) => {
    actions.toggleReaction(id, m.id, emoji).catch(err => toast(errorMessage(err, 'Reaction failed.'), 'error'));
  }, [actions, id, toast]);
  const togglePin = (m: ChatMessage) => {
    actions.togglePinMessage(id, m.id).then(on => toast(on ? 'Message pinned.' : 'Message unpinned.')).catch(err => toast(errorMessage(err, 'Could not update the pinned messages.'), 'error'));
  };

  const pins = useMemo(() => (conversation.pinnedIds ?? []).map(p => messages.find(m => m.id === p)).filter((m): m is ChatMessage => !!m && !m.deletedAt).reverse(), [conversation.pinnedIds, messages]);
  const pin = pins.length ? pins[pinIndex % pins.length] : undefined;
  const announcement = conversation.announcement && conversation.announcement.at !== state.prefs[id]?.announcementSeenAt ? conversation.announcement : undefined;

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    composer.current?.addFiles(Array.from(e.dataTransfer.files));
  };

  const subtitle = typers.length
    ? other ? 'typing…' : `${typers.map(t => userOf(state, t).displayName.split(' ')[0]).join(', ')} ${typers.length > 1 ? 'are' : 'is'} typing…`
    : other
      ? statusLabel(other.status, other.lastSeenAt)
      : `${conversation.participantIds.length} members · ${members.slice(0, 3).map(m => m.displayName.split(' ')[0]).join(', ')}${members.length > 3 ? '…' : ''}`;
  const closeSearch = () => { setSearchOpen(false); setQuery(''); };
  const detailed = details ? messages.find(m => m.id === details) : undefined;

  return (
    <section className={cx('chat', dragging && 'dragging')} aria-label={`Conversation with ${title}`}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }} onDrop={onDrop}>
      <header className="chat-head">
        <button type="button" className="icon-btn chat-back" onClick={() => navigate('/messages')} aria-label="Back to chats"><ArrowLeft size={21} /></button>
        <button type="button" className="chat-identity" onClick={() => setInfoOpen(true)} aria-label={`${title}, ${subtitle}. Open ${other ? 'chat' : 'group'} info`}>
          {other ? <Avatar user={other} framed showStatus /> : <GroupAvatar conversation={conversation} members={members} />}
          <span>
            <b><span>{title}</span>{conversation.muted && <BellOff size={13} aria-label="Muted" />}</b>
            <small className={cx(typers.length > 0 ? 'typing-text' : other?.status === 'online' && 'online-text')}>{subtitle}</small>
          </span>
        </button>
        <div className="chat-actions">
          {other && <FlameButton key={other.uid} friendId={other.uid} />}
          {conversation.source === 'demo' && mode === 'live' && <DemoBadge />}
          {other && calls.ready === 'on' && state.friendIds.includes(other.uid) && !state.blockedIds.includes(other.uid) && (
            <>
              <button type="button" className="icon-btn" onClick={() => calls.start(other.uid, 'voice')} aria-label={`Call ${other.displayName}`}><Phone size={18} /></button>
              <button type="button" className="icon-btn" onClick={() => calls.start(other.uid, 'video')} aria-label={`Video call ${other.displayName}`}><Video size={20} /></button>
            </>
          )}
          <button type="button" className={cx('icon-btn chat-search-btn', searchOpen && 'active')} onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))} aria-label="Search in chat" aria-pressed={searchOpen}><Search size={19} /></button>
          <button type="button" className={cx('icon-btn', chatMenu && 'active')} onClick={e => setChatMenu(anchorOf(e.currentTarget))} aria-label="Chat options" aria-haspopup="menu"><EllipsisVertical size={19} /></button>
        </div>
      </header>

      {searchOpen && (
        <div className="chat-search" role="search">
          <Search size={15} aria-hidden="true" />
          <label className="sr-only" htmlFor="chat-search-input">Search messages in this chat</label>
          <input id="chat-search-input" autoFocus value={query} onChange={e => { setQuery(e.target.value); setMatchIndex(0); }} placeholder="Search this chat"
            onKeyDown={e => { if (e.key === 'Escape') closeSearch(); if (e.key === 'Enter' && matches.length) setMatchIndex(i => (i + (e.shiftKey ? -1 : 1) + matches.length) % matches.length); }} />
          <span className="muted small" aria-live="polite">{query ? (matches.length ? `${Math.min(matchIndex + 1, matches.length)} of ${matches.length}` : 'No matches') : ''}</span>
          <button type="button" className="icon-btn" disabled={!matches.length} onClick={() => setMatchIndex(i => (i + 1) % matches.length)} aria-label="Older match"><ChevronUp size={16} /></button>
          <button type="button" className="icon-btn" disabled={!matches.length} onClick={() => setMatchIndex(i => (i - 1 + matches.length) % matches.length)} aria-label="Newer match"><ChevronDown size={16} /></button>
          <button type="button" className="icon-btn" onClick={closeSearch} aria-label="Close search"><X size={16} /></button>
        </div>
      )}

      {announcement && (
        <div className="announce-bar" role="note" aria-label="Group announcement">
          <Megaphone size={17} aria-hidden="true" />
          <span><b>{announcement.by === me ? 'Your announcement' : `${userOf(state, announcement.by).displayName.split(' ')[0]}’s announcement`}</b><span className="clamp-2">{announcement.text}</span></span>
          <button type="button" className="icon-btn" onClick={() => actions.dismissAnnouncement(id)} aria-label="Hide announcement"><X size={16} /></button>
        </div>
      )}

      {pin && (
        <div className="pin-bar">
          <button type="button" className="pin-main" onClick={() => { jump(pin.id); setPinIndex(i => (i + 1) % pins.length); }}>
            <Pin size={15} aria-hidden="true" />
            <span><b>Pinned message{pins.length > 1 ? ` ${(pinIndex % pins.length) + 1} of ${pins.length}` : ''}</b><small className="clamp-1">{summary(pin)}</small></span>
          </button>
          {actions.canPin(conversation) && <button type="button" className="icon-btn" onClick={() => togglePin(pin)} aria-label="Unpin this message" title="Unpin"><PinOff size={16} /></button>}
        </div>
      )}

      <div className="chat-stream" ref={stream} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions" tabIndex={0} aria-label="Messages">
        <div className="chat-content" ref={content}>
          {start > 0
            ? <button type="button" className="btn btn-ghost btn-sm load-older" onClick={older}>Show earlier messages</button>
            : <div className="chat-privacy"><Shield size={13} aria-hidden="true" /> {conversation.source === 'live' ? 'Only people in this chat can see its messages.' : 'Demo conversation. Messages stay in this browser.'}</div>}
          {messages.length === 0 && !loaded && <div className="chat-empty"><Spinner label="Loading messages" /></div>}
          {messages.length === 0 && loaded && (
            <div className="chat-empty">
              {other ? <Avatar user={other} framed size="xl" /> : <GroupAvatar conversation={conversation} members={members} size="xl" />}
              <b>{title}</b>
              <span>No messages yet. Say hello to {other ? other.displayName.split(' ')[0] : 'the group'}.</span>
              <button type="button" className="btn btn-ghost" onClick={() => actions.sendMessage(id, { text: '👋' }).catch(err => toast(errorMessage(err, 'Message could not be sent.'), 'error'))}>Send a wave 👋</button>
            </div>
          )}
          {days.map(day => <div key={day.key} className="chat-day">
          <div className="day-sep"><span>{dayLabel(day.at)}</span></div>
          {shown.slice(day.from, day.to).map((m, n) => {
            const i = day.from + n;
            const prev = shown[i - 1];
            const next = shown[i + 1];
            const near = (a?: ChatMessage, b?: ChatMessage) => !!a && !!b && !a.systemEvent && !b.systemEvent && a.senderId === b.senderId && Math.abs(b.createdAt - a.createdAt) < 5 * 60_000 && new Date(a.createdAt).toDateString() === new Date(b.createdAt).toDateString();
            return (
              <Fragment key={m.id}>
                {m.id === firstUnread && <div className="unread-sep" id="first-unread"><span>New messages</span></div>}
                {m.systemEvent
                  ? <div className="system-line" id={`msg-${m.id}`}>{m.systemEvent}</div>
                  : <MessageRow message={m} conversation={conversation} grouped={near(prev, m) && m.id !== firstUnread} last={!near(m, next)}
                      quoted={m.replyToId ? messages.find(x => x.id === m.replyToId) : undefined} query={query} flash={flash === m.id} match={!!query && matches.includes(m.id)}
                      pinned={!!conversation.pinnedIds?.includes(m.id)} onMenu={(message, anchor) => setMenu({ message, anchor })} onReply={reply} onReact={react} onJump={jump} onOpenUser={openUser}
                      onRetry={x => actions.retryMessage(id, x.id).catch(err => toast(errorMessage(err, 'Still could not send.'), 'error'))} onDiscard={x => actions.discardFailed(id, x.id)} />}
              </Fragment>
            );
          })}
          </div>)}
          {typers.length > 0 && (
            <div className="msg theirs typing-row last">
              {!other && <span className="msg-avatar"><Avatar user={userOf(state, typers[0])} size="sm" /></span>}
              <div className="bubble typing-bubble" role="status" aria-label={`${userOf(state, typers[0]).displayName} is typing`}><i /><i /><i /></div>
            </div>
          )}
        </div>
      </div>

      {!atBottom && (
        <button type="button" className="jump-latest" onClick={() => toBottom(smooth)} aria-label={newBelow ? `${newBelow} new messages. Go to the newest` : 'Go to the newest message'}>
          <ArrowDown size={18} aria-hidden="true" />{newBelow > 0 && <span className="count-badge">{newBelow}</span>}
        </button>
      )}

      {dragging && <div className="drop-hint" aria-hidden="true"><Images size={30} /> Drop to send in this chat</div>}

      <ChatComposer ref={composer} conversation={conversation} placeholder={`Message ${title}`} replyTo={replyTo} editing={editing} onClearContext={clearContext}
        onSent={() => { stick.current = true; setAtBottom(true); requestAnimationFrame(() => toBottom(smooth)); }} />

      {menu && (
        <MessageMenu message={menu.message} anchor={menu.anchor} mine={menu.message.senderId === me} myReactions={Object.entries(menu.message.reactions ?? {}).filter(([, u]) => u.includes(me)).map(([e]) => e)}
          pinned={!!conversation.pinnedIds?.includes(menu.message.id)} canPin={actions.canPin(conversation)} canEdit={caps.editMessages} canDelete={caps.deleteMessages}
          onClose={() => setMenu(null)} onReact={react} onReply={reply} onForward={setForwarding} onCopy={copy} onPin={togglePin} onEdit={edit} onInfo={m => setDetails(m.id)} onDelete={remove} />
      )}
      {chatMenu && <ConversationMenu conversation={conversation} anchor={chatMenu} onClose={() => setChatMenu(null)} isActive onInfo={() => setInfoOpen(true)} onSearch={() => setSearchOpen(true)} />}
      {forwarding && <ForwardDialog message={forwarding} onClose={() => setForwarding(null)} />}
      {detailed && <MessageDetails message={detailed} conversation={conversation} onClose={() => setDetails(null)} />}
      {infoOpen && <ConversationInfo conversation={conversation} onClose={() => setInfoOpen(false)} onJump={m => { setInfoOpen(false); window.setTimeout(() => jump(m), 60); }} />}
    </section>
  );
}

type Act = (m: ChatMessage) => unknown;

function MessageMenu({ message: m, anchor, mine, myReactions, pinned, canPin, canEdit, canDelete, onClose, onReact, onReply, onForward, onCopy, onPin, onEdit, onInfo, onDelete }: {
  message: ChatMessage; anchor: Anchor; mine: boolean; myReactions: string[]; pinned: boolean; canPin: boolean; canEdit: boolean; canDelete: boolean;
  onClose: () => void; onReact: (m: ChatMessage, emoji: string) => void; onReply: Act; onForward: Act; onCopy: Act; onPin: Act; onEdit: Act; onInfo: Act; onDelete: Act;
}) {
  const [all, setAll] = useState(false);
  const run = (fn: Act) => () => { onClose(); fn(m); };
  const pick = (emoji: string) => { onClose(); onReact(m, emoji); };
  const button = (e: string) => <button key={e} type="button" role="menuitem" className={cx(myReactions.includes(e) && 'on')} onClick={() => pick(e)} aria-label={`${myReactions.includes(e) ? 'Remove' : 'React'} ${e}`}>{e}</button>;
  return (
    <ActionMenu title="Message" anchor={anchor} onClose={onClose} width={286}>
      {all ? (
        <div className="menu-reactions-all">{EMOJI_GROUPS.flatMap(g => g.emoji).map(button)}</div>
      ) : (
        <>
          <div className="menu-reactions" role="group" aria-label="React">
            {QUICK_REACTIONS.map(button)}
            <button type="button" role="menuitem" className="menu-more" onClick={() => setAll(true)} aria-label="More reactions"><Plus size={18} /></button>
          </div>
          <MenuItem icon={<Reply size={17} />} onClick={run(onReply)}>Reply</MenuItem>
          <MenuItem icon={<Forward size={17} />} onClick={run(onForward)}>Forward</MenuItem>
          {m.text && !m.sticker && <MenuItem icon={<Copy size={17} />} onClick={run(onCopy)}>Copy text</MenuItem>}
          {canPin && <MenuItem icon={pinned ? <PinOff size={17} /> : <Pin size={17} />} onClick={run(onPin)}>{pinned ? 'Unpin' : 'Pin'}</MenuItem>}
          {mine && m.text && !m.sticker && !m.announcement && canEdit && <MenuItem icon={<Pencil size={17} />} onClick={run(onEdit)}>Edit</MenuItem>}
          <MenuItem icon={<Info size={17} />} onClick={run(onInfo)}>Message info</MenuItem>
          {mine && canDelete && <MenuItem danger icon={<Trash2 size={17} />} onClick={run(onDelete)}>Delete for everyone</MenuItem>}
        </>
      )}
    </ActionMenu>
  );
}

/** When a message was sent and edited, who has read it, and who reacted. */
function MessageDetails({ message: m, conversation, onClose }: { message: ChatMessage; conversation: ChatConversation; onClose: () => void }) {
  const { state } = useStore();
  const me = state.me.uid;
  const mine = m.senderId === me;
  const receipts = state.settings.privacy.readReceipts;
  const others = conversation.participantIds.filter(p => p !== me);
  const read = m.status === 'read' && conversation.kind === 'direct' ? others : (m.readBy ?? []).filter(u => u !== me);
  const waiting = others.filter(u => !read.includes(u));
  const when = (ts: number) => new Date(ts).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const person = (uid: string, extra?: string) => <li key={uid + (extra ?? '')}><Avatar user={userOf(state, uid)} size="sm" /><b>{uid === me ? 'You' : userOf(state, uid).displayName}</b>{extra && <span>{extra}</span>}</li>;
  const reactions = Object.entries(m.reactions ?? {}).flatMap(([e, uids]) => uids.map(u => [e, u] as const));
  return (
    <Modal open onClose={onClose} title="Message info" size="sm" variant="sheet">
      <div className="stack msg-details">
        <p className="msg-details-text">{summary(m)}</p>
        <dl className="kv">
          <div><dt>From</dt><dd>{mine ? 'You' : userOf(state, m.senderId).displayName}</dd></div>
          <div><dt>Sent</dt><dd>{when(m.createdAt)}</dd></div>
          {m.editedAt && <div><dt>Edited</dt><dd>{when(m.editedAt)}</dd></div>}
        </dl>
        {mine && (receipts ? (
          <>
            {read.length > 0 && <section><h4><CheckCheck size={15} className="receipt read" aria-hidden="true" /> Read by</h4><ul className="detail-people">{read.map(u => person(u))}</ul></section>}
            {waiting.length > 0 && <section><h4>{m.status === 'sent' ? <Clock size={14} aria-hidden="true" /> : <CircleCheck size={14} aria-hidden="true" />} {m.status === 'sent' ? 'Sent, not delivered yet' : read.length ? 'Not read yet' : 'Delivered, not read yet'}</h4><ul className="detail-people">{waiting.map(u => person(u))}</ul></section>}
            <p className="muted small">People who turned off read receipts stay under “not read yet”.</p>
          </>
        ) : <p className="muted small">Read receipts are off in your settings, so you can’t see who has read your messages.</p>)}
        {reactions.length > 0 && <section><h4>Reactions</h4><ul className="detail-people">{reactions.map(([e, u]) => person(u, e))}</ul></section>}
      </div>
    </Modal>
  );
}
