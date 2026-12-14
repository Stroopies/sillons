// Nouvelles sorties chez les artistes que tu suis (liste « follows » de l'ancienne app).
// On compte les sorties (albums, singles, EP) parues depuis ta dernière visite de l'onglet Artistes de l'ancienne
// app (sillons.relSeen), ou depuis 14 jours. Requêtes en basse priorité, résultat gardé 6 h. Sans artiste suivi : rien.
import { store } from './store.js?v=2026.12.14-2';
import { dz } from './deezer.js?v=2026.12.14-2';
import { R } from './rates.js?v=2026.12.14-2';
import { emit } from './events.js?v=2026.12.14-2';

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
  const seen = new Set(); let n = 0;
  await Promise.all(F.map(a => dz(`/artist/${a.id}/albums?limit=100&index=0`, { prio: 2 }).then(d => {
    for (const x of d.data || []) { if (!x.release_date || x.release_date <= since || x.release_date > today) continue; const k = a.id + '|' + x.title + '|' + x.record_type; if (!seen.has(k)) { seen.add(k); n++; } }
  }).catch(() => { })));
  store.set(KEY, { at: Date.now(), n, ids: Object.keys(R.follows).sort().join() });
  emit('releases', n); return n;
}
