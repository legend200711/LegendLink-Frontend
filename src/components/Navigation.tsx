import { useEffect, useRef, useState } from 'react';
import {
  Bell, Crown, Menu, MessageCircle, Plus, Sparkles, Users, CircleUserRound, X,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import type { AppMode, UserStatus } from '../models';
import { Avatar, CountBadge } from './ui';
import { useStore } from '../state/store';
import { PAGE_PATHS, navigate } from '../lib/router';
import { cx, msUntilUtcMidnight, utcDateKey } from '../lib/util';

export interface NavItem {
  page: Page;
  label: string;
  icon: LucideIcon;
  hint: string;
}

/**
 * Single source of truth for primary navigation — exactly 5 destinations,
 * same on every device.  Desktop sidebar and mobile drawer both render this list.
 * Secondary features (Flames, FilterStudio, Notifications, Settings) are
 * accessed from within their natural homes, not from primary nav.
 */
export const NAV_ITEMS: NavItem[] = [
  { page: 'Messages',    label: 'Chats',          icon: MessageCircle,   hint: 'Private and group conversations' },
  { page: 'Moments',     label: 'Moments',         icon: Sparkles,        hint: 'Nexus Moments — 24 hours' },
  { page: 'Friends',     label: 'Friends',         icon: Users,           hint: 'Friends, requests and Legend Flames' },
  { page: 'Communities', label: 'Communities',     icon: Crown,           hint: 'Becoming Legends communities' },
  { page: 'Profile',     label: 'Profile',         icon: CircleUserRound, hint: 'Your profile and settings' },
];

export function useNavBadges(): Partial<Record<Page, number>> {
  const { state } = useStore();
  const me = state.me.uid;
  const today = utcDateKey();
  const urgent = msUntilUtcMidnight() < 6 * 3_600_000;
  const flamesAtRisk = urgent
    ? state.flames.filter(f => f.streakCount > 0 && f.contributions[me] !== today && !f.pendingValidation).length
    : 0;
  const pendingRequests = state.requests.filter(r => r.status === 'pending' && r.toUid === me).length;
  return {
    Messages:      state.conversations.reduce((n, c) => n + (c.muted ? 0 : c.unreadCount), 0),
    // Friends badge shows pending requests + urgent flames combined
    Friends:       pendingRequests + flamesAtRisk,
    Notifications: state.notifications.filter(n => !n.read).length,
  };
}

/** Pages whose backend isn't ready yet — show a "Soon" tag in live mode. */
const COMING_SOON: Page[] = ['Communities' as Page];
const isComingSoon = (page: Page, mode: AppMode) => mode === 'live' && COMING_SOON.includes(page);

function SoonTag() {
  return <span className="soon-tag">Soon</span>;
}

const BADGE_LABEL: Partial<Record<Page, string>> = {
  Messages:      'unread messages',
  Friends:       'pending items',
  Notifications: 'unread notifications',
};

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <a href="#/messages" className={cx('brand', compact && 'compact')} aria-label="Legends Hangout home">
      <span className="brand-mark" aria-hidden="true"><span>LH</span><i /></span>
      {!compact && <span className="brand-text"><strong>LEGENDS <span>HANGOUT</span></strong><small>WHERE LEGENDS CONNECT.</small></span>}
    </a>
  );
}

/* ── Desktop persistent sidebar ───────────────────────────────────────────── */

export function Sidebar({ page, onCreate: _onCreate }: { page: Page; onCreate: () => void }) {
  const { state, actions, mode } = useStore();
  const badges = useNavBadges();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <Brand />
      <nav aria-label="Primary">
        {NAV_ITEMS.map(item => {
          const soon = isComingSoon(item.page, mode);
          return (
            <a
              key={item.page}
              href={`#${PAGE_PATHS[item.page]}`}
              className={cx('nav-item', page === item.page && 'active')}
              aria-current={page === item.page ? 'page' : undefined}
              title={soon ? `${item.hint} — coming soon` : item.hint}
            >
              <item.icon size={19} aria-hidden="true" />
              <span className="nav-label">{item.label}</span>
              {soon && <SoonTag />}
              {badges[item.page] ? <CountBadge count={badges[item.page]!} label={`${badges[item.page]} ${BADGE_LABEL[item.page] ?? 'new'}`} /> : null}
            </a>
          );
        })}
      </nav>
      <div className="sidebar-foot">
        <div className="status-card">
          <Avatar user={state.me} size="sm" showStatus />
          <div className="status-text">
            <b>{state.me.displayName}</b>
            <label>
              <span className="sr-only">Your status</span>
              <select value={state.me.status} onChange={e => actions.setStatus(e.target.value as UserStatus)}>
                <option value="online">Online</option>
                <option value="away">Away</option>
                <option value="busy">Do not disturb</option>
                <option value="offline">Appear offline</option>
              </select>
            </label>
          </div>
        </div>
        <div className="mode-chip" title={mode === 'demo' ? 'No backend connected. All data is simulated locally.' : 'Connected to the Legends Hangout backend.'}>
          <span className={cx('mode-dot', mode)} aria-hidden="true" />
          {mode === 'demo' ? 'Demo mode' : 'Live backend'} · v2.0
        </div>
      </div>
    </aside>
  );
}

/* ── Mobile slide-out drawer ──────────────────────────────────────────────── */

export function MobileDrawer({ page, open, onClose }: { page: Page; open: boolean; onClose: () => void }) {
  const { state, actions, mode } = useStore();
  const badges = useNavBadges();
  const drawerRef = useRef<HTMLElement>(null);

  // Lock body scroll when drawer is open.
  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  // Close on Escape key.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Focus the drawer when it opens.
  useEffect(() => {
    if (open) drawerRef.current?.focus();
  }, [open]);

  // Touch / swipe-to-close support (swipe left).
  const touchStartX = useRef(0);
  const handleTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const handleTouchEnd = (e: React.TouchEvent) => {
    const dx = touchStartX.current - e.changedTouches[0].clientX;
    if (dx > 60) onClose(); // swiped left 60px → close
  };

  if (!open) return null;

  return (
    <div className="drawer-root" role="dialog" aria-modal="true" aria-label="Navigation menu">
      {/* Backdrop — tap to close */}
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />

      {/* Drawer panel */}
      <nav
        ref={drawerRef}
        className="drawer"
        tabIndex={-1}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        aria-label="Primary"
      >
        <div className="drawer-head">
          <Brand />
          <button type="button" className="icon-btn drawer-close" onClick={onClose} aria-label="Close menu">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="drawer-nav">
          {NAV_ITEMS.map(item => {
            const soon = isComingSoon(item.page, mode);
            return (
              <a
                key={item.page}
                href={`#${PAGE_PATHS[item.page]}`}
                className={cx('drawer-item', page === item.page && 'active')}
                aria-current={page === item.page ? 'page' : undefined}
                onClick={onClose}
              >
                <span className="drawer-icon">
                  <item.icon size={21} aria-hidden="true" />
                  {badges[item.page] ? <CountBadge count={badges[item.page]!} label={`${badges[item.page]} ${BADGE_LABEL[item.page] ?? 'new'}`} /> : null}
                </span>
                <span className="drawer-label">{item.label}</span>
                {soon && <SoonTag />}
              </a>
            );
          })}
        </div>

        <div className="drawer-foot">
          <div className="status-card">
            <Avatar user={state.me} size="sm" showStatus />
            <div className="status-text">
              <b>{state.me.displayName}</b>
              <label>
                <span className="sr-only">Your status</span>
                <select value={state.me.status} onChange={e => actions.setStatus(e.target.value as UserStatus)}>
                  <option value="online">Online</option>
                  <option value="away">Away</option>
                  <option value="busy">Do not disturb</option>
                  <option value="offline">Appear offline</option>
                </select>
              </label>
            </div>
          </div>
          <div className="mode-chip" title={mode === 'demo' ? 'No backend connected.' : 'Connected to the Legends Hangout backend.'}>
            <span className={cx('mode-dot', mode)} aria-hidden="true" />
            {mode === 'demo' ? 'Demo mode' : 'Live backend'} · v2.0
          </div>
        </div>
      </nav>
    </div>
  );
}

/* ── Topbar (mobile header with hamburger) ───────────────────────────────── */

export function Topbar({ page, onCreate, onMenuOpen }: { page: Page; onCreate: () => void; onMenuOpen: () => void }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const item = NAV_ITEMS.find(n => n.page === page);
  const unread = badges.Notifications ?? 0;
  const isMessages = page === 'Messages';

  return (
    <header className="topbar">
      <div className="topbar-left">
        {/* Hamburger — only visible on mobile (hidden via CSS on tablet+) */}
        <button
          type="button"
          className="icon-btn topbar-hamburger"
          onClick={onMenuOpen}
          aria-label="Open navigation menu"
          aria-expanded="false"
        >
          <Menu size={22} aria-hidden="true" />
        </button>

        {isMessages ? (
          <span className="topbar-brand"><Brand compact /></span>
        ) : (
          <>
            <span className="topbar-brand"><Brand compact /></span>
            <div className="crumb"><span>LEGENDS HANGOUT</span><b aria-hidden="true">/</b>{(item?.label ?? page).toUpperCase()}</div>
          </>
        )}
      </div>
      <div className="topbar-actions">
        {isMessages && (
          <button type="button" className="icon-btn topbar-create" onClick={onCreate} aria-label="New message or share media">
            <Plus size={20} aria-hidden="true" />
          </button>
        )}
        <button type="button" className={cx('icon-btn', page === 'Notifications' && 'active')} onClick={() => navigate('/notifications')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell size={20} aria-hidden="true" />
          {unread > 0 && <CountBadge count={unread} label={`${unread} unread notifications`} />}
        </button>
        <button type="button" className="avatar-btn" onClick={() => navigate('/profile')} aria-label="Your profile">
          <Avatar user={state.me} size="sm" showStatus />
        </button>
      </div>
    </header>
  );
}

/* ── Kept for any existing import that references BottomNav ──────────────── */
/** @deprecated — replaced by MobileDrawer. No longer rendered. */
export function BottomNav(_props: { page: Page; onCreate: () => void }) {
  return null;
}
