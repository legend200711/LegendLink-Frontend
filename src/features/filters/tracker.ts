/**
 * Filters Studio — on-device face tracking and person segmentation.
 *
 * Uses Google MediaPipe Tasks (Apache-2.0) running locally in WebAssembly/WebGL.
 * The runtime is served from this site (/mediapipe, copied at build time) and
 * the models from /models — no frames ever leave the device and no cloud API
 * is called. Everything here is loaded lazily, only when Filters Studio opens.
 */
import type { FaceLandmarker, ImageSegmenter } from '@mediapipe/tasks-vision';

type Vision = typeof import('@mediapipe/tasks-vision');

const asset = (path: string) => new URL(path, document.baseURI).href;

let visionPromise: Promise<{ vision: Vision; fileset: Awaited<ReturnType<Vision['FilesetResolver']['forVisionTasks']>> }> | null = null;
function loadVision() {
  visionPromise ??= (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(asset('mediapipe'));
    return { vision, fileset };
  })();
  visionPromise.catch(() => { visionPromise = null; });
  return visionPromise;
}

let facePromise: Promise<FaceLandmarker> | null = null;
let faceFaces = 0;
/** Face landmarker (478 landmarks per face). GPU when available, CPU otherwise. */
export function loadFaceTracker(numFaces: number): Promise<FaceLandmarker> {
  if (facePromise && faceFaces === numFaces) return facePromise;
  const previous = facePromise;
  faceFaces = numFaces;
  facePromise = (async () => {
    if (previous) previous.then(f => f.close()).catch(() => {});
    const { vision, fileset } = await loadVision();
    const make = (delegate: 'GPU' | 'CPU') => vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: asset('models/face_landmarker.task'), delegate },
      runningMode: 'VIDEO',
      numFaces,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })();
  facePromise.catch(() => { facePromise = null; });
  return facePromise;
}

let segPromise: Promise<ImageSegmenter> | null = null;
/** Selfie segmenter: separates the person from the background for scene filters. */
export function loadSegmenter(): Promise<ImageSegmenter> {
  segPromise ??= (async () => {
    const { vision, fileset } = await loadVision();
    return vision.ImageSegmenter.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: asset('models/selfie_segmenter.tflite'), delegate: 'CPU' },
      runningMode: 'VIDEO',
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
  })();
  segPromise.catch(() => { segPromise = null; });
  return segPromise;
}

/**
 * Runs the segmenter on a frame and writes the person mask into `out`
 * (alpha = person). Returns false if no mask was produced.
 */
export function segmentInto(seg: ImageSegmenter, source: HTMLVideoElement, ts: number, out: HTMLCanvasElement): boolean {
  const result = seg.segmentForVideo(source, ts);
  try {
    const mask = result.confidenceMasks?.[0];
    if (!mask) return false;
    const { width, height } = mask;
    const data = mask.getAsFloat32Array();
    if (out.width !== width || out.height !== height) { out.width = width; out.height = height; }
    const ctx = out.getContext('2d');
    if (!ctx) return false;
    const img = ctx.createImageData(width, height);
    for (let i = 0; i < data.length; i++) {
      // Soft edge: ramp confidence 0.3 … 0.7 to transparent … opaque.
      const v = Math.min(1, Math.max(0, (data[i] - 0.3) / 0.4));
      img.data[i * 4 + 3] = v * 255;
    }
    ctx.putImageData(img, 0, 0);
    return true;
  } finally {
    result.close();
  }
}
