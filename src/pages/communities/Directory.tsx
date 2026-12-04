/**
 * The Communities directory: My communities, Discover, Invitations, search
 * and community previews. Selecting a community you belong to enters its space.
 */
import { useMemo, useState } from 'react';
import { Check, Clock, Compass, Crown, Mail, Plus, Users } from 'lucide-react';
import type { CommunityView } from '../../models';
import { CountBadge, EmptyState, PageHeader, Pill, SearchField, Spinner, TabPanel, Tabs } from '../../components/ui';
import { useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { communityUnread, recentActivity } from '../../state/communitySelectors';
import { isMember, roleOf } from '../../lib/communityAccess';
import { useSpacePrefs } from '../../lib/spacePrefs';
import { navigate } from '../../lib/router';
import { compactNumber, cx, errorMessage, timeAgo } from '../../lib/util';
import { CreateCommunityModal } from './editors';
import { BannerArt, CATEGORIES, CommunityIcon, PrivacyPill, RoleBadge, spaceHref } from './shared';

export type DirectoryTab = 'mine' | 'discover' | 'invitations';

const TAB_PATH: Record<DirectoryTab, string> = { mine: '/communities', discover: '/communities/discover', invitations: '/communities/invitations' };

function matches(c: CommunityView, q: string) {
  return !q || c.title.toLowerCase().includes(q) || c.description.toLowerCase().includes(q) || c.category.toLowerCase().includes(q);
}

export function Directory({ tab, create }: { tab: DirectoryTab; create?: boolean }) {
  const { state } = useStore();
  const prefs = useSpacePrefs();
  const me = state.me.uid;
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [createOpen, setCreateOpen] = useState(Boolean(create));
  const q = query.trim().toLowerCase();

  const mine = useMemo(() => state.communities
    .filter(c => isMember(c, me))
    .map(c => ({ community: c, last: recentActivity(state, c, 1)[0], unread: communityUnread(state, prefs, c) }))
    .sort((a, b) => (b.last?.message.createdAt ?? b.community.createdAt) - (a.last?.message.createdAt ?? a.community.createdAt)),
  [state, prefs, me]);
  const invites = state.communities.filter(c => !isMember(c, me) && c.pendingInvites.includes(me));
  const requests = state.communities.filter(c => !isMember(c, me) && c.joinRequests.includes(me));
  const discover = state.communities.filter(c => !isMember(c, me) && !c.pendingInvites.includes(me));

  const setTab = (next: DirectoryTab) => navigate(TAB_PATH[next], { replace: true });
  const closeCreate = () => {
    setCreateOpen(false);
    if (create) navigate('/communities', { replace: true });
  };

  const loading = state.sync.communities === 'loading' && !state.communities.length;
  const failed = state.sync.communities === 'error' && !state.communities.length;

  return (
    <div className="page directory-page">
      <PageHeader
        title="Communities"
        subtitle="Each community is its own space with channels, members and events."
        actions={<button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}><Plus size={15} aria-hidden="true" /> Create</button>}
      />
      <div className="directory-search">
        <SearchField value={query} onChange={setQuery} placeholder="Search communities" label="Search communities" />
      </div>
      <Tabs idBase="communities" label="Community lists" value={tab} onChange={setTab} tabs={[
        { value: 'mine', label: 'My communities', count: mine.length },
        { value: 'discover', label: 'Discover' },
        { value: 'invitations', label: 'Invitations', count: invites.length },
      ]} />
      <TabPanel idBase="communities" value={tab} className="stack">
        {loading ? (
          <div className="center-pad"><Spinner size={22} label="Loading communities" /></div>
        ) : failed ? (
          <EmptyState icon={<Crown size={24} />} title="Couldn’t load communities" body="Check your connection and try again." action={<button type="button" className="btn btn-ghost" onClick={() => window.location.reload()}>Retry</button>} />
        ) : tab === 'mine' ? (
          <MyCommunities rows={mine.filter(r => matches(r.community, q))} total={mine.length} onCreate={() => setCreateOpen(true)} />
        ) : tab === 'discover' ? (
          <>
            <div className="chip-scroll" role="group" aria-label="Filter by category">
              {['All', ...CATEGORIES].map(cat => (
                <button key={cat} type="button" className={cx('chip', category === cat && 'active')} aria-pressed={category === cat} onClick={() => setCategory(cat)}>{cat}</button>
              ))}
            </div>
            <CommunityCards list={discover.filter(c => matches(c, q) && (category === 'All' || c.category === category))} empty={discover.length ? 'No communities match' : 'You’ve joined every community'} />
          </>
        ) : (
          <Invitations invites={invites.filter(c => matches(c, q))} requests={requests.filter(c => matches(c, q))} />
        )}
      </TabPanel>
      {createOpen && <CreateCommunityModal onClose={closeCreate} />}
    </div>
  );
}

// ─── My communities ──────────────────────────────────────────────────────────

function MyCommunities({ rows, total, onCreate }: {
  rows: { community: CommunityView; last?: ReturnType<typeof recentActivity>[number]; unread: { channels: number; mentions: number } }[];
  total: number;
  onCreate: () => void;
}) {
  const { state } = useStore();
  const me = state.me.uid;
  if (!total) {
    return (
      <EmptyState icon={<Crown size={24} />} title="You haven’t joined a community yet" body="Discover a community you like, or create your own space."
        action={<div className="btn-row"><a className="btn btn-primary" href="#/communities/discover"><Compass size={15} aria-hidden="true" /> Discover</a><button type="button" className="btn btn-ghost" onClick={onCreate}><Plus size={15} aria-hidden="true" /> Create</button></div>} />
    );
  }
  if (!rows.length) return <EmptyState compact icon={<Crown size={20} />} title="No communities match" body="Try another search." />;
  return (
    <ul className="space-list" aria-label="My communities">
      {rows.map(({ community: c, last, unread }) => {
        const author = last ? (last.message.authorId === me ? 'You' : userOf(state, last.message.authorId).displayName.split(' ')[0]) : '';
        const preview = last
          ? `#${last.channel.name} · ${author}: ${last.message.text ?? (last.message.attachment ? 'shared media' : 'shared a link')}`
          : c.description;
        return (
          <li key={c.id}>
            <a href={spaceHref(c.id)} className={cx('space-row', (unread.channels > 0 || unread.mentions > 0) && 'unread')}>
              <CommunityIcon community={c} />
              <span className="space-row-text">
                <b>{c.title} <RoleBadge role={roleOf(c, me)} compact /></b>
                <small>{preview}</small>
              </span>
              <span className="space-row-meta">
                {last && <time>{timeAgo(last.message.createdAt)}</time>}
                {unread.mentions > 0
                  ? <CountBadge count={unread.mentions} label={`${unread.mentions} mention${unread.mentions === 1 ? '' : 's'}`} />
                  : unread.channels > 0 ? <span className="unread-dot" aria-label="New messages" /> : null}
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

// ─── Discover ────────────────────────────────────────────────────────────────

export function useMembershipAction() {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.me.uid;
  return (c: CommunityView) => {
    try {
      if (c.pendingInvites.includes(me)) {
        actions.respondCommunityInvite(c.id, true);
        toast(`Welcome to ${c.title}!`);
        return;
      }
      if (c.joinRequests.includes(me)) {
        actions.cancelJoinRequest(c.id);
        toast('Join request withdrawn.', 'info');
        return;
      }
      const result = actions.joinCommunity(c.id);
      toast(result === 'joined' ? `You joined ${c.title}.` : `Request sent to ${c.title}. An admin will review it.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not join.'), 'error');
    }
  };
}

export function JoinButton({ community: c, size = 'sm' }: { community: CommunityView; size?: 'sm' | 'md' }) {
  const { state } = useStore();
  const act = useMembershipAction();
  const me = state.me.uid;
  const invited = c.pendingInvites.includes(me);
  const requested = c.joinRequests.includes(me);
  return (
    <button type="button" className={cx('btn', size === 'sm' && 'btn-sm', requested ? 'btn-ghost' : 'btn-primary')} onClick={() => act(c)}>
      {invited ? <><Check size={14} aria-hidden="true" /> Accept invite</>
        : requested ? <><Clock size={14} aria-hidden="true" /> Requested · Withdraw</>
          : c.privacy === 'private' ? 'Request to join' : 'Join'}
    </button>
  );
}

function CommunityCards({ list, empty }: { list: CommunityView[]; empty: string }) {
  const { state } = useStore();
  if (!list.length) return <EmptyState compact icon={<Compass size={20} />} title={empty} body="Try another search or category, or create your own." />;
  return (
    <div className="community-grid">
      {list.map(c => {
        const owner = userOf(state, c.ownerUid);
        return (
          <article key={c.id} className="panel community-card">
            <a href={spaceHref(c.id)} className="community-card-art" aria-label={`Preview ${c.title}`}>
              <BannerArt style={c.bannerStyle} tone={c.colorScheme} />
              <CommunityIcon community={c} size="lg" />
            </a>
            <div className="community-body">
              <h3><a href={spaceHref(c.id)}>{c.title}</a></h3>
              <div className="chip-row">
                <PrivacyPill privacy={c.privacy} />
                <Pill tone="muted">{c.category}</Pill>
              </div>
              <p className="clamp-2">{c.description}</p>
              <div className="community-meta">
                {!c.membersHidden && <span><Users size={13} aria-hidden="true" /> {compactNumber(c.memberCount)} members</span>}
                <span><Crown size={13} aria-hidden="true" /> {owner.displayName}</span>
              </div>
              <div className="btn-row">
                <a className="btn btn-ghost btn-sm" href={spaceHref(c.id)}>Preview</a>
                <JoinButton community={c} />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

// ─── Invitations ─────────────────────────────────────────────────────────────

function Invitations({ invites, requests }: { invites: CommunityView[]; requests: CommunityView[] }) {
  const { state, actions } = useStore();
  const toast = useToast();
  if (!invites.length && !requests.length) {
    return <EmptyState icon={<Mail size={24} />} title="No invitations" body="When someone invites you to a community, it shows up here. Requests you send to private communities show here too." />;
  }
  return (
    <div className="stack">
      {invites.length > 0 && (
        <section aria-labelledby="invites-heading">
          <h2 id="invites-heading" className="list-heading">Invited</h2>
          <ul className="space-list">
            {invites.map(c => (
              <li key={c.id} className="space-row static">
                <CommunityIcon community={c} />
                <span className="space-row-text">
                  <b>{c.title}</b>
                  <small>{userOf(state, c.ownerUid).displayName}’s community{c.membersHidden ? '' : ` · ${compactNumber(c.memberCount)} members`} · {c.privacy === 'private' ? 'Private' : 'Public'}</small>
                </span>
                <span className="space-row-actions">
                  <a className="btn btn-ghost btn-sm hide-mobile" href={spaceHref(c.id)}>Preview</a>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { actions.respondCommunityInvite(c.id, false); toast('Invitation declined.', 'info'); }}>Decline</button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => { actions.respondCommunityInvite(c.id, true); toast(`Welcome to ${c.title}!`); navigate(`/communities/${c.id}`); }}><Check size={14} aria-hidden="true" /> Accept</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {requests.length > 0 && (
        <section aria-labelledby="requests-heading">
          <h2 id="requests-heading" className="list-heading">Your requests</h2>
          <ul className="space-list">
            {requests.map(c => (
              <li key={c.id} className="space-row static">
                <CommunityIcon community={c} />
                <span className="space-row-text"><b>{c.title}</b><small>Waiting for an administrator to approve.</small></span>
                <span className="space-row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { actions.cancelJoinRequest(c.id); toast('Join request withdrawn.', 'info'); }}>Withdraw</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
