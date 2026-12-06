/**
 * Profile frames: original SVG overlays drawn around any avatar.
 * <FramedAvatar frameId=…> wraps the avatar; with no frame it renders the avatar unchanged.
 */
import { useId, type ReactNode } from 'react';
import { FRAME_BY_ID, type FrameDef } from './catalog';
import './rewards.css';

const C = 60; // centre of the 120×120 frame; the avatar fills the inner circle (r = 42)

function ringOf(n: number, r: number, draw: (x: number, y: number, deg: number, i: number) => ReactNode) {
  return Array.from({ length: n }, (_, i) => {
    const deg = (360 / n) * i;
    const rad = (deg - 90) * (Math.PI / 180);
    return draw(C + r * Math.cos(rad), C + r * Math.sin(rad), deg, i);
  });
}

const FLAME = 'M0 -9 C3 -5 4 -2 3 1 C2 3 -2 3 -3 1 C-4 -2 -3 -5 0 -9 Z';

export function FrameArt({ style, size = 120, className }: { style: FrameDef['style']; size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const g = (k: string) => `url(#${k}${id})`;
  return (
    <svg className={['frame-art', `fa-${style}`, className].filter(Boolean).join(' ')} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`blue${id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#0a3fb0" /><stop offset="0.7" stopColor="#1e90ff" /><stop offset="1" stopColor="#bfeaff" /></linearGradient>
        <linearGradient id={`neon${id}`} x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#00c8ff" /><stop offset="1" stopColor="#39ff88" /></linearGradient>
        <linearGradient id={`steel${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5b6a82" /><stop offset="1" stopColor="#0d1424" /></linearGradient>
        <linearGradient id={`crown${id}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#1a5cff" /><stop offset="0.6" stopColor="#7fd8ff" /><stop offset="1" stopColor="#ffffff" /></linearGradient>
      </defs>

      {style === 'blue_flame' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke="#1e90ff" strokeWidth="3" />
        {ringOf(16, 48, (x, y, deg, i) => <path key={i} d={FLAME} transform={`translate(${x} ${y}) rotate(${deg}) scale(${i % 2 ? 0.8 : 1.05})`} fill={g('blue')} />)}
      </>}

      {style === 'electric_blue' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke="#00b7ff" strokeWidth="2.5" />
        <circle cx={C} cy={C} r="50" fill="none" stroke="#00b7ff" strokeOpacity="0.55" strokeWidth="1" strokeDasharray="10 4 2 4" />
        {ringOf(8, 50, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="2.4" fill="#e4fbff" stroke="#00b7ff" strokeWidth="1" />)}
        <path d="M16 40 L22 44 L19 47 L25 52" fill="none" stroke="#a8f0ff" strokeWidth="1.4" strokeLinecap="round" />
        <path d="M104 80 L98 76 L101 73 L95 68" fill="none" stroke="#a8f0ff" strokeWidth="1.4" strokeLinecap="round" />
      </>}

      {style === 'shadow_wolf' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke={g('steel')} strokeWidth="5" />
        <circle cx={C} cy={C} r="44" fill="none" stroke="#3d7bff" strokeOpacity="0.6" strokeWidth="1" />
        <path d="M30 26 L24 2 L46 18 Z" fill={g('steel')} stroke="#3d7bff" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M90 26 L96 2 L74 18 Z" fill={g('steel')} stroke="#3d7bff" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M31 21 L28 9 L39 17 Z M89 21 L92 9 L81 17 Z" fill="#1a5cff" opacity="0.7" />
        <path d="M98 86 L108 98 M94 90 L104 103 M90 94 L99 106" stroke="#5cc8ff" strokeWidth="1.8" strokeLinecap="round" />
      </>}

      {style === 'midnight_dragon' && <>
        <circle cx={C} cy={C} r="45" fill="none" stroke="#0b1838" strokeWidth="6" />
        {ringOf(24, 45, (x, y, deg, i) => <path key={i} d="M0 -3.4 L3 0 L0 3.4 L-3 0 Z" transform={`translate(${x} ${y}) rotate(${deg})`} fill={i % 2 ? '#1d5fe0' : '#0f2f86'} stroke="#5cc8ff" strokeOpacity="0.5" strokeWidth="0.5" />)}
        <path d="M34 24 C26 14 20 8 8 4 C16 12 22 20 26 30 Z" fill="#0f2f86" stroke="#5cc8ff" strokeWidth="1.2" />
        <path d="M86 24 C94 14 100 8 112 4 C104 12 98 20 94 30 Z" fill="#0f2f86" stroke="#5cc8ff" strokeWidth="1.2" />
      </>}

      {style === 'neon_phoenix' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke={g('neon')} strokeWidth="3" />
        <path d="M18 60 C8 48 4 34 6 18 C12 30 18 36 26 40 C18 30 16 22 18 10 C24 26 32 34 40 38 Z" fill={g('neon')} opacity="0.9" />
        <path d="M102 60 C112 48 116 34 114 18 C108 30 102 36 94 40 C102 30 104 22 102 10 C96 26 88 34 80 38 Z" fill={g('neon')} opacity="0.9" />
        <path d="M60 116 C56 110 56 106 60 100 C64 106 64 110 60 116 Z" fill="#39ff88" />
      </>}

      {style === 'legendary_crown' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke={g('crown')} strokeWidth="3.5" />
        <circle className="fa-pulse" cx={C} cy={C} r="49" fill="none" stroke="#7fd8ff" strokeOpacity="0.5" strokeWidth="1" />
        <path d="M38 22 L42 4 L51 14 L60 0 L69 14 L78 4 L82 22 Z" fill={g('crown')} stroke="#e6f8ff" strokeWidth="1" strokeLinejoin="round" />
        <circle cx="60" cy="16" r="2.4" fill="#39ff88" /><circle cx="45" cy="18" r="1.6" fill="#fff" /><circle cx="75" cy="18" r="1.6" fill="#fff" />
      </>}

      {style === 'eternal_blaze' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke="#1e90ff" strokeWidth="3" />
        <g className="fa-spin">
          {ringOf(20, 48, (x, y, deg, i) => <path key={i} className="fa-flick" style={{ animationDelay: `${(i % 5) * 0.12}s` }} d={FLAME} transform={`translate(${x} ${y}) rotate(${deg}) scale(${i % 2 ? 0.85 : 1.15})`} fill={i % 4 === 0 ? g('neon') : g('blue')} />)}
        </g>
      </>}

      {style === 'nexus_storm' && <>
        <circle cx={C} cy={C} r="44" fill="none" stroke="#00e5ff" strokeWidth="2.5" />
        <g className="fa-spin">
          <circle cx={C} cy={C} r="51" fill="none" stroke={g('neon')} strokeWidth="1.4" strokeDasharray="18 10" />
          {ringOf(3, 51, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="3" fill="#39ff88" />)}
        </g>
        <g className="fa-spin-rev">
          {ringOf(4, 56, (x, y, deg, i) => <path key={i} d="M0 -6 L3 -1 L-1 0 L2 6" transform={`translate(${x} ${y}) rotate(${deg})`} fill="none" stroke="#a8f0ff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />)}
        </g>
      </>}
    </svg>
  );
}

/** Wraps an avatar with an equipped frame. Unknown or empty frame ids render the avatar as is. */
export function FramedAvatar({ frameId, children, className }: { frameId?: string | null; children: ReactNode; className?: string }) {
  const frame = frameId ? FRAME_BY_ID.get(frameId) : undefined;
  if (!frame) return <>{children}</>;
  return (
    <span className={['framed-avatar', className].filter(Boolean).join(' ')} data-frame={frame.id}>
      {children}
      <FrameArt style={frame.style} className="framed-avatar-frame" />
    </span>
  );
}
