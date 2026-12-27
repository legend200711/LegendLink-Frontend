// Frontend navigation destinations.
export type Page =
  | 'Home' | 'Messages' | 'Friends' | 'Moments' | 'Communities'
  | 'Notifications' | 'Saved' | 'Profile' | 'Settings'
  | 'Calls' | 'Groups' | 'Flames' | 'Studio';
export type MediaKind = 'image' | 'video' | 'audio';
export type PresenceStatus = 'online' | 'offline';
export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected';
export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read';
export type MomentAudience = 'friends' | 'selected' | 'private';

// ─── Users ───────────────────────────────────────────────────────────────────

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  presence?: PresenceStatus;
  createdAt?: number;
}

// ─── Friends ──────────────────────────────────────────────────────────────────

export interface FriendRequest {
  id: string;
  fromUid: string;
  toUid: string;
  status: FriendRequestStatus;
  createdAt: number;
}

// ─── Conversations ────────────────────────────────────────────────────────────

export interface Conversation {
  id: string;
  participantIds: string[];
  title: string;
  preview: string;
  updatedAt: number;
  unreadCount: number;
}

// ─── Messages ─────────────────────────────────────────────────────────────────

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  text?: string;
  mediaUrl?: string;
  mediaKind?: MediaKind;
  replyToId?: string;
  createdAt: number;
  status: MessageStatus;
  reactions?: Record<string, string[]>; // emoji → uid[]

  // Optional message details (additive; older messages simply don't have them).
  editedAt?: number;
  deletedAt?: number;
  /** Copied from another conversation with Forward. */
  forwarded?: boolean;
  /** Id of a built-in sticker (features/stickers). `text` carries an emoji fallback for older clients. */
  sticker?: string;
  /** Recorded in the app with the microphone. */
  voice?: boolean;
  /** Voice message length and loudness bars (0–100), measured when it was recorded. */
  durationMs?: number;
  peaks?: number[];
  /** Original file name of an attachment. */
  mediaName?: string;
  /** Posted by a group admin as an announcement. */
  announcement?: boolean;
}

/** A message about to be sent. `clientId` becomes the message id, so a retry can never duplicate it. */
export type NewMessage = Omit<Message, 'id' | 'createdAt' | 'status'> & { clientId?: string };

export interface MessageReaction {
  messageId: string;
  conversationId: string;
  emoji: string;
  uid: string;
}

export interface ReadReceipt {
  conversationId: string;
  uid: string;
  lastReadMessageId: string;
  readAt: number;
}

export interface TypingIndicator {
  conversationId: string;
  uid: string;
  isTyping: boolean;
  updatedAt: number;
}

// ─── Moments ──────────────────────────────────────────────────────────────────

export interface Moment {
  id: string;
  ownerId: string;
  mediaUrl: string;
  mediaKind: MediaKind;
  caption?: string;
  expiresAt: number;
  audience: MomentAudience;
  selectedUids?: string[];
  createdAt: number;
}

// ─── Flames ───────────────────────────────────────────────────────────────────

export interface Flame {
  id: string;
  participantIds: [string, string];
  streakCount: number;
  lastCycleDate: string; // YYYY-MM-DD in UTC
  contributions: Record<string, string>; // uid → contribution date
  updatedAt: number;
}

// ─── Communities ──────────────────────────────────────────────────────────────

// 'moderator' added (additive widening) — required by the Becoming Legends spec.
// Firestore rules do not currently reference roles; see FRONTEND_COMPLETION_REPORT.md.
export type CommunityRole = 'owner' | 'admin' | 'moderator' | 'member';

export interface Community {
  id: string;
  title: string;
  description: string;
  tag: string;
  iconSymbol: string;
  colorScheme: string;
  memberCount: number;
  channels: string[];
  createdAt: number;
  ownerUid: string;
}

export interface CommunityMembership {
  communityId: string;
  uid: string;
  role: CommunityRole;
  joinedAt: number;
}

// ─── Backend Adapter ──────────────────────────────────────────────────────────

export interface UploadResult {
  url: string;
  kind: MediaKind;
  storagePath: string;
}

export interface UploadOptions {
  onProgress?: (pct: number) => void;
}

export interface AuthState {
  user: UserProfile | null;
  loading: boolean;
}

export interface BackendAdapter {
  // Auth
  register(email: string, password: string, username: string, displayName: string): Promise<UserProfile>;
  signIn(email: string, password: string): Promise<UserProfile>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  getCurrentUser(): UserProfile | null;
  onAuthStateChanged(callback: (user: UserProfile | null) => void): () => void;

  // Profile
  getProfile(uid: string): Promise<UserProfile | null>;
  updateProfile(uid: string, updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'avatarUrl'>>): Promise<void>;
  isUsernameAvailable(username: string): Promise<boolean>;

  // Friends
  sendFriendRequest(toUid: string): Promise<void>;
  respondToFriendRequest(requestId: string, accept: boolean): Promise<void>;
  listFriends(uid: string): Promise<UserProfile[]>;
  listFriendRequests(uid: string): Promise<FriendRequest[]>;

  // Conversations
  getOrCreateConversation(otherUid: string): Promise<Conversation>;
  listConversations(): Promise<Conversation[]>;
  onConversationsChanged(callback: (convos: Conversation[]) => void): () => void;

  // Messages
  sendMessage(message: NewMessage): Promise<Message>;
  onMessagesChanged(conversationId: string, callback: (messages: Message[]) => void): () => void;
  addReaction(reaction: MessageReaction): Promise<void>;
  removeReaction(reaction: MessageReaction): Promise<void>;
  markAsRead(conversationId: string, messageId: string): Promise<void>;
  setTyping(conversationId: string, isTyping: boolean): Promise<void>;
  onTypingChanged(conversationId: string, callback: (typers: string[]) => void): () => void;

  // Storage
  uploadMedia(file: File, options?: UploadOptions): Promise<UploadResult>;
}
