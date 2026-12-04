/**
 * Runtime adapter selection.
 *
 * - LIVE mode: Firebase keys are present in `.env.local` → IBM Bob's adapter
 *   (`./backend.ts`) is loaded with a dynamic import. Firebase is therefore
 *   only initialised when it is actually configured, and the Firebase SDK is
 *   split out of the main bundle.
 * - DEMO mode: no keys (or VITE_DEMO_MODE=true) → the local demo adapter.
 *
 * This module does not change Firebase configuration or any service module.
 */
import type { BackendAdapter, UploadOptions, UploadResult, UserProfile, Message } from '../types';
import type { AppMode } from '../models';
import { demoBackend } from './demoBackend';

const env = import.meta.env;

export const hasFirebaseConfig = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_APP_ID);
export const appMode: AppMode = hasFirebaseConfig && env.VITE_DEMO_MODE !== 'true' ? 'live' : 'demo';

/**
 * Media storage for live mode: Cloudflare R2 (via the `workers/media` Worker) when
 * VITE_MEDIA_API_URL is set, otherwise IBM Bob's Firebase Storage service.
 */
export const mediaProvider: 'cloudflare-r2' | 'firebase' = env.VITE_MEDIA_API_URL ? 'cloudflare-r2' : 'firebase';

let livePromise: Promise<BackendAdapter> | null = null;

export function loadBackend(): Promise<BackendAdapter> {
  if (appMode === 'demo') return Promise.resolve(demoBackend);
  livePromise ??= Promise.all([
    import('./backend'),
    mediaProvider === 'cloudflare-r2' ? import('./r2Media') : null,
  ]).then(([m, r2]) => (r2
    ? { ...m.backend, uploadMedia: (file: File, options?: UploadOptions) => r2.uploadToR2(file, 'media', options) }
    : m.backend));
  return livePromise;
}

/** Live Moments and Flames on Firestore (frontend-owned; see liveSocial.ts). Live mode only. */
export type LiveSocial = typeof import('./liveSocial');

let socialPromise: Promise<LiveSocial> | null = null;

export function loadLiveSocial(): Promise<LiveSocial> {
  if (appMode !== 'live') return Promise.reject(new Error('Live services are not configured.'));
  socialPromise ??= import('./liveSocial');
  return socialPromise;
}

/** Live Becoming Legends communities on Firestore (see liveCommunities.ts). Live mode only. */
export type LiveCommunities = typeof import('./liveCommunities');

let communitiesPromise: Promise<LiveCommunities> | null = null;

export function loadLiveCommunities(): Promise<LiveCommunities> {
  if (appMode !== 'live') return Promise.reject(new Error('Live services are not configured.'));
  communitiesPromise ??= import('./liveCommunities');
  return communitiesPromise;
}

/**
 * Functions that exist in IBM Bob's service modules but are not yet on the
 * `BackendAdapter` contract. Live mode only. Each one is listed under
 * "Missing backend contracts" in FRONTEND_COMPLETION_REPORT.md so it can be
 * promoted onto the adapter.
 */
export interface LiveExtras {
  findUsersByUsername(prefix: string): Promise<UserProfile[]>;
  uploadAvatar(file: File, options?: UploadOptions): Promise<UploadResult>;
  markMessagesDelivered(conversationId: string, messages: Message[]): Promise<void>;
}

let extrasPromise: Promise<LiveExtras> | null = null;

export function loadLiveExtras(): Promise<LiveExtras> {
  if (appMode !== 'live') return Promise.reject(new Error('Live services are not configured.'));
  extrasPromise ??= Promise.all([
    import('./authService'),
    import('./storageService'),
    import('./messagesService'),
    mediaProvider === 'cloudflare-r2' ? import('./r2Media') : null,
  ]).then(([authService, storageService, messagesService, r2]) => ({
    findUsersByUsername: authService.findUsersByUsername,
    uploadAvatar: r2
      ? (file: File, options?: UploadOptions) => r2.uploadToR2(file, 'avatars', options)
      : storageService.uploadAvatar,
    markMessagesDelivered: messagesService.markMessagesDelivered,
  }));
  return extrasPromise;
}
