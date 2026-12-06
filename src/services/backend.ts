/**
 * Legends Hangout backend adapter — Firebase implementation.
 *
 * This module is the single integration boundary between the React frontend
 * and all Firebase services. UI components must not import Firebase SDK
 * packages directly — they call through this adapter.
 */
import type { BackendAdapter, UserProfile, Message, MessageReaction, UploadOptions, UploadResult, Conversation, FriendRequest } from '../types';
import {
  register as authRegister,
  signIn as authSignIn,
  signOut as authSignOut,
  resetPassword as authResetPassword,
  onAuthStateChanged as authStateChanged,
  getCurrentFirebaseUser,
  isUsernameAvailable as authIsUsernameAvailable,
} from './authService';
import { getProfile, updateProfile as profileUpdate } from './profileService';
import {
  sendFriendRequest,
  respondToFriendRequest,
  listFriends,
  listFriendRequests,
} from './friendsService';
import {
  getOrCreateConversation,
  listConversations,
  onConversationsChanged,
} from './conversationsService';
import {
  sendMessage as msgSend,
  onMessagesChanged,
  addReaction,
  removeReaction,
  markAsRead,
  setTyping,
  onTypingChanged,
} from './messagesService';
import { uploadChatMedia } from './storageService';
import { auth } from './firebase';

export const backend: BackendAdapter = {
  // ─── Auth ────────────────────────────────────────────────────────────────

  register(email, password, username, displayName) {
    return authRegister(email, password, username, displayName);
  },

  signIn(email, password) {
    return authSignIn(email, password);
  },

  async signOut() {
    await authSignOut();
  },

  resetPassword(email) {
    return authResetPassword(email);
  },

  getCurrentUser(): UserProfile | null {
    const fbUser = getCurrentFirebaseUser();
    if (!fbUser) return null;
    // Return a minimal synchronous profile; callers that need the full profile
    // should use backend.getProfile() or onAuthStateChanged.
    return {
      uid: fbUser.uid,
      username: fbUser.email?.split('@')[0] ?? 'legend',
      displayName: fbUser.displayName ?? 'Legend Member',
      presence: 'online',
    };
  },

  onAuthStateChanged(callback: (user: UserProfile | null) => void): () => void {
    return authStateChanged(callback);
  },

  // ─── Profile ─────────────────────────────────────────────────────────────

  getProfile(uid: string): Promise<UserProfile | null> {
    return getProfile(uid);
  },

  updateProfile(uid, updates) {
    return profileUpdate(uid, updates);
  },

  isUsernameAvailable(username: string): Promise<boolean> {
    return authIsUsernameAvailable(username);
  },

  // ─── Friends ──────────────────────────────────────────────────────────────

  sendFriendRequest(toUid: string): Promise<void> {
    return sendFriendRequest(toUid);
  },

  respondToFriendRequest(requestId: string, accept: boolean): Promise<void> {
    return respondToFriendRequest(requestId, accept);
  },

  listFriends(uid: string): Promise<UserProfile[]> {
    return listFriends(uid);
  },

  listFriendRequests(uid: string): Promise<FriendRequest[]> {
    return listFriendRequests(uid);
  },

  // ─── Conversations ────────────────────────────────────────────────────────

  getOrCreateConversation(otherUid: string): Promise<Conversation> {
    return getOrCreateConversation(otherUid);
  },

  listConversations(): Promise<Conversation[]> {
    return listConversations();
  },

  onConversationsChanged(callback: (convos: Conversation[]) => void): () => void {
    return onConversationsChanged(callback);
  },

  // ─── Messages ─────────────────────────────────────────────────────────────

  sendMessage(message: Omit<Message, 'id' | 'createdAt' | 'status'>): Promise<Message> {
    return msgSend(message);
  },

  onMessagesChanged(conversationId: string, callback: (messages: Message[]) => void): () => void {
    return onMessagesChanged(conversationId, callback);
  },

  addReaction(reaction: MessageReaction): Promise<void> {
    return addReaction(reaction);
  },

  removeReaction(reaction: MessageReaction): Promise<void> {
    return removeReaction(reaction);
  },

  markAsRead(conversationId: string, messageId: string): Promise<void> {
    return markAsRead(conversationId, messageId);
  },

  setTyping(conversationId: string, isTyping: boolean): Promise<void> {
    return setTyping(conversationId, isTyping);
  },

  onTypingChanged(conversationId: string, callback: (typers: string[]) => void): () => void {
    return onTypingChanged(conversationId, callback);
  },

  // ─── Storage ──────────────────────────────────────────────────────────────

  async uploadMedia(file: File, options?: UploadOptions): Promise<UploadResult> {
    // Default to chat media under the current user's context.
    // Callers that need moment or avatar uploads should use storageService directly.
    const uid = auth.currentUser?.uid ?? 'anon';
    return uploadChatMedia(file, uid, options);
  },
};
