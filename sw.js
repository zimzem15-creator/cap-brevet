const CACHE_NAME = 'cap-brevet-3e-v44-complet';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon.svg',
  './brevet-methode.html',
  './brevet-emc.html',
  './brevet-histoire.html',
  './brevet-geo.html',
  './brevet-maths.html',
  './brevet-francais.html',
  './brevet-sciences.html',
  './brevet-oral.html'
];

async function cleanResponse(res) {
  if (!res) return res;
  const body = await res.blob();
  const headers = new Headers(res.headers);
  return new Response(body, { status: res.status, statusText: res.statusText, headers });
}

function getAliases(urlStr) {
  const aliases = new Set([urlStr]);
  try {
    const u = new URL(urlStr, self.location.href);
    const p = u.pathname;
    if (p.endsWith('/index.html')) {
      aliases.add(u.origin + p.slice(0, -10));
    } else if (p.endsWith('/')) {
      aliases.add(u.origin + p + 'index.html');
    } else if (p.endsWith('.html')) {
      aliases.add(u.origin + p.slice(0, -5));
    } else if (!p.split('/').pop().includes('.')) {
      aliases.add(u.origin + p + '.html');
    }
  } catch (e) {}
  return Array.from(aliases);
}

async function cacheAsset(cache, url) {
  try {
    const res = await fetch(url, { redirect: 'follow', cache: 'no-cache' });
    if (res && res.ok) {
      const clean = await cleanResponse(res);
      for (const alias of getAliases(url)) {
        await cache.put(alias, clean.clone());
      }
      if (res.url) {
        for (const alias of getAliases(res.url)) {
          await cache.put(alias, clean.clone());
        }
      }
    }
  } catch (e) {}
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.allSettled(CORE_ASSETS.map((u) => cacheAsset(cache, u))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function matchFromCache(request) {
  const cache = await caches.open(CACHE_NAME);
  let hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  for (const alias of getAliases(request.url)) {
    hit = await cache.match(alias, { ignoreSearch: true });
    if (hit) return hit;
  }
  return null;
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Stale-While-Revalidate (Cache-First) for instant offline-safe loading on Android
  event.respondWith((async () => {
    const cached = await matchFromCache(event.request);
    const networkUpdate = fetch(event.request, { redirect: 'follow' })
      .then(async (res) => {
        if (res && res.ok) {
          const clean = await cleanResponse(res);
          const cache = await caches.open(CACHE_NAME);
          for (const alias of getAliases(event.request.url)) {
            await cache.put(alias, clean.clone());
          }
          return clean;
        }
        return null;
      })
      .catch(() => null);

    if (cached) {
      event.waitUntil(networkUpdate);
      return cached;
    }

    const netRes = await networkUpdate;
    if (netRes) return netRes;

    if (event.request.mode === 'navigate') {
      const fallback = await matchFromCache(new Request('./index.html'));
      if (fallback) return fallback;
    }
    return new Response('Hors-ligne : ouvre l’application une fois connecté pour charger le cache.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  })());
});
