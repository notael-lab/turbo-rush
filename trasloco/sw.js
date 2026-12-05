// Turbo Rush si è trasferito: questo service worker sostituisce quello vecchio,
// cancella la cache offline e manda ogni apertura alla pagina con il nuovo indirizzo.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => Response.redirect('https://turbo-rush-game.pages.dev/', 302)));
});
