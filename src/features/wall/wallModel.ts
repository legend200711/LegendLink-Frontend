/**
 * Shared, Firebase-free pieces of the friend wall (safe to import in demo mode).
 * The reaction list and the occasions mirror firestore.rules ("Friend walls").
 */
import { validateMedia } from '../../lib/media';
import { formatBytes } from '../../lib/util';
import type { WallOccasion, WallSettings } from '../../models';

export const DEFAULT_WALL_SETTINGS: WallSettings = { allowPosts: true, requireApproval: false };

/** One reaction per person. '👍' is the Like button; the rest come from the picker. */
export const WALL_REACTIONS: { emoji: string; label: string }[] = [
  { emoji: '👍', label: 'Like' },
  { emoji: '💙', label: 'Love' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '😮', label: 'Wow' },
  { emoji: '😢', label: 'Sad' },
  { emoji: '🔥', label: 'Fire' },
  { emoji: '👑', label: 'Legend' },
  { emoji: '🎉', label: 'Celebrate' },
];
export const LIKE = '👍';

export const WALL_OCCASIONS: { id: WallOccasion; label: string; icon: string; prompt: string }[] = [
  { id: 'message', label: 'Message', icon: '💬', prompt: 'Write something on the wall…' },
  { id: 'memory', label: 'Memory', icon: '📸', prompt: 'Share a moment or memory you have together…' },
  { id: 'birthday', label: 'Birthday', icon: '🎂', prompt: 'Leave a birthday wish…' },
  { id: 'congrats', label: 'Congrats', icon: '🏆', prompt: 'Say congratulations…' },
];
export const occasionOf = (id: WallOccasion) => WALL_OCCASIONS.find(o => o.id === id) ?? WALL_OCCASIONS[0];

export type WallReportReason = 'spam' | 'harassment' | 'inappropriate' | 'other';
export const WALL_REPORT_REASONS: { id: WallReportReason; label: string }[] = [
  { id: 'spam', label: 'Spam' },
  { id: 'harassment', label: 'Harassment or bullying' },
  { id: 'inappropriate', label: 'Inappropriate content' },
  { id: 'other', label: 'Something else' },
];

export const WALL_TEXT_MAX = 2000;
export const WALL_COMMENT_MAX = 1000;
export const WALL_VIDEO_MAX_BYTES = 100 * 1024 * 1024;
export const WALL_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime';

/** Photos (≤20 MB) and videos (≤100 MB) only. Returns the kind or throws a readable error. */
export function checkWallMedia(file: File): 'image' | 'video' {
  const v = validateMedia(file, ['image', 'video']);
  if (!v.ok) throw new Error(v.error);
  if (v.kind === 'video' && file.size > WALL_VIDEO_MAX_BYTES) {
    throw new Error(`"${file.name}" is ${formatBytes(file.size)}. Wall videos can be up to ${formatBytes(WALL_VIDEO_MAX_BYTES)}.`);
  }
  return v.kind as 'image' | 'video';
}

/** Counts reactions by emoji, most used first. */
export function tallyReactions(reactions: Record<string, string>): { emoji: string; uids: string[] }[] {
  const m = new Map<string, string[]>();
  for (const [uid, e] of Object.entries(reactions)) m.set(e, [...(m.get(e) ?? []), uid]);
  return Array.from(m, ([emoji, uids]) => ({ emoji, uids })).sort((a, b) => b.uids.length - a.uids.length);
}
