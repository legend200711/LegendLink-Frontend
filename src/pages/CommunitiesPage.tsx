/**
 * Communities destination. Routes (all under #/communities):
 *
 *   (none) · discover · invitations · new      the directory
 *   {id}                                       Community Home (or a preview for non-members)
 *   {id}/channels                              category and channel list
 *   {id}/channel/{channelId}                   a channel conversation
 *   {id}/members · events · media              community sections
 *   {id}/settings[/{page}]                     management screens
 */
import { useEffect } from 'react';
import { ArrowLeft, Crown } from 'lucide-react';
import { EmptyState, Spinner } from '../components/ui';
import { useStore } from '../state/store';
import { communityOf, spaceOf } from '../state/communitySelectors';
import { isMember } from '../lib/communityAccess';
import { navigate } from '../lib/router';
import { Directory } from './communities/Directory';
import { Preview } from './communities/Preview';
import { Space } from './communities/Space';
import { spacePath, type SpaceSection } from './communities/shared';

const SECTIONS: SpaceSection[] = ['home', 'channels', 'channel', 'members', 'events', 'media', 'settings'];

export function CommunitiesPage({ segments }: { segments: string[] }) {
  const [first, ...rest] = segments;
  if (!first) return <Directory tab="mine" />;
  if (first === 'discover') return <Directory tab="discover" />;
  if (first === 'invitations') return <Directory tab="invitations" />;
  if (first === 'new') return <Directory tab="mine" create />;
  return <CommunityRoute communityId={first} rest={rest} />;
}

function CommunityRoute({ communityId, rest }: { communityId: string; rest: string[] }) {
  const { state } = useStore();
  const community = communityOf(state, communityId);
  const member = community ? isMember(community, state.me.uid) : false;
  const requested = (rest[0] ?? 'home') as SpaceSection;
  const legacy = Boolean(rest[0]) && !SECTIONS.includes(requested);
  const space = community ? spaceOf(state, community.id) : undefined;

  // Older links were /communities/{id}/{channel}. Send them to the new channel route.
  useEffect(() => {
    if (!community || !legacy || !member) return;
    const target = space?.channels.find(ch => ch.id === rest[0] || ch.name === rest[0]);
    if (target) navigate(spacePath(community.id, 'channel', target.id), { replace: true });
    else if (space?.status !== 'loading') navigate(spacePath(community.id), { replace: true });
  }, [community, legacy, member, rest, space]);

  // Non-members see the preview at the community's own address.
  useEffect(() => {
    if (community && !member && rest.length) navigate(spacePath(community.id), { replace: true });
  }, [community, member, rest.length]);

  if (!community) {
    if (state.sync.communities === 'loading') {
      return <div className="page"><div className="center-pad"><Spinner size={24} label="Loading community" /></div></div>;
    }
    return (
      <div className="page">
        <EmptyState icon={<Crown size={26} />} title="Community not found" body="It may have been deleted, or the link is wrong."
          action={<a className="btn btn-ghost" href="#/communities"><ArrowLeft size={15} aria-hidden="true" /> Back to communities</a>} />
      </div>
    );
  }

  if (!member) return <Preview community={community} />;
  if (legacy) return <div className="page"><div className="center-pad"><Spinner size={22} label="Opening channel" /></div></div>;

  return (
    <Space
      community={community}
      section={requested}
      channelId={requested === 'channel' ? rest[1] : undefined}
      settingsPage={requested === 'settings' ? rest[1] : undefined}
    />
  );
}
