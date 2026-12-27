import type { AppState } from './store';
import type { CommunityView, FlameStreak, NexusMoment } from '../models';
import type { CommunityRole } from '../types';
import type { StoryGroup } from '../components/StoryViewer';
import { msUntilUtcMidnight, utcDateKey } from '../lib/util';

export function canSeeMoment(state: AppState, m: NexusMoment): boolean {
  const me = state.me.uid;
  if (m.ownerId === me) return true;
  if (m.audience === 'private') return false;
  if (m.audience === 'selected') return m.selectedUids?.includes(me) ?? false;
  return state.friendIds.includes(m.ownerId);
}

export const isActive = (m: NexusMoment, now = Date.now()) => m.expiresAt > now;

/** Friends' active, visible moments grouped by owner. Unseen groups first. */
export function storyGroups(state: AppState): StoryGroup[] {
  const now = Date.now();
  const me = state.me.uid;
  const byOwner = new Map<string, NexusMoment[]>();
  for (const m of state.moments) {
    if (m.ownerId === me || !isActive(m, now) || !canSeeMoment(state, m)) continue;
    byOwner.set(m.ownerId, [...(byOwner.get(m.ownerId) ?? []), m]);
  }
  return Array.from(byOwner.entries())
    .map(([ownerId, moments]) => ({ ownerId, moments: moments.sort((a, b) => a.createdAt - b.createdAt) }))
    .sort((a, b) => {
      const ua = a.moments.some(m => !m.viewerIds.includes(me)) ? 1 : 0;
      const ub = b.moments.some(m => !m.viewerIds.includes(me)) ? 1 : 0;
      if (ua !== ub) return ub - ua;
      return b.moments[b.moments.length - 1].createdAt - a.moments[a.moments.length - 1].createdAt;
    });
}

export function myMoments(state: AppState) {
  const now = Date.now();
  const mine = state.moments.filter(m => m.ownerId === state.me.uid).sort((a, b) => b.createdAt - a.createdAt);
  return { active: mine.filter(m => isActive(m, now)), expired: mine.filter(m => !isActive(m, now)) };
}

export function hasUnseen(state: AppState, group: StoryGroup): boolean {
  return group.moments.some(m => !m.viewerIds.includes(state.me.uid));
}

export function onlineFriends(state: AppState) {
  return state.friendIds.map(id => state.users[id]).filter(u => u && u.status !== 'offline');
}

export function suggestedUsers(state: AppState, limit = 4) {
  const me = state.me.uid;
  const blocked = new Set([me, ...state.friendIds]);
  state.requests.filter(r => r.status === 'pending').forEach(r => { blocked.add(r.fromUid); blocked.add(r.toUid); });
  return Object.values(state.users).filter(u => !blocked.has(u.uid)).slice(0, limit);
}

/** Conversations on my list (not deleted): pinned first, then newest. Archived ones are included. */
export function sortedConversations(state: AppState) {
  return state.conversations.filter(c => !c.hidden).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt);
}

/** Total for the Chats badge: muted and archived conversations don't count. */
export function unreadTotal(state: AppState) {
  return state.conversations.reduce((n, c) => n + (c.muted || c.archived || c.hidden ? 0 : c.unreadCount), 0);
}

export function roleOf(c: CommunityView, uid: string): CommunityRole | null {
  return c.members.find(m => m.uid === uid)?.role ?? null;
}

export const ROLE_RANK: Record<CommunityRole, number> = { owner: 4, admin: 3, moderator: 2, member: 1 };

export function canManage(c: CommunityView, uid: string): boolean {
  const r = roleOf(c, uid);
  return r === 'owner' || r === 'admin';
}

export function canModerate(c: CommunityView, uid: string): boolean {
  const r = roleOf(c, uid);
  return r === 'owner' || r === 'admin' || r === 'moderator';
}
