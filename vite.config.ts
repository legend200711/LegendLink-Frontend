import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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

/**
 * Filters Studio: serves MediaPipe's on-device WebAssembly runtime from this site
 * (copied from node_modules into <out>/mediapipe/), so face tracking needs no CDN.
 */
function mediapipeWasm(): Plugin {
  const src = resolve('node_modules/@mediapipe/tasks-vision/wasm');
  return {
    name: 'legends-hangout-mediapipe-wasm',
    configureServer(server) {
      server.middlewares.use('/mediapipe', (req, res, next) => {
        const file = resolve(src, (req.url ?? '').split('?')[0].replace(/^\//, ''));
        if (!file.startsWith(src) || !existsSync(file)) return next();
        res.setHeader('Content-Type', file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(options) {
      if (!existsSync(src)) return;
      const out = resolve(options.dir ?? 'dist', 'mediapipe');
      mkdirSync(out, { recursive: true });
      for (const f of readdirSync(src)) copyFileSync(resolve(src, f), resolve(out, f));
    },
  };
}

export default defineConfig({
  plugins: [react(), serviceWorkerBuildId(), mediapipeWasm()],
  // Relative base: the built app works at a domain root (Cloudflare Pages) and
  // under a sub-path such as https://<user>.github.io/LegendLink-Frontend/.
  // Routing is hash-based (src/lib/router.ts), so no server rewrites are needed.
  base: './',
});
