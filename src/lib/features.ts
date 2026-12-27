/**
 * Feature switches. Turning one off hides it everywhere in the app; no code or data is deleted,
 * so it can be switched back on later.
 */

/**
 * Everything beyond messaging: Social Feed, Moments, Communities, Flame Rewards, Filter Studio, Saved posts,
 * walls and profile posts. Off: the app is a messenger only.
 */
export const SOCIAL_ENABLED: boolean = false;

/** Flames: daily messaging streaks between friends, shown in chats. Separate from Flame Points and Rewards, which stay with SOCIAL_ENABLED. */
export const STREAKS_ENABLED: boolean = true;

/** Communities (channels, roles, events, invites). Off: hidden from navigation, pages, cards, notifications, settings and sharing. */
export const COMMUNITIES_ENABLED: boolean = SOCIAL_ENABLED;

/** Addresses that belong to a hidden feature, such as an old link or a notification about a post. */
export function isHiddenRoute(route: string | undefined): boolean {
  return !SOCIAL_ENABLED && /^#?\/?(home|moments|communities|flames|friends\/(flames|wallet)|studio|saved|(profile|people\/[^/]+)\/wall)(\/|$)/.test(route ?? '');
}

/** Notifications about hidden features stay out of the list, the badge and the pop-ups. */
export function isHiddenNotification(n: { kind: string; route?: string }): boolean {
  if (n.kind === 'flame_warning' && STREAKS_ENABLED) return isHiddenRoute(n.route);
  return !SOCIAL_ENABLED && (/^(moment|flame_|community_|wall_)/.test(n.kind) || isHiddenRoute(n.route));
}
