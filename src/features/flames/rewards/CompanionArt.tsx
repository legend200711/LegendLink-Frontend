/**
 * Original Legendary Companion artwork, drawn as SVG: one design per species and four evolution
 * stages per companion, each with its own shape, colours, size and powers.
 *
 *   Stage 1  Baby        a small chibi body, big head and eyes, baby ears, tiny tail
 *   Stage 2  Shadow      grown head and shoulders, species markings, drifting shadow wisps
 *   Stage 3  Electric    spiked mane / horns / crest, lightning marks and arcs
 *   Stage 4  Legendary   wings or a flame mane, horns or crown, armour, gem and aura
 *
 * Shapes are built from a left half mirrored for the right, so each species keeps the same
 * identity (ears, muzzle, markings) through every stage.
 */
import { useId } from 'react';
import type { Species } from './catalog';
import './rewards.css';

interface Palette { body: [string, string]; line: string; light: string; eye: string; accent: string; glow: string }

/** Colours per evolution stage. */
export const STAGE_PALETTES: Record<number, Palette> = {
  1: { body: ['#1c4f9e', '#7cc4ff'], line: '#d6f1ff', light: '#c4e8ff', eye: '#e9f8ff', accent: '#8fd8ff', glow: '125, 200, 255' },
  2: { body: ['#03050c', '#1b2a58'], line: '#3d7bff', light: '#24356b', eye: '#00e5ff', accent: '#3d7bff', glow: '61, 123, 255' },
  3: { body: ['#062a6a', '#0aa6ff'], line: '#a8f6ff', light: '#3fd0ff', eye: '#ffffff', accent: '#00f0ff', glow: '0, 229, 255' },
  4: { body: ['#0b1a8c', '#3d9bff'], line: '#eafcff', light: '#8fe0ff', eye: '#ffffff', accent: '#5dfcff', glow: '120, 240, 255' },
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


/** Baby (stage 1) details per species. Coordinates are on the 100×100 canvas. */
interface Baby {
  earL?: string;
  earInL?: string;
  /** Behind the head (hood, back spikes). */
  back?: string;
  /** Centre details in the accent colour. */
  mark?: string[];
  /** Left-side marks (mirrored). */
  markL?: string[];
  muzzle: 'snout' | 'beak' | 'wide';
  /** Tail on the right, behind the body. */
  tail?: string;
  wings?: boolean;
}

const BABY: Record<Species, Baby> = {
  wolf: {
    earL: 'M30 28 L23 7 L42 20 Z', earInL: 'M30 25 L26.5 13 L37.5 21 Z', muzzle: 'snout',
    mark: ['M50 21 C53 25 53 28 50 32 C47 28 47 25 50 21 Z'],
    tail: 'M66 86 C78 88 86 80 84 68 C80 74 74 78 66 79 Z',
  },
  dragon: {
    earL: 'M37 20 C35 13 32 8 27 5 C33 7 38 11 41 18 Z', muzzle: 'wide',
    mark: ['M50 16 L52.5 10 L55 16', 'M44 78 L56 78 M43 84 L57 84 M45 90 L55 90'],
    markL: ['M23 40 L17 36 L22 44 Z'],
    tail: 'M66 88 C78 92 88 86 90 74 L94 70 L88 70 C86 80 78 84 66 82 Z',
  },
  phoenix: {
    muzzle: 'beak', wings: true,
    mark: ['M50 17 C45 9 47 3 52 -1 C51 5 54 9 50 17 Z', 'M50 17 C53 11 57 9 61 8 C58 11 55 14 50 17 Z'],
    tail: 'M64 90 C74 94 82 90 86 82 C80 84 74 84 68 84 C76 80 80 74 80 66 C74 74 70 78 64 80 Z',
  },
  panther: {
    earL: 'M30 27 C25 18 29 11 38 16 Z', earInL: 'M31 24 C29 19 31 16 35 18', muzzle: 'snout',
    markL: ['M38 60 L26 58', 'M38 62.5 L27 64'],
    tail: 'M66 88 C80 88 88 78 84 64 C82 60 78 60 80 66 C82 76 76 82 66 82 Z',
  },
  fox: {
    earL: 'M33 25 L19 1 L44 17 Z', earInL: 'M33 22 L23.5 8 L40 18 Z', muzzle: 'snout',
    markL: ['M23 50 L14 53 L25 57 Z'],
    tail: 'M64 88 C82 94 96 80 90 62 C86 70 80 74 74 74 C80 80 74 86 64 82 Z',
  },
  raven: {
    muzzle: 'beak', wings: true,
    mark: ['M45 18 L47 7 L50 14 L53 6 L55 18 Z'],
    tail: 'M64 90 L82 96 L78 90 L88 90 L66 84 Z',
  },
  tiger: {
    earL: 'M28 27 C22 18 28 10 38 16 Z', earInL: 'M29.5 24 C26.5 19 29 15.5 34 17.5', muzzle: 'snout',
    mark: ['M43 19 L50 27 L57 19'],
    markL: ['M23 38 L32 41 L24 44 Z', 'M24 50 L32 50 L26 53 Z'],
    tail: 'M66 88 C80 90 88 80 86 68 C84 64 80 64 81 70 C82 78 76 82 66 82 Z',
  },
  cat: {
    earL: 'M30 27 L26 6 L43 19 Z', earInL: 'M30.5 24 L28.5 12 L38 20 Z', muzzle: 'snout',
    mark: ['M53 21 A6 6 0 1 0 53 33 A4.6 4.6 0 1 1 53 21 Z'],
    markL: ['M38 60 L25 57', 'M38 62.5 L26 64'],
    tail: 'M66 88 C78 88 82 78 78 68 C76 62 70 62 72 66 C76 72 76 82 66 82 Z',
  },
  bear: {
    earL: 'M28 24 m-8.5 0 a8.5 8.5 0 1 0 17 0 a8.5 8.5 0 1 0 -17 0', earInL: 'M28 24 m-4 0 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0', muzzle: 'snout',
    mark: ['M50 26 L50 32 M47 27.5 L53 30.5 M53 27.5 L47 30.5'],
  },
  hound: {
    back: 'M50 8 C72 8 87 26 87 48 L83 74 L50 69 L17 74 L13 48 C13 26 28 8 50 8 Z',
    earL: 'M25 34 C15 40 15 56 22 63 C26 53 28 45 31 38 Z', muzzle: 'snout',
    mark: ['M50 22 L51.5 28 L50 34 L48.5 28 Z'],
    tail: 'M66 88 C76 90 84 84 84 74 C80 80 74 82 66 82 Z',
  },
};

/** Stage 3 and 4 additions per species, in head space (left half, mirrored). */
interface Power {
  /** Stage 3: spikes, extended horns or crest behind the head. */
  s3: string[];
  /** Stage 4: wings or flame mane behind everything. */
  s4back: string[];
  /** Stage 4: horns, crown or armour drawn over the head. */
  s4front: string[];
  /** Wings (drawn larger and with feather/membrane lines). */
  wings?: boolean;
}

const POWER: Record<Species, Power> = {
  wolf: {
    s3: ['M25 44 L6 35 L19 51 L3 57 L21 63 L9 76 L30 70 Z', 'M31 33 L21 1 L41 22 Z'],
    s4back: ['M31 30 C19 22 15 10 19 -1 C23 9 27 13 33 17 C29 7 31 -1 37 -7 C39 5 41 13 43 19 Z', 'M23 50 C9 46 3 34 5 22 C11 32 17 36 25 38 Z', 'M27 70 C13 74 3 66 1 54 C9 60 17 62 27 60 Z'],
    s4front: ['M36 34 L47 30 L50 35 L50 39 L41 39 Z', 'M39 24 L35 9 L45 19 Z'],
  },
  dragon: {
    s3: ['M36 29 C28 14 24 3 13 -6 C24 1 32 11 41 24 Z', 'M28 50 L11 43 L23 55 L9 61 L28 63 Z'],
    s4back: ['M30 52 C16 38 6 22 -6 14 C-2 26 -6 36 -8 46 C0 44 4 50 0 60 C8 56 12 60 10 70 C17 64 23 66 28 70 Z'],
    s4front: ['M41 24 L37 5 L46 18 Z', 'M31 39 L45 37 L44 42 Z'],
    wings: true,
  },
  phoenix: {
    s3: ['M45 24 C37 11 31 3 20 -3 C31 -1 39 7 47 18 Z', 'M30 56 L11 49 L21 59 L7 65 L26 68 Z'],
    s4back: ['M34 60 C18 52 4 40 -6 22 C4 28 10 30 16 30 C6 22 2 12 2 0 C10 10 18 16 26 18 C20 10 20 2 24 -6 C30 8 36 18 44 30 Z'],
    s4front: ['M39 41 L46 39 L45 44 Z'],
    wings: true,
  },
  panther: {
    s3: ['M31 33 L21 13 L37 24 Z', 'M27 48 L14 44 L24 52 L12 56 L27 57 Z'],
    s4back: ['M29 34 C15 26 9 12 13 0 C19 12 25 16 31 20 Z', 'M23 54 C9 50 1 38 3 24 C9 34 15 38 23 40 Z', 'M27 72 C13 76 3 68 1 56 C9 62 17 64 27 62 Z'],
    s4front: ['M25 50 L35 46 L33 56 Z', 'M35 33 L46 31 L48 36 L39 37 Z'],
  },
  fox: {
    s3: ['M24 11 L17 -3 L29 6 Z', 'M17 50 L3 45 L14 56 L1 60 L19 61 Z'],
    s4back: ['M36 72 C20 74 4 64 -2 46 C8 54 18 58 30 58 Z', 'M34 60 C18 56 6 42 6 24 C14 38 22 42 34 46 Z', 'M38 50 C26 42 20 28 24 12 C28 26 34 32 42 36 Z'],
    s4front: ['M41 27 L38 11 L45 22 Z', 'M33 31 L30 20 L38 27 Z'],
  },
  raven: {
    s3: ['M43 26 L34 9 L44 18 L40 3 L48 20 Z', 'M28 58 L9 55 L24 64 Z'],
    s4back: ['M32 60 C16 48 4 32 -4 12 C4 18 10 20 14 20 C6 12 4 4 4 -4 C12 4 20 10 28 14 C24 6 26 0 28 -6 C34 8 38 20 42 34 Z'],
    s4front: ['M41 22 L38 11 L46 20 Z', 'M31 47 L37 50 L32 54 Z'],
    wings: true,
  },
  tiger: {
    s3: ['M28 25 L21 10 L33 20 Z', 'M22 66 L10 66 L20 72 L8 78 L26 76 Z'],
    s4back: ['M24 30 L7 21 L17 34 L1 36 L15 44 L-1 52 L17 54 L3 66 L21 64 L11 78 L30 70 Z'],
    s4front: ['M36 30 L46 28 L50 34 L42 36 Z', 'M22 46 L30 44 L26 50 Z'],
  },
  cat: {
    s3: ['M13 30 L17 23 L21 30 L17 37 Z', 'M24 8 L26 3 L28 8 L26 13 Z', 'M10 56 L13 52 L16 56 L13 60 Z'],
    s4back: ['M31 9 C13 17 9 41 19 58 C7 47 5 25 17 12 Z', 'M8 30 L10 26 L12 30 L10 34 Z', 'M14 70 L16 66 L18 70 L16 74 Z'],
    s4front: ['M42 25 L44 15 L48 22 Z', 'M35 27 L35 19 L40 24 Z'],
  },
  bear: {
    s3: ['M24 30 L15 17 L28 26 Z', 'M20 56 L5 51 L18 61 Z', 'M22 70 L9 72 L20 76 Z'],
    s4back: ['M31 26 L22 3 L36 18 L34 -1 L43 16 Z', 'M22 60 C7 50 5 33 13 21 C13 35 17 46 26 52 Z'],
    s4front: ['M38 31 L44 26 L48 32 Z', 'M23 42 L30 40 L27 46 Z'],
  },
  hound: {
    s3: ['M16 50 L9 60 L16 62 L11 75', 'M28 16 L22 4 L32 12 Z'],
    s4back: ['M33 22 C25 11 23 1 27 -7 C29 3 33 9 39 15 Z', 'M16 60 C3 56 -3 44 -1 31 C5 41 11 45 18 47 Z', 'M20 80 C8 84 0 78 -2 68 C6 72 12 74 20 72 Z'],
    s4front: ['M36 40 L44 36 L48 42 L40 44 Z', 'M29 33 L25 22 L34 29 Z'],
  },
};

const MIRROR = 'translate(100 0) scale(-1 1)';

/** Head size and position per adult stage (2–4), so each stage is bigger and more imposing. */
const HEAD_FIT: Record<number, { k: number; y: number }> = { 2: { k: 0.8, y: 45 }, 3: { k: 0.84, y: 44 }, 4: { k: 0.86, y: 45 } };

export interface CompanionArtProps {
  species: Species;
  /** Evolution stage 1–4. */
  stage?: number;
  accessory?: string | null;
  /** A one-off or looping animation: idle, hop, spin, shadow, storm, roar. */
  anim?: string;
  size?: number;
  /** Plays the feeding animation while true. */
  eating?: boolean;
  /** Plays the drinking animation while true. */
  drinking?: boolean;
  /** Shown dimmed: a form not reached yet (preview) or a companion not adopted. */
  dim?: boolean;
  /** Disables ambient motion (small thumbnails). */
  still?: boolean;
  label?: string;
  className?: string;
}

export function CompanionArt({ species, stage: rawStage = 1, accessory, anim, size = 160, eating, drinking, dim, still, label, className }: CompanionArtProps) {
  const uid = useId().replace(/:/g, '');
  const stage = Math.min(4, Math.max(1, Math.round(rawStage)));
  const p = STAGE_PALETTES[stage];
  const g = (k: string) => `url(#${k}${uid})`;
  const fill = g('b');

  const defs = (
    <defs>
      <linearGradient id={`b${uid}`} x1="0" y1="1" x2="0.2" y2="0"><stop offset="0" stopColor={p.body[0]} /><stop offset="1" stopColor={p.body[1]} /></linearGradient>
      <linearGradient id={`m${uid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={p.light} stopOpacity="0.9" /><stop offset="1" stopColor={p.body[0]} stopOpacity="0.85" /></linearGradient>
      <radialGradient id={`e${uid}`}><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor={p.eye} /></radialGradient>
      <radialGradient id={`a${uid}`} cx="0.5" cy="0.55" r="0.5"><stop offset="0" stopColor={`rgb(${p.glow})`} stopOpacity="0.5" /><stop offset="1" stopColor={`rgb(${p.glow})`} stopOpacity="0" /></radialGradient>
      <linearGradient id={`f${uid}`} x1="0" y1="1" x2="0" y2="0"><stop offset="0" stopColor="#0a3fb0" /><stop offset="0.6" stopColor="#3fb8ff" /><stop offset="1" stopColor="#e8fbff" /></linearGradient>
      <linearGradient id={`w${uid}`} x1="1" y1="1" x2="0" y2="0"><stop offset="0" stopColor={p.body[0]} /><stop offset="0.7" stopColor={p.body[1]} /><stop offset="1" stopColor={p.accent} /></linearGradient>
    </defs>
  );

  const both = (paths: string[] | undefined, el: (d: string, i: number, mirror: boolean) => JSX.Element) =>
    paths?.flatMap((d, i) => [el(d, i, false), <g key={`m${i}`} transform={MIRROR}>{el(d, i, true)}</g>]);

  // ── Stage 1: baby ──────────────────────────────────────────────────────────
  const baby = () => {
    const b = BABY[species];
    return (
      <g className="ca-body">
        {b.tail && <path className="ca-tail" d={b.tail} fill={fill} stroke={p.line} strokeWidth="1.2" strokeLinejoin="round" />}
        {b.back && <path d={b.back} fill={fill} opacity="0.7" stroke={p.line} strokeOpacity="0.6" strokeWidth="1.2" />}
        <path d="M31 95 C28 80 37 67 50 67 C63 67 72 80 69 95 Z" fill={fill} stroke={p.line} strokeWidth="1.4" />
        <ellipse cx="50" cy="84" rx="10" ry="8" fill={p.light} opacity="0.35" />
        {b.wings && both(['M33 76 C23 77 19 86 23 93 C27 89 31 87 36 87 Z'], (d, i) => <path key={i} d={d} fill={fill} stroke={p.line} strokeWidth="1.1" />)}
        <ellipse cx="41" cy="94.5" rx="6.5" ry="3.6" fill={fill} stroke={p.line} strokeWidth="1.1" />
        <ellipse cx="59" cy="94.5" rx="6.5" ry="3.6" fill={fill} stroke={p.line} strokeWidth="1.1" />
        {both(b.earL ? [b.earL] : [], (d, i) => <path key={`e${i}`} d={d} fill={fill} stroke={p.line} strokeWidth="1.4" strokeLinejoin="round" />)}
        {both(b.earInL ? [b.earInL] : [], (d, i) => <path key={`i${i}`} d={d} fill={d.includes('Z') || d.includes('a') ? p.light : 'none'} stroke={p.line} strokeOpacity="0.6" strokeWidth="1" opacity="0.75" />)}
        <path d="M50 16 C67 16 78 28 78 44 C78 60 66 70 50 70 C34 70 22 60 22 44 C22 28 33 16 50 16 Z" fill={fill} stroke={p.line} strokeWidth="1.6" />
        {both(b.markL, (d, i) => <path key={`k${i}`} d={d} fill={d.includes('Z') ? p.accent : 'none'} stroke={p.line} strokeWidth="0.9" strokeLinecap="round" opacity="0.8" />)}
        {b.mark?.map((d, i) => <path key={`c${i}`} className={i === 0 ? 'ca-sigil' : undefined} d={d} fill={d.includes('Z') ? p.accent : 'none'} stroke={p.accent} strokeWidth={d.includes('Z') ? 0.4 : 1.4} strokeLinecap="round" />)}
        {both(['x'], (_d, i, m) => (
          <g key={`eye${i}${m}`} className="ca-eye" style={{ transformOrigin: '39px 46px' }}>
            <ellipse cx="39" cy="46" rx="5.6" ry="6.6" fill={g('e')} />
            <circle cx="39.6" cy="47" r="3.6" fill="#071634" />
            <circle cx="37.6" cy="44.2" r="1.7" fill="#fff" /><circle cx="41" cy="49" r="0.8" fill="#fff" />
          </g>
        ))}
        {both(['M28 56 m-3.5 0 a3.5 2.4 0 1 0 7 0 a3.5 2.4 0 1 0 -7 0'], (d, i) => <path key={`ch${i}`} d={d} fill={p.accent} opacity="0.35" />)}
        {b.muzzle === 'beak'
          ? <path d="M44.5 54 L55.5 54 L50 64 Z" fill={p.accent} stroke={p.line} strokeWidth="0.8" strokeLinejoin="round" />
          : <>
              <path className="ca-muzzle" d={b.muzzle === 'wide' ? 'M50 52 C59 52 64 56 64 61 C64 66 58 68 50 68 C42 68 36 66 36 61 C36 56 41 52 50 52 Z' : 'M50 53 C56.5 53 60 56.5 60 60.5 C60 65 55.5 67 50 67 C44.5 67 40 65 40 60.5 C40 56.5 43.5 53 50 53 Z'} fill={g('m')} stroke={p.line} strokeOpacity="0.5" strokeWidth="0.8" />
              {b.muzzle === 'wide'
                ? <><circle cx="46" cy="58" r="1.1" fill="#04091a" /><circle cx="54" cy="58" r="1.1" fill="#04091a" /></>
                : <path d="M47.3 56.5 L52.7 56.5 L50 59.6 Z" fill="#04091a" />}
              <path d="M50 59.6 L50 61.5 M47 62.5 Q50 64.5 53 62.5" fill="none" stroke="#04091a" strokeOpacity="0.8" strokeWidth="1" strokeLinecap="round" />
            </>}
      </g>
    );
  };

  // ── Stages 2–4: grown forms ────────────────────────────────────────────────
  const grown = () => {
    const d = DESIGNS[species];
    const pw = POWER[species];
    const fit = HEAD_FIT[stage];
    const headT = `translate(50 ${fit.y}) scale(${fit.k}) translate(-50 -50)`;
    const half = (mirror: boolean) => (
      <g transform={mirror ? MIRROR : undefined}>
        {d.earL && <path d={d.earL} fill={fill} stroke={p.line} strokeWidth="1.4" strokeLinejoin="round" />}
        {d.earInL && <path d={d.earInL} fill={d.earInL.includes('Z') || d.earInL.includes('a') ? p.light : 'none'} stroke={p.line} strokeOpacity="0.6" strokeWidth="1" opacity="0.7" />}
      </g>
    );
    const face = (mirror: boolean) => (
      <g transform={mirror ? MIRROR : undefined}>
        {d.marksL?.map((m, i) => <path key={i} className={stage >= 3 ? 'ca-glowmark' : undefined} d={m} fill={p.accent} opacity="0.85" />)}
        {d.strokesL?.map((m, i) => <path key={i} d={m} fill="none" stroke={p.line} strokeWidth="0.9" strokeLinecap="round" opacity="0.75" />)}
        {stage >= 3 && <path className="ca-glowmark" d="M27 55 L34 52.5 L31 57 L38 56" fill="none" stroke={p.accent} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />}
        <g className="ca-eye" style={{ transformOrigin: `${d.eye.cx}px ${d.eye.cy}px` }}>
          <ellipse cx={d.eye.cx} cy={d.eye.cy} rx={d.eye.rx} ry={d.eye.ry} transform={d.eye.rot ? `rotate(${d.eye.rot} ${d.eye.cx} ${d.eye.cy})` : undefined} fill={g('e')} />
          {stage < 4 && d.eye.pupil === 'slit' && <ellipse cx={d.eye.cx} cy={d.eye.cy} rx={0.9} ry={d.eye.ry * 0.85} fill="#020611" />}
          {stage < 4 && d.eye.pupil === 'round' && <circle cx={d.eye.cx + 0.4} cy={d.eye.cy} r={Math.min(d.eye.rx, d.eye.ry) * 0.55} fill="#020611" />}
          <circle cx={d.eye.cx - d.eye.rx * 0.3} cy={d.eye.cy - d.eye.ry * 0.35} r="0.9" fill="#fff" />
        </g>
      </g>
    );
    const wingFill = pw.wings ? g('w') : g('f');
    return (
      <>
        {stage === 4 && (
          <g className={pw.wings ? 'ca-wings' : 'ca-mane'} transform={headT}>
            {both(pw.s4back, (path, i) => <path key={`w${i}`} d={path} fill={wingFill} stroke={pw.wings ? p.line : '#bff4ff'} strokeWidth="1.1" strokeLinejoin="round" opacity={pw.wings ? 0.95 : 0.9} />)}
            {pw.wings && both(['M30 52 C18 40 8 26 -2 18', 'M28 60 C16 54 6 46 -4 40'], (path, i) => <path key={`wl${i}`} d={path} fill="none" stroke={p.line} strokeOpacity="0.5" strokeWidth="0.8" />)}
          </g>
        )}
        <g className="ca-body">
          {/* Shoulders */}
          <path d="M20 102 C21 86 33 75 50 75 C67 75 79 86 80 102 Z" fill={fill} stroke={p.line} strokeWidth="1.4" />
          <path d="M38 62 L62 62 L64 80 Q50 84 36 80 Z" fill={fill} stroke={p.line} strokeOpacity="0.5" strokeWidth="1" />
          <path d="M36 90 Q50 85 64 90" fill="none" stroke={p.line} strokeOpacity="0.45" strokeWidth="1" />
          {stage === 4 && <path d="M38 86 L50 82 L62 86 L58 95 L50 99.5 L42 95 Z" fill={g('m')} stroke={p.line} strokeWidth="1.1" strokeLinejoin="round" />}
          {stage === 4 && <path d="M50 87 L53 90.5 L50 94 L47 90.5 Z" fill={p.accent} className="ca-sigil" />}
          {stage === 3 && both(['M26 94 L32 89 L30 94 L36 91'], (path, i) => <path key={`sh${i}`} className="ca-glowmark" d={path} fill="none" stroke={p.accent} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />)}
          <g transform={headT}>
            {stage >= 3 && both(pw.s3, (path, i) => <path key={`s3${i}`} d={path} fill={path.includes('Z') ? fill : 'none'} stroke={stage === 3 ? p.accent : p.line} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" />)}
            {d.back && <path d={d.back} fill={fill} opacity="0.6" stroke={p.line} strokeOpacity="0.5" strokeWidth="1" />}
            {d.backL && <><path d={d.backL} fill={fill} stroke={p.line} strokeWidth="1.2" opacity="0.9" /><path d={d.backL} transform={MIRROR} fill={fill} stroke={p.line} strokeWidth="1.2" opacity="0.9" /></>}
            {half(false)}
            {half(true)}
            <path d={d.head} fill={fill} stroke={p.line} strokeWidth="1.6" strokeLinejoin="round" />
            {d.muzzle && <path className="ca-muzzle" d={d.muzzle} fill={g('m')} stroke={p.line} strokeOpacity="0.55" strokeWidth="0.9" />}
            {face(false)}
            {face(true)}
            {d.accent?.map((a, i) => <path key={i} d={a} fill={a.includes('Z') ? p.accent : 'none'} stroke={p.accent} strokeWidth={a.includes('Z') ? 0.4 : 1.4} strokeLinecap="round" className={i === 0 ? 'ca-sigil' : undefined} />)}
            {d.nose && <path d={d.nose} fill="#04091a" stroke={p.line} strokeOpacity="0.4" strokeWidth="0.5" />}
            {d.strokes?.map((st, i) => <path key={i} d={st} fill="none" stroke={species === 'hound' ? p.eye : '#04091a'} strokeOpacity="0.85" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />)}
            {stage === 4 && both(pw.s4front, (path, i) => <path key={`s4${i}`} d={path} fill={g('f')} stroke="#eafcff" strokeWidth="0.9" strokeLinejoin="round" />)}
            {stage === 4 && <path className="ca-gem" d="M50 13 L54 18 L50 24 L46 18 Z" fill="#ffffff" stroke={p.accent} strokeWidth="1" />}
          </g>
        </g>
      </>
    );
  };

  // Where accessories sit (the neck and the top of the head differ between baby and grown forms).
  const neckY = stage === 1 ? 69 : 78;
  const topY = stage === 1 ? 15 : HEAD_FIT[stage].y - 50 * HEAD_FIT[stage].k + 20 * HEAD_FIT[stage].k;
  const acc = accessory ? (
    <g className="ca-acc" data-accessory={accessory}>
      {accessory === 'rune_collar' && <><path d={`M35 ${neckY} Q50 ${neckY + 8} 65 ${neckY}`} fill="none" stroke={p.accent} strokeWidth="2.6" strokeLinecap="round" /><path d={`M50 ${neckY + 4} l3 3.5 l-3 3.5 l-3 -3.5 Z`} fill={p.eye} stroke={p.accent} strokeWidth="0.8" /></>}
      {accessory === 'storm_scarf' && <><path d={`M33 ${neckY - 1} Q50 ${neckY + 9} 67 ${neckY - 1} L67 ${neckY + 4} Q50 ${neckY + 13} 33 ${neckY + 4} Z`} fill="#1e90ff" stroke="#bfeaff" strokeWidth="0.8" /><path d={`M58 ${neckY + 6} L64 ${neckY + 18} L58 ${neckY + 16} L55 ${neckY + 21} L53 ${neckY + 7} Z`} fill="#1e90ff" stroke="#bfeaff" strokeWidth="0.8" /></>}
      {accessory === 'star_pendant' && <><path d={`M36 ${neckY} Q50 ${neckY + 8} 64 ${neckY}`} fill="none" stroke={p.line} strokeWidth="1.3" /><path d={`M50 ${neckY + 4} l2 4.5 l5 .5 l-4 3 l1.5 5 l-4.5 -3 l-4.5 3 l1.5 -5 l-4 -3 l5 -.5 Z`} fill="#fff6c8" stroke={p.accent} strokeWidth="0.6" /></>}
      {accessory === 'legend_crown' && <><path d={`M39 ${topY} L42 ${topY - 10} L46 ${topY - 5} L50 ${topY - 13} L54 ${topY - 5} L58 ${topY - 10} L61 ${topY} Z`} fill="#7fd8ff" stroke="#ffffff" strokeWidth="0.9" strokeLinejoin="round" /><circle cx="50" cy={topY - 3} r="1.7" fill="#39ff88" /></>}
    </g>
  ) : null;

  return (
    <svg
      className={['companion-art', `ca-${species}`, `ca-stage-${stage}`, dim && 'is-dim', still && 'is-still', eating && 'is-eating', drinking && 'is-drinking', anim && `ca-anim-${anim}`, className].filter(Boolean).join(' ')}
      width={size} height={size} viewBox="0 0 100 100"
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false"
      data-stage={stage}
      style={{ ['--ca-glow' as string]: p.glow }}
    >
      {defs}
      <circle className="ca-backglow" cx="50" cy="52" r="47" fill={g('a')} opacity={stage === 4 ? 1 : 0.6} />
      {stage === 4 && <circle className="ca-aura" cx="50" cy="52" r="47.5" fill="none" stroke={p.accent} strokeOpacity="0.45" strokeWidth="1" strokeDasharray="2 5" />}
      {stage === 4 && (
        <g className="ca-orbit" fill={p.accent}>
          <circle cx="50" cy="3.5" r="1.5" /><circle cx="96.5" cy="52" r="1.2" /><circle cx="50" cy="99" r="1.2" /><circle cx="3.5" cy="52" r="1.1" />
        </g>
      )}
      <ellipse cx="50" cy="97" rx="28" ry="3" fill={`rgb(${p.glow})`} opacity="0.25" />
      {stage === 2 && (
        <g className="ca-wisps" fill="none" stroke={p.accent} strokeLinecap="round" strokeOpacity="0.55" strokeWidth="1.6">
          <path className="w1" d="M12 84 C6 76 12 70 8 62" /><path className="w2" d="M88 84 C94 76 88 70 92 62" /><path className="w3" d="M20 96 C16 90 20 86 18 80" /><path className="w4" d="M80 96 C84 90 80 86 82 80" />
        </g>
      )}

      {stage === 1 ? baby() : grown()}
      {acc}

      {stage === 1 && (
        <g className="ca-twinkle" fill={p.accent}>
          <path className="t1" d="M14 30 l1.2 2.8 2.8 1.2 -2.8 1.2 -1.2 2.8 -1.2 -2.8 -2.8 -1.2 2.8 -1.2 Z" /><path className="t2" d="M86 22 l1 2.4 2.4 1 -2.4 1 -1 2.4 -1 -2.4 -2.4 -1 2.4 -1 Z" />
        </g>
      )}
      {stage >= 3 && (
        <g className="ca-bolts" fill="none" stroke={stage === 3 ? '#e4fbff' : p.accent} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <path className="b1" d="M7 30 L13 35 L9 38 L15 44" /><path className="b2" d="M93 70 L87 66 L91 62 L85 56" />{stage === 4 && <path className="b3" d="M90 20 L85 25 L89 27 L84 32" />}
        </g>
      )}
      {stage === 4 && (
        <g className="ca-embers" fill={p.accent}>
          <circle className="e1" cx="18" cy="74" r="1.3" /><circle className="e2" cx="82" cy="70" r="1.1" /><circle className="e3" cx="26" cy="40" r="0.9" /><circle className="e4" cx="76" cy="36" r="1" />
        </g>
      )}
      {eating && (
        <g className="ca-hearts" fill={p.accent}>
          <path className="h1" d="M24 30 c-2-3-6-1-4 2 l4 4 4-4 c2-3-2-5-4-2z" />
          <path className="h2" d="M78 26 c-2-3-6-1-4 2 l4 4 4-4 c2-3-2-5-4-2z" />
          <path className="h3" d="M64 12 c-1.5-2.2-4.5-.8-3 1.5 l3 3 3-3 c1.5-2.3-1.5-3.7-3-1.5z" />
        </g>
      )}
      {drinking && (
        <g className="ca-drops" fill="#7fd8ff" stroke="#e8fbff" strokeWidth="0.5">
          <path className="d1" d="M30 6 C33 11 34 13 34 15 a4 4 0 0 1 -8 0 C26 13 27 11 30 6 Z" />
          <path className="d2" d="M50 2 C53 7 54 9 54 11 a4 4 0 0 1 -8 0 C46 9 47 7 50 2 Z" />
          <path className="d3" d="M70 6 C73 11 74 13 74 15 a4 4 0 0 1 -8 0 C66 13 67 11 70 6 Z" />
        </g>
      )}
    </svg>
  );
}
