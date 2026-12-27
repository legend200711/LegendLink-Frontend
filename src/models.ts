/**
 * Legends Hangout frontend view models.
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
  failed?: boolean;
  /** Private reply to a Nexus Moment. */
  momentReply?: { momentId: string; ownerId: string; kind: MediaKind; preview?: string };
  /** System line, e.g. "Maya added Jordan". Rendered centered, no bubble. */
  systemEvent?: string;
  /** Group read receipts (uids who have read). */
  readBy?: string[];
}

export interface GroupAnnouncement { text: string; by: string; at: number }

/** My private state for one conversation. Live: users/{uid}/chatPrefs/{id}, mirrored on this device. */
export interface ChatPrefs {
  archived?: boolean;
  /** When I pinned the chat to the top of the list. */
  pinnedAt?: number;
  /** Muted until this time; -1 means until I turn it back on. */
  muteUntil?: number;
  /** Groups: only notify me when I'm mentioned. */
  notify?: 'mentions';
  /** Messages up to this time are cleared for me. */
  clearedAt?: number;
  /** Deleted from my list. It returns when a new message arrives. */
  hidden?: boolean;
  /** Everything up to this time is read. */
  lastReadAt?: number;
  markedUnread?: boolean;
  /** Time of the last group announcement I dismissed. */
  announcementSeenAt?: number;
}

export interface ChatConversation extends Conversation {
  kind: 'direct' | 'group';
  name?: string;
  description?: string;
  avatarUrl?: string;
  adminIds: string[];
  color: AccentColor;
  createdAt: number;
  createdBy: string;
  /** Pinned message ids, oldest first. */
  pinnedIds?: string[];
  announcement?: GroupAnnouncement;
  // Derived from my ChatPrefs:
  muted?: boolean;
  archived?: boolean;
  pinned?: boolean;
  hidden?: boolean;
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

export type CommunityPrivacy = 'public' | 'private';
export type ChannelKind = 'text' | 'announcements' | 'media' | 'streams';
export type StreamPlatform = 'tiktok' | 'twitch' | 'youtube';

export interface CommunityChannel {
  id: string;
  name: string;
  kind: ChannelKind;
  description: string;
}

export interface StreamLink {
  id: string;
  platform: StreamPlatform;
  url: string;
  label: string;
}

export interface CommunityView extends Community {
  privacy: CommunityPrivacy;
  category: string;
  channelList: CommunityChannel[];
  members: CommunityMembership[];
  streamLinks: StreamLink[];
  joinRequests: string[];
  pendingInvites: string[];
  rules: string[];
  source: DataSource;
}

export interface CommunityPost {
  id: string;
  communityId: string;
  channelId: string;
  authorId: string;
  text?: string;
  attachment?: MediaAttachment;
  streamLink?: StreamLink;
  announcement?: boolean;
  createdAt: number;
  reactions: Record<string, string[]>;
}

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

  // Becoming Legends communities
  listCommunities(query?: string): Promise<Community[]>;
  createCommunity(input: { title: string; description: string; privacy: CommunityPrivacy; category: string }): Promise<Community>;
  updateCommunity(communityId: string, updates: Partial<Community> & { privacy?: CommunityPrivacy; streamLinks?: StreamLink[] }): Promise<void>;
  deleteCommunity(communityId: string): Promise<void>;
  joinCommunity(communityId: string): Promise<void>;
  requestToJoinCommunity(communityId: string): Promise<void>;
  leaveCommunity(communityId: string): Promise<void>;
  inviteToCommunity(communityId: string, uids: string[]): Promise<void>;
  respondToCommunityInvite(communityId: string, accept: boolean): Promise<void>;
  setCommunityRole(communityId: string, uid: string, role: CommunityMembership['role']): Promise<void>;
  removeCommunityMember(communityId: string, uid: string): Promise<void>;
  addCommunityChannel(communityId: string, channel: Omit<CommunityChannel, 'id'>): Promise<CommunityChannel>;
  onCommunityPostsChanged(communityId: string, channelId: string, callback: (posts: CommunityPost[]) => void): () => void;
  createCommunityPost(input: Omit<CommunityPost, 'id' | 'createdAt' | 'reactions' | 'authorId'>): Promise<CommunityPost>;
  deleteCommunityPost(communityId: string, postId: string): Promise<void>;

  // Notifications
  onNotificationsChanged(callback: (items: AppNotification[]) => void): () => void;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(): Promise<void>;
  clearNotifications(): Promise<void>;

  // Settings
  getSettings(): Promise<UserSettings>;
  updateSettings(updates: Partial<UserSettings>): Promise<void>;
}

// ─── Legends Hangout social layer (Firestore, live mode) ─────────────────────
// Stored under the paths documented in src/services/liveHangout.ts.

export type PostAudience = 'public' | 'friends';

export interface HomePost {
  id: string;
  authorId: string;
  text?: string;
  mediaUrl?: string;
  mediaKind?: MediaKind;
  audience: PostAudience;
  createdAt: number;
  reactions: Record<string, string[]>;
  commentCount: number;
}

export interface PostComment {
  id: string;
  authorId: string;
  text: string;
  createdAt: number;
}

// ─── Friend walls ─────────────────────────────────────────────────────────────

export type WallOccasion = 'message' | 'memory' | 'birthday' | 'congrats';
/** Where a wall post lives: shown on the wall, waiting for the owner's approval, or hidden by the owner. */
export type WallPostState = 'published' | 'pending' | 'hidden';

export interface WallPost {
  id: string;
  ownerId: string;
  authorId: string;
  occasion: WallOccasion;
  text?: string;
  mediaUrl?: string;
  mediaKind?: 'image' | 'video';
  createdAt: number;
  editedAt?: number;
  /** One reaction per person: uid → emoji. */
  reactions: Record<string, string>;
  state: WallPostState;
}

export interface WallComment {
  id: string;
  authorId: string;
  text: string;
  /** Set on replies: the top-level comment being answered. */
  parentId: string | null;
  createdAt: number;
  editedAt?: number;
}

export interface WallSettings {
  allowPosts: boolean;
  requireApproval: boolean;
}

export type SavedKind = 'post' | 'message' | 'community-message';

export interface SavedItem {
  id: string;
  kind: SavedKind;
  authorId: string;
  text?: string;
  mediaUrl?: string;
  mediaKind?: MediaKind;
  /** Where the item was saved from, e.g. a community name or "Home feed". */
  context: string;
  route: string;
  createdAt: number;
  savedAt: number;
}

export type HangoutRole = 'owner' | 'admin' | 'moderator' | 'member';
export type HangoutChannelKind = 'text' | 'announcements' | 'media';

export interface HangoutCommunity {
  id: string;
  title: string;
  description: string;
  category: string;
  privacy: CommunityPrivacy;
  ownerUid: string;
  avatarUrl?: string;
  bannerUrl?: string;
  rules: string[];
  createdAt: number;
}

export interface HangoutMember {
  uid: string;
  role: HangoutRole;
  joinedAt: number;
}

export interface HangoutChannel {
  id: string;
  name: string;
  kind: HangoutChannelKind;
  description: string;
  position: number;
  createdAt: number;
}

export interface ChannelMessage {
  id: string;
  channelId: string;
  authorId: string;
  text?: string;
  mediaUrl?: string;
  mediaKind?: MediaKind;
  replyToId?: string;
  createdAt: number;
  editedAt?: number;
  reactions: Record<string, string[]>;
}

export interface CommunityEvent {
  id: string;
  title: string;
  description: string;
  location: string;
  startsAt: number;
  createdBy: string;
  createdAt: number;
  goingIds: string[];
}

export interface CommunityMediaItem {
  id: string;
  url: string;
  kind: MediaKind;
  authorId: string;
  channelId: string;
  createdAt: number;
}

export interface JoinRequest {
  uid: string;
  createdAt: number;
}

export interface CommunityInvite {
  communityId: string;
  communityTitle: string;
  fromUid: string;
  createdAt: number;
}

export type HangoutNotificationKind =
  | 'reaction' | 'reply' | 'mention' | 'comment'
  | 'community_invite' | 'community_announcement' | 'community_event' | 'community_join'
  | 'friend_accepted'
  | 'wall_post' | 'wall_pending' | 'wall_comment' | 'wall_reaction';

export interface HangoutNotification {
  id: string;
  kind: HangoutNotificationKind;
  fromUid: string;
  title: string;
  body: string;
  route?: string;
  createdAt: number;
  read: boolean;
}
