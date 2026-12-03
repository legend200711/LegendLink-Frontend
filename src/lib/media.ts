/**
 * Client-side media validation for the universal media picker.
 *
 * The allowlist and size limits MIRROR `src/services/storageService.ts` and
 * `storage.rules` (owned by IBM Bob). They are duplicated here — not imported —
 * because importing storageService initialises Firebase, which must not happen
 * in demo mode. Keep these values in sync with the backend.
 */
import type { MediaKind } from '../types';
import type { MediaAttachment } from '../models';
import { formatBytes } from './util';

export const ALLOWED_MIME: Record<MediaKind, string[]> = {
  image: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  audio: ['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/ogg', 'audio/aac'],
};

export const MAX_BYTES: Record<MediaKind, number> = {
  image: 20 * 1024 * 1024,
  video: 200 * 1024 * 1024,
  audio: 50 * 1024 * 1024,
};

export const ACCEPT_ALL = 'image/*,video/*,audio/*';
export const ACCEPT_IMAGES = 'image/jpeg,image/png,image/webp,image/gif';

/**
 * Browsers and operating systems report several non-canonical aliases for the
 * same formats (e.g. Windows reports WAV as `audio/x-wav`, iOS reports M4A as
 * `audio/x-m4a`). The backend allowlist only accepts the canonical types, so
 * rewrite the declared type (the bytes are unchanged) before validation/upload.
 */
const MIME_ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/x-pn-wav': 'audio/wav',
  'audio/mp3': 'audio/mpeg',
  'audio/x-mp3': 'audio/mpeg',
  'audio/x-mpeg': 'audio/mpeg',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/x-aac': 'audio/aac',
  'audio/aacp': 'audio/aac',
  'video/x-m4v': 'video/mp4',
  'video/mov': 'video/quicktime',
};

const EXTENSION_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', aac: 'audio/aac',
};

export function normalizeMediaFile(file: File): File {
  let type = (file.type || '').toLowerCase();
  if (MIME_ALIASES[type]) type = MIME_ALIASES[type];
  if (!type) type = EXTENSION_TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? '';
  if (!type || type === file.type) return file;
  return new File([file], file.name, { type, lastModified: file.lastModified });
}

export function detectKind(mime: string): MediaKind | null {
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return null;
}

export type MediaValidation =
  | { ok: true; kind: MediaKind }
  | { ok: false; error: string };

export function validateMedia(file: File, only?: MediaKind[]): MediaValidation {
  const kind = detectKind(file.type);
  if (!kind) {
    return { ok: false, error: `"${file.name}" isn't a photo, video or audio file.` };
  }
  if (only && !only.includes(kind)) {
    return { ok: false, error: `Choose ${only.map(k => (k === 'image' ? 'a photo' : `a ${k} file`)).join(' or ')}.` };
  }
  if (!ALLOWED_MIME[kind].includes(file.type)) {
    const formats = ALLOWED_MIME[kind].map(m => m.split('/')[1].replace('quicktime', 'mov').replace('mpeg', 'mp3').toUpperCase());
    return { ok: false, error: `${file.type || 'This format'} isn't supported for ${kind === 'image' ? 'photos' : kind}. Use ${formats.join(', ')}.` };
  }
  if (file.size > MAX_BYTES[kind]) {
    return { ok: false, error: `"${file.name}" is ${formatBytes(file.size)}. The limit for ${kind === 'image' ? 'photos' : kind} is ${formatBytes(MAX_BYTES[kind])}.` };
  }
  return { ok: true, kind };
}

export function kindLabel(kind: MediaKind): string {
  return kind === 'image' ? 'Photo' : kind === 'video' ? 'Video' : 'Audio';
}

export function previewText(kind?: MediaKind): string {
  return kind === 'image' ? '📷 Photo' : kind === 'video' ? '🎥 Video' : kind === 'audio' ? '🎵 Audio' : '';
}

/** Local object URL attachment (demo mode / local previews). */
export function localAttachment(file: File, kind: MediaKind): MediaAttachment {
  return { url: URL.createObjectURL(file), kind, name: file.name, size: file.size, mime: file.type };
}
