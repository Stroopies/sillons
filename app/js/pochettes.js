// Vraies pochettes partout où c'est possible : un titre affiché sans image (base compacte, Surprends-moi, file
// « À suivre », notes, likes…) voit sa pochette cherchée en arrière-plan — par lots sur Spotify si relié, sinon sur
// Deezer —, gardée en cache local (sillons.app.cache.pochettes, recalculable, non synchronisé), puis l'événement
// « pochettes » redessine les listes. Le titre en cours est servi en premier.
import { on, emit } from './events.js?v=2026.12.18-46';
import { store } from './store.js?v=2026.12.18-46';
import { P, current } from './player.js?v=2026.12.18-46';
import { dz, findDz } from './deezer.js?v=2026.12.18-46';
import { spOn, spApi } from './spotify.js?v=2026.12.18-46';

const CLE = 'app.cache.pochettes', MAX = 6000;
let C = store.get(CLE, null) || {};            // clé du titre → url ('' = cherchée sans succès, retentée après 7 jours)
const essai = new Map(), file = new Map();
let tEcr = 0, tLot = 0, enCours = false;
const garder = () => { clearTimeout(tEcr); tEcr = setTimeout(() => { const k = Object.keys(C); if (k.length > MAX) for (const x of k.slice(0, k.length - MAX)) delete C[x]; store.set(CLE, C); }, 1500); };
const spId = it => { const u = String(it.spUri || it.uri || ''); return /^spotify:track:/.test(u) ? u.split(':').pop() : ''; };

/** Pochette connue d'un titre (la sienne, sinon le cache) ; sinon programme sa recherche et renvoie ''. */
export function pochetteDe(it) {
  if (!it) return '';
  if (it.cover) return it.cover;
  const k = it.key; if (!k) return '';
  const c = C[k]; if (c) return c;
  if (c === '' && Date.now() - (essai.get(k) || 0) < 7 * 864e5) return '';
  if (!file.has(k) && (spId(it) || (it.title && it.artists?.length))) { file.set(k, it); planifier(); }
  return '';
}
const planifier = () => { if (!tLot) tLot = setTimeout(lot, 250); };
async function lot() {
  tLot = 0; if (enCours || !file.size) return; enCours = true;
  try {
    const cur = current()?.key, L = [...file.values()].sort((a, b) => (b.key === cur) - (a.key === cur));
    let trouve = 0;
    // 1) Spotify, 50 titres par requête
    if (spOn()) {
      const S = L.filter(spId).slice(0, 50);
      if (S.length) try {
        const r = await spApi('/tracks?ids=' + S.map(spId).join(','));
        (r?.tracks || []).forEach((t, i) => { const im = t?.album?.images || []; const u = (im[1] || im[0])?.url || ''; const it = S[i]; file.delete(it.key); if (u) { C[it.key] = u; trouve++; } else { C[it.key] = ''; essai.set(it.key, Date.now()); } });
      } catch { }
    }
    // 2) Deezer, un par un (file d'attente de deezer.js), au plus 8 par passage
    for (const it of [...file.values()].sort((a, b) => (b.key === cur) - (a.key === cur)).slice(0, 8)) {
      file.delete(it.key);
      try { const d = it.dz || await findDz(it); const t = d ? await dz('/track/' + d, { prio: it.key === cur ? 0 : 2 }) : null; const u = t?.album?.cover_big || t?.album?.cover_medium || '';
        if (u) { C[it.key] = u; trouve++; } else { C[it.key] = ''; essai.set(it.key, Date.now()); } } catch { }
    }
    if (trouve) { garder(); const c = current(); if (c && !c.cover && C[c.key]) c.cover = C[c.key]; emit('pochettes', {}); }
  } finally { enCours = false; if (file.size) planifier(); }
}
// le titre en cours : sa pochette est posée sur l'objet (disque, barre du bas, écran verrouillé)
on('player', () => { const it = current(); if (!it || it.cover) return; const u = pochetteDe(it); if (u) { it.cover = u; emit('player', P); } });
on('pochettes', () => { const it = current(); if (it && !it.cover && C[it.key]) { it.cover = C[it.key]; emit('player', P); } });
