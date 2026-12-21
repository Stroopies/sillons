// Historique local des lancements (sillons.app.lancements) : chaque source lancée à la main (une radio d'Hier, un pays
// d'Ailleurs, un Top 50, une station de Demain, une playlist, tes J'aime, un artiste…), combien de fois et quand,
// avec un instantané de sa file pour la relancer en un geste depuis l'accueil, au titre où on s'était arrêté.
// Nouvelle clé, ajout seulement : aucun format existant n'est touché. Format :
//   { v: 1, L: [ { k, label, world, ctx, n, at, h: [dates], last, items: [titres allégés] } ] }
import { store } from './store.js?v=2026.12.21-3';
import { on, emit } from './events.js?v=2026.12.21-3';
import { P, current, setQueue } from './player.js?v=2026.12.21-3';
import { norm } from './util.js?v=2026.12.21-3';
import { t as _t, fr, tl, LANGUE } from './i18n.js?v=2026.12.21-3';

const KEY = 'app.lancements', MAX = 14, NIT = 40, NH = 10, DEMI_VIE = 12 * 864e5;
export const cleDe = ctx => (ctx.world || 'profil') + ':' + norm(String(ctx.label || '').replace(ALEA, ''));
const ALEA = /\s*(\(aléatoire\)|·\s*aléatoire)\s*$/i;
/** Lu tel quel, mais chaque entrée reprend sa clé calculée (une même source n'apparaît jamais deux fois). */
function lire() {
  const d = store.get(KEY, null), out = new Map(); if (!d || !Array.isArray(d.L)) return [];
  for (const e of d.L) {
    if (!e || !e.label || !Array.isArray(e.items)) continue;
    const k = cleDe({ label: e.label, world: e.world === 'profil' ? undefined : e.world }), o = out.get(k);
    if (!o) out.set(k, { ...e, k });
    else { o.n = Math.max(o.n || 0, e.n || 0); o.h = [...new Set([...(o.h || []), ...(e.h || [])])].sort((a, b) => b - a).slice(0, NH); if (e.at > o.at) Object.assign(o, { at: e.at, last: e.last, items: e.items, lg: e.lg }); }   // max, pas somme : relire deux fois ne change rien
  }
  return [...out.values()];
}
let L = lire();
let tEcr = null;
const ecrire = (tout = false) => { clearTimeout(tEcr); const f = () => { tEcr = null; store.set(KEY, { v: 1, L }); }; if (tout) f(); else tEcr = setTimeout(f, 800); };

/** Un titre sans ce qui expire (extraits) ni ce qui pèse (objets imbriqués). */
function alleger(it) {
  const o = {};
  for (const [k, v] of Object.entries(it || {})) {
    if (k === 'preview' || v == null || v === '') continue;
    if (Array.isArray(v)) { if (v.every(x => typeof x !== 'object')) o[k] = v.slice(0, 6); }
    else if (typeof v !== 'object' && !(typeof v === 'string' && v.length > 300)) o[k] = v;
  }
  return o;
}
/** Le contexte gardé : ses valeurs simples (pays, année, code du Top 50…), utiles à la suite de la file. */
function ctxSimple(c) { const o = {}; for (const [k, v] of Object.entries(c || {})) if (k !== '_lk' && (typeof v !== 'object' || v === null)) o[k] = v; return o; }

on('lance', ({ ctx, items, i = 0 }) => {
  if (!ctx || !ctx.label || ctx.world === 'accueil' || !items || items.length < 3) return;
  const k = cleDe(ctx), now = Date.now();
  let e = L.find(x => x.k === k);
  if (!e) { e = { k, n: 0, h: [] }; L.push(e); }
  Object.assign(e, { label: String(ctx.label), world: ctx.world || 'profil', ctx: ctxSimple(ctx), n: e.n + 1, at: now, items: items.slice(Math.max(0, i - 4), Math.max(0, i - 4) + NIT).map(alleger), lg: LANGUE });
  e.h = [now, ...(e.h || [])].slice(0, NH); e.last = items[i]?.key || null;
  ctx._lk = k;
  if (L.length > MAX) L = L.sort((a, b) => score(b) - score(a)).slice(0, MAX);
  ecrire(true); emit('lancements', L);
});
// on retient le titre en cours de chaque source, pour « Reprendre » au bon endroit
on('player', () => {
  const k = P.ctx?._lk, it = current(); if (!k || !it) return;
  const e = L.find(x => x.k === k); if (!e || e.last === it.key) return;
  e.last = it.key; e.at = Date.now(); ecrire();
});
addEventListener('pagehide', () => { if (tEcr) ecrire(true); });
// une autre fenêtre (ou la synchro) a écrit : on relit
on('sync', k => { if (k === KEY) { L = lire(); emit('lancements', L); } }); // arrivé d'un autre appareil
addEventListener('storage', ev => { if (ev.key === 'sillons.' + KEY) { L = lire(); emit('lancements', L); } });

/** Fréquence et récence : chaque lancement compte, de moins en moins avec le temps (demi-vie 12 jours). */
export function score(e, now = Date.now()) { return (e.h || [e.at]).reduce((s, t) => s + Math.pow(.5, (now - t) / DEMI_VIE), 0); }
export const lancements = () => L.slice();
export const enCours = () => P.ctx?._lk || null;

/** Titre lisible d'une source : « Tokyo » / « Ailleurs », « Titres likés » / « Playlist ». */
export function nomDe(e) {
  const lab = tl(String(e.label || '').replace(ALEA, '')), p = lab.split(' · ');   // libellé enregistré en français, affiché dans la langue choisie
  if (e.world === 'hier') return { t: lab, s: _t("Hier · radio") };
  if (p.length >= 2) return { t: p.slice(1).join(' · '), s: p[0] };
  return { t: lab, s: { ailleurs: _t("Ailleurs"), aujourdhui: _t("Aujourd’hui"), demain: _t("Demain"), artiste: _t("Artiste") }[e.world] || _t("Ta sélection") };
}

const melange = A => { A = A.slice(); for (let i = A.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [A[i], A[j]] = [A[j], A[i]]; } return A; };
/** Relance une source de l'historique, au titre où on s'était arrêté (ou mélangée si elle l'était). */
export function relancer(k) {
  const e = L.find(x => x.k === k); if (!e?.items?.length) return false;
  // la raison affichée sous le titre (« why ») est écrite dans la langue du moment : on ne la reprend que dans la même langue
  const memeLangue = (e.lg || 'fr') === LANGUE;
  let items = e.items.map(x => ({ ...x, preview: '', ...(memeLangue ? {} : { why: undefined }) }));
  const i0 = Math.max(0, items.findIndex(x => x.key === e.last));
  items = ALEA.test(e.label) ? [items[i0], ...melange(items.filter((_, j) => j !== i0))] : items.slice(i0).concat(items.slice(0, i0));
  setQueue(items, { ctx: { ...e.ctx, label: e.label, world: e.world === 'profil' ? undefined : e.world }, autoplay: true });
  return true;
}
/** Lance une liste toute faite (J'aime, Titres likés) sous un libellé : comptée comme les autres. */
export function lancerListe(items, label) { if (items.length) setQueue(melange(items), { ctx: { label, tout: true }, autoplay: true }); }
