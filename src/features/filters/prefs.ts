/**
 * Filters Studio — favorites, recents and low-power preference, kept on this device.
 */
const KEY = 'legendshangout.filters.v1';
const MAX_RECENTS = 16;

export interface FilterPrefs { favorites: string[]; recents: string[]; lowPower: boolean | null; intensity: number }

const DEFAULTS: FilterPrefs = { favorites: [], recents: [], lowPower: null, intensity: 0.85 };

export function loadPrefs(): FilterPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const v = JSON.parse(raw) as Partial<FilterPrefs>;
    return {
      favorites: Array.isArray(v.favorites) ? v.favorites.filter(x => typeof x === 'string') : [],
      recents: Array.isArray(v.recents) ? v.recents.filter(x => typeof x === 'string').slice(0, MAX_RECENTS) : [],
      lowPower: typeof v.lowPower === 'boolean' ? v.lowPower : null,
      intensity: typeof v.intensity === 'number' && v.intensity >= 0 && v.intensity <= 1 ? v.intensity : DEFAULTS.intensity,
    };
  } catch { return { ...DEFAULTS }; }
}

export function savePrefs(p: FilterPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage full or unavailable */ }
}

export const withRecent = (p: FilterPrefs, id: string): FilterPrefs => ({ ...p, recents: [id, ...p.recents.filter(x => x !== id)].slice(0, MAX_RECENTS) });
export const toggleFavorite = (p: FilterPrefs, id: string): FilterPrefs => ({ ...p, favorites: p.favorites.includes(id) ? p.favorites.filter(x => x !== id) : [id, ...p.favorites] });
