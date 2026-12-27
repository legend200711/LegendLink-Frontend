import { useEffect, useState } from 'react';
import { Camera, ChevronRight, Search, UserPlus, Users } from 'lucide-react';
import type { AppUser } from '../../models';
import { Modal } from '../../components/Modal';
import { EmptyState, Spinner } from '../../components/ui';
import { MediaPickerButton, useObjectUrl } from '../../components/Media';
import { PeoplePicker } from '../../components/PeoplePicker';
import { useToast } from '../../components/feedback';
import { useStore } from '../../state/store';
import { navigate } from '../../lib/router';
import { errorMessage } from '../../lib/util';

/** New message: tap a person to open the chat, or build a group. */
export function NewConversation({ onClose, initial = 'direct' }: { onClose: () => void; initial?: 'direct' | 'group' }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const [step, setStep] = useState(initial);
  const [members, setMembers] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const photoUrl = useObjectUrl(photo);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<AppUser[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const friends = state.friendIds.map(id => state.users[id]).filter(u => u && !state.blockedIds.includes(u.uid));

  useEffect(() => {
    const term = search.trim();
    if (term.length < 2) { setResults(null); setSearching(false); return; }
    setSearching(true);
    let cancelled = false;
    const t = setTimeout(() => {
      actions.searchUsers(term)
        .then(r => { if (!cancelled) setResults(r); })
        .catch(err => { if (!cancelled) { setResults([]); toast(errorMessage(err, 'Search failed.'), 'error'); } })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [search, actions, toast]);

  const open = async (uid: string | undefined) => {
    if (!uid || busy) return;
    setBusy(true);
    try {
      const id = await actions.startDirect(uid);
      onClose();
      navigate(`/messages/${id}`);
    } catch (err) {
      toast(errorMessage(err, 'Could not start the conversation.'), 'error');
      setBusy(false);
    }
  };

  const createGroup = async () => {
    setBusy(true);
    try {
      const id = await actions.createGroup(name, members, {
        description, photo: photo ?? undefined,
        onDetailError: err => toast(`The group was created, but its photo or description wasn’t saved. ${errorMessage(err, '')}`.trim(), 'error'),
      });
      onClose();
      navigate(`/messages/${id}`);
      toast(`${name.trim()} created.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not create the group.'), 'error');
      setBusy(false);
    }
  };

  if (step === 'group') {
    return (
      <Modal open onClose={onClose} title="New group" size="md" variant="sheet" dismissible={!busy}
        footer={<button type="button" className="btn btn-primary btn-block" onClick={createGroup} disabled={busy || !caps.groups || members.length < 2 || name.trim().length < 2}>
          {busy ? <Spinner size={16} label="Creating" /> : <Users size={16} aria-hidden="true" />} Create group
        </button>}>
        {friends.length < 2 ? (
          <EmptyState icon={<Users size={22} />} title="Add friends first" body="A group needs at least 2 of your friends." action={<button type="button" className="btn btn-primary" onClick={() => { onClose(); navigate('/friends/find'); }}><UserPlus size={16} aria-hidden="true" /> Find people</button>} />
        ) : (
          <div className="stack">
            <div className="group-create-head">
              <MediaPickerButton kinds={['image']} className="group-photo-btn" label={photo ? 'Change group photo' : 'Add a group photo'} onPick={f => setPhoto(f)} onError={m => toast(m, 'error')}>
                {photoUrl ? <img src={photoUrl} alt="" /> : <Camera size={22} aria-hidden="true" />}
              </MediaPickerButton>
              <label className="field"><span>Group name</span><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Midnight Crew" maxLength={60} data-autofocus /></label>
            </div>
            <label className="field"><span>Description <small>(optional)</small></span><input value={description} onChange={e => setDescription(e.target.value)} placeholder="What is this group about?" maxLength={200} /></label>
            <div className="list-heading">Members · {members.length ? `${members.length} selected` : 'choose at least 2'}</div>
            <PeoplePicker multiple label="Group members" people={friends} selected={members} onChange={setMembers} maxHeight={280} />
          </div>
        )}
      </Modal>
    );
  }

  return (
    <Modal open onClose={onClose} title="New message" size="md" variant="sheet" className="new-message-modal">
      <div className="stack">
        <label className="search-field">
          <span className="sr-only">Search all Legends Hangout users</span>
          <Search size={16} aria-hidden="true" />
          <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or @username" data-autofocus />
        </label>
        <button type="button" className="new-group-row" onClick={() => setStep('group')}><span className="list-icon" aria-hidden="true"><Users size={19} /></span><b>New group</b><ChevronRight size={17} aria-hidden="true" /></button>
        <div className="list-heading">{searching ? 'Searching…' : results ? `${results.length} result${results.length === 1 ? '' : 's'}` : 'Your friends'}</div>
        <PeoplePicker label="Choose a person" people={results ?? friends} selected={[]} onChange={ids => open(ids[0])} hideSearch emptyText={results ? 'No one found.' : 'No friends yet. Search for people above.'} maxHeight={340} />
      </div>
    </Modal>
  );
}
