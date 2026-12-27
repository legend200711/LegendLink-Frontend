/**
 * Legends Hangout DEMO adapter — a local, in-browser implementation of the
 * `BackendAdapter` contract in `src/types.ts`.
 *
 * Used automatically when no Firebase configuration is present (or when
 * VITE_DEMO_MODE=true). It never contacts a server. Accounts, uploads and
 * messages exist only in this browser tab; the UI labels demo mode clearly.
 *
 * The real implementation is `src/services/backend.ts` (IBM Bob, Firebase).
 */
import type {
  BackendAdapter,
  Conversation,
  FriendRequest,
  Message,
  UploadOptions,
  UploadResult,
  UserProfile,
} from '../types';
import { DEMO_DIRECTORY, DEMO_FRIEND_IDS, DEMO_ME_UID, dmId } from '../state/demoSeed';
import { validateMedia } from '../lib/media';
import { uid } from '../lib/util';
import { STORAGE_KEYS } from '../lib/storageKeys';

const SESSION_KEY = STORAGE_KEYS.demoSession;
const PROFILE_KEY = STORAGE_KEYS.demoProfile;

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function safeSet(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* storage unavailable (private mode) — session simply won't persist */ }
}

function sanitizeUsername(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase().replace(/[^a-z0-9_]/g, '');
}

const DEFAULT_PROFILE: UserProfile = {
  uid: DEMO_ME_UID,
  username: 'legendofshadows',
  displayName: 'Chris Legend',
  bio: 'Creating, connecting and staying legendary. Welcome to my corner of the Nexus.',
  presence: 'online',
};

function storedProfile(): UserProfile {
  const raw = safeGet(PROFILE_KEY);
  if (raw) {
    try { return { ...DEFAULT_PROFILE, ...(JSON.parse(raw) as Partial<UserProfile>), uid: DEMO_ME_UID }; } catch { /* fall through */ }
  }
  return { ...DEFAULT_PROFILE, createdAt: Date.now() };
}

let currentUser: UserProfile | null = safeGet(SESSION_KEY) === '1' ? storedProfile() : null;
const authListeners = new Set<(user: UserProfile | null) => void>();

function setSession(user: UserProfile | null): void {
  currentUser = user;
  safeSet(SESSION_KEY, user ? '1' : null);
  if (user) safeSet(PROFILE_KEY, JSON.stringify(user));
  authListeners.forEach(cb => cb(user));
}

function assertEmail(email: string): void {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error('Enter a valid email address.');
}
function assertPassword(password: string): void {
  if (password.length < 6) throw new Error('Password must be at least 6 characters.');
}

export const demoBackend: BackendAdapter = {
  // ─── Auth ──────────────────────────────────────────────────────────────────
  async register(email, password, username, displayName) {
    await delay(650);
    assertEmail(email);
    assertPassword(password);
    const clean = sanitizeUsername(username);
    if (clean.length < 3) throw new Error('Username must be at least 3 characters (letters, numbers, underscores only).');
    if (DEMO_DIRECTORY.some(u => u.username === clean)) throw new Error('Username is already taken. Choose another.');
    const profile: UserProfile = {
      uid: DEMO_ME_UID,
      username: clean,
      displayName: displayName.trim() || clean,
      bio: '',
      presence: 'online',
      createdAt: Date.now(),
    };
    setSession(profile);
    return profile;
  },

  async signIn(email, password) {
    await delay(550);
    assertEmail(email);
    assertPassword(password);
    const profile = storedProfile();
    setSession(profile);
    return profile;
  },

  async signOut() {
    await delay(200);
    setSession(null);
  },

  async resetPassword(email) {
    await delay(500);
    assertEmail(email);
  },

  getCurrentUser() {
    return currentUser;
  },

  onAuthStateChanged(callback) {
    authListeners.add(callback);
    const timer = setTimeout(() => callback(currentUser), 350);
    return () => { clearTimeout(timer); authListeners.delete(callback); };
  },

  // ─── Profile ───────────────────────────────────────────────────────────────
  async getProfile(profileUid) {
    await delay(80);
    if (currentUser && profileUid === currentUser.uid) return currentUser;
    const entry = DEMO_DIRECTORY.find(u => u.uid === profileUid);
    return entry ? { uid: entry.uid, username: entry.username, displayName: entry.displayName, bio: entry.bio, presence: entry.status === 'offline' ? 'offline' : 'online' } : null;
  },

  async updateProfile(profileUid, updates) {
    await delay(300);
    if (!currentUser || currentUser.uid !== profileUid) throw new Error('Not authorized to update this profile.');
    setSession({ ...currentUser, ...updates });
  },

  async isUsernameAvailable(username) {
    await delay(150);
    const clean = sanitizeUsername(username);
    return clean.length >= 3 && !DEMO_DIRECTORY.some(u => u.username === clean);
  },

  // ─── Friends ───────────────────────────────────────────────────────────────
  async sendFriendRequest(toUid) {
    await delay(300);
    if (toUid === currentUser?.uid) throw new Error('You cannot add yourself.');
  },

  async respondToFriendRequest() {
    await delay(300);
  },

  async listFriends() {
    await delay(120);
    return DEMO_DIRECTORY.filter(u => DEMO_FRIEND_IDS.includes(u.uid)).map(u => ({ uid: u.uid, username: u.username, displayName: u.displayName, bio: u.bio }));
  },

  async listFriendRequests(forUid) {
    await delay(120);
    const requests: FriendRequest[] = [
      { id: 'req_nova', fromUid: 'nova', toUid: forUid, status: 'pending', createdAt: Date.now() - 7_200_000 },
      { id: 'req_dante', fromUid: 'dante', toUid: forUid, status: 'pending', createdAt: Date.now() - 86_400_000 },
    ];
    return requests;
  },

  // ─── Conversations ─────────────────────────────────────────────────────────
  async getOrCreateConversation(otherUid) {
    await delay(200);
    const me = currentUser?.uid ?? DEMO_ME_UID;
    const conversation: Conversation = {
      id: dmId(me, otherUid),
      participantIds: [me, otherUid].sort(),
      title: '',
      preview: '',
      updatedAt: Date.now(),
      unreadCount: 0,
    };
    return conversation;
  },

  async listConversations() {
    // Demo conversations are seeded directly into the UI store (src/state/demoSeed.ts).
    return [];
  },

  onConversationsChanged() {
    return () => {};
  },

  // ─── Messages ──────────────────────────────────────────────────────────────
  async sendMessage(message) {
    await delay(260);
    if (!navigator.onLine) throw new Error('You appear to be offline. Message not sent.');
    const { clientId, ...content } = message;
    const saved: Message = { ...content, id: clientId ?? uid('msg'), createdAt: Date.now(), status: 'sent', reactions: {} };
    return saved;
  },

  onMessagesChanged() {
    return () => {};
  },

  async addReaction() { await delay(90); },
  async removeReaction() { await delay(90); },
  async markAsRead() { await delay(60); },
  async setTyping() { /* no-op locally */ },
  onTypingChanged() { return () => {}; },

  // ─── Storage (simulated, local object URL) ─────────────────────────────────
  uploadMedia(file: File, options?: UploadOptions): Promise<UploadResult> {
    const signal = (options as (UploadOptions & { signal?: AbortSignal }) | undefined)?.signal;
    return new Promise((resolve, reject) => {
      const check = validateMedia(file);
      if (!check.ok) { reject(new Error(check.error)); return; }
      if (!navigator.onLine) { reject(new Error('You appear to be offline. Upload could not start.')); return; }
      let pct = 0;
      // Simulated throughput: larger files take visibly longer (capped so demos stay snappy).
      const step = Math.max(3, Math.min(22, 26 - Math.log2(Math.max(1, file.size / 65_536)) * 2));
      const timer = setInterval(() => {
        pct = Math.min(100, pct + step * (0.6 + Math.random() * 0.8));
        options?.onProgress?.(Math.round(pct));
        if (pct >= 100) {
          clearInterval(timer);
          resolve({ url: URL.createObjectURL(file), kind: check.kind, storagePath: `demo-local/${uid()}/${file.name}` });
        }
      }, 140);
      signal?.addEventListener('abort', () => {
        clearInterval(timer);
        reject(new DOMException('Upload cancelled.', 'AbortError'));
      }, { once: true });
    });
  },
};
