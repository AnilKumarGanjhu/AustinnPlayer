// StreamVault service worker: offline app shell.
// BUILD is replaced with the commit SHA by the deploy workflow, so each release gets its own cache.
const BUILD = '__BUILD_ID__';
const CACHE = 'streamvault-' + BUILD;

self.addEventListener('install', (event) => {
  // Wait for the old version's tabs to close before taking over (no surprise reloads mid-video).
  event.waitUntil(caches.open(CACHE));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('streamvault-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// The page sends the list of its own same-origin files, so precaching needs no hand-kept list.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'cache' || data.build !== BUILD || !Array.isArray(data.urls)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const url of data.urls) {
      if (await cache.match(url)) continue;
      try {
        const res = await fetch(url, { cache: 'no-cache' });
        if (res.ok) await cache.put(url, res);
      } catch { /* offline or blocked: try again on the next visit */ }
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // only our own files

  if (req.mode === 'navigate') {
    // Pages: fresh when online, cached copy when offline.
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone());
        return res;
      } catch {
        return (await caches.match(req)) || (await caches.match('./index.html'));
      }
    })());
    return;
  }

  // Everything else: cache first, fill the cache on a miss.
  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') {
      const cache = await caches.open(CACHE);
      cache.put(req, res.clone());
    }
    return res;
  })());
});
