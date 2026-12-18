// Deezer : API publique en JSONP (pas de CORS), reprise de l'ancienne app.
// - file d'attente : Deezer accepte 50 requêtes / 5 s, on vise ~9/s et 8 en parallèle ;
// - priorité 0 avant 1 puis 2 (le premier titre passe avant le préchauffage) ;
// - nouvelles tentatives avec attente croissante, ralentissement si quota dépassé ;
// - cache mémoire + cache localStorage « sillons.dz2.<chemin> » (même format que l'ancienne app : partagé).
import { norm } from './util.js?v=2026.12.18-33';
import { emit } from './events.js?v=2026.12.18-33';
import { t as _t } from './i18n.js?v=2026.12.18-33';

export const DZ = 'https://api.deezer.com';
/** Vrai top mondial Deezer (playlist éditoriale). /chart/0 dépend du pays d'où part la requête. */
export const WORLD_CHART = '3155776842';

let cbN = 0;
function jsonp(url, timeout = 12000) {
  return new Promise((res, rej) => {
    const name = 'sillons_dz' + (++cbN);
    const s = document.createElement('script');
    const t = setTimeout(() => { clean(); rej(new Error('Le service d’extraits ne répond pas')); }, timeout);
    function clean() { clearTimeout(t); delete window[name]; s.remove(); }
    window[name] = d => { clean(); d && d.error ? rej(new Error(d.error.message || _t("Erreur du service d’extraits"))) : res(d); };
    s.onerror = () => { clean(); rej(new Error('Service d’extraits inaccessible')); };
    s.src = url + (url.includes('?') ? '&' : '?') + 'output=jsonp&callback=' + name;
    document.head.appendChild(s);
  });
}

let active = 0, tokens = 9, lastRefill = Date.now(), pumpT = null;
const waiting = [], mem = new Map(), pending = new Map();
const TTL = 7 * 864e5;
// on ne garde que les champs utiles (même allègement que l'ancienne app)
const slim = (path, d) => {
  const L = d?.data; if (!Array.isArray(L)) return d;
  if (/\/albums/.test(path)) return { data: L.map(a => ({ id: a.id, release_date: a.release_date, title: a.title, cover_medium: a.cover_medium, record_type: a.record_type, nb_tracks: a.nb_tracks })) };
  return { data: L.map(t => ({ id: t.id, nb_fan: t.nb_fan, title: t.title, title_short: t.title_short, duration: t.duration, rank: t.rank, preview: t.preview, link: t.link, isrc: t.isrc, name: t.name,
    picture_medium: t.picture_medium, artist: t.artist && { id: t.artist.id, name: t.artist.name }, contributors: t.contributors?.map(c => ({ id: c.id, name: c.name })), album: t.album && { id: t.album.id, title: t.album.title, cover_medium: t.album.cover_medium } })) };
};
const cacheable = path => /^\/(artist|search|album\/\d+\/tracks|playlist\/\d+\/tracks)/.test(path);
function diskGet(path) {
  if (!cacheable(path)) return null;
  try { const v = JSON.parse(localStorage.getItem('sillons.dz2.' + path) || 'null'); if (v && Date.now() - v.t < (/\/albums|\/playlist\//.test(path) ? 6 * 36e5 : TTL)) return v.d; } catch { }
  return null;
}
function diskPut(path, d) {
  if (!cacheable(path)) return;
  const k = 'sillons.dz2.' + path, v = JSON.stringify({ t: Date.now(), d: slim(path, d) });
  try { localStorage.setItem(k, v); }
  catch { try { Object.keys(localStorage).filter(x => x.startsWith('sillons.dz2.')).slice(0, 400).forEach(x => localStorage.removeItem(x)); localStorage.setItem(k, v); } catch { } }
}

/** Requête Deezer : dz('/artist/27/top?limit=5', { prio: 0 }). */
export function dz(path, opt = {}) {
  if (mem.has(path)) return Promise.resolve(mem.get(path));
  const st = diskGet(path); if (st) { mem.set(path, st); return Promise.resolve(st); }
  if (pending.has(path)) return pending.get(path);
  const p = new Promise((res, rej) => {
    const j = { path, res, rej, prio: opt.prio ?? 1 };
    let i = waiting.length; while (i > 0 && waiting[i - 1].prio > j.prio) i--; waiting.splice(i, 0, j); pump();
  });
  pending.set(path, p); p.then(() => pending.delete(path), () => pending.delete(path));
  return p;
}
function pump() {
  const now = Date.now(); tokens = Math.min(9, tokens + (now - lastRefill) / 1000 * 9); lastRefill = now;
  while (active < 8 && waiting.length && tokens >= 1) {
    const j = waiting.shift(); tokens--; active++;
    jsonp(DZ + j.path).then(d => {
      if (mem.size > 3000) mem.delete(mem.keys().next().value);
      if (!d?.error) { mem.set(j.path, d); diskPut(j.path, d); }
      emit('net', { ok: true }); j.res(d);
    }, e => {
      j.tries = (j.tries || 0) + 1;
      if (j.tries <= 3 && !/no data|not found|introuvable/i.test(e.message)) {
        if (/quota/i.test(e.message)) tokens = Math.min(tokens, -6);
        setTimeout(() => { waiting.unshift(j); pump(); }, 800 * j.tries);
      } else { if (!navigator.onLine || /inaccessible|répond pas/.test(e.message)) emit('net', { ok: false, error: e }); j.rej(e); }
    }).finally(() => { active--; pump(); });
  }
  if (waiting.length && !pumpT) pumpT = setTimeout(() => { pumpT = null; pump(); }, 120);
}

/** Morceau Deezer → piste Sillons (format de l'ancienne app + l'album pour le genre). */
export const fromDz = t => ({
  key: 'dz' + t.id, dz: t.id, aid: t.artist?.id, alb: t.album?.id, title: t.title || '', artists: [t.artist?.name || ''],
  cover: t.album?.cover_medium || '', preview: t.preview || '', link: t.link || '', rank: t.rank || 0, isrc: t.isrc || '',
});

/** Rafraîchit l'extrait d'un titre (les liens d'extraits Deezer expirent au bout de quelques heures). */
export async function freshPreview(it) {
  if (!it.dz && !(await findDz(it))) return '';
  const d = await jsonp(DZ + '/track/' + it.dz).catch(() => null);
  if (d?.preview) { it.preview = d.preview; if (!it.isrc && d.isrc) it.isrc = d.isrc; }
  return d?.preview || '';
}
/**
 * Titre venu de Spotify sans id Deezer pré-trouvé : recherche en direct, correspondance stricte artiste + titre
 * (même règle que l'ancienne appli). Renvoie l'id trouvé (gardé dans it.dz) ou null.
 */
export async function findDz(it) {
  if (it.dz || it.dzTried || !it.title || !it.artists?.[0]) return it.dz || null;
  it.dzTried = true;
  const tk = t => norm(String(t || '').replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ''));
  const a = it.artists[0], wt = tk(it.title), arts = it.artists.map(norm).filter(Boolean);
  const ok = tr => { const na = norm(tr.artist?.name || ''), nt = tk(tr.title); return na && nt && wt && arts.some(x => x === na || x.includes(na) || na.includes(x)) && (nt === wt || nt.startsWith(wt) || wt.startsWith(nt)); };
  try {
    const t = it.title.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    const d = await dz(`/search?limit=5&q=${encodeURIComponent(`artist:"${a}" track:"${t}"`)}`, { prio: 0 });
    const tr = (d.data || []).find(ok); if (tr) { it.dz = tr.id; if (tr.preview) it.preview = tr.preview; return tr.id; }
  } catch { }
  return null;
}
/** Genre principal d'un titre (via son album), gardé en mémoire. */
const genreMem = new Map();
export async function genreOf(it) {
  if (!it.alb) return '';
  if (genreMem.has(it.alb)) return genreMem.get(it.alb);
  const d = await dz('/album/' + it.alb, { prio: 0 }).catch(() => null);
  const g = d?.genres?.data?.[0]?.name || ''; genreMem.set(it.alb, g); return g;
}
