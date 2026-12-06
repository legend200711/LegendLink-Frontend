/**
 * Media fingerprints and in-app camera captures (no Firebase here, so the camera can import it
 * without loading the rewards feature).
 *
 * A fingerprint is SHA-256 over the file size and its first and last 2 MB: the same file sent
 * again has the same fingerprint, so it only ever earns once.
 */
const CHUNK = 2 * 1024 * 1024;

export async function fingerprint(file: Blob): Promise<string> {
  const head = new TextEncoder().encode(`${file.size}:`);
  const body = file.size <= 2 * CHUNK ? [file] : [file.slice(0, CHUNK), file.slice(file.size - CHUNK)];
  const buf = await new Blob([head, ...body]).arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export interface CameraCapture { hash: string; filterId: string; at: number }

type CaptureListener = (c: CameraCapture) => void;
const captureListeners = new Set<CaptureListener>();
const captures = new Map<string, CameraCapture>();

export function onCameraCapture(fn: CaptureListener): () => void {
  captureListeners.add(fn);
  return () => { captureListeners.delete(fn); };
}

/** Called by Filters Studio when a photo is taken from the live camera with a filter applied. */
export async function registerCameraCapture(file: Blob, filterId: string): Promise<void> {
  try {
    const hash = await fingerprint(file);
    const c = { hash, filterId, at: Date.now() };
    captures.set(hash, c);
    captureListeners.forEach(fn => { try { fn(c); } catch { /* ignore */ } });
  } catch { /* fingerprinting unavailable: the photo simply earns the regular photo reward */ }
}

/** This session's filtered camera capture with that fingerprint, if any. */
export function cameraCaptureFor(hash: string): CameraCapture | undefined {
  return captures.get(hash);
}
