// Cache offline: dopo la prima visita il gioco (e l'app installata) funziona anche senza rete.
// Cambia CACHE a ogni rilascio: il nuovo service worker riscarica tutto e la pagina propone "Aggiorna".
const CACHE = 'turbo-rush-v7';
const FILES = ['./', 'index.html', 'css/style.css', 'manifest.webmanifest',
  'fonts/russo-one-latin.woff2', 'fonts/rubik-latin.woff2',
  'icons/icon.svg', 'icons/favicon-32.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-192.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
  'icons/shortcut-quick.png', 'icons/shortcut-gp.png', 'icons/shortcut-ghost.png',
  'js/main.js', 'js/pwa.js', 'js/tracks.js', 'js/cars.js', 'js/physics.js', 'js/ai.js', 'js/race.js', 'js/render.js', 'js/scenery.js', 'js/scenery-render.js',
  'js/input.js', 'js/audio.js', 'js/storage.js', 'js/util.js'];

self.addEventListener('install', (e) => {
  // cache: 'reload' salta la cache HTTP del browser, così si scarica davvero la nuova versione
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('turbo-rush-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // apertura dell'app (anche dalle scorciatoie ?go=...): sempre la pagina in cache, aggiornata in background
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('./').then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok && url.pathname.endsWith('/')) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); }
        return res;
      });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    }));
    return;
  }
  // tutto il resto: cache prima (avvio istantaneo), poi aggiornamento in background
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }));
});
