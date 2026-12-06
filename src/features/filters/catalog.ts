/**
 * Filters Studio — the filter catalog. Every filter is available year-round.
 * Each one is a recipe of original procedural layers (see face.ts / screen.ts).
 */
import type { Layer, SceneKind } from './fx';

export type CategoryId = 'featured' | 'shadow' | 'halloween' | 'christmas' | 'birthday' | 'holidays' | 'animals' | 'exclusive' | 'recent' | 'favorites';

export interface FilterDef {
  id: string;
  name: string;
  cat: Exclude<CategoryId, 'featured' | 'recent' | 'favorites'>;
  /** Sub-collection, e.g. "Valentine's Day" or "Fantasy". */
  group?: string;
  /** Also listed in these categories. */
  also?: CategoryId[];
  layers: Layer[];
  /** Background replacement (needs person segmentation). */
  scene?: SceneKind;
  /** Shown under the capture button while the filter is on. */
  hint?: string;
  exclusive?: boolean;
  /** Accent colour for the tile. */
  accent: string;
}

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'featured', label: 'Featured' },
  { id: 'shadow', label: 'Shadow Nexus' },
  { id: 'halloween', label: 'Halloween' },
  { id: 'christmas', label: 'Christmas' },
  { id: 'birthday', label: 'Birthday' },
  { id: 'holidays', label: 'Holidays' },
  { id: 'animals', label: 'Animals' },
  { id: 'exclusive', label: 'Exclusive' },
  { id: 'recent', label: 'Recently Used' },
  { id: 'favorites', label: 'Favorites' },
];

// Palette (matches the Legends Hangout theme).
const B = '#00A6FF', E = '#087BFF', I = '#54D6FF', G = '#39FF88', W = '#E8FBFF', N = '#0b1530', GOLD = '#ffd34d', RED = '#ff3b4f';
const OPEN = 'Open your mouth to trigger the effect';

// ─── Building blocks ─────────────────────────────────────────────────────────
type L = Layer;
const grade = (c: string, s = 'soft-light', n = 0.45, c2?: string): L => ({ k: 'grade', c, s, n, c2 });
const vignette = (c = '#000000', n = 0.65): L => ({ k: 'vignette', c, n });
const parts = (s: string, c?: string, c2?: string, c3?: string, n?: number): L => ({ k: 'particles', s, c, c2, c3, n });
/** Textured face skin (WebGL face mesh) with a 2D fallback. */
const skin = (s: string, fb: L[], c?: string, c2?: string, c3?: string): L => ({ k: 'skin', s, c, c2, c3, fb });

const wolfBase = (fur: string, ear: string, inner: string, muzzle: string, eye: L, extra: L[] = []): L[] => [
  skin('wolf', [{ k: 'fur', c: fur, s: 'plain' }, { k: 'muzzle', c: muzzle }, { k: 'nose', s: 'dog' }], fur, ear, muzzle), { k: 'ears', s: 'wolf', c: ear, c2: inner }, eye, { k: 'teeth', s: 'sharp' }, ...extra,
];
const cat = (fur: string, inner: string, s: string, pattern: string, patternColor: string, noseColor: string, extra: L[] = []): L[] => [
  skin(({ tiger: 'tiger', leopard: 'leopard', cheetah: 'cheetah', panther: 'panther' } as Record<string, string>)[s] ?? 'cat', [{ k: 'fur', c: fur, s: pattern, c2: patternColor }, { k: 'muzzle', c: '#f6f1ea' }, { k: 'nose', s: 'cat', c: noseColor }], fur, pattern === 'plain' && s !== 'panther' ? undefined : patternColor),
  { k: 'ears', s, c: fur, c2: inner }, { k: 'whiskers' }, ...extra,
];

const F = (id: string, name: string, catId: FilterDef['cat'], accent: string, layers: L[], extra: Partial<FilterDef> = {}): FilterDef => ({ id, name, cat: catId, accent, layers, ...extra });

const year = () => String(new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear());

// ─── Shadow Nexus (year-round) ───────────────────────────────────────────────
const SHADOW: FilterDef[] = [
  F('electric-blue-flames', 'Electric Blue Flames', 'shadow', B, [grade(E, 'soft-light', 0.4), { k: 'aura', c: B, c2: I }, { k: 'flames', s: 'crown', c: B, c2: E, c3: W }, parts('embers', B, I, W)]),
  F('blue-fire-aura', 'Blue Fire Aura', 'shadow', I, [vignette(N, 0.6), { k: 'aura', c: B, c2: I, n: 1.25 }, { k: 'flames', s: 'ring', c: B, c2: E, c3: W }, parts('embers', I, B, W, 0.8)]),
  F('shadow-reaper', 'Shadow Reaper', 'shadow', '#7d8bb0', [grade('#1a2240', 'multiply', 0.45), { k: 'mask', s: 'hood', c: B, c2: '#0a0f1e' }, { k: 'eyes', s: 'glow', c: B }, { k: 'smoke', c: '#05070f', c2: B }, vignette('#000000', 0.8)]),
  F('glowing-blue-eyes', 'Glowing Blue Eyes', 'shadow', B, [grade(E, 'soft-light', 0.25), { k: 'eyes', s: 'glow', c: B, n: 1.1 }]),
  F('neon-green-eyes', 'Neon Green Eyes', 'shadow', G, [grade('#0d3a24', 'soft-light', 0.3), { k: 'eyes', s: 'glow', c: G, n: 1.1 }, parts('fireflies', G, '#b6ffd3', G, 0.6)]),
  F('electric-lightning', 'Electric Lightning', 'shadow', I, [grade('#0a1a3a', 'multiply', 0.35), { k: 'lightning', c: I }, { k: 'eyes', s: 'glow', c: I }, { k: 'flash', c: '#bfe8ff' }]),
  F('dark-angel-wings', 'Dark Angel Wings', 'shadow', '#8aa0d0', [grade('#101a33', 'multiply', 0.35), { k: 'wings', s: 'raven', c: '#05070c', c2: B }, { k: 'halo', c: B }, { k: 'eyes', s: 'glow', c: I, n: 0.8 }, parts('ash', '#1a1f2b')]),
  F('demon-horns', 'Demon Horns', 'shadow', '#ff4f6b', [{ k: 'horns', s: 'demon', c: '#0b1020', c2: B }, { k: 'eyes', s: 'slit', c: '#ff2d4f' }, parts('embers', '#ff4f2d', B, GOLD, 0.6), vignette('#000000', 0.55)]),
  F('shadow-smoke', 'Shadow Smoke', 'shadow', '#6a7d9b', [grade('#0b1222', 'multiply', 0.4), { k: 'smoke', c: '#02040a', c2: B }, { k: 'eyes', s: 'glow', c: B, n: 0.7 }, vignette('#000000', 0.7)]),
  F('blue-energy-explosion', 'Blue Energy Explosion', 'shadow', B, [{ k: 'aura', c: B, c2: W, n: 1.45 }, { k: 'lightning', c: I }, parts('sparkles', B, I, W, 1.6), { k: 'flare', c: B }]),
  F('midnight-raven', 'Midnight Raven', 'shadow', '#4a5a8a', [grade('#0a1028', 'multiply', 0.4), { k: 'crest', c: '#05070c', c2: B }, { k: 'nose', s: 'beak', c: '#05070c', c2: '#1f2a44' }, { k: 'eyes', s: 'glow', c: B, n: 0.7 }, { k: 'orbit', s: 'ravens' }, parts('ravens')]),
  F('frozen-shadow', 'Frozen Shadow', 'shadow', I, [grade('#7fd4ff', 'soft-light', 0.5), skin('frost', [{ k: 'frost', c: '#bfefff' }]), { k: 'eyes', s: 'frost', c: I }, parts('ice', W, I, B)]),
  F('cyberpunk-glow', 'Cyberpunk Glow', 'shadow', '#ff4fd8', [grade('#ff4fd8', 'soft-light', 0.45, B), skin('cyber', [{ k: 'fur', s: 'cyber', c: '#9fb8ff', c2: B, n: 0.4 }], B), { k: 'eyes', s: 'cyber', c: B }, { k: 'scanlines', c: B, c2: '#ff4fd8' }]),
  F('dark-royal-crown', 'Dark Royal Crown', 'shadow', GOLD, [{ k: 'crown', s: 'shadow', c: '#3a4a7a', c2: B, c3: G }, { k: 'aura', c: E, c2: I, n: 0.9 }, parts('sparkles', B, G, W, 0.6)]),
  F('ghostly-blue-aura', 'Ghostly Blue Aura', 'shadow', I, [grade('#7fd4ff', 'color', 0.35), { k: 'spirit', c: I }, { k: 'aura', c: I, c2: W }, parts('fireflies', I, W, B, 0.7)]),
  F('shadow-portal', 'Shadow Portal', 'shadow', G, [{ k: 'portal', c: B, c2: G }, { k: 'eyes', s: 'glow', c: G, n: 0.8 }, parts('sparkles', B, G, W, 0.5)], { scene: 'portal' }),
  F('electric-wolf', 'Electric Wolf', 'shadow', I, wolfBase('#1a2a55', '#0b1530', B, '#9fb8d8', { k: 'eyes', s: 'glow', c: I }, [{ k: 'lightning', c: I }])),
  F('phantom-mask', 'Phantom Mask', 'shadow', W, [{ k: 'mask', s: 'phantom', c: B }, vignette('#000000', 0.6), parts('sparkles', W, I, B, 0.4)]),
  F('blue-flame-hair', 'Blue Flame Hair', 'shadow', B, [{ k: 'flames', s: 'hair', c: B, c2: E, c3: W }, parts('embers', B, I, W, 0.6)]),
  F('neon-face-glow', 'Neon Face Glow', 'shadow', G, [grade(N, 'soft-light', 0.35), { k: 'aura', c: B, c2: G }, skin('neon', [{ k: 'paint', s: 'tribal', c: B, c2: G }], B, G), { k: 'freckles', c: G }]),
];

// ─── Halloween ───────────────────────────────────────────────────────────────
const HALLOWEEN: FilterDef[] = [
  F('grim-reaper', 'Grim Reaper Transformation', 'halloween', G, [grade('#0b1a14', 'multiply', 0.45), skin('skull', [{ k: 'mask', s: 'skull', c: G }], G), { k: 'mask', s: 'hood', c: G, c2: '#05070c' }, { k: 'scythe', c: G }, { k: 'smoke', c: '#02040a', c2: G }, parts('ash', '#1a1f2b')]),
  F('skeleton-face', 'Skeleton Face', 'halloween', '#e9e4d8', [skin('skeleton', [{ k: 'mask', s: 'skeleton' }]), vignette('#000000', 0.5)]),
  F('pumpkin-head', 'Pumpkin Head', 'halloween', '#ff8a1f', [{ k: 'mask', s: 'pumpkin' }, parts('embers', '#ff8a1f', GOLD, '#ff4f2d', 0.6), vignette('#1a0800', 0.6)], { hint: 'Open your mouth to make the pumpkin grin' }),
  F('vampire', 'Vampire', 'halloween', '#d6202f', [grade('#4a0010', 'soft-light', 0.45), skin('vampire', [{ k: 'mask', s: 'vampire' }]), { k: 'teeth', s: 'fangs' }, { k: 'eyes', s: 'slit', c: '#d6202f' }, { k: 'orbit', s: 'bats' }]),
  F('werewolf', 'Werewolf', 'halloween', '#c8a46a', [grade('#0a1630', 'soft-light', 0.4), ...wolfBase('#5a4a3a', '#3a2e24', '#8a6a5a', '#7a6a5a', { k: 'eyes', s: 'slit', c: '#ffcf4a' }), { k: 'mane', c: '#4a3a2a', c2: '#2a1e14', n: 0.7 }]),
  F('demon-face', 'Demon Face', 'halloween', '#ff4f2d', [skin('demon', [{ k: 'mask', s: 'demon', c: '#ff6a00' }], '#ff6a00'), { k: 'horns', s: 'demon', c: '#2a0006', c2: '#ff4f2d' }, { k: 'eyes', s: 'slit', c: '#ff2d1f' }, parts('embers', '#ff4f2d', GOLD, '#ff8a1f')]),
  F('ghost', 'Ghost', 'halloween', W, [grade('#9fb8d8', 'color', 0.6), skin('ghost', [{ k: 'mask', s: 'ghost' }]), { k: 'spirit', c: W }, parts('fireflies', W, I, W, 0.5)], { hint: 'Open your mouth to scream' }),
  F('witch', 'Witch', 'halloween', '#a66bff', [skin('witch', [{ k: 'mask', s: 'witch' }]), { k: 'hat', s: 'witch', c: '#141018', c2: '#7b2cbf' }, parts('sparkles', '#a66bff', G, GOLD, 0.7), { k: 'orbit', s: 'bats' }]),
  F('zombie-face', 'Zombie Face', 'halloween', '#7fa36b', [grade('#3a5a2a', 'soft-light', 0.45), skin('zombie', [{ k: 'mask', s: 'zombie' }]), { k: 'eyes', s: 'void', c: '#a8d878', n: 0.8 }, { k: 'teeth', s: 'sharp', c: '#d8d0a8' }]),
  F('haunted-eyes', 'Haunted Eyes', 'halloween', B, [{ k: 'eyes', s: 'void', c: B }, { k: 'spirit', s: 'dark', c: B }, parts('ash', '#1a1f2b', undefined, undefined, 0.6), vignette('#000000', 0.75)]),
  F('skull-mask', 'Skull Mask', 'halloween', G, [skin('skull', [{ k: 'mask', s: 'skull', c: G }], G), vignette('#000000', 0.5)]),
  F('dark-spirit', 'Dark Spirit', 'halloween', '#5a6a8a', [grade('#05070f', 'multiply', 0.4), { k: 'spirit', s: 'dark', c: G }, { k: 'smoke', c: '#000000', c2: G }, { k: 'eyes', s: 'void', c: G }]),
  F('halloween-makeup', 'Halloween Makeup', 'halloween', '#ff8a1f', [{ k: 'mask', s: 'makeup' }, { k: 'paint', s: 'tears', c: '#05070c', c2: '#05070c' }, { k: 'orbit', s: 'bats' }]),
  F('spooky-blue-flames', 'Spooky Blue Flames', 'halloween', B, [grade('#0a1630', 'multiply', 0.35), { k: 'flames', s: 'crown', c: B, c2: E, c3: W }, { k: 'eyes', s: 'glow', c: B }, { k: 'orbit', s: 'bats' }, vignette('#000000', 0.6)]),
  F('haunted-forest-bg', 'Haunted Forest Background', 'halloween', '#9fb8d8', [parts('bats'), grade('#0a1630', 'soft-light', 0.35), { k: 'eyes', s: 'glow', c: I, n: 0.6 }], { scene: 'haunted-forest' }),
];

// ─── Christmas ───────────────────────────────────────────────────────────────
const CHRISTMAS: FilterDef[] = [
  F('santa', 'Santa Transformation', 'christmas', RED, [{ k: 'beard', s: 'santa' }, { k: 'hat', s: 'santa' }, { k: 'blush', c: '#ff6f7f' }, parts('snow')]),
  F('reindeer-antlers', 'Reindeer Antlers', 'christmas', '#a8683a', [{ k: 'antlers', s: 'lights' }, { k: 'ears', s: 'deer', c: '#a8683a', c2: '#f2d2b6' }, { k: 'nose', s: 'reindeer' }, parts('snow', undefined, undefined, undefined, 0.6)]),
  F('christmas-elf', 'Christmas Elf', 'christmas', '#39c45a', [{ k: 'ears', s: 'elf', c: '#f0c2a0', c2: '#e09a80' }, { k: 'hat', s: 'elf', c: '#1f9e4a', c2: '#d6202f' }, { k: 'blush' }, { k: 'freckles' }, parts('sparkles', GOLD, RED, G, 0.6)]),
  F('snowman-face', 'Snowman Face', 'christmas', W, [skin('snowman', [{ k: 'mask', s: 'snowman' }]), { k: 'nose', s: 'carrot' }, { k: 'hat', s: 'top', c: '#111318', c2: '#d6202f' }, parts('snow')]),
  F('frosted-beard', 'Frosted Beard', 'christmas', I, [skin('frost', [{ k: 'frost' }]), { k: 'beard', s: 'frost', c: '#ffffff', c2: '#bfe8ff' }, parts('ice', W, I, B, 0.7)]),
  F('christmas-lights', 'Christmas Lights', 'christmas', GOLD, [grade('#ffb35c', 'soft-light', 0.25), { k: 'lights' }, parts('sparkles', GOLD, RED, G, 0.5)]),
  F('snowfall', 'Snowfall Effect', 'christmas', '#cfe3ff', [grade('#7fa8ff', 'soft-light', 0.3), parts('snow', undefined, undefined, undefined, 2), vignette('#0a1630', 0.45)]),
  F('frozen-blue-eyes', 'Frozen Blue Eyes', 'christmas', I, [{ k: 'eyes', s: 'frost', c: I }, skin('frost', [{ k: 'frost' }]), parts('ice', W, I, B, 0.5)]),
  F('santa-hat', 'Santa Hat', 'christmas', RED, [{ k: 'hat', s: 'santa' }, parts('sparkles', GOLD, W, RED, 0.4)]),
  F('holiday-sparkles', 'Holiday Sparkles', 'christmas', GOLD, [parts('sparkles', GOLD, RED, G, 1.5), { k: 'orbit', s: 'stars', c: GOLD, c2: RED }, { k: 'flare', c: '#ffcf7a' }]),
  F('christmas-tree-bg', 'Christmas Tree Background', 'christmas', '#39c45a', [parts('snow', undefined, undefined, undefined, 0.6), parts('sparkles', GOLD, RED, G, 0.4)], { scene: 'christmas-tree' }),
  F('blue-ice-kingdom', 'Blue Ice Kingdom', 'christmas', I, [{ k: 'crown', s: 'ice', c: I, c2: B }, parts('ice', W, I, B, 0.6), grade('#7fd4ff', 'soft-light', 0.3)], { scene: 'ice-kingdom' }),
  F('winter-wonderland', 'Winter Wonderland', 'christmas', '#cfe3ff', [{ k: 'hat', s: 'beanie', c: '#1f6fd8', c2: '#ffffff' }, parts('snow', undefined, undefined, undefined, 1.4)], { scene: 'winter-wonderland' }),
  F('festive-face-paint', 'Festive Face Paint', 'christmas', '#39c45a', [{ k: 'paint', s: 'snowflake', c: I }, { k: 'paint', s: 'stars', c: GOLD, c2: RED }, { k: 'blush' }, parts('sparkles', GOLD, RED, G, 0.4)]),
];

// ─── Birthday ────────────────────────────────────────────────────────────────
const BIRTHDAY: FilterDef[] = [
  F('birthday-crown', 'Birthday Crown', 'birthday', GOLD, [{ k: 'crown', s: 'birthday', c: GOLD, c2: B, c3: G }, parts('sparkles', GOLD, B, G, 0.7)]),
  F('party-hat', 'Party Hat', 'birthday', '#ff4fd8', [{ k: 'crown', s: 'party', c: B, c2: '#ff4fd8', c3: GOLD }, parts('confetti', B, '#ff4fd8', GOLD, 0.7)]),
  F('birthday-cake', 'Birthday Cake', 'birthday', '#ff7ab8', [{ k: 'cake' }, parts('sparkles', GOLD, '#ff7ab8', B, 0.5)], { hint: 'Open your mouth wide to blow out the candles' }),
  F('floating-balloons', 'Floating Balloons', 'birthday', B, [{ k: 'balloons', c: B, c2: G, c3: '#ff4f8b' }, parts('confetti', B, G, GOLD, 0.3)]),
  F('confetti-explosion', 'Confetti Explosion', 'birthday', G, [parts('confetti', B, G, GOLD, 2.2), grade('#ffd34d', 'soft-light', 0.2)]),
  F('birthday-glasses', 'Birthday Glasses', 'birthday', '#ff4fd8', [{ k: 'glasses', s: 'party', c: B, c2: '#ff4fd8' }, parts('confetti', B, '#ff4fd8', GOLD, 0.5)]),
  F('celebration-glow', 'Celebration Glow', 'birthday', GOLD, [{ k: 'aura', c: GOLD, c2: '#fff3c4' }, { k: 'flare', c: '#ffcf7a' }, parts('sparkles', GOLD, '#fff3c4', B)]),
  F('birthday-fireworks', 'Birthday Fireworks', 'birthday', B, [grade('#0a1028', 'multiply', 0.35), { k: 'fireworks', c: B, c2: G, c3: GOLD }, { k: 'text', text: 'HAPPY BIRTHDAY', c: B }]),
  F('neon-birthday-frame', 'Neon Birthday Frame', 'birthday', B, [{ k: 'frame', s: 'birthday', c: B, c2: G }, { k: 'text', text: 'HAPPY BIRTHDAY', c: B, s: 'bottom' }, parts('sparkles', B, G, W, 0.5)]),
  F('birthday-king', 'Legendary Birthday King', 'birthday', GOLD, [{ k: 'crown', s: 'king', c: GOLD, c2: B, c3: G }, { k: 'aura', c: GOLD, c2: B }, parts('confetti', GOLD, B, W, 0.8), { k: 'text', text: 'BIRTHDAY KING', c: GOLD }]),
  F('birthday-queen', 'Legendary Birthday Queen', 'birthday', '#ff7ab8', [{ k: 'crown', s: 'queen', c: GOLD, c2: '#ff4fd8', c3: B }, { k: 'blush' }, parts('sparkles', '#ff7ab8', GOLD, B), { k: 'text', text: 'BIRTHDAY QUEEN', c: '#ff4fd8' }]),
  F('birthday-celebration-bg', 'Birthday Celebration Background', 'birthday', '#ff4fd8', [{ k: 'balloons' }, parts('confetti', B, G, '#ff4fd8', 0.8), { k: 'crown', s: 'party', c: B, c2: '#ff4fd8', c3: GOLD }], { scene: 'party' }),
];

// ─── Holiday collections ─────────────────────────────────────────────────────
const H = (group: string, list: [string, string, string, L[], Partial<FilterDef>?][]): FilterDef[] =>
  list.map(([id, name, accent, layers, extra]) => F(id, name, 'holidays', accent, layers, { group, ...extra }));

const HOLIDAYS: FilterDef[] = [
  ...H("Valentine's Day", [
    ['heart-eyes-glow', 'Heart Eyes Glow', '#ff4f8b', [{ k: 'eyes', s: 'heart', c: '#ff2d6f' }, grade('#ff6f9f', 'soft-light', 0.3), parts('hearts', '#ff4f8b', '#ffb3cf', '#ff2d55', 0.6)]],
    ['cupids-wings', "Cupid's Wings", '#ffb3cf', [{ k: 'wings', s: 'angel', c: '#ffe3ee', c2: '#ff4f8b' }, { k: 'halo', c: '#ff7ab8' }, { k: 'orbit', s: 'hearts', c: '#ff4f8b', c2: '#ffb3cf' }]],
    ['love-struck', 'Love Struck Blush', '#ff6f9f', [{ k: 'blush', c: '#ff4f7f' }, { k: 'paint', s: 'hearts', c: '#ff2d6f', c2: '#ff7ab8' }, { k: 'breath', s: 'hearts', c: '#ff7ab8', c2: '#ffffff' }, parts('hearts', '#ff4f8b', '#ffb3cf', '#ff2d55', 0.5)], { hint: OPEN }],
    ['rose-petal-rain', 'Rose Petal Rain', '#ff2d55', [grade('#ff6f9f', 'soft-light', 0.35), parts('petals', '#d6203f', '#ff4f6b', '#ff8fa3', 1.3), { k: 'frame', s: 'hearts', c: '#ff2d6f', c2: '#ffb3cf' }]],
  ]),
  ...H('Easter', [
    ['easter-bunny', 'Easter Bunny', '#ffc2cf', [{ k: 'ears', s: 'bunny', c: '#fff6fa', c2: '#ffc2cf' }, { k: 'nose', s: 'bunny', c: '#ff8fa3' }, { k: 'whiskers', c: '#ffffff' }, { k: 'teeth', s: 'buck' }, { k: 'blush' }]],
    ['pastel-egg-hunt', 'Pastel Egg Hunt', '#a6e3ff', [{ k: 'paint', s: 'egg', c: '#a6e3ff', c2: '#ffc2cf', c3: '#ffffff' }, parts('eggs', '#a6e3ff', '#ffc2cf', '#fff3a8')]],
    ['easter-flower-crown', 'Easter Flower Crown', '#fff3a8', [{ k: 'crown', s: 'flower', c: '#ffc2cf', c2: '#c9b6ff', c3: '#fff3a8' }, parts('petals', '#ffc2cf', '#c9b6ff', '#fff3a8', 0.6)]],
    ['easter-meadow', 'Easter Meadow', '#7ccf6b', [parts('butterflies', '#ffc2cf', '#a6e3ff', '#fff3a8'), parts('eggs', '#a6e3ff', '#ffc2cf', '#fff3a8', 0.5)], { scene: 'meadow' }],
  ]),
  ...H('Independence Day', [
    ['stars-stripes-paint', 'Stars & Stripes Paint', '#1f4fd8', [{ k: 'paint', s: 'flag' }, parts('sparkles', '#d6202f', '#ffffff', '#1f4fd8', 0.6)]],
    ['firework-sky', 'Firework Sky', '#d6202f', [grade('#0a1028', 'multiply', 0.35), { k: 'fireworks', c: '#d6202f', c2: '#ffffff', c3: '#1f4fd8' }]],
    ['liberty-shades', 'Liberty Shades', '#ffffff', [{ k: 'glasses', s: 'flag', c: '#ffffff' }, parts('stars', '#d6202f', '#ffffff', '#1f4fd8', 0.6)]],
    ['red-white-blue-sparks', 'Red, White & Blue Sparks', '#1f4fd8', [{ k: 'frame', s: 'stars', c: '#d6202f', c2: '#1f4fd8' }, parts('sparkles', '#d6202f', '#ffffff', '#1f4fd8', 1.3)]],
  ]),
  ...H("St. Patrick's Day", [
    ['leprechaun', 'Leprechaun', '#39c45a', [{ k: 'hat', s: 'leprechaun', c: '#1f8a3a' }, { k: 'beard', s: 'leprechaun', c: '#e8641a', c2: '#b3461a' }, { k: 'freckles' }, parts('coins', undefined, undefined, undefined, 0.6)]],
    ['lucky-clover-rain', 'Lucky Clover Rain', '#39c45a', [parts('clovers', '#39c45a', '#1f8a3a', '#7be08a', 1.3), grade('#39c45a', 'soft-light', 0.25)]],
    ['shamrock-paint', 'Shamrock Face Paint', '#1f8a3a', [{ k: 'paint', s: 'clover', c: '#39c45a', c2: '#1f8a3a' }, { k: 'orbit', s: 'clovers', c: '#39c45a', c2: GOLD }]],
    ['emerald-glow', 'Emerald Glow', G, [{ k: 'aura', c: '#39c45a', c2: G }, grade('#1f8a3a', 'soft-light', 0.4), { k: 'frame', s: 'clover', c: '#39c45a', c2: GOLD }]],
  ]),
  ...H('Thanksgiving', [
    ['harvest-crown', 'Harvest Crown', '#e8641a', [{ k: 'crown', s: 'leaf', c: '#e8641a', c2: '#ffb000', c3: '#b3261e' }, grade('#ffb35c', 'soft-light', 0.3)]],
    ['turkey-feathers', 'Turkey Feathers', '#b3461a', [{ k: 'wings', s: 'fan', c: '#b3461a', c2: '#e8641a', c3: GOLD }, { k: 'nose', s: 'beak', c: '#e8a01a', c2: '#ffd34d' }]],
    ['golden-hour', 'Golden Hour Glow', '#ffb000', [grade('#ffb35c', 'soft-light', 0.55), { k: 'flare', c: '#ffcf7a' }, parts('leaves', '#e8641a', '#ffb000', '#b3261e', 0.5)]],
    ['harvest-field', 'Harvest Field', '#c4520a', [parts('leaves', '#e8641a', '#ffb000', '#b3261e', 0.8)], { scene: 'autumn' }],
  ]),
  ...H("New Year's Eve", [
    ['countdown-glasses', 'Countdown Glasses', GOLD, [{ k: 'glasses', s: 'year', c: GOLD, c2: B, text: year() }, parts('confetti', GOLD, W, B, 0.7)]],
    ['midnight-fireworks', 'Midnight Fireworks', B, [grade('#050914', 'multiply', 0.4), { k: 'fireworks', c: B, c2: GOLD, c3: G }, { k: 'text', text: `HAPPY ${year()}`, c: GOLD, s: 'bottom' }]],
    ['gold-confetti-burst', 'Gold Confetti Burst', GOLD, [parts('confetti', GOLD, '#fff3c4', '#c9a227', 2), { k: 'hat', s: 'top', c: '#111318', c2: GOLD, text: year() }]],
    ['party-tiara', 'Party Tiara', '#ff4fd8', [{ k: 'crown', s: 'tiara', c: GOLD, c2: '#ff4fd8' }, parts('sparkles', GOLD, '#ff4fd8', B, 0.8)]],
  ]),
  ...H('Summer', [
    ['sunset-shades', 'Sunset Shades', '#ff6f61', [{ k: 'glasses', s: 'shades', c: '#ff8a3a' }, grade('#ff6f61', 'soft-light', 0.45, '#ffcf7a'), { k: 'flare', c: '#ffcf7a' }]],
    ['beach-day', 'Beach Day', '#1f6fd8', [{ k: 'hat', s: 'straw', c: '#e8c48a', c2: '#1f6fd8' }], { scene: 'beach' }],
    ['tropical-crown', 'Tropical Flower Crown', '#ff4f8b', [{ k: 'crown', s: 'tropical', c: '#ff4f8b', c2: '#ff8a1f', c3: '#ffd34d' }, parts('petals', '#ff4f8b', '#ff8a1f', '#ffd34d', 0.4)]],
    ['heat-wave', 'Heat Wave', '#ff8a1f', [grade('#ff8a1f', 'soft-light', 0.5), { k: 'flare', c: '#ffcf7a' }, { k: 'freckles' }]],
  ]),
  ...H('Winter', [
    ['frost-bite', 'Frost Bite', I, [skin('frost', [{ k: 'frost' }]), { k: 'blush', c: '#ff8fa3' }, parts('snow', undefined, undefined, undefined, 0.8)]],
    ['ice-crystal-crown', 'Ice Crystal Crown', I, [{ k: 'crown', s: 'ice', c: I, c2: B }, parts('ice', W, I, B, 0.4)]],
    ['snow-globe', 'Snow Globe', '#cfe3ff', [parts('snow', undefined, undefined, undefined, 1.6), { k: 'frame', s: 'round', c: '#cfe3ff', c2: '#0a1630' }]],
    ['northern-lights', 'Northern Lights', G, [{ k: 'aurora' }, parts('stars', W, I, G, 0.4)], { scene: 'aurora' }],
  ]),
  ...H('Spring', [
    ['blossom-crown', 'Blossom Crown', '#ffb3cf', [{ k: 'crown', s: 'flower', c: '#ffb3cf', c2: '#ffffff', c3: '#ff7ab8' }, { k: 'blush' }]],
    ['cherry-blossom-drift', 'Cherry Blossom Drift', '#ffb3cf', [parts('petals', '#ffb3cf', '#ffd6e6', '#ff8fbf', 1.5), grade('#ffd6e6', 'soft-light', 0.3)]],
    ['butterfly-kisses', 'Butterfly Kisses', '#c9b6ff', [{ k: 'orbit', s: 'butterflies', c: '#c9b6ff', c2: '#a6e3ff' }, parts('butterflies', '#ffc2cf', '#a6e3ff', '#fff3a8', 0.6), { k: 'freckles', c: '#c98a5a' }]],
    ['spring-meadow', 'Spring Meadow', '#7ccf6b', [parts('petals', '#ffffff', '#ffd6e6', '#fff3a8', 0.6), { k: 'crown', s: 'flower', c: '#ffffff', c2: '#fff3a8', c3: '#ffb3cf' }], { scene: 'meadow' }],
  ]),
  ...H('Fall', [
    ['falling-leaves', 'Falling Leaves', '#e8641a', [parts('leaves', '#e8641a', '#ffb000', '#b3261e', 1.4), grade('#ffb35c', 'soft-light', 0.25)]],
    ['pumpkin-spice-glow', 'Pumpkin Spice Glow', '#c4520a', [grade('#c4520a', 'soft-light', 0.45), { k: 'freckles' }, { k: 'blush', c: '#ff8a5a' }]],
    ['autumn-crown', 'Autumn Crown', '#b3261e', [{ k: 'crown', s: 'leaf', c: '#b3261e', c2: '#e8641a', c3: '#ffb000' }, { k: 'frame', s: 'leaves', c: '#e8641a', c2: '#ffb000' }]],
    ['cozy-fall-forest', 'Cozy Fall Forest', '#e8641a', [parts('leaves', '#e8641a', '#ffb000', '#b3261e', 0.8), { k: 'hat', s: 'beanie', c: '#8a3a1a', c2: '#ffd9b0' }], { scene: 'autumn' }],
  ]),
];

// ─── Animals ─────────────────────────────────────────────────────────────────
const A = (group: string, list: [string, string, string, L[], Partial<FilterDef>?][]): FilterDef[] =>
  list.map(([id, name, accent, layers, extra]) => F(id, name, 'animals', accent, layers, { group, ...extra }));

const lion = (fur: string, mane: string, mane2: string, extra: L[] = [], glowC?: string): L[] => [
  { k: 'mane', c: mane, c2: mane2, c3: glowC }, skin('lion', [{ k: 'fur', c: fur, s: 'plain' }, { k: 'muzzle', c: '#f1e1c4' }, { k: 'nose', s: 'snout', c: '#5a3020' }], fur, mane2),
  { k: 'ears', s: 'lion', c: fur, c2: '#e8c48a' }, { k: 'whiskers' }, { k: 'teeth', s: 'sharp' }, ...extra,
];
const dragon = (scale: string, accent: string, eye: string, breath: L, extra: L[] = []): L[] => [
  { k: 'wings', s: 'dragon', c: scale, c2: accent }, skin('scales', [{ k: 'fur', s: 'scales', c: scale, c2: accent }], scale, accent), { k: 'horns', s: 'demon', c: scale, c2: accent },
  { k: 'eyes', s: 'slit', c: eye }, breath, ...extra,
];

const ANIMALS: FilterDef[] = [
  ...A('Wild', [
    ['wolf', 'Wolf', '#8a8f9c', wolfBase('#8a8f9c', '#6b6f7d', '#d9c5c0', '#e8e4dc', { k: 'eyes', s: 'slit', c: '#ffcf4a' })],
    ['fox', 'Fox', '#e8641a', [skin('fox', [{ k: 'fur', c: '#e8641a', s: 'plain' }, { k: 'muzzle', c: '#fff6ee' }, { k: 'nose', s: 'dog' }]), { k: 'ears', s: 'fox', c: '#e8641a', c2: '#fff1e6' }, { k: 'whiskers' }]],
    ['lion', 'Lion', '#c8841f', lion('#d6a04a', '#c8841f', '#6b3a0c')],
    ['tiger', 'Tiger', '#ff8a1f', cat('#ff8a1f', '#ffffff', 'tiger', 'stripes', '#111111', '#d97a7a', [{ k: 'teeth', s: 'sharp' }])],
    ['bear', 'Bear', '#6b4426', [skin('bear', [{ k: 'fur', c: '#6b4426', s: 'plain' }, { k: 'muzzle', c: '#a87a52' }, { k: 'nose', s: 'bear' }]), { k: 'ears', s: 'bear', c: '#5a3a22', c2: '#a87a52' }]],
    ['leopard', 'Leopard', '#e0a84a', cat('#e0a84a', '#ffffff', 'leopard', 'spots', '#2a1a0a', '#d98a8a')],
    ['cheetah', 'Cheetah', '#e8b85a', cat('#e8b85a', '#ffffff', 'cheetah', 'cheetah', '#1a1208', '#3a2a22')],
    ['deer', 'Deer', '#a8683a', [skin('deer', [{ k: 'fur', c: '#a8683a', s: 'plain' }, { k: 'nose', s: 'dog' }]), { k: 'antlers', n: 0.7, c: '#6a4a2a' }, { k: 'ears', s: 'deer', c: '#a8683a', c2: '#f2d2b6' }, { k: 'freckles', c: '#ffffff' }]],
    ['elephant', 'Elephant', '#8a919c', [skin('elephant', [{ k: 'fur', c: '#8a919c', s: 'skin', n: 0.8 }]), { k: 'ears', s: 'elephant', c: '#8a919c', c2: '#c9a7a7' }, { k: 'nose', s: 'trunk', c: '#7d848f' }], { hint: 'Open your mouth to raise the trunk' }],
    ['monkey', 'Monkey', '#6b4426', [skin('monkey', [{ k: 'fur', c: '#6b4426', s: 'plain' }, { k: 'muzzle', c: '#d9a77a' }]), { k: 'ears', s: 'monkey', c: '#5a3a22', c2: '#d9a77a' }, { k: 'nose', s: 'snout', c: '#b8825a' }]],
  ]),
  ...A('Fantasy', [
    ['dragon', 'Dragon', G, dragon('#1f6a44', G, '#ffcf4a', { k: 'breath', s: 'fire', c: '#ff8a1f', c2: '#ffe08a' }), { hint: OPEN }],
    ['phoenix', 'Phoenix', '#ff8a1f', [{ k: 'wings', s: 'phoenix', c: '#ff8a1f', c2: '#ffd34d' }, { k: 'crest', s: 'fire', c: '#ff8a1f', c2: '#ffd34d' }, { k: 'aura', c: '#ff8a1f', c2: GOLD }, { k: 'eyes', s: 'flame', c: '#ff8a1f' }, parts('embers', '#ff8a1f', GOLD, '#ff4f2d')]],
    ['ice-wolf', 'Ice Wolf', I, wolfBase('#cfe8ff', '#9fc8ef', '#ffffff', '#ffffff', { k: 'eyes', s: 'frost', c: I }, [{ k: 'frost' }, { k: 'breath', s: 'ice', c: I, c2: W }, parts('ice', W, I, B, 0.6)]), { hint: OPEN }],
    ['shadow-wolf', 'Shadow Wolf', '#4a5a8a', wolfBase('#141a2a', '#0b0f1a', '#2a3550', '#2a3550', { k: 'eyes', s: 'glow', c: B }, [{ k: 'smoke', c: '#02040a', c2: B }, vignette('#000000', 0.6)])],
    ['blue-flame-wolf', 'Blue Flame Wolf', B, wolfBase('#1a3a7a', '#0b1530', B, '#9fc8ef', { k: 'eyes', s: 'glow', c: I }, [{ k: 'flames', s: 'crown', c: B, c2: E, c3: W }])],
    ['mythical-panther', 'Mythical Panther', G, cat('#141a2a', '#3a2a4a', 'panther', 'plain', '#000000', '#1a1a1f', [{ k: 'eyes', s: 'slit', c: G }, { k: 'aura', c: G, c2: I, n: 0.9 }, parts('fireflies', G, I, G, 0.5)])],
    ['shadow-raven', 'Shadow Raven', B, [{ k: 'wings', s: 'raven', c: '#05070c', c2: B }, { k: 'crest', c: '#05070c', c2: B }, { k: 'nose', s: 'beak', c: '#05070c', c2: '#2a3550' }, { k: 'eyes', s: 'glow', c: B }, { k: 'orbit', s: 'ravens' }]],
    ['electric-eagle', 'Electric Eagle', I, [{ k: 'wings', s: 'electric', c: I, c2: B }, { k: 'crest', c: '#f2f7ff', c2: B }, { k: 'nose', s: 'beak', c: '#e8a01a', c2: '#ffd34d' }, { k: 'eyes', s: 'glow', c: I }, { k: 'lightning', c: I }]],
  ]),
  ...A('Cute', [
    ['cute-cat', 'Cat', '#e8a85a', cat('#e8a85a', '#ffc2cf', 'cat', 'plain', '#000000', '#ff8fa3', [{ k: 'blush' }])],
    ['cute-dog', 'Dog', '#a8683a', [skin('dog', [{ k: 'muzzle', c: '#f2e2cc' }, { k: 'nose', s: 'dog' }]), { k: 'ears', s: 'floppy', c: '#8a5a32', c2: '#a8683a' }, { k: 'teeth', s: 'tongue' }, { k: 'blush' }], { hint: 'Open your mouth to stick out the tongue' }],
    ['cute-bunny', 'Bunny', '#ffc2cf', [skin('bunny', [{ k: 'nose', s: 'bunny', c: '#ff8fa3' }]), { k: 'ears', s: 'bunny', c: '#ffffff', c2: '#ffc2cf' }, { k: 'whiskers' }, { k: 'teeth', s: 'buck' }, { k: 'blush' }]],
    ['panda', 'Panda', '#ffffff', [skin('panda', [{ k: 'fur', c: '#ffffff', c2: '#111111', s: 'panda', n: 0.8 }, { k: 'nose', s: 'bear' }]), { k: 'ears', s: 'panda', c: '#111111', c2: '#333333' }, { k: 'blush' }]],
    ['koala', 'Koala', '#9aa3ad', [skin('koala', [{ k: 'fur', c: '#9aa3ad', s: 'plain' }]), { k: 'ears', s: 'koala', c: '#9aa3ad', c2: '#f2e6ea' }, { k: 'nose', s: 'bear', c: '#2a2a33', n: 1.3 }]],
    ['red-panda', 'Red Panda', '#c4520a', [skin('redpanda', [{ k: 'fur', c: '#c4520a', s: 'redpanda' }, { k: 'nose', s: 'dog' }]), { k: 'ears', s: 'redpanda', c: '#c4520a', c2: '#ffffff' }, { k: 'whiskers' }]],
    ['raccoon', 'Raccoon', '#8a8f9c', [skin('raccoon', [{ k: 'fur', c: '#8a8f9c', c2: '#1a1a1f', s: 'mask' }, { k: 'nose', s: 'dog' }]), { k: 'ears', s: 'raccoon', c: '#6b6f7d', c2: '#e8e4dc' }, { k: 'whiskers' }]],
    ['baby-fox', 'Baby Fox', '#ff9a4a', [skin('fox', [{ k: 'fur', c: '#ff9a4a', s: 'plain', n: 0.8 }, { k: 'muzzle', c: '#fff6ee' }, { k: 'nose', s: 'cat', c: '#2a1a1a' }], '#ff9a4a'), { k: 'ears', s: 'fox', c: '#ff9a4a', c2: '#fff1e6', n: 1.2 }, { k: 'blush' }, parts('sparkles', '#ffd34d', '#ffffff', '#ff9a4a', 0.4)]],
  ]),
  ...A('Exclusive Legend', [
    ['electric-blue-wolf', 'Electric Blue Wolf', B, wolfBase('#0f2a66', '#0b1530', B, '#5a8ad8', { k: 'eyes', s: 'glow', c: I }, [{ k: 'aura', c: B, c2: I }, { k: 'lightning', c: I }, parts('sparkles', B, I, W, 0.6)]), { exclusive: true }],
    ['neon-shadow-panther', 'Neon Shadow Panther', G, cat('#0b0f1a', '#1f2a44', 'panther', 'plain', '#000000', '#0b0f1a', [{ k: 'eyes', s: 'glow', c: G }, { k: 'whiskers', c: G, c2: G }, { k: 'smoke', c: '#02040a', c2: G }, { k: 'aura', c: G, c2: B }]), { exclusive: true }],
    ['midnight-dragon', 'Midnight Dragon', E, dragon('#0b1530', B, I, { k: 'breath', s: 'fire', c: B, c2: W }, [parts('embers', B, I, W, 0.7)]), { exclusive: true, also: ['exclusive'], scene: 'lair', hint: OPEN }],
    ['blue-flame-phoenix', 'Blue Flame Phoenix', B, [{ k: 'wings', s: 'electric', c: I, c2: B }, { k: 'crest', s: 'fire', c: B, c2: W }, { k: 'flames', s: 'crown', c: B, c2: E, c3: W }, { k: 'eyes', s: 'flame', c: B }, parts('embers', B, I, W)], { exclusive: true }],
    ['shadow-reaper-wolf', 'Shadow Reaper Wolf', G, [...wolfBase('#0b0f1a', '#05070c', '#1f2a44', '#1f2a44', { k: 'eyes', s: 'void', c: G }), { k: 'mask', s: 'hood', c: G, c2: '#05070c' }, { k: 'smoke', c: '#000000', c2: G }], { exclusive: true }],
    ['legendary-lion', 'Legendary Lion', GOLD, lion('#e0b060', '#ffcf5a', '#a8740c', [{ k: 'crown', s: 'king', c: GOLD, c2: B, c3: G }, parts('sparkles', GOLD, W, B, 0.6)], GOLD), { exclusive: true }],
    ['cybernetic-tiger', 'Cybernetic Tiger', '#ff8a1f', cat('#ff8a1f', '#ffffff', 'tiger', 'stripes', '#0b1530', '#d97a7a', [{ k: 'fur', s: 'cyber', c: '#ff8a1f', c2: B, n: 0.3 }, { k: 'eyes', s: 'cyber', c: B }, { k: 'scanlines', c: B, c2: '#ff8a1f' }]), { exclusive: true }],
    ['ice-dragon', 'Ice Dragon', I, dragon('#5a8ad8', I, W, { k: 'breath', s: 'ice', c: I, c2: W }, [{ k: 'frost' }, parts('ice', W, I, B, 0.7)]), { exclusive: true, scene: 'ice-kingdom', hint: OPEN }],
  ]),
];

// ─── Exclusive ───────────────────────────────────────────────────────────────
const EXCLUSIVE: FilterDef[] = [
  F('legendary-blue-flame-wolf', 'Legendary Blue Flame Wolf', 'exclusive', B, [...wolfBase('#0f2a66', '#0b1530', B, '#5a8ad8', { k: 'eyes', s: 'flame', c: B }), { k: 'flames', s: 'hair', c: B, c2: E, c3: W }, { k: 'aura', c: B, c2: G }, parts('embers', B, G, W)], { exclusive: true, scene: 'lair' }),
  F('shadow-reaper-transformation', 'Shadow Reaper Transformation', 'exclusive', G, [grade('#05070f', 'multiply', 0.5), skin('skull', [{ k: 'mask', s: 'skull', c: B }], B), { k: 'mask', s: 'hood', c: B, c2: '#02040a' }, { k: 'scythe', c: B }, { k: 'wings', s: 'raven', c: '#02040a', c2: G }, { k: 'smoke', c: '#000000', c2: G }, parts('ash', '#1a1f2b')], { exclusive: true, scene: 'storm' }),
  F('electric-phoenix', 'Electric Phoenix', 'exclusive', I, [{ k: 'wings', s: 'electric', c: W, c2: I }, { k: 'crest', s: 'fire', c: I, c2: W }, { k: 'lightning', c: I }, { k: 'eyes', s: 'glow', c: W }, { k: 'aura', c: I, c2: W, n: 1.2 }, parts('sparkles', I, W, B)], { exclusive: true, scene: 'night-sky' }),
  F('neon-panther', 'Neon Panther', 'exclusive', G, [...cat('#05070c', '#141a2a', 'panther', 'plain', '#000000', '#05070c', [{ k: 'eyes', s: 'glow', c: G }, { k: 'whiskers', c: G, c2: G }]), { k: 'aura', c: G, c2: B, n: 1.1 }, skin('neon', [{ k: 'paint', s: 'tribal', c: G, c2: B }], G, B), { k: 'scanlines', c: G, c2: B }], { exclusive: true, scene: 'city' }),
  F('blue-flame-king', 'Blue Flame King', 'exclusive', B, [{ k: 'crown', s: 'king', c: '#9fd8ff', c2: B, c3: W }, { k: 'flames', s: 'crown', c: B, c2: E, c3: W, n: 1.3 }, { k: 'eyes', s: 'glow', c: B }, { k: 'aura', c: B, c2: I }, parts('embers', B, I, W)], { exclusive: true, scene: 'throne' }),
  F('shadow-queen', 'Shadow Queen', 'exclusive', '#a66bff', [{ k: 'crown', s: 'queen', c: '#3a2a6a', c2: '#a66bff', c3: B }, { k: 'mask', s: 'domino', c: '#a66bff', c2: '#05070c' }, { k: 'wings', s: 'bat', c: '#0b0618', c2: '#a66bff' }, { k: 'smoke', c: '#05020f', c2: '#a66bff' }, parts('sparkles', '#a66bff', B, W, 0.6)], { exclusive: true, scene: 'throne' }),
];

export const FILTERS: FilterDef[] = [...SHADOW, ...HALLOWEEN, ...CHRISTMAS, ...BIRTHDAY, ...HOLIDAYS, ...ANIMALS, ...EXCLUSIVE];

export const FEATURED_IDS = [
  'electric-blue-flames', 'legendary-blue-flame-wolf', 'shadow-reaper-transformation', 'midnight-dragon', 'blue-flame-king', 'glowing-blue-eyes',
  'birthday-cake', 'grim-reaper', 'reindeer-antlers', 'cute-dog', 'heart-eyes-glow', 'neon-panther', 'blue-flame-hair', 'tiger',
];

export const FILTER_BY_ID = new Map(FILTERS.map(f => [f.id, f]));

export function filtersFor(cat: CategoryId, favorites: string[], recents: string[]): FilterDef[] {
  const pick = (ids: string[]) => ids.map(id => FILTER_BY_ID.get(id)).filter((f): f is FilterDef => !!f);
  if (cat === 'featured') return pick(FEATURED_IDS);
  if (cat === 'favorites') return pick(favorites);
  if (cat === 'recent') return pick(recents);
  return FILTERS.filter(f => f.cat === cat || f.also?.includes(cat));
}

export function searchFilters(query: string): FilterDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  const label = (c: string) => CATEGORIES.find(x => x.id === c)?.label.toLowerCase() ?? c;
  return FILTERS.filter(f => {
    const hay = `${f.name} ${f.group ?? ''} ${label(f.cat)} ${f.exclusive ? 'exclusive legend' : ''}`.toLowerCase();
    return words.every(w => hay.includes(w));
  });
}
