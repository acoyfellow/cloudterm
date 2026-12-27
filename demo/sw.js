const CACHE = 'cloudterm-v3';
const SHELL = [
  '/nav.js',
  '/nav.css',
  '/site.webmanifest',
  '/brand/cloudterm-favicon.svg',
  '/brand/icon-192.png',
  '/404',
  '/404.css',
  '/404.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/404')),
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (
          res.ok &&
          (url.pathname.startsWith('/brand/') ||
            url.pathname === '/nav.js' ||
            url.pathname === '/nav.css' ||
            url.pathname === '/404.css' ||
            url.pathname === '/404.js')
        ) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req)),
  );
});
