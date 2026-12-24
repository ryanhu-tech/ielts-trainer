// The github.io origin is shared with other projects, so only touch our own caches
const PREFIX = "ielts-trainer-";
const CACHE = PREFIX + "__VERSION__";
// Every entry ends in ?v=<hash of its content>, so an unchanged file is known by its URL
const FILES = __FILES__;

async function add(cache, file) {
  const url = new URL(file, self.registration.scope).href;
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)) continue;
    const kept = await (await caches.open(name)).match(url);
    if (kept) return cache.put(url, kept);
  }
  for (let left = 2; ; left--) {
    try {
      const res = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(45_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${file}`);
      return await cache.put(url, res);
    } catch (err) {
      if (left === 0) throw err;
    }
  }
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(FILES.map(f => add(cache, f)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // ignoreVary: "Vary: Origin" would otherwise hide module scripts from the cache
    const hit = await cache.match(request.mode === "navigate" ? "./" : request, { ignoreSearch: true, ignoreVary: true });
    return hit ?? fetch(request);
  })());
});
