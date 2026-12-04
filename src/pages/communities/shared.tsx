/**
 * Small building blocks shared by the community directory and community spaces.
 */
import { createContext, Fragment, useCallback, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { Crown, ExternalLink, Globe, Hash, Image as ImageIcon, Lock, Megaphone, Radio, Shield, ShieldCheck } from 'lucide-react';
import type { CommunityRole } from '../../types';
import type { BannerStyle, ChannelKind, CommunityChannel, CommunityView, StreamLink, StreamPlatform } from '../../models';
import { Pill } from '../../components/ui';
import { highlight } from '../ChatView';
import { ROLE_LABEL } from '../../lib/communityAccess';
import { cx } from '../../lib/util';

export const CATEGORIES = ['Creative', 'Gaming', 'Music', 'Photography', 'Lifestyle', 'Community'];
export const ICONS = ['✦', '⌘', '◈', '◎', '♫', '⬢', '✶', '☾', 'ϟ', '♛'];
export const COLORS = ['blue', 'green', 'purple', 'orange', 'pink', 'cyan'];
export const BANNERS: { value: BannerStyle; label: string }[] = [
  { value: 'aurora', label: 'Aurora' },
  { value: 'grid', label: 'Grid' },
  { value: 'horizon', label: 'Horizon' },
  { value: 'nebula', label: 'Nebula' },
];
export const CHANNEL_KINDS: { value: ChannelKind; label: string; hint: string }[] = [
  { value: 'text', label: 'Text', hint: 'A conversation' },
  { value: 'announcements', label: 'Announcements', hint: 'Official updates' },
  { value: 'media', label: 'Media', hint: 'Photos, videos and audio' },
  { value: 'streams', label: 'Streams', hint: 'TikTok, Twitch and YouTube links' },
];
export { REACTION_EMOJI as QUICK_REACTIONS } from '../../lib/communityAccess';
export const EMOJI = ['😀', '😂', '🥹', '😍', '😎', '🤔', '😮', '😢', '🔥', '💙', '💚', '✨', '👏', '🙌', '👍', '💯', '🎉', '🎧', '🎮', '📸'];

/** Words that can't be community ids: they are directory routes. */
export const DIRECTORY_ROUTES = ['discover', 'invitations', 'new'];

export function spacePath(communityId: string, ...parts: string[]): string {
  return ['', 'communities', communityId, ...parts].map(s => encodeURIComponent(s)).join('/');
}

export const spaceHref = (communityId: string, ...parts: string[]) => `#${spacePath(communityId, ...parts)}`;

// ─── Streams ─────────────────────────────────────────────────────────────────

export const PLATFORM_LABEL: Record<StreamPlatform, string> = { tiktok: 'TikTok', twitch: 'Twitch', youtube: 'YouTube' };

export function detectPlatform(raw: string): StreamPlatform | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
    if (host === 'twitch.tv' || host.endsWith('.twitch.tv')) return 'twitch';
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
    return null;
  } catch {
    return null;
  }
}

export function PlatformMark({ platform }: { platform: StreamPlatform }) {
  return <span className={cx('platform-mark', `platform-${platform}`)} aria-hidden="true">{platform === 'tiktok' ? '♪' : platform === 'twitch' ? '◢' : '▶'}</span>;
}

export function StreamCard({ link }: { link: StreamLink }) {
  let host = link.url;
  try { host = new URL(link.url).hostname.replace(/^www\./, ''); } catch { /* keep raw */ }
  return (
    <a className="stream-card" href={link.url} target="_blank" rel="noopener noreferrer">
      <PlatformMark platform={link.platform} />
      <span><b>{link.label}</b><small>{PLATFORM_LABEL[link.platform]} · {host}</small></span>
      <ExternalLink size={15} aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

// ─── Identity ────────────────────────────────────────────────────────────────

export function ChannelIcon({ kind, size = 16 }: { kind: ChannelKind; size?: number }) {
  if (kind === 'announcements') return <Megaphone size={size} aria-hidden="true" />;
  if (kind === 'media') return <ImageIcon size={size} aria-hidden="true" />;
  if (kind === 'streams') return <Radio size={size} aria-hidden="true" />;
  return <Hash size={size} aria-hidden="true" />;
}

export function CommunityIcon({ community, size = 'md', className }: {
  community: Pick<CommunityView, 'iconSymbol' | 'colorScheme'>;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  return <span className={cx('c-icon', `c-icon-${size}`, `tone-${community.colorScheme}`, className)} aria-hidden="true">{community.iconSymbol}</span>;
}

/** Generated banner artwork: CSS gradients in the community colour, no images. */
export function BannerArt({ style, tone, className, children }: { style: BannerStyle; tone: string; className?: string; children?: ReactNode }) {
  return <div className={cx('banner-art', `banner-${style}`, `tone-${tone}`, className)}>{children}</div>;
}

export function RoleBadge({ role, compact }: { role: CommunityRole | null | undefined; compact?: boolean }) {
  if (!role || role === 'member') return null;
  const Icon = role === 'owner' ? Crown : role === 'admin' ? ShieldCheck : Shield;
  return (
    <span className={cx('role-badge', `role-${role}`, compact && 'compact')} title={ROLE_LABEL[role]}>
      <Icon size={11} aria-hidden="true" />
      {compact ? <span className="sr-only">{ROLE_LABEL[role]}</span> : ROLE_LABEL[role]}
    </span>
  );
}

export function PrivacyPill({ privacy }: { privacy: CommunityView['privacy'] }) {
  return (
    <Pill tone="muted">
      {privacy === 'private' ? <><Lock size={11} aria-hidden="true" /> Private</> : <><Globe size={11} aria-hidden="true" /> Public</>}
    </Pill>
  );
}

export function channelLabel(ch: Pick<CommunityChannel, 'name'>) {
  return `#${ch.name}`;
}

/** Message text with @mentions marked (and search matches highlighted). */
export function RichText({ text, query = '', meHandle }: { text: string; query?: string; meHandle?: string }) {
  const parts = text.split(/(@[a-z0-9_.]+)/gi);
  return (
    <>
      {parts.map((part, i) => {
        if (/^@[a-z0-9_.]+$/i.test(part)) {
          const me = Boolean(meHandle) && part.slice(1).toLowerCase() === meHandle!.toLowerCase();
          return <span key={i} className={cx('mention', me && 'me')}>{part}</span>;
        }
        return <Fragment key={i}>{highlight(part, query)}</Fragment>;
      })}
    </>
  );
}

// ─── Layout helpers ──────────────────────────────────────────────────────────

export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

/**
 * A small menu anchored next to its trigger. Closes on Escape and on a click
 * outside its wrapper (the wrapper holds the trigger, so the trigger toggles it).
 */
export function Popover({ onClose, children, className, label, role = 'menu' }: {
  onClose: () => void;
  children: ReactNode;
  className?: string;
  label: string;
  role?: 'menu' | 'dialog' | 'group';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('button:not([disabled]), [href], input')?.focus();
    const onDoc = (e: Event) => {
      const wrap = ref.current?.parentElement ?? ref.current;
      if (wrap && !wrap.contains(e.target as Node)) close.current();
    };
    const t = window.setTimeout(() => {
      document.addEventListener('mousedown', onDoc);
      document.addEventListener('touchstart', onDoc, { passive: true });
    }, 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('touchstart', onDoc);
    };
  }, []);
  return (
    <div
      ref={ref}
      role={role}
      aria-label={label}
      className={cx('popover', className)}
      onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } }}
    >
      {children}
    </div>
  );
}

// ─── Space context ───────────────────────────────────────────────────────────

export type SpaceSection = 'home' | 'channels' | 'channel' | 'members' | 'events' | 'media' | 'settings';

export interface SpaceLayout {
  community: CommunityView;
  section: SpaceSection;
  /** Two-or-more-column layout (tablet and desktop). */
  desktop: boolean;
  navOpen: boolean;
  toggleNav: () => void;
  /** Whether the member panel is showing (docked or as a drawer). */
  membersShown: boolean;
  toggleMembers: () => void;
  openCreateChannel: (categoryId?: string) => void;
  openCreateCategory: () => void;
  openInvite: () => void;
}

export const SpaceContext = createContext<SpaceLayout | null>(null);

export function useSpace(): SpaceLayout {
  const value = useContext(SpaceContext);
  if (!value) throw new Error('useSpace must be used inside a community space.');
  return value;
}
