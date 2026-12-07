/**
 * Lets <Avatar framed> show the member's equipped profile frame without the shared UI kit
 * importing the Flame Rewards feature. Flame Rewards provides the renderer; with none
 * (tests, signed-out screens) avatars render exactly as before.
 */
import { createContext, useContext, type ReactNode } from 'react';

export type AvatarFrameSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type AvatarFrameRenderer = (p: { uid: string; size: AvatarFrameSize; children: ReactNode }) => ReactNode;

const AvatarFrameContext = createContext<AvatarFrameRenderer | null>(null);

export const AvatarFrameProvider = AvatarFrameContext.Provider;
export const useAvatarFrame = () => useContext(AvatarFrameContext);
