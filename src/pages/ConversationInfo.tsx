import { useState } from 'react';
import { Bell, BellOff, Crown, LogOut, Pencil, Shield, ShieldOff, UserMinus, UserPlus } from 'lucide-react';
import type { ChatConversation } from '../models';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, GroupAvatar, Pill, Toggle, statusLabel } from '../components/ui';
import { MediaView } from '../components/Media';
import { PeoplePicker } from '../components/PeoplePicker';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { conversationTitle, otherParticipant, useStore, userOf } from '../state/store';
import { navigate } from '../lib/router';
import { errorMessage } from '../lib/util';

export function ConversationInfo({ conversation, onClose }: { conversation: ChatConversation; onClose: () => void }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const other = otherParticipant(state, conversation);
  const isGroup = conversation.kind === 'group';
  const isAdmin = conversation.adminIds.includes(me);
  const members = conversation.participantIds.map(p => userOf(state, p));
  const media = (state.messages[conversation.id] ?? []).filter(m => m.attachment && !m.deletedAt).reverse();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(conversation.name ?? '');
  const [description, setDescription] = useState(conversation.description ?? '');
  const [adding, setAdding] = useState(false);
  const [toAdd, setToAdd] = useState<string[]>([]);
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);

  const attempt = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    try { await fn(); toast(ok); return true; } catch (err) { toast(errorMessage(err, fail), 'error'); return false; }
  };

  const saveDetails = async () => {
    if (name.trim().length < 2) { toast('Group names need at least 2 characters.', 'error'); return; }
    if (await attempt(() => actions.updateGroup(conversation.id, { name: name.trim(), description: description.trim() }), 'Group details updated.', 'Could not update the group.')) setEditing(false);
  };

  const removeMember = async (uid: string) => {
    const u = userOf(state, uid);
    const ok = await confirm({ title: `Remove ${u.displayName}?`, body: 'They will no longer receive messages in this group.', confirmLabel: 'Remove', tone: 'danger' });
    if (!ok) return;
    await attempt(() => actions.removeGroupMember(conversation.id, uid), `${u.displayName} removed.`, 'Could not remove this member.');
  };

  const leave = async () => {
    const ok = await confirm({
      title: isGroup ? `Leave ${conversation.name}?` : 'Remove this conversation?',
      body: isGroup ? 'You will stop receiving messages from this group. You can be added back by an admin.' : 'This removes the conversation from your list on this device.',
      confirmLabel: isGroup ? 'Leave group' : 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    if (await attempt(() => actions.leaveConversation(conversation.id), isGroup ? `You left ${conversation.name}.` : 'Conversation removed.', 'Could not leave the conversation.')) {
      onClose();
      navigate('/messages');
    }
  };

  return (
    <Modal open onClose={onClose} title={isGroup ? 'Group info' : 'Conversation info'} size="md" variant="sheet">
      <div className="info-hero">
        {other ? <Avatar user={other} framed size="xl" showStatus /> : <GroupAvatar conversation={conversation} members={members.filter(m => m.uid !== me)} size="xl" />}
        {editing ? (
          <div className="info-edit">
            <label className="field"><span>Group name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={60} /></label>
            <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} maxLength={200} /></label>
            <div className="btn-row"><button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={saveDetails}>Save</button></div>
          </div>
        ) : (
          <>
            <h3>{conversationTitle(state, conversation)}</h3>
            <p className="muted">{other ? `@${other.username} · ${statusLabel(other.status, other.lastSeenAt)}` : conversation.description || `${members.length} members`}</p>
            {isGroup && isAdmin && caps.groups && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" /> Edit details</button>}
            {other && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onClose(); navigate(`/people/${other.uid}`); }}>View profile</button>}
          </>
        )}
      </div>

      <div className="info-section">
        <Toggle checked={Boolean(conversation.muted)} onChange={() => actions.toggleMute(conversation.id)} label="Mute notifications" description={conversation.muted ? 'You won’t be notified about new messages.' : 'You’ll be notified about new messages.'} />
      </div>

      {isGroup && (
        <div className="info-section">
          <div className="info-section-head">
            <h4>{members.length} members</h4>
            {isAdmin && caps.groups && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(v => !v); setToAdd([]); }} aria-expanded={adding}><UserPlus size={14} aria-hidden="true" /> Add people</button>}
          </div>
          {adding && (
            <div className="add-members">
              <PeoplePicker multiple label="Add members" people={friends} selected={toAdd} onChange={setToAdd} disabledIds={conversation.participantIds} disabledHint="Already in this group" maxHeight={220} />
              <div className="btn-row">
                <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
                <button type="button" className="btn btn-primary" disabled={!toAdd.length} onClick={async () => { if (await attempt(() => actions.addGroupMembers(conversation.id, toAdd), `Added ${toAdd.length} ${toAdd.length === 1 ? 'person' : 'people'}.`, 'Could not add members.')) setAdding(false); }}>Add {toAdd.length || ''}</button>
              </div>
            </div>
          )}
          <ul className="member-list">
            {members.map(u => {
              const admin = conversation.adminIds.includes(u.uid);
              return (
                <li key={u.uid}>
                  <button type="button" className="member-main" onClick={() => openUser(u.uid)}>
                    <Avatar user={u} size="sm" showStatus />
                    <span><b>{u.uid === me ? 'You' : u.displayName}</b><small>{statusLabel(u.status, u.lastSeenAt)}</small></span>
                  </button>
                  {admin && <Pill tone="blue"><Crown size={11} aria-hidden="true" /> Admin</Pill>}
                  {isAdmin && caps.groups && u.uid !== me && (
                    <span className="member-actions">
                      <button type="button" className="icon-btn" onClick={() => attempt(() => actions.toggleGroupAdmin(conversation.id, u.uid), admin ? 'Admin removed.' : 'Admin added.', 'Could not change admins.')} aria-label={admin ? `Remove admin from ${u.displayName}` : `Make ${u.displayName} an admin`} title={admin ? 'Remove admin' : 'Make admin'}>
                        {admin ? <ShieldOff size={15} /> : <Shield size={15} />}
                      </button>
                      <button type="button" className="icon-btn" onClick={() => removeMember(u.uid)} aria-label={`Remove ${u.displayName} from group`} title="Remove from group"><UserMinus size={15} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="info-section">
        <h4>Shared media</h4>
        {media.length ? (
          <div className="media-grid">
            {media.slice(0, 12).map(m => <MediaView key={m.id} url={m.attachment!.url} kind={m.attachment!.kind} name={m.attachment!.name} compact />)}
          </div>
        ) : <EmptyState compact icon={conversation.muted ? <BellOff size={18} /> : <Bell size={18} />} title="No shared media yet" body="Photos, videos and audio you share appear here." />}
      </div>

      <div className="info-section">
        <button
          type="button"
          className="btn btn-ghost danger-text btn-block"
          onClick={() => leave().catch(err => toast(errorMessage(err, 'Something went wrong.'), 'error'))}
          disabled={(conversation.source === 'live' && !isGroup) || (isGroup && !caps.groups)}
        >
          <LogOut size={16} aria-hidden="true" /> {isGroup ? 'Leave group' : 'Remove conversation'}
        </button>
        {conversation.source === 'live' && !isGroup && <p className="muted small center">Direct conversations stay in your inbox; mute them to stop notifications.</p>}
      </div>
    </Modal>
  );
}
