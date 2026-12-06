import { useEffect, useRef } from 'react';
import {
  Bell, Bookmark, CircleUserRound, Crown, Home, Menu, MessageCircle, Plus, Search, Settings, Sparkles, Users, X,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import { Avatar, CountBadge } from './ui';
import { useStore } from '../state/store';
import { notificationAllowed, useHangout } from '../state/hangout';
import { PAGE_PATHS, navigate } from '../lib/router';
import { cx } from '../lib/util';

export interface NavItem {
  page: Page;
  label: string;
  icon: LucideIcon;
  hint: string;
}

/** Every destination, in sidebar order. */
export const NAV_ITEMS: NavItem[] = [
  { page: 'Home',          label: 'Home',          icon: Home,            hint: 'What’s happening' },
  { page: 'Messages',      label: 'Messages',      icon: MessageCircle,   hint: 'Private and group chats' },
  { page: 'Friends',       label: 'Friends',       icon: Users,           hint: 'Friends, requests and Flames' },
  { page: 'Moments',       label: 'Moments',       icon: Sparkles,        hint: '24-hour Moments' },
  { page: 'Communities',   label: 'Communities',   icon: Crown,           hint: 'Your communities' },
  { page: 'Notifications', label: 'Notifications', icon: Bell,            hint: 'Activity for you' },
  { page: 'Saved',         label: 'Saved',         icon: Bookmark,        hint: 'Things you kept' },
  { page: 'Profile',       label: 'Profile',       icon: CircleUserRound, hint: 'Your profile' },
  { page: 'Settings',      label: 'Settings',      icon: Settings,        hint: 'Account and preferences' },
];

/** Phone bottom bar: the five places people go most. */
const BOTTOM_ITEMS: Page[] = ['Home', 'Messages', 'Moments', 'Communities', 'Profile'];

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
    : state.notifications.filter(n => !n.read).length;
  return {
    Messages: unreadMessages,
    Friends: incoming,
    Notifications: stored + (prefs.friendRequests ? incoming : 0) + (prefs.communityInvites ? hang.invites.length : 0),
    Communities: hang.invites.length,
  };
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <a href="#/home" className={cx('brand', compact && 'compact')} aria-label="Legends Hangout home">
      <span className="brand-mark" aria-hidden="true"><span>LH</span><i /></span>
      {!compact && <span className="brand-text"><strong>LEGENDS <span>HANGOUT</span></strong><small>WHERE LEGENDS CONNECT.</small></span>}
    </a>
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

/* ── Desktop / tablet sidebar ─────────────────────────────────────────────── */

export function Sidebar({ page, onCreate }: { page: Page; onCreate: () => void }) {
  const { state, mode } = useStore();
  const badges = useNavBadges();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <Brand />
      <button type="button" className="btn btn-primary side-create" onClick={onCreate}>
        <Plus size={18} aria-hidden="true" /><span className="nav-label">Create</span>
      </button>
      <nav className="side-nav">
        {NAV_ITEMS.map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} />)}
      </nav>
      <a href="#/profile" className="me-card" title="Your profile">
        <Avatar user={state.me} size="sm" showStatus />
        <span className="me-text"><b>{state.me.displayName}</b><small>@{state.me.username}</small></span>
      </a>
      <div className="mode-chip" title={mode === 'demo' ? 'No backend connected. Data is simulated in this browser.' : 'Connected to the Legends Hangout backend.'}>
        <span className={cx('mode-dot', mode === 'live' && 'live')} />{mode === 'demo' ? 'Demo mode' : 'Live'}
      </div>
    </aside>
  );
}

/* ── Top bar ──────────────────────────────────────────────────────────────── */

export function Topbar({ page, title, onMenuOpen, onSearch }: { page: Page; title: string; onMenuOpen: () => void; onSearch: () => void }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const unread = badges.Notifications ?? 0;
  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="icon-btn topbar-menu" onClick={onMenuOpen} aria-label="Open menu">
          <Menu size={22} aria-hidden="true" />
        </button>
        <span className="topbar-brand"><Brand compact /></span>
        <h1 className="topbar-title">{title}</h1>
      </div>
      <div className="topbar-actions">
        <button type="button" className="icon-btn" onClick={onSearch} aria-label="Find people">
          <Search size={20} aria-hidden="true" />
        </button>
        <a href="#/notifications" className={cx('icon-btn', page === 'Notifications' && 'active')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell size={20} aria-hidden="true" />
          {unread > 0 && <span className="dot-badge" aria-hidden="true" />}
        </a>
        <a href="#/profile" className="avatar-btn topbar-me" aria-label="Your profile">
          <Avatar user={state.me} size="sm" showStatus />
        </a>
      </div>
    </header>
  );
}

/* ── Phone bottom navigation ──────────────────────────────────────────────── */

export function BottomNav({ page }: { page: Page }) {
  const badges = useNavBadges();
  return (
    <nav className="bottom-nav" aria-label="Primary">
      {BOTTOM_ITEMS.map(p => {
        const item = NAV_ITEMS.find(i => i.page === p)!;
        const Icon = item.icon;
        const count = badges[p];
        return (
          <a key={p} href={`#${PAGE_PATHS[p]}`} className={cx('bottom-item', page === p && 'active')} aria-current={page === p ? 'page' : undefined}>
            <span className="bottom-icon">
              <Icon size={21} aria-hidden="true" />
              {!!count && <span className="bottom-count" aria-label={`${count} ${BADGE_LABEL[p] ?? ''}`}>{count > 99 ? '99+' : count}</span>}
            </span>
            <span>{item.label}</span>
          </a>
        );
      })}
    </nav>
  );
}

/* ── Phone menu drawer: every destination ─────────────────────────────────── */

export function MobileDrawer({ page, open, onClose, onCreate }: { page: Page; open: boolean; onClose: () => void; onCreate: () => void }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="drawer-root" role="dialog" aria-modal="true" aria-label="Menu">
      <button type="button" className="drawer-scrim" aria-label="Close menu" onClick={onClose} tabIndex={-1} />
      <div className="drawer">
        <div className="drawer-head">
          <Brand />
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close menu"><X size={20} aria-hidden="true" /></button>
        </div>
        <button type="button" className="drawer-me" onClick={() => { onClose(); navigate('/profile'); }}>
          <Avatar user={state.me} size="md" showStatus />
          <span><b>{state.me.displayName}</b><small>@{state.me.username}</small></span>
        </button>
        <button type="button" className="btn btn-primary btn-block" onClick={() => { onClose(); onCreate(); }}><Plus size={17} aria-hidden="true" /> Create</button>
        <nav className="drawer-nav">
          {NAV_ITEMS.map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} onClick={onClose} />)}
        </nav>
      </div>
    </div>
  );
}
