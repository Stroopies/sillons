// Tempo du titre en cours (Deezer donne le BPM de beaucoup de titres) : quand le son ne peut pas être analysé
// (lecteur Spotify, protégé ; extrait sans CORS), le disque des années 2020 d'Hier bat quand même au vrai tempo.
// Ce n'est pas le son lui-même : une pulsation calée sur le BPM et la position de lecture.
import { dz } from './deezer.js?v=2026.12.18-61';
import { P } from './player.js?v=2026.12.18-61';
const BPM = new Map(), enCours = new Set();
const clé = it => it?.key || it?.spUri || (it?.title + '|' + (it?.artists || [])[0]);
async function chercher(it) {
  const k = clé(it); if (!k || BPM.has(k) || enCours.has(k)) return; enCours.add(k);
  try {
    let id = it.dz || (String(it.key || '').startsWith('dz:') ? String(it.key).slice(3) : null);
    if (!id) { const r = await dz('/search/track?limit=1&q=' + encodeURIComponent(`artist:"${(it.artists || [])[0] || ''}" track:"${it.title || ''}"`)); id = r?.data?.[0]?.id; }
    const t = id ? await dz('/track/' + id) : null; BPM.set(k, t?.bpm > 40 && t.bpm < 220 ? t.bpm : 0);
  } catch { BPM.set(k, 0); } finally { enCours.delete(k); }
}
const H = { k: '', ancre: 0 };
/** Niveau 0..1 simulé sur le tempo (null si le tempo n'est pas connu : le disque garde sa respiration lente). */
export function niveauTempo(it) {
  const k = clé(it); if (!k) return null;
  if (!BPM.has(k)) { chercher(it); return null; }
  const bpm = BPM.get(k); if (!bpm) return null;
  const now = performance.now(), pos = (P.t || 0) * 1000;
  if (H.k !== k || Math.abs(now - H.ancre - pos) > 1500) { H.k = k; H.ancre = now - pos; }
  const ph = (((now - H.ancre) / 1000) * bpm / 60) % 1;
  return .12 + .78 * Math.exp(-ph * 6) + .1 * Math.exp(-(((ph + .5) % 1)) * 9);
}
