/**
 * Legends Hangout localStorage keys.
 *
 * The app was previously named LegendLink and stored data under `legendlink.*`.
 * `migrateLegacyKeys()` runs once at startup (before anything reads storage) and
 * copies each old value to its new key, so saved settings and demo sessions survive
 * the rename. Old keys are removed after a successful copy.
 */
export const STORAGE_KEYS = {
  settings: 'legendshangout.settings.v1',
  demoSession: 'legendshangout.demo.session.v1',
  demoProfile: 'legendshangout.demo.profile.v1',
  chatPrefs: 'legendshangout.chatPrefs.v1',
  demoBannerDismissed: 'legendshangout.demoBanner.dismissed',
} as const;

const LEGACY_PREFIX = 'legend' + 'link.';
const NEW_PREFIX = 'legendshangout.';

export function migrateLegacyKeys(): void {
  try {
    for (const key of Object.values(STORAGE_KEYS)) {
      const legacy = LEGACY_PREFIX + key.slice(NEW_PREFIX.length);
      const old = localStorage.getItem(legacy);
      if (old === null) continue;
      if (localStorage.getItem(key) === null) localStorage.setItem(key, old);
      localStorage.removeItem(legacy);
    }
  } catch { /* storage unavailable */ }
}

// Run on first import: every module that reads these keys imports this file,
// so the migration always happens before the first read.
migrateLegacyKeys();
