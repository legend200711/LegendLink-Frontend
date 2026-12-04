/**
 * The category → channel tree. Categories collapse (remembered per device),
 * private categories and channels only reach members the backend lets see them.
 */
import { ChevronDown, FolderPlus, Hash, Lock, Plus, Settings2 } from 'lucide-react';
import type { CommunityChannel, CommunityView } from '../../models';
import { CountBadge, EmptyState, Spinner } from '../../components/ui';
import { useStore, userOf } from '../../state/store';
import { lastMessage, spaceOf, unreadIn, visibleStructure } from '../../state/communitySelectors';
import { RANK_AUDIENCE, can } from '../../lib/communityAccess';
import { isCollapsed, notifyLevel, spacePrefs, useSpacePrefs } from '../../lib/spacePrefs';
import { cx, timeAgo } from '../../lib/util';
import { ChannelIcon, spaceHref, useSpace } from './shared';
import { SectionHeader } from './Space';

export function ChannelTree({ community, activeId, variant }: { community: CommunityView; activeId?: string; variant: 'nav' | 'list' }) {
  const { state } = useStore();
  const prefs = useSpacePrefs();
  const layout = useSpace();
  const me = state.me.uid;
  const { loose, groups } = visibleStructure(state, community);
  const status = spaceOf(state, community.id).status;
  const manage = can(community, me, 'manageChannels');

  if (!loose.length && !groups.length) {
    if (status === 'loading') return <div className="list-loading"><Spinner size={16} label="Loading channels" /> Loading channels…</div>;
    if (status === 'error') return <p className="muted small pad">Couldn’t load channels. Check your connection.</p>;
    return (
      <EmptyState compact icon={<Hash size={18} />} title="No channels yet"
        body={manage ? 'Create the first channel for your community.' : 'The team hasn’t created any channels you can see.'}
        action={manage ? <button type="button" className="btn btn-primary btn-sm" onClick={() => layout.openCreateChannel()}><Plus size={14} aria-hidden="true" /> New channel</button> : undefined} />
    );
  }

  const item = (ch: CommunityChannel) => <ChannelItem key={ch.id} community={community} channel={ch} active={ch.id === activeId} variant={variant} />;

  return (
    <div className={cx('channel-tree', `tree-${variant}`)}>
      {loose.length > 0 && <ul className="tree-channels">{loose.map(item)}</ul>}
      {groups.map(({ category, channels }) => {
        const collapsed = isCollapsed(prefs, community.id, category.id);
        // A collapsed category still shows the channel that's open, like most chat apps.
        const shown = collapsed ? channels.filter(ch => ch.id === activeId) : channels;
        const hiddenUnread = collapsed && channels.some(ch => ch.id !== activeId
          && notifyLevel(prefs, community.id, ch.id) !== 'none' && unreadIn(state, prefs, community, ch).unread);
        return (
          <section key={category.id} className={cx('tree-category', collapsed && 'collapsed')} aria-label={category.name}>
            <div className="tree-category-head">
              <button type="button" className="tree-toggle" aria-expanded={!collapsed} onClick={() => spacePrefs.toggleCollapsed(community.id, category.id)}>
                <ChevronDown size={13} className="chev" aria-hidden="true" />
                <span className="tree-category-name">{category.name}</span>
                {category.viewRank > 1 && <Lock size={11} aria-hidden="true" />}
                {category.viewRank > 1 && <span className="sr-only">, visible to {RANK_AUDIENCE[category.viewRank].toLowerCase()}</span>}
                {hiddenUnread && <span className="unread-dot" aria-label="New messages inside" />}
                {variant === 'list' && <small className="tree-count">{channels.length}</small>}
              </button>
              {manage && (
                <button type="button" className="icon-btn tree-add" onClick={() => layout.openCreateChannel(category.id)} aria-label={`Create a channel in ${category.name}`} title={`New channel in ${category.name}`}>
                  <Plus size={14} />
                </button>
              )}
            </div>
            {shown.length > 0 && <ul className="tree-channels">{shown.map(item)}</ul>}
            {!collapsed && !channels.length && <p className="tree-empty">No channels yet</p>}
          </section>
        );
      })}
    </div>
  );
}

function ChannelItem({ community, channel: ch, active, variant }: { community: CommunityView; channel: CommunityChannel; active: boolean; variant: 'nav' | 'list' }) {
  const { state } = useStore();
  const prefs = useSpacePrefs();
  const level = notifyLevel(prefs, community.id, ch.id);
  const { unread, mentions } = unreadIn(state, prefs, community, ch);
  const showUnread = !active && level !== 'none' && unread && (level === 'all' || mentions > 0);
  const last = variant === 'list' ? lastMessage(state, community.id, ch.id) : undefined;
  const lastAuthor = last ? (last.authorId === state.me.uid ? 'You' : userOf(state, last.authorId).displayName.split(' ')[0]) : '';
  const lastText = last ? (last.text ?? (last.attachment ? 'Shared media' : last.streamLink ? 'Shared a stream link' : '')) : '';
  const privateLabel = ch.viewRank > 1 ? `Private: ${RANK_AUDIENCE[ch.viewRank].toLowerCase()}` : '';
  return (
    <li>
      <a
        href={spaceHref(community.id, 'channel', ch.id)}
        className={cx('ch-link', `ch-${variant}`, active && 'active', showUnread && 'unread', level === 'none' && 'muted-channel')}
        aria-current={active ? 'page' : undefined}
        title={variant === 'nav' ? (ch.description || `#${ch.name}`) : undefined}
      >
        <span className="ch-icon"><ChannelIcon kind={ch.kind} size={variant === 'nav' ? 16 : 18} /></span>
        <span className="ch-text">
          <span className="ch-name">
            {ch.name}
            {ch.viewRank > 1 && <Lock size={11} aria-hidden="true" />}
            {privateLabel && <span className="sr-only">, {privateLabel}</span>}
          </span>
          {variant === 'list' && <small>{last ? `${lastAuthor}: ${lastText}` : ch.description || 'No messages yet'}</small>}
        </span>
        {variant === 'list' && last && <time className="ch-time">{timeAgo(last.createdAt)}</time>}
        {!active && mentions > 0 && level !== 'none'
          ? <CountBadge count={mentions} label={`${mentions} mention${mentions === 1 ? '' : 's'}`} />
          : showUnread ? <span className="unread-dot" aria-label="New messages" /> : null}
      </a>
    </li>
  );
}

/** "Channels": every category and channel this member can see. On phones, this is how you pick a channel. */
export function ChannelDirectory({ community }: { community: CommunityView }) {
  const { state } = useStore();
  const layout = useSpace();
  const manage = can(community, state.me.uid, 'manageChannels');
  const { channels } = visibleStructure(state, community);
  return (
    <div className="space-page">
      <SectionHeader
        title="Channels"
        icon={<Hash size={18} aria-hidden="true" />}
        subtitle={`${channels.length} channel${channels.length === 1 ? '' : 's'} you can see`}
        actions={manage && (
          <>
            <button type="button" className="icon-btn" onClick={layout.openCreateCategory} aria-label="Create a category" title="New category"><FolderPlus size={18} /></button>
            <a className="icon-btn" href={spaceHref(community.id, 'settings', 'channels')} aria-label="Manage channels" title="Manage channels"><Settings2 size={18} /></a>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => layout.openCreateChannel()}><Plus size={15} aria-hidden="true" /> Channel</button>
          </>
        )}
      />
      <div className="space-scroll">
        <div className="space-content narrow">
          <ChannelTree community={community} variant="list" />
        </div>
      </div>
    </div>
  );
}
