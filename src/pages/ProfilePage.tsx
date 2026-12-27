import { useEffect, useMemo, useState } from 'react';
import {
  Ban, Bookmark, ChevronRight, LogOut, Settings, Camera, Check, Clock, Image as ImageIcon, ImagePlus, MessageCircle, MoreHorizontal, Pencil, Trash2, UserCheck, UserMinus, UserPlus, Users, X,
} from 'lucide-react';
import type { HomePost, UserStatus } from '../models';
import { Avatar, EmptyState, Segmented, Spinner, statusLabel, TabPanel, Tabs } from '../components/ui';
import { MediaPickerButton, MediaView } from '../components/Media';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { loadHangout, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { myMoments, storyGroups } from '../state/selectors';
import type { LiveProfile } from '../services/liveHangout';
import { navigate } from '../lib/router';
import { compactNumber, cx, errorMessage, timeAgoLong } from '../lib/util';
import { PostCard } from './HomePage';
import { useSignOut } from '../components/Navigation';
import { CommunityAvatar, ROLE_LABEL } from './communityUi';
import { CompanionShowcase, ProfileFrame } from '../features/flames/rewards/RewardsUI';
import { COMMUNITIES_ENABLED, SOCIAL_ENABLED } from '../lib/features';
import { WallTab } from '../features/wall/WallUI';

type Tab = 'posts' | 'wall' | 'media' | 'moments' | 'friends' | 'about';

/** Live profile doc (cover, presence, bio) for any user, including yourself. */
function useLiveProfile(uid: string): LiveProfile | null {
  const { mode } = useStore();
  const [profile, setProfile] = useState<LiveProfile | null>(null);
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    let unsub = () => {};
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeProfiles([uid], list => setProfile(list.find(p => p.uid === uid) ?? null)); });
    return () => { disposed = true; unsub(); };
  }, [uid, mode]);
  return profile;
}

function useUserPosts(uid: string, onlyPublic: boolean): HomePost[] | null {
  const { mode } = useStore();
  const [posts, setPosts] = useState<HomePost[] | null>(mode === 'live' && SOCIAL_ENABLED ? null : []);
  useEffect(() => {
    if (mode !== 'live' || !SOCIAL_ENABLED) return;
    let disposed = false;
    let unsub = () => {};
    setPosts(null);
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeUserPosts(uid, onlyPublic, setPosts); });
    return () => { disposed = true; unsub(); };
  }, [uid, onlyPublic, mode]);
  return posts;
}

/** `section` comes from the route: /profile/wall, /people/<uid>/wall, /profile/wall/pending. */
export function ProfilePage({ uid: routeUid, section }: { uid?: string; section?: string[] }) {
  const { state, actions } = useStore();
  const uid = routeUid || state.me.uid;
  const isMe = uid === state.me.uid;
  useEffect(() => { if (!isMe) actions.ensureProfiles([uid]).catch(() => {}); }, [uid, isMe, actions]);
  return <ProfileView key={uid} uid={uid} isMe={isMe} section={section ?? []} />;
}

function ProfileView({ uid, isMe, section }: { uid: string; isMe: boolean; section: string[] }) {
  const { state, actions, mode } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const confirm = useConfirm();
  const { openStories } = useOverlays();
  const live = useLiveProfile(uid);
  const base = isMe ? state.me : userOf(state, uid);
  const user = { ...base, coverUrl: live?.coverUrl ?? base.coverUrl, bio: live?.bio ?? base.bio };
  const isFriend = state.friendIds.includes(uid);
  const blocked = state.blockedIds.includes(uid);
  const outgoing = state.requests.find(r => r.fromUid === state.me.uid && r.toUid === uid && r.status === 'pending');
  const incoming = state.requests.find(r => r.toUid === state.me.uid && r.fromUid === uid && r.status === 'pending');
  const posts = useUserPosts(uid, !isMe && !isFriend);
  const wallRoute = section[0] === 'wall';
  const [tab, setTab] = useState<Tab>(!SOCIAL_ENABLED ? 'about' : wallRoute ? 'wall' : 'posts');
  useEffect(() => { if (wallRoute && SOCIAL_ENABLED) setTab('wall'); }, [wallRoute, section[1]]);
  const [busy, setBusy] = useState('');
  const [avatarBusy, setAvatarBusy] = useState<number | null>(null);
  const [coverBusy, setCoverBusy] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const moments = useMemo(() => {
    if (!SOCIAL_ENABLED) return [];
    if (isMe) return myMoments(state).active;
    return storyGroups(state).find(g => g.ownerId === uid)?.moments ?? [];
  }, [state, uid, isMe]);
  const media = (posts ?? []).filter(p => p.mediaUrl && p.mediaKind);
  const friends = isMe ? state.friendIds.map(id => userOf(state, id)) : [];
  const communities = isMe ? hang.communities.filter(c => hang.myRoles[c.id]) : [];

  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok); } catch (err) { toast(errorMessage(err, 'Something went wrong.'), 'error'); } finally { setBusy(''); setMenuOpen(false); }
  };

  const message = () => run('msg', async () => { const id = await actions.startDirect(uid); navigate(`/messages/${id}`); });
  const removeFriend = async () => {
    const ok = await confirm({ title: `Remove ${user.displayName}?`, body: SOCIAL_ENABLED ? 'You’ll stop seeing each other’s friends-only posts and Moments.' : 'Your conversation history stays.', confirmLabel: 'Remove friend', tone: 'danger' });
    if (ok) run('remove', () => actions.removeFriend(uid), 'Friend removed.');
  };
  const block = async () => {
    const ok = await confirm({ title: `Block ${user.displayName}?`, body: 'They’ll be hidden from your suggestions and notifications. You can unblock them in Settings → Blocked users.', confirmLabel: 'Block', tone: 'danger' });
    if (ok) run('block', async () => { const h = await loadHangout(); await h.blockUser(uid); }, 'Blocked.');
  };
  const unblock = () => run('block', async () => (await loadHangout()).unblockUser(uid), 'Unblocked.');

  const changeAvatar = (file: File) => {
    setAvatarBusy(0);
    actions.setAvatar(file, { onProgress: setAvatarBusy }).then(() => toast('Profile photo updated.'))
      .catch(err => toast(errorMessage(err, 'Could not update your photo.'), 'error')).finally(() => setAvatarBusy(null));
  };
  const changeCover = (file: File) => {
    setCoverBusy(0);
    actions.setCover(file, { onProgress: setCoverBusy }).then(() => toast('Cover updated.'))
      .catch(err => toast(errorMessage(err, 'Could not update your cover.'), 'error')).finally(() => setCoverBusy(null));
  };

  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: 'posts', label: 'Posts', count: posts?.length },
    { value: 'wall', label: 'Wall' },
    { value: 'media', label: 'Media', count: media.length },
    { value: 'moments', label: 'Moments', count: moments.length },
    ...(isMe ? [{ value: 'friends' as Tab, label: 'Friends', count: friends.length }] : []),
    { value: 'about', label: 'About' },
  ];

  return (
    <div className="page profile-page">
      <section className="profile-hero glass">
        <div className={cx('profile-cover', `tone-${user.color}`)} style={user.coverUrl ? { backgroundImage: `url("${user.coverUrl}")` } : undefined}>
          {isMe && (
            <MediaPickerButton className="btn btn-glass btn-sm cover-btn" kinds={['image']} onPick={changeCover} onError={m => toast(m, 'error')} disabled={coverBusy !== null}>
              {coverBusy !== null ? <><Spinner size={14} label="Uploading cover" /> {coverBusy}%</> : <><ImagePlus size={15} aria-hidden="true" /> Change cover</>}
            </MediaPickerButton>
          )}
        </div>
        <div className="profile-main">
          <div className="profile-avatar-wrap">
            <button type="button" className={cx('ring-btn', moments.length > 0 && 'has-ring')} disabled={!moments.length}
              aria-label={moments.length ? `View ${user.displayName}’s Moments` : undefined}
              onClick={() => openStories([{ ownerId: uid, moments: [...moments].sort((a, b) => a.createdAt - b.createdAt) }], 0)}>
              <ProfileFrame uid={uid}><Avatar user={user} size="xl" showStatus className="profile-avatar" /></ProfileFrame>
            </button>
            {isMe && (
              <MediaPickerButton className="avatar-edit" kinds={['image']} onPick={changeAvatar} onError={m => toast(m, 'error')} label="Change profile photo" disabled={avatarBusy !== null}>
                {avatarBusy !== null ? <Spinner size={14} label="Uploading photo" /> : <Camera size={15} aria-hidden="true" />}
              </MediaPickerButton>
            )}
          </div>
          <div className="profile-identity">
            <h1>{user.displayName}</h1>
            <p className="profile-handle">@{user.username} · <span className={cx('status-text', `st-${user.status}`)}>{statusLabel(user.status, user.lastSeenAt)}</span></p>
            {user.bio ? <p className="profile-bio">{user.bio}</p> : isMe && <p className="profile-bio muted">No bio yet. Tell people what you’re about.</p>}
          </div>
          <div className="profile-buttons">
            {isMe ? (
              <>
                <a className="btn btn-primary" href="#/settings/profile"><Pencil size={15} aria-hidden="true" /> Edit profile</a>
              </>
            ) : blocked ? (
              <button type="button" className="btn btn-ghost" disabled={busy === 'block'} onClick={unblock}><Ban size={15} aria-hidden="true" /> Unblock</button>
            ) : (
              <>
                <button type="button" className="btn btn-primary" onClick={message} disabled={busy === 'msg'}>{busy === 'msg' ? <Spinner size={14} label="Opening" /> : <MessageCircle size={15} aria-hidden="true" />} Message</button>
                {isFriend ? (
                  <span className="btn btn-ghost static"><UserCheck size={15} aria-hidden="true" /> Friends</span>
                ) : incoming ? (
                  <>
                    <button type="button" className="btn btn-primary" disabled={busy === 'req'} onClick={() => run('req', () => actions.respondFriendRequest(incoming.id, true), 'You’re now friends!')}><Check size={15} aria-hidden="true" /> Accept</button>
                    <button type="button" className="btn btn-ghost" disabled={busy === 'req'} onClick={() => run('req', () => actions.respondFriendRequest(incoming.id, false), 'Request declined.')}><X size={15} aria-hidden="true" /> Decline</button>
                  </>
                ) : outgoing ? (
                  <button type="button" className="btn btn-ghost" disabled={busy === 'req'} onClick={() => run('req', () => actions.cancelFriendRequest(outgoing.id), 'Request withdrawn.')}><Clock size={15} aria-hidden="true" /> Requested · Cancel</button>
                ) : (
                  <button type="button" className="btn btn-ghost" disabled={busy === 'req'} onClick={() => run('req', () => actions.sendFriendRequest(uid), 'Friend request sent.')}><UserPlus size={15} aria-hidden="true" /> Add friend</button>
                )}
                {mode === 'live' && (
                  <div className="menu-wrap">
                    <button type="button" className="icon-btn" aria-haspopup="menu" aria-expanded={menuOpen} aria-label="More actions" onClick={() => setMenuOpen(o => !o)}><MoreHorizontal size={18} /></button>
                    {menuOpen && (
                      <div className="menu" role="menu">
                        {isFriend && <button type="button" role="menuitem" onClick={removeFriend}><UserMinus size={15} aria-hidden="true" /> Remove friend</button>}
                        <button type="button" role="menuitem" className="danger-text" onClick={block}><Ban size={15} aria-hidden="true" /> Block</button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
        {SOCIAL_ENABLED && <div className="profile-stats">
          <span><b>{posts ? compactNumber(posts.length) : '–'}</b><small>Posts</small></span>
          <span><b>{moments.length}</b><small>Active Moments</small></span>
          {isMe && <span><b>{compactNumber(friends.length)}</b><small>Friends</small></span>}
          {isMe && COMMUNITIES_ENABLED && <span><b>{communities.length}</b><small>Communities</small></span>}
        </div>}
      </section>

      {SOCIAL_ENABLED && !blocked && <CompanionShowcase uid={uid} isMe={isMe} />}

      {isMe && (
        <div className="status-row glass">
          <span className="muted">Your status</span>
          <Segmented<UserStatus> size="sm" label="Your status" value={state.me.status} onChange={s => { actions.setStatus(s); toast(`Status set to ${statusLabel(s).toLowerCase()}.`, 'info'); }} options={[
            { value: 'online', label: 'Online' },
            { value: 'away', label: 'Away' },
            { value: 'busy', label: 'Busy' },
            { value: 'offline', label: 'Invisible' },
          ]} />
        </div>
      )}
      {isMe && <PhoneProfileMenu />}

      {blocked ? (
        <EmptyState icon={<Ban size={26} />} title="You blocked this person" body="Unblock them to message each other again." />
      ) : (
        <>
          {SOCIAL_ENABLED && <Tabs idBase="profile" label="Profile sections" value={tab} onChange={setTab} tabs={tabs} />}
          <TabPanel idBase="profile" value={tab} className="tab-body">
            {tab === 'posts' && (!hang.available
              ? <EmptyState icon={<ImageIcon size={26} />} title="Posts need the live connection" />
              : posts === null ? <div className="center-pad"><Spinner label="Loading posts" /></div>
              : posts.length ? <div className="feed">{posts.map(p => <PostCard key={p.id} post={p} />)}</div>
              : <EmptyState icon={<ImageIcon size={26} />} title="No posts yet" body={isMe ? 'Share something from Home.' : isFriend ? undefined : 'Only public posts are visible until you’re friends.'} />)}
            {tab === 'wall' && <WallTab ownerId={uid} isMe={isMe} isFriend={isFriend} focusPending={section[1] === 'pending'} />}
            {tab === 'media' && (media.length ? (
              <div className="media-grid">
                {media.map(p => <MediaView key={p.id} url={p.mediaUrl!} kind={p.mediaKind!} className="media-tile" compact />)}
              </div>
            ) : <EmptyState icon={<ImageIcon size={26} />} title="No photos or videos yet" />)}
            {tab === 'moments' && (moments.length ? (
              <div className="moment-tiles">
                {[...moments].sort((a, b) => a.createdAt - b.createdAt).map((m, i, list) => (
                  <button key={m.id} type="button" className="moment-tile" onClick={() => openStories([{ ownerId: uid, moments: list }], 0, i)}>
                    {m.mediaKind === 'video' ? <video src={m.mediaUrl} muted playsInline preload="metadata" /> : <img src={m.mediaUrl} alt={m.caption || 'Moment'} loading="lazy" />}
                    <small>{timeAgoLong(m.createdAt)}</small>
                  </button>
                ))}
              </div>
            ) : <EmptyState icon={<Camera size={26} />} title="No active Moments" body="Moments disappear after 24 hours." />)}
            {tab === 'friends' && isMe && (friends.length ? (
              <div className="people-grid">
                {friends.map(f => (
                  <a key={f.uid} className="person-card glass" href={`#/people/${f.uid}`}>
                    <Avatar user={f} framed size="lg" showStatus />
                    <b>{f.displayName}</b>
                    <small>@{f.username}</small>
                  </a>
                ))}
              </div>
            ) : <EmptyState icon={<Users size={26} />} title="No friends yet" />)}
            {tab === 'about' && (
              <div className="glass about-card">
                <dl className="kv">
                  <div><dt>Username</dt><dd>@{user.username}</dd></div>
                  <div><dt>Status</dt><dd>{statusLabel(user.status, user.lastSeenAt)}</dd></div>
                  {user.createdAt ? <div><dt>Joined</dt><dd>{new Date(user.createdAt).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</dd></div> : null}
                  {!isMe && <div><dt>Friendship</dt><dd>{isFriend ? 'Friends' : outgoing ? 'Request sent' : incoming ? 'Wants to be friends' : 'Not friends yet'}</dd></div>}
                </dl>
                {isMe && COMMUNITIES_ENABLED && communities.length > 0 && (
                  <>
                    <h3 className="section-title">Communities</h3>
                    <ul className="list-card">
                      {communities.map(c => (
                        <li key={c.id}><a className="list-row" href={`#/communities/${c.id}`}>
                          <CommunityAvatar community={c} size="sm" />
                          <span className="list-text"><b>{c.title}</b><small>{ROLE_LABEL[hang.myRoles[c.id]]}</small></span>
                        </a></li>
                      ))}
                    </ul>
                  </>
                )}
                {isMe && state.me.avatarUrl && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => { actions.removeAvatar(); toast('Profile photo removed.'); }}><Trash2 size={14} aria-hidden="true" /> Remove profile photo</button>
                )}
              </div>
            )}
          </TabPanel>
        </>
      )}
    </div>
  );
}

/** Phones only: Saved, Settings and Log out live on your profile (desktop has them in the sidebar). */
function PhoneProfileMenu() {
  const { signOut, busy } = useSignOut();
  return (
    <nav className="phone-menu glass" aria-label="Your account">
      {SOCIAL_ENABLED && <a href="#/saved" className="phone-menu-row"><Bookmark size={18} aria-hidden="true" /><span>Saved</span><ChevronRight size={16} aria-hidden="true" /></a>}
      <a href="#/settings" className="phone-menu-row"><Settings size={18} aria-hidden="true" /><span>Settings</span><ChevronRight size={16} aria-hidden="true" /></a>
      <button type="button" className="phone-menu-row danger-text" onClick={signOut} disabled={busy}>{busy ? <Spinner size={16} label="Logging out" /> : <LogOut size={18} aria-hidden="true" />}<span>Log out</span></button>
    </nav>
  );
}
