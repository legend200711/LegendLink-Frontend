import { useState } from 'react';
import { Bell, BellRing, Camera, Check, CheckCheck, Crown, Flame, Heart, MessageCircle, Settings, Trash2, UserPlus, X } from 'lucide-react';
import type { AppNotification, NotificationKind } from '../models';
import { DemoBadge, EmptyState, PageHeader, Panel, Pill, Segmented } from '../components/ui';
import { useConfirm, useToast } from '../components/feedback';
import { useStore } from '../state/store';
import { navigate } from '../lib/router';
import { cx, dayLabel, errorMessage, timeAgo } from '../lib/util';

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

export function NotificationsPage() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [filter, setFilter] = useState<Filter>('all');
  const unread = state.notifications.filter(n => !n.read).length;

  const list = state.notifications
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
        <a className="link-btn" href="#/profile/notifications"><Settings size={14} aria-hidden="true" /> Preferences</a>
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
