// Service worker: guarda o app para funcionar offline.
// Arquivos do app: busca na rede primeiro (para receber atualizações) e usa a cópia guardada sem internet.
// Fontes: usa a cópia guardada primeiro.
// Supabase (outro domínio): nunca passa pelo cache.
const PREFIX = 'minhas-financas-';
const CACHE = PREFIX + 'v15';
const SHELL = ['./', './index.html', './style.css', './core.js', './sync.js', './app.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './icons/favicon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  // Apaga só versões antigas deste app. Outros apps no mesmo github.io usam a mesma origem e têm caches próprios.
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  }).catch(async () => {
    // Só o cache deste app: caches.match buscaria também nos caches de outros apps da mesma origem.
    const c = await caches.open(CACHE);
    return (await c.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' && await c.match('./index.html')) || Response.error();
  }));
});
