import { useState } from 'react';
import {
  Bell, Camera, CircleUserRound, Crown, Flame, House, LayoutGrid, MessageCircle, Plus, Settings, Users, WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import type { UserStatus } from '../models';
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
  { page: 'Home', label: 'Home', icon: House, hint: 'Your LegendLink space' },
  { page: 'Messages', label: 'Messages', icon: MessageCircle, hint: 'Private and group conversations' },
  { page: 'Friends', label: 'Friends', icon: Users, hint: 'Your people and requests' },
  { page: 'Moments', label: 'Nexus Moments', icon: Camera, hint: 'Moments that last 24 hours' },
  { page: 'Flames', label: 'Legend Flames', icon: Flame, hint: 'Daily streaks with friends' },
  { page: 'Communities', label: 'Becoming Legends', icon: Crown, hint: 'Communities and channels' },
  { page: 'FilterStudio', label: 'Filter Studio', icon: WandSparkles, hint: 'Photo filters' },
  { page: 'Notifications', label: 'Notifications', icon: Bell, hint: 'Activity and alerts' },
  { page: 'Profile', label: 'Profile', icon: CircleUserRound, hint: 'Your legendary identity' },
  { page: 'Settings', label: 'Settings', icon: Settings, hint: 'Privacy, notifications and theme' },
];

const SECTIONS: { label: string; pages: Page[] }[] = [
  { label: 'Connect', pages: ['Home', 'Messages', 'Friends', 'Notifications'] },
  { label: 'Share', pages: ['Moments', 'Flames', 'FilterStudio'] },
  { label: 'Belong', pages: ['Communities'] },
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

const BADGE_LABEL: Partial<Record<Page, string>> = {
  Messages: 'unread messages',
  Friends: 'friend requests',
  Notifications: 'unread notifications',
  Flames: 'flames at risk',
};

function NavButton({ item, active, badge, onSelect }: { item: NavItem; active: boolean; badge?: number; onSelect?: () => void }) {
  return (
    <a
      href={`#${PAGE_PATHS[item.page]}`}
      className={cx('nav-item', active && 'active')}
      aria-current={active ? 'page' : undefined}
      title={item.hint}
      onClick={onSelect}
    >
      <item.icon size={19} aria-hidden="true" />
      <span className="nav-label">{item.label}</span>
      {badge ? <CountBadge count={badge} label={`${badge} ${BADGE_LABEL[item.page] ?? 'new'}`} /> : null}
    </a>
  );
}

export function Brand({ compact }: { compact?: boolean }) {
  return (
    <a href="#/home" className={cx('brand', compact && 'compact')} aria-label="LegendLink home">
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
        <Plus size={17} aria-hidden="true" /><span>Create</span>
      </button>
      <nav aria-label="Primary">
        {SECTIONS.map(section => (
          <div className="nav-section" key={section.label}>
            <div className="nav-heading">{section.label}</div>
            {section.pages.map(p => {
              const item = NAV_ITEMS.find(n => n.page === p)!;
              return <NavButton key={p} item={item} active={page === p} badge={badges[p]} />;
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
          {mode === 'demo' ? 'Demo mode' : 'Live backend'} · v1.0
        </div>
      </div>
    </aside>
  );
}

const BOTTOM: Page[] = ['Home', 'Messages', 'Moments'];

export function BottomNav({ page, onCreate }: { page: Page; onCreate: () => void }) {
  const badges = useNavBadges();
  const [more, setMore] = useState(false);
  const morePages = NAV_ITEMS.filter(n => !BOTTOM.includes(n.page));
  const moreActive = !BOTTOM.includes(page);
  const moreBadge = morePages.reduce((n, item) => n + (badges[item.page] ?? 0), 0);
  const item = (p: Page) => NAV_ITEMS.find(n => n.page === p)!;

  return (
    <>
      <nav className="bottom-nav" aria-label="Primary">
        <BottomButton item={item('Home')} active={page === 'Home'} badge={badges.Home} />
        <BottomButton item={item('Messages')} active={page === 'Messages'} badge={badges.Messages} />
        <button type="button" className="bottom-create" onClick={onCreate} aria-label="Create and share media">
          <span aria-hidden="true"><Plus size={24} /></span>
        </button>
        <BottomButton item={item('Moments')} active={page === 'Moments'} label="Moments" />
        <button type="button" className={cx('bottom-item', moreActive && 'active')} onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more}>
          <span className="bottom-icon"><LayoutGrid size={21} aria-hidden="true" />{moreBadge > 0 && <i className="dot-badge" aria-hidden="true" />}</span>
          <span>More</span>
          {moreBadge > 0 && <span className="sr-only">{moreBadge} updates</span>}
        </button>
      </nav>
      <Modal open={more} onClose={() => setMore(false)} title="Go to" variant="sheet" size="sm">
        <div className="more-grid">
          {morePages.map(n => (
            <a key={n.page} href={`#${PAGE_PATHS[n.page]}`} className={cx('more-item', page === n.page && 'active')} aria-current={page === n.page ? 'page' : undefined} onClick={() => setMore(false)}>
              <span className="more-icon"><n.icon size={22} aria-hidden="true" />{badges[n.page] ? <CountBadge count={badges[n.page] ?? 0} label={`${badges[n.page]} ${BADGE_LABEL[n.page] ?? 'new'}`} /> : null}</span>
              <b>{n.label}</b>
              <small>{n.hint}</small>
            </a>
          ))}
        </div>
      </Modal>
    </>
  );
}

function BottomButton({ item, active, badge, label }: { item: NavItem; active: boolean; badge?: number; label?: string }) {
  return (
    <a href={`#${PAGE_PATHS[item.page]}`} className={cx('bottom-item', active && 'active')} aria-current={active ? 'page' : undefined}>
      <span className="bottom-icon">
        <item.icon size={21} aria-hidden="true" />
        {badge ? <CountBadge count={badge} label={`${badge} ${BADGE_LABEL[item.page] ?? 'new'}`} /> : null}
      </span>
      <span>{label ?? item.label}</span>
    </a>
  );
}

export function Topbar({ page, onCreate }: { page: Page; onCreate: () => void }) {
  const { state } = useStore();
  const badges = useNavBadges();
  const item = NAV_ITEMS.find(n => n.page === page)!;
  const unread = badges.Notifications ?? 0;
  return (
    <header className="topbar">
      <div className="topbar-left">
        <span className="topbar-brand"><Brand compact /></span>
        <div className="crumb"><span>LEGENDLINK</span><b aria-hidden="true">/</b>{item.label.toUpperCase()}</div>
      </div>
      <div className="topbar-actions">
        <button type="button" className="btn btn-primary btn-sm topbar-create" onClick={onCreate}><Plus size={16} aria-hidden="true" /> Create</button>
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
