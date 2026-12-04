/**
 * A community's own environment: its own navigation, layout and sections.
 *
 * Desktop: community selector rail · category/channel navigation (collapsible)
 *          · selected content · optional member panel.
 * Phone:   one screen at a time with a back button at every level:
 *          Communities → Community Home → Channels → Channel conversation.
 *
 * The main LegendLink navigation is not repeated here: on desktop the main
 * sidebar stays visible (compact), and on phones the back button returns to
 * the Communities directory where the main tab bar is.
 */
import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft, CalendarDays, ChevronDown, Compass, FolderPlus, Hash, House, Images, PanelLeftClose, PanelLeftOpen, Plus,
  Settings, UserPlus, Users, X,
} from 'lucide-react';
import type { CommunityChannel, CommunityView } from '../../models';
import { Avatar, CountBadge, Spinner } from '../../components/ui';
import { Modal } from '../../components/Modal';
import { useStore, userOf } from '../../state/store';
import { communityUnread, spaceOf, upcomingEvents, visibleStructure } from '../../state/communitySelectors';
import { ROLE_LABEL, can, isMember, rankOf, roleOf } from '../../lib/communityAccess';
import { spacePrefs, useSpacePrefs } from '../../lib/spacePrefs';
import { navigate } from '../../lib/router';
import { compactNumber, cx } from '../../lib/util';
import { CategoryEditor, ChannelEditor, CreateCommunityModal, InviteModal } from './editors';
import { BannerArt, CommunityIcon, SpaceContext, spaceHref, spacePath, useMediaQuery, useSpace, type SpaceLayout, type SpaceSection } from './shared';
import { ChannelDirectory, ChannelTree } from './Channels';
import { ChannelView } from './ChannelView';
import { CommunityHome } from './Home';
import { MemberGroups, MembersSection, membersFor } from './Members';
import { EventsSection } from './Events';
import { MediaSection } from './Media';
import { SettingsSection } from './Settings';

export type { SpaceSection };

const SECTIONS: { id: Exclude<SpaceSection, 'channel'>; label: string; short: string; icon: typeof House }[] = [
  { id: 'home', label: 'Home', short: 'Home', icon: House },
  { id: 'channels', label: 'Channels', short: 'Channels', icon: Hash },
  { id: 'events', label: 'Events', short: 'Events', icon: CalendarDays },
  { id: 'members', label: 'Members', short: 'Members', icon: Users },
  { id: 'media', label: 'Shared media', short: 'Media', icon: Images },
  { id: 'settings', label: 'Community settings', short: 'Settings', icon: Settings },
];

type Editor = { kind: 'channel'; categoryId?: string } | { kind: 'category' } | { kind: 'invite' } | { kind: 'create' };

export function Space({ community, section, channelId, settingsPage }: {
  community: CommunityView;
  section: SpaceSection;
  channelId?: string;
  settingsPage?: string;
}) {
  const { state, actions } = useStore();
  const prefs = useSpacePrefs();
  const desktop = useMediaQuery('(min-width: 720px)');
  const dock = useMediaQuery('(min-width: 1240px)');
  const rank = rankOf(community, state.me.uid);
  const [drawer, setDrawer] = useState(false);
  const [phoneMembers, setPhoneMembers] = useState(false);
  const [editor, setEditor] = useState<Editor | null>(null);

  // Stream what this member may see. Re-subscribes when their role changes.
  useEffect(() => actions.watchSpace(community.id, rank), [actions, community.id, rank]);

  // Entering a community is entering a separate section of the app.
  useEffect(() => {
    document.body.dataset.space = 'open';
    return () => { delete document.body.dataset.space; };
  }, []);

  useEffect(() => { setDrawer(false); setPhoneMembers(false); }, [community.id]);

  const structure = visibleStructure(state, community);
  const space = spaceOf(state, community.id);
  const channel = section === 'channel' ? structure.channels.find(ch => ch.id === channelId) : undefined;

  // A channel link that no longer works (deleted, now private, or mistyped) falls back to the channel list.
  useEffect(() => {
    if (section === 'channel' && !channel && space.status !== 'loading') navigate(spacePath(community.id, 'channels'), { replace: true });
  }, [section, channel, space.status, community.id]);

  useEffect(() => {
    document.title = `${channel ? `#${channel.name} · ` : ''}${community.title} · LegendLink`;
  }, [channel, community.title]);

  const membersAllowed = section !== 'settings' && section !== 'members';
  const docked = desktop && dock && prefs.membersOpen && membersAllowed;
  const drawerShown = desktop && !dock && drawer && membersAllowed;

  const layout: SpaceLayout = {
    community,
    section,
    desktop,
    navOpen: prefs.navOpen,
    toggleNav: () => spacePrefs.setNavOpen(!prefs.navOpen),
    membersShown: desktop ? docked || drawerShown : phoneMembers,
    toggleMembers: () => {
      if (!desktop) setPhoneMembers(v => !v);
      else if (dock) spacePrefs.setMembersOpen(!prefs.membersOpen);
      else setDrawer(v => !v);
    },
    openCreateChannel: categoryId => setEditor({ kind: 'channel', categoryId }),
    openCreateCategory: () => setEditor({ kind: 'category' }),
    openInvite: () => setEditor({ kind: 'invite' }),
  };

  let content: ReactNode;
  switch (section) {
    case 'channel':
      content = channel ? <ChannelView key={channel.id} community={community} channel={channel} /> : <SpaceLoading label="Opening channel" />;
      break;
    case 'channels': content = <ChannelDirectory community={community} />; break;
    case 'members': content = <MembersSection community={community} />; break;
    case 'events': content = <EventsSection community={community} />; break;
    case 'media': content = <MediaSection community={community} />; break;
    case 'settings': content = <SettingsSection community={community} page={settingsPage} />; break;
    default: content = <CommunityHome community={community} />;
  }

  return (
    <SpaceContext.Provider value={layout}>
      {desktop ? (
        <div className={cx('space space-desktop', !prefs.navOpen && 'nav-closed', docked && 'members-docked')}>
          <CommunityRail currentId={community.id} onCreate={() => setEditor({ kind: 'create' })} />
          {prefs.navOpen && <SpaceNav community={community} section={section} channelId={channel?.id} />}
          <div className="space-main">{content}</div>
          {(docked || drawerShown) && <MemberPanel community={community} channel={channel} overlay={!docked} onClose={layout.toggleMembers} />}
        </div>
      ) : (
        <div className="space space-mobile">{content}</div>
      )}

      {!desktop && phoneMembers && (
        <Modal open onClose={() => setPhoneMembers(false)} title={channel ? `People in #${channel.name}` : 'Members'} size="sm" variant="sheet">
          <MemberGroups community={community} members={membersFor(community, channel)} />
        </Modal>
      )}
      {editor?.kind === 'channel' && <ChannelEditor community={community} defaultCategoryId={editor.categoryId} onClose={() => setEditor(null)} />}
      {editor?.kind === 'category' && <CategoryEditor community={community} onClose={() => setEditor(null)} />}
      {editor?.kind === 'invite' && <InviteModal community={community} onClose={() => setEditor(null)} />}
      {editor?.kind === 'create' && <CreateCommunityModal onClose={() => setEditor(null)} />}
    </SpaceContext.Provider>
  );
}

export function SpaceLoading({ label = 'Loading' }: { label?: string }) {
  return <div className="space-page"><div className="center-pad"><Spinner size={22} label={label} /></div></div>;
}

// ─── Community selector (desktop) ────────────────────────────────────────────

function CommunityRail({ currentId, onCreate }: { currentId: string; onCreate: () => void }) {
  const { state } = useStore();
  const prefs = useSpacePrefs();
  const me = state.me.uid;
  const joinedAt = (c: CommunityView) => c.members.find(m => m.uid === me)?.joinedAt ?? c.createdAt;
  const mine = state.communities.filter(c => isMember(c, me)).sort((a, b) => joinedAt(a) - joinedAt(b));
  return (
    <nav className="space-rail" aria-label="Your communities">
      <a href="#/communities" className="rail-btn rail-back" title="Back to all communities">
        <ArrowLeft size={19} aria-hidden="true" /><span className="sr-only">Back to all communities</span>
      </a>
      <span className="rail-sep" aria-hidden="true" />
      <ul className="rail-list">
        {mine.map(c => {
          const unread = communityUnread(state, prefs, c);
          const active = c.id === currentId;
          return (
            <li key={c.id}>
              <a href={spaceHref(c.id)} className={cx('rail-item', active && 'active', (unread.channels > 0 || unread.mentions > 0) && 'unread')} aria-current={active ? 'true' : undefined} title={c.title}>
                <CommunityIcon community={c} />
                <span className="sr-only">{c.title}{unread.mentions ? `, ${unread.mentions} mentions` : unread.channels ? ', new messages' : ''}</span>
                {unread.mentions > 0 && <span className="rail-badge" aria-hidden="true">{unread.mentions > 9 ? '9+' : unread.mentions}</span>}
              </a>
            </li>
          );
        })}
      </ul>
      <span className="rail-sep" aria-hidden="true" />
      <button type="button" className="rail-btn" onClick={onCreate} title="Create a community"><Plus size={20} aria-hidden="true" /><span className="sr-only">Create a community</span></button>
      <a href="#/communities/discover" className="rail-btn" title="Discover communities"><Compass size={20} aria-hidden="true" /><span className="sr-only">Discover communities</span></a>
    </nav>
  );
}

// ─── Category and channel navigation (desktop) ───────────────────────────────

function SpaceNav({ community, section, channelId }: { community: CommunityView; section: SpaceSection; channelId?: string }) {
  const { state } = useStore();
  const layout = useSpace();
  const me = state.me.uid;
  const myRole = roleOf(community, me);
  const manageChannels = can(community, me, 'manageChannels');
  const requests = can(community, me, 'manageMembers') ? community.joinRequests.length : 0;
  const upcoming = upcomingEvents(state, community.id).length;
  const meUser = userOf(state, me);

  return (
    <aside className="space-nav" aria-label={`${community.title} navigation`}>
      <header className="space-nav-head">
        <BannerArt style={community.bannerStyle} tone={community.colorScheme} className="space-nav-banner" />
        <a href={spaceHref(community.id)} className="space-nav-identity">
          <CommunityIcon community={community} size="sm" />
          <span><b>{community.title}</b><small>{community.privacy === 'private' ? 'Private' : 'Public'} · {compactNumber(community.memberCount)} members</small></span>
        </a>
        <button type="button" className="icon-btn" onClick={layout.toggleNav} aria-label="Hide channel list" aria-expanded="true" title="Hide channel list"><PanelLeftClose size={17} /></button>
      </header>

      <nav className="space-sections" aria-label="Community sections">
        {SECTIONS.map(s => {
          const active = section === s.id;
          const count = s.id === 'events' ? upcoming : s.id === 'members' ? requests : 0;
          return (
            <a key={s.id} href={spaceHref(community.id, ...(s.id === 'home' ? [] : [s.id]))} className={cx('space-section-link', active && 'active')} aria-current={active ? 'page' : undefined}>
              <s.icon size={17} aria-hidden="true" />
              <span>{s.label}</span>
              {count > 0 && (s.id === 'members'
                ? <CountBadge count={count} label={`${count} join request${count === 1 ? '' : 's'}`} />
                : <small className="section-count" aria-label={`${count} upcoming`}>{count}</small>)}
            </a>
          );
        })}
      </nav>

      <div className="space-nav-scroll">
        <div className="tree-heading">
          <span>Channels</span>
          {manageChannels && (
            <span className="tree-heading-actions">
              <button type="button" className="icon-btn" onClick={layout.openCreateCategory} aria-label="Create a category" title="Create a category"><FolderPlus size={15} /></button>
              <button type="button" className="icon-btn" onClick={() => layout.openCreateChannel()} aria-label="Create a channel" title="Create a channel"><Plus size={16} /></button>
            </span>
          )}
        </div>
        <ChannelTree community={community} activeId={channelId} variant="nav" />
      </div>

      <footer className="space-nav-foot">
        <Avatar user={meUser} size="sm" showStatus />
        <span><b>{meUser.displayName}</b><small>{myRole ? ROLE_LABEL[myRole] : ''}</small></span>
        {can(community, me, 'invite') && (
          <button type="button" className="icon-btn" onClick={layout.openInvite} aria-label="Invite friends" title="Invite friends"><UserPlus size={17} /></button>
        )}
      </footer>
    </aside>
  );
}

// ─── Member panel (desktop) ──────────────────────────────────────────────────

function MemberPanel({ community, channel, overlay, onClose }: { community: CommunityView; channel?: CommunityChannel; overlay: boolean; onClose: () => void }) {
  const { state } = useStore();
  const members = membersFor(community, channel);
  const online = members.filter(m => (state.users[m.uid]?.status ?? 'offline') !== 'offline').length;
  return (
    <aside className={cx('member-panel', overlay && 'overlay')} aria-label={channel ? `People who can see #${channel.name}` : 'Members'}>
      <header className="member-panel-head">
        <span>
          <b>{channel ? `In #${channel.name}` : 'Members'}</b>
          <small>{members.length} {members.length === 1 ? 'person' : 'people'} · {online} online</small>
        </span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Hide members"><X size={17} /></button>
      </header>
      <div className="member-panel-scroll">
        <MemberGroups community={community} members={members} compact />
      </div>
    </aside>
  );
}

// ─── Section header ──────────────────────────────────────────────────────────

/**
 * The top of every community screen. Desktop: channel-list toggle, title,
 * actions and the member-panel toggle. Phone: a back button, the title and
 * actions, plus the community's section strip on top-level screens.
 */
export function SectionHeader({ title, icon, subtitle, actions, back, strip = true, membersToggle = true, onTitleClick }: {
  title: ReactNode;
  icon?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Phone back target. Defaults to the community home (or the directory from the home). */
  back?: { href: string; label: string };
  strip?: boolean;
  membersToggle?: boolean;
  onTitleClick?: () => void;
}) {
  const layout = useSpace();
  const { community } = layout;
  const backTo = back ?? (layout.section === 'home'
    ? { href: '#/communities', label: 'Back to Communities' }
    : { href: spaceHref(community.id), label: `Back to ${community.title} home` });
  const titleBlock = (
    <span className="section-title-text">
      <b>{icon}{title}</b>
      {subtitle && <small>{subtitle}</small>}
    </span>
  );
  return (
    <>
      <header className="section-head">
        {layout.desktop ? (
          !layout.navOpen && (
            <button type="button" className="icon-btn" onClick={layout.toggleNav} aria-label="Show channel list" aria-expanded="false" title="Show channel list"><PanelLeftOpen size={18} /></button>
          )
        ) : (
          <a href={backTo.href} className="icon-btn section-back" aria-label={backTo.label} title={backTo.label}><ArrowLeft size={20} /></a>
        )}
        {onTitleClick
          ? <button type="button" className="section-title as-button" onClick={onTitleClick}>{titleBlock}<ChevronDown size={16} aria-hidden="true" /></button>
          : <div className="section-title">{titleBlock}</div>}
        <div className="section-actions">
          {actions}
          {membersToggle && (layout.desktop || strip === false) && (
            <button type="button" className={cx('icon-btn', layout.membersShown && 'active')} onClick={layout.toggleMembers} aria-pressed={layout.membersShown} aria-label={layout.membersShown ? 'Hide members' : 'Show members'} title="Members">
              <Users size={18} />
            </button>
          )}
        </div>
      </header>
      {!layout.desktop && strip && <SectionStrip />}
    </>
  );
}

function SectionStrip() {
  const { community, section } = useSpace();
  const current = section === 'channel' ? 'channels' : section;
  return (
    <nav className="section-strip" aria-label="Community sections">
      {SECTIONS.map(s => {
        const active = current === s.id;
        return (
          <a key={s.id} href={spaceHref(community.id, ...(s.id === 'home' ? [] : [s.id]))} className={cx('strip-link', active && 'active')} aria-current={active ? 'page' : undefined}>
            <s.icon size={15} aria-hidden="true" /> {s.short}
          </a>
        );
      })}
    </nav>
  );
}

/** Phone: switch to another of your communities from the community header. */
export function CommunitySwitcher({ currentId, onClose }: { currentId: string; onClose: () => void }) {
  const { state } = useStore();
  const prefs = useSpacePrefs();
  const me = state.me.uid;
  const mine = state.communities.filter(c => isMember(c, me));
  return (
    <Modal open onClose={onClose} title="Switch community" size="sm" variant="sheet"
      footer={<a className="btn btn-ghost btn-block" href="#/communities" onClick={onClose}>All communities</a>}>
      <ul className="space-list">
        {mine.map(c => {
          const unread = communityUnread(state, prefs, c);
          return (
            <li key={c.id}>
              <a href={spaceHref(c.id)} className={cx('space-row', c.id === currentId && 'selected')} onClick={onClose} aria-current={c.id === currentId ? 'true' : undefined}>
                <CommunityIcon community={c} />
                <span className="space-row-text"><b>{c.title}</b><small>{compactNumber(c.memberCount)} members</small></span>
                <span className="space-row-meta">
                  {unread.mentions > 0 ? <CountBadge count={unread.mentions} label={`${unread.mentions} mentions`} /> : unread.channels > 0 ? <span className="unread-dot" aria-label="New messages" /> : null}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
