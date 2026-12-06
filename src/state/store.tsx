/**
 * Legends Hangout application store.
 *
 * - Operations covered by the `BackendAdapter` contract (auth, profile,
 *   friends, DM conversations, messages, reactions, read receipts, typing,
 *   uploads) always go through the selected adapter — demo or live.
 * - Operations without a backend contract (groups, edit/delete, moments,
 *   flames, communities, notifications, settings) run against local demo
 *   state and are labelled in the UI. See `ProposedBackendExtensions`.
 * - In demo mode a small simulator plays the "other side" of conversations
 *   (delivery, read receipts, typing, replies). It never runs in live mode.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BackendAdapter, Conversation, MediaKind, Message, MomentAudience, UploadOptions, UserProfile, CommunityRole } from '../types';
import type {
  AppMode,
  AppNotification,
  AppUser,
  ChatConversation,
  ChatMessage,
  CommunityChannel,
  CommunityPost,
  CommunityPrivacy,
  CommunityView,
  FlameStreak,
  FriendRequestView,
  NexusMoment,
  StreamLink,
  UserSettings,
  UserStatus,
  AccentColor,
} from '../models';
import { createDemoWorld, defaultSettings, directoryUsers, DEMO_ME_UID } from './demoSeed';
import { demoBackend } from '../services/demoBackend';
import { loadLiveExtras, loadLiveSocial } from '../services/adapter';
import { validateMedia, previewText } from '../lib/media';
import { DAY, uid, utcDateKey } from '../lib/util';
import { STORAGE_KEYS } from '../lib/storageKeys';
import type { GroupMeta } from '../services/liveHangout';

type LiveHangout = typeof import('../services/liveHangout');
let hangoutPromise: Promise<LiveHangout> | null = null;
/** Firestore social layer (groups, presence, friends, posts, communities). Live mode only. */
export const loadHangout = () => (hangoutPromise ??= import('../services/liveHangout'));

// ─── State ────────────────────────────────────────────────────────────────────

type SyncState = 'loading' | 'ready' | 'error';

export interface AppState {
  me: AppUser;
  users: Record<string, AppUser>;
  friendIds: string[];
  requests: FriendRequestView[];
  conversations: ChatConversation[];
  messages: Record<string, ChatMessage[]>;
  typing: Record<string, string[]>;
  activeConversationId: string | null;
  moments: NexusMoment[];
  flames: FlameStreak[];
  communities: CommunityView[];
  posts: CommunityPost[];
  notifications: AppNotification[];
  settings: UserSettings;
  sync: { conversations: SyncState; friends: SyncState };
  /** Live group-chat metadata (name, admins) keyed by conversation id. */
  groupMeta: Record<string, GroupMeta>;
  blockedIds: string[];
}

export interface Capabilities {
  editMessages: boolean;
  deleteMessages: boolean;
  groups: boolean;
  removeFriend: boolean;
  cancelFriendRequest: boolean;
}

export interface UploadControls {
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
  /** Remove the optimistic message on failure (the caller shows its own error UI). */
  discardOnError?: boolean;
}

export interface MessageDraft {
  text?: string;
  file?: File;
  replyToId?: string;
  momentReply?: ChatMessage['momentReply'];
}

const SETTINGS_KEY = STORAGE_KEYS.settings;
const COLORS: AccentColor[] = ['blue', 'green', 'purple', 'orange', 'pink', 'cyan'];

function colorFor(id: string): AccentColor {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return COLORS[Math.abs(h) % COLORS.length];
}

export function toAppUser(p: UserProfile, source: AppUser['source'], existing?: AppUser): AppUser {
  return {
    ...existing,
    ...p,
    color: existing?.color ?? colorFor(p.uid),
    status: p.presence === 'online' ? (existing?.status && existing.status !== 'offline' ? existing.status : 'online') : 'offline',
    source,
  };
}

export function unknownUser(id: string): AppUser {
  return { uid: id, username: 'unknown', displayName: 'Legends Hangout member', color: colorFor(id), status: 'offline', source: 'live' };
}

function loadSettings(): UserSettings {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    const saved = JSON.parse(raw) as Partial<UserSettings>;
    return {
      privacy: { ...base.privacy, ...saved.privacy },
      moments: { ...base.moments, ...saved.moments },
      notifications: { ...base.notifications, ...saved.notifications },
      appearance: { ...base.appearance, ...saved.appearance },
    };
  } catch {
    return base;
  }
}

function saveSettings(settings: UserSettings): void {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch { /* storage unavailable */ }
}

function messagePreview(m: ChatMessage): string {
  if (m.deletedAt) return 'Message deleted';
  if (m.systemEvent) return m.systemEvent;
  if (m.momentReply) return `Replied to a Moment: ${m.text ?? ''}`;
  return m.text || previewText(m.mediaKind);
}

function abortError(): DOMException {
  return new DOMException('Upload cancelled.', 'AbortError');
}

export function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === 'AbortError';
}

function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      v => { signal.removeEventListener('abort', onAbort); resolve(v); },
      e => { signal.removeEventListener('abort', onAbort); reject(e); },
    );
  });
}

const DEMO_REPLIES = ['Haha facts 😂', "That's legendary.", 'Say less 🔥', 'Love that!', "I'm in. What time?", 'Bet. Send me the details.', 'No way 😮', 'Okay that made my day 💙'];
const DEMO_MEDIA_REPLIES = ["That's fire 🔥", 'Okay this is clean.', 'Saving this one 💙', 'Wait, where was this?!', 'The colors on this 😮'];

function initialState(user: UserProfile, mode: AppMode): AppState {
  const world = createDemoWorld(user, { social: mode === 'demo' });
  const me: AppUser = { ...toAppUser(user, mode), status: 'online' };
  return {
    me,
    users: { ...world.users, [me.uid]: me },
    friendIds: world.friendIds,
    requests: world.requests,
    conversations: world.conversations,
    messages: world.messages,
    typing: {},
    activeConversationId: null,
    moments: world.moments,
    flames: world.flames,
    communities: world.communities,
    posts: world.posts,
    notifications: world.notifications,
    settings: loadSettings(),
    sync: mode === 'live' ? { conversations: 'loading', friends: 'loading' } : { conversations: 'ready', friends: 'ready' },
    groupMeta: {},
    blockedIds: [],
  };
}

// ─── Context ──────────────────────────────────────────────────────────────────

interface StoreValue {
  state: AppState;
  mode: AppMode;
  caps: Capabilities;
  actions: Actions;
}

const StoreContext = createContext<StoreValue | null>(null);

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside <StoreProvider>.');
  return value;
}

export const useAppState = () => useStore().state;
export const useActions = () => useStore().actions;

export function userOf(state: AppState, id: string): AppUser {
  return state.users[id] ?? unknownUser(id);
}

export function conversationTitle(state: AppState, c: ChatConversation): string {
  if (c.kind === 'group') return c.name || c.title || 'Group';
  const other = c.participantIds.find(p => p !== state.me.uid);
  return other ? userOf(state, other).displayName : c.title || 'Conversation';
}

export function otherParticipant(state: AppState, c: ChatConversation): AppUser | null {
  if (c.kind !== 'direct') return null;
  const other = c.participantIds.find(p => p !== state.me.uid);
  return other ? userOf(state, other) : null;
}

// ─── Provider ─────────────────────────────────────────────────────────────────

export type Actions = ReturnType<typeof createActions>;

export function StoreProvider({
  user,
  adapter,
  mode,
  onIncoming,
  children,
}: {
  user: UserProfile;
  adapter: BackendAdapter;
  mode: AppMode;
  onIncoming?: (n: AppNotification) => void;
  children: ReactNode;
}) {
  const [state, setState] = useState<AppState>(() => initialState(user, mode));
  const stateRef = useRef(state);
  stateRef.current = state;
  const incomingRef = useRef(onIncoming);
  incomingRef.current = onIncoming;
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const actions = useMemo(
    () => createActions({
      get: () => stateRef.current,
      set: (fn: (s: AppState) => AppState) => setState(prev => {
        const next = fn(prev);
        stateRef.current = next;
        return next;
      }),
      adapter,
      mode,
      later: (ms: number, fn: () => void) => {
        const t = setTimeout(() => { timers.current.delete(t); fn(); }, ms);
        timers.current.add(t);
      },
      notify: (n: AppNotification) => incomingRef.current?.(n),
    }),
    [adapter, mode],
  );

  // Clear simulator timers on sign-out / unmount.
  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current.clear(); }, []);

  // Persist settings (device preference).
  useEffect(() => { saveSettings(state.settings); }, [state.settings]);

  // ── LIVE MODE: subscribe to adapter streams ────────────────────────────────
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    actions.refreshLiveFriends().catch(() => {});
    let unsubscribe = () => {};
    try {
      unsubscribe = adapter.onConversationsChanged(async (convos: Conversation[]) => {
        await actions.ensureProfiles(convos.flatMap(c => c.participantIds));
        if (disposed) return;
        actions.mergeLiveConversations(convos);
      });
    } catch {
      setState(s => ({ ...s, sync: { ...s.sync, conversations: 'error' } }));
    }
    return () => { disposed = true; unsubscribe(); };
  }, [mode, adapter, actions]);

  // ── LIVE MODE: Legend Flames (Firestore) ───────────────────────────────────
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    let unsubscribe = () => {};
    loadLiveSocial()
      .then(social => {
        if (disposed) return;
        unsubscribe = social.subscribeFlames(stateRef.current.me.uid, flames => actions.setLiveFlames(flames));
      })
      .catch(() => {});
    return () => { disposed = true; unsubscribe(); };
  }, [mode, actions]);

  // ── LIVE MODE: Nexus Moments (mine + friends'), re-subscribed when friends change ──
  const friendKey = state.friendIds.join(',');
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    let unsubscribe = () => {};
    loadLiveSocial()
      .then(social => {
        if (disposed) return;
        const friends = friendKey ? friendKey.split(',') : [];
        unsubscribe = social.subscribeMoments(stateRef.current.me.uid, friends, moments => actions.mergeLiveMoments(moments));
      })
      .catch(() => {});
    return () => { disposed = true; unsubscribe(); };
  }, [mode, actions, friendKey]);

  // ── LIVE MODE: group chats, friends & requests in real time, block list ──
  useEffect(() => {
    if (mode !== 'live') return;
    let disposed = false;
    const unsubs: (() => void)[] = [];
    loadHangout().then(h => {
      if (disposed) return;
      unsubs.push(h.subscribeGroupMeta(meta => actions.setGroupMeta(meta)));
      let first = true;
      const refresh = () => { if (first) { first = false; return; } actions.refreshLiveFriends().catch(() => {}); };
      unsubs.push(h.subscribeFriendIds(refresh));
      let firstReq = true;
      unsubs.push(h.subscribeIncomingRequests(() => { if (firstReq) { firstReq = false; return; } actions.refreshLiveFriends().catch(() => {}); }));
      unsubs.push(h.subscribeBlocked(ids => setState(s => ({ ...s, blockedIds: ids }))));
    }).catch(() => {});
    return () => { disposed = true; unsubs.forEach(u => u()); };
  }, [mode, actions]);

  // ── LIVE MODE: presence heartbeat (respects "Show online status") ──────────
  const showOnline = state.settings.privacy.showOnlineStatus && state.me.status !== 'offline';
  useEffect(() => {
    if (mode !== 'live') return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const beat = () => loadHangout().then(h => h.heartbeat(showOnline && document.visibilityState === 'visible')).catch(() => {});
    beat();
    if (showOnline) timer = setInterval(beat, 60_000);
    document.addEventListener('visibilitychange', beat);
    const bye = () => { loadHangout().then(h => h.heartbeat(false)).catch(() => {}); };
    window.addEventListener('pagehide', bye);
    return () => { if (timer) clearInterval(timer); document.removeEventListener('visibilitychange', beat); window.removeEventListener('pagehide', bye); };
  }, [mode, showOnline]);

  // ── LIVE MODE: live profiles + online status of everyone I talk to ─────────
  const peopleKey = Array.from(new Set([...state.friendIds, ...state.conversations.flatMap(c => c.participantIds)]))
    .filter(id => id !== state.me.uid).sort().join(',');
  useEffect(() => {
    if (mode !== 'live' || !peopleKey) return;
    let disposed = false;
    let unsubscribe = () => {};
    loadHangout().then(h => {
      if (disposed) return;
      unsubscribe = h.subscribeProfiles(peopleKey.split(','), profiles => actions.mergeLiveProfiles(profiles));
    }).catch(() => {});
    const tick = setInterval(() => actions.expirePresence(), 60_000);
    return () => { disposed = true; unsubscribe(); clearInterval(tick); };
  }, [mode, actions, peopleKey]);

  const activeId = state.activeConversationId;
  const activeIsLive = state.conversations.find(c => c.id === activeId)?.source === 'live';
  useEffect(() => {
    if (mode !== 'live' || !activeId || !activeIsLive) return;
    const unsubMessages = adapter.onMessagesChanged(activeId, (msgs: Message[]) => actions.mergeLiveMessages(activeId, msgs));
    let unsubTyping = () => {};
    try { unsubTyping = adapter.onTypingChanged(activeId, typers => actions.setTypingState(activeId, typers)); } catch { /* typing is best-effort */ }
    return () => { unsubMessages(); unsubTyping(); };
  }, [mode, adapter, actions, activeId, activeIsLive]);

  const caps: Capabilities = useMemo(() => (mode === 'demo'
    ? { editMessages: true, deleteMessages: true, groups: true, removeFriend: true, cancelFriendRequest: true }
    : { editMessages: false, deleteMessages: false, groups: true, removeFriend: true, cancelFriendRequest: true }), [mode]);

  const value = useMemo(() => ({ state, mode, caps, actions }), [state, mode, caps, actions]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

// ─── Actions ──────────────────────────────────────────────────────────────────

interface ActionDeps {
  get: () => AppState;
  set: (fn: (s: AppState) => AppState) => void;
  adapter: BackendAdapter;
  mode: AppMode;
  later: (ms: number, fn: () => void) => void;
  notify: (n: AppNotification) => void;
}

function createActions({ get, set, adapter, mode, later, notify }: ActionDeps) {
  const pendingReplies = new Set<string>();
  const failedDrafts = new Map<string, MessageDraft>();

  // ── helpers ───────────────────────────────────────────────────────────────
  const updateMsgs = (convId: string, fn: (list: ChatMessage[]) => ChatMessage[]) =>
    set(s => ({ ...s, messages: { ...s.messages, [convId]: fn(s.messages[convId] ?? []) } }));

  const updateMsg = (convId: string, msgId: string, fn: (m: ChatMessage) => ChatMessage) =>
    updateMsgs(convId, list => list.map(m => (m.id === msgId ? fn(m) : m)));

  const updateConv = (convId: string, fn: (c: ChatConversation) => ChatConversation) =>
    set(s => ({ ...s, conversations: s.conversations.map(c => (c.id === convId ? fn(c) : c)) }));

  const refreshPreview = (convId: string) => set(s => {
    const list = s.messages[convId] ?? [];
    const last = [...list].reverse().find(m => !m.systemEvent) ?? list[list.length - 1];
    return {
      ...s,
      conversations: s.conversations.map(c => (c.id === convId && last
        ? { ...c, preview: messagePreview(last), updatedAt: Math.max(c.updatedAt, last.createdAt) }
        : c)),
    };
  });

  const updateCommunity = (id: string, fn: (c: CommunityView) => CommunityView) =>
    set(s => ({ ...s, communities: s.communities.map(c => (c.id === id ? fn(c) : c)) }));

  const pushNotification = (n: Omit<AppNotification, 'id' | 'createdAt' | 'read'>, prefKey?: keyof UserSettings['notifications']) => {
    if (prefKey && !get().settings.notifications[prefKey]) return;
    const full: AppNotification = { ...n, id: uid('n'), createdAt: Date.now(), read: false };
    set(s => ({ ...s, notifications: [full, ...s.notifications] }));
    notify(full);
  };

  const systemLine = (convId: string, text: string) => updateMsgs(convId, list => [...list, {
    id: uid('sys'), conversationId: convId, senderId: get().me.uid, systemEvent: text, createdAt: Date.now(), status: 'read', reactions: {},
  }]);

  const ensureUserFromProfile = (p: UserProfile) =>
    set(s => ({ ...s, users: { ...s.users, [p.uid]: toAppUser(p, 'live', s.users[p.uid]) } }));

  /** Local (on-device) upload used for demo mode and for destinations without a backend contract. */
  const localUpload = (file: File, controls?: UploadControls) =>
    withAbort(demoBackend.uploadMedia(file, { onProgress: controls?.onProgress, signal: controls?.signal } as UploadOptions), controls?.signal);

  const markFlamePending = (friendId: string) => set(s => ({
    ...s,
    flames: s.flames.map(f => (f.friendId === friendId && !f.contributions[s.me.uid] ? { ...f, pendingValidation: true } : f)),
  }));

  // ── demo simulator ────────────────────────────────────────────────────────
  function simulateCounterpart(convId: string, withMedia: boolean) {
    if (mode !== 'demo') return;
    const s = get();
    const conv = s.conversations.find(c => c.id === convId);
    if (!conv) return;
    const me = s.me.uid;
    const others = conv.participantIds.filter(id => id !== me);
    const awake = others.filter(id => ['online', 'away', 'busy'].includes(s.users[id]?.status ?? 'offline'));

    later(900, () => updateMsgs(convId, list => list.map(m => (m.senderId === me && m.status === 'sent' ? { ...m, status: 'delivered' } : m))));
    if (!awake.length) return;

    const responder = awake[Math.floor(Math.random() * awake.length)];
    later(2000, () => updateMsgs(convId, list => list.map(m => (m.senderId === me && !m.failed && (m.status === 'sent' || m.status === 'delivered')
      ? { ...m, status: 'read', readBy: conv.kind === 'group' ? Array.from(new Set([...(m.readBy ?? []), ...awake])) : m.readBy }
      : m))));

    if (pendingReplies.has(convId)) return;
    pendingReplies.add(convId);
    later(2700, () => set(st => ({ ...st, typing: { ...st.typing, [convId]: [responder] } })));
    later(4300 + Math.random() * 1400, () => {
      pendingReplies.delete(convId);
      const pool = withMedia ? DEMO_MEDIA_REPLIES : DEMO_REPLIES;
      const text = pool[Math.floor(Math.random() * pool.length)];
      const isActive = get().activeConversationId === convId;
      const reply: ChatMessage = {
        id: uid('msg'), conversationId: convId, senderId: responder, text, createdAt: Date.now(),
        status: isActive ? 'read' : 'delivered', reactions: {},
      };
      set(st => ({ ...st, typing: { ...st.typing, [convId]: [] } }));
      updateMsgs(convId, list => [...list, reply]);
      refreshPreview(convId);
      if (!isActive) {
        updateConv(convId, c => ({ ...c, unreadCount: c.unreadCount + 1 }));
        const sender = get().users[responder];
        pushNotification({
          kind: 'message',
          title: conv.kind === 'group' ? `${sender?.displayName ?? 'Someone'} in ${conv.name}` : sender?.displayName ?? 'New message',
          body: text,
          actorId: responder,
          route: `/messages/${convId}`,
        }, 'messages');
      }
    });
  }

  const api = {
    // ── Live sync (live mode only) ──────────────────────────────────────────
    async ensureProfiles(uids: string[]): Promise<void> {
      const missing = Array.from(new Set(uids)).filter(id => id !== get().me.uid && get().users[id]?.source !== 'live');
      const profiles = await Promise.all(missing.map(id => adapter.getProfile(id).catch(() => null)));
      profiles.forEach(p => p && ensureUserFromProfile(p));
    },

    mergeLiveConversations(convos: Conversation[]) {
      set(s => {
        const me = s.me.uid;
        const existing = new Map(s.conversations.map(c => [c.id, c]));
        const live: ChatConversation[] = convos.map(c => {
          const prev = existing.get(c.id);
          const other = c.participantIds.find(p => p !== me) ?? '';
          const group = s.groupMeta[c.id];
          if (group) {
            return {
              ...c, kind: 'group', name: group.name, title: group.name, description: group.description, adminIds: group.adminIds,
              color: colorFor(c.id), createdAt: prev?.createdAt ?? c.updatedAt, createdBy: group.createdBy, muted: prev?.muted,
              unreadCount: prev && s.activeConversationId !== c.id ? Math.max(prev.unreadCount, c.unreadCount) : c.unreadCount,
              source: 'live',
            };
          }
          return {
            ...c,
            kind: 'direct',
            title: s.users[other]?.displayName ?? c.title,
            adminIds: [],
            color: s.users[other]?.color ?? colorFor(other),
            createdAt: prev?.createdAt ?? c.updatedAt,
            createdBy: prev?.createdBy ?? me,
            unreadCount: prev && s.activeConversationId !== c.id ? Math.max(prev.unreadCount, c.unreadCount) : c.unreadCount,
            source: 'live',
          };
        });
        const ids = new Set(live.map(c => c.id));
        return {
          ...s,
          // Live mode: the snapshot is the full list (also drops groups you left or were removed from).
          conversations: [...live, ...s.conversations.filter(c => !ids.has(c.id) && c.source !== 'live')],
          sync: { ...s.sync, conversations: 'ready' },
        };
      });
    },

    /** Live Moments from Firestore. Keeps this viewer's own seen/reaction state, which is device-local. */
    mergeLiveMoments(moments: NexusMoment[]) {
      set(s => {
        const prev = new Map(s.moments.map(m => [m.id, m]));
        const seen = new Set<string>();
        const next = moments.filter(m => !seen.has(m.id) && seen.add(m.id)).map(m => {
          const old = prev.get(m.id);
          return old ? { ...m, viewerIds: old.viewerIds, reactions: old.reactions } : m;
        });
        return { ...s, moments: next };
      });
      api.ensureProfiles(moments.map(m => m.ownerId)).catch(() => {});
    },

    setGroupMeta(meta: Record<string, GroupMeta>) {
      set(s => ({
        ...s,
        groupMeta: meta,
        conversations: s.conversations.map(c => {
          const g = meta[c.id];
          return g ? { ...c, kind: 'group', name: g.name, title: g.name, description: g.description, adminIds: g.adminIds, createdBy: g.createdBy } : c;
        }),
      }));
    },

    mergeLiveProfiles(profiles: (UserProfile & { lastSeenAt?: number; coverUrl?: string })[]) {
      set(s => {
        const users = { ...s.users };
        profiles.forEach(p => {
          if (p.uid === s.me.uid) return;
          const prev = users[p.uid];
          users[p.uid] = { ...toAppUser(p, 'live', prev), status: p.presence === 'online' ? 'online' : 'offline', lastSeenAt: p.lastSeenAt, coverUrl: p.coverUrl };
        });
        return { ...s, users };
      });
    },

    /** Mark users offline once their last heartbeat is too old. */
    expirePresence() {
      const cutoff = Date.now() - 150_000;
      set(s => {
        let changed = false;
        const users = { ...s.users };
        Object.values(users).forEach(u => {
          if (u.uid !== s.me.uid && u.source === 'live' && u.status !== 'offline' && (u.lastSeenAt ?? 0) < cutoff) {
            users[u.uid] = { ...u, status: 'offline' };
            changed = true;
          }
        });
        return changed ? { ...s, users } : s;
      });
    },

    /** Live Flames from Firestore. */
    setLiveFlames(flames: FlameStreak[]) {
      set(s => ({ ...s, flames }));
      api.ensureProfiles(flames.map(f => f.friendId)).catch(() => {});
    },

    mergeLiveMessages(convId: string, msgs: Message[]) {
      updateMsgs(convId, local => {
        const snapshotIds = new Set(msgs.map(m => m.id));
        const pending = local.filter(m => (m.status === 'sending' || m.failed) && !snapshotIds.has(m.id));
        const byId = new Map(local.map(m => [m.id, m]));
        const merged: ChatMessage[] = msgs.map(m => {
          const prev = byId.get(m.id);
          return {
            ...prev,
            ...m,
            attachment: m.mediaUrl && m.mediaKind
              ? { url: m.mediaUrl, kind: m.mediaKind, name: prev?.attachment?.name ?? `${m.mediaKind} attachment`, size: prev?.attachment?.size ?? 0, mime: prev?.attachment?.mime ?? '' }
              : undefined,
          };
        });
        return [...merged, ...pending];
      });
      refreshPreview(convId);
    },

    setTypingState(convId: string, typers: string[]) {
      set(s => ({ ...s, typing: { ...s.typing, [convId]: typers } }));
    },

    async refreshLiveFriends(): Promise<void> {
      if (mode !== 'live') return;
      const me = get().me.uid;
      try {
        const h = await loadHangout();
        const [friends, requests, outgoing] = await Promise.all([adapter.listFriends(me), adapter.listFriendRequests(me), h.listOutgoingRequests().catch(() => [])]);
        friends.forEach(ensureUserFromProfile);
        await api.ensureProfiles([...requests.map(r => r.fromUid), ...outgoing.map(r => r.toUid)]);
        set(s => ({
          ...s,
          friendIds: friends.map(f => f.uid),
          requests: [
            ...requests.map(r => ({ ...r, source: 'live' as const })),
            ...outgoing.map(r => ({ id: r.id, fromUid: me, toUid: r.toUid, status: 'pending' as const, createdAt: r.createdAt, source: 'live' as const })),
          ],
          sync: { ...s.sync, friends: 'ready' },
        }));
      } catch {
        set(s => ({ ...s, sync: { ...s.sync, friends: 'error' } }));
      }
    },

    // ── Conversations ───────────────────────────────────────────────────────
    openConversation(convId: string | null) {
      const s = get();
      if (s.activeConversationId === convId) return;
      set(st => ({ ...st, activeConversationId: convId }));
      if (!convId) return;
      const conv = s.conversations.find(c => c.id === convId);
      if (!conv) return;
      const me = s.me.uid;
      updateConv(convId, c => ({ ...c, unreadCount: 0 }));
      set(st => ({
        ...st,
        notifications: st.notifications.map(n => (n.kind === 'message' && n.route === `/messages/${convId}` ? { ...n, read: true } : n)),
      }));
      const list = s.messages[convId] ?? [];
      const lastIncoming = [...list].reverse().find(m => m.senderId !== me && !m.systemEvent);
      if (lastIncoming && s.settings.privacy.readReceipts) {
        updateMsgs(convId, l => l.map(m => (m.senderId !== me && m.status !== 'read' ? { ...m, status: 'read' } : m)));
        adapter.markAsRead(convId, lastIncoming.id).catch(() => {});
      }
    },

    async startDirect(userId: string): Promise<string> {
      const s = get();
      const me = s.me.uid;
      const existing = s.conversations.find(c => c.kind === 'direct' && c.participantIds.includes(userId) && c.participantIds.includes(me));
      if (existing) return existing.id;
      const conv = await adapter.getOrCreateConversation(userId);
      const user = get().users[userId];
      set(st => (st.conversations.some(c => c.id === conv.id) ? st : {
        ...st,
        conversations: [{
          ...conv,
          kind: 'direct',
          title: user?.displayName ?? conv.title,
          adminIds: [],
          color: user?.color ?? colorFor(userId),
          createdAt: Date.now(),
          createdBy: me,
          source: mode,
        }, ...st.conversations],
        messages: { ...st.messages, [conv.id]: st.messages[conv.id] ?? [] },
      }));
      return conv.id;
    },

    async sendMessage(convId: string, draft: MessageDraft, controls?: UploadControls): Promise<void> {
      const s = get();
      const conv = s.conversations.find(c => c.id === convId);
      if (!conv) throw new Error('This conversation is no longer available.');
      const me = s.me.uid;
      let text = draft.text?.trim() || undefined;
      if (!text && !draft.file) return;
      if (draft.momentReply && conv.source === 'live') text = `↪ Replied to your Moment: ${text ?? ''}`;

      let kind: MediaKind | undefined;
      if (draft.file) {
        const check = validateMedia(draft.file);
        if (!check.ok) throw new Error(check.error);
        kind = check.kind;
      }
      const tempId = uid('tmp');
      const localUrl = draft.file ? URL.createObjectURL(draft.file) : undefined;
      const optimistic: ChatMessage = {
        id: tempId, conversationId: convId, senderId: me, text, replyToId: draft.replyToId, createdAt: Date.now(),
        status: 'sending', reactions: {}, momentReply: conv.source === 'live' ? undefined : draft.momentReply,
        ...(draft.file && kind && localUrl ? {
          mediaUrl: localUrl, mediaKind: kind,
          attachment: { url: localUrl, kind, name: draft.file.name, size: draft.file.size, mime: draft.file.type },
        } : {}),
      };
      updateMsgs(convId, list => [...list, optimistic]);
      refreshPreview(convId);

      try {
        let mediaUrl: string | undefined;
        if (draft.file) {
          const uploaded = conv.source === 'live'
            ? await withAbort(adapter.uploadMedia(draft.file, { onProgress: controls?.onProgress, signal: controls?.signal } as UploadOptions), controls?.signal)
            : await localUpload(draft.file, controls);
          mediaUrl = uploaded.url;
        }
        const payload: Omit<Message, 'id' | 'createdAt' | 'status'> = {
          conversationId: convId,
          senderId: me,
          ...(text ? { text } : {}),
          ...(mediaUrl && kind ? { mediaUrl, mediaKind: kind } : {}),
          ...(draft.replyToId ? { replyToId: draft.replyToId } : {}),
        };
        const saved = conv.source === 'live' ? await adapter.sendMessage(payload) : await demoBackend.sendMessage(payload);
        failedDrafts.delete(tempId);
        updateMsgs(convId, list => (list.some(m => m.id === saved.id)
          ? list.filter(m => m.id !== tempId)
          : list.map(m => (m.id === tempId ? {
            ...m, id: saved.id, createdAt: saved.createdAt, status: 'sent', failed: false,
            mediaUrl: saved.mediaUrl ?? m.mediaUrl,
            attachment: m.attachment ? { ...m.attachment, url: saved.mediaUrl ?? m.attachment.url } : undefined,
          } : m))));
        refreshPreview(convId);
        if (draft.file && conv.kind === 'direct') {
          const other = conv.participantIds.find(p => p !== me);
          if (other && conv.source === 'live') {
            // Live: record today's Legend Flame contribution in Firestore.
            loadLiveSocial().then(social => social.contributeFlame(other)).catch(() => {});
          } else if (other) {
            markFlamePending(other);
          }
        }
        simulateCounterpart(convId, Boolean(draft.file));
      } catch (err) {
        if (isAbort(err) || controls?.discardOnError) {
          updateMsgs(convId, list => list.filter(m => m.id !== tempId));
          refreshPreview(convId);
        } else {
          failedDrafts.set(tempId, draft);
          updateMsg(convId, tempId, m => ({ ...m, failed: true }));
        }
        throw err;
      }
    },

    async retryMessage(convId: string, msgId: string): Promise<void> {
      const draft = failedDrafts.get(msgId);
      updateMsgs(convId, list => list.filter(m => m.id !== msgId));
      failedDrafts.delete(msgId);
      if (draft) await api.sendMessage(convId, draft);
    },

    discardFailed(convId: string, msgId: string) {
      failedDrafts.delete(msgId);
      updateMsgs(convId, list => list.filter(m => m.id !== msgId));
      refreshPreview(convId);
    },

    editMessage(convId: string, msgId: string, text: string) {
      const clean = text.trim();
      if (!clean) throw new Error('A message cannot be empty. Delete it instead.');
      updateMsg(convId, msgId, m => ({ ...m, text: clean, editedAt: Date.now() }));
      refreshPreview(convId);
    },

    deleteMessage(convId: string, msgId: string) {
      updateMsg(convId, msgId, m => ({
        ...m, text: undefined, mediaUrl: undefined, mediaKind: undefined, attachment: undefined, momentReply: undefined, reactions: {}, deletedAt: Date.now(),
      }));
      refreshPreview(convId);
    },

    async toggleReaction(convId: string, msgId: string, emoji: string) {
      const me = get().me.uid;
      const msg = get().messages[convId]?.find(m => m.id === msgId);
      if (!msg || msg.deletedAt) return;
      const had = msg.reactions?.[emoji]?.includes(me) ?? false;
      const apply = (add: boolean) => updateMsg(convId, msgId, m => {
        const current = m.reactions?.[emoji] ?? [];
        const next = add ? Array.from(new Set([...current, me])) : current.filter(u => u !== me);
        const reactions = { ...m.reactions, [emoji]: next };
        if (!next.length) delete reactions[emoji];
        return { ...m, reactions };
      });
      apply(!had);
      const conv = get().conversations.find(c => c.id === convId);
      const api = conv?.source === 'live' ? adapter : demoBackend;
      try {
        await (had ? api.removeReaction : api.addReaction)({ messageId: msgId, conversationId: convId, emoji, uid: me });
      } catch (err) {
        apply(had);
        throw err;
      }
    },

    sendTyping(convId: string, isTyping: boolean) {
      if (!get().settings.privacy.typingIndicators) return;
      const conv = get().conversations.find(c => c.id === convId);
      if (conv?.source === 'live') adapter.setTyping(convId, isTyping).catch(() => {});
    },

    toggleMute(convId: string) {
      updateConv(convId, c => ({ ...c, muted: !c.muted }));
    },

    // ── Groups (no backend contract yet → local) ────────────────────────────
    async createGroup(name: string, memberIds: string[]): Promise<string> {
      if (mode === 'live') {
        const h = await loadHangout();
        const id = await h.createGroup(name, memberIds);
        return id;
      }
      const s = get();
      const id = uid('group');
      const members = Array.from(new Set([s.me.uid, ...memberIds]));
      const conv: ChatConversation = {
        id, kind: 'group', name: name.trim(), title: name.trim(), participantIds: members, preview: '',
        updatedAt: Date.now(), unreadCount: 0, adminIds: [s.me.uid], color: colorFor(id), createdAt: Date.now(),
        createdBy: s.me.uid, source: 'demo',
      };
      set(st => ({ ...st, conversations: [conv, ...st.conversations], messages: { ...st.messages, [id]: [] } }));
      systemLine(id, `${s.me.displayName} created the group`);
      refreshPreview(id);
      return id;
    },

    async updateGroup(convId: string, updates: { name?: string; description?: string }) {
      if (mode === 'live') { await (await loadHangout()).updateGroup(convId, updates); return; }
      const s = get();
      const conv = s.conversations.find(c => c.id === convId);
      updateConv(convId, c => ({ ...c, ...updates, title: updates.name ?? c.title }));
      if (updates.name && conv && updates.name !== conv.name) systemLine(convId, `${s.me.displayName} renamed the group to "${updates.name}"`);
    },

    async addGroupMembers(convId: string, uids: string[]) {
      const s = get();
      const conv = s.conversations.find(c => c.id === convId);
      if (!conv) return;
      if (mode === 'live') {
        await (await loadHangout()).setGroupMembers(convId, Array.from(new Set([...conv.participantIds, ...uids])), conv.adminIds);
        return;
      }
      const added = uids.filter(u => !conv.participantIds.includes(u));
      if (!added.length) return;
      updateConv(convId, c => ({ ...c, participantIds: [...c.participantIds, ...added] }));
      systemLine(convId, `${s.me.displayName} added ${added.map(u => userOf(s, u).displayName).join(', ')}`);
      refreshPreview(convId);
    },

    async removeGroupMember(convId: string, memberId: string) {
      const s = get();
      if (mode === 'live') {
        const conv = s.conversations.find(c => c.id === convId);
        if (conv) await (await loadHangout()).setGroupMembers(convId, conv.participantIds.filter(p => p !== memberId), conv.adminIds.filter(a => a !== memberId));
        return;
      }
      updateConv(convId, c => ({ ...c, participantIds: c.participantIds.filter(p => p !== memberId), adminIds: c.adminIds.filter(p => p !== memberId) }));
      systemLine(convId, `${s.me.displayName} removed ${userOf(s, memberId).displayName}`);
      refreshPreview(convId);
    },

    async toggleGroupAdmin(convId: string, memberId: string) {
      if (mode === 'live') {
        const conv = get().conversations.find(c => c.id === convId);
        if (conv) await (await loadHangout()).setGroupMembers(convId, conv.participantIds, conv.adminIds.includes(memberId) ? conv.adminIds.filter(a => a !== memberId) : [...conv.adminIds, memberId]);
        return;
      }
      updateConv(convId, c => ({ ...c, adminIds: c.adminIds.includes(memberId) ? c.adminIds.filter(a => a !== memberId) : [...c.adminIds, memberId] }));
    },

    async leaveConversation(convId: string) {
      const conv = get().conversations.find(c => c.id === convId);
      if (mode === 'live' && conv?.kind === 'group') await (await loadHangout()).leaveGroup(convId);
      set(s => {
        const messages = { ...s.messages };
        delete messages[convId];
        return {
          ...s,
          conversations: s.conversations.filter(c => c.id !== convId),
          messages,
          activeConversationId: s.activeConversationId === convId ? null : s.activeConversationId,
        };
      });
    },

    // ── Friends ─────────────────────────────────────────────────────────────
    async searchUsers(query: string): Promise<AppUser[]> {
      const q = query.trim().toLowerCase().replace(/^@/, '');
      if (!q) return [];
      const s = get();
      if (mode === 'live') {
        const extras = await loadLiveExtras();
        const found = await extras.findUsersByUsername(q);
        found.forEach(ensureUserFromProfile);
        const latest = get();
        return found.filter(p => p.uid !== latest.me.uid).map(p => latest.users[p.uid] ?? toAppUser(p, 'live'));
      }
      await new Promise(r => setTimeout(r, 220));
      return Object.values(directoryUsers())
        .map(u => s.users[u.uid] ?? u)
        .filter(u => u.uid !== s.me.uid && (u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q)));
    },

    async sendFriendRequest(toUid: string) {
      const s = get();
      const me = s.me.uid;
      if (s.friendIds.includes(toUid)) return;
      if (s.requests.some(r => r.status === 'pending' && ((r.fromUid === me && r.toUid === toUid) || (r.fromUid === toUid && r.toUid === me)))) {
        throw new Error('A pending request already exists.');
      }
      await adapter.sendFriendRequest(toUid);
      if (mode === 'live') { await api.refreshLiveFriends(); return; }
      const req: FriendRequestView = { id: uid('req'), fromUid: me, toUid, status: 'pending', createdAt: Date.now(), source: mode };
      set(st => ({ ...st, requests: [req, ...st.requests] }));
      // Demo: online users accept after a moment so the full flow can be seen.
      if (mode === 'demo' && ['online', 'away'].includes(s.users[toUid]?.status ?? '')) {
        later(6000, () => {
          const still = get().requests.find(r => r.id === req.id && r.status === 'pending');
          if (!still) return;
          set(st => ({
            ...st,
            requests: st.requests.map(r => (r.id === req.id ? { ...r, status: 'accepted' } : r)),
            friendIds: Array.from(new Set([...st.friendIds, toUid])),
          }));
          pushNotification({
            kind: 'friend_request', title: `${userOf(get(), toUid).displayName} accepted your friend request`,
            body: 'You can now message each other and start a Legend Flame.', actorId: toUid, route: '/friends',
          }, 'friendRequests');
        });
      }
    },

    async cancelFriendRequest(requestId: string) {
      if (mode === 'live') await (await loadHangout()).cancelFriendRequest(requestId);
      set(s => ({ ...s, requests: s.requests.filter(r => r.id !== requestId) }));
    },

    async respondFriendRequest(requestId: string, accept: boolean): Promise<void> {
      const req = get().requests.find(r => r.id === requestId);
      if (!req) throw new Error('This request is no longer available.');
      await adapter.respondToFriendRequest(requestId, accept);
      set(s => ({
        ...s,
        requests: s.requests.map(r => (r.id === requestId ? { ...r, status: accept ? 'accepted' : 'rejected' } : r)),
        friendIds: accept ? Array.from(new Set([...s.friendIds, req.fromUid])) : s.friendIds,
        notifications: s.notifications.map(n => (n.refId === requestId ? { ...n, read: true, resolved: accept ? 'accepted' : 'declined' } : n)),
      }));
      if (mode === 'live') api.refreshLiveFriends().catch(() => {});
    },

    async removeFriend(friendId: string) {
      if (mode === 'live') await (await loadHangout()).removeFriend(friendId);
      set(s => ({ ...s, friendIds: s.friendIds.filter(f => f !== friendId) }));
    },

    // ── Profile & settings ──────────────────────────────────────────────────
    async updateProfile(updates: { displayName?: string; bio?: string }) {
      const me = get().me;
      const clean = {
        ...(updates.displayName !== undefined ? { displayName: updates.displayName.trim() } : {}),
        ...(updates.bio !== undefined ? { bio: updates.bio.trim() } : {}),
      };
      if (clean.displayName !== undefined && clean.displayName.length < 2) throw new Error('Display name must be at least 2 characters.');
      await adapter.updateProfile(me.uid, clean);
      set(s => {
        const nextMe = { ...s.me, ...clean };
        return { ...s, me: nextMe, users: { ...s.users, [nextMe.uid]: nextMe } };
      });
    },

    async setAvatar(file: File, controls?: UploadControls) {
      const check = validateMedia(file, ['image']);
      if (!check.ok) throw new Error(check.error);
      let url: string;
      if (mode === 'live') {
        const extras = await loadLiveExtras();
        const result = await extras.uploadAvatar(file, { onProgress: controls?.onProgress });
        url = result.url;
        await adapter.updateProfile(get().me.uid, { avatarUrl: url });
      } else {
        url = (await localUpload(file, controls)).url;
      }
      set(s => {
        const nextMe = { ...s.me, avatarUrl: url };
        return { ...s, me: nextMe, users: { ...s.users, [nextMe.uid]: nextMe } };
      });
    },

    async setCover(file: File, controls?: UploadControls) {
      const check = validateMedia(file, ['image']);
      if (!check.ok) throw new Error(check.error);
      let url: string;
      if (mode === 'live') {
        const h = await loadHangout();
        url = (await h.uploadSharedMedia(file, `covers_${get().me.uid}`, controls)).url;
        await h.setCover(url);
      } else {
        url = (await localUpload(file, controls)).url;
      }
      set(s => {
        const nextMe = { ...s.me, coverUrl: url };
        return { ...s, me: nextMe, users: { ...s.users, [nextMe.uid]: nextMe } };
      });
    },

    removeAvatar() {
      if (mode === 'live') loadHangout().then(h => h.clearAvatar()).catch(() => {});
      set(s => {
        const nextMe = { ...s.me, avatarUrl: undefined };
        return { ...s, me: nextMe, users: { ...s.users, [nextMe.uid]: nextMe } };
      });
    },

    setStatus(status: UserStatus) {
      set(s => {
        const nextMe = { ...s.me, status, presence: status === 'offline' ? 'offline' as const : 'online' as const };
        return { ...s, me: nextMe, users: { ...s.users, [nextMe.uid]: nextMe } };
      });
    },

    updateSettings(fn: (s: UserSettings) => UserSettings) {
      set(s => ({ ...s, settings: fn(s.settings) }));
    },

    async signOut() {
      await adapter.signOut();
    },

    // ── Nexus Moments (live: Firestore via liveSocial.ts; demo: local) ──────
    async publishMoment(input: { file: File; caption?: string; audience: MomentAudience; selectedUids?: string[] }, controls?: UploadControls) {
      const check = validateMedia(input.file);
      if (!check.ok) throw new Error(check.error);
      if (input.audience === 'selected' && !input.selectedUids?.length) throw new Error('Choose at least one person for a custom audience.');
      if (mode === 'live') {
        const social = await loadLiveSocial();
        const moment = await withAbort(
          social.publishMoment({ file: input.file, caption: input.caption, audience: input.audience }, { onProgress: controls?.onProgress, signal: controls?.signal } as UploadOptions),
          controls?.signal,
        );
        set(s => ({ ...s, moments: [moment, ...s.moments.filter(m => m.id !== moment.id)] }));
        return moment.id;
      }
      const uploaded = await localUpload(input.file, controls);
      const now = Date.now();
      const me = get().me.uid;
      const moment: NexusMoment = {
        id: uid('mo'), ownerId: me, mediaUrl: uploaded.url, mediaKind: check.kind, caption: input.caption?.trim() || undefined,
        audience: input.audience, selectedUids: input.audience === 'selected' ? input.selectedUids : undefined,
        createdAt: now, expiresAt: now + DAY, reactions: {}, viewerIds: [], mediaName: input.file.name, source: 'demo',
      };
      set(s => ({ ...s, moments: [moment, ...s.moments] }));
      if (mode === 'demo' && input.audience !== 'private') {
        const viewers = input.audience === 'selected' ? input.selectedUids ?? [] : get().friendIds.filter(f => get().users[f]?.status !== 'offline');
        const reactor = viewers[0];
        if (reactor) {
          later(7000, () => {
            set(s => ({
              ...s,
              moments: s.moments.map(m => (m.id === moment.id ? { ...m, viewerIds: viewers.slice(0, 3), reactions: { '🔥': [reactor] } } : m)),
            }));
            pushNotification({
              kind: 'reaction', title: `${userOf(get(), reactor).displayName} reacted 🔥 to your Moment`,
              body: moment.caption ? `“${moment.caption}”` : 'Your latest Moment', actorId: reactor, route: '/moments/archive',
            }, 'reactions');
          });
        }
      }
      return moment.id;
    },

    markMomentViewed(momentId: string) {
      const me = get().me.uid;
      const target = get().moments.find(m => m.id === momentId);
      if (!target || target.ownerId === me || target.viewerIds.includes(me)) return;
      set(s => ({
        ...s,
        moments: s.moments.map(m => (m.id === momentId && m.ownerId !== me && !m.viewerIds.includes(me) ? { ...m, viewerIds: [...m.viewerIds, me] } : m)),
      }));
    },

    toggleMomentReaction(momentId: string, emoji: string) {
      const me = get().me.uid;
      const target = get().moments.find(m => m.id === momentId);
      // Live: Bob's rules let only the owner update a Moment, so a reaction is delivered to the
      // owner as a private reply in your direct messages.
      if (mode === 'live' && target?.source === 'live' && target.ownerId !== me && !(target.reactions[emoji] ?? []).includes(me)) {
        api.replyToMoment(momentId, `Reacted ${emoji} to your Moment`).catch(() => {});
      }
      set(s => ({
        ...s,
        moments: s.moments.map(m => {
          if (m.id !== momentId) return m;
          const list = m.reactions[emoji] ?? [];
          const next = list.includes(me) ? list.filter(u => u !== me) : [...list, me];
          const reactions = { ...m.reactions, [emoji]: next };
          if (!next.length) delete reactions[emoji];
          return { ...m, reactions };
        }),
      }));
    },

    async replyToMoment(momentId: string, text: string): Promise<string | undefined> {
      const moment = get().moments.find(m => m.id === momentId);
      if (!moment) throw new Error('This Moment is no longer available.');
      if (!text.trim()) return;
      const convId = await api.startDirect(moment.ownerId);
      await api.sendMessage(convId, {
        text,
        momentReply: { momentId, ownerId: moment.ownerId, kind: moment.mediaKind, preview: moment.mediaKind === 'image' ? moment.mediaUrl : undefined },
      });
      return convId;
    },

    deleteMoment(momentId: string) {
      const target = get().moments.find(m => m.id === momentId);
      set(s => ({ ...s, moments: s.moments.filter(m => m.id !== momentId) }));
      if (mode === 'live' && target?.source === 'live') {
        loadLiveSocial()
          .then(social => social.deleteMoment(momentId))
          .catch(() => set(s => ({ ...s, moments: [target, ...s.moments.filter(m => m.id !== momentId)] })));
      }
    },

    // ── Communities (no backend contract yet → local) ───────────────────────
    createCommunity(input: { title: string; description: string; category: string; privacy: CommunityPrivacy; iconSymbol: string; colorScheme: string }): string {
      const me = get().me;
      const title = input.title.trim();
      if (title.length < 3) throw new Error('Community name must be at least 3 characters.');
      if (get().communities.some(c => c.title.toLowerCase() === title.toLowerCase())) throw new Error('A community with that name already exists.');
      const id = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'community'}-${uid().slice(0, 5)}`;
      const channelList: CommunityChannel[] = [
        { id: 'announcements', name: 'announcements', kind: 'announcements', description: 'Official updates.' },
        { id: 'general', name: 'general', kind: 'text', description: 'Talk about anything.' },
      ];
      const community: CommunityView = {
        id, title, description: input.description.trim(), tag: input.category.toUpperCase(), category: input.category,
        iconSymbol: input.iconSymbol, colorScheme: input.colorScheme, memberCount: 1, channels: channelList.map(c => c.name),
        channelList, createdAt: Date.now(), ownerUid: me.uid, privacy: input.privacy,
        members: [{ communityId: id, uid: me.uid, role: 'owner', joinedAt: Date.now() }],
        streamLinks: [], joinRequests: [], pendingInvites: [], rules: ['Be respectful.'], source: 'demo',
      };
      const welcome: CommunityPost = {
        id: uid('post'), communityId: id, channelId: 'announcements', authorId: me.uid, announcement: true,
        text: `Welcome to ${title}! This community was just created.`, createdAt: Date.now(), reactions: {},
      };
      set(s => ({ ...s, communities: [community, ...s.communities], posts: [welcome, ...s.posts] }));
      return id;
    },

    updateCommunity(id: string, updates: Partial<Pick<CommunityView, 'title' | 'description' | 'privacy' | 'category' | 'iconSymbol' | 'colorScheme' | 'rules' | 'streamLinks'>>) {
      updateCommunity(id, c => ({ ...c, ...updates, tag: updates.category ? updates.category.toUpperCase() : c.tag }));
    },

    deleteCommunity(id: string) {
      set(s => ({ ...s, communities: s.communities.filter(c => c.id !== id), posts: s.posts.filter(p => p.communityId !== id) }));
    },

    joinCommunity(id: string): 'joined' | 'requested' {
      const s = get();
      const me = s.me.uid;
      const c = s.communities.find(x => x.id === id);
      if (!c) throw new Error('Community not found.');
      if (c.members.some(m => m.uid === me)) return 'joined';
      if (c.privacy === 'private' && !c.pendingInvites.includes(me)) {
        updateCommunity(id, x => ({ ...x, joinRequests: Array.from(new Set([...x.joinRequests, me])) }));
        if (mode === 'demo') {
          later(8000, () => {
            const still = get().communities.find(x => x.id === id)?.joinRequests.includes(me);
            if (!still) return;
            updateCommunity(id, x => ({
              ...x, joinRequests: x.joinRequests.filter(u => u !== me), memberCount: x.memberCount + 1,
              members: [...x.members, { communityId: id, uid: me, role: 'member', joinedAt: Date.now() }],
            }));
            pushNotification({ kind: 'community_invite', title: `You're in! ${c.title} approved your request`, body: 'Say hello in #general.', actorId: c.ownerUid, route: `/communities/${id}` }, 'communityInvites');
          });
        }
        return 'requested';
      }
      updateCommunity(id, x => ({
        ...x, pendingInvites: x.pendingInvites.filter(u => u !== me), memberCount: x.memberCount + 1,
        members: [...x.members, { communityId: id, uid: me, role: 'member', joinedAt: Date.now() }],
      }));
      return 'joined';
    },

    cancelJoinRequest(id: string) {
      const me = get().me.uid;
      updateCommunity(id, c => ({ ...c, joinRequests: c.joinRequests.filter(u => u !== me) }));
    },

    leaveCommunity(id: string) {
      const me = get().me.uid;
      const c = get().communities.find(x => x.id === id);
      if (c?.ownerUid === me) throw new Error('Owners cannot leave. Transfer ownership or delete the community.');
      updateCommunity(id, x => ({ ...x, members: x.members.filter(m => m.uid !== me), memberCount: Math.max(0, x.memberCount - 1) }));
    },

    respondCommunityInvite(id: string, accept: boolean): void {
      const me = get().me.uid;
      if (accept) api.joinCommunity(id);
      else updateCommunity(id, c => ({ ...c, pendingInvites: c.pendingInvites.filter(u => u !== me) }));
      set(s => ({
        ...s,
        notifications: s.notifications.map(n => (n.kind === 'community_invite' && n.refId === id ? { ...n, read: true, resolved: accept ? 'accepted' : 'declined' } : n)),
      }));
    },

    inviteToCommunity(id: string, uids: string[]) {
      updateCommunity(id, c => ({ ...c, pendingInvites: Array.from(new Set([...c.pendingInvites, ...uids.filter(u => !c.members.some(m => m.uid === u))])) }));
    },

    setMemberRole(id: string, memberId: string, role: CommunityRole) {
      if (role === 'owner') throw new Error('Ownership transfer is not available yet.');
      updateCommunity(id, c => ({ ...c, members: c.members.map(m => (m.uid === memberId ? { ...m, role } : m)) }));
    },

    removeMember(id: string, memberId: string) {
      updateCommunity(id, c => ({ ...c, members: c.members.filter(m => m.uid !== memberId), memberCount: Math.max(0, c.memberCount - 1) }));
    },

    resolveJoinRequest(id: string, memberId: string, approve: boolean) {
      updateCommunity(id, c => ({
        ...c,
        joinRequests: c.joinRequests.filter(u => u !== memberId),
        ...(approve ? { members: [...c.members, { communityId: id, uid: memberId, role: 'member' as const, joinedAt: Date.now() }], memberCount: c.memberCount + 1 } : {}),
      }));
    },

    addChannel(id: string, channel: Omit<CommunityChannel, 'id'>) {
      const name = channel.name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
      if (name.length < 2) throw new Error('Channel names need at least 2 letters or numbers.');
      const c = get().communities.find(x => x.id === id);
      if (c?.channelList.some(ch => ch.name === name)) throw new Error(`#${name} already exists.`);
      const ch: CommunityChannel = { ...channel, name, id: `${name}-${uid().slice(0, 4)}` };
      updateCommunity(id, x => ({ ...x, channelList: [...x.channelList, ch], channels: [...x.channels, ch.name] }));
      return ch.id;
    },

    removeChannel(id: string, channelId: string) {
      updateCommunity(id, x => {
        const channelList = x.channelList.filter(c => c.id !== channelId);
        return { ...x, channelList, channels: channelList.map(c => c.name) };
      });
      set(s => ({ ...s, posts: s.posts.filter(p => !(p.communityId === id && p.channelId === channelId)) }));
    },

    async createPost(input: { communityId: string; channelId: string; text?: string; file?: File; streamLink?: StreamLink; announcement?: boolean }, controls?: UploadControls) {
      const text = input.text?.trim();
      if (!text && !input.file && !input.streamLink) throw new Error('Write something, attach media or add a stream link.');
      let attachment: CommunityPost['attachment'];
      if (input.file) {
        const check = validateMedia(input.file);
        if (!check.ok) throw new Error(check.error);
        const { url } = await localUpload(input.file, controls);
        attachment = { url, kind: check.kind, name: input.file.name, size: input.file.size, mime: input.file.type };
      }
      const post: CommunityPost = {
        id: uid('post'), communityId: input.communityId, channelId: input.channelId, authorId: get().me.uid,
        text: text || undefined, attachment, streamLink: input.streamLink, announcement: input.announcement,
        createdAt: Date.now(), reactions: {},
      };
      set(s => ({ ...s, posts: [post, ...s.posts] }));
      return post.id;
    },

    deletePost(postId: string) {
      set(s => ({ ...s, posts: s.posts.filter(p => p.id !== postId) }));
    },

    togglePostReaction(postId: string, emoji: string) {
      const me = get().me.uid;
      set(s => ({
        ...s,
        posts: s.posts.map(p => {
          if (p.id !== postId) return p;
          const list = p.reactions[emoji] ?? [];
          const next = list.includes(me) ? list.filter(u => u !== me) : [...list, me];
          const reactions = { ...p.reactions, [emoji]: next };
          if (!next.length) delete reactions[emoji];
          return { ...p, reactions };
        }),
      }));
    },

    // ── Notifications (no backend contract yet → local) ─────────────────────
    markNotificationRead(id: string) {
      set(s => ({ ...s, notifications: s.notifications.map(n => (n.id === id ? { ...n, read: true } : n)) }));
    },
    markAllNotificationsRead() {
      set(s => ({ ...s, notifications: s.notifications.map(n => ({ ...n, read: true })) }));
    },
    removeNotification(id: string) {
      set(s => ({ ...s, notifications: s.notifications.filter(n => n.id !== id) }));
    },
    clearNotifications() {
      set(s => ({ ...s, notifications: [] }));
    },

    // ── Flames ──────────────────────────────────────────────────────────────
    /** Flames are read-only on the client. Streak counts change only via backend validation. */
    flameStatus(f: FlameStreak) {
      const me = get().me.uid;
      const today = utcDateKey();
      return {
        mine: f.contributions[me] === today,
        theirs: f.contributions[f.friendId] === today,
        pending: f.pendingValidation,
      };
    },
  };
  return api;
}

export { DEMO_ME_UID };
