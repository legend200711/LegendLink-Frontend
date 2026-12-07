/**
 * Flame Points economy: every number that decides how points are earned and spent, and how
 * Legendary Companions grow.
 *
 * These are DEFAULTS. The live values come from the Firestore document `flameConfig/economy`
 * (set by the app owner in the Firebase console; clients can only read it), merged over these.
 * The security rules hold the same defaults (firestore.rules → "Flame Rewards") and read the
 * same document, so a change in the console applies to both the app and the server checks.
 *
 * Only the earning values (video 10 / gallery photo 5 / filtered camera photo 20) were approved.
 * Prices, caps, food and care effects, cooldowns and evolution requirements are PROVISIONAL
 * placeholders until the owner sets them in `flameConfig/economy`; see docs/FLAME_REWARDS.md.
 */

export type EarnCategory = 'video' | 'photo' | 'camera_filter';
export type ItemType = 'frame' | 'companion' | 'food';
export type CareKind = 'water' | 'play' | 'pet';
export type EvoStageKey = 's2' | 's3' | 's4';

export interface FoodEffect { xp: number; happiness: number; fullness: number }
export interface CareEffect { xp: number; happiness: number; hydration: number; cooldownMin: number }

/** What a companion needs before it can evolve into a stage. Every field must be reached. */
export interface EvoReq {
  /** All experience together (food + water + play and petting). */
  totalXp: number;
  feedXp: number;
  waterXp: number;
  /** Experience from playing and petting. */
  careXp: number;
  /** Different days (UTC) with at least one care action. Missed days never reset it. */
  careDays: number;
}
export const EVO_FIELDS: (keyof EvoReq)[] = ['totalXp', 'feedXp', 'waterXp', 'careXp', 'careDays'];

export interface Meters { fullness: number; hydration: number; happiness: number }

export interface Economy {
  /** Points per qualifying media message, by category. */
  earn: Record<EarnCategory, number>;
  /** Anti-abuse caps per user per day (the user's Flame Streak time zone). */
  limits: { dailyAwards: number; dailyPoints: number };
  /** Price in Flame Points, keyed `type_id` (e.g. `frame_blue_flame`). 0 or missing = not for sale. */
  prices: Record<string, number>;
  /** Total Flame Points a user must have earned before an item can be bought, keyed `type_id`. */
  unlockEarned: Record<string, number>;
  /** How many companions one member can own. */
  maxCompanions: number;
  /** What each food does for a companion. */
  food: Record<string, FoodEffect>;
  /** Free care actions: what each gives, and how long until it can be done again. */
  care: Record<CareKind, CareEffect>;
  /** Evolution requirements: `all` applies to every companion; a companion id overrides it per field. */
  evolution: Record<string, Partial<Record<EvoStageKey, Partial<EvoReq>>>>;
  /** Evolution stage at which each accessory can be given. */
  accessoryStage: Record<string, number>;
  /** Care meters (0–100): values for a new companion, slow drift per hour, and the floor they never drop below. */
  meters: { start: Meters; decayPerHour: Meters; floor: Meters };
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
  maxCompanions: 1,
  food: {
    ember_berries: { xp: 15, happiness: 8, fullness: 20 },
    frost_fish: { xp: 35, happiness: 12, fullness: 30 },
    storm_steak: { xp: 65, happiness: 18, fullness: 45 },
    starlight_cake: { xp: 120, happiness: 30, fullness: 25 },
  },
  care: {
    water: { xp: 10, happiness: 3, hydration: 35, cooldownMin: 60 },
    play: { xp: 6, happiness: 12, hydration: 0, cooldownMin: 30 },
    pet: { xp: 2, happiness: 6, hydration: 0, cooldownMin: 10 },
  },
  evolution: {
    all: {
      s2: { totalXp: 150, feedXp: 50, waterXp: 40, careXp: 0, careDays: 2 },
      s3: { totalXp: 600, feedXp: 200, waterXp: 150, careXp: 40, careDays: 5 },
      s4: { totalXp: 1500, feedXp: 500, waterXp: 400, careXp: 100, careDays: 10 },
    },
  },
  accessoryStage: { rune_collar: 1, storm_scarf: 2, star_pendant: 3, legend_crown: 4 },
  meters: {
    start: { fullness: 50, hydration: 50, happiness: 80 },
    decayPerHour: { fullness: 2, hydration: 3, happiness: 0.5 },
    floor: { fullness: 20, hydration: 20, happiness: 40 },
  },
};

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function numMap<T extends object>(base: T, over: unknown): T {
  const out = { ...base } as Record<string, number>;
  if (isObj(over)) for (const [k, v] of Object.entries(over)) if (isNum(v)) out[k] = v;
  return out as T;
}

function mergeMapOf<T extends object>(base: Record<string, T>, over: unknown): Record<string, T> {
  const out: Record<string, T> = { ...base };
  if (isObj(over)) for (const [k, v] of Object.entries(over)) if (isObj(v)) out[k] = numMap((base[k] ?? {}) as T, v);
  return out;
}

/** Merges the owner's `flameConfig/economy` document over the defaults, ignoring malformed values. */
export function mergeEconomy(raw: unknown): Economy {
  const d = DEFAULT_ECONOMY;
  if (!isObj(raw)) return d;
  const limits = isObj(raw.limits) ? raw.limits : {};
  const evolution: Economy['evolution'] = { ...d.evolution };
  if (isObj(raw.evolution)) {
    for (const [who, stages] of Object.entries(raw.evolution)) {
      if (!isObj(stages)) continue;
      const merged = { ...(evolution[who] ?? {}) };
      for (const s of ['s2', 's3', 's4'] as EvoStageKey[]) if (isObj(stages[s])) merged[s] = numMap(merged[s] ?? {}, stages[s]);
      evolution[who] = merged;
    }
  }
  const meters = isObj(raw.meters) ? raw.meters : {};
  return {
    earn: numMap(d.earn, raw.earn),
    limits: {
      dailyAwards: isNum(limits.dailyAwards) ? limits.dailyAwards : d.limits.dailyAwards,
      dailyPoints: isNum(limits.dailyPoints) ? limits.dailyPoints : d.limits.dailyPoints,
    },
    prices: numMap(d.prices, raw.prices),
    unlockEarned: numMap(d.unlockEarned, raw.unlockEarned),
    maxCompanions: isNum(raw.maxCompanions) && raw.maxCompanions >= 1 ? Math.floor(raw.maxCompanions) : d.maxCompanions,
    food: mergeMapOf(d.food, raw.food),
    care: mergeMapOf(d.care, raw.care) as Economy['care'],
    evolution,
    accessoryStage: numMap(d.accessoryStage, raw.accessoryStage),
    meters: {
      start: numMap(d.meters.start, meters.start),
      decayPerHour: numMap(d.meters.decayPerHour, meters.decayPerHour),
      floor: numMap(d.meters.floor, meters.floor),
    },
  };
}

export const priceOf = (eco: Economy, type: ItemType, id: string): number => eco.prices[`${type}_${id}`] ?? 0;
export const unlockEarnedOf = (eco: Economy, type: ItemType, id: string): number => eco.unlockEarned[`${type}_${id}`] ?? 0;

/** The full requirement to evolve `companionId` into `stage` (2–4). */
export function evoReq(eco: Economy, companionId: string, stage: number): EvoReq {
  const key = `s${stage}` as EvoStageKey;
  const own = eco.evolution[companionId]?.[key] ?? {};
  const all = eco.evolution.all?.[key] ?? {};
  const def = DEFAULT_ECONOMY.evolution.all[key] ?? {};
  const out = {} as EvoReq;
  for (const f of EVO_FIELDS) out[f] = own[f] ?? all[f] ?? def[f] ?? 0;
  return out;
}
