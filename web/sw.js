/* Minimal service worker: makes the app installable and lets the shell load
 * instantly on a flaky connection.
 *
 * Only the immutable vendored libraries and icons are cached aggressively.
 * Everything else is network-first, so a redeploy (or a config.js edit) is
 * picked up on the next load instead of being pinned to a stale copy.
 */

const VERSION = 'pf-v1';
const IMMUTABLE = [
  'vendor/leaflet.js',
  'vendor/leaflet.css',
  'vendor/supabase.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(IMMUTABLE)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never touch Supabase or map tiles — those must always hit the network.
  if (url.origin !== location.origin) return;

  const immutable = IMMUTABLE.some((path) => url.pathname.endsWith(path));

  if (immutable) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone();
        caches.open(VERSION).then((cache) => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request)),
  );
});
