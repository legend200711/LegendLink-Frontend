/**
 * Legends Hangout navigation: messaging first, one system per screen size.
 *
 * Phones: a bottom bar (Chats · Contacts · Calls · Groups · Profile) and a top bar with the page title,
 * camera, notifications and a More button. More holds the social side of the app: Moments, Communities,
 * Social Feed, Flame Rewards and Filter Studio, plus Saved and Settings.
 * Tablet / desktop: a sidebar with the same main destinations, then the secondary ones under "More",
 * your profile and Log out. The community rail only appears inside Communities.
 */
import { useState } from 'react';
import {
  ArrowLeft, Bell, Bookmark, Camera, CircleUserRound, Compass, Contact, Crown, Flame, LayoutGrid, LogOut, Menu, MessageCircle, Phone, Plus,
  Settings, Sparkles, Users, WandSparkles,
  type LucideIcon,
} from 'lucide-react';
import type { Page } from '../types';
import { Avatar, CountBadge, Spinner } from './ui';
import { Modal } from './Modal';
import { useConfirm, useToast } from './feedback';
import { useOverlays } from './overlays';
import { useStore } from '../state/store';
import { notificationAllowed, useHangout } from '../state/hangout';
import { unreadTotal } from '../state/selectors';
import { PAGE_PATHS, navigate } from '../lib/router';
import { cx, errorMessage } from '../lib/util';
import { CommunityAvatar } from '../pages/communityUi';
import { CreateCommunity } from '../pages/CommunitiesPage';
import { COMMUNITIES_ENABLED, SOCIAL_ENABLED } from '../lib/features';

export interface NavItem {
  page: Page;
  label: string;
  icon: LucideIcon;
  hint: string;
}

/** Display name of every page (document title, phone top bar). */
export const PAGE_LABEL: Record<Page, string> = {
  Messages: 'Chats', Friends: 'Contacts', Calls: 'Calls', Groups: 'Groups', Profile: 'Profile',
  Moments: 'Moments', Communities: 'Communities', Home: 'Social Feed', Flames: 'Flame Rewards', Studio: 'Filter Studio',
  Notifications: 'Notifications', Saved: 'Saved', Settings: 'Settings',
};

/** Main destinations: the phone bottom bar and the top of the sidebar. */
const PRIMARY: NavItem[] = [
  { page: 'Messages', label: 'Chats',    icon: MessageCircle,   hint: 'Private and group chats' },
  { page: 'Friends',  label: 'Contacts', icon: Contact,         hint: 'Friends, requests and finding people' },
  { page: 'Calls',    label: 'Calls',    icon: Phone,           hint: 'Voice and video calls (not available yet)' },
  { page: 'Groups',   label: 'Groups',   icon: Users,           hint: 'Your group chats' },
  { page: 'Profile',  label: 'Profile',  icon: CircleUserRound, hint: 'Your profile' },
];
const NOTIFICATIONS: NavItem = { page: 'Notifications', label: 'Notifications', icon: Bell, hint: 'Activity for you' };

/** The social side of the app, one step away from messaging. */
const SOCIAL: NavItem[] = [
  { page: 'Moments',     label: 'Moments',       icon: Sparkles,     hint: 'Photos and videos that last 24 hours' },
  { page: 'Communities', label: 'Communities',   icon: Crown,        hint: 'Channels, roles and events' },
  { page: 'Home',        label: 'Social Feed',   icon: LayoutGrid,   hint: 'Posts from you and your friends' },
  { page: 'Flames',      label: 'Flame Rewards', icon: Flame,        hint: 'Streaks, points, frames and companions' },
  { page: 'Studio',      label: 'Filter Studio', icon: WandSparkles, hint: 'Live filters and photo editing' },
].filter(i => SOCIAL_ENABLED && (COMMUNITIES_ENABLED || i.page !== 'Communities')) as NavItem[];
const EXTRAS: NavItem[] = [
  { page: 'Saved',    label: 'Saved',    icon: Bookmark, hint: 'Things you kept' },
  { page: 'Settings', label: 'Settings', icon: Settings, hint: 'Account and preferences' },
].filter(i => SOCIAL_ENABLED || i.page !== 'Saved') as NavItem[];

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
  const incoming = state.requests.filter(r => r.toUid === me && r.status === 'pending' && !blocked.has(r.fromUid)).length;
  const prefs = state.settings.notifications;
  const stored = mode === 'live'
    ? hang.notifications.filter(n => !n.read && !blocked.has(n.fromUid) && notificationAllowed(n.kind, prefs)).length
    : state.notifications.filter(n => !n.read && (COMMUNITIES_ENABLED || n.kind !== 'community_invite')).length;
  return {
    Messages: unreadTotal(state),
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
  if (!COMMUNITIES_ENABLED || page !== 'Communities') return null;
  return <CommunityRailInner communityId={communityId} page={page} />;
}

function CommunityRailInner({ communityId, page }: { communityId?: string; page: Page }) {
  const hang = useHangout();
  const [createOpen, setCreateOpen] = useState(false);
  const mine = hang.communities.filter(c => hang.myRoles[c.id]);
  const exploring = page === 'Communities' && !communityId;
  return (
    <nav className="server-rail" aria-label="Your communities">
      <a href="#/messages" className="rail-brand" title="Back to Chats" aria-label="Back to Chats"><span className="brand-mark" aria-hidden="true"><span>LH</span><i /></span></a>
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
      <a href="#/messages" className="side-brand" aria-label="Legends Hangout, Chats"><Brand /></a>
      <nav className="side-nav">
        {[...PRIMARY.filter(i => i.page !== 'Profile'), NOTIFICATIONS].map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} />)}
      </nav>
      {SOCIAL_ENABLED && <span className="side-label">More</span>}
      <nav className={cx('side-nav', SOCIAL_ENABLED && 'side-more')} aria-label="More">
        {[...SOCIAL, ...EXTRAS].map(item => <NavLink key={item.page} item={item} active={page === item.page} count={badges[item.page]} />)}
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
  const badges = useNavBadges();
  const { openCamera } = useOverlays();
  const [more, setMore] = useState(false);
  const notif = badges.Notifications ?? 0;
  const main = PRIMARY.some(i => i.page === page);
  const back = () => { if (window.history.length > 1) window.history.back(); else navigate('/messages'); };
  return (
    <header className="topbar">
      {main
        ? <span className="brand-mark topbar-mark" aria-hidden="true"><span>LH</span><i /></span>
        : <button type="button" className="icon-btn topbar-btn" onClick={back} aria-label="Back"><ArrowLeft size={21} aria-hidden="true" /></button>}
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-actions">
        {SOCIAL_ENABLED && <button type="button" className="icon-btn topbar-btn" onClick={openCamera} aria-label="Open camera"><Camera size={21} aria-hidden="true" /></button>}
        <a href="#/notifications" className={cx('icon-btn topbar-btn', page === 'Notifications' && 'active')} aria-label={notif ? `Notifications, ${notif} unread` : 'Notifications'} aria-current={page === 'Notifications' ? 'page' : undefined}>
          <Bell size={21} aria-hidden="true" />{notif > 0 && <CountBadge count={notif} label="unread notifications" />}
        </a>
        {!SOCIAL_ENABLED ? <a href="#/settings" className={cx('icon-btn topbar-btn', page === 'Settings' && 'active')} aria-label="Settings"><Settings size={21} aria-hidden="true" /></a> : <button type="button" className={cx('icon-btn topbar-btn', more && 'active')} onClick={() => setMore(true)} aria-label="More" aria-haspopup="dialog" aria-expanded={more}>
          <Menu size={21} aria-hidden="true" />{!!badges.Communities && <span className="dot-badge" aria-hidden="true" />}
        </button>}
      </div>
      <MoreSheet open={more} onClose={() => setMore(false)} page={page} />
    </header>
  );
}

function MoreSheet({ open, onClose, page }: { open: boolean; onClose: () => void; page: Page }) {
  const badges = useNavBadges();
  return (
    <Modal open={open} onClose={onClose} title="More" size="sm" variant="sheet">
      <nav className="more-grid" aria-label="More">
        {SOCIAL.map(({ page: p, label, icon: Icon, hint }) => (
          <a key={p} href={`#${PAGE_PATHS[p]}`} className={cx('more-tile', page === p && 'active')} onClick={onClose} aria-current={page === p ? 'page' : undefined}>
            <span className="more-icon" aria-hidden="true"><Icon size={21} /></span>
            <span><b>{label}</b><small>{hint}</small></span>
            {!!badges[p] && <CountBadge count={badges[p]!} label={BADGE_LABEL[p]} />}
          </a>
        ))}
      </nav>
      <div className="phone-menu more-extras">
        {EXTRAS.map(({ page: p, label, icon: Icon }) => (
          <a key={p} href={`#${PAGE_PATHS[p]}`} className="phone-menu-row" onClick={onClose}><Icon size={18} aria-hidden="true" /><span>{label}</span></a>
        ))}
      </div>
    </Modal>
  );
}

/* ── Phone bottom bar ────────────────────────────────────────────────────── */

export function BottomBar({ page }: { page: Page }) {
  const { state } = useStore();
  const badges = useNavBadges();
  return (
    <nav className="tab-bar" aria-label="Main navigation">
      {PRIMARY.map(({ page: p, label, icon: Icon }) => {
        const active = page === p;
        const count = badges[p];
        return (
          <a key={p} href={`#${PAGE_PATHS[p]}`} className={cx('tab-item', active && 'active')} aria-current={active ? 'page' : undefined} aria-label={count ? `${label}, ${count} new` : label}>
            <span className="tab-icon">{p === 'Profile' ? <Avatar user={state.me} size="xs" /> : <Icon size={22} aria-hidden="true" />}{!!count && <CountBadge count={count} />}</span>
            <span className="tab-label">{label}</span>
          </a>
        );
      })}
    </nav>
  );
}
