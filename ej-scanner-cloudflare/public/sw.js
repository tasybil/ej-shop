// Simpan rangka aplikasi supaya ia tetap terbuka tanpa internet.
// Data (/api/) tidak pernah disimpan di sini.
const CACHE = 'ej-scanner-cf-v8';
const SHELL = ['./', 'app.css', 'app.js', 'dm-sans.woff2', 'manifest.webmanifest', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('ej-scanner-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Rangkaian dahulu, simpanan sebagai sandaran: kemas kini terus sampai kepada staff.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) await cache.put(e.request, res.clone());
      return res;
    } catch {
      return (await cache.match(e.request, { ignoreSearch: true }))
        || (e.request.mode === 'navigate' && await cache.match('./'))
        || Response.error();
    }
  })());
});
