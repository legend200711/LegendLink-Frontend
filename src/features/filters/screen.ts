/**
 * Filters Studio — full-frame effects (colour grades, particles, frames, text)
 * and procedural background scenes.
 */
import {
  TAU, boltPath, cloverPath, ellipse, glow, hash, heartPath, leafPath, noGlow, noise, rgba, snowflakePath, starPath, stateOf,
  type Fx, type Layer, type SceneKind,
} from './fx';

interface P2 { x: number; y: number; vx: number; vy: number; r: number; rot: number; vr: number; c: number; seed: number; life: number }

const PARTICLE_DEFAULTS: Record<string, { n: number; dir: 'down' | 'up' | 'float' | 'across' }> = {
  embers: { n: 40, dir: 'up' }, snow: { n: 70, dir: 'down' }, confetti: { n: 60, dir: 'down' }, sparkles: { n: 34, dir: 'float' },
  hearts: { n: 22, dir: 'up' }, leaves: { n: 22, dir: 'down' }, petals: { n: 34, dir: 'down' }, clovers: { n: 22, dir: 'down' },
  eggs: { n: 14, dir: 'down' }, bubbles: { n: 24, dir: 'up' }, stars: { n: 40, dir: 'float' }, fireflies: { n: 26, dir: 'float' },
  ash: { n: 46, dir: 'up' }, bats: { n: 7, dir: 'across' }, butterflies: { n: 9, dir: 'float' }, ravens: { n: 6, dir: 'across' },
  coins: { n: 18, dir: 'down' }, rain: { n: 90, dir: 'down' }, ice: { n: 30, dir: 'down' }, notes: { n: 14, dir: 'up' },
};

function spawn(kind: string, initial: boolean): P2 {
  const d = PARTICLE_DEFAULTS[kind]?.dir ?? 'down';
  const s = Math.random();
  const base: P2 = { x: Math.random(), y: initial ? Math.random() : d === 'down' ? -0.05 : d === 'up' ? 1.05 : Math.random(), vx: 0, vy: 0, r: 0, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 3, c: Math.floor(Math.random() * 3), seed: s, life: 0 };
  switch (kind) {
    case 'snow': return { ...base, vy: 0.06 + s * 0.08, r: 0.003 + s * 0.006 };
    case 'ice': return { ...base, vy: 0.07 + s * 0.05, r: 0.008 + s * 0.01 };
    case 'rain': return { ...base, vy: 0.9 + s * 0.4, vx: -0.05, r: 0.002 };
    case 'confetti': return { ...base, vy: 0.12 + s * 0.12, vx: (Math.random() - 0.5) * 0.05, r: 0.006 + s * 0.006, vr: (Math.random() - 0.5) * 10 };
    case 'embers': case 'ash': return { ...base, vy: -(0.06 + s * 0.12), vx: (Math.random() - 0.5) * 0.03, r: 0.002 + s * 0.004 };
    case 'hearts': case 'notes': return { ...base, vy: -(0.05 + s * 0.06), r: 0.012 + s * 0.016 };
    case 'bubbles': return { ...base, vy: -(0.04 + s * 0.05), r: 0.008 + s * 0.016 };
    case 'leaves': case 'petals': case 'clovers': case 'coins': return { ...base, vy: 0.05 + s * 0.06, vx: 0.01, r: 0.01 + s * 0.012 };
    case 'eggs': return { ...base, vy: 0.04 + s * 0.04, r: 0.016 + s * 0.01 };
    case 'bats': case 'ravens': return { ...base, x: initial ? Math.random() : -0.1, y: 0.05 + Math.random() * 0.4, vx: 0.08 + s * 0.08, r: 0.018 + s * 0.016 };
    default: return { ...base, vx: (Math.random() - 0.5) * 0.02, vy: (Math.random() - 0.5) * 0.02, r: 0.004 + s * 0.008 };
  }
}

function particles(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const kind = l.s ?? 'sparkles';
  const cols = [l.c ?? '#00A6FF', l.c2 ?? '#54D6FF', l.c3 ?? '#39FF88'];
  const target = Math.round((PARTICLE_DEFAULTS[kind]?.n ?? 30) * (l.n ?? 1) * (fx.lite ? 0.45 : 1) * (0.35 + 0.65 * fx.k));
  const list = stateOf<P2[]>(fx, 'p', () => Array.from({ length: target }, () => spawn(kind, true)));
  while (list.length < target) list.push(spawn(kind, false));
  if (list.length > target) list.length = target;
  const U = Math.min(W, H);
  for (let i = 0; i < list.length; i++) {
    const q = list[i];
    q.life += fx.dt;
    const sway = kind === 'snow' || kind === 'leaves' || kind === 'petals' || kind === 'hearts' || kind === 'clovers' ? Math.sin(fx.t * 1.5 + q.seed * 20) * 0.03 : 0;
    q.x += (q.vx + sway) * fx.dt; q.y += q.vy * fx.dt; q.rot += q.vr * fx.dt;
    if (kind === 'fireflies' || kind === 'sparkles' || kind === 'stars' || kind === 'butterflies') { q.vx += (Math.random() - 0.5) * 0.02 * fx.dt * 10; q.vy += (Math.random() - 0.5) * 0.02 * fx.dt * 10; q.vx *= 0.99; q.vy *= 0.99; }
    if (q.y > 1.08 || q.y < -0.08 || q.x > 1.12 || q.x < -0.12) list[i] = spawn(kind, false);
  }
  const lighter = ['embers', 'sparkles', 'stars', 'fireflies', 'bubbles'].includes(kind);
  ctx.save();
  if (lighter) ctx.globalCompositeOperation = 'lighter';
  for (const q of list) {
    const x = q.x * W, y = q.y * H, r = q.r * U;
    const col = cols[q.c];
    const tw = 0.5 + 0.5 * Math.sin(fx.t * 4 + q.seed * 30);
    switch (kind) {
      case 'snow': case 'ash': {
        ctx.fillStyle = kind === 'ash' ? rgba('#1a1f2b', 0.7) : rgba('#ffffff', 0.85);
        ellipse(ctx, x, y, r, r); ctx.fill(); break;
      }
      case 'rain': ctx.strokeStyle = rgba('#a9d8ff', 0.5); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + U * 0.03); ctx.stroke(); break;
      case 'ice': ctx.strokeStyle = rgba('#E8FBFF', 0.85); ctx.lineWidth = Math.max(1, r * 0.15); snowflakePath(ctx, x, y, r); ctx.stroke(); break;
      case 'embers': {
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
        g.addColorStop(0, rgba('#ffffff', 0.9)); g.addColorStop(0.3, rgba(col, 0.7 * tw + 0.2)); g.addColorStop(1, rgba(col, 0));
        ctx.fillStyle = g; ellipse(ctx, x, y, r * 4, r * 4); ctx.fill(); break;
      }
      case 'confetti': ctx.save(); ctx.translate(x, y); ctx.rotate(q.rot); ctx.scale(1, Math.cos(q.rot * 2)); ctx.fillStyle = col; ctx.fillRect(-r, -r * 0.5, r * 2, r); ctx.restore(); break;
      case 'sparkles': case 'stars': ctx.fillStyle = rgba(col, 0.35 + 0.65 * tw); starPath(ctx, x, y, r * (0.6 + tw), 4, 0.25, q.rot * 0.2); ctx.fill(); break;
      case 'fireflies': { const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3); g.addColorStop(0, rgba(col, tw)); g.addColorStop(1, rgba(col, 0)); ctx.fillStyle = g; ellipse(ctx, x, y, r * 3, r * 3); ctx.fill(); break; }
      case 'hearts': ctx.fillStyle = rgba(col, 0.85); heartPath(ctx, x, y, r * 2); ctx.fill(); break;
      case 'notes': ctx.fillStyle = rgba(col, 0.85); ctx.font = `${r * 3}px system-ui`; ctx.fillText(q.seed > 0.5 ? '♪' : '♫', x, y); break;
      case 'bubbles': ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 1.2; ellipse(ctx, x, y, r, r); ctx.stroke(); ctx.fillStyle = rgba('#ffffff', 0.5); ellipse(ctx, x - r * 0.3, y - r * 0.3, r * 0.2, r * 0.2); ctx.fill(); break;
      case 'leaves': case 'petals': ctx.fillStyle = rgba(col, 0.9); leafPath(ctx, x, y, r * (kind === 'petals' ? 0.8 : 1.3), q.rot); ctx.fill(); break;
      case 'clovers': ctx.fillStyle = rgba(col, 0.9); ctx.save(); ctx.translate(x, y); ctx.rotate(q.rot * 0.3); cloverPath(ctx, 0, 0, r * 1.4); ctx.fill(); ctx.restore(); break;
      case 'coins': ctx.fillStyle = '#ffd34d'; ellipse(ctx, x, y, r * Math.abs(Math.cos(q.rot)) + 1, r); ctx.fill(); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 1; ctx.stroke(); break;
      case 'eggs': {
        ctx.fillStyle = col; ellipse(ctx, x, y, r * 0.75, r, q.rot * 0.2); ctx.fill();
        ctx.strokeStyle = rgba('#ffffff', 0.8); ctx.lineWidth = Math.max(1, r * 0.15); ctx.beginPath(); ctx.moveTo(x - r * 0.7, y); ctx.lineTo(x + r * 0.7, y); ctx.stroke(); break;
      }
      case 'bats': case 'ravens': case 'butterflies': {
        const flap = Math.sin(fx.t * (kind === 'butterflies' ? 12 : 9) + q.seed * 10) * 0.7;
        ctx.save(); ctx.translate(x, y); ctx.scale(r, r);
        ctx.fillStyle = kind === 'butterflies' ? rgba(col, 0.85) : '#04060b';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-0.6, -0.8 * flap - 0.3, -1.4, -0.2 * flap); ctx.quadraticCurveTo(-0.6, 0.2, 0, 0.15);
        ctx.quadraticCurveTo(0.6, 0.2, 1.4, -0.2 * flap); ctx.quadraticCurveTo(0.6, -0.8 * flap - 0.3, 0, 0); ctx.fill();
        ctx.restore(); break;
      }
    }
  }
  ctx.restore();
}

function fireworks(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const cols = [l.c ?? '#00A6FF', l.c2 ?? '#39FF88', l.c3 ?? '#ffd34d', '#ff4f8b', '#ffffff'];
  type Burst = { x: number; y: number; t: number; c: string; n: number; seed: number };
  const st = stateOf(fx, 'fw', () => ({ bursts: [] as Burst[], next: 0 }));
  if (fx.t > st.next) {
    st.bursts.push({ x: 0.15 + Math.random() * 0.7, y: 0.1 + Math.random() * 0.35, t: fx.t, c: cols[Math.floor(Math.random() * cols.length)], n: fx.lite ? 18 : 30, seed: Math.random() * 100 });
    st.next = fx.t + (0.5 + Math.random() * 0.9) / (0.5 + fx.k);
  }
  st.bursts = st.bursts.filter(b => fx.t - b.t < 1.8);
  const U = Math.min(W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const b of st.bursts) {
    const age = fx.t - b.t, f = age / 1.8;
    const R = U * 0.18 * (1 - Math.pow(1 - Math.min(1, age / 0.8), 3));
    for (let i = 0; i < b.n; i++) {
      const a = (i / b.n) * TAU + b.seed;
      const x = b.x * W + Math.cos(a) * R, y = b.y * H + Math.sin(a) * R + age * age * U * 0.05;
      ctx.fillStyle = rgba(b.c, (1 - f) * 0.95);
      ellipse(ctx, x, y, U * 0.005, U * 0.005); ctx.fill();
      ctx.strokeStyle = rgba(b.c, (1 - f) * 0.35); ctx.lineWidth = U * 0.003;
      ctx.beginPath(); ctx.moveTo(b.x * W + Math.cos(a) * R * 0.6, b.y * H + Math.sin(a) * R * 0.6); ctx.lineTo(x, y); ctx.stroke();
    }
  }
  ctx.restore();
}

function balloons(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const cols = [l.c ?? '#00A6FF', l.c2 ?? '#39FF88', l.c3 ?? '#ff4f8b', '#ffd34d'];
  const n = fx.lite ? 5 : 8;
  const U = Math.min(W, H);
  for (let i = 0; i < n; i++) {
    const speed = 0.06 + hash(i) * 0.05;
    const y = 1.15 - ((fx.t * speed + hash(i * 7)) % 1.35);
    const x = (i + 0.5) / n + Math.sin(fx.t * 0.8 + i) * 0.02;
    const r = U * (0.045 + hash(i * 3) * 0.02);
    const px = x * W, py = y * H;
    ctx.strokeStyle = rgba('#ffffff', 0.6); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(px, py + r * 1.2); ctx.quadraticCurveTo(px + Math.sin(fx.t * 2 + i) * r * 0.5, py + r * 2.5, px, py + r * 4); ctx.stroke();
    const g = ctx.createRadialGradient(px - r * 0.35, py - r * 0.4, r * 0.1, px, py, r * 1.2);
    g.addColorStop(0, rgba('#ffffff', 0.85)); g.addColorStop(0.25, cols[i % 4]); g.addColorStop(1, rgba(cols[i % 4], 0.85));
    ctx.fillStyle = g; ellipse(ctx, px, py, r, r * 1.2); ctx.fill();
    ctx.fillStyle = cols[i % 4]; ctx.beginPath(); ctx.moveTo(px - r * 0.15, py + r * 1.25); ctx.lineTo(px + r * 0.15, py + r * 1.25); ctx.lineTo(px, py + r * 1.12); ctx.closePath(); ctx.fill();
  }
}

function frame(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#39FF88', style = l.s ?? 'neon';
  const U = Math.min(W, H), m = U * 0.035;
  ctx.save();
  if (style === 'neon' || style === 'birthday') {
    ctx.globalCompositeOperation = 'lighter';
    ctx.shadowColor = c; ctx.shadowBlur = fx.lite ? 8 : U * 0.03;
    ctx.strokeStyle = rgba(c, 0.95); ctx.lineWidth = U * 0.008;
    ctx.beginPath(); ctx.roundRect(m, m, W - m * 2, H - m * 2, U * 0.04); ctx.stroke();
    ctx.strokeStyle = rgba(c2, 0.7); ctx.lineWidth = U * 0.003; ctx.shadowColor = c2;
    ctx.beginPath(); ctx.roundRect(m * 1.6, m * 1.6, W - m * 3.2, H - m * 3.2, U * 0.03); ctx.stroke();
    const dash = (fx.t * 120) % 60;
    ctx.setLineDash([U * 0.02, U * 0.06]); ctx.lineDashOffset = -dash;
    ctx.strokeStyle = rgba('#ffffff', 0.8); ctx.lineWidth = U * 0.004;
    ctx.beginPath(); ctx.roundRect(m, m, W - m * 2, H - m * 2, U * 0.04); ctx.stroke();
  } else if (style === 'hearts' || style === 'snow' || style === 'stars' || style === 'clover' || style === 'leaves' || style === 'flowers') {
    const per = Math.round((W + H) / (U * 0.07));
    for (let i = 0; i < per; i++) {
      const f = i / per, perim = 2 * (W + H), d = f * perim;
      let x: number, y: number;
      if (d < W) { x = d; y = m; } else if (d < W + H) { x = W - m; y = d - W; } else if (d < 2 * W + H) { x = W - (d - W - H); y = H - m; } else { x = m; y = H - (d - 2 * W - H); }
      const s = U * 0.028 * (1 + 0.15 * Math.sin(fx.t * 3 + i));
      ctx.fillStyle = i % 2 ? c : c2;
      if (style === 'hearts') { heartPath(ctx, x, y, s * 1.4); ctx.fill(); }
      else if (style === 'snow') { ctx.strokeStyle = i % 2 ? c : c2; ctx.lineWidth = Math.max(1, U * 0.003); snowflakePath(ctx, x, y, s); ctx.stroke(); }
      else if (style === 'clover') { cloverPath(ctx, x, y, s * 1.2); ctx.fill(); }
      else if (style === 'leaves') { leafPath(ctx, x, y, s, i + fx.t * 0.3); ctx.fill(); }
      else if (style === 'flowers') { for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; ellipse(ctx, x + Math.cos(a) * s * 0.5, y + Math.sin(a) * s * 0.5, s * 0.4, s * 0.4); ctx.fill(); } ctx.fillStyle = '#fff3a8'; ellipse(ctx, x, y, s * 0.3, s * 0.3); ctx.fill(); }
      else { starPath(ctx, x, y, s); ctx.fill(); }
    }
  } else if (style === 'film') {
    ctx.fillStyle = 'rgba(0,0,0,0.85)';
    ctx.fillRect(0, 0, W, H * 0.07); ctx.fillRect(0, H * 0.93, W, H * 0.07);
  } else if (style === 'round') {
    const g = ctx.createRadialGradient(W / 2, H / 2, U * 0.38, W / 2, H / 2, U * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.7, rgba(c, 0.25)); g.addColorStop(1, rgba(c2, 0.85));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = rgba('#ffffff', 0.5); ctx.lineWidth = U * 0.006;
    ellipse(ctx, W / 2, H / 2, U * 0.46, U * 0.46); ctx.stroke();
  }
  ctx.restore();
}

function text(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  if (!l.text) return;
  const c = l.c ?? '#00A6FF', c2 = l.c2 ?? '#ffffff';
  const U = Math.min(W, H);
  const size = U * 0.075 * (l.n ?? 1);
  ctx.save();
  ctx.font = `800 ${size}px "Space Grotesk", system-ui, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const y = l.s === 'bottom' ? H - U * 0.16 : U * 0.13;
  const pulse = 0.75 + 0.25 * Math.sin(fx.t * 3);
  ctx.shadowColor = c; ctx.shadowBlur = fx.lite ? 8 : U * 0.03 * pulse;
  ctx.lineWidth = Math.max(2, size * 0.08); ctx.strokeStyle = rgba(c, 0.95);
  ctx.strokeText(l.text, W / 2, y);
  ctx.fillStyle = c2; ctx.fillText(l.text, W / 2, y);
  ctx.restore();
}

function scanlines(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  ctx.save();
  ctx.fillStyle = rgba(l.c ?? '#00A6FF', 0.06 + 0.06 * fx.k);
  for (let y = (fx.t * 40) % 6; y < H; y += 6) ctx.fillRect(0, y, W, 1.5);
  // Occasional glitch slice.
  if (!fx.lite && hash(Math.floor(fx.t * 6)) > 0.82) {
    const y = hash(Math.floor(fx.t * 6) + 3) * H * 0.9, h = H * 0.04, dx = (hash(Math.floor(fx.t * 6) + 5) - 0.5) * W * 0.06;
    ctx.drawImage(ctx.canvas, 0, y, W, h, dx, y, W, h);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = rgba(l.c2 ?? '#39FF88', 0.15); ctx.fillRect(0, y, W, h);
  }
  ctx.restore();
}

function flash(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const seed = Math.floor(fx.t * 2.5);
  if (hash(seed) < 0.78) return;
  const f = (fx.t * 2.5) % 1;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = rgba(l.c ?? '#bfe8ff', (1 - f) * 0.35 * fx.k);
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = rgba('#ffffff', (1 - f) * 0.9); ctx.lineWidth = Math.max(1.5, Math.min(W, H) * 0.004);
  ctx.shadowColor = l.c ?? '#bfe8ff'; ctx.shadowBlur = 20;
  const x = hash(seed + 1) * W;
  boltPath(ctx, { x, y: 0 }, { x: x + (hash(seed + 2) - 0.5) * W * 0.3, y: H * (0.4 + hash(seed + 4) * 0.3) }, seed, 0.2, 9);
  ctx.stroke();
  ctx.restore();
}

function flare(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const c = l.c ?? '#ffcf7a';
  const x = W * 0.85, y = H * 0.1, U = Math.min(W, H);
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 0, x, y, U * 0.55);
  g.addColorStop(0, rgba('#ffffff', 0.7 * fx.k)); g.addColorStop(0.15, rgba(c, 0.45 * fx.k)); g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 1; i <= 4; i++) {
    const f = i / 5, px = x + (W / 2 - x) * f * 2, py = y + (H / 2 - y) * f * 2;
    ctx.fillStyle = rgba(c, 0.12 * fx.k); ellipse(ctx, px, py, U * 0.03 * i, U * 0.03 * i); ctx.fill();
  }
  ctx.restore();
}

function aurora(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  const cols = [l.c ?? '#39FF88', l.c2 ?? '#00A6FF', l.c3 ?? '#a66bff'];
  ctx.save(); ctx.globalCompositeOperation = 'screen';
  for (let b = 0; b < 3; b++) {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) {
      const x = (i / 24) * W, y = H * (0.12 + b * 0.07) + noise(i * 0.4 + fx.t * 0.5 + b * 3) * H * 0.05;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    for (let i = 24; i >= 0; i--) {
      const x = (i / 24) * W, y = H * (0.3 + b * 0.07) + noise(i * 0.3 + fx.t * 0.4 + b) * H * 0.06;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(0, H * 0.1, 0, H * 0.45);
    g.addColorStop(0, rgba(cols[b], 0)); g.addColorStop(0.5, rgba(cols[b], 0.35 * fx.k)); g.addColorStop(1, rgba(cols[b], 0));
    ctx.fillStyle = g; ctx.fill();
  }
  ctx.restore();
}

export function drawScreenLayer(fx: Fx, l: Layer) {
  const { ctx, W, H } = fx;
  ctx.save();
  try {
    switch (l.k) {
      case 'grade': {
        ctx.globalCompositeOperation = (l.s ?? 'soft-light') as GlobalCompositeOperation;
        ctx.globalAlpha = (l.n ?? 0.5) * fx.k;
        if (l.c2) {
          const g = ctx.createLinearGradient(0, 0, 0, H);
          g.addColorStop(0, l.c ?? '#00A6FF'); g.addColorStop(1, l.c2);
          ctx.fillStyle = g;
        } else ctx.fillStyle = l.c ?? '#00A6FF';
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'vignette': {
        const U = Math.max(W, H);
        const g = ctx.createRadialGradient(W / 2, H * 0.45, U * 0.25, W / 2, H / 2, U * 0.75);
        g.addColorStop(0, rgba(l.c ?? '#000000', 0)); g.addColorStop(1, rgba(l.c ?? '#000000', (l.n ?? 0.7) * fx.k));
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'particles': particles(fx, l); break;
      case 'fireworks': fireworks(fx, l); break;
      case 'balloons': balloons(fx, l); break;
      case 'frame': frame(fx, l); break;
      case 'text': text(fx, l); break;
      case 'scanlines': scanlines(fx, l); break;
      case 'flash': flash(fx, l); break;
      case 'flare': flare(fx, l); break;
      case 'aurora': aurora(fx, l); break;
    }
  } finally { ctx.restore(); }
}

// ─── Background scenes ───────────────────────────────────────────────────────

const sceneCache = new Map<string, HTMLCanvasElement>();

function tree(ctx: CanvasRenderingContext2D, x: number, base: number, h: number, color: string, bare: boolean) {
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineCap = 'round';
  if (bare) {
    const branch = (x0: number, y0: number, len: number, a: number, w: number, d: number) => {
      const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      if (d > 0) { branch(x1, y1, len * 0.7, a - 0.45 - hash(x0 + d) * 0.3, w * 0.65, d - 1); branch(x1, y1, len * 0.72, a + 0.4 + hash(y0 + d) * 0.3, w * 0.65, d - 1); }
    };
    branch(x, base, h * 0.35, -Math.PI / 2, h * 0.05, 5);
  } else {
    for (let i = 0; i < 4; i++) {
      const y = base - h * 0.2 - i * h * 0.2, w = h * (0.32 - i * 0.06);
      ctx.beginPath(); ctx.moveTo(x - w, y + h * 0.12); ctx.lineTo(x, y - h * 0.2); ctx.lineTo(x + w, y + h * 0.12); ctx.closePath(); ctx.fill();
    }
    ctx.fillRect(x - h * 0.03, base - h * 0.2, h * 0.06, h * 0.2);
  }
}

function paintStaticScene(kind: SceneKind, W: number, H: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d') as CanvasRenderingContext2D;
  const U = Math.min(W, H);
  const sky = (stops: string[]) => { const g = ctx.createLinearGradient(0, 0, 0, H); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); };
  const hills = (color: string, y: number, amp: number, seed: number) => {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, H);
    for (let i = 0; i <= 20; i++) ctx.lineTo((i / 20) * W, H * y + noise(i * 0.6 + seed) * H * amp);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  };
  const stars = (n: number, maxY: number) => { for (let i = 0; i < n; i++) { ctx.fillStyle = rgba('#ffffff', 0.3 + hash(i * 9) * 0.7); ellipse(ctx, hash(i) * W, hash(i * 3.3) * H * maxY, U * 0.0018 * (1 + hash(i * 5)), U * 0.0018 * (1 + hash(i * 5))); ctx.fill(); } };
  switch (kind) {
    case 'haunted-forest': {
      sky(['#04060f', '#0b1530', '#10233f']);
      stars(80, 0.5);
      const g = ctx.createRadialGradient(W * 0.72, H * 0.2, 0, W * 0.72, H * 0.2, U * 0.3);
      g.addColorStop(0, '#f2f7ff'); g.addColorStop(0.25, '#cfe3ff'); g.addColorStop(0.3, rgba('#54D6FF', 0.35)); g.addColorStop(1, rgba('#54D6FF', 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      hills('#081426', 0.75, 0.04, 1);
      for (let i = 0; i < 7; i++) tree(ctx, (i / 6) * W + (hash(i) - 0.5) * W * 0.1, H * (0.85 + hash(i * 2) * 0.1), H * (0.5 + hash(i * 4) * 0.35), '#03050b', true);
      hills('#02040a', 0.9, 0.03, 4);
      break;
    }
    case 'christmas-tree': {
      sky(['#1a0b14', '#2a1020', '#0c1a14']);
      ctx.fillStyle = rgba('#ffcf7a', 0.06); for (let i = 0; i < 30; i++) { ellipse(ctx, hash(i) * W, hash(i * 2) * H, U * 0.04, U * 0.04); ctx.fill(); }
      const x = W * 0.8, base = H * 0.98, h = H * 0.85;
      tree(ctx, x, base, h, '#0f4d2a', false);
      for (let i = 0; i < 26; i++) { const yy = base - h * (0.2 + hash(i) * 0.65), spread = (base - yy) / h; ctx.fillStyle = ['#ff3b4f', '#ffd34d', '#54D6FF', '#ffffff'][i % 4]; ellipse(ctx, x + (hash(i * 3) - 0.5) * h * 0.55 * (1 - spread * 0.8), yy, U * 0.012, U * 0.012); ctx.fill(); }
      ctx.fillStyle = '#ffd34d'; starPath(ctx, x, base - h * 1.0, U * 0.05); ctx.fill();
      ctx.fillStyle = '#3a2416'; ctx.fillRect(0, H * 0.9, W, H * 0.1);
      [['#d6202f', 0.62], ['#1f6fd8', 0.7], ['#39c45a', 0.9]].forEach(([c, xx], i) => { ctx.fillStyle = c as string; ctx.fillRect(W * (xx as number), H * (0.88 - i * 0.01), U * 0.1, U * 0.09); ctx.fillStyle = '#ffd34d'; ctx.fillRect(W * (xx as number) + U * 0.045, H * (0.88 - i * 0.01), U * 0.012, U * 0.09); });
      break;
    }
    case 'ice-kingdom': {
      sky(['#020b1c', '#0a3058', '#3fa9e8']);
      stars(50, 0.4);
      for (let i = 0; i < 9; i++) {
        const x = (i / 8) * W, h = H * (0.35 + hash(i) * 0.4), w = W * 0.05;
        const g = ctx.createLinearGradient(x, H, x, H - h);
        g.addColorStop(0, rgba('#bfefff', 0.95)); g.addColorStop(1, rgba('#54D6FF', 0.5));
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w, H); ctx.lineTo(x, H - h); ctx.lineTo(x + w, H); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba('#ffffff', 0.6); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, H - h); ctx.lineTo(x + w * 0.3, H); ctx.stroke();
      }
      hills(rgba('#e8fbff', 0.9), 0.92, 0.02, 2);
      break;
    }
    case 'winter-wonderland': {
      sky(['#0a1430', '#24407a', '#6d8cc8']);
      stars(60, 0.45);
      hills('#c9dcf2', 0.72, 0.05, 3);
      for (let i = 0; i < 8; i++) tree(ctx, (i / 7) * W, H * (0.8 + hash(i) * 0.08), H * (0.25 + hash(i * 3) * 0.15), '#123a2c', false);
      hills('#eef5ff', 0.86, 0.04, 6);
      break;
    }
    case 'party': {
      sky(['#07031a', '#140a33', '#05020f']);
      for (let i = 0; i < 40; i++) { const c = ['#00A6FF', '#39FF88', '#ff4fd8', '#ffd34d'][i % 4]; const g = ctx.createRadialGradient(hash(i) * W, hash(i * 2) * H, 0, hash(i) * W, hash(i * 2) * H, U * (0.03 + hash(i * 3) * 0.05)); g.addColorStop(0, rgba(c, 0.5)); g.addColorStop(1, rgba(c, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
      break;
    }
    case 'portal': case 'lair': case 'storm': {
      sky(kind === 'lair' ? ['#02030a', '#0a1028', '#05070f'] : kind === 'storm' ? ['#05070f', '#18233a', '#0a0f1e'] : ['#010208', '#06102a', '#010208']);
      stars(kind === 'storm' ? 0 : 70, 0.6);
      if (kind === 'lair') {
        ctx.fillStyle = '#04060e';
        ctx.beginPath(); ctx.moveTo(0, H); for (let i = 0; i <= 8; i++) ctx.lineTo((i / 8) * W, H * (0.45 + (i % 2) * 0.2 + hash(i) * 0.1)); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#dfe9ff'; ellipse(ctx, W * 0.25, H * 0.18, U * 0.07, U * 0.07); ctx.fill();
      }
      break;
    }
    case 'beach': {
      sky(['#2a1a5c', '#ff6f61', '#ffcf7a']);
      ctx.fillStyle = '#fff3c4'; ellipse(ctx, W * 0.5, H * 0.55, U * 0.12, U * 0.12); ctx.fill();
      const g = ctx.createLinearGradient(0, H * 0.58, 0, H);
      g.addColorStop(0, '#1f6fd8'); g.addColorStop(1, '#06305c');
      ctx.fillStyle = g; ctx.fillRect(0, H * 0.58, W, H * 0.42);
      ctx.fillStyle = '#e8c48a'; ctx.beginPath(); ctx.moveTo(0, H); ctx.quadraticCurveTo(W * 0.5, H * 0.8, W, H); ctx.fill();
      [[0.08, 1], [0.92, -1]].forEach(([x, s]) => { ctx.strokeStyle = '#1a1208'; ctx.lineWidth = U * 0.02; ctx.beginPath(); ctx.moveTo(W * x, H); ctx.quadraticCurveTo(W * x + s * U * 0.05, H * 0.7, W * x + s * U * 0.02, H * 0.4); ctx.stroke(); ctx.fillStyle = '#1a1208'; for (let i = 0; i < 6; i++) { leafPath(ctx, W * x + s * U * 0.02 + Math.cos(i) * U * 0.1, H * 0.4 + Math.sin(i * 2) * U * 0.03, U * 0.1, i * 1.05); ctx.fill(); } });
      break;
    }
    case 'meadow': {
      sky(['#6ec3ff', '#bfe6ff', '#f2fbff']);
      ctx.fillStyle = rgba('#ffffff', 0.9); [[0.2, 0.15], [0.7, 0.1], [0.5, 0.25]].forEach(([x, y]) => { for (let i = 0; i < 4; i++) { ellipse(ctx, W * x + i * U * 0.05, H * y + (i % 2) * U * 0.02, U * 0.06, U * 0.04); ctx.fill(); } });
      hills('#7ccf6b', 0.62, 0.05, 2); hills('#4fae4a', 0.75, 0.04, 5);
      for (let i = 0; i < 70; i++) { ctx.fillStyle = ['#ff7ab8', '#ffd34d', '#ffffff', '#a66bff'][i % 4]; ellipse(ctx, hash(i) * W, H * (0.78 + hash(i * 2) * 0.22), U * 0.007, U * 0.007); ctx.fill(); }
      break;
    }
    case 'autumn': {
      sky(['#3a1a2e', '#c4520a', '#ffb347']);
      hills('#7a2e0a', 0.7, 0.05, 1);
      for (let i = 0; i < 7; i++) {
        const x = (i / 6) * W, h = H * (0.4 + hash(i) * 0.2);
        ctx.fillStyle = '#2a1208'; ctx.fillRect(x - U * 0.012, H - h * 0.6, U * 0.024, h * 0.6);
        for (let k = 0; k < 6; k++) { ctx.fillStyle = ['#e8641a', '#ffb000', '#b3261e'][k % 3]; ellipse(ctx, x + (hash(i * 9 + k) - 0.5) * U * 0.2, H - h * 0.65 - hash(k + i) * h * 0.25, U * 0.08, U * 0.07); ctx.fill(); }
      }
      hills('#5a2a0a', 0.9, 0.03, 4);
      break;
    }
    case 'aurora': case 'night-sky': {
      sky(['#010312', '#06123a', '#0a1f3f']);
      stars(160, 0.8);
      hills('#03060f', 0.85, 0.05, 7);
      break;
    }
    case 'city': {
      sky(['#05020f', '#1a0a3a', '#0a2a5c']);
      stars(40, 0.3);
      for (let i = 0; i < 16; i++) {
        const w = W / 14, x = i * w * 0.95 - w * 0.2, h = H * (0.3 + hash(i) * 0.4);
        ctx.fillStyle = '#060a18'; ctx.fillRect(x, H - h, w * 0.9, h);
        for (let r = 0; r < h / (U * 0.03); r++) for (let c = 0; c < 3; c++) if (hash(i * 100 + r * 7 + c) > 0.55) { ctx.fillStyle = ['#00A6FF', '#ff4fd8', '#39FF88', '#ffd34d'][(i + r) % 4]; ctx.globalAlpha = 0.7; ctx.fillRect(x + w * (0.12 + c * 0.25), H - h + r * U * 0.03 + U * 0.01, w * 0.14, U * 0.012); ctx.globalAlpha = 1; }
      }
      break;
    }
    case 'throne': {
      sky(['#02040c', '#081426', '#02040c']);
      for (let i = 0; i < 4; i++) {
        const x = W * (0.08 + i * 0.28);
        const g = ctx.createLinearGradient(x, 0, x + W * 0.08, 0);
        g.addColorStop(0, '#060c1a'); g.addColorStop(0.5, '#0f1e3a'); g.addColorStop(1, '#060c1a');
        ctx.fillStyle = g; ctx.fillRect(x, H * 0.1, W * 0.08, H * 0.9);
      }
      ctx.fillStyle = '#0a1530'; ctx.fillRect(0, H * 0.86, W, H * 0.14);
      ctx.fillStyle = '#1b2d5a'; ctx.beginPath(); ctx.moveTo(W * 0.3, H); ctx.lineTo(W * 0.32, H * 0.22); ctx.quadraticCurveTo(W * 0.5, H * 0.05, W * 0.68, H * 0.22); ctx.lineTo(W * 0.7, H); ctx.closePath(); ctx.fill();
      break;
    }
    case 'hearts': {
      sky(['#2a0418', '#6b0f3a', '#ff6f9f']);
      for (let i = 0; i < 26; i++) { ctx.fillStyle = rgba(['#ff4f8b', '#ffb3cf', '#ff2d55'][i % 3], 0.3 + hash(i) * 0.4); heartPath(ctx, hash(i * 2) * W, hash(i * 5) * H, U * (0.04 + hash(i * 3) * 0.08)); ctx.fill(); }
      break;
    }
  }
  return cv;
}

export function drawScene(fx: Fx, kind: SceneKind) {
  const { ctx, W, H, t } = fx;
  const key = `${kind}:${W}x${H}`;
  let cv = sceneCache.get(key);
  if (!cv) {
    if (sceneCache.size > 6) sceneCache.clear();
    cv = paintStaticScene(kind, W, H);
    sceneCache.set(key, cv);
  }
  ctx.drawImage(cv, 0, 0);
  const U = Math.min(W, H);
  ctx.save();
  // Animated touches.
  if (kind === 'portal') {
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (fx.lite ? 6 : 12); i++) {
      const r = U * (0.12 + i * 0.05), a = t * (1.2 - i * 0.05) + i;
      ctx.strokeStyle = rgba(i % 3 ? '#00A6FF' : '#39FF88', 0.5 - i * 0.03); ctx.lineWidth = U * 0.012;
      ctx.beginPath(); ctx.ellipse(W / 2, H * 0.42, r * 1.3, r, 0, a, a + Math.PI * 1.3); ctx.stroke();
    }
  } else if (kind === 'party') {
    ctx.globalCompositeOperation = 'lighter';
    ['#00A6FF', '#ff4fd8', '#39FF88'].forEach((c, i) => {
      const a = Math.sin(t * 0.8 + i * 2) * 0.5;
      ctx.save(); ctx.translate(W * (0.2 + i * 0.3), 0); ctx.rotate(a);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, rgba(c, 0.45)); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-U * 0.02, 0); ctx.lineTo(U * 0.02, 0); ctx.lineTo(U * 0.25, H); ctx.lineTo(-U * 0.25, H); ctx.closePath(); ctx.fill();
      ctx.restore();
    });
  } else if (kind === 'haunted-forest') {
    ctx.fillStyle = rgba('#9fb8d8', 0.12);
    for (let i = 0; i < 4; i++) { const x = ((t * 0.02 * (i + 1) + i * 0.3) % 1.4 - 0.2) * W; ellipse(ctx, x, H * (0.78 + i * 0.04), W * 0.35, H * 0.05); ctx.fill(); }
  } else if (kind === 'aurora') {
    aurora(fx, { k: 'aurora' });
  } else if (kind === 'lair' || kind === 'throne') {
    ctx.globalCompositeOperation = 'lighter';
    [0.12, 0.88].forEach((x, i) => {
      glow(fx, '#00A6FF', 0.6);
      ctx.fillStyle = rgba('#00A6FF', 0.6);
      for (let k = 0; k < 3; k++) { ctx.beginPath(); const fx0 = W * x, fy = H * 0.55; const h = U * (0.08 + 0.03 * noise(t * 6 + k + i * 3)); ctx.moveTo(fx0 - U * 0.02, fy); ctx.quadraticCurveTo(fx0, fy - h * 1.4, fx0 + U * 0.02, fy); ctx.fill(); }
      noGlow(fx);
    });
  } else if (kind === 'storm') {
    flash(fx, { k: 'flash' });
  } else if (kind === 'beach') {
    ctx.strokeStyle = rgba('#ffffff', 0.35); ctx.lineWidth = U * 0.004;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); for (let x = 0; x <= W; x += W / 30) { const y = H * (0.62 + i * 0.07) + Math.sin(x * 0.02 + t * 1.5 + i) * U * 0.006; if (x) ctx.lineTo(x, y); else ctx.moveTo(x, y); } ctx.stroke(); }
  }
  ctx.restore();
}
