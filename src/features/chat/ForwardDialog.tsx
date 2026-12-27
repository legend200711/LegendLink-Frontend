import { useMemo, useState } from 'react';
import { Check, Forward } from 'lucide-react';
import type { ChatMessage } from '../../models';
import { Modal } from '../../components/Modal';
import { Avatar, GroupAvatar, SearchField, Spinner } from '../../components/ui';
import { useToast } from '../../components/feedback';
import { conversationTitle, otherParticipant, useStore, userOf } from '../../state/store';
import { sortedConversations } from '../../state/selectors';
import { cx, errorMessage } from '../../lib/util';
import { summary } from './format';

const MAX = 10;

export function ForwardDialog({ message, onClose }: { message: ChatMessage; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.me.uid;
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const targets = useMemo(() => {
    const convos = sortedConversations(state).map(c => {
      const other = otherParticipant(state, c);
      const members = c.participantIds.filter(p => p !== me).map(p => userOf(state, p));
      return { key: `c:${c.id}`, name: conversationTitle(state, c), hint: other ? `@${other.username}` : `${c.participantIds.length} members`, icon: other ? <Avatar user={other} size="sm" /> : <GroupAvatar conversation={c} members={members} size="sm" />, uid: other?.uid };
    });
    const known = new Set(convos.map(c => c.uid));
    const friends = state.friendIds.filter(id => !known.has(id)).map(id => userOf(state, id))
      .map(u => ({ key: `u:${u.uid}`, name: u.displayName, hint: `@${u.username}`, icon: <Avatar user={u} size="sm" />, uid: u.uid }));
    return [...convos, ...friends].filter(t => !t.uid || !state.blockedIds.includes(t.uid));
  }, [state, me]);
  const q = query.trim().toLowerCase();
  const shown = targets.filter(t => !q || `${t.name} ${t.hint}`.toLowerCase().includes(q));

  const send = async () => {
    setBusy(true);
    const of = (prefix: string) => picked.filter(k => k.startsWith(prefix)).map(k => k.slice(2));
    try {
      const n = await actions.forwardMessage(message, { conversationIds: of('c:'), userIds: of('u:') });
      toast(n === 1 ? 'Message forwarded.' : `Forwarded to ${n} chats.`);
      onClose();
    } catch (err) {
      toast(errorMessage(err, 'The message could not be forwarded.'), 'error');
      onClose();
    }
  };

  return (
    <Modal open onClose={onClose} title="Forward to…" subtitle={<span className="clamp-1">{summary(message)}</span>} size="sm" variant="sheet" dismissible={!busy}
      footer={<button type="button" className="btn btn-primary btn-block" disabled={!picked.length || busy} onClick={send}>{busy ? <Spinner size={16} label="Forwarding" /> : <Forward size={16} aria-hidden="true" />} Forward{picked.length > 1 ? ` to ${picked.length} chats` : ''}</button>}>
      <SearchField value={query} onChange={setQuery} placeholder="Search chats and contacts" label="Search chats and contacts" />
      <div className="people-list forward-list" role="group" aria-label="Chats">
        {shown.map(t => {
          const on = picked.includes(t.key);
          return (
            <button key={t.key} type="button" role="checkbox" aria-checked={on} className={cx('person-option', on && 'selected')} disabled={!on && picked.length >= MAX}
              onClick={() => setPicked(p => (on ? p.filter(k => k !== t.key) : [...p, t.key]))}>
              {t.icon}
              <span className="person-option-text"><b>{t.name}</b><small>{t.hint}</small></span>
              <span className={cx('check check-box', on && 'on')} aria-hidden="true">{on && <Check size={13} />}</span>
            </button>
          );
        })}
        {!shown.length && <p className="muted small pad">Nothing matches “{query}”.</p>}
      </div>
    </Modal>
  );
}
