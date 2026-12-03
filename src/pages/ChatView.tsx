import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import {
  ArrowDown, ArrowLeft, BellOff, Camera, Check, CheckCheck, ChevronDown, ChevronUp, Clock, Copy, Ellipsis, Flame, Info, Paperclip,
  Pencil, Reply, RotateCcw, Search, Send, Shield, Smile, Trash2, X, CircleAlert,
} from 'lucide-react';
import type { MediaKind } from '../types';
import type { ChatConversation, ChatMessage } from '../models';
import { Avatar, DemoBadge, GroupAvatar, Pill, ProgressBar, statusLabel } from '../components/ui';
import { FilePreview, KindIcon, MediaPickerButton, MediaView } from '../components/Media';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { ConversationInfo } from './ConversationInfo';
import { conversationTitle, isAbort, otherParticipant, useStore, userOf } from '../state/store';
import { clockTime, cx, dayLabel, errorMessage, formatBytes } from '../lib/util';
import { navigate } from '../lib/router';

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '😮', '😢', '👍'];
const EMOJI_PICKER = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😮', '😢', '🔥', '💙', '💚', '✨', '👏', '🙌', '👍', '💯', '🎉', '🎧', '🎮', '📸'];

export function highlight(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'));
  return parts.map((p, i) => (p.toLowerCase() === q.toLowerCase() ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>));
}

export function ChatView({ conversation, highlightId, onHighlightDone }: { conversation: ChatConversation; highlightId?: string | null; onHighlightDone?: () => void }) {
  const { state, actions, caps, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const messages = state.messages[conversation.id] ?? [];
  const typers = (state.typing[conversation.id] ?? []).filter(t => t !== me);
  const other = otherParticipant(state, conversation);
  const members = conversation.participantIds.filter(p => p !== me).map(p => userOf(state, p));
  const title = conversationTitle(state, conversation);
  const flame = other ? state.flames.find(f => f.friendId === other.uid && f.streakCount > 0) : undefined;

  const [draft, setDraft] = useState('');
  const [file, setFile] = useState<{ file: File; kind: MediaKind } | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [uploading, setUploading] = useState<number | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [matchIndex, setMatchIndex] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const [flash, setFlash] = useState<string | null>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const controller = useRef<AbortController | null>(null);
  const typingSent = useRef(0);

  // Reset composer when switching conversations.
  useEffect(() => {
    setDraft(''); setFile(null); setReplyTo(null); setEditing(null); setMenuFor(null); setSearchOpen(false); setQuery('');
    setAtBottom(true);
    return () => { actions.sendTyping(conversation.id, false); };
  }, [conversation.id, actions]);

  // Keep scrolled to the newest message when already at the bottom.
  useLayoutEffect(() => {
    const el = streamRef.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, typers.length, conversation.id]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return messages.filter(m => !m.deletedAt && (m.text?.toLowerCase().includes(q) || m.attachment?.name.toLowerCase().includes(q))).map(m => m.id);
  }, [messages, query]);

  const scrollToMessage = (id: string) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: state.settings.appearance.reduceMotion ? 'auto' : 'smooth' });
    setFlash(id);
    window.setTimeout(() => setFlash(f => (f === id ? null : f)), 1600);
  };

  useEffect(() => {
    if (matches.length) scrollToMessage(matches[Math.min(matchIndex, matches.length - 1)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchIndex, matches.length]);

  useEffect(() => {
    if (!highlightId) return;
    const t = window.setTimeout(() => { scrollToMessage(highlightId); onHighlightDone?.(); }, 80);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlightId]);

  const onScroll = () => {
    const el = streamRef.current;
    if (!el) return;
    setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  };

  const jumpToLatest = () => {
    const el = streamRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: state.settings.appearance.reduceMotion ? 'auto' : 'smooth' });
  };

  const onDraftChange = (value: string) => {
    setDraft(value);
    const now = Date.now();
    if (value && now - typingSent.current > 3000) {
      typingSent.current = now;
      actions.sendTyping(conversation.id, true);
    }
  };

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (editing) {
      try {
        actions.editMessage(conversation.id, editing.id, draft);
        setEditing(null);
        setDraft('');
      } catch (err) {
        toast(errorMessage(err, 'Could not edit message.'), 'error');
      }
      return;
    }
    const text = draft.trim();
    if (!text && !file) return;
    const pending = file;
    const reply = replyTo;
    setDraft('');
    setReplyTo(null);
    typingSent.current = 0;
    actions.sendTyping(conversation.id, false);
    setAtBottom(true);
    if (pending) {
      const ctrl = new AbortController();
      controller.current = ctrl;
      setUploading(0);
      try {
        await actions.sendMessage(conversation.id, { text, file: pending.file, replyToId: reply?.id }, { onProgress: setUploading, signal: ctrl.signal });
        setFile(current => (current === pending ? null : current));
      } catch (err) {
        if (isAbort(err)) {
          toast('Upload cancelled. Your attachment is still here.', 'info');
          setDraft(text);
          setReplyTo(reply);
        } else {
          setFile(current => (current === pending ? null : current));
          toast(errorMessage(err, 'Message could not be sent.'), 'error');
        }
      } finally {
        controller.current = null;
        setUploading(null);
      }
    } else {
      try {
        await actions.sendMessage(conversation.id, { text, replyToId: reply?.id });
      } catch (err) {
        toast(errorMessage(err, 'Message could not be sent. Tap Retry on the message.'), 'error');
      }
    }
    inputRef.current?.focus();
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
    if (e.key === 'Escape' && (editing || replyTo)) {
      setEditing(null); setReplyTo(null); setDraft('');
    }
  };

  const startEdit = (m: ChatMessage) => {
    setMenuFor(null);
    setReplyTo(null);
    setFile(null);
    setEditing(m);
    setDraft(m.text ?? '');
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const remove = async (m: ChatMessage) => {
    setMenuFor(null);
    const ok = await confirm({ title: 'Delete message?', body: 'It will be replaced with “This message was deleted” for everyone in this conversation.', confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    actions.deleteMessage(conversation.id, m.id);
    toast('Message deleted.');
  };

  const copy = async (m: ChatMessage) => {
    setMenuFor(null);
    try {
      await navigator.clipboard.writeText(m.text ?? '');
      toast('Copied to clipboard.');
    } catch {
      toast('Copy is not available in this browser.', 'error');
    }
  };

  const react = (m: ChatMessage, emoji: string) => {
    setMenuFor(null);
    actions.toggleReaction(conversation.id, m.id, emoji).catch(err => toast(errorMessage(err, 'Reaction failed.'), 'error'));
  };

  const lastMineId = [...messages].reverse().find(m => m.senderId === me && !m.systemEvent && !m.deletedAt)?.id;
  const showReceipts = state.settings.privacy.readReceipts;

  const subtitle = typers.length
    ? `${typers.map(t => userOf(state, t).displayName.split(' ')[0]).join(', ')} ${typers.length > 1 ? 'are' : 'is'} typing…`
    : other
      ? statusLabel(other.status, other.lastSeenAt)
      : `${conversation.participantIds.length} members · ${members.slice(0, 3).map(m => m.displayName.split(' ')[0]).join(', ')}${members.length > 3 ? '…' : ''}`;

  return (
    <section className="chat" aria-label={`Conversation with ${title}`}>
      <header className="chat-head">
        <button type="button" className="icon-btn chat-back" onClick={() => navigate('/messages')} aria-label="Back to conversations"><ArrowLeft size={20} /></button>
        <button type="button" className="chat-identity" onClick={() => (other ? openUser(other.uid) : setInfoOpen(true))}>
          {other ? <Avatar user={other} showStatus /> : <GroupAvatar conversation={conversation} members={members} />}
          <span>
            <b>{title} {conversation.muted && <BellOff size={13} aria-label="Muted" />}</b>
            <small className={cx(typers.length > 0 && 'typing-text')}>{subtitle}</small>
          </span>
        </button>
        <div className="chat-actions">
          {flame && <Pill tone="orange" title="Legend Flame streak"><Flame size={12} aria-hidden="true" /> {flame.streakCount}</Pill>}
          {conversation.source === 'demo' && mode === 'live' && <DemoBadge />}
          <button type="button" className={cx('icon-btn', searchOpen && 'active')} onClick={() => { setSearchOpen(v => !v); setQuery(''); }} aria-label="Search in conversation" aria-pressed={searchOpen}><Search size={18} /></button>
          <button type="button" className="icon-btn" onClick={() => setInfoOpen(true)} aria-label="Conversation info"><Info size={18} /></button>
        </div>
      </header>

      {searchOpen && (
        <div className="chat-search" role="search">
          <Search size={15} aria-hidden="true" />
          <label className="sr-only" htmlFor="chat-search-input">Search messages in this conversation</label>
          <input id="chat-search-input" autoFocus value={query} onChange={e => { setQuery(e.target.value); setMatchIndex(0); }} placeholder="Search this conversation" />
          <span className="muted small" aria-live="polite">{query ? (matches.length ? `${Math.min(matchIndex + 1, matches.length)} of ${matches.length}` : 'No matches') : ''}</span>
          <button type="button" className="icon-btn" disabled={!matches.length} onClick={() => setMatchIndex(i => (i - 1 + matches.length) % matches.length)} aria-label="Previous match"><ChevronUp size={16} /></button>
          <button type="button" className="icon-btn" disabled={!matches.length} onClick={() => setMatchIndex(i => (i + 1) % matches.length)} aria-label="Next match"><ChevronDown size={16} /></button>
          <button type="button" className="icon-btn" onClick={() => { setSearchOpen(false); setQuery(''); }} aria-label="Close search"><X size={16} /></button>
        </div>
      )}

      <div className="chat-stream" ref={streamRef} onScroll={onScroll} role="log" aria-live="polite" aria-relevant="additions">
        <div className="chat-privacy"><Shield size={13} aria-hidden="true" /> {conversation.source === 'live' ? 'Messages are visible only to conversation members.' : 'Demo conversation — messages stay in this browser.'}</div>
        {messages.length === 0 && (
          <div className="chat-empty">
            {other ? <Avatar user={other} size="xl" /> : <GroupAvatar conversation={conversation} members={members} size="xl" />}
            <b>Start the conversation</b>
            <span>Say hello to {other ? other.displayName.split(' ')[0] : conversation.name}.</span>
          </div>
        )}
        {messages.map((m, idx) => {
          const prevMsg = messages[idx - 1];
          const newDay = !prevMsg || new Date(prevMsg.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          if (m.systemEvent) {
            return (
              <Fragment key={m.id}>
                {newDay && <div className="day-sep"><span>{dayLabel(m.createdAt)}</span></div>}
                <div className="system-line" id={`msg-${m.id}`}>{m.systemEvent}</div>
              </Fragment>
            );
          }
          const mine = m.senderId === me;
          const sender = userOf(state, m.senderId);
          const grouped = !newDay && prevMsg && !prevMsg.systemEvent && prevMsg.senderId === m.senderId && m.createdAt - prevMsg.createdAt < 5 * 60_000;
          const quoted = m.replyToId ? messages.find(x => x.id === m.replyToId) : undefined;
          const reactions = Object.entries(m.reactions ?? {}).filter(([, u]) => u.length);
          return (
            <Fragment key={m.id}>
              {newDay && <div className="day-sep"><span>{dayLabel(m.createdAt)}</span></div>}
              <div id={`msg-${m.id}`} className={cx('msg', mine ? 'mine' : 'theirs', grouped && 'grouped', flash === m.id && 'flash', matches.includes(m.id) && 'match')}>
                {!mine && (grouped ? <span className="msg-avatar-spacer" /> : <button type="button" className="msg-avatar" onClick={() => openUser(sender.uid)} aria-label={`View ${sender.displayName}`}><Avatar user={sender} size="sm" /></button>)}
                <div className="msg-body">
                  {!mine && conversation.kind === 'group' && !grouped && <span className="msg-sender">{sender.displayName}</span>}
                  <div className="msg-row">
                    <div className={cx('bubble', Boolean(m.deletedAt) && 'deleted', m.failed && 'failed', m.attachment && !m.text && 'media-only')}>
                      {m.deletedAt ? <em>This message was deleted</em> : (
                        <>
                          {quoted && (
                            <button type="button" className="quote" onClick={() => scrollToMessage(quoted.id)}>
                              <b>{quoted.senderId === me ? 'You' : userOf(state, quoted.senderId).displayName}</b>
                              <span>{quoted.deletedAt ? 'Deleted message' : quoted.text ?? (quoted.mediaKind ? `${quoted.mediaKind === 'image' ? 'Photo' : quoted.mediaKind === 'video' ? 'Video' : 'Audio'}` : '')}</span>
                            </button>
                          )}
                          {m.momentReply && (
                            <div className="moment-ref">
                              {m.momentReply.preview ? <img src={m.momentReply.preview} alt="" /> : <span className="moment-ref-icon"><Camera size={14} aria-hidden="true" /></span>}
                              <small>{mine ? 'You replied to their Moment' : 'Replied to your Moment'}</small>
                            </div>
                          )}
                          {m.attachment && <MediaView url={m.attachment.url} kind={m.attachment.kind} name={m.attachment.name} />}
                          {m.text && <p>{highlight(m.text, query)}</p>}
                        </>
                      )}
                    </div>
                    {!m.deletedAt && !m.failed && m.status !== 'sending' && (
                      <div className="msg-tools">
                        <button type="button" className="icon-btn msg-more" onClick={() => setMenuFor(menuFor === m.id ? null : m.id)} aria-label="Message actions" aria-haspopup="menu" aria-expanded={menuFor === m.id}>
                          <Ellipsis size={16} />
                        </button>
                        {menuFor === m.id && (
                          <MessageMenu
                            onClose={() => setMenuFor(null)}
                            mine={mine}
                            reactions={QUICK_REACTIONS}
                            onReact={e => react(m, e)}
                            onReply={() => { setMenuFor(null); setEditing(null); setReplyTo(m); inputRef.current?.focus(); }}
                            onCopy={m.text ? () => copy(m) : undefined}
                            onEdit={mine && m.text && caps.editMessages ? () => startEdit(m) : undefined}
                            onDelete={mine && caps.deleteMessages ? () => remove(m) : undefined}
                            liveNote={mine && !caps.editMessages ? 'Editing and deleting need backend contracts that are not available yet.' : undefined}
                          />
                        )}
                      </div>
                    )}
                  </div>
                  {reactions.length > 0 && (
                    <div className="reactions">
                      {reactions.map(([emoji, uids]) => (
                        <button key={emoji} type="button" className={cx('reaction', uids.includes(me) && 'mine')} onClick={() => react(m, emoji)} title={uids.map(u => (u === me ? 'You' : userOf(state, u).displayName)).join(', ')} aria-pressed={uids.includes(me)} aria-label={`${emoji} ${uids.length}. ${uids.includes(me) ? 'Remove your reaction' : 'Add reaction'}`}>
                          <span aria-hidden="true">{emoji}</span> {uids.length}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="msg-meta">
                    {m.failed ? (
                      <span className="msg-failed" role="alert">
                        <CircleAlert size={12} aria-hidden="true" /> Not sent
                        <button type="button" className="link-btn" onClick={() => actions.retryMessage(conversation.id, m.id).catch(err => toast(errorMessage(err, 'Still could not send.'), 'error'))}><RotateCcw size={11} aria-hidden="true" /> Retry</button>
                        <button type="button" className="link-btn" onClick={() => actions.discardFailed(conversation.id, m.id)}>Delete</button>
                      </span>
                    ) : (
                      <>
                        <time dateTime={new Date(m.createdAt).toISOString()}>{clockTime(m.createdAt)}</time>
                        {m.editedAt && !m.deletedAt && <span>· edited</span>}
                        {mine && <Receipt status={m.status} showRead={showReceipts} />}
                      </>
                    )}
                  </div>
                  {mine && m.id === lastMineId && conversation.kind === 'group' && showReceipts && (m.readBy?.length ?? 0) > 0 && (
                    <div className="seen-by">Seen by {m.readBy!.filter(u => u !== me).map(u => userOf(state, u).displayName.split(' ')[0]).join(', ')}</div>
                  )}
                </div>
              </div>
            </Fragment>
          );
        })}
        {typers.length > 0 && (
          <div className="msg theirs typing-row" aria-live="polite">
            <span className="msg-avatar"><Avatar user={userOf(state, typers[0])} size="sm" /></span>
            <div className="bubble typing-bubble" aria-label={`${userOf(state, typers[0]).displayName} is typing`}><i /><i /><i /></div>
          </div>
        )}
      </div>

      {!atBottom && (
        <button type="button" className="jump-latest" onClick={jumpToLatest}><ArrowDown size={15} aria-hidden="true" /> Latest</button>
      )}

      <form className="composer" onSubmit={submit}>
        {(replyTo || editing) && (
          <div className="composer-context">
            {editing ? <Pencil size={14} aria-hidden="true" /> : <Reply size={14} aria-hidden="true" />}
            <span>
              <b>{editing ? 'Editing message' : `Replying to ${replyTo!.senderId === me ? 'yourself' : userOf(state, replyTo!.senderId).displayName}`}</b>
              <small className="clamp-1">{(editing ?? replyTo)!.text ?? 'Attachment'}</small>
            </span>
            <button type="button" className="icon-btn" onClick={() => { setReplyTo(null); if (editing) { setEditing(null); setDraft(''); } }} aria-label={editing ? 'Cancel editing' : 'Cancel reply'}><X size={16} /></button>
          </div>
        )}
        {file && (
          <div className="attachment-tray">
            <FilePreview file={file.file} kind={file.kind} className="tray-preview" />
            <div className="tray-info">
              <b><KindIcon kind={file.kind} size={13} /> {file.file.name}</b>
              <small>{formatBytes(file.file.size)} · {file.file.type}</small>
              {uploading !== null && (
                <div className="tray-progress">
                  <ProgressBar value={uploading} label="Upload progress" />
                  <span>{uploading}%</span>
                </div>
              )}
              {uploading === null && <small className="muted">Add a caption below, then send.</small>}
            </div>
            {uploading !== null
              ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => controller.current?.abort()}>Cancel</button>
              : <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Remove attachment"><X size={16} /></button>}
          </div>
        )}
        <div className="composer-row">
          <MediaPickerButton
            className="icon-btn composer-btn"
            label="Attach photo, video or audio"
            onPick={(f, kind) => { setEditing(null); setFile({ file: f, kind }); inputRef.current?.focus(); }}
            onError={msg => toast(msg, 'error')}
            disabled={Boolean(editing) || uploading !== null}
          >
            <Paperclip size={19} />
          </MediaPickerButton>
          <div className="composer-input">
            <label className="sr-only" htmlFor={`composer-${conversation.id}`}>Message {title}</label>
            <textarea
              id={`composer-${conversation.id}`}
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={e => onDraftChange(e.target.value)}
              onKeyDown={onKeyDown}
              onBlur={() => actions.sendTyping(conversation.id, false)}
              placeholder={file ? 'Add a caption…' : `Message ${other ? other.displayName.split(' ')[0] : conversation.name ?? ''}…`}
              maxLength={4000}
            />
            <div className="emoji-wrap">
              <button type="button" className="icon-btn" onClick={() => setEmojiOpen(v => !v)} aria-label="Insert emoji" aria-expanded={emojiOpen} aria-haspopup="true"><Smile size={18} /></button>
              {emojiOpen && (
                <div className="emoji-pop" role="group" aria-label="Emoji" onKeyDown={e => e.key === 'Escape' && setEmojiOpen(false)}>
                  {EMOJI_PICKER.map(e => (
                    <button key={e} type="button" onClick={() => { setDraft(d => d + e); setEmojiOpen(false); inputRef.current?.focus(); }} aria-label={`Insert ${e}`}>{e}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <button type="submit" className="send-btn" aria-label={editing ? 'Save edit' : 'Send message'} disabled={uploading !== null || (!draft.trim() && !file)}>
            {editing ? <Check size={18} /> : <Send size={17} />}
          </button>
        </div>
      </form>

      {infoOpen && <ConversationInfo conversation={conversation} onClose={() => setInfoOpen(false)} />}
    </section>
  );
}

function Receipt({ status, showRead }: { status: ChatMessage['status']; showRead: boolean }) {
  if (status === 'sending') return <span className="receipt" aria-label="Sending"><Clock size={12} /></span>;
  if (status === 'sent') return <span className="receipt" aria-label="Sent"><Check size={13} /></span>;
  if (status === 'read' && showRead) return <span className="receipt read" aria-label="Read"><CheckCheck size={14} /></span>;
  return <span className="receipt" aria-label="Delivered"><CheckCheck size={14} /></span>;
}

function MessageMenu({ onClose, mine, reactions, onReact, onReply, onCopy, onEdit, onDelete, liveNote }: {
  onClose: () => void;
  mine: boolean;
  reactions: string[];
  onReact: (e: string) => void;
  onReply: () => void;
  onCopy?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  liveNote?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDoc), 0);
    return () => { window.clearTimeout(t); document.removeEventListener('mousedown', onDoc); };
  }, [onClose]);
  return (
    <div ref={ref} className={cx('msg-menu', mine ? 'left' : 'right')} role="menu" aria-label="Message actions" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
      <div className="menu-reactions" role="group" aria-label="React">
        {reactions.map(e => <button key={e} type="button" role="menuitem" onClick={() => onReact(e)} aria-label={`React ${e}`}>{e}</button>)}
      </div>
      <button type="button" role="menuitem" onClick={onReply}><Reply size={15} aria-hidden="true" /> Reply</button>
      {onCopy && <button type="button" role="menuitem" onClick={onCopy}><Copy size={15} aria-hidden="true" /> Copy text</button>}
      {onEdit && <button type="button" role="menuitem" onClick={onEdit}><Pencil size={15} aria-hidden="true" /> Edit</button>}
      {onDelete && <button type="button" role="menuitem" className="danger-text" onClick={onDelete}><Trash2 size={15} aria-hidden="true" /> Delete</button>}
      {liveNote && <p className="menu-note">{liveNote}</p>}
    </div>
  );
}
