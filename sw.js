// Keeps the app working with no internet. All files are saved together as one version and
// served from the phone. To release a change, raise VERSION here and the ?v= numbers in
// index.html: phones download the new set in the background and show it on the next open.
const VERSION = '6';
const CACHE = 'photo-order-book-v' + VERSION;
const FILES = ['./', 'index.html', 'app.css', 'core.js', 'app.js', 'manifest.webmanifest', 'logo.svg', 'icon-192.png', 'icon-512.png'];

// Right after a release a server can still hand out an old copy of a file. Asking by version
// number avoids that, and a page from another version stops the update until it is retried.
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const got = await Promise.all(FILES.map(async f => {
      const res = await fetch(`${f}?v=${VERSION}`, { cache: 'reload' });
      if (!res.ok) throw new Error(`${f}: ${res.status}`);
      return [f, res];
    }));
    for (const [f, res] of got) {
      if ((f === './' || f === 'index.html') && !(await res.clone().text()).includes(`app.js?v=${VERSION}"`)) throw new Error('Page is from another version');
    }
    const cache = await caches.open(CACHE);
    await Promise.all(got.map(([f, res]) => cache.put(f, res)));
    await self.skipWaiting();
  })());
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
