// « Surprends-moi » : une file prête dès l'ouverture.
// Logique reprise des Recommandations de l'ancienne app (buildForYou) : tes artistes aimés (notes récentes
// jusqu'à 3 fois plus) → leurs artistes proches sur Deezer (/artist/{id}/related) → les titres phares de ceux-ci
// (/artist/{id}/top). Sans aucune note : le top mondial Deezer.
// - la file est mise en cache (sillons.app.surprise) et rejouée instantanément à l'ouverture suivante ;
// - une nouvelle file est préparée en arrière-plan pour la prochaine fois ;
// - premier lancement : on prend d'abord les 5 artistes les plus forts pour avoir des titres en ~2 s, puis on complète.
import { store } from './store.js?v=2026.12.14-2';
import { dz, fromDz, WORLD_CHART } from './deezer.js?v=2026.12.14-2';
import { R, alreadyKnown } from './rates.js?v=2026.12.14-2';
import { norm, keysOf } from './util.js?v=2026.12.14-2';

const CACHE = 'app.surprise';
const FRESH = 3 * 864e5;
const slimIt = it => ({ key: it.key, dz: it.dz, aid: it.aid, alb: it.alb, title: it.title, artists: it.artists, cover: it.cover, preview: it.preview, link: it.link, isrc: it.isrc, why: it.why, world: 'accueil' });

/** File gardée de la visite précédente (sans les titres notés depuis). */
export function cached() {
  const c = store.get(CACHE, null);
  if (!c || !Array.isArray(c.items) || Date.now() - c.at > FRESH) return null;
  const L = c.items.filter(it => !alreadyKnown(it)).map(it => ({ ...it, preview: '' })); // les liens d'extraits expirent : on les redemandera
  return L.length >= 3 ? L : null;
}
export function saveCache(items) { store.set(CACHE, { at: Date.now(), items: items.slice(0, 60).map(slimIt) }); }

/** Poids des artistes d'après tes notes (repris de buildForYou). */
function seedsFromRates() {
  const now = Date.now(), Y2 = 2 * 365.25 * 864e5, w = t => { const age = now - (t || 0); return age < Y2 ? 1 + 2 * (1 - age / Y2) : 0.5; };
  const score = new Map(), label = new Map();
  const add = (name, v) => { const n = norm(name); if (!n) return; score.set(n, (score.get(n) || 0) + v); if (!label.has(n)) label.set(n, name); };
  for (const e of Object.values(R.rates)) { const k = { like: 1, meh: .2, dislike: -1.5 }[e.r] * w(e.at); if (!isFinite(k)) continue; (e.artists || []).forEach((a, i) => add(a, i ? k / 2 : k)); }
  for (const f of Object.values(R.follows)) add(f.name, 2);
  for (const k of Object.keys(R.excl.artists)) score.set(k, -99);
  const seeds = [...score].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([n, v]) => ({ n, v, name: label.get(n) }));
  return { seeds, score };
}

/** Le top mondial Deezer, en secours (une seule requête, gardée 6 h). */
async function chart(prio = 0) {
  const d = await dz(`/playlist/${WORLD_CHART}/tracks?limit=100`, { prio });
  return (d.data || []).map((t, i) => ({ ...fromDz(t), why: `Top mondial Deezer · n° ${i + 1}`, world: 'accueil' })).filter(it => !alreadyKnown(it));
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
export async function build({ onPartial, prio = 0 } = {}) {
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
      (d.data || []).forEach((t, i) => { const it = { ...fromDz(t), why: 'Parce que tu aimes ' + bec.join(' et '), fy: o.score * (1 - i * .12), world: 'accueil' }; if (!alreadyKnown(it)) out.push(it); });
      if (!emitted && out.length >= 6 && onPartial) { emitted = true; onPartial(spread(out.slice().sort((a, b) => b.fy - a.fy))); }
    } catch { }
  };
  // 1) les 5 artistes les plus forts, vite
  await Promise.all(seeds.slice(0, 5).map(relate));
  const first = [...rec.values()].sort((a, b) => b.score - a.score).slice(0, 8);
  await Promise.all(first.map(o => topOf(o, prio)));
  // 2) le reste, plus calmement
  await Promise.all(seeds.slice(5).map(relate));
  const all = [...rec.values()].sort((a, b) => b.score - a.score).slice(0, 30);
  await Promise.all(all.map(o => topOf(o, Math.max(prio, 1))));
  let L = spread(out.sort((a, b) => b.fy - a.fy));
  if (L.length < 5) { try { L = L.concat(await chart(prio)); } catch { } }
  if (L.length) saveCache(L);
  if (!emitted) onPartial?.(L);
  return L;
}

