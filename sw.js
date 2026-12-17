/**
 * Service Worker for BNS Mapper PWA (Frontend Elevation v11)
 * Caches static shell, design tokens, styles, scripts, chapters index, and chapter datasets for offline study.
 */

const CACHE_NAME = 'bns-mapper-v24';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/favicon.svg',
  './assets/og-preview.svg',
  './assets/logo/logo-icon.svg',
  './assets/logo/logo-horizontal.svg',
  './assets/logo/logo-horizontal-dark.svg',
  './assets/logo/favicon.svg',
  './assets/logo/favicon-32.png',
  './assets/logo/apple-touch-icon.png',
  './assets/logo/logo-icon-192.png',
  './assets/logo/logo-icon-512.png',
  './assets/logo/og-image.png',
  './assets/logo/og-image.svg',
  './css/tokens.css',
  './css/main.css',
  './css/layout.css',
  './css/print.css',
  './js/app.js',
  './css/legal.css',
  './js/legal.js',
  './js/review.js',
  './js/study.js',
  './js/qrcode.mjs',
  './js/fuse.min.js',
  './data/i18n/ta.json',
  './data/i18n/te.json',
  './data/i18n/mr.json',
  './data/i18n/gu.json',
  './js/router.js',
  './js/search.js',
  './js/storage.js',
  './js/ui.js',
  './js/quiz.js',
  './js/pagination.js',
  './js/punishments.js',
  './js/relations.js',
  './js/cases.js',
  './js/glossary.js',
  './js/i18n.js',
  './js/utils.js',
  './data/chapters.json',
  './data/relations.json',
  './data/suggested_relations.json',
  './data/cases.json',
  './data/glossary.json',
  './data/i18n/en.json',
  './data/i18n/hi.json',
  './data/i18n/bn.json',
  './data/chapters/chI.json',
  './data/chapters/chII.json',
  './data/chapters/chIII.json',
  './data/chapters/chIV.json',
  './data/chapters/chV.json',
  './data/chapters/chVI.json',
  './data/chapters/chVII.json',
  './data/chapters/chVIII.json',
  './data/chapters/chIX.json',
  './data/chapters/chX.json',
  './data/chapters/chXI.json',
  './data/chapters/chXII.json',
  './data/chapters/chXIII.json',
  './data/chapters/chXIV.json',
  './data/chapters/chXV.json',
  './data/chapters/chXVI.json',
  './data/chapters/chXVII.json',
  './data/chapters/chXVIII.json',
  './data/chapters/chXIX.json',
  './data/chapters/chXX.json',
  './data/bnss_sections.json',
  './data/bsa_sections.json',
  './data/quiz_scenarios.json',
  './data/omitted_ipc.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
      .then(() => {
        self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then(clients => {
          clients.forEach(client => client.postMessage({ type: 'OFFLINE_READY' }));
        });
      })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (/^bns-mapper-v\d+$/.test(key) && key !== CACHE_NAME) return caches.delete(key);
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkResponse));
          }
        }).catch(() => {});
        return cachedResponse;
      }
      return fetch(event.request).then((networkResponse) => {
        const isCacheable = networkResponse &&
          (networkResponse.status === 200 || networkResponse.type === 'opaque') &&
          (networkResponse.type === 'basic' || networkResponse.type === 'cors' || networkResponse.type === 'opaque');
        if (!isCacheable) {
          return networkResponse;
        }
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseToCache));
        return networkResponse;
      }).catch(() => {
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
