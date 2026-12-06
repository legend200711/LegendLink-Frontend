/**
 * Filters Studio — procedural face textures, painted in the face mesh's UV space.
 *
 * Fur is built from thousands of short strokes that follow a growth direction
 * (outward from the nose, down the cheeks) and pick up the regional colour
 * underneath, so markings get soft, furry edges. Everything is original and
 * generated in code; textures are cached per style and colour.
 */
import { MESH_UV } from './meshData';
import { FACE_OVAL, type Pt } from './pose';

export interface SkinSpec { s: string; c?: string; c2?: string; c3?: string }
export interface SkinTexture { canvas: HTMLCanvasElement; eyes: boolean; mouth: boolean; alpha: number; shade: number }

const SIZE = 768;
const cache = new Map<string, SkinTexture>();

/** Landmark position in texture pixels. */
const A = (i: number): Pt => ({ x: MESH_UV[i * 2] * SIZE, y: MESH_UV[i * 2 + 1] * SIZE });
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerpP = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

function hexRgb(c: string): [number, number, number] {
  const h = c.replace('#', '');
  const f = h.length === 3 ? h.split('').map(x => x + x).join('') : h;
  const n = parseInt(f, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgba = (c: string, a: number) => { const [r, g, b] = hexRgb(c); return `rgba(${r},${g},${b},${a})`; };
const shadeHex = (c: string, k: number) => { const [r, g, b] = hexRgb(c); const f = (v: number) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))); return `rgb(${f(r)},${f(g)},${f(b)})`; };

// Key anchors.
const P = () => {
  const eyeL = mid(A(33), A(133)), eyeR = mid(A(362), A(263));
  const eyeW = Math.hypot(A(33).x - A(133).x, A(33).y - A(133).y);
  return {
    eyeL, eyeR, eyeW,
    nose: A(1), noseTop: A(6), noseL: A(98), noseR: A(327), bridge: A(168),
    mouthL: A(61), mouthR: A(291), lipTop: A(0), lipBot: A(17), lipMidTop: A(13), lipMidBot: A(14),
    chin: A(152), forehead: A(10), cheekL: A(50), cheekR: A(280), sideL: A(234), sideR: A(454),
    browL: A(105), browR: A(334), templeL: A(54), templeR: A(284),
  };
};

function ovalPath(ctx: CanvasRenderingContext2D, grow = 1) {
  const c = mid(A(10), A(152));
  ctx.beginPath();
  FACE_OVAL.forEach((i, k) => { const p = A(i); const x = c.x + (p.x - c.x) * grow, y = c.y + (p.y - c.y) * grow; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.closePath();
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, color); g.addColorStop(0.55, color); g.addColorStop(1, color.replace(/,[\d.]+\)$/, ',0)'));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function noiseLayer(ctx: CanvasRenderingContext2D, amount: number, scale = 1) {
  const n = Math.round(9000 * scale);
  for (let i = 0; i < n; i++) {
    const v = rnd() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${amount * rnd()})`;
    ctx.fillRect(rnd() * SIZE, rnd() * SIZE, 1.5 + rnd() * 2.5, 1.5 + rnd() * 2.5);
  }
}

/** Fur strokes that follow the face's growth direction and sample the colour beneath. */
function furStrokes(ctx: CanvasRenderingContext2D, count: number, len: number) {
  const img = ctx.getImageData(0, 0, SIZE, SIZE).data;
  const k = P();
  const origin = mid(k.nose, k.bridge);
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = rnd() * SIZE, y = rnd() * SIZE;
    const idx = ((y | 0) * SIZE + (x | 0)) * 4;
    if (img[idx + 3] < 20) continue;
    let dx = x - origin.x, dy = y - origin.y;
    // Fur sweeps outward and down on the cheeks, up and back on the forehead.
    if (y > origin.y) dy += Math.abs(dx) * 0.6;
    else dy -= 40;
    const d = Math.hypot(dx, dy) || 1;
    const L = len * (0.6 + rnd() * 0.8);
    const j = (rnd() - 0.5) * 0.5;
    const ux = dx / d * Math.cos(j) - dy / d * Math.sin(j), uy = dx / d * Math.sin(j) + dy / d * Math.cos(j);
    const lift = rnd() < 0.5 ? 1.12 : 0.86;
    const r = Math.min(255, img[idx] * lift), g = Math.min(255, img[idx + 1] * lift), b = Math.min(255, img[idx + 2] * lift);
    ctx.strokeStyle = `rgba(${r | 0},${g | 0},${b | 0},${0.55 + rnd() * 0.4})`;
    ctx.lineWidth = 1 + rnd() * 1.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + ux * L * 0.5 + uy * 2, y + uy * L * 0.5 - ux * 2, x + ux * L, y + uy * L); ctx.stroke();
  }
}

function eyeLiner(ctx: CanvasRenderingContext2D, color: string, width: number, flick = 0) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const ring of [[33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466]]) {
    ctx.beginPath(); ring.forEach((i, k) => { const p = A(i); if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.stroke();
  }
  if (flick) {
    const a = A(33), b = A(263);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x - flick, a.y + flick * 0.35); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x + flick, b.y + flick * 0.35); ctx.stroke();
  }
}

function nosePad(ctx: CanvasRenderingContext2D, color: string, scale = 1, pink = false) {
  const k = P();
  const w = Math.hypot(k.noseL.x - k.noseR.x, k.noseL.y - k.noseR.y) * 0.75 * scale;
  const c = { x: k.nose.x, y: k.nose.y - w * 0.15 };
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(c.x - w, c.y - w * 0.35);
  ctx.quadraticCurveTo(c.x, c.y - w * 0.75, c.x + w, c.y - w * 0.35);
  ctx.quadraticCurveTo(c.x + w * 0.75, c.y + w * 0.55, c.x, c.y + w * 0.7);
  ctx.quadraticCurveTo(c.x - w * 0.75, c.y + w * 0.55, c.x - w, c.y - w * 0.35);
  ctx.fill();
  ctx.fillStyle = pink ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.22)';
  ctx.beginPath(); ctx.ellipse(c.x - w * 0.3, c.y - w * 0.25, w * 0.28, w * 0.12, -0.2, 0, Math.PI * 2); ctx.fill();
  // Philtrum line to the mouth.
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(3, w * 0.12);
  ctx.beginPath(); ctx.moveTo(c.x, c.y + w * 0.6); ctx.lineTo(k.lipTop.x, k.lipTop.y - 4); ctx.stroke();
}

function lipLine(ctx: CanvasRenderingContext2D, color: string, width: number) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
  const pts = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
  ctx.beginPath(); pts.forEach((i, k) => { const p = A(i); if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.stroke();
}

function finish(ctx: CanvasRenderingContext2D, feather: number, grow = 1.0) {
  // Soft edge around the face outline.
  const m = document.createElement('canvas'); m.width = m.height = SIZE;
  const mc = m.getContext('2d') as CanvasRenderingContext2D;
  mc.filter = `blur(${feather}px)`;
  mc.fillStyle = '#000';
  ovalPath(mc, grow - feather / SIZE * 1.6);
  mc.fill();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(m, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
}

// ─── Styles ──────────────────────────────────────────────────────────────────

interface FurOpts { base: string; light: string; dark: string; nose?: string; pattern?: 'stripes' | 'rosettes' | 'spots' | 'mask' | 'panda' | 'redpanda' | 'brow' | 'none'; muzzle?: boolean; pinkNose?: boolean; liner?: string; strokes?: number }

function paintFur(ctx: CanvasRenderingContext2D, o: FurOpts) {
  const k = P();
  const fw = SIZE;
  // Base with a darker crown and lighter lower face.
  const g = ctx.createLinearGradient(0, k.forehead.y, 0, k.chin.y);
  g.addColorStop(0, shadeHex(o.base, -0.25)); g.addColorStop(0.45, o.base); g.addColorStop(1, shadeHex(o.base, 0.08));
  ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  // Darker sides, lighter centre.
  blob(ctx, k.sideL.x, k.sideL.y, fw * 0.22, fw * 0.35, rgba(o.dark, 0.25));
  blob(ctx, k.sideR.x, k.sideR.y, fw * 0.22, fw * 0.35, rgba(o.dark, 0.25));
  if (o.muzzle !== false) {
    // Light muzzle, chin and brow spots.
    const mz = mid(k.nose, k.lipBot);
    blob(ctx, mz.x - fw * 0.07, mz.y, fw * 0.12, fw * 0.11, rgba(o.light, 0.95));
    blob(ctx, mz.x + fw * 0.07, mz.y, fw * 0.12, fw * 0.11, rgba(o.light, 0.95));
    blob(ctx, k.chin.x, k.chin.y - fw * 0.05, fw * 0.12, fw * 0.08, rgba(o.light, 0.9));
    blob(ctx, k.cheekL.x - fw * 0.02, k.cheekL.y + fw * 0.02, fw * 0.1, fw * 0.08, rgba(o.light, 0.7));
    blob(ctx, k.cheekR.x + fw * 0.02, k.cheekR.y + fw * 0.02, fw * 0.1, fw * 0.08, rgba(o.light, 0.7));
    blob(ctx, k.browL.x, k.browL.y - fw * 0.03, fw * 0.06, fw * 0.035, rgba(o.light, 0.75));
    blob(ctx, k.browR.x, k.browR.y - fw * 0.03, fw * 0.06, fw * 0.035, rgba(o.light, 0.75));
  }
  const dk = o.dark;
  ctx.fillStyle = dk;
  switch (o.pattern) {
    case 'stripes': {
      const stripe = (x: number, y: number, len: number, ang: number, w: number) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(0, -w); ctx.quadraticCurveTo(len * 0.5, -w * 0.9, len, 0); ctx.quadraticCurveTo(len * 0.5, w * 0.9, 0, w); ctx.closePath(); ctx.fill();
        ctx.restore();
      };
      // Forehead stripes.
      for (let i = -2; i <= 2; i++) stripe(k.forehead.x + i * fw * 0.045, k.forehead.y - fw * 0.02, fw * (0.2 - Math.abs(i) * 0.03), Math.PI / 2 + i * 0.12, fw * 0.014);
      // Cheek and temple stripes from the sides inward (the mesh compresses the sides, so they reach well in).
      [[1, 0.035], [-1, 0.965]].forEach(([d, x0]) => {
        const rows = [k.forehead.y + fw * 0.14, k.eyeL.y - fw * 0.02, k.eyeL.y + fw * 0.07, k.nose.y + fw * 0.02, k.nose.y + fw * 0.11, k.lipBot.y + fw * 0.06];
        rows.forEach((y, i) => {
          const len = fw * [0.2, 0.17, 0.24, 0.22, 0.2, 0.15][i];
          const tilt = [0.32, 0.12, 0.05, -0.08, -0.2, -0.35][i];
          stripe(x0 * SIZE, y, len, d > 0 ? tilt : Math.PI - tilt, fw * 0.02);
          if (i % 2 === 0) stripe(x0 * SIZE + d * fw * 0.02, y + fw * 0.035, len * 0.55, d > 0 ? tilt + 0.15 : Math.PI - tilt - 0.15, fw * 0.011);
        });
      });
      // Chin stripes.
      for (const d of [-1, 1]) stripe(k.chin.x + d * fw * 0.16, k.chin.y - fw * 0.1, fw * 0.08, d > 0 ? Math.PI * 0.8 : Math.PI * 0.2, fw * 0.012);
      break;
    }
    case 'rosettes': case 'spots': {
      for (let i = 0; i < 70; i++) {
        const x = rnd() * SIZE, y = k.forehead.y + rnd() * (k.chin.y - k.forehead.y);
        const nearCentre = Math.abs(x - k.nose.x) < fw * 0.12 && y > k.eyeL.y - fw * 0.02;
        if (nearCentre) continue;
        const r = fw * (0.008 + rnd() * 0.014);
        if (o.pattern === 'rosettes') {
          ctx.strokeStyle = dk; ctx.lineWidth = r * 0.55;
          for (let a = 0; a < 4; a++) { ctx.beginPath(); ctx.arc(x, y, r, a * 1.6 + rnd(), a * 1.6 + 1.1 + rnd()); ctx.stroke(); }
          ctx.fillStyle = shadeHex(o.base, -0.12); ctx.beginPath(); ctx.arc(x, y, r * 0.6, 0, Math.PI * 2); ctx.fill();
        } else { ctx.fillStyle = dk; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.85, rnd() * 3, 0, Math.PI * 2); ctx.fill(); }
      }
      if (o.pattern === 'spots') {
        // Tear marks.
        ctx.strokeStyle = dk; ctx.lineWidth = fw * 0.012; ctx.lineCap = 'round';
        [[A(133), 1], [A(362), -1]].forEach(([e, d]) => { const p = e as Pt, s = d as number; ctx.beginPath(); ctx.moveTo(p.x, p.y + 4); ctx.quadraticCurveTo(p.x - s * fw * 0.02, p.y + fw * 0.1, k.mouthL.x + (s < 0 ? k.mouthR.x - k.mouthL.x : 0) - s * fw * 0.01, (s > 0 ? k.mouthL.y : k.mouthR.y)); ctx.stroke(); });
      }
      break;
    }
    case 'mask': {
      const y = (k.eyeL.y + k.eyeR.y) / 2;
      ctx.filter = 'blur(6px)';
      ctx.beginPath(); ctx.ellipse(k.eyeL.x, y + fw * 0.01, fw * 0.12, fw * 0.065, 0.15, 0, Math.PI * 2); ctx.ellipse(k.eyeR.x, y + fw * 0.01, fw * 0.12, fw * 0.065, -0.15, 0, Math.PI * 2); ctx.fill();
      ctx.filter = 'none';
      ctx.fillStyle = rgba(o.light, 0.9); ctx.beginPath(); ctx.moveTo(k.bridge.x - fw * 0.02, k.forehead.y + fw * 0.03); ctx.lineTo(k.bridge.x + fw * 0.02, k.forehead.y + fw * 0.03); ctx.lineTo(k.bridge.x, k.bridge.y); ctx.closePath(); ctx.fill();
      break;
    }
    case 'panda': {
      ctx.filter = 'blur(4px)';
      [k.eyeL, k.eyeR].forEach((e, i) => { ctx.beginPath(); ctx.ellipse(e.x + (i ? 1 : -1) * fw * 0.01, e.y + fw * 0.03, fw * 0.12, fw * 0.085, i ? -0.55 : 0.55, 0, Math.PI * 2); ctx.fill(); });
      ctx.filter = 'none';
      break;
    }
    case 'redpanda': {
      ctx.fillStyle = rgba(o.light, 0.95);
      [k.eyeL, k.eyeR].forEach(e => blob(ctx, e.x, e.y - fw * 0.07, fw * 0.05, fw * 0.03, rgba(o.light, 0.95)));
      ctx.fillStyle = rgba(dk, 0.8);
      [[k.eyeL, -1], [k.eyeR, 1]].forEach(([e, s]) => { const p = e as Pt, d = s as number; ctx.beginPath(); ctx.moveTo(p.x, p.y + fw * 0.03); ctx.quadraticCurveTo(p.x + d * fw * 0.01, p.y + fw * 0.13, p.x + d * fw * 0.04, p.y + fw * 0.2); ctx.lineTo(p.x + d * fw * 0.08, p.y + fw * 0.18); ctx.closePath(); ctx.fill(); });
      break;
    }
    case 'brow': {
      blob(ctx, k.forehead.x, k.forehead.y + fw * 0.06, fw * 0.1, fw * 0.12, rgba(dk, 0.55));
      break;
    }
  }
  furStrokes(ctx, o.strokes ?? 14000, fw * 0.018);
  if (o.liner) eyeLiner(ctx, o.liner, fw * 0.008, fw * 0.025);
  if (o.nose) nosePad(ctx, o.nose, 1, !!o.pinkNose);
  lipLine(ctx, rgba(o.dark, 0.35), fw * 0.005);
}

function paintSkull(ctx: CanvasRenderingContext2D, makeup: boolean, glow?: string) {
  const k = P(), fw = SIZE;
  const g = ctx.createRadialGradient(k.bridge.x, k.bridge.y, fw * 0.05, k.bridge.x, k.bridge.y + fw * 0.1, fw * 0.6);
  g.addColorStop(0, makeup ? '#f6f6f2' : '#efe8d6'); g.addColorStop(1, makeup ? '#d9dde2' : '#b7ab90');
  ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  if (!makeup) noiseLayer(ctx, 0.12);
  // Temples and cheek hollows.
  blob(ctx, k.templeL.x, k.templeL.y + fw * 0.04, fw * 0.08, fw * 0.1, 'rgba(60,55,50,0.45)');
  blob(ctx, k.templeR.x, k.templeR.y + fw * 0.04, fw * 0.08, fw * 0.1, 'rgba(60,55,50,0.45)');
  blob(ctx, k.cheekL.x - fw * 0.03, k.cheekL.y + fw * 0.06, fw * 0.08, fw * 0.11, 'rgba(40,36,34,0.55)', 0.3);
  blob(ctx, k.cheekR.x + fw * 0.03, k.cheekR.y + fw * 0.06, fw * 0.08, fw * 0.11, 'rgba(40,36,34,0.55)', -0.3);
  // Eye sockets.
  [k.eyeL, k.eyeR].forEach(e => blob(ctx, e.x, e.y + fw * 0.005, fw * 0.1, fw * 0.085, 'rgba(8,8,10,0.97)'));
  if (glow) [k.eyeL, k.eyeR].forEach(e => blob(ctx, e.x, e.y, fw * 0.05, fw * 0.03, rgba(glow, 0.6)));
  // Nasal cavity.
  const n = k.nose, w = fw * 0.045;
  ctx.fillStyle = '#060607';
  ctx.beginPath(); ctx.moveTo(n.x, n.y - w * 1.6); ctx.quadraticCurveTo(n.x - w * 1.3, n.y + w * 0.2, n.x - w * 0.45, n.y + w * 0.6); ctx.lineTo(n.x, n.y + w * 0.25); ctx.lineTo(n.x + w * 0.45, n.y + w * 0.6); ctx.quadraticCurveTo(n.x + w * 1.3, n.y + w * 0.2, n.x, n.y - w * 1.6); ctx.fill();
  // Teeth across the lips.
  const L = k.mouthL, R = k.mouthR, top = k.lipTop.y - fw * 0.012, bot = k.lipBot.y + fw * 0.012;
  const x0 = L.x - fw * (makeup ? 0.06 : 0.01), x1 = R.x + fw * (makeup ? 0.06 : 0.01);
  if (makeup) {
    ctx.strokeStyle = '#0a0a0c'; ctx.lineWidth = fw * 0.008;
    ctx.beginPath(); ctx.moveTo(x0, (top + bot) / 2); ctx.lineTo(x1, (top + bot) / 2); ctx.stroke();
    for (let i = 0; i <= 12; i++) { const x = x0 + (i / 12) * (x1 - x0); ctx.beginPath(); ctx.moveTo(x, top + fw * 0.01); ctx.lineTo(x, bot - fw * 0.01); ctx.stroke(); }
  } else {
    ctx.fillStyle = '#1a1512'; ctx.fillRect(x0, top, x1 - x0, bot - top);
    for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) {
      const tw = (x1 - x0) / 8, x = x0 + i * tw, y = row ? (top + bot) / 2 + 2 : top + 2, h = (bot - top) / 2 - 4;
      const tg = ctx.createLinearGradient(x, y, x + tw, y + h);
      tg.addColorStop(0, '#fbf8ee'); tg.addColorStop(1, '#c8bfa8');
      ctx.fillStyle = tg; ctx.beginPath(); ctx.roundRect(x + 1.5, y, tw - 3, h, 4); ctx.fill();
    }
  }
  // Cracks.
  if (!makeup) {
    ctx.strokeStyle = 'rgba(40,30,25,0.6)'; ctx.lineWidth = 2;
    let x = k.forehead.x + fw * 0.06, y = k.forehead.y + fw * 0.02;
    ctx.beginPath(); ctx.moveTo(x, y); for (let i = 0; i < 6; i++) { x += (rnd() - 0.3) * fw * 0.03; y += fw * 0.025; ctx.lineTo(x, y); } ctx.stroke();
  }
}

function paintSkin(ctx: CanvasRenderingContext2D, base: string, opts: { mottled?: number; veins?: string; eyes?: string; lips?: string; blush?: string; cracks?: string; scars?: boolean }) {
  const k = P(), fw = SIZE;
  ctx.fillStyle = base; ctx.fillRect(0, 0, SIZE, SIZE);
  if (opts.mottled) { for (let i = 0; i < 40; i++) blob(ctx, rnd() * SIZE, rnd() * SIZE, fw * (0.03 + rnd() * 0.06), fw * (0.03 + rnd() * 0.05), rgba(rnd() > 0.5 ? '#3a4a2a' : '#8a7a5a', opts.mottled * rnd())); noiseLayer(ctx, 0.08); }
  if (opts.eyes) [k.eyeL, k.eyeR].forEach(e => blob(ctx, e.x, e.y + fw * 0.012, fw * 0.085, fw * 0.065, rgba(opts.eyes as string, 0.85)));
  if (opts.blush) [k.cheekL, k.cheekR].forEach(c => blob(ctx, c.x, c.y, fw * 0.07, fw * 0.05, rgba(opts.blush as string, 0.55)));
  if (opts.veins) {
    ctx.strokeStyle = rgba(opts.veins, 0.55); ctx.lineWidth = 1.6;
    [k.templeL, k.templeR, k.cheekL].forEach(s => { for (let v = 0; v < 4; v++) { let x = s.x, y = s.y; ctx.beginPath(); ctx.moveTo(x, y); for (let i = 0; i < 7; i++) { x += (rnd() - 0.5) * fw * 0.04; y += (rnd() - 0.3) * fw * 0.03; ctx.lineTo(x, y); } ctx.stroke(); } });
  }
  if (opts.cracks) {
    ctx.strokeStyle = opts.cracks; ctx.lineWidth = 3; ctx.shadowColor = opts.cracks; ctx.shadowBlur = 10;
    for (let c = 0; c < 7; c++) {
      let x = k.forehead.x + (rnd() - 0.5) * fw * 0.5, y = k.forehead.y + rnd() * fw * 0.5;
      ctx.beginPath(); ctx.moveTo(x, y); for (let i = 0; i < 6; i++) { x += (rnd() - 0.5) * fw * 0.05; y += (rnd() - 0.2) * fw * 0.04; ctx.lineTo(x, y); } ctx.stroke();
    }
    ctx.shadowBlur = 0;
  }
  if (opts.scars) {
    ctx.strokeStyle = 'rgba(70,25,25,0.85)'; ctx.lineWidth = 3;
    const a = { x: k.templeL.x + fw * 0.02, y: k.templeL.y }, b = { x: k.browL.x + fw * 0.06, y: k.browL.y + fw * 0.02 };
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    ctx.lineWidth = 2; for (let i = 1; i < 6; i++) { const p = lerpP(a, b, i / 6); ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - 8); ctx.lineTo(p.x + 5, p.y + 8); ctx.stroke(); }
  }
  if (opts.lips) {
    ctx.fillStyle = opts.lips;
    const pts = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
    ctx.beginPath(); pts.forEach((i, n) => { const p = A(i); if (n) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); ctx.closePath(); ctx.fill();
  }
}

function paintScales(ctx: CanvasRenderingContext2D, c: string, c2: string) {
  const k = P(), fw = SIZE;
  ctx.fillStyle = shadeHex(c, -0.35); ctx.fillRect(0, 0, SIZE, SIZE);
  const r = fw * 0.022;
  for (let row = 0; row < SIZE / (r * 1.3); row++) for (let col = 0; col < SIZE / (r * 1.8) + 1; col++) {
    const x = col * r * 1.8 + (row % 2) * r * 0.9, y = row * r * 1.25;
    const g = ctx.createRadialGradient(x, y - r * 0.4, r * 0.1, x, y, r * 1.1);
    g.addColorStop(0, shadeHex(c, 0.25)); g.addColorStop(0.7, c); g.addColorStop(1, shadeHex(c, -0.5));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI); ctx.lineTo(x - r, y - r * 0.3); ctx.quadraticCurveTo(x, y - r * 0.9, x + r, y - r * 0.3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = rgba(c2, 0.35); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, r, 0.2, Math.PI - 0.2); ctx.stroke();
  }
  // Smoother skin around eyes and mouth.
  [k.eyeL, k.eyeR].forEach(e => blob(ctx, e.x, e.y, fw * 0.07, fw * 0.05, 'rgba(5,7,12,0.55)'));
  eyeLiner(ctx, rgba(c2, 0.9), fw * 0.006, fw * 0.03);
  nosePad(ctx, shadeHex(c, -0.6), 0.8);
}

function paintCyber(ctx: CanvasRenderingContext2D, c: string) {
  const k = P(), fw = SIZE;
  ctx.save();
  ctx.beginPath(); ctx.rect(k.bridge.x, 0, SIZE, SIZE); ctx.clip();
  const g = ctx.createLinearGradient(k.bridge.x, 0, SIZE, SIZE);
  g.addColorStop(0, '#8a96a8'); g.addColorStop(0.5, '#3a4456'); g.addColorStop(1, '#1a2030');
  ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  noiseLayer(ctx, 0.06, 0.5);
  ctx.strokeStyle = 'rgba(10,14,22,0.9)'; ctx.lineWidth = 3;
  for (let i = 0; i < 6; i++) { const y = k.forehead.y + i * fw * 0.1; ctx.beginPath(); ctx.moveTo(k.bridge.x, y); ctx.lineTo(SIZE, y + fw * 0.04); ctx.stroke(); }
  ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.shadowColor = c; ctx.shadowBlur = 12;
  for (let i = 0; i < 5; i++) { const y = k.forehead.y + fw * 0.05 + i * fw * 0.1; ctx.beginPath(); ctx.moveTo(k.bridge.x + fw * 0.02, y); ctx.lineTo(k.bridge.x + fw * 0.12, y); ctx.lineTo(k.bridge.x + fw * 0.16, y + fw * 0.04); ctx.lineTo(SIZE, y + fw * 0.04); ctx.stroke(); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(k.bridge.x + fw * 0.12, y, 5, 0, Math.PI * 2); ctx.fill(); }
  ctx.shadowBlur = 0;
  // Seam.
  ctx.strokeStyle = c; ctx.lineWidth = 4; ctx.shadowColor = c; ctx.shadowBlur = 14;
  ctx.beginPath(); ctx.moveTo(k.bridge.x, 0); ctx.lineTo(k.bridge.x, SIZE); ctx.stroke();
  ctx.restore();
}

function paintNeon(ctx: CanvasRenderingContext2D, c: string, c2: string) {
  const k = P(), fw = SIZE;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const line = (pts: Pt[], col: string, w: number) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.shadowColor = col; ctx.shadowBlur = 16; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); };
  line([{ x: k.forehead.x, y: k.forehead.y + fw * 0.02 }, { x: k.bridge.x, y: k.bridge.y - fw * 0.04 }], c, fw * 0.012);
  [[k.cheekL, -1], [k.cheekR, 1]].forEach(([q, s]) => {
    const p = q as Pt, d = s as number;
    line([{ x: p.x + d * fw * 0.1, y: p.y - fw * 0.05 }, { x: p.x - d * fw * 0.03, y: p.y }, { x: p.x + d * fw * 0.08, y: p.y + fw * 0.05 }], c, fw * 0.01);
    line([{ x: p.x + d * fw * 0.1, y: p.y + fw * 0.09 }, { x: p.x, y: p.y + fw * 0.11 }], c2, fw * 0.008);
  });
  eyeLiner(ctx, c, fw * 0.006, fw * 0.04);
  ctx.shadowBlur = 0;
}

function paintFrost(ctx: CanvasRenderingContext2D) {
  const k = P(), fw = SIZE;
  const c = mid(k.forehead, k.chin);
  const g = ctx.createRadialGradient(c.x, c.y, fw * 0.15, c.x, c.y, fw * 0.48);
  g.addColorStop(0, 'rgba(200,235,255,0)'); g.addColorStop(0.6, 'rgba(200,235,255,0.35)'); g.addColorStop(1, 'rgba(235,250,255,0.95)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.6; ctx.shadowColor = '#54D6FF'; ctx.shadowBlur = 6;
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, r = fw * (0.3 + rnd() * 0.15);
    let x = c.x + Math.cos(a) * r, y = c.y + Math.sin(a) * r * 1.2;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) { const ang = Math.atan2(c.y - y, c.x - x) + (rnd() - 0.5) * 1.2; x += Math.cos(ang) * fw * 0.03; y += Math.sin(ang) * fw * 0.03; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  [k.cheekL, k.cheekR].forEach(q => blob(ctx, q.x, q.y, fw * 0.06, fw * 0.045, 'rgba(255,140,170,0.35)'));
}

// ─── Registry ────────────────────────────────────────────────────────────────

type Painter = (ctx: CanvasRenderingContext2D, s: SkinSpec) => { eyes?: boolean; mouth?: boolean; alpha?: number; shade?: number; feather?: number };

const PAINTERS: Record<string, Painter> = {
  tiger: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#e8811f', light: '#fbf4ea', dark: s.c2 ?? '#14100c', nose: '#b8675e', pattern: 'stripes', liner: '#1a120c' }); return { alpha: 0.95 }; },
  wolf: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#8a8f9c', light: s.c3 ?? '#ece8e2', dark: s.c2 ?? '#3a3d46', nose: '#121216', pattern: 'brow', liner: '#121216' }); return { alpha: 0.95 }; },
  fox: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#e2671c', light: '#fff8f0', dark: s.c2 ?? '#5a2408', nose: '#151212', pattern: 'none', liner: '#2a1208' }); return { alpha: 0.95 }; },
  lion: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#d6a04a', light: '#f6e6c8', dark: s.c2 ?? '#7a4e1c', nose: '#8a4a3a', pattern: 'none', liner: '#3a2210' }); return { alpha: 0.95 }; },
  leopard: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#dca04a', light: '#fbf1dc', dark: '#1e140a', nose: '#c88080', pinkNose: true, pattern: 'rosettes', liner: '#1e140a' }); return { alpha: 0.95 }; },
  cheetah: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#e2b25a', light: '#fbf1dc', dark: '#16100a', nose: '#2a1e18', pattern: 'spots', liner: '#16100a' }); return { alpha: 0.95 }; },
  panther: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#14161e', light: '#2a2e3a', dark: '#050608', nose: '#07080c', pattern: 'rosettes', liner: s.c2 ?? '#050608', strokes: 16000 }); return { alpha: 0.96, shade: 0.9 }; },
  bear: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#6b4426', light: '#b88a5e', dark: '#2e1c0e', nose: '#140e0a', pattern: 'none', liner: '#1a100a' }); return { alpha: 0.95 }; },
  panda: (ctx) => { paintFur(ctx, { base: '#f4f2ee', light: '#ffffff', dark: '#121214', nose: '#121214', pattern: 'panda', muzzle: false }); return { alpha: 0.94 }; },
  raccoon: (ctx) => { paintFur(ctx, { base: '#8a8e98', light: '#eceae6', dark: '#141418', nose: '#141418', pattern: 'mask' }); return { alpha: 0.95 }; },
  redpanda: (ctx) => { paintFur(ctx, { base: '#c4520a', light: '#fbf6f0', dark: '#3a1404', nose: '#1a1010', pattern: 'redpanda' }); return { alpha: 0.95 }; },
  cat: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#e2a050', light: '#fdf6ec', dark: s.c2 ?? '#8a5a22', nose: '#e88a9a', pinkNose: true, pattern: 'stripes', liner: '#3a2210' }); return { alpha: 0.9 }; },
  dog: (ctx, s) => { paintFur(ctx, { base: s.c ?? '#b07840', light: '#f6ead8', dark: '#5a3a1c', nose: '#141010', pattern: 'brow' }); return { alpha: 0.92 }; },
  bunny: (ctx) => { paintFur(ctx, { base: '#f6f1ee', light: '#ffffff', dark: '#cfc6c2', nose: '#f29aac', pinkNose: true, pattern: 'none' }); return { alpha: 0.88 }; },
  monkey: (ctx) => { paintFur(ctx, { base: '#5a3a22', light: '#e0b48a', dark: '#2a1a0e', pattern: 'none' }); return { alpha: 0.94 }; },
  koala: (ctx) => { paintFur(ctx, { base: '#9aa2ac', light: '#e8e6e4', dark: '#5a606a', nose: '#24242c', pattern: 'none' }); return { alpha: 0.94 }; },
  deer: (ctx) => { paintFur(ctx, { base: '#a8683a', light: '#f4e4d0', dark: '#5a3418', nose: '#141010', pattern: 'none', liner: '#2a1808' }); return { alpha: 0.92 }; },
  elephant: (ctx) => { paintSkin(ctx, '#8a919c', { mottled: 0.18 }); return { alpha: 0.9 }; },
  skull: (ctx, s) => { paintSkull(ctx, false, s.c); return { alpha: 0.98, shade: 0.7 }; },
  skeleton: (ctx) => { paintSkull(ctx, true); return { alpha: 0.9 }; },
  zombie: (ctx) => { paintSkin(ctx, '#7d9670', { mottled: 0.45, eyes: '#2a1a22', lips: 'rgba(60,30,40,0.8)', scars: true, veins: '#3a2a3a' }); return { alpha: 0.82 }; },
  vampire: (ctx) => { paintSkin(ctx, '#ece8ee', { eyes: '#3a1a2a', veins: '#5a7ab0', lips: 'rgba(130,0,22,0.92)' }); return { alpha: 0.72 }; },
  demon: (ctx, s) => { paintSkin(ctx, '#a8121f', { mottled: 0.2, eyes: '#1a0004', cracks: s.c ?? '#ff7a1a', lips: 'rgba(20,0,4,0.9)' }); return { alpha: 0.85 }; },
  ghost: (ctx) => { paintSkin(ctx, '#e6eefc', { eyes: '#1a2236' }); return { alpha: 0.72 }; },
  witch: (ctx) => { paintSkin(ctx, '#5aa04e', { mottled: 0.15, eyes: '#2a1a3a', lips: 'rgba(30,10,40,0.9)' }); return { alpha: 0.78 }; },
  snowman: (ctx) => { paintSkin(ctx, '#ffffff', { blush: '#ff8fa3' }); return { alpha: 0.82 }; },
  frost: (ctx) => { paintFrost(ctx); return { alpha: 0.95, feather: 6 }; },
  scales: (ctx, s) => { paintScales(ctx, s.c ?? '#1f6a44', s.c2 ?? '#39FF88'); return { alpha: 0.95 }; },
  cyber: (ctx, s) => { paintCyber(ctx, s.c ?? '#00A6FF'); return { alpha: 0.97, feather: 6 }; },
  neon: (ctx, s) => { paintNeon(ctx, s.c ?? '#00A6FF', s.c2 ?? '#39FF88'); return { alpha: 1, shade: 0, feather: 4 }; },
  reaper: (ctx) => { paintSkin(ctx, '#0a0c14', { eyes: '#000000' }); return { alpha: 0.72, shade: 0.5 }; },
};

export const SKIN_STYLES = Object.keys(PAINTERS);

export function skinTexture(spec: SkinSpec): SkinTexture | null {
  const painter = PAINTERS[spec.s];
  if (!painter) return null;
  const key = `${spec.s}|${spec.c ?? ''}|${spec.c2 ?? ''}|${spec.c3 ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  seed = 1 + key.length * 7919;
  const r = painter(ctx, spec);
  finish(ctx, r.feather ?? 10);
  const tex: SkinTexture = { canvas, eyes: r.eyes ?? true, mouth: r.mouth ?? true, alpha: r.alpha ?? 0.92, shade: r.shade ?? 1 };
  if (cache.size > 12) cache.delete(cache.keys().next().value as string);
  cache.set(key, tex);
  return tex;
}
