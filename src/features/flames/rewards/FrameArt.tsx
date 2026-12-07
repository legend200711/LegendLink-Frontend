/**
 * Profile frames: original SVG artwork drawn around any avatar (scalable, transparent).
 *
 * Every frame has its own design below (DESIGNS), keyed by frame id. The art is drawn on a
 * 120×120 canvas; the avatar fills the inner circle (centre 60,60, r = 42) and is never covered
 * except by a hairline at its edge, so faces are never hidden or distorted.
 *
 * Motion is subtle and never flashes. It is off when `still` is set (small avatars in lists),
 * when the member prefers reduced motion, and on low-power devices (see FramedAvatar callers).
 *
 * <FramedAvatar frameId=…> wraps an avatar; with no frame it renders the avatar unchanged.
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { FRAME_BY_ID } from './catalog';
import './rewards.css';

const C = 60;
type Pt = [number, number];

/** Point at radius r and angle deg (0 = top, clockwise). */
const pol = (r: number, deg: number, cx = C, cy = C): Pt => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
};
const f1 = (n: number) => Math.round(n * 10) / 10;

function ringOf(n: number, r: number, draw: (x: number, y: number, deg: number, i: number) => ReactNode, from = 0, to = 360) {
  const full = to - from >= 360;
  const step = (to - from) / (full ? n : Math.max(1, n - 1));
  return Array.from({ length: n }, (_, i) => {
    const deg = from + step * i;
    const [x, y] = pol(r, deg);
    return draw(f1(x), f1(y), deg, i);
  });
}

/** Arc path from deg a to deg b at radius r. */
const arc = (r: number, a: number, b: number) => {
  const [x1, y1] = pol(r, a);
  const [x2, y2] = pol(r, b);
  return `M${f1(x1)} ${f1(y1)} A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${f1(x2)} ${f1(y2)}`;
};

const star = (cx: number, cy: number, R: number, r: number, n = 5, rot = 0) =>
  'M' + Array.from({ length: n * 2 }, (_, i) => {
    const [x, y] = pol(i % 2 ? r : R, rot + (180 / n) * i, cx, cy);
    return `${f1(x)} ${f1(y)}`;
  }).join(' L') + ' Z';

const sparkle = (x: number, y: number, s: number) => `M${x} ${y - s} Q${x} ${y} ${x + s} ${y} Q${x} ${y} ${x} ${y + s} Q${x} ${y} ${x - s} ${y} Q${x} ${y} ${x} ${y - s} Z`;

const snowflake = (x: number, y: number, s: number) => {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const [ex, ey] = pol(s, k * 60, x, y);
    const [mx, my] = pol(s * 0.55, k * 60, x, y);
    const [b1x, b1y] = pol(s * 0.3, k * 60 - 40, mx, my);
    const [b2x, b2y] = pol(s * 0.3, k * 60 + 40, mx, my);
    d += `M${x} ${y} L${f1(ex)} ${f1(ey)} M${f1(mx)} ${f1(my)} L${f1(b1x)} ${f1(b1y)} M${f1(mx)} ${f1(my)} L${f1(b2x)} ${f1(b2y)} `;
  }
  return d;
};

const FLAME = 'M0 -9 C3 -5 4 -2 3 1 C2 3 -2 3 -3 1 C-4 -2 -3 -5 0 -9 Z';
const TALL_FLAME = 'M0 -17 C4 -10 7 -4 5 2 C3 6 -3 6 -5 2 C-7 -4 -3 -9 0 -17 Z';
const FLAME_CORE = 'M0 -9 C2 -5 3 -2 2 1 C1 3 -1 3 -2 1 C-3 -2 -2 -5 0 -9 Z';
const BOLT = 'M1 -10 L-4 1 L-0.5 1 L-2 10 L4.5 -2 L1 -2 Z';
const FEATHER = 'M0 -12 C4.5 -6 4.5 4 0 12 C-4.5 4 -4.5 -6 0 -12 Z';
const LEAF = 'M0 -7 C3 -5 2 -2 4 0 C2 2 3 5 0 7 C-3 5 -2 2 -4 0 C-2 -2 -3 -5 0 -7 Z';
const SOFT_LEAF = 'M0 -6 C3 -3 3 3 0 6 C-3 3 -3 -3 0 -6 Z';
const GEM = 'M-5 -2 L-2.5 -5 L2.5 -5 L5 -2 L0 6 Z';
const BONE = 'M-7 -1.2 L7 -1.2 C8 -3.6 10.6 -2.6 9.6 -0.6 C10.6 1.4 8 2.6 7 1.2 L-7 1.2 C-8 2.6 -10.6 1.4 -9.6 -0.6 C-10.6 -2.6 -8 -3.6 -7 -1.2 Z';
const GHOST = 'M-6 7 L-6 -2 C-6 -9 6 -9 6 -2 L6 7 L4 5 L2 7 L0 5 L-2 7 L-4 5 Z';
const BAT = 'M0 -1 C-1.5 -3 -3.5 -3 -4.5 -1 C-6.5 -3.5 -10 -3.5 -12 0 C-9.5 -0.5 -8.5 1.5 -8 3 C-6 1.2 -3.6 1.6 -2 3 L0 1.2 L2 3 C3.6 1.6 6 1.2 8 3 C8.5 1.5 9.5 -0.5 12 0 C10 -3.5 6.5 -3.5 4.5 -1 C3.5 -3 1.5 -3 0 -1 Z';
const TOMB = 'M-6.5 9 L-6.5 -3 C-6.5 -10 6.5 -10 6.5 -3 L6.5 9 Z';
const PINE = 'M0 -14 L6 -5 L3 -5 L8 2 L4 2 L9 9 L-9 9 L-4 2 L-8 2 L-3 -5 L-6 -5 Z';
const SHIELD = 'M0 -11 L9 -7 L8 3 C6 8 3 10.5 0 12 C-3 10.5 -6 8 -8 3 L-9 -7 Z';
const PAW = 'M0 2.4 C-2.6 2.4 -3.6 0.4 -2.6 -1 C-1.8 -2.2 1.8 -2.2 2.6 -1 C3.6 0.4 2.6 2.4 0 2.4 Z';
const CLOUD = 'M-14 4 C-18 4 -18 -3 -13 -3 C-13 -9 -5 -10 -3 -5 C-1 -11 9 -10 9 -4 C14 -5 16 4 11 4 Z';
const BULB = 'M0 0 C3 0 4.4 3.4 4.4 5.6 C4.4 8.4 2.4 10 0 10 C-2.4 10 -4.4 8.4 -4.4 5.6 C-4.4 3.4 -3 0 0 0 Z';

type Grad = [string, string, ...string[]];
interface Design {
  /** Gradients used by this design: name → colour stops (bottom → top unless `dir`). */
  grads?: Record<string, Grad | { stops: Grad; dir: 'v' | 'h' | 'd' | 'r' }>;
  draw: (u: (name: string) => string) => ReactNode;
}

const FL = (i: number, base = 0.12): CSSProperties => ({ animationDelay: `${f1((i % 6) * base)}s` });

const DESIGNS: Record<string, Design> = {
  // ─── Original frames (unchanged artwork) ──────────────────────────────────
  blue_flame: {
    grads: { blue: ['#0a3fb0', '#1e90ff', '#bfeaff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#1e90ff" strokeWidth="3" />
      {ringOf(16, 48, (x, y, deg, i) => <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}><path className="fa-flick" style={FL(i)} d={FLAME} transform={`scale(${i % 2 ? 0.8 : 1.05})`} fill={u('blue')} /></g>)}
    </>,
  },
  electric_blue: {
    draw: () => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#00b7ff" strokeWidth="2.5" />
      <circle cx={C} cy={C} r="50" fill="none" stroke="#00b7ff" strokeOpacity="0.55" strokeWidth="1" strokeDasharray="10 4 2 4" />
      {ringOf(8, 50, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="2.4" fill="#e4fbff" stroke="#00b7ff" strokeWidth="1" />)}
      <path d="M16 40 L22 44 L19 47 L25 52" fill="none" stroke="#a8f0ff" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M104 80 L98 76 L101 73 L95 68" fill="none" stroke="#a8f0ff" strokeWidth="1.4" strokeLinecap="round" />
    </>,
  },
  shadow_wolf: {
    grads: { steel: { stops: ['#0d1424', '#5b6a82'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('steel')} strokeWidth="5" />
      <circle cx={C} cy={C} r="44" fill="none" stroke="#3d7bff" strokeOpacity="0.6" strokeWidth="1" />
      <path d="M30 26 L24 2 L46 18 Z" fill={u('steel')} stroke="#3d7bff" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M90 26 L96 2 L74 18 Z" fill={u('steel')} stroke="#3d7bff" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M31 21 L28 9 L39 17 Z M89 21 L92 9 L81 17 Z" fill="#1a5cff" opacity="0.7" />
      <path d="M98 86 L108 98 M94 90 L104 103 M90 94 L99 106" stroke="#5cc8ff" strokeWidth="1.8" strokeLinecap="round" />
    </>,
  },
  midnight_dragon: {
    draw: () => <>
      <circle cx={C} cy={C} r="45" fill="none" stroke="#0b1838" strokeWidth="6" />
      {ringOf(24, 45, (x, y, deg, i) => <path key={i} d="M0 -3.4 L3 0 L0 3.4 L-3 0 Z" transform={`translate(${x} ${y}) rotate(${deg})`} fill={i % 2 ? '#1d5fe0' : '#0f2f86'} stroke="#5cc8ff" strokeOpacity="0.5" strokeWidth="0.5" />)}
      <path d="M34 24 C26 14 20 8 8 4 C16 12 22 20 26 30 Z" fill="#0f2f86" stroke="#5cc8ff" strokeWidth="1.2" />
      <path d="M86 24 C94 14 100 8 112 4 C104 12 98 20 94 30 Z" fill="#0f2f86" stroke="#5cc8ff" strokeWidth="1.2" />
    </>,
  },
  neon_phoenix: {
    grads: { neon: { stops: ['#00c8ff', '#39ff88'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('neon')} strokeWidth="3" />
      <path d="M15 60 C6 48 3 34 6 18 C11 28 16 34 20 38 C15 30 15 22 18 10 C23 20 27 25 31 27 C22 34 17 46 15 60 Z" fill={u('neon')} opacity="0.9" />
      <path d="M105 60 C114 48 117 34 114 18 C109 28 104 34 100 38 C105 30 105 22 102 10 C97 20 93 25 89 27 C98 34 103 46 105 60 Z" fill={u('neon')} opacity="0.9" />
      <path d="M60 116 C56 110 56 106 60 100 C64 106 64 110 60 116 Z" fill="#39ff88" />
    </>,
  },
  legendary_crown: {
    grads: { crown: ['#1a5cff', '#7fd8ff', '#ffffff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('crown')} strokeWidth="3.5" />
      <circle className="fa-pulse" cx={C} cy={C} r="49" fill="none" stroke="#7fd8ff" strokeOpacity="0.5" strokeWidth="1" />
      <path d="M38 22 L42 4 L51 14 L60 0 L69 14 L78 4 L82 22 Z" fill={u('crown')} stroke="#e6f8ff" strokeWidth="1" strokeLinejoin="round" />
      <circle cx="60" cy="16" r="2.4" fill="#39ff88" /><circle cx="45" cy="18" r="1.6" fill="#fff" /><circle cx="75" cy="18" r="1.6" fill="#fff" />
    </>,
  },
  eternal_blaze: {
    grads: { blue: ['#0a3fb0', '#1e90ff', '#bfeaff'], neon: { stops: ['#00c8ff', '#39ff88'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#1e90ff" strokeWidth="3" />
      <g className="fa-spin">
        {ringOf(20, 48, (x, y, deg, i) => <path key={i} className="fa-flick" style={FL(i)} d={FLAME} transform={`translate(${x} ${y}) rotate(${deg}) scale(${i % 2 ? 0.85 : 1.15})`} fill={i % 4 === 0 ? u('neon') : u('blue')} />)}
      </g>
    </>,
  },
  nexus_storm: {
    grads: { neon: { stops: ['#00c8ff', '#39ff88'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#00e5ff" strokeWidth="2.5" />
      <g className="fa-spin">
        <circle cx={C} cy={C} r="51" fill="none" stroke={u('neon')} strokeWidth="1.4" strokeDasharray="18 10" />
        {ringOf(3, 51, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="3" fill="#39ff88" />)}
      </g>
      <g className="fa-spin-rev">
        {ringOf(4, 56, (x, y, deg, i) => <path key={i} d="M0 -6 L3 -1 L-1 0 L2 6" transform={`translate(${x} ${y}) rotate(${deg})`} fill="none" stroke="#a8f0ff" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />)}
      </g>
    </>,
  },

  // ─── Shadow Nexus Collection ──────────────────────────────────────────────
  shadow_reaper: {
    grads: { blade: { stops: ['#e9f6ff', '#6f86b8', '#1b2340'], dir: 'h' }, cloth: ['#03040a', '#141b38'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#141b38" strokeWidth="5" />
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#7a6cff" strokeOpacity="0.55" strokeWidth="0.8" />
      {/* hood rising behind the top of the ring */}
      <path d="M26 30 C30 10 46 2 60 2 C74 2 90 10 94 30 C86 20 74 15 60 15 C46 15 34 20 26 30 Z" fill={u('cloth')} stroke="#4a4f8f" strokeWidth="0.8" />
      {/* tattered cloak at the bottom */}
      <g className="fa-sway" style={{ animationDuration: '5s' }}>
        <path d="M18 80 C14 94 18 106 26 116 L30 104 L36 114 L40 102 L46 110 L44 98 C34 96 24 90 18 80 Z" fill={u('cloth')} stroke="#4a4f8f" strokeWidth="0.8" />
      </g>
      <g className="fa-sway" style={{ animationDuration: '6s', animationDelay: '0.8s' }}>
        <path d="M102 80 C106 94 102 106 94 116 L90 104 L84 114 L80 102 L74 110 L76 98 C86 96 96 90 102 80 Z" fill={u('cloth')} stroke="#4a4f8f" strokeWidth="0.8" />
      </g>
      {/* scythe: handle down the right, blade sweeping over the top */}
      <path d="M104 106 L99 20" stroke="#5b4637" strokeWidth="3" strokeLinecap="round" />
      <path d="M104 106 L99 20" stroke="#8b6c55" strokeWidth="1" strokeLinecap="round" />
      <path d="M100 22 C88 4 62 -2 38 8 C58 6 80 10 95 27 Z" fill={u('blade')} stroke="#d9ecff" strokeWidth="0.8" strokeLinejoin="round" />
      <circle cx="99" cy="22" r="2.4" fill="#7a6cff" />
      {/* eyes glowing in the hood */}
      <ellipse cx="53" cy="9" rx="2.2" ry="1.1" fill="#9af0ff" /><ellipse cx="67" cy="9" rx="2.2" ry="1.1" fill="#9af0ff" />
    </>,
  },
  toxic_lightning: {
    grads: { tox: { stops: ['#39ff88', '#b6ff3a'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#0f3b2a" strokeWidth="5" />
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('tox')} strokeWidth="1.6" />
      <circle cx={C} cy={C} r="49" fill="none" stroke="#39ff88" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="2 5" />
      {ringOf(7, 46, (x, y, deg, i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}>
          <path className="fa-bolt" style={FL(i, 0.22)} d={i % 2 ? 'M0 0 L-3 -5 L2 -8 L-2 -13 L3 -16' : 'M0 0 L3 -4 L-2 -7 L2 -11 L-1 -15 L2 -18'} fill="none" stroke={u('tox')} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ), 15, 375)}
      {ringOf(5, 53, (x, y, _deg, i) => <path key={i} d={`M${x} ${f1(y - 2.4)} C${f1(x + 2)} ${y} ${f1(x + 1.6)} ${f1(y + 2.6)} ${x} ${f1(y + 2.6)} C${f1(x - 1.6)} ${f1(y + 2.6)} ${f1(x - 2)} ${y} ${x} ${f1(y - 2.4)} Z`} fill="#b6ff3a" opacity="0.85" />, 60, 300)}
    </>,
  },
  frozen_kingdom: {
    grads: { ice: ['#2b74d9', '#9fe3ff', '#ffffff'], wall: { stops: ['#4f86c6', '#dff6ff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('ice')} strokeWidth="4" />
      {/* ice crystal spires along the top */}
      {[-58, -40, -22, 0, 22, 40, 58].map((deg, i) => {
        const len = [10, 14, 18, 24, 18, 14, 10][i];
        const [x, y] = pol(46, deg);
        return <path key={i} d={`M-3 0 L-2.4 ${-len * 0.7} L0 ${-len} L2.4 ${-len * 0.7} L3 0 Z`} transform={`translate(${f1(x)} ${f1(y)}) rotate(${deg})`} fill={u('ice')} stroke="#e9fbff" strokeWidth="0.6" strokeLinejoin="round" opacity="0.95" />;
      })}
      {/* castle towers at the bottom corners */}
      {[[14, 1], [106, -1]].map(([x, s], i) => (
        <g key={i} transform={`translate(${x} 0) scale(${s} 1)`}>
          <path d="M-6 116 L-6 86 L-7.5 86 L-7.5 82 L-5 82 L-5 84 L-2.5 84 L-2.5 82 L0 82 L0 84 L2.5 84 L2.5 82 L5 82 L5 84 L7.5 84 L7.5 86 L6 86 L6 116 Z" fill={u('wall')} stroke="#3a6fb5" strokeWidth="0.7" />
          <path d="M-6 82 L0 66 L6 82 Z" fill="#2b74d9" stroke="#bfeeff" strokeWidth="0.6" />
          <rect x="-1.4" y="92" width="2.8" height="5" rx="1.4" fill="#173b70" />
        </g>
      ))}
      {ringOf(6, 51, (x, y, _d, i) => <path key={i} d={sparkle(x, y, 1.8)} fill="#ffffff" opacity="0.8" />, 110, 250)}
    </>,
  },
  raven_wings: {
    grads: { plume: ['#02030a', '#172456', '#3d5bd9'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#0a1030" strokeWidth="4" />
      <circle cx={C} cy={C} r="44" fill="none" stroke="#5c7cff" strokeOpacity="0.5" strokeWidth="0.8" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          {[-22, -38, -54, -70, -86].map((rot, i) => (
            <path key={i} d={FEATHER} transform={`translate(${14 - i * 1.2} ${48 + i * 4}) rotate(${rot}) scale(${1.45 - i * 0.08} ${1.6 - i * 0.12}) translate(0 -9)`} fill={u('plume')} stroke="#6f8bff" strokeOpacity="0.7" strokeWidth="0.5" />
          ))}
          {[-14, -30, -46].map((rot, i) => (
            <path key={`s${i}`} d={FEATHER} transform={`translate(20 ${40 + i * 6}) rotate(${rot}) scale(0.8 1) translate(0 -9)`} fill="#0c1438" stroke="#8aa3ff" strokeOpacity="0.5" strokeWidth="0.4" />
          ))}
        </g>
      ))}
      {/* loose feathers drifting down */}
      <path className="fa-feather" d={FEATHER} transform="translate(30 104) rotate(35) scale(0.45)" fill="#1c2a66" stroke="#8aa3ff" strokeWidth="0.6" />
      <path className="fa-feather" style={{ animationDelay: '3.2s' }} d={FEATHER} transform="translate(92 108) rotate(-25) scale(0.4)" fill="#1c2a66" stroke="#8aa3ff" strokeWidth="0.6" />
    </>,
  },
  legendary_royalty: {
    grads: { gold: ['#8a5a00', '#f5c542', '#fff3b0'], sapph: { stops: ['#0b2a8f', '#4fb0ff'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('gold')} strokeWidth="4" />
      <circle cx={C} cy={C} r="48.5" fill="none" stroke="#f5c542" strokeOpacity="0.5" strokeWidth="0.8" />
      {ringOf(8, 44.5, (x, y, deg, i) => <path key={i} d={GEM} transform={`translate(${x} ${y}) rotate(${deg}) scale(0.55)`} fill={u('sapph')} stroke="#fff3b0" strokeWidth="0.8" />, 22.5, 382.5)}
      {/* laurels */}
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d={arc(53, 200, 262)} fill="none" stroke="#b88a1f" strokeWidth="1.2" />
          {ringOf(6, 53, (x, y, deg, i) => <path key={i} d={SOFT_LEAF} transform={`translate(${x} ${y}) rotate(${deg + 50})`} fill={u('gold')} stroke="#7a5200" strokeWidth="0.4" />, 205, 258)}
        </g>
      ))}
      {/* crown */}
      <path d="M36 20 L33 4 L44 12 L52 0 L60 8 L68 0 L76 12 L87 4 L84 20 Z" fill={u('gold')} stroke="#fff3b0" strokeWidth="0.9" strokeLinejoin="round" />
      <rect x="36" y="17" width="48" height="5" rx="2" fill="#b07d10" stroke="#fff3b0" strokeWidth="0.6" />
      {[33, 52, 68, 87].map((x, i) => <circle key={i} cx={x} cy={[4, 0, 0, 4][i]} r="2" fill="#fff3b0" />)}
      <path d={GEM} transform="translate(60 13) scale(0.8)" fill={u('sapph')} stroke="#fff" strokeWidth="0.6" />
      <path className="fa-twinkle" d={sparkle(73, 9, 3)} fill="#ffffff" />
      <path className="fa-twinkle" style={{ animationDelay: '1.2s' }} d={sparkle(44, 11, 2.4)} fill="#ffffff" />
      <path d={GEM} transform="translate(60 109) scale(1.1)" fill={u('sapph')} stroke="#fff3b0" strokeWidth="0.7" />
    </>,
  },
  dragon_inferno: {
    grads: { fire: ['#0a3fb0', '#1e90ff', '#d6f6ff'], scale: { stops: ['#06122e', '#1d4fb8'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#08204f" strokeWidth="4" />
      {ringOf(18, 49, (x, y, deg, i) => <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}><path className="fa-sway" style={FL(i, 0.3)} d={i % 3 ? FLAME : TALL_FLAME} transform={`scale(${i % 3 ? 0.9 : 0.7})`} fill={u('fire')} opacity="0.9" /></g>, 150, 390)}
      {/* dragon coiled around the lower right, head at the upper right */}
      <path d="M22 96 C30 112 56 120 80 112 C98 106 110 90 110 70 C110 54 104 42 96 34" fill="none" stroke={u('scale')} strokeWidth="9" strokeLinecap="round" />
      <path d="M22 96 C30 112 56 120 80 112 C98 106 110 90 110 70 C110 54 104 42 96 34" fill="none" stroke="#5cc8ff" strokeWidth="0.8" strokeDasharray="3 3" />
      <path d="M90 30 C92 20 100 12 112 12 C108 16 108 18 112 22 C106 24 104 30 104 36 C100 34 94 34 90 30 Z" fill={u('scale')} stroke="#5cc8ff" strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M98 16 L94 4 L102 13 Z M104 14 L108 2 L108 14 Z" fill="#d6f6ff" />
      <circle cx="104" cy="21" r="1.4" fill="#9af0ff" />
      <path d="M22 96 L14 100 L18 92 Z" fill={u('scale')} stroke="#5cc8ff" strokeWidth="0.6" />
    </>,
  },
  cosmic_legend: {
    grads: { galaxy: { stops: ['#3b1a8f', '#1e4fd6', '#00c8ff', '#b46bff'], dir: 'd' }, planet: { stops: ['#ffb36b', '#7a3cff'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="45" fill="none" stroke={u('galaxy')} strokeWidth="5" />
      <circle cx={C} cy={C} r="45" fill="none" stroke="#ffffff" strokeOpacity="0.25" strokeWidth="0.6" strokeDasharray="1 4" />
      <g className="fa-spin" style={{ animationDuration: '40s' }}>
        <circle cx={C} cy={C} r="55" fill="none" stroke="#8fd8ff" strokeOpacity="0.4" strokeWidth="0.8" strokeDasharray="14 6 2 6" />
        <circle cx="10" cy="84" r="6" fill={u('planet')} />
        <ellipse cx="10" cy="84" rx="10" ry="2.6" fill="none" stroke="#ffd9a8" strokeWidth="0.9" transform="rotate(-20 10 84)" />
        <circle cx="111" cy="36" r="3.6" fill="#4fd8ff" />
      </g>
      {[[18, 18, 3], [102, 104, 2.6], [96, 12, 2.2], [8, 52, 1.8], [112, 66, 2], [30, 112, 1.6], [70, 6, 1.6]].map(([x, y, s], i) => (
        <path key={i} className="fa-twinkle" style={{ animationDelay: `${i * 0.5}s` }} d={sparkle(x, y, s)} fill="#ffffff" />
      ))}
    </>,
  },
  midnight_guardian: {
    grads: { steel: { stops: ['#1a2a4a', '#9fb8e6'], dir: 'v' }, moon: ['#9fc9ff', '#f2fbff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('steel')} strokeWidth="4.5" />
      {ringOf(12, 44.5, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="1.1" fill="#dceaff" />)}
      {/* crescent moon */}
      <path d="M22 4 C10 6 4 18 8 30 C12 40 24 44 32 38 C24 38 16 32 15 22 C14 14 18 8 22 4 Z" fill={u('moon')} />
      <path d={sparkle(34, 10, 2)} fill="#fff" /><path d={sparkle(14, 44, 1.6)} fill="#fff" />
      {/* crossed swords behind the shield */}
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M40 116 L112 88" stroke="#dbe8ff" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M40 116 L112 88" stroke="#6f8bbf" strokeWidth="0.6" />
          <path d="M44 108 L49 120" stroke="#c9a14a" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M40 116 L32 119" stroke="#5b4637" strokeWidth="3" strokeLinecap="round" />
        </g>
      ))}
      <path d={SHIELD} transform="translate(60 112) scale(0.95)" fill="#0b1838" stroke={u('steel')} strokeWidth="1.6" />
      <path d={star(60, 111, 4.4, 1.9)} fill="#7fd8ff" />
    </>,
  },
  electric_storm: {
    grads: { cloud: ['#0b1230', '#2a3a6e'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#00b7ff" strokeWidth="2.4" />
      <circle cx={C} cy={C} r="47" fill="none" stroke="#00b7ff" strokeOpacity="0.35" strokeWidth="3" />
      {[[30, 12, 1.1], [62, 6, 1.35], [94, 14, 1.05], [14, 96, 0.9], [104, 100, 0.85]].map(([x, y, s], i) => (
        <path key={i} d={CLOUD} transform={`translate(${x} ${y}) scale(${s})`} fill={u('cloud')} stroke="#6f8bff" strokeWidth="0.6" />
      ))}
      {[[26, 18, -12], [58, 14, 6], [92, 20, 14], [16, 102, 160], [104, 106, -160]].map(([x, y, r], i) => (
        <path key={i} className="fa-bolt" style={FL(i, 0.35)} d="M0 0 L-3 6 L1 7 L-2 14" transform={`translate(${x} ${y}) rotate(${r})`} fill="none" stroke="#bff6ff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {ringOf(10, 52, (x, y, _d, i) => <path key={i} d={`M${x} ${y} l-1 3`} stroke="#5cc8ff" strokeOpacity="0.6" strokeWidth="0.8" strokeLinecap="round" />, 230, 310)}
      {ringOf(10, 52, (x, y, _d, i) => <path key={`r${i}`} d={`M${x} ${y} l-1 3`} stroke="#5cc8ff" strokeOpacity="0.6" strokeWidth="0.8" strokeLinecap="round" />, 50, 130)}
    </>,
  },
  blue_phoenix: {
    grads: { wing: ['#0a3fb0', '#1e90ff', '#c8f2ff'], body: { stops: ['#1e90ff', '#e8fbff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#1e90ff" strokeWidth="2.6" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M48 109 C34 110 18 102 9 88 C1 76 -2 60 0 42 C4 54 7 60 10 63 C6 52 6 40 10 28 C12 38 13 44 15 48 C15 38 18 30 24 22 C16 36 12 56 14 72 C17 90 30 103 48 109 Z" fill={u('wing')} stroke="#c8f2ff" strokeWidth="0.6" strokeLinejoin="round" opacity="0.95" />
        </g>
      ))}
      {/* tail plumes */}
      <path d="M60 108 C52 112 46 117 42 121 C50 120 56 117 60 113 C64 117 70 120 78 121 C74 117 68 112 60 108 Z" fill={u('wing')} />
      <path d="M60 109 L60 121" stroke="#e8fbff" strokeWidth="1" />
      {/* head crest at the top */}
      <path d="M60 17 C56 12 56 6 60 0 C64 6 64 12 60 17 Z" fill={u('body')} />
      <path d="M54 14 C52 10 52 6 54 3 M66 14 C68 10 68 6 66 3" stroke="#c8f2ff" strokeWidth="1" fill="none" strokeLinecap="round" />
      {[[30, 98], [90, 98], [20, 70], [100, 70]].map(([x, y], i) => <circle key={i} className="fa-rise" style={{ animationDelay: `${i * 0.7}s` }} cx={x} cy={y} r="1.3" fill="#c8f2ff" />)}
    </>,
  },
  eternal_shadow: {
    grads: { void: ['#000000', '#1a0f3d', '#4b2bb8'] },
    draw: u => <>
      {ringOf(10, 46, (x, y, deg, i) => (
        <path key={i} className="fa-sway" style={FL(i, 0.4)} d={i % 2 ? 'M0 0 C-4 -6 4 -10 -1 -18' : 'M0 0 C5 -5 -4 -9 2 -15'} transform={`translate(${x} ${y}) rotate(${deg})`} fill="none" stroke="#2a1a66" strokeWidth="3.4" strokeLinecap="round" />
      ))}
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('void')} strokeWidth="5" />
      <g className="fa-spin" style={{ animationDuration: '60s' }}>
        <circle cx={C} cy={C} r="53" fill="none" stroke="#7a5cff" strokeOpacity="0.35" strokeWidth="0.6" />
        {['M-2 -3 L2 3 M2 -3 L-2 3', 'M0 -3.5 L0 3.5 M-2.5 -1 L2.5 -1', 'M-2.5 3 L0 -3 L2.5 3', 'M-2 -3 L2 -3 L-2 3 L2 3', 'M0 -3.5 L2.5 0 L0 3.5 L-2.5 0 Z', 'M-2.5 -3 L-2.5 3 M-2.5 0 L2.5 -3 M-2.5 0 L2.5 3', 'M-2.5 -3 C2.5 -3 2.5 3 -2.5 3', 'M0 -3.5 L0 3.5 M0 -1 L2.5 -3.5 M0 -1 L-2.5 -3.5'].map((d, i) => {
          const [x, y] = pol(53, i * 45 + 22.5);
          return <path key={i} className="fa-glow" style={{ animationDelay: `${i * 0.4}s` }} d={d} transform={`translate(${f1(x)} ${f1(y)})`} fill="none" stroke="#b9a6ff" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />;
        })}
      </g>
    </>,
  },

  // ─── Halloween Collection ─────────────────────────────────────────────────
  haunted_graveyard: {
    grads: { stone: { stops: ['#2b2f45', '#7d849e'], dir: 'v' }, moon: ['#cfd9ff', '#fffbe6'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#1a1430" strokeWidth="4.5" />
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#6bd48a" strokeOpacity="0.35" strokeWidth="0.8" />
      <circle cx="100" cy="16" r="12" fill={u('moon')} opacity="0.95" />
      <circle cx="96" cy="13" r="2" fill="#c5cbe0" opacity="0.6" /><circle cx="103" cy="20" r="1.4" fill="#c5cbe0" opacity="0.6" />
      {/* iron fence */}
      {ringOf(8, 52, (x, y, deg, i) => <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}><path d="M0 4 L0 -6 M-1.6 -4.5 L0 -7.5 L1.6 -4.5" stroke="#4c516b" strokeWidth="1.2" fill="none" /></g>, 210, 290)}
      <path d={arc(52, 210, 290)} fill="none" stroke="#4c516b" strokeWidth="1" />
      {/* tombstones */}
      <path d={TOMB} transform="translate(83 111) scale(1.1)" fill={u('stone')} stroke="#a7adc6" strokeWidth="0.6" />
      <path d="M80 106 L86 106 M83 103 L83 112" stroke="#3a3f57" strokeWidth="1.2" />
      <path d={TOMB} transform="translate(98 100) scale(0.9) rotate(8)" fill={u('stone')} stroke="#a7adc6" strokeWidth="0.6" />
      <path d="M95.5 99 L100 99 M95.5 102 L99 102" stroke="#3a3f57" strokeWidth="0.8" />
      <path d="M52 118 L52 104 L57 102 L62 104 L62 118 Z" fill={u('stone')} stroke="#a7adc6" strokeWidth="0.6" />
      <path d="M48 118 C58 114 80 114 112 112 L114 118 Z" fill="#14302a" />
      {[56, 70, 90, 104].map((x, i) => <path key={i} d={`M${x} 117 l1 -4 l1 4 l1 -3 l1 3`} stroke="#3e8a5a" strokeWidth="0.7" fill="none" />)}
    </>,
  },
  pumpkin_king: {
    grads: { pump: { stops: ['#a83a00', '#ff8a1f', '#ffc06b'], dir: 'r' }, glow: ['#ffb000', '#fff1a8'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#2a1640" strokeWidth="4" />
      {/* vines */}
      <path d={arc(48, 100, 260)} fill="none" stroke="#2f7a3c" strokeWidth="1.6" strokeDasharray="20 3 6 3" />
      {ringOf(9, 48, (x, y, deg, i) => <path key={i} d={SOFT_LEAF} transform={`translate(${x} ${y}) rotate(${deg + (i % 2 ? 60 : -60)}) scale(0.8)`} fill="#3f9e4c" />, 110, 250)}
      {[[18, 92], [102, 92]].map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(0.6)`}>
          <ellipse cx="0" cy="0" rx="11" ry="9" fill={u('pump')} /><path d="M-4 -9 C-5 -2 -5 4 -4 9 M4 -9 C5 -2 5 4 4 9" stroke="#a83a00" strokeWidth="1" fill="none" />
          <path d="M0 -9 L1 -13" stroke="#3f7a2c" strokeWidth="2" />
        </g>
      ))}
      {/* the king: a crowned jack-o'-lantern */}
      <g transform="translate(60 7) scale(0.85)">
        <ellipse cx="0" cy="0" rx="17" ry="12" fill={u('pump')} stroke="#7a2a00" strokeWidth="0.8" />
        <path d="M-6 -12 C-8 -4 -8 4 -6 12 M6 -12 C8 -4 8 4 6 12 M0 -12 L0 12" stroke="#b84800" strokeWidth="0.9" fill="none" />
        <g className="fa-glow">
          <path d="M-10 -3 L-6 -7 L-3 -2 Z M10 -3 L6 -7 L3 -2 Z" fill={u('glow')} />
          <path d="M-10 3 L-7 6 L-4 4 L-1 7 L2 4 L5 7 L8 4 L10 3 C6 9 -6 9 -10 3 Z" fill={u('glow')} />
        </g>
        <path d="M-12 -10 L-14 -22 L-7 -15 L0 -25 L7 -15 L14 -22 L12 -10 Z" fill="#6b2fbf" stroke="#c9a6ff" strokeWidth="0.8" strokeLinejoin="round" />
        <circle cx="0" cy="-17" r="1.6" fill="#39ff88" />
      </g>
    </>,
  },
  phantom_spirit: {
    grads: { mist: { stops: ['#9fb4ff', '#e9f0ff'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="46" fill="none" stroke="#c9d6ff" strokeOpacity="0.22" strokeWidth="7" />
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('mist')} strokeWidth="1.6" />
      {[[16, 22, -15], [104, 24, 15], [10, 88, 10], [108, 90, -12], [60, 112, 0]].map(([x, y, r], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
          <g className="fa-float" style={{ animationDelay: `${i * 0.6}s` }}>
            <path d={GHOST} transform={`scale(${i === 4 ? 1.15 : 1})`} fill="#eef3ff" fillOpacity="0.92" stroke="#9fb4ff" strokeWidth="0.6" />
            <ellipse cx="-2.2" cy="-2" rx="1" ry="1.5" fill="#1a2350" /><ellipse cx="2.2" cy="-2" rx="1" ry="1.5" fill="#1a2350" />
            <ellipse cx="0" cy="1.6" rx="1" ry="0.8" fill="#1a2350" />
          </g>
        </g>
      ))}
      {ringOf(3, 52, (x, y, deg, i) => <path key={i} d={`M${x} ${y} c4 -2 6 2 10 0`} transform={`rotate(${deg} ${x} ${y})`} stroke="#c9d6ff" strokeOpacity="0.5" strokeWidth="1" fill="none" strokeLinecap="round" />, 50, 310)}
    </>,
  },
  haunted_forest: {
    grads: { bark: { stops: ['#0b0a14', '#3a2c4a'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#1d1530" strokeWidth="4.5" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'} stroke={u('bark')} strokeLinecap="round" fill="none">
          <path d="M14 118 C16 96 12 78 16 58 C18 44 14 32 8 22" strokeWidth="4" />
          <path d="M15 76 C8 70 4 72 0 66 M15 58 C17 52 17 46 18 40 M12 40 C6 36 6 30 2 28 M10 28 C14 20 20 18 22 10 M15 96 C20 98 24 100 28 104" strokeWidth="1.8" />
          <path d="M18 40 C18 36 16 34 16 30 M22 10 C24 6 28 6 28 2 M0 66 C-2 62 2 60 0 56" strokeWidth="1" />
        </g>
      ))}
      {[[30, 108], [92, 30], [100, 112], [24, 30]].map(([x, y], i) => (
        <g key={i} className="fa-glow" style={{ animationDelay: `${i * 0.9}s` }}>
          <ellipse cx={x - 2.2} cy={y} rx="1.4" ry="0.9" fill="#d7ff5c" /><ellipse cx={x + 2.2} cy={y} rx="1.4" ry="0.9" fill="#d7ff5c" />
        </g>
      ))}
      <path d="M2 118 C30 112 90 112 118 118" stroke="#2a1f3d" strokeWidth="3" fill="none" />
    </>,
  },
  skeleton_king: {
    grads: { bone: { stops: ['#bdb6a3', '#fffaf0'], dir: 'v' }, gold: ['#8a5a00', '#f5c542', '#fff3b0'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#14111c" strokeWidth="5" />
      {ringOf(14, 47, (x, y, deg, i) => <path key={i} d={BONE} transform={`translate(${x} ${y}) rotate(${deg + 90}) scale(0.62)`} fill={u('bone')} stroke="#6d6655" strokeWidth="0.5" />, 30, 330)}
      {/* crossbones */}
      <path d={BONE} transform="translate(60 110) rotate(28) scale(0.95)" fill={u('bone')} stroke="#6d6655" strokeWidth="0.5" />
      <path d={BONE} transform="translate(60 110) rotate(-28) scale(0.95)" fill={u('bone')} stroke="#6d6655" strokeWidth="0.5" />
      {/* crowned skull */}
      <g transform="translate(60 6) scale(0.95)">
        <path d="M-10 0 C-10 -11 10 -11 10 0 C10 5 7 6 6 8 L6 11 L-6 11 L-6 8 C-7 6 -10 5 -10 0 Z" fill={u('bone')} stroke="#6d6655" strokeWidth="0.7" />
        <ellipse cx="-4" cy="0.5" rx="2.6" ry="3" fill="#120f1a" /><ellipse cx="4" cy="0.5" rx="2.6" ry="3" fill="#120f1a" />
        <circle className="fa-glow" cx="-4" cy="1" r="0.9" fill="#5cc8ff" /><circle className="fa-glow" cx="4" cy="1" r="0.9" fill="#5cc8ff" />
        <path d="M0 4 L-1.2 6.4 L1.2 6.4 Z" fill="#120f1a" />
        <path d="M-3 8.5 L-3 11 M0 8.5 L0 11 M3 8.5 L3 11" stroke="#6d6655" strokeWidth="0.6" />
        <path d="M-9 -7 L-10 -16 L-4.5 -11 L0 -18 L4.5 -11 L10 -16 L9 -7 Z" fill={u('gold')} stroke="#fff3b0" strokeWidth="0.6" strokeLinejoin="round" />
      </g>
    </>,
  },
  midnight_witch: {
    grads: { hat: { stops: ['#1a0b3d', '#6b2fbf'], dir: 'd' }, moon: ['#b8a6ff', '#f4f0ff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#6b2fbf" strokeWidth="3" />
      <circle cx={C} cy={C} r="47.5" fill="none" stroke="#a77bff" strokeOpacity="0.35" strokeWidth="0.8" />
      <path d="M8 30 C2 44 6 60 18 66 C12 56 12 42 20 32 C16 30 12 30 8 30 Z" fill={u('moon')} opacity="0.9" />
      {/* witch hat, tilted, on top */}
      <g transform="translate(66 11) rotate(12) scale(0.9)">
        <path d="M-24 0 C-12 -4 12 -4 24 0 C12 4 -12 4 -24 0 Z" fill={u('hat')} stroke="#c9a6ff" strokeWidth="0.7" />
        <path d="M-12 -1 C-8 -10 -4 -20 4 -24 C8 -26 12 -22 16 -24 C10 -18 10 -10 12 -1 Z" fill={u('hat')} stroke="#c9a6ff" strokeWidth="0.7" />
        <path d="M-11.6 -3 L11.8 -3 L12 -1 L-12 -1 Z" fill="#39ff88" />
        <rect x="-2" y="-4.4" width="4" height="4" fill="none" stroke="#f5c542" strokeWidth="0.9" />
      </g>
      {/* broomstick */}
      <path d="M10 104 C30 120 70 122 96 110" stroke="#6b4a2a" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M94 106 L110 96 L118 102 L116 112 L99 114 Z" fill="#c7913f" stroke="#6b4a2a" strokeWidth="0.6" />
      <path d="M100 108 L112 99 M101 111 L117 104 M102 113 L115 111" stroke="#8a5f22" strokeWidth="0.5" />
      {[[100, 40, 0.8], [110, 56, 0.6], [22, 84, 0.7]].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}><path className="fa-flutter" style={{ animationDelay: `${i * 0.35}s` }} d={BAT} fill="#0d0820" stroke="#a77bff" strokeWidth="0.6" /></g>
      ))}
      <path d={sparkle(30, 18, 2)} fill="#fff" /><path d={sparkle(104, 74, 1.6)} fill="#fff" />
    </>,
  },

  // ─── Christmas Collection ─────────────────────────────────────────────────
  frozen_christmas: {
    grads: { frost: ['#0e5f6e', '#3fb6c9', '#d6f8ff'], orn: { stops: ['#0b3aa8', '#7fd8ff'], dir: 'r' }, ribbon: { stops: ['#0a3fb0', '#4fb0ff'], dir: 'h' } },
    draw: u => <>
      <circle cx={C} cy={C} r="47" fill="none" stroke="#0b3b44" strokeWidth="8" />
      {ringOf(28, 47, (x, y, deg, i) => <path key={i} d={LEAF} transform={`translate(${x} ${y}) rotate(${deg + (i % 2 ? 50 : -50)}) scale(0.95)`} fill={u('frost')} stroke="#e9fdff" strokeWidth="0.35" />)}
      {ringOf(10, 49, (x, y, _d, i) => <g key={i}><circle cx={x} cy={y} r="1.6" fill="#ff3d5a" /><circle cx={x + 1.6} cy={y + 1.2} r="1.4" fill="#d91e40" /></g>, 18, 342)}
      {[[38, 104], [82, 104], [22, 90], [98, 90]].map(([x, y], i) => (
        <g key={i}><circle cx={x} cy={y} r="4" fill={u('orn')} stroke="#e9fdff" strokeWidth="0.5" /><rect x={x - 1.4} y={y - 5.6} width="2.8" height="2" fill="#c0d6e6" /></g>
      ))}
      {/* bow */}
      <path d="M60 110 C52 104 44 106 46 112 C48 118 56 114 60 110 C64 114 72 118 74 112 C76 106 68 104 60 110 Z" fill={u('ribbon')} stroke="#d6f8ff" strokeWidth="0.6" />
      <path d="M58 111 L54 120 M62 111 L66 120" stroke="#4fb0ff" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="60" cy="110.5" r="2.4" fill="#7fd8ff" />
    </>,
  },
  blue_winter_star: {
    grads: { star: ['#1a5cff', '#7fd8ff', '#ffffff'], frost: { stops: ['#3a7bd5', '#e6f8ff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('frost')} strokeWidth="3.5" />
      {ringOf(20, 49, (x, y, deg, i) => i % 2 ? <circle key={i} cx={x} cy={y} r="0.9" fill="#bfeaff" /> : <path key={i} d={star(x, y, 2.2, 0.9, 4, deg)} fill="#dff4ff" />, 40, 320)}
      {[-60, -30, 30, 60, 0].map((deg, i) => <path key={i} d={`M60 6 L${f1(pol(20, deg, 60, 6)[0])} ${f1(pol(20, deg, 60, 6)[1])}`} stroke="#bfeaff" strokeOpacity="0.5" strokeWidth="0.8" />)}
      <path d={star(60, 6, 12, 4.5, 8)} fill={u('star')} stroke="#ffffff" strokeWidth="0.8" strokeLinejoin="round" />
      <path d={star(60, 6, 5.6, 2.4, 4, 45)} fill="#ffffff" opacity="0.9" />
      {[[20, 30, 2.6], [100, 30, 2.6], [14, 70, 2], [106, 70, 2], [40, 112, 1.8], [80, 112, 1.8]].map(([x, y, s], i) => (
        <path key={i} className="fa-twinkle" style={{ animationDelay: `${i * 0.45}s` }} d={sparkle(x, y, s)} fill="#ffffff" />
      ))}
    </>,
  },
  snowflake_crown: {
    grads: { ice: ['#4fa6ff', '#d6f3ff', '#ffffff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('ice')} strokeWidth="3" />
      <circle cx={C} cy={C} r="47.5" fill="none" stroke="#bfeaff" strokeOpacity="0.4" strokeWidth="0.8" strokeDasharray="1 3" />
      {[[-44, 7], [-22, 9], [0, 12], [22, 9], [44, 7]].map(([deg, s], i) => {
        const [x, y] = pol(54, deg);
        return <path key={i} d={snowflake(f1(x), f1(y), s)} stroke="#eafaff" strokeWidth={i === 2 ? 1.5 : 1.2} strokeLinecap="round" fill="none" />;
      })}
      <path d={arc(50, -50, 50)} fill="none" stroke="#9fd8ff" strokeWidth="1.2" />
      {ringOf(8, 46, (x, y, _d, i) => <path key={i} d={snowflake(x, y, 2.4)} stroke="#d6f3ff" strokeWidth="0.6" fill="none" />, 80, 280)}
      {[[18, 62], [104, 60], [30, 84], [92, 86], [12, 96], [108, 98]].map(([x, y], i) => (
        <circle key={i} className="fa-drift" style={{ animationDelay: `${i * 0.9}s` }} cx={x} cy={y} r={i % 2 ? 1.2 : 1.6} fill="#ffffff" />
      ))}
    </>,
  },
  holiday_lights: {
    draw: () => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#0f3b2a" strokeWidth="3" />
      <path d={(() => {
        let d = '';
        for (let i = 0; i <= 14; i++) {
          const [x, y] = pol(i % 2 ? 46 : 50, (360 / 14) * i);
          d += `${i ? ' L' : 'M'}${f1(x)} ${f1(y)}`;
        }
        return d;
      })()} fill="none" stroke="#1f5a3a" strokeWidth="1.1" strokeLinejoin="round" />
      {ringOf(14, 50, (x, y, deg, i) => {
        const col = ['#ff4d6d', '#39ff88', '#4fb0ff', '#ffd23f', '#ff7ad9'][i % 5];
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}>
            <rect x="-1.6" y="-1" width="3.2" height="2.4" fill="#5d6b63" />
            <path className="fa-glow" style={{ animationDelay: `${(i % 5) * 0.6}s` }} d={BULB} transform="translate(0 1) scale(0.75)" fill={col} />
            <circle cx="0" cy="5" r="5" fill={col} opacity="0.18" />
          </g>
        );
      })}
    </>,
  },
  ice_kingdom: {
    grads: { ice: { stops: ['#5aa7ff', '#e9fbff'], dir: 'v' }, palace: { stops: ['#173b70', '#7fc6ff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('ice')} strokeWidth="4" />
      {ringOf(24, 44.5, (x, y, deg, i) => <path key={i} d="M0 -2.4 L1.8 0 L0 2.4 L-1.8 0 Z" transform={`translate(${x} ${y}) rotate(${deg})`} fill="#ffffff" opacity={i % 2 ? 0.35 : 0.7} />)}
      {/* palace spires */}
      <path d="M38 14 L38 4 L41 -2 L44 4 L44 14 Z M76 14 L76 4 L79 -2 L82 4 L82 14 Z M54 14 L54 2 L60 -8 L66 2 L66 14 Z" fill={u('palace')} stroke="#d6f3ff" strokeWidth="0.6" />
      {/* the arch the icicles hang from */}
      <path d={arc(53, -70, 70)} fill="none" stroke={u('ice')} strokeWidth="3.5" strokeLinecap="round" />
      {ringOf(13, 53, (x, y, deg, i) => <path key={i} d={`M-1.8 0 L0 ${[7, 11, 6, 9, 13, 8, 15, 8, 13, 9, 6, 11, 7][i]} L1.8 0 Z`} transform={`translate(${x} ${y}) rotate(${deg + 180})`} fill={u('ice')} opacity="0.95" />, -66, 66)}
      {/* frozen pillars at the bottom */}
      {[24, 96].map((x, i) => <path key={i} d={`M${x - 4} 118 L${x - 3} 92 L${x} 88 L${x + 3} 92 L${x + 4} 118 Z`} fill={u('palace')} stroke="#d6f3ff" strokeWidth="0.6" />)}
    </>,
  },
  winter_guardian: {
    grads: { pine: { stops: ['#05303a', '#1d8c8f'], dir: 'v' }, frost: { stops: ['#6d8fb8', '#f0f8ff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('frost')} strokeWidth="4" />
      {[[14, 96, 1.4], [28, 108, 1], [106, 96, 1.4], [92, 108, 1]].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y}) scale(${s})`}>
          <path d={PINE} fill={u('pine')} stroke="#9fe7e0" strokeWidth="0.4" />
          <path d="M0 -14 L3 -9.5 L-3 -9.5 Z M-4 2 L4 2 L5.5 4 L-5.5 4 Z" fill="#ffffff" opacity="0.9" />
          <rect x="-1" y="9" width="2" height="3" fill="#4a3a2a" />
        </g>
      ))}
      <path d={SHIELD} transform="translate(60 112) scale(0.95)" fill="#0d2347" stroke={u('frost')} strokeWidth="1.6" />
      <path d={snowflake(60, 111, 5)} stroke="#d6f3ff" strokeWidth="1" strokeLinecap="round" fill="none" />
      <path d={arc(51, -40, 40)} fill="none" stroke="#e6f8ff" strokeWidth="2.4" strokeLinecap="round" />
      {[[40, 6], [80, 6], [60, 2]].map(([x, y], i) => <path key={i} d={snowflake(x, y, 3.4)} stroke="#e6f8ff" strokeWidth="0.8" fill="none" />)}
      {[[22, 40], [98, 40], [12, 58], [108, 58]].map(([x, y], i) => <circle key={i} className="fa-drift" style={{ animationDelay: `${i * 1.1}s` }} cx={x} cy={y} r="1.3" fill="#ffffff" />)}
    </>,
  },

  // ─── Birthday Collection ──────────────────────────────────────────────────
  birthday_royalty: {
    grads: { gold: ['#a8730a', '#ffd84d', '#fff6c2'], party: { stops: ['#7a3cff', '#ff5fd2'], dir: 'h' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('party')} strokeWidth="3.4" />
      <path d="M36 22 L32 2 L44 12 L52 -2 L60 10 L68 -2 L76 12 L88 2 L84 22 Z" fill={u('gold')} stroke="#fff6c2" strokeWidth="0.8" strokeLinejoin="round" />
      {[[42, 16, '#ff5fd2'], [52, 18, '#4fb0ff'], [60, 15, '#39ff88'], [68, 18, '#ff5fd2'], [78, 16, '#4fb0ff']].map(([x, y, c], i) => <circle key={i} cx={x as number} cy={y as number} r="1.6" fill={c as string} />)}
      {[[32, 2], [52, -2], [68, -2], [88, 2]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" fill="#ff5fd2" stroke="#fff6c2" strokeWidth="0.5" />)}
      {/* streamers */}
      <path d="M14 70 C6 78 18 84 10 92 C4 98 14 104 8 112" stroke="#4fb0ff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <path d="M106 70 C114 78 102 84 110 92 C116 98 106 104 112 112" stroke="#ff5fd2" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      {/* confetti */}
      {[[20, 40, '#ffd84d', 20], [100, 38, '#39ff88', -30], [26, 104, '#ff5fd2', 40], [94, 106, '#4fb0ff', -10], [60, 114, '#ffd84d', 60], [12, 54, '#ff7a3d', 0], [108, 54, '#7a3cff', 30]].map(([x, y, c, r], i) => (
        <rect key={i} x={(x as number) - 2} y={(y as number) - 1} width="4" height="2" rx="0.5" fill={c as string} transform={`rotate(${r} ${x} ${y})`} />
      ))}
      {[[34, 110], [86, 112], [16, 26], [104, 24]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.4" fill={['#39ff88', '#ffd84d', '#4fb0ff', '#ff5fd2'][i]} />)}
    </>,
  },
  celebration_fireworks: {
    draw: () => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#1a2a6e" strokeWidth="3" />
      <circle cx={C} cy={C} r="44" fill="none" stroke="#7fd8ff" strokeOpacity="0.5" strokeWidth="0.8" strokeDasharray="1 2" />
      {[[16, 18, 13, '#ff5fd2'], [104, 16, 12, '#4fb0ff'], [12, 100, 10, '#ffd84d'], [108, 102, 11, '#39ff88'], [60, 4, 7, '#ffffff']].map(([x, y, r, c], k) => (
        <g key={k} className="fa-burst" style={{ animationDelay: `${k * 0.7}s`, transformOrigin: `${x}px ${y}px` }}>
          {Array.from({ length: 12 }, (_, i) => {
            const [x2, y2] = pol(r as number, i * 30, x as number, y as number);
            const [x1, y1] = pol((r as number) * 0.35, i * 30, x as number, y as number);
            return <g key={i}><path d={`M${f1(x1)} ${f1(y1)} L${f1(x2)} ${f1(y2)}`} stroke={c as string} strokeWidth="1" strokeLinecap="round" /><circle cx={f1(x2)} cy={f1(y2)} r="1" fill={c as string} /></g>;
          })}
          <circle cx={x} cy={y} r="1.4" fill="#ffffff" />
        </g>
      ))}
      <path d="M30 118 C28 110 22 106 18 106 M90 118 C92 110 100 108 104 108" stroke="#7fd8ff" strokeOpacity="0.6" strokeWidth="0.8" fill="none" strokeDasharray="2 2" />
    </>,
  },
  legendary_birthday: {
    grads: { cake: { stops: ['#3a1a8f', '#7a3cff'], dir: 'v' }, icing: { stops: ['#bfeaff', '#ffffff'], dir: 'v' }, gold: ['#a8730a', '#ffd84d', '#fff6c2'], flame: ['#1e90ff', '#9fe3ff', '#ffffff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('gold')} strokeWidth="3.5" />
      {ringOf(18, 48.5, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="1" fill={['#ff5fd2', '#4fb0ff', '#39ff88', '#ffd84d'][i % 4]} />, 0, 360)}
      {/* layered cake in the lower-right corner, outside the photo */}
      <g transform="translate(101 103) scale(0.62)">
        <rect x="-24" y="2" width="48" height="16" rx="3" fill={u('cake')} stroke="#c9a6ff" strokeWidth="0.8" />
        <path d="M-24 4 L24 4 L24 6 C20 10 18 6 14 9 C10 6 6 10 2 7 C-2 10 -6 6 -10 9 C-14 6 -18 10 -24 8 Z" fill={u('icing')} />
        <rect x="-17" y="-10" width="34" height="13" rx="3" fill={u('cake')} stroke="#c9a6ff" strokeWidth="0.8" />
        <path d="M-17 -9 L17 -9 L17 -7 C13 -4 11 -7 7 -5 C3 -7 -1 -4 -5 -6 C-9 -4 -13 -7 -17 -5 Z" fill={u('icing')} />
        {[-9, 0, 9].map((x, i) => (
          <g key={i}>
            <rect x={x - 1.6} y="-20" width="3.2" height="10" fill="#e6f8ff" stroke="#4fb0ff" strokeWidth="0.5" />
            <path className="fa-sway" style={FL(i, 0.4)} d={FLAME} transform={`translate(${x} -21) scale(0.7)`} fill={u('flame')} />
          </g>
        ))}
      </g>
      <path d={GEM} transform="translate(19 104) scale(0.9)" fill="#7a3cff" stroke="#fff6c2" strokeWidth="0.6" />
      <path d="M44 20 L48 10 L54 16 L60 6 L66 16 L72 10 L76 20 Z" fill={u('gold')} stroke="#fff6c2" strokeWidth="0.7" strokeLinejoin="round" />
      {[[22, 30], [98, 30]].map(([x, y], i) => <path key={i} d={star(x, y, 4, 1.6)} fill="#ffd84d" />)}
    </>,
  },
  birthday_flame: {
    grads: { flame: ['#0a3fb0', '#38b6ff', '#ffffff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#0e2a6b" strokeWidth="3" />
      {ringOf(12, 47, (x, y, deg, i) => {
        const col = ['#ff5fd2', '#4fb0ff', '#39ff88', '#ffd84d'][i % 4];
        return (
          <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}>
            <rect x="-1.8" y="-9" width="3.6" height="9" rx="0.8" fill="#f4f9ff" />
            <path d="M-1.8 -7 L1.8 -9 M-1.8 -4 L1.8 -6 M-1.8 -1 L1.8 -3" stroke={col} strokeWidth="1" />
            <path d="M0 -9 L0 -10.4" stroke="#333" strokeWidth="0.5" />
            <path className="fa-sway" style={FL(i, 0.25)} d={FLAME} transform="translate(0 -11) scale(0.55)" fill={u('flame')} />
          </g>
        );
      })}
      {ringOf(12, 44, (x, y, _d, i) => <circle key={i} cx={x} cy={y} r="1.2" fill="#ffd84d" opacity="0.8" />, 15, 375)}
    </>,
  },
  diamond_celebration: {
    grads: { dia: { stops: ['#8fd8ff', '#ffffff', '#b9a6ff'], dir: 'd' }, deep: { stops: ['#1a5cff', '#a8f0ff'], dir: 'd' } },
    draw: u => <>
      <path d={(() => {
        let d = '';
        for (let i = 0; i < 24; i++) { const [x, y] = pol(i % 2 ? 43.5 : 46.5, i * 15); d += `${i ? ' L' : 'M'}${f1(x)} ${f1(y)}`; }
        return d + ' Z';
      })()} fill="none" stroke={u('deep')} strokeWidth="3" strokeLinejoin="round" />
      {ringOf(24, 45, (x, y, deg, i) => <path key={i} d="M0 -2 L1.4 0 L0 2 L-1.4 0 Z" transform={`translate(${x} ${y}) rotate(${deg})`} fill={i % 2 ? '#ffffff' : '#b9e8ff'} />)}
      {[[0, 14, 1.9], [90, 9, 1.2], [180, 9, 1.2], [270, 9, 1.2], [45, 6, 0.8], [135, 6, 0.8], [225, 6, 0.8], [315, 6, 0.8]].map(([deg, r, s], i) => {
        const [x, y] = pol(51 + (r as number) / 3, deg as number);
        return (
          <g key={i} transform={`translate(${f1(x)} ${f1(y)}) rotate(${deg}) scale(${s})`}>
            <path d="M-6 -2 L-3 -6 L3 -6 L6 -2 L0 7 Z" fill={u('dia')} stroke="#ffffff" strokeWidth="0.6" strokeLinejoin="round" />
            <path d="M-6 -2 L6 -2 M-3 -6 L-1.5 -2 L0 7 M3 -6 L1.5 -2 L0 7" stroke="#6f8bbf" strokeWidth="0.35" fill="none" />
          </g>
        );
      })}
      {[[30, 100], [90, 100], [16, 40], [104, 40]].map(([x, y], i) => <path key={i} className="fa-rise" style={{ animationDelay: `${i * 0.8}s` }} d={sparkle(x, y, 2)} fill="#ffffff" />)}
    </>,
  },

  // ─── Animal Collection ────────────────────────────────────────────────────
  wolf_spirit: {
    grads: { spirit: { stops: ['#2d5bd9', '#bfeaff'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#173070" strokeWidth="4" />
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#8fd8ff" strokeOpacity="0.4" strokeWidth="0.8" />
      <circle cx="108" cy="12" r="11" fill="#dff4ff" opacity="0.2" />
      {/* howling wolf, nose up, on the upper right of the ring */}
      <path d="M84 14 C86 8 90 4 94 2 L98 -4 L100 2 C104 0 108 -4 114 -6 C112 -2 110 2 106 6 C110 8 114 12 118 20 C114 22 110 22 106 20 C106 26 110 32 114 36 C106 36 98 30 94 24 C90 22 86 20 84 14 Z" fill={u('spirit')} stroke="#e6f8ff" strokeWidth="0.7" strokeLinejoin="round" opacity="0.95" />
      <circle cx="102" cy="6" r="0.9" fill="#0b1838" />
      {/* paw-print trail around the lower left */}
      {ringOf(6, 51, (x, y, deg, i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${deg + 90}) scale(0.9)`} fill="#8fd8ff" opacity={0.45 + i * 0.09}>
          <path d={PAW} transform="translate(0 1.6)" />
          <circle cx="-2.6" cy="-2" r="1" /><circle cx="-0.9" cy="-3.2" r="1" /><circle cx="0.9" cy="-3.2" r="1" /><circle cx="2.6" cy="-2" r="1" />
        </g>
      ), 140, 290)}
    </>,
  },
  phoenix_wings: {
    grads: { fire: { stops: ['#ff6a1f', '#ffb347', '#38b6ff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#ff8a3d" strokeWidth="2.6" />
      <circle cx={C} cy={C} r="47" fill="none" stroke="#38b6ff" strokeOpacity="0.4" strokeWidth="0.8" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          {[0, 1, 2, 3, 4].map(i => (
            <path key={i} d="M0 0 C-4 -10 -2 -22 6 -32 C6 -22 8 -12 4 0 Z" transform={`translate(${52 - i * 6} ${20 + i * 3}) rotate(${-22 - i * 14}) scale(${1.1 - i * 0.08})`} fill={u('fire')} stroke="#ffe2b8" strokeWidth="0.5" opacity="0.95" />
          ))}
        </g>
      ))}
      <path d="M60 22 C56 16 56 10 60 4 C64 10 64 16 60 22 Z" fill="#ffd27a" stroke="#fff" strokeWidth="0.5" />
      {[[44, 110], [76, 110], [60, 116], [16, 84], [104, 84]].map(([x, y], i) => <circle key={i} className="fa-rise" style={{ animationDelay: `${i * 0.6}s` }} cx={x} cy={y} r="1.3" fill={i % 2 ? '#ffb347' : '#8fd8ff'} />)}
    </>,
  },
  dragon_guardian: {
    grads: { scale: { stops: ['#043b33', '#18b39a'], dir: 'd' }, wing: { stops: ['#032822', '#0f7a6a'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#06302a" strokeWidth="5" />
      {ringOf(16, 44.5, (x, y, deg, i) => <path key={i} d="M0 -2.6 L2.4 1.6 L-2.4 1.6 Z" transform={`translate(${x} ${y}) rotate(${deg})`} fill="#2fe0c0" opacity="0.6" />)}
      {/* membrane wings on the sides */}
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M18 40 L2 30 L6 46 L0 52 L8 60 L2 70 L12 74 L10 86 L20 80 Z" fill={u('wing')} stroke="#2fe0c0" strokeWidth="0.7" strokeLinejoin="round" />
          <path d="M18 40 L6 46 M18 50 L8 60 M18 64 L12 74" stroke="#2fe0c0" strokeOpacity="0.6" strokeWidth="0.6" />
          {/* claws gripping the ring */}
          <path d="M34 98 L30 106 M38 101 L35 110 M42 103 L41 112" stroke="#d6fff6" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      ))}
      {/* head over the top of the ring, facing forward */}
      <g transform="translate(60 5) scale(0.95)">
        <path d="M-12 4 C-14 -4 -10 -12 0 -12 C10 -12 14 -4 12 4 C10 10 4 12 0 12 C-4 12 -10 10 -12 4 Z" fill={u('scale')} stroke="#7ff5e0" strokeWidth="0.8" />
        <path d="M-9 -9 L-16 -20 L-6 -12 Z M9 -9 L16 -20 L6 -12 Z" fill="#d6fff6" />
        <path d="M-6 0 L-2 1 L-6 2.4 Z M6 0 L2 1 L6 2.4 Z" fill="#ffe14d" />
        <path d="M-3 8 L-2 6 M3 8 L2 6" stroke="#021a16" strokeWidth="1" strokeLinecap="round" />
      </g>
    </>,
  },
  tiger_fury: {
    grads: { fur: { stops: ['#c24a00', '#ff9a2e'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="45" fill="none" stroke={u('fur')} strokeWidth="6" />
      {ringOf(18, 45, (x, y, deg, i) => <path key={i} d={i % 2 ? 'M0 -3.4 C1.4 -1 1 1 0 3.4 C-0.6 1 -0.6 -1 0 -3.4 Z' : 'M-0.6 -3.4 C1 -1.6 1.6 1 0 3.4 C-1.4 1 -1.4 -1.4 -0.6 -3.4 Z'} transform={`translate(${x} ${y}) rotate(${deg + 90}) scale(1.1)`} fill="#1a0f05" />)}
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M28 22 C24 10 26 4 30 2 C36 2 42 8 44 16 Z" fill={u('fur')} stroke="#1a0f05" strokeWidth="1" />
          <path d="M31 16 C30 10 31 7 33 6 C36 7 39 10 40 14 Z" fill="#fff2e0" />
        </g>
      ))}
      <g stroke="#ffd2a1" strokeWidth="1.8" strokeLinecap="round"><path d="M92 92 L110 112" /><path d="M86 98 L102 118" /><path d="M98 86 L116 104" /></g>
      <g stroke="#ff6a1f" strokeOpacity="0.5" strokeWidth="4" strokeLinecap="round"><path d="M92 92 L110 112" /><path d="M86 98 L102 118" /><path d="M98 86 L116 104" /></g>
    </>,
  },
  panther_shadow: {
    grads: { sheen: { stops: ['#05040a', '#2a1d4f', '#05040a'], dir: 'h' } },
    draw: u => <>
      <circle cx={C} cy={C} r="45" fill="none" stroke={u('sheen')} strokeWidth="6" />
      <path d={arc(45, -60, 30)} fill="none" stroke="#a77bff" strokeOpacity="0.5" strokeWidth="1" strokeLinecap="round" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M30 24 C28 14 30 6 34 4 C40 6 46 12 48 18 Z" fill="#0a0814" stroke="#6b4fd1" strokeWidth="0.8" />
          <path d="M34 16 C33 11 34 8 36 7 C39 9 42 12 43 15 Z" fill="#2a1d4f" />
        </g>
      ))}
      {/* glowing eyes between the ears */}
      <g className="fa-glow">
        <path d="M48 12 C50 9 54 9 56 12 C54 14 50 14 48 12 Z M64 12 C66 9 70 9 72 12 C70 14 66 14 64 12 Z" fill="#7dff8a" />
      </g>
      <path d="M52 10.5 L52 13.5 M68 10.5 L68 13.5" stroke="#06200c" strokeWidth="0.9" />
      {/* tail curling round the bottom */}
      <path d="M100 96 C106 108 94 120 76 118 C62 116 56 108 62 104" fill="none" stroke="#0a0814" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M100 96 C106 108 94 120 76 118 C62 116 56 108 62 104" fill="none" stroke="#6b4fd1" strokeOpacity="0.5" strokeWidth="0.8" />
    </>,
  },
  arctic_fox: {
    grads: { fur: { stops: ['#c8dcf2', '#ffffff'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('fur')} strokeWidth="4" />
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#8fd8ff" strokeOpacity="0.5" strokeWidth="0.8" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M28 24 L18 0 L46 16 Z" fill={u('fur')} stroke="#8fb4dd" strokeWidth="0.8" strokeLinejoin="round" />
          <path d="M28 19 L23 7 L38 15 Z" fill="#ffd6e6" opacity="0.8" />
        </g>
      ))}
      {/* fluffy tail wrapped round the bottom */}
      <path d="M14 76 C8 98 24 120 56 118 C80 116 96 110 106 98 C100 112 82 122 58 122 C24 122 4 102 14 76 Z" fill={u('fur')} stroke="#8fb4dd" strokeWidth="0.7" />
      <path d="M96 104 C104 100 110 92 112 86 C112 96 108 104 100 110 Z" fill="#ffffff" />
      {[[20, 40], [100, 40], [10, 60], [110, 62]].map(([x, y], i) => <circle key={i} className="fa-drift" style={{ animationDelay: `${i * 1.2}s` }} cx={x} cy={y} r="1.4" fill="#ffffff" />)}
    </>,
  },
  raven_spirit: {
    grads: { plume: ['#04050f', '#1e1846', '#5a3fd1'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#0e0b24" strokeWidth="4" />
      <circle cx={C} cy={C} r="47.5" fill="none" stroke="#7a5cff" strokeOpacity="0.3" strokeWidth="0.8" />
      {/* raven perched on the upper right of the ring */}
      <g transform="translate(92 22) rotate(30)">
        <path d="M-12 4 C-10 -4 -2 -8 6 -6 L10 -10 L16 -9 L11 -6 C14 -4 15 0 12 4 C8 9 -4 10 -12 4 Z" fill={u('plume')} stroke="#8a74ff" strokeWidth="0.6" />
        <path d="M-12 4 L-22 8 L-20 2 L-24 0 Z" fill={u('plume')} stroke="#8a74ff" strokeWidth="0.5" />
        <path d="M-6 -2 C0 -4 6 0 4 4" stroke="#8a74ff" strokeOpacity="0.6" strokeWidth="0.6" fill="none" />
        <circle cx="8.5" cy="-6.5" r="1" fill="#9af0ff" />
        <path d="M-2 8 L-2 12 M2 8 L2 12" stroke="#c9c2ff" strokeWidth="0.8" />
      </g>
      {[[18, 60, 25, 0], [26, 96, -30, 2], [98, 100, 40, 4], [10, 30, 10, 6]].map(([x, y, r, d], i) => (
        <path key={i} className="fa-feather" style={{ animationDelay: `${d}s` }} d={FEATHER} transform={`translate(${x} ${y}) rotate(${r}) scale(0.42)`} fill="#1e1846" stroke="#8a74ff" strokeWidth="0.8" />
      ))}
    </>,
  },
  lion_king: {
    grads: { mane: { stops: ['#7a3a00', '#e08a1e', '#ffd27a'], dir: 'r' }, gold: ['#a8730a', '#ffd84d', '#fff6c2'] },
    draw: u => <>
      {ringOf(22, 50, (x, y, deg, i) => <path key={i} d="M0 4 C-5 0 -5 -8 0 -12 C1 -7 4 -4 3 2 Z" transform={`translate(${x} ${y}) rotate(${deg}) scale(${i % 2 ? 1 : 1.25})`} fill={u('mane')} stroke="#6b3200" strokeWidth="0.5" />)}
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#b86a12" strokeWidth="3.5" />
      <circle cx={C} cy={C} r="44.5" fill="none" stroke="#ffe0a3" strokeOpacity="0.6" strokeWidth="0.8" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          <path d="M34 20 C30 14 32 8 38 8 C42 10 44 14 42 18 Z" fill="#d98a2b" stroke="#6b3200" strokeWidth="0.6" />
        </g>
      ))}
      <path d="M44 14 L46 2 L53 8 L60 -2 L67 8 L74 2 L76 14 Z" fill={u('gold')} stroke="#fff6c2" strokeWidth="0.7" strokeLinejoin="round" />
      <circle cx="60" cy="9" r="1.6" fill="#4fb0ff" />
    </>,
  },

  // ─── Exclusive Legendary Collection ───────────────────────────────────────
  founder_frame: {
    grads: { gold: ['#8a5a00', '#f5c542', '#fff3b0'], blue: { stops: ['#0a3fb0', '#7fd8ff'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('blue')} strokeWidth="3" />
      <circle cx={C} cy={C} r="48" fill="none" stroke={u('gold')} strokeWidth="1.6" />
      {ringOf(12, 48, (x, y, _d, i) => <circle key={i} className="fa-glow" style={{ animationDelay: `${i * 0.25}s` }} cx={x} cy={y} r="1.4" fill="#7fd8ff" />, 30, 330)}
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          {ringOf(5, 53, (x, y, deg, i) => <path key={i} d={SOFT_LEAF} transform={`translate(${x} ${y}) rotate(${deg + 40})`} fill={u('gold')} />, 215, 265)}
        </g>
      ))}
      <path d={star(60, 10, 9, 4)} fill={u('gold')} stroke="#fff3b0" strokeWidth="0.6" />
      {/* founder banner */}
      <path d="M26 104 L94 104 L90 110 L94 116 L26 116 L30 110 Z" fill="#0b2a8f" stroke={u('gold')} strokeWidth="1" />
      <text x="60" y="113" textAnchor="middle" fontSize="7" fontWeight="800" letterSpacing="1.4" fill="#fff3b0" fontFamily="system-ui, sans-serif">FOUNDER</text>
    </>,
  },
  og_legend: {
    grads: { neon: { stops: ['#00c8ff', '#39ff88'], dir: 'h' }, plate: { stops: ['#05112b', '#0b2a8f'], dir: 'v' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('neon')} strokeWidth="2.6" />
      {ringOf(16, 49, (x, y, deg, i) => <path key={i} d="M-3 -1.6 L0 1.6 L3 -1.6" transform={`translate(${x} ${y}) rotate(${deg + 180})`} fill="none" stroke={i % 2 ? '#39ff88' : '#00c8ff'} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />)}
      <rect x="40" y="0" width="40" height="18" rx="5" fill={u('plate')} stroke={u('neon')} strokeWidth="1.4" />
      <text x="60" y="13.5" textAnchor="middle" fontSize="12" fontWeight="900" fill="#e8fff2" fontFamily="system-ui, sans-serif">OG</text>
      <rect x="34" y="106" width="52" height="11" rx="5.5" fill={u('plate')} stroke="#39ff88" strokeOpacity="0.7" strokeWidth="0.8" />
      <text x="60" y="114" textAnchor="middle" fontSize="6" fontWeight="800" letterSpacing="1.2" fill="#9fffc4" fontFamily="system-ui, sans-serif">LEGEND</text>
    </>,
  },
  eternal_flame: {
    grads: { fire: ['#0636a0', '#1e90ff', '#9fe3ff', '#ffffff'], core: ['#bfeaff', '#ffffff'] },
    draw: u => <>
      <circle cx={C} cy={C} r="44" fill="none" stroke="#0a3fb0" strokeWidth="3" />
      {ringOf(14, 48, (x, y, deg, i) => <g key={`b${i}`} transform={`translate(${x} ${y}) rotate(${deg + 12.8})`}><path className="fa-sway" style={FL(i, 0.3)} d={TALL_FLAME} transform="scale(0.8)" fill="#0a3fb0" opacity="0.8" /></g>)}
      {ringOf(14, 48, (x, y, deg, i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${deg})`}>
          <g className="fa-sway" style={FL(i + 3, 0.3)}>
            <path d={TALL_FLAME} fill={u('fire')} />
            <path d={FLAME_CORE} transform="translate(0 -1) scale(0.7)" fill={u('core')} />
          </g>
        </g>
      ))}
      {[[20, 20], [100, 20], [14, 96], [106, 96]].map(([x, y], i) => <circle key={i} className="fa-rise" style={{ animationDelay: `${i * 0.7}s` }} cx={x} cy={y} r="1.2" fill="#bfeaff" />)}
    </>,
  },
  legendary_guardian: {
    grads: { wing: { stops: ['#5aa7ff', '#ffffff'], dir: 'v' }, gold: ['#8a5a00', '#f5c542', '#fff3b0'], halo: ['#7fd8ff', '#ffffff'] },
    draw: u => <>
      {ringOf(24, 54, (x, y, deg, i) => <path key={i} d={`M${f1(pol(48, deg)[0])} ${f1(pol(48, deg)[1])} L${x} ${y}`} stroke="#bfeaff" strokeOpacity={i % 2 ? 0.25 : 0.5} strokeWidth="0.8" />)}
      <circle className="fa-pulse" cx={C} cy={C} r="47" fill="none" stroke={u('halo')} strokeWidth="1.4" />
      <circle cx={C} cy={C} r="44" fill="none" stroke={u('gold')} strokeWidth="3" />
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          {[0, 1, 2, 3].map(i => (
            <path key={i} d={FEATHER} transform={`translate(${16 - i * 2} ${54 + i * 9}) rotate(${-60 - i * 22}) scale(${1.1 - i * 0.12} 1.4) translate(0 -9)`} fill={u('wing')} stroke="#7fb4ff" strokeWidth="0.5" />
          ))}
        </g>
      ))}
      <path d="M46 14 L44 4 L52 9 L60 0 L68 9 L76 4 L74 14 Z" fill={u('gold')} stroke="#fff3b0" strokeWidth="0.7" strokeLinejoin="round" />
      <path d={SHIELD} transform="translate(60 112) scale(0.9)" fill="#0b2a8f" stroke={u('gold')} strokeWidth="1.4" />
      <path d={star(60, 111, 4, 1.7)} fill="#fff3b0" />
    </>,
  },
  legend_100: {
    grads: { bronze: ['#6b3a12', '#d98a4a', '#ffd9b0'], blue: { stops: ['#0a3fb0', '#7fd8ff'], dir: 'd' } },
    draw: u => <>
      <circle cx={C} cy={C} r="44.5" fill="none" stroke={u('blue')} strokeWidth="3" />
      {ringOf(50, 48, (x, y, deg, i) => <path key={i} d={`M${x} ${y} L${f1(pol(i % 5 ? 50 : 51.5, deg)[0])} ${f1(pol(i % 5 ? 50 : 51.5, deg)[1])}`} stroke="#7fd8ff" strokeOpacity={i % 5 ? 0.4 : 0.9} strokeWidth="0.7" />)}
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          {ringOf(5, 54, (x, y, deg, i) => <path key={i} d={SOFT_LEAF} transform={`translate(${x} ${y}) rotate(${deg + 40})`} fill={u('bronze')} />, 205, 250)}
        </g>
      ))}
      {/* medal on a ribbon */}
      <path d="M52 104 L46 121 L53 118 L57 124 L60 108 Z M68 104 L74 121 L67 118 L63 124 L60 108 Z" fill="#1a5cff" stroke="#7fd8ff" strokeWidth="0.5" />
      <circle cx="60" cy="111" r="9" fill={u('bronze')} stroke="#fff0dc" strokeWidth="0.8" />
      <text x="60" y="114" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#3a1a05" fontFamily="system-ui, sans-serif">100</text>
      {[[24, 24], [96, 24]].map(([x, y], i) => <circle key={i} className="fa-rise" style={{ animationDelay: `${i}s` }} cx={x} cy={y} r="1.2" fill="#ffd9b0" />)}
    </>,
  },
  legend_365: {
    grads: { silver: ['#5d6b85', '#c9d6ea', '#ffffff'], sun: { stops: ['#ffd84d', '#fff6c2'], dir: 'r' } },
    draw: u => <>
      {ringOf(12, 45, (_x, _y, deg, i) => <path key={i} d={arc(45, deg + 2, deg + 28)} fill="none" stroke={i % 3 === 0 ? '#7fd8ff' : u('silver')} strokeWidth="4.5" />)}
      {ringOf(12, 51, (x, y, deg, i) => <path key={i} className="fa-glow" style={{ animationDelay: `${i * 0.3}s` }} d={['M-1.6 -2 L1.6 2 M1.6 -2 L-1.6 2', 'M0 -2.4 L0 2.4 M-1.6 0 L1.6 0', 'M-1.8 2 L0 -2 L1.8 2'][i % 3]} transform={`translate(${x} ${y}) rotate(${deg})`} stroke="#bfeaff" strokeWidth="0.9" strokeLinecap="round" fill="none" />, 15, 375)}
      {/* sun and moon: a full year */}
      <circle cx="44" cy="10" r="7" fill={u('sun')} />
      {ringOf(8, 10, (x, y, deg, i) => <path key={i} d={`M${f1(pol(8.5, deg, 44, 10)[0])} ${f1(pol(8.5, deg, 44, 10)[1])} L${f1(pol(11, deg, 44, 10)[0])} ${f1(pol(11, deg, 44, 10)[1])}`} stroke="#ffd84d" strokeWidth="1" />)}
      <path d="M80 2 C72 4 70 14 76 19 C80 22 86 21 88 18 C82 18 78 14 78 9 C78 6 79 4 80 2 Z" fill="#dff4ff" />
      <rect x="38" y="104" width="44" height="13" rx="4" fill="#0b1838" stroke={u('silver')} strokeWidth="1.2" />
      <text x="60" y="113.6" textAnchor="middle" fontSize="8.5" fontWeight="900" fill="#e6f2ff" fontFamily="system-ui, sans-serif">365</text>
    </>,
  },
  legend_1000: {
    grads: { plat: ['#4a5d8a', '#dfe9ff', '#ffffff'], gem: { stops: ['#7a3cff', '#00e5ff'], dir: 'd' }, gold: ['#8a5a00', '#f5c542', '#fff3b0'] },
    draw: u => <>
      <circle cx={C} cy={C} r="43.5" fill="none" stroke={u('plat')} strokeWidth="2" />
      <circle cx={C} cy={C} r="46.5" fill="none" stroke={u('gem')} strokeWidth="2" />
      <circle cx={C} cy={C} r="49.5" fill="none" stroke={u('plat')} strokeWidth="1" />
      <g className="fa-spin" style={{ animationDuration: '30s' }}>
        {ringOf(6, 53, (x, y, _d, i) => <circle key={i} className="fa-glow" style={{ animationDelay: `${i * 0.4}s` }} cx={x} cy={y} r="1.8" fill="#9af0ff" />)}
      </g>
      {[1, -1].map(side => (
        <g key={side} transform={side === 1 ? undefined : 'translate(120 0) scale(-1 1)'}>
          {[0, 1, 2].map(i => <path key={i} d={FEATHER} transform={`translate(${14 - i} ${48 + i * 8}) rotate(${-70 - i * 22}) scale(0.9 1.2) translate(0 -9)`} fill={u('plat')} stroke="#9fb8e6" strokeWidth="0.5" />)}
        </g>
      ))}
      <path d="M36 18 L32 0 L44 9 L52 -4 L60 6 L68 -4 L76 9 L88 0 L84 18 Z" fill={u('gold')} stroke="#fff3b0" strokeWidth="0.8" strokeLinejoin="round" />
      {[44, 60, 76].map((x, i) => <path key={i} d={GEM} transform={`translate(${x} ${i === 1 ? 11 : 13}) scale(${i === 1 ? 0.8 : 0.6})`} fill={u('gem')} stroke="#fff" strokeWidth="0.5" />)}
      <path d="M30 104 L90 104 L86 118 L34 118 Z" fill="#0b1030" stroke={u('gem')} strokeWidth="1.2" />
      <text x="60" y="114.5" textAnchor="middle" fontSize="9" fontWeight="900" letterSpacing="0.6" fill="#ffffff" fontFamily="system-ui, sans-serif">1,000</text>
    </>,
  },
};

/** Frame ids that have artwork (every catalog frame does; tested). */
export const FRAME_ART_IDS = Object.keys(DESIGNS);

function gradientEl(key: string, g: Grad | { stops: Grad; dir: 'v' | 'h' | 'd' | 'r' }) {
  const { stops, dir } = Array.isArray(g) ? { stops: g, dir: 'v' as const } : g;
  const st = stops.map((c, i) => <stop key={i} offset={stops.length === 1 ? 0 : i / (stops.length - 1)} stopColor={c} />);
  if (dir === 'r') return <radialGradient key={key} id={key} cx="0.4" cy="0.35" r="0.75">{[...st].reverse()}</radialGradient>;
  const xy = dir === 'h' ? { x1: 0, y1: 0, x2: 1, y2: 0 } : dir === 'd' ? { x1: 0, y1: 1, x2: 1, y2: 0 } : { x1: 0, y1: 1, x2: 0, y2: 0 };
  return <linearGradient key={key} id={key} {...xy}>{st}</linearGradient>;
}

/**
 * One frame's artwork. `still` draws it without motion (small avatars, low-power devices);
 * reduced-motion preferences also stop all motion (rewards.css).
 */
export function FrameArt({ frameId, size = 120, className, still }: { frameId: string; size?: number; className?: string; still?: boolean }) {
  const id = useId().replace(/:/g, '');
  const design = DESIGNS[frameId];
  if (!design) return null;
  const u = (name: string) => `url(#${name}${id})`;
  return (
    <svg className={['frame-art', `fa-${frameId}`, still && 'fa-still', className].filter(Boolean).join(' ')} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false" data-frame-art={frameId}>
      {design.grads && <defs>{Object.entries(design.grads).map(([k, g]) => gradientEl(`${k}${id}`, g))}</defs>}
      {design.draw(u)}
    </svg>
  );
}

/** Wraps an avatar with an equipped frame. Unknown or empty frame ids render the avatar as is. */
export function FramedAvatar({ frameId, children, className, still }: { frameId?: string | null; children: ReactNode; className?: string; still?: boolean }) {
  const frame = frameId ? FRAME_BY_ID.get(frameId) : undefined;
  if (!frame) return <>{children}</>;
  return (
    <span className={['framed-avatar', className].filter(Boolean).join(' ')} data-frame={frame.id}>
      {children}
      <FrameArt frameId={frame.id} still={still} className="framed-avatar-frame" />
    </span>
  );
}

export default FrameArt;
