/**
 * Filters Studio — render engine.
 *
 * Draws the camera (or a neutral preview figure when the camera is off) onto a
 * canvas, runs on-device face tracking / segmentation, and composites the
 * selected filter's layers on top. The same canvas is used for photos and as
 * the video-recording source, so what you see is exactly what you capture.
 */
import type { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';
import { FACE_KINDS, clamp, ellipse, rgba, type Fx, type Layer } from './fx';
import { drawFaceLayer } from './face';
import { drawScene, drawScreenLayer } from './screen';
import { LandmarkSmoother, poseFromLandmarks, syntheticPose, type FacePose } from './pose';
import { loadFaceTracker, loadSegmenter, segmentInto } from './tracker';
import { meshRenderer, syntheticMesh } from './facemesh';
import { skinTexture } from './textures';
import type { FilterDef } from './catalog';

export type LoadState = 'off' | 'loading' | 'ready' | 'error';

export interface EngineStatus {
  tracking: LoadState;
  segmentation: LoadState;
  faces: number;
  /** True when the preview figure is shown because no camera is running. */
  preview: boolean;
}

export const needsFace = (def: FilterDef | null) => !!def?.layers.some(l => FACE_KINDS.has(l.k));

export function prefersLowPower(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 3;
}

const easeOutBack = (x: number) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

interface FrameOptions {
  def: FilterDef | null;
  poses: FacePose[];
  t: number;
  dt: number;
  k: number;
  lite: boolean;
  appear: number;
  states: Record<string, unknown>[];
  /** Camera frame that lights textured masks (null: flat lighting). */
  light?: HTMLVideoElement | null;
  mirror?: boolean;
  /** Draws the person/background base (camera or preview figure). */
  base: (ctx: CanvasRenderingContext2D, W: number, H: number, sceneBehind: boolean) => void;
}

/** Composites one frame of a filter. Shared by the live engine and thumbnails. */
export function renderFrame(ctx: CanvasRenderingContext2D, W: number, H: number, o: FrameOptions) {
  const fx: Fx = { ctx, W, H, t: o.t, dt: o.dt, k: o.k, lite: o.lite, u: Math.min(W, H), st: {} };
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (o.def?.scene) {
    drawScene(fx, o.def.scene);
    o.base(ctx, W, H, true);
  } else {
    o.base(ctx, W, H, false);
  }
  ctx.restore();
  if (!o.def) return;
  const drawOne = (layer: Layer, i: number, sub: string) => {
    if (FACE_KINDS.has(layer.k)) {
      o.poses.forEach((pose, fi) => {
        const key = `f${fi}${sub}`;
        const st = o.states[i] as Record<string, Record<string, unknown>>;
        st[key] ??= {};
        const f: Fx = { ...fx, u: pose.w * o.appear, st: st[key] };
        ctx.save();
        ctx.translate(pose.x, pose.y);
        ctx.rotate(pose.roll);
        ctx.scale(pose.w * o.appear, pose.w * o.appear);
        drawFaceLayer(f, pose, layer, key);
        ctx.restore();
      });
    } else {
      const st = o.states[i] as Record<string, Record<string, unknown>>;
      if (sub) { st[sub] ??= {}; drawScreenLayer({ ...fx, st: st[sub] }, layer); }
      else drawScreenLayer({ ...fx, st: o.states[i] as Record<string, unknown> }, layer);
    }
  };
  o.def.layers.forEach((layer: Layer, i) => {
    o.states[i] ??= {};
    if (layer.k === 'skin') {
      if (!o.poses.length) return;
      const r = meshRenderer();
      const tex = r ? skinTexture({ s: layer.s ?? '', c: layer.c, c2: layer.c2, c3: layer.c3 }) : null;
      if (r && tex) {
        try {
          r.render(W, H, o.poses.map(p => p.mesh ?? syntheticMesh(p)), tex.canvas, {
            light: o.light ?? null, mirror: !!o.mirror, eyes: tex.eyes, mouth: tex.mouth, shade: tex.shade,
            alpha: tex.alpha * (0.45 + 0.55 * o.k) * Math.min(1, o.appear),
          });
          ctx.drawImage(r.canvas, 0, 0);
          return;
        } catch (err) { console.warn('[Filters Studio] Textured mask failed:', err); }
      }
      (layer.fb ?? []).forEach((f, j) => drawOne(f, i, `fb${j}`));
      return;
    }
    drawOne(layer, i, '');
  });
  // Transformation burst when a filter is switched on.
  if (o.appear < 1 && o.def) {
    const a = 1 - o.appear;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgba(o.def.accent, a * 0.9);
    ctx.lineWidth = Math.max(2, Math.min(W, H) * 0.01);
    ctx.shadowColor = o.def.accent; ctx.shadowBlur = 24;
    const targets = o.poses.length ? o.poses.map(p => ({ x: p.x, y: p.y + p.w * 0.1, r: p.w })) : [{ x: W / 2, y: H / 2, r: Math.min(W, H) * 0.4 }];
    targets.forEach(tg => { ellipse(ctx, tg.x, tg.y, tg.r * (0.4 + o.appear * 1.1), tg.r * (0.5 + o.appear * 1.3)); ctx.stroke(); });
    ctx.restore();
  }
}

/** Neutral preview figure used when the camera is off and for thumbnails. */
export function drawFigure(ctx: CanvasRenderingContext2D, W: number, H: number, pose: FacePose, sceneBehind: boolean) {
  if (!sceneBehind) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#081426'); g.addColorStop(1, '#050914');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const r = ctx.createRadialGradient(W / 2, H * 0.4, 0, W / 2, H * 0.4, Math.max(W, H) * 0.6);
    r.addColorStop(0, 'rgba(0,166,255,0.18)'); r.addColorStop(1, 'rgba(0,166,255,0)');
    ctx.fillStyle = r; ctx.fillRect(0, 0, W, H);
  }
  ctx.save();
  ctx.translate(pose.x, pose.y);
  ctx.rotate(pose.roll);
  ctx.scale(pose.w, pose.w);
  // Shoulders.
  const s = ctx.createLinearGradient(0, 0.9, 0, 2.2);
  s.addColorStop(0, '#13284a'); s.addColorStop(1, '#0a1630');
  ctx.fillStyle = s;
  ctx.beginPath(); ctx.moveTo(-1.3, 2.6); ctx.quadraticCurveTo(-1.25, 1.15, -0.3, 1.0); ctx.lineTo(0.3, 1.0); ctx.quadraticCurveTo(1.25, 1.15, 1.3, 2.6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1a3358'; ctx.fillRect(-0.17, 0.62, 0.34, 0.45);
  // Head.
  const h = ctx.createRadialGradient(-0.12, -0.1, 0.1, 0, 0.1, 0.8);
  h.addColorStop(0, '#3a5a86'); h.addColorStop(1, '#1a2f52');
  ctx.fillStyle = h;
  ctx.beginPath(); ctx.ellipse(0, 0.1, 0.5, 0.74, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(84,214,255,0.45)'; ctx.lineWidth = 0.012; ctx.stroke();
  // Hair cap.
  ctx.fillStyle = '#0d1a30';
  ctx.beginPath(); ctx.ellipse(0, -0.25, 0.52, 0.42, 0, Math.PI * 1.02, Math.PI * 1.98); ctx.fill();
  // Simple features so eye/mouth effects have context.
  ctx.fillStyle = '#0a1426';
  [pose.eyeL, pose.eyeR].forEach((e, i) => { ellipse(ctx, e.x, e.y, 0.065, 0.03 * Math.max(0.15, 1 - (i ? pose.blinkR : pose.blinkL))); ctx.fill(); });
  ctx.strokeStyle = 'rgba(10,20,38,0.8)'; ctx.lineWidth = 0.014;
  ctx.beginPath(); ctx.moveTo(-0.02, 0.15); ctx.lineTo(-0.04, 0.3); ctx.lineTo(0.02, 0.31); ctx.stroke();
  ctx.fillStyle = '#0a1426';
  ellipse(ctx, pose.mouth.x, pose.mouth.y, pose.mouthW * 0.45, 0.012 + pose.jaw * 0.07); ctx.fill();
  ctx.restore();
}

export interface EngineCallbacks {
  onStatus: (s: EngineStatus) => void;
  onSlow?: () => void;
}

export class FilterEngine {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private video: HTMLVideoElement | null = null;
  private mirror = true;
  private def: FilterDef | null = null;
  private k = 0.85;
  private lite = false;
  private raf = 0;
  private running = false;
  private t0 = performance.now();
  private last = performance.now();
  private appearAt = 0;
  private states: Record<string, unknown>[] = [];
  private poses: FacePose[] = [];
  private smoother = new LandmarkSmoother();
  private landmarker: FaceLandmarker | null = null;
  private segmenter: ImageSegmenter | null = null;
  private mask = document.createElement('canvas');
  private person = document.createElement('canvas');
  private hasMask = false;
  private lastVideoTime = -1;
  private lastTs = 0;
  private frame = 0;
  private status: EngineStatus = { tracking: 'off', segmentation: 'off', faces: 0, preview: true };
  private slowFrames = 0;
  private slowReported = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, private cb: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true } as CanvasRenderingContext2DSettings);
    if (!ctx) throw new Error('Canvas 2D is not available.');
    this.ctx = ctx;
  }

  private setStatus(patch: Partial<EngineStatus>) {
    const next = { ...this.status, ...patch };
    if (next.tracking !== this.status.tracking || next.segmentation !== this.status.segmentation || next.faces !== this.status.faces || next.preview !== this.status.preview) {
      this.status = next;
      this.cb.onStatus(next);
    }
  }

  setSource(video: HTMLVideoElement | null, mirror: boolean) {
    this.video = video;
    this.mirror = mirror;
    this.smoother.reset();
    this.poses = [];
    this.lastVideoTime = -1;
    this.hasMask = false;
    this.setStatus({ preview: !video, faces: 0 });
    this.ensureModels();
  }

  setFilter(def: FilterDef | null) {
    if (def?.id === this.def?.id) return;
    this.def = def;
    this.states = [];
    this.appearAt = this.now();
    this.ensureModels();
  }

  setIntensity(k: number) { this.k = clamp(k); }

  setLite(lite: boolean) {
    if (lite === this.lite) return;
    this.lite = lite;
    this.slowFrames = 0;
    this.landmarker = null; // Reload with the matching face count.
    this.setStatus({ tracking: 'off' });
    this.ensureModels();
  }

  private now() { return (performance.now() - this.t0) / 1000; }

  private ensureModels() {
    if (this.disposed || !this.video) return;
    if (needsFace(this.def) || this.def?.scene) {
      if (!this.landmarker && this.status.tracking !== 'loading' && this.status.tracking !== 'error') {
        this.setStatus({ tracking: 'loading' });
        const want = this.lite ? 1 : 2;
        loadFaceTracker(want).then(lm => {
          if (this.disposed) return;
          this.landmarker = lm;
          this.setStatus({ tracking: 'ready' });
        }).catch(err => {
          console.warn('[Filters Studio] Face tracking unavailable:', err);
          this.setStatus({ tracking: 'error' });
        });
      }
    }
    if (this.def?.scene && !this.segmenter && this.status.segmentation !== 'loading' && this.status.segmentation !== 'error') {
      this.setStatus({ segmentation: 'loading' });
      loadSegmenter().then(seg => {
        if (this.disposed) return;
        this.segmenter = seg;
        this.setStatus({ segmentation: 'ready' });
      }).catch(err => {
        console.warn('[Filters Studio] Background segmentation unavailable:', err);
        this.setStatus({ segmentation: 'error' });
      });
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = () => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(tick);
      try { this.render(); } catch (err) { console.warn('[Filters Studio] Frame failed:', err); }
    };
    this.raf = requestAnimationFrame(tick);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  dispose() {
    this.stop();
    this.disposed = true;
    this.video = null;
  }

  /** Size the canvas to the source (capped for performance). */
  private fit(): { W: number; H: number } {
    const v = this.video;
    const max = this.lite ? 720 : 1280;
    let W = 720, H = 960;
    if (v && v.videoWidth && v.videoHeight) {
      const s = Math.min(1, max / Math.max(v.videoWidth, v.videoHeight));
      W = Math.round(v.videoWidth * s); H = Math.round(v.videoHeight * s);
    } else {
      // Preview figure: match the on-screen shape so nothing is cropped.
      const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
      W = this.lite ? 540 : 720;
      H = cw > 0 && ch > 0 ? Math.round(Math.min(2.2, Math.max(0.5, ch / cw)) * W) : Math.round(W * 4 / 3);
    }
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    return { W, H };
  }

  private detect(W: number, H: number) {
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    if (v.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = v.currentTime;
    this.frame++;
    let ts = performance.now();
    if (ts <= this.lastTs) ts = this.lastTs + 1;
    this.lastTs = ts;
    const wantFace = needsFace(this.def) || !!this.def?.scene;
    if (this.landmarker && wantFace && (!this.lite || this.frame % 2 === 0)) {
      try {
        const res = this.landmarker.detectForVideo(v, ts);
        const faces = res.faceLandmarks ?? [];
        this.poses = faces.map((lm, i) => poseFromLandmarks(this.smoother.smooth(i, lm), W, H, this.mirror));
        if (!faces.length) this.smoother.reset();
        this.setStatus({ faces: faces.length });
      } catch (err) {
        console.warn('[Filters Studio] Face tracking stopped:', err);
        this.landmarker = null;
        this.poses = [];
        this.setStatus({ tracking: 'error', faces: 0 });
      }
    } else if (!wantFace) {
      this.poses = [];
    }
    if (this.segmenter && this.def?.scene && this.frame % (this.lite ? 3 : 1) === 0) {
      try { this.hasMask = segmentInto(this.segmenter, v, ts + 0.5, this.mask); }
      catch (err) {
        console.warn('[Filters Studio] Segmentation stopped:', err);
        this.segmenter = null; this.hasMask = false;
        this.setStatus({ segmentation: 'error' });
      }
    }
  }

  private drawVideo(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const v = this.video as HTMLVideoElement;
    ctx.save();
    if (this.mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, W, H);
    ctx.restore();
  }

  private render() {
    const nowMs = performance.now();
    const dt = Math.min(0.1, (nowMs - this.last) / 1000);
    this.last = nowMs;
    // Performance watchdog: suggest low-power mode on sustained slow frames.
    if (!this.lite && dt > 0.06) { if (++this.slowFrames > 90 && !this.slowReported) { this.slowReported = true; this.cb.onSlow?.(); } }
    else this.slowFrames = Math.max(0, this.slowFrames - 1);
    const t = this.now();
    const { W, H } = this.fit();
    const v = this.video;
    const live = !!v && v.readyState >= 2 && !!v.videoWidth;
    let poses = this.poses;
    if (live) this.detect(W, H), poses = this.poses;
    else {
      const blink = (t % 3.7) < 0.14 ? 1 : 0;
      const jawPhase = t % 6;
      const jaw = jawPhase > 3 && jawPhase < 4.4 ? Math.sin(((jawPhase - 3) / 1.4) * Math.PI) * 0.7 : 0;
      poses = [syntheticPose(W / 2 + Math.sin(t * 0.7) * W * 0.02, H * 0.42, Math.min(W * 0.36, H * 0.28), { roll: Math.sin(t * 0.9) * 0.07, blink, jaw })];
    }
    const appear = easeOutBack(clamp((t - this.appearAt) / 0.65));
    const ctx = this.ctx;
    renderFrame(ctx, W, H, {
      def: this.def, poses, t, dt, k: this.k, lite: this.lite, appear, states: this.states,
      light: live ? v : null, mirror: this.mirror,
      base: (c, w, h, sceneBehind) => {
        if (!live) { drawFigure(c, w, h, poses[0], sceneBehind); return; }
        if (!sceneBehind) { this.drawVideo(c, w, h); return; }
        // Person over the scene: segmentation mask when ready, soft oval around the face otherwise.
        const pc = this.person;
        if (pc.width !== w || pc.height !== h) { pc.width = w; pc.height = h; }
        const p = pc.getContext('2d') as CanvasRenderingContext2D;
        p.globalCompositeOperation = 'source-over';
        p.clearRect(0, 0, w, h);
        this.drawVideo(p, w, h);
        p.globalCompositeOperation = 'destination-in';
        if (this.hasMask) {
          p.save();
          if (this.mirror) { p.translate(w, 0); p.scale(-1, 1); }
          p.drawImage(this.mask, 0, 0, w, h);
          p.restore();
        } else {
          const f = poses[0];
          const cx = f ? f.x : w / 2, cy = f ? f.y + f.w * 0.5 : h * 0.5, r = f ? f.w * 1.5 : Math.min(w, h) * 0.45;
          const g = p.createRadialGradient(cx, cy, r * 0.55, cx, cy, r);
          g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          p.fillStyle = g; p.fillRect(0, 0, w, h);
        }
        c.drawImage(pc, 0, 0);
      },
    });
    if (!live) this.setStatus({ faces: 0 });
  }

  /** Current frame as a JPEG. */
  snapshot(): Promise<Blob | null> {
    return new Promise(resolve => this.canvas.toBlob(b => resolve(b), 'image/jpeg', 0.92));
  }
}

/** Renders a filter thumbnail (preview figure) into a small canvas. */
export function renderThumbnail(def: FilterDef, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width, H = canvas.height;
  const pose = syntheticPose(W / 2, H * 0.47, W * 0.44, { jaw: 0.35 });
  const states: Record<string, unknown>[] = [];
  // A few simulated frames so particles and breath have content.
  for (let i = 0; i < 6; i++) {
    ctx.clearRect(0, 0, W, H);
    renderFrame(ctx, W, H, {
      def, poses: [pose], t: 1.1 + i / 30, dt: 1 / 30, k: 0.9, lite: false, appear: 1, states,
      base: (c, w, h, sceneBehind) => drawFigure(c, w, h, pose, sceneBehind),
    });
  }
}
