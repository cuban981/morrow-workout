// Offline support. Pages come from the network first; hashed and heavy files come from the cache first.
const C = 'morrow-4';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== C).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const keep = async (r) => { if (r.ok) (await caches.open(C)).put(e.request, r.clone()); return r; };
  if (/\/(app|vision|food)\//.test(u.pathname)) e.respondWith(caches.match(e.request).then((h) => h || fetch(e.request).then(keep)));
  else e.respondWith(fetch(e.request).then(keep).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
