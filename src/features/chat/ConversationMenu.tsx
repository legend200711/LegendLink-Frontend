import { useState } from 'react';
import { Archive, ArchiveRestore, Bell, BellOff, ChevronLeft, Eraser, Info, LogOut, MailOpen, MessageCircleDashed, Pin, PinOff, Search, Trash2 } from 'lucide-react';
import type { ChatConversation } from '../../models';
import { useConfirm, useToast } from '../../components/feedback';
import { conversationTitle, useStore } from '../../state/store';
import { navigate } from '../../lib/router';
import { DAY, HOUR, errorMessage } from '../../lib/util';
import { ActionMenu, MenuItem, type Anchor } from './ActionMenu';

export const MUTE_OPTIONS: { label: string; ms: number }[] = [
  { label: 'For 1 hour', ms: HOUR },
  { label: 'For 8 hours', ms: 8 * HOUR },
  { label: 'For 1 week', ms: 7 * DAY },
  { label: 'Until I turn it back on', ms: -1 },
];

/** Clear, delete and leave, with their confirmations. Shared by the chat list and the info panel. */
export function useConversationActions(conversation: ChatConversation, isActive: boolean) {
  const { state, actions } = useStore();
  const confirm = useConfirm();
  const toast = useToast();
  const title = conversationTitle(state, conversation);
  const id = conversation.id;

  const clear = async () => {
    if (!await confirm({ title: 'Clear this chat?', body: `Every message in “${title}” is removed for you. Other people keep their copy.`, confirmLabel: 'Clear chat', tone: 'danger' })) return false;
    actions.clearConversation(id, false);
    toast('Chat cleared.');
    return true;
  };
  const remove = async () => {
    if (!await confirm({ title: 'Delete this chat?', body: `“${title}” leaves your list and its messages are removed for you. Other people keep their copy, and the chat returns if someone writes again.`, confirmLabel: 'Delete chat', tone: 'danger' })) return false;
    if (isActive) navigate('/messages');
    actions.clearConversation(id, true);
    toast('Chat deleted.');
    return true;
  };
  const leave = async () => {
    if (!await confirm({ title: `Leave ${title}?`, body: 'You stop receiving messages from this group. An admin can add you back.', confirmLabel: 'Leave group', tone: 'danger' })) return false;
    try {
      await actions.leaveConversation(id);
      if (isActive) navigate('/messages');
      toast(`You left ${title}.`);
      return true;
    } catch (err) { toast(errorMessage(err, 'Could not leave the group.'), 'error'); return false; }
  };
  const archive = () => {
    const archived = actions.toggleArchive(id);
    toast(archived ? 'Chat archived.' : 'Chat moved back to your list.', 'success', { label: 'Undo', onClick: () => actions.toggleArchive(id) });
  };
  const mute = (ms: number | null) => {
    actions.setMute(id, ms);
    toast(ms === null ? 'Notifications are back on.' : 'Chat muted.');
  };
  return { clear, remove, leave, archive, mute };
}

export function ConversationMenu({ conversation, anchor, onClose, isActive, onInfo, onSearch }: { conversation: ChatConversation; anchor: Anchor; onClose: () => void; isActive: boolean; onInfo?: () => void; onSearch?: () => void }) {
  const { state, actions } = useStore();
  const act = useConversationActions(conversation, isActive);
  const [muting, setMuting] = useState(false);
  const c = conversation;
  const run = (fn: () => unknown) => () => { onClose(); fn(); };
  const unread = c.unreadCount > 0;

  return (
    <ActionMenu title={conversationTitle(state, c)} anchor={anchor} onClose={onClose}>
      {muting ? (
        <>
          <MenuItem icon={<ChevronLeft size={17} />} onClick={() => setMuting(false)}>Mute notifications</MenuItem>
          <hr />
          {MUTE_OPTIONS.map(o => <MenuItem key={o.label} icon={<BellOff size={17} />} onClick={run(() => act.mute(o.ms))}>{o.label}</MenuItem>)}
        </>
      ) : (
        <>
          {onInfo && <MenuItem icon={<Info size={17} />} onClick={run(onInfo)}>{c.kind === 'group' ? 'Group info' : 'Chat info'}</MenuItem>}
          {onSearch && <MenuItem icon={<Search size={17} />} onClick={run(onSearch)}>Search in chat</MenuItem>}
          <MenuItem icon={c.pinned ? <PinOff size={17} /> : <Pin size={17} />} onClick={run(() => actions.togglePinConversation(c.id))}>{c.pinned ? 'Unpin from top' : 'Pin to top'}</MenuItem>
          {!isActive && <MenuItem icon={unread ? <MailOpen size={17} /> : <MessageCircleDashed size={17} />} onClick={run(() => actions.markConversation(c.id, !unread))}>{unread ? 'Mark as read' : 'Mark as unread'}</MenuItem>}
          {c.muted
            ? <MenuItem icon={<Bell size={17} />} onClick={run(() => act.mute(null))}>Unmute</MenuItem>
            : <MenuItem icon={<BellOff size={17} />} onClick={() => setMuting(true)}>Mute…</MenuItem>}
          <MenuItem icon={c.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />} onClick={run(act.archive)}>{c.archived ? 'Unarchive' : 'Archive'}</MenuItem>
          <hr />
          <MenuItem icon={<Eraser size={17} />} onClick={run(act.clear)}>Clear chat</MenuItem>
          {c.kind === 'group'
            ? <MenuItem danger icon={<LogOut size={17} />} onClick={run(act.leave)}>Leave group</MenuItem>
            : <MenuItem danger icon={<Trash2 size={17} />} onClick={run(act.remove)}>Delete chat</MenuItem>}
        </>
      )}
    </ActionMenu>
  );
}
