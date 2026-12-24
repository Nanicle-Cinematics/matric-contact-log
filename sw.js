// Keeps the app working with no internet. All files are saved together as one version and
// served from the phone. To release a change, raise the number in CACHE: phones download
// the new set in the background and show it the next time the app is opened.
const CACHE = 'photo-order-book-v5';
const FILES = ['./', 'index.html', 'app.css', 'core.js', 'app.js', 'manifest.webmanifest', 'logo.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Sites on one GitHub Pages account share storage, so only this app's caches are removed.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && /^(matric-log|photo-order-book)-/.test(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(hit => hit || fetch(e.request)));
});
