import { useState } from 'react';
import { Archive, ArchiveRestore, Bell, BellOff, Camera, Crown, Eraser, Images, LogOut, Megaphone, Pencil, Pin, PinOff, Shield, ShieldOff, Trash2, UserMinus, UserPlus } from 'lucide-react';
import type { ChatConversation, ChatMessage } from '../models';
import { Modal } from '../components/Modal';
import { Avatar, EmptyState, GroupAvatar, Pill, Spinner, Toggle, statusLabel } from '../components/ui';
import { MediaPickerButton, MediaView } from '../components/Media';
import { PeoplePicker } from '../components/PeoplePicker';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { conversationTitle, otherParticipant, useStore, userOf } from '../state/store';
import { MUTE_OPTIONS, useConversationActions } from '../features/chat/ConversationMenu';
import { AudioPlayer } from '../features/chat/AudioPlayer';
import { summary } from '../features/chat/format';
import { navigate } from '../lib/router';
import { errorMessage, timeAgoLong } from '../lib/util';

export function ConversationInfo({ conversation, onClose, onJump }: { conversation: ChatConversation; onClose: () => void; onJump: (messageId: string) => void }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const act = useConversationActions(conversation, true);
  const id = conversation.id;
  const me = state.me.uid;
  const other = otherParticipant(state, conversation);
  const isGroup = conversation.kind === 'group';
  const manage = isGroup && caps.groups && conversation.adminIds.includes(me);
  const members = conversation.participantIds.map(p => userOf(state, p))
    .sort((a, b) => Number(b.uid === me) - Number(a.uid === me) || Number(conversation.adminIds.includes(b.uid)) - Number(conversation.adminIds.includes(a.uid)) || a.displayName.localeCompare(b.displayName));
  const messages = state.messages[id] ?? [];
  const media = messages.filter(m => m.attachment && !m.deletedAt && !m.failed).reverse();
  const visual = media.filter(m => m.attachment!.kind !== 'audio');
  const audio = media.filter(m => m.attachment!.kind === 'audio');
  const pins = (conversation.pinnedIds ?? []).map(p => messages.find(m => m.id === p)).filter((m): m is ChatMessage => !!m && !m.deletedAt).reverse();
  const prefs = state.prefs[id];
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(conversation.name ?? '');
  const [description, setDescription] = useState(conversation.description ?? '');
  const [adding, setAdding] = useState(false);
  const [toAdd, setToAdd] = useState<string[]>([]);
  const [announcing, setAnnouncing] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showMedia, setShowMedia] = useState(12);
  const friends = state.friendIds.map(f => state.users[f]).filter(Boolean);

  const attempt = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true);
    try { await fn(); toast(ok); return true; } catch (err) { toast(errorMessage(err, fail), 'error'); return false; } finally { setBusy(false); }
  };
  const closeIf = async (done: Promise<boolean>) => { if (await done) onClose(); };

  const saveDetails = async () => {
    if (name.trim().length < 2) { toast('Group names need at least 2 characters.', 'error'); return; }
    if (await attempt(() => actions.updateGroup(id, { name: name.trim(), description: description.trim() }), 'Group details updated.', 'Could not update the group.')) setEditing(false);
  };
  const changePhoto = async (file: File) => {
    setPhotoBusy(true);
    await attempt(() => actions.setGroupPhoto(id, file), 'Group photo updated.', 'Could not update the group photo.');
    setPhotoBusy(false);
  };
  const postAnnouncement = async () => {
    if (await attempt(() => actions.setAnnouncement(id, announcement), 'Announcement posted.', 'Could not post the announcement.')) { setAnnouncing(false); setAnnouncement(''); }
  };
  const removeMember = async (uid: string) => {
    const u = userOf(state, uid);
    const ok = await confirm({ title: `Remove ${u.displayName}?`, body: 'They will no longer receive messages in this group.', confirmLabel: 'Remove', tone: 'danger' });
    if (ok) await attempt(() => actions.removeGroupMember(id, uid), `${u.displayName} removed.`, 'Could not remove this member.');
  };

  const mutedText = !conversation.muted ? 'You’re notified about new messages.'
    : prefs?.muteUntil === -1 ? 'Muted until you turn it back on.'
    : `Muted until ${new Date(prefs?.muteUntil ?? 0).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}.`;

  return (
    <Modal open onClose={onClose} title={isGroup ? 'Group info' : 'Chat info'} size="md" variant="sheet" className="info-modal">
      <div className="info-hero">
        <span className="info-photo">
          {other ? <Avatar user={other} framed size="xl" showStatus /> : <GroupAvatar conversation={conversation} members={members.filter(m => m.uid !== me)} size="xl" />}
          {manage && <MediaPickerButton kinds={['image']} className="info-photo-btn" label="Change group photo" onPick={changePhoto} onError={m => toast(m, 'error')} disabled={photoBusy}>{photoBusy ? <Spinner size={15} label="Uploading photo" /> : <Camera size={15} aria-hidden="true" />}</MediaPickerButton>}
        </span>
        {editing ? (
          <div className="info-edit">
            <label className="field"><span>Group name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={60} /></label>
            <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} maxLength={200} placeholder="What is this group about?" /></label>
            <div className="btn-row"><button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>Cancel</button><button type="button" className="btn btn-primary" onClick={saveDetails} disabled={busy}>Save</button></div>
          </div>
        ) : (
          <>
            <h3>{conversationTitle(state, conversation)}</h3>
            <p className="muted">{other ? `@${other.username} · ${statusLabel(other.status, other.lastSeenAt)}` : `Group · ${members.length} members`}</p>
            {isGroup && (conversation.description ? <p className="info-description">{conversation.description}</p> : manage && <button type="button" className="link-btn" onClick={() => setEditing(true)}>Add a description</button>)}
            <div className="btn-row">
              {manage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setName(conversation.name ?? ''); setDescription(conversation.description ?? ''); setEditing(true); }}><Pencil size={14} aria-hidden="true" /> Edit details</button>}
              {other && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { onClose(); navigate(`/people/${other.uid}`); }}>View profile</button>}
            </div>
          </>
        )}
      </div>

      {isGroup && (conversation.announcement || manage) && (
        <div className="info-section">
          <div className="info-section-head">
            <h4><Megaphone size={15} aria-hidden="true" /> Announcement</h4>
            {manage && !announcing && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAnnouncing(true)}>{conversation.announcement ? 'New announcement' : 'Post one'}</button>}
          </div>
          {conversation.announcement ? (
            <div className="info-announcement">
              <p>{conversation.announcement.text}</p>
              <small>{conversation.announcement.by === me ? 'You' : userOf(state, conversation.announcement.by).displayName} · {timeAgoLong(conversation.announcement.at)}</small>
              {manage && <button type="button" className="link-btn danger-text" disabled={busy} onClick={() => attempt(() => actions.setAnnouncement(id, null), 'Announcement removed.', 'Could not remove the announcement.')}>Remove</button>}
            </div>
          ) : !announcing && <p className="muted small">Announcements stay at the top of the chat for every member.</p>}
          {announcing && (
            <div className="stack-sm">
              <label className="field"><span className="sr-only">Announcement</span><textarea value={announcement} onChange={e => setAnnouncement(e.target.value)} rows={3} maxLength={1000} placeholder="Tell everyone something important" autoFocus /></label>
              <div className="btn-row end"><button type="button" className="btn btn-ghost" onClick={() => setAnnouncing(false)}>Cancel</button><button type="button" className="btn btn-primary" disabled={!announcement.trim() || busy} onClick={postAnnouncement}>Post to group</button></div>
            </div>
          )}
        </div>
      )}

      {pins.length > 0 && (
        <div className="info-section">
          <h4><Pin size={15} aria-hidden="true" /> Pinned messages</h4>
          <ul className="info-pins">
            {pins.map(m => (
              <li key={m.id}>
                <button type="button" onClick={() => onJump(m.id)}><b>{m.senderId === me ? 'You' : userOf(state, m.senderId).displayName}</b><span className="clamp-2">{summary(m)}</span></button>
                {actions.canPin(conversation) && <button type="button" className="icon-btn" disabled={busy} onClick={() => attempt(() => actions.togglePinMessage(id, m.id), 'Message unpinned.', 'Could not unpin the message.')} aria-label="Unpin"><PinOff size={15} /></button>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="info-section">
        <h4>{conversation.muted ? <BellOff size={15} aria-hidden="true" /> : <Bell size={15} aria-hidden="true" />} Notifications</h4>
        <p className="muted small">{mutedText}</p>
        {conversation.muted
          ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => act.mute(null)}><Bell size={14} aria-hidden="true" /> Unmute</button>
          : <div className="chip-row" role="group" aria-label="Mute notifications">{MUTE_OPTIONS.map(o => <button key={o.label} type="button" className="btn btn-ghost btn-sm" onClick={() => act.mute(o.ms)} aria-label={`Mute ${o.label.toLowerCase()}`}>{o.ms === -1 ? 'Always' : o.label.replace('For ', '')}</button>)}</div>}
        {isGroup && <Toggle checked={prefs?.notify === 'mentions'} onChange={v => actions.setNotifyLevel(id, v)} label="Only when I’m mentioned" description={`Notify me about messages with @${state.me.username} or @everyone.`} />}
      </div>

      {isGroup && (
        <div className="info-section">
          <div className="info-section-head">
            <h4>{members.length} members</h4>
            {manage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdding(v => !v); setToAdd([]); }} aria-expanded={adding}><UserPlus size={14} aria-hidden="true" /> Add people</button>}
          </div>
          {adding && (
            <div className="add-members">
              <PeoplePicker multiple label="Add members" people={friends} selected={toAdd} onChange={setToAdd} disabledIds={conversation.participantIds} disabledHint="Already in this group" emptyText="Add friends first, then invite them here." maxHeight={220} />
              <div className="btn-row">
                <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>Cancel</button>
                <button type="button" className="btn btn-primary" disabled={!toAdd.length || busy} onClick={async () => { if (await attempt(() => actions.addGroupMembers(id, toAdd), `Added ${toAdd.length} ${toAdd.length === 1 ? 'person' : 'people'}.`, 'Could not add members.')) setAdding(false); }}>Add {toAdd.length || ''}</button>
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
                    <span><b>{u.uid === me ? 'You' : u.displayName}</b><small>@{u.username} · {statusLabel(u.status, u.lastSeenAt)}</small></span>
                  </button>
                  {admin && <Pill tone="blue"><Crown size={11} aria-hidden="true" /> Admin</Pill>}
                  {manage && u.uid !== me && (
                    <span className="member-actions">
                      <button type="button" className="icon-btn" disabled={busy} onClick={() => attempt(() => actions.toggleGroupAdmin(id, u.uid), admin ? 'Admin removed.' : 'Admin added.', 'Could not change admins.')} aria-label={admin ? `Remove admin from ${u.displayName}` : `Make ${u.displayName} an admin`} title={admin ? 'Remove admin' : 'Make admin'}>{admin ? <ShieldOff size={15} /> : <Shield size={15} />}</button>
                      <button type="button" className="icon-btn" disabled={busy} onClick={() => removeMember(u.uid)} aria-label={`Remove ${u.displayName} from group`} title="Remove from group"><UserMinus size={15} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="muted small">Admins manage members, details, announcements and pinned messages.</p>
        </div>
      )}

      <div className="info-section">
        <h4><Images size={15} aria-hidden="true" /> Shared media</h4>
        {visual.length > 0 && <div className="media-grid">{visual.slice(0, showMedia).map(m => <MediaView key={m.id} url={m.attachment!.url} kind={m.attachment!.kind} name={m.attachment!.name} compact />)}</div>}
        {visual.length > showMedia && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowMedia(n => n + 24)}>Show more</button>}
        {audio.length > 0 && <div className="info-audio">{audio.slice(0, 6).map(m => <AudioPlayer key={m.id} url={m.attachment!.url} name={m.attachment!.name} voice={m.voice} durationMs={m.durationMs} peaks={m.peaks} />)}</div>}
        {!media.length && <EmptyState compact icon={<Images size={18} />} title="No shared media yet" body="Photos, videos and audio from this chat appear here." />}
      </div>

      <div className="info-section info-manage">
        <button type="button" className="phone-menu-row" onClick={() => actions.togglePinConversation(id)}>{conversation.pinned ? <PinOff size={17} aria-hidden="true" /> : <Pin size={17} aria-hidden="true" />}<span>{conversation.pinned ? 'Unpin from top of chats' : 'Pin to top of chats'}</span></button>
        <button type="button" className="phone-menu-row" onClick={act.archive}>{conversation.archived ? <ArchiveRestore size={17} aria-hidden="true" /> : <Archive size={17} aria-hidden="true" />}<span>{conversation.archived ? 'Unarchive chat' : 'Archive chat'}</span></button>
        <button type="button" className="phone-menu-row danger-text" onClick={() => closeIf(act.clear())}><Eraser size={17} aria-hidden="true" /><span>Clear chat</span></button>
        {isGroup
          ? <button type="button" className="phone-menu-row danger-text" onClick={() => closeIf(act.leave())} disabled={!caps.groups}><LogOut size={17} aria-hidden="true" /><span>Leave group</span></button>
          : <button type="button" className="phone-menu-row danger-text" onClick={() => closeIf(act.remove())}><Trash2 size={17} aria-hidden="true" /><span>Delete chat</span></button>}
      </div>
    </Modal>
  );
}
