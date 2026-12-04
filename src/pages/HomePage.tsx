import { useMemo } from 'react';
import {
  AudioLines, Bell, Camera, ChevronRight, Crown, Flame, Image as ImageIcon, Megaphone, MessageCircle, Plus, Sparkles,
  TriangleAlert, UserPlus, Users, Video, WandSparkles,
} from 'lucide-react';
import { Avatar, EmptyState, GroupAvatar, Panel, Pill, statusLabel } from '../components/ui';
import { MediaPickerButton } from '../components/Media';
import { useOverlays } from '../components/overlays';
import { useToast } from '../components/feedback';
import { conversationTitle, otherParticipant, useStore, userOf } from '../state/store';
import { flameInfo, hasUnseen, myMoments, onlineFriends, sortedConversations, storyGroups, suggestedUsers } from '../state/selectors';
import { navigate } from '../lib/router';
import { countdown, cx, errorMessage, greeting, timeAgo } from '../lib/util';
import { NotificationIcon } from './NotificationsPage';

export function HomePage() {
  const { state, actions, mode } = useStore();
  const { openShare, openStories, openUser } = useOverlays();
  const toast = useToast();
  const me = state.me;

  const conversations = sortedConversations(state).slice(0, 4);
  const groups = useMemo(() => storyGroups(state), [state]);
  const mine = myMoments(state).active;
  const online = onlineFriends(state);
  const flames = state.flames.filter(f => f.streakCount > 0).sort((a, b) => b.streakCount - a.streakCount).slice(0, 3);
  const atRisk = state.flames.filter(f => flameInfo(state, f).urgent);
  const joined = state.communities.filter(c => c.members.some(m => m.uid === me.uid));
  const highlights = state.posts
    .filter(p => joined.some(c => c.id === p.communityId))
    .sort((a, b) => (Number(b.announcement) - Number(a.announcement)) || b.createdAt - a.createdAt)
    .slice(0, 3);
  const notifications = [...state.notifications].sort((a, b) => Number(a.read) - Number(b.read) || b.createdAt - a.createdAt).slice(0, 3);
  const suggestions = suggestedUsers(state, 3);
  const suggestedCommunities = state.communities.filter(c => !c.members.some(m => m.uid === me.uid)).slice(0, 2);
  const unread = state.conversations.reduce((n, c) => n + c.unreadCount, 0);

  const addFriend = async (uid: string) => {
    try {
      await actions.sendFriendRequest(uid);
      toast(`Friend request sent to ${userOf(state, uid).displayName}.`);
    } catch (err) {
      toast(errorMessage(err, 'Request could not be sent.'), 'error');
    }
  };

  return (
    <div className="page home-page">
      <section className="hero-card">
        <div className="hero-atmosphere" aria-hidden="true" />
        <div className="hero-main">
          <button type="button" className="hero-avatar" onClick={() => navigate('/profile')} aria-label="Open your profile">
            <Avatar user={me} size="xl" showStatus />
          </button>
          <div>
            <div className="eyebrow"><span aria-hidden="true" />{statusLabel(me.status).toUpperCase()}</div>
            <h1>{greeting()}, {me.displayName.split(' ')[0]}.</h1>
            <p>{unread > 0 ? `You have ${unread} unread message${unread === 1 ? '' : 's'}` : 'You’re all caught up'}{atRisk.length > 0 ? ` and ${atRisk.length} flame${atRisk.length === 1 ? '' : 's'} need you today.` : '.'}</p>
          </div>
        </div>
        <div className="quick-create" role="group" aria-label="Quick create">
          <button type="button" className="quick-btn primary" onClick={() => openShare()}><Plus size={18} aria-hidden="true" /><span>Share media</span></button>
          <MediaPickerButton className="quick-btn" kinds={['image']} onPick={file => openShare({ file })} onError={m => toast(m, 'error')} label="Share a photo"><ImageIcon size={18} aria-hidden="true" /><span>Photo</span></MediaPickerButton>
          <MediaPickerButton className="quick-btn" kinds={['video']} onPick={file => openShare({ file })} onError={m => toast(m, 'error')} label="Share a video"><Video size={18} aria-hidden="true" /><span>Video</span></MediaPickerButton>
          <MediaPickerButton className="quick-btn" kinds={['audio']} onPick={file => openShare({ file })} onError={m => toast(m, 'error')} label="Share audio"><AudioLines size={18} aria-hidden="true" /><span>Audio</span></MediaPickerButton>
          <button type="button" className="quick-btn" onClick={() => openShare({ target: { kind: 'moment' }, title: 'New Nexus Moment' })}><Camera size={18} aria-hidden="true" /><span>Moment</span></button>
          <button type="button" className="quick-btn" onClick={() => navigate('/studio')}><WandSparkles size={18} aria-hidden="true" /><span>Filters</span></button>
        </div>
      </section>

      <div className="stat-row">
        <button type="button" className="stat-tile" onClick={() => navigate('/messages')}>
          <span className="stat-icon tone-blue" aria-hidden="true"><MessageCircle size={18} /></span>
          <small>Unread</small><b>{unread}</b><em>{state.conversations.length} conversations</em>
        </button>
        <button type="button" className="stat-tile" onClick={() => navigate('/flames')}>
          <span className="stat-icon tone-orange" aria-hidden="true"><Flame size={18} /></span>
          <small>Active flames</small><b>{state.flames.filter(f => f.streakCount > 0).length}</b><em>{atRisk.length ? `${atRisk.length} at risk` : 'All burning'}</em>
        </button>
        <button type="button" className="stat-tile" onClick={() => navigate('/friends')}>
          <span className="stat-icon tone-green" aria-hidden="true"><Users size={18} /></span>
          <small>Friends online</small><b>{online.length}</b><em>of {state.friendIds.length} friends</em>
        </button>
        <button type="button" className="stat-tile" onClick={() => navigate('/communities')}>
          <span className="stat-icon tone-purple" aria-hidden="true"><Crown size={18} /></span>
          <small>Communities</small>{mode === 'live' ? <><b>Soon</b><em>Coming soon</em></> : <><b>{joined.length}</b><em>Your circles</em></>}
        </button>
      </div>

      <div className="home-grid">
        <Panel id="home-moments" className="span-2" title="Nexus Moments" subtitle="Fresh from your circle" action={<a className="link-btn" href="#/moments">See all <ChevronRight size={14} aria-hidden="true" /></a>}>
          <div className="story-rail">
            <button type="button" className="story-chip add" onClick={() => (mine.length ? openStories([{ ownerId: me.uid, moments: [...mine].reverse() }], 0) : openShare({ target: { kind: 'moment' }, title: 'New Nexus Moment' }))}>
              <span className={cx('story-ring', mine.length ? 'seen mine' : 'empty')}><Avatar user={me} size="lg" />{!mine.length && <i className="story-plus" aria-hidden="true"><Plus size={12} /></i>}</span>
              <b>{mine.length ? 'You' : 'Add moment'}</b>
              <small>{mine.length ? `${mine.length} active` : 'Share an update'}</small>
            </button>
            {groups.map((g, idx) => {
              const owner = userOf(state, g.ownerId);
              const latest = g.moments[g.moments.length - 1];
              return (
                <button type="button" key={g.ownerId} className="story-chip" onClick={() => openStories(groups, idx)} aria-label={`View ${owner.displayName}'s moments${hasUnseen(state, g) ? ', new' : ''}`}>
                  <span className={cx('story-ring', hasUnseen(state, g) ? 'unseen' : 'seen')}><Avatar user={owner} size="lg" /></span>
                  <b>{owner.displayName.split(' ')[0]}</b>
                  <small>{timeAgo(latest.createdAt)}</small>
                </button>
              );
            })}
            {groups.length === 0 && <p className="muted small rail-empty">No active Moments from friends right now.</p>}
          </div>
        </Panel>

        <Panel id="home-convos" title="Recent conversations" subtitle="Pick up where you left off" action={<a className="link-btn" href="#/messages">View all <ChevronRight size={14} aria-hidden="true" /></a>}>
          {conversations.length ? (
            <ul className="row-list">
              {conversations.map(c => {
                const other = otherParticipant(state, c);
                const members = c.participantIds.filter(p => p !== me.uid).map(p => userOf(state, p));
                return (
                  <li key={c.id}>
                    <a className="list-row" href={`#/messages/${c.id}`}>
                      {other ? <Avatar user={other} showStatus /> : <GroupAvatar conversation={c} members={members} />}
                      <span className="list-row-text"><b>{conversationTitle(state, c)}</b><small>{state.typing[c.id]?.length ? 'typing…' : c.preview || 'No messages yet'}</small></span>
                      <span className="list-row-meta"><time>{timeAgo(c.updatedAt)}</time>{c.unreadCount > 0 && <span className="count-badge" aria-label={`${c.unreadCount} unread`}>{c.unreadCount}</span>}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState compact icon={<MessageCircle size={20} />} title={state.sync.conversations === 'loading' ? 'Loading conversations…' : 'No conversations yet'} body="Start one from Friends or Messages." />
          )}
        </Panel>

        <Panel id="home-online" title="Friends online" subtitle={`${online.length} active now`} action={<a className="link-btn" href="#/friends">Friends <ChevronRight size={14} aria-hidden="true" /></a>}>
          {online.length ? (
            <div className="online-grid">
              {online.slice(0, 8).map(u => (
                <button type="button" key={u.uid} className="online-person" onClick={() => openUser(u.uid)}>
                  <Avatar user={u} size="lg" showStatus />
                  <b>{u.displayName.split(' ')[0]}</b>
                  <small>{statusLabel(u.status)}</small>
                </button>
              ))}
            </div>
          ) : <EmptyState compact icon={<Users size={20} />} title="No friends online" body="We'll show them here when they're active." />}
        </Panel>

        <Panel id="home-flames" title="Legend Flames" subtitle="Keep the connection burning" action={<a className="link-btn" href="#/flames">All flames <ChevronRight size={14} aria-hidden="true" /></a>}>
          {flames.length ? (
            <ul className="row-list">
              {flames.map(f => {
                const friend = userOf(state, f.friendId);
                const info = flameInfo(state, f);
                return (
                  <li key={f.id}>
                    <a className="list-row" href="#/flames">
                      <Avatar user={friend} />
                      <span className="list-row-text">
                        <b>{friend.displayName}</b>
                        <small className={cx(info.urgent && 'warn-text')}>
                          {info.complete ? 'Both contributed today' : info.pending ? 'Sent — awaiting validation' : info.mine ? `Waiting on ${friend.displayName.split(' ')[0]}` : info.urgent ? `Expires in ${countdown(info.msLeft)}` : 'Your turn today'}
                        </small>
                      </span>
                      <span className={cx('flame-count', `tier-${info.tier}`)}><Flame size={15} aria-hidden="true" />{f.streakCount}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState compact icon={<Flame size={20} />} title="No active flames" body="Exchange media with a friend each day to start one." />}
          {atRisk.length > 0 && (
            <div className="inline-warning" role="note"><TriangleAlert size={15} aria-hidden="true" /> {atRisk.length} flame{atRisk.length === 1 ? '' : 's'} will go out in {countdown(flameInfo(state, atRisk[0]).msLeft)}.</div>
          )}
        </Panel>

        <Panel id="home-community" title="Community highlights" subtitle="From your Becoming Legends circles" action={<a className="link-btn" href="#/communities">Explore <ChevronRight size={14} aria-hidden="true" /></a>}>
          {mode === 'live' ? (
            <EmptyState compact icon={<Crown size={20} />} title="Communities are coming soon" body="Becoming Legends communities will open here once their backend is ready." />
          ) : highlights.length ? (
            <ul className="row-list">
              {highlights.map(p => {
                const c = state.communities.find(x => x.id === p.communityId)!;
                const author = userOf(state, p.authorId);
                return (
                  <li key={p.id}>
                    <a className="list-row align-top" href={`#/communities/${c.id}/${p.channelId}`}>
                      <span className={cx('community-icon', `tone-${c.colorScheme}`)} aria-hidden="true">{c.iconSymbol}</span>
                      <span className="list-row-text">
                        <b>{c.title} {p.announcement && <Pill tone="orange"><Megaphone size={11} aria-hidden="true" /> Announcement</Pill>}</b>
                        <small className="clamp-2">{author.displayName}: {p.text ?? (p.attachment ? `shared ${p.attachment.kind === 'image' ? 'a photo' : `a ${p.attachment.kind}`}` : 'shared a stream link')}</small>
                      </span>
                      <time>{timeAgo(p.createdAt)}</time>
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState compact icon={<Crown size={20} />} title="Nothing new yet" body="Join a community to see highlights here." />}
        </Panel>

        <Panel id="home-notifs" title="Notifications" subtitle="Latest activity" action={<a className="link-btn" href="#/notifications">Open <ChevronRight size={14} aria-hidden="true" /></a>}>
          {notifications.length ? (
            <ul className="row-list">
              {notifications.map(n => (
                <li key={n.id}>
                  <button type="button" className={cx('list-row', !n.read && 'unread')} onClick={() => { actions.markNotificationRead(n.id); if (n.route) navigate(n.route); }}>
                    <NotificationIcon kind={n.kind} />
                    <span className="list-row-text"><b>{n.title}</b><small className="clamp-1">{n.body}</small></span>
                    <span className="list-row-meta"><time>{timeAgo(n.createdAt)}</time>{!n.read && <i className="unread-dot" aria-label="Unread" />}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <EmptyState compact icon={<Bell size={20} />} title="You're all caught up" />}
        </Panel>

        <Panel id="home-suggest" className="span-2" title="Suggested for you" subtitle="People and communities you might like">
          <div className="suggest-grid">
            {suggestions.map(u => (
              <div className="suggest-card" key={u.uid}>
                <button type="button" className="suggest-main" onClick={() => openUser(u.uid)}>
                  <Avatar user={u} size="lg" showStatus />
                  <b>{u.displayName}</b>
                  <small>@{u.username}</small>
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => addFriend(u.uid)}><UserPlus size={14} aria-hidden="true" /> Add</button>
              </div>
            ))}
            {suggestedCommunities.map(c => (
              <div className="suggest-card" key={c.id}>
                <a className="suggest-main" href={`#/communities/${c.id}`}>
                  <span className={cx('community-icon lg', `tone-${c.colorScheme}`)} aria-hidden="true">{c.iconSymbol}</span>
                  <b>{c.title}</b>
                  <small>{c.privacy === 'private' ? 'Private' : 'Public'} · {c.memberCount.toLocaleString()} members</small>
                </a>
                <a className="btn btn-ghost btn-sm" href={`#/communities/${c.id}`}><Sparkles size={14} aria-hidden="true" /> View</a>
              </div>
            ))}
            {suggestions.length === 0 && suggestedCommunities.length === 0 && <p className="muted small">No suggestions right now.</p>}
          </div>
        </Panel>
      </div>
    </div>
  );
}
