/**
 * Cloudflare R2 media uploads (frontend-owned).
 *
 * Used in live mode when `VITE_MEDIA_API_URL` points at the Legends Hangout media Worker
 * (`workers/media`). The Worker verifies the caller's Firebase ID token, applies the same
 * type/size rules as storage.rules and stores the file in R2. IBM Bob's Firebase Storage
 * service (`storageService.ts`) is left unchanged and is used when no media URL is set.
 */
import { auth } from './firebase';
import type { MediaKind, UploadOptions, UploadResult } from '../types';

export type R2Folder = 'media' | 'moments' | 'avatars';

const API = (import.meta.env.VITE_MEDIA_API_URL ?? '').replace(/\/+$/, '');

function kindOf(file: File): MediaKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  throw new Error(`Unsupported file type: ${file.type || 'unknown'}`);
}

export async function uploadToR2(
  file: File,
  folder: R2Folder,
  options?: UploadOptions & { signal?: AbortSignal },
): Promise<UploadResult> {
  if (!API) throw new Error('Media storage is not configured.');
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to upload media.');
  const kind = kindOf(file);
  if (folder === 'avatars' && kind !== 'image') throw new Error('Avatar must be an image file.');
  const token = await user.getIdToken();
  const signal = options?.signal;

  return new Promise<UploadResult>((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Upload cancelled', 'AbortError')); return; }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API}/upload?folder=${folder}&name=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) options?.onProgress?.(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let body: { url?: string; key?: string; error?: string } = {};
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON error page */ }
      if (xhr.status >= 200 && xhr.status < 300 && body.url && body.key) {
        resolve({ url: body.url, kind, storagePath: body.key });
      } else {
        reject(new Error(body.error ?? `Upload failed (HTTP ${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Upload failed: check your connection and try again.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}
