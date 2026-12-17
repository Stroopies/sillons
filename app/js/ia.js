// Musique générée par IA : la liste du robot (ia/liste.json sur la branche donnees, si elle existe) complète
// les artistes IA reconnus et ceux que tu as signalés (voir rates.js › estIA). Format attendu, décrit pour le robot
// dans 10-retours2.md : { "genere_le": "…", "artistes": [[idSpotify, nom, raison], …] }.
import * as base from './base.js?v=2026.12.17-27';
import { IA } from './rates.js?v=2026.12.17-27';
import { emit } from './events.js?v=2026.12.17-27';
import { norm } from './util.js?v=2026.12.17-27';

export async function chargerIA() {
  const m = await base.meta().catch(() => null); if (!m?.ia) return 0;   // le robot l'annonce dans meta.json (« ia »)
  const L = await base.safe(typeof m.ia === 'string' ? m.ia : 'ia/liste.json').catch(() => null);
  if (!L?.artistes?.length) return 0;
  for (const [id, nom] of L.artistes) { if (id) IA.robotIds.add(id); if (nom) IA.robot.add(norm(nom)); }
  emit('rates', {});
  return L.artistes.length;
}
