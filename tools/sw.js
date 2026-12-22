// Offline shell for the free tools under /tools/.
//
// Scope is /tools/ only: this worker never sees, never caches and never serves a
// store page, so it cannot make the catalogue or a product page stale. It holds
// exactly the Calculator Suite page and the files that page needs, and anything
// else falls through to the network untouched.
const CACHE = 'de-tools-calculator-suite-v3';
const PAGE = '/tools/calculator-suite/';
const ASSETS = [
  PAGE,
  '/tools/calculator-suite/app.js',
  '/tools/calculator-suite/suite.css',
  '/tools/register-sw.js',
  '/tools/manifest.webmanifest',
  '/tools/calculator-suite/manifest.webmanifest',
  '/tools/calculator-suite/icon-192.png',
  '/tools/calculator-suite/icon-512.png',
  '/favicon/favicon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const isPage = request.mode === 'navigate' && (url.pathname === PAGE || url.pathname === PAGE + 'index.html');
  if (!isPage && !ASSETS.includes(url.pathname)) return;
  event.respondWith(
    caches.match(isPage ? PAGE : url.pathname, {ignoreSearch: true}).then((cached) => cached || fetch(request)),
  );
});
