import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft, Check, Clock, Crown, ExternalLink, Globe, Hash, Image as ImageIcon, Link2, Lock, LogOut, Mail, Megaphone, Paperclip,
  Plus, Radio, Settings, Shield, Trash2, UserMinus, UserPlus, Users, X,
} from 'lucide-react';
import type { CommunityRole, MediaKind } from '../types';
import type { ChannelKind, CommunityChannel, CommunityPost, CommunityPrivacy, CommunityView, StreamLink, StreamPlatform } from '../models';
import { Avatar, DemoBadge, EmptyState, Panel, Pill, ProgressBar, SearchField, Segmented, TabPanel, Tabs } from '../components/ui';
import { Modal } from '../components/Modal';
import { FilePreview, MediaPickerButton, MediaView } from '../components/Media';
import { PeoplePicker } from '../components/PeoplePicker';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { useStore, userOf } from '../state/store';
import { canManage, canModerate, roleOf, ROLE_RANK } from '../state/selectors';
import { COLORS, ICONS } from './CommunitiesPage';
import { navigate } from '../lib/router';
import { compactNumber, cx, errorMessage, timeAgo, uid } from '../lib/util';

type DetailTab = 'channels' | 'members' | 'about' | 'manage';
const POST_REACTIONS = ['🔥', '💙', '👏', '😂'];

const PLATFORM_LABEL: Record<StreamPlatform, string> = { tiktok: 'TikTok', twitch: 'Twitch', youtube: 'YouTube' };

export function detectPlatform(raw: string): StreamPlatform | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) return 'twitch';
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
    return null;
  } catch {
    return null;
  }
}

function ChannelIcon({ kind, size = 15 }: { kind: ChannelKind; size?: number }) {
  if (kind === 'announcements') return <Megaphone size={size} aria-hidden="true" />;
  if (kind === 'media') return <ImageIcon size={size} aria-hidden="true" />;
  if (kind === 'streams') return <Radio size={size} aria-hidden="true" />;
  return <Hash size={size} aria-hidden="true" />;
}

function PlatformMark({ platform }: { platform: StreamPlatform }) {
  return <span className={cx('platform-mark', `platform-${platform}`)} aria-hidden="true">{platform === 'tiktok' ? '♪' : platform === 'twitch' ? '◢' : '▶'}</span>;
}

export function StreamCard({ link }: { link: StreamLink }) {
  let host = link.url;
  try { host = new URL(link.url).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
  return (
    <a className="stream-card" href={link.url} target="_blank" rel="noopener noreferrer">
      <PlatformMark platform={link.platform} />
      <span><b>{link.label}</b><small>{PLATFORM_LABEL[link.platform]} · {host}</small></span>
      <ExternalLink size={15} aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

export function CommunityDetail({ community, channelId }: { community: CommunityView; channelId?: string }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openShare } = useOverlays();
  const me = state.me.uid;
  const role = roleOf(community, me);
  const isMember = Boolean(role);
  const manager = canManage(community, me);
  const locked = community.privacy === 'private' && !isMember;
  const invited = community.pendingInvites.includes(me) && !isMember;
  const requested = community.joinRequests.includes(me);
  const [tab, setTab] = useState<DetailTab>('channels');
  const [inviteOpen, setInviteOpen] = useState(false);
  const channel = community.channelList.find(c => c.id === channelId) ?? community.channelList.find(c => c.id === 'general') ?? community.channelList[0];

  const join = () => {
    try {
      if (invited) { actions.respondCommunityInvite(community.id, true); toast(`Welcome to ${community.title}!`); return; }
      if (requested) { actions.cancelJoinRequest(community.id); toast('Join request withdrawn.', 'info'); return; }
      const r = actions.joinCommunity(community.id);
      toast(r === 'joined' ? `You joined ${community.title}.` : 'Request sent. An admin will review it.');
    } catch (err) {
      toast(errorMessage(err, 'Could not join.'), 'error');
    }
  };

  const leave = async () => {
    const ok = await confirm({ title: `Leave ${community.title}?`, body: community.privacy === 'private' ? 'This is a private community. You’ll need a new invite or approval to rejoin.' : 'You can rejoin any time.', confirmLabel: 'Leave community', tone: 'danger' });
    if (!ok) return;
    try {
      actions.leaveCommunity(community.id);
      toast(`You left ${community.title}.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not leave.'), 'error');
    }
  };

  const tabs: { value: DetailTab; label: string; count?: number }[] = [
    { value: 'channels', label: 'Channels' },
    { value: 'members', label: 'Members', count: manager ? community.joinRequests.length : undefined },
    { value: 'about', label: 'About' },
    ...(manager ? [{ value: 'manage' as const, label: 'Manage' }] : []),
  ];

  return (
    <div className="page community-page">
      <a className="back-link" href="#/communities"><ArrowLeft size={16} aria-hidden="true" /> All communities</a>
      <section className={cx('community-banner', `tone-${community.colorScheme}`)}>
        <span className="community-symbol xl" aria-hidden="true">{community.iconSymbol}</span>
        <div className="community-banner-text">
          <div className="chip-row">
            <Pill tone="muted">{community.privacy === 'private' ? <><Lock size={11} aria-hidden="true" /> Private</> : <><Globe size={11} aria-hidden="true" /> Public</>}</Pill>
            <Pill tone="muted">{community.category}</Pill>
            {role && <Pill tone="blue"><Crown size={11} aria-hidden="true" /> {role}</Pill>}
            <DemoBadge />
          </div>
          <h1>{community.title}</h1>
          <p>{community.description}</p>
          <small className="muted"><Users size={13} aria-hidden="true" /> {community.memberCount.toLocaleString()} members · {community.channelList.length} channels</small>
        </div>
        <div className="community-banner-actions">
          {!isMember && (
            <>
              <button type="button" className={cx('btn', requested ? 'btn-ghost' : 'btn-primary')} onClick={join}>
                {invited ? <><Check size={15} aria-hidden="true" /> Accept invite</> : requested ? <><Clock size={15} aria-hidden="true" /> Requested · Withdraw</> : community.privacy === 'private' ? 'Request to join' : 'Join community'}
              </button>
              {invited && <button type="button" className="btn btn-ghost" onClick={() => { actions.respondCommunityInvite(community.id, false); toast('Invitation declined.', 'info'); }}>Decline</button>}
            </>
          )}
          {isMember && (
            <>
              <button type="button" className="btn btn-primary" onClick={() => openShare({ target: { kind: 'community', communityId: community.id, channelId: channel?.kind === 'announcements' && !manager ? undefined : channel?.id } })}><ImageIcon size={15} aria-hidden="true" /> Share media</button>
              <button type="button" className="btn btn-ghost" onClick={() => setInviteOpen(true)}><UserPlus size={15} aria-hidden="true" /> Invite</button>
              {role !== 'owner' && <button type="button" className="btn btn-ghost danger-text" onClick={leave}><LogOut size={15} aria-hidden="true" /> Leave</button>}
            </>
          )}
        </div>
      </section>

      {locked ? (
        <div className="stack">
          <EmptyState icon={<Lock size={26} />} title="This community is private" body={invited ? 'You’ve been invited. Accept to see channels and posts.' : requested ? 'Your request is waiting for an admin to approve it.' : 'Request to join and an admin will review it. Channels and posts are visible to members only.'} />
          <AboutPanel community={community} />
        </div>
      ) : (
        <>
          <Tabs idBase="community" label="Community sections" value={tab} onChange={setTab} tabs={tabs} />
          <TabPanel idBase="community" value={tab}>
            {tab === 'channels' && channel && (
              <div className="channels-layout">
                <nav className="channel-list" aria-label="Channels">
                  {community.channelList.map(ch => (
                    <a key={ch.id} href={`#/communities/${community.id}/${ch.id}`} className={cx('channel-link', ch.id === channel.id && 'active')} aria-current={ch.id === channel.id ? 'page' : undefined}>
                      <ChannelIcon kind={ch.kind} /> <span>{ch.name}</span>
                    </a>
                  ))}
                </nav>
                <ChannelFeed community={community} channel={channel} />
              </div>
            )}
            {tab === 'members' && <MembersPanel community={community} />}
            {tab === 'about' && <AboutPanel community={community} />}
            {tab === 'manage' && manager && <ManagePanel community={community} />}
          </TabPanel>
        </>
      )}

      {inviteOpen && <InviteModal community={community} onClose={() => setInviteOpen(false)} />}
    </div>
  );
}

// ─── Channel feed ─────────────────────────────────────────────────────────────

function ChannelFeed({ community, channel }: { community: CommunityView; channel: CommunityChannel }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const role = roleOf(community, me);
  const manager = canManage(community, me);
  const moderator = canModerate(community, me);
  const posts = state.posts.filter(p => p.communityId === community.id && p.channelId === channel.id).sort((a, b) => b.createdAt - a.createdAt);
  const canPost = Boolean(role) && (channel.kind !== 'announcements' || manager);

  const [text, setText] = useState('');
  const [file, setFile] = useState<{ file: File; kind: MediaKind } | null>(null);
  const [linkOpen, setLinkOpen] = useState(channel.kind === 'streams');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const platform = linkUrl ? detectPlatform(linkUrl) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (linkUrl && !platform) { toast('Stream links must be https links to TikTok, Twitch or YouTube.', 'error'); return; }
    const streamLink: StreamLink | undefined = linkUrl && platform ? { id: uid('link'), platform, url: linkUrl.trim(), label: linkLabel.trim() || `${PLATFORM_LABEL[platform]} stream` } : undefined;
    setProgress(file ? 0 : null);
    try {
      await actions.createPost({ communityId: community.id, channelId: channel.id, text, file: file?.file, streamLink, announcement: channel.kind === 'announcements' }, { onProgress: setProgress });
      setText(''); setFile(null); setLinkUrl(''); setLinkLabel(''); setLinkOpen(channel.kind === 'streams');
      toast(channel.kind === 'announcements' ? 'Announcement posted.' : `Posted in #${channel.name}.`);
    } catch (err) {
      toast(errorMessage(err, 'Could not post.'), 'error');
    } finally {
      setProgress(null);
    }
  };

  const removePost = async (p: CommunityPost) => {
    const ok = await confirm({ title: 'Delete this post?', body: p.authorId === me ? 'It will be removed for everyone.' : `You’re removing ${userOf(state, p.authorId).displayName}’s post as a moderator.`, confirmLabel: 'Delete post', tone: 'danger' });
    if (!ok) return;
    actions.deletePost(p.id);
    toast('Post deleted.');
  };

  return (
    <section className="channel-feed" aria-label={`#${channel.name}`}>
      <header className="channel-head">
        <h2><ChannelIcon kind={channel.kind} size={17} /> {channel.name}</h2>
        <p className="muted small">{channel.description}</p>
      </header>

      {canPost ? (
        <form className="post-composer" onSubmit={submit}>
          <label className="sr-only" htmlFor={`post-${channel.id}`}>Write a post in #{channel.name}</label>
          <textarea id={`post-${channel.id}`} value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={2000} placeholder={channel.kind === 'announcements' ? 'Write an announcement for all members…' : `Share something in #${channel.name}…`} />
          {file && (
            <div className="attachment-tray">
              <FilePreview file={file.file} kind={file.kind} className="tray-preview" />
              <div className="tray-info">
                <b>{file.file.name}</b>
                {progress !== null ? <div className="tray-progress"><ProgressBar value={progress} label="Upload progress" /><span>{progress}%</span></div> : <small className="muted">Attached</small>}
              </div>
              {progress === null && <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Remove attachment"><X size={16} /></button>}
            </div>
          )}
          {linkOpen && (
            <div className="field-row">
              <label className="field"><span>Stream link</span><input type="url" inputMode="url" value={linkUrl} onChange={e => setLinkUrl(e.target.value)} placeholder="https://www.twitch.tv/…" aria-invalid={Boolean(linkUrl) && !platform} /></label>
              <label className="field"><span>Label</span><input value={linkLabel} onChange={e => setLinkLabel(e.target.value)} placeholder="e.g. Live now: speedrun night" maxLength={80} /></label>
            </div>
          )}
          {linkUrl && <small className={platform ? 'good-text' : 'warn-text'}>{platform ? `${PLATFORM_LABEL[platform]} link detected.` : 'Use an https link to TikTok, Twitch or YouTube.'}</small>}
          <div className="composer-actions">
            <MediaPickerButton className="btn btn-ghost btn-sm" onPick={(f, kind) => setFile({ file: f, kind })} onError={m => toast(m, 'error')} label="Attach photo, video or audio" disabled={progress !== null}>
              <Paperclip size={15} aria-hidden="true" /> Media
            </MediaPickerButton>
            <button type="button" className={cx('btn btn-ghost btn-sm', linkOpen && 'active')} aria-pressed={linkOpen} onClick={() => setLinkOpen(v => !v)}><Link2 size={15} aria-hidden="true" /> Stream link</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={progress !== null || (!text.trim() && !file && !linkUrl)}>{channel.kind === 'announcements' ? 'Announce' : 'Post'}</button>
          </div>
        </form>
      ) : (
        <div className="notice">
          <Shield size={16} aria-hidden="true" />
          <span>{!role ? 'Join this community to post.' : 'Only owners and admins can post announcements.'}</span>
        </div>
      )}

      {posts.length ? (
        <ul className="post-list">
          {posts.map(p => {
            const author = userOf(state, p.authorId);
            const authorRole = roleOf(community, p.authorId);
            const canDelete = p.authorId === me || (moderator && ROLE_RANK[authorRole ?? 'member'] < ROLE_RANK[role ?? 'member']);
            return (
              <li key={p.id} className={cx('post', p.announcement && 'announcement')}>
                <button type="button" className="post-avatar" onClick={() => openUser(author.uid)} aria-label={`View ${author.displayName}`}><Avatar user={author} size="sm" /></button>
                <div className="post-body">
                  <div className="post-head">
                    <b>{author.uid === me ? 'You' : author.displayName}</b>
                    {authorRole && authorRole !== 'member' && <Pill tone={authorRole === 'owner' ? 'purple' : 'blue'}>{authorRole}</Pill>}
                    {p.announcement && <Pill tone="orange"><Megaphone size={11} aria-hidden="true" /> Announcement</Pill>}
                    <time>{timeAgo(p.createdAt)}</time>
                    {canDelete && <button type="button" className="icon-btn post-delete" onClick={() => removePost(p)} aria-label="Delete post"><Trash2 size={14} /></button>}
                  </div>
                  {p.text && <p>{p.text}</p>}
                  {p.attachment && <MediaView url={p.attachment.url} kind={p.attachment.kind} name={p.attachment.name} />}
                  {p.streamLink && <StreamCard link={p.streamLink} />}
                  <div className="reactions">
                    {POST_REACTIONS.map(e => {
                      const users = p.reactions[e] ?? [];
                      const mine = users.includes(me);
                      return (
                        <button key={e} type="button" className={cx('reaction', mine && 'mine', !users.length && 'empty')} onClick={() => actions.togglePostReaction(p.id, e)} aria-pressed={mine} aria-label={`${e} ${users.length}`} disabled={!role}>
                          <span aria-hidden="true">{e}</span> {users.length || ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState compact icon={<ChannelIcon kind={channel.kind} size={20} />} title={`#${channel.name} is quiet`} body={canPost ? 'Start the conversation.' : 'No posts yet.'} />}
    </section>
  );
}

// ─── Members ──────────────────────────────────────────────────────────────────

function MembersPanel({ community }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const myRole = roleOf(community, me);
  const manager = canManage(community, me);
  const [query, setQuery] = useState('');
  const members = useMemo(() => [...community.members]
    .sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || userOf(state, a.uid).displayName.localeCompare(userOf(state, b.uid).displayName))
    .filter(m => !query || userOf(state, m.uid).displayName.toLowerCase().includes(query.toLowerCase())), [community.members, query, state]);
  const hidden = Math.max(0, community.memberCount - community.members.length);

  const assignable = (target: CommunityRole): CommunityRole[] => {
    if (!myRole || !manager || ROLE_RANK[target] >= ROLE_RANK[myRole]) return [];
    return (['admin', 'moderator', 'member'] as CommunityRole[]).filter(r => ROLE_RANK[r] < ROLE_RANK[myRole]);
  };

  const remove = async (memberId: string) => {
    const u = userOf(state, memberId);
    const ok = await confirm({ title: `Remove ${u.displayName}?`, body: community.privacy === 'private' ? 'They’ll lose access to all channels and need a new invite to return.' : 'They can rejoin later because this community is public.', confirmLabel: 'Remove member', tone: 'danger' });
    if (!ok) return;
    actions.removeMember(community.id, memberId);
    toast(`${u.displayName} removed.`);
  };

  return (
    <div className="stack">
      {manager && community.joinRequests.length > 0 && (
        <Panel title="Join requests" subtitle={`${community.joinRequests.length} waiting for approval`}>
          <ul className="people-rows">
            {community.joinRequests.map(id => {
              const u = userOf(state, id);
              return (
                <li key={id} className="people-row">
                  <button type="button" className="people-row-main" onClick={() => openUser(id)}><Avatar user={u} showStatus /><span><b>{u.displayName}</b><small>@{u.username}</small></span></button>
                  <div className="people-row-actions">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => { actions.resolveJoinRequest(community.id, id, true); toast(`${u.displayName} approved.`); }}><Check size={14} aria-hidden="true" /> Approve</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => { actions.resolveJoinRequest(community.id, id, false); toast('Request declined.', 'info'); }}><X size={14} aria-hidden="true" /> Decline</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}
      <Panel title="Members" subtitle={`${community.memberCount.toLocaleString()} total`}>
        <SearchField value={query} onChange={setQuery} placeholder="Search members" label="Search members" />
        <ul className="people-rows">
          {members.map(m => {
            const u = userOf(state, m.uid);
            const options = assignable(m.role);
            return (
              <li key={m.uid} className="people-row">
                <button type="button" className="people-row-main" onClick={() => openUser(m.uid)}>
                  <Avatar user={u} showStatus />
                  <span><b>{m.uid === me ? 'You' : u.displayName}</b><small>Joined {new Date(m.joinedAt).toLocaleDateString([], { month: 'short', year: 'numeric' })}</small></span>
                </button>
                <div className="people-row-actions">
                  {options.length ? (
                    <label className="role-select">
                      <span className="sr-only">Role for {u.displayName}</span>
                      <select value={m.role} onChange={e => { actions.setMemberRole(community.id, m.uid, e.target.value as CommunityRole); toast(`${u.displayName} is now ${e.target.value === 'admin' ? 'an admin' : `a ${e.target.value}`}.`); }}>
                        {[m.role, ...options.filter(o => o !== m.role)].map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </label>
                  ) : <Pill tone={m.role === 'owner' ? 'purple' : m.role === 'member' ? 'muted' : 'blue'}>{m.role === 'owner' && <Crown size={11} aria-hidden="true" />} {m.role}</Pill>}
                  {options.length > 0 && <button type="button" className="icon-btn" onClick={() => remove(m.uid)} aria-label={`Remove ${u.displayName}`}><UserMinus size={16} /></button>}
                </div>
              </li>
            );
          })}
        </ul>
        {hidden > 0 && !query && <p className="muted small center">+ {compactNumber(hidden)} more members not shown in demo data</p>}
      </Panel>
      {manager && community.pendingInvites.length > 0 && (
        <Panel title="Pending invitations" subtitle="Waiting for a response">
          <div className="chip-row">
            {community.pendingInvites.map(id => <Pill key={id} tone="muted"><Mail size={11} aria-hidden="true" /> {userOf(state, id).displayName}</Pill>)}
          </div>
        </Panel>
      )}
    </div>
  );
}

// ─── About ────────────────────────────────────────────────────────────────────

function AboutPanel({ community }: { community: CommunityView }) {
  const { state } = useStore();
  const owner = userOf(state, community.ownerUid);
  return (
    <div className="about-grid">
      <Panel title="About">
        <p>{community.description}</p>
        <dl className="kv">
          <div><dt>Owner</dt><dd>{owner.displayName}</dd></div>
          <div><dt>Privacy</dt><dd>{community.privacy === 'private' ? 'Private — invite or approval required' : 'Public — anyone can join'}</dd></div>
          <div><dt>Category</dt><dd>{community.category}</dd></div>
          <div><dt>Created</dt><dd>{new Date(community.createdAt).toLocaleDateString()}</dd></div>
        </dl>
      </Panel>
      <Panel title="Community rules">
        {community.rules.length ? <ol className="rules">{community.rules.map((r, i) => <li key={i}>{r}</li>)}</ol> : <p className="muted">No rules yet.</p>}
      </Panel>
      <Panel title={<><Radio size={16} aria-hidden="true" /> Streams</>} subtitle="TikTok, Twitch and YouTube links">
        {community.streamLinks.length ? <div className="stack-sm">{community.streamLinks.map(l => <StreamCard key={l.id} link={l} />)}</div> : <p className="muted">No stream links yet.</p>}
      </Panel>
    </div>
  );
}

// ─── Manage ───────────────────────────────────────────────────────────────────

function ManagePanel({ community }: { community: CommunityView }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const isOwner = community.ownerUid === state.me.uid;
  const [title, setTitle] = useState(community.title);
  const [description, setDescription] = useState(community.description);
  const [privacy, setPrivacy] = useState<CommunityPrivacy>(community.privacy);
  const [icon, setIcon] = useState(community.iconSymbol);
  const [color, setColor] = useState(community.colorScheme);
  const [rules, setRules] = useState(community.rules.join('\n'));
  const [chName, setChName] = useState('');
  const [chKind, setChKind] = useState<ChannelKind>('text');
  const [chDesc, setChDesc] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3) { toast('Name must be at least 3 characters.', 'error'); return; }
    actions.updateCommunity(community.id, { title: title.trim(), description: description.trim(), privacy, iconSymbol: icon, colorScheme: color, rules: rules.split('\n').map(r => r.trim()).filter(Boolean) });
    toast('Community settings saved.');
  };

  const addChannel = (e: FormEvent) => {
    e.preventDefault();
    try {
      actions.addChannel(community.id, { name: chName, kind: chKind, description: chDesc.trim() || 'New channel.' });
      toast(`#${chName.trim().toLowerCase()} created.`);
      setChName(''); setChDesc('');
    } catch (err) {
      toast(errorMessage(err, 'Could not add the channel.'), 'error');
    }
  };

  const removeChannel = async (ch: CommunityChannel) => {
    const ok = await confirm({ title: `Delete #${ch.name}?`, body: 'All posts in this channel will be removed.', confirmLabel: 'Delete channel', tone: 'danger' });
    if (!ok) return;
    actions.removeChannel(community.id, ch.id);
    toast(`#${ch.name} deleted.`);
  };

  const addLink = (e: FormEvent) => {
    e.preventDefault();
    const platform = detectPlatform(linkUrl);
    if (!platform) { toast('Use an https link to TikTok, Twitch or YouTube.', 'error'); return; }
    actions.updateCommunity(community.id, { streamLinks: [...community.streamLinks, { id: uid('link'), platform, url: linkUrl.trim(), label: linkLabel.trim() || `${PLATFORM_LABEL[platform]} stream` }] });
    setLinkUrl(''); setLinkLabel('');
    toast(`${PLATFORM_LABEL[platform]} link added.`);
  };

  const removeCommunity = async () => {
    const ok = await confirm({ title: `Delete ${community.title}?`, body: 'This permanently removes the community, its channels and all posts for every member. This cannot be undone.', confirmLabel: 'Delete community', tone: 'danger' });
    if (!ok) return;
    actions.deleteCommunity(community.id);
    navigate('/communities');
    toast(`${community.title} deleted.`);
  };

  return (
    <div className="stack">
      <Panel title={<><Settings size={16} aria-hidden="true" /> Community settings</>}>
        <form className="stack" onSubmit={save}>
          <label className="field"><span>Name</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={48} /></label>
          <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} rows={3} maxLength={280} /></label>
          <div className="field"><span>Privacy</span><Segmented<CommunityPrivacy> label="Privacy" value={privacy} onChange={setPrivacy} options={[{ value: 'public', label: 'Public', icon: <Globe size={14} aria-hidden="true" /> }, { value: 'private', label: 'Private', icon: <Lock size={14} aria-hidden="true" /> }]} /></div>
          <div className="field"><span>Icon</span><div className="swatch-row" role="radiogroup" aria-label="Icon">{ICONS.map(i => <button key={i} type="button" role="radio" aria-checked={icon === i} className={cx('swatch icon-swatch', icon === i && 'active')} onClick={() => setIcon(i)}>{i}</button>)}</div></div>
          <div className="field"><span>Color</span><div className="swatch-row" role="radiogroup" aria-label="Color">{COLORS.map(c => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={cx('swatch color-swatch', `tone-${c}`, color === c && 'active')} onClick={() => setColor(c)} />)}</div></div>
          <label className="field"><span>Rules <small>(one per line)</small></span><textarea value={rules} onChange={e => setRules(e.target.value)} rows={4} /></label>
          <div className="btn-row end"><button type="submit" className="btn btn-primary">Save changes</button></div>
        </form>
      </Panel>

      <Panel title="Channels" subtitle="#announcements and #general can't be removed">
        <ul className="plain-list">
          {community.channelList.map(ch => (
            <li key={ch.id} className="plain-row">
              <ChannelIcon kind={ch.kind} /> <b>{ch.name}</b> <small className="muted">{ch.description}</small>
              {!['announcements', 'general'].includes(ch.id) && <button type="button" className="icon-btn" onClick={() => removeChannel(ch)} aria-label={`Delete #${ch.name}`}><Trash2 size={15} /></button>}
            </li>
          ))}
        </ul>
        <form className="inline-form" onSubmit={addChannel}>
          <label className="field"><span>New channel</span><input value={chName} onChange={e => setChName(e.target.value)} placeholder="channel-name" maxLength={32} /></label>
          <label className="field"><span>Type</span><select value={chKind} onChange={e => setChKind(e.target.value as ChannelKind)}><option value="text">Text</option><option value="media">Media</option><option value="streams">Streams</option><option value="announcements">Announcements</option></select></label>
          <label className="field grow"><span>Description</span><input value={chDesc} onChange={e => setChDesc(e.target.value)} placeholder="What's it for?" maxLength={80} /></label>
          <button type="submit" className="btn btn-ghost" disabled={chName.trim().length < 2}><Plus size={15} aria-hidden="true" /> Add</button>
        </form>
      </Panel>

      <Panel title={<><Radio size={16} aria-hidden="true" /> Streaming links</>} subtitle="Shown on the About tab">
        {community.streamLinks.length ? (
          <ul className="plain-list">
            {community.streamLinks.map(l => (
              <li key={l.id} className="plain-row">
                <PlatformMark platform={l.platform} /> <b>{l.label}</b> <small className="muted">{PLATFORM_LABEL[l.platform]}</small>
                <button type="button" className="icon-btn" onClick={() => actions.updateCommunity(community.id, { streamLinks: community.streamLinks.filter(x => x.id !== l.id) })} aria-label={`Remove ${l.label}`}><Trash2 size={15} /></button>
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

      {isOwner && (
        <Panel title="Danger zone" className="danger-panel">
          <p className="muted">Deleting the community removes it for all {community.memberCount.toLocaleString()} members.</p>
          <button type="button" className="btn btn-danger" onClick={removeCommunity}><Trash2 size={15} aria-hidden="true" /> Delete community</button>
        </Panel>
      )}
    </div>
  );
}

// ─── Invite ───────────────────────────────────────────────────────────────────

function InviteModal({ community, onClose }: { community: CommunityView; onClose: () => void }) {
  const { state, actions } = useStore();
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const friends = state.friendIds.map(id => state.users[id]).filter(Boolean);
  const unavailable = [...community.members.map(m => m.uid), ...community.pendingInvites];
  const send = () => {
    actions.inviteToCommunity(community.id, selected);
    toast(`Invited ${selected.length} ${selected.length === 1 ? 'friend' : 'friends'} to ${community.title}.`);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Invite to ${community.title}`} size="sm" variant="sheet"
      footer={<><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={send} disabled={!selected.length}><Mail size={15} aria-hidden="true" /> Send {selected.length || ''} invite{selected.length === 1 ? '' : 's'}</button></>}>
      <PeoplePicker multiple label="Friends to invite" people={friends} selected={selected} onChange={setSelected} disabledIds={unavailable} disabledHint="Already a member or invited" emptyText="Add friends to invite them." maxHeight={320} />
    </Modal>
  );
}
