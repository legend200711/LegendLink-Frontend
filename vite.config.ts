import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** Stamps a unique build id into public/sw.js so each deploy gets a fresh shell cache. */
function serviceWorkerBuildId(): Plugin {
  return {
    name: 'legends-hangout-sw-build-id',
    apply: 'build',
    writeBundle(options) {
      const file = resolve(options.dir ?? 'dist', 'sw.js');
      if (!existsSync(file)) return;
      const id = Date.now().toString(36);
      writeFileSync(file, readFileSync(file, 'utf8').replace('__BUILD_ID__', id));
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorkerBuildId()],
  // Relative base: the built app works at a domain root (Cloudflare Pages) and
  // under a sub-path such as https://<user>.github.io/LegendLink-Frontend/.
  // Routing is hash-based (src/lib/router.ts), so no server rewrites are needed.
  base: './',
});
