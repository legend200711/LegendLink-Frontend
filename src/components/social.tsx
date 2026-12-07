/**
 * Shared building blocks for social surfaces (home posts, comments, community channels):
 * composer with photo/video/audio + emoji, reaction bar, emoji picker, @mention rendering.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ImagePlus, Send, Smile, SmilePlus, X, CornerUpLeft } from 'lucide-react';
import type { MediaKind } from '../types';
import { FilePreview, MediaPickerButton } from './Media';
import { ProgressBar, Spinner } from './ui';
import { useToast } from './feedback';
import { cx, errorMessage } from '../lib/util';

export const EMOJIS = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😮', '😢', '🔥', '💙', '💚', '✨', '👏', '🙌', '👍', '💯', '🎉', '🎧', '🎮', '📸', '👑', '⚡', '🚀', '🙏'];
export const QUICK_REACTIONS = ['💙', '🔥', '😂', '😮', '👏', '👑'];

/** Popover emoji grid. Closes on pick, Escape or outside click. */
export function EmojiPicker({ onPick, label = 'Insert emoji', icon, className, options = EMOJIS }: { onPick: (emoji: string) => void; label?: string; icon?: ReactNode; className?: string; options?: string[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);
  return (
    <div className={cx('emoji-wrap', className)} ref={ref}>
      <button type="button" className="icon-btn" onClick={() => setOpen(v => !v)} aria-label={label} aria-expanded={open} aria-haspopup="true">
        {icon ?? <Smile size={18} aria-hidden="true" />}
      </button>
      {open && (
        <div className="emoji-pop" role="group" aria-label={label} onKeyDown={e => e.key === 'Escape' && setOpen(false)}>
          {options.map(e => (
            <button key={e} type="button" onClick={() => { onPick(e); setOpen(false); }} aria-label={e}>{e}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Reaction chips plus an "add reaction" picker. */
export function ReactionBar({ reactions, me, onToggle, nameOf, disabled }: {
  reactions: Record<string, string[]>; me: string; onToggle: (emoji: string) => void; nameOf: (uid: string) => string; disabled?: boolean;
}) {
  const entries = Object.entries(reactions).filter(([, u]) => u.length);
  return (
    <div className="reaction-bar">
      {entries.map(([emoji, uids]) => (
        <button
          key={emoji} type="button" className={cx('reaction', uids.includes(me) && 'mine')} onClick={() => onToggle(emoji)} disabled={disabled}
          title={uids.map(u => (u === me ? 'You' : nameOf(u))).join(', ')} aria-pressed={uids.includes(me)}
          aria-label={`${emoji} ${uids.length}. ${uids.includes(me) ? 'Remove your reaction' : 'Add reaction'}`}
        >
          <span aria-hidden="true">{emoji}</span> {uids.length}
        </button>
      ))}
      {!disabled && <EmojiPicker onPick={onToggle} label="Add reaction" icon={<SmilePlus size={16} aria-hidden="true" />} options={[...QUICK_REACTIONS, ...EMOJIS.filter(e => !QUICK_REACTIONS.includes(e))]} className="reaction-add" />}
    </div>
  );
}

/** Text with @mentions highlighted and links made clickable. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(@[a-zA-Z0-9_]{3,30}|https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (/^@[a-zA-Z0-9_]{3,30}$/.test(p)) return <span key={i} className="mention">{p}</span>;
        if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="inline-link">{p}</a>;
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

export interface ComposerSubmit { text: string; file?: File; kind?: MediaKind }

/**
 * Message/post composer. `onSubmit` receives text and an optional file plus an
 * upload progress callback; the composer resets only after it resolves.
 */
export function Composer({ placeholder, onSubmit, allowMedia = true, mediaKinds, maxLength = 4000, disabled, disabledText, replyTo, onCancelReply, submitLabel = 'Send', multiline = true, autoFocus, compact, extra }: {
  placeholder: string;
  onSubmit: (input: ComposerSubmit, onProgress: (pct: number) => void) => Promise<void>;
  allowMedia?: boolean;
  /** Limit attachments to these kinds (default: photos, videos and audio). */
  mediaKinds?: MediaKind[];
  maxLength?: number;
  disabled?: boolean;
  disabledText?: string;
  replyTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
  submitLabel?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  compact?: boolean;
  extra?: ReactNode;
}) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [file, setFile] = useState<{ file: File; kind: MediaKind } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { if (replyTo) inputRef.current?.focus(); }, [replyTo]);

  if (disabled) return <div className="composer-locked">{disabledText ?? 'You can’t post here.'}</div>;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (busy || (!text.trim() && !file)) return;
    setBusy(true);
    setProgress(0);
    try {
      await onSubmit({ text: text.trim(), file: file?.file, kind: file?.kind }, setProgress);
      setText('');
      setFile(null);
    } catch (err) {
      toast(errorMessage(err, 'Could not send. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className={cx('composer-x', compact && 'compact')} onSubmit={submit}>
      {replyTo && (
        <div className="composer-reply">
          <CornerUpLeft size={14} aria-hidden="true" />
          <span>Replying to <b>{replyTo.name}</b>: {replyTo.text}</span>
          <button type="button" className="icon-btn" onClick={onCancelReply} aria-label="Cancel reply"><X size={14} /></button>
        </div>
      )}
      {file && (
        <div className="composer-file">
          <FilePreview file={file.file} kind={file.kind} className="composer-file-preview" />
          {busy ? <ProgressBar value={progress} label="Uploading" /> : (
            <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Remove attachment"><X size={16} /></button>
          )}
        </div>
      )}
      <div className="composer-row">
        {allowMedia && (
          <MediaPickerButton className="icon-btn" kinds={mediaKinds} label={mediaKinds ? `Add ${mediaKinds.map(k => (k === 'image' ? 'photo' : k)).join(' or ')}` : 'Add photo, video or audio'} onPick={(f, kind) => setFile({ file: f, kind })} onError={m => toast(m, 'error')} disabled={busy}>
            <ImagePlus size={19} aria-hidden="true" />
          </MediaPickerButton>
        )}
        {extra}
        <textarea
          ref={inputRef}
          className="composer-input"
          rows={1}
          value={text}
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={maxLength}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && (!multiline || !('ontouchstart' in window))) { e.preventDefault(); submit(); }
          }}
          disabled={busy}
        />
        <EmojiPicker onPick={em => { setText(t => t + em); inputRef.current?.focus(); }} />
        <button type="submit" className="send-btn" disabled={busy || (!text.trim() && !file)} aria-label={submitLabel}>
          {busy ? <Spinner size={16} label="Sending" /> : <Send size={17} aria-hidden="true" />}
        </button>
      </div>
    </form>
  );
}
