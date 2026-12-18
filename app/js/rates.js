// Notes : J'aime (like) / Mitigé (meh) / J'aime pas (dislike), au même format que l'ancienne app.
// sillons.rates = { <clé>: {key,title,artists,year,cover,preview,link,dz,isrc,spArtist,spUri,r,at,src} }
// sillons.dels  = { <clé>: date de suppression } (pour la fusion entre appareils de l'ancienne app)
// Exclusions précisées (artiste, genre) : propres à la nouvelle app, dans sillons.app.excl.
import { store } from './store.js?v=2026.12.18-31';
import { norm, keysOf } from './util.js?v=2026.12.18-31';
import { emit } from './events.js?v=2026.12.18-31';
import { t as _t } from './i18n.js?v=2026.12.18-31';

export const R = {
  rates: store.get('rates', null) || (() => { const r = {}; for (const [k, v] of Object.entries(store.get('favs', {}))) r[k] = { ...v, r: 'like', at: v.added || Date.now() }; return r; })(),
  dels: store.get('dels', {}),
  likes: store.get('spLikes', []),      // titres likés Spotify (importés par l'ancienne app ou par celle-ci)
  excl: store.get('app.excl', { artists: {}, genres: {} }),
  follows: store.get('follows', {}),
};

// ---- index titre|artiste → note ----
let idx = new Map(), likeKeys = new Set(), likeUris = new Set();
export function reindex() {
  idx = new Map(); for (const e of Object.values(R.rates)) for (const k of keysOf(e)) if (!idx.has(k)) idx.set(k, e);
  likeKeys = new Set(); likeUris = new Set(); for (const l of R.likes) { likeUris.add(l.uri); for (const k of keysOf(l)) likeKeys.add(k); }
}
reindex();
export const getRate = it => it && (R.rates[it.key] || keysOf(it).map(k => idx.get(k)).find(Boolean)) || null;
export const isSpLiked = it => !!((it.spUri && likeUris.has(it.spUri)) || keysOf(it).some(k => likeKeys.has(k)));

// ---- sauvegarde différée : l'écriture complète du JSON ne bloque pas le clic ----
let saveT = null;
function save() { clearTimeout(saveT); saveT = setTimeout(flush, 400); }
export function flush() { if (saveT === null) return; clearTimeout(saveT); saveT = null; store.set('rates', R.rates); store.set('dels', R.dels); store.set('ratesAt', Date.now()); }
addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

/** « Pour quelqu'un d'autre » : rien n'est appris pendant la session. */
export const profile = { paused: false };

/**
 * Pose une note (r = 'like' | 'meh' | 'dislike' | null pour retirer).
 * Même logique que rateItem() de l'ancienne app, mais la note n'est jamais retirée par erreur :
 * on passe null explicitement pour retirer. Renvoie la note précédente (pour « Annuler »).
 */
export function setRate(it, r) {
  const ex = getRate(it), before = ex ? ex.r : null;
  if (profile.paused) return before;
  if (!r) { if (ex) { delete R.rates[ex.key]; R.dels[ex.key] = Date.now(); } }
  else if (ex) { const was = ex.r; ex.r = r; ex.at = Date.now(); if (ex.src !== 'spotify') ex.src = 'app'; if (r === 'like' && was !== 'like') emit('like', it); }
  else {
    const { key, title, artists, year, cover, preview, link, dz, isrc, spArtist, spUri } = it;
    R.rates[key] = { key, title, artists, year, cover, preview, link, dz, isrc, spArtist, spUri, r, at: Date.now(), src: 'app' };
    delete R.dels[key];
    if (r === 'like') emit('like', it);
  }
  reindex(); save(); emit('rates', { it, r, before });
  return before;
}

// ---- exclusions précisées (J'aime pas › l'artiste / le genre) ----
export function exclude(kind, name) {
  if (!name) return; const k = norm(name); if (!k) return;
  R.excl[kind][k] = { name, at: Date.now() }; store.set('app.excl', R.excl); emit('rates', {});
}
export function unexclude(kind, k) { delete R.excl[kind][k]; store.set('app.excl', R.excl); emit('rates', {}); }
// ---- musique générée par IA : jamais proposée ----
// 1) artistes IA reconnus publiquement (presse spécialisée, 2025) ; 2) ceux que tu signales (« Ce titre est fait
// par IA », sillons.app.ia) ; 3) la liste du robot si elle existe (ia/liste.json) et les « fermes à titres »
// repérées dans les sorties (voir ia.js). Un artiste IA est exclu partout, comme un artiste écarté.
const IA_CONNUS = ['The Velvet Sundown', 'Breaking Rust', 'Cain Walker', 'Xania Monet'];
export const IA = { connus: new Set(IA_CONNUS.map(norm)), toi: store.get('app.ia', {}), robot: new Set(), robotIds: new Set() };
export const estIA = it => (it.artists || []).some(a => { const k = norm(a); return IA.connus.has(k) || !!IA.toi[k] || IA.robot.has(k); }) || (!!it.spArtist && IA.robotIds.has(it.spArtist));
export function signalerIA(nom, on = true) {
  const k = norm(nom); if (!k) return;
  if (on) IA.toi[k] = { name: nom, at: Date.now() }; else delete IA.toi[k];
  store.set('app.ia', IA.toi); emit('rates', {});
}
export const isExcludedArtist = it => (it.artists || []).some(a => R.excl.artists[norm(a)]) || estIA(it);
export const hasGenreExcl = () => Object.keys(R.excl.genres).length > 0;
export const isExcludedGenre = g => !!(g && R.excl.genres[norm(g)]);

/** Morceau à ne pas proposer : déjà noté, liké sur Spotify, ou artiste exclu. */
export const alreadyKnown = it => !!getRate(it) || isSpLiked(it) || isExcludedArtist(it);

// ---- l'ancienne app ouverte dans un autre onglet : on suit ses changements ----
addEventListener('storage', e => {
  if (e.key === 'sillons.rates' || e.key === 'sillons.spLikes' || e.key === 'sillons.follows') {
    R.rates = store.get('rates', {}); R.dels = store.get('dels', {}); R.likes = store.get('spLikes', []); R.follows = store.get('follows', {});
    reindex(); emit('rates', {});
  }
});

/** Remplace la liste des likes Spotify (après synchronisation). */
export function setLikes(list) { R.likes = list; store.set('spLikes', list); reindex(); }

// ---- statistiques et portrait en une phrase ----
export function counts() {
  const all = Object.values(R.rates), c = { like: 0, meh: 0, dislike: 0, total: all.length, spotify: 0 };
  for (const e of all) { c[e.r] = (c[e.r] || 0) + 1; if (e.src === 'spotify') c.spotify++; }
  return c;
}
/** Titres aimés par décennie : [[1980, 12], …]. */
export function decades() {
  const m = new Map(); let unk = 0;
  for (const e of Object.values(R.rates)) if (e.r === 'like') { const y = +e.year; if (y > 1900) { const d = Math.floor(y / 10) * 10; m.set(d, (m.get(d) || 0) + 1); } else unk++; }
  return { list: [...m].sort((a, b) => a[0] - b[0]), unk };
}
/** Artistes les plus aimés (chaque artiste crédité sur un J'aime compte). */
export function topArtists(n = 10) {
  const by = new Map();
  for (const e of Object.values(R.rates)) if (e.r === 'like') for (const a of new Set(e.artists || [])) { const k = norm(a); if (!k) continue; const o = by.get(k) || { name: a, k, n: 0 }; o.n++; by.set(k, o); }
  return [...by.values()].sort((x, y) => y.n - x.n || x.name.localeCompare(y.name, 'fr')).slice(0, n);
}
/**
 * Portrait en une phrase, construit uniquement à partir des notes réelles.
 * Renvoie des morceaux { id, txt, mark } : les morceaux « mark » sont corrigeables (Pas moi).
 */
const decTxt = d => _t('années {0}', [d >= 2000 ? d : String(d).slice(2)]);
export function portrait() {
  const hide = store.get('app.portraitHide', {});
  const c = counts();
  if (c.like < 5) return null;
  const A = topArtists(12).filter(a => !hide['a:' + a.k]).slice(0, 3);
  const D = decades().list.filter(([d]) => !hide['d:' + d]).sort((a, b) => b[1] - a[1]);
  const tot = D.reduce((s, x) => s + x[1], 0) || 1;
  const parts = [];
  const list = arr => arr.length === 1 ? arr : arr.flatMap((x, i) => i === 0 ? [x] : [{ txt: i === arr.length - 1 ? ' ' + _t('et') + ' ' : ', ' }, x]);
  if (A.length) { parts.push({ txt: ("" + _t("Surtout") + " ") }); parts.push(...list(A.map(a => ({ id: 'a:' + a.k, txt: a.name, mark: true })))); }
  if (D[0]) {
    parts.push({ txt: A.length ? ("" + _t(", beaucoup de titres des") + " ") : ("" + _t("Beaucoup de titres des") + " ") }); parts.push({ id: 'd:' + D[0][0], txt: decTxt(D[0][0]), mark: true });
    if (D[1] && D[1][1] / tot >= .12) { parts.push({ txt: (" " + _t("et un faible pour les") + " ") }); parts.push({ id: 'd:' + D[1][0], txt: decTxt(D[1][0]), mark: true }); }
  }
  if (!parts.length) return null;
  parts.push({ txt: '.' });
  return parts;
}
