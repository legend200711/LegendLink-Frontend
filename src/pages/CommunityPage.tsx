/**
 * A community's own space: home, general chat, channels, announcements, members,
 * events, photos & videos and settings. Every control writes to Firestore
 * (services/liveHangout.ts) and is permission-checked by firestore.rules.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft, Bookmark, BookmarkCheck, CalendarDays, CalendarPlus, Camera, Crown, Globe, Hash, Home, ImagePlus, Lock, LogOut,
  Megaphone, MessageSquare, MapPin, Pencil, Plus, Settings, Shield, Trash2, UserMinus, UserPlus, Users, Check, X, CornerUpLeft, Clock,
} from 'lucide-react';
import type { ChannelMessage, CommunityEvent, CommunityMediaItem, HangoutChannel, HangoutChannelKind, HangoutCommunity, HangoutMember, HangoutRole, JoinRequest } from '../models';
import { Avatar, EmptyState, Pill, Segmented, Spinner } from '../components/ui';
import { Modal } from '../components/Modal';
import { MediaPickerButton, MediaView } from '../components/Media';
import { PeoplePicker } from '../components/PeoplePicker';
import { Composer, ReactionBar, RichText } from '../components/social';
import { useConfirm, useToast } from '../components/feedback';
import { useOverlays } from '../components/overlays';
import { MeBar } from '../components/Navigation';
import { loadHangout, useStore, userOf } from '../state/store';
import { useHangout } from '../state/hangout';
import { navigate } from '../lib/router';
import { clockTime, cx, dayLabel, errorMessage, timeAgo } from '../lib/util';
import {
  CATEGORIES, CommunityAvatar, ROLE_LABEL, ROLE_RANK, assignableRoles, canRemove, isAdmin, isStaff, useCommunityLive,
} from './communityUi';

type Section = 'home' | 'about' | 'chat' | 'channels' | 'announcements' | 'members' | 'events' | 'media' | 'settings';
/** Community-level pages listed above the channels in the channel sidebar. */
const PLACES: { id: Section; label: string; icon: typeof Home }[] = [
  { id: 'about', label: 'Overview', icon: Home },
  { id: 'events', label: 'Events', icon: CalendarDays },
  { id: 'media', label: 'Photos & Videos', icon: Camera },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'settings', label: 'Community Settings', icon: Settings },
];
const SECTION_IDS: Section[] = ['home', 'about', 'chat', 'channels', 'announcements', 'members', 'events', 'media', 'settings'];

interface Ctx {
  community: HangoutCommunity;
  members: HangoutMember[];
  channels: HangoutChannel[];
  myRole: HangoutRole | null;
}

/** Notify every member except me (announcements, events). Capped to keep writes bounded. */
async function notifyMembers(members: HangoutMember[], me: string, kind: 'community_announcement' | 'community_event', title: string, body: string, route: string) {
  const h = await loadHangout();
  await Promise.all(members.filter(m => m.uid !== me).slice(0, 300).map(m => h.notify(m.uid, kind, title, body, route)));
}

const channelIcon = (ch: HangoutChannel, size = 16) =>
  ch.kind === 'announcements' ? <Megaphone size={size} aria-hidden="true" /> : ch.kind === 'media' ? <Camera size={size} aria-hidden="true" /> : <Hash size={size} aria-hidden="true" />;

/**
 * A community space laid out like a chat server: the channel sidebar (community places,
 * then channels) beside the open channel or page. On phones the sidebar is the community's
 * landing screen and each channel opens full screen with a back button.
 */
export function CommunityPage({ id, section: rawSection, channelId }: { id: string; section?: string; channelId?: string }) {
  const [reload, setReload] = useState(0);
  const live = useCommunityLive(id, reload);
  const section: Section = SECTION_IDS.find(s => s === rawSection) ?? 'home';
  const { community, members, channels, myRole, onlineCount, locked } = live;

  // Resolve which channel (if any) is open.
  const general = channels?.find(c => c.kind === 'text' && c.name === 'general') ?? channels?.find(c => c.kind === 'text');
  const announcements = channels?.find(c => c.kind === 'announcements');
  const openChannel = section === 'chat' ? general : section === 'announcements' ? announcements : section === 'channels' ? (channels?.find(c => c.id === channelId) ?? null) : null;
  const viewing = section !== 'home';
  const channelOpen = !!openChannel;

  // Phones: an open channel is full screen (no top or bottom bar).
  useEffect(() => {
    if (!channelOpen) return;
    document.body.dataset.channelOpen = 'true';
    return () => { delete document.body.dataset.channelOpen; };
  }, [channelOpen]);

  if (community === undefined) return <div className="page center-pad"><Spinner label="Loading community" /></div>;
  if (community === null) {
    return (
      <div className="page">
        <EmptyState icon={<Crown size={26} />} title="Community not found" body="It may have been deleted, or the link is wrong." action={<a className="btn btn-ghost" href="#/communities">Back to communities</a>} />
      </div>
    );
  }

  const memberCount = members?.length ?? 0;
  const ready = !!members && !!channels;
  const ctx: Ctx | null = ready ? { community, members: members!, channels: channels!, myRole } : null;
  const active: string = openChannel ? `ch:${openChannel.id}` : section === 'home' ? 'about' : section;

  return (
    <div className={cx('guild', viewing && 'has-view', channelOpen && 'channel-open')}>
      <aside className="guild-side" aria-label={`${community.title} channels`}>
        <GuildHead community={community} memberCount={memberCount} onlineCount={onlineCount} myRole={myRole} members={members ?? []} onMembershipChange={() => setReload(r => r + 1)} />
        <ChannelNav community={community} channels={channels ?? []} myRole={myRole} active={active} locked={locked && !myRole} />
        <div className="guild-foot"><MeBar /></div>
      </aside>
      <div className="guild-main">
        {viewing && (
          <a href={`#/communities/${community.id}`} className="guild-back"><ArrowLeft size={18} aria-hidden="true" /><CommunityAvatar community={community} size="sm" /><span>{community.title}</span></a>
        )}
        {locked && !myRole ? (
          <>
            <CommunityHero community={community} memberCount={memberCount} onlineCount={onlineCount} myRole={myRole} />
            <LockedView community={community} onJoined={() => setReload(r => r + 1)} />
          </>
        ) : !ctx ? (
          <div className="center-pad"><Spinner label="Loading" /></div>
        ) : openChannel ? (
          <div className="guild-channel">
            <ChannelView ctx={ctx} channel={openChannel} />
            <MemberColumn ctx={ctx} />
          </div>
        ) : (section === 'chat' || section === 'announcements') ? (
          <NoChannel ctx={ctx} kind={section === 'chat' ? 'text' : 'announcements'} />
        ) : section === 'channels' ? (
          <EmptyState icon={<Hash size={24} />} title={channelId ? 'Channel not found' : 'Pick a channel'} body={channelId ? 'It may have been deleted.' : 'Choose a channel from the list to read and post.'} />
        ) : (
          <div className="guild-page">
            {(section === 'home' || section === 'about') && <><CommunityHero community={community} memberCount={memberCount} onlineCount={onlineCount} myRole={myRole} /><CommunityHome ctx={ctx} /></>}
            {section === 'members' && <MembersSection ctx={ctx} />}
            {section === 'events' && <EventsSection ctx={ctx} />}
            {section === 'media' && <MediaSection ctx={ctx} />}
            {section === 'settings' && <SettingsSection ctx={ctx} />}
          </div>
        )}
      </div>
    </div>
  );
}

/** Community places, then channels (admins can add, edit and delete channels here). */
function ChannelNav({ community, channels, myRole, active, locked }: { community: HangoutCommunity; channels: HangoutChannel[]; myRole: HangoutRole | null; active: string; locked: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [editor, setEditor] = useState<{ channel?: HangoutChannel } | null>(null);
  const base = `#/communities/${community.id}`;

  const remove = async (ch: HangoutChannel) => {
    const ok = await confirm({ title: `Delete #${ch.name}?`, body: 'All of its messages are deleted too. This can’t be undone.', confirmLabel: 'Delete channel', tone: 'danger' });
    if (!ok) return;
    try {
      await (await loadHangout()).deleteChannel(community.id, ch.id);
      toast(`#${ch.name} deleted.`);
      if (active === `ch:${ch.id}`) navigate(`/communities/${community.id}`);
    } catch (err) { toast(errorMessage(err, 'Could not delete the channel.'), 'error'); }
  };

  return (
    <nav className="channel-nav">
      <ul className="guild-places">
        {PLACES.map(p => {
          const Icon = p.icon;
          const on = active === p.id;
          return (
            <li key={p.id}>
              <a href={`${base}/${p.id}`} className={cx('guild-link', on && 'active')} aria-current={on ? 'page' : undefined}>
                <Icon size={17} aria-hidden="true" /><span>{p.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {!locked && (
        <>
          <div className="guild-group">
            <span>Channels</span>
            {isAdmin(myRole) && <button type="button" className="icon-btn" onClick={() => setEditor({})} aria-label="Create channel" title="Create channel"><Plus size={16} /></button>}
          </div>
          <ul className="guild-channels">
            {channels.map(ch => {
              const on = active === `ch:${ch.id}`;
              return (
                <li key={ch.id} className={cx('channel-item', on && 'active')}>
                  <a href={`${base}/channels/${ch.id}`} aria-current={on ? 'page' : undefined} title={ch.description || undefined}>
                    {channelIcon(ch)}<span><b>{ch.name}</b></span>
                  </a>
                  {isAdmin(myRole) && (
                    <span className="channel-tools">
                      <button type="button" className="icon-btn" onClick={() => setEditor({ channel: ch })} aria-label={`Edit #${ch.name}`}><Pencil size={14} /></button>
                      <button type="button" className="icon-btn" onClick={() => remove(ch)} aria-label={`Delete #${ch.name}`}><Trash2 size={14} /></button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {!channels.length && <p className="muted-line">No channels yet.</p>}
        </>
      )}
      {editor && <ChannelEditor community={community} channel={editor.channel} position={channels.length} onClose={() => setEditor(null)} />}
    </nav>
  );
}

/** Online / offline member list beside a channel (wide screens). */
function MemberColumn({ ctx }: { ctx: Ctx }) {
  const { state } = useStore();
  const { openUser } = useOverlays();
  const me = state.me.uid;
  const people = ctx.members.map(m => ({ m, u: m.uid === me ? state.me : userOf(state, m.uid) }));
  const online = people.filter(p => p.u.uid === me || p.u.status !== 'offline');
  const offline = people.filter(p => !(p.u.uid === me || p.u.status !== 'offline'));
  const row = ({ m, u }: typeof people[number]) => (
    <li key={m.uid}>
      <button type="button" className="member-mini" onClick={() => (m.uid === me ? navigate('/profile') : openUser(m.uid))}>
        <Avatar user={u} framed size="sm" showStatus />
        <span><b>{u.displayName}</b>{m.role !== 'member' && <small>{ROLE_LABEL[m.role]}</small>}</span>
      </button>
    </li>
  );
  return (
    <aside className="member-column" aria-label="Members">
      <h3>Online — {online.length}</h3>
      <ul>{online.map(row)}</ul>
      {offline.length > 0 && <><h3>Offline — {offline.length}</h3><ul className="dim">{offline.map(row)}</ul></>}
    </aside>
  );
}

function NoChannel({ ctx, kind }: { ctx: Ctx; kind: HangoutChannelKind }) {
  return (
    <EmptyState
      icon={kind === 'announcements' ? <Megaphone size={24} /> : <Hash size={24} />}
      title={kind === 'announcements' ? 'No announcements channel' : 'No chat channel'}
      body={isAdmin(ctx.myRole) ? 'Create one under Channels.' : 'The community team hasn’t set one up yet.'}
    />
  );
}

/* ── Channel sidebar head: identity + join / request / leave ──────────────── */

function GuildHead({ community, memberCount, onlineCount, myRole, members, onMembershipChange }: {
  community: HangoutCommunity; memberCount: number; onlineCount: number; myRole: HangoutRole | null; members: HangoutMember[]; onMembershipChange: () => void;
}) {
  const { state } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState<boolean | null>(null);
  const invited = hang.invites.some(i => i.communityId === community.id);

  useEffect(() => {
    if (myRole || community.privacy !== 'private') { setRequested(false); return; }
    loadHangout().then(h => h.hasPendingJoinRequest(community.id)).then(setRequested).catch(() => setRequested(false));
  }, [community.id, community.privacy, myRole]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (err) { toast(errorMessage(err, 'Something went wrong.'), 'error'); } finally { setBusy(false); }
  };

  const join = () => run(async () => {
    const h = await loadHangout();
    await h.joinCommunity(community.id);
    hang.setMyRole(community.id, 'member');
    onMembershipChange();
    h.notify(community.ownerUid, 'community_join', `${state.me.displayName} joined ${community.title}`, 'Say hello in General Chat.', `/communities/${community.id}/members`);
    toast(`Welcome to ${community.title}!`);
  });
  const request = () => run(async () => {
    const h = await loadHangout();
    await h.requestToJoin(community.id);
    setRequested(true);
    const admins = members.filter(m => isAdmin(m.role));
    const targets = admins.length ? admins.map(a => a.uid) : [community.ownerUid];
    await Promise.all(targets.map(uid => h.notify(uid, 'community_join', `${state.me.displayName} asked to join ${community.title}`, 'Review the request in Members.', `/communities/${community.id}/members`)));
    toast('Request sent. You’ll get access once it’s approved.');
  });
  const cancel = () => run(async () => {
    await (await loadHangout()).cancelJoinRequest(community.id);
    setRequested(false);
  });
  const leave = async () => {
    const ok = await confirm({ title: `Leave ${community.title}?`, body: community.privacy === 'private' ? 'You’ll need a new invitation or approval to come back.' : 'You can join again any time.', confirmLabel: 'Leave', tone: 'danger' });
    if (!ok) return;
    run(async () => {
      await (await loadHangout()).leaveCommunity(community.id);
      hang.setMyRole(community.id, null);
      onMembershipChange();
      toast(`You left ${community.title}.`);
    });
  };

  return (
    <header className="guild-head">
      <div className="guild-banner" style={community.bannerUrl ? { backgroundImage: `url("${community.bannerUrl}")` } : undefined} />
      <div className="guild-id">
        <CommunityAvatar community={community} size="md" />
        <div>
          <h2>{community.title}</h2>
          <small>{community.privacy === 'private' ? <Lock size={11} aria-hidden="true" /> : <Globe size={11} aria-hidden="true" />} {memberCount} {memberCount === 1 ? 'member' : 'members'} · {onlineCount} online</small>
        </div>
        {myRole && myRole !== 'owner' && (
          <button type="button" className="icon-btn" onClick={leave} disabled={busy} aria-label={`Leave ${community.title}`} title="Leave community"><LogOut size={16} /></button>
        )}
      </div>
      {!myRole && (
        community.privacy === 'public' || invited ? (
          <button type="button" className="btn btn-primary btn-block" onClick={join} disabled={busy}>{busy ? <Spinner size={15} label="Joining" /> : <Plus size={16} aria-hidden="true" />} Join community</button>
        ) : requested ? (
          <button type="button" className="btn btn-ghost btn-block" onClick={cancel} disabled={busy}><Clock size={16} aria-hidden="true" /> Requested · Cancel</button>
        ) : (
          <button type="button" className="btn btn-primary btn-block" onClick={request} disabled={busy || requested === null}><Lock size={16} aria-hidden="true" /> Request to join</button>
        )
      )}
    </header>
  );
}

/** Banner + identity shown on the Overview page. */
function CommunityHero({ community, memberCount, onlineCount, myRole }: { community: HangoutCommunity; memberCount: number; onlineCount: number; myRole: HangoutRole | null }) {
  return (
    <header className="community-hero">
      <div className="ch-banner" style={community.bannerUrl ? { backgroundImage: `url("${community.bannerUrl}")` } : undefined} />
      <div className="ch-main">
        <CommunityAvatar community={community} size="xl" />
        <div className="ch-text">
          <h1>{community.title}</h1>
          <p>{community.description || 'No description yet.'}</p>
          <div className="ch-stats">
            <span><Users size={14} aria-hidden="true" /> <b>{memberCount}</b> {memberCount === 1 ? 'member' : 'members'}</span>
            <span><span className="live-dot" aria-hidden="true" /> <b>{onlineCount}</b> online</span>
            <span>{community.privacy === 'private' ? <><Lock size={14} aria-hidden="true" /> Private</> : <><Globe size={14} aria-hidden="true" /> Public</>}</span>
            <Pill tone="muted">{community.category}</Pill>
            {myRole && <Pill tone="blue">{ROLE_LABEL[myRole]}</Pill>}
          </div>
        </div>
      </div>
    </header>
  );
}

function LockedView({ community, onJoined: _onJoined }: { community: HangoutCommunity; onJoined: () => void }) {
  return (
    <div className="locked-view">
      <EmptyState icon={<Lock size={26} />} title="This community is private" body="Its chat, channels, members, events and media are visible to members only. Ask to join, or get an invitation from an admin." />
      {community.rules.length > 0 && (
        <section className="card">
          <h2 className="card-title"><Shield size={16} aria-hidden="true" /> Community rules</h2>
          <ol className="rules-list">{community.rules.map((r, i) => <li key={i}>{r}</li>)}</ol>
        </section>
      )}
    </div>
  );
}

/* ── Community home: about, announcements, events, activity, media ────────── */

function CommunityHome({ ctx }: { ctx: Ctx }) {
  const { community, channels, members, myRole } = ctx;
  const { state } = useStore();
  const [activity, setActivity] = useState<ChannelMessage[] | null>(null);
  const [news, setNews] = useState<ChannelMessage[] | null>(null);
  const [events, setEvents] = useState<CommunityEvent[]>([]);
  const [media, setMedia] = useState<CommunityMediaItem[]>([]);
  const textChannels = channels.filter(c => c.kind !== 'announcements').slice(0, 6);
  const announce = channels.find(c => c.kind === 'announcements');
  const key = textChannels.map(c => c.id).join(',');

  useEffect(() => {
    let disposed = false;
    const unsubs: (() => void)[] = [];
    const buckets = new Map<string, ChannelMessage[]>();
    loadHangout().then(h => {
      if (disposed) return;
      if (!textChannels.length) setActivity([]);
      textChannels.forEach(ch => unsubs.push(h.subscribeChannelMessages(community.id, ch.id, list => {
        buckets.set(ch.id, list);
        setActivity(Array.from(buckets.values()).flat().sort((a, b) => b.createdAt - a.createdAt).slice(0, 12));
      }, 12)));
      if (announce) unsubs.push(h.subscribeChannelMessages(community.id, announce.id, list => setNews(list.slice(-3).reverse()), 3));
      else setNews([]);
      unsubs.push(h.subscribeEvents(community.id, setEvents));
      unsubs.push(h.subscribeCommunityMedia(community.id, setMedia, 8));
    });
    return () => { disposed = true; unsubs.forEach(u => u()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [community.id, key, announce?.id]);

  const upcoming = events.filter(e => e.startsAt >= Date.now() - 3_600_000).slice(0, 3);
  const channelName = (id: string) => channels.find(c => c.id === id)?.name ?? 'channel';
  const base = `#/communities/${community.id}`;

  return (
    <div className="community-home">
      <div className="ch-col">
        <section className="card">
          <header className="card-head"><h2 className="card-title"><Megaphone size={16} aria-hidden="true" /> Announcements</h2></header>
          {news === null ? <Spinner label="Loading" /> : news.length ? (
            <ul className="mini-feed">{news.map(m => (
              <li key={m.id} className="announce-item">
                <Avatar user={userOf(state, m.authorId)} size="sm" />
                <div><b>{userOf(state, m.authorId).displayName}</b> <small>{timeAgo(m.createdAt)}</small>{m.text && <p><RichText text={m.text} /></p>}{m.mediaUrl && m.mediaKind && <MediaView url={m.mediaUrl} kind={m.mediaKind} compact />}</div>
              </li>
            ))}</ul>
          ) : <p className="muted-line">{isStaff(myRole) ? 'Post the first announcement for your members.' : 'No announcements yet.'}</p>}
        </section>

        <section className="card">
          <header className="card-head"><h2 className="card-title"><MessageSquare size={16} aria-hidden="true" /> Community activity</h2></header>
          {activity === null ? <Spinner label="Loading" /> : activity.length ? (
            <ul className="mini-feed">{activity.map(m => (
              <li key={m.id}>
                <a href={`${base}/channels/${m.channelId}`} className="activity-item">
                  <Avatar user={userOf(state, m.authorId)} size="sm" />
                  <span><b>{userOf(state, m.authorId).displayName}</b> in <b>#{channelName(m.channelId)}</b> <small>· {timeAgo(m.createdAt)}</small><br />
                    <span className="muted">{m.text ? m.text.slice(0, 140) : m.mediaKind === 'video' ? 'Shared a video' : m.mediaKind === 'audio' ? 'Shared audio' : 'Shared a photo'}</span></span>
                </a>
              </li>
            ))}</ul>
          ) : <p className="muted-line">It’s quiet here. Start the conversation in General Chat.</p>}
        </section>
      </div>

      <div className="ch-col">
        <section className="card">
          <h2 className="card-title"><Shield size={16} aria-hidden="true" /> About</h2>
          <p className="about-text">{community.description || 'No description yet.'}</p>
          <dl className="about-list">
            <div><dt>Members</dt><dd>{members.length}</dd></div>
            <div><dt>Privacy</dt><dd>{community.privacy === 'private' ? 'Private' : 'Public'}</dd></div>
            <div><dt>Created</dt><dd>{dayLabel(community.createdAt)}</dd></div>
            <div><dt>Owner</dt><dd>{userOf(state, community.ownerUid).displayName}</dd></div>
          </dl>
          {community.rules.length > 0 && <><h3 className="sub-title">Rules</h3><ol className="rules-list">{community.rules.map((r, i) => <li key={i}>{r}</li>)}</ol></>}
        </section>

        <section className="card">
          <header className="card-head"><h2 className="card-title"><CalendarDays size={16} aria-hidden="true" /> Upcoming events</h2></header>
          {upcoming.length ? <ul className="mini-feed">{upcoming.map(e => <li key={e.id}><EventMini e={e} /></li>)}</ul> : <p className="muted-line">No upcoming events.</p>}
        </section>

        <section className="card">
          <header className="card-head"><h2 className="card-title"><Camera size={16} aria-hidden="true" /> Shared media</h2></header>
          {media.length ? <div className="media-grid small">{media.slice(0, 6).map(m => <MediaView key={m.id} url={m.url} kind={m.kind} compact />)}</div> : <p className="muted-line">No photos or videos yet.</p>}
        </section>
      </div>
    </div>
  );
}

function EventMini({ e }: { e: CommunityEvent }) {
  const d = new Date(e.startsAt);
  return (
    <div className="event-mini">
      <span className="event-date"><b>{d.getDate()}</b><small>{d.toLocaleString(undefined, { month: 'short' })}</small></span>
      <span><b>{e.title}</b><small>{clockTime(e.startsAt)}{e.location ? ` · ${e.location}` : ''} · {e.goingIds.length} going</small></span>
    </div>
  );
}

/* ── Channel conversation ─────────────────────────────────────────────────── */

function ChannelView({ ctx, channel }: { ctx: Ctx; channel: HangoutChannel }) {
  const { community, members, myRole } = ctx;
  const { state } = useStore();
  const hang = useHangout();
  const toast = useToast();
  const confirm = useConfirm();
  const [messages, setMessages] = useState<ChannelMessage[] | null>(null);
  const [replyTo, setReplyTo] = useState<ChannelMessage | null>(null);
  const [editing, setEditing] = useState<ChannelMessage | null>(null);
  const [editText, setEditText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const me = state.me.uid;
  const canPost = !!myRole && (channel.kind !== 'announcements' || isStaff(myRole));

  useEffect(() => {
    let disposed = false;
    let unsub = () => {};
    setMessages(null);
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeChannelMessages(community.id, channel.id, setMessages, 150, () => setMessages([])); });
    return () => { disposed = true; unsub(); };
  }, [community.id, channel.id]);

  // Load profiles of authors not already known (non-members who left, etc.).
  const { actions } = useStore();
  const authorKey = Array.from(new Set((messages ?? []).map(m => m.authorId))).sort().join(',');
  useEffect(() => { if (authorKey) actions.ensureProfiles(authorKey.split(',')).catch(() => {}); }, [authorKey, actions]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages?.length]);

  const byId = useMemo(() => new Map((messages ?? []).map(m => [m.id, m])), [messages]);
  const route = `/communities/${community.id}/channels/${channel.id}`;

  const send = async ({ text, file }: { text: string; file?: File }, onProgress: (p: number) => void) => {
    const h = await loadHangout();
    await h.sendChannelMessage(community, channel, { text, file, replyToId: replyTo?.id }, { onProgress });
    const title = `${state.me.displayName} in ${community.title} #${channel.name}`;
    if (replyTo && replyTo.authorId !== me) h.notify(replyTo.authorId, 'reply', `${state.me.displayName} replied to you in #${channel.name}`, text || 'Sent media', route);
    if (text) h.notifyMentions(text, h.uidForUsername, title, route).catch(() => {});
    if (channel.kind === 'announcements') notifyMembers(members, me, 'community_announcement', `New announcement in ${community.title}`, text || 'Shared media', `/communities/${community.id}/announcements`).catch(() => {});
    setReplyTo(null);
  };

  const react = async (m: ChannelMessage, emoji: string) => {
    try {
      const h = await loadHangout();
      const added = await h.toggleChannelReaction(community.id, m, emoji);
      if (added && m.authorId !== me) h.notify(m.authorId, 'reaction', `${state.me.displayName} reacted ${emoji} in #${channel.name}`, m.text?.slice(0, 120) ?? 'Your media', route);
    } catch (err) { toast(errorMessage(err, 'Reaction failed.'), 'error'); }
  };

  const remove = async (m: ChannelMessage) => {
    const ok = await confirm({ title: 'Delete this message?', body: 'It will be removed for everyone.', confirmLabel: 'Delete', tone: 'danger' });
    if (!ok) return;
    try { await (await loadHangout()).deleteChannelMessage(community.id, m); } catch (err) { toast(errorMessage(err, 'Could not delete.'), 'error'); }
  };

  const saveEdit = async () => {
    if (!editing) return;
    try { await (await loadHangout()).editChannelMessage(community.id, editing, editText); setEditing(null); }
    catch (err) { toast(errorMessage(err, 'Could not edit.'), 'error'); }
  };

  const save = async (m: ChannelMessage) => {
    try {
      const added = await hang.toggleSaved({
        id: `cm_${community.id}_${m.id}`, kind: 'community-message', authorId: m.authorId, text: m.text, mediaUrl: m.mediaUrl, mediaKind: m.mediaKind,
        context: `${community.title} · #${channel.name}`, route, createdAt: m.createdAt,
      });
      toast(added ? 'Saved.' : 'Removed from Saved.');
    } catch (err) { toast(errorMessage(err, 'Could not save.'), 'error'); }
  };

  return (
    <section className="channel-view" aria-label={`#${channel.name}`}>
      <header className="channel-head">
        <span className="channel-icon">{channel.kind === 'announcements' ? <Megaphone size={18} aria-hidden="true" /> : channel.kind === 'media' ? <Camera size={18} aria-hidden="true" /> : <Hash size={18} aria-hidden="true" />}</span>
        <div><h2>{channel.name}</h2>{channel.description && <p>{channel.description}</p>}</div>
      </header>
      <div className="channel-stream" aria-live="polite">
        {messages === null ? <div className="center-pad"><Spinner label="Loading messages" /></div> : !messages.length ? (
          <EmptyState compact icon={<Hash size={22} />} title={`Welcome to #${channel.name}`} body={canPost ? 'Be the first to post here.' : channel.kind === 'announcements' ? 'Announcements from the community team will appear here.' : 'Join the community to post.'} />
        ) : messages.map((m, i) => {
          const prev = messages[i - 1];
          const grouped = prev && prev.authorId === m.authorId && m.createdAt - prev.createdAt < 5 * 60_000 && !m.replyToId;
          const author = userOf(state, m.authorId);
          const parent = m.replyToId ? byId.get(m.replyToId) : undefined;
          const mine = m.authorId === me;
          const saved = hang.savedIds.has(`cm_${community.id}_${m.id}`);
          return (
            <article key={m.id} className={cx('cmsg', grouped && 'grouped', mine && 'mine')}>
              {!grouped ? <Avatar user={author} framed size="md" /> : <span className="cmsg-gutter" aria-hidden="true">{clockTime(m.createdAt)}</span>}
              <div className="cmsg-body">
                {!grouped && <header><b>{author.displayName}</b>{ROLE_BADGE(members.find(x => x.uid === m.authorId)?.role)}<time>{dayLabel(m.createdAt)} {clockTime(m.createdAt)}</time></header>}
                {parent && <div className="cmsg-reply"><CornerUpLeft size={12} aria-hidden="true" /> {userOf(state, parent.authorId).displayName}: {parent.text?.slice(0, 80) ?? 'Media'}</div>}
                {editing?.id === m.id ? (
                  <div className="edit-row">
                    <input value={editText} onChange={e => setEditText(e.target.value)} aria-label="Edit message" autoFocus onKeyDown={e => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') setEditing(null); }} />
                    <button type="button" className="btn btn-primary btn-sm" onClick={saveEdit}>Save</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>Cancel</button>
                  </div>
                ) : m.text && <p className="cmsg-text"><RichText text={m.text} />{m.editedAt && <small className="edited"> (edited)</small>}</p>}
                {m.mediaUrl && m.mediaKind && <MediaView url={m.mediaUrl} kind={m.mediaKind} className="cmsg-media" />}
                <ReactionBar reactions={m.reactions} me={me} onToggle={e => react(m, e)} nameOf={u => userOf(state, u).displayName} disabled={!myRole} />
              </div>
              <div className="cmsg-tools">
                {canPost && <button type="button" className="icon-btn" onClick={() => setReplyTo(m)} aria-label="Reply" title="Reply"><CornerUpLeft size={15} /></button>}
                <button type="button" className={cx('icon-btn', saved && 'active')} onClick={() => save(m)} aria-label={saved ? 'Remove from Saved' : 'Save'} title={saved ? 'Saved' : 'Save'}>{saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />}</button>
                {mine && m.text && <button type="button" className="icon-btn" onClick={() => { setEditing(m); setEditText(m.text ?? ''); }} aria-label="Edit" title="Edit"><Pencil size={15} /></button>}
                {(mine || isStaff(myRole)) && <button type="button" className="icon-btn" onClick={() => remove(m)} aria-label="Delete" title="Delete"><Trash2 size={15} /></button>}
              </div>
            </article>
          );
        })}
        <div ref={endRef} />
      </div>
      <Composer
        placeholder={`Message #${channel.name}`}
        onSubmit={send}
        disabled={!canPost}
        disabledText={!myRole ? 'Join the community to post.' : 'Only owners, admins and moderators can post announcements.'}
        replyTo={replyTo ? { name: userOf(state, replyTo.authorId).displayName, text: replyTo.text?.slice(0, 80) ?? 'Media' } : null}
        onCancelReply={() => setReplyTo(null)}
      />
    </section>
  );
}

function ROLE_BADGE(role?: HangoutRole) {
  if (!role || role === 'member') return null;
  return <span className={cx('role-badge', `role-${role}`)}>{ROLE_LABEL[role]}</span>;
}

/* ── Channels: list + manage + view ──────────────────────────────────────── */

function ChannelEditor({ community, channel, position, onClose }: { community: HangoutCommunity; channel?: HangoutChannel; position: number; onClose: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(channel?.name ?? '');
  const [description, setDescription] = useState(channel?.description ?? '');
  const [kind, setKind] = useState<HangoutChannelKind>(channel?.kind ?? 'text');
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (name.trim().length < 2) { toast('Channel name needs at least 2 characters.', 'error'); return; }
    setBusy(true);
    try {
      const h = await loadHangout();
      if (channel) await h.updateChannel(community.id, channel.id, { name, description });
      else {
        const id = await h.createChannel(community.id, { name, description, kind }, position);
        navigate(`/communities/${community.id}/channels/${id}`);
      }
      toast(channel ? 'Channel updated.' : 'Channel created.');
      onClose();
    } catch (err) { toast(errorMessage(err, 'Could not save the channel.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={channel ? `Edit #${channel.name}` : 'New channel'} dismissible={!busy}
      footer={<div className="btn-row end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <Spinner size={14} label="Saving" />} Save</button></div>}>
      <div className="form-grid">
        <label className="field"><span>Name</span><input value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="e.g. clips" autoFocus /></label>
        <label className="field"><span>Description</span><input value={description} onChange={e => setDescription(e.target.value)} maxLength={200} placeholder="What’s this channel for?" /></label>
        {!channel && (
          <div className="field"><span>Type</span>
            <Segmented label="Channel type" value={kind} onChange={setKind} options={[
              { value: 'text', label: 'Chat', icon: <Hash size={14} aria-hidden="true" /> },
              { value: 'announcements', label: 'Announcements', icon: <Megaphone size={14} aria-hidden="true" /> },
              { value: 'media', label: 'Media', icon: <Camera size={14} aria-hidden="true" /> },
            ]} />
          </div>
        )}
      </div>
    </Modal>
  );
}

/* ── Members & roles ──────────────────────────────────────────────────────── */

function MembersSection({ ctx }: { ctx: Ctx }) {
  const { community, members, myRole } = ctx;
  const { state } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const { openUser } = useOverlays();
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const me = state.me.uid;

  useEffect(() => {
    if (!isAdmin(myRole) || community.privacy !== 'private') { setRequests([]); return; }
    let unsub = () => {};
    let disposed = false;
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeJoinRequests(community.id, setRequests); });
    return () => { disposed = true; unsub(); };
  }, [community.id, community.privacy, myRole]);

  const { actions } = useStore();
  const reqKey = requests.map(r => r.uid).join(',');
  useEffect(() => { if (reqKey) actions.ensureProfiles(reqKey.split(',')).catch(() => {}); }, [reqKey, actions]);

  const run = async (key: string, fn: () => Promise<void>, ok?: string) => {
    setBusy(key);
    try { await fn(); if (ok) toast(ok); } catch (err) { toast(errorMessage(err, 'That didn’t work.'), 'error'); } finally { setBusy(''); }
  };

  const sorted = [...members].sort((a, b) => ROLE_RANK[b.role] - ROLE_RANK[a.role] || userOf(state, a.uid).displayName.localeCompare(userOf(state, b.uid).displayName));
  const groups: { role: HangoutRole; label: string }[] = [
    { role: 'owner', label: 'Owner' }, { role: 'admin', label: 'Admins' }, { role: 'moderator', label: 'Moderators' }, { role: 'member', label: 'Members' },
  ];

  return (
    <div className="members-section">
      <header className="section-head">
        <div><h2>Members</h2><p>{members.length} {members.length === 1 ? 'member' : 'members'} · {members.filter(m => m.uid === me || userOf(state, m.uid).status !== 'offline').length} online</p></div>
        {isAdmin(myRole) && <button type="button" className="btn btn-primary" onClick={() => setInviteOpen(true)}><UserPlus size={16} aria-hidden="true" /> Invite people</button>}
      </header>

      {requests.length > 0 && (
        <section className="card">
          <h3 className="card-title"><Clock size={16} aria-hidden="true" /> Join requests ({requests.length})</h3>
          <ul className="list-card flat">
            {requests.map(r => {
              const u = userOf(state, r.uid);
              return (
                <li key={r.uid} className="list-row">
                  <Avatar user={u} framed size="md" />
                  <span className="list-text"><b>{u.displayName}</b><small>@{u.username} · asked {timeAgo(r.createdAt)} ago</small></span>
                  <span className="btn-row">
                    <button type="button" className="btn btn-primary btn-sm" disabled={!!busy} onClick={() => run(`a${r.uid}`, async () => {
                      const h = await loadHangout();
                      await h.approveJoinRequest(community.id, r.uid);
                      h.notify(r.uid, 'community_join', `You’re in! ${community.title} approved your request`, 'Say hello in General Chat.', `/communities/${community.id}`);
                    }, `${u.displayName} approved.`)}><Check size={14} aria-hidden="true" /> Approve</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => run(`d${r.uid}`, async () => (await loadHangout()).cancelJoinRequest(community.id, r.uid), 'Request declined.')}><X size={14} aria-hidden="true" /> Decline</button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {groups.map(g => {
        const list = sorted.filter(m => m.role === g.role);
        if (!list.length) return null;
        return (
          <section key={g.role} className="card">
            <h3 className="card-title">{g.label} <span className="muted">· {list.length}</span></h3>
            <ul className="list-card flat">
              {list.map(m => {
                const u = m.uid === me ? state.me : userOf(state, m.uid);
                const roles = assignableRoles(myRole, m.role).filter(r => r !== m.role);
                const removable = m.uid !== me && canRemove(myRole, m.role);
                return (
                  <li key={m.uid} className="list-row">
                    <button type="button" className="list-main" onClick={() => (m.uid === me ? navigate('/profile') : openUser(m.uid))}>
                      <Avatar user={u} framed size="md" showStatus />
                      <span className="list-text"><b>{u.displayName}{m.uid === me && ' (you)'}</b><small>@{u.username} · joined {dayLabel(m.joinedAt)}</small></span>
                    </button>
                    {ROLE_BADGE(m.role)}
                    {m.uid !== me && (roles.length > 0 || removable) && (
                      <span className="btn-row">
                        {roles.length > 0 && (
                          <label className="role-select">
                            <span className="sr-only">Role for {u.displayName}</span>
                            <select value={m.role} disabled={!!busy} onChange={e => {
                              const role = e.target.value as Exclude<HangoutRole, 'owner'>;
                              run(`r${m.uid}`, async () => (await loadHangout()).setMemberRole(community.id, m.uid, role), `${u.displayName} is now ${ROLE_LABEL[role].toLowerCase()}.`);
                            }}>
                              <option value={m.role}>{ROLE_LABEL[m.role]}</option>
                              {roles.map(r => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                            </select>
                          </label>
                        )}
                        {removable && (
                          <button type="button" className="icon-btn danger-text" disabled={!!busy} aria-label={`Remove ${u.displayName}`} title="Remove from community" onClick={async () => {
                            const ok = await confirm({ title: `Remove ${u.displayName}?`, body: `They’ll lose access to ${community.title}${community.privacy === 'public' ? ' until they join again' : ''}.`, confirmLabel: 'Remove', tone: 'danger' });
                            if (ok) run(`x${m.uid}`, async () => (await loadHangout()).removeMember(community.id, m.uid), `${u.displayName} removed.`);
                          }}><UserMinus size={16} /></button>
                        )}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <section className="card permissions-card">
        <h3 className="card-title"><Shield size={16} aria-hidden="true" /> What each role can do</h3>
        <ul className="perm-list">
          <li><b>Owner</b> Everything, including appointing admins and deleting the community.</li>
          <li><b>Admin</b> Edit the community, manage channels, invite, approve requests, appoint moderators, remove moderators and members.</li>
          <li><b>Moderator</b> Post announcements, create events, delete messages, remove members.</li>
          <li><b>Member</b> Chat in channels, react, RSVP to events, share media.</li>
        </ul>
      </section>
      {inviteOpen && <InviteModal community={community} members={members} onClose={() => setInviteOpen(false)} />}
    </div>
  );
}

function InviteModal({ community, members, onClose }: { community: HangoutCommunity; members: HangoutMember[]; onClose: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const memberIds = new Set(members.map(m => m.uid));
  const people = state.friendIds.map(id => userOf(state, id));
  const send = async () => {
    setBusy(true);
    try {
      const h = await loadHangout();
      await Promise.all(selected.map(uid => h.inviteToCommunity(community, uid)));
      toast(`Invited ${selected.length} ${selected.length === 1 ? 'person' : 'people'}.`);
      onClose();
    } catch (err) { toast(errorMessage(err, 'Could not send invitations.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={`Invite to ${community.title}`} subtitle="Invited friends see the invitation in Notifications and Communities." dismissible={!busy}
      footer={<div className="btn-row end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={send} disabled={busy || !selected.length}>{busy && <Spinner size={14} label="Inviting" />} Invite {selected.length || ''}</button></div>}>
      <PeoplePicker people={people} selected={selected} onChange={setSelected} multiple label="Friends" disabledIds={Array.from(memberIds)} disabledHint="Already a member" emptyText="Add friends first, then invite them here." />
    </Modal>
  );
}

/* ── Events ───────────────────────────────────────────────────────────────── */

function EventsSection({ ctx }: { ctx: Ctx }) {
  const { community, members, myRole } = ctx;
  const { state } = useStore();
  const toast = useToast();
  const confirm = useConfirm();
  const [events, setEvents] = useState<CommunityEvent[] | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const me = state.me.uid;

  useEffect(() => {
    let unsub = () => {};
    let disposed = false;
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeEvents(community.id, setEvents); });
    return () => { disposed = true; unsub(); };
  }, [community.id]);

  const now = Date.now();
  const upcoming = (events ?? []).filter(e => e.startsAt >= now - 3_600_000);
  const past = (events ?? []).filter(e => e.startsAt < now - 3_600_000).reverse();

  const rsvp = async (e: CommunityEvent) => {
    try { await (await loadHangout()).setRsvp(community.id, e.id, !e.goingIds.includes(me)); }
    catch (err) { toast(errorMessage(err, 'Could not update your RSVP.'), 'error'); }
  };
  const remove = async (e: CommunityEvent) => {
    const ok = await confirm({ title: `Cancel “${e.title}”?`, body: 'The event is deleted for everyone.', confirmLabel: 'Delete event', tone: 'danger' });
    if (ok) (await loadHangout()).deleteEvent(community.id, e.id).catch(err => toast(errorMessage(err, 'Could not delete.'), 'error'));
  };

  const card = (e: CommunityEvent) => {
    const d = new Date(e.startsAt);
    const going = e.goingIds.includes(me);
    return (
      <article key={e.id} className="event-card">
        <span className="event-date big"><b>{d.getDate()}</b><small>{d.toLocaleString(undefined, { month: 'short' })}</small></span>
        <div className="event-info">
          <h3>{e.title}</h3>
          <p className="event-when"><Clock size={13} aria-hidden="true" /> {d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{e.location && <><MapPin size={13} aria-hidden="true" /> {e.location}</>}</p>
          {e.description && <p>{e.description}</p>}
          <p className="muted">{e.goingIds.length} going · hosted by {userOf(state, e.createdBy).displayName}</p>
        </div>
        <div className="event-actions">
          {myRole && <button type="button" className={cx('btn btn-sm', going ? 'btn-ghost active' : 'btn-primary')} onClick={() => rsvp(e)} aria-pressed={going}>{going ? <><Check size={14} aria-hidden="true" /> Going</> : 'RSVP'}</button>}
          {(e.createdBy === me || isAdmin(myRole)) && <button type="button" className="icon-btn" onClick={() => remove(e)} aria-label={`Delete ${e.title}`}><Trash2 size={15} /></button>}
        </div>
      </article>
    );
  };

  return (
    <div className="events-section">
      <header className="section-head">
        <div><h2>Events</h2><p>Meetups, watch parties and game nights.</p></div>
        {isStaff(myRole) && <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><CalendarPlus size={16} aria-hidden="true" /> New event</button>}
      </header>
      {events === null ? <div className="center-pad"><Spinner label="Loading events" /></div> : (
        <>
          {upcoming.length ? <div className="event-list">{upcoming.map(card)}</div> : <EmptyState icon={<CalendarDays size={24} />} title="No upcoming events" body={isStaff(myRole) ? 'Plan something for your members.' : 'Check back later.'} />}
          {past.length > 0 && <><h3 className="sub-title">Past events</h3><div className="event-list past">{past.slice(0, 10).map(card)}</div></>}
        </>
      )}
      {createOpen && <EventEditor community={community} members={members} onClose={() => setCreateOpen(false)} />}
    </div>
  );
}

function EventEditor({ community, members, onClose }: { community: HangoutCommunity; members: HangoutMember[]; onClose: () => void }) {
  const { state } = useStore();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [when, setWhen] = useState(() => {
    const d = new Date(Date.now() + 86_400_000);
    d.setMinutes(0, 0, 0);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const startsAt = new Date(when).getTime();
    if (title.trim().length < 3) { toast('Give the event a title.', 'error'); return; }
    if (!Number.isFinite(startsAt)) { toast('Pick a date and time.', 'error'); return; }
    setBusy(true);
    try {
      const h = await loadHangout();
      await h.createEvent(community.id, { title, description, location, startsAt });
      notifyMembers(members, state.me.uid, 'community_event', `New event in ${community.title}: ${title.trim()}`, new Date(startsAt).toLocaleString(), `/communities/${community.id}/events`).catch(() => {});
      toast('Event created.');
      onClose();
    } catch (err) { toast(errorMessage(err, 'Could not create the event.'), 'error'); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="New event" subtitle="Members are notified." dismissible={!busy}
      footer={<div className="btn-row end"><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>{busy && <Spinner size={14} label="Creating" />} Create event</button></div>}>
      <div className="form-grid">
        <label className="field"><span>Title</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={100} placeholder="Friday game night" autoFocus /></label>
        <label className="field"><span>Date and time</span><input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label>
        <label className="field"><span>Location <small>(optional)</small></span><input value={location} onChange={e => setLocation(e.target.value)} maxLength={200} placeholder="Online, a link, or a place" /></label>
        <label className="field"><span>Details <small>(optional)</small></span><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={1000} /></label>
      </div>
    </Modal>
  );
}

/* ── Photos & videos ──────────────────────────────────────────────────────── */

function MediaSection({ ctx }: { ctx: Ctx }) {
  const { community, channels, myRole } = ctx;
  const toast = useToast();
  const [items, setItems] = useState<CommunityMediaItem[] | null>(null);
  const [uploading, setUploading] = useState(false);
  const target = channels.find(c => c.kind === 'media') ?? channels.find(c => c.kind === 'text');

  useEffect(() => {
    let unsub = () => {};
    let disposed = false;
    loadHangout().then(h => { if (!disposed) unsub = h.subscribeCommunityMedia(community.id, setItems, 120); });
    return () => { disposed = true; unsub(); };
  }, [community.id]);

  const upload = async (file: File) => {
    if (!target) return;
    setUploading(true);
    try { await (await loadHangout()).sendChannelMessage(community, target, { file }); toast(`Shared to #${target.name}.`); }
    catch (err) { toast(errorMessage(err, 'Upload failed.'), 'error'); } finally { setUploading(false); }
  };

  return (
    <div className="media-section">
      <header className="section-head">
        <div><h2>Photos &amp; Videos</h2><p>Everything shared in {community.title}’s channels.</p></div>
        {myRole && target && (
          <MediaPickerButton className="btn btn-primary" kinds={['image', 'video']} onPick={f => upload(f)} onError={m => toast(m, 'error')} disabled={uploading}>
            {uploading ? <Spinner size={15} label="Uploading" /> : <ImagePlus size={16} aria-hidden="true" />} Share photo or video
          </MediaPickerButton>
        )}
      </header>
      {items === null ? <div className="center-pad"><Spinner label="Loading media" /></div> : items.length ? (
        <div className="media-grid">{items.map(m => <MediaView key={m.id} url={m.url} kind={m.kind} compact />)}</div>
      ) : <EmptyState icon={<Camera size={24} />} title="No photos or videos yet" body="Media shared in this community’s channels collects here." />}
    </div>
  );
}

/* ── Community settings ───────────────────────────────────────────────────── */

function SettingsSection({ ctx }: { ctx: Ctx }) {
  const { community, myRole } = ctx;
  const toast = useToast();
  const confirm = useConfirm();
  const hang = useHangout();
  const [title, setTitle] = useState(community.title);
  const [description, setDescription] = useState(community.description);
  const [category, setCategory] = useState(community.category);
  const [privacy, setPrivacy] = useState(community.privacy);
  const [rules, setRules] = useState(community.rules.join('\n'));
  const [busy, setBusy] = useState('');
  const [confirmName, setConfirmName] = useState('');

  if (!isAdmin(myRole)) {
    return (
      <div className="settings-x">
        <section className="card">
          <h2 className="card-title"><Settings size={16} aria-hidden="true" /> Your membership</h2>
          <p>{myRole ? <>You’re a <b>{ROLE_LABEL[myRole].toLowerCase()}</b> of {community.title}. Only owners and admins can change community settings.</> : 'Join this community to take part.'}</p>
          <p className="muted">Community notifications (announcements, events, replies and mentions) can be managed in Settings → Community preferences.</p>
        </section>
      </div>
    );
  }

  const save = async () => {
    if (title.trim().length < 3) { toast('Name must be at least 3 characters.', 'error'); return; }
    setBusy('save');
    try {
      await (await loadHangout()).updateCommunity(community.id, {
        title: title.trim(), description: description.trim(), category, privacy,
        rules: rules.split('\n').map(r => r.trim()).filter(Boolean).slice(0, 20),
      });
      toast('Community updated.');
    } catch (err) { toast(errorMessage(err, 'Could not save.'), 'error'); } finally { setBusy(''); }
  };

  const setImage = async (field: 'avatarUrl' | 'bannerUrl', file: File) => {
    setBusy(field);
    try {
      const h = await loadHangout();
      const up = await h.uploadSharedMedia(file, `community_${community.id}`);
      await h.updateCommunity(community.id, { [field]: up.url });
      toast(field === 'avatarUrl' ? 'Community picture updated.' : 'Banner updated.');
    } catch (err) { toast(errorMessage(err, 'Upload failed.'), 'error'); } finally { setBusy(''); }
  };

  const destroy = async () => {
    const ok = await confirm({ title: `Delete ${community.title}?`, body: 'Its channels, messages, events and members are deleted for everyone. This can’t be undone.', confirmLabel: 'Delete forever', tone: 'danger' });
    if (!ok) return;
    setBusy('delete');
    try {
      await (await loadHangout()).deleteCommunity(community.id);
      hang.setMyRole(community.id, null);
      toast('Community deleted.');
      navigate('/communities');
    } catch (err) { toast(errorMessage(err, 'Could not delete the community.'), 'error'); setBusy(''); }
  };

  return (
    <div className="settings-x">
      <section className="card">
        <h2 className="card-title"><Pencil size={16} aria-hidden="true" /> Customize</h2>
        <div className="image-pickers">
          <div className="image-picker">
            <CommunityAvatar community={community} size="lg" />
            <MediaPickerButton className="btn btn-ghost btn-sm" kinds={['image']} onPick={f => setImage('avatarUrl', f)} onError={m => toast(m, 'error')} disabled={!!busy}>
              {busy === 'avatarUrl' ? <Spinner size={14} label="Uploading" /> : <Camera size={14} aria-hidden="true" />} Community picture
            </MediaPickerButton>
          </div>
          <div className="image-picker banner">
            <span className="banner-preview" style={community.bannerUrl ? { backgroundImage: `url("${community.bannerUrl}")` } : undefined} />
            <MediaPickerButton className="btn btn-ghost btn-sm" kinds={['image']} onPick={f => setImage('bannerUrl', f)} onError={m => toast(m, 'error')} disabled={!!busy}>
              {busy === 'bannerUrl' ? <Spinner size={14} label="Uploading" /> : <ImagePlus size={14} aria-hidden="true" />} Banner
            </MediaPickerButton>
          </div>
        </div>
        <div className="form-grid">
          <label className="field"><span>Name</span><input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} /></label>
          <label className="field"><span>Description</span><textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={600} /></label>
          <label className="field"><span>Category</span><select value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
          <div className="field"><span>Privacy</span>
            <Segmented label="Privacy" value={privacy} onChange={setPrivacy} options={[{ value: 'public', label: 'Public', icon: <Globe size={14} aria-hidden="true" /> }, { value: 'private', label: 'Private', icon: <Lock size={14} aria-hidden="true" /> }]} />
          </div>
          <label className="field"><span>Rules <small>(one per line)</small></span><textarea value={rules} onChange={e => setRules(e.target.value)} rows={4} placeholder={'Be kind\nNo spam'} /></label>
        </div>
        <div className="btn-row end"><button type="button" className="btn btn-primary" onClick={save} disabled={!!busy}>{busy === 'save' && <Spinner size={14} label="Saving" />} Save changes</button></div>
      </section>
      <section className="card">
        <h2 className="card-title"><Hash size={16} aria-hidden="true" /> Channels &amp; members</h2>
        <p className="muted">Create, rename and delete channels under <a className="inline-link" href={`#/communities/${community.id}/channels`}>Channels</a>. Manage roles, invitations and join requests under <a className="inline-link" href={`#/communities/${community.id}/members`}>Members</a>.</p>
      </section>
      {myRole === 'owner' && (
        <section className="card danger-zone">
          <h2 className="card-title"><Trash2 size={16} aria-hidden="true" /> Delete community</h2>
          <p className="muted">Type the community name to confirm.</p>
          <div className="inline-form">
            <label className="field grow"><span className="sr-only">Community name</span><input value={confirmName} onChange={e => setConfirmName(e.target.value)} placeholder={community.title} /></label>
            <button type="button" className="btn btn-danger" disabled={confirmName.trim() !== community.title || !!busy} onClick={destroy}>{busy === 'delete' && <Spinner size={14} label="Deleting" />} Delete community</button>
          </div>
        </section>
      )}
    </div>
  );
}
