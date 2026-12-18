// Suite sans fin de la file : sources de secours communes à tous les mondes (voir player.js › refill).
//  1. « dans la lignée » : les artistes proches (réseau Spotify de la base, compact/) des derniers artistes écoutés ;
//  2. Surprends-moi (tes goûts), en dernier recours.
import * as base from './base.js?v=2026.12.18-52';
import { build } from './surprise.js?v=2026.12.18-52';
import { source } from './player.js?v=2026.12.18-52';
import { t as _t } from './i18n.js?v=2026.12.18-52';

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Titres d'artistes proches des derniers artistes écoutés (un titre par artiste), avec la raison. */
export async function voisins(recents, neuf, world = 'accueil') {
  if (!(await base.compactDispo().catch(() => false))) return [];
  const noms = [...new Set(recents.slice().reverse().map(x => x?.artists?.[0]).filter(Boolean))].slice(0, 6);
  if (!noms.length) return [];
  const m = await base.compactParNoms(noms, { max: 3 }).catch(() => null); if (!m?.size) return [];
  const [ids, ix] = await Promise.all([base.compactIds(), base.compactIndex()]); if (!ids) return [];
  const via = new Map(); const ks = [];
  for (const [, { row }] of m) for (const k of row[8] || []) if (!via.has(k)) { via.set(k, row[1]); ks.push(k); }
  const rows = await base.compactParK(shuffle(ks).slice(0, 40), ids);
  const T = new Map();
  for (const t of new Set([...rows.values()].map(o => o.t))) T.set(t, await base.compactTitres(t).catch(() => null));
  const out = [];
  for (const [k, o] of rows) {
    const art = base.compactArtiste(o.row, ids, ix);
    for (const x of T.get(o.t)?.get(k) || []) {
      const it = { ...base.pisteCompact(x, art), cover: art.image || '', world, why: `${_t("Dans la lignée de {0} (artistes proches sur Spotify)", [via.get(k)])}` };
      if (neuf(it)) { out.push(it); break; }
    }
  }
  return out;
}

source('*', async (ctx, { neuf, recents }) => {
  let L = await voisins(recents, neuf, ctx.world).catch(() => []);
  if (L.filter(neuf).length < 5) L = L.concat(await build({ prio: 0 }).catch(() => []));
  return L;
});
source('accueil', () => build({ prio: 0 }));
