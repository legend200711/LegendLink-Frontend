/**
 * Original Legendary Companion artwork: neon emblem portraits drawn as SVG, one design per species.
 * Each is built from a left half (mirrored for the right) plus centre details, so the look stays
 * consistent across appearances (palettes), accessories, effects and animations.
 */
import { useId } from 'react';
import type { Species } from './catalog';
import './rewards.css';

interface Palette { body: [string, string]; line: string; light: string; eye: string; accent: string; glow: string }

export const PALETTES: Record<string, Palette> = {
  classic: { body: ['#0a1838', '#1d5fe0'], line: '#5cc8ff', light: '#2f7dff', eye: '#a8f2ff', accent: '#3fa9ff', glow: '63, 169, 255' },
  ember: { body: ['#071c26', '#11707e'], line: '#39ff88', light: '#1aa38f', eye: '#c8ffe0', accent: '#39ff88', glow: '57, 255, 136' },
  frost: { body: ['#16304c', '#9fdcff'], line: '#f0fbff', light: '#c9efff', eye: '#ffffff', accent: '#7fd8ff', glow: '160, 225, 255' },
  shadow: { body: ['#03050b', '#121a30'], line: '#2a6cff', light: '#1a2547', eye: '#00e5ff', accent: '#3d7bff', glow: '0, 229, 255' },
  legendary: { body: ['#0021a8', '#00c2ff'], line: '#b8fff0', light: '#3fe0ff', eye: '#ffffff', accent: '#39ff88', glow: '120, 255, 220' },
};

interface Design {
  /** Behind the head, full width (wings, hood). */
  back?: string;
  /** Left half, mirrored: back pieces, ears/horns, inner ears, markings. */
  backL?: string;
  earL?: string;
  earInL?: string;
  marksL?: string[];
  head: string;
  muzzle?: string;
  nose?: string;
  /** Centre details drawn in the accent colour (forehead flame, rune, crest…). */
  accent?: string[];
  /** Centre strokes (mouth, beak line, teeth). */
  strokes?: string[];
  /** Whiskers etc. on the left side (strokes, mirrored). */
  strokesL?: string[];
  eye: { cx: number; cy: number; rx: number; ry: number; rot?: number; pupil: 'slit' | 'round' | 'glow' };
}

const DESIGNS: Record<Species, Design> = {
  wolf: {
    earL: 'M31 35 L23 8 L44 26 Z',
    earInL: 'M31 30 L27 15 L39 26 Z',
    head: 'M50 22 C62 22 72 30 74 42 L82 52 L71 56 C68 68 60 78 50 83 C40 78 32 68 29 56 L18 52 L26 42 C28 30 38 22 50 22 Z',
    muzzle: 'M50 50 C56 50 60 56 60 64 C58 72 54 76 50 77 C46 76 42 72 40 64 C40 56 44 50 50 50 Z',
    nose: 'M45.5 65 Q50 62 54.5 65 Q52.5 70 50 70 Q47.5 70 45.5 65 Z',
    accent: ['M50 27 C54 32 55 37 50 43 C45 37 46 32 50 27 Z'],
    marksL: ['M29 57 L37 58 L31 63 Z'],
    strokes: ['M50 70 L50 73 M46 74 Q50 76 54 74'],
    eye: { cx: 40, cy: 46, rx: 4.6, ry: 3, rot: 18, pupil: 'round' },
  },
  dragon: {
    backL: 'M30 40 C22 30 14 24 4 22 C12 30 18 40 26 50 Z',
    earL: 'M37 30 C31 20 26 11 16 4 C23 15 27 25 31 35 Z',
    earInL: 'M33 26 C30 20 27 15 22 11',
    head: 'M50 20 C64 20 72 30 72 44 C72 52 68 58 64 62 L62 80 C58 87 42 87 38 80 L36 62 C32 58 28 52 28 44 C28 30 36 20 50 20 Z',
    muzzle: 'M40 62 L60 62 L61.5 80 C58 86 42 86 38.5 80 Z',
    nose: 'M45 79 a1.6 1.2 0 1 0 0.1 0 Z M55 79 a1.6 1.2 0 1 0 0.1 0 Z',
    accent: ['M50 26 L53 30 L50 34 L47 30 Z', 'M50 36 L52 39 L50 42 L48 39 Z'],
    marksL: ['M31 39 L45 37 L43 41 Z', 'M36 66 L40 70 L36 72 Z'],
    strokesL: ['M39 82 C34 86 31 90 28 95'],
    eye: { cx: 40, cy: 46, rx: 4.4, ry: 3.2, rot: 12, pupil: 'slit' },
  },
  phoenix: {
    backL: 'M50 62 C30 52 15 40 4 22 C10 46 22 64 44 76 Z',
    accent: ['M50 26 C46 16 40 10 35 4 C43 8 48 14 50 20 C52 14 57 8 65 4 C60 10 54 16 50 26 Z', 'M50 21 C49 14 50 7 50 1 C51 7 52 14 50 21 Z'],
    head: 'M50 23 C64 23 70 35 70 48 C70 62 62 72 50 75 C38 72 30 62 30 48 C30 35 36 23 50 23 Z',
    muzzle: 'M43.5 50 L56.5 50 L50 67 Z',
    strokes: ['M38 73 L44 82 L50 75 L56 82 L62 73', 'M45 54 L55 54'],
    eye: { cx: 40, cy: 43, rx: 4, ry: 4, pupil: 'glow' },
  },
  panther: {
    earL: 'M31 34 C26 24 30 17 39 21 C41 26 39 30 37 32 Z',
    earInL: 'M32 30 C30 25 32 21 36 23',
    head: 'M50 22 C66 22 76 34 76 48 C76 62 66 76 50 80 C34 76 24 62 24 48 C24 34 34 22 50 22 Z',
    muzzle: 'M50 54 C57 54 62 58 62 64 C62 70 56 74 50 74 C44 74 38 70 38 64 C38 58 43 54 50 54 Z',
    nose: 'M46 58 L54 58 L50 63 Z',
    strokes: ['M50 63 L50 67 M46 69 Q50 71 54 69'],
    strokesL: ['M40 64 L27 62', 'M40 67 L28 69'],
    accent: ['M50 28 L51.5 33 L50 38 L48.5 33 Z'],
    eye: { cx: 39, cy: 45, rx: 5, ry: 3, rot: 14, pupil: 'slit' },
  },
  fox: {
    earL: 'M32 36 L17 5 L46 24 Z',
    earInL: 'M32 31 L22 12 L40 25 Z',
    head: 'M50 24 C62 24 70 30 74 40 L85 50 C77 54 70 58 64 66 L50 85 L36 66 C30 58 23 54 15 50 L26 40 C30 30 38 24 50 24 Z',
    muzzle: 'M50 52 L63 62 L50 85 L37 62 Z',
    nose: 'M50 80 m-2.6 0 a2.6 2.2 0 1 0 5.2 0 a2.6 2.2 0 1 0 -5.2 0',
    accent: ['M50 30 C52 33 52 36 50 39 C48 36 48 33 50 30 Z'],
    marksL: ['M16 50 L27 47 L24 53 Z'],
    eye: { cx: 40, cy: 46, rx: 4.6, ry: 2.8, rot: 20, pupil: 'round' },
  },
  raven: {
    backL: 'M31 56 C20 64 15 76 12 90 C23 83 34 77 41 70 Z',
    accent: ['M44 25 L45.5 12 L50 20 L54.5 10 L56 25 Z'],
    head: 'M50 22 C64 22 72 34 72 48 C72 62 64 72 50 74 C36 72 28 62 28 48 C28 34 36 22 50 22 Z',
    muzzle: 'M41 50 C46 45.5 54 45.5 59 50 L50 79 Z',
    strokes: ['M50 51 L50 76'],
    marksL: ['M30 50 L37 54 L31 58 Z'],
    eye: { cx: 39, cy: 43, rx: 3.6, ry: 3.6, pupil: 'glow' },
  },
  tiger: {
    earL: 'M28 33 C21 22 28 13 39 20 Z',
    earInL: 'M30 29 C26 22 29 18 35 21',
    head: 'M50 22 C68 22 80 34 80 50 C80 64 68 78 50 80 C32 78 20 64 20 50 C20 34 32 22 50 22 Z',
    muzzle: 'M50 54 C60 54 66 60 66 66 C64 74 56 77 50 77 C44 77 36 74 34 66 C34 60 40 54 50 54 Z',
    nose: 'M45 60 L55 60 L50 65.5 Z',
    accent: ['M43 27 L50 37 L57 27 L50 31 Z'],
    marksL: ['M21 44 L35 46 L23 50 Z', 'M22 57 L34 58 L25 62 Z', 'M38 27 L43 37 L36 31 Z'],
    strokes: ['M50 65 L50 69 M45 71 Q50 73.5 55 71'],
    strokesL: ['M38 65 L26 64', 'M38 68 L27 71'],
    eye: { cx: 38, cy: 46, rx: 4.8, ry: 3.2, rot: 10, pupil: 'round' },
  },
  cat: {
    earL: 'M30 36 L25 9 L44 26 Z',
    earInL: 'M30 31 L28 15 L39 26 Z',
    head: 'M50 24 C64 24 72 36 72 50 C72 64 62 74 50 74 C38 74 28 64 28 50 C28 36 36 24 50 24 Z',
    muzzle: 'M50 56 C55 56 58 60 58 63 C58 67 54 68.5 50 68.5 C46 68.5 42 67 42 63 C42 60 45 56 50 56 Z',
    nose: 'M47.5 59 L52.5 59 L50 62 Z',
    accent: ['M50 31 L54 36 L50 41 L46 36 Z', 'M50 34 L51.5 36 L50 38 L48.5 36 Z'],
    strokesL: ['M43 63 L29 60', 'M43 65 L30 67'],
    eye: { cx: 40, cy: 48, rx: 5, ry: 5, pupil: 'slit' },
  },
  bear: {
    earL: 'M30 29 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0',
    earInL: 'M30 29 m-4.5 0 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0',
    head: 'M50 22 C68 22 78 36 78 52 C78 68 66 80 50 80 C34 80 22 68 22 52 C22 36 32 22 50 22 Z',
    muzzle: 'M50 54 C60 54 64 60 64 66 C64 73 58 77 50 77 C42 77 36 73 36 66 C36 60 40 54 50 54 Z',
    nose: 'M44 60 C44 57 56 57 56 60 C56 63 52 65 50 65 C48 65 44 63 44 60 Z',
    accent: ['M50 30 L50 40 M45.5 32.5 L54.5 37.5 M54.5 32.5 L45.5 37.5'],
    strokes: ['M50 65 L50 69 M46 71 Q50 73 54 71'],
    eye: { cx: 38, cy: 46, rx: 3, ry: 3, pupil: 'round' },
  },
  hound: {
    back: 'M50 8 C70 10 86 26 88 50 L80 92 L66 84 L50 92 L34 84 L20 92 L12 50 C14 26 30 10 50 8 Z',
    earL: 'M32 34 L20 7 L30 17 L34 9 L42 28 Z',
    head: 'M50 24 C62 24 70 32 72 44 L68 62 L60 80 L50 86 L40 80 L32 62 L28 44 C30 32 38 24 50 24 Z',
    muzzle: 'M42 60 L58 60 L56 78 L50 82 L44 78 Z',
    nose: 'M47 63 L53 63 L50 66 Z',
    strokes: ['M45 77 L46.5 81 L48 77 M52 77 L53.5 81 L55 77'],
    accent: ['M50 28 L52 36 L50 44 L48 36 Z'],
    marksL: ['M30 46 L36 50 L31 54 Z'],
    eye: { cx: 40, cy: 47, rx: 5, ry: 3.4, rot: 16, pupil: 'glow' },
  },
};

const MIRROR = 'translate(100 0) scale(-1 1)';

export interface CompanionArtProps {
  species: Species;
  appearance?: string;
  /** Unlocked cosmetics (from progression). */
  accessory?: string;
  effects?: string[];
  animations?: string[];
  size?: number;
  /** Plays the feeding animation while true. */
  eating?: boolean;
  /** Shown greyed with a lock look. */
  locked?: boolean;
  label?: string;
  className?: string;
}

export function CompanionArt({ species, appearance = 'classic', accessory, effects = [], animations = ['breathe'], size = 160, eating, locked, label, className }: CompanionArtProps) {
  const uid = useId().replace(/:/g, '');
  const p = PALETTES[appearance] ?? PALETTES.classic;
  const d = DESIGNS[species];
  const g = (k: string) => `url(#${k}${uid})`;
  const has = (e: string) => effects.includes(e);
  const half = (mirror: boolean) => (
    <g transform={mirror ? MIRROR : undefined}>
      {d.earL && <path d={d.earL} fill={g('b')} stroke={p.line} strokeWidth="1.4" strokeLinejoin="round" />}
      {d.earInL && <path d={d.earInL} fill={d.earInL.includes('Z') || d.earInL.includes('a') ? p.light : 'none'} stroke={p.line} strokeOpacity="0.6" strokeWidth="1" opacity="0.7" />}
    </g>
  );
  const face = (mirror: boolean) => (
    <g transform={mirror ? MIRROR : undefined}>
      {d.marksL?.map((m, i) => <path key={i} d={m} fill={p.accent} opacity="0.8" />)}
      {d.strokesL?.map((m, i) => <path key={i} d={m} fill="none" stroke={p.line} strokeWidth="0.9" strokeLinecap="round" opacity="0.75" />)}
      <g className="ca-eye" style={{ transformOrigin: `${d.eye.cx}px ${d.eye.cy}px` }}>
        <ellipse cx={d.eye.cx} cy={d.eye.cy} rx={d.eye.rx} ry={d.eye.ry} transform={d.eye.rot ? `rotate(${d.eye.rot} ${d.eye.cx} ${d.eye.cy})` : undefined} fill={g('e')} />
        {d.eye.pupil === 'slit' && <ellipse cx={d.eye.cx} cy={d.eye.cy} rx={0.9} ry={d.eye.ry * 0.85} fill="#020611" />}
        {d.eye.pupil === 'round' && <circle cx={d.eye.cx + 0.4} cy={d.eye.cy} r={Math.min(d.eye.rx, d.eye.ry) * 0.55} fill="#020611" />}
        <circle cx={d.eye.cx - d.eye.rx * 0.3} cy={d.eye.cy - d.eye.ry * 0.35} r="0.9" fill="#fff" />
      </g>
    </g>
  );

  const anim = locked ? [] : animations;
  return (
    <svg
      className={['companion-art', `ca-${species}`, locked && 'is-locked', eating && 'is-eating', ...anim.map(a => `ca-anim-${a}`), className].filter(Boolean).join(' ')}
      width={size} height={size} viewBox="0 0 100 100"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
      style={{ ['--ca-glow' as string]: p.glow }}
    >
      <defs>
        <linearGradient id={`b${uid}`} x1="0" y1="1" x2="0.2" y2="0">
          <stop offset="0" stopColor={p.body[0]} />
          <stop offset="1" stopColor={p.body[1]} />
        </linearGradient>
        <linearGradient id={`m${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={p.light} stopOpacity="0.85" />
          <stop offset="1" stopColor={p.body[0]} stopOpacity="0.9" />
        </linearGradient>
        <radialGradient id={`e${uid}`}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor={p.eye} />
        </radialGradient>
        <radialGradient id={`a${uid}`} cx="0.5" cy="0.55" r="0.5">
          <stop offset="0" stopColor={`rgb(${p.glow})`} stopOpacity="0.45" />
          <stop offset="1" stopColor={`rgb(${p.glow})`} stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle className="ca-backglow" cx="50" cy="52" r="46" fill={g('a')} opacity={has('aura') ? 1 : 0.55} />
      {has('aura') && <circle className="ca-aura" cx="50" cy="52" r="47" fill="none" stroke={p.accent} strokeOpacity="0.35" strokeWidth="1" strokeDasharray="2 5" />}
      {has('halo') && <ellipse className="ca-halo" cx="50" cy="9" rx="17" ry="4" fill="none" stroke={p.accent} strokeWidth="1.6" />}
      {anim.includes('orbit') && (
        <g className="ca-orbit" fill={p.accent}>
          <circle cx="50" cy="4" r="1.4" /><circle cx="96" cy="52" r="1.1" /><circle cx="50" cy="98" r="1.2" /><circle cx="4" cy="52" r="1" />
        </g>
      )}
      <ellipse cx="50" cy="94" rx="26" ry="3.5" fill={`rgb(${p.glow})`} opacity="0.25" />

      <g className="ca-body">
        {d.back && <path d={d.back} fill={g('b')} opacity="0.55" stroke={p.line} strokeOpacity="0.5" strokeWidth="1" />}
        {d.backL && <><path d={d.backL} fill={g('b')} stroke={p.line} strokeWidth="1.2" opacity="0.9" /><path d={d.backL} transform={MIRROR} fill={g('b')} stroke={p.line} strokeWidth="1.2" opacity="0.9" /></>}
        {half(false)}
        {half(true)}
        <path d={d.head} fill={g('b')} stroke={p.line} strokeWidth="1.6" strokeLinejoin="round" />
        {d.muzzle && <path className="ca-muzzle" d={d.muzzle} fill={g('m')} stroke={p.line} strokeOpacity="0.55" strokeWidth="0.9" />}
        {face(false)}
        {face(true)}
        {d.accent?.map((a, i) => <path key={i} d={a} fill={a.includes('Z') ? p.accent : 'none'} stroke={p.accent} strokeWidth={a.includes('Z') ? 0.4 : 1.4} strokeLinecap="round" className={i === 0 ? 'ca-sigil' : undefined} />)}
        {d.nose && <path d={d.nose} fill="#04091a" stroke={p.line} strokeOpacity="0.4" strokeWidth="0.5" />}
        {d.strokes?.map((s, i) => <path key={i} d={s} fill="none" stroke={species === 'hound' ? p.eye : '#04091a'} strokeOpacity="0.85" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />)}

        {accessory === 'collar' && <g className="ca-acc"><path d="M33 80 Q50 90 67 80" fill="none" stroke={p.accent} strokeWidth="2.4" strokeLinecap="round" /><circle cx="50" cy="86.5" r="2.6" fill={p.eye} stroke={p.accent} strokeWidth="0.8" /></g>}
        {accessory === 'pendant' && <g className="ca-acc"><path d="M33 80 Q50 90 67 80" fill="none" stroke={p.line} strokeWidth="1.4" /><path d="M50 84 L52 88.5 L57 89 L53 92 L54.5 97 L50 94 L45.5 97 L47 92 L43 89 L48 88.5 Z" fill={p.accent} /></g>}
        {accessory === 'crown' && <g className="ca-acc"><path d="M37 19 L41 7 L45.5 13 L50 2.5 L54.5 13 L59 7 L63 19 Z" fill={p.accent} stroke={p.eye} strokeWidth="0.8" strokeLinejoin="round" /><circle cx="50" cy="15" r="1.6" fill="#fff" /></g>}
      </g>

      {has('embers') && (
        <g className="ca-embers" fill={p.accent}>
          <circle className="e1" cx="20" cy="70" r="1.3" /><circle className="e2" cx="80" cy="64" r="1.1" /><circle className="e3" cx="28" cy="40" r="0.9" /><circle className="e4" cx="74" cy="34" r="1" />
        </g>
      )}
      {has('sparks') && (
        <g className="ca-sparks" fill="none" stroke={p.eye} strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
          <path className="s1" d="M10 34 L15 38 L12 41 L17 46" /><path className="s2" d="M90 72 L85 68 L88 65 L83 60" />
        </g>
      )}
      {eating && (
        <g className="ca-hearts" fill={p.accent}>
          <path className="h1" d="M26 30 c-2-3-6-1-4 2 l4 4 4-4 c2-3-2-5-4-2z" />
          <path className="h2" d="M76 26 c-2-3-6-1-4 2 l4 4 4-4 c2-3-2-5-4-2z" />
          <path className="h3" d="M64 14 c-1.5-2.2-4.5-.8-3 1.5 l3 3 3-3 c1.5-2.3-1.5-3.7-3-1.5z" />
        </g>
      )}
      {locked && <rect x="0" y="0" width="100" height="100" fill="#02040a" opacity="0.35" />}
    </svg>
  );
}
