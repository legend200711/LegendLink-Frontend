import { useMemo, useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import type { ChatMessage } from '../../models';
import { STICKERS } from '../stickers/catalog';
import { StickerArt } from '../stickers/StickerArt';
import { isGif, useStore } from '../../state/store';
import { normalizeMediaFile, validateMedia } from '../../lib/media';
import { cx } from '../../lib/util';

const split = (s: string) => s.split(' ');
export const EMOJI_GROUPS: { label: string; icon: string; emoji: string[] }[] = [
  { label: 'Smileys', icon: '😀', emoji: split('😀 😃 😄 😁 😆 😅 😂 🤣 🥹 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 😎 🤓 🥳 😏 😒 🙄 😔 😢 😭 😤 😡 🤯 😱 😳 🥺 😴 🤤 🤔 🤫 🤐 😬 🤗 🫡 🫠 😮 😲 🥱 🤒 🤢 😈 💀 👻 🤖') },
  { label: 'People', icon: '👋', emoji: split('👍 👎 👋 🤝 🙌 👏 🙏 💪 🫶 👌 ✌️ 🤞 🤟 🤙 👈 👉 👆 👇 ✊ 👊 🤷 🤦 🙋 🙅 🏃 💃 🕺 👀 🧠 👑') },
  { label: 'Hearts', icon: '💙', emoji: split('❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💖 💘 💔 ❣️ 💯 💢 💥 💫 ✨ ⭐ 🌟 ⚡ 🔥 🎉 🎊 🏆') },
  { label: 'Life', icon: '🎮', emoji: split('🎮 🎧 🎵 🎬 📸 🎨 🏀 ⚽ 🏈 🎯 🎲 🚀 ✈️ 🚗 🏖️ 🏔️ 🌙 ☀️ 🌈 🌧️ ❄️ 🌊 🐶 🐱 🦁 🐺 🦋 🌹 🌸 🍀') },
  { label: 'Food', icon: '🍕', emoji: split('🍕 🍔 🍟 🌮 🍣 🍜 🍿 🍩 🍪 🎂 🍫 🍎 🍓 🍉 🥑 ☕ 🧋 🥤 🍻 🥂') },
];

/** Emoji, stickers and GIFs. GIFs come from the person's device or from their chats; there is no online GIF search. */
export function ExpressionPanel({ onEmoji, onSticker, onGif, onGifFile, onError }: {
  onEmoji: (emoji: string) => void; onSticker: (id: string) => void; onGif: (m: ChatMessage) => void; onGifFile: (f: File) => void; onError: (message: string) => void;
}) {
  const { state } = useStore();
  const [tab, setTab] = useState<'emoji' | 'stickers' | 'gifs'>('emoji');
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const gifs = useMemo(() => {
    const seen = new Set<string>();
    return Object.values(state.messages).flat().filter(m => !m.deletedAt && !m.failed && m.status !== 'sending' && isGif(m))
      .sort((a, b) => b.createdAt - a.createdAt)
      .filter(m => !seen.has(m.attachment!.url) && seen.add(m.attachment!.url)).slice(0, 18);
  }, [state.messages]);

  return (
    <div className="expression" role="group" aria-label="Emoji, stickers and GIFs">
      <div className="expression-tabs" role="tablist" aria-label="Choose what to send">
        {(['emoji', 'stickers', 'gifs'] as const).map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={cx(tab === t && 'active')} onClick={() => setTab(t)}>{t === 'emoji' ? 'Emoji' : t === 'stickers' ? 'Stickers' : 'GIFs'}</button>
        ))}
      </div>
      {tab === 'emoji' && (
        <>
          <div className="expression-jump">
            {EMOJI_GROUPS.map((g, i) => <button key={g.label} type="button" onClick={() => { const el = listRef.current; const h = el?.querySelectorAll<HTMLElement>('h5')[i]; if (el && h) el.scrollTop = h.offsetTop - el.offsetTop; }} aria-label={g.label} title={g.label}>{g.icon}</button>)}
          </div>
          <div className="expression-body" ref={listRef}>
            {EMOJI_GROUPS.map(g => (
              <section key={g.label}>
                <h5>{g.label}</h5>
                <div className="emoji-grid">{g.emoji.map(e => <button key={e} type="button" onClick={() => onEmoji(e)} aria-label={`Insert ${e}`}>{e}</button>)}</div>
              </section>
            ))}
          </div>
        </>
      )}
      {tab === 'stickers' && (
        <div className="expression-body sticker-grid">
          {STICKERS.map(s => <button key={s.id} type="button" onClick={() => onSticker(s.id)} aria-label={`Send ${s.label} sticker`} title={s.label}><StickerArt id={s.id} size={84} /></button>)}
        </div>
      )}
      {tab === 'gifs' && (
        <div className="expression-body">
          <button type="button" className="btn btn-ghost btn-block" onClick={() => input.current?.click()}><ImagePlus size={16} aria-hidden="true" /> Choose a GIF from this device</button>
          <input ref={input} type="file" accept="image/gif,.gif" hidden tabIndex={-1} onChange={e => {
            const picked = e.target.files?.[0];
            e.target.value = '';
            if (!picked) return;
            const file = normalizeMediaFile(picked);
            const check = validateMedia(file, ['image']);
            if (!check.ok) onError(check.error);
            else if (file.type !== 'image/gif') onError('That file isn’t a GIF.');
            else onGifFile(file);
          }} />
          {gifs.length > 0 && <h5>Recent in your chats</h5>}
          <div className="gif-grid">{gifs.map(m => <button key={m.id} type="button" onClick={() => onGif(m)} aria-label={`Send ${m.attachment!.name}`}><img src={m.attachment!.url} alt="" loading="lazy" /></button>)}</div>
          <p className="muted small">You can also paste a GIF into the message box. GIFs you send or receive show up here to use again.</p>
        </div>
      )}
    </div>
  );
}
