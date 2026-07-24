/* ===========================================================================
   ui/sw.js  -  service worker
   ---------------------------------------------------------------------------
   The whole point of this file: after the app has been opened ONCE on a
   connection, it must work forever with no connection at all. The fields we
   built this for have no signal, and the walk back to where there is signal
   is the reason a sick plant gets looked at three days late.

   Strategy: cache-first for our own shell, network-never for anything else.
   That is unusual - most PWAs use network-first or stale-while-revalidate -
   but it is right here:

     - The app has no server-side data. Nothing it shows can be "stale".
     - On 2G, a network-first fetch that eventually times out makes the app
       feel broken for 20 seconds before falling back to the identical cached
       file. Cache-first means it opens instantly, always.
     - Updates are handled explicitly by bumping CACHE_VERSION below, which is
       honest: we push an update when we push an update, not silently.
   =========================================================================== */

const CACHE_VERSION = 'krishinetra-v1.4.1';

const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/camera.js',
  './js/pipeline.js',
  './js/i18n.js',
  './js/store.js',
  './js/data.js',
  './js/fieldguide.js',
  './js/model/engine.js',
  './js/model/heuristic.js',
  './js/model/capabilities.js',
];

/* Optional extras. If the trained model has not been exported yet these 404,
   and a 404 inside cache.addAll() rejects the WHOLE install - which would
   leave the app with no offline support at all because of a file that is
   allowed to be missing. So they are cached individually and failures are
   swallowed. This exact bug ate an evening. */
const OPTIONAL = [
  './model/crop_int8.onnx',
  './vendor/ort.min.js',
  './vendor/ort-wasm-simd.wasm',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(SHELL);
    await Promise.all(OPTIONAL.map(url =>
      cache.add(url).catch(() => { /* not exported yet - fine */ })));
    // Take over immediately rather than waiting for every tab to close. On a
    // phone the user has exactly one tab and waiting is just confusing.
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(k => k !== CACHE_VERSION)
      .map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;

  // Never touch non-GET or cross-origin. We have no cross-origin requests by
  // design; if one ever appears, it should fail loudly rather than be cached.
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cached = await caches.match(req, { ignoreSearch: true });
    if (cached) return cached;

    try {
      const res = await fetch(req);
      // Cache anything of ours we did not know about at install time
      // (e.g. the .onnx dropped in after the first run).
      if (res && res.ok && res.type === 'basic') {
        const cache = await caches.open(CACHE_VERSION);
        cache.put(req, res.clone());
      }
      return res;
    } catch {
      // Offline and not cached. For a navigation, hand back the app shell so
      // the user gets the app rather than the browser's dinosaur page.
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return new Response('', { status: 504, statusText: 'Offline' });
    }
  })());
});
