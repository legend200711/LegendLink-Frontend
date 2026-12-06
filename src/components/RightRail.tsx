import { useState } from 'react';
import { Activity, Crown, MessageCircle, UserPlus, Users, Check } from 'lucide-react';
import { Avatar, GroupAvatar } from './ui';
import { useToast } from './feedback';
import { useOverlays } from './overlays';
import { conversationTitle, toAppUser, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { sortedConversations } from '../state/selectors';
import { CommunityAvatar } from '../pages/communityUi';
import { navigate } from '../lib/router';
import { DAY, errorMessage, timeAgo } from '../lib/util';

/** Desktop right column: real people and activity only. Empty sections say so. */
export function RightRail() {
  const { state } = useStore();
  const me = state.me.uid;
  const blocked = new Set(state.blockedIds);
  const online = state.friendIds.map(id => userOf(state, id)).filter(u => u.status !== 'offline' && !blocked.has(u.uid));
  const recent = sortedConversations(state).slice(0, 5);
  const others = Array.from(new Set(state.conversations.flatMap(c => c.participantIds)))
    .filter(id => id !== me && !blocked.has(id))
    .map(id => userOf(state, id))
    .filter(u => u.status === 'offline' && u.lastSeenAt && Date.now() - u.lastSeenAt < DAY)
    .sort((a, b) => (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0))
    .slice(0, 5);

  return (
    <aside className="rail" aria-label="Activity">
      <RailSection title="Online friends" icon={<span className="live-dot" aria-hidden="true" />} count={online.length}>
        {online.length ? (
          <div className="rail-online">
            {online.slice(0, 12).map(u => (
              <OnlinePerson key={u.uid} uid={u.uid} />
            ))}
          </div>
        ) : <p className="rail-empty">{state.friendIds.length ? 'None of your friends are online right now.' : 'Add friends to see when they’re online.'}</p>}
      </RailSection>

      <RailSection title="Recent conversations" icon={<MessageCircle size={15} aria-hidden="true" />} action={<a href="#/messages">All</a>}>
        {recent.length ? (
          <ul className="rail-list">
            {recent.map(c => {
              const other = c.participantIds.find(p => p !== me);
              return (
                <li key={c.id}>
                  <a href={`#/messages/${c.id}`} className="rail-row">
                    {c.kind === 'group'
                      ? <GroupAvatar conversation={c} members={c.participantIds.filter(p => p !== me).map(id => userOf(state, id))} size="sm" />
                      : <Avatar user={userOf(state, other ?? me)} size="sm" showStatus />}
                    <span className="rail-row-text"><b>{conversationTitle(state, c)}</b><small>{c.preview || 'No messages yet'}</small></span>
                    {c.unreadCount > 0 && !c.muted && <span className="unread-dot" aria-label="Unread" />}
                  </a>
                </li>
              );
            })}
          </ul>
        ) : <p className="rail-empty">No conversations yet.</p>}
      </RailSection>

      <CommunityHighlights />

      <RailSection title="Active members" icon={<Activity size={15} aria-hidden="true" />}>
        {others.length ? (
          <ul className="rail-list">
            {others.map(u => (
              <li key={u.uid}>
                <button type="button" className="rail-row" onClick={() => navigate(`/people/${u.uid}`)}>
                  <Avatar user={u} size="sm" />
                  <span className="rail-row-text"><b>{u.displayName}</b><small>Active {timeAgo(u.lastSeenAt ?? 0)} ago</small></span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="rail-empty">People you chat with appear here after they’ve been active.</p>}
      </RailSection>

      <Suggestions />
    </aside>
  );
}

function RailSection({ title, icon, count, action, children }: { title: string; icon?: React.ReactNode; count?: number; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rail-card">
      <header className="rail-head">
        <h2>{icon}{title}{count ? <span className="rail-count">{count}</span> : null}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

function OnlinePerson({ uid }: { uid: string }) {
  const { state, actions } = useStore();
  const u = userOf(state, uid);
  const open = async () => {
    const id = await actions.startDirect(uid).catch(() => null);
    if (id) navigate(`/messages/${id}`);
  };
  return (
    <button type="button" className="rail-person" onClick={open} title={`Message ${u.displayName}`}>
      <Avatar user={u} size="md" showStatus />
      <span>{u.displayName.split(' ')[0]}</span>
    </button>
  );
}

function CommunityHighlights() {
  const hang = useHangout();
  const mine = hang.communities.filter(c => hang.myRoles[c.id]);
  const popular = [...hang.communities].filter(c => !hang.myRoles[c.id]).sort((a, b) => (hang.memberCounts[b.id] ?? 0) - (hang.memberCounts[a.id] ?? 0));
  const list = [...mine, ...popular].slice(0, 4);
  return (
    <RailSection title="Community highlights" icon={<Crown size={15} aria-hidden="true" />} action={<a href="#/communities">Browse</a>}>
      {list.length ? (
        <ul className="rail-list">
          {list.map(c => (
            <li key={c.id}>
              <a href={`#/communities/${c.id}`} className="rail-row">
                <CommunityAvatar community={c} size="sm" />
                <span className="rail-row-text">
                  <b>{c.title}</b>
                  <small>{hang.memberCounts[c.id] ?? 0} {hang.memberCounts[c.id] === 1 ? 'member' : 'members'}{hang.myRoles[c.id] ? ' · Joined' : ''}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p className="rail-empty">{hang.available ? 'No communities yet. Start the first one.' : 'Communities need the live connection.'}</p>}
    </RailSection>
  );
}

function Suggestions() {
  const { state, actions } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const { openUser } = useOverlays();
  const [sent, setSent] = useState<Set<string>>(new Set());
  const me = state.me.uid;
  const pending = new Set(state.requests.filter(r => r.status === 'pending').flatMap(r => [r.fromUid, r.toUid]));
  const list = hang.suggestions.filter(u => u.uid !== me && !state.friendIds.includes(u.uid) && !pending.has(u.uid) && !state.blockedIds.includes(u.uid)).slice(0, 5);
  const add = async (uid: string) => {
    try {
      await actions.sendFriendRequest(uid);
      setSent(s => new Set(s).add(uid));
      toast('Friend request sent.');
    } catch (err) { toast(errorMessage(err, 'Could not send the request.'), 'error'); }
  };
  return (
    <RailSection title="Suggested connections" icon={<Users size={15} aria-hidden="true" />}>
      {list.length ? (
        <ul className="rail-list">
          {list.map(p => {
            const u = state.users[p.uid] ?? toAppUser(p, 'live');
            return (
              <li key={p.uid} className="rail-row">
                <button type="button" className="rail-row-main" onClick={() => openUser(p.uid)}>
                  <Avatar user={u} size="sm" />
                  <span className="rail-row-text"><b>{p.displayName}</b><small>@{p.username}</small></span>
                </button>
                <button type="button" className="icon-btn rail-add" onClick={() => add(p.uid)} disabled={sent.has(p.uid)} aria-label={`Add ${p.displayName} as a friend`}>
                  {sent.has(p.uid) ? <Check size={16} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="rail-empty">{hang.available ? 'No new people to suggest right now.' : 'Suggestions need the live connection.'}</p>}
    </RailSection>
  );
}
