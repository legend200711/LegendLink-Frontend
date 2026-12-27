import { Fragment, type ReactNode } from 'react';
import type { ChatMessage } from '../../models';
import { stickerById } from '../stickers/catalog';
import { isGif } from '../../state/store';
import { DAY, clockTime } from '../../lib/util';

/** Chat list time: 14:05 today, Yesterday, weekday this week, otherwise the date. */
export function listTime(ts: number, now = Date.now()): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(ts)) / DAY);
  if (days <= 0) return clockTime(ts);
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(ts).toLocaleDateString([], { weekday: 'short' });
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function highlight(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'));
  return parts.map((p, i) => (p.toLowerCase() === q.toLowerCase() ? <mark key={i}>{p}</mark> : <Fragment key={i}>{p}</Fragment>));
}

/** Message text: links open, @mentions stand out, search matches are marked. */
export function MessageText({ text, query }: { text: string; query: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>"]+|@[a-zA-Z0-9_]{3,30}\b)/g).map((part, i) => {
        if (/^https?:\/\//.test(part)) {
          // Punctuation that ends the sentence isn't part of the link.
          const url = part.replace(/[.,!?;:)\]]+$/, '');
          return <Fragment key={i}><a href={url} target="_blank" rel="noopener noreferrer" className="msg-link">{highlight(url, query)}</a>{part.slice(url.length)}</Fragment>;
        }
        if (/^@[a-zA-Z0-9_]{3,30}$/.test(part)) return <span key={i} className="msg-mention">{highlight(part, query)}</span>;
        return <Fragment key={i}>{highlight(part, query)}</Fragment>;
      })}
    </>
  );
}

/** One line that describes any message (quotes, pinned bar, forward dialog). */
export function summary(m: ChatMessage): string {
  if (m.deletedAt) return 'Deleted message';
  if (m.sticker) return `${stickerById(m.sticker)?.emoji ?? m.text ?? ''} Sticker`.trim();
  if (m.voice) return `Voice message${m.durationMs ? ` · ${duration(m.durationMs)}` : ''}`;
  if (m.text) return m.text;
  if (isGif(m)) return 'GIF';
  return m.attachment?.kind === 'video' ? 'Video' : m.attachment?.kind === 'audio' ? m.attachment.name : m.attachment ? 'Photo' : '';
}

/** One to three emoji on their own are shown large. */
export function isJumbo(text?: string): boolean {
  if (!text || text.length > 24) return false;
  return /^(?:\p{Extended_Pictographic}(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic})*\s*){1,3}$/u.test(text);
}
