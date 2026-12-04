/**
 * Community management. Each screen is shown only to roles that hold the
 * matching permission, and every action is checked again by the store and,
 * in live mode, enforced by firestore.rules.
 */
import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDown, ArrowUp, Bell, Check, ChevronRight, FolderPlus, FolderTree, Hash, KeyRound, LogOut, Mail, Palette, Pencil, Plus, ShieldCheck,
  SlidersHorizontal, Trash2, UserMinus, Users, X, type LucideIcon,
} from 'lucide-react';
import type { CommunityRole } from '../../types';
import type { CommunityCategory, CommunityChannel, CommunityPermissions, CommunityPrivacy, CommunityView, NotifyLevel, RoleRank } from '../../models';
import { Avatar, EmptyState, Panel, Pill, SearchField, Segmented } from '../../components/ui';
import { PeoplePicker } from '../../components/PeoplePicker';
import { useConfirm, useToast } from '../../components/feedback';
import { useOverlays } from '../../components/overlays';
import { useStore, userOf } from '../../state/store';
import { visibleStructure } from '../../state/communitySelectors';
import {
  DEFAULT_PERMISSIONS, PERMISSION_INFO, RANKS, RANK_AUDIENCE, ROLE_LABEL, ROLE_PLURAL, ROLE_RANK, assignableRoles, can, canEditPermissions,
  canRemoveMember, effectiveViewRank, permissionRank, rankOf, roleOf, sortCategories,
} from '../../lib/communityAccess';
import { NOTIFY_LABEL, notifyLevel, spacePrefs, useSpacePrefs } from '../../lib/spacePrefs';
import { navigate } from '../../lib/router';
import { cx, errorMessage, uid } from '../../lib/util';
import { SectionHeader } from './Space';
import { BannerPicker, CategoryEditor, ChannelEditor, IconAndColor, RankSelect } from './editors';
import { CATEGORIES, ChannelIcon, PLATFORM_LABEL, PlatformMark, RoleBadge, detectPlatform, spaceHref, useSpace } from './shared';

type PageId = 'profile' | 'members' | 'invitations' | 'roles' | 'categories' | 'channels' | 'permissions' | 'general';

const PAGES: { id: PageId; label: string; hint: string; icon: LucideIcon; allowed: (c: CommunityView, me: string) => boolean }[] = [
  { id: 'profile', label: 'Community profile', hint: 'Name, description, welcome message, icon and banner', icon: Palette, allowed: (c, me) => can(c, me, 'editProfile') },
  { id: 'members', label: 'Members', hint: 'Join requests, roles and removals', icon: Users, allowed: (c, me) => can(c, me, 'manageMembers') },
  { id: 'invitations', label: 'Invitations', hint: 'Invite friends and manage pending invites', icon: Mail, allowed: (c, me) => can(c, me, 'invite') || can(c, me, 'manageMembers') },
  { id: 'roles', label: 'Roles', hint: 'What owners, administrators, moderators and members can do', icon: ShieldCheck, allowed: () => true },
  { id: 'categories', label: 'Channel categories', hint: 'Create, order and choose who can see them', icon: FolderTree, allowed: (c, me) => can(c, me, 'manageChannels') },
  { id: 'channels', label: 'Channels', hint: 'Create, edit, reorder and delete channels', icon: Hash, allowed: (c, me) => can(c, me, 'manageChannels') },
  { id: 'permissions', label: 'Permissions', hint: 'Community-wide and per-channel permissions', icon: KeyRound, allowed: (c, me) => canEditPermissions(c, me) || can(c, me, 'manageChannels') },
  { id: 'general', label: 'Community settings', hint: 'Privacy, notifications, leave or delete', icon: SlidersHorizontal, allowed: () => true },
];

export function SettingsSection({ community, page }: { community: CommunityView; page?: string }) {
  const { state } = useStore();
  const layout = useSpace();
  const me = state.me.uid;
  const allowed = PAGES.filter(p => p.allowed(community, me));
  const current = PAGES.find(p => p.id === page);

  if (!current) {
    return (
      <div className="space-page">
        <SectionHeader title="Settings" icon={<SlidersHorizontal size={18} aria-hidden="true" />} subtitle={`Manage ${community.title}`} membersToggle={false} />
        <div className="space-scroll">
          <div className="space-content narrow">
            <ul className="settings-index">
              {allowed.map(p => (
                <li key={p.id}>
                  <a href={spaceHref(community.id, 'settings', p.id)} className="settings-card">
                    <span className="settings-card-icon"><p.icon size={18} aria-hidden="true" /></span>
                    <span><b>{p.label}</b><small>{p.hint}</small></span>
                    <ChevronRight size={17} aria-hidden="true" className="muted" />
                  </a>
                </li>
              ))}
            </ul>
            <p className="muted small settings-foot">Your role: <RoleBadge role={roleOf(community, me)} /> {roleOf(community, me) === 'member' ? 'Member' : ''}. Settings you can’t use are hidden, and the server refuses them too.</p>
          </div>
        </div>
      </div>
    );
  }

  const backToIndex = { href: spaceHref(community.id, 'settings'), label: 'Back to settings' };
  return (
    <div className="space-page">
      <SectionHeader title={current.label} icon={<current.icon size={18} aria-hidden="true" />} subtitle={layout.desktop ? undefined : community.title} back={backToIndex} strip={false} membersToggle={false} />
      {layout.desktop && (
        <nav className="settings-tabs chip-scroll" aria-label="Settings pages">
          <a className="chip" href={backToIndex.href}>All settings</a>
          {allowed.map(p => <a key={p.id} href={spaceHref(community.id, 'settings', p.id)} className={cx('chip', p.id === current.id && 'active')} aria-current={p.id === current.id ? 'page' : undefined}>{p.label}</a>)}
        </nav>
      )}
      <div className="space-scroll">
        <div className="space-content narrow stack">
          {!current.allowed(community, me) ? (
            <EmptyState icon={<KeyRound size={22} />} title="You don’t have access to this page" body="Ask an administrator if you think your role should be able to manage this." />
          ) : (
            <>
              {current.id === 'profile' && <ProfileSettings community={community} />}
              {current.id === 'members' && <MemberSettings community={community} />}
              {current.id === 'invitations' && <InvitationSettings community={community} />}
              {current.id === 'roles' && <RoleSettings community={community} />}
              {current.id === 'categories' && <CategorySettings community={community} />}
              {current.id === 'channels' && <ChannelSettings community={community} />}
              {current.id === 'permissions' && <PermissionSettings community={community} />}
              {current.id === 'general' && <GeneralSettings community={community} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Community profile ───────────────────────────────────────────────────────

function ProfileSettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState(c.title);
  const [description, setDescription] = useState(c.description);
  const [welcome, setWelcome] = useState(c.welcomeMessage);
  const [category, setCategory] = useState(c.category);
  const [icon, setIcon] = useState(c.iconSymbol);
  const [color, setColor] = useState(c.colorScheme);
  const [banner, setBanner] = useState(c.bannerStyle);
  const [rules, setRules] = useState(c.rules.join('\n'));
  const [featured, setFeatured] = useState<string[]>(c.featuredChannelIds);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const everyoneChannels = visibleStructure(state, c).channels.filter(ch => ch.viewRank === 1);

  const save = (e: FormEvent) => {
    e.preventDefault();
    try {
      actions.updateCommunity(c.id, {
        title: title.trim(), description: description.trim(), welcomeMessage: welcome.trim() || `Welcome to ${title.trim()}!`, category,
        iconSymbol: icon, colorScheme: color, bannerStyle: banner,
        rules: rules.split('\n').map(r => r.trim()).filter(Boolean).slice(0, 20),
        featuredChannelIds: featured.slice(0, 4),
      });
      toast('Community profile saved.');
    } catch (err) {
      toast(errorMessage(err, 'Could not save the profile.'), 'error');
    }
  };

  const toggleFeatured = (id: string) => setFeatured(list => (list.includes(id) ? list.filter(x => x !== id) : list.length >= 4 ? list : [...list, id]));

  const addLink = (e: FormEvent) => {
    e.preventDefault();
    const platform = detectPlatform(linkUrl);
    if (!platform) { toast('Use an https link to TikTok, Twitch or YouTube.', 'error'); return; }
    try {
      actions.updateCommunity(c.id, { streamLinks: [...c.streamLinks, { id: uid('link'), platform, url: linkUrl.trim(), label: linkLabel.trim() || `${PLATFORM_LABEL[platform]} stream` }] });
      setLinkUrl(''); setLinkLabel('');
      toast(`${PLATFORM_LABEL[platform]} link added.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not add the link.'), 'error');
    }
  };

  return (
    <>
      <Panel title="Identity" subtitle="How the community looks in the directory and on its home screen.">
        <form className="stack" onSubmit={save} id="profile-form">
          <label className="field"><span>Name</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={48} /></label>
          <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} maxLength={280} /></label>
          <label className="field"><span>Welcome message</span><textarea value={welcome} onChange={e => setWelcome(e.target.value)} rows={3} maxLength={500} /></label>
          <label className="field"><span>Category</span><select value={category} onChange={e => setCategory(e.target.value)}>{Array.from(new Set([...CATEGORIES, c.category])).map(x => <option key={x}>{x}</option>)}</select></label>
          <IconAndColor icon={icon} setIcon={setIcon} color={color} setColor={setColor} />
          <BannerPicker value={banner} onChange={setBanner} tone={color} />
          <label className="field"><span>Rules <small>(one per line)</small></span><textarea value={rules} onChange={e => setRules(e.target.value)} rows={4} /></label>
          <div className="field"><span>Featured channels <small>(up to 4, shown on Home)</small></span>
            <div className="check-list">
              {everyoneChannels.map(ch => (
                <label key={ch.id} className={cx('check-item', featured.includes(ch.id) && 'on')}>
                  <input type="checkbox" checked={featured.includes(ch.id)} onChange={() => toggleFeatured(ch.id)} disabled={!featured.includes(ch.id) && featured.length >= 4} />
                  <ChannelIcon kind={ch.kind} size={14} /> {ch.name}
                </label>
              ))}
              {!everyoneChannels.length && <small className="muted">No channels everyone can see yet.</small>}
            </div>
          </div>
          <div className="btn-row end"><button type="submit" className="btn btn-primary">Save profile</button></div>
        </form>
      </Panel>
      <Panel title="Stream links" subtitle="TikTok, Twitch and YouTube links shown on the community home.">
        {c.streamLinks.length ? (
          <ul className="plain-list">
            {c.streamLinks.map(l => (
              <li key={l.id} className="plain-row">
                <PlatformMark platform={l.platform} /> <b>{l.label}</b> <small className="muted">{PLATFORM_LABEL[l.platform]}</small>
                <button type="button" className="icon-btn" onClick={() => actions.updateCommunity(c.id, { streamLinks: c.streamLinks.filter(x => x.id !== l.id) })} aria-label={`Remove ${l.label}`}><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        ) : <p className="muted small">No links yet.</p>}
        <form className="inline-form" onSubmit={addLink}>
          <label className="field grow"><span>URL</span><input type="url" inputMode="url" value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://www.youtube.com/@channel" /></label>
          <label className="field grow"><span>Label</span><input value={linkLabel} onChange={e => setLinkLabel(e.target.value)} placeholder="Weekly stream" maxLength={60} /></label>
          <button type="submit" className="btn btn-ghost" disabled={!linkUrl}><Plus size={15} aria-hidden="true" /> Add link</button>
        </form>
      </Panel>
    </>
  );
}

// ─── Members ─────────────────────────────────────────────────────────────────

function MemberSettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase().replace(/^@/, '');
  const members = useMemo(() => [...c.members]
    .filter(m => {
      if (!q) return true;
      const u = userOf(state, m.uid);
      return u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
    })
    .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || userOf(state, a.uid).displayName.localeCompare(userOf(state, b.uid).displayName)),
  [c.members, q, state]);

  const changeRole = (memberId: string, role: CommunityRole) => {
    try {
      actions.setMemberRole(c.id, memberId, role);
      toast(`${userOf(state, memberId).displayName} is now ${role === 'admin' ? 'an Administrator' : `a ${ROLE_LABEL[role]}`}.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not change the role.'), 'error');
    }
  };

  const remove = async (memberId: string) => {
    const u = userOf(state, memberId);
    const ok = await confirm({
      title: `Remove ${u.displayName}?`,
      body: c.privacy === 'private' ? 'They lose access to every channel and need a new invite to return.' : 'They lose access now, but can rejoin because the community is public.',
      confirmLabel: 'Remove member',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      actions.removeMember(c.id, memberId);
      toast(`${u.displayName} removed.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not remove the member.'), 'error');
    }
  };

  const resolve = (memberId: string, approve: boolean) => {
    try {
      actions.resolveJoinRequest(c.id, memberId, approve);
      toast(approve ? `${userOf(state, memberId).displayName} approved.` : 'Request declined.', approve ? 'success' : 'info');
    } catch (err) {
      toast(errorMessage(err, 'Could not update the request.'), 'error');
    }
  };

  return (
    <>
      <Panel title="Join requests" subtitle={c.joinRequests.length ? `${c.joinRequests.length} waiting for review` : 'No one is waiting.'}>
        {c.joinRequests.length > 0 && (
          <ul className="people-rows">
            {c.joinRequests.map(id => {
              const u = userOf(state, id);
              return (
                <li key={id} className="people-row">
                  <button type="button" className="people-row-main" onClick={() => openUser(id)}><Avatar user={u} showStatus /><span><b>{u.displayName}</b><small>@{u.username}</small></span></button>
                  <div className="people-row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => resolve(id, true)}><Check size={14} aria-hidden="true" /> Approve</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => resolve(id, false)}><X size={14} aria-hidden="true" /> Decline</button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
      <Panel title="Members and roles" subtitle="You can change roles and remove people ranked below you.">
        <SearchField value={query} onChange={setQuery} placeholder="Search members" label="Search members" />
        <ul className="people-rows">
          {members.map(m => {
            const u = userOf(state, m.uid);
            const options = assignableRoles(c, me, m.uid);
            return (
              <li key={m.uid} className="people-row">
                <button type="button" className="people-row-main" onClick={() => openUser(m.uid)}>
                  <Avatar user={u} showStatus />
                  <span><b>{u.displayName}{m.uid === me && <em className="you"> (you)</em>}</b><small>Joined {new Date(m.joinedAt).toLocaleDateString([], { month: 'short', year: 'numeric' })}</small></span>
                </button>
                <div className="people-row-actions">
                  {options.length ? (
                    <label className="role-select">
                      <span className="sr-only">Role for {u.displayName}</span>
                      <select value={m.role} onChange={e => changeRole(m.uid, e.target.value as CommunityRole)}>
                        {[m.role, ...options.filter(o => o !== m.role)].map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </select>
                    </label>
                  ) : <Pill tone={m.role === 'owner' ? 'purple' : m.role === 'member' ? 'muted' : 'blue'}>{ROLE_LABEL[m.role]}</Pill>}
                  {canRemoveMember(c, me, m.uid) && <button type="button" className="icon-btn" onClick={() => remove(m.uid)} aria-label={`Remove ${u.displayName}`} title="Remove from community"><UserMinus size={16} /></button>}
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>
    </>
  );
}

// ─── Invitations ─────────────────────────────────────────────────────────────

function InvitationSettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.me.uid;
  const [selected, setSelected] = useState<string[]>([]);
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);
  const unavailable = [...c.members.map(m => m.uid), ...c.pendingInvites, ...c.joinRequests];

  const send = () => {
    try {
      actions.inviteToCommunity(c.id, selected);
      toast(`Invited ${selected.length} ${selected.length === 1 ? 'friend' : 'friends'}.`);
      setSelected([]);
    } catch (err) {
      toast(errorMessage(err, 'Could not send invites.'), 'error');
    }
  };

  const revoke = (id: string) => {
    try {
      actions.revokeInvite(c.id, id);
      toast('Invitation revoked.', 'info');
    } catch (err) {
      toast(errorMessage(err, 'Could not revoke the invitation.'), 'error');
    }
  };

  return (
    <>
      {can(c, me, 'invite') && (
        <Panel title="Invite friends" subtitle={c.privacy === 'private' ? 'Invited friends can join this private community without approval.' : 'They’ll get an invitation in their notifications.'}>
          <PeoplePicker multiple label="Friends to invite" people={friends} selected={selected} onChange={setSelected} disabledIds={unavailable} disabledHint="Already a member, invited or requested" emptyText="Add friends to invite them." maxHeight={280} />
          <div className="btn-row end"><button type="button" className="btn btn-primary" onClick={send} disabled={!selected.length}><Mail size={15} aria-hidden="true" /> Send {selected.length || ''} invite{selected.length === 1 ? '' : 's'}</button></div>
        </Panel>
      )}
      <Panel title="Pending invitations" subtitle={c.pendingInvites.length ? `${c.pendingInvites.length} waiting for a reply` : 'No pending invitations.'}>
        {c.pendingInvites.length > 0 && (
          <ul className="people-rows">
            {c.pendingInvites.map(id => {
              const u = userOf(state, id);
              return (
                <li key={id} className="people-row">
                  <span className="people-row-main"><Avatar user={u} /><span><b>{u.displayName}</b><small>@{u.username}</small></span></span>
                  <div className="people-row-actions"><button type="button" className="btn btn-ghost btn-sm" onClick={() => revoke(id)}>Revoke</button></div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}

// ─── Roles ───────────────────────────────────────────────────────────────────

function RoleSettings({ community: c }: { community: CommunityView }) {
  const { state } = useStore();
  const me = state.me.uid;
  const roles: CommunityRole[] = ['owner', 'admin', 'moderator', 'member'];
  const abilities = (role: CommunityRole) => {
    const rank = ROLE_RANK[role];
    const list = PERMISSION_INFO.filter(p => rank >= permissionRank(c, p.key)).map(p => p.label);
    if (rank >= 3) list.push('Change privacy and permissions');
    if (rank >= 2) list.push('Give roles below their own');
    if (role === 'owner') list.push('Delete the community');
    if (rank === 1 && !list.length) list.push('Read and post where allowed');
    return list;
  };
  return (
    <>
      <div className="role-grid">
        {roles.map(role => {
          const people = c.members.filter(m => m.role === role);
          return (
            <Panel key={role} className={cx('role-card', `role-${role}`)} title={<><RoleBadge role={role} /> {role === 'member' ? 'Member' : ''}</>} subtitle={`${people.length} ${people.length === 1 ? 'person' : 'people'}`}>
              <ul className="ability-list">{abilities(role).map(a => <li key={a}><Check size={13} aria-hidden="true" /> {a}</li>)}</ul>
              {people.length > 0 && <div className="avatar-stack">{people.slice(0, 6).map(m => <Avatar key={m.uid} user={userOf(state, m.uid)} size="xs" />)}</div>}
            </Panel>
          );
        })}
      </div>
      <p className="notice"><ShieldCheck size={15} aria-hidden="true" /> Roles are a ladder: Owner › Administrator › Moderator › Member. People can only manage those ranked below them, and the server enforces it. There is one owner; ownership can’t be transferred yet.</p>
      <div className="btn-row">
        {can(c, me, 'manageMembers') && <a className="btn btn-ghost" href={spaceHref(c.id, 'settings', 'members')}><Users size={15} aria-hidden="true" /> Assign roles</a>}
        {canEditPermissions(c, me) && <a className="btn btn-ghost" href={spaceHref(c.id, 'settings', 'permissions')}><KeyRound size={15} aria-hidden="true" /> Edit permissions</a>}
      </div>
    </>
  );
}

// ─── Categories ──────────────────────────────────────────────────────────────

function CategorySettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [editing, setEditing] = useState<CommunityCategory | 'new' | null>(null);
  const { categories, channels } = visibleStructure(state, c);
  const sorted = sortCategories(categories);

  const move = (id: string, dir: -1 | 1) => {
    try { actions.moveCategory(c.id, id, dir); } catch (err) { toast(errorMessage(err, 'Could not reorder.'), 'error'); }
  };

  return (
    <>
      <div className="btn-row"><button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing('new')}><FolderPlus size={15} aria-hidden="true" /> New category</button></div>
      {sorted.length ? (
        <ul className="manage-list" aria-label="Categories">
          {sorted.map((cat, i) => (
            <li key={cat.id} className="manage-row">
              <span className="manage-main">
                <b>{cat.name}</b>
                <small>{channels.filter(ch => ch.categoryId === cat.id).length} channels · {RANK_AUDIENCE[cat.viewRank]}</small>
              </span>
              <span className="manage-actions">
                <button type="button" className="icon-btn" onClick={() => move(cat.id, -1)} disabled={i === 0} aria-label={`Move ${cat.name} up`}><ArrowUp size={16} /></button>
                <button type="button" className="icon-btn" onClick={() => move(cat.id, 1)} disabled={i === sorted.length - 1} aria-label={`Move ${cat.name} down`}><ArrowDown size={16} /></button>
                <button type="button" className="icon-btn" onClick={() => setEditing(cat)} aria-label={`Edit ${cat.name}`}><Pencil size={15} /></button>
              </span>
            </li>
          ))}
        </ul>
      ) : <EmptyState compact icon={<FolderTree size={20} />} title="No categories yet" body="Categories group channels, like INFORMATION or MEDIA." />}
      <p className="muted small">Categories collapse in the channel list for everyone individually. A private category hides its channels from roles below it.</p>
      {editing && <CategoryEditor community={c} category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

// ─── Channels ────────────────────────────────────────────────────────────────

function ChannelSettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [editing, setEditing] = useState<{ channel?: CommunityChannel; categoryId?: string } | null>(null);
  const { loose, groups } = visibleStructure(state, c);

  const move = (id: string, dir: -1 | 1) => {
    try { actions.moveChannel(c.id, id, dir); } catch (err) { toast(errorMessage(err, 'Could not reorder.'), 'error'); }
  };

  const rows = (list: CommunityChannel[]) => (
    <ul className="manage-list">
      {list.map((ch, i) => (
        <li key={ch.id} className="manage-row">
          <span className="ch-icon"><ChannelIcon kind={ch.kind} /></span>
          <span className="manage-main">
            <b>{ch.name}</b>
            <small>{ch.viewRank > 1 ? `Visible to ${RANK_AUDIENCE[ch.viewRank].toLowerCase()}` : 'Everyone can see'} · {ch.sendRank > 1 ? `${RANK_AUDIENCE[ch.sendRank]} post` : 'Everyone can post'}</small>
          </span>
          <span className="manage-actions">
            <button type="button" className="icon-btn" onClick={() => move(ch.id, -1)} disabled={i === 0} aria-label={`Move #${ch.name} up`}><ArrowUp size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => move(ch.id, 1)} disabled={i === list.length - 1} aria-label={`Move #${ch.name} down`}><ArrowDown size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => setEditing({ channel: ch })} aria-label={`Edit #${ch.name}`}><Pencil size={15} /></button>
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="btn-row"><button type="button" className="btn btn-primary btn-sm" onClick={() => setEditing({})}><Plus size={15} aria-hidden="true" /> New channel</button></div>
      {loose.length > 0 && <section aria-label="Channels without a category"><h3 className="list-heading">No category</h3>{rows(loose)}</section>}
      {groups.map(({ category, channels }) => (
        <section key={category.id} aria-label={category.name}>
          <div className="manage-group-head">
            <h3 className="list-heading">{category.name} {category.viewRank > 1 && <Pill tone="muted">{RANK_AUDIENCE[category.viewRank]}</Pill>}</h3>
            <button type="button" className="icon-btn" onClick={() => setEditing({ categoryId: category.id })} aria-label={`New channel in ${category.name}`}><Plus size={15} /></button>
          </div>
          {channels.length ? rows(channels) : <p className="muted small pad">No channels in this category.</p>}
        </section>
      ))}
      <p className="muted small">Move channels between categories from Edit. Channels are reordered within their category.</p>
      {editing && <ChannelEditor community={c} channel={editing.channel} defaultCategoryId={editing.categoryId} onClose={() => setEditing(null)} />}
    </>
  );
}

// ─── Permissions ─────────────────────────────────────────────────────────────

function PermissionSettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const me = state.me.uid;
  const myRank = rankOf(c, me);
  const editable = canEditPermissions(c, me);
  const channelsEditable = can(c, me, 'manageChannels');
  const [perms, setPerms] = useState<CommunityPermissions>({ ...DEFAULT_PERMISSIONS, ...c.permissions });
  const dirty = PERMISSION_INFO.some(p => perms[p.key] !== permissionRank(c, p.key));
  const { categories, channels } = visibleStructure(state, c);
  const ordered = sortCategories(categories).flatMap(cat => channels.filter(ch => ch.categoryId === cat.id).sort((a, b) => a.position - b.position));
  const allChannels = [...channels.filter(ch => !categories.some(cat => cat.id === ch.categoryId)).sort((a, b) => a.position - b.position), ...ordered];

  const save = () => {
    try {
      actions.setPermissions(c.id, perms);
      toast('Permissions saved.');
    } catch (err) {
      toast(errorMessage(err, 'Could not save permissions.'), 'error');
    }
  };

  const updateChannel = (ch: CommunityChannel, updates: { ownViewRank?: RoleRank; sendRank?: RoleRank }) => {
    try {
      actions.updateChannel(c.id, ch.id, updates);
      toast(`#${ch.name} updated.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not update the channel.'), 'error');
    }
  };

  return (
    <>
      <Panel title="Community permissions" subtitle={editable ? 'The lowest role that can do each thing. Higher roles can always do it too.' : 'Only administrators and the owner can change these.'}>
        <ul className="perm-list">
          {PERMISSION_INFO.map(p => (
            <li key={p.key} className="perm-row">
              <span><b>{p.label}</b><small>{p.hint}</small></span>
              <label className="role-select">
                <span className="sr-only">{p.label}: lowest role</span>
                <select value={perms[p.key]} disabled={!editable} onChange={e => setPerms(x => ({ ...x, [p.key]: Number(e.target.value) as RoleRank }))}>
                  {RANKS.filter(r => r <= Math.max(myRank, perms[p.key])).map(r => <option key={r} value={r}>{r === 1 ? 'Members' : r === 4 ? 'Owner only' : `${ROLE_PLURAL[r === 2 ? 'moderator' : 'admin']}`}{r > 1 && r < 4 ? ' +' : ''}</option>)}
                </select>
              </label>
            </li>
          ))}
        </ul>
        {editable && (
          <div className="btn-row end">
            <button type="button" className="btn btn-ghost" onClick={() => setPerms({ ...DEFAULT_PERMISSIONS })}>Reset to defaults</button>
            <button type="button" className="btn btn-primary" onClick={save} disabled={!dirty}>Save permissions</button>
          </div>
        )}
      </Panel>

      <Panel title="Channel permissions" subtitle={channelsEditable ? 'Who can see and who can post in each channel. Private categories also limit their channels.' : 'Only roles that can manage channels can change these.'}>
        <ul className="perm-list">
          {allChannels.map(ch => {
            const category = categories.find(cat => cat.id === ch.categoryId);
            const locked = Boolean(category && category.viewRank > ch.ownViewRank);
            return (
              <li key={ch.id} className="perm-row channel-perm">
                <span className="perm-channel"><ChannelIcon kind={ch.kind} size={15} /><b>{ch.name}</b>{category && <small>{category.name}</small>}</span>
                <span className="perm-selects">
                  <RankSelect label="Can see" value={ch.ownViewRank} max={myRank} disabled={!channelsEditable}
                    onChange={r => updateChannel(ch, { ownViewRank: r })}
                    hint={locked ? `Category limits it to ${RANK_AUDIENCE[category!.viewRank].toLowerCase()}` : undefined} />
                  <RankSelect label="Can post" value={Math.max(ch.sendRank, effectiveViewRank(ch.ownViewRank, category)) as RoleRank} min={effectiveViewRank(ch.ownViewRank, category)} disabled={!channelsEditable}
                    onChange={r => updateChannel(ch, { sendRank: r })} />
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>
      <p className="notice"><KeyRound size={15} aria-hidden="true" /> These settings are enforced by the server, not only hidden in the app. Members who can’t see a channel never receive its name or messages.</p>
    </>
  );
}

// ─── General ─────────────────────────────────────────────────────────────────

function GeneralSettings({ community: c }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const prefs = useSpacePrefs();
  const toast = useToast();
  const confirm = useConfirm();
  const me = state.me.uid;
  const isOwner = c.ownerUid === me;
  const canPrivacy = rankOf(c, me) >= 3 && can(c, me, 'editProfile');
  const level = notifyLevel(prefs, c.id);

  const setPrivacy = async (privacy: CommunityPrivacy) => {
    if (privacy === c.privacy) return;
    const ok = await confirm({
      title: privacy === 'private' ? 'Make the community private?' : 'Make the community public?',
      body: privacy === 'private' ? 'New people will need an invitation or approval to join. Current members stay.' : 'Anyone will be able to join without approval. Channels stay members-only.',
      confirmLabel: privacy === 'private' ? 'Make private' : 'Make public',
    });
    if (!ok) return;
    try {
      actions.updateCommunity(c.id, { privacy });
      toast(`${c.title} is now ${privacy}.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not change privacy.'), 'error');
    }
  };

  const setLevel = (next: NotifyLevel) => {
    spacePrefs.setNotify(c.id, null, next);
    toast(`Notifications: ${NOTIFY_LABEL[next].toLowerCase()}.`, 'info');
  };

  const leave = async () => {
    const ok = await confirm({ title: `Leave ${c.title}?`, body: c.privacy === 'private' ? 'This is a private community. You’ll need a new invitation or approval to come back.' : 'You can rejoin any time.', confirmLabel: 'Leave community', tone: 'danger' });
    if (!ok) return;
    try {
      actions.leaveCommunity(c.id);
      navigate('/communities');
      toast(`You left ${c.title}.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not leave.'), 'error');
    }
  };

  const remove = async () => {
    const ok = await confirm({ title: `Delete ${c.title}?`, body: 'This permanently removes the community, every channel and all of its messages and events for every member. This can’t be undone.', confirmLabel: 'Delete community', tone: 'danger' });
    if (!ok) return;
    try {
      navigate('/communities');
      await actions.deleteCommunity(c.id);
      toast(`${c.title} deleted.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not delete the community.'), 'error');
    }
  };

  return (
    <>
      <Panel title="Privacy" subtitle={canPrivacy ? undefined : 'Only administrators and the owner can change this.'}>
        <Segmented<CommunityPrivacy> label="Community privacy" value={c.privacy} onChange={v => { if (canPrivacy) setPrivacy(v); }} options={[
          { value: 'public', label: 'Public' },
          { value: 'private', label: 'Private' },
        ]} />
        <p className="muted small mt">{c.privacy === 'public' ? 'Anyone can find and join. Channels and members-only content stay inside.' : 'Anyone can find it, but joining needs an invitation or an administrator’s approval.'}</p>
      </Panel>
      <Panel title={<><Bell size={16} aria-hidden="true" /> Notifications</>} subtitle="Default for every channel in this community. Channels can override it. Saved on this device.">
        <div className="radio-list" role="radiogroup" aria-label="Community notifications">
          {(['all', 'mentions', 'none'] as NotifyLevel[]).map(l => (
            <button key={l} type="button" role="radio" aria-checked={level === l} className={cx('radio-row', level === l && 'on')} onClick={() => setLevel(l)}>
              <span className="radio-dot" aria-hidden="true" /> {NOTIFY_LABEL[l]}
            </button>
          ))}
        </div>
      </Panel>
      {!isOwner && (
        <Panel title="Leave community" className="danger-panel">
          <p className="muted">You’ll stop seeing its channels and notifications.</p>
          <button type="button" className="btn btn-ghost danger-text" onClick={leave}><LogOut size={15} aria-hidden="true" /> Leave {c.title}</button>
        </Panel>
      )}
      {isOwner && (
        <Panel title="Delete community" className="danger-panel">
          <p className="muted">Owners can’t leave their own community. Deleting removes it for all {c.memberCount.toLocaleString()} members.</p>
          <button type="button" className="btn btn-danger" onClick={remove}><Trash2 size={15} aria-hidden="true" /> Delete community</button>
        </Panel>
      )}
    </>
  );
}
