/* FORMA service worker – generated at build time (vite.config.ts, plugin "forma-offline").
   Keeps every file of the app in the cache, so FORMA opens and works without internet. */
const VERSION = '__VERSION__';
const FILES = __FILES__;
const CACHE = 'forma-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      // the app shell must be complete; the rest (fonts for other scripts …) is best effort
      await cache.addAll(FILES.core);
      await Promise.allSettled(FILES.rest.map((f) => cache.add(f)));
      await self.skipWaiting();
    }),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('forma-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // API calls (assistant) and other sites: always network
  if (req.mode === 'navigate') {
    // page: network first (newest version), cached page when offline
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(() => caches.match('./', { ignoreVary: true })),
    );
    return;
  }
  // files with a hash in the name never change: cache first
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && url.pathname.includes('/assets/')) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
