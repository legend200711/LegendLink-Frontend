/**
 * Flame Streak icon: an original layered SVG flame in the Shadow Nexus electric-blue palette.
 * Each progression level has its own look; motion respects Reduce motion.
 *
 *   spark      small pale-blue single flame
 *   rising     electric-blue flame with a bright core
 *   blazing    tall flame, side tongues and rising blue embers
 *   legendary  neon-green tips, embers and a glow ring
 *   eternal    white-hot core inside a blue/green aura with orbiting embers
 */
import { useId } from 'react';
import type { FlameLevelId } from './core';
import './flames.css';

export type FlameLook = FlameLevelId | 'out' | 'idle';

const PALETTE: Record<FlameLook, { outer: [string, string]; mid: [string, string]; core: [string, string]; tip?: string }> = {
  idle: { outer: ['#123a6b', '#3d7bff'], mid: ['#2a6cff', '#7fd8ff'], core: ['#9ee7ff', '#e6f8ff'] },
  out: { outer: ['#1c2433', '#3a4658'], mid: ['#2a3446', '#5b6a82'], core: ['#4d5a70', '#8a98ad'] },
  spark: { outer: ['#164a8c', '#5cc8ff'], mid: ['#4fb6ff', '#bfeaff'], core: ['#d6f4ff', '#ffffff'] },
  rising: { outer: ['#0a3fb0', '#1e90ff'], mid: ['#2b9cff', '#9ee7ff'], core: ['#c9f3ff', '#ffffff'] },
  blazing: { outer: ['#0033d6', '#00a6ff'], mid: ['#00b7ff', '#a8f0ff'], core: ['#e4fbff', '#ffffff'] },
  legendary: { outer: ['#0026b8', '#00c8ff'], mid: ['#14d0ff', '#b8fff0'], core: ['#eafff6', '#ffffff'], tip: '#39ff88' },
  eternal: { outer: ['#1a1fff', '#00e5ff'], mid: ['#36e8ff', '#d9fff2'], core: ['#ffffff', '#ffffff'], tip: '#39ff88' },
};

const OUTER = 'M32 3c4 10 15 16 15 31 0 13-7 23-15 25-8-2-15-12-15-25 0-8 4-12 6-18 2 6 4 8 6 8 0-8 1-14 3-21z';
const MID = 'M32 17c3 7 9 12 9 21 0 9-4 15-9 16-5-1-9-7-9-15 0-5 3-8 4-12 1 4 2 5 3 5 0-5 1-10 2-15z';
const CORE = 'M32 32c2 4 5 7 5 12 0 4-2 8-5 8s-5-4-5-8c0-4 3-8 5-12z';
const TONGUE_L = 'M20 30c-3 4-5 9-3 15 1 4 4 7 7 9-3-5-4-10-2-15 1-3 0-6-2-9z';
const TONGUE_R = 'M44 30c3 4 5 9 3 15-1 4-4 7-7 9 3-5 4-10 2-15-1-3 0-6 2-9z';

export function FlameIcon({ level, size = 40, animated = true, label, className }: {
  level: FlameLook;
  size?: number;
  animated?: boolean;
  /** Accessible name; omit for decorative use. */
  label?: string;
  className?: string;
}) {
  const id = useId().replace(/:/g, '');
  const p = PALETTE[level];
  const rich = level === 'blazing' || level === 'legendary' || level === 'eternal';
  const g = (k: string) => `url(#${k}${id})`;
  return (
    <svg
      className={['flame-icon', `fl-${level}`, animated && level !== 'out' ? 'is-animated' : '', className].filter(Boolean).join(' ')}
      width={size} height={size} viewBox="0 0 64 64"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
    >
      <defs>
        <linearGradient id={`o${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={p.outer[0]} />
          <stop offset={p.tip ? '0.75' : '1'} stopColor={p.outer[1]} />
          {p.tip && <stop offset="1" stopColor={p.tip} />}
        </linearGradient>
        <linearGradient id={`m${id}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor={p.mid[0]} />
          <stop offset="1" stopColor={p.mid[1]} />
        </linearGradient>
        <radialGradient id={`c${id}`} cx="0.5" cy="0.7" r="0.6">
          <stop offset="0" stopColor={p.core[1]} />
          <stop offset="1" stopColor={p.core[0]} />
        </radialGradient>
        <radialGradient id={`a${id}`} cx="0.5" cy="0.6" r="0.5">
          <stop offset="0" stopColor={p.tip ?? p.outer[1]} stopOpacity="0.45" />
          <stop offset="1" stopColor={p.outer[1]} stopOpacity="0" />
        </radialGradient>
      </defs>

      {level === 'eternal' && <circle className="fl-aura" cx="32" cy="36" r="30" fill={g('a')} />}
      {(level === 'legendary' || level === 'eternal') && (
        <ellipse className="fl-ring" cx="32" cy="57" rx="17" ry="4" fill="none" stroke={p.tip} strokeOpacity="0.55" strokeWidth="1.2" />
      )}
      <ellipse cx="32" cy="58" rx="13" ry="3" fill={p.outer[1]} opacity={level === 'out' ? 0.15 : 0.3} />

      <g className="fl-body">
        {rich && <path className="fl-tongue fl-l" d={TONGUE_L} fill={g('o')} opacity="0.85" />}
        {rich && <path className="fl-tongue fl-r" d={TONGUE_R} fill={g('o')} opacity="0.85" />}
        <path className="fl-outer" d={OUTER} fill={g('o')} transform={level === 'spark' ? 'translate(6.4 12.8) scale(0.8)' : undefined} />
        {level !== 'spark' && <path className="fl-mid" d={MID} fill={g('m')} />}
        <path className="fl-core" d={CORE} fill={g('c')} transform={level === 'spark' ? 'translate(3.2 7) scale(0.9)' : undefined} />
      </g>

      {rich && (
        <g className="fl-embers" fill={p.tip ?? p.mid[1]}>
          <circle className="fl-e e1" cx="22" cy="20" r="1.4" />
          <circle className="fl-e e2" cx="43" cy="16" r="1.1" fill={p.mid[1]} />
          <circle className="fl-e e3" cx="36" cy="8" r="0.9" />
          {level === 'eternal' && <circle className="fl-e e4" cx="15" cy="30" r="1.2" fill={p.mid[1]} />}
          {level === 'eternal' && <circle className="fl-e e5" cx="50" cy="28" r="1" />}
        </g>
      )}
    </svg>
  );
}
