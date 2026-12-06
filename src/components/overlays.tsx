import { Suspense, createContext, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ImagePlus, MessageCircle, UserCheck, UserMinus, UserPlus, UserX, Clock, UserRound } from 'lucide-react';
import { Modal } from './Modal';
import { ShareFlow, type ShareRequest } from './ShareFlow';
import { StoryViewer, type StoryGroup } from './StoryViewer';
import { CameraScreen } from './Camera';
import { Avatar, Pill, statusLabel } from './ui';
import { useConfirm, useToast } from './feedback';
import { useStore, userOf } from '../state/store';
import { navigate } from '../lib/router';
import { errorMessage } from '../lib/util';
import { COMMUNITIES_ENABLED } from '../lib/features';
import { StreakPill } from '../features/flames/FlameStreaks';
import { CompanionChip, ProfileFrame } from '../features/flames/rewards/RewardsUI';

// Filters Studio is loaded on demand so it adds nothing to the app's startup.
const FiltersStudio = lazy(() => import('../features/filters/FiltersStudio'));

interface Overlays {
  openShare: (request?: ShareRequest) => void;
  openUser: (uid: string) => void;
  openStories: (groups: StoryGroup[], startGroup: number, startIndex?: number) => void;
  /** Full-screen camera; the capture continues into the share flow. */
  openCamera: () => void;
  /** Filters Studio: live AR filters; captures continue into the share flow. */
  openFilters: () => void;
}

const OverlayContext = createContext<Overlays | null>(null);

export function useOverlays(): Overlays {
  const value = useContext(OverlayContext);
  if (!value) throw new Error('useOverlays must be used inside <OverlayProvider>.');
  return value;
}

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [share, setShare] = useState<ShareRequest | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [stories, setStories] = useState<{ groups: StoryGroup[]; startGroup: number; startIndex: number } | null>(null);
  const [camera, setCamera] = useState(false);
  const openCamera = useCallback(() => { setUserId(null); setCamera(true); }, []);
  const closeCamera = useCallback(() => setCamera(false), []);
  const [filters, setFilters] = useState(false);
  const openFilters = useCallback(() => { setUserId(null); setCamera(false); setFilters(true); }, []);
  const closeFilters = useCallback(() => setFilters(false), []);

  const openShare = useCallback((request: ShareRequest = {}) => { setUserId(null); setShare({ ...request }); }, []);
  const openUser = useCallback((uid: string) => setUserId(uid), []);
  const openStories = useCallback((groups: StoryGroup[], startGroup: number, startIndex = 0) => {
    if (groups.length) setStories({ groups, startGroup, startIndex });
  }, []);

  // Overlays belong to the screen they were opened from: close them on navigation
  // (including the Android/browser back button) so they never linger over another page.
  // The share flow stays open while an upload is in progress.
  const shareBusy = useRef(false);
  useEffect(() => {
    const onNavigate = () => {
      setUserId(null);
      setStories(null);
      setCamera(false);
      setFilters(false);
      if (!shareBusy.current) setShare(null);
    };
    window.addEventListener('hashchange', onNavigate);
    return () => window.removeEventListener('hashchange', onNavigate);
  }, []);

  const value = useMemo(() => ({ openShare, openUser, openStories, openCamera, openFilters }), [openShare, openUser, openStories, openCamera, openFilters]);

  return (
    <OverlayContext.Provider value={value}>
      {children}
      <ShareFlow request={share} onClose={() => setShare(null)} onBusyChange={busy => { shareBusy.current = busy; }} />
      {userId && <UserSheet uid={userId} onClose={() => setUserId(null)} onShare={target => openShare({ target })} />}
      <CameraScreen open={camera} onClose={closeCamera} onCapture={file => { setCamera(false); openShare({ file, title: 'Send to…' }); }} onOpenFilters={openFilters} />
      {filters && (
        <Suspense fallback={<div className="camera-screen" role="status" aria-label="Opening Filters Studio" />}>
          <FiltersStudio onClose={closeFilters} onShare={(file, target, title) => { setFilters(false); openShare({ file, target, title }); }} />
        </Suspense>
      )}
      {stories && <StoryViewer groups={stories.groups} startGroup={stories.startGroup} startIndex={stories.startIndex} onClose={() => setStories(null)} />}
    </OverlayContext.Provider>
  );
}

function UserSheet({ uid, onClose, onShare }: { uid: string; onClose: () => void; onShare: (target: { kind: 'direct'; userId: string }) => void }) {
  const { state, actions, caps } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const user = userOf(state, uid);
  const me = state.me.uid;
  const isMe = uid === me;
  const isFriend = state.friendIds.includes(uid);
  const incoming = state.requests.find(r => r.status === 'pending' && r.fromUid === uid && r.toUid === me);
  const outgoing = state.requests.find(r => r.status === 'pending' && r.fromUid === me && r.toUid === uid);
  const sharedCommunities = state.communities.filter(c => c.members.some(m => m.uid === uid) && c.members.some(m => m.uid === me));
  useEffect(() => { if (!isMe) actions.ensureProfiles([uid]).catch(() => {}); }, [uid, isMe, actions]);

  const run = async (fn: () => Promise<void> | void, success?: string) => {
    setBusy(true);
    try {
      await fn();
      if (success) toast(success);
    } catch (err) {
      toast(errorMessage(err, 'Something went wrong.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const message = () => run(async () => {
    const id = await actions.startDirect(uid);
    onClose();
    navigate(`/messages/${id}`);
  });

  const remove = async () => {
    const ok = await confirm({ title: `Remove ${user.displayName}?`, body: 'You will no longer see each other’s friends-only Moments. Your conversation history stays.', confirmLabel: 'Remove friend', tone: 'danger' });
    if (ok) run(() => actions.removeFriend(uid), `${user.displayName} removed from friends.`);
  };

  return (
    <Modal open onClose={onClose} title={isMe ? 'Your profile' : user.displayName} size="sm" variant="sheet" className="user-sheet">
      <div className={`user-cover tone-${user.color}`} style={user.coverUrl ? { backgroundImage: `url("${user.coverUrl}")` } : undefined} aria-hidden="true" />
      <div className="user-sheet-main">
        <ProfileFrame uid={uid}><Avatar user={user} size="xl" showStatus /></ProfileFrame>
        <h3>{user.displayName}</h3>
        <p className="muted">@{user.username} · {statusLabel(user.status, user.lastSeenAt)}</p>
        {user.bio && <p className="user-bio">{user.bio}</p>}
        <div className="chip-row">
          {isFriend && <Pill tone="green"><UserCheck size={12} aria-hidden="true" /> Friends</Pill>}
          {isFriend && <StreakPill friendId={uid} />}
          <CompanionChip uid={uid} />
          {COMMUNITIES_ENABLED && sharedCommunities.length > 0 && <Pill tone="muted">{sharedCommunities.length} shared {sharedCommunities.length === 1 ? 'community' : 'communities'}</Pill>}
        </div>
      </div>
      <div className="user-sheet-actions">
        {isMe && <button type="button" className="btn btn-primary" onClick={() => { onClose(); navigate('/profile'); }}>Open my profile</button>}
        {!isMe && <button type="button" className="btn btn-ghost" onClick={() => { onClose(); navigate(`/people/${uid}`); }}><UserRound size={16} aria-hidden="true" /> View profile</button>}
        {!isMe && isFriend && (
          <>
            <button type="button" className="btn btn-primary" onClick={message} disabled={busy}><MessageCircle size={16} aria-hidden="true" /> Message</button>
            <button type="button" className="btn btn-ghost" onClick={() => { onClose(); onShare({ kind: 'direct', userId: uid }); }}><ImagePlus size={16} aria-hidden="true" /> Send media</button>
            <button type="button" className="btn btn-ghost danger-text" onClick={remove} disabled={busy || !caps.removeFriend} title={caps.removeFriend ? undefined : 'Requires the removeFriend backend contract'}>
              <UserMinus size={16} aria-hidden="true" /> Remove friend
            </button>
          </>
        )}
        {!isMe && !isFriend && incoming && (
          <>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => actions.respondFriendRequest(incoming.id, true), `You and ${user.displayName} are now friends.`)}><UserCheck size={16} aria-hidden="true" /> Accept request</button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(() => actions.respondFriendRequest(incoming.id, false), 'Request declined.')}><UserX size={16} aria-hidden="true" /> Decline</button>
          </>
        )}
        {!isMe && !isFriend && outgoing && (
          <>
            <Pill tone="muted"><Clock size={12} aria-hidden="true" /> Request sent</Pill>
            <button type="button" className="btn btn-ghost" disabled={busy || !caps.cancelFriendRequest} onClick={() => run(() => actions.cancelFriendRequest(outgoing.id), 'Request cancelled.')} title={caps.cancelFriendRequest ? undefined : 'Requires the cancelFriendRequest backend contract'}>Cancel request</button>
          </>
        )}
        {!isMe && !isFriend && !incoming && !outgoing && (
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => actions.sendFriendRequest(uid), `Friend request sent to ${user.displayName}.`)}><UserPlus size={16} aria-hidden="true" /> Add friend</button>
        )}
      </div>
    </Modal>
  );
}
