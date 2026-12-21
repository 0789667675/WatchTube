/* WatchTube service worker.
 * Caches only same-origin static shell assets. API, auth, AI, support,
 * payment and media traffic is always network-only so sensitive account
 * data is never stored by the service worker. Navigation responses are never
 * cached, so private Studio, AI, support and account pages cannot be replayed
 * from an offline cache; offline navigations show the dedicated offline page.
 */
const CACHE_VERSION = 'v2';
const STATIC_CACHE = `watchtube-static-${CACHE_VERSION}`;
const OFFLINE_URL = '/offline.html';
const PRECACHE_URLS = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/favicon.svg',
  '/watchtube-favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => Promise.allSettled(PRECACHE_URLS.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== STATIC_CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin traffic (video/HLS/CDN) or any API/auth/AI/
  // support/payment endpoint. Those must hit the network with live data.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  const isNavigation = request.mode === 'navigate';
  const destination = request.destination;
  const isStaticAsset = ['script', 'style', 'image', 'font', 'worker'].includes(destination);

  if (isNavigation) {
    // Network-first and network-only for documents. An offline navigation gets
    // the intended offline page rather than a cached private or signed-in view.
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(STATIC_CACHE);
        return (await cache.match(OFFLINE_URL)) || Response.error();
      }),
    );
    return;
  }

  if (isStaticAsset) {
    // Cache-first with background revalidation for immutable hashed assets
    // and shell resources. Responses are same-origin GETs only.
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, response.clone()).catch(() => undefined);
            return response;
          })
          .catch(() => cached || Response.error());
        return cached || network;
      }),
    );
  }
});
