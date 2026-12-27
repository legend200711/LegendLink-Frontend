/**
 * Live Legends Hangout social data that is shared across screens:
 * stored notifications, community invitations, saved items, the community directory
 * (with my role in each), the home feed and "suggested connections".
 *
 * Live mode reads and writes Firestore through services/liveHangout.ts.
 * Demo mode (no Firebase keys) has no backend for these features, so everything
 * here stays empty and `available` is false; screens show an honest empty state.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { UserSettings, CommunityInvite, HangoutCommunity, HangoutNotification, HangoutRole, HomePost, SavedItem } from '../models';
import { COMMUNITIES_ENABLED, SOCIAL_ENABLED, isHiddenNotification } from '../lib/features';
import type { LiveProfile } from '../services/liveHangout';
import { loadHangout, useStore } from './store';

export interface HangoutValue {
  available: boolean;
  notifications: HangoutNotification[];
  invites: CommunityInvite[];
  saved: SavedItem[];
  savedIds: Set<string>;
  communities: HangoutCommunity[];
  communitiesReady: boolean;
  myRoles: Record<string, HangoutRole>;
  memberCounts: Record<string, number>;
  feed: HomePost[];
  feedReady: boolean;
  suggestions: LiveProfile[];
  refreshMemberships: () => Promise<void>;
  setMyRole: (communityId: string, role: HangoutRole | null) => void;
  toggleSaved: (item: Omit<SavedItem, 'savedAt'>) => Promise<boolean>;
}

const Ctx = createContext<HangoutValue | null>(null);

export function useHangout(): HangoutValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useHangout must be used inside <HangoutProvider>.');
  return v;
}

export function HangoutProvider({ children }: { children: ReactNode }) {
  const { state, mode, actions } = useStore();
  const live = mode === 'live';
  const me = state.me.uid;
  const [notifications, setNotifications] = useState<HangoutNotification[]>([]);
  const [invites, setInvites] = useState<CommunityInvite[]>([]);
  const [saved, setSaved] = useState<SavedItem[]>([]);
  const [communities, setCommunities] = useState<HangoutCommunity[]>([]);
  const [communitiesReady, setCommunitiesReady] = useState(!live);
  const [myRoles, setMyRoles] = useState<Record<string, HangoutRole>>({});
  const [memberCounts, setMemberCounts] = useState<Record<string, number>>({});
  const [feed, setFeed] = useState<HomePost[]>([]);
  const [feedReady, setFeedReady] = useState(!live);
  const [suggestions, setSuggestions] = useState<LiveProfile[]>([]);
  const communitiesRef = useRef<HangoutCommunity[]>([]);

  // Notifications, invitations, saved items, community directory.
  useEffect(() => {
    if (!live) return;
    let disposed = false;
    const unsubs: (() => void)[] = [];
    loadHangout().then(h => {
      if (disposed) return;
      unsubs.push(h.subscribeNotifications(list => setNotifications(list.filter(n => !isHiddenNotification(n)))));
      if (SOCIAL_ENABLED) unsubs.push(h.subscribeSaved(setSaved));
      if (COMMUNITIES_ENABLED) unsubs.push(h.subscribeMyInvites(setInvites));
      if (!COMMUNITIES_ENABLED) setCommunitiesReady(true);
      else unsubs.push(h.subscribeCommunities(list => {
        communitiesRef.current = list;
        setCommunities(list);
        setCommunitiesReady(true);
        h.myMemberships(list.map(c => c.id)).then(roles => !disposed && setMyRoles(roles)).catch(() => {});
        Promise.all(list.map(async c => [c.id, await h.memberCount(c.id)] as const))
          .then(pairs => !disposed && setMemberCounts(Object.fromEntries(pairs))).catch(() => {});
      }, () => setCommunitiesReady(true)));
      h.listNewestUsers(30).then(list => !disposed && setSuggestions(list)).catch(() => {});
    }).catch(() => { setCommunitiesReady(true); });
    return () => { disposed = true; unsubs.forEach(u => u()); };
  }, [live]);

  // Profiles of notification senders, so names and avatars render.
  const senderKey = Array.from(new Set([...notifications.map(n => n.fromUid), ...invites.map(i => i.fromUid)])).sort().join(',');
  useEffect(() => {
    if (live && senderKey) actions.ensureProfiles(senderKey.split(',')).catch(() => {});
  }, [live, senderKey, actions]);

  // Home feed: my posts + my friends' posts, live.
  const feedKey = [me, ...state.friendIds].sort().join(',');
  useEffect(() => {
    if (!live) return;
    let disposed = false;
    let unsub = () => {};
    loadHangout().then(h => {
      if (disposed) return;
      unsub = h.subscribeFeed(feedKey.split(','), posts => { setFeed(posts); setFeedReady(true); });
    }).catch(() => setFeedReady(true));
    return () => { disposed = true; unsub(); };
  }, [live, feedKey]);

  const refreshCounts = useCallback(async (ids?: string[]) => {
    if (!live) return;
    const h = await loadHangout();
    const list = ids ?? communitiesRef.current.map(c => c.id);
    const pairs = await Promise.all(list.map(async id => [id, await h.memberCount(id)] as const));
    setMemberCounts(c => ({ ...c, ...Object.fromEntries(pairs) }));
  }, [live]);

  const refreshMemberships = useCallback(async () => {
    if (!live) return;
    const h = await loadHangout();
    const roles = await h.myMemberships(communitiesRef.current.map(c => c.id));
    setMyRoles(roles);
    refreshCounts().catch(() => {});
  }, [live, refreshCounts]);

  // Member counts are aggregate queries (no listener), so refresh them now and then.
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') refreshCounts().catch(() => {}); }, 60_000);
    return () => clearInterval(t);
  }, [live, refreshCounts]);

  const setMyRole = useCallback((communityId: string, role: HangoutRole | null) => {
    refreshCounts([communityId]).catch(() => {});
    setMyRoles(r => {
      const next = { ...r };
      if (role) next[communityId] = role; else delete next[communityId];
      return next;
    });
    setMemberCounts(c => ({ ...c, [communityId]: Math.max(0, (c[communityId] ?? 0) + (role ? 1 : -1)) }));
  }, [refreshCounts]);

  const savedIds = useMemo(() => new Set(saved.map(s => s.id)), [saved]);

  const toggleSaved = useCallback(async (item: Omit<SavedItem, 'savedAt'>) => {
    if (!live) throw new Error('Saved items need the live connection.');
    const h = await loadHangout();
    if (savedIds.has(item.id)) { await h.unsaveItem(item.id); return false; }
    await h.saveItem(item);
    return true;
  }, [live, savedIds]);

  const value = useMemo<HangoutValue>(() => ({
    available: live, notifications, invites, saved, savedIds, communities, communitiesReady, myRoles, memberCounts,
    feed, feedReady, suggestions, refreshMemberships, setMyRole, toggleSaved,
  }), [live, notifications, invites, saved, savedIds, communities, communitiesReady, myRoles, memberCounts, feed, feedReady, suggestions, refreshMemberships, setMyRole, toggleSaved]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Respect the user's notification preferences (Settings → Notifications). */
export function notificationAllowed(kind: string, prefs: UserSettings['notifications']): boolean {
  if (kind === 'message') return prefs.messages;
  if (kind === 'friend_request' || kind === 'friend_accepted') return prefs.friendRequests;
  if (kind === 'reaction' || kind === 'wall_reaction') return prefs.reactions;
  if (kind.startsWith('community_')) return COMMUNITIES_ENABLED && prefs.communityInvites;
  return true;
}
