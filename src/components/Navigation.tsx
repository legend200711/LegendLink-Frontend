import {
  Bell, Crown, MessageCircle, Sparkles, Users, CircleUserRound,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import { CountBadge } from './ui';
import { useStore } from '../state/store';
import { communityUnread } from '../state/communitySelectors';
import { isMember } from '../lib/communityAccess';
import { useSpacePrefs } from '../lib/spacePrefs';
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
 * same on every device. The desktop sidebar and the phone tab bar both render this list.
 * Secondary features (Flames, FilterStudio, Notifications, Settings) are
 * accessed from within their natural homes, not from primary nav.
 */
export const NAV_ITEMS: NavItem[] = [
  { page: 'Messages',    label: 'Chats',          icon: MessageCircle,   hint: 'Private and group conversations' },
  { page: 'Moments',     label: 'Moments',         icon: Sparkles,        hint: 'Nexus Moments, 24 hours' },
  { page: 'Friends',     label: 'Friends',         icon: Users,           hint: 'Friends, requests and Legend Flames' },
  { page: 'Communities', label: 'Communities',     icon: Crown,           hint: 'Becoming Legends communities' },
  { page: 'Profile',     label: 'Profile',         icon: CircleUserRound, hint: 'Your profile and settings' },
];

export function useNavBadges(): Partial<Record<Page, number>> {
  const { state } = useStore();
  const prefs = useSpacePrefs();
  const me = state.me.uid;
  const today = utcDateKey();
  const urgent = msUntilUtcMidnight() < 6 * 3_600_000;
  const flamesAtRisk = urgent
    ? state.flames.filter(f => f.streakCount > 0 && f.contributions[me] !== today && !f.pendingValidation).length
    : 0;
  const pendingRequests = state.requests.filter(r => r.status === 'pending' && r.toUid === me).length;
  // Communities: invitations waiting for an answer + @mentions in communities you belong to.
  const communityItems = state.communities.reduce((n, c) => (
    isMember(c, me) ? n + communityUnread(state, prefs, c).mentions : n + (c.pendingInvites.includes(me) ? 1 : 0)
  ), 0);
  return {
    Messages:      state.conversations.reduce((n, c) => n + (c.muted ? 0 : c.unreadCount), 0),
    // Friends badge shows pending requests + urgent flames combined
    Friends:       pendingRequests + flamesAtRisk,
    Communities:   communityItems,
    Notifications: state.notifications.filter(n => !n.read).length,
  };
}

const BADGE_LABEL: Partial<Record<Page, string>> = {
  Messages:      'unread messages',
  Friends:       'pending items',
  Communities:   'community invitations and mentions',
  Notifications: 'unread notifications',
};

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <a href="#/messages" className={cx('brand', compact && 'compact')} aria-label="LegendLink home">
      <span className="brand-mark" aria-hidden="true"><span>L</span><i /></span>
      {!compact && <span className="brand-text"><strong>LEGEND<span>LINK</span></strong><small>BY SHADOW NEXUS</small></span>}
    </a>
  );
}

function badgeFor(badges: Partial<Record<Page, number>>, page: Page) {
  const n = badges[page];
  return n ? <CountBadge count={n} label={`${n} ${BADGE_LABEL[page] ?? 'new'}`} /> : null;
}

/* ── Desktop / tablet sidebar ─────────────────────────────────────────────── */

export function Sidebar({ page }: { page: Page }) {
  const badges = useNavBadges();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <Brand />
      <nav aria-label="Primary">
        {NAV_ITEMS.map(item => (
          <a
            key={item.page}
            href={`#${PAGE_PATHS[item.page]}`}
            className={cx('nav-item', page === item.page && 'active')}
            aria-current={page === item.page ? 'page' : undefined}
            title={item.hint}
          >
            <item.icon size={20} aria-hidden="true" />
            <span className="nav-label">{item.label}</span>
            {badgeFor(badges, item.page)}
          </a>
        ))}
      </nav>
    </aside>
  );
}

/* ── Phone bottom tab bar ─────────────────────────────────────────────────── */

export function BottomNav({ page }: { page: Page }) {
  const badges = useNavBadges();
  return (
    <nav className="tabbar" aria-label="Primary">
      {NAV_ITEMS.map(item => (
        <a
          key={item.page}
          href={`#${PAGE_PATHS[item.page]}`}
          className={cx('tabbar-item', page === item.page && 'active')}
          aria-current={page === item.page ? 'page' : undefined}
        >
          <span className="tabbar-icon">
            <item.icon size={22} aria-hidden="true" />
            {badgeFor(badges, item.page)}
          </span>
          <span className="tabbar-label">{item.label}</span>
        </a>
      ))}
    </nav>
  );
}

/* ── Title bar ────────────────────────────────────────────────────────────── */

export function Topbar({ page }: { page: Page }) {
  const badges = useNavBadges();
  const title = page === 'Notifications' ? 'Notifications' : NAV_ITEMS.find(n => n.page === page)?.label ?? 'LegendLink';
  const unread = badges.Notifications ?? 0;

  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="topbar-brand"><Brand compact /></span>
        <span className="topbar-title">{title}</span>
      </div>
      <div className="topbar-actions">
        <button type="button" className={cx('icon-btn', page === 'Notifications' && 'active')} onClick={() => navigate('/notifications')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
          <Bell size={21} aria-hidden="true" />
          {unread > 0 && <CountBadge count={unread} label={`${unread} unread notifications`} />}
        </button>
      </div>
    </header>
  );
}
