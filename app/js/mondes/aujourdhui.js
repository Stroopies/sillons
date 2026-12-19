// Monde Aujourd'hui : « Le Quotidien Sillons » (maquette validée phase2/aujourdhui-final.html, version finale).
// Le journal du jour arrive plié et on le déplie (une fois par édition), puis :
//  - la une, composée d'après les données du jour (règles de la v4 : sortie d'un de tes artistes > montée de plus de
//    5 places > nouveau n° 1 mondial > tour du monde des n° 1), avec ses banques de titres ;
//  - p. 2 la cote des titres : Top 50 Spotify par pays (charts.json, Monde d'abord), supplément saumon = top complet ;
//  - p. 3 les sorties de tes artistes (releases.json), une coupure de presse par sortie, « Toutes les sorties » ;
//  - p. 4 la météo des charts (ouverture de chaque pays au top mondial) et la nécrologie (titres sortis du top) ;
//  - p. 5 les petites annonces : des pépites du réseau d'artistes (compact/), toutes jouables.
// Ni rotative, ni crieur, ni traces de doigts, ni page de jeux (retour du fondateur).
// Tout vient de la base Spotify du robot ; les mouvements (▲▼, nouvelles entrées, nécrologie) se calculent par
// rapport au dernier classement vu sur cet appareil (mémoire locale) : rien n'est inventé.
import { $, $$, esc, ic, motion, norm } from '../util.js?v=2026.12.18-66';
import { store } from '../store.js?v=2026.12.18-66';
import { on } from '../events.js?v=2026.12.18-66';
import { P, current, setQueue, source } from '../player.js?v=2026.12.18-66';
import { R, getRate, estIA } from '../rates.js?v=2026.12.18-66';
import { header } from '../ui/header.js?v=2026.12.18-66';
import { toast } from '../ui/toast.js?v=2026.12.18-66';
import { openLayer, closeLayer } from '../ui/couches.js?v=2026.12.18-66';
import { dz, fromDz } from '../deezer.js?v=2026.12.18-66';
import { lienArtiste } from '../ui/artiste.js?v=2026.12.18-66';
import { distances } from '../gouts.js?v=2026.12.18-66';
import * as base from '../base.js?v=2026.12.18-66';
import { VERSION } from '../version.js?v=2026.12.18-66';
import { spOn, spApi } from '../spotify.js?v=2026.12.18-66';
import { t as _t, fr, tl, LOC, pays, tn } from '../i18n.js?v=2026.12.18-66';
import { CONTINENTS } from './ailleurs-geo.js?v=2026.12.18-66';

for (const href of [new URL('../../css/aujourdhui.css?v=' + VERSION, import.meta.url).href,
  'https://fonts.googleapis.com/css2?family=Abril+Fatface&family=Anton&family=Courier+Prime:wght@400;700&family=IM+Fell+English:ital@0;1&family=Old+Standard+TT:ital,wght@0,400;0,700;1,400&family=Playfair+Display:wght@700;900&display=swap']) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
}
// filtre « encre qui bave » (une seule fois dans la page)
if (!document.getElementById('bleed')) document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="bleed" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="0.35" result="b"/><feComponentTransfer in="b"><feFuncA type="linear" slope="1.35" intercept="-.05"/></feComponentTransfer></filter></svg>`);

const PLSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4l13 8-13 8z"/></svg>';
const idOf = u => String(u || '').split(':').pop();
const big = u => String(u || '').replace('ab67616d00004851', 'ab67616d00001e02');
const img = (u, cls = 'cvimg', alt = '') => u && /^https:/.test(u) ? `<img class="${cls}" src="${esc(big(u))}" alt="${esc(alt)}" loading="lazy">` : `<span class="${cls} cv${1 + (u ? 0 : 3)}"></span>`;
const TYPE = { album: _t("Album"), single: _t("Single"), ep: 'EP', compilation: _t("Compilation") };
const MOIS = ['janv.', _t("févr."), 'mars', 'avr.', 'mai', 'juin', 'juil.', _t("août"), 'sept.', 'oct.', 'nov.', _t("déc.")];
const JOURS = [_t("Dim."), _t("Lun."), _t("Mar."), _t("Mer."), _t("Jeu."), _t("Ven."), _t("Sam.")];
const iso10 = d => d.toISOString().slice(0, 10);
function quand(date) {
  const d = Math.round((Date.parse(iso10(new Date())) - Date.parse(date)) / 864e5);
  return d <= 0 ? _t("aujourd’hui") : d === 1 ? 'hier' : `${_t("il y a {0} jours", [d])}`;
}
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

// ---------------- état ----------------
const DUREES = [[7, _t("7 jours")], [30, _t("30 jours")], [90, _t("3 mois")], [180, _t("6 mois")]];
const J = { duree: store.get('app.auj.duree', 30), cacher: store.get('app.auj.cacher', false), reseau: null, dzRel: null, view: null, charts: null, rels: null, ctry: 'global', sCtry: 'global', une: null, read: new Set(store.get('app.auj.lus', [])), hist: null, pa: null, paBusy: false };
const vis = () => !!J.view?.isConnected && !J.view.hidden && J.view.classList.contains('qj');
// ton pays : la région de la langue du navigateur (fr-BE → be), sinon la France
const pays0 = (() => { const r = (navigator.languages || [navigator.language]).map(l => (l || '').split('-')[1]).find(Boolean); return r ? r.toLowerCase() : 'fr'; })();

// ---------------- mémoire des classements (pour les mouvements et la nécrologie) ----------------
// sillons.app.auj.hist = { jours: { 'AAAA-MM-JJ': { pays: [ids…] } } } : au plus 3 jours, seulement les pays consultés.
function memoire(c) {
  const h = store.get('app.auj.hist', { jours: {} });
  const garder = (code) => {
    const ch = c.pays[code]; if (!ch?.titres?.length || !ch.maj) return;
    const j = h.jours[ch.maj] || (h.jours[ch.maj] = {});
    if (!j[code]) j[code] = ch.titres.map(t => idOf(t.uri));
  };
  for (const code of new Set(['global', pays0, J.ctry, J.sCtry])) garder(code);
  // noms du top mondial : la nécrologie doit pouvoir nommer un titre qui n'est plus dans aucun classement
  const noms = h.noms || {}; for (const t of c.pays.global?.titres || []) noms[idOf(t.uri)] = [t.titre, t.artistes?.[0]?.nom || '', t.uri];
  const vus = new Set(Object.values(h.jours).flatMap(j => j.global || [])); const gardes = Object.fromEntries(Object.entries(noms).filter(([id]) => vus.has(id))); if (Object.keys(gardes).length) h.noms = gardes; else delete h.noms;
  const dates = Object.keys(h.jours).sort().slice(-3); h.jours = Object.fromEntries(dates.map(d => [d, h.jours[d]]));
  store.set('app.auj.hist', h); J.hist = h;
}
/** Classement précédent connu d'un pays (ids), d'un jour antérieur à celui du classement affiché, ou null. */
function avant(code) {
  const ch = J.charts?.pays?.[code]; if (!ch || !J.hist) return null;
  const d = Object.keys(J.hist.jours).filter(x => x < ch.maj && J.hist.jours[x][code]).sort().pop();
  return d ? { date: d, ids: J.hist.jours[d][code] } : null;
}
/** Mouvement d'un titre : 'NOUV', '▲3', '▼2', '=' ou '' si on ne sait pas. */
function mouvement(code, t) {
  const a = avant(code); if (!a) return '';
  const i = a.ids.indexOf(idOf(t.uri)); if (i < 0) return 'NOUV';
  const d = (i + 1) - t.rang; return d > 0 ? '▲' + d : d < 0 ? '▼' + (-d) : '=';
}
const mvHtml = m => !m ? '' : m === 'NOUV' ? `<span class="nw">${_t("NOUV.")}</span>` : `<span class="mv ${m[0] === '▲' ? 'up' : m[0] === '▼' ? 'dn' : 'eq'}">${m}</span>`;

// ---------------- tes artistes ----------------
/** Tes goûts par artiste : suivi, titres aimés, likes Spotify, titres rejetés. */
function tesArtistes() {
  const A = new Map(), ids = new Set();
  const o = n => { const k = base.normaliser(n); if (!k) return null; if (!A.has(k)) A.set(k, { suivi: false, aime: 0, sp: 0, rejet: 0 }); return A.get(k); };
  for (const f of Object.values(R.follows)) { const x = o(f.name); if (x) x.suivi = true; }
  for (const e of Object.values(R.rates)) for (const a of (e.artists || []).slice(0, 1)) { const x = o(a); if (!x) continue; if (e.r === 'like') { x.aime++; if (e.spArtist) ids.add(e.spArtist); } else if (e.r === 'dislike') x.rejet++; }
  for (const l of R.likes) { for (const a of (l.artists || []).slice(0, 1)) { const x = o(a); if (x) x.sp++; } if (l.spArtist) ids.add(l.spArtist); }
  return { A, ids };
}

// ---------------- les sorties ----------------
/**
 * Sorties de la période choisie (7 j à 6 mois), de la plus cohérente avec ton profil à la moins cohérente :
 * artiste suivi > titres aimés > likes Spotify > artistes perso > proximité dans le réseau d'artistes > présence
 * dans les Top 50 du jour ; un artiste dont tu as rejeté des titres sans en aimer recule. La raison courte affichée
 * est l'élément le plus fort. releases.json couvre 60 jours ; au-delà, les albums Deezer de tes artistes suivis.
 */
function sorties() {
  const today = iso10(new Date()), lim = iso10(new Date(Date.now() - J.duree * 864e5));
  const L0 = (J.rels?.sorties || []).concat(J.duree > 60 ? J.dzRel || [] : []).filter(x => x.date && x.date <= today && x.date >= lim);
  const { A, ids } = tesArtistes();
  const enTop = new Map();
  for (const [code, ch] of Object.entries(J.charts?.pays || {})) for (const t of ch.titres || []) for (const a of t.artistes || []) { const id = idOf(a.uri); if (!enTop.has(id)) enTop.set(id, []); if (enTop.get(id).length < 4) enTop.get(id).push(code); }
  const out = [], vu = new Set(), VUS = store.get('app.auj.vus', {});
  for (const x of L0) {
    const [aid, an] = x.artiste || [], k = base.normaliser(an), cle = k + '|' + norm(x.nom); if (vu.has(cle)) continue; vu.add(cle);
    const lus = VUS[x.uri]; if (lus?.length && lus.every(t => getRate(t))) continue;   // article lu et tous ses titres notés
    if (estIA({ artists: [an], spArtist: aid })) continue;   // jamais de musique générée par IA
    const g = A.get(k), d = aid ? J.reseau?.get(aid) : null, pop = aid ? enTop.get(aid) : null, R2 = [];
    if (g?.suivi) R2.push([60, `${_t("Tu suis {0}.", [an])}`]);
    if (g?.aime) R2.push([20 + 8 * (Math.min(g.aime, 5) - 1), `${_t("Tu as aimé {0}.", [g.aime > 1 ? g.aime + (" " + _t("de ses titres") + "") : _t("un de ses titres")])}`]);
    if (g?.sp || ids.has(aid)) R2.push([12 + 2 * Math.min(g?.sp || 1, 5), `${_t("Tu as liké {0} sur Spotify.", [an])}`]);
    if (d === 1) R2.push([10, `${_t("{0} est proche de tes artistes.", [an])}`]); else if (d === 2) R2.push([5, `${_t("{0} est à deux pas de tes goûts.", [an])}`]); else if (d === 3) R2.push([2, `${_t("{0} est à trois pas de tes goûts.", [an])}`]);
    if (pop) R2.push([Math.min(10, 2 * pop.length), `${_t("{0} est dans le Top 50 {1} aujourd’hui.", [an, pop.map(c => c === 'global' ? _t("Monde") : pays(c, J.charts.pays[c]?.nom)).filter(Boolean).slice(0, 3).join(', ')])}`]);
    if (!R2.length) continue;
    let score = R2.reduce((s, r) => s + r[0], 0) + (x.type === 'album' ? 3 : 0) - (Date.parse(today) - Date.parse(x.date)) / 864e5 / J.duree * 5;
    if (g?.rejet && !g.aime && !g.suivi) score -= 50;
    const mien = R2.some(r => r[0] >= 10) && !(g?.rejet && !g.aime && !g.suivi);
    out.push({ ...x, aid, an, mien, tes: !!(g?.suivi || g?.aime || g?.sp || ids.has(aid)), score, why: R2.sort((a, b) => b[0] - a[0])[0][1], tops: pop || [] });
  }
  out.sort((a, b) => b.score - a.score);
  const mines = out.filter(x => x.mien);
  return { toutes: (mines.length >= 3 ? mines : out).slice(0, 40), mines };
}
/** Proximité réseau (distance aux goûts) des artistes des sorties : lignes compactes des tranches utiles. */
async function chargerReseau() {
  if (J.reseau) return;
  const D = await distances().catch(() => null);   // distance propre à cet utilisateur (gouts.js)
  J.reseau = D && !D.demarrage ? D.parId : new Map();
}
/** Au-delà de 60 jours : albums Deezer de tes artistes suivis (la clé « follows » est indexée par id Deezer). */
async function chargerDzRel() {
  if (J.dzRel) return;
  const F = Object.values(R.follows).slice(0, 30), out = [];
  await Promise.all(F.map(async f => {
    const d = await dz(`/artist/${f.id}/albums?limit=25`, { prio: 2 }).catch(() => null);
    for (const al of d?.data || []) out.push({ nom: al.title, uri: 'dz:' + al.id, dzAlbum: al.id, type: al.record_type === 'compile' ? 'compilation' : al.record_type, date: al.release_date, pochette: al.cover_medium, artiste: ['', f.name] });
  }));
  J.dzRel = out;
}
function majSorties() { if (!vis() || !J.charts) return; J.S = sorties(); renderRels(); const n = $('.openAll', J.view); if (n) n.innerHTML = `${_t("Toutes les sorties ({0}) <em>›</em>", [J.S.toutes.length])}`; }

// ---------------- la une ----------------
const BANK = {
  sortie: { kick: _t("Exclusif · tombé {Q}"), h: [_t("{A} frappe encore !"), _t("Il l’a fait : {A} sort « {T} »"), _t("« {T} » : le nouveau {A} est là !")] },
  montee: { kick: _t("Flambée à la Bourse des titres"), h: [_t("+{N} places ! « {T} » s’envole {P}"), _t("{A} : l’ascension folle"), _t("« {T} » grimpe de {N} rangs !")] },
  n1: { kick: _t("Coup de tonnerre au sommet"), h: [_t("{A} détrône {B} !"), _t("Le monde entier chante « {T} »"), _t("{A} prend la tête du monde")] },
  calme: { kick: _t("Tour du monde des n° 1"), h: [_t("Rien ne bouge : la planète retient son souffle"), _t("Calme plat au sommet : tour du monde des n° 1")] },
};
function composerUne(S) {
  // la une est fixée pour toute la journée : noter ses titres ne la fait ni disparaître ni changer
  const jour = iso10(new Date()), sv = store.get('app.auj.une', null);
  if (sv?.jour === jour && sv.une?.g) return habiller(sv.une);
  const day = Math.floor(Date.now() / 864e5), g = J.charts?.pays || {};
  const W = g.global;
  let une = null;
  const s0 = S.mines.find(x => x.tes && (Date.parse(iso10(new Date())) - Date.parse(x.date)) / 864e5 <= 2);
  if (s0) une = { g: 'sortie', v: { A: s0.an, T: s0.nom, Qd: s0.date }, rel: s0 };
  if (!une) { // plus forte montée (Monde, puis ton pays)
    let best = null;
    for (const code of ['global', pays0]) for (const t of g[code]?.titres || []) { const m = mouvement(code, t); if (m[0] === '▲' && +m.slice(1) > 5 && (!best || +m.slice(1) > best.n)) best = { n: +m.slice(1), t, code }; }
    if (best) une = { g: 'montee', v: { A: best.t.artistes?.[0]?.nom, T: best.t.titre, N: best.n, Pc: best.code }, t: best.t, code: best.code };
  }
  if (!une && W?.titres?.[0]) {
    const a = avant('global'), t1 = W.titres[0];
    if (a && a.ids[0] !== idOf(t1.uri)) { const old = (J.hist.jours[a.date].global || [])[0]; const ot = W.titres.find(t => idOf(t.uri) === old); une = { g: 'n1', v: { A: t1.artistes?.[0]?.nom, B: ot?.artistes?.[0]?.nom || _t("l’ancien n° 1"), T: t1.titre }, t: t1 }; }
  }
  if (!une) une = { g: 'calme', v: {} };
  if (une.v.T) une.v.T = base.titreLisible(une.v.T);
  // titre du jour tiré de la banque ; trop long pour une manchette (titres à rallonge) : la variante la plus courte
  const H = BANK[une.g].h.map(f => remplirUne(f, une.v)); let hi = day % H.length;
  if (H[hi].length > 58) hi = H.reduce((m, x, i) => x.length < H[m].length ? i : m, 0);
  une.hi = hi; delete une.kick; delete une.hl;
  // on garde les ingrédients (genre, n° de titre, artistes, date, pays), jamais le texte : chaque appareil l'écrit dans sa langue
  store.set('app.auj.une', { jour, une, t: Date.now() }); // t : heure du choix (synchro : la une choisie la première dans la journée l’emporte)
  return habiller(une);
}
const remplirUne = (f, v) => f.replace(/\{(\w)\}/g, (_, k) => v[k] ?? '');
/** Textes de la une dans la langue choisie, à partir de ses ingrédients (aussi pour une une enregistrée par une version plus ancienne). */
function habiller(u) {
  const b = BANK[u.g] || BANK.calme, v = { ...(u.v || {}) };
  const qd = v.Qd || u.rel?.date; if (qd) v.Q = quand(qd);
  const pc = v.Pc || u.code; if (u.g === 'montee' && pc) v.P = pc === 'global' ? _t("dans le monde") : _t('en {0}', [nomC(pc)]);
  const H = b.h.map(f => remplirUne(f, v)); let hi = u.hi;
  if (hi == null || !H[hi]) { hi = Math.floor(Date.now() / 864e5) % H.length; if (H[hi].length > 58) hi = H.reduce((m, x, i) => x.length < H[m].length ? i : m, 0); }
  return { ...u, v, kick: remplirUne(b.kick, v), hl: H[hi] };
}
function tourDuMonde() {
  const g = J.charts?.pays || {};
  return ['global', pays0, 'br', 'jp', 'ng', 'kr', 'us'].filter((c, i, a) => g[c]?.titres?.[0] && a.indexOf(c) === i).slice(0, 4).map(c => ({ c, nom: c === 'global' ? _t("Monde") : g[c].nom, t: g[c].titres[0] }));
}

// ---------------- rendu ----------------
export function renderAujourdhui(view) {
  J.view = view; view.removeAttribute('style'); delete view.dataset.c; delete view.dataset.e;
  view.className = 'view qj w-auj';
  view.innerHTML = `${header({ titre: _t("Aujourd’hui"), monde: 'aujourdhui' })}<div class="feed"><p class="loadp">${_t("L’édition du jour sort des presses…")}</p></div><div class="hint"><span>${_t("Touche le journal pour le déplier")}</span></div>`;
  (async () => {
    const [c, r] = await Promise.all([base.classements(), base.sorties()]);
    if (!vis()) return;
    if (!c?.pays) { $('.feed', view).innerHTML = `<div class="paper"><p class="loadp">${_t("Le journal n’a pas pu être livré (réseau ?).")}</p><p style="text-align:center"><button type="button" class="pill" data-retry>${_t("Réessayer")}</button></p></div>`; $('[data-retry]', view).onclick = () => renderAujourdhui(view); return; }
    for (const [code, ch] of Object.entries(c?.pays || {})) if (ch && code !== 'global') ch.nom = pays(code, ch.nom);   // noms de pays dans la langue choisie
    J.charts = c; J.rels = r || { sorties: [] };
    if (!c.pays[pays0]) J.ctry = 'global';
    memoire(c);
    dessiner();
  })();
}

function dessiner() {
  const v = J.view, S = sorties(); J.S = S; J.une = composerUne(S);
  const d = new Date(), edition = 'auj-' + iso10(d), plie = store.get('app.auj.deplie', '') !== edition;
  const W = J.charts.pays.global, meteo = meteoCharts();
  const premier = store.get('app.auj.premier', null) || (store.set('app.auj.premier', iso10(d)), iso10(d));
  const numero = 1 + Math.round((Date.parse(iso10(d)) - Date.parse(premier)) / 864e5);
  $('.feed', v).innerHTML = `
  <article class="paper${plie ? ' folded' : ' open'}" aria-label="${_t("Le Quotidien Sillons du {0}", [d.toLocaleDateString(LOC, { day: 'numeric', month: 'long' })])}">
    <div class="unebox">
      <div class="top" ${plie ? 'role="button" tabindex="0" aria-label="Déplier le journal"' : ''}>
        <div class="mhead">
          <div class="ear"><small>${_t("Météo des charts")}</small><b>${meteo[0] ? meteo[0].temp + '°' : '–'}</b><i>${meteo[0] ? esc(meteo[0].nom) + (" " + _t("au beau fixe") + "") : _t("en attente")}</i></div>
          <div class="mt"><small>${_t("Le Quotidien")}</small><span class="name ink">${_t("SILLONS")}</span></div>
          <div class="ear"><small>${_t("Prix")}</small>${_t("<b>30 s</b><i>d’écoute, pas un sou</i>")}</div>
        </div>
        <div class="dline"><span>N° ${numero}</span><span>${_t("Édition du jour")}</span><span>${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}</span></div>
        <div class="devise">${_t("« Tout ce qui tourne, tout ce qui sort, imprimé pour toi seul »")}</div>
        <div class="unehead"><div class="kick">${esc(J.une.kick)}</div><h1 class="hl ink">${esc(typo(J.une.hl))}</h1><div class="stamp ustamp" ${J.une.g === 'sortie' ? '' : 'hidden'}>${_t("EXCLUSIF")}</div></div>
      </div>
      <div class="flapwrap"><div class="flap"><div class="uvis">${uneVisuel()}</div></div></div>
    </div>
    <div class="rest">
      <nav class="somm" aria-label="${_t("Sommaire")}">${_t("<b>Sommaire</b>")}
        <button type="button" data-p="p2"><span>p. 2</span>${_t("Ce qui tourne")}</button><button type="button" data-p="p3"><span>p. 3</span>${_t("Sorties")}</button><button type="button" data-p="p4"><span>p. 4</span>${_t("Météo, nécro")}</button><button type="button" data-p="p5"><span>p. 5</span>${_t("Annonces")}</button></nav>
      <section class="qp qp2" aria-label="${_t("Page 2, ce qui tourne")}"><div class="folio p2">${_t("Page 2 · Ce qui tourne")}</div>
      <button type="button" class="shb openTop" aria-label="${_t("Ouvrir la cote complète, le top 50")}"><span class="sh">${_t("La cote des titres")} <small>${_t("Top 50 Spotify")}</small></span><em>›</em></button>
      <div class="idx">${indice()}</div>
      <div class="ctabs cTabs" role="group" aria-label="${_t("Classement par pays")}"></div>
      <div class="cOpts"><button type="button" class="cAlea"><i aria-hidden="true">⤮</i> ${_t("Écouter ce top au hasard")}</button>
      <button type="button" class="cacher" role="switch" aria-checked="${J.cacher}"><i aria-hidden="true">${_t("</i>Cacher les titres que j’ai déjà notés")}</button></div>
      <ol class="rows cRows"></ol>
      <button type="button" class="morel openTop">${_t("La cote complète : le top 50 <em>›</em>")}</button>
      <div class="cExtra" hidden><div class="cxh">${_t("Et ailleurs aujourd’hui")} <small>${_t("les têtes des autres pays")}</small></div><ol class="rows cxRows" aria-label="${_t("Titres en tête dans d’autres pays")}"></ol></div></section>
      <section class="qp qp3" aria-label="${_t("Page 3, les sorties")}"><div class="folio p3">${_t("Page 3 · {0}", [S.mines.length ? _t("Les sorties de tes artistes") : _t("Les sorties du moment")])}</div>
      <div class="durees" role="group" aria-label="${_t("Période des sorties")}"><span>${_t("Sorties des")}</span>${DUREES.map(([n, l]) => `<button type="button" data-d="${n}" aria-pressed="${n === J.duree}">${l}</button>`).join('')}</div>
      <div class="rcols rCols"></div>
      <button type="button" class="morel openAll">${_t("Toutes les sorties ({0}) <em>›</em>", [S.toutes.length])}</button></section>
      <section class="qp qp4" aria-label="${_t("Page 4, météo et carnet")}"><div class="folio p4">${_t("Page 4 · Météo des charts · Carnet")}</div>
      <div class="meteo"><div class="sh">${_t("Météo des charts")} <small>${_t("le monde, pays par pays")}</small></div>
        <p class="mleg">${_t("La température d’un pays, c’est la part de son top 50 qu’on retrouve dans le top mondial. <b>☀ Chaud</b> : il écoute comme le reste du monde. <b>❄ Froid</b> : il a ses propres tubes, sa scène locale. Touche un pays pour voir son classement.")}</p>
        <div class="mmap">${mmap(meteoCharts(9), meteo)}</div>
        ${meteoCharts(999, true).length > 9 ? `<button type="button" class="mTous">${_t("Voir la météo des {0} pays", [meteoCharts(999, true).length])} ›</button>` : ''}
        <p>${_t("<b>Bulletin :</b> {0}", [esc(bulletin(meteo))])}</p></div>
      <div class="necro"><div class="cr" aria-hidden="true">✝ ✝ ✝</div><h3>${_t("Ils quittent le top")}</h3><div class="intro">${_t("Leurs auditeurs ont la douleur de vous faire part de leur sortie du classement mondial.")}</div><div class="nList">${necro()}</div></div></section>
      <section class="qp qp5" aria-label="${_t("Page 5, petites annonces")}"><div class="folio p5">${_t("Page 5 · Petites annonces")}</div>
      <div class="pa pList"><p class="empty">${_t("Les annonces arrivent…")}</p></div>
      <div class="recl"><small>${_t("Réclame")}</small>${_t("<b>Pastilles Refrain</b>")}<p>${_t("Souveraines contre l’air qui reste coincé dans la tête. Une pastille, un nouveau titre, et c’est fini.")}</p><div class="bx" aria-hidden="true"></div><p style="font:italic 400 12px var(--f-old)">${_t("En vente chez tous les disquaires imaginaires.")}</p></div>
      <button type="button" class="coupon">${_t("<b>Bon à découper : abonnement à vie</b>Prix : 0 F. Tes données restent chez toi. Découpe selon le pointillé.")}</button></section>
      <div class="colo">${_t("Imprimé {0} h {1} d’après les classements Spotify du {2}.<br>Tirage : 1 exemplaire, le tien. Ne pas jeter sur la voie publique.", [d.getHours(), String(d.getMinutes()).padStart(2, '0'), J.charts.pays.global?.maj || '—'])}</div>
    </div>
    <i class="ombre loin" aria-hidden="true"></i><i class="ombre pres" aria-hidden="true"></i><i class="pli" aria-hidden="true"></i>
  </article>
  <button type="button" class="rejouer">${_t("↻ Rejouer l’arrivée du journal")}</button>`;
  renderCote(); renderRels(); bind();
  if (plie) arrivee($('.paper', v));
  requestAnimationFrame(fitHl); document.fonts?.ready.then(fitHl); setTimeout(fitHl, 400);
  // la place libre de la cote dépend de la hauteur réelle des colonnes voisines (images, polices, annonces chargées
  // après coup) : on la remesure dès qu'elles changent de taille, une fois par image
  J.ro?.disconnect(); let roT = 0;
  J.ro = new ResizeObserver(() => { if (roT || !vis()) return; roT = requestAnimationFrame(() => { roT = 0; equilibrer(); }); });
  for (const e of $$('.flapwrap, .somm, .qp3, .qp4, .top', v)) J.ro.observe(e);
  annonces();
  chargerReseau().then(majSorties).catch(() => { });
  if (J.duree > 60) chargerDzRel().then(majSorties).catch(() => { });
}
/** Typographie française : espace insécable avant « ! ? : ; » et à l'intérieur des guillemets (jamais de signe seul en début de ligne). */
const typo = t => String(t || '').replace(/\s+([!?:;»])/g, '\u00a0$1').replace(/«\s+/g, '«\u00a0');
/** Journal posé en grand (ordinateur) : largeur réelle du monde ≥ 760 (même palier que le CSS). */
const large = () => !!J.view && ($('.feed', J.view)?.clientWidth || 0) >= 760;
function fitHl() {
  const h = J.view && $('.hl', J.view); if (!h || !h.offsetWidth) return;
  if (large()) {
    // ordinateur : la manchette est bornée par la largeur ET la hauteur visibles (on doit voir la une, sa photo et le
    // début de la cote dès l'ouverture), et rapetisse avec la longueur du titre, comme dans un vrai journal.
    // Recherche dichotomique : 6 à 7 mises en page au lieu d'une par pas de 2 px.
    const n = h.textContent.length, k = n <= 22 ? 1 : n <= 34 ? .9 : n <= 48 ? .8 : .7;
    const haut = Math.max(110, innerHeight * .2), lmax = n <= 30 ? 2 : 3;
    const ok = s => { h.style.fontSize = s + 'px'; const l = Math.round(h.scrollHeight / (s * .98)); return h.scrollWidth <= h.clientWidth + 1 && l <= lmax && l * s * .98 <= haut; };
    let lo = 30, hi = Math.round(clamp(Math.min(h.clientWidth * .1 * k, innerHeight * .13), 40, 150));
    if (ok(hi)) lo = hi; else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(m)) lo = m; else hi = m; }
    h.style.fontSize = lo + 'px';
  } else {
    const desk = matchMedia('(min-width:1100px)').matches;
    // la manchette grandit avec la largeur de la une (grands écrans : jusqu'à 150 px)
    let s = Math.round(clamp(h.clientWidth * .095, desk ? 84 : 64, 150));
    while (s > 26) { h.style.fontSize = s + 'px'; const lines = Math.round(h.scrollHeight / (s * .98)); if (h.scrollWidth <= h.clientWidth + 1 && lines <= (s <= 34 ? 4 : 3)) break; s -= 2; }
  }
  const p = h.closest('.paper.folded'); if (p && !p.getAnimations().length) poser(p);
  equilibrer();
}
let rzT = 0;
addEventListener('resize', () => { if (!vis() || rzT) return; rzT = requestAnimationFrame(() => { rzT = 0; surResize(); }); });
function surResize() { fitHl(); if (J.S?.toutes.length && $('.rCols', J.view) && $$('.rCols .rart', J.view).length !== Math.min(nbUne(), J.S.toutes.length)) renderRels(); if (J.charts && $('.cRows', J.view) && $$('.cRows li[data-i]:not(.plus)', J.view).length !== nbVar('--qj-nc', 5) && $$('.cRows li[data-i]', J.view).length) renderCote(); else equilibrer(); }

function uneVisuel() {
  const u = J.une;
  let fig, deck;
  if (u.g === 'sortie') {
    const r = u.rel;
    fig = `<figure style="margin:0"><div class="pic tram">${img(r.pochette, 'cvimg', ("" + _t("Pochette de") + " ") + r.nom)}<span class="nouv">${_t("NOUVEAU")}</span></div><figcaption>${_t("La pochette de « {0} ».", [esc(r.nom)])}</figcaption></figure>`;
    deck = `${_t("{0} sorti {1} : « {2} ». {3} Notre envoyé spécial raconte.", [TYPE[r.type] || _t("Sortie"), quand(r.date), r.nom, r.why])}`;
  } else if (u.g === 'montee' || u.g === 'n1') {
    const t = u.t;
    fig = `<figure style="margin:0"><div class="pic tram">${img(t.pochette, 'cvimg', ("" + _t("Pochette de") + " ") + t.titre)}</div><figcaption>« ${esc(t.titre)} », ${esc(t.artistes?.[0]?.nom || '')}.</figcaption></figure>`;
    deck = u.g === 'montee' ? `${_t("« {0} » gagne {1} places {2}, et pointe au {3}e rang. {4} d’écoutes au compteur.", [t.titre, u.v.N, u.v.P, t.rang, base.ecoutesTxt(t.ecoutes)])}` : `${_t("« {0} » passe en tête du classement mondial Spotify, devant {1}. {2} d’écoutes.", [t.titre, u.v.B, base.ecoutesTxt(t.ecoutes)])}`;
  } else {
    const T = tourDuMonde();
    fig = `<figure style="margin:0"><div class="pic"><div class="g4">${T.map(x => `<div><small>${esc(x.nom)}</small><b>${esc(x.t.titre)}</b><span>${esc(x.t.artistes?.[0]?.nom || '')}</span>${img(x.t.pochette, 'cvimg', '')}</div>`).join('')}</div></div><figcaption>${_t("Les n° 1 du jour.")}</figcaption></figure>`;
    deck = _t("Pas de nouvelle sortie chez tes artistes, pas de montée éclair : on en profite pour faire le tour des n° 1 de la planète.");
  }
  return fig + `<div><p class="deck">${esc(deck)}</p><button type="button" class="more lireUne">${_t("Lire l’article ›")}</button></div>`;
}

// p. 2 : la cote
function ongletsPays(sel) {
  const g = J.charts.pays, P0 = store.get('app.passeport', {});
  const L = [...new Set(['global', pays0, ...Object.keys(P0), 'us', 'gb', 'br', 'jp', 'kr', 'ng', 'es', 'de'])].filter(c => g[c]).slice(0, 9);
  if (!L.includes(sel)) L.push(sel);
  // noms dans la langue choisie, triés selon elle (avant : noms du robot en français, triés à la française)
  const autres = Object.keys(g).filter(c => !L.includes(c)).sort((a, b) => nomC(a).localeCompare(nomC(b), LOC));
  return L.map(c => `<button type="button" data-c="${c}" aria-pressed="${c === sel}">${esc(nomC(c))}</button>`).join('')
    + (autres.length ? `<button type="button" class="cAutre" data-index aria-haspopup="dialog">${_t("Autres pays")} <b>${autres.length}</b><span aria-hidden="true">▾</span></button>` : '');
}
function ligne(code, t, i, grand, pays) {
  const it = pisteDe(code, t), r = getRate(it)?.r, cur = current()?.key === it.key;
  return `<li tabindex="0" data-c="${code}" data-i="${i}" class="${r ? 'rated-' + r : ''}${cur ? ' playing' : ''}" aria-label="${_t("{0}, {1}, {2}{3}. Écouter", [t.rang, esc(t.titre), esc(it.artists.join(', ')), pays ? ("" + _t(", Top 50") + " ") + esc(nomC(code)) : ''])}"><span class="rk">${t.rang}</span>${grand ? img(t.pochette, 'cv cvimg') : ''}<div style="min-width:0"><b>${esc(base.titreLisible(t.titre))}</b><span class="ar">${it.artists.map((a, j) => lienArtiste(a, j === 0 ? { sp: it.spArtist || '' } : {})).join(', ')}</span></div><div style="text-align:right">${pays ? `<span class="pz">${esc(nomC(code))}</span>` : mvHtml(mouvement(code, t))}${grand && t.ecoutes ? `<span class="ec">${base.ecoutesTxt(t.ecoutes)}</span>` : ''}</div></li>`;
}
const nomC = code => code === 'global' ? _t("Monde") : pays(code, J.charts.pays[code]?.nom || code);
function pisteDe(code, t) {
  return { ...base.pisteClassement(t), world: 'aujourdhui', why: `${_t("Top 50 {0} · n° {1}{2}", [nomC(code), t.rang, t.ecoutes ? ' · ' + base.ecoutesTxt(t.ecoutes) + (" " + _t("d’écoutes") + "") : ''])}` };
}
function renderCote() {
  const v = J.view; $('.cTabs', v).innerHTML = ongletsPays(J.ctry);
  const T = J.charts.pays[J.ctry]?.titres || [];
  const ok = T.map((t, i) => [t, i]).filter(([t]) => !estIA(pisteDe(J.ctry, t)) && (!J.cacher || !getRate(pisteDe(J.ctry, t))));
  const grand = large(), vis5 = ok.slice(0, nbVar('--qj-nc', 5));
  J.coteReste = grand ? ok.slice(vis5.length) : [];
  $('.cRows', v).innerHTML = vis5.map(([t, i]) => ligne(J.ctry, t, i, grand)).join('') || `<li class="empty">${_t("Tu as déjà noté tous ces titres.")}</li>`;
  $('.cacher', v)?.setAttribute('aria-checked', J.cacher);
  equilibrer();
}
/** Ordinateur : la colonne de la cote s'étire sur la hauteur des colonnes voisines ; on mesure la place réellement
 *  libre sous « La cote complète » et on la remplit : d'abord les titres suivants du top (filtre « notés » compris),
 *  puis, si le top est épuisé, les têtes des autres pays (bloc « Et ailleurs »). Jamais de blanc sous la cote. */
function equilibrer() {
  const v = J.view, p2 = v && $('.paper.open .qp2', v), ol = p2 && $('.cRows', p2);
  if (!ol || !large()) return;
  // repartir de la base (la colonne voisine a pu raccourcir) : retirer les titres ajoutés et le bloc d'appoint
  const extra = $$('li.plus', ol); if (extra.length) { J.coteReste = extra.map(li => [J.charts.pays[li.dataset.c]?.titres?.[+li.dataset.i], +li.dataset.i]).filter(x => x[0]).concat(J.coteReste || []); extra.forEach(li => li.remove()); }
  const cx = $('.cExtra', p2), cxo = cx && $('.cxRows', cx); if (cx) { cx.hidden = true; cxo.innerHTML = ''; }
  const li = $('li[data-i]', ol), fin = $('.morel', p2); if (!fin) return;
  const libre = () => p2.getBoundingClientRect().bottom - fin.getBoundingClientRect().bottom - 8;
  const h = li?.offsetHeight || 52;
  const n = Math.min(J.coteReste?.length || 0, Math.floor(libre() / h));
  if (n > 0) ol.insertAdjacentHTML('beforeend', J.coteReste.splice(0, n).map(([t, i]) => ligne(J.ctry, t, i, true).replace('class="', 'class="plus ')).join(''));
  if (J.coteReste?.length || !cx || libre() < h * 2) return;
  // top épuisé : les têtes des autres pays, à tour de rôle (n° 1 de chacun, puis n° 2…), sans doublon ni titre noté caché
  cx.hidden = false; const m = Math.floor((libre() - cx.offsetHeight) / h); if (m <= 0) { cx.hidden = true; return; }
  const g = J.charts.pays, vu = new Set((g[J.ctry]?.titres || []).map(t => idOf(t.uri)));
  const C = [...new Set([pays0, ...Object.keys(store.get('app.passeport', {})), 'global', 'us', 'gb', 'br', 'jp', 'kr', 'ng', 'es', 'de', 'mx', 'it', 'in', ...Object.keys(g)])].filter(c => c !== J.ctry && g[c]?.titres?.length);
  const L = [];
  for (let r = 0; r < 50 && L.length < m; r++) for (const c of C) {
    const t = g[c].titres[r]; if (!t || vu.has(idOf(t.uri))) continue;
    const it = pisteDe(c, t); if (estIA(it) || (J.cacher && getRate(it))) continue;
    vu.add(idOf(t.uri)); L.push(ligne(c, t, r, true, true)); if (L.length >= m) break;
  }
  if (L.length) cxo.innerHTML = L.join(''); else cx.hidden = true;
}
function indice() {
  const W = J.charts.pays.global; const tot = (W?.titres || []).reduce((s, t) => s + (t.ecoutes || 0), 0);
  const a = avant('global'), entrees = a ? W.titres.filter(t => !a.ids.includes(idOf(t.uri))).length : null;
  return `<span>${_t("Indice<br>Sillons 50")}</span><svg viewBox="0 0 160 26" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="#1B1714" stroke-width="1.5" points="${(W?.titres || []).slice(0, 16).map((t, i) => `${i * 10.6},${(24 - Math.min(22, Math.log10(Math.max(10, t.ecoutes || 10)) * 2.2)).toFixed(1)}`).join(' ')}"/></svg><b>${base.ecoutesTxt(tot)}</b>`
    + (entrees != null ? `<span class="ne">${_t("{0} nouvelles entrées depuis {1}", [entrees, a.date])}</span>` : '');
}
// supplément saumon
let wraps = {};
function surcouche(nom, html) {
  if (!wraps[nom]) {
    const w = document.createElement('div'); w.className = 'qj q-wrap'; w.hidden = true; w.dataset.lateral = '1';
    // la couche reste affichée le temps de sa sortie (couches.js ne la masque pas) : on la masque à la fin du mouvement ;
    // toute fermeture (✕, fond, Échap, changement d'écran) passe par closeLayer, qui retire « on » : on la surveille
    w.dataset.keep = '1'; new MutationObserver(() => { if (!w.classList.contains('on')) sortie(w); }).observe(w, { attributes: true, attributeFilter: ['class'] });
    // clic/toucher hors du contenu (voile, table, marges du défilement) = Échap ; seulement si le geste a commencé
    // et fini dehors, sans glisser ni sélection de texte (un glisser commencé dans l'article ne ferme rien)
    let d0 = null;
    const dehors = t => t instanceof Element && !!t.closest('.ov') && !t.closest('.x') && !!t.closest('.dim,.fond,.scroll,.ov') && !t.closest('.scroll>*');
    w.addEventListener('pointerdown', e => { d0 = e.isPrimary && e.button === 0 && dehors(e.target) ? { x: e.clientX, y: e.clientY } : null; });
    w.addEventListener('click', e => {
      const ok = d0 && dehors(e.target) && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 10 && !String(getSelection?.() || '');
      d0 = null; const ov = $('.ov', w);
      if (ok && w.classList.contains('on') && ov && !ov.dataset.sort) { e.stopPropagation(); fermer(w); }
    }, true);
    document.body.appendChild(w); wraps[nom] = w;
  }
  const w = wraps[nom]; w.innerHTML = html; return w;
}
function ouvrir(w, from) {
  const ov = $('.ov', w); w._src?.classList.remove('decoupe'); w._src = srcDe(from); w.hidden = false; ov.classList.add('on'); openLayer(w, from);
  $('.scroll', ov).scrollTop = 0;
  $('.x', ov).onclick = () => fermer(w); $('.dim', ov).onclick = () => fermer(w);
  entree(ov);
}
function fermer(w, vite) { if (vite) w._vite = true; closeLayer(w); if (vite) sortie(w); }
/** Page spéciale : la météo de tous les pays, du plus chaud au plus froid ; un pays ouvre son classement dans le supplément. */
function ouvrirMeteo(from) {
  const L = meteoCharts(999, true).sort((a, b) => b.temp - a.temp);
  const w = surcouche('meteo', `<div class="ov meteoP" role="dialog" aria-modal="true" aria-label="${_t("Météo des charts")}"><div class="dim"></div><div class="scroll"><div class="sheetx">
    <div class="kicker" style="text-align:center;font:500 12px/1.3 var(--f-type);letter-spacing:.14em;text-transform:uppercase">${_t("Page spéciale")}</div>
    <h2>${_t("Météo des charts")}</h2><div class="sub">${_t("{0} pays, du plus chaud au plus froid", [L.length])}</div>
    <p class="mleg">${_t("La température d’un pays, c’est la part de son top 50 qu’on retrouve dans le top mondial. <b>☀ Chaud</b> : il écoute comme le reste du monde. <b>❄ Froid</b> : il a ses propres tubes, sa scène locale. Touche un pays pour voir son classement.")}</p>
    <div class="meteo"><div class="mmap tous">${mmap(L)}</div></div></div></div>
    <button type="button" class="x" aria-label="${_t("Fermer")}">✕</button></div>`);
  ouvrir(w, from);
  // un pays : la page météo se range, puis le supplément sort de sous le journal comme d'habitude (depuis « La cote complète »)
  w.onclick = e => { const mp = e.target.closest('[data-mp]'); if (!mp) return; J.sCtry = mp.dataset.mp; memoire(J.charts); fermer(w, true); ouvrirSupp(depuisCote()); };
}
/** Le bouton « La cote complète » du journal : le point de départ habituel du supplément. */
const depuisCote = () => (J.view && $('.openTop', J.view)) || null;
function ouvrirSupp(from) {
  const w = surcouche('supp', `<div class="ov supp" role="dialog" aria-modal="true" aria-label="${_t("La cote complète, top 50")}"><div class="dim"></div><div class="scroll"><div class="sheetx">
    <div class="kicker" style="text-align:center;color:#5a4334;font:500 12px/1.3 var(--f-type);letter-spacing:.14em;text-transform:uppercase">${_t("Supplément · pages saumon")}</div>
    <h2>${_t("La Cote des Titres")}</h2><div class="sub">${_t("Les 50 valeurs du jour, {0}{1}", [esc(nomC(J.sCtry)), J.charts.pays[J.sCtry]?.maj ? (" " + _t("· Spotify,") + " ") + esc(J.charts.pays[J.sCtry].maj) : ''])}</div>
    <div class="ctabs sTabs" role="group" aria-label="${_t("Pays")}">${ongletsPays(J.sCtry)}</div>
    <div class="cOpts"><button type="button" class="cAlea"><i aria-hidden="true">⤮</i> ${_t("Écouter ce top au hasard")}</button>
    <button type="button" class="cacher" role="switch" aria-checked="${J.cacher}"><i aria-hidden="true">${_t("</i>Cacher les titres que j’ai déjà notés")}</button></div>
    <ol class="rows sRows">${(J.charts.pays[J.sCtry]?.titres || []).map((t, i) => estIA(pisteDe(J.sCtry, t)) || (J.cacher && getRate(pisteDe(J.sCtry, t))) ? '' : ligne(J.sCtry, t, i, true)).join('')}</ol></div></div>
    <button type="button" class="x" aria-label="${_t("Fermer le supplément")}">✕</button></div>`);
  if (!w.hidden && w.classList.contains('on')) { $('.x', w).onclick = () => fermer(w); $('.dim', w).onclick = () => fermer(w); $('.ov', w).classList.add('on'); }
  else ouvrir(w, from);
  w.onclick = e => { if (e.target.closest('.x,.dim')) return; clicCote(e, true); };
  w.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('li[data-i]')) clicCote(e, true); };
}
function basculerCacher() { J.cacher = !J.cacher; store.set('app.auj.cacher', J.cacher); renderCote(); if (wraps.supp && !wraps.supp.hidden) { ouvrirSupp(); wraps.supp.querySelector('.cacher')?.focus(); } }
/** Le top 50 d'un pays, mélangé (bouton « au hasard », pays de la météo). */
function jouerTopAleatoire(code) {
  const T = (J.charts.pays[code]?.titres || []).filter(t => !estIA(pisteDe(code, t)) && getRate(pisteDe(code, t))?.r !== 'dislike').map(t => pisteDe(code, t));
  if (!T.length) return;
  for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; }
  setQueue(T, { ctx: { label: fr("Aujourd’hui · Top 50 {0}", [nomC(code)]), world: 'aujourdhui', kind: 'chart', code }, start: 0, autoplay: true });
}
// ---------------- index des pays (« Autres pays ») : une page d'index du journal, par continent ----------------
const drap = c => /^[a-z]{2}$/.test(c) ? String.fromCodePoint(...[...c.toUpperCase()].map(x => 127397 + x.charCodeAt(0))) : '🌍';
function indexPays(btn, supp) {
  const g = J.charts?.pays || {}, sel = supp ? J.sCtry : J.ctry;
  const T = new Map(meteoCharts(999, true).map(x => [x.c, x]));
  const codes = Object.keys(g).filter(c => c !== 'global' && g[c]?.titres?.length);
  const groupes = CONTINENTS.map(([n, L]) => [n, codes.filter(c => L.includes(c))]).filter(([, L]) => L.length);
  const reste = codes.filter(c => !CONTINENTS.some(([, L]) => L.includes(c))); if (reste.length) groupes.push(["Ailleurs", reste]);
  const ligneP = c => { const t = T.get(c); return `<li><button type="button" data-ic="${c}" data-n="${esc(norm(nomC(c) + ' ' + c))}"${c === sel ? ' aria-current="true"' : ''}>
    <span class="dr" aria-hidden="true">${drap(c)}</span><span class="nm">${esc(nomC(c))}</span><i aria-hidden="true"></i>${t ? `<span class="tp" title="${_t("Météo des charts")}">${t.icon} ${t.temp}°</span>` : ''}</button></li>`; };
  const d = document.createElement('dialog'); d.className = 'cIdx';
  d.setAttribute('aria-labelledby', 'cIdxH');
  d.innerHTML = `<div class="ci-t"><p class="ci-k">${_t("Le Quotidien Sillons · index")}</p><h2 id="cIdxH">${_t("Index des pays")}</h2>
      <p class="ci-s">${_t("{0} classements du jour, rangés par continent. La météo indique à quel point chaque pays écoute comme le reste du monde.", [codes.length])}</p>
      <button type="button" class="ci-x" aria-label="${_t("Fermer")}">✕</button></div>
    <label class="ci-q"><span class="sr">${_t("Chercher un pays")}</span><input type="search" spellcheck="false" autocomplete="off" placeholder="${_t("Chercher un pays…")}"></label>
    <nav class="ci-b" aria-label="${_t("Continents")}">${groupes.map(([n], i) => `<button type="button" data-ib="${i}">${esc(_t(n))}</button>`).join('')}</nav>
    <div class="ci-l">${groupes.map(([n, L], i) => `<section id="ciG${i}"><h3>${esc(_t(n))}</h3><ul>${L.sort((a, b) => nomC(a).localeCompare(nomC(b), LOC)).map(ligneP).join('')}</ul></section>`).join('')}<p class="ci-v" hidden>${_t("Aucun pays ne correspond.")}</p></div>`;
  (J.view || document.body).append(d);
  const fin = () => { d.close(); };
  d.addEventListener('close', () => { d.remove(); btn?.isConnected && btn.focus(); });
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('.ci-x')) return fin();
    const b = e.target.closest('[data-ib]'); if (b) { const sct = $('#ciG' + b.dataset.ib, d), l = $('.ci-l', d); l.scrollTo({ top: sct.offsetTop - l.offsetTop, behavior: motion.reduced ? 'auto' : 'smooth' }); return; }
    const p = e.target.closest('[data-ic]'); if (!p) return;
    const c = p.dataset.ic; fin();
    if (supp) { J.sCtry = c; memoire(J.charts); ouvrirSupp(); encre($('.sRows', wraps.supp)); }
    else { J.ctry = c; memoire(J.charts); renderCote(); encre($('.cRows', J.view)); J.view.querySelector(`.cTabs [data-c="${c}"]`)?.focus(); }
  });
  const q = $('.ci-q input', d);
  q.addEventListener('input', () => { const v = norm(q.value.trim()); let n = 0;
    $$('[data-ic]', d).forEach(b => { const ok = !v || b.dataset.n.includes(v); b.parentElement.hidden = !ok; n += ok; });
    $$('section', d).forEach(x => { x.hidden = !$$('li:not([hidden])', x).length; }); $('.ci-v', d).hidden = n > 0; });
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('li:not([hidden]) [data-ic]', d)?.click(); } });
  d.showModal();
  if (matchMedia('(pointer:fine)').matches) q.focus(); else $('.ci-x', d).focus();
}
function clicCote(e, supp) {
  if (e.target.closest('.cAlea')) return jouerTopAleatoire(supp ? J.sCtry : J.ctry);
  if (e.target.closest('.cacher')) { basculerCacher(); if (!supp) J.view.querySelector('.cacher')?.focus(); return; }
  if (e.target.closest('[data-index]')) return indexPays(e.target.closest('[data-index]'), supp);
  const tab = e.target.closest('.ctabs button[data-c]');
  if (tab) { if (supp) { J.sCtry = tab.dataset.c; memoire(J.charts); ouvrirSupp(); encre($('.sRows', wraps.supp)); wraps.supp.querySelector(`.sTabs [data-c="${J.sCtry}"]`)?.focus(); } else { J.ctry = tab.dataset.c; memoire(J.charts); renderCote(); encre($('.cRows', J.view)); J.view.querySelector(`.cTabs [data-c="${J.ctry}"]`)?.focus(); } return; }
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const code = li.dataset.c, T0 = J.charts.pays[code].titres, i0 = +li.dataset.i;
  const T = T0.filter((t, i) => i === i0 || (!estIA(pisteDe(code, t)) && (!J.cacher || !getRate(pisteDe(code, t)))));
  setQueue(T.map(t => pisteDe(code, t)), { ctx: { label: `${fr("Aujourd’hui · Top 50 {0}", [nomC(code)])}`, world: 'aujourdhui', kind: 'chart', code }, start: T.indexOf(T0[i0]), autoplay: true });
}

// p. 3 : les sorties
function carteSortie(r, lead) {
  return `<button type="button" class="rart ${lead ? 'lead' : ''} " data-u="${esc(r.uri)}">${img(r.pochette, 'cvimg', '')}${r.mien && (Date.parse(iso10(new Date())) - Date.parse(r.date)) / 864e5 <= 2 ? `<span class="stamp">${_t("EXCLUSIF")}</span>` : ''}<small>${TYPE[r.type] || _t("Sortie")} · ${quand(r.date)}</small><b>${lead ? esc(r.an) + ' : «\u00a0' + esc(r.nom) + '\u00a0»' : '«\u00a0' + esc(r.nom) + '\u00a0»'}</b><p>${lead || r.why.includes(r.an) ? '' : '<i>' + esc(r.an) + '.</i> '}${esc(r.why)}</p></button>`;
}
/** Nombre de sorties à la une de la p. 3 : selon la place réelle de la colonne (CSS --qj-nr), sinon 3 (4 au téléphone). */
function nbVar(nom, def) { const f = J.view && $('.feed', J.view), n = f ? parseInt(getComputedStyle(f).getPropertyValue(nom)) : 0; return n > 0 ? n : def; }
const nbUne = () => nbVar('--qj-nr', matchMedia('(min-width:700px)').matches ? 3 : 4) * (large() ? nbVar('--qj-nrl', 1) : 1);
function renderRels() {
  const v = J.view, S = J.S;
  $('.rCols', v).innerHTML = S.toutes.length ? S.toutes.slice(0, nbUne()).map((r, i) => carteSortie(r, i === 0)).join('') : `<p class="empty">${_t("Pas de sortie chez tes artistes ni dans les classements sur {0}.", [DUREES.find(d => d[0] === J.duree)?.[1] || J.duree + ' jours'])}</p>`;
  equilibrer(); prechargerSorties();
}
/** Pochettes de la page spéciale chargées d'avance (le journal est lu quelques secondes avant le clic) : sinon elles
 *  arrivent pendant que la page tourne et clignotent dans la partie découverte, à droite. */
const vues = new Map();
function prechargerSorties() {
  const go = () => (J.S?.toutes || []).forEach(r => { const u = r.pochette && /^https:/.test(r.pochette) ? big(r.pochette) : ''; if (!u || vues.has(u)) return; const i = new Image(); i.decoding = 'async'; i.src = u; vues.set(u, i); i.decode?.().catch(() => { }); });
  (window.requestIdleCallback || setTimeout)(go, { timeout: 1500 });
}
/** Une pochette pas encore là apparaît en fondu, jamais d'un coup (dans la page qui tourne, ce serait un éclair). */
function sansEclair(root) {
  for (const i of $$('img.cvimg', root)) {
    i.loading = 'eager'; if (i.complete && i.naturalWidth) continue;
    i.style.opacity = '0'; const ok = () => { i.style.transition = _t("opacity .3s ease-out"); i.style.opacity = ''; };
    i.addEventListener('load', ok, { once: true }); i.addEventListener('error', ok, { once: true });
  }
}
const sousToutes = () => `${J.S.mines.length ? `${_t("{0} nouveautés de tes artistes, {1}, de la plus proche de tes goûts à la moins proche", [J.S.toutes.length, _t("sur {0}", [DUREES.find(d => d[0] === J.duree)?.[1] || ''])])}` : `${_t("{0} nouveautés d’artistes des classements", [J.S.toutes.length])}`}`;
const dureesHtml = () => `<div class="durees" role="group" aria-label="${_t("Période des sorties")}"><span>${_t("Sorties des")}</span>${DUREES.map(([n, l]) => `<button type="button" data-d="${n}" aria-pressed="${n === J.duree}">${l}</button>`).join('')}</div>`;
/** Période des sorties : même réglage sur la page 3 et sur la page spéciale « Toutes les sorties ». */
function changerDuree(n) {
  J.duree = n; store.set('app.auj.duree', n);
  document.querySelectorAll('.qj .durees [data-d], .allr .durees [data-d]').forEach(x => x.setAttribute('aria-pressed', +x.dataset.d === n));
  const maj = () => { majSorties(); const w = wraps.allr; if (w && !w.hidden) { const r = $('.aRcols', w), u = $('.sub', w); if (r) r.innerHTML = J.S.toutes.map((x, i) => carteSortie(x, i === 0)).join(''); if (u) u.innerHTML = sousToutes(); } };
  maj(); encre($('.rCols', J.view)); if (n > 60 && !J.dzRel) chargerDzRel().then(maj);
}
function ouvrirToutes(from) {
  const w = surcouche('allr', `<div class="ov allr" role="dialog" aria-modal="true" aria-label="${_t("Toutes les sorties")}"><div class="dim"></div><div class="fond" aria-hidden="true"></div><div class="scroll"><div class="sheetx">
    <div style="text-align:center;font:500 12px/1.3 var(--f-type);letter-spacing:.14em;text-transform:uppercase">${_t("Page spéciale")}</div><h2>${_t("Toutes les sorties")}</h2>
    <div class="sub">${sousToutes()}</div>
    ${dureesHtml()}
    <div class="rcols aRcols">${J.S.toutes.map((r, i) => carteSortie(r, i === 0)).join('')}</div></div></div>
    <div class="remo" aria-hidden="true"><i class="op"></i></div><div class="feuille" aria-hidden="true"><i class="fs"></i></div><button type="button" class="x" aria-label="${_t("Fermer la page des sorties")}">✕</button></div>`);
  // la page spéciale a la largeur de la page du journal qu'elle remplace : la page tourne sur une page de même taille
  // (plus de bande de table vide découverte à droite, ni de bord qui saute quand le voile tombe)
  const pr = J.view && $('.paper', J.view)?.getBoundingClientRect(), ov = $('.ov', w);
  if (pr?.width > 80) ov.style.setProperty('--qj-pw', px(pr.width)); else ov.style.removeProperty('--qj-pw');
  sansEclair(w);
  ouvrir(w, from);
  w.onclick = e => { const du = e.target.closest('.durees [data-d]'); if (du) return changerDuree(+du.dataset.d); const b = e.target.closest('.rart'); if (b) ouvrirSortie(b.dataset.u, b); };
}
/** Titre comparable : sans « (feat. …) », « - Remastered », « [Live] », casse, accents ni apostrophes. */
const nt = t => norm(base.titreLisible(String(t || '')).replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '').replace(/[’'`´]/g, ' '));
const memeTitre = (a, b) => { const x = nt(a), y = nt(b); return !!x && (x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y + ' ') || y.startsWith(x + ' ')))); };
const spLien = uri => { const [, type, id] = String(uri || '').split(':'); return id && (type === 'track' || type === 'album') ? `https://open.spotify.com/${type}/${id}` : ''; };
/**
 * La sortie elle-même, dans l'ordre : single → uniquement son titre ; album / EP → toutes les pistes.
 *  1) pistes fournies par le robot (releases.json › pistes : n, titre, uri, duree_ms, artistes, deezer) ;
 *  2) sinon l'album correspondant dans le catalogue d'écoute (titre normalisé, même artiste, date la plus proche) ;
 *  3) single introuvable comme album : le titre lui-même (recherche par titre, puis titres phares de la base).
 * Renvoie { pistes, trouve } ; une piste sans extrait reste listée (.sansExtrait), jamais remplacée par autre chose.
 */
async function sortieComplete(r) {
  const why = `${_t("{0} « {1} » · sorti {2}", [TYPE[r.type] || _t("Sortie"), r.nom, quand(r.date)])}`, cover = r.pochette ? big(r.pochette) : '';
  const single = r.type === 'single';
  const garder = L => { if (!single) return L; const m = L.find(t => memeTitre(t.title, r.nom)); return [m || L[0]].filter(Boolean); };
  // 1) le robot
  if (r.pistes?.length) {
    const L = [...r.pistes].sort((a, b) => (a.n || 0) - (b.n || 0)).map(p => {
      const arts = (p.artistes || []).map(a => Array.isArray(a) ? a : [idOf(a.uri || a.id || ''), a.nom || a.name || '']);
      return { ...base.piste({ titre: p.titre, id: idOf(p.uri), artistes: arts.length ? arts : [[r.aid || '', r.an]], deezer: p.deezer, pochette: r.pochette }), cover, world: 'aujourdhui', why, dur: p.duree_ms ? Math.round(p.duree_ms / 1000) : 0, sortie: true, spUrl: spLien(p.uri) };
    });
    return { pistes: garder(L), trouve: true };
  }
  // 2) l'album dans le catalogue d'écoute
  const q0 = base.titreLisible(r.nom).replace(/\s*[\(\[][^\)\]]*[\)\]]/g, '');
  try {
    let al = r.dzAlbum ? { id: r.dzAlbum } : null;
    if (!al) {
      const cands = [];
      for (const q of [`artist:"${r.an}" album:"${q0}"`, `${r.an} ${q0}`]) {
        const d = await dz(`/search/album?limit=10&q=${encodeURIComponent(q)}`, { prio: 0 }).catch(() => null);
        cands.push(...(d?.data || []).filter(a => memeTitre(a.title, r.nom) && norm(a.artist?.name || '') === norm(r.an)));
        if (cands.length) break;
      }
      const ecart = a => a.release_date ? Math.abs(Date.parse(a.release_date) - Date.parse(r.date)) : 9e15;
      al = cands.sort((a, b) => ecart(a) - ecart(b))[0] || null;
    }
    if (al) {
      const t = await dz(`/album/${al.id}/tracks?limit=100`, { prio: 0 });
      const L = (t.data || []).map(x => ({ ...fromDz(x), artists: [x.artist?.name || r.an], cover, world: 'aujourdhui', why, dur: x.duration, sortie: true, sansExtrait: !x.preview || x.readable === false }));
      if (L.length) return { pistes: garder(L), trouve: true };
    }
  } catch { }
  // 3) un single : le titre lui-même
  if (single) {
    try {
      const d = await dz(`/search?limit=10&q=${encodeURIComponent(`artist:"${r.an}" track:"${q0}"`)}`, { prio: 0 });
      const x = (d.data || []).find(x => memeTitre(x.title, r.nom) && norm(x.artist?.name || '') === norm(r.an));
      if (x) return { pistes: [{ ...fromDz(x), artists: [x.artist?.name || r.an], cover, world: 'aujourdhui', why, dur: x.duration, sortie: true, sansExtrait: !x.preview }], trouve: true };
    } catch { }
    const f = r.aid ? await base.artiste(r.aid).catch(() => null) : null;
    const t = (f?.top || []).find(t => memeTitre(t.titre, r.nom));
    if (t) return { pistes: [{ ...base.pisteTop(f, t), cover, world: 'aujourdhui', why, sortie: true, spUrl: spLien('spotify:track:' + t.id) }], trouve: true };
  }
  return { pistes: [], trouve: false };
}
/** Rubrique secondaire, jamais présentée comme la sortie : les titres phares de l'artiste. */
async function titresPhares(r, sauf) {
  const f = r.aid ? await base.artiste(r.aid).catch(() => null) : null;
  return (f?.top || []).map(t => ({ ...base.pisteTop(f, t), world: 'aujourdhui', why: `${_t("{0} · titre phare", [f.nom])}` })).filter(t => !sauf.some(s => memeTitre(s.title, t.title))).slice(0, 5);
}
async function ouvrirSortie(uri, from) {
  const r = J.S.toutes.find(x => x.uri === uri) || J.S.mines.find(x => x.uri === uri) || (J.une?.rel?.uri === uri ? J.une.rel : null); if (!r) return;
  const w = surcouche('art', `<div class="ov art" role="dialog" aria-modal="true" aria-label="${_t("Article : {0}, {1}", [esc(r.an), esc(r.nom)])}"><div class="dim"></div><div class="scroll"><div class="clipw"><i class="csh" aria-hidden="true"></i><div class="clip"><div class="artIn"><p class="loadp">${_t("On découpe l’article…")}</p></div><i class="pli" aria-hidden="true"></i></div></div></div><button type="button" class="x" aria-label="${_t("Fermer l’article")}">✕</button></div>`);
  ouvrir(w, from);
  const [S0, f] = await Promise.all([sortieComplete(r), r.aid ? base.artiste(r.aid).catch(() => null) : null]);
  const L = S0.pistes, PH = await titresPhares(r, L);
  if (w.hidden) return;
  // mémorise les titres de la sortie : l'article ne disparaît que quand tous ont été notés
  if (L.length) { const V = store.get('app.auj.vus', {}); V[r.uri] = L.map(t => ({ key: t.key, title: t.title, artists: t.artists })); const ks = Object.keys(V); for (const k of ks.slice(0, Math.max(0, ks.length - 300))) delete V[k]; store.set('app.auj.vus', V); }
  const genre = ({ album: _t("un album"), single: _t("un single"), ep: _t("un EP"), compilation: _t("une compilation") })[r.type] || _t("une nouveauté");
  const body = [`${_t("{0} a publié {1}, « {2} », {3}.", [r.an, genre, r.nom, quand(r.date)])}`];
  if (f?.auditeurs) body.push(`${_t("{0} compte {1} auditeurs par mois sur Spotify{2}{3}.", [f.nom, f.auditeurs.toLocaleString(LOC), f.tendance === 1 ? _t(", en hausse") : f.tendance === -1 ? _t(", en légère baisse") : '', f.villes?.[0] ? ("" + _t(", surtout à") + " ") + f.villes[0][0] : ''])}`);
  // dans les classements du jour : un titre de la sortie, sinon l'artiste ; rien n'est affirmé sans vérification
  const enTop = []; for (const [c, ch] of Object.entries(J.charts?.pays || {})) if ((ch.titres || []).some(t => (t.artistes || []).some(a => norm(a.nom) === norm(r.an)) && L.some(p => memeTitre(p.title, t.titre)))) enTop.push(c);
  if (enTop.length) body.push(`${_t("La sortie est déjà dans le Top 50 {0}{1}.", [enTop.slice(0, 4).map(nomC).join(', '), enTop.length > 4 ? (" " + _t("et d’autres") + "") : ''])}`);
  else if (r.tops?.length) body.push(`${_t("On retrouve {0} aujourd’hui dans le Top 50 {1}.", [r.an, r.tops.map(nomC).join(', ')])}`);
  else if (J.charts?.pays) body.push(`${_t("{0} n’est dans aucun Top 50 du jour : à toi de juger.", [r.an])}`);
  if (S0.trouve) body.push(r.type === 'single' ? _t("Le titre est à écouter ci-dessous.") : `${r.type === 'ep' ? tn(L.length, '{n} titre, dans l’ordre de l’EP.', '{n} titres, dans l’ordre de l’EP.') : tn(L.length, '{n} titre, dans l’ordre de l’album.', '{n} titres, dans l’ordre de l’album.')}`);
  else body.push(_t("Cette sortie n’est pas encore en écoute ici."));
  const mm = s => s ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '';
  const spAlb = spLien(r.uri), sp = P.src === 'spotify';
  const ligneT = (t, i, cl) => t.sansExtrait && !sp
    ? `<a class="tlx" href="${esc(t.spUrl || spAlb)}" target="_blank" rel="noopener"><i aria-hidden="true">↗</i><b>${esc(t.title)}</b><span>${_t("Ouvrir dans Spotify")}</span></a>`
    : `<button type="button" data-${cl}="${i}"><i>${PLSVG}</i><b>${esc(t.title)}</b><span>${mm(t.dur) || esc(t.artists[0])}</span></button>`;
  $('.artIn', w).innerHTML = `<div class="k">${_t("{0} · sorti {1}", [TYPE[r.type] || _t("Sortie"), quand(r.date)])}</div><h2>${esc(r.an)} : « ${esc(r.nom)} »</h2>
    <div class="by"><span>${_t("De notre envoyé spécial")}</span><span>${r.date.split('-').reverse().join('/')}</span></div>
    <figure style="margin:0"><div class="fig tram">${img(r.pochette, 'cvimg', ("" + _t("Pochette de") + " ") + r.nom).replace('class="cvimg"', 'class="cvimg" style="position:absolute;inset:0;width:100%;height:100%"')}${r.mien && (Date.parse(iso10(new Date())) - Date.parse(r.date)) / 864e5 <= 2 ? `<div class="stamp slam">${_t("EXCLUSIF")}</div>` : ''}</div><figcaption>${_t("La pochette de « {0} ». Document Spotify.", [esc(r.nom)])}</figcaption></figure>
    <h3 class="tlh">${r.type === 'single' ? _t("Le single") : r.type === 'ep' ? _t("L’EP, dans l’ordre") : _t("L’album, dans l’ordre")}</h3>
    <div class="tl">${L.map((t, i) => ligneT(t, i, 'i')).join('') || (spAlb ? `<a class="tlx" href="${esc(spAlb)}" target="_blank" rel="noopener"><i aria-hidden="true">↗</i><b>« ${esc(r.nom)} »</b><span>${_t("Ouvrir dans Spotify")}</span></a>` : `<p class="empty">${_t("Pas encore disponible.")}</p>`)}</div>
    ${L.length > 1 ? `<button type="button" class="keep">${_t("▶ Écouter {0}", [r.type === 'ep' ? _t("tout l’EP") : _t("tout l’album")])}</button>` : ''}
    <div class="body">${body.map(p => `<p>${esc(p)}</p>`).join('')}</div>
    <div class="why">${_t("<b>Pourquoi on t’en parle</b>{0}", [esc(r.why)])}</div>
    ${PH.length ? `<h3 class="tlh sec">${_t("Pour aller plus loin : les titres phares de {0}", [esc(r.an)])}</h3><div class="tl sec">${PH.map((t, i) => ligneT(t, i, 'p')).join('')}</div>` : ''}`;
  derouler($('.ov', w));
  w.onclick = e => {
    const b = e.target.closest('.tl button[data-i]'), k = e.target.closest('.keep'), ph = e.target.closest('.tl button[data-p]');
    if (b || k) setQueue(L, { ctx: { label: `${fr("Aujourd’hui · {0} · {1}", [r.an, r.nom])}`, world: 'aujourdhui', kind: 'sortie' }, start: b ? +b.dataset.i : 0, autoplay: true });
    else if (ph) setQueue(PH, { ctx: { label: `${fr("Aujourd’hui · {0}", [r.an])}`, world: 'aujourdhui' }, start: +ph.dataset.p, autoplay: true });
  };
}
// article de la une (montée, n° 1, tour du monde)
function ouvrirUne(from) {
  const u = J.une;
  if (u.g === 'sortie') return ouvrirSortie(u.rel.uri, from);
  let k, fig, body, why, L;
  if (u.g === 'calme') {
    const T = tourDuMonde(); k = _t("Tour du monde des n° 1");
    fig = `<div class="pic" style="position:absolute;inset:0;border:0"><div class="g4">${T.map(x => `<div><small>${esc(x.nom)}</small><b>${esc(x.t.titre)}</b><span>${esc(x.t.artistes?.[0]?.nom || '')}</span></div>`).join('')}</div></div>`;
    body = T.map(x => `${x.nom} : « ${x.t.titre} », ${x.t.artistes?.map(a => a.nom).join(', ')}${x.t.ecoutes ? ' (' + base.ecoutesTxt(x.t.ecoutes) + (" " + _t("d’écoutes)") + "") : ''}.`);
    why = _t("Les jours calmes, on t’emmène voir ce qui tourne ailleurs."); L = T.map(x => pisteDe(x.c, x.t));
  } else {
    const t = u.t, code = u.code || 'global'; k = u.g === 'montee' ? `${_t("Bourse des titres · {0}", [nomC(code)])}` : _t("Monde · n° 1 du jour");
    fig = img(t.pochette, 'cvimg', '').replace('class="cvimg"', 'class="cvimg" style="position:absolute;inset:0;width:100%;height:100%"');
    body = [u.g === 'montee' ? `${_t("« {0} » gagne {1} places {2} et pointe désormais au {3}e rang du Top 50 Spotify.", [t.titre, u.v.N, u.v.P, t.rang])}` : `${_t("« {0} » prend la première place du classement mondial Spotify, devant {1}.", [t.titre, u.v.B])}`,
      `${_t("{0} : {1} d’écoutes au total pour ce titre.", [t.artistes?.map(a => a.nom).join(', '), base.ecoutesTxt(t.ecoutes)])}`];
    why = u.g === 'montee' ? _t("La plus forte hausse depuis ta dernière lecture du journal.") : _t("Un nouveau n° 1 mondial depuis ta dernière lecture du journal.");
    L = [pisteDe(code, t)];
  }
  const w = surcouche('art', `<div class="ov art" role="dialog" aria-modal="true" aria-label="${_t("Article de la une")}"><div class="dim"></div><div class="scroll"><div class="clipw"><i class="csh" aria-hidden="true"></i><div class="clip"><div class="artIn">
    <div class="k">${esc(k)}</div><h2>${esc(u.hl)}</h2><div class="by"><span>${_t("De notre envoyé spécial")}</span><span>${new Date().toLocaleDateString(LOC)}</span></div>
    <figure style="margin:0"><div class="fig tram">${fig}</div></figure>
    <div class="body">${body.map(p => `<p>${esc(p)}</p>`).join('')}</div><div class="why">${_t("<b>Pourquoi on t’en parle</b>{0}", [esc(why)])}</div>
    <div class="tl">${L.map((t, i) => `<button type="button" data-i="${i}"><i>${PLSVG}</i><b>${esc(t.title)}</b><span>${esc(t.artists[0] || '')}</span></button>`).join('')}</div></div><i class="pli" aria-hidden="true"></i></div></div></div>
    <button type="button" class="x" aria-label="${_t("Fermer l’article")}">✕</button></div>`);
  ouvrir(w, from); derouler($('.ov', w));
  w.onclick = e => { const b = e.target.closest('.tl button[data-i]'); if (b) setQueue(L, { ctx: { label: fr("Aujourd’hui · à la une"), world: 'aujourdhui' }, start: +b.dataset.i, autoplay: true }); };
}

// p. 4 : météo des charts (honnête : part du top de chaque pays qu'on retrouve dans le top mondial)
const mmap = (L, meteo = []) => L.map(m => ({ ...m, plus: !meteo.some(x => x.c === m.c) })).map(m => `<button type="button" data-mp="${m.c}" class="${m.temp >= 25 ? 'hot' : m.temp <= 10 ? 'cold' : ''}${m.plus ? ' plus' : ''}" aria-label="${_t("{0}, {1} degrés : voir son top 50", [esc(m.nom), m.temp])}">${_t("<i>{0}&#xFE0E;</i><b>{1}</b>", [m.icon, esc(m.nom)])}<span>${m.temp}°</span></button>`).join('');
function meteoCharts(nb = 6, tous = false) {
  const g = J.charts?.pays || {}, Wids = new Set((g.global?.titres || []).map(t => idOf(t.uri)));
  const L = [];
  for (const c of tous ? Object.keys(g).filter(c => c !== 'global') : [pays0, 'us', 'gb', 'br', 'jp', 'kr', 'ng', 'de', 'es', 'mx', 'in', 'it']) {
    const ch = g[c]; if (!ch?.titres?.length || L.some(x => x.c === c)) continue;
    const part = ch.titres.filter(t => Wids.has(idOf(t.uri))).length / ch.titres.length;
    const temp = Math.round(4 + part * 30), icon = temp >= 25 ? '☀' : temp >= 18 ? '⛅' : temp >= 11 ? '☁' : temp >= 7 ? '☂' : '❄';
    L.push({ c, nom: nomC(c), temp, icon, part });
  }
  return L.slice(0, nb).sort((a, b) => b.temp - a.temp);
}
function bulletin(M) {
  if (!M.length) return _t("Pas de relevé aujourd’hui.");
  const chaud = M[0], froid = M[M.length - 1];
  return `${_t("Plus le top d’un pays ressemble au top mondial, plus il fait chaud. Grand beau temps sur {0} ({1} % de son top en commun avec le monde). Ciel bien à lui sur {2} ({3} %) : la scène locale tient bon.", [chaud.nom, Math.round(chaud.part * 100), froid.nom, Math.round(froid.part * 100)])}`;
}
/** Titres sortis du top avant qu'on garde leurs noms : on les demande à Spotify (si relié), puis on redessine la rubrique. */
let nommage = null;
// sans compte Spotify relié : la page publique d'intégration (oEmbed) donne au moins le nom du titre
const oembed = ids => Promise.all(ids.slice(0, 5).map(id => fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/track/' + id))
  .then(r => r.ok ? r.json() : null).then(j => j?.title ? { id, name: j.title, artists: [], uri: 'spotify:track:' + id } : null).catch(() => null)))
  .then(L => ({ tracks: L.filter(Boolean) }));
function nommer(ids) {
  if (nommage) return;
  nommage = (spOn() ? spApi('/tracks?ids=' + ids.slice(0, 50).join(',')) : oembed(ids)).then(r => {
    const h = store.get('app.auj.hist', { jours: {} }); h.noms = h.noms || {}; let n = 0;
    for (const t of r?.tracks || []) if (t?.id) { h.noms[t.id] = [t.name, t.artists?.[0]?.name || '', t.uri]; n++; }
    if (!n) return; store.set('app.auj.hist', h); J.hist = h;
    const L = J.view && $('.nList', J.view); if (L) L.innerHTML = necro();
  }).catch(() => { }).finally(() => { setTimeout(() => { nommage = null; }, 6e4); });
}
function necro() {
  const W = J.charts.pays.global, a = avant('global');
  if (!a) return `<p class="empty">${_t("Premier relevé sur cet appareil : la rubrique paraîtra demain, quand on saura qui quitte le top.")}</p>`;
  const ids = new Set(W.titres.map(t => idOf(t.uri))), partis = a.ids.filter(id => !ids.has(id)).slice(0, 5);
  if (!partis.length) return `<p class="empty">${_t("Personne ne quitte le top aujourd’hui. Le carnet est vide.")}</p>`;
  // les titres sortis ne sont plus dans le classement : on cherche leur nom dans les autres classements du jour
  const all = Object.values(J.charts.pays).flatMap(ch => ch.titres || []);
  const nom = id => { const t = all.find(x => idOf(x.uri) === id); if (t) return t; const n = J.hist?.noms?.[id] || J.charts?.noms?.[id]; return n ? { titre: n[0], artistes: [{ nom: n[1] }], uri: n[2] } : null; };
  const manquants = partis.filter(id => !nom(id)); if (manquants.length) nommer(manquants);
  return partis.map((id, k) => { const t = nom(id); const rg = a.ids.indexOf(id) + 1;
    return t ? `<div class="dead${k >= 3 ? ' plus' : ''}"><b>« ${esc(t.titre)} »</b><span>${(t.artistes?.[0]?.nom ? _t("<i>{0}</i> · {1}e du monde le {2}, sorti du classement depuis.", [esc(t.artistes?.[0]?.nom || ''), rg, esc(a.date)]) : _t("{0}e du monde le {1}, sorti du classement depuis.", [rg, esc(a.date)]))}</span><button type="button" data-dead="${esc(t.uri)}">${_t("▶ Un dernier tour")}</button></div>`
      : `<div class="dead">${_t("<b>Un titre discret</b>")}<span>${_t("{0}e du monde le {1}, parti sans laisser d’adresse.", [rg, esc(a.date)])}</span></div>`; }).join('');
}

// p. 5 : petites annonces (pépites du réseau, format compact)
const RUB = [[_t("Offres"), [_t("{N}, {AB} abonnés, cherche oreilles curieuses pour longue relation."), _t("Vds titre neuf, peu servi : « {T} ». Faire offre.")]],
  [_t("Rencontres"), [_t("Toi + {N} ? À {D} pas {G}. Premier rendez-vous : 30 secondes."), _t("{N} cherche auditeur fidèle. {AU} auditeurs par mois, pas un de plus.")]],
  [_t("Perdu / trouvé"), [_t("Trouvé refrain de {N} : « {T} ». Le réclamer à la rédaction."), _t("Perdu de vue : {N}. Vu pour la dernière fois à {D} pas {G}.")]]];
async function annonces() {
  const el = J.view && $('.pList', J.view); if (!el) return;
  if (!J.pa && !J.paBusy) {
    J.paBusy = true;
    try {
      // pépites à 1-3 pas des goûts de CET utilisateur (gouts.js), entre 5 000 et 30 000 abonnés
      const D = await distances(['b']);
      const [ix, ids, T] = await Promise.all([base.compactIndex(), base.compactIds(), base.compactTitres('b')]);
      const f = await base.compactTranche('b');
      const L = (f?.artistes || []).filter(r => { const d = D?.parK.get(r[0])?.d; return d >= 1 && d <= 3 && (r[5] ?? 0) < 30000 && !D.graines.has(r[2]); })
        .map(r => ({ ...base.compactArtiste(r, ids, ix), distance: D.parK.get(r[0]).d, titres: T?.get(r[0]) || [] }));
      const okL = L.filter(a => a.titres?.length && a.id && !estIA({ artists: [a.nom] })).sort((a, b) => hash(a.id + iso10(new Date())) - hash(b.id + iso10(new Date())));
      J.pa = okL.slice(0, 7); J.paDem = !!D?.demarrage;
    } catch { J.pa = []; }
    J.paBusy = false;
  }
  if (!vis()) return;
  const A = J.pa || [];
  if (!A.length) { el.innerHTML = `<p class="empty">${_t("Pas d’annonce aujourd’hui : la rédaction n’a pas reçu de pépite (réseau d’artistes indisponible).")}</p>`; return; }
  let n = 0;
  el.innerHTML = RUB.map(([h, tpl]) => { const items = A.slice(n, n + 2); n += 2; if (!items.length) return '';
    return `<h4>${h}</h4>${items.map((a, j) => { const t = a.titres[0]; const txt = tpl[j % tpl.length].replace('{N}', a.nom).replace('{AB}', (a.abonnes || 0).toLocaleString(LOC)).replace('{AU}', (a.auditeurs || 0).toLocaleString(LOC)).replace('{T}', t[0]).replace('{D}', a.distance).replace('{G}', J.paDem ? _t("des tubes du moment") : _t("de tes goûts"));
      return `<button type="button" data-pa="${A.indexOf(a)}">${_t("<b>{0}</b> {1} <i>Réf. {2}</i>", [esc(txt.split(' ')[0]), esc(txt.split(' ').slice(1).join(' ')), hash(a.id) % 9000 + 1000])}</button>`; }).join('')}`; }).join('')
    + (A[6] ? `<button type="button" class="box" data-pa="6">${_t("<b>Pépite !</b>{0} : moins de {1} abonnés, tout près {2}. Écouter ›", [esc(A[6].nom), (A[6].abonnes || 0) < 5000 ? '5 000' : '30 000', J.paDem ? _t("des tubes du moment") : _t("de tes goûts")])}</button>` : '');
}
const pistesPA = () => (J.pa || []).map(a => ({ ...base.pisteCompact(a.titres[0], a), world: 'aujourdhui', why: `${_t("Petite annonce · {0}, {1} abonnés, à {2} pas {3}", [a.nom, (a.abonnes || 0).toLocaleString(LOC), a.distance, J.paDem ? _t("des tubes du moment") : _t("de tes goûts")])}` }));

// ---------------- mise en scène : direction « Papier » ----------------
// Un seul matériau, du papier journal, sous une seule lumière (lampe en haut à gauche). Règles : un objet n'apparaît
// ni ne disparaît en fondu (l'opacité est réservée à la lumière, à l'ombre et à l'encre) ; il sort de l'endroit touché
// et y retourne ; entrée en décélération, sortie en accélération, jamais de rebond élastique.
// Les mouvements physiques (chute, pli qui roule, page cornée) sont calculés ici puis échantillonnés en images clés
// Web Animations : joués hors du fil principal quand c'est possible, interrompables, réglables image par image.
// Mouvement réduit (préférence système ou réglage) : fondus courts uniquement.
const anime = (el, kf, o) => el ? el.animate(kf, { fill: 'both', ...o }) : null;
const fini = L => Promise.all(L.filter(Boolean).map(a => a.finished.catch(() => { })));
const lacher = L => fini(L).then(() => L.forEach(a => a?.cancel()));   // l'état final est celui du CSS : on rend la main
const fondu = (el, d = 180) => anime(el, [{ opacity: 0 }, { opacity: 1 }], { duration: d, easing: 'ease-out' });
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, tr = (t, a, b) => clamp((t - a) / (b - a));
const px = v => v.toFixed(2) + 'px';
/** Courbe de Bézier cubique (comme en CSS), pour calculer les mouvements composés. */
function bz(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t;
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1, t = x; for (let i = 0; i < 22; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } return sy(t); };
}
/** Images clés échantillonnées d'une fonction t → style (interpolation linéaire entre deux échantillons). */
const ech = (n, f) => Array.from({ length: n + 1 }, (_, i) => ({ offset: i / n, ...f(i / n) }));
const PAPIER = 'cubic-bezier(.45,.05,.25,1)', ENTRE = 'cubic-bezier(.2,.8,.2,1)', SORT = 'cubic-bezier(.5,0,.75,0)';
const BZ = { papier: bz(.45, .05, .25, 1), page: bz(.45, .05, .2, 1), leve: bz(.3, 0, .2, 1), ax: bz(.25, .8, .25, 1), ay: bz(.6, 0, .3, 1), chute: bz(.55, 0, .85, .45), glisse: bz(.12, .75, .2, 1), air: bz(.25, .35, .6, 1), redr: bz(.3, 0, .25, 1) };
const desk = () => matchMedia('(min-width:1100px)').matches;

/** Texte qui change (pays, période, onglets du supplément) : les lignes se recomposent une à une, de gauche à droite. */
function encre(el) {
  if (!el) return;
  if (motion.reduced) return anime(el, [{ opacity: .15 }, { opacity: 1 }], { duration: 160, easing: 'ease-out', fill: 'none' });
  // ordinateur : transform/opacity seulement (composités), au lieu d'un clip-path qui repeint chaque ligne à chaque image
  if (large()) { [...el.children].slice(0, 24).forEach((c, i) => anime(c, [{ transform: 'translateX(-10px)', opacity: .2 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: i * 25, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })); return; }
  [...el.children].slice(0, 20).forEach((c, i) => anime(c, [{ clipPath: 'inset(0 100% 0 0)', opacity: .35 }, { clipPath: 'inset(0 0% 0 0)', opacity: 1 }], { duration: 280, delay: i * 35, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'backwards' }));
}

/** Arrivée : le journal est lancé sur la table. Il tombe en accélérant (sa « hauteur » h pilote ensemble l'échelle et
 *  les deux ombres), touche, son bord arrière claque, puis il glisse en frottant et se pose. */
/** Journal plié : sur un grand écran, on le pose au milieu de la table plutôt qu'en haut (décalage vertical, en px,
 *  repris par l'arrivée, l'état plié en CSS et le dépliage). Sur téléphone : 30 px comme avant. */
function poser(p) {
  let y = 30;
  if (p.classList.contains('folded') && p.offsetWidth >= 700) { const t = p.getBoundingClientRect().top - (parseFloat(p.style.getPropertyValue('--qj-y0')) || 30) + scrollY; y = Math.round(clamp((innerHeight - t - p.offsetHeight - 90) / 2, 30, 260)); }
  p.style.setProperty('--qj-y0', y + 'px'); return y;
}
function arrivee(p) {
  const v = J.view, hint = $('.hint', v), montrer = () => { if ($('.paper.folded', v) === p) hint.classList.add('on'); };
  if (motion.reduced) { poser(p); fondu(p, 200); montrer(); return; }
  const D = 1150, H = innerHeight, W = Math.min(innerWidth, 900);
  const x0 = -W * .3, y0 = -H * .9, r0 = -15, xF = 0, yF = poser(p), rF = -2.2, xc = xF + (x0 - xF) * .12, yc = yF + (y0 - yF) * .12, rc = -3.6;
  const etat = t => {
    if (t < .44) { const u = t / .44, d = BZ.air(u); return { x: lerp(x0, xc, d), y: lerp(y0, yc, d), r: lerp(r0, rc, d), h: 1 - BZ.chute(u), f: lerp(6, 3, u) }; }
    const g = BZ.glisse(tr(t, .44, 1)), w = tr(t, .44, .64);
    return { x: lerp(xc, xF, g), y: lerp(yc, yF, g), r: lerp(rc, rF, g), h: 0, f: 3 * (1 - w) * Math.cos(Math.PI * w * 1.5) };
  };
  const N = 46, o = { duration: D, easing: 'linear' };
  const L = [
    anime(p, ech(N, t => { const s = etat(t); return { transform: `translate(${px(s.x)},${px(s.y)}) rotate(${s.r.toFixed(3)}deg) scale(${(1 + .16 * s.h).toFixed(4)}) perspective(1400px) rotateX(${s.f.toFixed(2)}deg)` }; }), o),
    anime($('.ombre.loin', p), ech(N, t => { const h = etat(t).h; return { opacity: (.9 * h).toFixed(3), transform: `translate(${px(h * 40)},${px(h * 64)}) scale(${(1 + h * .06).toFixed(4)})` }; }), o),
    anime($('.ombre.pres', p), ech(N, t => ({ opacity: Math.pow(1 - etat(t).h, 3).toFixed(3) })), o),
  ];
  lacher(L); setTimeout(montrer, D - 250);
}

/** Dépliage : le pli roule. La moitié repliée sous la une se déroule par une courbure continue qui descend le long de
 *  la feuille (bande ombrée qui suit la courbe, ombre portée sur la table juste dessous) ; tout ce qui est imprimé plus
 *  bas (une, cote, sorties…) est révélé par ce pli, rien n'apparaît après coup. Le journal se redresse en même temps.
 *  Au premier dépliage du jour, l'encre de la photo de une finit de se déposer (trame qui se referme). */
function depliage(paper) {
  paper.getAnimations({ subtree: true }).forEach(a => a.cancel());   // arrivée interrompue
  const jour = iso10(new Date()), premier = store.get('app.auj.trame', '') !== jour; store.set('app.auj.trame', jour);
  if (motion.reduced) { paper.classList.remove('folded'); paper.classList.add('open'); fitHl(); fondu($('.flapwrap', paper)); $$('.rest > *', paper).forEach(e => fondu(e, 220)); return; }
  const f0 = paper.offsetHeight, yP = parseFloat(paper.style.getPropertyValue('--qj-y0')) || 30;
  paper.style.transformOrigin = `${_t("50% {0}px", [Math.round(f0 / 2)])}`;
  paper.classList.remove('folded'); paper.classList.add('open', 'depli'); fitHl();
  const H = paper.offsetHeight, top = paper.getBoundingClientRect().top, r = desk() ? 30 : 22;
  const e0 = f0, e1 = Math.min(H, Math.max(e0 + 160, innerHeight - top + 110));
  const D = Math.round(clamp(620 + (e1 - e0) * 1.1, 900, 1500)), eAt = t => lerp(e0, e1, BZ.papier(t));
  const redresse = t => { const u = BZ.redr(tr(t, 0, .6)), l = Math.sin(Math.PI * tr(t, 0, .6)); return `translate(0px,${px(yP * (1 - u))}) rotate(${(-2.2 * (1 - u)).toFixed(3)}deg) scale(${(1 + .006 * l).toFixed(4)})`; };
  // ombre portée par la courbure sur la table (hors de la feuille, qui est découpée sous le pli)
  const sol = document.createElement('i'); sol.className = 'plisol'; sol.setAttribute('aria-hidden', 'true');
  Object.assign(sol.style, { left: paper.offsetLeft + 'px', top: paper.offsetTop + 'px', width: paper.offsetWidth + 'px', transformOrigin: paper.style.transformOrigin });
  paper.after(sol);
  const N = 40, o = { duration: D, easing: 'linear' }, op = { duration: D, easing: PAPIER };
  const L = [
    anime(paper, ech(N, t => ({ transform: redresse(t) })), o),
    anime(paper, [{ clipPath: `inset(-80px -80px ${px(H - e0)} -80px)` }, { clipPath: `inset(-80px -80px ${px(H - e1)} -80px)` }], op),
    anime($('.pli', paper), [{ transform: `translateY(${px(e0 - r)})` }, { transform: `translateY(${px(e1 - r)})` }], op),
    anime(sol, ech(N, t => ({ transform: `${redresse(t)} translateY(${px(eAt(t))})` })), o),
  ];
  // trame d'encre : la photo est imprimée pâle (points fins) et l'encre se dépose quand le pli la découvre
  const pic = premier ? $('.uvis .pic > img', paper)?.closest('.pic') : null;
  if (pic) {
    let y = 0; for (let e = pic; e && e !== paper; e = e.offsetParent) y += e.offsetTop;
    let tp = 1; for (let i = 0; i <= 100; i++) if (eAt(i / 100) >= y + 30) { tp = i / 100; break; }
    pic.classList.add('encrage');
    L.push(anime(pic, [{ '--dot': '1.1px' }, { '--dot': '2.9px' }], { duration: 900, delay: Math.round(tp * D), easing: 'cubic-bezier(.3,0,.2,1)' }));
  }
  fini(L).then(() => {
    paper.classList.remove('depli'); paper.style.transformOrigin = ''; pic?.classList.remove('encrage'); sol.remove();
    L.forEach(a => a?.cancel()); fitHl();
  });
}

/** Guides : replie le journal du jour pour qu'on puisse le déplier pendant le tuto (sans rejouer son arrivée). */
export function replierJournal() {
  if (!J.view || !J.charts || $('.paper.folded', J.view)) return;
  for (const w of Object.values(wraps)) if (!w.hidden) fermer(w, true);
  store.set('app.auj.deplie', null); scrollTo({ top: 0, behavior: 'auto' }); dessiner();
}
/** Bouton de test : remet le journal du jour « pas encore déplié » et rejoue son arrivée (la une du jour ne change pas). */
function rejouer() {
  for (const w of Object.values(wraps)) if (!w.hidden) fermer(w, true);
  store.set('app.auj.deplie', null); store.set('app.auj.trame', null);
  scrollTo({ top: 0, behavior: 'auto' });
  dessiner();
  $('.paper .top', J.view)?.focus({ preventScroll: true });
}

/** L'élément du journal d'où sort une surcouche (et où elle retourne). */
function srcDe(el) {
  if (!el?.closest) return null;
  return el.closest('.rart') || (el.closest('.lireUne') ? el.closest('.uvis') : null) || el.closest('.unehead') || el.closest('.openTop, .morel, .mTous') || null;
}
const sansT = (el, f) => { const t = el.style.transform; el.style.transform = 'none'; const r = f(); el.style.transform = t; return r; };

/** Ouverture d'une surcouche selon sa nature : coupure de presse, encart saumon tiré de sous le journal, page cornée. */
function entree(ov) {
  ov.classList.remove('sort'); delete ov.dataset.sort;
  if (motion.reduced) return fondu(ov, 160);
  const src = ov.parentElement?._src?.isConnected ? ov.parentElement._src : null, allr = ov.classList.contains('allr');
  // la lumière baisse autour (la lampe se resserre) ; pour la page, seulement quand elle a fini de tourner
  anime($('.dim', ov), [{ opacity: 0 }, { opacity: 1 }], { duration: allr ? 300 : 480, delay: allr ? 760 : ov.classList.contains('supp') || ov.classList.contains('meteoP') ? 280 : 0, easing: 'ease-out' });
  anime($('.x', ov), [{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 520, easing: 'ease-out' });
  if (ov.classList.contains('art')) coupure(ov, src);
  else if (ov.classList.contains('supp')) encart(ov, src, false);
  else if (ov.classList.contains('meteoP')) encart(ov, src, false, true);
  else if (allr && !page(ov, false)) fondu($('.scroll', ov), 200);
}

/** Coupure de presse : elle se soulève de sa place (le trou reste dans le journal), vient vers soi en arc à la taille de
 *  lecture, encore pliée à la hauteur de l'élément d'origine ; puis elle se déroule (derouler) quand l'article est prêt. */
function coupure(ov, src) {
  const cw = $('.clipw', ov), clip = $('.clip', ov), pli = $('.pli', clip), csh = $('.csh', cw);
  ov._geo = null;
  if (!src) { anime(cw, [{ transform: `translate(0px,${px(innerHeight * .7)}) rotate(3deg)` }, { transform: 'translate(0px,0px) rotate(-.6deg)' }], { duration: 480, easing: ENTRE }); return; }
  const s = src.getBoundingClientRect(), d = sansT(cw, () => cw.getBoundingClientRect()), H = cw.offsetHeight;
  const k = s.width / d.width, e0 = Math.max(48, s.height / k), dx = s.left - d.left, dy = s.top - d.top, D = 620;
  if (src.matches('.rart, .uvis, .unehead')) src.classList.add('decoupe');
  ov._geo = { e0, top: d.top };
  ov._cw = anime(cw, ech(30, t => {
    const l = BZ.leve(tr(t, 0, .32)), m = tr(t, .32, 1);
    return { transform: `translate(${px(lerp(dx - 3 * l, 0, BZ.ax(m)))},${px(lerp(dy - 7 * l, 0, BZ.ay(m)))}) scale(${lerp(k * (1 + .03 * l), 1, BZ.ax(m)).toFixed(4)}) rotate(${lerp(.9 * l, -.6, BZ.ax(m)).toFixed(3)}deg)` };
  }), { duration: D, easing: 'linear' });
  const pose = `inset(0 0 calc(100% - ${px(e0)}) 0)`;
  ov._hold = [anime(clip, [{ clipPath: pose }, { clipPath: pose }], { duration: D }),
    anime(pli, [{ opacity: 1, transform: `translateY(${px(e0 - 22)})` }, { opacity: 1, transform: `translateY(${px(e0 - 22)})` }], { duration: D }),
    anime(csh, [{ transform: `scaleY(${(e0 / H).toFixed(4)})` }, { transform: `scaleY(${(e0 / H).toFixed(4)})` }], { duration: D })];
}
/** La coupure se déroule : le pli roule vers le bas et découvre l'article (même geste que le journal). */
function derouler(ov) {
  if (motion.reduced || !ov?._geo || ov.dataset.sort || !ov.isConnected) return;
  const cw = $('.clipw', ov), clip = $('.clip', ov), pli = $('.pli', clip), csh = $('.csh', cw), H = cw.offsetHeight, { e0, top } = ov._geo;
  const e1 = Math.min(H, Math.max(e0 + 120, innerHeight - top + 80));
  const reste = Math.max(0, 620 - (ov._cw?.currentTime || 0) - 120);
  const D = Math.round(clamp(480 + (e1 - e0) * .8, 640, 1100)), o = { duration: D, delay: reste, easing: PAPIER };
  ov._hold?.forEach(a => a?.cancel()); ov._roll?.forEach(a => a?.cancel());
  const L = ov._roll = [
    anime(clip, [{ clipPath: `inset(0 0 calc(100% - ${px(e0)}) 0)` }, { clipPath: `inset(0 0 calc(100% - ${px(e1)}) 0)` }], o),
    anime(pli, [{ opacity: 1, transform: `translateY(${px(e0 - 22)})` }, { opacity: 1, transform: `translateY(${px(e1 - 22)})` }], o),
    anime(csh, [{ transform: `scaleY(${(e0 / H).toFixed(4)})` }, { transform: `scaleY(${(e1 / H).toFixed(4)})` }], o)];
  lacher(L);
}
/** Fermeture de la coupure : elle se replie (le pli remonte), retourne à sa place et s'y pose ; le trou disparaît sous elle. */
function rangerCoupure(ov, src) {
  const cw = $('.clipw', ov), clip = $('.clip', ov), pli = $('.pli', clip), csh = $('.csh', cw);
  [cw, clip, pli, csh].forEach(e => e.getAnimations().forEach(a => a.cancel()));
  const H = cw.offsetHeight, d = sansT(cw, () => cw.getBoundingClientRect());
  if (!src) return [anime(cw, [{ transform: 'rotate(-.6deg)' }, { transform: `translate(0px,${px(innerHeight)}) rotate(4deg)` }], { duration: 340, easing: SORT })];
  const s = src.getBoundingClientRect(), k = s.width / d.width, e0 = Math.max(48, s.height / k), eF = clamp(innerHeight - d.top + 40, e0, H);
  const dx = s.left - d.left, dy = s.top - d.top, D = 720, o = { duration: D };
  const roule = 'cubic-bezier(.5,0,.6,1)';
  return [
    anime(clip, [{ clipPath: `inset(0 0 calc(100% - ${px(eF)}) 0)`, easing: roule }, { offset: .4, clipPath: `inset(0 0 calc(100% - ${px(e0)}) 0)` }, { clipPath: `inset(0 0 calc(100% - ${px(e0)}) 0)` }], o),
    anime(pli, [{ opacity: 1, transform: `translateY(${px(eF - 22)})`, easing: roule }, { offset: .4, opacity: 1, transform: `translateY(${px(e0 - 22)})` }, { opacity: 1, transform: `translateY(${px(e0 - 22)})` }], o),
    anime(csh, [{ transform: `scaleY(${(eF / H).toFixed(4)})`, easing: roule }, { offset: .4, transform: `scaleY(${(e0 / H).toFixed(4)})` }, { transform: `scaleY(${(e0 / H).toFixed(4)})` }], o),
    anime(cw, [{ transform: 'translate(0px,0px) scale(1) rotate(-.6deg)' }, { offset: .34, transform: 'translate(0px,0px) scale(1) rotate(-.6deg)', easing: 'cubic-bezier(.45,0,.4,1)' },
      { offset: .86, transform: `translate(${px(dx - 3)},${px(dy - 7)}) scale(${(k * 1.03).toFixed(4)}) rotate(.6deg)`, easing: 'cubic-bezier(.3,0,.2,1)' },
      { transform: `translate(${px(dx)},${px(dy)}) scale(${k.toFixed(4)}) rotate(0deg)` }], o),
  ];
}

/** Encart saumon : on le tire de sous le journal (il en sort par le bord droit, à la hauteur de la cote), il se soulève
 *  et vient se poser devant soi. Fermeture : le chemin inverse, il se range sous le journal. Renvoie les animations. */
/** gauche : la page glisse de sous le bord gauche du journal (page météo), sinon du bord droit (supplément). */
function encart(ov, src, retour, gauche = false) {
  const sh = $('.sheetx', ov), sc = $('.scroll', ov), pa = J.view && $('.paper', J.view)?.getBoundingClientRect();
  if (!src || !pa) return [anime(sh, retour ? [{ transform: 'none' }, { transform: `translate(0px,${px(innerHeight)})` }] : [{ transform: `translate(0px,${px(innerHeight)})` }, { transform: 'none' }], { duration: retour ? 340 : 480, easing: retour ? SORT : ENTRE })];
  const d = sansT(sh, () => sh.getBoundingClientRect()), s = src.getBoundingClientRect(), W = d.width, so = sc.getBoundingClientRect();
  ov.classList.add('tiroir');
  const dy = s.top - d.top, t0 = gauche ? pa.left - d.left : pa.right - W - d.left, t1 = gauche ? pa.left - 16 - W - d.left : pa.right + 16 - d.left;
  // Tout est « composité » (translate, scale) : pas de découpe animée sur l'encart, donc pas de saccade.
  // La découpe est posée sur la zone de défilement, fixe à l'écran : tant que l'encart est sous le journal, on ne voit
  // que la table entre le bord du journal et la platine ; une fois sorti (en t1, il est entièrement à droite du bord),
  // seule la platine le cache. Le changement de découpe à cet instant est donc invisible.
  const sous = gauche ? `inset(-100vh ${px(so.right - pa.left + 1)} -100vh 0px)` : `inset(-100vh 0px -100vh ${px(pa.right - so.left + 1)})`, libre = gauche ? `inset(-100vh -100vw -100vh 0px)` : `inset(-100vh 0px -100vh -100vw)`;
  const tr = (x, y) => `${px(x)} ${px(y)}`, ES = 'cubic-bezier(.42,0,.2,1)', EO = 'cubic-bezier(.35,0,.25,1)';
  sh.style.transformOrigin = gauche ? '0% 50%' : '100% 50%';
  const k = (gauche ? pa.left - so.left : innerWidth - pa.right) < 60 ? .3 : .4, D = k < .35 ? 800 : 940;
  let L;
  if (!retour) L = [
    anime(sh, [{ translate: tr(t0, dy), easing: ES }, { offset: k, translate: tr(t1, dy - 10), easing: EO }, { translate: tr(0, 0) }], { duration: D }),
    anime(sh, [{ scale: '1' }, { offset: k, scale: '1', easing: 'ease-in-out' }, { offset: k + (1 - k) * .45, scale: '1.035', easing: 'ease-in-out' }, { scale: '1' }], { duration: D }),
    anime(sc, [{ clipPath: sous }, { offset: k, clipPath: sous, easing: 'step-end' }, { offset: Math.min(1, k + .001), clipPath: libre }, { clipPath: libre }], { duration: D })];
  else {
    const r = .55, D2 = 780;
    L = [
      anime(sh, [{ translate: tr(0, 0), easing: EO }, { offset: r, translate: tr(t1, dy - 10), easing: ES }, { translate: tr(t0, dy) }], { duration: D2 }),
      anime(sh, [{ scale: '1', easing: 'ease-in-out' }, { offset: r * .5, scale: '1.035', easing: 'ease-in-out' }, { offset: r, scale: '1' }, { scale: '1' }], { duration: D2 }),
      anime(sc, [{ clipPath: libre }, { offset: r, clipPath: libre, easing: 'step-end' }, { offset: r + .001, clipPath: sous }, { clipPath: sous }], { duration: D2 })];
  }
  fini(L).then(() => { ov.classList.remove('tiroir'); if (!retour) { L[2]?.cancel(); sc.style.clipPath = ''; } });
  return L;
}

/** Coupe un polygone convexe par le demi-plan f(X) ≤ 0. */
function clipHalf(poly, f) { const out = []; for (let i = 0; i < poly.length; i++) { const A = poly[i], B = poly[(i + 1) % poly.length], fa = f(A), fb = f(B); if (fa <= 0) out.push(A); if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } return out; }
/** « Voir plus » : la page visible du journal se corne par le coin bas-droit et tourne vers la gauche ; dessous, la page
 *  spéciale posée sur la table. Ligne de pli calculée, verso éclairé, ombre portée sur la page découverte. Fermeture :
 *  la page du journal revient. Renvoie les animations, ou null si le journal n'est pas à l'écran. */
function page(ov, retour) {
  const pr = J.view && $('.paper', J.view)?.getBoundingClientRect(), or = ov.getBoundingClientRect();
  if (!pr) return null;
  const x0 = Math.max(pr.left, or.left) - or.left, x1 = Math.min(pr.right, or.right) - or.left, y0 = Math.max(pr.top, or.top) - or.top, y1 = Math.min(pr.bottom, or.bottom) - or.top;
  const W = x1 - x0, H = y1 - y0; if (W < 80 || H < 80) return null;
  const fond = $('.fond', ov), sc = $('.scroll', ov), remo = $('.remo', ov), feuille = $('.feuille', ov);
  if (!fond || !feuille) return null;
  const rect = [[0, 0], [W, 0], [W, H], [0, H]], N = 40, D = retour ? 700 : 960;
  const poly = P => { P = P.length ? P.slice() : [[W, H]]; while (P.length < 6) P.push(P[P.length - 1]); return 'polygon(' + P.map(p => px(p[0] + x0) + ' ' + px(p[1] + y0)).join(',') + ')'; };
  const geo = p => {
    if (p < .002) return { rem: [], flap: [], M: [W, H], n: [.7071, .7071], lift: 0 };
    const P = [W - (2 * W + 80) * p, H - .22 * H * Math.sin(Math.PI * Math.min(1, p * 1.05))];
    const dx = W - P[0], dy = H - P[1], L = Math.hypot(dx, dy), n = [dx / L, dy / L], M = [(W + P[0]) / 2, (H + P[1]) / 2];
    const f = X => (X[0] - M[0]) * n[0] + (X[1] - M[1]) * n[1], rem = clipHalf(rect, X => -f(X));
    return { rem, flap: rem.map(X => { const d = f(X); return [X[0] - 2 * d * n[0], X[1] - 2 * d * n[1]]; }), M, n, lift: Math.sin(Math.PI * p) };
  };
  // Un seul moteur, image par image : tous les calques (page découverte, ombre, rabat, reflet) reçoivent leur état dans
  // la même image. Avec plusieurs animations séparées, le navigateur pouvait en avancer une avant les autres pendant
  // une image : le coin montrait alors la page d'avant (l'« éclat »).
  ov._tour?.cancel();
  const fs = $('.fs', feuille), op = $('.op', remo), sty = [fond, sc, remo, feuille, fs, op].filter(Boolean);
  const pose = p => {
    const g = geo(p), r = poly(g.rem);
    fond.style.clipPath = sc.style.clipPath = r; if (remo) remo.style.clipPath = r;
    if (feuille) feuille.style.clipPath = poly(g.flap);
    if (fs) fs.style.transform = `translate(${px(g.M[0] + x0)},${px(g.M[1] + y0)}) rotate(${Math.atan2(g.n[0], -g.n[1]).toFixed(4)}rad) translate(-1500px,0px)`;
    if (op) { op.style.opacity = Math.min(1, g.lift * 3).toFixed(3); op.style.transform = `translate(${px(g.M[0] + x0)},${px(g.M[1] + y0)}) rotate(${Math.atan2(-g.n[0], g.n[1]).toFixed(4)}rad) translate(-1500px,0px) scaleY(${(.4 + g.lift).toFixed(3)})`; }
  };
  const net = () => { for (const e of [remo, feuille, fs, op]) if (e) e.style.clipPath = e.style.transform = e.style.opacity = ''; };
  let t0 = 0, raf = 0, fin, stop = false;
  const tour = { finished: new Promise(r => fin = r), cancel() { if (stop) return; stop = true; cancelAnimationFrame(raf); net(); fin(); if (ov._tour === tour) ov._tour = null; } };
  const pas = now => {
    if (stop) return;
    if (!t0) t0 = now;
    const t = Math.min(1, (now - t0) / D);
    if (t < 1) { pose(retour ? 1 - BZ.page(t) : BZ.page(t)); raf = requestAnimationFrame(pas); return; }
    // dernière image : état final posé d'un coup, dans la même image que le nettoyage
    if (retour) pose(0); else { fond.style.clipPath = sc.style.clipPath = poly(rect); net(); }
    stop = true; if (ov._tour === tour) ov._tour = null; fin();
  };
  pose(retour ? 1 : 0);                                         // état de départ posé tout de suite, avant la première image
  raf = requestAnimationFrame(pas); ov._tour = tour;
  return [tour];
}

/** Fermeture : coupure rangée, encart glissé sous le journal, page qui revient. Puis la couche est masquée. */
function sortie(w) {
  const ov = $('.ov', w); if (!ov || ov.dataset.sort) return;
  const fin = () => {
    if (!ov.isConnected || w.classList.contains('on')) return;          // rouverte entre-temps
    ov._tour?.cancel(); ov.getAnimations({ subtree: true }).forEach(a => a.cancel()); ov.classList.remove('on', 'sort'); delete ov.dataset.sort; w.hidden = true; w._vite = false;
    for (const e of $$('.fond, .scroll', ov)) e.style.clipPath = '';
    w._src?.classList.remove('decoupe');
  };
  if (w._vite || !ov.classList.contains('on')) return fin();
  ov.dataset.sort = '1'; ov.classList.add('sort');
  const L = [], src = w._src?.isConnected ? w._src : null;
  if (motion.reduced) L.push(anime(ov, [{ opacity: 0 }], { duration: 140, easing: 'ease-in' }));
  else {
    L.push(anime($('.dim', ov), [{ opacity: 0 }], { duration: 340, easing: 'ease-in' }), anime($('.x', ov), [{ opacity: 0 }], { duration: 120 }));
    if (ov.classList.contains('art')) L.push(...rangerCoupure(ov, src));
    else if (ov.classList.contains('supp')) L.push(...encart(ov, src, true));
    else if (ov.classList.contains('meteoP')) L.push(...encart(ov, src, true, true));
    else if (ov.classList.contains('allr')) L.push(...(page(ov, true) || [anime(ov, [{ opacity: 0 }], { duration: 200, easing: 'ease-in' })]));
  }
  fini(L).then(fin);
}
/** La petite annonce choisie est entourée au stylo rouge : le trait est tracé, d'un seul geste. */
function entourer(b) {
  $$('.pa .stylo', J.view).forEach(x => x.remove());
  b.insertAdjacentHTML('beforeend', '<svg class="stylo" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M10 58C5 28 36 7 62 9 88 12 98 33 95 56 92 81 63 95 38 92 13 89 2 68 8 46 11 37 18 30 26 25"/></svg>');
  const s = b.lastElementChild.firstElementChild;
  if (motion.reduced) fondu(b.lastElementChild, 160);
  else anime(s, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 480, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'backwards' });
}

// ---------------- gestes ----------------
function bind() {
  const v = J.view, paper = $('.paper', v), top = $('.top', v);
  const deplier = () => {
    if (!paper.classList.contains('folded')) return;
    $('.hint', v).classList.remove('on'); store.set('app.auj.deplie', 'auj-' + iso10(new Date()));
    top.removeAttribute('role'); top.removeAttribute('tabindex'); top.removeAttribute('aria-label');
    depliage(paper);
  };
  top.addEventListener('click', e => { if (paper.classList.contains('folded')) deplier(); else if (e.target.closest('.unehead')) ouvrirUne(e.target); });
  top.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && paper.classList.contains('folded')) { e.preventDefault(); deplier(); } });
  v.onclick = e => {
    const b = e.target;
    if (b.closest('.rejouer')) return rejouer();
    if (b.closest('.lireUne')) return ouvrirUne(b.closest('.lireUne'));
    if (b.closest('.openTop')) { J.sCtry = J.ctry; return ouvrirSupp(b.closest('.openTop')); }
    if (b.closest('.openAll')) return ouvrirToutes(b.closest('.openAll'));
    const s = b.closest('.somm [data-p]'); if (s) { const f = $('.folio.' + s.dataset.p, v); scrollTo({ top: f.getBoundingClientRect().top + scrollY - 70, behavior: motion.reduced ? 'auto' : 'smooth' }); return; }
    const r = b.closest('.rart'); if (r) return ouvrirSortie(r.dataset.u, r);
    const d = b.closest('[data-dead]'); if (d) { const n = Object.values({ ...(J.charts?.noms || {}), ...(J.hist?.noms || {}) }).find(x => x[2] === d.dataset.dead), t = Object.values(J.charts.pays).flatMap(ch => ch.titres || []).find(x => x.uri === d.dataset.dead) || (n && { titre: n[0], artistes: [{ nom: n[1] }], uri: n[2] }); if (t) { setQueue([{ ...base.pisteClassement(t), world: 'aujourdhui', why: _t("Nécrologie · un dernier tour") }], { ctx: { label: fr("Aujourd’hui · un dernier tour"), world: 'aujourdhui' }, autoplay: true }); toast(`${_t("Recueillement : un dernier tour pour « {0} »", [t.titre])}`); } return; }
    const pa = b.closest('[data-pa]'); if (pa) { entourer(pa); setQueue(pistesPA(), { ctx: { label: fr("Aujourd’hui · petites annonces"), world: 'aujourdhui' }, start: +pa.dataset.pa, autoplay: true }); return; }
    if (b.closest('.coupon')) { toast(_t("Découpé ! Sillons reste gratuit, et tes données restent chez toi.")); return; }
    if (b.closest('.cacher')) { basculerCacher(); J.view.querySelector('.cacher')?.focus(); return; }
    if (b.closest('.cAlea')) return jouerTopAleatoire(J.ctry);
    const mp = b.closest('[data-mp]'); if (mp) { J.sCtry = mp.dataset.mp; memoire(J.charts); return ouvrirSupp(depuisCote()); }
    const mt = b.closest('.mTous'); if (mt) return ouvrirMeteo(mt);
    const du = b.closest('.durees [data-d]'); if (du) return changerDuree(+du.dataset.d);
    if (b.closest('.cTabs, .cRows, .cxRows')) clicCote(e, false);
  };
  v.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.cRows li[data-i], .cxRows li[data-i]')) clicCote(e, false); };
}

// suite d'un classement : le Viral 50 du pays s'il existe, puis les Top 50 des autres pays (Monde, ton pays, voisins…)
source('aujourdhui', async (ctx, { neuf }) => {
  if (ctx.kind !== 'chart' || !J.charts) return [];
  const g = J.charts.pays, vir = J.charts.viral?.[ctx.code];
  const listes = [];
  if (vir?.titres?.length) listes.push(vir.titres.map(t => ({ ...base.pisteClassement(t), world: 'aujourdhui', why: `${_t("Viral 50 {0} · n° {1}", [nomC(ctx.code), t.rang])}` })));
  const ordre = [...new Set(['global', pays0, ...Object.keys(g)])].filter(c => c !== ctx.code && g[c]);
  for (const c of ordre) listes.push(g[c].titres.map(t => pisteDe(c, t)));
  for (const L of listes) { const ok = L.filter(neuf); if (ok.length >= 5) return ok; }
  return [];
});

// la ligne qui joue et les notes se mettent à jour sans tout redessiner
on('player', () => { if (!vis()) return; const k = current()?.key; $$('.rows li[data-i]').forEach(li => { const T = J.charts.pays[li.dataset.c]?.titres?.[+li.dataset.i]; li.classList.toggle('playing', !!T && base.pisteClassement(T).key === k); }); });
on('rates', () => { if (vis() && J.charts) { renderCote(); majSorties(); } });
// réglages changés ailleurs (Profil › Réglages › Aujourd'hui, ou un autre appareil)
on('sync', k => { if (k === 'app.auj.duree') J.duree = store.get('app.auj.duree', 30); else if (k === 'app.auj.cacher') J.cacher = store.get('app.auj.cacher', false); else return; if (vis() && J.charts) { renderCote(); majSorties(); } });
on('route', r => { if (r === 'aujourdhui') return; for (const w of Object.values(wraps)) if (!w.hidden) fermer(w, true); });
export const aujourdhuiState = J;

// Cote des titres, onglets des pays : sur ordinateur, la molette et le glisser à la souris font défiler la rangée
document.addEventListener('wheel', e => {
  const c = e.target.closest?.('.qj .ctabs'); if (!c || c.scrollWidth <= c.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
  const max = c.scrollWidth - c.clientWidth; if ((e.deltaY < 0 && c.scrollLeft <= 0) || (e.deltaY > 0 && c.scrollLeft >= max - 1)) return;
  c.scrollLeft += e.deltaY; e.preventDefault();
}, { passive: false });
{
  let g = null;
  document.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || e.button) return; const c = e.target.closest?.('.qj .ctabs'); if (c && c.scrollWidth > c.clientWidth) g = { c, x: e.clientX, l: c.scrollLeft, bouge: false }; });
  document.addEventListener('pointermove', e => { if (!g) return; const d = e.clientX - g.x; if (Math.abs(d) > 4) g.bouge = true; if (g.bouge) g.c.scrollLeft = g.l - d; });
  document.addEventListener('pointerup', () => { if (g?.bouge) { const c = g.c, stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; c.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => c.removeEventListener('click', stop, { capture: true }), 50); } g = null; });
}
