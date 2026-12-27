/*
 * Legends Hangout service worker — offline APP SHELL only.
 *
 * Privacy rules:
 *  - Only same-origin GET requests for the app shell (index.html, hashed
 *    build assets, icons, manifest) are cached.
 *  - Cross-origin requests (Firebase Auth/Firestore/Storage, Google APIs,
 *    fonts) are never intercepted or cached, so private messages and private
 *    media are never written to the offline cache.
 *  - blob:/data: media URLs are never seen by the service worker.
 */
const BUILD_ID = '__BUILD_ID__';
const CACHE = `legendshangout-shell-${BUILD_ID}`;
const STATIC = [
  './',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon.svg',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const res = await fetch('./index.html', { cache: 'no-cache' });
    if (res.ok) {
      const html = await res.clone().text();
      const assets = Array.from(html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)).map(m => `./${m[1]}`);
      await cache.put('./index.html', res);
      await cache.addAll([...STATIC, ...assets]);
    } else {
      await cache.addAll(STATIC);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => (k.startsWith('legendshangout-shell-') || k.startsWith('legendlink-shell-')) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function isShellAsset(url) {
  const scope = new URL(self.registration.scope).pathname;
  const rel = url.pathname.startsWith(scope) ? url.pathname.slice(scope.length) : url.pathname.replace(/^\//, '');
  return rel.startsWith('assets/') || rel.startsWith('icons/') || rel === 'manifest.webmanifest';
}

// Tapping a notification brings the app forward, on the right page.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const route = event.notification.data?.route;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = open.find(c => c.url.startsWith(self.registration.scope));
    if (app) {
      if (route) app.postMessage({ type: 'open-route', route });
      await app.focus();
    } else {
      await self.clients.openWindow(`${self.registration.scope}#${route || '/messages'}`);
    }
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Page loads: network first, fall back to the cached shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        if (fresh.ok) {
          const cache = await caches.open(CACHE);
          cache.put('./index.html', fresh.clone());
        }
        return fresh;
      } catch {
        return (await caches.match('./index.html')) || (await caches.match('./')) || Response.error();
      }
    })());
    return;
  }

  // Hashed build assets and icons are immutable: cache first.
  if (isShellAsset(url)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone());
      }
      return res;
    })());
  }
  // Everything else goes straight to the network.
});
