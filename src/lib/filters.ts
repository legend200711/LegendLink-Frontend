/**
 * Legends Hangout Filter Studio — client-side photo processing engine.
 *
 * Every filter is a real per-pixel transform over canvas ImageData (colour
 * grading, gradient maps, split toning, bloom, vignette, grain, chromatic
 * offset). Nothing here is a CSS filter or a static thumbnail. Photos only —
 * video filtering is intentionally not supported.
 */

export type FilterId =
  | 'electric-blue'
  | 'blue-flame'
  | 'midnight-shadow'
  | 'neon-green'
  | 'dark-storm'
  | 'ghost-glow'
  | 'raven'
  | 'legend-fire'
  | 'cyber-shadow'
  | 'ice-blue';

type RGB = [number, number, number]; // 0–255

interface FilterSpec {
  exposure?: number;
  temperature?: number; // −1 (cool) … 1 (warm)
  saturation?: number;
  contrast?: number;
  gradientMap?: { stops: [number, RGB][]; mix: number };
  shadows?: { color: RGB; amount: number };
  highlights?: { color: RGB; amount: number };
  fade?: number;
  vignette?: number;
  bloom?: { strength: number; threshold: number; tint: RGB };
  grain?: number;
  chroma?: number; // channel offset as a fraction of image width
}

export interface FilterDef {
  id: FilterId;
  name: string;
  description: string;
  swatch: [string, string];
}

export const FILTERS: FilterDef[] = [
  { id: 'electric-blue', name: 'Electric Blue', description: 'Crisp contrast with charged cobalt highlights.', swatch: ['#041434', '#38b6ff'] },
  { id: 'blue-flame', name: 'Blue Flame', description: 'Monochrome blue fire with a soft highlight glow.', swatch: ['#020418', '#6fe3ff'] },
  { id: 'midnight-shadow', name: 'Midnight Shadow', description: 'Deep, cool and moody with heavy vignetting.', swatch: ['#020308', '#2a3a66'] },
  { id: 'neon-green', name: 'Neon Green', description: 'Vivid emerald tones with a neon bloom.', swatch: ['#001a10', '#39e6a0'] },
  { id: 'dark-storm', name: 'Dark Storm', description: 'Desaturated steel tones, heavy contrast and grain.', swatch: ['#16191f', '#8a98a8'] },
  { id: 'ghost-glow', name: 'Ghost Glow', description: 'Faded, airy and luminous.', swatch: ['#3b4654', '#e6f6ff'] },
  { id: 'raven', name: 'Raven', description: 'High-contrast black and white with inky shadows.', swatch: ['#000000', '#d8dde4'] },
  { id: 'legend-fire', name: 'Legend Fire', description: 'Molten amber gradient with a warm glow.', swatch: ['#2a0400', '#ffb347'] },
  { id: 'cyber-shadow', name: 'Cyber Shadow', description: 'Magenta shadows, cyan highlights and RGB split.', swatch: ['#3a0a5a', '#00e5ff'] },
  { id: 'ice-blue', name: 'Ice Blue', description: 'Cool, bright and frosted.', swatch: ['#9fc4dd', '#f2fbff'] },
];

const SPECS: Record<FilterId, FilterSpec> = {
  'electric-blue': {
    contrast: 1.16, saturation: 1.12,
    gradientMap: { stops: [[0, [2, 6, 23]], [0.45, [16, 74, 170]], [0.75, [38, 156, 255]], [1, [205, 242, 255]]], mix: 0.42 },
    shadows: { color: [40, 70, 190], amount: 0.35 },
    vignette: 0.25,
  },
  'blue-flame': {
    contrast: 1.2,
    gradientMap: { stops: [[0, [0, 0, 6]], [0.3, [10, 25, 92]], [0.55, [25, 100, 255]], [0.8, [92, 212, 255]], [1, [236, 250, 255]]], mix: 0.86 },
    bloom: { strength: 0.6, threshold: 0.5, tint: [110, 180, 255] },
    vignette: 0.35,
  },
  'midnight-shadow': {
    exposure: 0.8, contrast: 1.28, saturation: 0.68, temperature: -0.4,
    shadows: { color: [30, 45, 120], amount: 0.5 },
    vignette: 0.6,
  },
  'neon-green': {
    saturation: 1.3, contrast: 1.14,
    gradientMap: { stops: [[0, [0, 10, 6]], [0.5, [10, 120, 70]], [0.8, [57, 230, 160]], [1, [222, 255, 236]]], mix: 0.5 },
    bloom: { strength: 0.32, threshold: 0.62, tint: [90, 255, 180] },
    vignette: 0.22,
  },
  'dark-storm': {
    exposure: 0.86, contrast: 1.42, saturation: 0.28, temperature: -0.25,
    shadows: { color: [70, 90, 120], amount: 0.4 },
    highlights: { color: [175, 195, 215], amount: 0.3 },
    vignette: 0.5, grain: 0.55,
  },
  'ghost-glow': {
    exposure: 1.08, contrast: 0.84, saturation: 0.45, fade: 0.6,
    highlights: { color: [190, 240, 255], amount: 0.35 },
    bloom: { strength: 0.75, threshold: 0.42, tint: [210, 240, 255] },
  },
  'raven': {
    exposure: 0.92, contrast: 1.48, saturation: 0,
    shadows: { color: [40, 48, 72], amount: 0.3 },
    vignette: 0.45, grain: 0.35,
  },
  'legend-fire': {
    saturation: 1.18, contrast: 1.15, temperature: 0.4,
    gradientMap: { stops: [[0, [8, 0, 0]], [0.3, [92, 12, 0]], [0.55, [224, 64, 10]], [0.8, [255, 179, 71]], [1, [255, 246, 218]]], mix: 0.6 },
    bloom: { strength: 0.36, threshold: 0.58, tint: [255, 150, 70] },
    vignette: 0.3,
  },
  'cyber-shadow': {
    contrast: 1.26, saturation: 1.2, chroma: 0.004,
    shadows: { color: [150, 20, 200], amount: 0.6 },
    highlights: { color: [0, 230, 255], amount: 0.5 },
    vignette: 0.35,
  },
  'ice-blue': {
    exposure: 1.1, contrast: 1.05, saturation: 0.74, temperature: -0.6, fade: 0.25,
    highlights: { color: [215, 240, 255], amount: 0.35 },
    bloom: { strength: 0.25, threshold: 0.68, tint: [205, 230, 255] },
  },
};

// ─── Canvas helpers ───────────────────────────────────────────────────────────

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
  return { canvas, ctx };
}

export async function loadImageFile(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  try {
    await img.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('This photo could not be decoded. Try a JPEG, PNG or WebP file.');
  }
  return img;
}

export function imageToData(img: HTMLImageElement, maxSide: number): ImageData {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const { ctx } = makeCanvas(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

export function dataToCanvas(data: ImageData, target?: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = target ?? document.createElement('canvas');
  if (canvas.width !== data.width) canvas.width = data.width;
  if (canvas.height !== data.height) canvas.height = data.height;
  canvas.getContext('2d')?.putImageData(data, 0, 0);
  return canvas;
}

/** Soft blurred copy used for bloom, produced by multi-step down/up sampling. */
function blurredCopy(src: ImageData): Uint8ClampedArray {
  const { width: w, height: h } = src;
  const base = makeCanvas(w, h);
  base.ctx.putImageData(src, 0, 0);
  const small = makeCanvas(Math.round(w / 6), Math.round(h / 6));
  small.ctx.imageSmoothingQuality = 'high';
  small.ctx.drawImage(base.canvas, 0, 0, small.canvas.width, small.canvas.height);
  const tiny = makeCanvas(Math.round(w / 20), Math.round(h / 20));
  tiny.ctx.imageSmoothingQuality = 'high';
  tiny.ctx.drawImage(small.canvas, 0, 0, tiny.canvas.width, tiny.canvas.height);
  const up = makeCanvas(w, h);
  up.ctx.imageSmoothingQuality = 'high';
  up.ctx.drawImage(tiny.canvas, 0, 0, w, h);
  up.ctx.globalAlpha = 0.5;
  up.ctx.drawImage(small.canvas, 0, 0, w, h);
  return up.ctx.getImageData(0, 0, w, h).data;
}

function buildGradientLut(stops: [number, RGB][]): Float32Array {
  const lut = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [p0, c0] = stops[k];
    const [p1, c1] = stops[k + 1];
    const f = p1 === p0 ? 0 : Math.min(1, Math.max(0, (t - p0) / (p1 - p0)));
    for (let ch = 0; ch < 3; ch++) lut[i * 3 + ch] = (c0[ch] + (c1[ch] - c0[ch]) * f) / 255;
  }
  return lut;
}

const softLight = (a: number, b: number) => (1 - 2 * b) * a * a + 2 * b * a;
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// ─── Core render ──────────────────────────────────────────────────────────────

/** Applies a filter at full strength and returns a new ImageData. */
export function renderFilter(src: ImageData, id: FilterId): ImageData {
  const spec = SPECS[id];
  const { width: w, height: h, data: s } = src;
  const out = new ImageData(w, h);
  const o = out.data;

  const exposure = spec.exposure ?? 1;
  const temp = (spec.temperature ?? 0) * 0.12;
  const sat = spec.saturation ?? 1;
  const con = spec.contrast ?? 1;
  const lut = spec.gradientMap ? buildGradientLut(spec.gradientMap.stops) : null;
  const lutMix = spec.gradientMap?.mix ?? 0;
  const sh = spec.shadows ? spec.shadows.color.map(c => c / 255) : null;
  const shAmt = spec.shadows?.amount ?? 0;
  const hi = spec.highlights ? spec.highlights.color.map(c => c / 255) : null;
  const hiAmt = spec.highlights?.amount ?? 0;
  const lift = (spec.fade ?? 0) * 0.2;
  const vig = spec.vignette ?? 0;
  const grain = (spec.grain ?? 0) * 0.09;
  const bloom = spec.bloom ? blurredCopy(src) : null;
  const bTint = spec.bloom ? spec.bloom.tint.map(c => c / 255) : [1, 1, 1];
  const bStrength = spec.bloom?.strength ?? 0;
  const bThreshold = spec.bloom?.threshold ?? 1;
  const chromaPx = spec.chroma ? Math.max(1, Math.round(w * spec.chroma)) : 0;
  const cxp = w / 2;
  const cyp = h / 2;
  const maxD = Math.sqrt(cxp * cxp + cyp * cyp);

  for (let y = 0; y < h; y++) {
    const row = y * w;
    const dy = y - cyp;
    for (let x = 0; x < w; x++) {
      const i = (row + x) * 4;
      let r: number;
      let g: number;
      let b: number;
      if (chromaPx) {
        r = s[(row + Math.min(w - 1, x + chromaPx)) * 4] / 255;
        g = s[i + 1] / 255;
        b = s[(row + Math.max(0, x - chromaPx)) * 4 + 2] / 255;
      } else {
        r = s[i] / 255;
        g = s[i + 1] / 255;
        b = s[i + 2] / 255;
      }

      // Exposure + white balance
      r *= exposure; g *= exposure; b *= exposure;
      r += temp; b -= temp; g += temp * 0.15;

      // Saturation
      let lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = lum + (r - lum) * sat;
      g = lum + (g - lum) * sat;
      b = lum + (b - lum) * sat;

      // Contrast
      r = (r - 0.5) * con + 0.5;
      g = (g - 0.5) * con + 0.5;
      b = (b - 0.5) * con + 0.5;
      r = clamp01(r); g = clamp01(g); b = clamp01(b);

      // Gradient map
      if (lut) {
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const li = Math.round(lum * 255) * 3;
        r += (lut[li] - r) * lutMix;
        g += (lut[li + 1] - g) * lutMix;
        b += (lut[li + 2] - b) * lutMix;
      }

      // Split toning (soft light, weighted by tonal range)
      if (sh || hi) {
        lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (sh) {
          const wS = (1 - lum) * (1 - lum) * shAmt;
          r += (softLight(r, sh[0]) - r) * wS;
          g += (softLight(g, sh[1]) - g) * wS;
          b += (softLight(b, sh[2]) - b) * wS;
        }
        if (hi) {
          const wH = lum * lum * hiAmt;
          r += (softLight(r, hi[0]) - r) * wH;
          g += (softLight(g, hi[1]) - g) * wH;
          b += (softLight(b, hi[2]) - b) * wH;
        }
      }

      // Fade (lifted blacks)
      if (lift) {
        r = lift + r * (1 - lift);
        g = lift + g * (1 - lift);
        b = lift + b * (1 - lift);
      }

      // Bloom (screen blend of thresholded blur)
      if (bloom) {
        const br = bloom[i] / 255;
        const bg = bloom[i + 1] / 255;
        const bb = bloom[i + 2] / 255;
        const bl = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
        const k = clamp01((bl - bThreshold) / (1 - bThreshold)) * bStrength;
        if (k > 0) {
          const gr = br * bTint[0] * k;
          const gg = bg * bTint[1] * k;
          const gb = bb * bTint[2] * k;
          r = 1 - (1 - r) * (1 - gr);
          g = 1 - (1 - g) * (1 - gg);
          b = 1 - (1 - b) * (1 - gb);
        }
      }

      // Vignette
      if (vig) {
        const dx = x - cxp;
        const d = Math.sqrt(dx * dx + dy * dy) / maxD;
        const t = clamp01((d - 0.35) / 0.65);
        const v = 1 - vig * t * t * (3 - 2 * t);
        r *= v; g *= v; b *= v;
      }

      // Film grain (deterministic, so previews are stable)
      if (grain) {
        let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        const noise = (((n ^ (n >>> 16)) & 1023) / 1023 - 0.5) * grain;
        r += noise; g += noise; b += noise;
      }

      o[i] = clamp01(r) * 255;
      o[i + 1] = clamp01(g) * 255;
      o[i + 2] = clamp01(b) * 255;
      o[i + 3] = s[i + 3];
    }
  }
  return out;
}

/** Linear blend between the original and the full-strength result (intensity slider). */
export function blendInto(target: ImageData, original: ImageData, filtered: ImageData, intensity: number): ImageData {
  const t = Math.min(1, Math.max(0, intensity));
  const o = target.data;
  const a = original.data;
  const b = filtered.data;
  for (let i = 0; i < o.length; i += 4) {
    o[i] = a[i] + (b[i] - a[i]) * t;
    o[i + 1] = a[i + 1] + (b[i + 1] - a[i + 1]) * t;
    o[i + 2] = a[i + 2] + (b[i + 2] - a[i + 2]) * t;
    o[i + 3] = a[i + 3];
  }
  return target;
}

export const EXPORT_MAX_SIDE = 3072;

/** Full-resolution export (capped at EXPORT_MAX_SIDE for memory safety on phones). */
export async function exportFiltered(
  img: HTMLImageElement,
  id: FilterId,
  intensity: number,
  mime: 'image/jpeg' | 'image/png' = 'image/jpeg',
): Promise<{ blob: Blob; width: number; height: number }> {
  // Yield so the UI can paint the "processing" state first.
  await new Promise(r => setTimeout(r, 30));
  const original = imageToData(img, EXPORT_MAX_SIDE);
  const filtered = renderFilter(original, id);
  const result = blendInto(filtered, original, filtered, intensity);
  const canvas = dataToCanvas(result);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, 0.92));
  if (!blob) throw new Error('Export failed. Your browser could not encode the image.');
  return { blob, width: result.width, height: result.height };
}

/** Small real-processed thumbnails for the filter picker. */
export function renderThumbnails(img: HTMLImageElement, size = 112): Record<FilterId, string> {
  const base = imageToData(img, size);
  const result = {} as Record<FilterId, string>;
  for (const f of FILTERS) {
    result[f.id] = dataToCanvas(renderFilter(base, f.id)).toDataURL('image/jpeg', 0.8);
  }
  return result;
}
