/**
 * Filters Studio — face pose.
 *
 * Every face effect draws in a "face frame": origin between the eyes, x to the
 * viewer's right, y down, rotated with the head (roll), and 1 unit = face width.
 * A FacePose holds that transform plus the landmarks the effects need, already
 * converted into face units, so effects follow the face without knowing about
 * MediaPipe. Synthetic poses (thumbnails, camera-off preview) use the same shape.
 */

export interface Pt { x: number; y: number }

export interface FacePose {
  /** Canvas pixel position of the face-frame origin (between the eyes). */
  x: number;
  y: number;
  /** Face width in canvas pixels (1 face unit). */
  w: number;
  /** Head roll in radians. */
  roll: number;
  /** Head turn, −1 (looking to the viewer's left) … 1. */
  yaw: number;
  /** 0 closed … 1 wide open. */
  jaw: number;
  blinkL: number;
  blinkR: number;
  /** Landmarks in face units. "L"/"R" are as seen on screen. */
  eyeL: Pt;
  eyeR: Pt;
  eyeW: number;
  nose: Pt;
  mouth: Pt;
  mouthW: number;
  lipTop: Pt;
  lipBottom: Pt;
  chin: Pt;
  forehead: Pt;
  cheekL: Pt;
  cheekR: Pt;
  browL: Pt;
  browR: Pt;
  templeL: Pt;
  templeR: Pt;
  /** Face outline, clockwise from the top of the forehead. */
  oval: Pt[];
  /** All 468 mesh landmarks in canvas pixels (x0,y0,x1,y1…), for textured masks. */
  mesh?: Float32Array;
}

// MediaPipe Face Mesh indices.
export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const I = {
  eyeA1: 33, eyeA2: 133, eyeATop: 159, eyeABot: 145,
  eyeB1: 362, eyeB2: 263, eyeBTop: 386, eyeBBot: 374,
  cheekA: 234, cheekB: 454, nose: 1, chin: 152, forehead: 10,
  mouthA: 61, mouthB: 291, lipTop: 13, lipBot: 14,
  paintA: 50, paintB: 280, browA: 105, browB: 334, templeA: 54, templeB: 284,
};

type Raw = { x: number; y: number }[];

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Smooths landmark jitter between frames. One smoother per tracked face slot.
 */
export class LandmarkSmoother {
  private prev: Map<number, Float32Array> = new Map();
  reset() { this.prev.clear(); }
  smooth(slot: number, pts: Pt[]): Pt[] {
    const n = Math.min(pts.length, 478);
    const p = this.prev.get(slot);
    const cur = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { cur[i * 2] = pts[i].x; cur[i * 2 + 1] = pts[i].y; }
    if (p && p.length === cur.length) {
      // Large moves follow quickly; small ones are damped (anchor: nose bridge).
      const move = Math.hypot(cur[336] - p[336], cur[337] - p[337]);
      const a = clamp(0.35 + move * 18, 0.35, 0.9);
      for (let i = 0; i < cur.length; i++) cur[i] = p[i] + (cur[i] - p[i]) * a;
    }
    this.prev.set(slot, cur);
    const out: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) out[i] = { x: cur[i * 2], y: cur[i * 2 + 1] };
    return out;
  }
}

/**
 * Builds a pose from normalized MediaPipe landmarks drawn onto a W×H canvas.
 * `mirror` flips x (front camera preview is shown mirrored).
 */
export function poseFromLandmarks(lm: Raw, W: number, H: number, mirror: boolean): FacePose {
  const P = (i: number): Pt => ({ x: (mirror ? 1 - lm[i].x : lm[i].x) * W, y: lm[i].y * H });
  let eA = mid(P(I.eyeA1), P(I.eyeA2));
  let eB = mid(P(I.eyeB1), P(I.eyeB2));
  let openA = dist(P(I.eyeATop), P(I.eyeABot)) / Math.max(1, dist(P(I.eyeA1), P(I.eyeA2)));
  let openB = dist(P(I.eyeBTop), P(I.eyeBBot)) / Math.max(1, dist(P(I.eyeB1), P(I.eyeB2)));
  let cA = P(I.cheekA), cB = P(I.cheekB), pA = P(I.paintA), pB = P(I.paintB), bA = P(I.browA), bB = P(I.browB), tA = P(I.templeA), tB = P(I.templeB);
  // "L" is whichever is on the left of the screen.
  if (eA.x > eB.x) {
    [eA, eB] = [eB, eA]; [openA, openB] = [openB, openA]; [cA, cB] = [cB, cA];
    [pA, pB] = [pB, pA]; [bA, bB] = [bB, bA]; [tA, tB] = [tB, tA];
  }
  const o = mid(eA, eB);
  const w = Math.max(8, dist(cA, cB));
  const roll = Math.atan2(eB.y - eA.y, eB.x - eA.x);
  const cos = Math.cos(-roll), sin = Math.sin(-roll);
  const L = (p: Pt): Pt => { const dx = p.x - o.x, dy = p.y - o.y; return { x: (dx * cos - dy * sin) / w, y: (dx * sin + dy * cos) / w }; };
  const eyeL = L(eA), eyeR = L(eB), cheekL = L(cA), cheekR = L(cB), nose = L(P(I.nose));
  const lipTop = L(P(I.lipTop)), lipBottom = L(P(I.lipBot));
  const forehead = L(P(I.forehead)), chin = L(P(I.chin));
  const faceH = Math.max(0.5, chin.y - forehead.y);
  const blink = (open: number) => clamp(1 - (open - 0.12) / 0.16);
  return {
    x: o.x, y: o.y, w, roll,
    yaw: clamp((nose.x - (cheekL.x + cheekR.x) / 2) / 0.32, -1, 1),
    jaw: clamp((dist(lipTop, lipBottom) / faceH - 0.025) / 0.17),
    blinkL: blink(openA), blinkR: blink(openB),
    eyeL, eyeR, eyeW: Math.max(0.08, dist(L(P(I.eyeA1)), L(P(I.eyeA2)))),
    nose, mouth: mid(lipTop, lipBottom), mouthW: dist(L(P(I.mouthA)), L(P(I.mouthB))),
    lipTop, lipBottom, chin, forehead, cheekL: L(pA), cheekR: L(pB), browL: L(bA), browR: L(bB),
    templeL: L(tA), templeR: L(tB),
    oval: FACE_OVAL.map(i => L(P(i))),
    mesh: (() => { const m = new Float32Array(936); for (let i = 0; i < 468; i++) { const q = P(i); m[i * 2] = q.x; m[i * 2 + 1] = q.y; } return m; })(),
  };
}

/**
 * A synthetic, front-facing pose for thumbnails and the camera-off preview.
 */
export function syntheticPose(x: number, y: number, w: number, opts: { roll?: number; jaw?: number; blink?: number; yaw?: number } = {}): FacePose {
  const oval: Pt[] = [];
  for (let i = 0; i < FACE_OVAL.length; i++) {
    const a = -Math.PI / 2 + (i / FACE_OVAL.length) * Math.PI * 2;
    const ry = Math.sin(a) > 0 ? 0.74 : 0.62;
    const rx = Math.sin(a) > 0 ? 0.47 - Math.sin(a) * 0.08 : 0.5;
    oval.push({ x: Math.cos(a) * rx, y: 0.1 + Math.sin(a) * ry });
  }
  const jaw = opts.jaw ?? 0;
  return {
    x, y, w, roll: opts.roll ?? 0, yaw: opts.yaw ?? 0, jaw, blinkL: opts.blink ?? 0, blinkR: opts.blink ?? 0,
    eyeL: { x: -0.2, y: 0 }, eyeR: { x: 0.2, y: 0 }, eyeW: 0.17,
    nose: { x: 0, y: 0.3 }, mouth: { x: 0, y: 0.52 + jaw * 0.05 }, mouthW: 0.3,
    lipTop: { x: 0, y: 0.5 }, lipBottom: { x: 0, y: 0.54 + jaw * 0.12 },
    chin: { x: 0, y: 0.84 }, forehead: { x: 0, y: -0.52 },
    cheekL: { x: -0.27, y: 0.3 }, cheekR: { x: 0.27, y: 0.3 },
    browL: { x: -0.21, y: -0.12 }, browR: { x: 0.21, y: -0.12 },
    templeL: { x: -0.36, y: -0.38 }, templeR: { x: 0.36, y: -0.38 },
    oval,
  };
}
