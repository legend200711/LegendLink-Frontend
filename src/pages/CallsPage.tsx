import { useMemo, useState } from 'react';
import { MessageCircle, Mic, Phone, PhoneOff, Users, Video } from 'lucide-react';
import { Avatar, EmptyState, PageHeader, Panel, Pill, SearchField, statusLabel } from '../components/ui';
import { useToast } from '../components/feedback';
import { useStore, userOf } from '../state/store';
import { navigate } from '../lib/router';
import { errorMessage } from '../lib/util';

const LATER = [
  { icon: Phone, title: 'Voice calls', body: 'One-to-one calls with your contacts' },
  { icon: Video, title: 'Video calls', body: 'Face to face, with camera switching' },
  { icon: Users, title: 'Group calls', body: 'Call everyone in a group chat' },
];

/**
 * Calls. There is no calling system behind the app yet, so this page says so and offers what does work
 * (messages and voice messages). It has no call buttons and no call history on purpose.
 */
export function CallsPage() {
  const { state, actions } = useStore();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const people = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    return state.friendIds.map(id => userOf(state, id))
      .filter(u => !state.blockedIds.includes(u.uid) && (!q || `${u.displayName} ${u.username}`.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.status !== 'offline') - Number(a.status !== 'offline') || a.displayName.localeCompare(b.displayName));
  }, [state, query]);

  const open = async (uid: string) => {
    try { navigate(`/messages/${await actions.startDirect(uid)}`); } catch (err) { toast(errorMessage(err, 'Could not open the chat.'), 'error'); }
  };

  return (
    <div className="page calls-page">
      <PageHeader eyebrow="VOICE & VIDEO" title="Calls" />
      <section className="calls-hero" aria-labelledby="calls-title">
        <span className="calls-hero-icon" aria-hidden="true"><PhoneOff size={26} /></span>
        <div>
          <h2 id="calls-title">Calling isn’t available yet</h2>
          <p>You can’t make or receive calls in Legends Hangout today. This is where they will live once calling is added.</p>
        </div>
      </section>
      <ul className="calls-later">
        {LATER.map(({ icon: Icon, title, body }) => (
          <li key={title}><Icon size={19} aria-hidden="true" /><span><b>{title}</b><small>{body}</small></span><Pill tone="muted">Not available</Pill></li>
        ))}
      </ul>
      <Panel title="Reach someone now" subtitle="Send a message, or hold a conversation with voice messages.">
        {state.friendIds.length > 4 && <SearchField value={query} onChange={setQuery} placeholder="Search contacts" label="Search contacts" />}
        {people.length ? (
          <ul className="people-rows">
            {people.map(u => (
              <li key={u.uid} className="people-row">
                <button type="button" className="people-row-main" onClick={() => open(u.uid)}>
                  <Avatar user={u} framed showStatus />
                  <span><b>{u.displayName}</b><small>{statusLabel(u.status, u.lastSeenAt)}</small></span>
                </button>
                <div className="people-row-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(u.uid)} aria-label={`Message ${u.displayName}`}><MessageCircle size={15} aria-hidden="true" /> Message</button>
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState compact icon={<Mic size={20} />} title={query ? 'No contacts match' : 'No contacts yet'} body={query ? undefined : 'Add contacts to start messaging.'} />}
      </Panel>
    </div>
  );
}
