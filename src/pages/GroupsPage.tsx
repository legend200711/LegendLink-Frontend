import { useMemo, useState } from 'react';
import { BellOff, Crown, Plus, Users } from 'lucide-react';
import { CountBadge, EmptyState, GroupAvatar, PageHeader, Pill, SearchField } from '../components/ui';
import { NewConversation } from '../features/chat/NewConversation';
import { conversationTitle, useStore, userOf } from '../state/store';
import { sortedConversations } from '../state/selectors';
import { cx } from '../lib/util';
import { listTime } from '../features/chat/format';

export function GroupsPage() {
  const { state } = useStore();
  const me = state.me.uid;
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const all = useMemo(() => sortedConversations(state).filter(c => c.kind === 'group'), [state]);
  const q = query.trim().toLowerCase();
  const groups = all.filter(c => !q || conversationTitle(state, c).toLowerCase().includes(q)
    || c.participantIds.some(p => p !== me && userOf(state, p).displayName.toLowerCase().includes(q)));

  return (
    <div className="page">
      <PageHeader eyebrow="TOGETHER" title="Groups" subtitle={`${all.length} ${all.length === 1 ? 'group chat' : 'group chats'}`}
        actions={<button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" /> New group</button>} />
      {all.length > 4 && <div className="filter-bar"><SearchField value={query} onChange={setQuery} placeholder="Search groups or members" label="Search groups" /></div>}
      {groups.length ? (
        <ul className="group-cards">
          {groups.map(c => {
            const members = c.participantIds.filter(p => p !== me).map(p => userOf(state, p));
            const online = members.filter(m => m.status !== 'offline').length;
            return (
              <li key={c.id}>
                <a href={`#/messages/${c.id}`} className={cx('group-card', c.unreadCount > 0 && 'unread')}>
                  <GroupAvatar conversation={c} members={members} size="lg" />
                  <span className="group-card-text">
                    <b>{conversationTitle(state, c)}</b>
                    <small className="clamp-1">{c.description || members.map(m => m.displayName.split(' ')[0]).join(', ')}</small>
                    <span className="group-card-meta">
                      <span>{c.participantIds.length} members{online ? ` · ${online} online` : ''}</span>
                      {c.adminIds.includes(me) && <Pill tone="blue"><Crown size={11} aria-hidden="true" /> Admin</Pill>}
                      {c.archived && <Pill tone="muted">Archived</Pill>}
                    </span>
                  </span>
                  <span className="convo-meta"><time>{listTime(c.updatedAt)}</time>{c.muted ? <BellOff size={13} aria-label="Muted" /> : <CountBadge count={c.unreadCount} />}</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={<Users size={26} />} title={q ? 'No groups match' : 'No groups yet'} body={q ? undefined : 'Bring your friends together in one chat.'}
          action={q ? undefined : <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}><Plus size={16} aria-hidden="true" /> Create a group</button>} />
      )}
      {creating && <NewConversation initial="group" onClose={() => setCreating(false)} />}
    </div>
  );
}
