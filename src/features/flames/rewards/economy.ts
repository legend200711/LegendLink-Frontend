/**
 * Flame Points economy: every number that decides how points are earned and spent.
 *
 * These are DEFAULTS. The live values come from the Firestore document `flameConfig/economy`
 * (set by the app owner in the Firebase console; clients can only read it), merged over these.
 * The security rules hold the same defaults (firestore.rules → "Flame Rewards") and read the
 * same document, so a change in the console applies to both the app and the server checks.
 *
 * Only the earning values (video 10 / gallery photo 5 / filtered camera photo 20) were approved.
 * Prices, caps, food effects and progression thresholds are PROVISIONAL placeholders until the
 * owner sets them in `flameConfig/economy`; see docs/FLAME_REWARDS.md.
 */

export type EarnCategory = 'video' | 'photo' | 'camera_filter';
export type ItemType = 'frame' | 'companion' | 'food';

export interface FoodEffect { xp: number; happiness: number }

export interface Economy {
  /** Points per qualifying media message, by category. */
  earn: Record<EarnCategory, number>;
  /** Anti-abuse caps per user per day (the user's Flame Streak time zone). */
  limits: { dailyAwards: number; dailyPoints: number };
  /** Price in Flame Points, keyed `type_id` (e.g. `frame_blue_flame`). 0 or missing = not for sale. */
  prices: Record<string, number>;
  /** Total Flame Points a user must have earned before an item can be bought, keyed `type_id`. */
  unlockEarned: Record<string, number>;
  /** What each food does for a companion. */
  food: Record<string, FoodEffect>;
  /** XP needed to reach level n+1 (index 0 = level 1 = 0 XP). Levels past the table add `xpPerExtraLevel`. */
  levelXp: number[];
  xpPerExtraLevel: number;
  /** Level at which each companion appearance unlocks. */
  appearanceLevel: Record<string, number>;
}

export const DEFAULT_ECONOMY: Economy = {
  earn: { video: 10, photo: 5, camera_filter: 20 },
  limits: { dailyAwards: 25, dailyPoints: 250 },
  prices: {
    frame_blue_flame: 150,
    frame_electric_blue: 150,
    frame_shadow_wolf: 300,
    frame_midnight_dragon: 400,
    frame_neon_phoenix: 400,
    frame_legendary_crown: 750,
    frame_eternal_blaze: 600,
    frame_nexus_storm: 900,
    companion_blue_flame_wolf: 400,
    companion_frost_fox: 400,
    companion_mystic_cat: 400,
    companion_legendary_raven: 450,
    companion_shadow_panther: 500,
    companion_ice_bear: 500,
    companion_neon_tiger: 550,
    companion_electric_phoenix: 650,
    companion_midnight_dragon: 700,
    companion_shadow_reaper_hound: 750,
    food_ember_berries: 10,
    food_frost_fish: 20,
    food_storm_steak: 35,
    food_starlight_cake: 60,
  },
  unlockEarned: {
    frame_eternal_blaze: 1000,
    frame_nexus_storm: 2500,
  },
  food: {
    ember_berries: { xp: 15, happiness: 8 },
    frost_fish: { xp: 35, happiness: 12 },
    storm_steak: { xp: 65, happiness: 18 },
    starlight_cake: { xp: 120, happiness: 30 },
  },
  levelXp: [0, 50, 120, 220, 350, 520, 740, 1000, 1320, 1700, 2150, 2700, 3350, 4100, 5000],
  xpPerExtraLevel: 1000,
  appearanceLevel: { classic: 1, ember: 3, frost: 5, shadow: 8, legendary: 12 },
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function numMap(base: Record<string, number>, over: unknown): Record<string, number> {
  const out = { ...base };
  if (isObj(over)) for (const [k, v] of Object.entries(over)) if (isNum(v)) out[k] = v;
  return out;
}

/** Merges the owner's `flameConfig/economy` document over the defaults, ignoring malformed values. */
export function mergeEconomy(raw: unknown): Economy {
  const d = DEFAULT_ECONOMY;
  if (!isObj(raw)) return d;
  const food: Record<string, FoodEffect> = { ...d.food };
  if (isObj(raw.food)) {
    for (const [k, v] of Object.entries(raw.food)) {
      if (isObj(v) && isNum(v.xp) && isNum(v.happiness)) food[k] = { xp: v.xp, happiness: v.happiness };
    }
  }
  const limits = isObj(raw.limits) ? raw.limits : {};
  const levelXp = Array.isArray(raw.levelXp) && raw.levelXp.length > 1 && raw.levelXp.every(isNum) ? (raw.levelXp as number[]) : d.levelXp;
  return {
    earn: numMap(d.earn, raw.earn) as Economy['earn'],
    limits: {
      dailyAwards: isNum(limits.dailyAwards) ? limits.dailyAwards : d.limits.dailyAwards,
      dailyPoints: isNum(limits.dailyPoints) ? limits.dailyPoints : d.limits.dailyPoints,
    },
    prices: numMap(d.prices, raw.prices),
    unlockEarned: numMap(d.unlockEarned, raw.unlockEarned),
    food,
    levelXp,
    xpPerExtraLevel: isNum(raw.xpPerExtraLevel) && raw.xpPerExtraLevel > 0 ? raw.xpPerExtraLevel : d.xpPerExtraLevel,
    appearanceLevel: numMap(d.appearanceLevel, raw.appearanceLevel),
  };
}

export const priceOf = (eco: Economy, type: ItemType, id: string): number => eco.prices[`${type}_${id}`] ?? 0;
export const unlockEarnedOf = (eco: Economy, type: ItemType, id: string): number => eco.unlockEarned[`${type}_${id}`] ?? 0;
