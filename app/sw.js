// Service worker de Sillons : ouverture instantanée aux visites suivantes, et appli qui s'ouvre sans réseau.
//  - la page (index.html) : réseau d'abord, la dernière version gardée sinon (une mise à jour arrive donc dès qu'il y a du réseau) ;
//  - code et styles versionnés (?v=…) ou empaquetés sous un nom haché (js/min/…-ABCD1234.js), données versionnées du robot, polices : cache d'abord (un fichier versionné ne change
//    jamais ; une nouvelle version a une autre adresse) ;
//  - meta.json et version.json : réseau, avec la dernière copie en secours hors ligne ;
//  - tout le reste (Spotify, Deezer, Firebase, extraits audio) : jamais touché.
const CACHE = 'sillons-1';
const DONNEES = 'https://raw.githubusercontent.com/Stroopies/sillons/donnees/';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

/** Garde une seule version de chaque fichier : la nouvelle remplace l'ancienne (même chemin, autre ?v= ; ou même morceau empaqueté, autre hachage). */
async function ranger(c, req, rep) {
  const u = new URL(req.url);
  const fam = p => { const f = (/\/js\/min\/([a-z]+)-[A-Z0-9]{8}\.js$/.exec(p) || [])[1]; return f === "chunk" ? null : f; };   // monde empaqueté : même famille, autre hachage (les morceaux communs « chunk » sont tous gardés)
  for (const k of await c.keys()) { const v = new URL(k.url); if (v.origin === u.origin && (v.pathname === u.pathname ? v.search !== u.search : fam(u.pathname) && fam(u.pathname) === fam(v.pathname) && v.pathname !== u.pathname)) await c.delete(k); }
  await c.put(req, rep);
}
async function cacheDabord(req) {
  const c = await caches.open(CACHE), vu = await c.match(req);
  if (vu) return vu;
  const rep = await fetch(req);
  if (rep.ok || rep.type === 'opaque') ranger(c, req, rep.clone());
  return rep;
}
async function reseauDabord(req, { sansParametres = false } = {}) {
  const c = await caches.open(CACHE);
  try {
    const rep = await fetch(req);
    if (rep.ok) { if (sansParametres) { const u = new URL(req.url); u.search = ''; c.put(u.href, rep.clone()); } else c.put(req, rep.clone()); }
    return rep;
  } catch (err) {
    const u = new URL(req.url); if (sansParametres) u.search = '';
    const vu = await c.match(sansParametres ? u.href : req, { ignoreSearch: !sansParametres && req.mode === 'navigate' });
    if (vu) return vu;
    if (req.mode === 'navigate') { const p = await c.match(new URL('./', self.registration.scope).href); if (p) return p; }
    throw err;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  const ici = u.origin === location.origin;
  if (req.mode === 'navigate' && ici) return e.respondWith(reseauDabord(req));
  if (ici && /\/version\.json$/.test(u.pathname)) return e.respondWith(reseauDabord(req, { sansParametres: true }));
  if (ici && (u.searchParams.has('v') || /\.(png|svg|jpg|webmanifest)$/.test(u.pathname) || /\/js\/min\/[a-z]+-[A-Z0-9]{8}\.js$/.test(u.pathname))) return e.respondWith(cacheDabord(req));
  if (u.href.startsWith(DONNEES)) {
    if (/\/meta\.json$/.test(u.pathname)) return e.respondWith(reseauDabord(req, { sansParametres: true }));
    if (u.searchParams.has('v')) return e.respondWith(cacheDabord(req));
    return e.respondWith(reseauDabord(req));
  }
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') return e.respondWith(cacheDabord(req));
});
