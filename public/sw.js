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

const shown = tag => self.registration.getNotifications({ tag });
const appWindows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
const onScreen = async () => (await appWindows()).some(c => c.visibilityState === 'visible');

const RING_FOR = 45_000;
const RING_EVERY = 4_000;
/** Calls ringing from this service worker, so a push and the app in the background never ring twice. */
const ringing = new Map();

/** Rings like a phone: pops up and buzzes again and again until answered, dismissed or over. */
async function ring(alert) {
  if (ringing.has(alert.tag) && !ringing.get(alert.tag).stop) return;
  const turn = { stop: false };
  ringing.set(alert.tag, turn);
  const show = () => self.registration.showNotification(alert.title, {
    body: alert.body, tag: alert.tag, renotify: true, icon: './icons/icon-192.png', data: { route: alert.route },
    requireInteraction: true, vibrate: [500, 250, 500, 250, 500, 250, 500],
    actions: [{ action: 'answer', title: 'Answer' }, { action: 'decline', title: 'Decline' }],
  });
  // Without renotify (iPhone), showing it again would be silent or pile up, so it is shown once.
  const repeats = 'renotify' in Notification.prototype;
  const until = Date.now() + RING_FOR;
  try {
    await show();
    while (Date.now() < until && !turn.stop) {
      await new Promise(r => setTimeout(r, RING_EVERY));
      // Gone means dismissed, tapped, or closed by the missed-call message.
      if (turn.stop || !(await shown(alert.tag)).length || await onScreen()) break;
      if (repeats && Date.now() < until && !turn.stop) await show();
    }
  } finally {
    if (ringing.get(alert.tag) === turn) { // not when it was already started again
      ringing.delete(alert.tag);
      (await shown(alert.tag)).forEach(n => n.close());
    }
  }
}

async function stopRinging(tag) {
  const turn = ringing.get(tag);
  if (turn) turn.stop = true;
  (await shown(tag)).forEach(n => n.close());
}

// A call or message from the push Worker, while the app is closed or in the background.
self.addEventListener('push', event => {
  let alert;
  try { alert = event.data.json(); } catch { return; }
  event.waitUntil((async () => {
    if (alert.closes) await stopRinging(alert.closes);
    if (await onScreen()) return; // the app shows it itself
    if (alert.ringing) { await ring(alert); return; }
    const again = (await shown(alert.tag)).some(n => n.body === alert.body); // already shown by the app in the background
    await self.registration.showNotification(alert.title, {
      body: alert.body, tag: alert.tag, renotify: !again, icon: './icons/icon-192.png', data: { route: alert.route }, vibrate: [200, 100, 200],
    });
  })());
});

// The app in the background rings through here too.
self.addEventListener('message', event => {
  if (event.data?.type === 'ring') event.waitUntil(ring(event.data.alert));
  if (event.data?.type === 'stop-ringing') event.waitUntil(stopRinging(event.data.tag));
});

// Tapping a notification brings the app forward, on the right page. Answer and Decline also act on the call.
self.addEventListener('notificationclick', event => {
  const { tag, data } = event.notification;
  event.notification.close();
  const route = data?.route;
  const callId = tag.startsWith('call:') ? tag.slice(5) : '';
  const action = callId && ['answer', 'decline'].includes(event.action) ? event.action : '';
  event.waitUntil((async () => {
    const app = (await appWindows()).find(c => c.url.startsWith(self.registration.scope));
    if (app) {
      if (action) app.postMessage({ type: 'call-action', id: callId, action });
      else if (route) app.postMessage({ type: 'open-route', route });
      if (action !== 'decline') await app.focus();
    } else {
      const query = action ? `?call=${encodeURIComponent(callId)}&do=${action}` : '';
      await self.clients.openWindow(`${self.registration.scope}${query}#${route || '/messages'}`);
    }
    if (callId) await stopRinging(tag);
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
