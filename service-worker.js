/* Rhodes Bus service worker.
   App shell and timetables: answer from cache at once, refresh in the background
   (stale-while-revalidate). Cache names carry content hashes written by
   scripts/sync_sw_version.py, so a new deploy replaces the old caches. */
const APP_CACHE = 'standalone-bus-app-3c97181b';
const DATA_CACHE = 'standalone-bus-data-e68da09f';
const LIB_CACHE = 'standalone-bus-libs-v1'; // CDN fallbacks, kept across deploys

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './logos/LOGO.webp',
  './src/assets/icons/icon-192.png',
  './src/css/styles.css',
  './src/css/bus-extras.css',
  './src/vendor/rhodes-kit/rk.css',
  './src/vendor/rhodes-kit/rk.js',
  './src/vendor/leaflet/leaflet.css',
  './src/vendor/leaflet/leaflet.js',
  './src/js/data/DataProvider.js',
  './src/js/config/uiLayoutConfig.js',
  './src/js/config/dataSourcesConfig.js',
  './src/js/config/scopeDefinitions.js',
  './src/js/views/viewRegistry.js',
  './src/js/views/tableView.js',
  './src/js/clockTimePicker.js',
  './src/js/app.js',
  './src/js/print.js',
  './src/js/map.js',
  './src/js/bus-extras.js'
];

// Optional local copies (present after _shared/vendor-libs.ps1); missing ones are skipped.
const OPTIONAL_SHELL = [
  './src/vendor/masonry/masonry.pkgd.min.js',
  './src/vendor/leaflet.markercluster/leaflet.markercluster.js',
  './src/vendor/leaflet.markercluster/MarkerCluster.css',
  './src/vendor/leaflet.markercluster/MarkerCluster.Default.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then(async (cache) => {
      await cache.addAll(APP_SHELL);
      await Promise.all(OPTIONAL_SHELL.map((url) => cache.add(url).catch(() => null)));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== APP_CACHE && key !== DATA_CACHE && key !== LIB_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

/** Cached copy now, fresh copy for next time. Falls back to the network when nothing is cached. */
async function staleWhileRevalidate(event, cacheName, { navigateFallback = false } = {}) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const refresh = fetch(event.request, { cache: 'no-cache' })
    .then((response) => {
      if (response && response.ok) cache.put(event.request, response.clone());
      return response;
    })
    .catch(() => null);
  if (cached) {
    event.waitUntil(refresh);
    return cached;
  }
  const response = await refresh;
  if (response) return response;
  if (navigateFallback) {
    const page = await cache.match('./index.html');
    if (page) return page;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // CDN fallbacks (only used before local copies exist): cache for offline use.
  if (url.origin !== self.location.origin) {
    if (url.hostname === 'unpkg.com') event.respondWith(staleWhileRevalidate(event, LIB_CACHE));
    return;
  }

  if (/\.(json|csv)(\?|$)/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(event, DATA_CACHE));
    return;
  }
  event.respondWith(staleWhileRevalidate(event, APP_CACHE, { navigateFallback: request.mode === 'navigate' }));
});
