/* الورد اليومي — service worker (offline first) */
var VERSION = 'ward-v2-59';
var SHELL = VERSION + '-shell';
var DATA = VERSION + '-data';
var MEDIA = 'ward-media-v1';

var PRECACHE = [
  './',
  'index.html',
  'privacy.html',
  'terms.html',
  'manifest.webmanifest',
  'favicon.svg',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png',
  'data/index.json',
  'data/adhkar.json',
  'data/adhkar-day.json',
  'data/quarters.json',
  'fonts/Amiri-400.woff2',
  'fonts/Amiri-700.woff2',
  'fonts/AmiriQuran-400.woff2',
  'fonts/ScheherazadeNew-400.woff2',
  'fonts/IBMPlexSansArabic-400.woff2',
  'fonts/IBMPlexSansArabic-500.woff2',
  'fonts/IBMPlexSansArabic-600.woff2',
  'fonts/IBMPlexSansArabic-700.woff2',
  'fonts/Tajawal-Regular.ttf',
  'fonts/Tajawal-Bold.ttf',
  'data/ayah-juz.json',
  'data/search-index.json',
  'data/ayah-page.json',
  'clip/index.html',
  'clip/clip.css',
  'clip/clip.js',
  'clip/player.js',
  'clip/reciters.json'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(SHELL).then(function (c) {
      return Promise.all(PRECACHE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k !== SHELL && k !== DATA && k !== MEDIA) return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isAudio(url) { return /everyayah\.com\/.*\.mp3/i.test(url); }
function isJuz(url) { return /\/data\/(juz|tanzil)\//.test(url); }
function isImage(url) { return /\/img\//.test(url); }

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = req.url;

  /* page navigations: always revalidate with the network (GitHub Pages serves
     HTML with a 10-minute HTTP cache), fall back to the cached shell offline */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'reload' })).then(function (res) {
        var copy = res.clone();
        caches.open(SHELL).then(function (c) { c.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          if (hit) return hit;
          /* صانع المقاطع بيفتح بـ ?s=&a= — ارجع للنسخة المتخزنة منه */
          if (/\/clip\/(index\.html)?$/.test(new URL(req.url).pathname)) return caches.match('clip/index.html');
          return caches.match('index.html');
        });
      })
    );
    return;
  }

  /* quran pages + images: cache first, then network */
  if (isJuz(url) || isImage(url)) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        return hit || fetch(req).then(function (res) {
          var copy = res.clone();
          caches.open(DATA).then(function (c) { c.put(req, copy); });
          return res;
        });
      })
    );
    return;
  }

  /* recitation audio: cache first, then network (kept for offline) */
  if (isAudio(url)) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) {
            var copy = res.clone();
            caches.open(MEDIA).then(function (c) { c.put(req, copy); });
          }
          return res;
        });
      })
    );
    return;
  }

  /* everything else: cache first with background refresh */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(SHELL).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});

/* allow the page to trigger a full refresh of cached juz data */
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'prefetch-juz') {
    var list = e.data.urls || [];
    caches.open(DATA).then(function (c) {
      return Promise.all(list.map(function (u) { return c.add(u).catch(function () {}); }));
    });
  }
});
