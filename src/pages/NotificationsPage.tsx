import { useState } from 'react';
import { AtSign, Bell, BellRing, CalendarDays, Camera, Check, CheckCheck, Crown, Flame, Heart, Megaphone, MessageCircle, MessageSquareReply, StickyNote, Trash2, UserCheck, UserPlus, X } from 'lucide-react';
import type { AppNotification, HangoutNotificationKind, NotificationKind } from '../models';
import { Avatar, DemoBadge, EmptyState, PageHeader, Panel, Pill, Segmented, Spinner } from '../components/ui';
import { useConfirm, useToast } from '../components/feedback';
import { loadHangout, useStore, userOf } from '../state/store';
import { notificationAllowed, useHangout } from '../state/hangout';
import { navigate } from '../lib/router';
import { cx, dayLabel, errorMessage, timeAgo } from '../lib/util';
import { COMMUNITIES_ENABLED } from '../lib/features';

const KIND_META: Record<NotificationKind, { icon: typeof Bell; tone: string; label: string }> = {
  message: { icon: MessageCircle, tone: 'blue', label: 'Message' },
  friend_request: { icon: UserPlus, tone: 'green', label: 'Friend request' },
  reaction: { icon: Heart, tone: 'pink', label: 'Reaction' },
  community_invite: { icon: Crown, tone: 'purple', label: 'Community' },
  moment: { icon: Camera, tone: 'cyan', label: 'Moment' },
  flame_warning: { icon: Flame, tone: 'orange', label: 'Flame warning' },
  system: { icon: BellRing, tone: 'blue', label: 'Legends Hangout' },
};

export function NotificationIcon({ kind }: { kind: NotificationKind }) {
  const meta = KIND_META[kind];
  return <span className={cx('notif-icon', `tone-${meta.tone}`)} aria-hidden="true"><meta.icon size={16} /></span>;
}

type Filter = 'all' | 'unread' | 'social' | 'activity';

function DemoNotifications() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const unread = state.notifications.filter(n => !n.read && (COMMUNITIES_ENABLED || n.kind !== 'community_invite')).length;

  const list = state.notifications
    .filter(n => COMMUNITIES_ENABLED || n.kind !== 'community_invite')
    .filter(n => filter === 'all'
      || (filter === 'unread' && !n.read)
      || (filter === 'social' && ['message', 'friend_request', 'community_invite'].includes(n.kind))
      || (filter === 'activity' && ['reaction', 'moment', 'flame_warning', 'system'].includes(n.kind)))
    .sort((a, b) => b.createdAt - a.createdAt);

  const groups = list.reduce<{ label: string; items: AppNotification[] }[]>((acc, n) => {
    const label = dayLabel(n.createdAt);
    const last = acc[acc.length - 1];
    if (last && last.label === label) last.items.push(n);
    else acc.push({ label, items: [n] });
    return acc;
  }, []);

  const open = (n: AppNotification) => {
    actions.markNotificationRead(n.id);
    if (n.route) navigate(n.route);
  };

  const clearAll = async () => {
    const ok = await confirm({ title: 'Clear all notifications?', body: `This removes all ${state.notifications.length} notifications. It can’t be undone.`, confirmLabel: 'Clear all', tone: 'danger' });
    if (!ok) return;
    actions.clearNotifications();
    toast('Notifications cleared.');
  };

  const respondFriend = async (n: AppNotification, accept: boolean) => {
    if (!n.refId) return;
    try {
      await actions.respondFriendRequest(n.refId, accept);
      toast(accept ? 'Friend request accepted.' : 'Friend request declined.');
    } catch (err) {
      toast(errorMessage(err, 'This request is no longer available.'), 'error');
      actions.markNotificationRead(n.id);
    }
  };

  const respondInvite = (n: AppNotification, accept: boolean) => {
    if (!n.refId) return;
    try {
      actions.respondCommunityInvite(n.refId, accept);
      toast(accept ? 'Invitation accepted. Welcome!' : 'Invitation declined.');
    } catch (err) {
      toast(errorMessage(err, 'This invitation is no longer available.'), 'error');
    }
  };

  const pendingRequest = (n: AppNotification) => n.kind === 'friend_request' && n.refId && state.requests.some(r => r.id === n.refId && r.status === 'pending');
  const pendingInvite = (n: AppNotification) => n.kind === 'community_invite' && n.refId && !n.resolved && state.communities.some(c => c.id === n.refId && c.pendingInvites.includes(state.me.uid));

  return (
    <div className="page">
      <PageHeader
        eyebrow="ACTIVITY"
        title="Notifications"
        badge={mode === 'demo' ? <DemoBadge hint="Demo mode: notifications are generated locally." /> : undefined}
        subtitle={unread ? `${unread} unread` : 'You’re all caught up.'}
        actions={(
          <div className="btn-row">
            <button type="button" className="btn btn-ghost" onClick={() => { actions.markAllNotificationsRead(); toast('All notifications marked as read.'); }} disabled={!unread}><CheckCheck size={16} aria-hidden="true" /> Mark all read</button>
            <button type="button" className="btn btn-ghost danger-text" onClick={clearAll} disabled={!state.notifications.length}><Trash2 size={16} aria-hidden="true" /> Clear all</button>
          </div>
        )}
      />
      <div className="toolbar">
        <Segmented<Filter> label="Filter notifications" value={filter} onChange={setFilter} options={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: `Unread${unread ? ` (${unread})` : ''}` },
          { value: 'social', label: 'Social' },
          { value: 'activity', label: 'Activity' },
        ]} />
      </div>

      {groups.length ? groups.map(g => (
        <Panel key={g.label} title={g.label}>
          <ul className="notif-list">
            {g.items.map(n => (
              <li key={n.id} className={cx('notif', !n.read && 'unread')}>
                <button type="button" className="notif-main" onClick={() => open(n)}>
                  <NotificationIcon kind={n.kind} />
                  <span className="notif-text">
                    <b>{n.title}</b>
                    <small>{n.body}</small>
                    <span className="notif-meta">{KIND_META[n.kind].label} · {timeAgo(n.createdAt)}{!n.read && <span className="sr-only"> · unread</span>}</span>
                  </span>
                  {!n.read && <i className="unread-dot" aria-hidden="true" />}
                </button>
                <div className="notif-actions">
                  {pendingRequest(n) && (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => respondFriend(n, true)}><Check size={14} aria-hidden="true" /> Accept</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => respondFriend(n, false)}><X size={14} aria-hidden="true" /> Decline</button>
                    </>
                  )}
                  {pendingInvite(n) && (
                    <>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => respondInvite(n, true)}><Check size={14} aria-hidden="true" /> Join</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => respondInvite(n, false)}><X size={14} aria-hidden="true" /> Decline</button>
                    </>
                  )}
                  {n.resolved && <Pill tone={n.resolved === 'accepted' ? 'green' : 'muted'}>{n.resolved === 'accepted' ? 'Accepted' : 'Declined'}</Pill>}
                  <button type="button" className="icon-btn" onClick={() => n.read ? actions.removeNotification(n.id) : actions.markNotificationRead(n.id)} aria-label={n.read ? `Dismiss: ${n.title}` : `Mark as read: ${n.title}`} title={n.read ? 'Dismiss' : 'Mark as read'}>
                    {n.read ? <X size={15} /> : <Check size={15} />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )) : (
        <EmptyState icon={<Bell size={26} />} title={filter === 'unread' ? 'No unread notifications' : 'No notifications'} body="New messages, friend requests, reactions, invitations, Moment activity and flame warnings will appear here." />
      )}
    </div>
  );
}


export function NotificationsPage() {
  const { mode } = useStore();
  return mode === 'live' ? <LiveNotifications /> : <DemoNotifications />;
}

const LIVE_META: Record<HangoutNotificationKind | 'message' | 'friend_request', { icon: typeof Bell; label: string; group: 'social' | 'community' | 'activity' }> = {
  message: { icon: MessageCircle, label: 'Message', group: 'social' },
  friend_request: { icon: UserPlus, label: 'Friend request', group: 'social' },
  friend_accepted: { icon: UserCheck, label: 'Friend', group: 'social' },
  reaction: { icon: Heart, label: 'Reaction', group: 'activity' },
  reply: { icon: MessageSquareReply, label: 'Reply', group: 'activity' },
  comment: { icon: MessageSquareReply, label: 'Comment', group: 'activity' },
  mention: { icon: AtSign, label: 'Mention', group: 'activity' },
  community_invite: { icon: Crown, label: 'Community invite', group: 'community' },
  community_announcement: { icon: Megaphone, label: 'Announcement', group: 'community' },
  community_event: { icon: CalendarDays, label: 'Event', group: 'community' },
  community_join: { icon: UserPlus, label: 'Community', group: 'community' },
  wall_post: { icon: StickyNote, label: 'Wall post', group: 'social' },
  wall_pending: { icon: StickyNote, label: 'Wall post to approve', group: 'social' },
  wall_comment: { icon: MessageSquareReply, label: 'Wall comment', group: 'activity' },
  wall_reaction: { icon: Heart, label: 'Wall reaction', group: 'activity' },
};

interface Row {
  key: string;
  kind: keyof typeof LIVE_META;
  fromUid?: string;
  title: string;
  body: string;
  route?: string;
  createdAt: number;
  read: boolean;
  storedId?: string;
  requestId?: string;
  communityId?: string;
  conversationId?: string;
}

type LiveFilter = 'all' | 'unread' | 'social' | 'community' | 'activity';

function LiveNotifications() {
  const { state, actions } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<LiveFilter>('all');
  const [busy, setBusy] = useState('');
  const me = state.me.uid;
  const blocked = new Set(state.blockedIds);

  const rows: Row[] = [
    ...hang.notifications.filter(n => !blocked.has(n.fromUid)).map<Row>(n => ({
      key: `n:${n.id}`, kind: n.kind, fromUid: n.fromUid, title: n.title, body: n.body, route: n.route, createdAt: n.createdAt, read: n.read, storedId: n.id,
    })),
    ...state.requests.filter(r => r.toUid === me && r.status === 'pending' && !blocked.has(r.fromUid)).map<Row>(r => ({
      key: `r:${r.id}`, kind: 'friend_request', fromUid: r.fromUid, title: `${userOf(state, r.fromUid).displayName} sent you a friend request`,
      body: `@${userOf(state, r.fromUid).username}`, route: '/friends/requests', createdAt: r.createdAt, read: false, requestId: r.id,
    })),
    ...hang.invites.map<Row>(i => ({
      key: `i:${i.communityId}`, kind: 'community_invite', fromUid: i.fromUid, title: `Invitation to ${i.communityTitle}`,
      body: `${userOf(state, i.fromUid).displayName} invited you to join.`, route: `/communities/${i.communityId}`, createdAt: i.createdAt, read: false, communityId: i.communityId,
    })),
    ...state.conversations.filter(c => c.unreadCount > 0 && !c.muted).map<Row>(c => {
      const other = c.participantIds.find(p => p !== me);
      const name = c.kind === 'group' ? (c.name || c.title || 'Group chat') : userOf(state, other ?? '').displayName;
      return {
        key: `c:${c.id}`, kind: 'message', fromUid: c.kind === 'group' ? undefined : other, title: `${c.unreadCount} new ${c.unreadCount === 1 ? 'message' : 'messages'} from ${name}`,
        body: c.preview || '', route: `/messages/${c.id}`, createdAt: c.updatedAt, read: false, conversationId: c.id,
      };
    }),
  ].filter(r => notificationAllowed(r.kind, state.settings.notifications)).sort((a, b) => b.createdAt - a.createdAt);

  const visible = rows.filter(r => filter === 'all' || (filter === 'unread' ? !r.read : LIVE_META[r.kind].group === filter));
  const unread = rows.filter(r => !r.read).length;
  const storedIds = hang.notifications.map(n => n.id);
  const unreadStored = hang.notifications.filter(n => !n.read).map(n => n.id);

  const groups = visible.reduce<{ label: string; items: Row[] }[]>((acc, n) => {
    const label = dayLabel(n.createdAt);
    const last = acc[acc.length - 1];
    if (last && last.label === label) last.items.push(n);
    else acc.push({ label, items: [n] });
    return acc;
  }, []);

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string, fail = 'Something went wrong.') => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok); } catch (err) { toast(errorMessage(err, fail), 'error'); } finally { setBusy(''); }
  };

  const open = (r: Row) => {
    if (r.storedId && !r.read) loadHangout().then(h => h.markNotificationRead(r.storedId!)).catch(() => {});
    if (r.route) navigate(r.route);
  };

  const respondInvite = (r: Row, accept: boolean) => run(r.key, async () => {
    const h = await loadHangout();
    if (accept) { await h.joinCommunity(r.communityId!); hang.setMyRole(r.communityId!, 'member'); navigate(`/communities/${r.communityId}`); }
    else await h.declineInvite(r.communityId!);
  }, accept ? 'Welcome to the community!' : 'Invitation declined.', 'This invitation is no longer available.');

  const clearAll = async () => {
    const ok = await confirm({ title: 'Clear notifications?', body: 'This deletes your activity notifications. Pending friend requests, invitations and unread messages stay until you act on them.', confirmLabel: 'Clear', tone: 'danger' });
    if (ok) run('clear', async () => (await loadHangout()).clearNotifications(storedIds), 'Notifications cleared.');
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="ACTIVITY"
        title="Notifications"
        subtitle={unread ? `${unread} unread` : 'You’re all caught up.'}
        actions={(
          <div className="btn-row">
            <button type="button" className="btn btn-ghost" disabled={!unreadStored.length || busy === 'all'} onClick={() => run('all', async () => (await loadHangout()).markAllNotificationsRead(unreadStored), 'Marked as read.')}><CheckCheck size={16} aria-hidden="true" /> Mark all read</button>
            <button type="button" className="btn btn-ghost danger-text" disabled={!storedIds.length || busy === 'clear'} onClick={clearAll}><Trash2 size={16} aria-hidden="true" /> Clear</button>
          </div>
        )}
      />
      <div className="toolbar">
        <Segmented<LiveFilter> label="Filter notifications" value={filter} onChange={setFilter} options={[
          { value: 'all', label: 'All' },
          { value: 'unread', label: `Unread${unread ? ` (${unread})` : ''}` },
          { value: 'social', label: 'Social' },
          ...(COMMUNITIES_ENABLED ? [{ value: 'community' as const, label: 'Communities' }] : []),
          { value: 'activity', label: 'Activity' },
        ]} />
      </div>
      {groups.length ? groups.map(g => (
        <Panel key={g.label} title={g.label}>
          <ul className="notif-list">
            {g.items.map(r => {
              const meta = LIVE_META[r.kind];
              const from = r.fromUid ? userOf(state, r.fromUid) : null;
              return (
                <li key={r.key} className={cx('notif', !r.read && 'unread')}>
                  <button type="button" className="notif-main" onClick={() => open(r)}>
                    <span className="notif-avatar">
                      {from ? <Avatar user={from} framed size="sm" /> : <span className="notif-icon tone-blue" aria-hidden="true"><meta.icon size={16} /></span>}
                      {from && <span className="notif-kind" aria-hidden="true"><meta.icon size={11} /></span>}
                    </span>
                    <span className="notif-text">
                      <b>{r.title}</b>
                      {r.body && <small>{r.body}</small>}
                      <span className="notif-meta">{meta.label} · {timeAgo(r.createdAt)}{!r.read && <span className="sr-only"> · unread</span>}</span>
                    </span>
                    {!r.read && <i className="unread-dot" aria-hidden="true" />}
                  </button>
                  <div className="notif-actions">
                    {busy === r.key && <Spinner size={14} label="Working" />}
                    {r.requestId && (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy === r.key} onClick={() => run(r.key, () => actions.respondFriendRequest(r.requestId!, true), 'Friend request accepted.', 'This request is no longer available.')}><Check size={14} aria-hidden="true" /> Accept</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy === r.key} onClick={() => run(r.key, () => actions.respondFriendRequest(r.requestId!, false), 'Friend request declined.', 'This request is no longer available.')}><X size={14} aria-hidden="true" /> Decline</button>
                      </>
                    )}
                    {r.communityId && (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" disabled={busy === r.key} onClick={() => respondInvite(r, true)}><Check size={14} aria-hidden="true" /> Join</button>
                        <button type="button" className="btn btn-ghost btn-sm" disabled={busy === r.key} onClick={() => respondInvite(r, false)}><X size={14} aria-hidden="true" /> Decline</button>
                      </>
                    )}
                    {r.storedId && (
                      <button type="button" className="icon-btn" disabled={busy === r.key}
                        onClick={() => run(r.key, async () => { const h = await loadHangout(); return r.read ? h.deleteNotification(r.storedId!) : h.markNotificationRead(r.storedId!); })}
                        aria-label={r.read ? `Delete: ${r.title}` : `Mark as read: ${r.title}`} title={r.read ? 'Delete' : 'Mark as read'}>
                        {r.read ? <X size={15} /> : <Check size={15} />}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )) : (
        <EmptyState icon={<Bell size={26} />} title={filter === 'all' ? 'No notifications yet' : 'Nothing here'} body={COMMUNITIES_ENABLED ? "Messages, friend requests, community invites, announcements, events, reactions, replies and mentions show up here." : "Messages, friend requests, reactions, comments and mentions show up here."} />
      )}
    </div>
  );
}
