import { useMemo, useState, type ReactNode } from 'react';
import { Bell, Camera, ChevronRight, Crown, Download, Flame, ImagePlus, Info, KeyRound, Lock, LogOut, Monitor, Palette, Pencil, Settings, Shield, Smartphone, Sparkles, Trash2, UserPlus, Users, Wifi, WifiOff, CircleCheck, UserRound } from 'lucide-react';
import type { MomentAudience } from '../types';
import type { AccentName, ThemeName, UserSettings, UserStatus } from '../models';
import { Avatar, DemoBadge, EmptyState, Panel, Pill, Segmented, Spinner, statusLabel, Toggle } from '../components/ui';
import { MediaPickerButton } from '../components/Media';
import { PeoplePicker } from '../components/PeoplePicker';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { useStore, userOf } from '../state/store';
import { myMoments, roleOf } from '../state/selectors';
import { appMode, loadBackend } from '../services/adapter';
import { platformHint, useInstallPrompt, useOnline } from '../lib/pwa';
import { navigate } from '../lib/router';
import { compactNumber, cx, errorMessage, timeAgoLong } from '../lib/util';

type SettingsSection = 'profile' | 'privacy' | 'moments' | 'notifications' | 'appearance' | 'account' | 'install' | 'about';

const SETTINGS_SECTIONS: { id: SettingsSection; label: string; icon: typeof Bell; hint: string }[] = [
  { id: 'profile',       label: 'Edit profile',       icon: UserRound, hint: 'Name, bio and photos' },
  { id: 'privacy',       label: 'Privacy & safety',   icon: Shield,    hint: 'Who can reach you' },
  { id: 'moments',       label: 'Moment defaults',    icon: Camera,    hint: 'Default audience' },
  { id: 'notifications', label: 'Notifications',      icon: Bell,      hint: 'What you hear about' },
  { id: 'appearance',    label: 'Theme',               icon: Palette,   hint: 'Look and feel' },
  { id: 'account',       label: 'Account',             icon: KeyRound,  hint: 'Password and sign out' },
  { id: 'install',       label: 'Install app',         icon: Download,  hint: 'Add to home screen' },
  { id: 'about',         label: 'About',               icon: Info,      hint: 'Version and connection' },
];

export function ProfilePage({ section: routeSection }: { section?: string }) {
  const { state, actions, mode } = useStore();
  // If a known settings section is requested, render that section with a back nav
  const settingsSection = SETTINGS_SECTIONS.find(s => s.id === routeSection);
  if (settingsSection) {
    return <SettingsSectionPage section={settingsSection.id} label={settingsSection.label} />;
  }
  return <ProfileOverview />;
}

function SettingsSectionPage({ section, label }: { section: SettingsSection; label: string }) {
  return (
    <div className="page">
      <div className="settings-back">
        <a href="#/profile" className="btn btn-ghost btn-sm"><ChevronRight size={15} aria-hidden="true" style={{ transform: 'rotate(180deg)' }} /> Back to Profile</a>
        <h1 className="settings-back-title">{label}</h1>
      </div>
      <div className="settings-content">
        {section === 'profile'       && <ProfileSection />}
        {section === 'privacy'       && <PrivacySection />}
        {section === 'moments'       && <MomentsSection />}
        {section === 'notifications' && <NotificationsSection />}
        {section === 'appearance'    && <AppearanceSection />}
        {section === 'account'       && <AccountSection />}
        {section === 'install'       && <InstallSection />}
        {section === 'about'         && <AboutSection />}
      </div>
    </div>
  );
}

function ProfileOverview() {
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
            <button type="button" className="btn btn-primary" onClick={() => navigate('/profile/profile')}><Pencil size={15} aria-hidden="true" /> Edit profile</button>
            {me.avatarUrl && <button type="button" className="btn btn-ghost" onClick={() => { actions.removeAvatar(); toast('Profile photo removed.'); }}><Trash2 size={15} aria-hidden="true" /> Remove photo</button>}
          </div>
        </div>
        <div className="profile-stats">
          <a href="#/friends"><b>{compactNumber(friends.length)}</b><small>Friends</small></a>
          <a href="#/communities"><b>{mode === 'live' ? 'Soon' : communities.length}</b><small>Communities</small></a>
          <a href="#/moments/archive"><b>{moments.active.length}</b><small>Active Moments</small></a>
          <a href="#/friends/flames"><b>{flames.length}</b><small>Flames</small></a>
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

        {/* Settings section — inline in Profile */}
        <Panel title={<><Settings size={16} aria-hidden="true" /> Settings</>} subtitle="Customize your Legends Hangout experience" className="span-2">
          <nav className="settings-nav" aria-label="Settings sections">
            {SETTINGS_SECTIONS.map(s => (
              <a key={s.id} href={`#/profile/${s.id}`} className="settings-link" aria-label={`${s.label} — ${s.hint}`}>
                <s.icon size={17} aria-hidden="true" />
                <span><b>{s.label}</b><small>{s.hint}</small></span>
                <ChevronRight size={15} aria-hidden="true" className="settings-chev" />
              </a>
            ))}
          </nav>
        </Panel>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Settings sections — rendered when navigating to /profile/<section>
   ═══════════════════════════════════════════════════════════════════════════ */

function useSettingsUpdate() {
  const { actions } = useStore();
  return <K extends keyof UserSettings>(key: K, patch: Partial<UserSettings[K]>) =>
    actions.updateSettings(s => ({ ...s, [key]: { ...s[key], ...patch } }));
}

function DeviceNote({ children }: { children?: ReactNode }) {
  return <p className="settings-note"><Smartphone size={13} aria-hidden="true" /> {children ?? 'Saved on this device. Server-side enforcement needs a backend contract.'}</p>;
}

// ─── Profile Section ──────────────────────────────────────────────────────────

function ProfileSection() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const me = state.me;
  const [displayName, setDisplayName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const dirty = displayName !== me.displayName || bio !== (me.bio ?? '');

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await actions.updateProfile({ displayName, bio });
      toast('Profile saved.');
    } catch (err) {
      toast(errorMessage(err, 'Could not save your profile.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const avatar = async (file: File) => {
    setPhoto(0);
    try { await actions.setAvatar(file, { onProgress: setPhoto }); toast('Profile photo updated.'); }
    catch (err) { toast(errorMessage(err, 'Could not update your photo.'), 'error'); }
    finally { setPhoto(null); }
  };

  return (
    <Panel title="Edit profile" subtitle={mode === 'live' ? 'Name, bio and photo save to your Legends Hangout account.' : 'Demo profile — saved in this browser.'}>
      <form className="stack" onSubmit={save}>
        <div className="avatar-editor">
          <Avatar user={me} size="xl" />
          <div className="btn-row">
            <MediaPickerButton className="btn btn-ghost btn-sm" kinds={['image']} onPick={avatar} onError={m => toast(m, 'error')} disabled={photo !== null}>
              {photo !== null ? <><Spinner size={14} label="Uploading" /> {photo}%</> : <><Camera size={15} aria-hidden="true" /> Change photo</>}
            </MediaPickerButton>
          </div>
        </div>
        <label className="field"><span>Display name</span><input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={40} required minLength={2} /></label>
        <label className="field">
          <span>Username</span>
          <input value={`@${me.username}`} readOnly />
          <small className="muted">Usernames are permanent once created.</small>
        </label>
        <label className="field">
          <span>Bio <small>({160 - bio.length} left)</small></span>
          <textarea value={bio} onChange={e => setBio(e.target.value.slice(0, 160))} rows={3} placeholder="Tell people what you're about" />
        </label>
        <div className="btn-row end">
          <button type="button" className="btn btn-ghost" disabled={!dirty || saving} onClick={() => { setDisplayName(me.displayName); setBio(me.bio ?? ''); }}>Discard</button>
          <button type="submit" className="btn btn-primary" disabled={!dirty || saving}>{saving && <Spinner size={15} label="Saving" />} Save profile</button>
        </div>
      </form>
    </Panel>
  );
}

// ─── Privacy Section ──────────────────────────────────────────────────────────

function PrivacySection() {
  const { state } = useStore();
  const update = useSettingsUpdate();
  const p = state.settings.privacy;
  return (
    <Panel title="Privacy & safety" subtitle="Control who can reach you and what they see.">
      <div className="stack">
        <div className="field"><span>Who can message you</span>
          <Segmented label="Who can message you" value={p.messagesFrom} onChange={v => update('privacy', { messagesFrom: v })} options={[{ value: 'everyone', label: 'Everyone' }, { value: 'friends', label: 'Friends only' }]} />
        </div>
        <label className="field"><span>Who can send you friend requests</span>
          <select value={p.friendRequestsFrom} onChange={e => update('privacy', { friendRequestsFrom: e.target.value as typeof p.friendRequestsFrom })}>
            <option value="everyone">Everyone</option>
            <option value="friends_of_friends">Friends of friends</option>
            <option value="nobody">Nobody</option>
          </select>
        </label>
        <div className="field"><span>Who can see your profile</span>
          <Segmented label="Profile visibility" value={p.profileVisibility} onChange={v => update('privacy', { profileVisibility: v })} options={[{ value: 'everyone', label: 'Everyone' }, { value: 'friends', label: 'Friends only' }]} />
        </div>
        <div className="toggle-group">
          <Toggle checked={p.showOnlineStatus} onChange={v => update('privacy', { showOnlineStatus: v })} label="Show when I'm online" description="Friends see your online status and last active time." />
          <Toggle checked={p.readReceipts} onChange={v => update('privacy', { readReceipts: v })} label="Read receipts" description="Let people know when you've read their messages." />
          <Toggle checked={p.typingIndicators} onChange={v => update('privacy', { typingIndicators: v })} label="Typing indicators" description="Show others when you're typing." />
        </div>
        <DeviceNote />
      </div>
    </Panel>
  );
}

// ─── Moments Section ──────────────────────────────────────────────────────────

function MomentsSection() {
  const { state } = useStore();
  const update = useSettingsUpdate();
  const m = state.settings.moments;
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);
  return (
    <Panel title="Moment defaults" subtitle="Pre-selected every time you share a Nexus Moment.">
      <div className="stack">
        <div className="field"><span>Default audience</span>
          <Segmented<MomentAudience> label="Default audience" value={m.defaultAudience} onChange={v => update('moments', { defaultAudience: v })} options={[
            { value: 'friends', label: 'Friends', icon: <Users size={14} aria-hidden="true" /> },
            { value: 'selected', label: 'Custom', icon: <Lock size={14} aria-hidden="true" /> },
            { value: 'private', label: 'Only me', icon: <Lock size={14} aria-hidden="true" /> },
          ]} />
        </div>
        {m.defaultAudience === 'selected' && (
          <div className="field"><span>Default custom audience · {m.defaultSelected.length} selected</span>
            <PeoplePicker multiple label="Default custom audience" people={friends} selected={m.defaultSelected} onChange={ids => update('moments', { defaultSelected: ids })} maxHeight={260} />
          </div>
        )}
        <div className="toggle-group">
          <Toggle checked={m.allowReplies} onChange={v => update('moments', { allowReplies: v })} label="Allow private replies" description="Viewers can reply to your Moments in a private message." />
          <Toggle checked={m.allowReactions} onChange={v => update('moments', { allowReactions: v })} label="Allow reactions" description="Viewers can react with emoji." />
        </div>
        <DeviceNote />
      </div>
    </Panel>
  );
}

// ─── Notifications Section ────────────────────────────────────────────────────

function NotificationsSection() {
  const { state, mode } = useStore();
  const update = useSettingsUpdate();
  const n = state.settings.notifications;
  return (
    <Panel title="Notifications" subtitle="Choose what Legends Hangout tells you about.">
      <div className="toggle-group">
        <Toggle checked={n.messages} onChange={v => update('notifications', { messages: v })} label="New messages" description="Direct and group messages." />
        <Toggle checked={n.friendRequests} onChange={v => update('notifications', { friendRequests: v })} label="Friend requests" description="New requests and accepted requests." />
        <Toggle checked={n.reactions} onChange={v => update('notifications', { reactions: v })} label="Reactions" description="Reactions to your messages and Moments." />
        <Toggle checked={n.communityInvites} onChange={v => update('notifications', { communityInvites: v })} label="Community invitations" description={mode === 'live' ? 'Coming soon with Becoming Legends communities.' : 'Invites and join approvals.'} disabled={mode === 'live'} />
        <Toggle checked={n.moments} onChange={v => update('notifications', { moments: v })} label="Moment interactions" description="Views and replies to your Moments." />
        <Toggle checked={n.flameWarnings} onChange={v => update('notifications', { flameWarnings: v })} label="Flame warnings" description="When a Legend Flame is about to go out." />
      </div>
      <DeviceNote>In-app notifications only. Push notifications need Firebase Cloud Messaging.</DeviceNote>
    </Panel>
  );
}

// ─── Appearance Section ───────────────────────────────────────────────────────

const THEMES: { id: ThemeName; label: string; hint: string }[] = [
  { id: 'midnight', label: 'Midnight', hint: 'Deep navy black with blue atmosphere' },
  { id: 'abyss',    label: 'Abyss',    hint: 'True black — saves battery on OLED' },
  { id: 'nebula',   label: 'Nebula',   hint: 'Softer blue-violet night' },
];

function AppearanceSection() {
  const { state } = useStore();
  const update = useSettingsUpdate();
  const a = state.settings.appearance;
  return (
    <Panel title="Theme" subtitle="Applies instantly on this device.">
      <div className="stack">
        <div className="theme-grid" role="radiogroup" aria-label="Theme">
          {THEMES.map(t => (
            <button key={t.id} type="button" role="radio" aria-checked={a.theme === t.id} className={cx('theme-card', `theme-preview-${t.id}`, a.theme === t.id && 'active')} onClick={() => update('appearance', { theme: t.id })}>
              <span className="theme-swatch" aria-hidden="true"><i /><i /><i /></span>
              <b>{t.label}</b>
              <small>{t.hint}</small>
              {a.theme === t.id && <CircleCheck size={16} className="theme-check" aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="field"><span>Accent</span>
          <Segmented<AccentName> label="Accent color" value={a.accent} onChange={v => update('appearance', { accent: v })} options={[
            { value: 'electric', label: 'Electric blue', icon: <span className="accent-dot blue" aria-hidden="true" /> },
            { value: 'neon',     label: 'Neon green',    icon: <span className="accent-dot green" aria-hidden="true" /> },
          ]} />
        </div>
        <div className="toggle-group">
          <Toggle checked={a.reduceMotion} onChange={v => update('appearance', { reduceMotion: v })} label="Reduce motion" description="Minimise transitions and animated effects." />
          <Toggle checked={a.largeText} onChange={v => update('appearance', { largeText: v })} label="Larger text" description="Increase the base text size." />
        </div>
      </div>
    </Panel>
  );
}

// ─── Account Section ──────────────────────────────────────────────────────────

function AccountSection() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const adapter = await loadBackend();
      await adapter.resetPassword(email);
      toast(mode === 'demo' ? 'Demo mode: no email sent.' : 'Password reset email sent.');
      setEmail('');
    } catch (err) {
      toast(errorMessage(err, 'Could not send the reset email.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const signOut = async () => {
    const ok = await confirm({ title: 'Sign out of Legends Hangout?', body: mode === 'demo' ? 'Your demo session ends. Demo messages and uploads reset next time.' : "You'll need your email and password to sign back in.", confirmLabel: 'Sign out', tone: 'danger' });
    if (!ok) return;
    try { await actions.signOut(); } catch (err) { toast(errorMessage(err, 'Sign out failed.'), 'error'); }
  };

  return (
    <div className="stack">
      <Panel title="Account">
        <dl className="kv">
          <div><dt>Display name</dt><dd>{state.me.displayName}</dd></div>
          <div><dt>Username</dt><dd>@{state.me.username}</dd></div>
          <div><dt>Member since</dt><dd>{state.me.createdAt ? new Date(state.me.createdAt).toLocaleDateString() : '—'}</dd></div>
          <div><dt>Connection</dt><dd>{mode === 'live' ? <Pill tone="green">Live backend</Pill> : <DemoBadge label="Demo mode" />}</dd></div>
        </dl>
      </Panel>
      <Panel title="Change password" subtitle="We'll email you a secure link to set a new password.">
        <form className="inline-form" onSubmit={reset}>
          <label className="field grow"><span>Account email</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@email.com" autoComplete="email" /></label>
          <button type="submit" className="btn btn-ghost" disabled={sending}>{sending && <Spinner size={14} label="Sending" />} Send reset link</button>
        </form>
      </Panel>
      <Panel title="Sign out" className="danger-panel">
        <p className="muted">End this session on this device.</p>
        <button type="button" className="btn btn-danger" onClick={signOut}><LogOut size={16} aria-hidden="true" /> Sign out</button>
      </Panel>
    </div>
  );
}

// ─── Install Section ──────────────────────────────────────────────────────────

function InstallSection() {
  const toast = useToast();
  const { canInstall, installed, promptInstall } = useInstallPrompt();
  const online = useOnline();
  const platform = platformHint();
  const install = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') toast('Legends Hangout is being installed.');
    else if (outcome === 'dismissed') toast('Install cancelled.', 'info');
  };
  return (
    <div className="stack">
      <Panel title="Install Legends Hangout" subtitle="Add Legends Hangout to your home screen for a full-screen app-like experience.">
        {installed ? (
          <p className="good-text"><CircleCheck size={16} aria-hidden="true" /> Legends Hangout is installed on this device.</p>
        ) : canInstall ? (
          <button type="button" className="btn btn-primary" onClick={install}><Download size={16} aria-hidden="true" /> Install app</button>
        ) : (
          <p className="muted">Your browser hasn't offered one-tap install yet. Use the steps below.</p>
        )}
        <div className="install-steps">
          <div className={cx('install-card', platform === 'android' && 'highlight')}>
            <Smartphone size={18} aria-hidden="true" /><b>Android (Chrome)</b>
            <ol><li>Tap the <b>⋮</b> menu.</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li></ol>
          </div>
          <div className={cx('install-card', platform === 'ios' && 'highlight')}>
            <Smartphone size={18} aria-hidden="true" /><b>iPhone &amp; iPad (Safari)</b>
            <ol><li>Tap the <b>Share</b> button.</li><li>Choose <b>Add to Home Screen</b>.</li></ol>
          </div>
          <div className={cx('install-card', platform === 'desktop' && 'highlight')}>
            <Monitor size={18} aria-hidden="true" /><b>Desktop (Chrome / Edge)</b>
            <ol><li>Click the install icon in the address bar.</li><li>Or open browser menu → <b>Install Legends Hangout</b>.</li></ol>
          </div>
        </div>
      </Panel>
      <Panel title="Offline" subtitle="How Legends Hangout behaves without a connection">
        <p className="settings-status">{online ? <><Wifi size={16} aria-hidden="true" /> You're online.</> : <><WifiOff size={16} aria-hidden="true" /> You're offline.</>}</p>
        <ul className="rules">
          <li>The app shell is cached so Legends Hangout opens without a connection.</li>
          <li>Private messages, uploaded media and account data are <b>never</b> stored in the offline cache.</li>
          <li>Sending messages and uploading media need a connection.</li>
        </ul>
      </Panel>
    </div>
  );
}

// ─── About Section ────────────────────────────────────────────────────────────

function AboutSection() {
  const { mode } = useStore();
  const rows: { feature: string; live: boolean }[] = [
    { feature: 'Sign in, registration, password reset', live: true },
    { feature: 'Profile name, bio and photo', live: true },
    { feature: 'Friends and friend requests', live: true },
    { feature: 'Direct messages, replies, reactions, typing, read receipts', live: true },
    { feature: 'Photo, video and audio uploads in direct messages', live: true },
    { feature: 'Group conversations, edit and delete messages', live: false },
    { feature: 'Nexus Moments (friends or only me)', live: true },
    { feature: 'Legend Flames', live: true },
    { feature: 'Becoming Legends communities', live: false },
    { feature: 'Notifications', live: false },
    { feature: 'Privacy and notification preferences (server-side)', live: false },
  ];
  return (
    <Panel title="About Legends Hangout" subtitle="Where Legends Connect.">
      <dl className="kv">
        <div><dt>Version</dt><dd>2.0.0 (frontend)</dd></div>
        <div><dt>Mode</dt><dd>{mode === 'live' ? 'Live — connected to Firebase' : 'Demo — simulated locally'}</dd></div>
        <div><dt>Build</dt><dd>{appMode === 'live' ? 'Firebase keys present' : 'No Firebase keys in environment'}</dd></div>
      </dl>
      <h3 className="subhead">Backend connection by feature</h3>
      <table className="status-table">
        <thead><tr><th scope="col">Feature</th><th scope="col">In live mode</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.feature}><td>{r.feature}</td><td>{r.live ? <Pill tone="green">Live</Pill> : <DemoBadge label="Local preview" hint="No backend contract yet" />}</td></tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
