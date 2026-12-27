/**
 * Minimal hash router. Hash routes never trigger page reloads, work on any
 * static host (base: './'), and give Android's hardware back button sensible
 * behaviour inside the installed PWA.
 */
import { useEffect, useState } from 'react';
import type { Page } from '../types';

function readSegments(): string[] {
  const raw = window.location.hash.replace(/^#\/?/, '');
  return raw.split('/').filter(Boolean).map(decodeURIComponent);
}

/**
 * Apps installed before the messenger redesign still launch at #/home, which is
 * now the Social Feed. Send those launches to Chats. Refreshing the feed keeps it.
 */
export function openOnChats(): void {
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (/^#\/?home\/?$/.test(window.location.hash) && (entry?.type ?? 'navigate') === 'navigate') {
    window.history.replaceState(null, '', '#/messages');
  }
}

export function useRoute(): string[] {
  const [segments, setSegments] = useState<string[]>(readSegments);
  useEffect(() => {
    const onChange = () => setSegments(readSegments());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return segments;
}

export function navigate(path: string, options: { replace?: boolean } = {}): void {
  const target = `#${path.startsWith('/') ? path : `/${path}`}`;
  if (window.location.hash === target) return;
  if (options.replace) {
    window.history.replaceState(null, '', target);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

export const PAGE_PATHS: Record<Page, string> = {
  Home:          '/home',
  Messages:      '/messages',
  Friends:       '/friends',
  Moments:       '/moments',
  Communities:   '/communities',
  Notifications: '/notifications',
  Saved:         '/saved',
  Profile:       '/profile',
  Settings:      '/settings',
  Calls:         '/calls',
  Groups:        '/groups',
  Flames:        '/friends/flames',
  Studio:        '/studio',
};

/** Extra route prefixes that belong to a page: /people/<uid> is someone's profile. */
const ALIASES: Record<string, Page> = { people: 'Profile' };

export function pageFromSegments(segments: string[]): Page {
  const first = segments[0] ?? 'messages';
  // Flame Rewards keeps its original addresses (/friends/flames, /friends/wallet/…).
  if (first === 'friends' && (segments[1] === 'flames' || segments[1] === 'wallet')) return 'Flames';
  if (ALIASES[first]) return ALIASES[first];
  const match = (Object.entries(PAGE_PATHS) as [Page, string][]).find(([, p]) => p === `/${first}`);
  return match ? match[0] : 'Messages';
}

export const profilePath = (uid: string, me?: string) => (uid === me ? '/profile' : `/people/${encodeURIComponent(uid)}`);

/** A member's wall: /profile/wall for me, /people/<uid>/wall for anyone else. */
export const wallPath = (uid: string, me?: string) => `${profilePath(uid, me)}/wall`;
