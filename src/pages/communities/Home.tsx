/**
 * Community Home: the landing screen of a community. Branding, welcome,
 * announcements, featured channels, upcoming events, recent activity and
 * member information, kept to a few short lists.
 */
import { useState } from 'react';
import { CalendarDays, Crown, Hash, Megaphone, Settings, Sparkles, UserPlus, Users } from 'lucide-react';
import type { CommunityChannel, CommunityView } from '../../models';
import { Avatar, Pill } from '../../components/ui';
import { useStore, userOf } from '../../state/store';
import { channelMessagesOf, lastMessage, recentActivity, upcomingEvents, visibleStructure } from '../../state/communitySelectors';
import { ROLE_PLURAL, can, roleOf } from '../../lib/communityAccess';
import { compactNumber, timeAgo } from '../../lib/util';
import { CommunitySwitcher, SectionHeader } from './Space';
import { EventDate, eventTimeLabel } from './Events';
import { BannerArt, ChannelIcon, CommunityIcon, PrivacyPill, RichText, RoleBadge, StreamCard, spaceHref, useSpace } from './shared';

const MANAGE_PERMS = ['editProfile', 'manageChannels', 'manageMembers'] as const;

export function CommunityHome({ community: c }: { community: CommunityView }) {
  const { state } = useStore();
  const layout = useSpace();
  const me = state.me.uid;
  const [switcher, setSwitcher] = useState(false);
  const { channels } = visibleStructure(state, c);
  const myRole = roleOf(c, me);
  const canManage = MANAGE_PERMS.some(p => can(c, me, p));

  const announcementChannels = channels.filter(ch => ch.kind === 'announcements');
  const announcements = announcementChannels
    .flatMap(ch => channelMessagesOf(state, c.id, ch.id).map(message => ({ message, channel: ch })))
    .sort((a, b) => b.message.createdAt - a.message.createdAt)
    .slice(0, 3);

  const featuredIds = c.featuredChannelIds.filter(id => channels.some(ch => ch.id === id));
  const featured: CommunityChannel[] = (featuredIds.length
    ? featuredIds.map(id => channels.find(ch => ch.id === id)!)
    : channels.filter(ch => ch.kind !== 'announcements' && ch.viewRank === 1)).slice(0, 4);

  const events = upcomingEvents(state, c.id).slice(0, 3);
  const activity = recentActivity(state, c, 5, ch => ch.kind !== 'announcements');
  const online = c.members.filter(m => userOf(state, m.uid).status !== 'offline');
  const staff = c.members.filter(m => m.role !== 'member').length;
  const faces = [...online, ...c.members.filter(m => !online.includes(m))].slice(0, 8);

  return (
    <div className="space-page">
      <SectionHeader
        title={layout.desktop ? 'Home' : c.title}
        icon={layout.desktop ? undefined : <CommunityIcon community={c} size="sm" />}
        subtitle={layout.desktop ? undefined : `${compactNumber(c.memberCount)} members · ${online.length} online`}
        onTitleClick={layout.desktop ? undefined : () => setSwitcher(true)}
        membersToggle={layout.desktop}
      />
      <div className="space-scroll">
        <div className="space-content home">
          <section className="space-hero">
            <BannerArt style={c.bannerStyle} tone={c.colorScheme} className="space-hero-banner" />
            <div className="space-hero-body">
              <CommunityIcon community={c} size="xl" />
              <div className="space-hero-text">
                <h1>{c.title}</h1>
                <div className="chip-row">
                  <PrivacyPill privacy={c.privacy} />
                  <Pill tone="muted">{c.category}</Pill>
                  <RoleBadge role={myRole} />
                </div>
              </div>
              <div className="btn-row space-hero-actions">
                {can(c, me, 'invite') && <button type="button" className="btn btn-primary btn-sm" onClick={layout.openInvite}><UserPlus size={15} aria-hidden="true" /> Invite</button>}
                {canManage && <a className="btn btn-ghost btn-sm" href={spaceHref(c.id, 'settings')}><Settings size={15} aria-hidden="true" /> Manage</a>}
              </div>
            </div>
          </section>

          <div className="home-cols">
            <div className="home-main">
              <section className="home-card welcome-card" aria-labelledby="home-welcome">
                <h2 id="home-welcome"><Sparkles size={16} aria-hidden="true" /> Welcome</h2>
                <p className="pre-line">{c.welcomeMessage}</p>
              </section>

              <section className="home-card" aria-labelledby="home-announcements">
                <div className="home-card-head">
                  <h2 id="home-announcements"><Megaphone size={16} aria-hidden="true" /> Announcements</h2>
                  {announcementChannels[0] && <a className="link-btn" href={spaceHref(c.id, 'channel', announcementChannels[0].id)}>Open</a>}
                </div>
                {announcements.length ? (
                  <ul className="home-feed">
                    {announcements.map(({ message: m, channel: ch }) => (
                      <li key={m.id}>
                        <a href={spaceHref(c.id, 'channel', ch.id)} className="home-feed-item">
                          <Avatar user={userOf(state, m.authorId)} size="sm" />
                          <span>
                            <b>{userOf(state, m.authorId).displayName} <time>{timeAgo(m.createdAt)}</time></b>
                            <small className="clamp-2">{m.text ? <RichText text={m.text} meHandle={state.me.username} /> : 'Shared an attachment'}</small>
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted small">No announcements yet.</p>}
              </section>

              <section className="home-card" aria-labelledby="home-activity">
                <div className="home-card-head">
                  <h2 id="home-activity"><Hash size={16} aria-hidden="true" /> Recent activity</h2>
                  <a className="link-btn" href={spaceHref(c.id, 'channels')}>All channels</a>
                </div>
                {activity.length ? (
                  <ul className="home-feed">
                    {activity.map(({ message: m, channel: ch }) => (
                      <li key={m.id}>
                        <a href={spaceHref(c.id, 'channel', ch.id)} className="home-feed-item">
                          <Avatar user={userOf(state, m.authorId)} size="sm" />
                          <span>
                            <b>{m.authorId === me ? 'You' : userOf(state, m.authorId).displayName} <em>in #{ch.name}</em> <time>{timeAgo(m.createdAt)}</time></b>
                            <small className="clamp-1">{m.text ?? (m.attachment ? 'Shared media' : 'Shared a stream link')}</small>
                          </span>
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted small">It’s quiet. Start a conversation in a channel.</p>}
              </section>
            </div>

            <aside className="home-side" aria-label="Community details">
              {featured.length > 0 && (
                <section className="home-card" aria-labelledby="home-featured">
                  <h2 id="home-featured">Featured channels</h2>
                  <ul className="featured-list">
                    {featured.map(ch => {
                      const last = lastMessage(state, c.id, ch.id);
                      return (
                        <li key={ch.id}>
                          <a href={spaceHref(c.id, 'channel', ch.id)} className="featured-item">
                            <span className="ch-icon"><ChannelIcon kind={ch.kind} /></span>
                            <span><b>{ch.name}</b><small className="clamp-1">{ch.description || (last?.text ?? '')}</small></span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              <section className="home-card" aria-labelledby="home-events">
                <div className="home-card-head">
                  <h2 id="home-events"><CalendarDays size={16} aria-hidden="true" /> Upcoming events</h2>
                  <a className="link-btn" href={spaceHref(c.id, 'events')}>{events.length ? 'All' : 'Events'}</a>
                </div>
                {events.length ? (
                  <ul className="event-mini-list">
                    {events.map(e => (
                      <li key={e.id}>
                        <EventDate ts={e.startsAt} />
                        <span><b>{e.title}</b><small>{eventTimeLabel(e)}</small><small>{e.going.length} going{e.going.includes(me) ? ' · including you' : ''}</small></span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="muted small">Nothing scheduled yet.</p>}
              </section>

              <section className="home-card" aria-labelledby="home-members">
                <div className="home-card-head">
                  <h2 id="home-members"><Users size={16} aria-hidden="true" /> Members</h2>
                  <a className="link-btn" href={spaceHref(c.id, 'members')}>View all</a>
                </div>
                <p className="member-stats">
                  <span><b>{compactNumber(c.memberCount)}</b> members</span>
                  <span><b className="good-dot">{online.length}</b> online</span>
                  <span><b>{staff}</b> {staff === 1 ? 'staff member' : 'staff'}</span>
                </p>
                <a className="avatar-row" href={spaceHref(c.id, 'members')} aria-label="View all members">
                  {faces.map(m => <Avatar key={m.uid} user={userOf(state, m.uid)} size="sm" showStatus />)}
                </a>
                <p className="muted small"><Crown size={12} aria-hidden="true" /> {ROLE_PLURAL.owner}: {userOf(state, c.ownerUid).displayName}</p>
              </section>

              <section className="home-card" aria-labelledby="home-about">
                <h2 id="home-about">About</h2>
                <p className="muted">{c.description}</p>
                {c.rules.length > 0 && (
                  <>
                    <h3 className="home-subhead">Rules</h3>
                    <ol className="rules compact">{c.rules.slice(0, 4).map((r, i) => <li key={i}>{r}</li>)}</ol>
                  </>
                )}
                {c.streamLinks.length > 0 && <div className="stack-sm">{c.streamLinks.slice(0, 2).map(l => <StreamCard key={l.id} link={l} />)}</div>}
              </section>
            </aside>
          </div>
        </div>
      </div>
      {switcher && <CommunitySwitcher currentId={c.id} onClose={() => setSwitcher(false)} />}
    </div>
  );
}
