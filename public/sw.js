// Service worker Plek HQ. Incrémenter VERSION à chaque changement de stratégie de cache.
// Présentation (HTML, JS, CSS, icônes) en cache versionné ; les API Supabase passent toujours par le réseau.
const VERSION = 'plekhq-v12';
const SCOPE = self.registration.scope;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll([SCOPE, SCOPE + 'manifest.webmanifest', SCOPE + 'icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || !url.href.startsWith(SCOPE)) return; // API et autres origines : réseau uniquement
  if (req.mode === 'navigate') {
    // Réseau d'abord pour avoir la dernière version ; cache si hors ligne.
    event.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; })
      .catch(() => caches.match(req).then((r) => r || caches.match(SCOPE))));
    return;
  }
  // Fichiers versionnés par Vite (noms avec empreinte) : cache d'abord.
  event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});
