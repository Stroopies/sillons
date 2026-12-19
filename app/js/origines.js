// Pays d'origine des artistes que tu aimes (« Tes pays » du profil, et le complément de l'anneau du disque).
// Origine d'un artiste = sa fiche dans la base (artistes/<seau>.json) : pays Wikidata (`pays`), sinon la règle
// « audience » d'Ailleurs (sa 1re ville d'écoute et au moins 2 de ses 3 premières dans le même pays) ; inconnu sinon.
// Calcul paresseux, par lots de seaux (les artistes qui portent le plus de titres d'abord), lancé seulement depuis le
// profil ; résultat mis en cache local dans sillons.app.cache.origines (recalculable, JAMAIS synchronisé :
// clé hors de nuage.js). Format : { v: 1, a: { <id Spotify ou « n:nom normalisé »>: [iso | '', date] } }.
import * as base from './base.js?v=2026.12.18-66';
import { store } from './store.js?v=2026.12.18-66';
import { R } from './rates.js?v=2026.12.18-66';
import { emit, on } from './events.js?v=2026.12.18-66';

const KEY = 'app.cache.origines', V = 1, LOT = 12, PASSES_MAX = 6, REESSAI = 30 * 864e5;
let C = null, ver = 0, memo = null;
const cache = () => C ||= (d => d?.v === V && d.a ? d : { v: V, a: {} })(store.get(KEY, null));
const cleN = nom => 'n:' + base.normaliser(nom);
const spId = x => (typeof x === 'string' && /^[0-9A-Za-z]{22}$/.test(x)) ? x : '';
on('rates', () => { memo = null; });

/** Tous tes titres aimés, sans doublon : tes J'aime, puis tes likes Spotify pas encore devenus des J'aime. */
export function titresAimes() {
  const out = [], vus = new Set(), uris = new Set();
  for (const e of Object.values(R.rates)) if (e?.r === 'like') { vus.add(e.key); if (e.spUri) uris.add(e.spUri); out.push(e); }
  for (const l of R.likes || []) if (l && !vus.has(l.key) && !uris.has(l.uri)) { vus.add(l.key); out.push(l); }
  return out;
}
/** Pays (iso en minuscules) de l'artiste principal du titre ; '' = inconnu ; undefined = pas encore analysé. */
export function origineDe(it) {
  const a = cache().a, id = spId(it?.spArtist), nom = it?.artists?.[0];
  const v = (id && a[id]) || (nom && a[cleN(nom)]);
  return v ? v[0] : undefined;
}
/** Répartition de tes titres aimés par pays : { L: [[iso, n]…] (décroissant), inconnus, enAttente, total }. */
export function paysAimes() {
  if (memo && memo.ver === ver) return memo.r;
  const T = titresAimes(), m = new Map(); let inconnus = 0, enAttente = 0;
  for (const it of T) { const o = origineDe(it); if (o === undefined) enAttente++; else if (!o) inconnus++; else m.set(o, (m.get(o) || 0) + 1); }
  const r = { L: [...m].sort((x, y) => y[1] - x[1]), inconnus, enAttente, total: T.length };
  memo = { ver, r }; return r;
}
/** Pays d'une fiche de la base, ou ''. */
function paysFiche(f) {
  if (!f) return '';
  if (f.pays?.length) return String(f.pays[0]).toLowerCase();
  const v = (f.villes || []).map(x => String(x?.[1] || '').toLowerCase()).filter(Boolean);
  return v[0] && v.filter(x => x === v[0]).length >= 2 ? v[0] : '';
}

let cours = null, passes = 0;
/**
 * Une passe d'analyse (au plus LOT seaux), puis la suivante tant que `continuer()` le permet (profil visible),
 * PASSES_MAX passes par session au plus : le reste attend la prochaine visite. Ne fait rien si tout est connu.
 */
export function analyser(continuer = () => true) {
  if (cours) return cours;
  cours = (async () => {
    const a = cache().a, now = Date.now(), att = new Map();
    for (const it of titresAimes()) {
      const nom = it.artists?.[0]; if (!nom) continue;
      const id = spId(it.spArtist), k = id || cleN(nom), v = a[k];
      if (v && (v[0] || now - v[1] < REESSAI)) continue;
      const o = att.get(k) || { id, nom, k, n: 0 }; o.n++; att.set(k, o);
    }
    if (!att.size) return false;
    const ix = await base.index().catch(() => null); if (!ix?.noms) return false;
    // les artistes que la base ne connaît pas : inconnus tout de suite, sans rien télécharger
    const ids = new Set(); for (const L of Object.values(ix.noms)) for (const r of L) ids.add(r[0]);
    const seaux = new Map();
    for (const o of att.values()) {
      if (!o.id || !ids.has(o.id)) { const r = ix.noms[base.normaliser(o.nom)]?.[0]; if (r) o.id = r[0]; }
      if (!o.id || !ids.has(o.id)) { a[o.k] = ['', now]; continue; }
      const s = base.seau(o.id), g = seaux.get(s) || { s, n: 0, L: [] }; g.n += o.n; g.L.push(o); seaux.set(s, g);
    }
    const lot = [...seaux.values()].sort((x, y) => y.n - x.n).slice(0, LOT);
    for (let i = 0; i < lot.length; i += 3) await Promise.all(lot.slice(i, i + 3).map(async g => {
      const path = `artistes/${g.s}.json`, avant = base.peek(path) !== undefined;
      const f = await base.safe(path); if (!f) return;
      for (const o of g.L) { const p = paysFiche(f.artistes?.[o.id]); a[o.k] = [p, now]; if (o.k !== o.id) a[o.id] = [p, now]; }
      if (!avant) base.oublier(path); // seau lu pour quelques artistes : on ne le garde pas en mémoire
    }));
    store.set(KEY, cache()); ver++; memo = null; emit('origines', {});
    return seaux.size > lot.length;
  })().catch(() => false).finally(() => { cours = null; });
  return cours.then(reste => {
    if (reste && ++passes < PASSES_MAX && continuer()) setTimeout(() => { if (continuer()) analyser(continuer); }, 900);
    return reste;
  });
}
