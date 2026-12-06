/**
 * Legends Hangout navigation — one system per screen size.
 *
 * Phones: a top bar (your avatar → Profile, the page title, Find friends, Notifications)
 * and a bottom bar (Communities · Chats · Camera · Moments · Feed).
 * Tablet / desktop: a community rail (your communities, create, explore) and an app sidebar
 * (Chats, Moments, Feed, Friends, Notifications, Saved, Settings, your profile, Log out).
 * Every destination appears exactly once on each screen size.
 */
import { useState } from 'react';
import {
  Bell, Bookmark, Camera, Compass, Crown, LayoutGrid, LogOut, MessageCircle, Plus, Settings, Sparkles, UserPlus, Users,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import { Avatar, CountBadge, Spinner } from './ui';
import { useConfirm, useToast } from './feedback';
import { useOverlays } from './overlays';
import { useStore } from '../state/store';
import { notificationAllowed, useHangout } from '../state/hangout';
import { PAGE_PATHS } from '../lib/router';
import { cx, errorMessage } from '../lib/util';
import { CommunityAvatar } from '../pages/communityUi';
import { CreateCommunity } from '../pages/CommunitiesPage';
import { COMMUNITIES_ENABLED } from '../lib/features';

export interface NavItem {
  page: Page;
  label: string;
  icon: LucideIcon;
  hint: string;
}

/** Display name of every page (document title, phone top bar). */
export const PAGE_LABEL: Record<Page, string> = {
  Messages: 'Chats', Moments: 'Moments', Home: 'Feed', Friends: 'Friends', Communities: 'Communities',
  Notifications: 'Notifications', Saved: 'Saved', Profile: 'Profile', Settings: 'Settings',
};

/** Desktop sidebar. Communities live in the rail; Profile is the card at the bottom. */
const SIDEBAR_ITEMS: NavItem[] = [
  { page: 'Messages',      label: 'Chats',         icon: MessageCircle, hint: 'Private and group chats' },
  { page: 'Moments',       label: 'Moments',       icon: Sparkles,      hint: '24-hour Moments' },
  { page: 'Home',          label: 'Feed',          icon: LayoutGrid,    hint: 'Posts from you and your friends' },
  { page: 'Friends',       label: 'Friends',       icon: Users,         hint: 'Friends, requests and Flames' },
  { page: 'Notifications', label: 'Notifications', icon: Bell,          hint: 'Activity for you' },
  { page: 'Saved',         label: 'Saved',         icon: Bookmark,      hint: 'Things you kept' },
  { page: 'Settings',      label: 'Settings',      icon: Settings,      hint: 'Account and preferences' },
];

/** Phone bottom bar: the camera sits in the middle. */
const BOTTOM_LEFT: NavItem[] = COMMUNITIES_ENABLED ? [
  { page: 'Communities', label: 'Communities', icon: Crown,         hint: 'Your communities' },
  { page: 'Messages',    label: 'Chats',       icon: MessageCircle, hint: 'Private and group chats' },
] : [
  { page: 'Messages',    label: 'Chats',       icon: MessageCircle, hint: 'Private and group chats' },
  { page: 'Moments',     label: 'Moments',     icon: Sparkles,      hint: '24-hour Moments' },
];
const BOTTOM_RIGHT: NavItem[] = COMMUNITIES_ENABLED ? [
  { page: 'Moments', label: 'Moments', icon: Sparkles,   hint: '24-hour Moments' },
  { page: 'Home',    label: 'Feed',    icon: LayoutGrid, hint: 'Posts from you and your friends' },
] : [
  { page: 'Home',    label: 'Feed',    icon: LayoutGrid, hint: 'Posts from you and your friends' },
  { page: 'Friends', label: 'Friends', icon: Users,      hint: 'Friends, requests and Flames' },
];

const BADGE_LABEL: Partial<Record<Page, string>> = {
  Messages: 'unread messages',
  Friends: 'friend requests',
  Notifications: 'unread notifications',
  Communities: 'community invitations',
};

export function useNavBadges(): Partial<Record<Page, number>> {
  const { state, mode } = useStore();
  const hang = useHangout();
  const me = state.me.uid;
  const blocked = new Set(state.blockedIds);
  const unreadMessages = state.conversations.reduce((n, c) => n + (c.muted ? 0 : c.unreadCount), 0);
  const incoming = state.requests.filter(r => r.toUid === me && r.status === 'pending' && !blocked.has(r.fromUid)).length;
  const prefs = state.settings.notifications;
  const stored = mode === 'live'
    ? hang.notifications.filter(n => !n.read && !blocked.has(n.fromUid) && notificationAllowed(n.kind, prefs)).length
    : state.notifications.filter(n => !n.read && (COMMUNITIES_ENABLED || n.kind !== 'community_invite')).length;
  return {
    Messages: unreadMessages,
    Friends: incoming,
    Notifications: stored + (prefs.friendRequests ? incoming : 0) + (COMMUNITIES_ENABLED && prefs.communityInvites ? hang.invites.length : 0),
    Communities: hang.invites.length,
  };
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <span className={cx('brand', compact && 'compact')}>
      <span className="brand-mark" aria-hidden="true"><span>LH</span><i /></span>
      {!compact && <span className="brand-text"><strong>LEGENDS <span>HANGOUT</span></strong><small>WHERE LEGENDS CONNECT.</small></span>}
    </span>
  );
}

function NavLink({ item, active, count, onClick }: { item: NavItem; active: boolean; count?: number; onClick?: () => void }) {
  const Icon = item.icon;
  return (
    <a
      href={`#${PAGE_PATHS[item.page]}`}
      className={cx('nav-item', active && 'active')}
      aria-current={active ? 'page' : undefined}
      title={item.hint}
      onClick={onClick}
    >
      <Icon size={19} aria-hidden="true" />
      <span className="nav-label">{item.label}</span>
      {!!count && <CountBadge count={count} label={BADGE_LABEL[item.page]} />}
    </a>
  );
}

/** Sign out with confirmation. The only sign-out control: the sidebar on desktop, Profile on phones. */
export function useSignOut() {
  const { actions, mode } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const signOut = async () => {
    const ok = await confirm({ title: 'Log out of Legends Hangout?', body: mode === 'demo' ? 'Your demo session ends. Demo messages and uploads reset next time.' : 'You’ll need your email and password to sign back in.', confirmLabel: 'Log out', tone: 'danger' });
    if (!ok) return false;
    setBusy(true);
    try { await actions.signOut(); return true; } catch (err) { toast(errorMessage(err, 'Log out failed.'), 'error'); return false; } finally { setBusy(false); }
  };
  return { signOut, busy };
}

/* ── Community rail (tablet + desktop) ───────────────────────────────────── */

export function CommunityRail({ communityId, page }: { communityId?: string; page: Page }) {
  if (!COMMUNITIES_ENABLED) return null;
  return <CommunityRailInner communityId={communityId} page={page} />;
}

function CommunityRailInner({ communityId, page }: { communityId?: string; page: Page }) {
  const hang = useHangout();
  const [createOpen, setCreateOpen] = useState(false);
  const mine = hang.communities.filter(c => hang.myRoles[c.id]);
  const exploring = page === 'Communities' && !communityId;
  return (
    <nav className="server-rail" aria-label="Your communities">
      <span className="rail-brand" title="Legends Hangout"><span className="brand-mark" aria-hidden="true"><span>LH</span><i /></span></span>
      <span className="rail-sep" aria-hidden="true" />
      {mine.map(c => (
        <a key={c.id} href={`#/communities/${c.id}`} className={cx('rail-item', communityId === c.id && 'active')} aria-current={communityId === c.id ? 'page' : undefined} title={c.title} aria-label={c.title}>
          <span className="rail-pip" aria-hidden="true" />
          <CommunityAvatar community={c} size="md" />
        </a>
      ))}
      {hang.available && (
        <button type="button" className="rail-item rail-action" onClick={() => setCreateOpen(true)} title="Create a community" aria-label="Create a community"><span className="rail-pip" aria-hidden="true" /><span className="rail-icon"><Plus size={22} /></span></button>
      )}
      <a href="#/communities" className={cx('rail-item rail-action', exploring && 'active')} aria-current={exploring ? 'page' : undefined} title="Explore communities" aria-label={`Explore communities${hang.invites.length ? `, ${hang.invites.length} invitations` : ''}`}>
        <span className="rail-pip" aria-hidden="true" />
        <span className="rail-icon"><Compass size={22} /></span>
        {hang.invites.length > 0 && <CountBadge count={hang.invites.length} label="community invitations" />}
      </a>
      <CreateCommunity open={createOpen} onClose={() => setCreateOpen(false)} />
    </nav>
  );
}

/* ── App sidebar (tablet + desktop) ──────────────────────────────────────── */

export function Sidebar({ page }: { page: Page }) {
  const { mode } = useStore();
  const badges = useNavBadges();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      {!COMMUNITIES_ENABLED && <span className="side-brand"><Brand /></span>}
      <nav className="side-nav">
        {SIDEBAR_ITEMS.map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} />)}
      </nav>
      <div className="side-foot">
        <MeBar active={page === 'Profile'} />
        <div className="mode-chip" title={mode === 'demo' ? 'No backend connected. Data is simulated in this browser.' : 'Connected to the Legends Hangout backend.'}>
          <span className={cx('mode-dot', mode === 'live' && 'live')} />{mode === 'demo' ? 'Demo mode' : 'Live'}
        </div>
      </div>
    </aside>
  );
}

/** Your profile link + Log out, at the foot of the sidebar (and the community channel list). */
export function MeBar({ active }: { active?: boolean }) {
  const { state } = useStore();
  const { signOut, busy } = useSignOut();
  return (
    <div className="me-bar">
      <a href="#/profile" className={cx('me-card', active && 'active')} aria-current={active ? 'page' : undefined} title="Your profile">
        <Avatar user={state.me} size="sm" showStatus />
        <span className="me-text"><b>{state.me.displayName}</b><small>@{state.me.username}</small></span>
      </a>
      <button type="button" className="icon-btn logout-btn" onClick={signOut} disabled={busy} aria-label="Log out" title="Log out">
        {busy ? <Spinner size={16} label="Logging out" /> : <LogOut size={18} />}
      </button>
    </div>
  );
}

/* ── Phone top bar ───────────────────────────────────────────────────────── */

export function Topbar({ page, title }: { page: Page; title: string }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const notif = badges.Notifications ?? 0;
  const requests = badges.Friends ?? 0;
  return (
    <header className="topbar">
      <a href="#/profile" className={cx('topbar-me', page === 'Profile' && 'active')} aria-label="Your profile" aria-current={page === 'Profile' ? 'page' : undefined}>
        <Avatar user={state.me} size="sm" showStatus />
      </a>
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-actions">
        {COMMUNITIES_ENABLED && <a href="#/friends" className={cx('icon-btn topbar-btn', page === 'Friends' && 'active')} aria-label={requests ? `Friends, ${requests} requests` : 'Friends'} aria-current={page === 'Friends' ? 'page' : undefined}>
          <UserPlus size={21} aria-hidden="true" />{requests > 0 && <span className="dot-badge" aria-hidden="true" />}
        </a>}
        <a href="#/notifications" className={cx('icon-btn topbar-btn', page === 'Notifications' && 'active')} aria-label={notif ? `Notifications, ${notif} unread` : 'Notifications'} aria-current={page === 'Notifications' ? 'page' : undefined}>
          <Bell size={21} aria-hidden="true" />{notif > 0 && <CountBadge count={notif} label="unread notifications" />}
        </a>
      </div>
    </header>
  );
}

/* ── Phone bottom bar ────────────────────────────────────────────────────── */

export function BottomBar({ page }: { page: Page }) {
  const badges = useNavBadges();
  const { openCamera } = useOverlays();
  const item = (it: NavItem) => {
    const Icon = it.icon;
    const active = page === it.page;
    const count = badges[it.page];
    return (
      <a key={it.page} href={`#${PAGE_PATHS[it.page]}`} className={cx('tab-item', active && 'active')} aria-current={active ? 'page' : undefined} aria-label={count ? `${it.label}, ${count} new` : it.label}>
        <span className="tab-icon"><Icon size={22} aria-hidden="true" />{!!count && <CountBadge count={count} />}</span>
        <span className="tab-label">{it.label}</span>
      </a>
    );
  };
  return (
    <nav className="tab-bar" aria-label="Main navigation">
      {BOTTOM_LEFT.map(item)}
      <button type="button" className="tab-camera" onClick={openCamera} aria-label="Open camera">
        <span><Camera size={26} aria-hidden="true" /></span>
      </button>
      {BOTTOM_RIGHT.map(item)}
    </nav>
  );
}
