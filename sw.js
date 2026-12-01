/* Zhong Wen PWA service worker — offline shell for static assets */
const BASE = self.registration.scope;
const CACHE = 'zw-pwa-v14';
const PRECACHE = [
  './', './index.html', './pro/index.html', './site.webmanifest',
  './assets/index-d8a06cb9.js', './assets/index-Be3NyGV3.css',
  './pro/assets/index-HUqWWe6Q.js', './pro/assets/index-D9Dqypxu.css',
  './shared/zw-sheet.css?v=20', './shared/zw-sheet.js',
  './pro/api/library.js', './pro/api/library.json',
  './audio/voicemap.js', './pro/play/joy.js',
  './pro/ime/ime.css', './pro/ime/ime.js', './pro/ime/zw-bridge.js', './pro/ime/dict.js',
  './pro/ime/rime/rime-api.js', './pro/ime/rime/rime-api.wasm', './pro/ime/rime/rime-api.data',
  './pro/ime/rime/rime-engine.js', './pro/ime/rime/default.yaml',
  './pro/ime/rime/luna_pinyin.schema.yaml', './pro/ime/rime/luna_pinyin.prism.bin',
  './pro/ime/rime/luna_pinyin.reverse.bin', './pro/ime/rime/luna_pinyin.table.bin',
  './pro/bg/grain.svg', './pro/bg/fret.svg', './pro/bg/shanshui.jpg', './pro/bg/palace.jpg',
  './pro/favicon.svg', './pro/user.png', './favicon.png', './apple-touch-icon.png',
  './favicon-192.png', './icon-512.png', './images/avatar-default.png', './images/hero.jpg', './logo.png',
  './fonts/ZhaohuaMinB-title.woff2'
].map((p) => new URL(p, BASE).href);
const MEDIA = /\.(?:m4a|mp3|wav|ogg|flac|mp4|webm)$/i;

function relaxDocumentCsp(response) {
  const headers = new Headers(response.headers);
  const csp = headers.get('content-security-policy');
  if (!csp) return response;
  const patched = csp.replace(/script-src([^;]*)/, (rule) => {
    let next = rule;
    if (!/'(?:wasm-unsafe-eval|unsafe-eval)'/.test(next)) next += " 'wasm-unsafe-eval'";
    if (!/https:\/\/static\.cloudflareinsights\.com/.test(next)) next += ' https://static.cloudflareinsights.com';
    return next;
  });
  headers.set('content-security-policy', patched);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('zw-pwa-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function offlinePage(request, url) {
  const cache = await caches.open(CACHE);
  const exact = await cache.match(request);
  if (exact) return exact;
  const root = new URL(BASE).pathname.replace(/\/$/, '');
  const rel = url.pathname.slice(root.length) || '/';
  const local = /^\/pro(?:\/|$)/.test(rel) ? './pro/index.html' : './index.html';
  return (await cache.match(new URL(local, BASE).href)) || (await cache.match(new URL('./index.html', BASE).href));
}

async function cacheStrokeUrls(urls) {
  const cache = await caches.open(CACHE);
  const valid = urls.filter((value) => {
    try {
      const url = new URL(value);
      return url.origin === location.origin && /^\/pro\/strokes\/[0-9a-f]+\.json$/i.test(url.pathname);
    } catch (_) {
      return false;
    }
  });
  for (let i = 0; i < valid.length; i += 24) {
    await Promise.all(valid.slice(i, i + 24).map(async (url) => {
      if (await cache.match(url)) return;
      try {
        const response = await fetch(url);
        if (response.ok) await cache.put(url, response);
      } catch (_) {}
    }));
  }
}

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'ZW_CACHE_STROKES' && Array.isArray(e.data.urls)) {
    e.waitUntil(cacheStrokeUrls(e.data.urls));
  }
});

self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  const staticLibrary = /\/api\/library\.(?:js|json)$/.test(u.pathname);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if ((!staticLibrary && u.pathname.includes('/api/')) || MEDIA.test(u.pathname) || e.request.headers.has('range')) return;

  if (e.request.mode === 'navigate' || /\.html?$/i.test(u.pathname)) {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok) {
            const out = relaxDocumentCsp(r);
            const cp = out.clone();
            caches.open(CACHE).then((c) => c.put(e.request, cp));
            return out;
          }
          return r;
        })
        .catch(() => offlinePage(e.request, u))
    );
    return;
  }

  e.respondWith(
    caches.match(e.request).then((m) => m || fetch(e.request).then((r) => {
      if (r.ok) {
        const cp = r.clone();
        caches.open(CACHE).then((c) => c.put(e.request, cp));
      }
      return r;
    }))
  );
});
