import { useId } from 'react';
import { stickerById } from './catalog';

/** Neon sticker: glow disc, emoji and caption ribbon. Unknown ids (from newer versions) fall back to the emoji. */
export function StickerArt({ id, fallback = '⭐', size = 128 }: { id: string; fallback?: string; size?: number }) {
  const gid = useId();
  const s = stickerById(id);
  if (!s) return <span className="sticker-fallback" style={{ fontSize: size * 0.6 }}>{fallback}</span>;
  const [a, b] = s.colors;
  const fontSize = Math.min(19, 150 / s.text.length);
  return (
    <svg viewBox="0 0 128 128" width={size} height={size} role="img" aria-label={`${s.label} sticker`} className="sticker-art">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={b} /></linearGradient>
      </defs>
      <circle cx="64" cy="56" r="50" fill="#071327" stroke={`url(#${gid})`} strokeWidth="5" />
      <circle cx="64" cy="56" r="42" fill={`url(#${gid})`} opacity="0.2" />
      <text x="64" y="53" fontSize="56" textAnchor="middle" dominantBaseline="central">{s.emoji}</text>
      <rect x="6" y="92" width="116" height="30" rx="15" fill={`url(#${gid})`} stroke="#fff" strokeWidth="2.5" />
      <text x="64" y="108" fontSize={fontSize} fontWeight="800" letterSpacing="0.6" fill="#03101f" textAnchor="middle" dominantBaseline="central" fontFamily="'Space Grotesk', system-ui, sans-serif">{s.text}</text>
    </svg>
  );
}
