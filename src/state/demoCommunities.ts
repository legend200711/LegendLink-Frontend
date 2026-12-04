/**
 * DEMO DATA — sample community spaces (categories, channels, messages,
 * events). Nothing here is sent to a server. In live mode communities come
 * from Firestore instead (src/services/liveCommunities.ts).
 */
import type { CommunityMembership } from '../types';
import type {
  BannerStyle,
  ChannelKind,
  CommunityCategory,
  CommunityChannel,
  CommunityEvent,
  CommunityMessage,
  CommunitySpace,
  CommunityView,
  RoleRank,
  StreamLink,
} from '../models';
import { DEFAULT_PERMISSIONS } from '../lib/communityAccess';
import { demoArt, demoAudio } from '../lib/demoMedia';
import { DAY, HOUR, MINUTE } from '../lib/util';

interface SeedChannel { id: string; name: string; kind?: ChannelKind; topic: string; send?: RoleRank; view?: RoleRank }
interface SeedCategory { id: string; name: string; view?: RoleRank; channels: SeedChannel[] }

function buildSpace(categories: SeedCategory[]): Pick<CommunitySpace, 'categories' | 'channels'> {
  const cats: CommunityCategory[] = [];
  const chans: CommunityChannel[] = [];
  categories.forEach((cat, ci) => {
    const viewRank = cat.view ?? 1;
    cats.push({ id: cat.id, name: cat.name, position: ci, viewRank });
    cat.channels.forEach((ch, i) => {
      const own = ch.view ?? 1;
      chans.push({
        id: ch.id,
        name: ch.name,
        kind: ch.kind ?? 'text',
        description: ch.topic,
        categoryId: cat.id,
        position: i,
        ownViewRank: own,
        viewRank: Math.max(own, viewRank) as RoleRank,
        sendRank: ch.send ?? 1,
      });
    });
  });
  return { categories: cats, channels: chans };
}

const INFO = (extra: SeedChannel[] = []): SeedCategory => ({
  id: 'info', name: 'Information', channels: [
    { id: 'announcements', name: 'announcements', kind: 'announcements', topic: 'Official updates from the team.', send: 3 },
    { id: 'rules', name: 'rules', topic: 'How we treat each other here.', send: 3 },
    ...extra,
  ],
});

const STAFF = (adminRoom = true): SeedCategory => ({
  id: 'staff', name: 'Staff', view: 2, channels: [
    { id: 'moderators', name: 'moderators', topic: 'Moderators, admins and the owner.' },
    ...(adminRoom ? [{ id: 'admin-room', name: 'admin-room', topic: 'Admins and the owner only.', view: 3 as RoleRank }] : []),
  ],
});

export interface DemoCommunities {
  communities: CommunityView[];
  spaces: Record<string, CommunitySpace>;
  channelMessages: Record<string, CommunityMessage[]>;
}

export function createDemoCommunities(ME: string, now = Date.now()): DemoCommunities {
  const members = (owner: string, list: [string, CommunityMembership['role']][], communityId: string): CommunityMembership[] => [
    { communityId, uid: owner, role: 'owner', joinedAt: now - 120 * DAY },
    ...list.map(([uid, role], i) => ({ communityId, uid, role, joinedAt: now - (90 - i * 7) * DAY })),
  ];

  const community = (c: {
    id: string; title: string; category: string; iconSymbol: string; colorScheme: string; bannerStyle: BannerStyle;
    description: string; welcomeMessage: string; memberCount: number; ownerUid: string; privacy: CommunityView['privacy'];
    members: CommunityMembership[]; rules: string[]; streamLinks?: StreamLink[]; joinRequests?: string[]; pendingInvites?: string[];
    featuredChannelIds: string[];
  }): CommunityView => ({
    ...c,
    tag: c.category.toUpperCase(),
    channels: [],
    streamLinks: c.streamLinks ?? [],
    joinRequests: c.joinRequests ?? [],
    pendingInvites: c.pendingInvites ?? [],
    permissions: { ...DEFAULT_PERMISSIONS },
    createdAt: now - 120 * DAY,
    source: 'demo',
  });

  const communities: CommunityView[] = [
    community({
      id: 'midnight-creators', title: 'Midnight Creators', category: 'Creative', iconSymbol: '✦', colorScheme: 'blue', bannerStyle: 'aurora',
      description: 'Music, art, ideas and late-night inspiration. Share works in progress and get real feedback.',
      welcomeMessage: 'Welcome in! Start in #introductions, then share what you are making in #showcase.',
      memberCount: 2416, ownerUid: 'alex', privacy: 'public',
      members: members('alex', [[ME, 'admin'], ['maya', 'moderator'], ['riley', 'member'], ['sam', 'member'], ['nova', 'member']], 'midnight-creators'),
      streamLinks: [
        { id: 's1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Zoe — Creative Thursdays' },
        { id: 's2', platform: 'youtube', url: 'https://www.youtube.com/', label: 'Midnight Creators showcase replays' },
      ],
      rules: ['Be constructive with feedback.', 'Credit collaborators.', 'No spam or self-promo outside #showcase.'],
      joinRequests: ['leo'],
      featuredChannelIds: ['showcase', 'general-chat', 'feedback'],
    }),
    community({
      id: 'gaming-realm', title: 'The Gaming Realm', category: 'Gaming', iconSymbol: '⌘', colorScheme: 'green', bannerStyle: 'grid',
      description: 'Squad up, share clips and find your next team. All platforms welcome.',
      welcomeMessage: 'GG and welcome. Find a squad in #gaming and drop your best plays in #clips.',
      memberCount: 1832, ownerUid: 'jordan', privacy: 'public',
      members: members('jordan', [[ME, 'moderator'], ['zoe', 'admin'], ['kai', 'member'], ['theo', 'member']], 'gaming-realm'),
      streamLinks: [
        { id: 's1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Zoe — Speedrun nights' },
        { id: 's2', platform: 'tiktok', url: 'https://www.tiktok.com/', label: 'Jordan — daily clips' },
      ],
      rules: ['No cheating discussion.', 'Keep it respectful in voice and text.', 'Tag spoilers.'],
      featuredChannelIds: ['gaming', 'clips', 'general-chat'],
    }),
    community({
      id: 'legends-unfiltered', title: 'Legends Unfiltered', category: 'Community', iconSymbol: '◈', colorScheme: 'purple', bannerStyle: 'nebula',
      description: 'Real conversations. Real people. No judgment. A space to talk about life, goals and growth.',
      welcomeMessage: 'This is a judgment-free zone. Read #rules, say hi in #introductions and celebrate in #wins.',
      memberCount: 986, ownerUid: ME, privacy: 'public',
      members: members(ME, [['alex', 'admin'], ['maya', 'moderator'], ['jordan', 'member'], ['ivy', 'member'], ['mira', 'member']], 'legends-unfiltered'),
      streamLinks: [{ id: 's1', platform: 'youtube', url: 'https://www.youtube.com/', label: 'Monthly community call' }],
      rules: ['Respect everyone.', 'What is shared here stays here.', 'Ask before sharing screenshots.'],
      joinRequests: ['theo', 'leo'],
      featuredChannelIds: ['general-chat', 'wins'],
    }),
    community({
      id: 'neon-lens', title: 'Neon Lens Society', category: 'Photography', iconSymbol: '◎', colorScheme: 'cyan', bannerStyle: 'horizon',
      description: 'Night photography, neon edits and filter experiments. Invite only.',
      welcomeMessage: 'Glad you made it. Post your edits with settings in #edits.',
      memberCount: 342, ownerUid: 'riley', privacy: 'private',
      members: members('riley', [['nova', 'admin'], ['kai', 'member']], 'neon-lens'),
      rules: ['Original work only.', 'Share your settings when asked.'],
      pendingInvites: [ME],
      featuredChannelIds: ['edits'],
    }),
    community({
      id: 'beat-lab', title: 'Beat Lab', category: 'Music', iconSymbol: '♫', colorScheme: 'orange', bannerStyle: 'horizon',
      description: 'Producers, vocalists and beat makers trading loops and feedback.',
      welcomeMessage: 'Drop a loop in #loops and get specific feedback in #feedback.',
      memberCount: 1207, ownerUid: 'maya', privacy: 'public',
      members: members('maya', [['dante', 'admin'], ['sam', 'moderator']], 'beat-lab'),
      streamLinks: [{ id: 's1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Maya — studio sessions' }],
      rules: ['Tag samples.', 'Feedback must be specific.'],
      featuredChannelIds: ['loops', 'feedback'],
    }),
    community({
      id: 'skate-film', title: 'Skate & Film', category: 'Lifestyle', iconSymbol: '⬢', colorScheme: 'pink', bannerStyle: 'grid',
      description: 'Skate edits, spots and camera talk. Request to join.',
      welcomeMessage: 'Respect the spots. Post your lines in #edits.',
      memberCount: 418, ownerUid: 'kai', privacy: 'private',
      members: members('kai', [['mira', 'member']], 'skate-film'),
      streamLinks: [{ id: 's1', platform: 'tiktok', url: 'https://www.tiktok.com/', label: 'Kai — daily lines' }],
      rules: ['Respect spots.', 'No bust spots in public channels.'],
      featuredChannelIds: ['edits'],
    }),
  ];

  const structures: Record<string, Pick<CommunitySpace, 'categories' | 'channels'>> = {
    'midnight-creators': buildSpace([
      INFO(),
      { id: 'general', name: 'General', channels: [
        { id: 'general-chat', name: 'general-chat', topic: 'Talk about anything.' },
        { id: 'introductions', name: 'introductions', topic: 'New here? Say hello.' },
      ] },
      { id: 'creative', name: 'Creative', channels: [
        { id: 'showcase', name: 'showcase', kind: 'media', topic: 'Finished work: photos, video and audio.' },
        { id: 'feedback', name: 'feedback', topic: 'Ask for honest notes on works in progress.' },
        { id: 'live-streams', name: 'live-streams', kind: 'streams', topic: 'Creators going live.' },
      ] },
      { id: 'media', name: 'Media', channels: [
        { id: 'photos', name: 'photos', kind: 'media', topic: 'Stills and edits.' },
        { id: 'videos', name: 'videos', kind: 'media', topic: 'Clips and short films.' },
        { id: 'audio', name: 'audio', kind: 'media', topic: 'Beats, loops and field recordings.' },
      ] },
      STAFF(),
    ]),
    'gaming-realm': buildSpace([
      INFO(),
      { id: 'general', name: 'General', channels: [
        { id: 'general-chat', name: 'general-chat', topic: 'Talk about anything.' },
        { id: 'introductions', name: 'introductions', topic: 'Tell us your main and your platform.' },
      ] },
      { id: 'entertainment', name: 'Entertainment', channels: [
        { id: 'gaming', name: 'gaming', topic: 'Find teammates and plan sessions.' },
        { id: 'music', name: 'music', topic: 'Soundtracks and grind playlists.' },
        { id: 'movies', name: 'movies', topic: 'Game adaptations and movie nights.' },
      ] },
      { id: 'media', name: 'Media', channels: [
        { id: 'clips', name: 'clips', kind: 'media', topic: 'Your best plays.' },
        { id: 'photos', name: 'photos', kind: 'media', topic: 'Setups and screenshots.' },
        { id: 'videos', name: 'videos', kind: 'media', topic: 'Longer edits and montages.' },
      ] },
      STAFF(),
    ]),
    'legends-unfiltered': buildSpace([
      INFO(),
      { id: 'general', name: 'General', channels: [
        { id: 'general-chat', name: 'general-chat', topic: 'Talk about anything.' },
        { id: 'introductions', name: 'introductions', topic: 'Say hello.' },
        { id: 'wins', name: 'wins', topic: 'Small wins count. Celebrate them here.' },
      ] },
      STAFF(),
    ]),
    'neon-lens': buildSpace([
      { id: 'info', name: 'Information', channels: [{ id: 'announcements', name: 'announcements', kind: 'announcements', topic: 'Society news.', send: 3 }] },
      { id: 'general', name: 'General', channels: [{ id: 'general-chat', name: 'general-chat', topic: 'Talk shop.' }] },
      { id: 'media', name: 'Media', channels: [{ id: 'edits', name: 'edits', kind: 'media', topic: 'Before and after, with settings.' }] },
    ]),
    'beat-lab': buildSpace([
      { id: 'info', name: 'Information', channels: [{ id: 'announcements', name: 'announcements', kind: 'announcements', topic: 'Lab news.', send: 3 }] },
      { id: 'general', name: 'General', channels: [
        { id: 'general-chat', name: 'general-chat', topic: 'Talk about anything.' },
        { id: 'feedback', name: 'feedback', topic: 'Specific notes only.' },
      ] },
      { id: 'media', name: 'Media', channels: [
        { id: 'loops', name: 'loops', kind: 'media', topic: 'Drop audio here.' },
        { id: 'live-streams', name: 'live-streams', kind: 'streams', topic: 'Studio sessions.' },
      ] },
      STAFF(false),
    ]),
    'skate-film': buildSpace([
      { id: 'general', name: 'General', channels: [{ id: 'general-chat', name: 'general-chat', topic: 'Spots, boards and cameras.' }] },
      { id: 'media', name: 'Media', channels: [{ id: 'edits', name: 'edits', kind: 'media', topic: 'Fresh footage.' }] },
    ]),
  };

  const ev = (communityId: string, id: string, title: string, inMs: number, createdBy: string, going: string[], extra: Partial<CommunityEvent> = {}): CommunityEvent => {
    const start = new Date(now + inMs);
    start.setMinutes(0, 0, 0);
    return { id, communityId, title, description: '', startsAt: start.getTime(), createdBy, createdAt: now - 2 * DAY, going, ...extra };
  };
  const events: Record<string, CommunityEvent[]> = {
    'midnight-creators': [
      ev('midnight-creators', 'e1', 'Showcase Week kickoff', 2 * DAY + 3 * HOUR, 'alex', ['alex', 'maya', 'riley'], { description: 'Live walkthrough of the first submissions. Bring questions.', location: '#live-streams', endsAt: now + 2 * DAY + 5 * HOUR }),
      ev('midnight-creators', 'e2', 'Feedback Friday', 5 * DAY, 'maya', ['maya', ME], { description: 'Post a work in progress in #feedback and trade notes for an hour.', location: '#feedback' }),
      ev('midnight-creators', 'e3', 'Portfolio review night', -3 * DAY, 'alex', ['alex', 'nova', 'sam'], { description: 'Three portfolios, honest notes.', location: 'Online' }),
    ],
    'gaming-realm': [
      ev('gaming-realm', 'e1', 'Weekend tournament', 3 * DAY, 'jordan', ['jordan', 'zoe', 'kai'], { description: 'Teams of three. Sign up in #gaming.', location: 'Online' }),
      ev('gaming-realm', 'e2', 'Retro speedrun relay', 6 * DAY, 'zoe', ['zoe', 'theo'], { description: 'Four games, one relay. Spectators welcome.', location: '#gaming' }),
    ],
    'legends-unfiltered': [
      ev('legends-unfiltered', 'e1', 'Monthly community call', 9 * DAY, ME, [ME, 'alex', 'ivy'], { description: 'Open mic for goals, wins and what’s next.', location: 'YouTube live' }),
    ],
    'neon-lens': [ev('neon-lens', 'e1', 'Night photo walk', 4 * DAY, 'riley', ['riley', 'nova'], { location: 'Harbor district' })],
    'beat-lab': [ev('beat-lab', 'e1', 'Beat battle: 130 BPM', 2 * DAY, 'maya', ['maya', 'dante', 'sam'], { description: 'Flip the same loop. Community votes.', location: '#loops' })],
    'skate-film': [],
  };

  const channelMessages: Record<string, CommunityMessage[]> = {};
  const add = (communityId: string, channelId: string, id: string, authorId: string, ago: number, extra: Partial<CommunityMessage>) => {
    const key = `${communityId}/${channelId}`;
    (channelMessages[key] ??= []).push({ id, communityId, channelId, authorId, createdAt: now - ago, reactions: {}, ...extra });
  };
  const loop = demoAudio('beat-loop', 8, 130);
  const rain = demoAudio('rain', 6, 196);

  // Midnight Creators
  add('midnight-creators', 'announcements', 'mc-a1', 'alex', 4 * DAY, { text: 'New: #photos, #videos and #audio are open. Share media by type so it’s easy to find later.' });
  add('midnight-creators', 'announcements', 'mc-a2', 'alex', 1 * DAY, { text: '🎉 Showcase Week starts Monday. Post your best work in #showcase — featured picks go on the community banner.', reactions: { '🔥': ['maya', 'riley', 'nova'], '💙': [ME] } });
  add('midnight-creators', 'rules', 'mc-r1', 'alex', 30 * DAY, { text: '1. Be constructive with feedback.\n2. Credit collaborators.\n3. No spam or self-promo outside #showcase.' });
  add('midnight-creators', 'general-chat', 'mc-g1', 'maya', 3 * HOUR, { text: 'Who is up late working on something? Share a screenshot of your workspace.', reactions: { '🔥': ['riley', ME] } });
  add('midnight-creators', 'general-chat', 'mc-g2', 'riley', 2 * HOUR + 50 * MINUTE, { text: 'Editing night shots. Coffee number three ☕' });
  add('midnight-creators', 'general-chat', 'mc-g3', 'nova', 2 * HOUR, { text: 'Building a glow brush pack, almost done.' });
  add('midnight-creators', 'general-chat', 'mc-g4', 'maya', 40 * MINUTE, { text: 'Drop it in #showcase when it’s ready!', replyTo: { id: 'mc-g3', authorId: 'nova', text: 'Building a glow brush pack, almost done.' } });
  add('midnight-creators', 'introductions', 'mc-i1', 'sam', 6 * DAY, { text: 'Hey all, Sam here — sound design and field recordings.', reactions: { '👋': ['alex', 'maya'] } });
  add('midnight-creators', 'showcase', 'mc-s1', 'nova', 1 * DAY, { text: 'Glow study #12', attachment: { url: demoArt('galaxy', 31), kind: 'image', name: 'glow-study-12.svg', size: 61_000, mime: 'image/svg+xml' }, reactions: { '💙': ['maya'] } });
  add('midnight-creators', 'showcase', 'mc-s2', 'riley', 5 * HOUR, { text: 'Night walk series, part 3.', attachment: { url: demoArt('city', 52), kind: 'image', name: 'night-walk-3.svg', size: 58_000, mime: 'image/svg+xml' }, reactions: { '💙': ['maya', 'nova'] } });
  add('midnight-creators', 'feedback', 'mc-f1', 'nova', 20 * HOUR, { text: 'Is the bloom too strong on the last one? Be honest.' });
  add('midnight-creators', 'live-streams', 'mc-l1', 'alex', 6 * HOUR, { text: 'Zoe is live with a creative stream right now!', streamLink: { id: 'l1', platform: 'twitch', url: 'https://www.twitch.tv/', label: 'Zoe — Creative Thursdays' } });
  add('midnight-creators', 'photos', 'mc-p1', 'riley', 2 * DAY, { text: 'Rain on neon.', attachment: { url: demoArt('neon', 18), kind: 'image', name: 'rain-on-neon.svg', size: 54_000, mime: 'image/svg+xml' } });
  add('midnight-creators', 'audio', 'mc-au1', 'sam', 3 * DAY, { text: 'Rain on the tram window, 6 seconds.', attachment: { url: rain.url, kind: 'audio', name: 'tram-rain.wav', size: rain.size, mime: 'audio/wav' } });
  add('midnight-creators', 'moderators', 'mc-m1', 'maya', 1 * DAY, { text: 'Spam wave last night — I cleaned up #general-chat. Keep an eye out.' });
  add('midnight-creators', 'admin-room', 'mc-ad1', 'alex', 2 * DAY, { text: 'Banner rotation for Showcase Week: let’s pick 3 finalists on Friday.' });

  // The Gaming Realm
  add('gaming-realm', 'announcements', 'gr-a1', 'jordan', 2 * DAY, { text: 'Weekend tournament sign-ups are open in #gaming. Teams of 3.', reactions: { '🔥': ['zoe', 'kai'] } });
  add('gaming-realm', 'rules', 'gr-r1', 'jordan', 40 * DAY, { text: 'No cheating talk, tag spoilers, keep it respectful.' });
  add('gaming-realm', 'general-chat', 'gr-g1', 'zoe', 50 * MINUTE, { text: 'What are we all playing this weekend?' });
  add('gaming-realm', 'general-chat', 'gr-g2', 'kai', 30 * MINUTE, { text: 'Retro night for me. Pixel art and chiptunes.' });
  add('gaming-realm', 'gaming', 'gr-ga1', 'theo', 4 * HOUR, { text: 'Need 2 for the retro speedrun relay Saturday. Anyone?' });
  add('gaming-realm', 'clips', 'gr-c1', 'jordan', 2 * HOUR, { text: '1v3 clutch. No words.', attachment: { url: demoArt('neon', 77), kind: 'image', name: 'clutch.svg', size: 63_000, mime: 'image/svg+xml' }, reactions: { '😮': ['zoe', 'kai', ME] } });
  add('gaming-realm', 'music', 'gr-mu1', 'kai', 1 * DAY, { text: 'Grind playlist: synthwave only. Add yours.' });
  add('gaming-realm', 'moderators', 'gr-m1', 'zoe', 5 * HOUR, { text: 'Reminder: spoiler tags for the new expansion. Thanks all.' });
  add('gaming-realm', 'admin-room', 'gr-ad1', 'jordan', 1 * DAY, { text: 'Prize budget for the tournament: let’s finalize tonight.' });

  // Legends Unfiltered
  add('legends-unfiltered', 'announcements', 'lu-a1', ME, 3 * DAY, { text: 'Welcome to Legends Unfiltered. Read the rules, introduce yourself, and be kind.', reactions: { '💙': ['alex', 'maya', 'ivy'] } });
  add('legends-unfiltered', 'rules', 'lu-r1', ME, 3 * DAY, { text: 'Respect everyone. What is shared here stays here. Ask before sharing screenshots.' });
  add('legends-unfiltered', 'introductions', 'lu-i1', 'mira', 1 * DAY, { text: 'Hi all! I’m Mira — I dance and post on TikTok every Friday 💃', reactions: { '👋': [ME, 'ivy'] } });
  add('legends-unfiltered', 'wins', 'lu-w1', 'ivy', 8 * HOUR, { text: 'Small win today: finally finished the first chapter of my book.', reactions: { '👏': [ME, 'alex', 'maya'] } });
  add('legends-unfiltered', 'general-chat', 'lu-g1', 'jordan', 5 * HOUR, { text: 'How do you all stay consistent with goals? Asking for me.' });
  add('legends-unfiltered', 'general-chat', 'lu-g2', 'maya', 4 * HOUR, { text: 'Tiny daily streaks. Same as Legend Flames 😄', replyTo: { id: 'lu-g1', authorId: 'jordan', text: 'How do you all stay consistent with goals? Asking for me.' } });
  add('legends-unfiltered', 'moderators', 'lu-m1', 'maya', 9 * HOUR, { text: 'Two join requests waiting. Both look fine to me.' });
  add('legends-unfiltered', 'admin-room', 'lu-ad1', 'alex', 1 * DAY, { text: 'Should we open a #creative channel next month?' });

  // Neon Lens (private — only visible after joining)
  add('neon-lens', 'announcements', 'nl-a1', 'riley', 2 * DAY, { text: 'Night photo walk on Thursday. Bring a fast lens.' });
  add('neon-lens', 'edits', 'nl-e1', 'riley', 1 * DAY, { text: 'Blue Flame filter on harbor shots. Thoughts?', attachment: { url: demoArt('flame', 90), kind: 'image', name: 'harbor-blue-flame.svg', size: 51_000, mime: 'image/svg+xml' } });
  add('neon-lens', 'general-chat', 'nl-g1', 'nova', 6 * HOUR, { text: 'Anyone tried the new night mode on the latest phones?' });

  // Beat Lab
  add('beat-lab', 'announcements', 'bl-a1', 'maya', 1 * DAY, { text: 'Feedback threads every Wednesday. Bring your roughest drafts.' });
  add('beat-lab', 'loops', 'bl-l1', 'dante', 6 * HOUR, { text: '130 BPM loop, free to flip', attachment: { url: loop.url, kind: 'audio', name: 'loop-130bpm.wav', size: loop.size, mime: 'audio/wav' } });
  add('beat-lab', 'general-chat', 'bl-g1', 'sam', 3 * HOUR, { text: 'Who’s entering the beat battle?' });

  // Skate & Film
  add('skate-film', 'edits', 'sf-e1', 'kai', 2 * DAY, { text: 'New spot edit dropping Friday.' });

  const spaces: Record<string, CommunitySpace> = {};
  for (const c of communities) {
    const s = structures[c.id];
    spaces[c.id] = { categories: s.categories, channels: s.channels, events: events[c.id] ?? [], status: 'ready' };
    c.channels = s.channels.map(ch => ch.name);
  }
  for (const key of Object.keys(channelMessages)) channelMessages[key].sort((a, b) => a.createdAt - b.createdAt);

  return { communities, spaces, channelMessages };
}
