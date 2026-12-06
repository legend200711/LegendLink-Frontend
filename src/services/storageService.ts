/**
 * Legends Hangout Storage Service
 * Handles media uploads to Firebase Storage.
 *
 * Storage paths:
 *   media/{uid}/{conversationId}/{filename}   — chat media
 *   moments/{uid}/{filename}                  — Moment media
 *   avatars/{uid}/{filename}                  — profile avatars
 *
 * Validation:
 *   Images  : JPEG, PNG, WebP, GIF  — max 20 MB
 *   Video   : MP4, WebM, MOV        — max 200 MB
 *   Audio   : MP3, M4A, WAV, OGG   — max 50 MB
 */
import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';
import { storage, auth } from './firebase';
import type { MediaKind, UploadOptions, UploadResult } from '../types';

// ─── Allowed MIME types ───────────────────────────────────────────────────────

const ALLOWED: Record<MediaKind, string[]> = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  audio: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/aac'],
};

const MAX_BYTES: Record<MediaKind, number> = {
  image: 20 * 1024 * 1024,   // 20 MB
  video: 200 * 1024 * 1024,  // 200 MB
  audio: 50 * 1024 * 1024,   // 50 MB
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function detectKind(file: File): MediaKind {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  throw new Error(`Unsupported file type: ${file.type}`);
}

function validate(file: File, kind: MediaKind): void {
  if (!ALLOWED[kind].includes(file.type)) {
    throw new Error(
      `${file.type} is not allowed for ${kind}. Allowed: ${ALLOWED[kind].join(', ')}.`,
    );
  }
  if (file.size > MAX_BYTES[kind]) {
    const mb = (MAX_BYTES[kind] / 1024 / 1024).toFixed(0);
    throw new Error(`File exceeds the ${mb} MB limit for ${kind}.`);
  }
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function requireAuth(): string {
  const user = auth.currentUser;
  if (!user) throw new Error('Must be signed in to upload media.');
  return user.uid;
}

// ─── Upload ───────────────────────────────────────────────────────────────────

export async function uploadMedia(
  file: File,
  storagePath: string,
  options?: UploadOptions,
): Promise<UploadResult> {
  const kind = detectKind(file);
  validate(file, kind);

  const storageRef = ref(storage, storagePath);

  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, file, {
      contentType: file.type,
      customMetadata: { uploadedBy: auth.currentUser?.uid ?? 'unknown' },
    });

    task.on(
      'state_changed',
      (snap) => {
        const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
        options?.onProgress?.(pct);
      },
      (err) => reject(new Error(`Upload failed: ${err.message}`)),
      async () => {
        const url = await getDownloadURL(task.snapshot.ref);
        resolve({ url, kind, storagePath });
      },
    );
  });
}

// ─── Chat media upload ────────────────────────────────────────────────────────

export async function uploadChatMedia(
  file: File,
  conversationId: string,
  options?: UploadOptions,
): Promise<UploadResult> {
  const uid = requireAuth();
  const filename = `${Date.now()}_${sanitizeFilename(file.name)}`;
  const path = `media/${uid}/${conversationId}/${filename}`;
  return uploadMedia(file, path, options);
}

// ─── Moment media upload ──────────────────────────────────────────────────────

export async function uploadMomentMedia(
  file: File,
  options?: UploadOptions,
): Promise<UploadResult> {
  const uid = requireAuth();
  const filename = `${Date.now()}_${sanitizeFilename(file.name)}`;
  const path = `moments/${uid}/${filename}`;
  return uploadMedia(file, path, options);
}

// ─── Avatar upload ────────────────────────────────────────────────────────────

export async function uploadAvatar(
  file: File,
  options?: UploadOptions,
): Promise<UploadResult> {
  const uid = requireAuth();
  const kind = detectKind(file);
  if (kind !== 'image') throw new Error('Avatar must be an image file.');
  const filename = `avatar_${Date.now()}.${file.name.split('.').pop()}`;
  const path = `avatars/${uid}/${filename}`;
  return uploadMedia(file, path, options);
}

// ─── Delete media ─────────────────────────────────────────────────────────────

export async function deleteMedia(storagePath: string): Promise<void> {
  requireAuth();
  await deleteObject(ref(storage, storagePath));
}
