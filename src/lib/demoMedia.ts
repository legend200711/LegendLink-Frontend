/**
 * Procedurally generated media for DEMO MODE ONLY.
 * Artwork is inline SVG; audio is a synthesized WAV. No external hosts, so the
 * demo works offline and never fetches third-party content.
 */

export type ArtTheme = 'aurora' | 'city' | 'flame' | 'ocean' | 'neon' | 'peaks' | 'stage' | 'galaxy';

const PALETTES: Record<ArtTheme, [string, string, string, string]> = {
  aurora: ['#020814', '#0b3b5c', '#39e6a0', '#7ad7ff'],
  city: ['#04060d', '#121c3a', '#269cff', '#ffb347'],
  flame: ['#050208', '#1a0b3a', '#3d7bff', '#9ee7ff'],
  ocean: ['#010a14', '#06325a', '#2bb7d8', '#d9f6ff'],
  neon: ['#07030f', '#2a0b4a', '#ff3fb4', '#39e6a0'],
  peaks: ['#060a14', '#1b2a4a', '#6c8fc7', '#e6f0ff'],
  stage: ['#030306', '#200a2e', '#a78bfa', '#ffd166'],
  galaxy: ['#010104', '#0f1033', '#6b5bff', '#ffffff'],
};

function rand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export function demoArt(theme: ArtTheme, seed = 7, w = 720, h = 960): string {
  const [bg, mid, accent, light] = PALETTES[theme];
  const r = rand(seed * 97 + theme.length);
  const parts: string[] = [];
  parts.push(`<defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset=".65" stop-color="${mid}"/><stop offset="1" stop-color="${bg}"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${accent}" stop-opacity=".85"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>
    <radialGradient id="glow2" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${light}" stop-opacity=".7"/><stop offset="1" stop-color="${light}" stop-opacity="0"/></radialGradient>
  </defs><rect width="${w}" height="${h}" fill="url(#g)"/>`);

  for (let i = 0; i < 40; i++) {
    parts.push(`<circle cx="${(r() * w).toFixed(0)}" cy="${(r() * h * 0.6).toFixed(0)}" r="${(r() * 1.8 + 0.4).toFixed(1)}" fill="${light}" opacity="${(r() * 0.7 + 0.2).toFixed(2)}"/>`);
  }
  parts.push(`<ellipse cx="${w * (0.3 + r() * 0.4)}" cy="${h * (0.3 + r() * 0.2)}" rx="${w * 0.55}" ry="${h * 0.28}" fill="url(#glow)" opacity=".75"/>`);

  if (theme === 'city' || theme === 'neon') {
    let x = 0;
    while (x < w) {
      const bw = 40 + r() * 70;
      const bh = h * (0.18 + r() * 0.35);
      parts.push(`<rect x="${x.toFixed(0)}" y="${(h - bh).toFixed(0)}" width="${bw.toFixed(0)}" height="${bh.toFixed(0)}" fill="${bg}" opacity=".92"/>`);
      for (let k = 0; k < 6; k++) {
        parts.push(`<rect x="${(x + 6 + r() * (bw - 14)).toFixed(0)}" y="${(h - bh + 10 + r() * (bh - 30)).toFixed(0)}" width="5" height="7" fill="${r() > 0.5 ? accent : light}" opacity=".8"/>`);
      }
      x += bw + 4;
    }
  } else if (theme === 'peaks' || theme === 'aurora') {
    for (let layer = 0; layer < 3; layer++) {
      const base = h * (0.62 + layer * 0.1);
      let d = `M0 ${h} L0 ${base}`;
      for (let x = 0; x <= w; x += w / 6) d += ` L${x.toFixed(0)} ${(base - r() * h * 0.22).toFixed(0)}`;
      d += ` L${w} ${h} Z`;
      parts.push(`<path d="${d}" fill="${layer === 2 ? bg : mid}" opacity="${0.6 + layer * 0.18}"/>`);
    }
  } else if (theme === 'flame') {
    for (let k = 0; k < 7; k++) {
      const cx = w * (0.2 + r() * 0.6);
      const fh = h * (0.35 + r() * 0.3);
      parts.push(`<path d="M${cx - 60} ${h} C${cx - 90} ${h - fh * 0.5} ${cx - 10} ${h - fh * 0.7} ${cx} ${h - fh} C${cx + 15} ${h - fh * 0.6} ${cx + 90} ${h - fh * 0.45} ${cx + 60} ${h} Z" fill="${k % 2 ? accent : light}" opacity="${(0.25 + r() * 0.3).toFixed(2)}"/>`);
    }
  } else if (theme === 'ocean') {
    for (let k = 0; k < 6; k++) {
      const y = h * (0.6 + k * 0.07);
      parts.push(`<path d="M0 ${y} Q${w * 0.25} ${y - 30} ${w * 0.5} ${y} T${w} ${y} V${h} H0Z" fill="${k % 2 ? mid : accent}" opacity="${(0.18 + k * 0.08).toFixed(2)}"/>`);
    }
  } else if (theme === 'stage') {
    for (let k = 0; k < 5; k++) {
      const x = w * (0.1 + k * 0.2);
      parts.push(`<path d="M${x} 0 L${x - 120} ${h} L${x + 120} ${h} Z" fill="${k % 2 ? accent : light}" opacity=".12"/>`);
    }
    parts.push(`<rect y="${h * 0.82}" width="${w}" height="${h * 0.18}" fill="${bg}"/>`);
  } else if (theme === 'galaxy') {
    parts.push(`<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.45}" ry="${h * 0.12}" fill="url(#glow2)" transform="rotate(-24 ${w / 2} ${h / 2})"/>`);
  }
  parts.push(`<circle cx="${w * (0.2 + r() * 0.6)}" cy="${h * 0.22}" r="${w * 0.07}" fill="url(#glow2)"/>`);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${parts.join('')}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Synthesised ambient chord as a real, playable WAV (demo voice notes / audio moments). */
const audioCache = new Map<string, { url: string; size: number }>();

export function demoAudio(key: string, seconds = 6, root = 220): { url: string; size: number } {
  const cached = audioCache.get(key);
  if (cached) return cached;
  const rate = 16000;
  const n = Math.floor(rate * seconds);
  const buffer = new ArrayBuffer(44 + n * 2);
  const view = new DataView(buffer);
  const write = (o: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  write(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); write(8, 'WAVE');
  write(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, 'data'); view.setUint32(40, n * 2, true);
  const freqs = [root, root * 1.25, root * 1.5, root * 2];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const env = Math.min(1, t * 3) * Math.min(1, (seconds - t) * 2);
    const pulse = 0.6 + 0.4 * Math.sin(2 * Math.PI * 0.5 * t);
    let v = 0;
    freqs.forEach((f, k) => { v += Math.sin(2 * Math.PI * f * t + k) / (k + 1.5); });
    view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v * 0.32 * env * pulse)) * 32767, true);
  }
  const blob = new Blob([buffer], { type: 'audio/wav' });
  const result = { url: URL.createObjectURL(blob), size: blob.size };
  audioCache.set(key, result);
  return result;
}
