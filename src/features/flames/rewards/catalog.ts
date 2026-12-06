/**
 * What can be unlocked: profile frames, Legendary Companions, foods and companion progression.
 * Display data only — prices, requirements and food effects live in economy.ts / flameConfig.
 *
 * To add an item later: add an entry here (id: lowercase letters, digits, underscores),
 * give it a price in `flameConfig/economy.prices` (`frame_<id>`, `companion_<id>`, `food_<id>`)
 * and, for a food, its effect in `flameConfig/economy.food.<id>`. No other change is needed.
 */

export interface FrameDef {
  id: string;
  name: string;
  description: string;
  /** Visual style used by <FramedAvatar>. */
  style: 'blue_flame' | 'electric_blue' | 'shadow_wolf' | 'midnight_dragon' | 'neon_phoenix' | 'legendary_crown' | 'eternal_blaze' | 'nexus_storm';
  animated: boolean;
  exclusive?: boolean;
}

export const FRAMES: FrameDef[] = [
  { id: 'blue_flame', name: 'Blue Flame Frame', description: 'A ring of soft blue fire around your photo.', style: 'blue_flame', animated: false },
  { id: 'electric_blue', name: 'Electric Blue Frame', description: 'A crackling electric-blue circuit ring.', style: 'electric_blue', animated: false },
  { id: 'shadow_wolf', name: 'Shadow Wolf Frame', description: 'Twin wolf ears and claw marks in midnight steel.', style: 'shadow_wolf', animated: false },
  { id: 'midnight_dragon', name: 'Midnight Dragon Frame', description: 'Dragon horns and scales wrapped around your photo.', style: 'midnight_dragon', animated: false },
  { id: 'neon_phoenix', name: 'Neon Phoenix Frame', description: 'Neon wings rising from blue embers.', style: 'neon_phoenix', animated: false },
  { id: 'legendary_crown', name: 'Legendary Crown Frame', description: 'A glowing crown for true legends.', style: 'legendary_crown', animated: true },
  { id: 'eternal_blaze', name: 'Eternal Blaze', description: 'Exclusive animated frame: a living ring of blue fire.', style: 'eternal_blaze', animated: true, exclusive: true },
  { id: 'nexus_storm', name: 'Nexus Storm', description: 'Exclusive animated frame: orbiting lightning and neon sparks.', style: 'nexus_storm', animated: true, exclusive: true },
];

export type Species = 'wolf' | 'dragon' | 'phoenix' | 'panther' | 'fox' | 'raven' | 'tiger' | 'cat' | 'bear' | 'hound';

export interface CompanionDef {
  id: string;
  species: Species;
  /** The companion's own name. */
  name: string;
  /** Kind of creature, e.g. "Blue Flame Wolf". */
  title: string;
  personality: string;
  traits: string[];
  favoriteFood: string;
}

export const COMPANIONS: CompanionDef[] = [
  { id: 'blue_flame_wolf', species: 'wolf', name: 'Kael', title: 'Blue Flame Wolf', personality: 'Loyal and brave. Kael runs ahead of the pack and never leaves a friend behind.', traits: ['Loyal', 'Brave', 'Protective'], favoriteFood: 'storm_steak' },
  { id: 'midnight_dragon', species: 'dragon', name: 'Nyxar', title: 'Midnight Dragon', personality: 'Ancient and wise, with a soft spot for whoever keeps the fire burning.', traits: ['Wise', 'Proud', 'Fierce'], favoriteFood: 'starlight_cake' },
  { id: 'electric_phoenix', species: 'phoenix', name: 'Volta', title: 'Electric Phoenix', personality: 'Bright, restless and optimistic. Volta rises again after every setback.', traits: ['Optimistic', 'Energetic', 'Resilient'], favoriteFood: 'ember_berries' },
  { id: 'shadow_panther', species: 'panther', name: 'Onyx', title: 'Shadow Panther', personality: 'Quiet and observant. Onyx moves unseen and notices everything.', traits: ['Calm', 'Stealthy', 'Focused'], favoriteFood: 'frost_fish' },
  { id: 'frost_fox', species: 'fox', name: 'Rime', title: 'Frost Fox', personality: 'Clever and playful. Rime loves puzzles and mischief in equal measure.', traits: ['Clever', 'Playful', 'Curious'], favoriteFood: 'frost_fish' },
  { id: 'legendary_raven', species: 'raven', name: 'Corvin', title: 'Legendary Raven', personality: 'A keeper of secrets who brings messages from far away.', traits: ['Mysterious', 'Witty', 'Watchful'], favoriteFood: 'ember_berries' },
  { id: 'neon_tiger', species: 'tiger', name: 'Zuri', title: 'Neon Tiger', personality: 'Bold and loud, with neon stripes that glow brighter when happy.', traits: ['Bold', 'Confident', 'Fun'], favoriteFood: 'storm_steak' },
  { id: 'mystic_cat', species: 'cat', name: 'Luma', title: 'Mystic Cat', personality: 'Dreamy and a little magical. Luma sees things others miss.', traits: ['Dreamy', 'Gentle', 'Intuitive'], favoriteFood: 'starlight_cake' },
  { id: 'ice_bear', species: 'bear', name: 'Borealis', title: 'Ice Bear', personality: 'Big-hearted and steady. Borealis gives the warmest hugs in the coldest places.', traits: ['Kind', 'Strong', 'Patient'], favoriteFood: 'frost_fish' },
  { id: 'shadow_reaper_hound', species: 'hound', name: 'Grimm', title: 'Shadow Reaper Hound', personality: 'Looks fearsome, acts like a puppy around friends.', traits: ['Fearless', 'Devoted', 'Goofy'], favoriteFood: 'storm_steak' },
];

export interface FoodDef { id: string; name: string; description: string; emoji: string }

export const FOODS: FoodDef[] = [
  { id: 'ember_berries', name: 'Ember Berries', description: 'A handful of glowing blue berries. A light snack.', emoji: '🫐' },
  { id: 'frost_fish', name: 'Frost Fish', description: 'Fresh from the frozen rivers of the Nexus.', emoji: '🐟' },
  { id: 'storm_steak', name: 'Storm Steak', description: 'Charged with lightning. A hearty meal.', emoji: '🥩' },
  { id: 'starlight_cake', name: 'Starlight Cake', description: 'A rare treat that sparkles. Big happiness boost.', emoji: '🍰' },
];

export interface AppearanceDef { id: string; name: string; description: string }

/** Unlock levels are configurable (economy.appearanceLevel). */
export const APPEARANCES: AppearanceDef[] = [
  { id: 'classic', name: 'Classic', description: 'Electric blue.' },
  { id: 'ember', name: 'Ember', description: 'Neon-green flame tips.' },
  { id: 'frost', name: 'Frost', description: 'Ice white and cyan.' },
  { id: 'shadow', name: 'Shadow', description: 'Midnight body, glowing eyes.' },
  { id: 'legendary', name: 'Legendary', description: 'Prismatic blue-green aura.' },
];

export type UnlockKind = 'animation' | 'accessory' | 'effect';

export interface ProgressUnlock { id: string; kind: UnlockKind; name: string; level: number }

/** Automatically unlocked by level (cosmetic). Adjust levels here; add new ones freely. */
export const PROGRESSION: ProgressUnlock[] = [
  { id: 'breathe', kind: 'animation', name: 'Idle breathing', level: 1 },
  { id: 'bounce', kind: 'animation', name: 'Happy bounce', level: 2 },
  { id: 'collar', kind: 'accessory', name: 'Rune collar', level: 3 },
  { id: 'embers', kind: 'effect', name: 'Blue embers', level: 4 },
  { id: 'pulse', kind: 'animation', name: 'Glow pulse', level: 4 },
  { id: 'pendant', kind: 'accessory', name: 'Star pendant', level: 6 },
  { id: 'sparks', kind: 'effect', name: 'Lightning sparks', level: 7 },
  { id: 'orbit', kind: 'animation', name: 'Aura orbit', level: 7 },
  { id: 'crown', kind: 'accessory', name: 'Legend crown', level: 10 },
  { id: 'halo', kind: 'effect', name: 'Neon halo', level: 10 },
  { id: 'aura', kind: 'effect', name: 'Eternal aura', level: 13 },
];

export interface AchievementDef { id: string; name: string; description: string }

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_meal', name: 'First Meal', description: 'Fed your companion for the first time.' },
  { id: 'well_fed', name: 'Well Fed', description: 'Fed your companion 25 times.' },
  { id: 'devoted', name: 'Devoted Keeper', description: 'Fed your companion 100 times.' },
  { id: 'level_5', name: 'Rising Bond', description: 'Reached level 5.' },
  { id: 'level_10', name: 'Legendary Bond', description: 'Reached level 10.' },
  { id: 'legendary_look', name: 'True Form', description: 'Unlocked the Legendary appearance.' },
];

export const FRAME_BY_ID = new Map(FRAMES.map(f => [f.id, f]));
export const COMPANION_BY_ID = new Map(COMPANIONS.map(c => [c.id, c]));
export const FOOD_BY_ID = new Map(FOODS.map(f => [f.id, f]));
