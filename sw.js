/* Zhong Wen PWA service worker — offline shell for static assets */
const CACHE = 'zw-pwa-v2';
const PRECACHE = ['/', '/index.html', '/site.webmanifest'];
const MEDIA = /^\/(audio|music)\//; // 不缓存大体积音频，走流式

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/') || MEDIA.test(u.pathname)) return;

  if (e.request.mode === 'navigate' || /\.html?$/.test(u.pathname)) {
    e.respondWith(
      fetch(e.request)
        .then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; })
        .catch(() => caches.match(e.request).then((m) => m || caches.match('/index.html')))
    );
    return;
  }
  e.respondWith(
    caches.match(e.request).then((m) => m ||
      fetch(e.request).then((r) => {
        if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
        return r;
      })
    )
  );
});
