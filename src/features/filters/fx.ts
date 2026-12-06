/**
 * Filters Studio — shared types and drawing helpers for effects.
 * All artwork is procedural (drawn with canvas 2D), original to Legends Hangout.
 */
import type { FacePose, Pt } from './pose';

export type FaceKind =
  | 'aura' | 'flames' | 'eyes' | 'horns' | 'ears' | 'nose' | 'muzzle' | 'whiskers' | 'fur' | 'mane'
  | 'teeth' | 'mask' | 'crown' | 'hat' | 'antlers' | 'beard' | 'glasses' | 'wings' | 'halo' | 'lightning'
  | 'breath' | 'paint' | 'blush' | 'freckles' | 'lights' | 'cake' | 'spirit' | 'smoke' | 'portal' | 'orbit'
  | 'frost' | 'scythe' | 'crest' | 'skin';
export type ScreenKind = 'grade' | 'vignette' | 'particles' | 'fireworks' | 'balloons' | 'frame' | 'text' | 'scanlines' | 'flash' | 'flare' | 'aurora';
export type SceneKind =
  | 'haunted-forest' | 'christmas-tree' | 'ice-kingdom' | 'winter-wonderland' | 'party' | 'portal' | 'beach'
  | 'meadow' | 'autumn' | 'aurora' | 'city' | 'night-sky' | 'lair' | 'throne' | 'hearts' | 'storm';

/** One drawing step of a filter. Parameters are interpreted by each kind. */
export interface Layer {
  k: FaceKind | ScreenKind;
  /** Style variant. */
  s?: string;
  c?: string;
  c2?: string;
  c3?: string;
  /** Size / density / strength multiplier. */
  n?: number;
  text?: string;
  /** For 'skin': the 2D layer drawn instead when WebGL isn't available. */
  fb?: Layer[];
}

export const FACE_KINDS = new Set<string>([
  'aura', 'flames', 'eyes', 'horns', 'ears', 'nose', 'muzzle', 'whiskers', 'fur', 'mane', 'teeth', 'mask', 'crown', 'hat',
  'antlers', 'beard', 'glasses', 'wings', 'halo', 'lightning', 'breath', 'paint', 'blush', 'freckles', 'lights', 'cake',
  'spirit', 'smoke', 'portal', 'orbit', 'frost', 'scythe', 'crest', 'skin',
]);

/** Per-frame drawing context handed to every effect. */
export interface Fx {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  /** Seconds since the studio started. */
  t: number;
  /** Seconds since the previous frame (clamped). */
  dt: number;
  /** Effect intensity, 0 … 1. */
  k: number;
  /** Low-power mode: fewer particles and cheaper glows. */
  lite: boolean;
  /** Pixels per unit in the current frame (face width for face layers). */
  u: number;
  /** Persistent per-layer state (particles, timers). */
  st: Record<string, unknown>;
}

export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Deterministic 0…1 hash. */
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Smooth 1-D noise, −1 … 1. */
export const noise = (x: number) => Math.sin(x) * 0.5 + Math.sin(x * 2.13 + 1.7) * 0.3 + Math.sin(x * 4.37 + 4.1) * 0.2;

export function rgba(color: string, a: number): string {
  if (color.startsWith('#') && (color.length === 7 || color.length === 4)) {
    const h = color.length === 4 ? color.slice(1).split('').map(c => c + c).join('') : color.slice(1);
    const n = parseInt(h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a)})`;
  }
  return color;
}

/** Glow around the next fill/stroke, in face units (scaled to pixels). */
export function glow(fx: Fx, color: string, units: number) {
  fx.ctx.shadowColor = color;
  fx.ctx.shadowBlur = fx.lite ? Math.min(units * fx.u * fx.k, 14) : units * fx.u * (0.4 + 0.6 * fx.k);
}
export function noGlow(fx: Fx) { fx.ctx.shadowBlur = 0; fx.ctx.shadowColor = 'transparent'; }

export function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.0001, rx), Math.max(0.0001, ry), rot, 0, TAU);
}

export function polyPath(ctx: CanvasRenderingContext2D, pts: Pt[], scale = 1, cx = 0, cy = 0.1) {
  ctx.beginPath();
  pts.forEach((p, i) => {
    const x = cx + (p.x - cx) * scale, y = cy + (p.y - cy) * scale;
    if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
  });
  ctx.closePath();
}

/** Smooth closed curve through points (quadratic midpoints). */
export function smoothPath(ctx: CanvasRenderingContext2D, pts: Pt[], scale = 1, cx = 0, cy = 0.1) {
  const P = pts.map(p => ({ x: cx + (p.x - cx) * scale, y: cy + (p.y - cy) * scale }));
  ctx.beginPath();
  const m0 = { x: (P[0].x + P[P.length - 1].x) / 2, y: (P[0].y + P[P.length - 1].y) / 2 };
  ctx.moveTo(m0.x, m0.y);
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    ctx.quadraticCurveTo(a.x, a.y, (a.x + b.x) / 2, (a.y + b.y) / 2);
  }
  ctx.closePath();
}

export function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.35);
  ctx.bezierCurveTo(x - s * 0.9, y - s * 0.25, x - s * 0.45, y - s * 0.95, x, y - s * 0.45);
  ctx.bezierCurveTo(x + s * 0.45, y - s * 0.95, x + s * 0.9, y - s * 0.25, x, y + s * 0.35);
  ctx.closePath();
}

export function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, points = 5, inner = 0.45, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rr = i % 2 ? r * inner : r;
    const a = rot + (i * Math.PI) / points;
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
    if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
  }
  ctx.closePath();
}

export function cloverPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 3;
    const hx = x + Math.cos(a) * s * 0.45, hy = y + Math.sin(a) * s * 0.45;
    ctx.moveTo(hx, hy);
    ctx.arc(hx, hy, s * 0.36, 0, TAU);
  }
  ctx.moveTo(x, y);
  ctx.rect(x - s * 0.05, y, s * 0.1, s * 0.8);
}

export function leafPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.beginPath();
  const c = Math.cos(rot), si = Math.sin(rot);
  const P = (px: number, py: number) => ({ x: x + px * c - py * si, y: y + px * si + py * c });
  const a = P(0, -s), b = P(0, s), l = P(-s * 0.8, 0), r = P(s * 0.8, 0);
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo(r.x, r.y, b.x, b.y);
  ctx.quadraticCurveTo(l.x, l.y, a.x, a.y);
  ctx.closePath();
}

export function snowflakePath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const ex = x + Math.cos(a) * r, ey = y + Math.sin(a) * r;
    ctx.moveTo(x, y); ctx.lineTo(ex, ey);
    const bx = x + Math.cos(a) * r * 0.55, by = y + Math.sin(a) * r * 0.55;
    ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a + 0.6) * r * 0.3, by + Math.sin(a + 0.6) * r * 0.3);
    ctx.moveTo(bx, by); ctx.lineTo(bx + Math.cos(a - 0.6) * r * 0.3, by + Math.sin(a - 0.6) * r * 0.3);
  }
}

/** A jagged lightning bolt from a to b, re-seeded by `seed`. */
export function boltPath(ctx: CanvasRenderingContext2D, a: Pt, b: Pt, seed: number, jag = 0.18, steps = 7) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  for (let i = 1; i < steps; i++) {
    const f = i / steps, off = (hash(seed + i * 7.3) - 0.5) * jag * len;
    ctx.lineTo(a.x + dx * f + nx * off, a.y + dy * f + ny * off);
  }
  ctx.lineTo(b.x, b.y);
}

/** The pose's face outline expanded from its centre. */
export function ovalAt(pose: FacePose, scale: number): Pt[] {
  return pose.oval.map(p => ({ x: p.x * scale, y: 0.1 + (p.y - 0.1) * scale }));
}

/** Points along the top of the head (forehead arc), outward normals included. */
export function crownArc(pose: FacePose, count: number, spread = 1, lift = 1.04): { p: Pt; n: Pt }[] {
  const out: { p: Pt; n: Pt }[] = [];
  const top = pose.forehead.y;
  for (let i = 0; i < count; i++) {
    const f = count === 1 ? 0.5 : i / (count - 1);
    const a = Math.PI + f * Math.PI; // left → right across the top
    const ang = Math.PI * 1.5 + (a - Math.PI * 1.5) * spread;
    const rx = 0.5 * lift, ry = (0.1 - top) * lift;
    const p = { x: Math.cos(ang) * rx, y: 0.1 + Math.sin(ang) * ry };
    const nl = Math.hypot(Math.cos(ang) / rx, Math.sin(ang) / ry);
    out.push({ p, n: { x: Math.cos(ang) / rx / nl, y: Math.sin(ang) / ry / nl } });
  }
  return out;
}

/** Simple particle used by several effects. */
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; rot: number; vr: number; hue: number; seed: number }

export function stepParticles(list: Particle[], dt: number, gravity = 0, drag = 0) {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i];
    p.vy += gravity * dt;
    if (drag) { p.vx *= 1 - drag * dt; p.vy *= 1 - drag * dt; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life += dt;
    if (p.life >= p.max) list.splice(i, 1);
  }
}

export function stateOf<T>(fx: Fx, key: string, init: () => T): T {
  if (!(key in fx.st)) fx.st[key] = init();
  return fx.st[key] as T;
}
