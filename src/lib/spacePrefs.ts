/**
 * Per-device community preferences: notification levels, read markers,
 * collapsed categories and which desktop panels are open.
 *
 * These live in localStorage because no backend contract exists for them yet
 * (see `setChannelNotificationLevel` and `markChannelRead` in
 * ProposedBackendExtensions). They never change what someone may access.
 */
import { useSyncExternalStore } from 'react';
import type { NotifyLevel } from '../models';

const KEY = 'legendlink.spaces.v1';

export interface SpacePrefs {
  /** `${communityId}/${categoryId}` → collapsed */
  collapsed: Record<string, boolean>;
  /** `${communityId}` (community default) or `${communityId}/${channelId}` → level */
  notify: Record<string, NotifyLevel>;
  /** `${communityId}/${channelId}` → last time the channel was read (ms) */
  read: Record<string, number>;
  /** Desktop: channel sidebar open. */
  navOpen: boolean;
  /** Desktop: member panel open. */
  membersOpen: boolean;
}

const EMPTY: SpacePrefs = { collapsed: {}, notify: {}, read: {}, navOpen: true, membersOpen: true };

function load(): SpacePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const saved = JSON.parse(raw) as Partial<SpacePrefs>;
    return { ...EMPTY, ...saved, collapsed: { ...saved.collapsed }, notify: { ...saved.notify }, read: { ...saved.read } };
  } catch {
    return EMPTY;
  }
}

let current = load();
const listeners = new Set<() => void>();

function commit(next: SpacePrefs) {
  current = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
  listeners.forEach(l => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useSpacePrefs(): SpacePrefs {
  return useSyncExternalStore(subscribe, () => current, () => current);
}

export const spacePrefs = {
  get: () => current,
  toggleCollapsed(communityId: string, categoryId: string) {
    const key = `${communityId}/${categoryId}`;
    commit({ ...current, collapsed: { ...current.collapsed, [key]: !current.collapsed[key] } });
  },
  setNotify(communityId: string, channelId: string | null, level: NotifyLevel) {
    const key = channelId ? `${communityId}/${channelId}` : communityId;
    commit({ ...current, notify: { ...current.notify, [key]: level } });
  },
  /** Removes a channel override so it follows the community default again. */
  clearNotify(communityId: string, channelId: string) {
    const notify = { ...current.notify };
    delete notify[`${communityId}/${channelId}`];
    commit({ ...current, notify });
  },
  markRead(communityId: string, channelId: string, at = Date.now()) {
    const key = `${communityId}/${channelId}`;
    if ((current.read[key] ?? 0) >= at) return;
    commit({ ...current, read: { ...current.read, [key]: at } });
  },
  setNavOpen(open: boolean) { commit({ ...current, navOpen: open }); },
  setMembersOpen(open: boolean) { commit({ ...current, membersOpen: open }); },
};

export function notifyLevel(prefs: SpacePrefs, communityId: string, channelId?: string): NotifyLevel {
  if (channelId) {
    const own = prefs.notify[`${communityId}/${channelId}`];
    if (own) return own;
  }
  return prefs.notify[communityId] ?? 'all';
}

export function isCollapsed(prefs: SpacePrefs, communityId: string, categoryId: string): boolean {
  return Boolean(prefs.collapsed[`${communityId}/${categoryId}`]);
}

export const NOTIFY_LABEL: Record<NotifyLevel, string> = {
  all: 'All messages',
  mentions: 'Only @mentions',
  none: 'Nothing (muted)',
};
