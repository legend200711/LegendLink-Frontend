/**
 * Community events: upcoming and past, RSVP, and scheduling for members
 * whose role holds the "Create events" permission.
 */
import { useState } from 'react';
import { CalendarDays, CalendarPlus, Check, MapPin, Trash2 } from 'lucide-react';
import type { CommunityEvent, CommunityView } from '../../models';
import { Avatar, EmptyState } from '../../components/ui';
import { useConfirm, useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { spaceOf, upcomingEvents } from '../../state/communitySelectors';
import { can, rankOf, roleOf } from '../../lib/communityAccess';
import { clockTime, cx, dayLabel, errorMessage, HOUR } from '../../lib/util';
import { SectionHeader } from './Space';
import { EventEditor } from './editors';

export function EventDate({ ts }: { ts: number }) {
  const d = new Date(ts);
  return (
    <span className="event-date" aria-hidden="true">
      <small>{d.toLocaleDateString([], { month: 'short' })}</small>
      <b>{d.getDate()}</b>
    </span>
  );
}

export function isHappening(e: CommunityEvent, now = Date.now()) {
  return e.startsAt <= now && (e.endsAt ?? e.startsAt + 2 * HOUR) >= now;
}

export function eventTimeLabel(e: CommunityEvent, now = Date.now()) {
  const when = `${dayLabel(e.startsAt, now)} · ${clockTime(e.startsAt)}${e.endsAt ? ` – ${clockTime(e.endsAt)}` : ''}`;
  return isHappening(e, now) ? `Happening now · ${when}` : when;
}

export function EventsSection({ community }: { community: CommunityView }) {
  const { state } = useStore();
  const me = state.me.uid;
  const [editorOpen, setEditorOpen] = useState(false);
  const upcoming = upcomingEvents(state, community.id);
  const upcomingIds = new Set(upcoming.map(e => e.id));
  const past = spaceOf(state, community.id).events.filter(e => !upcomingIds.has(e.id)).sort((a, b) => b.startsAt - a.startsAt).slice(0, 10);
  const canCreate = can(community, me, 'createEvents');

  return (
    <div className="space-page">
      <SectionHeader
        title="Events"
        icon={<CalendarDays size={18} aria-hidden="true" />}
        subtitle={upcoming.length ? `${upcoming.length} upcoming` : 'Nothing scheduled'}
        actions={canCreate && <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditorOpen(true)}><CalendarPlus size={15} aria-hidden="true" /> New event</button>}
      />
      <div className="space-scroll">
        <div className="space-content narrow stack">
          {upcoming.length ? (
            <ul className="event-list" aria-label="Upcoming events">
              {upcoming.map(e => <EventCard key={e.id} community={community} event={e} />)}
            </ul>
          ) : (
            <EmptyState icon={<CalendarDays size={22} />} title="No upcoming events"
              body={canCreate ? 'Schedule a stream, a call or a meetup for the community.' : 'When the team schedules something, it shows up here.'}
              action={canCreate ? <button type="button" className="btn btn-primary" onClick={() => setEditorOpen(true)}><CalendarPlus size={15} aria-hidden="true" /> New event</button> : undefined} />
          )}
          {past.length > 0 && (
            <section aria-labelledby="past-events">
              <h2 id="past-events" className="list-heading">Past events</h2>
              <ul className="event-list past">
                {past.map(e => <EventCard key={e.id} community={community} event={e} past />)}
              </ul>
            </section>
          )}
        </div>
      </div>
      {editorOpen && <EventEditor community={community} onClose={() => setEditorOpen(false)} />}
    </div>
  );
}

function EventCard({ community, event: e, past }: { community: CommunityView; event: CommunityEvent; past?: boolean }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const me = state.me.uid;
  const going = e.going.includes(me);
  const organizer = userOf(state, e.createdBy);
  const canDelete = Boolean(roleOf(community, me)) && (e.createdBy === me || rankOf(community, me) >= 3);
  const live = isHappening(e);

  const rsvp = () => {
    try {
      const now = actions.toggleRsvp(community.id, e.id);
      toast(now ? `You’re going to ${e.title}.` : 'RSVP removed.', now ? 'success' : 'info');
    } catch (err) {
      toast(errorMessage(err, 'Could not update your RSVP.'), 'error');
    }
  };

  const remove = async () => {
    const ok = await confirm({ title: `Cancel ${e.title}?`, body: 'The event is removed for everyone.', confirmLabel: 'Cancel event', tone: 'danger' });
    if (!ok) return;
    try {
      actions.deleteEvent(community.id, e.id);
      toast('Event cancelled.');
    } catch (err) {
      toast(errorMessage(err, 'Could not cancel the event.'), 'error');
    }
  };

  return (
    <li className={cx('event-card', live && 'live', past && 'past')}>
      <EventDate ts={e.startsAt} />
      <div className="event-body">
        <b className="event-title">{e.title}</b>
        <small className={cx('event-when', live && 'good-text')}>{eventTimeLabel(e)}</small>
        {e.location && <small className="event-where"><MapPin size={12} aria-hidden="true" /> {e.location}</small>}
        {e.description && <p>{e.description}</p>}
        <div className="event-foot">
          <span className="avatar-stack" aria-label={`${e.going.length} going`}>
            {e.going.slice(0, 5).map(uid => <Avatar key={uid} user={userOf(state, uid)} size="xs" />)}
            <small>{e.going.length} going · by {e.createdBy === me ? 'you' : organizer.displayName}</small>
          </span>
          <span className="btn-row">
            {!past && (
              <button type="button" className={cx('btn btn-sm', going ? 'btn-ghost active' : 'btn-primary')} onClick={rsvp} aria-pressed={going}>
                {going ? <><Check size={14} aria-hidden="true" /> Going</> : 'RSVP'}
              </button>
            )}
            {canDelete && <button type="button" className="icon-btn" onClick={remove} aria-label={`Cancel ${e.title}`}><Trash2 size={16} /></button>}
          </span>
        </div>
      </div>
    </li>
  );
}
