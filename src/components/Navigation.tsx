import { useState } from 'react';
import {
  Bell, Camera, CircleUserRound, Crown, Flame, MessageCircle, Plus, Settings, Users, WandSparkles,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import type { AppMode, UserStatus } from '../models';
import { Avatar, CountBadge } from './ui';
import { Modal } from './Modal';
import { useStore } from '../state/store';
import { PAGE_PATHS, navigate } from '../lib/router';
import { cx, msUntilUtcMidnight, utcDateKey } from '../lib/util';

export interface NavItem {
  page: Page;
  label: string;
  icon: LucideIcon;
  hint: string;
}

export const NAV_ITEMS: NavItem[] = [
  { page: 'Messages', label: 'Chats', icon: MessageCircle, hint: 'Private and group conversations' },
  { page: 'Moments', label: 'Moments', icon: Sparkles, hint: 'Nexus Moments — 24 hours' },
  { page: 'Friends', label: 'Friends', icon: Users, hint: 'Your people and requests' },
  { page: 'Communities', label: 'Legends', icon: Crown, hint: 'Becoming Legends communities' },
  { page: 'Profile', label: 'Profile', icon: CircleUserRound, hint: 'Your legendary identity' },
  // Secondary pages (accessible via sidebar / more menu)
  { page: 'Home', label: 'Dashboard', icon: Sparkles, hint: 'Activity dashboard' },
  { page: 'Flames', label: 'Flames', icon: Flame, hint: 'Daily streaks with friends' },
  { page: 'FilterStudio', label: 'Filter Studio', icon: WandSparkles, hint: 'Photo filters' },
  { page: 'Notifications', label: 'Notifications', icon: Bell, hint: 'Activity and alerts' },
  { page: 'Settings', label: 'Settings', icon: Settings, hint: 'Privacy, notifications and theme' },
];

// Primary 5 nav items for bottom nav
const PRIMARY_NAV: Page[] = ['Messages', 'Moments', 'Friends', 'Communities', 'Profile'];

const SIDEBAR_SECTIONS: { label: string; pages: Page[] }[] = [
  { label: 'Communicate', pages: ['Messages', 'Friends', 'Moments'] },
  { label: 'Connect', pages: ['Communities', 'Flames'] },
  { label: 'Create', pages: ['FilterStudio', 'Notifications'] },
  { label: 'You', pages: ['Profile', 'Settings'] },
];

export function useNavBadges(): Partial<Record<Page, number>> {
  const { state } = useStore();
  const me = state.me.uid;
  const today = utcDateKey();
  const urgent = msUntilUtcMidnight() < 6 * 3_600_000;
  return {
    Messages: state.conversations.reduce((n, c) => n + (c.muted ? 0 : c.unreadCount), 0),
    Friends: state.requests.filter(r => r.status === 'pending' && r.toUid === me).length,
    Notifications: state.notifications.filter(n => !n.read).length,
    Flames: urgent ? state.flames.filter(f => f.streakCount > 0 && f.contributions[me] !== today && !f.pendingValidation).length : 0,
  };
}

/** Pages whose backend isn't ready yet: in live mode they get a "Soon" tag in the navigation. */
const COMING_SOON: Page[] = ['Communities'];
const isComingSoon = (page: Page, mode: AppMode) => mode === 'live' && COMING_SOON.includes(page);

function SoonTag() {
  return <span className="soon-tag">Soon</span>;
}

const BADGE_LABEL: Partial<Record<Page, string>> = {
  Messages: 'unread messages',
  Friends: 'friend requests',
  Notifications: 'unread notifications',
  Flames: 'flames at risk',
};

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <a href="#/messages" className={cx('brand', compact && 'compact')} aria-label="LegendLink home">
      <span className="brand-mark" aria-hidden="true"><span>L</span><i /></span>
      {!compact && <span className="brand-text"><strong>LEGEND<span>LINK</span></strong><small>BY SHADOW NEXUS</small></span>}
    </a>
  );
}

export function Sidebar({ page, onCreate }: { page: Page; onCreate: () => void }) {
  const { state, actions, mode } = useStore();
  const badges = useNavBadges();
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <Brand />
      <button type="button" className="btn btn-primary sidebar-create" onClick={onCreate}>
        <Camera size={17} aria-hidden="true" /><span>New Message</span>
      </button>
      <nav aria-label="Primary">
        {SIDEBAR_SECTIONS.map(section => (
          <div className="nav-section" key={section.label}>
            <div className="nav-heading">{section.label}</div>
            {section.pages.map(p => {
              const item = NAV_ITEMS.find(n => n.page === p)!;
              const soon = isComingSoon(p, mode);
              return (
                <a
                  key={p}
                  href={`#${PAGE_PATHS[item.page]}`}
                  className={cx('nav-item', page === p && 'active')}
                  aria-current={page === p ? 'page' : undefined}
                  title={soon ? `${item.hint} — coming soon` : item.hint}
                >
                  <item.icon size={19} aria-hidden="true" />
                  <span className="nav-label">{item.label}</span>
                  {soon && <SoonTag />}
                  {badges[p] ? <CountBadge count={badges[p]!} label={`${badges[p]} ${BADGE_LABEL[p] ?? 'new'}`} /> : null}
                </a>
              );
            })}
          </div>
        ))}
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
        <div className="mode-chip" title={mode === 'demo' ? 'No backend connected. All data is simulated locally.' : 'Connected to the LegendLink backend.'}>
          <span className={cx('mode-dot', mode)} aria-hidden="true" />
          {mode === 'demo' ? 'Demo mode' : 'Live backend'} · v2.0
        </div>
      </div>
    </aside>
  );
}

export function BottomNav({ page, onCreate }: { page: Page; onCreate: () => void }) {
  const { mode } = useStore();
  const badges = useNavBadges();
  const [more, setMore] = useState(false);

  const primaryItems = PRIMARY_NAV.map(p => NAV_ITEMS.find(n => n.page === p)!);
  // Insert camera button between Friends and Communities
  const leftItems = primaryItems.slice(0, 2);  // Messages, Moments
  const rightItems = primaryItems.slice(2);     // Friends, Communities, Profile

  const secondaryPages = NAV_ITEMS.filter(n => !PRIMARY_NAV.includes(n.page));
  const secondaryBadge = secondaryPages.reduce((n, item) => n + (badges[item.page] ?? 0), 0);

  return (
    <>
      <nav className="bottom-nav" aria-label="Primary">
        {leftItems.map(item => (
          <BottomButton key={item.page} item={item} active={page === item.page} badge={badges[item.page]} soon={isComingSoon(item.page, mode)} />
        ))}
        <div className="bottom-create-wrap">
          <button type="button" className="bottom-create-btn" onClick={onCreate} aria-label="Share media or create a Moment">
            <span aria-hidden="true"><Camera size={22} /></span>
          </button>
        </div>
        {rightItems.map(item => (
          <BottomButton key={item.page} item={item} active={page === item.page} badge={badges[item.page]} soon={isComingSoon(item.page, mode)} />
        ))}
      </nav>
      {more && (
        <Modal open={more} onClose={() => setMore(false)} title="More" variant="sheet" size="sm">
          <div className="more-grid">
            {secondaryPages.map(n => (
              <a key={n.page} href={`#${PAGE_PATHS[n.page]}`} className={cx('more-item', page === n.page && 'active')} aria-current={page === n.page ? 'page' : undefined} onClick={() => setMore(false)}>
                <span className="more-icon"><n.icon size={22} aria-hidden="true" />{badges[n.page] ? <CountBadge count={badges[n.page] ?? 0} label={`${badges[n.page]} ${BADGE_LABEL[n.page] ?? 'new'}`} /> : null}</span>
                <b>{n.label}</b>
                <small>{n.hint}</small>
              </a>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

function BottomButton({ item, active, badge, soon }: { item: NavItem; active: boolean; badge?: number; soon?: boolean }) {
  return (
    <a href={`#${PAGE_PATHS[item.page]}`} className={cx('bottom-item', active && 'active')} aria-current={active ? 'page' : undefined}>
      <span className="bottom-icon">
        <item.icon size={21} aria-hidden="true" />
        {badge ? <CountBadge count={badge} label={`${badge} ${BADGE_LABEL[item.page] ?? 'new'}`} /> : soon ? <SoonTag /> : null}
      </span>
      <span>{item.label}</span>
    </a>
  );
}

export function Topbar({ page, onCreate }: { page: Page; onCreate: () => void }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const item = NAV_ITEMS.find(n => n.page === page)!;
  const unread = badges.Notifications ?? 0;

  // On Messages page, show LegendLink brand; on others show page name
  const isMessages = page === 'Messages';

  return (
    <header className="topbar">
      <div className="topbar-left">
        {isMessages ? (
          <span className="topbar-brand"><Brand compact /></span>
        ) : (
          <>
            <span className="topbar-brand"><Brand compact /></span>
            <div className="crumb"><span>LEGENDLINK</span><b aria-hidden="true">/</b>{item.label.toUpperCase()}</div>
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
