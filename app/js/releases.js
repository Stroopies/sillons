// Nouvelles sorties chez les artistes que tu suis (liste « follows » de l'ancienne app).
// D'abord la base Spotify (releases.json, 60 derniers jours) pour les artistes suivis qu'elle connaît ;
// Deezer seulement pour les autres (ou si la base est injoignable).
// On compte les sorties (albums, singles, EP) parues depuis ta dernière visite de l'onglet Artistes de l'ancienne
// app (sillons.relSeen), ou depuis 14 jours. Requêtes en basse priorité, résultat gardé 6 h. Sans artiste suivi : rien.
import { store } from './store.js?v=2026.12.17-29';
import { dz } from './deezer.js?v=2026.12.17-29';
import { R } from './rates.js?v=2026.12.17-29';
import * as base from './base.js?v=2026.12.17-29';
import { emit } from './events.js?v=2026.12.17-29';

const KEY = 'app.newRel';
export function cachedCount() {
  const c = store.get(KEY, null), ids = Object.keys(R.follows).sort().join();
  return c && c.ids === ids && Date.now() - c.at < 6 * 36e5 ? c.n : null;
}
export async function countReleases() {
  const F = Object.values(R.follows).slice(0, 40);
  if (!F.length) { emit('releases', 0); return 0; }
  const c = cachedCount(); if (c != null) { emit('releases', c); return c; }
  const since = new Date(store.get('relSeen', 0) || Date.now() - 14 * 864e5).toISOString().slice(0, 10);
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set(); let n = 0, rest = F;
  if (Date.now() - Date.parse(since) < 55 * 864e5) {
    try {
      const [ix, rel] = await Promise.all([base.index(), base.sorties()]);
      if (ix?.noms && rel?.sorties) {
        const ids = new Map(); rest = [];
        for (const a of F) { const h = ix.noms[base.normaliser(a.name)]?.[0]; if (h) ids.set(h[0], a); else rest.push(a); }
        for (const x of rel.sorties) {
          if (!ids.has(x.artiste?.[0]) || !x.date || x.date <= since || x.date > today) continue;
          const k = x.artiste[0] + '|' + base.normaliser(x.nom) + '|' + x.type; if (!seen.has(k)) { seen.add(k); n++; }
        }
      }
    } catch { rest = F; }
  }
  await Promise.all(rest.map(a => dz(`/artist/${a.id}/albums?limit=100&index=0`, { prio: 2 }).then(d => {
    for (const x of d.data || []) { if (!x.release_date || x.release_date <= since || x.release_date > today) continue; const k = a.id + '|' + x.title + '|' + x.record_type; if (!seen.has(k)) { seen.add(k); n++; } }
  }).catch(() => { })));
  store.set(KEY, { at: Date.now(), n, ids: Object.keys(R.follows).sort().join() });
  emit('releases', n); return n;
}
