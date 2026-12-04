/**
 * What someone who isn't a member sees: the community's identity, welcome,
 * rules, membership and (for public communities) upcoming events. Channels
 * stay members-only, and the backend refuses them to non-members.
 */
import { useEffect } from 'react';
import { ArrowLeft, CalendarDays, Crown, Lock, Users, X } from 'lucide-react';
import type { CommunityView } from '../../models';
import { Avatar, Panel, Pill } from '../../components/ui';
import { useOverlays } from '../../components/overlays';
import { useToast } from '../../components/feedback';
import { useStore, userOf } from '../../state/store';
import { upcomingEvents } from '../../state/communitySelectors';
import { compactNumber } from '../../lib/util';
import { JoinButton } from './Directory';
import { BannerArt, CommunityIcon, PrivacyPill, StreamCard } from './shared';
import { EventDate, eventTimeLabel } from './Events';

export function Preview({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const owner = userOf(state, c.ownerUid);
  const invited = c.pendingInvites.includes(me);
  const requested = c.joinRequests.includes(me);
  const events = c.privacy === 'public' ? upcomingEvents(state, c.id).slice(0, 3) : [];
  // A private community's member list is for members.
  const people = c.privacy === 'public' ? [...c.members].sort((a, b) => (a.uid === c.ownerUid ? -1 : b.uid === c.ownerUid ? 1 : 0)).slice(0, 10) : [];

  // Public events are visible before joining; everything else needs membership.
  useEffect(() => actions.watchSpace(c.id, 0), [actions, c.id]);

  return (
    <div className="page space-preview">
      <a className="back-link" href="#/communities/discover"><ArrowLeft size={16} aria-hidden="true" /> Communities</a>
      <section className="preview-hero panel">
        <BannerArt style={c.bannerStyle} tone={c.colorScheme} className="preview-banner" />
        <div className="preview-identity">
          <CommunityIcon community={c} size="xl" />
          <div className="preview-text">
            <h1>{c.title}</h1>
            <div className="chip-row">
              <PrivacyPill privacy={c.privacy} />
              <Pill tone="muted">{c.category}</Pill>
              {invited && <Pill tone="green">You’re invited</Pill>}
            </div>
            <p>{c.description}</p>
            <small className="muted">{!c.membersHidden && <><Users size={13} aria-hidden="true" /> {compactNumber(c.memberCount)} members · </>}<Crown size={13} aria-hidden="true" /> Owned by {owner.displayName}</small>
          </div>
          <div className="btn-row preview-actions">
            <JoinButton community={c} size="md" />
            {invited && (
              <button type="button" className="btn btn-ghost" onClick={() => { actions.respondCommunityInvite(c.id, false); toast('Invitation declined.', 'info'); }}>
                <X size={15} aria-hidden="true" /> Decline
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="preview-grid">
        <Panel title="Welcome">
          <p className="pre-line">{c.welcomeMessage}</p>
          <p className="notice"><Lock size={15} aria-hidden="true" /> {c.privacy === 'private'
            ? (requested ? 'Your request is waiting for an administrator.' : invited ? 'Accept the invitation to enter the community.' : 'This is a private community. Request to join and an administrator will review it.')
            : 'Join to enter the community and read its channels.'}</p>
        </Panel>
        <Panel title="Community rules">
          {c.rules.length ? <ol className="rules">{c.rules.map((r, i) => <li key={i}>{r}</li>)}</ol> : <p className="muted">No rules yet.</p>}
        </Panel>
        <Panel title="Members" subtitle={c.membersHidden ? undefined : `${c.memberCount.toLocaleString()} total`}>
          {!people.length && <p className="muted small">Members are visible once you join.</p>}
          <ul className="avatar-stack-list">
            {people.map(m => {
              const u = userOf(state, m.uid);
              return (
                <li key={m.uid}>
                  <button type="button" onClick={() => openUser(m.uid)} aria-label={`View ${u.displayName}`} title={u.displayName}><Avatar user={u} size="sm" showStatus /></button>
                </li>
              );
            })}
          </ul>
        </Panel>
        {events.length > 0 && (
          <Panel title={<><CalendarDays size={16} aria-hidden="true" /> Upcoming events</>}>
            <ul className="event-mini-list">
              {events.map(e => (
                <li key={e.id}><EventDate ts={e.startsAt} /><span><b>{e.title}</b><small>{eventTimeLabel(e)}</small></span></li>
              ))}
            </ul>
          </Panel>
        )}
        {c.streamLinks.length > 0 && (
          <Panel title="Streams">
            <div className="stack-sm">{c.streamLinks.map(l => <StreamCard key={l.id} link={l} />)}</div>
          </Panel>
        )}
      </div>
    </div>
  );
}
