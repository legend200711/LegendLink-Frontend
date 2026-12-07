/**
 * What can be unlocked: profile frames, Legendary Companions (with their evolution stages), foods,
 * accessories and animations. Display data only — prices, requirements, food and care effects
 * live in economy.ts / flameConfig.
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

/** One evolution stage of a companion: its own name, look and power. */
export interface StageDef { name: string; description: string; ability: string }

export interface CompanionDef {
  id: string;
  species: Species;
  /**
   * Default name: shown for companions adopted before members could name them, and as the
   * naming suggestion when there is no `exampleName`. Members choose their own name on adoption.
   */
  name: string;
  /** Example name suggested on the naming screen (never required). */
  exampleName?: string;
  /** Kind of creature, e.g. "Blue Flame Wolf". */
  title: string;
  personality: string;
  traits: string[];
  favoriteFood: string;
  /** Stage 1 (baby) to stage 4 (final legendary form). Artwork: CompanionArt.tsx. */
  stages: [StageDef, StageDef, StageDef, StageDef];
}

/** Evolution stages, shared by every companion. Each stage has its own artwork and colours. */
export const STAGE_COUNT = 4;
export const STAGE_THEMES = [
  { stage: 1, key: 'baby', label: 'Baby form' },
  { stage: 2, key: 'shadow', label: 'Shadow form' },
  { stage: 3, key: 'electric', label: 'Electric form' },
  { stage: 4, key: 'legendary', label: 'Legendary form' },
] as const;

const S = (name: string, description: string, ability: string): StageDef => ({ name, description, ability });

export const COMPANIONS: CompanionDef[] = [
  {
    id: 'blue_flame_wolf', exampleName: 'Shadow', species: 'wolf', name: 'Kael', title: 'Blue Flame Wolf', favoriteFood: 'storm_steak',
    personality: 'Loyal and brave. Kael runs ahead of the pack and never leaves a friend behind.', traits: ['Loyal', 'Brave', 'Protective'],
    stages: [
      S('Baby Wolf', 'A fluffy pup with oversized paws and a tiny blue spark on its forehead.', 'Puppy sparks when happy'),
      S('Shadow Wolf', 'Sleek and fast, wrapped in midnight fur and drifting shadow.', 'Shadow step'),
      S('Electric Wolf', 'Lightning crackles through its mane and spiked ears.', 'Thunder howl'),
      S('Legendary Flame Wolf', 'A towering wolf crowned in blue fire, armoured in starlight.', 'Blue Flame Howl'),
    ],
  },
  {
    id: 'midnight_dragon', exampleName: 'Reaper', species: 'dragon', name: 'Nyxar', title: 'Midnight Dragon', favoriteFood: 'starlight_cake',
    personality: 'Ancient and wise, with a soft spot for whoever keeps the fire burning.', traits: ['Wise', 'Proud', 'Fierce'],
    stages: [
      S('Dragon Hatchling', 'Fresh from its egg, with nub horns and a curious smile.', 'Tiny smoke puffs'),
      S('Shadow Drake', 'Dark scales and swept-back horns that drink in the light.', 'Night veil'),
      S('Storm Dragon', 'Charged horns and lightning running along its crest.', 'Storm breath'),
      S('Legendary Midnight Dragon', 'Vast wings of night sky and a crown of horns blazing blue.', 'Midnight Eclipse'),
    ],
  },
  {
    id: 'electric_phoenix', exampleName: 'Blaze', species: 'phoenix', name: 'Volta', title: 'Electric Phoenix', favoriteFood: 'ember_berries',
    personality: 'Bright, restless and optimistic. Volta rises again after every setback.', traits: ['Optimistic', 'Energetic', 'Resilient'],
    stages: [
      S('Phoenix Chick', 'A round little chick with a single flickering crest feather.', 'Warm glow'),
      S('Shadow Firebird', 'Smoky plumage with a shadow-tipped crest.', 'Ember drift'),
      S('Thunder Phoenix', 'Feathers of living lightning and a crackling crest.', 'Static wings'),
      S('Legendary Electric Phoenix', 'Immense wings of blue flame and an endless storm crown.', 'Rebirth Surge'),
    ],
  },
  {
    id: 'shadow_panther', exampleName: 'Storm', species: 'panther', name: 'Onyx', title: 'Shadow Panther', favoriteFood: 'frost_fish',
    personality: 'Quiet and observant. Onyx moves unseen and notices everything.', traits: ['Calm', 'Stealthy', 'Focused'],
    stages: [
      S('Panther Cub', 'A soft black cub with bright curious eyes.', 'Silent pounce'),
      S('Shadow Panther', 'Smoke trails from its paws as it moves.', 'Fade into shadow'),
      S('Volt Panther', 'Electric rosettes glow across its coat.', 'Lightning dash'),
      S('Legendary Eclipse Panther', 'Armoured in night, with an eclipse burning on its brow.', 'Eclipse Strike'),
    ],
  },
  {
    id: 'frost_fox', species: 'fox', name: 'Rime', title: 'Frost Fox', favoriteFood: 'frost_fish',
    personality: 'Clever and playful. Rime loves puzzles and mischief in equal measure.', traits: ['Clever', 'Playful', 'Curious'],
    stages: [
      S('Fox Kit', 'A tiny kit with huge ears and a frosty nose.', 'Snowflake sneeze'),
      S('Shadow Fox', 'Dark fur frosted at the tips, quick as a whisper.', 'Mirage trick'),
      S('Spark Fox', 'Ice crystals and sparks dance around its ears.', 'Frost spark'),
      S('Legendary Frost Fox', 'Many glowing tails and a crown of ice crystals.', 'Aurora Veil'),
    ],
  },
  {
    id: 'legendary_raven', species: 'raven', name: 'Corvin', title: 'Legendary Raven', favoriteFood: 'ember_berries',
    personality: 'A keeper of secrets who brings messages from far away.', traits: ['Mysterious', 'Witty', 'Watchful'],
    stages: [
      S('Raven Fledgling', 'A fluffy fledgling with a stubby beak and big eyes.', 'Curious caw'),
      S('Shadow Raven', 'Glossy black feathers that leave a trail of shadow.', 'Whisper flight'),
      S('Storm Raven', 'Lightning flickers along its wings and crest.', 'Thunder call'),
      S('Legendary Raven', 'Great wings of starlit night and a rune-crowned head.', 'Messenger of Legends'),
    ],
  },
  {
    id: 'neon_tiger', species: 'tiger', name: 'Zuri', title: 'Neon Tiger', favoriteFood: 'storm_steak',
    personality: 'Bold and loud, with neon stripes that glow brighter when happy.', traits: ['Bold', 'Confident', 'Fun'],
    stages: [
      S('Tiger Cub', 'A chubby cub with faint glowing stripes.', 'Playful roar'),
      S('Shadow Tiger', 'Dark stripes that ripple like smoke.', 'Shadow prowl'),
      S('Electric Tiger', 'Stripes of pure neon current.', 'Neon pulse'),
      S('Legendary Neon Tiger', 'Armoured shoulders and a mane of neon lightning.', 'Neon Thunder Roar'),
    ],
  },
  {
    id: 'mystic_cat', species: 'cat', name: 'Luma', title: 'Mystic Cat', favoriteFood: 'starlight_cake',
    personality: 'Dreamy and a little magical. Luma sees things others miss.', traits: ['Dreamy', 'Gentle', 'Intuitive'],
    stages: [
      S('Kitten', 'A sleepy kitten with a little moon mark.', 'Dream purr'),
      S('Shadow Cat', 'Moves between shadows with glowing eyes.', 'Moonlight blink'),
      S('Arcane Cat', 'Runes spark and float around its ears.', 'Arcane spark'),
      S('Legendary Mystic Cat', 'Star-crowned, wrapped in a halo of floating runes.', 'Starlight Spell'),
    ],
  },
  {
    id: 'ice_bear', species: 'bear', name: 'Borealis', title: 'Ice Bear', favoriteFood: 'frost_fish',
    personality: 'Big-hearted and steady. Borealis gives the warmest hugs in the coldest places.', traits: ['Kind', 'Strong', 'Patient'],
    stages: [
      S('Bear Cub', 'A round, fuzzy cub with a frosty muzzle.', 'Snow tumble'),
      S('Shadow Bear', 'Thick midnight fur and a calm, steady gaze.', 'Shadow guard'),
      S('Glacier Bear', 'Ice shards and sparks rise from its shoulders.', 'Glacier slam'),
      S('Legendary Ice Bear', 'Crowned in glacier crystal, wrapped in the northern lights.', 'Aurora Shield'),
    ],
  },
  {
    id: 'shadow_reaper_hound', species: 'hound', name: 'Grimm', title: 'Shadow Reaper Hound', favoriteFood: 'storm_steak',
    personality: 'Looks fearsome, acts like a puppy around friends.', traits: ['Fearless', 'Devoted', 'Goofy'],
    stages: [
      S('Hound Pup', 'A floppy pup in a tiny hooded cloak.', 'Tail wag'),
      S('Shadow Hound', 'A hooded hound with smoky shadow fur.', 'Shadow howl'),
      S('Spectral Hound', 'Ghostly lightning flickers through its hood.', 'Spectral chase'),
      S('Legendary Shadow Reaper Hound', 'Horned, cloaked in night fire, eyes like stars.', 'Reaper Guardian'),
    ],
  },
];

export interface FoodDef { id: string; name: string; description: string; emoji: string }

export const FOODS: FoodDef[] = [
  { id: 'ember_berries', name: 'Ember Berries', description: 'A handful of glowing blue berries. A light snack.', emoji: '🫐' },
  { id: 'frost_fish', name: 'Frost Fish', description: 'Fresh from the frozen rivers of the Nexus.', emoji: '🐟' },
  { id: 'storm_steak', name: 'Storm Steak', description: 'Charged with lightning. A hearty meal.', emoji: '🥩' },
  { id: 'starlight_cake', name: 'Starlight Cake', description: 'A rare treat that sparkles. Big happiness boost.', emoji: '🍰' },
];

export interface AccessoryDef { id: string; name: string; description: string }

/** Accessories a companion can wear. The stage each unlocks at is configurable (economy.accessoryStage). */
export const ACCESSORIES: AccessoryDef[] = [
  { id: 'rune_collar', name: 'Rune Collar', description: 'A glowing collar with a blue rune tag.' },
  { id: 'storm_scarf', name: 'Storm Scarf', description: 'A flowing scarf that crackles in the wind.' },
  { id: 'star_pendant', name: 'Star Pendant', description: 'A star charm that shines brighter at night.' },
  { id: 'legend_crown', name: 'Legend Crown', description: 'Only for companions who reached their legendary form.' },
];

export interface AnimationDef { id: string; name: string; stage: number }

/** Animations to watch in the Sanctuary, unlocked by evolution stage. */
export const ANIMATIONS: AnimationDef[] = [
  { id: 'idle', name: 'Idle', stage: 1 },
  { id: 'hop', name: 'Happy hop', stage: 1 },
  { id: 'spin', name: 'Play spin', stage: 1 },
  { id: 'shadow', name: 'Shadow step', stage: 2 },
  { id: 'storm', name: 'Lightning burst', stage: 3 },
  { id: 'roar', name: 'Legendary roar', stage: 4 },
];

export interface AchievementDef { id: string; name: string; description: string }

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_meal', name: 'First Meal', description: 'Fed your companion for the first time.' },
  { id: 'first_drink', name: 'First Drink', description: 'Gave your companion water for the first time.' },
  { id: 'best_friends', name: 'Best Friends', description: 'Played with or petted your companion 25 times.' },
  { id: 'devoted', name: 'Devoted Keeper', description: 'Cared for your companion on 30 different days.' },
  { id: 'evolved', name: 'First Evolution', description: 'Evolved your companion for the first time.' },
  { id: 'legendary', name: 'Legend Raised', description: 'Reached the final legendary form.' },
];

export const FRAME_BY_ID = new Map(FRAMES.map(f => [f.id, f]));
export const COMPANION_BY_ID = new Map(COMPANIONS.map(c => [c.id, c]));
export const FOOD_BY_ID = new Map(FOODS.map(f => [f.id, f]));
export const ACCESSORY_BY_ID = new Map(ACCESSORIES.map(a => [a.id, a]));
