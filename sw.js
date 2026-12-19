/* Chantio — service worker (appli installable, chargement rapide)
   - Pages (/app, /, pages légales) : réseau d'abord, copie gardée en secours si pas de connexion.
   - Polices, images et fichiers versionnés (?v=…) : servis tout de suite depuis le téléphone, mis à jour en arrière-plan.
   - Autres CSS / JS : réseau d'abord (une modification est visible tout de suite), copie gardée en secours.
   - Jamais mis en cache : /api, statistiques Vercel, et tout ce qui vient d'un autre site (Clerk, Stripe, Supabase).
   Après un changement important de ce fichier, augmenter VERSION pour vider les anciennes copies. */
const VERSION = 'chantio-v1';
const PAGES = VERSION + '-pages';
const FILES = VERSION + '-files';

const PRECACHE = [
  '/app',
  '/',
  '/manifest.webmanifest',
  '/assets/index-LIAoN0vA.css',
  '/assets/theme.css',
  '/assets/motion.css',
  '/assets/dark.css',
  '/assets/theme-mode.js',
  '/assets/pwa.js',
  '/fonts/archivo-latin.woff2',
  '/icons/icon-192.png',
  '/apple-touch-icon.png',
  '/favicon.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(FILES).then((c) =>
      // Un fichier qui manque ne doit pas bloquer l'installation
      Promise.all(PRECACHE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable();
    await self.clients.claim();
  })());
});

function skip(url) {
  return url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_vercel/') ||
    url.pathname === '/sw.js';
}

// Réseau d'abord ; si rien après `ms` millisecondes (réseau de chantier faible) on sert la copie gardée.
function timeout(p, ms) {
  return new Promise((ok, ko) => { const t = setTimeout(ko, ms); p.then((r) => { clearTimeout(t); ok(r); }, (e) => { clearTimeout(t); ko(e); }); });
}
function keep(cache, req, res) {
  if (res && res.ok && res.type === 'basic' && !res.redirected) cache.put(req, res.clone());
  return res;
}
const OFFLINE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Chantio</title>' +
  '<body style="font-family:system-ui;padding:2rem;background:#0b1730;color:#fff"><h1>Pas de connexion</h1><p>Chantio s’ouvrira dès que le réseau revient.</p>';

async function page(e) {
  const cache = await caches.open(PAGES);
  const url = new URL(e.request.url);
  const net = (async () => keep(cache, e.request, (await e.preloadResponse) || (await fetch(e.request))))();
  const saved = () => cache.match(e.request, { ignoreSearch: true })
    .then((r) => r || caches.match(url.pathname, { ignoreSearch: true }))
    .then((r) => r || caches.match(url.pathname.startsWith('/app') ? '/app' : '/'));
  try {
    return await timeout(net, 4000);
  } catch (err) {
    const r = await saved();
    if (r) { e.waitUntil(net.catch(() => {})); return r; }
    try { return await net; } catch (err2) {
      return new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
  }
}

// Fichiers versionnés (?v=…), polices et images : tout de suite depuis le téléphone, mis à jour en arrière-plan.
async function instant(e) {
  const cache = await caches.open(FILES);
  const hit = await cache.match(e.request);
  const net = fetch(e.request).then((res) => keep(cache, e.request, res));
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

// Code non versionné (theme.css, dark.css…) : réseau d'abord pour qu'une modification soit visible tout de suite,
// copie gardée si le réseau est absent ou trop lent.
async function fresh(e) {
  const cache = await caches.open(FILES);
  const net = fetch(e.request).then((res) => keep(cache, e.request, res));
  try {
    return await timeout(net, 3000);
  } catch (err) {
    const hit = await cache.match(e.request);
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (skip(url)) return;
  if (req.mode === 'navigate') return e.respondWith(page(e));
  const still = url.search || /\.(woff2|png|jpe?g|webp|svg|ico)$/.test(url.pathname) || url.pathname.startsWith('/fonts/');
  e.respondWith(still ? instant(e) : fresh(e));
});
