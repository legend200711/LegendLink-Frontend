import { useState } from 'react';
import { Lock, Type, Users } from 'lucide-react';
import type { MomentAudience } from '../types';
import { Modal } from './Modal';
import { Segmented, Spinner } from './ui';
import { useToast } from './feedback';
import { useStore } from '../state/store';
import { cx, errorMessage } from '../lib/util';

export const TEXT_BACKGROUNDS: { id: string; label: string; stops: [string, string] }[] = [
  { id: 'electric', label: 'Electric', stops: ['#087BFF', '#050914'] },
  { id: 'ice', label: 'Ice', stops: ['#54D6FF', '#0B1D35'] },
  { id: 'midnight', label: 'Midnight', stops: ['#0B1D35', '#050914'] },
  { id: 'neon', label: 'Neon', stops: ['#00A6FF', '#0b3a2a'] },
];

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/** Render a text Moment as a 1080×1920 PNG so it travels through the normal Moment pipeline. */
export async function renderTextMoment(text: string, bgId: string): Promise<File> {
  const bg = TEXT_BACKGROUNDS.find(b => b.id === bgId) ?? TEXT_BACKGROUNDS[0];
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t create text Moments.');
  const g = ctx.createLinearGradient(0, 0, 1080, 1920);
  g.addColorStop(0, bg.stops[0]); g.addColorStop(1, bg.stops[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920);
  const size = text.length > 160 ? 58 : text.length > 70 ? 74 : 92;
  ctx.font = `700 ${size}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#F2F7FF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,166,255,.55)'; ctx.shadowBlur = 24;
  const lines = wrap(ctx, text.trim(), 880).slice(0, 16);
  const lh = size * 1.25;
  lines.forEach((l, i) => ctx.fillText(l, 540, 960 - ((lines.length - 1) * lh) / 2 + i * lh));
  ctx.shadowBlur = 0;
  ctx.font = '600 34px Inter, system-ui, sans-serif';
  ctx.fillStyle = 'rgba(242,247,255,.6)';
  ctx.fillText('LEGENDS HANGOUT', 540, 1800);
  const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not create the Moment image.');
  return new File([blob], `text-moment-${Date.now()}.png`, { type: 'image/png' });
}

export function TextMomentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [text, setText] = useState('');
  const [bg, setBg] = useState('electric');
  const [audience, setAudience] = useState<MomentAudience>(state.settings.moments.defaultAudience === 'private' ? 'private' : 'friends');
  const [progress, setProgress] = useState<number | null>(null);
  const current = TEXT_BACKGROUNDS.find(b => b.id === bg)!;

  const publish = async () => {
    if (!text.trim()) { toast('Write something first.', 'error'); return; }
    setProgress(0);
    try {
      const file = await renderTextMoment(text, bg);
      await actions.publishMoment({ file, caption: text.trim().slice(0, 200), audience }, { onProgress: setProgress });
      toast('Moment shared. It disappears in 24 hours.');
      setText('');
      onClose();
    } catch (err) {
      toast(errorMessage(err, 'Could not share the Moment.'), 'error');
    } finally { setProgress(null); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Text Moment" subtitle="Lasts 24 hours." dismissible={progress === null}
      footer={<div className="btn-row end">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={progress !== null}>Cancel</button>
        <button type="button" className="btn btn-primary" onClick={publish} disabled={progress !== null || !text.trim()}>{progress !== null && <Spinner size={14} label="Sharing" />} Share Moment</button>
      </div>}>
      <div className="stack">
        <div className="text-moment-preview" style={{ background: `linear-gradient(160deg, ${current.stops[0]}, ${current.stops[1]})` }}>
          <p>{text || 'Your words here'}</p>
        </div>
        <label className="field"><span>Text</span><textarea value={text} onChange={e => setText(e.target.value)} maxLength={280} placeholder="What’s on your mind?" autoFocus /></label>
        <div className="field"><span>Background</span>
          <div className="swatch-row" role="radiogroup" aria-label="Background">
            {TEXT_BACKGROUNDS.map(b => (
              <button key={b.id} type="button" role="radio" aria-checked={bg === b.id} aria-label={b.label} className={cx('swatch', bg === b.id && 'active')}
                style={{ background: `linear-gradient(160deg, ${b.stops[0]}, ${b.stops[1]})` }} onClick={() => setBg(b.id)} />
            ))}
          </div>
        </div>
        <div className="field"><span>Who can see it</span>
          <Segmented<MomentAudience> label="Audience" value={audience} onChange={setAudience} options={[
            { value: 'friends', label: 'Friends', icon: <Users size={14} aria-hidden="true" /> },
            { value: 'private', label: 'Only me', icon: <Lock size={14} aria-hidden="true" /> },
          ]} />
        </div>
      </div>
    </Modal>
  );
}

export const TextMomentIcon = Type;
