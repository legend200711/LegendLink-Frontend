/**
 * Community roles and permissions — the client-side mirror of the rules in
 * firestore.rules (Communities block). The UI uses these to decide what to
 * show; the backend decides what is allowed. Keep the two in step.
 *
 * Rank: 0 not a member · 1 member · 2 moderator · 3 administrator · 4 owner.
 */
import type { CommunityRole } from '../types';
import type {
  CommunityCategory,
  CommunityChannel,
  CommunityPermission,
  CommunityPermissions,
  CommunityView,
  RoleRank,
} from '../models';

export const ROLE_RANK: Record<CommunityRole, RoleRank> = { owner: 4, admin: 3, moderator: 2, member: 1 };
export const RANK_ROLE: Record<RoleRank, CommunityRole> = { 4: 'owner', 3: 'admin', 2: 'moderator', 1: 'member' };
export const ROLE_LABEL: Record<CommunityRole, string> = { owner: 'Owner', admin: 'Administrator', moderator: 'Moderator', member: 'Member' };
export const ROLE_PLURAL: Record<CommunityRole, string> = { owner: 'Owner', admin: 'Administrators', moderator: 'Moderators', member: 'Members' };

/** "Who" phrasing for a minimum rank, e.g. in a select: "Moderators and above". */
export const RANK_AUDIENCE: Record<RoleRank, string> = {
  1: 'Everyone in the community',
  2: 'Moderators and above',
  3: 'Administrators and owner',
  4: 'Owner only',
};
export const RANKS: RoleRank[] = [1, 2, 3, 4];

/** The reactions members can use. firestore.rules (isOwnReaction) accepts only these. */
export const REACTION_EMOJI = ['👍', '🔥', '💙', '😂', '😮', '🎉'];

export const DEFAULT_PERMISSIONS: CommunityPermissions = {
  editProfile: 3,
  manageChannels: 3,
  manageMembers: 3,
  invite: 1,
  createEvents: 2,
  moderateMessages: 2,
  uploadMedia: 1,
};

export const PERMISSION_INFO: { key: CommunityPermission; label: string; hint: string }[] = [
  { key: 'editProfile', label: 'Edit community profile', hint: 'Name, description, welcome message, icon and banner.' },
  { key: 'manageChannels', label: 'Manage categories and channels', hint: 'Create, rename, reorder and delete them, and set who can see or post.' },
  { key: 'manageMembers', label: 'Manage members', hint: 'Approve requests, change roles below their own, and remove members.' },
  { key: 'invite', label: 'Invite people', hint: 'Send invitations to friends.' },
  { key: 'createEvents', label: 'Create events', hint: 'Schedule community events.' },
  { key: 'moderateMessages', label: 'Moderate messages', hint: 'Delete other people’s messages.' },
  { key: 'uploadMedia', label: 'Share media', hint: 'Attach photos, videos and audio in channels.' },
];

export function roleOf(c: CommunityView, uid: string): CommunityRole | null {
  return c.members.find(m => m.uid === uid)?.role ?? null;
}

export function rankOf(c: CommunityView, uid: string): number {
  const role = roleOf(c, uid);
  return role ? ROLE_RANK[role] : 0;
}

export function isMember(c: CommunityView, uid: string): boolean {
  return rankOf(c, uid) >= 1;
}

export function permissionRank(c: CommunityView, perm: CommunityPermission): RoleRank {
  return c.permissions?.[perm] ?? DEFAULT_PERMISSIONS[perm];
}

/** Does this member hold a community-level permission? */
export function can(c: CommunityView, uid: string, perm: CommunityPermission): boolean {
  const rank = rankOf(c, uid);
  return rank >= 1 && rank >= permissionRank(c, perm);
}

/** Owner and administrators may change the permission table itself. */
export function canEditPermissions(c: CommunityView, uid: string): boolean {
  return rankOf(c, uid) >= 3;
}

export function canViewChannel(c: CommunityView, uid: string, ch: CommunityChannel): boolean {
  const rank = rankOf(c, uid);
  return rank >= 1 && rank >= ch.viewRank;
}

export function canViewCategory(c: CommunityView, uid: string, cat: CommunityCategory): boolean {
  const rank = rankOf(c, uid);
  return rank >= 1 && rank >= cat.viewRank;
}

export function canPost(c: CommunityView, uid: string, ch: CommunityChannel): boolean {
  return canViewChannel(c, uid, ch) && rankOf(c, uid) >= ch.sendRank;
}

/** Roles the actor may give to `target`: strictly below the actor's own rank, never owner. */
export function assignableRoles(c: CommunityView, actor: string, target: string): CommunityRole[] {
  if (actor === target || !can(c, actor, 'manageMembers')) return [];
  const mine = rankOf(c, actor);
  if (rankOf(c, target) >= mine) return [];
  return (['admin', 'moderator', 'member'] as CommunityRole[]).filter(r => ROLE_RANK[r] < mine);
}

export function canRemoveMember(c: CommunityView, actor: string, target: string): boolean {
  if (actor === target) return false;
  return can(c, actor, 'manageMembers') && rankOf(c, target) < rankOf(c, actor);
}

/** A channel's effective view rank: never less private than its category. */
export function effectiveViewRank(ownViewRank: RoleRank, category?: Pick<CommunityCategory, 'viewRank'>): RoleRank {
  return Math.max(ownViewRank, category?.viewRank ?? 1) as RoleRank;
}

export function sortCategories(list: CommunityCategory[]): CommunityCategory[] {
  return [...list].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

export function sortChannels(list: CommunityChannel[]): CommunityChannel[] {
  return [...list].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

/** Channels grouped under their categories, in display order. Uncategorized channels come first. */
export function channelTree(categories: CommunityCategory[], channels: CommunityChannel[]) {
  const known = new Set(categories.map(c => c.id));
  const loose = sortChannels(channels.filter(ch => !ch.categoryId || !known.has(ch.categoryId)));
  const groups = sortCategories(categories).map(category => ({
    category,
    channels: sortChannels(channels.filter(ch => ch.categoryId === category.id)),
  }));
  return { loose, groups };
}

/** Channel names: lowercase words joined by dashes, like "general-chat". */
export function slugifyChannel(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
}

// ─── Starter layouts for new communities ─────────────────────────────────────

export type TemplateId = 'starter' | 'gaming' | 'creator' | 'blank';

interface TemplateChannel { name: string; kind: CommunityChannel['kind']; description: string; sendRank?: RoleRank }
interface TemplateCategory { name: string; viewRank?: RoleRank; channels: TemplateChannel[] }

export const TEMPLATES: { id: TemplateId; label: string; hint: string; categories: TemplateCategory[] }[] = [
  {
    id: 'starter',
    label: 'Starter',
    hint: 'Information, General and a private Staff area.',
    categories: [
      { name: 'Information', channels: [
        { name: 'announcements', kind: 'announcements', description: 'Official updates from the team.', sendRank: 3 },
        { name: 'rules', kind: 'text', description: 'How we treat each other here.', sendRank: 3 },
      ] },
      { name: 'General', channels: [
        { name: 'general-chat', kind: 'text', description: 'Talk about anything.' },
        { name: 'introductions', kind: 'text', description: 'New here? Say hello.' },
      ] },
      { name: 'Staff', viewRank: 2, channels: [
        { name: 'moderators', kind: 'text', description: 'Moderators and admins only.' },
      ] },
    ],
  },
  {
    id: 'gaming',
    label: 'Gaming',
    hint: 'Adds clips, looking-for-group and media channels.',
    categories: [
      { name: 'Information', channels: [
        { name: 'announcements', kind: 'announcements', description: 'Tournaments and news.', sendRank: 3 },
        { name: 'rules', kind: 'text', description: 'Play fair.', sendRank: 3 },
      ] },
      { name: 'General', channels: [
        { name: 'general-chat', kind: 'text', description: 'Talk about anything.' },
        { name: 'looking-for-group', kind: 'text', description: 'Find teammates.' },
      ] },
      { name: 'Entertainment', channels: [
        { name: 'clips', kind: 'media', description: 'Your best plays.' },
        { name: 'live-streams', kind: 'streams', description: 'Who is live right now.' },
      ] },
      { name: 'Staff', viewRank: 2, channels: [
        { name: 'moderators', kind: 'text', description: 'Moderators and admins only.' },
      ] },
    ],
  },
  {
    id: 'creator',
    label: 'Creators',
    hint: 'Showcase, feedback and photo, video and audio channels.',
    categories: [
      { name: 'Information', channels: [
        { name: 'announcements', kind: 'announcements', description: 'Official updates from the team.', sendRank: 3 },
      ] },
      { name: 'General', channels: [
        { name: 'general-chat', kind: 'text', description: 'Talk about anything.' },
        { name: 'feedback', kind: 'text', description: 'Ask for honest notes.' },
      ] },
      { name: 'Media', channels: [
        { name: 'photos', kind: 'media', description: 'Stills and edits.' },
        { name: 'videos', kind: 'media', description: 'Clips and films.' },
        { name: 'audio', kind: 'media', description: 'Beats, loops and voice notes.' },
      ] },
      { name: 'Staff', viewRank: 2, channels: [
        { name: 'moderators', kind: 'text', description: 'Moderators and admins only.' },
      ] },
    ],
  },
  {
    id: 'blank',
    label: 'Minimal',
    hint: 'Just #announcements and #general-chat.',
    categories: [
      { name: 'General', channels: [
        { name: 'announcements', kind: 'announcements', description: 'Official updates.', sendRank: 3 },
        { name: 'general-chat', kind: 'text', description: 'Talk about anything.' },
      ] },
    ],
  },
];

/** Builds the categories and channels of a template with fresh ids. */
export function buildTemplate(id: TemplateId, makeId: (prefix: string) => string): { categories: CommunityCategory[]; channels: CommunityChannel[] } {
  const template = TEMPLATES.find(t => t.id === id) ?? TEMPLATES[0];
  const categories: CommunityCategory[] = [];
  const channels: CommunityChannel[] = [];
  template.categories.forEach((cat, ci) => {
    const category: CommunityCategory = { id: makeId('cat'), name: cat.name, position: ci, viewRank: cat.viewRank ?? 1 };
    categories.push(category);
    cat.channels.forEach((ch, i) => {
      channels.push({
        id: makeId('ch'),
        name: ch.name,
        kind: ch.kind,
        description: ch.description,
        categoryId: category.id,
        position: i,
        ownViewRank: 1,
        viewRank: category.viewRank,
        sendRank: ch.sendRank ?? 1,
      });
    });
  });
  return { categories, channels };
}
