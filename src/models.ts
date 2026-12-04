/**
 * LegendLink frontend view models.
 *
 * These types EXTEND the backend contract types in `src/types.ts` (which are
 * owned jointly with IBM Bob's backend and must stay stable). Every extension
 * field here is UI-side state. Fields that would need backend support are
 * listed in `ProposedBackendExtensions` at the bottom of this file and in
 * FRONTEND_COMPLETION_REPORT.md → "Missing backend contracts".
 */
import type {
  Community,
  CommunityMembership,
  Conversation,
  Flame,
  FriendRequest,
  MediaKind,
  Message,
  Moment,
  MomentAudience,
  ReadReceipt,
  UserProfile,
} from './types';

export type AppMode = 'demo' | 'live';
export type DataSource = 'demo' | 'live';
export type AccentColor = 'blue' | 'green' | 'purple' | 'orange' | 'pink' | 'cyan';
export type UserStatus = 'online' | 'away' | 'busy' | 'offline';

// ─── Users ────────────────────────────────────────────────────────────────────

export interface AppUser extends UserProfile {
  color: AccentColor;
  status: UserStatus;
  lastSeenAt?: number;
  coverUrl?: string;
  source: DataSource;
}

export interface FriendRequestView extends FriendRequest {
  source: DataSource;
}

// ─── Media ────────────────────────────────────────────────────────────────────

export interface MediaAttachment {
  url: string;
  kind: MediaKind;
  name: string;
  size: number;
  mime: string;
}

// ─── Messaging ────────────────────────────────────────────────────────────────

export interface ChatMessage extends Message {
  attachment?: MediaAttachment;
  editedAt?: number;
  deletedAt?: number;
  failed?: boolean;
  /** Private reply to a Nexus Moment. */
  momentReply?: { momentId: string; ownerId: string; kind: MediaKind; preview?: string };
  /** System line, e.g. "Maya added Jordan". Rendered centered, no bubble. */
  systemEvent?: string;
  /** Group read receipts (uids who have read). */
  readBy?: string[];
}

export interface ChatConversation extends Conversation {
  kind: 'direct' | 'group';
  name?: string;
  description?: string;
  adminIds: string[];
  color: AccentColor;
  createdAt: number;
  createdBy: string;
  muted?: boolean;
  source: DataSource;
}

// ─── Moments ──────────────────────────────────────────────────────────────────

export interface NexusMoment extends Moment {
  mediaName?: string;
  reactions: Record<string, string[]>;
  viewerIds: string[];
  source: DataSource;
}

// ─── Flames ───────────────────────────────────────────────────────────────────

export interface FlameDay {
  date: string; // YYYY-MM-DD (UTC cycle)
  me: boolean;
  them: boolean;
}

export interface FlameStreak extends Flame {
  friendId: string;
  bestStreak: number;
  startedAt: number;
  history: FlameDay[];
  /** I sent qualifying media this cycle; awaiting backend validation. Never increments the streak client-side. */
  pendingValidation: boolean;
  source: DataSource;
}

// ─── Communities ──────────────────────────────────────────────────────────────
//
// Every community is its own space: a profile, member list, role-based
// permissions, collapsible categories of channels, events and shared media.
// Visibility is decided by role rank, and Firestore rules enforce it
// (see firestore.rules → Communities). The UI only mirrors those rules.

export type CommunityPrivacy = 'public' | 'private';
export type ChannelKind = 'text' | 'announcements' | 'media' | 'streams';
export type StreamPlatform = 'tiktok' | 'twitch' | 'youtube';
/** Generated banner artwork (CSS only, no images). */
export type BannerStyle = 'aurora' | 'grid' | 'horizon' | 'nebula';

/** Minimum role needed: 1 member · 2 moderator · 3 administrator · 4 owner. */
export type RoleRank = 1 | 2 | 3 | 4;

export interface CommunityCategory {
  id: string;
  name: string;
  position: number;
  /** Lowest role that can see the category. Its channels are never less private than this. */
  viewRank: RoleRank;
}

export interface CommunityChannel {
  id: string;
  name: string;
  kind: ChannelKind;
  /** Channel topic, shown in the channel header. */
  description: string;
  /** '' = not in a category (listed above the categories). */
  categoryId: string;
  position: number;
  /** The channel's own view setting. */
  ownViewRank: RoleRank;
  /** Effective view rank = max(ownViewRank, category viewRank). Rules and queries use this one. */
  viewRank: RoleRank;
  /** Lowest role that can post. */
  sendRank: RoleRank;
}

export type CommunityPermission =
  | 'editProfile'
  | 'manageChannels'
  | 'manageMembers'
  | 'invite'
  | 'createEvents'
  | 'moderateMessages'
  | 'uploadMedia';

/** Community-level permissions: the lowest role that holds each one. */
export type CommunityPermissions = Record<CommunityPermission, RoleRank>;

export interface StreamLink {
  id: string;
  platform: StreamPlatform;
  url: string;
  label: string;
}

export interface CommunityView extends Community {
  privacy: CommunityPrivacy;
  category: string;
  welcomeMessage: string;
  bannerStyle: BannerStyle;
  members: CommunityMembership[];
  joinRequests: string[];
  pendingInvites: string[];
  rules: string[];
  streamLinks: StreamLink[];
  permissions: CommunityPermissions;
  /** Channels highlighted on Community Home (only the ones a member can see are shown). */
  featuredChannelIds: string[];
  /**
   * Live mode: a private community's member list is readable by its members only
   * (enforced by firestore.rules), so non-members see no member count or list.
   */
  membersHidden?: boolean;
  source: DataSource;
}

/** The inside of a community: what the signed-in member is allowed to see. */
export interface CommunitySpace {
  categories: CommunityCategory[];
  channels: CommunityChannel[];
  events: CommunityEvent[];
  status: 'loading' | 'ready' | 'error';
}

export interface CommunityMessage {
  id: string;
  communityId: string;
  channelId: string;
  authorId: string;
  text?: string;
  attachment?: MediaAttachment;
  streamLink?: StreamLink;
  replyTo?: { id: string; authorId: string; text?: string };
  reactions: Record<string, string[]>;
  createdAt: number;
  /** Live mode: written locally, not yet confirmed by the server. */
  pending?: boolean;
}

export interface CommunityEvent {
  id: string;
  communityId: string;
  title: string;
  description: string;
  startsAt: number;
  endsAt?: number;
  location?: string;
  createdBy: string;
  createdAt: number;
  going: string[];
}

/** Per-device notification level for a community or one of its channels. */
export type NotifyLevel = 'all' | 'mentions' | 'none';

// ─── Notifications ────────────────────────────────────────────────────────────

export type NotificationKind =
  | 'message'
  | 'friend_request'
  | 'reaction'
  | 'community_invite'
  | 'moment'
  | 'flame_warning'
  | 'system';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
  actorId?: string;
  /** Hash route to open when the notification is activated. */
  route?: string;
  /** Friend-request id or community id for inline actions. */
  refId?: string;
  resolved?: 'accepted' | 'declined';
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export type ThemeName = 'midnight' | 'abyss' | 'nebula';
export type AccentName = 'electric' | 'neon';

export interface UserSettings {
  privacy: {
    messagesFrom: 'everyone' | 'friends';
    friendRequestsFrom: 'everyone' | 'friends_of_friends' | 'nobody';
    profileVisibility: 'everyone' | 'friends';
    showOnlineStatus: boolean;
    readReceipts: boolean;
    typingIndicators: boolean;
  };
  moments: {
    defaultAudience: MomentAudience;
    defaultSelected: string[];
    allowReplies: boolean;
    allowReactions: boolean;
  };
  notifications: {
    messages: boolean;
    friendRequests: boolean;
    reactions: boolean;
    communityInvites: boolean;
    moments: boolean;
    flameWarnings: boolean;
  };
  appearance: {
    theme: ThemeName;
    accent: AccentName;
    reduceMotion: boolean;
    largeText: boolean;
  };
}

// ─── Share targets (Universal Media Sharing) ─────────────────────────────────

export type ShareTarget =
  | { kind: 'direct'; userId?: string }
  | { kind: 'group'; conversationId?: string }
  | { kind: 'moment' }
  | { kind: 'community'; communityId?: string; channelId?: string };

// ─── Proposed backend contract extensions ────────────────────────────────────
//
// The UI implements every operation below against the local demo store.
// None of these exist on `BackendAdapter` yet. They are proposals for IBM Bob,
// written in the same style as the existing adapter. The frontend does NOT
// call any of these on the live adapter.

export interface ProposedBackendExtensions {
  // Users & presence
  searchUsers(query: string): Promise<UserProfile[]>;
  setPresence(status: UserStatus): Promise<void>;
  onPresenceChanged(uids: string[], callback: (presence: Record<string, UserStatus>) => void): () => void;
  updateCoverImage(file: File): Promise<string>;

  // Friends
  listOutgoingFriendRequests(uid: string): Promise<FriendRequest[]>;
  cancelFriendRequest(requestId: string): Promise<void>;
  removeFriend(uid: string): Promise<void>;

  // Messaging
  editMessage(conversationId: string, messageId: string, text: string): Promise<void>;
  deleteMessage(conversationId: string, messageId: string): Promise<void>;
  createGroupConversation(input: { name: string; memberIds: string[] }): Promise<Conversation>;
  updateGroupConversation(conversationId: string, updates: { name?: string; description?: string }): Promise<void>;
  addGroupMembers(conversationId: string, uids: string[]): Promise<void>;
  removeGroupMember(conversationId: string, uid: string): Promise<void>;
  leaveConversation(conversationId: string): Promise<void>;
  searchMessages(query: string, conversationId?: string): Promise<Message[]>;
  onReadReceiptsChanged(conversationId: string, callback: (receipts: ReadReceipt[]) => void): () => void;

  // Media
  uploadMediaTo(
    file: File,
    destination: ShareTarget,
    options?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
  ): Promise<{ url: string; kind: MediaKind; storagePath: string }>;

  // Nexus Moments
  publishMoment(input: { file: File; caption?: string; audience: MomentAudience; selectedUids?: string[] }): Promise<Moment>;
  onMomentsFeedChanged(callback: (moments: Moment[]) => void): () => void;
  listMyMomentArchive(): Promise<Moment[]>;
  markMomentViewed(momentId: string): Promise<void>;
  reactToMoment(momentId: string, emoji: string): Promise<void>;
  replyToMoment(momentId: string, text: string): Promise<Message>;
  deleteMoment(momentId: string): Promise<void>;

  // Legend Flames (server-validated; client never writes streak counts)
  onFlamesChanged(callback: (flames: Flame[]) => void): () => void;
  getFlameHistory(flameId: string, days: number): Promise<FlameDay[]>;

  // Becoming Legends community spaces (implemented in the frontend on Firestore; see
  // src/services/liveCommunities.ts and COMMUNITY_EXPERIENCE_REDESIGN_REPORT.md)
  listCommunities(query?: string): Promise<Community[]>;
  createCommunity(input: { title: string; description: string; privacy: CommunityPrivacy; category: string; template: string }): Promise<Community>;
  updateCommunity(communityId: string, updates: Partial<Community> & { privacy?: CommunityPrivacy; welcomeMessage?: string; permissions?: CommunityPermissions }): Promise<void>;
  deleteCommunity(communityId: string): Promise<void>;
  joinCommunity(communityId: string): Promise<void>;
  requestToJoinCommunity(communityId: string): Promise<void>;
  leaveCommunity(communityId: string): Promise<void>;
  inviteToCommunity(communityId: string, uids: string[]): Promise<void>;
  respondToCommunityInvite(communityId: string, accept: boolean): Promise<void>;
  setCommunityRole(communityId: string, uid: string, role: CommunityMembership['role']): Promise<void>;
  removeCommunityMember(communityId: string, uid: string): Promise<void>;
  onCommunitySpaceChanged(communityId: string, callback: (space: CommunitySpace) => void): () => void;
  createCategory(communityId: string, input: Omit<CommunityCategory, 'id'>): Promise<CommunityCategory>;
  updateCategory(communityId: string, categoryId: string, updates: Partial<Omit<CommunityCategory, 'id'>>): Promise<void>;
  deleteCategory(communityId: string, categoryId: string): Promise<void>;
  createChannel(communityId: string, input: Omit<CommunityChannel, 'id' | 'viewRank'>): Promise<CommunityChannel>;
  updateChannel(communityId: string, channelId: string, updates: Partial<Omit<CommunityChannel, 'id' | 'viewRank'>>): Promise<void>;
  deleteChannel(communityId: string, channelId: string): Promise<void>;
  reorderChannels(communityId: string, order: { id: string; categoryId: string; position: number }[]): Promise<void>;
  onChannelMessagesChanged(communityId: string, channelId: string, callback: (messages: CommunityMessage[]) => void): () => void;
  sendChannelMessage(communityId: string, channelId: string, input: { text?: string; file?: File; replyToId?: string }): Promise<CommunityMessage>;
  deleteChannelMessage(communityId: string, channelId: string, messageId: string): Promise<void>;
  toggleChannelReaction(communityId: string, channelId: string, messageId: string, emoji: string): Promise<void>;
  searchChannelMessages(communityId: string, channelId: string, query: string): Promise<CommunityMessage[]>;
  listSharedMedia(communityId: string, options?: { kind?: MediaKind; before?: number }): Promise<CommunityMessage[]>;
  createCommunityEvent(communityId: string, input: Omit<CommunityEvent, 'id' | 'communityId' | 'createdBy' | 'createdAt' | 'going'>): Promise<CommunityEvent>;
  deleteCommunityEvent(communityId: string, eventId: string): Promise<void>;
  setEventRsvp(communityId: string, eventId: string, going: boolean): Promise<void>;
  setChannelNotificationLevel(communityId: string, channelId: string | null, level: NotifyLevel): Promise<void>;
  markChannelRead(communityId: string, channelId: string, at: number): Promise<void>;

  // Notifications
  onNotificationsChanged(callback: (items: AppNotification[]) => void): () => void;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  clearNotifications(): Promise<void>;

  // Settings
  getSettings(): Promise<UserSettings>;
  updateSettings(updates: Partial<UserSettings>): Promise<void>;
}
