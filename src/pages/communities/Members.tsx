/**
 * Who is in the community, grouped by role. Management (roles, removals,
 * join requests) lives in Settings → Members.
 */
import { useState } from 'react';
import { Clock, Settings, UserPlus, Users } from 'lucide-react';
import type { CommunityRole } from '../../types';
import type { CommunityChannel, CommunityView } from '../../models';
import type { CommunityMembership } from '../../types';
import { Avatar, SearchField, statusLabel } from '../../components/ui';
import { useOverlays } from '../../components/overlays';
import { useStore, userOf } from '../../state/store';
import { ROLE_LABEL, ROLE_PLURAL, ROLE_RANK, can } from '../../lib/communityAccess';
import { compactNumber, cx } from '../../lib/util';
import { SectionHeader } from './Space';
import { spaceHref, useSpace } from './shared';

const ROLE_ORDER: CommunityRole[] = ['owner', 'admin', 'moderator', 'member'];

/** Members who can see a channel (or everyone, outside a channel). */
export function membersFor(c: CommunityView, channel?: Pick<CommunityChannel, 'viewRank'>): CommunityMembership[] {
  return channel ? c.members.filter(m => ROLE_RANK[m.role] >= channel.viewRank) : c.members;
}

export function MemberGroups({ members, compact, more = 0 }: { community: CommunityView; members: CommunityMembership[]; compact?: boolean; more?: number }) {
  const { state } = useStore();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const online = (uid: string) => (userOf(state, uid).status !== 'offline' ? 0 : 1);
  if (!members.length) return <p className="muted small pad">No one matches.</p>;
  return (
    <div className="member-groups">
      {ROLE_ORDER.map(role => {
        const list = members
          .filter(m => m.role === role)
          .sort((a, b) => online(a.uid) - online(b.uid) || userOf(state, a.uid).displayName.localeCompare(userOf(state, b.uid).displayName));
        if (!list.length) return null;
        return (
          <section key={role} className="member-group" aria-label={ROLE_PLURAL[role]}>
            <h3 className="list-heading">{ROLE_PLURAL[role]} · {list.length}</h3>
            <ul className="member-rows">
              {list.map(m => {
                const u = userOf(state, m.uid);
                return (
                  <li key={m.uid}>
                    <button type="button" className={cx('member-row', u.status === 'offline' && 'offline')} onClick={() => openUser(m.uid)}>
                      <Avatar user={u} size="sm" showStatus />
                      <span>
                        <b>{u.displayName}{m.uid === me && <em className="you"> (you)</em>}</b>
                        <small>{compact ? statusLabel(u.status, u.lastSeenAt) : `@${u.username} · ${ROLE_LABEL[m.role]} · joined ${new Date(m.joinedAt).toLocaleDateString([], { month: 'short', year: 'numeric' })}`}</small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {more > 0 && <p className="muted small member-more">+ {compactNumber(more)} more not shown</p>}
    </div>
  );
}

export function MembersSection({ community }: { community: CommunityView }) {
  const { state } = useStore();
  const layout = useSpace();
  const me = state.me.uid;
  const [query, setQuery] = useState('');
  const manage = can(community, me, 'manageMembers');
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const list = community.members.filter(m => {
    if (!q) return true;
    const u = userOf(state, m.uid);
    return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
  });
  const online = community.members.filter(m => userOf(state, m.uid).status !== 'offline').length;
  const counts = ROLE_ORDER.map(r => ({ role: r, n: community.members.filter(m => m.role === r).length }));

  return (
    <div className="space-page">
      <SectionHeader
        title="Members"
        icon={<Users size={18} aria-hidden="true" />}
        subtitle={`${compactNumber(community.memberCount)} members · ${online} online`}
        membersToggle={false}
        actions={can(community, me, 'invite') && (
          <button type="button" className="btn btn-primary btn-sm" onClick={layout.openInvite}><UserPlus size={15} aria-hidden="true" /> Invite</button>
        )}
      />
      <div className="space-scroll">
        <div className="space-content narrow stack">
          {manage && community.joinRequests.length > 0 && (
            <a className="callout" href={spaceHref(community.id, 'settings', 'members')}>
              <Clock size={16} aria-hidden="true" />
              <span><b>{community.joinRequests.length} join request{community.joinRequests.length === 1 ? '' : 's'}</b> waiting for review</span>
              <span className="link-btn">Review</span>
            </a>
          )}
          <div className="role-summary" aria-label="Members by role">
            {counts.map(({ role, n }) => <span key={role} className={cx('role-count', `role-${role}`)}><b>{n}</b> {n === 1 ? ROLE_LABEL[role] : ROLE_PLURAL[role]}</span>)}
          </div>
          <SearchField value={query} onChange={setQuery} placeholder="Search members" label="Search members" />
          <MemberGroups community={community} members={list} more={q ? 0 : community.memberCount - community.members.length} />
          {manage && (
            <a className="btn btn-ghost" href={spaceHref(community.id, 'settings', 'members')}><Settings size={15} aria-hidden="true" /> Manage members and roles</a>
          )}
        </div>
      </div>
    </div>
  );
}
