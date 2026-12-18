// « Surprends-moi » : une file prête dès l'ouverture.
// D'abord la base Spotify du robot (base.js) : tes artistes aimés → leurs artistes proches Spotify (fiche.proches)
// → les titres phares Spotify de ceux-ci (avec l'id Deezer pré-trouvé pour l'extrait) ; plus la radio Spotify de
// tes artistes quand la base en a une. Sans aucune note : le Top 50 Monde Spotify.
// En repli (base injoignable, ou aucun de tes artistes dans la base) : la logique Deezer ci-dessous.
// Logique Deezer reprise des Recommandations de l'ancienne app (buildForYou) : tes artistes aimés (notes récentes
// jusqu'à 3 fois plus) → leurs artistes proches sur Deezer (/artist/{id}/related) → les titres phares de ceux-ci
// (/artist/{id}/top). Sans aucune note : le top mondial Deezer.
// - la file est mise en cache (sillons.app.surprise) et rejouée instantanément à l'ouverture suivante ;
// - une nouvelle file est préparée en arrière-plan pour la prochaine fois ;
// - premier lancement : on prend d'abord les 5 artistes les plus forts pour avoir des titres en ~2 s, puis on complète.
import { store } from './store.js?v=2026.12.18-61';
import { dz, fromDz, WORLD_CHART } from './deezer.js?v=2026.12.18-61';
import { R, alreadyKnown } from './rates.js?v=2026.12.18-61';
import { norm, keysOf } from './util.js?v=2026.12.18-61';
import * as base from './base.js?v=2026.12.18-61';
import { t as _t, LANGUE, LOC } from './i18n.js?v=2026.12.18-61';

const CACHE = 'app.surprise';
// « A et B » dans la langue choisie (Intl.ListFormat), utilisé comme reduce sur la liste des noms
const LF = (() => { try { return new Intl.ListFormat(LOC, { type: 'conjunction' }); } catch { return null; } })();
const et = (acc, x, i, L) => i < L.length - 1 ? acc : (LF ? LF.format(L) : L.join(', '));
const FRESH = 3 * 864e5;
const slimIt = it => ({ key: it.key, dz: it.dz, aid: it.aid, alb: it.alb, title: it.title, artists: it.artists, cover: it.cover, link: it.link, isrc: it.isrc, spUri: it.spUri, spArtist: it.spArtist, ecoutes: it.ecoutes, year: it.year, why: it.why, whyArt: it.whyArt, world: 'accueil' });

/** Tri pondéré au hasard : les mieux notés restent devant le plus souvent, mais l'ordre change à chaque lancement. */
const ALEA = new WeakMap();
const alea = o => { let r = ALEA.get(o); if (r == null) { r = .35 + Math.random() * 1.3; ALEA.set(o, r); } return r; };
const parHasard = k => (a, b) => b[k] * alea(b) - a[k] * alea(a);
const melanger = L => L.map((x, i) => [x, (i + 3) * (.3 + Math.random() * 1.4)]).sort((a, b) => a[1] - b[1]).map(x => x[0]);

/** File gardée de la visite précédente (sans les titres notés depuis). */
export function cached() {
  const c = store.get(CACHE, null);
  // file préparée dans une autre langue : ses raisons (« Parce que tu aimes… ») ne seraient pas traduites, on en refait une
  if (!c || !Array.isArray(c.items) || Date.now() - c.at > FRESH || (c.lg || 'fr') !== LANGUE) return null;
  const L = melanger(c.items.filter(it => !alreadyKnown(it))).map(it => ({ ...it, preview: '' })); // les liens d'extraits expirent : on les redemandera
  return L.length >= 3 ? L : null;
}
export function saveCache(items) { store.set(CACHE, { at: Date.now(), lg: LANGUE, items: items.slice(0, 60).map(slimIt) }); }

/** Poids des artistes d'après tes notes (repris de buildForYou). */
function seedsFromRates() {
  const now = Date.now(), Y2 = 2 * 365.25 * 864e5, w = t => { const age = now - (t || 0); return age < Y2 ? 1 + 2 * (1 - age / Y2) : 0.5; };
  const score = new Map(), label = new Map();
  const add = (name, v) => { const n = norm(name); if (!n) return; score.set(n, (score.get(n) || 0) + v); if (!label.has(n)) label.set(n, name); };
  for (const e of Object.values(R.rates)) { const k = { like: 1, meh: .2, dislike: -1.5 }[e.r] * w(e.at); if (!isFinite(k)) continue; (e.artists || []).forEach((a, i) => add(a, i ? k / 2 : k)); }
  for (const f of Object.values(R.follows)) add(f.name, 2);
  for (const k of Object.keys(R.excl.artists)) score.set(k, -99);
  const seeds = [...score].filter(([, v]) => v > 0).map(([n, v]) => [n, v, v * (.5 + Math.random())]).sort((a, b) => b[2] - a[2]).slice(0, 20).map(([n, v]) => ({ n, v, name: label.get(n) }));
  return { seeds, score };
}

/** Le top mondial Deezer, en secours (une seule requête, gardée 6 h). */
async function chart(prio = 0) {
  const d = await dz(`/playlist/${WORLD_CHART}/tracks?limit=100`, { prio });
  return melanger((d.data || []).map((t, i) => ({ ...fromDz(t), why: `${_t("Top mondial · n° {0}", [i + 1])}`, world: 'accueil' })).filter(it => !alreadyKnown(it)));
}

/** Mélange léger : un titre par artiste d'abord, pour varier le haut de la file. */
function spread(list) {
  const byA = new Map(); for (const it of list) { const a = norm(it.artists[0]); if (!byA.has(a)) byA.set(a, []); byA.get(a).push(it); }
  const out = [], seen = new Set(), L = [...byA.values()];
  for (let r = 0; L.some(l => l[r]); r++) for (const l of L) { const it = l[r]; if (!it) continue; const k = keysOf(it)[0] || it.key; if (seen.has(k)) continue; seen.add(k); out.push(it); }
  return out;
}

/**
 * Construit une file. onPartial(items) est appelé dès qu'une première poignée de titres est prête.
 * prio : 0 quand l'utilisateur attend, 2 pour le préchauffage en arrière-plan.
 */
export async function build(opt = {}) {
  try { const L = await buildBase(opt); if (L && L.length >= 5) return L; } catch (e) { console.warn('Base Spotify indisponible pour Surprends-moi', e.message); }
  return buildDeezer(opt);
}

/** Surprends-moi depuis la base Spotify. Renvoie null si la base ne sait rien de tes goûts. */
async function buildBase({ onPartial } = {}) {
  const { seeds, score } = seedsFromRates();
  const known = n => (score.get(norm(n)) || 0) !== 0;
  if (!seeds.length) { // aucune note : le Top 50 Monde Spotify
    const t = await base.top50('global'); if (!t?.titres?.length) return null;
    const L = melanger(t.titres).map(x => ({ ...base.pisteClassement(x), why: `${_t("Top 50 Monde Spotify · n° {0}", [x.rang])}`, world: 'accueil' })).filter(it => !alreadyKnown(it));
    if (L.length) { saveCache(L); onPartial?.(L); } return L;
  }
  try { const L = await buildCompact({ onPartial, seeds, score, known }); if (L && L.length >= 5) return L; }
  catch (e) { console.warn('Format compact indisponible', e.message); }
  const ix = await base.index(); if (!ix?.noms) return null;
  // tes artistes retrouvés dans la base (nom normalisé du robot)
  const S = seeds.map(s => ({ ...s, hit: ix.noms[base.normaliser(s.name)]?.[0] })).filter(s => s.hit).slice(0, 8);
  if (!S.length) return null;
  const fiches = await base.artistes(S.slice(0, 6).map(s => s.hit[0]), { maxSeaux: 5 });
  // artistes proches, pondérés comme dans les Recos de l'ancienne app (un artiste déjà connu compte moins)
  const rec = new Map();
  for (const s of S) {
    const f = fiches.get(s.hit[0]); if (!f) continue;
    (f.proches || []).forEach(([id, nom], i) => {
      if ((score.get(norm(nom)) || 0) < 0) return;
      let o = rec.get(id); if (!o) { o = { id, nom, score: 0, because: new Map() }; rec.set(id, o); }
      const val = s.v * (1 - i / 25) * (known(nom) ? .25 : 1); o.score += val; o.because.set(s.name, (o.because.get(s.name) || 0) + val);
    });
  }
  const top = [...rec.values()].sort(parHasard('score')).slice(0, 30);
  const out = [], why = o => ("" + _t("Parce que tu aimes") + " ") + [...o.because].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]).reduce(et, '');
  const take = (F, list) => {
    for (const o of list) {
      const f = F.get(o.id); if (!f) continue;
      [...(f.top || [])].sort((a, b) => (b.ecoutes || 0) - (a.ecoutes || 0)).slice(0, 3)
        .forEach((t, i) => { const it = { ...base.pisteTop(f, t), why: why(o), whyArt: [...o.because].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]), fy: o.score * (1 - i * .12), world: 'accueil' }; if (!alreadyKnown(it)) out.push(it); });
    }
  };
  // 1er lot : les proches dont la fiche est dans un seau déjà lu → titres tout de suite
  const F1 = await base.artistes(top.slice(0, 12).map(o => o.id), { maxSeaux: 4 });
  take(F1, top.slice(0, 12));
  let emitted = false;
  if (out.length >= 6) { emitted = true; onPartial?.(spread(out.slice().sort(parHasard('fy')))); }
  // 2e lot : le reste, plus la radio Spotify de tes artistes quand la base l'a
  const [F2, R2] = await Promise.all([base.artistes(top.slice(12).map(o => o.id), { maxSeaux: 4 }), base.radios()]);
  take(F2, top.slice(12));
  for (const s of S) {
    const r = R2?.radios?.[s.hit[0]]; if (!r) continue;
    r.titres.forEach((t, i) => { if (known(t.artistes?.[0]?.[1])) return; const it = { ...base.piste(t), why: `${_t("Radio Spotify de {0}", [r.nom])}`, fy: s.v * .6 * (1 - i / 60), world: 'accueil' }; if (!alreadyKnown(it)) out.push(it); });
  }
  const L = spread(out.sort(parHasard('fy')));
  if (L.length) saveCache(L);
  if (!emitted) onPartial?.(L);
  return L;
}

/**
 * Surprends-moi depuis compact/ (FORMAT.md § 7 bis) : tes artistes retrouvés par nom dans les tranches populaires,
 * leurs proches (numéros k → tranches lues seulement si nécessaire), et 3 titres phares par proche.
 */
async function buildCompact({ onPartial, seeds, score, known }) {
  if (!(await base.compactDispo())) return null;
  const found = await base.compactParNoms(seeds.map(s => s.name), { max: 3 });
  if (!found?.size) return null;
  const S = seeds.map(s => ({ ...s, f: found.get(base.normaliser(s.name)) })).filter(s => s.f).slice(0, 10);
  if (!S.length) return null;
  const [ids, ix] = await Promise.all([base.compactIds(), base.compactIndex()]); if (!ids) return null;
  const rec = new Map();
  for (const s of S) (s.f.row[8] || []).forEach((k, i) => {
    let o = rec.get(k); if (!o) { o = { k, score: 0, because: new Map() }; rec.set(k, o); }
    const val = s.v * (1 - i / 14); o.score += val; o.because.set(s.name, (o.because.get(s.name) || 0) + val);
  });
  const top = [...rec.values()].sort(parHasard('score')).slice(0, 40);
  const rows = await base.compactParK(top.map(o => o.k), ids);
  const tr = new Set([...rows.values()].map(x => x.t));
  const T = new Map(); await Promise.all([...tr].map(async t => T.set(t, await base.compactTitres(t))));
  const out = [];
  for (const o of top) {
    const x = rows.get(o.k); if (!x) continue;
    const a = base.compactArtiste(x.row, ids, ix);
    if ((score.get(norm(a.nom)) || 0) < 0) continue;
    const w = o.score * (known(a.nom) ? .25 : 1), why = ("" + _t("Parce que tu aimes") + " ") + [...o.because].sort((p, q) => q[1] - p[1]).slice(0, 2).map(z => z[0]).reduce(et, '');
    (T.get(x.t)?.get(o.k) || []).forEach((tt, i) => { const it = { ...base.pisteCompact(tt, a), why, whyArt: [...o.because].sort((p, q) => q[1] - p[1]).slice(0, 2).map(z => z[0]), fy: w * (1 - i * .12), world: 'accueil' }; if (!alreadyKnown(it)) out.push(it); });
  }
  const L = spread(out.sort(parHasard('fy')));
  if (L.length) { saveCache(L); onPartial?.(L); }
  return L;
}

async function buildDeezer({ onPartial, prio = 0 } = {}) {
  const { seeds, score } = seedsFromRates();
  if (!seeds.length) { const L = await chart(prio); if (L.length) saveCache(L); onPartial?.(L); return L; }
  const rec = new Map(), ids = new Map(), out = [], tops = new Set();
  let emitted = false;
  const relate = async s => {
    try {
      let id = ids.get(s.n);
      if (!id) { const d = await dz(`/search/artist?limit=3&q=${encodeURIComponent(s.name)}`, { prio }); const hit = (d.data || []).find(x => norm(x.name) === s.n); if (!hit) return; id = hit.id; ids.set(s.n, id); }
      const r = await dz(`/artist/${id}/related?limit=20`, { prio });
      (r.data || []).forEach((ra, i) => {
        const rn = norm(ra.name); if ((score.get(rn) || 0) < 0) return;
        let o = rec.get(rn); if (!o) { o = { id: ra.id, name: ra.name, score: 0, because: new Map() }; rec.set(rn, o); }
        const val = s.v * (1 - i / 25) * (score.has(rn) ? .25 : 1); // un artiste que tu connais déjà compte moins : on veut découvrir
        o.score += val; o.because.set(s.name, (o.because.get(s.name) || 0) + val);
      });
    } catch { }
  };
  const topOf = async (o, p) => {
    if (tops.has(o.id)) return; tops.add(o.id);
    try {
      const d = await dz(`/artist/${o.id}/top?limit=5`, { prio: p });
      const bec = [...o.because].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => x[0]);
      (d.data || []).forEach((t, i) => { const it = { ...fromDz(t), why: ("" + _t("Parce que tu aimes") + " ") + bec.reduce(et, ''), whyArt: bec, fy: o.score * (1 - i * .12), world: 'accueil' }; if (!alreadyKnown(it)) out.push(it); });
      if (!emitted && out.length >= 6 && onPartial) { emitted = true; onPartial(spread(out.slice().sort(parHasard('fy')))); }
    } catch { }
  };
  // 1) les 5 artistes les plus forts, vite
  await Promise.all(seeds.slice(0, 5).map(relate));
  const first = [...rec.values()].sort(parHasard('score')).slice(0, 8);
  await Promise.all(first.map(o => topOf(o, prio)));
  // 2) le reste, plus calmement
  await Promise.all(seeds.slice(5).map(relate));
  const all = [...rec.values()].sort(parHasard('score')).slice(0, 30);
  await Promise.all(all.map(o => topOf(o, Math.max(prio, 1))));
  let L = spread(out.sort(parHasard('fy')));
  if (L.length < 5) { try { L = L.concat(await chart(prio)); } catch { } }
  if (L.length) saveCache(L);
  if (!emitted) onPartial?.(L);
  return L;
}

