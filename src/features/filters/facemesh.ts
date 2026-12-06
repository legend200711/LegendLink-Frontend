/**
 * Filters Studio — textured face masks.
 *
 * Wraps a painted texture over the 468-point face mesh with WebGL, so the mask
 * stretches with every expression. The texture is lit by the live camera image
 * (relative to the face's average brightness), so real shadows, highlights and
 * skin detail come through and the mask looks part of the face, not pasted on.
 * Eye and inner-mouth triangles are skipped, so real eyes and mouth show through.
 */
import { MESH_TRIANGLES, MESH_UV } from './meshData';
import type { FacePose } from './pose';

const EYE_L = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const EYE_R = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const LIPS_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];

function holeFilter(eyes: boolean, mouth: boolean): Uint16Array {
  const sets: Set<number>[] = [];
  if (eyes) sets.push(new Set(EYE_L), new Set(EYE_R));
  if (mouth) sets.push(new Set(LIPS_IN));
  if (!sets.length) return MESH_TRIANGLES;
  const out: number[] = [];
  for (let i = 0; i < MESH_TRIANGLES.length; i += 3) {
    const a = MESH_TRIANGLES[i], b = MESH_TRIANGLES[i + 1], c = MESH_TRIANGLES[i + 2];
    if (sets.some(s => s.has(a) && s.has(b) && s.has(c))) continue;
    out.push(a, b, c);
  }
  return new Uint16Array(out);
}

/** Mesh for a synthetic (preview / thumbnail) pose, derived from the canonical layout. */
export function syntheticMesh(p: FacePose): Float32Array {
  const m = new Float32Array(936);
  const cos = Math.cos(p.roll), sin = Math.sin(p.roll);
  for (let i = 0; i < 468; i++) {
    const lx = (MESH_UV[i * 2] - 0.5) / 0.985;
    const ly = ((MESH_UV[i * 2 + 1] - 0.382) / 0.985) * 1.58;
    m[i * 2] = p.x + (lx * cos - ly * sin) * p.w;
    m[i * 2 + 1] = p.y + (lx * sin + ly * cos) * p.w;
  }
  return m;
}

const VS = `
attribute vec2 aPos; attribute vec2 aUv;
uniform vec2 uSize;
varying vec2 vUv; varying vec2 vScreen;
void main() {
  vUv = aUv;
  vScreen = aPos / uSize;
  gl_Position = vec4(aPos / uSize * 2.0 - 1.0, 0.0, 1.0) * vec4(1.0, -1.0, 1.0, 1.0);
}`;
const FS = `
precision mediump float;
uniform sampler2D uTex; uniform sampler2D uVideo;
uniform float uShade; uniform float uAlpha; uniform float uMean; uniform float uMirror;
varying vec2 vUv; varying vec2 vScreen;
void main() {
  vec4 t = texture2D(uTex, vUv);
  vec2 s = vec2(uMirror > 0.5 ? 1.0 - vScreen.x : vScreen.x, vScreen.y);
  vec3 v = texture2D(uVideo, s).rgb;
  float lum = dot(v, vec3(0.299, 0.587, 0.114));
  float shade = mix(1.0, clamp(lum / max(uMean, 0.05), 0.35, 1.45), uShade);
  // Specular-ish lift on bright skin highlights.
  vec3 rgb = t.rgb * shade + max(lum - uMean * 1.25, 0.0) * 0.35 * uShade;
  float a = t.a * uAlpha;
  gl_FragColor = vec4(rgb * a, a);
}`;

export class FaceMeshRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private posBuf: WebGLBuffer;
  private uvBuf: WebGLBuffer;
  private idxBuf: WebGLBuffer;
  private tex: WebGLTexture;
  private video: WebGLTexture;
  private texSource: HTMLCanvasElement | null = null;
  private idxKey = '';
  private idxCount = 0;
  private meanCanvas = document.createElement('canvas');
  private mean = 0.5;
  private meanFrame = 0;

  static create(): FaceMeshRenderer | null {
    try {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: false, antialias: true });
      if (!gl) return null;
      return new FaceMeshRenderer(cv, gl);
    } catch { return null; }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type) as WebGLShader;
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      return s;
    };
    const prog = gl.createProgram() as WebGLProgram;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
    this.prog = prog;
    this.posBuf = gl.createBuffer() as WebGLBuffer;
    this.uvBuf = gl.createBuffer() as WebGLBuffer;
    this.idxBuf = gl.createBuffer() as WebGLBuffer;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, MESH_UV, gl.STATIC_DRAW);
    const mkTex = () => {
      const t = gl.createTexture() as WebGLTexture;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.tex = mkTex();
    this.video = mkTex();
    this.meanCanvas.width = this.meanCanvas.height = 8;
  }

  /** Average brightness of the face area (sampled every few frames). */
  private updateMean(source: CanvasImageSource | null, sw: number, sh: number, mesh: Float32Array, mirror: boolean) {
    if (!source || this.meanFrame++ % 8) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 936; i += 2) { x0 = Math.min(x0, mesh[i]); x1 = Math.max(x1, mesh[i]); y0 = Math.min(y0, mesh[i + 1]); y1 = Math.max(y1, mesh[i + 1]); }
    const ctx = this.meanCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || x1 <= x0) return;
    const W = this.canvas.width, H = this.canvas.height;
    // Mesh is in canvas space; convert to source pixels (undo the mirror).
    const fx0 = mirror ? W - x1 : x0, fx1 = mirror ? W - x0 : x1;
    const sx = (fx0 / W) * sw, sy = (y0 / H) * sh, swid = ((fx1 - fx0) / W) * sw, shei = ((y1 - y0) / H) * sh;
    try {
      ctx.drawImage(source, sx + swid * 0.2, sy + shei * 0.25, swid * 0.6, shei * 0.5, 0, 0, 8, 8);
      const d = ctx.getImageData(0, 0, 8, 8).data;
      let sum = 0;
      for (let i = 0; i < d.length; i += 4) sum += (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
      this.mean = this.mean * 0.5 + (sum / 64) * 0.5;
    } catch { /* source not ready */ }
  }

  /**
   * Renders the textured mesh for each face into this renderer's canvas (W×H, transparent elsewhere).
   * `light` is the camera frame used for lighting (null = flat lighting).
   */
  render(W: number, H: number, meshes: Float32Array[], texture: HTMLCanvasElement, opts: { light: HTMLVideoElement | null; mirror: boolean; alpha: number; eyes: boolean; mouth: boolean; shade: number }) {
    const gl = this.gl;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!meshes.length) return;
    gl.useProgram(this.prog);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const key = `${opts.eyes}:${opts.mouth}`;
    if (key !== this.idxKey) {
      const idx = holeFilter(opts.eyes, opts.mouth);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
      this.idxKey = key; this.idxCount = idx.length;
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    if (this.texSource !== texture) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texture);
      this.texSource = texture;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.video);
    const light = opts.light && opts.light.readyState >= 2 && opts.light.videoWidth ? opts.light : null;
    if (light) {
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, light); } catch { /* frame not ready */ }
      this.updateMean(light, light.videoWidth, light.videoHeight, meshes[0], opts.mirror);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 128, 255]));
      this.mean = 0.5;
    }
    const U = (n: string) => gl.getUniformLocation(this.prog, n);
    gl.uniform1i(U('uTex'), 0);
    gl.uniform1i(U('uVideo'), 1);
    gl.uniform2f(U('uSize'), W, H);
    gl.uniform1f(U('uShade'), light ? opts.shade : 0);
    gl.uniform1f(U('uAlpha'), opts.alpha);
    gl.uniform1f(U('uMean'), this.mean);
    gl.uniform1f(U('uMirror'), opts.mirror ? 1 : 0);

    const aPos = gl.getAttribLocation(this.prog, 'aPos');
    const aUv = gl.getAttribLocation(this.prog, 'aUv');
    gl.bindBuffer(gl.ARRAY_BUFFER, this.uvBuf);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.idxBuf);
    for (const mesh of meshes) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, liftForehead(mesh, this.lifted), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
      gl.drawElements(gl.TRIANGLES, this.idxCount, gl.UNSIGNED_SHORT, 0);
    }
  }

  private lifted = new Float32Array(936);

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/**
 * The tracked mesh stops just above the brows, below the hairline. Pushing its
 * upper rings away from the bridge of the nose lets a mask cover the forehead.
 */
const LIFT: [number, number][] = [
  [10, 1.5], [338, 1.48], [109, 1.48], [297, 1.42], [67, 1.42], [332, 1.32], [103, 1.32], [284, 1.2], [54, 1.2], [251, 1.08], [21, 1.08],
  [151, 1.25], [337, 1.24], [108, 1.24], [299, 1.2], [69, 1.2], [333, 1.14], [104, 1.14], [298, 1.07], [68, 1.07],
  [9, 1.06], [336, 1.06], [107, 1.06], [296, 1.05], [66, 1.05],
];
function liftForehead(mesh: Float32Array, out: Float32Array): Float32Array {
  out.set(mesh);
  const cx = mesh[168 * 2], cy = mesh[168 * 2 + 1];
  for (const [i, f] of LIFT) {
    out[i * 2] = cx + (mesh[i * 2] - cx) * f;
    out[i * 2 + 1] = cy + (mesh[i * 2 + 1] - cy) * f;
  }
  return out;
}

let shared: FaceMeshRenderer | null | undefined;
/** One shared WebGL context for the studio and its thumbnails (null if WebGL is unavailable). */
export function meshRenderer(): FaceMeshRenderer | null {
  if (shared === undefined) shared = FaceMeshRenderer.create();
  return shared;
}
