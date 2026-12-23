// الشبكة أولاً حتى يوصل آخر إصدار، والنسخة المحفوظة إذا ماكو نت
const CACHE = 'warehouse', FILES = ['./', 'style.css', 'core.js', 'store.js', 'views.js', 'app.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png',
  'lib/read-excel-file.min.js', 'lib/write-excel-file.min.js', 'fonts/arabic-400.woff2', 'fonts/arabic-600.woff2', 'fonts/latin-400.woff2', 'fonts/latin-600.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => await caches.match(e.request, { ignoreSearch: true }) || Response.error()));
});
