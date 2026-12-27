import { useEffect, useMemo, useState } from 'react';
import { Info, MessageCircle, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Video } from 'lucide-react';
import type { CallDoc } from '../services/liveCalls';
import { Avatar, EmptyState, PageHeader, Panel, SearchField, statusLabel } from '../components/ui';
import { useToast } from '../components/feedback';
import { useCalls } from '../features/calls/CallProvider';
import { clock } from '../features/calls/format';
import { listTime } from '../features/chat/format';
import { useStore, userOf } from '../state/store';
import { navigate } from '../lib/router';
import { cx, errorMessage } from '../lib/util';

/** What happened, from my side of the call. */
function outcome(c: CallDoc, mine: boolean, current: boolean): { text: string; missed: boolean } {
  if (c.status === 'ended') return { text: c.answeredAt && c.endedAt ? clock(Math.max(0, Math.round((c.endedAt - c.answeredAt) / 1000))) : 'Ended', missed: false };
  // A call left open by a closed app is over, even though nobody could mark it.
  if (c.status === 'active') return { text: current ? 'In progress' : 'Ended', missed: false };
  if (c.status === 'ringing' && (current || Date.now() - c.createdAt < 60_000)) return { text: 'Ringing', missed: false };
  if (c.status === 'declined') return { text: 'Declined', missed: false };
  return mine ? { text: c.status === 'busy' ? 'Busy' : 'No answer', missed: false } : { text: 'Missed', missed: true };
}

export function CallsPage() {
  const { state, actions, mode } = useStore();
  const { ready, call, start } = useCalls();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [log, setLog] = useState<CallDoc[] | null>(null);
  const me = state.me.uid;

  useEffect(() => {
    if (ready !== 'on') return;
    let disposed = false;
    let unsub = () => {};
    import('../services/liveCalls').then(c => { if (!disposed) unsub = c.watchHistory(setLog, () => setLog([])); }).catch(() => setLog([]));
    return () => { disposed = true; unsub(); };
  }, [ready]);
  const callers = Array.from(new Set((log ?? []).map(c => (c.callerId === me ? c.calleeId : c.callerId)))).sort().join(',');
  useEffect(() => { if (callers) actions.ensureProfiles(callers.split(',')).catch(() => {}); }, [callers, actions]);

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
      {ready === 'off' && (
        <p className="settings-note"><Info size={14} aria-hidden="true" /> {mode === 'demo' ? 'Calls aren’t available in the demo.' : 'Calling isn’t switched on yet. Messages and voice messages work as usual.'}</p>
      )}
      {!!log?.length && (
        <Panel title="Recent">
          <ul className="call-log">
            {log.map(c => {
              const mine = c.callerId === me;
              const u = userOf(state, mine ? c.calleeId : c.callerId);
              const { text, missed } = outcome(c, mine, call?.id === c.id);
              const Icon = missed ? PhoneMissed : mine ? PhoneOutgoing : PhoneIncoming;
              return (
                <li key={c.id} className={cx(missed && 'missed')}>
                  <button type="button" onClick={() => open(u.uid)} aria-label={`Open chat with ${u.displayName}`}>
                    <Avatar user={u} showStatus />
                    <span><b>{u.displayName}</b><small><Icon size={13} aria-hidden="true" /><span className="sr-only">{mine ? 'Outgoing' : 'Incoming'} </span>{c.kind === 'video' ? 'Video' : 'Voice'} · {text} · {listTime(c.createdAt)}</small></span>
                  </button>
                  <button type="button" className="icon-btn" onClick={() => start(u.uid, c.kind)} aria-label={`${c.kind === 'video' ? 'Video call' : 'Call'} ${u.displayName} again`}>{c.kind === 'video' ? <Video size={19} /> : <Phone size={18} />}</button>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      <Panel title="Contacts" subtitle={ready === 'on' ? 'They need to have the app open to hear it ring.' : undefined}>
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
                  {ready === 'on' ? (
                    <>
                      <button type="button" className="icon-btn" onClick={() => start(u.uid, 'voice')} aria-label={`Call ${u.displayName}`}><Phone size={18} /></button>
                      <button type="button" className="icon-btn" onClick={() => start(u.uid, 'video')} aria-label={`Video call ${u.displayName}`}><Video size={19} /></button>
                    </>
                  ) : <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(u.uid)} aria-label={`Message ${u.displayName}`}><MessageCircle size={15} aria-hidden="true" /> Message</button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <EmptyState compact icon={<Phone size={20} />} title={query ? 'No contacts match' : 'No contacts yet'} body={query ? undefined : 'Add contacts to call and message them.'} />}
      </Panel>
    </div>
  );
}
