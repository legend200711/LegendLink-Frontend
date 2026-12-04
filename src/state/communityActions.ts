/**
 * Community space actions.
 *
 * Demo mode: everything runs against local state, and every action checks
 * the same permissions firestore.rules enforces in live mode, so the demo
 * behaves like the real thing.
 *
 * Live mode: writes go to Firestore (src/services/liveCommunities.ts) and
 * listeners bring the result back into state. Firestore applies writes to
 * listeners immediately and rolls them back if the rules refuse them; a
 * refused write is also reported to the user.
 */
import type { CommunityRole, MediaKind, UploadOptions } from '../types';
import type {
  AppMode,
  AppNotification,
  BannerStyle,
  CommunityCategory,
  CommunityChannel,
  CommunityEvent,
  CommunityMessage,
  CommunityPermissions,
  CommunityPrivacy,
  CommunitySpace,
  CommunityView,
  RoleRank,
  StreamLink,
  UserSettings,
} from '../models';
import type { AppState, UploadControls } from './store';
import { loadLiveCommunities, type LiveCommunities } from '../services/adapter';
import {
  DEFAULT_PERMISSIONS,
  REACTION_EMOJI,
  ROLE_RANK,
  buildTemplate,
  can,
  canPost,
  canViewChannel,
  effectiveViewRank,
  rankOf,
  roleOf,
  slugifyChannel,
  sortCategories,
  sortChannels,
  type TemplateId,
} from '../lib/communityAccess';
import { notifyLevel, spacePrefs } from '../lib/spacePrefs';
import { validateMedia, previewText } from '../lib/media';
import { uid } from '../lib/util';
import { channelKey, channelMessagesOf, mentionsMe, spaceOf } from './communitySelectors';

export interface CommunityDeps {
  get: () => AppState;
  set: (fn: (s: AppState) => AppState) => void;
  mode: AppMode;
  later: (ms: number, fn: () => void) => void;
  reportError: (message: string) => void;
  pushNotification: (n: Omit<AppNotification, 'id' | 'createdAt' | 'read'>, prefKey?: keyof UserSettings['notifications']) => void;
  ensureProfiles: (uids: string[]) => Promise<void>;
  localUpload: (file: File, controls?: UploadControls) => Promise<{ url: string }>;
  withAbort: <T>(promise: Promise<T>, signal?: AbortSignal) => Promise<T>;
}

/** Readable text for a failed Firestore call. */
export function liveErrorText(err: unknown, action: string): string {
  const code = (err as { code?: string })?.code;
  if (code === 'permission-denied') return `${action}: you don't have permission. If this keeps happening, the latest firestore.rules may not be deployed yet.`;
  if (code === 'unavailable') return `${action}: you appear to be offline.`;
  return `${action}: ${err instanceof Error && err.message ? err.message : 'please try again.'}`;
}

const COMMUNITY_REPLIES = ['Love this 🔥', 'Facts.', 'Count me in!', 'Okay this is clean.', 'Saving this one 💙', 'Big agree.', 'Wait, tell me more 👀'];

export type NewCommunityInput = {
  title: string;
  description: string;
  welcomeMessage?: string;
  category: string;
  privacy: CommunityPrivacy;
  iconSymbol: string;
  colorScheme: string;
  bannerStyle?: BannerStyle;
  template: TemplateId;
};

export type CommunityProfileUpdate = Partial<Pick<CommunityView,
  'title' | 'description' | 'welcomeMessage' | 'privacy' | 'category' | 'iconSymbol' | 'colorScheme' | 'bannerStyle' | 'rules' | 'streamLinks' | 'featuredChannelIds'>>;

export function createCommunityActions({ get, set, mode, later, reportError, pushNotification, ensureProfiles, localUpload, withAbort }: CommunityDeps) {
  /** Live mode: run a Firestore write in the background and report a refusal. */
  const liveWrite = (action: string, run: (live: LiveCommunities) => Promise<unknown>, rollback?: () => void) =>
    loadLiveCommunities().then(run).catch(err => { rollback?.(); reportError(liveErrorText(err, action)); });

  /**
   * Communities whose access the server may not know about yet: created or
   * joined in this session, write still in flight. Listeners wait for the write,
   * because the rules check my membership and would refuse them until then.
   */
  const settling = new Map<string, Promise<unknown>>();
  const settle = (id: string, write: Promise<unknown>) => {
    settling.set(id, write);
    write.finally(() => { if (settling.get(id) === write) settling.delete(id); });
  };
  /** A refused listener is retried a few times: membership changes can reach listeners before the server applies them. */
  const isDenied = (err: unknown) => (err as { code?: string } | null)?.code === 'permission-denied';
  const RETRY_DELAYS = [700, 1600, 3500];
  /** Communities being deleted: hidden even if a listener still reports them. */
  const deleting = new Set<string>();
  const pendingReplies = new Set<string>();

  // ── helpers ───────────────────────────────────────────────────────────────
  const me = () => get().me.uid;

  const requireCommunity = (id: string): CommunityView => {
    const c = get().communities.find(x => x.id === id);
    if (!c) throw new Error('Community not found.');
    return c;
  };

  const updateCommunityState = (id: string, fn: (c: CommunityView) => CommunityView) =>
    set(s => ({ ...s, communities: s.communities.map(c => (c.id === id ? fn(c) : c)) }));

  const setSpace = (id: string, fn: (sp: CommunitySpace) => CommunitySpace) =>
    set(s => ({ ...s, spaces: { ...s.spaces, [id]: fn(s.spaces[id] ?? { categories: [], channels: [], events: [], status: 'loading' }) } }));

  const setMessages = (key: string, fn: (list: CommunityMessage[]) => CommunityMessage[]) =>
    set(s => ({ ...s, channelMessages: { ...s.channelMessages, [key]: fn(s.channelMessages[key] ?? []) } }));

  const requireChannel = (c: CommunityView, channelId: string): CommunityChannel => {
    const ch = spaceOf(get(), c.id).channels.find(x => x.id === channelId);
    if (!ch || !canViewChannel(c, me(), ch)) throw new Error('That channel is not available.');
    return ch;
  };

  const requirePermission = (c: CommunityView, perm: Parameters<typeof can>[2], message: string) => {
    if (!can(c, me(), perm)) throw new Error(message);
  };

  const myRank = (c: CommunityView) => rankOf(c, me());

  // ── demo simulator: someone answers in a channel ──────────────────────────
  function simulateChannelReply(communityId: string, channelId: string) {
    if (mode !== 'demo') return;
    const key = channelKey(communityId, channelId);
    if (pendingReplies.has(key)) return;
    const s = get();
    const c = s.communities.find(x => x.id === communityId);
    const ch = c && spaceOf(s, communityId).channels.find(x => x.id === channelId);
    if (!c || !ch || ch.kind === 'announcements') return;
    const candidates = c.members.filter(m => m.uid !== s.me.uid
      && ROLE_RANK[m.role] >= Math.max(ch.viewRank, ch.sendRank)
      && (s.users[m.uid]?.status ?? 'offline') !== 'offline');
    if (!candidates.length) return;
    pendingReplies.add(key);
    later(3500 + Math.random() * 2000, () => {
      pendingReplies.delete(key);
      const st = get();
      if (!st.communities.some(x => x.id === communityId)) return;
      const author = candidates[Math.floor(Math.random() * candidates.length)].uid;
      const mention = Math.random() < 0.3 && st.me.username;
      const text = mention ? `@${st.me.username} ${COMMUNITY_REPLIES[0]}` : COMMUNITY_REPLIES[Math.floor(Math.random() * COMMUNITY_REPLIES.length)];
      const reply: CommunityMessage = { id: uid('cm'), communityId, channelId, authorId: author, text, reactions: {}, createdAt: Date.now() };
      setMessages(key, list => [...list, reply]);
      if (st.activeChannel === key) return;
      const level = notifyLevel(spacePrefs.get(), communityId, channelId);
      if (level === 'none' || (level === 'mentions' && !mentionsMe(st, reply))) return;
      pushNotification({
        kind: 'message',
        title: `#${ch.name} · ${c.title}`,
        body: `${st.users[author]?.displayName ?? 'Someone'}: ${text}`,
        actorId: author,
        route: `/communities/${communityId}/channel/${channelId}`,
      }, 'messages');
    });
  }

  const api = {
    // ── Directory ───────────────────────────────────────────────────────────
    setLiveCommunities(communities: CommunityView[]) {
      const visible = communities.filter(c => !deleting.has(c.id));
      set(s => ({ ...s, communities: visible, sync: { ...s.sync, communities: 'ready' } }));
      ensureProfiles(visible.flatMap(c => [c.ownerUid, ...c.members.map(m => m.uid), ...c.joinRequests, ...c.pendingInvites])).catch(() => {});
    },

    setCommunitySync(value: AppState['sync']['communities']) {
      set(s => ({ ...s, sync: { ...s.sync, communities: value } }));
    },

    /** Marks the channel the member is looking at (no notifications for it). */
    setActiveChannel(key: string | null) {
      if (get().activeChannel !== key) set(s => ({ ...s, activeChannel: key }));
    },

    // ── Live listeners ──────────────────────────────────────────────────────
    /**
     * Live mode: streams the categories, channels and events the member may see,
     * plus the latest messages of each channel. Re-run when the member's rank changes.
     */
    watchSpace(communityId: string, rank: number): () => void {
      if (mode !== 'live') return () => {};
      let disposed = false;
      let unsubscribe = () => {};
      let retry: ReturnType<typeof setTimeout> | undefined;
      let attempt = 0;
      let generation = 0;
      const heads = new Map<string, () => void>();
      setSpace(communityId, sp => ({ ...sp, status: sp.status === 'ready' ? 'ready' : 'loading' }));
      const start = () => Promise.all([loadLiveCommunities(), settling.get(communityId)])
        .then(([live]) => {
          if (disposed) return;
          const run = ++generation;
          let gotCategories = false;
          let gotChannels = false;
          unsubscribe = live.subscribeSpace(communityId, rank, {
            categories: list => {
              gotCategories = true;
              attempt = 0;
              setSpace(communityId, sp => ({ ...sp, categories: list, status: gotChannels ? 'ready' : sp.status }));
            },
            channels: list => {
              gotChannels = true;
              attempt = 0;
              setSpace(communityId, sp => ({ ...sp, channels: list, status: gotCategories ? 'ready' : sp.status }));
              const ids = new Set(list.map(ch => ch.id));
              for (const id of ids) {
                if (heads.has(id)) continue;
                heads.set(id, live.subscribeChannelHeads(communityId, id, msgs => {
                  set(s => ({ ...s, channelHeads: { ...s.channelHeads, [channelKey(communityId, id)]: msgs } }));
                  ensureProfiles(msgs.map(m => m.authorId)).catch(() => {});
                }));
              }
              for (const [id, unsub] of heads) if (!ids.has(id)) { unsub(); heads.delete(id); }
            },
            events: list => {
              setSpace(communityId, sp => ({ ...sp, events: list }));
              ensureProfiles(list.flatMap(e => [e.createdBy, ...e.going])).catch(() => {});
            },
            error: err => {
              // Several listeners share this handler: act once per subscription.
              if (disposed || run !== generation) return;
              generation++;
              unsubscribe();
              unsubscribe = () => {};
              if (isDenied(err) && attempt < RETRY_DELAYS.length) {
                retry = setTimeout(() => { retry = undefined; start(); }, RETRY_DELAYS[attempt++]);
                return;
              }
              console.warn('LegendLink: community space listener stopped.', err);
              setSpace(communityId, sp => ({ ...sp, status: 'error' }));
            },
          });
        })
        .catch(() => setSpace(communityId, sp => ({ ...sp, status: 'error' })));
      start();
      return () => { disposed = true; if (retry) clearTimeout(retry); unsubscribe(); heads.forEach(u => u()); heads.clear(); };
    },

    /** Live mode: streams one channel's latest messages while it's open. */
    watchChannel(communityId: string, channelId: string): () => void {
      if (mode !== 'live') return () => {};
      let disposed = false;
      let unsubscribe = () => {};
      const key = channelKey(communityId, channelId);
      let retry: ReturnType<typeof setTimeout> | undefined;
      let attempt = 0;
      const start = () => Promise.all([loadLiveCommunities(), settling.get(communityId)])
        .then(([live]) => {
          if (disposed) return;
          unsubscribe = live.subscribeChannelMessages(communityId, channelId, msgs => {
            attempt = 0;
            set(s => ({ ...s, channelMessages: { ...s.channelMessages, [key]: msgs } }));
            ensureProfiles(msgs.map(m => m.authorId)).catch(() => {});
          }, err => {
            if (disposed) return;
            if (isDenied(err) && attempt < RETRY_DELAYS.length) {
              retry = setTimeout(() => { retry = undefined; start(); }, RETRY_DELAYS[attempt++]);
              return;
            }
            console.warn('LegendLink: channel listener stopped.', err);
          });
        })
        .catch(() => {});
      start();
      return () => {
        disposed = true;
        if (retry) clearTimeout(retry);
        unsubscribe();
        // Drop the full window; the channel's latest messages stay available through channelHeads.
        set(s => {
          const next = { ...s.channelMessages };
          delete next[key];
          return { ...s, channelMessages: next };
        });
      };
    },

    // ── Communities ─────────────────────────────────────────────────────────
    createCommunity(input: NewCommunityInput): string {
      const s = get();
      const title = input.title.trim();
      if (title.length < 3) throw new Error('Community name must be at least 3 characters.');
      if (title.length > 48) throw new Error('Community names can be up to 48 characters.');
      if (s.communities.some(c => c.title.toLowerCase() === title.toLowerCase())) throw new Error('A community with that name already exists.');
      const id = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'community'}-${uid().slice(0, 5)}`;
      const structure = buildTemplate(input.template, prefix => uid(prefix).slice(0, 20));
      const now = Date.now();
      const welcomeMessage = input.welcomeMessage?.trim() || `Welcome to ${title}! Introduce yourself and say hello.`;
      const community: CommunityView = {
        id, title, description: input.description.trim(), welcomeMessage, tag: input.category.toUpperCase(), category: input.category,
        iconSymbol: input.iconSymbol, colorScheme: input.colorScheme, bannerStyle: input.bannerStyle ?? 'aurora',
        memberCount: 1, channels: structure.channels.map(ch => ch.name), createdAt: now, ownerUid: s.me.uid, privacy: input.privacy,
        members: [{ communityId: id, uid: s.me.uid, role: 'owner', joinedAt: now }],
        streamLinks: [], joinRequests: [], pendingInvites: [], rules: ['Be respectful.'],
        permissions: { ...DEFAULT_PERMISSIONS },
        featuredChannelIds: structure.channels.filter(ch => ch.viewRank === 1 && ch.kind !== 'announcements').slice(0, 3).map(ch => ch.id),
        source: mode,
      };
      set(st => ({
        ...st,
        communities: [community, ...st.communities.filter(c => c.id !== id)],
        spaces: { ...st.spaces, [id]: { categories: structure.categories, channels: structure.channels, events: [], status: 'ready' } },
      }));
      if (mode === 'live') {
        const done = liveWrite('Could not create the community', live => live.createCommunity(id, {
          title, description: community.description, welcomeMessage, category: input.category, privacy: input.privacy,
          iconSymbol: input.iconSymbol, colorScheme: input.colorScheme, bannerStyle: community.bannerStyle, rules: community.rules,
        }, structure), () => set(st => ({ ...st, communities: st.communities.filter(c => c.id !== id) })));
        settle(id, done);
        return id;
      }
      const announcements = structure.channels.find(ch => ch.kind === 'announcements');
      if (announcements) {
        setMessages(channelKey(id, announcements.id), list => [...list, {
          id: uid('cm'), communityId: id, channelId: announcements.id, authorId: s.me.uid,
          text: `Welcome to ${title}! ${welcomeMessage}`, reactions: {}, createdAt: now,
        }]);
      }
      return id;
    },

    updateCommunity(id: string, updates: CommunityProfileUpdate) {
      const c = requireCommunity(id);
      requirePermission(c, 'editProfile', 'You don’t have permission to edit this community.');
      if (updates.privacy && updates.privacy !== c.privacy && myRank(c) < 3) throw new Error('Only administrators and the owner can change privacy.');
      if (updates.title !== undefined && updates.title.trim().length < 3) throw new Error('Community name must be at least 3 characters.');
      updateCommunityState(id, x => ({ ...x, ...updates, tag: updates.category ? updates.category.toUpperCase() : x.tag }));
      if (mode === 'live') liveWrite('Could not save the community', live => live.updateCommunity(id, updates));
    },

    setPermissions(id: string, permissions: CommunityPermissions) {
      const c = requireCommunity(id);
      if (myRank(c) < 3) throw new Error('Only administrators and the owner can change permissions.');
      updateCommunityState(id, x => ({ ...x, permissions }));
      if (mode === 'live') liveWrite('Could not save permissions', live => live.updateCommunity(id, { permissions }));
    },

    async deleteCommunity(id: string): Promise<void> {
      const c = requireCommunity(id);
      if (c.ownerUid !== me()) throw new Error('Only the owner can delete the community.');
      deleting.add(id);
      set(s => {
        const spaces = { ...s.spaces };
        delete spaces[id];
        const channelMessages = Object.fromEntries(Object.entries(s.channelMessages).filter(([k]) => !k.startsWith(`${id}/`)));
        return { ...s, communities: s.communities.filter(x => x.id !== id), spaces, channelMessages };
      });
      if (mode === 'live') {
        await liveWrite('Could not delete the community', live => live.deleteCommunity(id), () => { deleting.delete(id); });
      }
    },

    // ── Membership ──────────────────────────────────────────────────────────
    joinCommunity(id: string): 'joined' | 'requested' {
      const c = requireCommunity(id);
      const uidMe = me();
      if (roleOf(c, uidMe)) return 'joined';
      if (c.privacy === 'private' && !c.pendingInvites.includes(uidMe)) {
        updateCommunityState(id, x => ({ ...x, joinRequests: Array.from(new Set([...x.joinRequests, uidMe])) }));
        if (mode === 'live') {
          liveWrite('Could not send your request', live => live.setMyMembership(id, 'pending'));
          return 'requested';
        }
        later(8000, () => {
          const still = get().communities.find(x => x.id === id)?.joinRequests.includes(uidMe);
          if (!still) return;
          updateCommunityState(id, x => ({
            ...x, joinRequests: x.joinRequests.filter(u => u !== uidMe), memberCount: x.memberCount + 1,
            members: [...x.members, { communityId: id, uid: uidMe, role: 'member', joinedAt: Date.now() }],
          }));
          pushNotification({ kind: 'community_invite', title: `You're in! ${c.title} approved your request`, body: 'Open the community to say hello.', actorId: c.ownerUid, route: `/communities/${id}` }, 'communityInvites');
        });
        return 'requested';
      }
      updateCommunityState(id, x => ({
        ...x, pendingInvites: x.pendingInvites.filter(u => u !== uidMe), joinRequests: x.joinRequests.filter(u => u !== uidMe), memberCount: x.memberCount + 1,
        members: [...x.members, { communityId: id, uid: uidMe, role: 'member', joinedAt: Date.now() }],
      }));
      if (mode === 'live') settle(id, liveWrite('Could not join', live => live.setMyMembership(id, 'member')));
      return 'joined';
    },

    cancelJoinRequest(id: string) {
      const uidMe = me();
      updateCommunityState(id, c => ({ ...c, joinRequests: c.joinRequests.filter(u => u !== uidMe) }));
      if (mode === 'live') liveWrite('Could not withdraw your request', live => live.removeMyMembership(id));
    },

    leaveCommunity(id: string) {
      const c = requireCommunity(id);
      const uidMe = me();
      if (c.ownerUid === uidMe) throw new Error('Owners can’t leave their own community. Delete it instead.');
      updateCommunityState(id, x => ({ ...x, members: x.members.filter(m => m.uid !== uidMe), memberCount: Math.max(0, x.memberCount - 1) }));
      if (mode === 'live') liveWrite('Could not leave', live => live.removeMyMembership(id));
    },

    respondCommunityInvite(id: string, accept: boolean): void {
      const uidMe = me();
      if (accept) api.joinCommunity(id);
      else {
        updateCommunityState(id, c => ({ ...c, pendingInvites: c.pendingInvites.filter(u => u !== uidMe) }));
        if (mode === 'live') liveWrite('Could not decline the invite', live => live.removeMyMembership(id));
      }
      set(s => ({
        ...s,
        notifications: s.notifications.map(n => (n.kind === 'community_invite' && n.refId === id ? { ...n, read: true, resolved: accept ? 'accepted' : 'declined' } : n)),
      }));
    },

    inviteToCommunity(id: string, uids: string[]) {
      const c = requireCommunity(id);
      requirePermission(c, 'invite', 'You don’t have permission to invite people here.');
      const fresh = uids.filter(u => !roleOf(c, u) && !c.pendingInvites.includes(u) && !c.joinRequests.includes(u));
      if (!fresh.length) return;
      updateCommunityState(id, x => ({ ...x, pendingInvites: Array.from(new Set([...x.pendingInvites, ...fresh])) }));
      if (mode === 'live') liveWrite('Could not send invites', live => live.inviteMembers(id, fresh));
    },

    revokeInvite(id: string, memberId: string) {
      const c = requireCommunity(id);
      if (!can(c, me(), 'invite') && !can(c, me(), 'manageMembers')) throw new Error('You don’t have permission to manage invitations.');
      updateCommunityState(id, x => ({ ...x, pendingInvites: x.pendingInvites.filter(u => u !== memberId) }));
      if (mode === 'live') liveWrite('Could not revoke the invitation', live => live.removeMember(id, memberId));
    },

    setMemberRole(id: string, memberId: string, role: CommunityRole) {
      const c = requireCommunity(id);
      if (role === 'owner') throw new Error('Ownership transfer is not available yet.');
      const mine = myRank(c);
      if (!can(c, me(), 'manageMembers') || memberId === me()) throw new Error('You don’t have permission to change roles.');
      if (rankOf(c, memberId) >= mine) throw new Error('You can only change the role of people ranked below you.');
      if (ROLE_RANK[role] >= mine) throw new Error('You can only give roles below your own.');
      updateCommunityState(id, x => ({ ...x, members: x.members.map(m => (m.uid === memberId ? { ...m, role } : m)) }));
      if (mode === 'live') liveWrite('Could not change the role', live => live.setMemberRole(id, memberId, role));
    },

    removeMember(id: string, memberId: string) {
      const c = requireCommunity(id);
      if (!can(c, me(), 'manageMembers') || rankOf(c, memberId) >= myRank(c)) throw new Error('You can only remove people ranked below you.');
      updateCommunityState(id, x => ({ ...x, members: x.members.filter(m => m.uid !== memberId), memberCount: Math.max(0, x.memberCount - 1) }));
      if (mode === 'live') liveWrite('Could not remove the member', live => live.removeMember(id, memberId));
    },

    resolveJoinRequest(id: string, memberId: string, approve: boolean) {
      const c = requireCommunity(id);
      requirePermission(c, 'manageMembers', 'You don’t have permission to review requests.');
      updateCommunityState(id, x => ({
        ...x,
        joinRequests: x.joinRequests.filter(u => u !== memberId),
        ...(approve ? { members: [...x.members, { communityId: id, uid: memberId, role: 'member' as const, joinedAt: Date.now() }], memberCount: x.memberCount + 1 } : {}),
      }));
      if (mode === 'live') {
        liveWrite(approve ? 'Could not approve the request' : 'Could not decline the request',
          live => (approve ? live.setMemberRole(id, memberId, 'member') : live.removeMember(id, memberId)));
      }
    },

    // ── Categories ──────────────────────────────────────────────────────────
    createCategory(communityId: string, input: { name: string; viewRank: RoleRank }): string {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to manage categories.');
      const name = input.name.trim();
      if (!name || name.length > 32) throw new Error('Category names need 1–32 characters.');
      if (input.viewRank > myRank(c)) throw new Error('You can’t create a category you wouldn’t be able to see.');
      const space = spaceOf(get(), communityId);
      const category: CommunityCategory = {
        id: uid('cat').slice(0, 20), name, viewRank: input.viewRank,
        position: space.categories.reduce((max, x) => Math.max(max, x.position), -1) + 1,
      };
      setSpace(communityId, sp => ({ ...sp, categories: [...sp.categories, category] }));
      if (mode === 'live') liveWrite('Could not create the category', live => live.saveCategory(communityId, category));
      return category.id;
    },

    updateCategory(communityId: string, categoryId: string, updates: { name?: string; viewRank?: RoleRank }) {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to manage categories.');
      const space = spaceOf(get(), communityId);
      const current = space.categories.find(x => x.id === categoryId);
      if (!current) throw new Error('Category not found.');
      const name = updates.name !== undefined ? updates.name.trim() : current.name;
      if (!name || name.length > 32) throw new Error('Category names need 1–32 characters.');
      const viewRank = updates.viewRank ?? current.viewRank;
      if (Math.max(viewRank, current.viewRank) > myRank(c)) throw new Error('You can only manage categories you can see.');
      const category: CommunityCategory = { ...current, name, viewRank };
      // Channels follow their category's visibility.
      const channelUpdates = space.channels
        .filter(ch => ch.categoryId === categoryId)
        .map(ch => ({ id: ch.id, viewRank: effectiveViewRank(ch.ownViewRank, category) }))
        .filter(u => u.viewRank !== space.channels.find(ch => ch.id === u.id)?.viewRank);
      setSpace(communityId, sp => ({
        ...sp,
        categories: sp.categories.map(x => (x.id === categoryId ? category : x)),
        channels: sp.channels.map(ch => {
          const u = channelUpdates.find(x => x.id === ch.id);
          return u ? { ...ch, viewRank: u.viewRank } : ch;
        }),
      }));
      if (mode === 'live') liveWrite('Could not save the category', live => live.saveCategory(communityId, category, channelUpdates));
    },

    deleteCategory(communityId: string, categoryId: string) {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to manage categories.');
      const space = spaceOf(get(), communityId);
      const current = space.categories.find(x => x.id === categoryId);
      if (!current) return;
      if (current.viewRank > myRank(c)) throw new Error('You can only manage categories you can see.');
      const loose = space.channels.filter(ch => !ch.categoryId);
      let next = loose.reduce((max, ch) => Math.max(max, ch.position), -1) + 1;
      // Channels move above the categories and keep their current visibility.
      const moved = sortChannels(space.channels.filter(ch => ch.categoryId === categoryId))
        .map(ch => ({ ...ch, categoryId: '', ownViewRank: ch.viewRank, position: next++ }));
      setSpace(communityId, sp => ({
        ...sp,
        categories: sp.categories.filter(x => x.id !== categoryId),
        channels: sp.channels.map(ch => moved.find(m => m.id === ch.id) ?? ch),
      }));
      if (mode === 'live') liveWrite('Could not delete the category', live => live.deleteCategory(communityId, categoryId, moved));
    },

    moveCategory(communityId: string, categoryId: string, direction: -1 | 1) {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to reorder categories.');
      const ordered = sortCategories(spaceOf(get(), communityId).categories);
      const from = ordered.findIndex(x => x.id === categoryId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= ordered.length) return;
      [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
      const changed = ordered.map((x, i) => ({ ...x, position: i })).filter((x, i) => ordered[i].position !== x.position || x.id === categoryId);
      const positions = new Map(ordered.map((x, i) => [x.id, i]));
      setSpace(communityId, sp => ({ ...sp, categories: sp.categories.map(x => ({ ...x, position: positions.get(x.id) ?? x.position })) }));
      if (mode === 'live') {
        liveWrite('Could not reorder categories', live => live.writePositions(communityId, changed.map(x => ({ collection: 'categories' as const, id: x.id, position: x.position }))));
      }
    },

    // ── Channels ────────────────────────────────────────────────────────────
    createChannel(communityId: string, input: { name: string; kind: CommunityChannel['kind']; description: string; categoryId: string; ownViewRank: RoleRank; sendRank: RoleRank }): string {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to create channels.');
      const name = slugifyChannel(input.name);
      if (name.length < 2) throw new Error('Channel names need at least 2 letters or numbers.');
      const space = spaceOf(get(), communityId);
      if (space.channels.some(ch => ch.name === name)) throw new Error(`#${name} already exists.`);
      const category = space.categories.find(x => x.id === input.categoryId);
      const viewRank = effectiveViewRank(input.ownViewRank, category);
      if (viewRank > myRank(c)) throw new Error('You can’t create a channel you wouldn’t be able to see.');
      const channel: CommunityChannel = {
        id: uid('ch').slice(0, 20), name, kind: input.kind, description: input.description.trim().slice(0, 120),
        categoryId: category ? category.id : '',
        position: space.channels.filter(ch => ch.categoryId === (category?.id ?? '')).reduce((max, ch) => Math.max(max, ch.position), -1) + 1,
        ownViewRank: input.ownViewRank, viewRank, sendRank: input.sendRank,
      };
      setSpace(communityId, sp => ({ ...sp, channels: [...sp.channels, channel] }));
      updateCommunityState(communityId, x => ({ ...x, channels: [...x.channels, name] }));
      if (mode === 'live') liveWrite('Could not create the channel', live => live.saveChannel(communityId, channel, true));
      return channel.id;
    },

    updateChannel(communityId: string, channelId: string, updates: Partial<Pick<CommunityChannel, 'name' | 'kind' | 'description' | 'categoryId' | 'ownViewRank' | 'sendRank'>>) {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to edit channels.');
      const space = spaceOf(get(), communityId);
      const current = space.channels.find(ch => ch.id === channelId);
      if (!current) throw new Error('Channel not found.');
      if (current.viewRank > myRank(c)) throw new Error('You can only edit channels you can see.');
      const name = updates.name !== undefined ? slugifyChannel(updates.name) : current.name;
      if (name.length < 2) throw new Error('Channel names need at least 2 letters or numbers.');
      if (name !== current.name && space.channels.some(ch => ch.name === name)) throw new Error(`#${name} already exists.`);
      const categoryId = updates.categoryId ?? current.categoryId;
      const category = space.categories.find(x => x.id === categoryId);
      const ownViewRank = updates.ownViewRank ?? current.ownViewRank;
      const viewRank = effectiveViewRank(ownViewRank, category);
      if (viewRank > myRank(c)) throw new Error('You can’t make a channel private to a role above yours.');
      const movedCategory = (category?.id ?? '') !== current.categoryId;
      const channel: CommunityChannel = {
        ...current,
        ...updates,
        name,
        description: (updates.description ?? current.description).trim().slice(0, 120),
        categoryId: category?.id ?? '',
        ownViewRank,
        viewRank,
        position: movedCategory
          ? space.channels.filter(ch => ch.categoryId === (category?.id ?? '')).reduce((max, ch) => Math.max(max, ch.position), -1) + 1
          : current.position,
      };
      setSpace(communityId, sp => ({ ...sp, channels: sp.channels.map(ch => (ch.id === channelId ? channel : ch)) }));
      if (mode === 'live') liveWrite('Could not save the channel', live => live.saveChannel(communityId, channel, false));
    },

    deleteChannel(communityId: string, channelId: string) {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to delete channels.');
      const current = spaceOf(get(), communityId).channels.find(ch => ch.id === channelId);
      if (!current) return;
      if (current.viewRank > myRank(c)) throw new Error('You can only delete channels you can see.');
      const key = channelKey(communityId, channelId);
      set(s => {
        const channelMessages = { ...s.channelMessages };
        delete channelMessages[key];
        return { ...s, channelMessages };
      });
      setSpace(communityId, sp => ({ ...sp, channels: sp.channels.filter(ch => ch.id !== channelId) }));
      updateCommunityState(communityId, x => ({ ...x, channels: x.channels.filter(n => n !== current.name), featuredChannelIds: x.featuredChannelIds.filter(id => id !== channelId) }));
      if (mode === 'live') {
        liveWrite('Could not delete the channel', async live => {
          await live.deleteChannel(communityId, channelId);
          if (c.featuredChannelIds.includes(channelId) && can(c, me(), 'editProfile')) {
            await live.updateCommunity(communityId, { featuredChannelIds: c.featuredChannelIds.filter(id => id !== channelId) });
          }
        });
      }
    },

    /** Moves a channel up or down inside its category. */
    moveChannel(communityId: string, channelId: string, direction: -1 | 1) {
      const c = requireCommunity(communityId);
      requirePermission(c, 'manageChannels', 'You don’t have permission to reorder channels.');
      const space = spaceOf(get(), communityId);
      const current = space.channels.find(ch => ch.id === channelId);
      if (!current) return;
      const siblings = sortChannels(space.channels.filter(ch => ch.categoryId === current.categoryId && canViewChannel(c, me(), ch)));
      const from = siblings.findIndex(ch => ch.id === channelId);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= siblings.length) return;
      [siblings[from], siblings[to]] = [siblings[to], siblings[from]];
      const changed = siblings.map((ch, i) => ({ ...ch, position: i })).filter(ch => space.channels.find(x => x.id === ch.id)?.position !== ch.position);
      const positions = new Map(siblings.map((ch, i) => [ch.id, i]));
      setSpace(communityId, sp => ({ ...sp, channels: sp.channels.map(ch => (positions.has(ch.id) ? { ...ch, position: positions.get(ch.id)! } : ch)) }));
      if (mode === 'live') {
        liveWrite('Could not reorder channels', live => live.writePositions(communityId, changed.map(ch => ({ collection: 'channels' as const, id: ch.id, position: ch.position }))));
      }
    },

    // ── Messages ────────────────────────────────────────────────────────────
    async sendChannelMessage(
      communityId: string,
      channelId: string,
      draft: { text?: string; file?: File; replyToId?: string; streamLink?: StreamLink },
      controls?: UploadControls,
    ): Promise<string> {
      const c = requireCommunity(communityId);
      const ch = requireChannel(c, channelId);
      if (!canPost(c, me(), ch)) throw new Error(`You can’t post in #${ch.name}.`);
      const text = draft.text?.trim();
      if (!text && !draft.file && !draft.streamLink) throw new Error('Write a message, attach media or add a stream link.');
      if (text && text.length > 4000) throw new Error('Messages can be up to 4,000 characters.');
      let kind: MediaKind | undefined;
      if (draft.file) {
        if (!can(c, me(), 'uploadMedia')) throw new Error('Your role can’t share media in this community.');
        const check = validateMedia(draft.file);
        if (!check.ok) throw new Error(check.error);
        kind = check.kind;
      }
      const key = channelKey(communityId, channelId);
      const quoted = draft.replyToId ? channelMessagesOf(get(), communityId, channelId).find(m => m.id === draft.replyToId) : undefined;
      const replyTo = quoted ? { id: quoted.id, authorId: quoted.authorId, text: (quoted.text || previewText(quoted.attachment?.kind)).slice(0, 140) } : undefined;
      const id = uid('cm').slice(0, 24);

      if (mode === 'live') {
        const live = await loadLiveCommunities();
        let attachment: CommunityMessage['attachment'];
        if (draft.file && kind) {
          const up = await withAbort(live.uploadCommunityMedia(communityId, draft.file, { onProgress: controls?.onProgress, signal: controls?.signal } as UploadOptions), controls?.signal);
          attachment = { url: up.url, kind: up.kind, name: draft.file.name, size: draft.file.size, mime: draft.file.type };
        }
        // The listener shows the message right away; a refusal is reported and the message disappears.
        liveWrite('Message not sent', l => l.sendMessage(communityId, channelId, { id, text: text || undefined, attachment, streamLink: draft.streamLink, replyTo }));
        spacePrefs.markRead(communityId, channelId, Date.now());
        return id;
      }

      let attachment: CommunityMessage['attachment'];
      if (draft.file && kind) {
        const { url } = await localUpload(draft.file, controls);
        attachment = { url, kind, name: draft.file.name, size: draft.file.size, mime: draft.file.type };
      }
      const message: CommunityMessage = {
        id, communityId, channelId, authorId: me(), text: text || undefined, attachment, streamLink: draft.streamLink, replyTo,
        reactions: {}, createdAt: Date.now(),
      };
      setMessages(key, list => [...list, message]);
      spacePrefs.markRead(communityId, channelId, message.createdAt);
      simulateChannelReply(communityId, channelId);
      return id;
    },

    deleteChannelMessage(communityId: string, channelId: string, messageId: string) {
      const c = requireCommunity(communityId);
      requireChannel(c, channelId);
      const m = channelMessagesOf(get(), communityId, channelId).find(x => x.id === messageId);
      if (!m) return;
      const own = m.authorId === me();
      if (!own && !(can(c, me(), 'moderateMessages') && rankOf(c, m.authorId) < myRank(c))) throw new Error('You can’t delete this message.');
      setMessages(channelKey(communityId, channelId), list => list.filter(x => x.id !== messageId));
      if (mode === 'live') liveWrite('Could not delete the message', live => live.deleteMessage(communityId, channelId, messageId));
    },

    toggleChannelReaction(communityId: string, channelId: string, messageId: string, emoji: string) {
      const c = requireCommunity(communityId);
      requireChannel(c, channelId);
      if (!REACTION_EMOJI.includes(emoji)) throw new Error('That reaction isn’t available.');
      const uidMe = me();
      const m = channelMessagesOf(get(), communityId, channelId).find(x => x.id === messageId);
      if (!m) return;
      const on = !(m.reactions[emoji] ?? []).includes(uidMe);
      if (mode === 'live') {
        liveWrite('Could not react', live => live.setReaction(communityId, channelId, messageId, emoji, on));
        return;
      }
      setMessages(channelKey(communityId, channelId), list => list.map(x => {
        if (x.id !== messageId) return x;
        const users = x.reactions[emoji] ?? [];
        const next = on ? [...users, uidMe] : users.filter(u => u !== uidMe);
        const reactions = { ...x.reactions, [emoji]: next };
        if (!next.length) delete reactions[emoji];
        return { ...x, reactions };
      }));
    },

    /** Photos, videos and audio from every channel the member can see, newest first. */
    async loadSharedMedia(communityId: string): Promise<CommunityMessage[]> {
      const c = requireCommunity(communityId);
      const visible = spaceOf(get(), communityId).channels.filter(ch => canViewChannel(c, me(), ch));
      if (mode === 'live') {
        const live = await loadLiveCommunities();
        const media = await live.fetchSharedMedia(communityId, visible.map(ch => ch.id));
        ensureProfiles(media.map(m => m.authorId)).catch(() => {});
        return media;
      }
      return visible
        .flatMap(ch => channelMessagesOf(get(), communityId, ch.id).filter(m => m.attachment))
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    // ── Events ──────────────────────────────────────────────────────────────
    createEvent(communityId: string, input: { title: string; description: string; startsAt: number; endsAt?: number; location?: string }): string {
      const c = requireCommunity(communityId);
      requirePermission(c, 'createEvents', 'You don’t have permission to create events.');
      const title = input.title.trim();
      if (title.length < 2 || title.length > 80) throw new Error('Event titles need 2–80 characters.');
      if (!Number.isFinite(input.startsAt)) throw new Error('Pick a date and time.');
      if (input.endsAt && input.endsAt <= input.startsAt) throw new Error('The end time must be after the start.');
      const event: CommunityEvent = {
        id: uid('ev').slice(0, 20), communityId, title, description: input.description.trim().slice(0, 500),
        startsAt: input.startsAt, endsAt: input.endsAt, location: input.location?.trim() || undefined,
        createdBy: me(), createdAt: Date.now(), going: [me()],
      };
      setSpace(communityId, sp => ({ ...sp, events: [...sp.events, event] }));
      if (mode === 'live') liveWrite('Could not create the event', live => live.createEvent(communityId, event));
      return event.id;
    },

    deleteEvent(communityId: string, eventId: string) {
      const c = requireCommunity(communityId);
      const event = spaceOf(get(), communityId).events.find(e => e.id === eventId);
      if (!event) return;
      if (!(roleOf(c, me()) && (event.createdBy === me() || myRank(c) >= 3))) throw new Error('Only the organizer or an administrator can cancel this event.');
      setSpace(communityId, sp => ({ ...sp, events: sp.events.filter(e => e.id !== eventId) }));
      if (mode === 'live') liveWrite('Could not cancel the event', live => live.deleteEvent(communityId, eventId));
    },

    toggleRsvp(communityId: string, eventId: string): boolean {
      const c = requireCommunity(communityId);
      if (!roleOf(c, me())) throw new Error('Join the community to RSVP.');
      const event = spaceOf(get(), communityId).events.find(e => e.id === eventId);
      if (!event) return false;
      const going = !event.going.includes(me());
      setSpace(communityId, sp => ({
        ...sp,
        events: sp.events.map(e => (e.id === eventId ? { ...e, going: going ? [...e.going, me()] : e.going.filter(u => u !== me()) } : e)),
      }));
      if (mode === 'live') liveWrite('Could not update your RSVP', live => live.setRsvp(communityId, eventId, going));
      return going;
    },
  };
  return api;
}
