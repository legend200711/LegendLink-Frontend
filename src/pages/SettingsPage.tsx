import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Bell, Camera, Download, Info, KeyRound, Lock, LogOut, Monitor, Palette, Shield, Smartphone, UserRound, Users, UserRoundCheck,
  Wifi, WifiOff, CircleCheck, ChevronRight, MessageCircle, Crown, Ban, ExternalLink,
} from 'lucide-react';
import type { MomentAudience } from '../types';
import type { AccentName, ThemeName, UserSettings } from '../models';
import { Avatar, DemoBadge, EmptyState, PageHeader, Panel, Pill, Segmented, Spinner, Toggle } from '../components/ui';
import { MediaPickerButton } from '../components/Media';
import { PeoplePicker } from '../components/PeoplePicker';
import { useConfirm, useToast } from '../components/feedback';
import { loadHangout, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { ROLE_LABEL, CommunityAvatar } from './communityUi';
import { appMode } from '../services/adapter';
import { loadBackend } from '../services/adapter';
import { platformHint, useInstallPrompt, useOnline } from '../lib/pwa';
import { navigate } from '../lib/router';
import { cx, errorMessage } from '../lib/util';

type Section = 'profile' | 'account' | 'privacy' | 'messaging' | 'notifications' | 'moments' | 'communities' | 'appearance' | 'security' | 'blocked' | 'install' | 'about';

const SECTIONS: { id: Section; label: string; icon: typeof Bell; hint: string }[] = [
  { id: 'profile', label: 'Profile', icon: UserRound, hint: 'Name, bio and photos' },
  { id: 'account', label: 'Account', icon: KeyRound, hint: 'Details and sign out' },
  { id: 'privacy', label: 'Privacy', icon: Shield, hint: 'Who can reach you' },
  { id: 'messaging', label: 'Messaging', icon: MessageCircle, hint: 'Receipts and typing' },
  { id: 'notifications', label: 'Notifications', icon: Bell, hint: 'What you hear about' },
  { id: 'moments', label: 'Moments', icon: Camera, hint: 'Default audience' },
  { id: 'communities', label: 'Communities', icon: Crown, hint: 'Your spaces and invites' },
  { id: 'appearance', label: 'Appearance', icon: Palette, hint: 'Theme and text' },
  { id: 'security', label: 'Security', icon: Lock, hint: 'Password reset' },
  { id: 'blocked', label: 'Blocked users', icon: Ban, hint: 'People you blocked' },
  { id: 'install', label: 'Install app', icon: Download, hint: 'Add to home screen' },
  { id: 'about', label: 'About', icon: Info, hint: 'Version and connection' },
];

export function SettingsPage({ section: routeSection }: { section?: string }) {
  const section: Section = SECTIONS.some(s => s.id === routeSection) ? routeSection as Section : 'profile';
  const current = SECTIONS.find(s => s.id === section)!;
  return (
    <div className="page">
      <PageHeader eyebrow="SETTINGS" title="Make Legends Hangout yours" subtitle="Your profile, privacy, notifications and theme." />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map(s => (
            <a key={s.id} href={`#/settings/${s.id}`} className={cx('settings-link', s.id === section && 'active')} aria-current={s.id === section ? 'page' : undefined}>
              <s.icon size={17} aria-hidden="true" />
              <span><b>{s.label}</b><small>{s.hint}</small></span>
              <ChevronRight size={15} aria-hidden="true" className="settings-chev" />
            </a>
          ))}
        </nav>
        <div className="settings-content" aria-label={current.label}>
          {section === 'profile' && <ProfileSection />}
          {section === 'privacy' && <PrivacySection />}
          {section === 'moments' && <MomentsSection />}
          {section === 'notifications' && <NotificationsSection />}
          {section === 'appearance' && <AppearanceSection />}
          {section === 'account' && <AccountSection />}
          {section === 'messaging' && <MessagingSection />}
          {section === 'communities' && <CommunityPrefsSection />}
          {section === 'security' && <SecuritySection />}
          {section === 'blocked' && <BlockedSection />}
          {section === 'install' && <InstallSection />}
          {section === 'about' && <AboutSection />}
        </div>
      </div>
    </div>
  );
}

function useSettingsUpdate() {
  const { actions } = useStore();
  return <K extends keyof UserSettings>(key: K, patch: Partial<UserSettings[K]>) =>
    actions.updateSettings(s => ({ ...s, [key]: { ...s[key], ...patch } }));
}

function DeviceNote({ children }: { children?: ReactNode }) {
  return <p className="settings-note"><Smartphone size={13} aria-hidden="true" /> {children ?? 'Saved on this device. Server-side enforcement needs a backend contract that isn’t available yet.'}</p>;
}

// ─── Profile ──────────────────────────────────────────────────────────────────

function ProfileSection() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const me = state.me;
  const [displayName, setDisplayName] = useState(me.displayName);
  const [bio, setBio] = useState(me.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);
  const dirty = displayName !== me.displayName || bio !== (me.bio ?? '');

  const save = async (e: FormEvent) => {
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
            <a className="btn btn-ghost btn-sm" href="#/profile">Cover image on profile</a>
          </div>
        </div>
        <label className="field"><span>Display name</span><input value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={40} required minLength={2} /></label>
        <label className="field">
          <span>Username</span>
          <input value={`@${me.username}`} readOnly aria-describedby="username-note" />
          <small id="username-note" className="muted">Usernames are permanent once created.</small>
        </label>
        <label className="field">
          <span>Bio <small>({160 - bio.length} left)</small></span>
          <textarea value={bio} onChange={e => setBio(e.target.value.slice(0, 160))} rows={3} placeholder="Tell people what you’re about" />
        </label>
        <div className="btn-row end">
          <button type="button" className="btn btn-ghost" disabled={!dirty || saving} onClick={() => { setDisplayName(me.displayName); setBio(me.bio ?? ''); }}>Discard</button>
          <button type="submit" className="btn btn-primary" disabled={!dirty || saving}>{saving && <Spinner size={15} label="Saving" />} Save profile</button>
        </div>
      </form>
    </Panel>
  );
}

// ─── Privacy ──────────────────────────────────────────────────────────────────

function PrivacySection() {
  const { state } = useStore();
  const update = useSettingsUpdate();
  const p = state.settings.privacy;
  return (
    <Panel title="Privacy & safety" subtitle="Control who can reach you and what they see.">
      <div className="stack">
        <label className="field"><span>Who can send you friend requests</span>
          <select value={p.friendRequestsFrom} onChange={e => update('privacy', { friendRequestsFrom: e.target.value as typeof p.friendRequestsFrom })}>
            <option value="everyone">Everyone</option>
            <option value="friends_of_friends">Friends of friends</option>
            <option value="nobody">Nobody</option>
          </select>
        </label>
        <div className="field"><span>Who can see your profile details</span>
          <Segmented label="Profile visibility" value={p.profileVisibility} onChange={v => update('privacy', { profileVisibility: v })} options={[{ value: 'everyone', label: 'Everyone' }, { value: 'friends', label: 'Friends only' }]} />
        </div>
        <div className="toggle-group">
          <Toggle checked={p.showOnlineStatus} onChange={v => update('privacy', { showOnlineStatus: v })} label="Show when I’m online" description="Friends see your online status and last active time." />
        </div>
        <DeviceNote />
      </div>
    </Panel>
  );
}

// ─── Moments ──────────────────────────────────────────────────────────────────

function MomentsSection() {
  const { state } = useStore();
  const update = useSettingsUpdate();
  const m = state.settings.moments;
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);
  return (
    <Panel title="Moment defaults" subtitle="Pre-selected every time you share a Moment. You can change it per Moment.">
      <div className="stack">
        <div className="field"><span>Default audience</span>
          <Segmented<MomentAudience> label="Default audience" value={m.defaultAudience} onChange={v => update('moments', { defaultAudience: v })} options={[
            { value: 'friends', label: 'Friends', icon: <Users size={14} aria-hidden="true" /> },
            { value: 'selected', label: 'Custom', icon: <UserRoundCheck size={14} aria-hidden="true" /> },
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

// ─── Notifications ────────────────────────────────────────────────────────────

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
        <Toggle checked={n.communityInvites} onChange={v => update('notifications', { communityInvites: v })} label="Communities" description="Invitations, announcements, events and join activity." />
        <Toggle checked={n.moments} onChange={v => update('notifications', { moments: v })} label="Moment interactions" description="Views and replies to your Moments." />
        {mode === 'demo' && <Toggle checked={n.flameWarnings} onChange={v => update('notifications', { flameWarnings: v })} label="Flame warnings" description="When a Legend Flame is about to go out." />}
      </div>
      <DeviceNote>In-app notifications only. Push notifications need Firebase Cloud Messaging, which isn’t set up yet.</DeviceNote>
    </Panel>
  );
}

// ─── Appearance ───────────────────────────────────────────────────────────────

const THEMES: { id: ThemeName; label: string; hint: string }[] = [
  { id: 'midnight', label: 'Midnight', hint: 'Deep navy black with blue atmosphere' },
  { id: 'abyss', label: 'Abyss', hint: 'True black — saves battery on OLED' },
  { id: 'nebula', label: 'Nebula', hint: 'Softer blue-violet night' },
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
            { value: 'neon', label: 'Ice blue', icon: <span className="accent-dot ice" aria-hidden="true" /> },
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

// ─── Account ──────────────────────────────────────────────────────────────────

function AccountSection() {
  const { state, actions, mode } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const adapter = await loadBackend();
      await adapter.resetPassword(email);
      toast(mode === 'demo' ? 'Demo mode: no email sent. In the live app a reset link goes to this address.' : 'Password reset email sent.');
      setEmail('');
    } catch (err) {
      toast(errorMessage(err, 'Could not send the reset email.'), 'error');
    } finally {
      setSending(false);
    }
  };

  const signOut = async () => {
    const ok = await confirm({ title: 'Sign out of Legends Hangout?', body: mode === 'demo' ? 'Your demo session ends. Demo messages and uploads reset next time.' : 'You’ll need your email and password to sign back in.', confirmLabel: 'Sign out', tone: 'danger' });
    if (!ok) return;
    try {
      await actions.signOut();
    } catch (err) {
      toast(errorMessage(err, 'Sign out failed.'), 'error');
    }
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
      <Panel title="Sign out" className="danger-panel">
        <p className="muted">End this session on this device.</p>
        <button type="button" className="btn btn-danger" onClick={signOut}><LogOut size={16} aria-hidden="true" /> Sign out</button>
      </Panel>
    </div>
  );
}

// ─── Install ──────────────────────────────────────────────────────────────────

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
      <Panel title="Install Legends Hangout" subtitle="Add Legends Hangout to your home screen for a full-screen, app-like experience.">
        {installed ? (
          <p className="good-text"><CircleCheck size={16} aria-hidden="true" /> Legends Hangout is installed on this device.</p>
        ) : canInstall ? (
          <button type="button" className="btn btn-primary" onClick={install}><Download size={16} aria-hidden="true" /> Install app</button>
        ) : (
          <p className="muted">Your browser hasn’t offered one-tap install yet. Use the steps below.</p>
        )}
        <div className="install-steps">
          <div className={cx('install-card', platform === 'android' && 'highlight')}>
            <Smartphone size={18} aria-hidden="true" /><b>Android (Chrome)</b>
            <ol><li>Tap the <b>⋮</b> menu.</li><li>Choose <b>Install app</b> or <b>Add to Home screen</b>.</li><li>Confirm <b>Install</b>.</li></ol>
          </div>
          <div className={cx('install-card', platform === 'ios' && 'highlight')}>
            <Smartphone size={18} aria-hidden="true" /><b>iPhone & iPad (Safari)</b>
            <ol><li>Tap the <b>Share</b> button.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>
          </div>
          <div className={cx('install-card', platform === 'desktop' && 'highlight')}>
            <Monitor size={18} aria-hidden="true" /><b>Desktop (Chrome / Edge)</b>
            <ol><li>Click the <b>install</b> icon in the address bar.</li><li>Or open the browser menu → <b>Install Legends Hangout</b>.</li></ol>
          </div>
        </div>
      </Panel>
      <Panel title="Offline" subtitle="How Legends Hangout behaves without a connection">
        <p className="settings-status">{online ? <><Wifi size={16} aria-hidden="true" /> You’re online.</> : <><WifiOff size={16} aria-hidden="true" /> You’re offline.</>}</p>
        <ul className="rules">
          <li>The app shell (screens, styles, icons) is cached so Legends Hangout opens without a connection.</li>
          <li>Private messages, uploaded media and account data are <b>never</b> stored in the offline cache.</li>
          <li>Sending messages and uploading media need a connection; you’ll see a clear error if you’re offline.</li>
        </ul>
      </Panel>
    </div>
  );
}

// ─── About ────────────────────────────────────────────────────────────────────

function AboutSection() {
  const { mode } = useStore();
  const rows: { feature: string; live: boolean }[] = [
    { feature: 'Sign in, registration, password reset', live: true },
    { feature: 'Profile name, bio and photo', live: true },
    { feature: 'Friends and friend requests', live: true },
    { feature: 'Direct messages, replies, reactions, typing, read receipts', live: true },
    { feature: 'Photo, video and audio uploads in direct messages', live: true },
    { feature: 'Group conversations (create, rename, members, admins, leave)', live: true },
    { feature: 'Edit and delete direct messages', live: false },
    { feature: 'Moments: photo, video and text (friends or only me)', live: true },
    { feature: 'Home feed: posts, reactions, comments', live: true },
    { feature: 'Communities: channels, roles, events, media, invitations', live: true },
    { feature: 'Notifications, saved items, blocked users', live: true },
    { feature: 'Legend Flames', live: true },
    { feature: 'Privacy and notification preferences (stored on this device)', live: false },
  ];
  return (
    <Panel title="About Legends Hangout" subtitle="Where Legends Connect.">
      <dl className="kv">
        <div><dt>Version</dt><dd>1.0.0 (frontend)</dd></div>
        <div><dt>Mode</dt><dd>{mode === 'live' ? 'Live — connected to the Legends Hangout Firebase backend' : 'Demo — no backend configured; all data is simulated locally'}</dd></div>
        <div><dt>Build</dt><dd>{appMode === 'live' ? 'Firebase keys present' : 'No Firebase keys in environment'}</dd></div>
      </dl>
      <h3 className="subhead">Backend connection by feature</h3>
      <table className="status-table">
        <thead><tr><th scope="col">Feature</th><th scope="col">In live mode</th></tr></thead>
        <tbody>
          {rows.map(r => (
            <tr key={r.feature}><td>{r.feature}</td><td>{r.live ? <Pill tone="green">Backend contract</Pill> : <DemoBadge label="Local preview" hint="No backend contract yet" />}</td></tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="link-btn" onClick={() => navigate('/settings/install')}>Install instructions <ChevronRight size={14} aria-hidden="true" /></button>
    </Panel>
  );
}


// ─── Messaging ────────────────────────────────────────────────────────────────

function MessagingSection() {
  const { state } = useStore();
  const update = useSettingsUpdate();
  const p = state.settings.privacy;
  return (
    <Panel title="Messaging" subtitle="How conversations behave for you.">
      <div className="stack">
        <div className="field"><span>Who can message you</span>
          <Segmented label="Who can message you" value={p.messagesFrom} onChange={v => update('privacy', { messagesFrom: v })} options={[{ value: 'everyone', label: 'Everyone' }, { value: 'friends', label: 'Friends only' }]} />
        </div>
        <div className="toggle-group">
          <Toggle checked={p.readReceipts} onChange={v => update('privacy', { readReceipts: v })} label="Read receipts" description="Let people know when you’ve read their messages. Turning this off also hides theirs." />
          <Toggle checked={p.typingIndicators} onChange={v => update('privacy', { typingIndicators: v })} label="Typing indicators" description="Show others when you’re typing." />
          <Toggle checked={p.showOnlineStatus} onChange={v => update('privacy', { showOnlineStatus: v })} label="Online status" description="Show the green dot and “active now” to people you chat with." />
        </div>
      </div>
    </Panel>
  );
}

// ─── Communities ──────────────────────────────────────────────────────────────

function CommunityPrefsSection() {
  const { state } = useStore();
  const hang = useHangout();
  const update = useSettingsUpdate();
  const mine = hang.communities.filter(c => hang.myRoles[c.id]);
  return (
    <div className="stack">
      <Panel title="Community notifications">
        <div className="toggle-group">
          <Toggle checked={state.settings.notifications.communityInvites} onChange={v => update('notifications', { communityInvites: v })} label="Community activity" description="Invitations, announcements, events and join requests." />
        </div>
      </Panel>
      <Panel title="Your communities" subtitle="Open one to manage your membership, or its settings if you’re staff.">
        {!hang.available ? <p className="muted">Communities need the live connection.</p> : mine.length ? (
          <ul className="list-card">
            {mine.map(c => (
              <li key={c.id} className="list-row">
                <CommunityAvatar community={c} size="sm" />
                <span className="list-text"><b>{c.title}</b><small>{ROLE_LABEL[hang.myRoles[c.id]]} · {hang.memberCounts[c.id] ?? 0} members</small></span>
                <a className="btn btn-ghost btn-sm" href={`#/communities/${c.id}`}><ExternalLink size={14} aria-hidden="true" /> Open</a>
                {(hang.myRoles[c.id] === 'owner' || hang.myRoles[c.id] === 'admin') && <a className="btn btn-ghost btn-sm" href={`#/communities/${c.id}/settings`}>Manage</a>}
              </li>
            ))}
          </ul>
        ) : <p className="muted">You haven’t joined a community yet. <a href="#/communities">Discover communities</a>.</p>}
      </Panel>
    </div>
  );
}

// ─── Security ─────────────────────────────────────────────────────────────────

function SecuritySection() {
  const { mode } = useStore();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const reset = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const adapter = await loadBackend();
      await adapter.resetPassword(email);
      toast(mode === 'demo' ? 'Demo mode: no email sent. In the live app a reset link goes to this address.' : 'Password reset email sent.');
      setEmail('');
    } catch (err) {
      toast(errorMessage(err, 'Could not send the reset email.'), 'error');
    } finally {
      setSending(false);
    }
  };
  return (
    <div className="stack">
      <Panel title="Change password" subtitle="We’ll email you a secure link to set a new password.">
        <form className="inline-form" onSubmit={reset}>
          <label className="field grow"><span>Account email</span><input type="email" value={email} onChange={e => setEmail(e.target.value)} required placeholder="you@email.com" autoComplete="email" /></label>
          <button type="submit" className="btn btn-ghost" disabled={sending}>{sending && <Spinner size={14} label="Sending" />} Send reset link</button>
        </form>
      </Panel>
      <Panel title="Protecting your account">
        <ul className="plain-list">
          <li>Sign-in is handled by Firebase Authentication; your password is never stored by Legends Hangout.</li>
          <li>Messages, posts and communities are protected by server-side security rules: only the people allowed can read them.</li>
          <li>Signed in on a shared device? Sign out from <a href="#/settings/account">Account</a> when you’re done.</li>
        </ul>
      </Panel>
    </div>
  );
}

// ─── Blocked users ────────────────────────────────────────────────────────────

function BlockedSection() {
  const { state, mode, actions } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const key = state.blockedIds.join(',');
  useEffect(() => { if (key) actions.ensureProfiles(key.split(',')).catch(() => {}); }, [key, actions]);
  if (mode !== 'live') {
    return <Panel title="Blocked users"><p className="muted">Blocking needs the live connection.</p></Panel>;
  }
  const unblock = async (uid: string) => {
    setBusy(uid);
    try { await (await loadHangout()).unblockUser(uid); toast('Unblocked.'); }
    catch (err) { toast(errorMessage(err, 'Could not unblock.'), 'error'); } finally { setBusy(''); }
  };
  return (
    <Panel title="Blocked users" subtitle="Blocked people are hidden from your feed, suggestions and notifications. Block someone from their profile.">
      {state.blockedIds.length ? (
        <ul className="list-card">
          {state.blockedIds.map(uid => {
            const u = userOf(state, uid);
            return (
              <li key={uid} className="list-row">
                <Avatar user={u} size="sm" />
                <span className="list-text"><b>{u.displayName}</b><small>@{u.username}</small></span>
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy === uid} onClick={() => unblock(uid)}>{busy === uid && <Spinner size={13} label="Unblocking" />} Unblock</button>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState compact icon={<Ban size={22} />} title="No one is blocked" />}
    </Panel>
  );
}
