/**
 * Equipped profile frames on avatars across the app.
 *
 * The frame artwork (FrameArt.tsx) is loaded on demand, the first time a frame is shown, so it
 * never weighs on start-up. Until it arrives the avatar shows unframed; layout never changes
 * because the frame is drawn outside the avatar's box.
 *
 * Motion: only large avatars (lg/xl) animate, and never on low-power devices or when the member
 * prefers reduced motion (rewards.css). Avatars in lists are drawn still.
 */
import { lazy, Suspense, type ComponentProps, type ReactNode } from 'react';
import type { AvatarFrameRenderer, AvatarFrameSize } from '../../../lib/avatarFrame';
import { FRAME_BY_ID } from './catalog';
import { useShowcase } from './RewardsProvider';

const load = () => import('./FrameArt');
const FrameArtLazy = lazy(() => load().then(m => ({ default: m.FrameArt })));
const FramedAvatarLazy = lazy(() => load().then(m => ({ default: m.FramedAvatar })));

/** Few cores or little memory: draw frames without motion. */
export const LOW_POWER = (() => {
  if (typeof navigator === 'undefined') return false;
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency ?? 8) <= 2 || (n.deviceMemory ?? 8) <= 2;
})();

/** Frame artwork, loaded on demand (renders nothing until it arrives). */
export function LazyFrameArt(p: ComponentProps<typeof FrameArtLazy>) {
  return <Suspense fallback={<span className="frame-art-placeholder" style={{ width: p.size ?? 120, height: p.size ?? 120 }} aria-hidden="true" />}><FrameArtLazy {...p} still={p.still || LOW_POWER} /></Suspense>;
}

/** An avatar inside a frame, loaded on demand (shows the bare avatar until it arrives). */
export function LazyFramedAvatar({ frameId, children, className, still }: { frameId?: string | null; children: ReactNode; className?: string; still?: boolean }) {
  if (!frameId || !FRAME_BY_ID.has(frameId)) return <>{children}</>;
  return <Suspense fallback={children}><FramedAvatarLazy frameId={frameId} className={className} still={still || LOW_POWER}>{children}</FramedAvatarLazy></Suspense>;
}

/** A member's avatar with the frame they have equipped (if any). */
export function MemberFrame({ uid, size, children }: { uid: string; size: AvatarFrameSize; children: ReactNode }) {
  const s = useShowcase(uid);
  const still = size !== 'lg' && size !== 'xl';
  return <LazyFramedAvatar frameId={s?.frameId} still={still} className={`framed-${size}`}>{children}</LazyFramedAvatar>;
}

/** Plugged into <Avatar framed> through AvatarFrameProvider. */
export const renderMemberFrame: AvatarFrameRenderer = p => <MemberFrame uid={p.uid} size={p.size}>{p.children}</MemberFrame>;
