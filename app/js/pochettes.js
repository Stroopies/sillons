// Pochette manquante (titres de la base compacte, Surprends-moi…) : cherchée à la lecture, sur Spotify si relié, sinon
// sur Deezer, puis posée sur le titre (le disque du lecteur, la barre et l'écran verrouillé la reprennent).
import { on, emit } from './events.js?v=2026.12.17-43';
import { P, current } from './player.js?v=2026.12.17-43';
import { dz, findDz } from './deezer.js?v=2026.12.17-43';
import { spOn, spApi } from './spotify.js?v=2026.12.17-43';

const essayes = new Set();
async function chercher(it) {
  const id = String(it.spUri || '').split(':').pop();
  if (id && spOn()) { try { const t = await spApi('/tracks/' + id); const im = t?.album?.images || []; const u = (im[1] || im[0])?.url; if (u) return u; } catch { } }
  try { const d = it.dz || await findDz(it); if (d) { const t = await dz('/track/' + d, { prio: 0 }); const u = t?.album?.cover_big || t?.album?.cover_medium; if (u) return u; } } catch { }
  return '';
}
on('player', async () => {
  const it = current(); if (!it || it.cover || !it.key || essayes.has(it.key)) return;
  essayes.add(it.key);
  const u = await chercher(it); if (!u) return;
  it.cover = u; for (const x of P.queue || []) if (x && x.key === it.key && !x.cover) x.cover = u;
  if (current()?.key === it.key) emit('player', P);
});
