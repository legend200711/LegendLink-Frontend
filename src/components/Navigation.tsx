import { useEffect, useRef, useState, type TouchEvent } from 'react';
import {
  Bell, Bookmark, CircleUserRound, Crown, Home, LogOut, Menu, MessageCircle, Settings, Sparkles, Users, X,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import { Avatar, CountBadge, Spinner } from './ui';
import { useConfirm, useToast } from './feedback';
import { useStore } from '../state/store';
import { notificationAllowed, useHangout } from '../state/hangout';
import { PAGE_PATHS } from '../lib/router';
import { cx, errorMessage } from '../lib/util';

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

/** The phone drawer lists every destination except Profile: the profile summary at its top is the Profile link. */
const DRAWER_ITEMS = NAV_ITEMS.filter(i => i.page !== 'Profile');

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

/** Sign out with confirmation. The only sign-out control: sidebar on desktop, drawer on phones. */
function useSignOut() {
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

/* ── Desktop / tablet sidebar: the one navigation system on large screens ── */

export function Sidebar({ page }: { page: Page }) {
  const { state, mode } = useStore();
  const badges = useNavBadges();
  const { signOut, busy } = useSignOut();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <Brand />
      <nav className="side-nav">
        {NAV_ITEMS.map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} />)}
      </nav>
      <div className="side-foot">
        <div className="me-card">
          <Avatar user={state.me} size="sm" showStatus />
          <span className="me-text"><b>{state.me.displayName}</b><small>@{state.me.username}</small></span>
        </div>
        <button type="button" className="nav-item logout-item" onClick={signOut} disabled={busy} title="Log out">
          {busy ? <Spinner size={18} label="Logging out" /> : <LogOut size={19} aria-hidden="true" />}<span className="nav-label">Log out</span>
        </button>
        <div className="mode-chip" title={mode === 'demo' ? 'No backend connected. Data is simulated in this browser.' : 'Connected to the Legends Hangout backend.'}>
          <span className={cx('mode-dot', mode === 'live' && 'live')} />{mode === 'demo' ? 'Demo mode' : 'Live'}
        </div>
      </div>
    </aside>
  );
}

/* ── Phone top bar: one hamburger, the brand, nothing else ───────────────── */

export function Topbar({ onMenuOpen, menuOpen }: { onMenuOpen: () => void; menuOpen: boolean }) {
  const badges = useNavBadges();
  const total = (badges.Messages ?? 0) + (badges.Notifications ?? 0);
  return (
    <header className="topbar">
      <button type="button" className="icon-btn topbar-menu" onClick={onMenuOpen} aria-label={total ? `Open menu, ${total} new` : 'Open menu'} aria-expanded={menuOpen} aria-controls="nav-drawer">
        <Menu size={22} aria-hidden="true" />
        {total > 0 && <span className="dot-badge" aria-hidden="true" />}
      </button>
      <Brand />
    </header>
  );
}

/* ── Phone navigation drawer ─────────────────────────────────────────────── */

export function MobileDrawer({ page, open, onClose }: { page: Page; open: boolean; onClose: () => void }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const { signOut, busy } = useSignOut();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number; dx: number } | null>(null);
  const [drag, setDrag] = useState(0);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    document.body.classList.add('drawer-open');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && panelRef.current) {
        const items = panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])');
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('drawer-open'); opener?.focus?.(); };
  }, [open, onClose]);

  // Swipe left to close.
  const onTouchStart = (e: TouchEvent) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0 }; };
  const onTouchMove = (e: TouchEvent) => {
    const t = touch.current; if (!t) return;
    const dx = e.touches[0].clientX - t.x, dy = e.touches[0].clientY - t.y;
    if (Math.abs(dy) > Math.abs(dx) && !t.dx) { touch.current = null; setDrag(0); return; }
    t.dx = Math.min(0, dx); setDrag(t.dx);
  };
  const onTouchEnd = () => {
    const dx = touch.current?.dx ?? 0;
    touch.current = null; setDrag(0);
    if (dx < -70) onClose();
  };

  if (!open) return null;
  return (
    <div className="drawer-root" role="dialog" aria-modal="true" aria-label="Menu" id="nav-drawer">
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" style={drag ? { opacity: Math.max(0, 1 + drag / 300) } : undefined} />
      <div className="drawer" ref={panelRef} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}
        style={drag ? { transform: `translateX(${drag}px)`, transition: 'none' } : undefined}>
        <div className="drawer-head">
          <Brand />
          <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close menu"><X size={20} aria-hidden="true" /></button>
        </div>
        <a href="#/profile" className={cx('drawer-me', page === 'Profile' && 'active')} onClick={onClose} aria-current={page === 'Profile' ? 'page' : undefined}>
          <Avatar user={state.me} size="md" showStatus />
          <span><b>{state.me.displayName}</b><small>@{state.me.username} · View profile</small></span>
        </a>
        <nav className="drawer-nav" aria-label="Main navigation">
          {DRAWER_ITEMS.map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} onClick={onClose} />)}
        </nav>
        <button type="button" className="nav-item logout-item drawer-logout" disabled={busy} onClick={() => { onClose(); signOut(); }}>
          {busy ? <Spinner size={18} label="Logging out" /> : <LogOut size={19} aria-hidden="true" />}<span className="nav-label">Log out</span>
        </button>
      </div>
    </div>
  );
}
