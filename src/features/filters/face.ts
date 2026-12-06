/**
 * Filters Studio — face-anchored effects.
 *
 * Each function draws in the face frame set up by the engine: origin between
 * the eyes, 1 unit = face width, rotated with the head. Effects read live pose
 * values (jaw, blinks, yaw) so they react to the face: masks follow, eyes blink,
 * jaws open, breath and candles respond to an open mouth.
 */
import type { FacePose, Pt } from './pose';
import {
  TAU, boltPath, cloverPath, crownArc, ellipse, glow, hash, heartPath, leafPath, noGlow, noise, ovalAt,
  rgba, smoothPath, snowflakePath, starPath, stateOf, stepParticles, type Fx, type Layer, type Particle,
} from './fx';

type Draw = (fx: Fx, p: FacePose, l: Layer, key: string) => void;

const propAlpha = (fx: Fx) => 0.55 + 0.45 * fx.k;

/** A flickering flame tongue rising from (x,y) along direction (nx,ny). */
export function tongue(ctx: CanvasRenderingContext2D, x: number, y: number, nx: number, ny: number, len: number, wid: number, t: number, seed: number, col: string, core?: string) {
  const flick = 0.75 + 0.35 * noise(t * 6 + seed * 13);
  const L = len * flick;
  const sway = noise(t * 3.1 + seed * 7) * wid * 0.9;
  const px = -ny, py = nx;
  const tipX = x + nx * L + px * sway, tipY = y + ny * L + py * sway;
  const g = ctx.createLinearGradient(x, y, tipX, tipY);
  g.addColorStop(0, core ?? col);
  g.addColorStop(0.35, col);
  g.addColorStop(1, rgba(col, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x + px * wid, y + py * wid);
  ctx.quadraticCurveTo(x + nx * L * 0.5 + px * (wid * 1.1 + sway * 0.5), y + ny * L * 0.5 + py * (wid * 1.1 + sway * 0.5), tipX, tipY);
  ctx.quadraticCurveTo(x + nx * L * 0.5 - px * (wid * 0.9 - sway * 0.5), y + ny * L * 0.5 - py * (wid * 0.9 - sway * 0.5), x - px * wid, y - py * wid);
  ctx.closePath();
  ctx.fill();
}

const aura: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#54D6FF';
  const pulse = 1 + Math.sin(fx.t * 3) * 0.02;
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(0, 0.1, 0.45, 0, 0.1, 1.05 * (l.n ?? 1));
  g.addColorStop(0, rgba(c, 0));
  g.addColorStop(0.35, rgba(c, 0.38 * fx.k));
  g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g;
  ellipse(ctx, 0, 0.1, 1.05 * (l.n ?? 1), 1.25 * (l.n ?? 1));
  ctx.fill();
  glow(fx, c, 0.18);
  ctx.strokeStyle = rgba(c2, 0.85);
  ctx.lineWidth = 0.012;
  smoothPath(ctx, ovalAt(p, 1.1 * pulse));
  ctx.stroke();
  ctx.strokeStyle = rgba(c, 0.5);
  ctx.lineWidth = 0.006;
  smoothPath(ctx, ovalAt(p, 1.2 + Math.sin(fx.t * 2) * 0.03));
  ctx.stroke();
};

const flames: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#087BFF', c3 = l.c3 ?? '#E8FBFF';
  const mode = l.s ?? 'crown';
  const n = (fx.lite ? 9 : 15) * (mode === 'ring' ? 1.6 : 1);
  ctx.globalCompositeOperation = 'lighter';
  glow(fx, c, 0.12);
  const pts: { p: Pt; n: Pt }[] = mode === 'ring'
    ? ovalAt(p, 1.06).map(q => { const d = Math.hypot(q.x, q.y - 0.1) || 1; return { p: q, n: { x: q.x / d, y: (q.y - 0.1) / d } }; })
    : crownArc(p, Math.round(n), mode === 'hair' ? 1.25 : 0.95, mode === 'hair' ? 0.96 : 1.02);
  const len = (mode === 'hair' ? 0.55 : mode === 'ring' ? 0.22 : 0.38) * (l.n ?? 1);
  const wid = mode === 'hair' ? 0.09 : 0.07;
  for (let pass = 0; pass < 3; pass++) {
    const col = pass === 0 ? c2 : pass === 1 ? c : c3;
    const s = pass === 0 ? 1.25 : pass === 1 ? 0.95 : 0.55;
    pts.forEach((q, i) => {
      if (mode === 'ring' && i % 2) return;
      const nx = mode === 'ring' ? q.n.x : q.n.x * 0.55, ny = mode === 'ring' ? q.n.y : Math.min(-0.6, q.n.y);
      const nl = Math.hypot(nx, ny);
      const h = len * (0.7 + 0.5 * hash(i * 3.7)) * s * (mode === 'hair' ? 1 - Math.abs(q.p.x) * 0.6 : 1);
      tongue(ctx, q.p.x, q.p.y, nx / nl, ny / nl, h, wid * s, fx.t, i + pass * 31, rgba(col, 0.55 + 0.4 * fx.k));
    });
  }
};

const eyes: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#00A6FF', style = l.s ?? 'glow';
  const r = p.eyeW * 0.42 * (l.n ?? 1);
  ([[p.eyeL, p.blinkL], [p.eyeR, p.blinkR]] as [Pt, number][]).forEach(([e, b], side) => {
    const open = Math.max(0.12, 1 - b);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(1, open);
    if (style === 'glow' || style === 'frost' || style === 'flame') {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.6);
      g.addColorStop(0, rgba('#ffffff', 0.95));
      g.addColorStop(0.18, rgba(c, 0.95));
      g.addColorStop(0.5, rgba(c, 0.35 * fx.k + 0.1));
      g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g;
      ellipse(ctx, 0, 0, r * 2.6, r * 2.6);
      ctx.fill();
      glow(fx, c, 0.08);
      ctx.fillStyle = rgba(c, 0.9);
      ellipse(ctx, 0, 0, r * 0.75, r * 0.75);
      ctx.fill();
      // Lens streak.
      ctx.fillStyle = rgba(c, 0.45 * fx.k);
      ellipse(ctx, 0, 0, r * 4.5 * (0.8 + 0.2 * Math.sin(fx.t * 4 + side)), r * 0.12);
      ctx.fill();
      if (style === 'frost') {
        ctx.strokeStyle = rgba('#E8FBFF', 0.8); ctx.lineWidth = r * 0.12;
        snowflakePath(ctx, 0, 0, r * 1.5); ctx.stroke();
      }
      if (style === 'flame') {
        ctx.scale(1, 1 / open);
        tongue(ctx, 0, -r * 0.4, 0, -1, r * 4, r * 0.7, fx.t, side * 9, rgba(c, 0.8), '#ffffff');
      }
    } else if (style === 'slit') {
      glow(fx, c, 0.06);
      ctx.fillStyle = c;
      ellipse(ctx, 0, 0, r, r * 0.95); ctx.fill();
      noGlow(fx);
      ctx.fillStyle = '#05070c';
      ellipse(ctx, 0, 0, r * 0.18, r * 0.88); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ellipse(ctx, r * 0.35, -r * 0.35, r * 0.15, r * 0.15); ctx.fill();
    } else if (style === 'void') {
      ctx.fillStyle = 'rgba(2,3,8,0.92)';
      ellipse(ctx, 0, 0, r * 1.25, r * 1.1); ctx.fill();
      glow(fx, c, 0.1);
      ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = r * 0.16;
      ellipse(ctx, 0, 0, r * 1.25, r * 1.1); ctx.stroke();
      ctx.fillStyle = rgba(c, 0.9);
      ellipse(ctx, 0, 0, r * 0.22, r * 0.22); ctx.fill();
    } else if (style === 'spiral') {
      glow(fx, c, 0.06);
      ctx.strokeStyle = c; ctx.lineWidth = r * 0.16;
      ctx.beginPath();
      for (let a = 0; a < TAU * 2.5; a += 0.2) {
        const rr = (a / (TAU * 2.5)) * r * 1.2, aa = a + fx.t * 4 * (side ? -1 : 1);
        if (a === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr); else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
      }
      ctx.stroke();
    } else if (style === 'heart' || style === 'star') {
      const s = r * 2.1 * (1 + Math.sin(fx.t * 6) * 0.12);
      glow(fx, c, 0.08);
      ctx.fillStyle = c;
      if (style === 'heart') heartPath(ctx, 0, s * 0.1, s); else starPath(ctx, 0, 0, s * 0.62);
      ctx.fill();
    } else if (style === 'cyber') {
      glow(fx, c, 0.08);
      ctx.strokeStyle = c; ctx.lineWidth = r * 0.12;
      ellipse(ctx, 0, 0, r * 1.1, r * 1.1); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.7, fx.t * 3, fx.t * 3 + 4); ctx.stroke();
      ctx.fillStyle = '#ff2d55';
      ellipse(ctx, 0, 0, r * 0.32, r * 0.32); ctx.fill();
    }
    ctx.restore();
  });
};

const horns: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#1a2240', c2 = l.c2 ?? '#00A6FF', style = l.s ?? 'demon', sz = l.n ?? 1;
  ctx.globalAlpha = propAlpha(fx);
  [-1, 1].forEach(side => {
    const bx = side * 0.26, by = p.forehead.y + 0.12;
    ctx.save();
    ctx.translate(bx, by);
    ctx.scale(side * sz, sz);
    const g = ctx.createLinearGradient(0, 0, 0.3, -0.45);
    g.addColorStop(0, c); g.addColorStop(1, c2);
    ctx.fillStyle = g;
    glow(fx, c2, 0.08);
    ctx.beginPath();
    if (style === 'ram') {
      ctx.moveTo(-0.05, 0);
      ctx.bezierCurveTo(0.1, -0.35, 0.5, -0.25, 0.45, 0.05);
      ctx.bezierCurveTo(0.42, 0.25, 0.2, 0.25, 0.22, 0.08);
      ctx.bezierCurveTo(0.26, 0.0, 0.3, -0.05, 0.25, -0.1);
      ctx.bezierCurveTo(0.15, -0.15, 0.08, -0.05, 0.06, 0.02);
    } else if (style === 'unicorn') {
      if (side > 0) { ctx.restore(); return; }
      ctx.scale(-1, 1);
      ctx.translate(0.26, 0);
      ctx.moveTo(-0.06, 0); ctx.lineTo(0, -0.55); ctx.lineTo(0.06, 0);
    } else {
      // Demon: tapered horn curving up and out.
      ctx.moveTo(-0.06, 0.02);
      ctx.quadraticCurveTo(0.02, -0.25, 0.2, -0.42);
      ctx.quadraticCurveTo(0.12, -0.2, 0.08, 0.02);
    }
    ctx.closePath();
    ctx.fill();
    noGlow(fx);
    ctx.strokeStyle = rgba(c2, 0.7); ctx.lineWidth = 0.008;
    ctx.stroke();
    ctx.restore();
  });
};

type EarShape = 'pointed' | 'round' | 'long' | 'side' | 'elephant' | 'deer' | 'fluffy' | 'floppy' | 'elf';
const EAR_SHAPE: Record<string, EarShape> = {
  wolf: 'pointed', fox: 'pointed', cat: 'pointed', tiger: 'pointed', leopard: 'pointed', cheetah: 'pointed', panther: 'pointed',
  dog: 'pointed', redpanda: 'pointed', raccoon: 'pointed', lion: 'round', bear: 'round', panda: 'round', mouse: 'round',
  bunny: 'long', monkey: 'side', floppy: 'floppy', elf: 'elf', elephant: 'elephant', deer: 'deer', koala: 'fluffy',
};

const ears: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const kind = l.s ?? 'wolf', shape = EAR_SHAPE[kind] ?? 'pointed';
  const c = l.c ?? '#6b6f7d', c2 = l.c2 ?? '#f2b8c6', sz = l.n ?? 1;
  ctx.globalAlpha = propAlpha(fx);
  [-1, 1].forEach(side => {
    const twitch = Math.max(0, Math.sin(fx.t * 1.7 + side * 2) - 0.92) * 4;
    ctx.save();
    if (shape === 'floppy') {
      ctx.translate(side * 0.42, p.forehead.y + 0.12);
      ctx.scale(side * sz, sz);
      ctx.rotate(0.25 + Math.sin(fx.t * 2.2 + side) * 0.06 + p.jaw * 0.15);
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(-0.08, -0.02); ctx.quadraticCurveTo(0.2, -0.08, 0.2, 0.25); ctx.quadraticCurveTo(0.18, 0.5, 0.05, 0.48); ctx.quadraticCurveTo(-0.06, 0.3, -0.08, -0.02); ctx.fill();
      ctx.fillStyle = c2;
      ctx.beginPath(); ctx.moveTo(-0.02, 0.04); ctx.quadraticCurveTo(0.14, 0.02, 0.13, 0.25); ctx.quadraticCurveTo(0.12, 0.4, 0.06, 0.4); ctx.quadraticCurveTo(-0.01, 0.25, -0.02, 0.04); ctx.fill();
      ctx.restore();
      return;
    }
    if (shape === 'elf') {
      ctx.translate(side * 0.47, 0.02);
      ctx.scale(side * sz, sz);
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(0, -0.08); ctx.quadraticCurveTo(0.12, -0.12, 0.3, -0.3); ctx.quadraticCurveTo(0.18, -0.02, 0.06, 0.12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c2;
      ctx.beginPath(); ctx.moveTo(0.02, -0.05); ctx.quadraticCurveTo(0.11, -0.09, 0.22, -0.22); ctx.quadraticCurveTo(0.13, -0.02, 0.05, 0.07); ctx.closePath(); ctx.fill();
      ctx.restore();
      return;
    }
    if (shape === 'side' || shape === 'elephant') {
      ctx.translate(side * (shape === 'elephant' ? 0.5 : 0.49), shape === 'elephant' ? 0.05 : 0.05);
      ctx.scale(side * sz, sz);
      if (shape === 'elephant') {
        ctx.rotate(Math.sin(fx.t * 2.4) * 0.12);
        ctx.fillStyle = c; ellipse(ctx, 0.22, 0.05, 0.3, 0.42, 0.15); ctx.fill();
        ctx.fillStyle = c2; ellipse(ctx, 0.2, 0.05, 0.2, 0.31, 0.15); ctx.fill();
      } else {
        ctx.fillStyle = c; ellipse(ctx, 0.06, 0, 0.12, 0.14); ctx.fill();
        ctx.fillStyle = c2; ellipse(ctx, 0.06, 0, 0.075, 0.09); ctx.fill();
      }
      ctx.restore();
      return;
    }
    const x = side * (shape === 'fluffy' ? 0.42 : shape === 'deer' ? 0.44 : 0.3), y = p.forehead.y + (shape === 'fluffy' ? 0.08 : shape === 'deer' ? 0.1 : 0.02);
    ctx.translate(x, y);
    ctx.scale(side * sz, sz);
    ctx.rotate(0.12 + twitch * 0.15);
    if (shape === 'pointed') {
      ctx.fillStyle = c;
      ctx.beginPath(); ctx.moveTo(-0.13, 0.05); ctx.quadraticCurveTo(-0.08, -0.25, 0.04, -0.33); ctx.quadraticCurveTo(0.1, -0.15, 0.14, 0.05); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c2;
      ctx.beginPath(); ctx.moveTo(-0.07, 0.02); ctx.quadraticCurveTo(-0.04, -0.17, 0.03, -0.24); ctx.quadraticCurveTo(0.06, -0.1, 0.08, 0.02); ctx.closePath(); ctx.fill();
    } else if (shape === 'round') {
      ctx.fillStyle = c; ellipse(ctx, 0, -0.06, 0.13, 0.12); ctx.fill();
      ctx.fillStyle = c2; ellipse(ctx, 0, -0.05, 0.075, 0.07); ctx.fill();
    } else if (shape === 'fluffy') {
      ctx.fillStyle = c; ellipse(ctx, 0, 0, 0.2, 0.18); ctx.fill();
      ctx.fillStyle = c2; ellipse(ctx, 0.02, 0.01, 0.12, 0.11); ctx.fill();
      ctx.strokeStyle = rgba('#ffffff', 0.5); ctx.lineWidth = 0.008;
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * 0.17, Math.sin(a) * 0.15); ctx.lineTo(Math.cos(a) * 0.23, Math.sin(a) * 0.21); ctx.stroke();
      }
    } else if (shape === 'long') {
      ctx.rotate(-0.08 + Math.sin(fx.t * 1.6 + side) * 0.08);
      ctx.fillStyle = c; ellipse(ctx, 0, -0.3, 0.09, 0.32); ctx.fill();
      ctx.fillStyle = c2; ellipse(ctx, 0, -0.28, 0.05, 0.25); ctx.fill();
    } else if (shape === 'deer') {
      ctx.rotate(0.9);
      ctx.fillStyle = c; ellipse(ctx, 0, -0.12, 0.07, 0.15); ctx.fill();
      ctx.fillStyle = c2; ellipse(ctx, 0, -0.11, 0.04, 0.1); ctx.fill();
    }
    ctx.restore();
  });
};

const nose: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'dog', c = l.c ?? '#111318';
  const { x, y } = p.nose;
  ctx.globalAlpha = propAlpha(fx);
  if (style === 'dog' || style === 'bear') {
    const s = style === 'bear' ? 1.25 : 1;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x - 0.08 * s, y - 0.035 * s);
    ctx.quadraticCurveTo(x, y - 0.07 * s, x + 0.08 * s, y - 0.035 * s);
    ctx.quadraticCurveTo(x + 0.06 * s, y + 0.05 * s, x, y + 0.055 * s);
    ctx.quadraticCurveTo(x - 0.06 * s, y + 0.05 * s, x - 0.08 * s, y - 0.035 * s);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ellipse(ctx, x - 0.025 * s, y - 0.03 * s, 0.022 * s, 0.01 * s); ctx.fill();
  } else if (style === 'cat' || style === 'bunny') {
    const tw = style === 'bunny' ? Math.sin(fx.t * 14) * 0.006 : 0;
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.moveTo(x - 0.04, y - 0.02 + tw); ctx.lineTo(x + 0.04, y - 0.02 + tw); ctx.lineTo(x, y + 0.025 + tw); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba('#2a1a1f', 0.8); ctx.lineWidth = 0.008;
    ctx.beginPath(); ctx.moveTo(x, y + 0.025); ctx.lineTo(x, y + 0.07);
    ctx.quadraticCurveTo(x - 0.03, y + 0.1, x - 0.06, y + 0.075);
    ctx.moveTo(x, y + 0.07); ctx.quadraticCurveTo(x + 0.03, y + 0.1, x + 0.06, y + 0.075); ctx.stroke();
  } else if (style === 'red' || style === 'reindeer') {
    const pulse = style === 'reindeer' ? 0.6 + 0.4 * Math.sin(fx.t * 4) : 1;
    glow(fx, '#ff2d3d', 0.12 * pulse);
    const g = ctx.createRadialGradient(x - 0.015, y - 0.015, 0.005, x, y, 0.06);
    g.addColorStop(0, '#ffb3b3'); g.addColorStop(0.4, '#ff2d3d'); g.addColorStop(1, '#a3001a');
    ctx.fillStyle = g; ellipse(ctx, x, y, 0.055, 0.055); ctx.fill();
  } else if (style === 'carrot') {
    ctx.fillStyle = '#ff8a1f';
    ctx.beginPath(); ctx.moveTo(x, y - 0.03); ctx.lineTo(x + 0.2, y + 0.01); ctx.lineTo(x, y + 0.035); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#c45a00'; ctx.lineWidth = 0.006;
    ctx.beginPath(); ctx.moveTo(x + 0.05, y - 0.02); ctx.lineTo(x + 0.06, y + 0.03); ctx.moveTo(x + 0.1, y - 0.01); ctx.lineTo(x + 0.11, y + 0.025); ctx.stroke();
  } else if (style === 'beak') {
    const open = p.jaw * 0.1;
    const g = ctx.createLinearGradient(x, y - 0.05, x, y + 0.3);
    g.addColorStop(0, l.c2 ?? '#ffd34d'); g.addColorStop(1, c);
    ctx.fillStyle = g;
    glow(fx, l.c2 ?? '#ffd34d', 0.04);
    ctx.beginPath(); ctx.moveTo(x - 0.1, y - 0.06); ctx.quadraticCurveTo(x, y - 0.12, x + 0.1, y - 0.06); ctx.quadraticCurveTo(x + 0.05, y + 0.12, x, y + 0.24); ctx.quadraticCurveTo(x - 0.05, y + 0.12, x - 0.1, y - 0.06); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 0.07, y + 0.1 + open); ctx.quadraticCurveTo(x, y + 0.2 + open, x + 0.07, y + 0.1 + open); ctx.lineTo(x, y + 0.24 + open); ctx.closePath(); ctx.fill();
  } else if (style === 'trunk') {
    const sway = Math.sin(fx.t * 1.8) * 0.12 + p.jaw * 0.15;
    ctx.strokeStyle = c; ctx.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const f = i / 11;
      const tx = x + Math.sin(f * 2.2) * sway, ty = y - 0.02 + f * 0.65;
      const nx2 = x + Math.sin((f + 0.09) * 2.2) * sway, ny2 = y - 0.02 + (f + 0.09) * 0.65;
      ctx.lineWidth = 0.17 * (1 - f * 0.55);
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(nx2, ny2); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.006;
    for (let i = 2; i < 10; i++) { const f = i / 11; const tx = x + Math.sin(f * 2.2) * sway, ty = y + f * 0.65; ctx.beginPath(); ctx.moveTo(tx - 0.05, ty); ctx.lineTo(tx + 0.05, ty); ctx.stroke(); }
  } else if (style === 'snout') {
    ctx.fillStyle = c;
    ellipse(ctx, x, y + 0.03, 0.12, 0.08); ctx.fill();
    ctx.fillStyle = rgba('#000000', 0.6);
    ellipse(ctx, x - 0.04, y + 0.03, 0.018, 0.026); ctx.fill();
    ellipse(ctx, x + 0.04, y + 0.03, 0.018, 0.026); ctx.fill();
  }
};

const muzzle: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#f1ece4';
  const cy = (p.nose.y + p.mouth.y) / 2 + 0.02;
  const ry = 0.14 + p.jaw * 0.06;
  const g = ctx.createRadialGradient(p.nose.x, cy, 0.02, p.nose.x, cy, 0.24);
  g.addColorStop(0, rgba(c, 0.85 * propAlpha(fx)));
  g.addColorStop(0.7, rgba(c, 0.6 * propAlpha(fx)));
  g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g;
  ellipse(ctx, p.nose.x - 0.1, cy, 0.14, ry); ctx.fill();
  ellipse(ctx, p.nose.x + 0.1, cy, 0.14, ry); ctx.fill();
  ctx.fillStyle = rgba('#000000', 0.25);
  for (let i = 0; i < 6; i++) { ellipse(ctx, p.nose.x + (i < 3 ? -1 : 1) * (0.06 + (i % 3) * 0.035), cy + 0.01 + (i % 2) * 0.03, 0.006, 0.006); ctx.fill(); }
};

const whiskers: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  ctx.strokeStyle = rgba(l.c ?? '#ffffff', 0.85 * propAlpha(fx));
  ctx.lineWidth = 0.006; ctx.lineCap = 'round';
  if (l.c2) glow(fx, l.c2, 0.04);
  const y0 = (p.nose.y + p.mouth.y) / 2;
  [-1, 1].forEach(side => {
    for (let i = 0; i < 3; i++) {
      const w = Math.sin(fx.t * 3 + i + side) * 0.012;
      ctx.beginPath();
      ctx.moveTo(p.nose.x + side * 0.1, y0 + (i - 1) * 0.025);
      ctx.quadraticCurveTo(p.nose.x + side * 0.3, y0 + (i - 1) * 0.05 - 0.02 + w, p.nose.x + side * 0.5, y0 + (i - 1) * 0.09 + w * 2);
      ctx.stroke();
    }
  });
};

const fur: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#8a8f9c', c2 = l.c2 ?? '#1a1a1a', style = l.s ?? 'plain';
  const a = (0.25 + 0.35 * fx.k) * (l.n ?? 1);
  // Tint the face like fur/skin while keeping expressions visible.
  // Soft-edged tint (elliptical gradient) so the fur blends into the face.
  ctx.save();
  ctx.translate(0, 0.08);
  ctx.scale(1, 1.42);
  const tint = (mode: GlobalCompositeOperation, alpha: number) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 0.56);
    g.addColorStop(0, rgba(c, alpha)); g.addColorStop(0.72, rgba(c, alpha)); g.addColorStop(1, rgba(c, 0));
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, 0.56, 0, TAU); ctx.fill();
  };
  tint('color', a * 0.85);
  tint('soft-light', a * 0.8);
  ctx.restore();
  ctx.save();
  smoothPath(ctx, ovalAt(p, 1.02));
  ctx.clip();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 0.45 + 0.4 * fx.k;
  if (style === 'stripes') {
    ctx.fillStyle = c2;
    [[-0.5, -0.25, 0.25, -0.2], [-0.5, 0.05, 0.22, 0.08], [-0.5, 0.35, 0.2, 0.33], [0, -0.55, 0.0, -0.3]].forEach(([sx, sy, len, ey], i) => {
      [-1, 1].forEach(side => {
        if (i === 3 && side > 0) return;
        ctx.beginPath();
        if (i === 3) {
          ctx.moveTo(-0.04, sy); ctx.lineTo(0, ey); ctx.lineTo(0.04, sy);
          ctx.moveTo(-0.12, sy + 0.02); ctx.lineTo(-0.08, ey + 0.05); ctx.lineTo(-0.05, sy + 0.02);
          ctx.moveTo(0.12, sy + 0.02); ctx.lineTo(0.08, ey + 0.05); ctx.lineTo(0.05, sy + 0.02);
        } else {
          ctx.moveTo(side * -sx, sy - 0.035); ctx.lineTo(side * (-sx - len), ey); ctx.lineTo(side * -sx, sy + 0.035);
        }
        ctx.closePath(); ctx.fill();
      });
    });
  } else if (style === 'spots' || style === 'cheetah') {
    for (let i = 0; i < 22; i++) {
      const x = (hash(i * 3.1) - 0.5) * 0.9, y = -0.5 + hash(i * 7.7) * 1.15;
      if (Math.abs(x) < 0.16 && y > -0.05 && y < 0.65) continue;
      const r = 0.018 + hash(i * 5.3) * 0.022;
      if (style === 'spots') {
        ctx.strokeStyle = c2; ctx.lineWidth = 0.012;
        ellipse(ctx, x, y, r * 1.3, r); ctx.stroke();
      } else {
        ctx.fillStyle = c2; ellipse(ctx, x, y, r, r); ctx.fill();
      }
    }
    if (style === 'cheetah') {
      ctx.strokeStyle = c2; ctx.lineWidth = 0.022; ctx.lineCap = 'round';
      [-1, 1].forEach(s => { ctx.beginPath(); ctx.moveTo(p.eyeL.x * (s < 0 ? 1 : -1) * -s * -1 + s * 0.04, 0.06); ctx.quadraticCurveTo(s * 0.18, 0.3, s * 0.16, 0.5); ctx.stroke(); });
    }
  } else if (style === 'mask' || style === 'panda') {
    ctx.fillStyle = c2;
    if (style === 'mask') {
      ctx.beginPath(); ctx.moveTo(-0.5, -0.06); ctx.quadraticCurveTo(0, -0.2, 0.5, -0.06); ctx.lineTo(0.5, 0.1); ctx.quadraticCurveTo(0, 0.04, -0.5, 0.1); ctx.closePath();
      ctx.filter = fx.lite ? 'none' : `blur(${Math.max(1, fx.u * 0.015)}px)`;
      ctx.fill(); ctx.filter = 'none';
      ctx.fillStyle = rgba('#ffffff', 0.5);
      ellipse(ctx, 0, -0.32, 0.08, 0.14); ctx.fill();
    } else {
      [p.eyeL, p.eyeR].forEach((e, i) => { ellipse(ctx, e.x, e.y + 0.02, 0.12, 0.09, i ? -0.5 : 0.5); ctx.fill(); });
    }
  } else if (style === 'redpanda') {
    ctx.fillStyle = rgba('#ffffff', 0.85);
    [p.eyeL, p.eyeR].forEach(e => { ellipse(ctx, e.x, e.y - 0.12, 0.07, 0.04); ctx.fill(); });
    ellipse(ctx, 0, (p.nose.y + p.mouth.y) / 2, 0.2, 0.13); ctx.fill();
    ctx.fillStyle = rgba('#5a1f0a', 0.7);
    [p.eyeL, p.eyeR].forEach((e, i) => { ctx.beginPath(); ctx.moveTo(e.x, e.y + 0.04); ctx.quadraticCurveTo(e.x + (i ? 0.02 : -0.02), e.y + 0.2, e.x + (i ? 0.05 : -0.05), e.y + 0.3); ctx.lineTo(e.x + (i ? 0.1 : -0.1), e.y + 0.28); ctx.closePath(); ctx.fill(); });
  } else if (style === 'scales') {
    ctx.strokeStyle = rgba(c2, 0.8); ctx.lineWidth = 0.007;
    glow(fx, c2, 0.04);
    for (let row = 0; row < 8; row++) for (let col = 0; col < 10; col++) {
      const x = -0.5 + col * 0.1 + (row % 2) * 0.05, y = -0.5 + row * 0.075;
      if (Math.abs(x) < 0.3 && y > -0.12 && y < 0.6) continue;
      const sh = 0.5 + 0.5 * Math.sin(fx.t * 2 + col * 0.7 + row);
      ctx.globalAlpha = (0.35 + 0.5 * sh) * (0.45 + 0.4 * fx.k);
      ctx.beginPath(); ctx.arc(x, y, 0.05, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
  } else if (style === 'cyber') {
    ctx.strokeStyle = c2; ctx.lineWidth = 0.008; glow(fx, c2, 0.05);
    const pts = [[0.05, -0.45, 0.3, -0.45, 0.35, -0.25], [0.12, 0.15, 0.4, 0.15, 0.45, 0.35], [0.2, 0.55, 0.32, 0.45, 0.48, 0.45], [0.25, -0.1, 0.25, 0.05, 0.48, 0.05]];
    pts.forEach(([a, b, cc, d, e, f], i) => {
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(cc, d); ctx.lineTo(e, f); ctx.stroke();
      const on = (Math.sin(fx.t * 5 + i * 2) + 1) / 2;
      ctx.fillStyle = rgba(c2, 0.4 + 0.6 * on); ellipse(ctx, e, f, 0.015, 0.015); ctx.fill();
    });
    ctx.fillStyle = rgba('#0b1222', 0.35);
    ctx.fillRect(0.02, -0.6, 0.5, 1.5);
  } else if (style === 'feathers') {
    ctx.strokeStyle = rgba(c2, 0.7); ctx.lineWidth = 0.008;
    for (let i = 0; i < 18; i++) { const x = -0.4 + (i % 6) * 0.16, y = -0.5 + Math.floor(i / 6) * 0.12; ctx.beginPath(); ctx.arc(x, y, 0.06, 0.2, Math.PI - 0.2); ctx.stroke(); }
  }
  ctx.restore();
  // Fur fringe around the face.
  if (style !== 'scales' && style !== 'cyber' && style !== 'skin') {
    ctx.strokeStyle = rgba(c, 0.55 * propAlpha(fx)); ctx.lineWidth = 0.012; ctx.lineCap = 'round';
    const o = ovalAt(p, 1.02);
    o.forEach((q, i) => {
      if (q.y > p.mouth.y + 0.05 && Math.abs(q.x) < 0.25) return;
      const d = Math.hypot(q.x, q.y - 0.1) || 1;
      const len = 0.05 + hash(i) * 0.05 + Math.sin(fx.t * 2 + i) * 0.006;
      ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + (q.x / d) * len + 0.01, q.y + ((q.y - 0.1) / d) * len); ctx.stroke();
    });
  }
};

const mane: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#c8841f', c2 = l.c2 ?? '#6b3a0c';
  ctx.globalAlpha = propAlpha(fx);
  const o = ovalAt(p, 1.05);
  for (let ring = 0; ring < 2; ring++) {
    o.forEach((q, i) => {
      const d = Math.hypot(q.x, q.y - 0.1) || 1, nx = q.x / d, ny = (q.y - 0.1) / d;
      const len = (0.32 + hash(i * 2.3 + ring) * 0.16) * (ring ? 0.75 : 1) * (l.n ?? 1);
      const sway = Math.sin(fx.t * 1.6 + i * 0.6) * 0.03;
      const g = ctx.createLinearGradient(q.x, q.y, q.x + nx * len, q.y + ny * len);
      g.addColorStop(0, ring ? c : c2); g.addColorStop(1, rgba(ring ? c : c2, 0.1));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(q.x - ny * 0.07, q.y + nx * 0.07);
      ctx.quadraticCurveTo(q.x + nx * len * 0.6 - ny * 0.05, q.y + ny * len * 0.6 + nx * 0.05, q.x + nx * len + sway, q.y + ny * len + sway);
      ctx.quadraticCurveTo(q.x + nx * len * 0.6 + ny * 0.05, q.y + ny * len * 0.6 - nx * 0.05, q.x + ny * 0.07, q.y - nx * 0.07);
      ctx.fill();
    });
  }
  if (l.c3) {
    ctx.globalCompositeOperation = 'lighter';
    glow(fx, l.c3, 0.15);
    ctx.strokeStyle = rgba(l.c3, 0.5); ctx.lineWidth = 0.01;
    smoothPath(ctx, ovalAt(p, 1.42 + Math.sin(fx.t * 2) * 0.03)); ctx.stroke();
  }
};

const teeth: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  ctx.globalAlpha = propAlpha(fx);
  ctx.fillStyle = l.c ?? '#f8f8f2';
  const top = p.lipTop.y, w = p.mouthW;
  if (l.s === 'buck') {
    ctx.strokeStyle = rgba('#c9c2b0', 0.9); ctx.lineWidth = 0.004;
    [-1, 1].forEach(side => { ctx.beginPath(); ctx.rect(p.mouth.x + (side < 0 ? -0.045 : 0.002), top - 0.005, 0.043, 0.07 + p.jaw * 0.03); ctx.fill(); ctx.stroke(); });
  } else if (l.s === 'tongue') {
    if (p.jaw < 0.18) return;
    const len = 0.08 + p.jaw * 0.22 + Math.sin(fx.t * 9) * 0.01;
    ctx.fillStyle = '#ff6f8a';
    ctx.beginPath(); ctx.moveTo(p.mouth.x - 0.07, p.lipBottom.y - 0.03); ctx.lineTo(p.mouth.x - 0.07, p.lipBottom.y + len - 0.07);
    ctx.quadraticCurveTo(p.mouth.x - 0.07, p.lipBottom.y + len, p.mouth.x, p.lipBottom.y + len); ctx.quadraticCurveTo(p.mouth.x + 0.07, p.lipBottom.y + len, p.mouth.x + 0.07, p.lipBottom.y + len - 0.07);
    ctx.lineTo(p.mouth.x + 0.07, p.lipBottom.y - 0.03); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba('#c23a5a', 0.7); ctx.lineWidth = 0.006; ctx.beginPath(); ctx.moveTo(p.mouth.x, p.lipBottom.y); ctx.lineTo(p.mouth.x, p.lipBottom.y + len * 0.7); ctx.stroke();
  } else if ((l.s ?? 'fangs') === 'fangs') {
    const len = 0.06 + p.jaw * 0.05;
    [-1, 1].forEach(side => {
      const x = p.mouth.x + side * w * 0.22;
      ctx.beginPath(); ctx.moveTo(x - 0.018, top - 0.005); ctx.lineTo(x + 0.018, top - 0.005); ctx.lineTo(x + side * 0.004, top + len); ctx.closePath(); ctx.fill();
    });
  } else if (p.jaw > 0.3) {
    const bot = p.lipBottom.y, n = 7;
    for (let i = 0; i < n; i++) {
      const x = p.mouth.x - w * 0.4 + (i / (n - 1)) * w * 0.8;
      ctx.beginPath(); ctx.moveTo(x - 0.02, top); ctx.lineTo(x + 0.02, top); ctx.lineTo(x, top + 0.04 + p.jaw * 0.03); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 0.02, bot); ctx.lineTo(x + 0.02, bot); ctx.lineTo(x, bot - 0.035 - p.jaw * 0.02); ctx.closePath(); ctx.fill();
    }
  }
};

const mask: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'skull', c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#111827';
  const A = propAlpha(fx);
  if (style === 'skull' || style === 'skeleton') {
    const base = style === 'skull' ? 0.92 : 0.62;
    ctx.save();
    smoothPath(ctx, ovalAt(p, 1.0)); ctx.clip();
    const g = ctx.createRadialGradient(0, -0.05, 0.1, 0, 0.15, 0.8);
    g.addColorStop(0, rgba('#f4f1ea', base * A)); g.addColorStop(1, rgba('#b9b4a8', base * A));
    ctx.fillStyle = g; ctx.fillRect(-1, -1.2, 2, 2.6);
    // Cheek hollows.
    ctx.fillStyle = rgba('#2b2b33', 0.4 * A);
    [-1, 1].forEach(s => { ellipse(ctx, s * 0.3, 0.38, 0.1, 0.16, s * 0.3); ctx.fill(); });
    ctx.restore();
    // Eye sockets.
    ctx.fillStyle = rgba('#07070a', 0.92 * A);
    [p.eyeL, p.eyeR].forEach((e, i) => { ellipse(ctx, e.x, e.y + 0.01, 0.12, 0.11 + 0.01 * Math.sin(fx.t + i)); ctx.fill(); });
    if (l.c) {
      ctx.globalCompositeOperation = 'lighter'; glow(fx, c, 0.08);
      ctx.fillStyle = rgba(c, 0.9);
      [[p.eyeL, p.blinkL], [p.eyeR, p.blinkR]].forEach(([e, b]) => { const ee = e as Pt; ellipse(ctx, ee.x, ee.y, 0.03, 0.03 * Math.max(0.15, 1 - (b as number))); ctx.fill(); });
      ctx.globalCompositeOperation = 'source-over'; noGlow(fx);
    }
    // Nasal cavity.
    ctx.fillStyle = rgba('#07070a', 0.88 * A);
    ctx.beginPath(); ctx.moveTo(p.nose.x, p.nose.y - 0.08); ctx.quadraticCurveTo(p.nose.x - 0.07, p.nose.y + 0.02, p.nose.x - 0.025, p.nose.y + 0.04); ctx.lineTo(p.nose.x, p.nose.y + 0.02); ctx.lineTo(p.nose.x + 0.025, p.nose.y + 0.04); ctx.quadraticCurveTo(p.nose.x + 0.07, p.nose.y + 0.02, p.nose.x, p.nose.y - 0.08); ctx.fill();
    // Teeth that split with the jaw.
    const n = 8, w = p.mouthW * 1.05, x0 = p.mouth.x - w / 2;
    ctx.strokeStyle = rgba('#1a1a1f', 0.9 * A); ctx.lineWidth = 0.007;
    ctx.fillStyle = rgba('#efece3', 0.95 * A);
    for (let row = 0; row < 2; row++) {
      const y = row ? p.lipBottom.y : p.lipTop.y - 0.06;
      ctx.fillRect(x0, y, w, 0.06);
      for (let i = 0; i <= n; i++) { ctx.beginPath(); ctx.moveTo(x0 + (i / n) * w, y); ctx.lineTo(x0 + (i / n) * w, y + 0.06); ctx.stroke(); }
      ctx.strokeRect(x0, y, w, 0.06);
    }
    if (p.jaw > 0.05) { ctx.fillStyle = rgba('#050507', 0.9 * A); ctx.fillRect(x0, p.lipTop.y, w, Math.max(0, p.lipBottom.y - p.lipTop.y)); }
  } else if (style === 'phantom') {
    ctx.save();
    ctx.beginPath();
    const o = ovalAt(p, 1.02).filter(q => q.x >= -0.01);
    ctx.moveTo(0, p.forehead.y - 0.02);
    o.forEach(q => ctx.lineTo(q.x, q.y));
    ctx.lineTo(0.02, p.mouth.y - 0.04);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -0.5, 0.5, 0.6);
    g.addColorStop(0, rgba('#ffffff', 0.95 * A)); g.addColorStop(1, rgba('#cfd8e6', 0.95 * A));
    ctx.fillStyle = g; glow(fx, c, 0.12); ctx.fill(); noGlow(fx);
    ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 0.01; ctx.stroke();
    ctx.globalCompositeOperation = 'destination-out';
    ellipse(ctx, p.eyeR.x, p.eyeR.y, 0.09, 0.055 * Math.max(0.2, 1 - p.blinkR)); ctx.fill();
    ctx.restore();
  } else if (style === 'hood') {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-0.95, 1.2);
    ctx.bezierCurveTo(-0.95, 0.2, -0.75, p.forehead.y - 0.55, 0, p.forehead.y - 0.6);
    ctx.bezierCurveTo(0.75, p.forehead.y - 0.55, 0.95, 0.2, 0.95, 1.2);
    ctx.closePath();
    smoothPath(ctx, ovalAt(p, 1.1));
    const g = ctx.createRadialGradient(0, 0, 0.4, 0, 0.1, 1.2);
    g.addColorStop(0, rgba(c2, 0.98 * A)); g.addColorStop(1, rgba('#000000', 0.98 * A));
    ctx.fillStyle = g;
    ctx.fill('evenodd');
    ctx.strokeStyle = rgba(c, 0.55); ctx.lineWidth = 0.01; glow(fx, c, 0.12);
    ctx.stroke();
    ctx.restore();
    // Shadow inside the hood.
    ctx.save();
    smoothPath(ctx, ovalAt(p, 1.12)); ctx.clip();
    const s = ctx.createRadialGradient(0, 0.25, 0.2, 0, 0.1, 0.65);
    s.addColorStop(0, rgba('#000000', 0.35 * fx.k)); s.addColorStop(1, rgba('#000000', 0.85 * fx.k + 0.1));
    ctx.fillStyle = s; ctx.fillRect(-1, -1, 2, 2.4);
    ctx.restore();
  } else if (style === 'pumpkin') {
    const cy = 0.1, rx = 0.72, ry = 0.8;
    ctx.save();
    for (let i = -2; i <= 2; i++) {
      const g = ctx.createRadialGradient(i * 0.2, cy - 0.2, 0.05, i * 0.2, cy, 0.8);
      g.addColorStop(0, rgba('#ffb347', A)); g.addColorStop(1, rgba('#c4520a', A));
      ctx.fillStyle = g;
      ellipse(ctx, i * 0.27, cy, rx * (1 - Math.abs(i) * 0.25) * 0.55, ry);
      ctx.fill();
      ctx.strokeStyle = rgba('#8a3604', 0.6 * A); ctx.lineWidth = 0.008; ctx.stroke();
    }
    ctx.fillStyle = rgba('#3d6b1f', A);
    ctx.beginPath(); ctx.moveTo(-0.05, cy - ry + 0.04); ctx.quadraticCurveTo(0, cy - ry - 0.16, 0.1, cy - ry - 0.2); ctx.lineTo(0.06, cy - ry + 0.04); ctx.closePath(); ctx.fill();
    const flick = 0.75 + 0.25 * noise(fx.t * 8);
    const inner = rgba('#ffd84a', flick);
    ctx.fillStyle = inner; glow(fx, '#ffb000', 0.12 * flick);
    [[p.eyeL, -1], [p.eyeR, 1]].forEach(([e]) => { const ee = e as Pt; ctx.beginPath(); ctx.moveTo(ee.x - 0.1, ee.y + 0.06); ctx.lineTo(ee.x, ee.y - 0.1 + (1 - Math.max(0.2, 1 - p.blinkL)) * 0.1); ctx.lineTo(ee.x + 0.1, ee.y + 0.06); ctx.closePath(); ctx.fill(); });
    ctx.beginPath(); ctx.moveTo(p.nose.x - 0.05, p.nose.y + 0.04); ctx.lineTo(p.nose.x, p.nose.y - 0.05); ctx.lineTo(p.nose.x + 0.05, p.nose.y + 0.04); ctx.closePath(); ctx.fill();
    const mw = 0.42, my = p.mouth.y - 0.02, mh = 0.08 + p.jaw * 0.18;
    ctx.beginPath(); ctx.moveTo(-mw / 2, my);
    for (let i = 0; i <= 6; i++) ctx.lineTo(-mw / 2 + (i / 6) * mw, my + (i % 2 ? 0.04 : -0.02));
    ctx.quadraticCurveTo(0, my + mh + 0.12, -mw / 2, my); ctx.closePath(); ctx.fill();
    ctx.restore();
  } else if (style === 'visor') {
    const y = (p.eyeL.y + p.eyeR.y) / 2;
    glow(fx, c, 0.1);
    const g = ctx.createLinearGradient(-0.55, y, 0.55, y);
    g.addColorStop(0, rgba(c2, 0.92 * A)); g.addColorStop(0.5, rgba(c, 0.55 * A)); g.addColorStop(1, rgba(c2, 0.92 * A));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-0.56, y - 0.09); ctx.lineTo(0.56, y - 0.09); ctx.lineTo(0.5, y + 0.1); ctx.lineTo(-0.5, y + 0.1); ctx.closePath(); ctx.fill();
    noGlow(fx);
    const sx = Math.sin(fx.t * 2.2) * 0.45;
    ctx.fillStyle = rgba('#ffffff', 0.8); ctx.fillRect(sx - 0.03, y - 0.085, 0.06, 0.18);
    ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 0.008; ctx.strokeRect(-0.53, y - 0.09, 1.06, 0.19);
  } else if (style === 'domino') {
    const y = (p.eyeL.y + p.eyeR.y) / 2;
    ctx.fillStyle = rgba(c2, 0.92 * A); glow(fx, c, 0.08);
    ctx.beginPath(); ctx.moveTo(-0.46, y - 0.02); ctx.quadraticCurveTo(-0.3, y - 0.17, 0, y - 0.06); ctx.quadraticCurveTo(0.3, y - 0.17, 0.46, y - 0.02);
    ctx.quadraticCurveTo(0.35, y + 0.14, 0.05, y + 0.06); ctx.lineTo(-0.05, y + 0.06); ctx.quadraticCurveTo(-0.35, y + 0.14, -0.46, y - 0.02); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba(c, 0.95); ctx.lineWidth = 0.01; ctx.stroke(); noGlow(fx);
    ctx.save(); ctx.globalCompositeOperation = 'destination-out';
    [p.eyeL, p.eyeR].forEach(e => { ellipse(ctx, e.x, e.y, 0.075, 0.045); ctx.fill(); });
    ctx.restore();
  } else {
    // Skin looks: tint + details clipped to the face.
    const tint: Record<string, string> = { zombie: '#7fa36b', ghost: '#e9f1ff', vampire: '#f3eef2', witch: '#4caf50', demon: '#d1202f', snowman: '#ffffff', frost: '#cdefff', makeup: '#f4f4f4', royal: '#ffffff' };
    ctx.save();
    smoothPath(ctx, ovalAt(p, 1.0)); ctx.clip();
    ctx.globalCompositeOperation = style === 'ghost' || style === 'snowman' || style === 'vampire' ? 'screen' : 'color';
    ctx.fillStyle = rgba(tint[style] ?? c, (style === 'ghost' ? 0.55 : style === 'snowman' ? 0.5 : 0.45) * (0.5 + 0.5 * fx.k));
    ctx.fillRect(-1, -1.2, 2, 2.6);
    ctx.globalCompositeOperation = 'source-over';
    if (style === 'zombie' || style === 'vampire' || style === 'ghost' || style === 'demon' || style === 'makeup') {
      ctx.fillStyle = rgba(style === 'demon' ? '#2a0006' : '#1b1220', (style === 'ghost' ? 0.75 : 0.4) * A);
      [p.eyeL, p.eyeR].forEach(e => { ellipse(ctx, e.x, e.y + 0.02, style === 'ghost' ? 0.1 : 0.11, style === 'ghost' ? 0.13 : 0.085); ctx.fill(); });
    }
    if (style === 'zombie') {
      ctx.strokeStyle = rgba('#2b1a12', 0.8 * A); ctx.lineWidth = 0.008;
      ctx.beginPath(); ctx.moveTo(-0.35, -0.3); ctx.lineTo(-0.1, -0.22); for (let i = 0; i < 5; i++) { const x = -0.33 + i * 0.05; ctx.moveTo(x, -0.31 + i * 0.016); ctx.lineTo(x + 0.01, -0.25 + i * 0.016); }
      ctx.moveTo(0.18, 0.3); ctx.lineTo(0.34, 0.42); ctx.stroke();
      ctx.fillStyle = rgba('#6b2a3a', 0.35 * A); ellipse(ctx, 0.28, 0.25, 0.08, 0.05); ctx.fill();
    }
    if (style === 'ghost') {
      ctx.fillStyle = rgba('#0a0a12', 0.8 * A);
      ellipse(ctx, p.mouth.x, p.mouth.y + 0.02, p.mouthW * 0.32, 0.05 + p.jaw * 0.16); ctx.fill();
    }
    if (style === 'vampire' || style === 'makeup' || style === 'witch') {
      ctx.fillStyle = rgba(style === 'witch' ? '#20102e' : '#8b0016', 0.65 * A);
      ellipse(ctx, p.mouth.x, p.mouth.y, p.mouthW * 0.5, 0.035 + p.jaw * 0.06); ctx.fill();
    }
    if (style === 'makeup') {
      ctx.strokeStyle = rgba('#0b0b10', 0.85 * A); ctx.lineWidth = 0.006;
      const cx0 = 0.38, cy0 = -0.38;
      for (let i = 0; i < 6; i++) { const a = Math.PI * 0.5 + (i / 5) * Math.PI * 0.55; ctx.beginPath(); ctx.moveTo(cx0, cy0); ctx.lineTo(cx0 + Math.cos(a) * 0.45, cy0 + Math.sin(a) * 0.45); ctx.stroke(); }
      for (let r = 1; r <= 3; r++) { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = Math.PI * 0.5 + (i / 5) * Math.PI * 0.55; const x = cx0 + Math.cos(a) * r * 0.13, y = cy0 + Math.sin(a) * r * 0.13; if (i) ctx.quadraticCurveTo((x + cx0) / 2 + 0.01, (y + cy0) / 2, x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
      [p.eyeL, p.eyeR].forEach((e, i) => { ctx.beginPath(); ctx.moveTo(e.x + (i ? 0.08 : -0.08), e.y); ctx.lineTo(e.x + (i ? 0.16 : -0.16), e.y - 0.06); ctx.lineWidth = 0.012; ctx.stroke(); });
    }
    if (style === 'demon') {
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = rgba(c, 0.85); ctx.lineWidth = 0.01; glow(fx, c, 0.06);
      [[-0.32, -0.42, -0.2, -0.25, -0.26, -0.1], [0.3, 0.2, 0.36, 0.4, 0.26, 0.55], [0.05, -0.5, 0.12, -0.35, 0.06, -0.22]].forEach(([a, b, cc, d, e, f]) => { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(cc, d); ctx.lineTo(e, f); ctx.stroke(); });
    }
    if (style === 'snowman') {
      ctx.fillStyle = rgba('#111111', 0.9 * A);
      for (let i = 0; i < 5; i++) { const a = Math.PI * 0.2 + (i / 4) * Math.PI * 0.6; ellipse(ctx, p.mouth.x + Math.cos(a) * 0.16, p.mouth.y - 0.08 + Math.sin(a) * 0.1, 0.018, 0.018); ctx.fill(); }
      ctx.fillStyle = rgba('#ff8fa3', 0.45 * A); [p.cheekL, p.cheekR].forEach(q => { ellipse(ctx, q.x, q.y, 0.07, 0.05); ctx.fill(); });
    }
    ctx.restore();
  }
};

const crown: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'royal', c = l.c ?? '#ffd34d', c2 = l.c2 ?? '#00A6FF', c3 = l.c3 ?? '#39FF88';
  const y = p.forehead.y - 0.16, w = 0.78 * (l.n ?? 1);
  ctx.globalAlpha = propAlpha(fx);
  ctx.save();
  ctx.translate(0, y);
  ctx.translate(0, Math.sin(fx.t * 2) * 0.008);
  if (style === 'royal' || style === 'king' || style === 'queen' || style === 'birthday' || style === 'shadow') {
    const pts = style === 'queen' ? 7 : 5;
    const h = style === 'queen' ? 0.24 : 0.3;
    const g = ctx.createLinearGradient(0, -h, 0, 0.06);
    g.addColorStop(0, style === 'shadow' ? '#1b2440' : '#fff2b0'); g.addColorStop(0.5, c); g.addColorStop(1, style === 'shadow' ? '#05070f' : '#a8740c');
    ctx.fillStyle = g; glow(fx, c2, 0.1);
    ctx.beginPath(); ctx.moveTo(-w / 2, 0.05);
    for (let i = 0; i <= pts * 2; i++) {
      const x = -w / 2 + (i / (pts * 2)) * w;
      ctx.lineTo(x, i % 2 ? -h * 0.45 : -h * (i === pts ? 1.15 : 1));
    }
    ctx.lineTo(w / 2, 0.05); ctx.closePath(); ctx.fill(); noGlow(fx);
    ctx.strokeStyle = rgba(c2, 0.8); ctx.lineWidth = 0.008; ctx.stroke();
    ctx.fillStyle = style === 'shadow' ? '#0a0f1e' : '#7a520a'; ctx.fillRect(-w / 2, -0.01, w, 0.06);
    for (let i = 0; i <= pts; i++) {
      const x = -w / 2 + (i / pts) * w, tw = 0.5 + 0.5 * Math.sin(fx.t * 5 + i * 1.3);
      ctx.fillStyle = i % 2 ? c2 : c3; glow(fx, i % 2 ? c2 : c3, 0.05 * tw);
      ctx.beginPath(); ctx.arc(x, -h * (i === pts / 2 ? 1.15 : 1) * (pts === 7 ? 1 : 1) - 0.005, 0.025, 0, TAU); if (i % 1 === 0 && Math.abs(x) < w / 2 + 0.01) ctx.fill();
      ellipse(ctx, x, 0.02, 0.022, 0.018); ctx.fill();
    }
    if (style === 'birthday') { noGlow(fx); ctx.fillStyle = '#ffffff'; ctx.font = 'bold 0.065px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('B-DAY', 0, -0.06); }
  } else if (style === 'tiara') {
    ctx.strokeStyle = c; ctx.lineWidth = 0.016; glow(fx, c2, 0.08);
    ctx.beginPath(); ctx.arc(0, 0.25, 0.34, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * 1.2 + (i / 6) * Math.PI * 0.6, x = Math.cos(a) * 0.34, yy = 0.25 + Math.sin(a) * 0.34;
      const s = i === 3 ? 0.07 : 0.04;
      ctx.fillStyle = i === 3 ? c2 : '#ffffff'; starPath(ctx, x * 1.05, yy - s * 0.9, s, 4, 0.4); ctx.fill();
    }
  } else if (style === 'flower' || style === 'leaf' || style === 'tropical') {
    const cols = [c, c2, c3];
    for (let i = 0; i < 9; i++) {
      const f = i / 8, a = Math.PI * (1.08 + f * 0.84), x = Math.cos(a) * 0.48, yy = 0.32 + Math.sin(a) * 0.4;
      if (style === 'leaf') {
        ctx.fillStyle = cols[i % 3]; leafPath(ctx, x, yy, 0.08, a + Math.sin(fx.t + i) * 0.1); ctx.fill();
        ctx.strokeStyle = rgba('#5a2a00', 0.5); ctx.lineWidth = 0.005; ctx.stroke();
      } else {
        const r = style === 'tropical' ? 0.07 : 0.05;
        ctx.fillStyle = cols[i % 3];
        for (let k = 0; k < 5; k++) { const pa = (k / 5) * TAU + fx.t * 0.3; ellipse(ctx, x + Math.cos(pa) * r * 0.7, yy + Math.sin(pa) * r * 0.7, r * 0.55, r * 0.55); ctx.fill(); }
        ctx.fillStyle = '#fff3a8'; ellipse(ctx, x, yy, r * 0.35, r * 0.35); ctx.fill();
        if (i % 2) { ctx.fillStyle = '#3fae5a'; leafPath(ctx, x + 0.06, yy + 0.03, 0.035, a); ctx.fill(); }
      }
    }
  } else if (style === 'ice' || style === 'crystal') {
    glow(fx, c2, 0.12);
    for (let i = 0; i < 7; i++) {
      const x = -w / 2 + (i / 6) * w, h = (0.14 + (1 - Math.abs(i - 3) / 3) * 0.2) * (0.95 + 0.05 * Math.sin(fx.t * 3 + i));
      const g = ctx.createLinearGradient(x, 0, x, -h);
      g.addColorStop(0, rgba(c, 0.9)); g.addColorStop(1, rgba('#ffffff', 0.95));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(x - 0.04, 0.03); ctx.lineTo(x, -h); ctx.lineTo(x + 0.04, 0.03); ctx.closePath(); ctx.fill();
    }
  } else if (style === 'laurel') {
    ctx.fillStyle = c; glow(fx, c2, 0.06);
    [-1, 1].forEach(side => { for (let i = 0; i < 7; i++) { const a = Math.PI * 1.5 + side * (0.25 + i * 0.16); const x = Math.cos(a) * 0.4, yy = 0.32 + Math.sin(a) * 0.4; leafPath(ctx, x, yy, 0.045, a + side * 0.6); ctx.fill(); } });
  } else if (style === 'party') {
    ctx.translate(0.12, 0); ctx.rotate(0.25);
    const g = ctx.createLinearGradient(-0.15, 0, 0.15, 0);
    g.addColorStop(0, c); g.addColorStop(1, c2);
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-0.16, 0.04); ctx.lineTo(0, -0.45); ctx.lineTo(0.16, 0.04); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c3; for (let i = 0; i < 4; i++) { ellipse(ctx, -0.05 + (i % 2) * 0.08, -0.08 - i * 0.08, 0.02, 0.02); ctx.fill(); }
    ctx.fillStyle = '#ffffff'; ellipse(ctx, 0, -0.46, 0.045, 0.045); ctx.fill();
  }
  ctx.restore();
};

const hat: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'santa', c = l.c ?? '#d6202f', c2 = l.c2 ?? '#ffffff';
  const y = p.forehead.y - 0.1;
  ctx.globalAlpha = propAlpha(fx);
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(1.2, 1.2);
  if (style === 'santa' || style === 'elf' || style === 'beanie') {
    const flop = Math.sin(fx.t * 1.5) * 0.03;
    const g = ctx.createLinearGradient(-0.4, 0, 0.4, -0.3);
    g.addColorStop(0, c); g.addColorStop(1, rgba(c, 0.85));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-0.5, 0);
    if (style === 'beanie') { ctx.bezierCurveTo(-0.5, -0.45, 0.5, -0.45, 0.5, 0); }
    else if (style === 'elf') { ctx.quadraticCurveTo(-0.2, -0.45, 0.1 + flop, -0.75); ctx.quadraticCurveTo(0.2, -0.3, 0.5, 0); }
    else { ctx.quadraticCurveTo(-0.3, -0.55, 0.15, -0.5); ctx.quadraticCurveTo(0.5 + flop, -0.45, 0.6 + flop, -0.1); ctx.quadraticCurveTo(0.45, -0.25, 0.5, 0); }
    ctx.closePath(); ctx.fill();
    if (style === 'beanie') { ctx.strokeStyle = rgba(c2, 0.4); ctx.lineWidth = 0.01; for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * 0.1, 0); ctx.lineTo(i * 0.08, -0.3); ctx.stroke(); } }
    ctx.fillStyle = c2;
    for (let i = 0; i < 11; i++) { ellipse(ctx, -0.5 + i * 0.1, 0.01 + Math.sin(i * 2.1) * 0.01, 0.07, 0.065); ctx.fill(); }
    const tip = style === 'santa' ? { x: 0.62 + flop, y: -0.08 } : style === 'elf' ? { x: 0.1 + flop, y: -0.78 } : { x: 0, y: -0.38 };
    if (style === 'elf') { ctx.fillStyle = '#ffd34d'; glow(fx, '#ffd34d', 0.04); }
    ellipse(ctx, tip.x, tip.y, 0.08, 0.08); ctx.fill();
  } else if (style === 'witch') {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.75, 0.13, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.36, -0.02); ctx.quadraticCurveTo(-0.05, -0.4, 0.15, -0.85); ctx.quadraticCurveTo(0.12, -0.4, 0.36, -0.02); ctx.closePath(); ctx.fill();
    ctx.fillStyle = c2; glow(fx, c2, 0.05); ctx.fillRect(-0.35, -0.12, 0.7, 0.07);
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(-0.05, -0.13, 0.1, 0.09);
  } else if (style === 'top' || style === 'leprechaun') {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.ellipse(0, 0, 0.52, 0.09, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-0.3, -0.02); ctx.lineTo(-0.27, -0.5); ctx.lineTo(0.27, -0.5); ctx.lineTo(0.3, -0.02); ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgba('#ffffff', 0.12); ctx.fillRect(-0.24, -0.48, 0.07, 0.45);
    ctx.fillStyle = style === 'leprechaun' ? '#151515' : c2; ctx.fillRect(-0.3, -0.16, 0.6, 0.09);
    if (style === 'leprechaun') { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 0.018; ctx.strokeRect(-0.07, -0.17, 0.14, 0.11); ctx.fillStyle = '#39c45a'; cloverPath(ctx, 0.2, -0.32, 0.08); ctx.fill(); }
    if (l.text) { ctx.fillStyle = c2; ctx.font = 'bold 0.09px system-ui, sans-serif'; ctx.textAlign = 'center'; glow(fx, c2, 0.06); ctx.fillText(l.text, 0, -0.27); }
  } else if (style === 'straw') {
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.ellipse(0, -0.02, 0.85, 0.16, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, -0.12, 0.36, 0.2, 0, Math.PI, TAU); ctx.fill();
    ctx.fillStyle = c2; ctx.fillRect(-0.36, -0.12, 0.72, 0.06);
    ctx.strokeStyle = rgba('#8a6a2a', 0.4); ctx.lineWidth = 0.005;
    for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.ellipse(0, -0.02, 0.85 * i / 5 + 0.1, 0.16 * i / 5 + 0.02, 0, 0, TAU); ctx.stroke(); }
  } else if (style === 'bunny-band') {
    ctx.strokeStyle = c; ctx.lineWidth = 0.03; ctx.beginPath(); ctx.arc(0, 0.32, 0.42, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  }
  ctx.restore();
};

const antlers: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#7a4a22';
  ctx.globalAlpha = propAlpha(fx);
  ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const bulbs: Pt[] = [];
  [-1, 1].forEach(side => {
    const bx = side * 0.22, by = p.forehead.y + 0.02;
    const segs: [number, number, number, number, number][] = [
      [0, 0, 0.12, -0.32, 0.05], [0.12, -0.32, 0.18, -0.6, 0.04], [0.05, -0.14, -0.06, -0.3, 0.03],
      [0.14, -0.4, 0.32, -0.48, 0.03], [0.16, -0.5, 0.06, -0.68, 0.025], [0.18, -0.6, 0.3, -0.72, 0.025],
    ];
    segs.forEach(([x1, y1, x2, y2, w]) => {
      ctx.lineWidth = w * (l.n ?? 1);
      ctx.beginPath(); ctx.moveTo(bx + side * x1, by + y1); ctx.lineTo(bx + side * x2, by + y2); ctx.stroke();
      bulbs.push({ x: bx + side * x2, y: by + y2 });
    });
  });
  if (l.s === 'lights') {
    const cols = ['#ff3b4f', '#39FF88', '#ffd34d', '#00A6FF'];
    bulbs.forEach((b, i) => {
      const on = Math.sin(fx.t * 4 + i * 1.7) > -0.3;
      ctx.fillStyle = on ? cols[i % 4] : rgba(cols[i % 4], 0.35);
      if (on) glow(fx, cols[i % 4], 0.06); else noGlow(fx);
      ellipse(ctx, b.x, b.y, 0.025, 0.03); ctx.fill();
    });
  }
};

const beard: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'santa', c = l.c ?? '#ffffff', c2 = l.c2 ?? '#d9e2ee';
  const drop = p.jaw * 0.14;
  ctx.globalAlpha = propAlpha(fx);
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < 9; i++) {
    const f = i / 8, a = Math.PI * (0.05 + f * 0.9);
    blobs.push([Math.cos(a) * 0.42, 0.42 + Math.sin(a) * (style === 'santa' ? 0.55 : 0.4) + drop * Math.sin(a), 0.12]);
  }
  for (let i = 0; i < 6; i++) blobs.push([-0.3 + i * 0.12, 0.62 + drop + (i % 2) * 0.05, 0.13]);
  blobs.forEach(([x, y, r], i) => {
    const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, c2);
    ctx.fillStyle = g; ellipse(ctx, x, y, r, r * (1 + hash(i) * 0.2)); ctx.fill();
  });
  // Mustache.
  ctx.fillStyle = c;
  [-1, 1].forEach(s => { ellipse(ctx, p.mouth.x + s * 0.1, p.lipTop.y - 0.03, 0.12, 0.05, s * 0.25); ctx.fill(); });
  // Keep the mouth visible.
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  ellipse(ctx, p.mouth.x, p.mouth.y + 0.01, p.mouthW * 0.38, 0.02 + p.jaw * 0.08); ctx.fill(); ctx.restore();
  if (style === 'frost') {
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = rgba('#bfefff', 0.9); ctx.lineWidth = 0.006; glow(fx, '#54D6FF', 0.06);
    for (let i = 0; i < 8; i++) { const x = -0.38 + i * 0.11, y = 0.6 + hash(i) * 0.3 + drop; snowflakePath(ctx, x, y, 0.035 * (0.7 + 0.3 * Math.sin(fx.t * 3 + i))); ctx.stroke(); }
  }
};

const glasses: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'shades', c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#ff3bd4';
  const y = (p.eyeL.y + p.eyeR.y) / 2, r = 0.13;
  ctx.globalAlpha = propAlpha(fx);
  glow(fx, c, 0.08);
  if (style === 'heart' || style === 'star') {
    [p.eyeL, p.eyeR].forEach(e => {
      ctx.fillStyle = rgba(c2, 0.55); ctx.strokeStyle = c; ctx.lineWidth = 0.02;
      if (style === 'heart') heartPath(ctx, e.x, e.y + 0.05, 0.25); else starPath(ctx, e.x, e.y, 0.16);
      ctx.fill(); ctx.stroke();
    });
    ctx.strokeStyle = c; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(p.eyeL.x + 0.11, y - 0.02); ctx.quadraticCurveTo(0, y - 0.06, p.eyeR.x - 0.11, y - 0.02); ctx.stroke();
  } else if (style === 'year') {
    const text = l.text ?? String(new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear());
    ctx.fillStyle = c; ctx.font = `900 0.34px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = c2; ctx.lineWidth = 0.012;
    ctx.fillText(text, 0, y + 0.01); ctx.strokeText(text, 0, y + 0.01);
    noGlow(fx);
    ctx.fillStyle = rgba('#0b1222', 0.6);
    [p.eyeL, p.eyeR].forEach(e => { ellipse(ctx, e.x, e.y, 0.06, 0.07); ctx.fill(); });
  } else {
    const lens = style === 'party' ? c2 : style === 'flag' ? '#ffffff' : '#05070c';
    [p.eyeL, p.eyeR].forEach((e, i) => {
      ctx.fillStyle = rgba(lens, style === 'shades' || style === 'neon' ? 0.86 : 0.55);
      ctx.strokeStyle = style === 'flag' ? (i ? '#1f4fd8' : '#d6202f') : c; ctx.lineWidth = 0.022;
      ctx.beginPath(); ctx.roundRect(e.x - r * 1.05, e.y - r * 0.75, r * 2.1, r * 1.5, r * 0.5); ctx.fill(); ctx.stroke();
      if (style === 'flag') { ctx.fillStyle = i ? '#1f4fd8' : '#d6202f'; for (let s = 0; s < 3; s++) { starPath(ctx, e.x - 0.06 + s * 0.06, e.y, 0.03); ctx.fill(); } }
      ctx.fillStyle = rgba('#ffffff', 0.35); ctx.beginPath(); ctx.moveTo(e.x - r * 0.8, e.y - r * 0.5); ctx.lineTo(e.x - r * 0.3, e.y - r * 0.5); ctx.lineTo(e.x - r * 0.7, e.y + r * 0.2); ctx.closePath(); ctx.fill();
    });
    ctx.strokeStyle = c; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(p.eyeL.x + r, y - 0.02); ctx.quadraticCurveTo(0, y - 0.07, p.eyeR.x - r, y - 0.02); ctx.stroke();
    if (style === 'party') { ctx.fillStyle = '#ffd34d'; [[-0.5, -0.15], [0.5, -0.15], [-0.45, -0.3], [0.45, -0.3]].forEach(([x, yy], i) => { starPath(ctx, x, y + yy, 0.05 * (1 + Math.sin(fx.t * 5 + i) * 0.2)); ctx.fill(); }); }
  }
};

const wings: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'angel', c = l.c ?? '#E8FBFF', c2 = l.c2 ?? '#00A6FF';
  const flap = Math.sin(fx.t * (style === 'bat' ? 4 : 2)) * 0.12;
  ctx.globalAlpha = propAlpha(fx) * 0.92;
  [-1, 1].forEach(side => {
    ctx.save();
    ctx.translate(side * 0.45, 0.55);
    ctx.scale(side * (l.n ?? 1), l.n ?? 1);
    ctx.rotate(-0.25 - flap);
    if (style === 'angel' || style === 'phoenix' || style === 'raven' || style === 'electric') {
      const cols = style === 'phoenix' ? ['#ff3b1f', '#ff8a1f', '#ffd34d'] : style === 'raven' ? ['#05070c', '#141a2a', '#1f2a44'] : [c, rgba(c, 0.85), '#ffffff'];
      if (style === 'phoenix' || style === 'electric') ctx.globalCompositeOperation = 'lighter';
      glow(fx, c2, 0.1);
      for (let row = 0; row < 3; row++) {
        const n = 7 - row;
        for (let i = 0; i < n; i++) {
          const f = i / (n - 1), a = -Math.PI * 0.55 - f * 0.9;
          const len = (0.7 - row * 0.17) * (1 - f * 0.35) + (style === 'phoenix' ? noise(fx.t * 4 + i) * 0.05 : 0);
          ctx.fillStyle = style === 'electric' ? rgba(c2, 0.25 + row * 0.15) : cols[row];
          ctx.save(); ctx.rotate(a + Math.PI / 2);
          ellipse(ctx, 0.12 + row * 0.02, -len / 2 - 0.05, 0.065 - row * 0.008, len / 2); ctx.fill();
          if (style === 'electric') { ctx.strokeStyle = rgba('#E8FBFF', 0.8); ctx.lineWidth = 0.006; ctx.stroke(); }
          ctx.restore();
        }
      }
    } else if (style === 'bat' || style === 'dragon') {
      const g = ctx.createLinearGradient(0, 0, 1, -0.6);
      g.addColorStop(0, c); g.addColorStop(1, rgba(c2, 0.9));
      ctx.fillStyle = g; glow(fx, c2, 0.08);
      const s = style === 'dragon' ? 1.25 : 0.9;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(0.35 * s, -0.55 * s); ctx.lineTo(1.05 * s, -0.5 * s);
      ctx.quadraticCurveTo(0.85 * s, -0.3 * s, 0.95 * s, -0.12 * s);
      ctx.quadraticCurveTo(0.7 * s, -0.12 * s, 0.68 * s, 0.05 * s);
      ctx.quadraticCurveTo(0.45 * s, -0.05 * s, 0.38 * s, 0.15 * s);
      ctx.quadraticCurveTo(0.2 * s, 0.02 * s, 0, 0.1 * s);
      ctx.closePath(); ctx.fill(); noGlow(fx);
      ctx.strokeStyle = rgba(c2, 0.8); ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.moveTo(0.35 * s, -0.55 * s); ctx.lineTo(0.95 * s, -0.12 * s); ctx.moveTo(0.35 * s, -0.55 * s); ctx.lineTo(0.68 * s, 0.05 * s); ctx.moveTo(0.35 * s, -0.55 * s); ctx.lineTo(0.38 * s, 0.15 * s); ctx.stroke();
    } else if (style === 'fan') {
      ctx.restore();
      if (side > 0) return;
      ctx.save();
      const cols = [c, c2, l.c3 ?? '#ffd34d', '#5a2e0e'];
      for (let i = 0; i < 11; i++) {
        const a = Math.PI * (1.05 + (i / 10) * 0.9);
        ctx.save(); ctx.translate(0, 0.15); ctx.rotate(a + Math.PI / 2 + Math.sin(fx.t * 2 + i) * 0.02);
        ctx.fillStyle = cols[i % cols.length]; ellipse(ctx, 0, -0.85, 0.12, 0.42); ctx.fill();
        ctx.fillStyle = rgba('#ffffff', 0.2); ellipse(ctx, 0, -0.95, 0.05, 0.2); ctx.fill();
        ctx.restore();
      }
    } else if (style === 'fairy') {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = rgba(c, 0.35); ctx.strokeStyle = rgba(c2, 0.8); ctx.lineWidth = 0.008; glow(fx, c2, 0.08);
      ellipse(ctx, 0.35, -0.3, 0.38, 0.22, -0.6); ctx.fill(); ctx.stroke();
      ellipse(ctx, 0.3, 0.12, 0.25, 0.14, 0.5); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  });
};

const halo: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#ffd34d';
  const y = p.forehead.y - 0.28 + Math.sin(fx.t * 2) * 0.02;
  ctx.globalCompositeOperation = 'lighter';
  glow(fx, c, 0.15);
  ctx.strokeStyle = rgba(c, 0.95); ctx.lineWidth = 0.035;
  ellipse(ctx, 0, y, 0.34, 0.08); ctx.stroke();
  ctx.strokeStyle = rgba('#ffffff', 0.8); ctx.lineWidth = 0.01; ctx.stroke();
};

const lightning: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const c = l.c ?? '#54D6FF';
  const seed = Math.floor(fx.t * 9);
  ctx.globalCompositeOperation = 'lighter';
  glow(fx, c, 0.12);
  const n = fx.lite ? 3 : 5;
  for (let i = 0; i < n; i++) {
    if (hash(seed * 3 + i) < 0.35) continue;
    const a = -Math.PI * (0.1 + hash(seed + i * 11) * 0.8) + (hash(seed + i) > 0.7 ? Math.PI : 0) * 0.5;
    const r0 = 0.62, r1 = 0.95 + hash(seed + i * 5) * 0.4;
    const A = { x: Math.cos(a) * r0, y: 0.1 + Math.sin(a) * r0 * 1.2 }, B = { x: Math.cos(a) * r1, y: 0.1 + Math.sin(a) * r1 * 1.2 };
    ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 0.014;
    boltPath(ctx, A, B, seed * 7 + i, 0.35, 6); ctx.stroke();
    ctx.strokeStyle = rgba('#ffffff', 0.9); ctx.lineWidth = 0.005; ctx.stroke();
  }
};

const breath: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'fire', c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#E8FBFF';
  const list = stateOf<Particle[]>(fx, 'breath', () => []);
  const open = p.jaw;
  if (open > 0.22) {
    const n = Math.round((fx.lite ? 3 : 6) * open * (0.5 + fx.k));
    for (let i = 0; i < n; i++) list.push({ x: p.mouth.x, y: p.mouth.y + 0.02, vx: (Math.random() - 0.5) * 0.6, vy: 0.9 + Math.random() * 0.8, life: 0, max: 0.55 + Math.random() * 0.4, size: 0.05 + Math.random() * 0.05, rot: 0, vr: 0, hue: 0, seed: Math.random() });
  }
  stepParticles(list, fx.dt, 0, 0.3);
  if (list.length > 160) list.splice(0, list.length - 160);
  ctx.globalCompositeOperation = style === 'smoke' ? 'source-over' : 'lighter';
  list.forEach(q => {
    const f = q.life / q.max, r = q.size * (1 + f * 2.2);
    const col = f < 0.3 ? c2 : c;
    const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
    g.addColorStop(0, rgba(col, (1 - f) * (style === 'smoke' ? 0.35 : 0.8)));
    g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; ellipse(ctx, q.x, q.y, r, r); ctx.fill();
    if (style === 'ice' && hash(q.seed * 100) > 0.6) { ctx.strokeStyle = rgba('#ffffff', 1 - f); ctx.lineWidth = 0.005; snowflakePath(ctx, q.x, q.y, r * 0.4); ctx.stroke(); }
    if (style === 'hearts' && hash(q.seed * 100) > 0.5) { ctx.fillStyle = rgba('#ff4f8b', 1 - f); heartPath(ctx, q.x, q.y, r * 0.6); ctx.fill(); }
  });
};

const paint: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'stripes', c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#39FF88', c3 = l.c3 ?? '#ffffff';
  ctx.globalAlpha = 0.5 + 0.45 * fx.k;
  if (style === 'stripes' || style === 'tribal') {
    glow(fx, c, 0.04);
    [[p.cheekL, -1], [p.cheekR, 1]].forEach(([q, s]) => {
      const qq = q as Pt, side = s as number;
      for (let i = 0; i < (style === 'tribal' ? 3 : 2); i++) {
        ctx.fillStyle = i % 2 ? c2 : c;
        ctx.beginPath();
        ctx.moveTo(qq.x - side * 0.12, qq.y - 0.04 + i * 0.06);
        ctx.lineTo(qq.x + side * 0.1, qq.y - 0.07 + i * 0.06);
        ctx.lineTo(qq.x + side * 0.12, qq.y - 0.04 + i * 0.06);
        ctx.lineTo(qq.x - side * 0.12, qq.y - 0.015 + i * 0.06);
        ctx.closePath(); ctx.fill();
      }
    });
    if (style === 'tribal') { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(-0.03, -0.42); ctx.lineTo(0, -0.18); ctx.lineTo(0.03, -0.42); ctx.closePath(); ctx.fill(); }
  } else if (style === 'flag') {
    [p.cheekL, p.cheekR].forEach((q, i) => {
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(i ? 0.2 : -0.2);
      for (let s = 0; s < 5; s++) { ctx.fillStyle = s % 2 ? '#ffffff' : '#d6202f'; ctx.fillRect(-0.09, -0.06 + s * 0.024, 0.18, 0.024); }
      ctx.fillStyle = '#1f3fa8'; ctx.fillRect(-0.09, -0.06, 0.075, 0.06);
      ctx.fillStyle = '#ffffff'; starPath(ctx, -0.052, -0.03, 0.018); ctx.fill();
      ctx.restore();
    });
  } else {
    const draw = (q: Pt, s: number) => {
      ctx.fillStyle = s % 2 ? c2 : c;
      if (style === 'hearts') heartPath(ctx, q.x, q.y, 0.07);
      else if (style === 'stars') starPath(ctx, q.x, q.y, 0.05);
      else if (style === 'clover') cloverPath(ctx, q.x, q.y, 0.06);
      else if (style === 'snowflake') { ctx.strokeStyle = c; ctx.lineWidth = 0.01; snowflakePath(ctx, q.x, q.y, 0.06); ctx.stroke(); return; }
      else if (style === 'tears') { ctx.beginPath(); ctx.moveTo(q.x, q.y - 0.05); ctx.quadraticCurveTo(q.x + 0.03, q.y, q.x, q.y + 0.02); ctx.quadraticCurveTo(q.x - 0.03, q.y, q.x, q.y - 0.05); }
      else if (style === 'egg') { ellipse(ctx, q.x, q.y, 0.04, 0.055); ctx.fill(); ctx.strokeStyle = c3; ctx.lineWidth = 0.008; ctx.beginPath(); ctx.moveTo(q.x - 0.04, q.y); ctx.lineTo(q.x + 0.04, q.y); ctx.stroke(); return; }
      glow(fx, s % 2 ? c2 : c, 0.03);
      ctx.fill();
    };
    if (style === 'tears') { [p.eyeL, p.eyeR].forEach((e, i) => draw({ x: e.x + (i ? 0.02 : -0.02), y: e.y + 0.16 }, i)); }
    else { draw({ x: p.cheekL.x - 0.02, y: p.cheekL.y }, 0); draw({ x: p.cheekR.x + 0.02, y: p.cheekR.y }, 1); draw({ x: p.cheekL.x + 0.06, y: p.cheekL.y - 0.08 }, 1); draw({ x: p.cheekR.x - 0.06, y: p.cheekR.y - 0.08 }, 0); }
  }
};

const blush: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#ff6f9f';
  [p.cheekL, p.cheekR].forEach(q => {
    const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 0.11);
    g.addColorStop(0, rgba(c, 0.5 * fx.k + 0.1)); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ellipse(ctx, q.x, q.y, 0.11, 0.08); ctx.fill();
  });
};

const freckles: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  ctx.fillStyle = rgba(l.c ?? '#8a4a1f', 0.45 * fx.k + 0.15);
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1, q = side < 0 ? p.cheekL : p.cheekR;
    const x = q.x + side * (hash(i) - 0.3) * 0.18, y = q.y - 0.08 + hash(i * 3.3) * 0.1;
    ellipse(ctx, x, y, 0.007, 0.007); ctx.fill();
  }
};

const lights: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const cols = [l.c ?? '#ff3b4f', l.c2 ?? '#39FF88', l.c3 ?? '#ffd34d', '#00A6FF'];
  const arc = crownArc(p, 11, 1.05, 1.08);
  ctx.strokeStyle = '#13241a'; ctx.lineWidth = 0.01;
  ctx.beginPath(); arc.forEach((q, i) => { const sag = 0.03 * Math.sin(i * Math.PI); if (i) ctx.lineTo(q.p.x, q.p.y + sag); else ctx.moveTo(q.p.x, q.p.y); }); ctx.stroke();
  arc.forEach((q, i) => {
    const on = Math.sin(fx.t * 3.5 + i * 2.1) > -0.4;
    const col = cols[i % cols.length];
    ctx.save(); ctx.translate(q.p.x, q.p.y + 0.03); ctx.rotate(Math.atan2(q.n.y, q.n.x) - Math.PI / 2 + Math.PI);
    if (on) { glow(fx, col, 0.12); ctx.globalCompositeOperation = 'lighter'; } else noGlow(fx);
    ctx.fillStyle = on ? col : rgba(col, 0.35);
    ellipse(ctx, 0, 0.035, 0.022, 0.036); ctx.fill();
    ctx.globalCompositeOperation = 'source-over'; noGlow(fx);
    ctx.fillStyle = '#20302a'; ctx.fillRect(-0.012, -0.005, 0.024, 0.02);
    ctx.restore();
  });
};

const cake: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const st = stateOf(fx, 'cake', () => ({ out: 0 }));
  if (p.jaw > 0.45 && st.out <= 0) st.out = 2.4; // Blow out the candles; they relight.
  st.out = Math.max(0, st.out - fx.dt);
  const y = p.chin.y + 0.25, w = 0.7;
  ctx.globalAlpha = propAlpha(fx);
  ctx.fillStyle = l.c ?? '#ff7ab8'; ctx.beginPath(); ctx.roundRect(-w / 2, y, w, 0.3, 0.04); ctx.fill();
  ctx.fillStyle = l.c2 ?? '#fff3fa'; ctx.beginPath(); ctx.moveTo(-w / 2, y + 0.02);
  for (let i = 0; i <= 10; i++) ctx.quadraticCurveTo(-w / 2 + (i - 0.5) * w / 10, y + 0.12, -w / 2 + i * w / 10, y + 0.02);
  ctx.lineTo(w / 2, y - 0.02); ctx.lineTo(-w / 2, y - 0.02); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#54D6FF'; for (let i = 0; i < 9; i++) { ellipse(ctx, -0.3 + i * 0.075, y + 0.2, 0.012, 0.012); ctx.fill(); }
  for (let i = 0; i < 5; i++) {
    const x = -0.24 + i * 0.12;
    ctx.fillStyle = ['#39FF88', '#00A6FF', '#ffd34d', '#ff7ab8', '#ffffff'][i];
    ctx.fillRect(x - 0.015, y - 0.16, 0.03, 0.15);
    if (st.out <= 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; glow(fx, '#ffb000', 0.06);
      tongue(ctx, x, y - 0.16, 0, -1, 0.09, 0.022, fx.t, i, 'rgba(255,190,60,0.95)', '#fffbe0');
      ctx.restore();
    } else if (st.out > 1.6) {
      ctx.fillStyle = rgba('#cfd8e6', (st.out - 1.6) * 0.6); ellipse(ctx, x + (2.4 - st.out) * 0.05, y - 0.22 - (2.4 - st.out) * 0.15, 0.025, 0.025); ctx.fill();
    }
  }
};

const spirit: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#54D6FF';
  ctx.globalCompositeOperation = l.s === 'dark' ? 'source-over' : 'lighter';
  for (let i = 1; i <= 3; i++) {
    const off = Math.sin(fx.t * 1.3 + i) * 0.08 * i, up = -0.06 * i - ((fx.t * 0.25 + i * 0.3) % 1) * 0.12;
    ctx.save(); ctx.translate(off, up);
    ctx.strokeStyle = rgba(l.s === 'dark' ? '#000000' : c, (0.5 - i * 0.12) * (0.5 + fx.k));
    ctx.fillStyle = rgba(l.s === 'dark' ? '#05060c' : c, (0.16 - i * 0.04) * (0.5 + fx.k));
    ctx.lineWidth = 0.012; glow(fx, c, 0.1);
    smoothPath(ctx, ovalAt(p, 1 + i * 0.08)); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
};

const smoke: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#0b1222';
  const list = stateOf<Particle[]>(fx, 'smoke', () => []);
  const rate = (fx.lite ? 3 : 7) * (0.4 + fx.k);
  const st = stateOf(fx, 'smokeAcc', () => ({ a: 0 }));
  st.a += rate * fx.dt * 6;
  while (st.a > 1) {
    st.a -= 1;
    const a = Math.random() * TAU;
    list.push({ x: Math.cos(a) * 0.55, y: 0.25 + Math.sin(a) * 0.7, vx: Math.cos(a) * 0.08, vy: -0.25 - Math.random() * 0.2, life: 0, max: 1.6 + Math.random(), size: 0.1 + Math.random() * 0.1, rot: 0, vr: 0, hue: 0, seed: Math.random() });
  }
  stepParticles(list, fx.dt);
  if (list.length > 90) list.splice(0, list.length - 90);
  list.forEach(q => {
    const f = q.life / q.max, r = q.size * (1 + f * 1.8);
    const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
    g.addColorStop(0, rgba(c, Math.sin(f * Math.PI) * 0.55));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ellipse(ctx, q.x, q.y, r, r); ctx.fill();
  });
  if (l.c2) {
    ctx.globalCompositeOperation = 'lighter';
    list.forEach(q => { if (q.seed > 0.85) { ctx.fillStyle = rgba(l.c2 as string, 0.6 * (1 - q.life / q.max)); ellipse(ctx, q.x, q.y, 0.008, 0.008); ctx.fill(); } });
  }
};

const portal: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#39FF88';
  ctx.globalCompositeOperation = 'lighter';
  glow(fx, c, 0.1);
  for (let i = 0; i < (fx.lite ? 5 : 9); i++) {
    const r = 0.85 + i * 0.05, a0 = fx.t * (1.4 - i * 0.08) + i * 0.7;
    ctx.strokeStyle = rgba(i % 3 === 0 ? c2 : c, 0.55 - i * 0.04);
    ctx.lineWidth = 0.02 - i * 0.0015;
    ctx.beginPath(); ctx.ellipse(0, 0.12, r * 0.85, r, 0, a0, a0 + Math.PI * 1.2); ctx.stroke();
  }
};

const orbit: Draw = (fx, p, l) => {
  const ctx = fx.ctx;
  const style = l.s ?? 'sparkles', c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#39FF88';
  const n = fx.lite ? 5 : 9;
  for (let i = 0; i < n; i++) {
    const a = fx.t * 1.1 + (i / n) * TAU;
    const z = Math.sin(a);
    const x = Math.cos(a) * 0.78, y = p.forehead.y - 0.05 + z * 0.12 + Math.sin(fx.t * 2 + i) * 0.03;
    const s = 0.05 * (1 + z * 0.35);
    ctx.globalAlpha = 0.6 + 0.4 * (z + 1) / 2;
    const col = i % 2 ? c2 : c;
    ctx.fillStyle = col; glow(fx, col, 0.05);
    if (style === 'hearts') heartPath(ctx, x, y, s * 1.4);
    else if (style === 'stars' || style === 'sparkles') starPath(ctx, x, y, s, style === 'sparkles' ? 4 : 5, 0.35, fx.t * 2);
    else if (style === 'snowflakes') { ctx.strokeStyle = col; ctx.lineWidth = 0.008; snowflakePath(ctx, x, y, s); ctx.stroke(); continue; }
    else if (style === 'bats' || style === 'ravens' || style === 'butterflies') {
      const flap = Math.sin(fx.t * 14 + i) * 0.6;
      ctx.save(); ctx.translate(x, y); ctx.scale(s * 3, s * 3);
      ctx.fillStyle = style === 'butterflies' ? col : '#05070c';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-0.5, -0.6 * flap - 0.2, -1, -0.1 * flap); ctx.quadraticCurveTo(-0.5, 0.2, 0, 0.1);
      ctx.quadraticCurveTo(0.5, 0.2, 1, -0.1 * flap); ctx.quadraticCurveTo(0.5, -0.6 * flap - 0.2, 0, 0); ctx.fill();
      ctx.restore(); continue;
    } else if (style === 'leaves') leafPath(ctx, x, y, s, a);
    else if (style === 'clovers') cloverPath(ctx, x, y, s * 1.2);
    else { ellipse(ctx, x, y, s * 0.6, s * 0.6); }
    ctx.fill();
  }
};

const frost: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#bfefff';
  ctx.save();
  smoothPath(ctx, ovalAt(p, 1.02)); ctx.clip();
  const g = ctx.createRadialGradient(0, 0.1, 0.3, 0, 0.1, 0.7);
  g.addColorStop(0, rgba(c, 0)); g.addColorStop(1, rgba(c, 0.6 * fx.k + 0.1));
  ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2.4);
  ctx.restore();
  ctx.globalCompositeOperation = 'lighter';
  ctx.strokeStyle = rgba('#ffffff', 0.85); ctx.lineWidth = 0.006; glow(fx, '#54D6FF', 0.05);
  ovalAt(p, 1.02).forEach((q, i) => {
    if (i % 2) return;
    const r = 0.03 + hash(i) * 0.03;
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(fx.t * 0.2 + i);
    ctx.beginPath(); for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI; ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(-Math.cos(a) * r, -Math.sin(a) * r); } ctx.stroke();
    ctx.restore();
  });
};

const scythe: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#54D6FF';
  ctx.save();
  ctx.translate(0.95, 0.4); ctx.rotate(0.15 + Math.sin(fx.t) * 0.03);
  ctx.globalAlpha = propAlpha(fx);
  ctx.strokeStyle = '#2a1e14'; ctx.lineWidth = 0.045; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 1.2); ctx.lineTo(0, -0.9); ctx.stroke();
  const g = ctx.createLinearGradient(0, -0.9, -0.8, -0.6);
  g.addColorStop(0, '#d9e2ee'); g.addColorStop(1, '#6a7d9b');
  ctx.fillStyle = g; glow(fx, c, 0.12);
  ctx.beginPath(); ctx.moveTo(0, -0.9); ctx.quadraticCurveTo(-0.5, -1.05, -0.9, -0.55); ctx.quadraticCurveTo(-0.5, -0.82, 0, -0.75); ctx.closePath(); ctx.fill();
  ctx.restore();
};

const crest: Draw = (fx, p, l) => {
  const ctx = fx.ctx, c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#E8FBFF';
  ctx.globalAlpha = propAlpha(fx);
  if (l.s === 'fire') ctx.globalCompositeOperation = 'lighter';
  glow(fx, c, 0.08);
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.22 + Math.sin(fx.t * 2 + i) * 0.03;
    const len = 0.45 - Math.abs(i - 3) * 0.06;
    ctx.save(); ctx.translate(0, p.forehead.y + 0.05); ctx.rotate(a + Math.PI / 2);
    const g = ctx.createLinearGradient(0, 0, 0, -len);
    g.addColorStop(0, c); g.addColorStop(1, rgba(c2, 0.6));
    ctx.fillStyle = g; ellipse(ctx, 0, -len / 2, 0.05, len / 2); ctx.fill();
    ctx.restore();
  }
};

const DRAW: Record<string, Draw> = {
  aura, flames, eyes, horns, ears, nose, muzzle, whiskers, fur, mane, teeth, mask, crown, hat, antlers, beard, glasses,
  wings, halo, lightning, breath, paint, blush, freckles, lights, cake, spirit, smoke, portal, orbit, frost, scythe, crest,
};

export function drawFaceLayer(fx: Fx, pose: FacePose, layer: Layer, key: string) {
  const fn = DRAW[layer.k];
  if (!fn) return;
  const ctx = fx.ctx;
  ctx.save();
  try { fn(fx, pose, layer, key); } finally { ctx.restore(); }
}
