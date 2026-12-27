import { useRef, type MouseEvent, type PointerEvent } from 'react';
import { Ban, Camera, Check, CheckCheck, CircleAlert, Clock, Ellipsis, Forward, Megaphone, Pin, Reply, RotateCcw, SmilePlus } from 'lucide-react';
import type { ChatConversation, ChatMessage } from '../../models';
import { Avatar } from '../../components/ui';
import { MediaView } from '../../components/Media';
import { StickerArt } from '../stickers/StickerArt';
import { isGif, useStore, userOf } from '../../state/store';
import { clockTime, cx } from '../../lib/util';
import { AudioPlayer } from './AudioPlayer';
import type { Anchor } from './ActionMenu';
import { anchorOf, ignoreNextClick } from './ActionMenu';
import { MessageText, isJumbo, summary } from './format';

export function Receipt({ status, showRead }: { status: ChatMessage['status']; showRead: boolean }) {
  if (status === 'sending') return <span className="receipt" role="img" aria-label="Sending"><Clock size={12} /></span>;
  if (status === 'sent') return <span className="receipt" role="img" aria-label="Sent"><Check size={14} /></span>;
  if (status === 'read' && showRead) return <span className="receipt read" role="img" aria-label="Read"><CheckCheck size={15} /></span>;
  return <span className="receipt" role="img" aria-label="Delivered"><CheckCheck size={15} /></span>;
}

const LONG_PRESS = 420;
const SWIPE = 52;

export function MessageRow({ message: m, conversation, grouped, last, quoted, query, flash, match, pinned, onMenu, onReply, onReact, onJump, onOpenUser, onRetry, onDiscard }: {
  message: ChatMessage; conversation: ChatConversation;
  /** Follows a message from the same person. */
  grouped: boolean;
  /** Last in a run from the same person: carries the avatar and the bubble tail. */
  last: boolean;
  quoted?: ChatMessage; query: string; flash: boolean; match: boolean; pinned: boolean;
  onMenu: (m: ChatMessage, anchor: Anchor) => void; onReply: (m: ChatMessage) => void; onReact: (m: ChatMessage, emoji: string) => void;
  onJump: (id: string) => void; onOpenUser: (uid: string) => void; onRetry: (m: ChatMessage) => void; onDiscard: (m: ChatMessage) => void;
}) {
  const { state } = useStore();
  const row = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; y: number; timer: number; dx: number; swiping: boolean } | null>(null);
  const me = state.me.uid;
  const mine = m.senderId === me;
  const sender = userOf(state, m.senderId);
  const ready = !m.deletedAt && !m.failed && m.status !== 'sending';
  const reactions = Object.entries(m.reactions ?? {}).filter(([, u]) => u.length);
  const jumbo = !m.attachment && !quoted && !m.sticker && isJumbo(m.text);
  const bare = !m.deletedAt && (jumbo || !!m.sticker);
  const showSender = !mine && conversation.kind === 'group' && !grouped;
  const announcement = m.announcement && conversation.adminIds.includes(m.senderId);
  const mediaOnly = !!m.attachment && m.attachment.kind !== 'audio' && !m.text && !quoted;

  // Touch: hold for the menu, swipe right to reply.
  const settle = () => { const el = row.current; if (el) { el.style.transform = ''; el.classList.remove('swiping', 'will-reply'); } };
  const end = (reply: boolean) => {
    const p = press.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    press.current = null;
    settle();
    if (reply && p.swiping && p.dx >= SWIPE) onReply(m);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || !ready || (e.target as HTMLElement).closest('input, video')) return;
    const { clientX: x, clientY: y } = e;
    press.current = { x, y, dx: 0, swiping: false, timer: window.setTimeout(() => { if (press.current && !press.current.swiping) { press.current = null; ignoreNextClick(); navigator.vibrate?.(12); onMenu(m, { x, y }); } }, LONG_PRESS) };
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = press.current;
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.swiping) {
      if (Math.abs(dy) > 10 || dx < -10) { end(false); return; }
      if (dx < 10) return;
      p.swiping = true;
      window.clearTimeout(p.timer);
      row.current?.classList.add('swiping');
    }
    p.dx = Math.min(72, dx);
    if (row.current) { row.current.style.transform = `translateX(${p.dx}px)`; row.current.classList.toggle('will-reply', p.dx >= SWIPE); }
  };
  const onContextMenu = (e: MouseEvent) => {
    if (!ready || (e.target as HTMLElement).closest('a') || (window.getSelection()?.toString() && window.matchMedia('(pointer: fine)').matches)) return;
    e.preventDefault();
    if (press.current) { window.clearTimeout(press.current.timer); press.current = null; ignoreNextClick(); }
    onMenu(m, { x: e.clientX, y: e.clientY });
  };

  const meta = (
    <span className="msg-meta">
      {pinned && <Pin size={11} aria-label="Pinned" role="img" />}
      {m.editedAt && !m.deletedAt && <span>edited</span>}
      <time dateTime={new Date(m.createdAt).toISOString()} title={new Date(m.createdAt).toLocaleString()}>{clockTime(m.createdAt)}</time>
      {mine && !m.deletedAt && <Receipt status={m.status} showRead={state.settings.privacy.readReceipts} />}
    </span>
  );

  return (
    <div id={`msg-${m.id}`} ref={row} className={cx('msg', mine ? 'mine' : 'theirs', grouped && 'grouped', last && 'last', flash && 'flash', match && 'match', reactions.length > 0 && 'has-reactions')}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => end(true)} onPointerCancel={() => end(false)} onContextMenu={onContextMenu}>
      <span className="swipe-reply" aria-hidden="true"><Reply size={17} /></span>
      {!mine && conversation.kind === 'group' && (last
        ? <button type="button" className="msg-avatar" onClick={() => onOpenUser(sender.uid)} aria-label={`View ${sender.displayName}`}><Avatar user={sender} framed size="sm" /></button>
        : <span className="msg-avatar-spacer" />)}
      <div className="msg-body">
        {showSender && <button type="button" className={cx('msg-sender', `tone-${sender.color}`)} onClick={() => onOpenUser(sender.uid)}>{sender.displayName}</button>}
        <div className="msg-row">
          <div className={cx('bubble', !!m.deletedAt && 'deleted', m.failed && 'failed', mediaOnly && 'media-only', bare && 'bare', announcement && 'announcement')}>
            {m.deletedAt ? <em><Ban size={14} aria-hidden="true" /> {mine ? 'You deleted this message' : 'This message was deleted'}</em> : (
              <>
                {announcement && <span className="msg-label"><Megaphone size={13} aria-hidden="true" /> Announcement</span>}
                {m.forwarded && <span className="msg-label subtle"><Forward size={13} aria-hidden="true" /> Forwarded</span>}
                {quoted && (
                  <button type="button" className="quote" onClick={() => onJump(quoted.id)}>
                    <b>{quoted.senderId === me ? 'You' : userOf(state, quoted.senderId).displayName}</b>
                    <span>{summary(quoted)}</span>
                  </button>
                )}
                {m.replyToId && !quoted && <span className="quote missing"><span>Original message isn’t available</span></span>}
                {m.momentReply && (
                  <div className="moment-ref">
                    {m.momentReply.preview ? <img src={m.momentReply.preview} alt="" /> : <span className="moment-ref-icon"><Camera size={14} aria-hidden="true" /></span>}
                    <small>{mine ? 'You replied to their Moment' : 'Replied to your Moment'}</small>
                  </div>
                )}
                {m.attachment && (m.attachment.kind === 'audio'
                  ? <AudioPlayer url={m.attachment.url} name={m.attachment.name} voice={m.voice} durationMs={m.durationMs} peaks={m.peaks} />
                  : <span className="msg-media"><MediaView url={m.attachment.url} kind={m.attachment.kind} name={m.attachment.name} />{isGif(m) && <i className="gif-tag" aria-hidden="true">GIF</i>}</span>)}
                {m.sticker ? <StickerArt id={m.sticker} fallback={m.text} /> : jumbo ? <p className="jumbo">{m.text}</p> : m.text && <p className="msg-text"><MessageText text={m.text} query={query} /></p>}
              </>
            )}
            {!m.failed && meta}
          </div>
          {ready && (
            <div className="msg-tools">
              <button type="button" className="icon-btn" onClick={() => onReply(m)} aria-label="Reply" title="Reply"><Reply size={16} /></button>
              <button type="button" className="icon-btn" onClick={e => onMenu(m, anchorOf(e.currentTarget))} aria-label="Message actions" aria-haspopup="menu" title="React and more"><SmilePlus size={16} className="tool-react" /><Ellipsis size={16} className="tool-more" /></button>
            </div>
          )}
        </div>
        {reactions.length > 0 && (
          <div className="reactions">
            {reactions.map(([emoji, uids]) => (
              <button key={emoji} type="button" className={cx('reaction', uids.includes(me) && 'mine')} onClick={() => onReact(m, emoji)} title={uids.map(u => (u === me ? 'You' : userOf(state, u).displayName)).join(', ')} aria-pressed={uids.includes(me)} aria-label={`${emoji} ${uids.length}. ${uids.includes(me) ? 'Remove your reaction' : 'Add reaction'}`}>
                <span aria-hidden="true">{emoji}</span>{uids.length > 1 && uids.length}
              </button>
            ))}
          </div>
        )}
        {m.failed && (
          <span className="msg-failed" role="alert">
            <CircleAlert size={12} aria-hidden="true" /> Not sent
            <button type="button" className="link-btn" onClick={() => onRetry(m)}><RotateCcw size={11} aria-hidden="true" /> Retry</button>
            <button type="button" className="link-btn" onClick={() => onDiscard(m)}>Delete</button>
          </span>
        )}
      </div>
    </div>
  );
}
