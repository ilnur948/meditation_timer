const CACHE_VERSION = 'v1.1.0'; // ← синхронизировать с version.js
const CACHE_NAME = `meditation-${CACHE_VERSION}`;

const PRECACHE = [
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/version.js',
  './js/app.js',
  './js/i18n.js',
  './js/storage.js',
  './js/audio.js',
  './js/timer.js',
  './js/stats.js',
  './js/ui.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon-180.png',
  './icons/favicon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE.map((url) =>
          cache.add(url).catch((e) => console.warn('precache miss', url, e))
        )
      );
    })
  );
  // не вызываем skipWaiting автоматически — ждём кнопки «Обновить»
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/* Навигация: cache-first с фолбэком на сеть и таймаутом.
   Это чинит белый экран при «белых списках», когда сеть есть,
   но запросы блокируются и fetch может висеть. */
function navigateWithCacheFallback(req) {
  return caches.match('./index.html').then((cached) => {
    if (cached) return cached;

    // сети даём максимум 3 секунды
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        caches.match('./index.html').then((r) => resolve(r || caches.match('./')));
      }, 3000);

      fetch(req).then((res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(res);
      }).catch(() => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        caches.match('./index.html').then((r) => resolve(r || caches.match('./')));
      });
    });
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(navigateWithCacheFallback(req));
    return;
  }

  // статика → cache-first
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => cached);
    })
  );
});
