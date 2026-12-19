// CIRCUIT service worker: caches only this app's own shell files.
// It never touches Apps Script (script.google.com) or other sites, so sign-in and saved work are always live.
const CACHE = 'circuit-shell-v1';
const SHELL = ['./', 'index.html', 'manifest.json', 'favicon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/logo-kmb-256.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;           // POSTs and other sites: network only
  e.respondWith(fetch(req).then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res; })
    .catch(() => caches.match(req).then(r => r || caches.match('./'))));          // network first, cache when offline
});
