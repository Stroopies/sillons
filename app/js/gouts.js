// Les goûts de CET utilisateur, et sa distance à chaque artiste du réseau (compact/).
// La colonne « distance » de compact/ (et le champ « perso » des sorties) est calculée par le robot à partir des
// artistes du compte qui fait tourner le robot : elle ne vaut pas pour les autres utilisateurs. On recalcule donc
// sur l'appareil une distance propre à chacun, en parcourant les « artistes proches » depuis SES artistes :
// suivis, titres aimés, likes Spotify. Sans aucun goût encore, on part des artistes des Top 50 du jour (Monde et pays
// de l'utilisateur), et on le dit.
import * as base from './base.js?v=2026.12.18-51';
import { R } from './rates.js?v=2026.12.18-51';
import { norm } from './util.js?v=2026.12.18-51';
import { on } from './events.js?v=2026.12.18-51';
import { t as _t } from './i18n.js?v=2026.12.18-51';

const region = () => { const r = (navigator.languages || [navigator.language]).map(l => (l || '').split('-')[1]).find(Boolean); return r ? r.toLowerCase() : null; };
export const paysUtilisateur = region;

/** Graines : nom normalisé → { nom, why, w }. Vide si l'utilisateur n'a encore rien noté ni suivi. */
export function graines() {
  const G = new Map(), rej = new Map(), bien = new Set();
  const add = (n, why, w) => { const k = base.normaliser(n); if (!k) return; const o = G.get(k); if (!o) G.set(k, { nom: n, why, w }); else { o.w += w; if (w > 2 && o.why !== why && !o.suivi) o.why = why; } };
  for (const f of Object.values(R.follows)) { add(f.name, _t('que tu suis'), 3); const o = G.get(base.normaliser(f.name)); if (o) o.suivi = true; }
  for (const e of Object.values(R.rates)) for (const a of (e.artists || []).slice(0, 1)) {
    const k = base.normaliser(a);
    if (e.r === 'like') { add(a, _t('que tu aimes'), 2); bien.add(k); } else if (e.r === 'dislike') rej.set(k, (rej.get(k) || 0) + 1);
  }
  for (const l of R.likes) for (const a of (l.artists || []).slice(0, 1)) add(a, _t('que tu as liké sur Spotify'), 1);
  const rejetes = new Set([...rej.keys()].filter(k => !bien.has(k) && !G.get(k)?.suivi));
  return { G, rejetes };
}

let cache = null, sig = '';
on('rates', () => { sig = ''; }); on('follows', () => { sig = ''; });
/**
 * Distances propres à l'utilisateur (BFS sur les proches, jusqu'à 5 pas) dans les tranches données (+ e, d, c).
 * Renvoie { parK: Map k → { d, via (nom de la graine) }, parId: Map idSpotify → d, demarrage: bool, graines }.
 */
export async function distances(tranchesEnPlus = []) {
  const T = [...new Set(['e', 'd', 'c', ...tranchesEnPlus])];
  const { G, rejetes } = graines();
  const s = T.join() + '|' + [...G.keys()].sort().join();
  if (cache && sig === s) return cache;
  if (!(await base.compactDispo().catch(() => false))) return null;
  const ids = await base.compactIds(); if (!ids) return null;
  const rows = new Map();
  for (const t of T) { const f = await base.compactTranche(t).catch(() => null); for (const r of f?.artistes || []) rows.set(r[0], r); }
  const parNom = new Map(); for (const r of rows.values()) if (!parNom.has(r[2])) parNom.set(r[2], r);
  let demarrage = false, src = [...G.entries()].map(([k, o]) => [parNom.get(k), o]).filter(x => x[0]);
  if (!src.length) {   // aucun goût : les artistes des Top 50 du jour (Monde et pays de l'utilisateur)
    demarrage = true;
    const c = await base.classements().catch(() => null), P = c?.pays || {};
    for (const code of ['global', region()]) for (const t of P[code]?.titres || []) for (const a of (t.artistes || []).slice(0, 1)) {
      const r = parNom.get(base.normaliser(a.nom)); if (r && !src.some(x => x[0] === r)) src.push([r, { nom: a.nom, why: `${_t("dans les Top 50 du jour")}`, w: 1 }]);
    }
  }
  const parK = new Map(); let front = [];
  for (const [r, o] of src) { parK.set(r[0], { d: 0, via: o.nom, why: o.why }); front.push(r[0]); }
  for (let d = 1; d <= 5 && front.length; d++) {
    const next = [];
    for (const k of front) { const r = rows.get(k); if (!r) continue; const v = parK.get(k); for (const p of r[8] || []) if (!parK.has(p)) { parK.set(p, { d, via: d === 1 ? v.via : v.via, why: v.why, par: d > 1 ? (rows.get(k)?.[1] || '') : '' }); next.push(p); } }
    front = next;
  }
  const parId = new Map(); for (const [k, v] of parK) { const id = ids.ids?.[k]?.[0]; if (id) parId.set(id, v.d); }
  cache = { parK, parId, demarrage, graines: G, rejetes, rows }; sig = s;
  return cache;
}
