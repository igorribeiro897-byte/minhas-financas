// Service worker: só mexe nos caches deste app (outros apps no mesmo github.io dividem a origem).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function load(store) {
  const handlers = {};
  const cacheObj = name => ({
    match: async (req) => { const k = typeof req === 'string' ? req : req.url; return (store[name] || {})[k] || (store[name] || {})[k.replace(/\?.*$/, '')]; },
    put: async (req, res) => { (store[name] = store[name] || {})[req.url] = res; },
    addAll: async () => {},
  });
  const caches = {
    keys: async () => Object.keys(store),
    delete: async k => delete store[k],
    open: async name => { store[name] = store[name] || {}; return cacheObj(name); },
    match: async () => { throw new Error('caches.match global não deve ser usado'); },
  };
  const self = { addEventListener: (t, f) => { handlers[t] = f; }, location: { origin: 'https://exemplo.github.io' }, skipWaiting: () => {}, clients: { claim: () => {} } };
  const ctx = { self, caches, URL, Response: { error: () => 'ERRO' }, fetch: async () => { throw new Error('offline'); } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), ctx);
  const CACHE = vm.runInNewContext('CACHE', ctx);
  return { handlers, CACHE };
}
const run = async (h, ev) => { let p; h({ ...ev, waitUntil: x => { p = x; }, respondWith: x => { p = x; } }); return p; };

test('activate apaga só versões antigas deste app', async () => {
  const store = { 'minhas-financas-v1': {}, 'minhas-financas-v9': {}, 'outro-app-v1': {}, 'workbox-precache': {}, 'minhas-financasX': {} };
  const { handlers, CACHE } = load(store);
  store[CACHE] = {};
  await run(handlers.activate, {});
  assert.deepEqual(Object.keys(store).sort(), [CACHE, 'minhas-financasX', 'outro-app-v1', 'workbox-precache'].sort());
});

test('sem internet, busca só no cache deste app', async () => {
  const U = 'https://exemplo.github.io/minhas-financas/';
  const store = { 'outro-app-v1': { [U + 'style.css']: 'do outro app', [U + 'index.html']: 'outro index' } };
  const { handlers, CACHE } = load(store);
  const get = (url, mode) => run(handlers.fetch, { request: { method: 'GET', url, mode } });
  assert.equal(await get(U + 'style.css'), 'ERRO', 'não usa o cache do outro app');
  store[CACHE] = { [U + 'style.css']: 'nosso css', './index.html': 'nosso index' };
  assert.equal(await get(U + 'style.css?v=2'), 'nosso css');
  assert.equal(await get(U + 'pagina', 'navigate'), 'nosso index');
});

test('nome do cache começa com minhas-financas-', () => {
  assert.match(load({}).CACHE, /^minhas-financas-v\d+$/);
});
