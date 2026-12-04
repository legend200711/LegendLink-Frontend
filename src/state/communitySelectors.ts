/** Read helpers for community spaces. */
import type { AppState } from './store';
import type { CommunityChannel, CommunityMessage, CommunitySpace, CommunityView } from '../models';
import { canViewCategory, canViewChannel, channelTree, roleOf } from '../lib/communityAccess';
import { notifyLevel, type SpacePrefs } from '../lib/spacePrefs';
import { HOUR } from '../lib/util';

export const channelKey = (communityId: string, channelId: string) => `${communityId}/${channelId}`;

const EMPTY_SPACE: CommunitySpace = { categories: [], channels: [], events: [], status: 'loading' };
const NO_MESSAGES: CommunityMessage[] = [];
/** Messages older than this (at app start) count as read until a channel is opened on this device. */
const READ_FALLBACK = Date.now() - 6 * HOUR;

export function communityOf(state: AppState, id: string | undefined): CommunityView | undefined {
  return id ? state.communities.find(c => c.id === id) : undefined;
}

export function spaceOf(state: AppState, communityId: string): CommunitySpace {
  return state.spaces[communityId] ?? EMPTY_SPACE;
}

/** Categories and channels the signed-in member may see. (Live data is already filtered by the backend.) */
export function visibleStructure(state: AppState, c: CommunityView) {
  const space = spaceOf(state, c.id);
  const me = state.me.uid;
  const channels = space.channels.filter(ch => canViewChannel(c, me, ch));
  const categories = space.categories.filter(cat => canViewCategory(c, me, cat));
  return { categories, channels, ...channelTree(categories, channels) };
}

export function channelMessagesOf(state: AppState, communityId: string, channelId: string): CommunityMessage[] {
  const key = channelKey(communityId, channelId);
  return state.channelMessages[key] ?? state.channelHeads[key] ?? NO_MESSAGES;
}

export function lastMessage(state: AppState, communityId: string, channelId: string): CommunityMessage | undefined {
  const list = channelMessagesOf(state, communityId, channelId);
  return list[list.length - 1];
}

export function mentionsMe(state: AppState, m: Pick<CommunityMessage, 'text'>): boolean {
  const handle = state.me.username;
  return Boolean(handle && m.text && m.text.toLowerCase().includes(`@${handle.toLowerCase()}`));
}

/** When this member last read a channel on this device (with a sensible default). */
export function readMarker(state: AppState, prefs: SpacePrefs, c: CommunityView, channelId: string): number {
  const own = prefs.read[channelKey(c.id, channelId)];
  if (own) return own;
  const joined = c.members.find(m => m.uid === state.me.uid)?.joinedAt ?? 0;
  return Math.max(joined, READ_FALLBACK);
}

export function unreadIn(state: AppState, prefs: SpacePrefs, c: CommunityView, ch: CommunityChannel): { unread: boolean; mentions: number } {
  const since = readMarker(state, prefs, c, ch.id);
  const fresh = channelMessagesOf(state, c.id, ch.id).filter(m => m.createdAt > since && m.authorId !== state.me.uid);
  return { unread: fresh.length > 0, mentions: fresh.filter(m => mentionsMe(state, m)).length };
}

/** Unread channels that should draw attention, given the member's notification levels. */
export function communityUnread(state: AppState, prefs: SpacePrefs, c: CommunityView): { channels: number; mentions: number } {
  if (!roleOf(c, state.me.uid)) return { channels: 0, mentions: 0 };
  let channels = 0;
  let mentions = 0;
  for (const ch of visibleStructure(state, c).channels) {
    const level = notifyLevel(prefs, c.id, ch.id);
    if (level === 'none') continue;
    const u = unreadIn(state, prefs, c, ch);
    mentions += u.mentions;
    if (u.unread && level === 'all') channels += 1;
  }
  return { channels, mentions };
}

/** Recent messages across the visible channels, newest first. */
export function recentActivity(state: AppState, c: CommunityView, limit = 6, filter?: (ch: CommunityChannel) => boolean) {
  const { channels } = visibleStructure(state, c);
  return channels
    .filter(ch => !filter || filter(ch))
    .flatMap(ch => channelMessagesOf(state, c.id, ch.id).slice(-5).map(m => ({ message: m, channel: ch })))
    .sort((a, b) => b.message.createdAt - a.message.createdAt)
    .slice(0, limit);
}

export function upcomingEvents(state: AppState, communityId: string, now = Date.now()) {
  return spaceOf(state, communityId).events
    .filter(e => (e.endsAt ?? e.startsAt + 2 * HOUR) >= now)
    .sort((a, b) => a.startsAt - b.startsAt);
}
