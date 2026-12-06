import { useEffect, useMemo, useRef, useState } from 'react';
import type { HangoutChannel, HangoutCommunity, HangoutMember, HangoutRole } from '../models';
import { loadHangout, useStore } from '../state/store';
import { cx, initials } from '../lib/util';

export const ROLE_RANK: Record<HangoutRole, number> = { owner: 4, admin: 3, moderator: 2, member: 1 };
export const ROLE_LABEL: Record<HangoutRole, string> = { owner: 'Owner', admin: 'Admin', moderator: 'Moderator', member: 'Member' };
export const CATEGORIES = ['Gaming', 'Music', 'Creators', 'Sports', 'Tech', 'Art', 'Study', 'Friends', 'Local', 'General'];

export const isStaff = (role?: HangoutRole | null) => !!role && ROLE_RANK[role] >= ROLE_RANK.moderator;
export const isAdmin = (role?: HangoutRole | null) => !!role && ROLE_RANK[role] >= ROLE_RANK.admin;

/** Can `actor` remove `target` (mirrors firestore.rules)? */
export function canRemove(actor: HangoutRole | null | undefined, target: HangoutRole): boolean {
  if (!actor || target === 'owner') return false;
  if (actor === 'owner') return true;
  if (actor === 'admin') return target === 'moderator' || target === 'member';
  if (actor === 'moderator') return target === 'member';
  return false;
}

/** Roles `actor` may assign to someone currently holding `target` (mirrors firestore.rules). */
export function assignableRoles(actor: HangoutRole | null | undefined, target: HangoutRole): Exclude<HangoutRole, 'owner'>[] {
  if (target === 'owner') return [];
  if (actor === 'owner') return ['admin', 'moderator', 'member'];
  if (actor === 'admin' && target !== 'admin') return ['moderator', 'member'];
  return [];
}

export function CommunityAvatar({ community, size = 'md' }: { community: Pick<HangoutCommunity, 'title' | 'avatarUrl' | 'id'>; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  return (
    <span className={cx('community-avatar', `ca-${size}`)} aria-hidden="true">
      {community.avatarUrl ? <img src={community.avatarUrl} alt="" loading="lazy" /> : <span>{initials(community.title)}</span>}
    </span>
  );
}

/** Live community document, members, channels and member presence. */
/** `reloadKey` re-subscribes after joining (a private community's listeners fail until you're a member). */
export function useCommunityLive(id: string, reloadKey = 0) {
  const { state, actions, mode } = useStore();
  const [community, setCommunity] = useState<HangoutCommunity | null | undefined>(undefined);
  const [members, setMembers] = useState<HangoutMember[] | null>(null);
  const [channels, setChannels] = useState<HangoutChannel[] | null>(null);
  const [locked, setLocked] = useState(false);
  const lastId = useRef<string | null>(null);

  useEffect(() => {
    if (mode !== 'live') { setCommunity(null); return; }
    let disposed = false;
    const unsubs: (() => void)[] = [];
    // Re-subscribing after a join keeps what's on screen; only a different community starts blank.
    if (lastId.current !== id) { setCommunity(undefined); setMembers(null); setChannels(null); }
    lastId.current = id;
    setLocked(false);
    loadHangout().then(h => {
      if (disposed) return;
      unsubs.push(h.subscribeCommunity(id, setCommunity));
      unsubs.push(h.subscribeMembers(id, setMembers, () => { setLocked(true); setMembers([]); }));
      unsubs.push(h.subscribeChannels(id, setChannels, () => { setLocked(true); setChannels([]); }));
    });
    return () => { disposed = true; unsubs.forEach(u => u()); };
  }, [id, mode, reloadKey]);

  // Profiles + live presence for members (so names, avatars and online counts are real).
  const memberKey = (members ?? []).map(m => m.uid).filter(u => u !== state.me.uid).sort().join(',');
  useEffect(() => {
    if (!memberKey) return;
    let disposed = false;
    let unsub = () => {};
    loadHangout().then(h => {
      if (disposed) return;
      unsub = h.subscribeProfiles(memberKey.split(',').slice(0, 300), p => actions.mergeLiveProfiles(p));
    });
    return () => { disposed = true; unsub(); };
  }, [memberKey, actions]);

  const myRole = useMemo(() => members?.find(m => m.uid === state.me.uid)?.role ?? null, [members, state.me.uid]);
  const onlineCount = useMemo(() => (members ?? []).filter(m => m.uid === state.me.uid || (state.users[m.uid]?.status ?? 'offline') !== 'offline').length, [members, state.users, state.me.uid]);

  // A private community I left/was removed from stops being readable.
  useEffect(() => { if (members && community && community.privacy === 'private' && !myRole) setLocked(true); }, [members, community, myRole]);

  return { community, members, channels, myRole, onlineCount, locked };
}
