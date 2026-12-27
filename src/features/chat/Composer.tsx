import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
import { AudioLines, Camera, Check, Images, Mic, Pencil, Plus, Reply, Send, Smile, Sticker, X } from 'lucide-react';
import type { MediaKind } from '../../types';
import type { ChatConversation, ChatMessage } from '../../models';
import { ProgressBar } from '../../components/ui';
import { FilePreview, KindIcon } from '../../components/Media';
import { useToast } from '../../components/feedback';
import { isAbort, useStore, userOf } from '../../state/store';
import { normalizeMediaFile, validateMedia } from '../../lib/media';
import { cx, errorMessage, formatBytes } from '../../lib/util';
import { ActionMenu, MenuItem, anchorOf, type Anchor } from './ActionMenu';
import { ExpressionPanel } from './ExpressionPanel';
import { VoiceRecorderBar } from './VoiceRecorderBar';
import { canRecord, type VoiceClip } from './voice';
import { summary } from './format';

interface Queued { file: File; kind: MediaKind }
interface Upload { index: number; total: number; progress: number; abort: AbortController }
export interface ComposerHandle { addFiles: (files: File[]) => void; focus: () => void }

/** Unsent text survives switching chats. */
const drafts = new Map<string, string>();
const MAX_FILES = 10;
const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

export const ChatComposer = forwardRef<ComposerHandle, {
  conversation: ChatConversation;
  placeholder: string;
  replyTo: ChatMessage | null;
  editing: ChatMessage | null;
  onClearContext: () => void;
  onSent: () => void;
}>(function ChatComposer({ conversation, placeholder, replyTo, editing, onClearContext, onSent }, handle) {
  const { state, actions } = useStore();
  const toast = useToast();
  const id = conversation.id;
  const me = state.me.uid;
  const [text, setText] = useState(() => drafts.get(id) ?? '');
  const [files, setFiles] = useState<Queued[]>([]);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [panel, setPanel] = useState(false);
  const [recording, setRecording] = useState(false);
  const [attach, setAttach] = useState<Anchor | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const audioInput = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const typingSent = useRef(0);
  const [touch] = useState(isTouch);

  const stopTyping = () => { if (typingSent.current) { typingSent.current = 0; actions.sendTyping(id, false); } };
  useEffect(() => () => { actions.sendTyping(id, false); }, [id, actions]);

  // Editing borrows the text box; the unsent draft comes back afterwards.
  useEffect(() => {
    if (editing) { setText(editing.text ?? ''); setPanel(false); requestAnimationFrame(() => { const el = input.current; el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); }); }
    else setText(drafts.get(id) ?? '');
  }, [editing, id]);
  useEffect(() => { if (replyTo) input.current?.focus(); }, [replyTo]);

  // Grow with the text where the browser doesn't do it (field-sizing).
  useEffect(() => {
    const el = input.current;
    if (!el || CSS.supports('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 130)}px`;
  }, [text]);

  useEffect(() => {
    if (!panel) return;
    const outside = (e: Event) => { if (!panelRef.current?.contains(e.target as Node)) setPanel(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [panel]);

  const change = (value: string) => {
    setText(value);
    if (editing) return;
    if (value) drafts.set(id, value); else drafts.delete(id);
    if (!value.trim()) { stopTyping(); return; }
    if (Date.now() - typingSent.current > 3000) { typingSent.current = Date.now(); actions.sendTyping(id, true); }
  };

  const addFiles = (picked: File[]) => {
    if (!picked.length) return;
    if (editing) onClearContext();
    const ok: Queued[] = [];
    picked.forEach(p => {
      const file = normalizeMediaFile(p);
      const check = validateMedia(file);
      if (check.ok) ok.push({ file, kind: check.kind }); else toast(check.error, 'error');
    });
    setFiles(current => {
      if (current.length + ok.length > MAX_FILES) toast(`You can send up to ${MAX_FILES} files at a time.`, 'info');
      return [...current, ...ok].slice(0, MAX_FILES);
    });
    if (ok.length && !touch) input.current?.focus();
  };
  useImperativeHandle(handle, () => ({ addFiles, focus: () => input.current?.focus() }));

  const failed = (err: unknown) => toast(errorMessage(err, 'Message could not be sent. Tap Retry on the message.'), 'error');

  const sendFiles = async (queue: Queued[], caption: string, replyToId?: string) => {
    const abort = new AbortController();
    for (let i = 0; i < queue.length; i++) {
      const show = (progress: number) => setUpload({ index: i + 1, total: queue.length, progress, abort });
      show(0);
      try {
        await actions.sendMessage(id, { text: i === 0 ? caption : '', file: queue[i].file, replyToId: i === 0 ? replyToId : undefined }, { onProgress: show, signal: abort.signal });
      } catch (err) {
        if (isAbort(err)) {
          setFiles(current => [...queue.slice(i), ...current].slice(0, MAX_FILES));
          if (i === 0 && caption) { drafts.set(id, caption); setText(t => t || caption); }
          toast('Upload cancelled. Your files are still here.', 'info');
          break;
        }
        failed(err);
      }
    }
    setUpload(null);
  };

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const value = text.trim();
    if (editing) {
      if (!value) { toast('A message can’t be empty. Delete it instead.', 'error'); return; }
      onClearContext();
      actions.editMessage(id, editing.id, value).catch(err => toast(errorMessage(err, 'Could not edit the message.'), 'error'));
      return;
    }
    if (!value && !files.length) return;
    if (files.length && upload) { toast('Wait for the current upload to finish.', 'info'); return; }
    const replyToId = replyTo?.id;
    setText('');
    drafts.delete(id);
    stopTyping();
    onClearContext();
    if (files.length) { const queue = files; setFiles([]); sendFiles(queue, value, replyToId); }
    else actions.sendMessage(id, { text: value, replyToId }).catch(failed);
    onSent();
    input.current?.focus();
  };

  const sendNow = (draft: Parameters<typeof actions.sendMessage>[1]) => {
    actions.sendMessage(id, { ...draft, replyToId: replyTo?.id }).catch(failed);
    onClearContext();
    setPanel(false);
    onSent();
  };
  const sendVoice = (clip: VoiceClip) => { setRecording(false); sendNow({ file: clip.file, voice: { durationMs: clip.durationMs, peaks: clip.peaks } }); };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); }
    if (e.key === 'Escape' && (editing || replyTo)) { e.preventDefault(); onClearContext(); }
    if (e.key === 'ArrowUp' && !text && !editing) {
      const last = [...(state.messages[id] ?? [])].reverse().find(m => m.senderId === me && m.text && !m.sticker && !m.deletedAt && !m.failed && m.status !== 'sending');
      if (last) { e.preventDefault(); onEditLast(last); }
    }
  };
  const onEditLast = (m: ChatMessage) => window.dispatchEvent(new CustomEvent('chat:edit', { detail: { conversationId: id, messageId: m.id } }));

  const onPaste = (e: ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length) { e.preventDefault(); addFiles(pasted); }
  };
  const insert = (emoji: string) => {
    const el = input.current;
    const from = el?.selectionStart ?? text.length;
    const to = el?.selectionEnd ?? text.length;
    change((text.slice(0, from) + emoji + text.slice(to)).slice(0, 4000));
    requestAnimationFrame(() => { if (!touch) el?.focus(); el?.setSelectionRange(from + emoji.length, from + emoji.length); });
  };

  const context = editing ?? replyTo;
  const empty = !text.trim() && !files.length;

  return (
    <form className="composer" onSubmit={submit}>
      {upload && (
        <div className="upload-strip" role="status">
          <span>Sending {upload.total > 1 ? `${upload.index} of ${upload.total}` : 'file'} · {upload.progress}%</span>
          <ProgressBar value={upload.progress} label="Upload progress" />
          <button type="button" className="link-btn" onClick={() => upload.abort.abort()}>Cancel</button>
        </div>
      )}
      {context && (
        <div className="composer-context">
          {editing ? <Pencil size={14} aria-hidden="true" /> : <Reply size={14} aria-hidden="true" />}
          <span>
            <b>{editing ? 'Editing message' : `Replying to ${context.senderId === me ? 'yourself' : userOf(state, context.senderId).displayName}`}</b>
            <small className="clamp-1">{summary(context)}</small>
          </span>
          <button type="button" className="icon-btn" onClick={onClearContext} aria-label={editing ? 'Cancel editing' : 'Cancel reply'}><X size={16} /></button>
        </div>
      )}
      {files.length > 0 && (
        <ul className="file-tray" aria-label="Files to send">
          {files.map((f, i) => (
            <li key={`${f.file.name}-${i}`} title={`${f.file.name} · ${formatBytes(f.file.size)}`}>
              {f.kind === 'audio' ? <span className="file-tray-audio"><KindIcon kind="audio" size={20} /><small className="clamp-2">{f.file.name}</small></span> : <FilePreview file={f.file} kind={f.kind} />}
              <button type="button" onClick={() => setFiles(l => l.filter(x => x !== f))} aria-label={`Remove ${f.file.name}`}><X size={13} /></button>
            </li>
          ))}
          {files.length < MAX_FILES && <li><button type="button" className="file-tray-add" onClick={() => mediaInput.current?.click()} aria-label="Add more files"><Plus size={20} /></button></li>}
        </ul>
      )}
      {recording ? (
        <VoiceRecorderBar onSend={sendVoice} onCancel={() => setRecording(false)} onError={m => toast(m, 'error')} />
      ) : (
        <div className="cmp-row" ref={panelRef}>
          {panel && <ExpressionPanel onEmoji={insert} onSticker={s => sendNow({ sticker: s })} onGif={m => sendNow({ forwardOf: { ...m, text: undefined }, reuse: true })} onGifFile={f => { setPanel(false); addFiles([f]); }} onError={m => toast(m, 'error')} />}
          <button type="button" className={cx('icon-btn composer-btn composer-plus', attach && 'active')} onClick={e => { setPanel(false); setAttach(anchorOf(e.currentTarget)); }} disabled={Boolean(editing)} aria-label="Attach" aria-haspopup="menu"><Plus size={22} /></button>
          <div className="cmp-input">
            <label className="sr-only" htmlFor={`composer-${id}`}>{placeholder}</label>
            <textarea id={`composer-${id}`} ref={input} rows={1} value={text} onChange={e => change(e.target.value)} onKeyDown={onKeyDown} onPaste={onPaste} onBlur={stopTyping}
              onFocus={() => { if (touch) setPanel(false); }} placeholder={files.length ? 'Add a caption…' : 'Message'} maxLength={4000} enterKeyHint="send" />
            <button type="button" className={cx('icon-btn', panel && 'active')} onClick={() => { if (!panel && touch) input.current?.blur(); setPanel(v => !v); }} aria-label="Emoji, stickers and GIFs" aria-expanded={panel}><Smile size={20} /></button>
          </div>
          {empty && !editing && canRecord()
            ? <button type="button" className="send-btn mic" onClick={() => { setPanel(false); setRecording(true); }} aria-label="Record a voice message"><Mic size={19} /></button>
            : <button type="submit" className="send-btn" aria-label={editing ? 'Save edit' : 'Send message'} disabled={empty}>{editing ? <Check size={18} /> : <Send size={17} />}</button>}
        </div>
      )}
      {([[mediaInput, 'image/*,video/*'], [cameraInput, 'image/*'], [audioInput, 'audio/*']] as const).map(([ref, accept]) => (
        <input key={accept + String(ref === cameraInput)} ref={ref} type="file" accept={accept} multiple={ref !== cameraInput} {...(ref === cameraInput ? { capture: 'environment' as const } : {})} hidden tabIndex={-1}
          onChange={e => { const picked = Array.from(e.target.files ?? []); e.target.value = ''; addFiles(picked); }} />
      ))}
      {attach && (
        <ActionMenu title="Attach" anchor={attach} onClose={() => setAttach(null)}>
          <MenuItem icon={<Images size={18} />} hint={`Up to ${MAX_FILES} at a time`} onClick={() => { setAttach(null); mediaInput.current?.click(); }}>Photos and videos</MenuItem>
          {touch && <MenuItem icon={<Camera size={18} />} onClick={() => { setAttach(null); cameraInput.current?.click(); }}>Take a photo</MenuItem>}
          <MenuItem icon={<AudioLines size={18} />} onClick={() => { setAttach(null); audioInput.current?.click(); }}>Audio file</MenuItem>
          <MenuItem icon={<Sticker size={18} />} onClick={() => { setAttach(null); requestAnimationFrame(() => setPanel(true)); }}>Sticker or GIF</MenuItem>
        </ActionMenu>
      )}
    </form>
  );
});
