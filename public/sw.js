// SnapEdit service worker: makes the app installable and usable offline.
// Network first (so updates show up immediately), cache as the offline fallback.
const CACHE = 'snapedit-v1';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'captions-worker.js', 'manifest.webmanifest', 'icons/logo-512.png', 'icons/icon-192.png', 'icons/favicon-64.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  // Only the app's own files. Never media (range requests), the local API, projects or other sites.
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return;
  if (/\/(api|projects|films|samples)\//.test(url.pathname)) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});
