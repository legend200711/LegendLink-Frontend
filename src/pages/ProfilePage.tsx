import { useMemo, useState, type ReactNode } from 'react';
import { Camera, ChevronRight, Crown, Flame, ImagePlus, Pencil, Sparkles, Trash2, UserPlus, Users } from 'lucide-react';
import type { UserStatus } from '../models';
import { Avatar, EmptyState, Panel, Pill, Segmented, Spinner, statusLabel } from '../components/ui';
import { MediaPickerButton } from '../components/Media';
import { useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { useStore, userOf } from '../state/store';
import { myMoments, roleOf } from '../state/selectors';
import { navigate } from '../lib/router';
import { compactNumber, cx, errorMessage, timeAgoLong } from '../lib/util';

export function ProfilePage() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const { openUser } = useOverlays();
  const me = state.me;
  const [avatarBusy, setAvatarBusy] = useState<number | null>(null);
  const [coverBusy, setCoverBusy] = useState<number | null>(null);

  const friends = state.friendIds.map(id => userOf(state, id));
  const communities = state.communities.filter(c => roleOf(c, me.uid));
  const moments = myMoments(state);
  const flames = state.flames.filter(f => f.streakCount > 0);

  const activity = useMemo(() => {
    const items: { id: string; at: number; icon: ReactNode; text: string; route?: string }[] = [];
    state.moments.filter(m => m.ownerId === me.uid).forEach(m => items.push({ id: m.id, at: m.createdAt, icon: <Camera size={15} />, text: `Shared a ${m.mediaKind === 'image' ? 'photo' : m.mediaKind} Moment${m.caption ? ` — “${m.caption}”` : ''}`, route: '/moments/archive' }));
    state.posts.filter(p => p.authorId === me.uid).forEach(p => {
      const c = state.communities.find(x => x.id === p.communityId);
      if (c) items.push({ id: p.id, at: p.createdAt, icon: <Crown size={15} />, text: `${p.announcement ? 'Announced' : 'Posted'} in ${c.title}`, route: `/communities/${c.id}/${p.channelId}` });
    });
    state.communities.forEach(c => {
      const m = c.members.find(x => x.uid === me.uid);
      if (m && m.role !== 'owner') items.push({ id: `join-${c.id}`, at: m.joinedAt, icon: <Users size={15} />, text: `Joined ${c.title}`, route: `/communities/${c.id}` });
      if (m && m.role === 'owner') items.push({ id: `own-${c.id}`, at: c.createdAt, icon: <Sparkles size={15} />, text: `Created ${c.title}`, route: `/communities/${c.id}` });
    });
    state.requests.filter(r => r.status === 'accepted').forEach(r => {
      const other = r.fromUid === me.uid ? r.toUid : r.fromUid;
      items.push({ id: r.id, at: r.createdAt, icon: <UserPlus size={15} />, text: `Became friends with ${userOf(state, other).displayName}`, route: '/friends' });
    });
    return items.sort((a, b) => b.at - a.at).slice(0, 8);
  }, [state, me.uid]);

  const changeAvatar = async (file: File) => {
    setAvatarBusy(0);
    try {
      await actions.setAvatar(file, { onProgress: setAvatarBusy });
      toast('Profile photo updated.');
    } catch (err) {
      toast(errorMessage(err, 'Could not update your photo.'), 'error');
    } finally {
      setAvatarBusy(null);
    }
  };

  const changeCover = async (file: File) => {
    setCoverBusy(0);
    try {
      await actions.setCover(file, { onProgress: setCoverBusy });
      toast(mode === 'live' ? 'Cover updated on this device (cover images need a backend contract).' : 'Cover image updated.');
    } catch (err) {
      toast(errorMessage(err, 'Could not update your cover.'), 'error');
    } finally {
      setCoverBusy(null);
    }
  };

  return (
    <div className="page profile-page">
      <section className="panel profile-card">
        <div className={cx('profile-cover', `tone-${me.color}`)} style={me.coverUrl ? { backgroundImage: `url("${me.coverUrl}")` } : undefined}>
          <MediaPickerButton className="btn btn-glass btn-sm cover-btn" kinds={['image']} onPick={changeCover} onError={m => toast(m, 'error')} disabled={coverBusy !== null}>
            {coverBusy !== null ? <><Spinner size={14} label="Uploading cover" /> {coverBusy}%</> : <><ImagePlus size={15} aria-hidden="true" /> Change cover</>}
          </MediaPickerButton>
        </div>
        <div className="profile-main">
          <div className="profile-avatar-wrap">
            <Avatar user={me} size="xl" showStatus className="profile-avatar" />
            <MediaPickerButton className="avatar-edit" kinds={['image']} onPick={changeAvatar} onError={m => toast(m, 'error')} label="Change profile photo" disabled={avatarBusy !== null}>
              {avatarBusy !== null ? <Spinner size={14} label="Uploading photo" /> : <Camera size={15} aria-hidden="true" />}
            </MediaPickerButton>
          </div>
          <div className="profile-identity">
            <h1>{me.displayName}</h1>
            <p className="muted">@{me.username}</p>
            <p className="profile-bio">{me.bio || <span className="muted">No bio yet. Tell people what you’re about.</span>}</p>
            <div className="profile-status">
              <span className="sr-only" id="status-label">Your status</span>
              <Segmented<UserStatus> size="sm" label="Your status" value={me.status} onChange={s => { actions.setStatus(s); toast(`Status set to ${statusLabel(s).toLowerCase()}.`, 'info'); }} options={[
                { value: 'online', label: 'Online' },
                { value: 'away', label: 'Away' },
                { value: 'busy', label: 'Busy' },
                { value: 'offline', label: 'Invisible' },
              ]} />
            </div>
          </div>
          <div className="profile-buttons">
            <button type="button" className="btn btn-primary" onClick={() => navigate('/settings/profile')}><Pencil size={15} aria-hidden="true" /> Edit profile</button>
            {me.avatarUrl && <button type="button" className="btn btn-ghost" onClick={() => { actions.removeAvatar(); toast('Profile photo removed.'); }}><Trash2 size={15} aria-hidden="true" /> Remove photo</button>}
          </div>
        </div>
        <div className="profile-stats">
          <a href="#/friends"><b>{compactNumber(friends.length)}</b><small>Friends</small></a>
          <a href="#/communities"><b>{mode === 'live' ? 'Soon' : communities.length}</b><small>Communities</small></a>
          <a href="#/moments/archive"><b>{moments.active.length}</b><small>Active Moments</small></a>
          <a href="#/flames"><b>{flames.length}</b><small>Flames</small></a>
        </div>
      </section>

      <div className="profile-grid">
        <Panel title="Friends" subtitle={`${friends.length} friends`} action={<a className="link-btn" href="#/friends">See all <ChevronRight size={14} aria-hidden="true" /></a>}>
          {friends.length ? (
            <div className="avatar-grid">
              {friends.slice(0, 12).map(u => (
                <button key={u.uid} type="button" className="avatar-tile" onClick={() => openUser(u.uid)}>
                  <Avatar user={u} size="lg" showStatus />
                  <small>{u.displayName.split(' ')[0]}</small>
                </button>
              ))}
            </div>
          ) : <EmptyState compact icon={<Users size={20} />} title="No friends yet" action={<a className="btn btn-ghost btn-sm" href="#/friends/find">Find people</a>} />}
        </Panel>

        <Panel title="Communities" subtitle={mode === 'live' ? 'Coming soon' : `${communities.length} joined`} action={mode === 'live' ? undefined : <a className="link-btn" href="#/communities">Explore <ChevronRight size={14} aria-hidden="true" /></a>}>
          {mode === 'live' ? (
            <EmptyState compact icon={<Crown size={20} />} title="Communities are coming soon" body="Becoming Legends communities will open here once their backend is ready." />
          ) : communities.length ? (
            <ul className="row-list">
              {communities.map(c => (
                <li key={c.id}>
                  <a className="list-row" href={`#/communities/${c.id}`}>
                    <span className={cx('community-icon', `tone-${c.colorScheme}`)} aria-hidden="true">{c.iconSymbol}</span>
                    <span className="list-row-text"><b>{c.title}</b><small>{compactNumber(c.memberCount)} members</small></span>
                    <Pill tone={roleOf(c, me.uid) === 'member' ? 'muted' : 'blue'}>{roleOf(c, me.uid)}</Pill>
                  </a>
                </li>
              ))}
            </ul>
          ) : <EmptyState compact icon={<Crown size={20} />} title="No communities yet" />}
        </Panel>

        <Panel title="Recent activity" className="span-2">
          {activity.length ? (
            <ul className="activity-list">
              {activity.map(a => (
                <li key={a.id}>
                  <a href={a.route ? `#${a.route}` : undefined} className="activity-row">
                    <span className="activity-icon" aria-hidden="true">{a.icon}</span>
                    <span>{a.text}</span>
                    <time>{timeAgoLong(a.at)}</time>
                  </a>
                </li>
              ))}
            </ul>
          ) : <EmptyState compact icon={<Flame size={20} />} title="No activity yet" body={mode === 'live' ? 'Share a Moment to get started.' : 'Share a Moment or post in a community to get started.'} />}
        </Panel>
      </div>
    </div>
  );
}
