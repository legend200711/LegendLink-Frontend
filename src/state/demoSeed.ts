/**
 * DEMO DATA — realistic sample content used until IBM Bob's backend provides
 * the corresponding contracts. Every record is tagged `source: 'demo'`.
 * Nothing here is sent to a server.
 */
import type { CommunityMembership, UserProfile } from '../types';
import type {
  AppNotification,
  AppUser,
  ChatConversation,
  ChatMessage,
  CommunityPost,
  CommunityView,
  FlameDay,
  FlameStreak,
  FriendRequestView,
  NexusMoment,
  UserSettings,
} from '../models';
import { demoArt, demoAudio } from '../lib/demoMedia';
import { DAY, HOUR, MINUTE, utcDateKey } from '../lib/util';

export const DEMO_ME_UID = 'me';

type DirectoryEntry = Omit<AppUser, 'source' | 'presence'>;

export const DEMO_DIRECTORY: DirectoryEntry[] = [
  { uid: 'maya', username: 'mayarivers', displayName: 'Maya Rivers', color: 'blue', status: 'online', bio: 'Producer. Night owl. Blue-hour chaser.' },
  { uid: 'jordan', username: 'jblake', displayName: 'Jordan Blake', color: 'green', status: 'online', bio: 'Clip editor and FPS grinder. Squad up anytime.' },
  { uid: 'alex', username: 'alexm', displayName: 'Alex Morgan', color: 'purple', status: 'away', bio: 'Community builder. Coffee powered.' },
  { uid: 'sam', username: 'samcarter', displayName: 'Sam Carter', color: 'orange', status: 'offline', bio: 'Sound designer. Field recordings and late-night synths.' },
  { uid: 'riley', username: 'rileyc', displayName: 'Riley Chen', color: 'cyan', status: 'online', bio: 'Photographer — neon, rain and night streets.' },
  { uid: 'zoe', username: 'zoepark', displayName: 'Zoe Park', color: 'pink', status: 'busy', bio: 'Streaming Tuesdays and Thursdays. Speedruns and chill.' },
  { uid: 'kai', username: 'kaiturner', displayName: 'Kai Turner', color: 'blue', status: 'offline', bio: 'Skater. Filmmaker. Always outside.' },
  { uid: 'nova', username: 'novahayes', displayName: 'Nova Hayes', color: 'green', status: 'online', bio: 'Digital artist. Glow everything.' },
  { uid: 'dante', username: 'dantecruz', displayName: 'Dante Cruz', color: 'orange', status: 'offline', bio: 'Beat maker from the east side.' },
  { uid: 'ivy', username: 'ivybrooks', displayName: 'Ivy Brooks', color: 'purple', status: 'online', bio: 'Writer. Collector of strange playlists.' },
  { uid: 'leo', username: 'leogrant', displayName: 'Leo Grant', color: 'cyan', status: 'away', bio: 'Cosplay and costume builds.' },
  { uid: 'mira', username: 'mirasolis', displayName: 'Mira Solis', color: 'pink', status: 'online', bio: 'Dancer. TikTok every Friday.' },
  { uid: 'theo', username: 'theowalsh', displayName: 'Theo Walsh', color: 'blue', status: 'offline', bio: 'Retro games and pixel art.' },
];

export const DEMO_FRIEND_IDS = ['maya', 'jordan', 'alex', 'sam', 'riley', 'zoe', 'kai'];

export function defaultSettings(): UserSettings {
  return {
    privacy: {
      messagesFrom: 'friends',
      friendRequestsFrom: 'everyone',
      profileVisibility: 'everyone',
      showOnlineStatus: true,
      readReceipts: true,
      typingIndicators: true,
    },
    moments: { defaultAudience: 'friends', defaultSelected: [], allowReplies: true, allowReactions: true },
    notifications: {
      messages: true,
      friendRequests: true,
      reactions: true,
      communityInvites: true,
      moments: true,
      flameWarnings: true,
    },
    appearance: { theme: 'midnight', accent: 'electric', reduceMotion: false, largeText: false },
  };
}

export function dmId(a: string, b: string): string {
  return [a, b].sort().join('_');
}

export interface DemoWorld {
  users: Record<string, AppUser>;
  friendIds: string[];
  requests: FriendRequestView[];
  conversations: ChatConversation[];
  messages: Record<string, ChatMessage[]>;
  moments: NexusMoment[];
  flames: FlameStreak[];
  communities: CommunityView[];
  posts: CommunityPost[];
  notifications: AppNotification[];
}

export function directoryUsers(): Record<string, AppUser> {
  const now = Date.now();
  const users: Record<string, AppUser> = {};
  DEMO_DIRECTORY.forEach((u, i) => {
    users[u.uid] = {
      ...u,
      presence: u.status === 'offline' ? 'offline' : 'online',
      lastSeenAt: u.status === 'offline' ? now - (i + 2) * HOUR : now,
      createdAt: now - (200 + i * 13) * DAY,
      source: 'demo',
    };
  });
  return users;
}

/**
 * Builds the demo world. `include` controls which collections are seeded:
 * in live mode, messaging/friends come from Firebase and only the
 * not-yet-contracted features use demo data.
 */
export function createDemoWorld(me: UserProfile, include: { social: boolean }): DemoWorld {
  const now = Date.now();
  const ME = me.uid;
  const users = directoryUsers();
  const art = (theme: Parameters<typeof demoArt>[0], seed: number) => demoArt(theme, seed);

  // ── Messaging ─────────────────────────────────────────────────────────────
  const conversations: ChatConversation[] = [];
  const messages: Record<string, ChatMessage[]> = {};

  if (include.social) {
    const msg = (conv: string, id: string, sender: string, ago: number, extra: Partial<ChatMessage>): ChatMessage => ({
      id: `${conv}-${id}`,
      conversationId: conv,
      senderId: sender,
      createdAt: now - ago,
      status: 'read',
      reactions: {},
      ...extra,
    });

    const direct = (other: string, color: ChatConversation['color'], list: ChatMessage[], unread: number) => {
      const id = dmId(ME, other);
      conversations.push({
        id,
        kind: 'direct',
        participantIds: [ME, other].sort(),
        title: users[other].displayName,
        preview: '',
        updatedAt: list.length ? list[list.length - 1].createdAt : now - 3 * DAY,
        unreadCount: unread,
        adminIds: [],
        color,
        createdAt: now - 60 * DAY,
        createdBy: ME,
        source: 'demo',
      });
      messages[id] = list;
    };

    const maya = dmId(ME, 'maya');
    const voice = demoAudio('maya-voice', 6, 196);
    direct('maya', 'blue', [
      msg(maya, '1', 'maya', 26 * MINUTE, { text: 'Hey! Did you get a chance to listen to the new track?' }),
      msg(maya, '2', ME, 22 * MINUTE, { text: 'I did! That chorus is unreal. You absolutely nailed it.', reactions: { '🔥': ['maya'] } }),
      msg(maya, '3', ME, 21 * MINUTE, { mediaUrl: art('city', 11), mediaKind: 'image', text: 'Made this cover idea while it played', attachment: { url: art('city', 11), kind: 'image', name: 'cover-idea.svg', size: 48_200, mime: 'image/svg+xml' } }),
      msg(maya, '4', 'maya', 9 * MINUTE, { mediaUrl: voice.url, mediaKind: 'audio', attachment: { url: voice.url, kind: 'audio', name: 'voice-note.wav', size: voice.size, mime: 'audio/wav' }, status: 'read' }),
      msg(maya, '5', 'maya', 2 * MINUTE, { text: 'That means a lot! 🔥 Working on the next one already.', replyToId: `${maya}-2`, status: 'delivered' }),
    ], 2);

    const jordan = dmId(ME, 'jordan');
    direct('jordan', 'green', [
      msg(jordan, '1', ME, 3 * HOUR, { text: 'You still on for ranked tonight?' }),
      msg(jordan, '2', 'jordan', 2 * HOUR, { text: 'Always. Check this clutch from last night' }),
      msg(jordan, '3', 'jordan', 18 * MINUTE, { mediaUrl: art('neon', 4), mediaKind: 'image', attachment: { url: art('neon', 4), kind: 'image', name: 'clutch-frame.svg', size: 61_000, mime: 'image/svg+xml' }, reactions: { '😮': [ME] } }),
    ], 0);

    const alex = dmId(ME, 'alex');
    direct('alex', 'purple', [
      msg(alex, '1', 'alex', 5 * HOUR, { text: 'Thanks for helping with the community rules draft 🙏' }),
      msg(alex, '2', ME, 70 * MINUTE, { text: 'Anytime. I left notes on the moderation section.' }),
      msg(alex, '3', 'alex', 62 * MINUTE, { text: 'See you in the community!' }),
    ], 0);

    const sam = dmId(ME, 'sam');
    const samVoice = demoAudio('sam-voice', 5, 247);
    direct('sam', 'orange', [
      msg(sam, '1', ME, 1 * DAY, { text: 'Did the field recordings come out okay?' }),
      msg(sam, '2', 'sam', 3 * HOUR, { mediaUrl: samVoice.url, mediaKind: 'audio', attachment: { url: samVoice.url, kind: 'audio', name: 'rain-on-tin.wav', size: samVoice.size, mime: 'audio/wav' }, text: 'Rain on a tin roof. Perfect texture.' }),
    ], 0);

    const riley = dmId(ME, 'riley');
    direct('riley', 'cyan', [
      msg(riley, '1', 'riley', 7 * HOUR, { mediaUrl: art('ocean', 21), mediaKind: 'image', attachment: { url: art('ocean', 21), kind: 'image', name: 'harbor-night.svg', size: 52_400, mime: 'image/svg+xml' } }),
      msg(riley, '2', 'riley', 7 * HOUR - MINUTE, { text: 'Shot this at the harbor. Want to try your new filters on it?' }),
    ], 1);

    // Groups
    const crew = 'group_midnight_crew';
    conversations.push({
      id: crew, kind: 'group', name: 'Midnight Crew', description: 'Late night plans, music drops and memes.',
      participantIds: [ME, 'maya', 'jordan', 'riley'], title: 'Midnight Crew', preview: '', updatedAt: now - 40 * MINUTE,
      unreadCount: 3, adminIds: [ME], color: 'blue', createdAt: now - 30 * DAY, createdBy: ME, source: 'demo',
    });
    messages[crew] = [
      msg(crew, '0', ME, 30 * DAY, { systemEvent: `${me.displayName} created the group` }),
      msg(crew, '1', 'riley', 2 * HOUR, { text: 'Rooftop session Friday? The forecast says clear skies.', readBy: [ME, 'maya', 'jordan'] }),
      msg(crew, '2', ME, 100 * MINUTE, { text: "I'm in. Bringing the speaker.", readBy: ['maya', 'riley'] }),
      msg(crew, '3', 'jordan', 55 * MINUTE, { text: 'Count me in 🔥', reactions: { '🔥': ['maya'] } }),
      msg(crew, '4', 'maya', 48 * MINUTE, { mediaUrl: art('peaks', 9), mediaKind: 'image', attachment: { url: art('peaks', 9), kind: 'image', name: 'rooftop-view.svg', size: 44_100, mime: 'image/svg+xml' }, text: 'The view last time' }),
      msg(crew, '5', 'riley', 40 * MINUTE, { text: "Perfect. I'll bring the camera." }),
    ];

    const squad = 'group_clip_squad';
    conversations.push({
      id: squad, kind: 'group', name: 'Clip Squad', description: 'Best plays only.',
      participantIds: [ME, 'jordan', 'zoe', 'kai'], title: 'Clip Squad', preview: '', updatedAt: now - 6 * HOUR,
      unreadCount: 0, adminIds: ['jordan'], color: 'green', createdAt: now - 12 * DAY, createdBy: 'jordan', source: 'demo',
    });
    messages[squad] = [
      msg(squad, '0', 'jordan', 12 * DAY, { systemEvent: 'Jordan Blake created the group' }),
      msg(squad, '1', 'zoe', 7 * HOUR, { text: 'Going live at 8 — come hang 💜' }),
      msg(squad, '2', 'kai', 6 * HOUR, { text: 'Uploading the skate edit tonight', readBy: [ME, 'jordan', 'zoe'] }),
    ];

    for (const c of conversations) {
      const last = [...(messages[c.id] ?? [])].reverse().find(m => !m.systemEvent);
      c.preview = last ? (last.text ?? (last.mediaKind === 'audio' ? '🎵 Voice note' : last.mediaKind === 'video' ? '🎥 Video' : '📷 Photo')) : '';
    }
  }

  // ── Friends ──────────────────────────────────────────────────────────────
  const friendIds = include.social ? [...DEMO_FRIEND_IDS] : [];
  const requests: FriendRequestView[] = include.social ? [
    { id: 'req_nova', fromUid: 'nova', toUid: ME, status: 'pending', createdAt: now - 2 * HOUR, source: 'demo' },
    { id: 'req_dante', fromUid: 'dante', toUid: ME, status: 'pending', createdAt: now - 1 * DAY, source: 'demo' },
    { id: 'req_ivy', fromUid: ME, toUid: 'ivy', status: 'pending', createdAt: now - 5 * HOUR, source: 'demo' },
  ] : [];

  // ── Moments ──────────────────────────────────────────────────────────────
  const moment = (id: string, owner: string, ago: number, extra: Partial<NexusMoment>): NexusMoment => ({
    id, ownerId: owner, mediaUrl: '', mediaKind: 'image', createdAt: now - ago, expiresAt: now - ago + DAY,
    audience: 'friends', reactions: {}, viewerIds: [], source: 'demo', ...extra,
  });
  const mayaHook = demoAudio('maya-hook', 8, 174);
  const meAudio = demoAudio('me-loop', 7, 262);
  const moments: NexusMoment[] = [
    moment('mo_maya_1', 'maya', 2 * HOUR, { mediaKind: 'audio', mediaUrl: mayaHook.url, caption: 'New hook — thoughts?', mediaName: 'hook-v3.wav' }),
    moment('mo_maya_2', 'maya', 40 * MINUTE, { mediaUrl: art('aurora', 3), caption: 'Blue hour never misses 💙' }),
    moment('mo_jordan_1', 'jordan', 1 * HOUR, { mediaUrl: art('neon', 17), caption: 'New setup is done' }),
    moment('mo_riley_1', 'riley', 5 * HOUR, { mediaUrl: art('ocean', 8), caption: 'Harbor lights' }),
    moment('mo_riley_2', 'riley', 3 * HOUR, { mediaUrl: art('city', 31), caption: 'Rain makes everything cinematic' }),
    moment('mo_zoe_1', 'zoe', 7 * HOUR, { mediaUrl: art('stage', 5), caption: 'Stream setup for tonight 🎮' }),
    moment('mo_kai_1', 'kai', 20 * HOUR, { mediaUrl: art('peaks', 44), caption: 'Sunrise session' }),
    moment('mo_me_1', ME, 3 * HOUR, { mediaUrl: art('flame', 12), caption: 'Blue flame energy', viewerIds: ['maya', 'jordan', 'riley', 'alex'], reactions: { '🔥': ['jordan', 'maya'], '💙': ['riley'] } }),
    moment('mo_me_2', ME, 30 * HOUR, { mediaUrl: art('galaxy', 6), caption: 'Late night sky', viewerIds: ['maya', 'zoe', 'kai'], reactions: { '😮': ['zoe'] } }),
    moment('mo_me_3', ME, 3 * DAY, { mediaKind: 'audio', mediaUrl: meAudio.url, caption: 'Loop I made on the train', mediaName: 'train-loop.wav', viewerIds: ['sam', 'maya'] }),
    moment('mo_me_4', ME, 6 * DAY, { mediaUrl: art('aurora', 29), caption: 'Just for me', audience: 'private' }),
    moment('mo_me_5', ME, 9 * DAY, { mediaUrl: art('stage', 61), caption: 'Show night', audience: 'selected', selectedUids: ['maya', 'jordan'], viewerIds: ['maya', 'jordan'] }),
  ];

  // ── Flames ───────────────────────────────────────────────────────────────
  const today = utcDateKey(now);
  const history = (streak: number, todayMe: boolean, todayThem: boolean, seed: number): FlameDay[] => {
    const days: FlameDay[] = [];
    for (let i = 13; i >= 0; i--) {
      const date = utcDateKey(now - i * DAY);
      if (i === 0) days.push({ date, me: todayMe, them: todayThem });
      else if (i < streak) days.push({ date, me: true, them: true });
      else days.push({ date, me: (i + seed) % 3 === 0, them: (i + seed) % 2 === 0 });
    }
    return days;
  };
  const flame = (friend: string, streak: number, best: number, todayMe: boolean, todayThem: boolean, seed: number): FlameStreak => ({
    id: `flame_${dmId(ME, friend)}`,
    participantIds: [ME, friend].sort() as [string, string],
    friendId: friend,
    streakCount: streak,
    bestStreak: best,
    lastCycleDate: todayMe && todayThem ? today : utcDateKey(now - DAY),
    contributions: {
      ...(todayMe ? { [ME]: today } : {}),
      ...(todayThem ? { [friend]: today } : {}),
    },
    updatedAt: now - seed * HOUR,
    startedAt: now - Math.max(streak, 1) * DAY,
    history: history(streak, todayMe, todayThem, seed),
    pendingValidation: false,
    source: 'demo',
  });
  const flames: FlameStreak[] = [
    flame('alex', 128, 128, true, true, 1),
    flame('maya', 42, 42, true, true, 2),
    flame('jordan', 17, 23, false, true, 3),
    flame('riley', 9, 9, false, false, 4),
    flame('zoe', 3, 11, true, false, 5),
    { ...flame('sam', 0, 21, false, false, 6), lastCycleDate: utcDateKey(now - 3 * DAY), startedAt: now - 24 * DAY },
  ];

  // ── Communities ──────────────────────────────────────────────────────────
  const members = (owner: string, list: [string, CommunityMembership['role']][], communityId: string): CommunityMembership[] => [
    { communityId, uid: owner, role: 'owner', joinedAt: now - 120 * DAY },
    ...list.map(([uid, role], i) => ({ communityId, uid, role, joinedAt: now - (90 - i * 7) * DAY })),
  ];
  const channels = (extra: CommunityView['channelList']): CommunityView['channelList'] => [
    { id: 'announcements', name: 'announcements', kind: 'announcements', description: 'Official updates from the team.' },
    { id: 'general', name: 'general', kind: 'text', description: 'Talk about anything.' },
    ...extra,
  ];
  const community = (c: Omit<CommunityView, 'channels' | 'source' | 'createdAt' | 'joinRequests' | 'pendingInvites'> & Partial<Pick<CommunityView, 'joinRequests' | 'pendingInvites'>>): CommunityView => ({
    joinRequests: [],
    pendingInvites: [],
    ...c,
    channels: c.channelList.map(ch => ch.name),
    createdAt: now - 120 * DAY,
    source: 'demo',
  });

  const communities: CommunityView[] = [
    community({
      id: 'midnight-creators', title: 'Midnight Creators', tag: 'CREATIVE COLLECTIVE', category: 'Creative', iconSymbol: '✦', colorScheme: 'blue',
      description: 'Music, art, ideas and late-night inspiration. Share works in progress and get real feedback.',
      memberCount: 2416, ownerUid: 'alex', privacy: 'public',
      channelList: channels([
        { id: 'showcase', name: 'showcase', kind: 'media', description: 'Finished work: photos, video and audio.' },
        { id: 'streams', name: 'live-streams', kind: 'streams', description: 'Creators going live.' },
      ]),
      members: members('alex', [[ME, 'admin'], ['maya', 'moderator'], ['riley', 'member'], ['sam', 'member'], ['nova', 'member']], 'midnight-creators'),
      streamLinks: [
        { id: 's1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Zoe — Creative Thursdays' },
        { id: 's2', platform: 'youtube', url: 'https://www.youtube.com/', label: 'Midnight Creators showcase replays' },
      ],
      rules: ['Be constructive with feedback.', 'Credit collaborators.', 'No spam or self-promo outside #showcase.'],
      joinRequests: ['leo'],
    }),
    community({
      id: 'gaming-realm', title: 'The Gaming Realm', tag: 'GAMING', category: 'Gaming', iconSymbol: '⌘', colorScheme: 'green',
      description: 'Squad up, share clips and find your next team. All platforms welcome.',
      memberCount: 1832, ownerUid: 'jordan', privacy: 'public',
      channelList: channels([
        { id: 'clips', name: 'clips', kind: 'media', description: 'Your best plays.' },
        { id: 'lfg', name: 'looking-for-group', kind: 'text', description: 'Find teammates.' },
        { id: 'streams', name: 'live-streams', kind: 'streams', description: 'Who is live right now.' },
      ]),
      members: members('jordan', [[ME, 'moderator'], ['zoe', 'admin'], ['kai', 'member'], ['theo', 'member']], 'gaming-realm'),
      streamLinks: [
        { id: 's1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Zoe — Speedrun nights' },
        { id: 's2', platform: 'tiktok', url: 'https://www.tiktok.com/', label: 'Jordan — daily clips' },
      ],
      rules: ['No cheating discussion.', 'Keep it respectful in voice and text.', 'Tag spoilers.'],
    }),
    community({
      id: 'legends-unfiltered', title: 'Legends Unfiltered', tag: 'COMMUNITY', category: 'Community', iconSymbol: '◈', colorScheme: 'purple',
      description: 'Real conversations. Real people. No judgment. A space to talk about life, goals and growth.',
      memberCount: 986, ownerUid: ME, privacy: 'public',
      channelList: channels([{ id: 'introductions', name: 'introductions', kind: 'text', description: 'Say hello.' }]),
      members: members(ME, [['alex', 'admin'], ['maya', 'member'], ['jordan', 'member'], ['ivy', 'member'], ['mira', 'member']], 'legends-unfiltered'),
      streamLinks: [{ id: 's1', platform: 'youtube', url: 'https://www.youtube.com/', label: 'Monthly community call' }],
      rules: ['Respect everyone.', 'What is shared here stays here.', 'Ask before sharing screenshots.'],
      joinRequests: ['theo', 'leo'],
    }),
    community({
      id: 'neon-lens', title: 'Neon Lens Society', tag: 'PHOTOGRAPHY', category: 'Photography', iconSymbol: '◎', colorScheme: 'cyan',
      description: 'Night photography, neon edits and filter experiments. Invite only.',
      memberCount: 342, ownerUid: 'riley', privacy: 'private',
      channelList: channels([{ id: 'edits', name: 'edits', kind: 'media', description: 'Before and after.' }]),
      members: members('riley', [['nova', 'admin'], ['kai', 'member']], 'neon-lens'),
      streamLinks: [],
      rules: ['Original work only.', 'Share your settings when asked.'],
      pendingInvites: [ME],
    }),
    community({
      id: 'beat-lab', title: 'Beat Lab', tag: 'MUSIC', category: 'Music', iconSymbol: '♫', colorScheme: 'orange',
      description: 'Producers, vocalists and beat makers trading loops and feedback.',
      memberCount: 1207, ownerUid: 'maya', privacy: 'public',
      channelList: channels([{ id: 'loops', name: 'loops', kind: 'media', description: 'Drop audio here.' }, { id: 'streams', name: 'live-streams', kind: 'streams', description: 'Studio sessions.' }]),
      members: members('maya', [['dante', 'admin'], ['sam', 'moderator']], 'beat-lab'),
      streamLinks: [{ id: 's1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Maya — studio sessions' }],
      rules: ['Tag samples.', 'Feedback must be specific.'],
    }),
    community({
      id: 'skate-film', title: 'Skate & Film', tag: 'LIFESTYLE', category: 'Lifestyle', iconSymbol: '⬢', colorScheme: 'pink',
      description: 'Skate edits, spots and camera talk. Request to join.',
      memberCount: 418, ownerUid: 'kai', privacy: 'private',
      channelList: channels([{ id: 'edits', name: 'edits', kind: 'media', description: 'Fresh footage.' }]),
      members: members('kai', [['mira', 'member']], 'skate-film'),
      streamLinks: [{ id: 's1', platform: 'tiktok', url: 'https://www.tiktok.com/', label: 'Kai — daily lines' }],
      rules: ['Respect spots.', 'No bust spots in public channels.'],
    }),
  ];

  const post = (id: string, communityId: string, channelId: string, author: string, ago: number, extra: Partial<CommunityPost>): CommunityPost => ({
    id, communityId, channelId, authorId: author, createdAt: now - ago, reactions: {}, ...extra,
  });
  const loop = demoAudio('beat-loop', 8, 130);
  const posts: CommunityPost[] = [
    post('p1', 'midnight-creators', 'announcements', 'alex', 1 * DAY, { announcement: true, text: '🎉 Showcase Week starts Monday. Post your best work in #showcase — featured picks go on the community banner.' }),
    post('p2', 'midnight-creators', 'general', 'maya', 3 * HOUR, { text: 'Who is up late working on something? Share a screenshot of your workspace.', reactions: { '🔥': ['riley', ME] } }),
    post('p3', 'midnight-creators', 'showcase', 'riley', 5 * HOUR, { text: 'Night walk series, part 3.', attachment: { url: art('city', 52), kind: 'image', name: 'night-walk-3.svg', size: 58_000, mime: 'image/svg+xml' }, reactions: { '💙': ['maya', 'nova'] } }),
    post('p4', 'midnight-creators', 'streams', 'alex', 6 * HOUR, { text: 'Zoe is live with a creative stream right now!', streamLink: { id: 'l1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Zoe — Creative Thursdays' } }),
    post('p5', 'gaming-realm', 'announcements', 'jordan', 2 * DAY, { announcement: true, text: 'Weekend tournament sign-ups are open in #looking-for-group. Teams of 3.' }),
    post('p6', 'gaming-realm', 'clips', 'jordan', 2 * HOUR, { text: '1v3 clutch. No words.', attachment: { url: art('neon', 77), kind: 'image', name: 'clutch.svg', size: 63_000, mime: 'image/svg+xml' }, reactions: { '😮': ['zoe', 'kai', ME] } }),
    post('p7', 'gaming-realm', 'lfg', 'theo', 4 * HOUR, { text: 'Need 2 for the retro speedrun relay Saturday. Anyone?' }),
    post('p8', 'gaming-realm', 'general', 'zoe', 50 * MINUTE, { text: 'What are we all playing this weekend?' }),
    post('p9', 'legends-unfiltered', 'announcements', ME, 3 * DAY, { announcement: true, text: 'Welcome to Legends Unfiltered. Read the rules, introduce yourself, and be kind.' }),
    post('p10', 'legends-unfiltered', 'introductions', 'mira', 1 * DAY, { text: "Hi all! I'm Mira — I dance and post on TikTok every Friday 💃" }),
    post('p11', 'legends-unfiltered', 'general', 'ivy', 8 * HOUR, { text: 'Small win today: finally finished the first chapter of my book.', reactions: { '👏': [ME, 'alex', 'maya'] } }),
    post('p12', 'beat-lab', 'loops', 'dante', 6 * HOUR, { text: '130 BPM loop, free to flip', attachment: { url: loop.url, kind: 'audio', name: 'loop-130bpm.wav', size: loop.size, mime: 'audio/wav' } }),
    post('p13', 'beat-lab', 'general', 'maya', 1 * DAY, { text: 'Feedback threads every Wednesday. Bring your roughest drafts.' }),
    post('p14', 'neon-lens', 'edits', 'riley', 1 * DAY, { text: 'Blue Flame filter on harbor shots. Thoughts?', attachment: { url: art('flame', 90), kind: 'image', name: 'harbor-blue-flame.svg', size: 51_000, mime: 'image/svg+xml' } }),
    post('p15', 'skate-film', 'edits', 'kai', 2 * DAY, { text: 'New spot edit dropping Friday.' }),
  ];

  // ── Notifications ────────────────────────────────────────────────────────
  const notifications: AppNotification[] = [
    { id: 'n1', kind: 'message', title: 'Maya Rivers', body: 'That means a lot! 🔥 Working on the next one already.', createdAt: now - 2 * MINUTE, read: false, actorId: 'maya', route: `/messages/${dmId(ME, 'maya')}` },
    { id: 'n2', kind: 'friend_request', title: 'Nova Hayes sent you a friend request', body: 'Digital artist. Glow everything.', createdAt: now - 2 * HOUR, read: false, actorId: 'nova', route: '/friends/requests', refId: 'req_nova' },
    { id: 'n3', kind: 'reaction', title: 'Jordan Blake reacted 🔥 to your Moment', body: '“Blue flame energy”', createdAt: now - 1 * HOUR, read: false, actorId: 'jordan', route: '/moments/archive' },
    { id: 'n4', kind: 'community_invite', title: 'Riley Chen invited you to Neon Lens Society', body: 'Private community · 342 members', createdAt: now - 3 * HOUR, read: false, actorId: 'riley', route: '/communities/neon-lens', refId: 'neon-lens' },
    { id: 'n5', kind: 'flame_warning', title: 'Your flame with Riley is at risk', body: 'Neither of you has shared media this cycle. Send a photo, video or audio before the daily reset.', createdAt: now - 30 * MINUTE, read: false, actorId: 'riley', route: '/flames' },
    { id: 'n6', kind: 'moment', title: 'Alex Morgan viewed your Moment', body: '“Blue flame energy” · 4 views', createdAt: now - 4 * HOUR, read: true, actorId: 'alex', route: '/moments/archive' },
    { id: 'n7', kind: 'friend_request', title: 'Dante Cruz sent you a friend request', body: 'Beat maker from the east side.', createdAt: now - 1 * DAY, read: true, actorId: 'dante', route: '/friends/requests', refId: 'req_dante' },
    { id: 'n8', kind: 'reaction', title: 'Maya Rivers reacted 🔥 to your message', body: '“I did! That chorus is unreal.”', createdAt: now - 20 * MINUTE, read: true, actorId: 'maya', route: `/messages/${dmId(ME, 'maya')}` },
    { id: 'n9', kind: 'system', title: 'Welcome to LegendLink', body: 'Connect. Share. Become Legendary. Start by sharing your first Nexus Moment.', createdAt: now - 3 * DAY, read: true, route: '/moments' },
  ];
  if (!include.social) {
    // In live mode, social notifications would come from the backend; keep only feature previews.
    for (let i = notifications.length - 1; i >= 0; i--) {
      if (['message', 'friend_request'].includes(notifications[i].kind)) notifications.splice(i, 1);
    }
  }

  if (!include.social) {
    // Live mode: never show sample people or content. Moments and Flames stream from Firestore;
    // communities and notifications start empty (communities have no backend yet).
    return { users: {}, friendIds, requests, conversations, messages, moments: [], flames: [], communities: [], posts: [], notifications: [] };
  }
  return { users, friendIds, requests, conversations, messages, moments, flames, communities, posts, notifications };
}
