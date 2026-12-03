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
  Home: '/home',
  Messages: '/messages',
  Friends: '/friends',
  Moments: '/moments',
  Flames: '/flames',
  Communities: '/communities',
  FilterStudio: '/studio',
  Notifications: '/notifications',
  Profile: '/profile',
  Settings: '/settings',
};

export function pageFromSegments(segments: string[]): Page {
  const first = segments[0] ?? 'home';
  const match = (Object.entries(PAGE_PATHS) as [Page, string][]).find(([, p]) => p === `/${first}`);
  return match ? match[0] : 'Home';
}
