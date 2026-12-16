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
import { $, $$, esc, ic, motion, norm } from '../util.js?v=2026.12.16-21';
import { store } from '../store.js?v=2026.12.16-21';
import { on } from '../events.js?v=2026.12.16-21';
import { P, current, setQueue, source } from '../player.js?v=2026.12.16-21';
import { R, getRate, estIA } from '../rates.js?v=2026.12.16-21';
import { header } from '../ui/header.js?v=2026.12.16-21';
import { toast } from '../ui/toast.js?v=2026.12.16-21';
import { openLayer, closeLayer } from '../ui/couches.js?v=2026.12.16-21';
import { dz, fromDz } from '../deezer.js?v=2026.12.16-21';
import { lienArtiste } from '../ui/artiste.js?v=2026.12.16-21';
import { distances } from '../gouts.js?v=2026.12.16-21';
import * as base from '../base.js?v=2026.12.16-21';
import { VERSION } from '../version.js?v=2026.12.16-21';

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
const TYPE = { album: 'Album', single: 'Single', ep: 'EP', compilation: 'Compilation' };
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
const iso10 = d => d.toISOString().slice(0, 10);
function quand(date) {
  const d = Math.round((Date.parse(iso10(new Date())) - Date.parse(date)) / 864e5);
  return d <= 0 ? 'aujourd’hui' : d === 1 ? 'hier' : `il y a ${d} jours`;
}
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;

// ---------------- état ----------------
const DUREES = [[7, '7 jours'], [30, '30 jours'], [90, '3 mois'], [180, '6 mois']];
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
const mvHtml = m => !m ? '' : m === 'NOUV' ? '<span class="nw">NOUV.</span>' : `<span class="mv ${m[0] === '▲' ? 'up' : m[0] === '▼' ? 'dn' : 'eq'}">${m}</span>`;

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
    if (g?.suivi) R2.push([60, `Tu suis ${an}.`]);
    if (g?.aime) R2.push([20 + 8 * (Math.min(g.aime, 5) - 1), `Tu as aimé ${g.aime > 1 ? g.aime + ' de ses titres' : 'un de ses titres'}.`]);
    if (g?.sp || ids.has(aid)) R2.push([12 + 2 * Math.min(g?.sp || 1, 5), `Tu as liké ${an} sur Spotify.`]);
    if (d === 1) R2.push([10, `${an} est proche de tes artistes.`]); else if (d === 2) R2.push([5, `${an} est à deux pas de tes goûts.`]); else if (d === 3) R2.push([2, `${an} est à trois pas de tes goûts.`]);
    if (pop) R2.push([Math.min(10, 2 * pop.length), `${an} est dans le Top 50 ${pop.map(c => c === 'global' ? 'Monde' : J.charts.pays[c]?.nom).filter(Boolean).slice(0, 3).join(', ')} aujourd’hui.`]);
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
function majSorties() { if (!vis() || !J.charts) return; J.S = sorties(); renderRels(); const n = $('.openAll', J.view); if (n) n.innerHTML = `Toutes les sorties (${J.S.toutes.length}) <em>›</em>`; }

// ---------------- la une ----------------
const BANK = {
  sortie: { kick: 'Exclusif · tombé {Q}', h: ['{A} frappe encore !', 'Il l’a fait : {A} sort « {T} »', '« {T} » : le nouveau {A} est là !'] },
  montee: { kick: 'Flambée à la Bourse des titres', h: ['+{N} places ! « {T} » s’envole {P}', '{A} : l’ascension folle', '« {T} » grimpe de {N} rangs !'] },
  n1: { kick: 'Coup de tonnerre au sommet', h: ['{A} détrône {B} !', 'Le monde entier chante « {T} »', '{A} prend la tête du monde'] },
  calme: { kick: 'Tour du monde des n° 1', h: ['Rien ne bouge : la planète retient son souffle', 'Calme plat au sommet : tour du monde des n° 1'] },
};
function composerUne(S) {
  // la une est fixée pour toute la journée : noter ses titres ne la fait ni disparaître ni changer
  const jour = iso10(new Date()), sv = store.get('app.auj.une', null);
  if (sv?.jour === jour && sv.une?.hl) return sv.une;
  const day = Math.floor(Date.now() / 864e5), g = J.charts?.pays || {};
  const W = g.global;
  let une = null;
  const s0 = S.mines.find(x => x.tes && (Date.parse(iso10(new Date())) - Date.parse(x.date)) / 864e5 <= 2);
  if (s0) une = { g: 'sortie', v: { A: s0.an, T: s0.nom, Q: quand(s0.date) }, rel: s0 };
  if (!une) { // plus forte montée (Monde, puis ton pays)
    let best = null;
    for (const code of ['global', pays0]) for (const t of g[code]?.titres || []) { const m = mouvement(code, t); if (m[0] === '▲' && +m.slice(1) > 5 && (!best || +m.slice(1) > best.n)) best = { n: +m.slice(1), t, code }; }
    if (best) une = { g: 'montee', v: { A: best.t.artistes?.[0]?.nom, T: best.t.titre, N: best.n, P: best.code === 'global' ? 'dans le monde' : 'en ' + g[best.code]?.nom }, t: best.t, code: best.code };
  }
  if (!une && W?.titres?.[0]) {
    const a = avant('global'), t1 = W.titres[0];
    if (a && a.ids[0] !== idOf(t1.uri)) { const old = (J.hist.jours[a.date].global || [])[0]; const ot = W.titres.find(t => idOf(t.uri) === old); une = { g: 'n1', v: { A: t1.artistes?.[0]?.nom, B: ot?.artistes?.[0]?.nom || 'l’ancien n° 1', T: t1.titre }, t: t1 }; }
  }
  if (!une) une = { g: 'calme', v: {} };
  if (une.v.T) une.v.T = base.titreLisible(une.v.T);
  const b = BANK[une.g], fill = f => f.replace(/\{(\w)\}/g, (_, k) => une.v[k] ?? '');
  // titre du jour tiré de la banque ; trop long pour une manchette (titres à rallonge) : la variante la plus courte
  const H = b.h.map(fill); let hl = H[day % H.length];
  if (hl.length > 58) hl = H.reduce((a, x) => x.length < a.length ? x : a);
  une.kick = fill(b.kick); une.hl = hl;
  store.set('app.auj.une', { jour, une });
  return une;
}
function tourDuMonde() {
  const g = J.charts?.pays || {};
  return ['global', pays0, 'br', 'jp', 'ng', 'kr', 'us'].filter((c, i, a) => g[c]?.titres?.[0] && a.indexOf(c) === i).slice(0, 4).map(c => ({ c, nom: c === 'global' ? 'Monde' : g[c].nom, t: g[c].titres[0] }));
}

// ---------------- rendu ----------------
export function renderAujourdhui(view) {
  J.view = view; view.removeAttribute('style'); delete view.dataset.c; delete view.dataset.e;
  view.className = 'view qj w-auj';
  view.innerHTML = `${header({ titre: 'Aujourd’hui', monde: 'aujourdhui' })}<div class="feed"><p class="loadp">L’édition du jour sort des presses…</p></div><div class="hint"><span>Touche le journal pour le déplier</span></div>`;
  (async () => {
    const [c, r] = await Promise.all([base.classements(), base.sorties()]);
    if (!vis()) return;
    if (!c?.pays) { $('.feed', view).innerHTML = `<div class="paper"><p class="loadp">Le journal n’a pas pu être livré (réseau ?).</p><p style="text-align:center"><button type="button" class="pill" data-retry>Réessayer</button></p></div>`; $('[data-retry]', view).onclick = () => renderAujourdhui(view); return; }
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
  <article class="paper${plie ? ' folded' : ' open'}" aria-label="Le Quotidien Sillons du ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}">
    <div class="unebox">
      <div class="top" ${plie ? 'role="button" tabindex="0" aria-label="Déplier le journal"' : ''}>
        <div class="mhead">
          <div class="ear"><small>Météo des charts</small><b>${meteo[0] ? meteo[0].temp + '°' : '–'}</b><i>${meteo[0] ? esc(meteo[0].nom) + ' au beau fixe' : 'en attente'}</i></div>
          <div class="mt"><small>Le Quotidien</small><span class="name ink">SILLONS</span></div>
          <div class="ear"><small>Prix</small><b>30 s</b><i>d’écoute, pas un sou</i></div>
        </div>
        <div class="dline"><span>N° ${numero}</span><span>Édition du jour</span><span>${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}</span></div>
        <div class="devise">« Tout ce qui tourne, tout ce qui sort, imprimé pour toi seul »</div>
        <div class="unehead"><div class="kick">${esc(J.une.kick)}</div><h1 class="hl ink">${esc(J.une.hl)}</h1><div class="stamp ustamp" ${J.une.g === 'sortie' ? '' : 'hidden'}>EXCLUSIF</div></div>
      </div>
      <div class="flapwrap"><div class="flap"><div class="uvis">${uneVisuel()}</div><i class="pliO" aria-hidden="true"></i><i class="verso" aria-hidden="true"></i></div></div>
    </div>
    <div class="rest">
      <nav class="somm" aria-label="Sommaire"><b>Sommaire</b>
        <button type="button" data-p="p2"><span>p. 2</span>Ce qui tourne</button><button type="button" data-p="p3"><span>p. 3</span>Sorties</button><button type="button" data-p="p4"><span>p. 4</span>Météo, nécro</button><button type="button" data-p="p5"><span>p. 5</span>Annonces</button></nav>
      <div class="folio p2">Page 2 · Ce qui tourne</div>
      <button type="button" class="shb openTop" aria-label="Ouvrir la cote complète, le top 50"><span class="sh">La cote des titres <small>Top 50 Spotify</small></span><em>›</em></button>
      <div class="idx">${indice()}</div>
      <div class="ctabs cTabs" role="group" aria-label="Classement par pays"></div>
      <button type="button" class="cacher" role="switch" aria-checked="${J.cacher}"><i aria-hidden="true"></i>Cacher les titres que j’ai déjà notés</button>
      <ol class="rows cRows"></ol>
      <button type="button" class="morel openTop">La cote complète : le top 50 <em>›</em></button>
      <div class="folio p3">Page 3 · ${S.mines.length ? 'Les sorties de tes artistes' : 'Les sorties du moment'}</div>
      <div class="durees" role="group" aria-label="Période des sorties"><span>Sorties des</span>${DUREES.map(([n, l]) => `<button type="button" data-d="${n}" aria-pressed="${n === J.duree}">${l}</button>`).join('')}</div>
      <div class="rcols rCols"></div>
      <button type="button" class="morel openAll">Toutes les sorties (${S.toutes.length}) <em>›</em></button>
      <div class="folio p4">Page 4 · Météo des charts · Carnet</div>
      <div class="meteo"><div class="sh">Météo des charts <small>le monde, pays par pays</small></div>
        <div class="mmap">${meteo.slice(0, 6).map(m => `<div class="${m.temp >= 25 ? 'hot' : m.temp <= 10 ? 'cold' : ''}"><i>${m.icon}&#xFE0E;</i><b>${esc(m.nom)}</b><span>${m.temp}°</span></div>`).join('')}</div>
        <p><b>Bulletin :</b> ${esc(bulletin(meteo))}</p></div>
      <div class="necro"><div class="cr" aria-hidden="true">✝ ✝ ✝</div><h3>Ils quittent le top</h3><div class="intro">Leurs auditeurs ont la douleur de vous faire part de leur sortie du classement mondial.</div><div class="nList">${necro()}</div></div>
      <div class="folio p5">Page 5 · Petites annonces</div>
      <div class="pa pList"><p class="empty">Les annonces arrivent…</p></div>
      <div class="recl"><small>Réclame</small><b>Pastilles Refrain</b><p>Souveraines contre l’air qui reste coincé dans la tête. Une pastille, un nouveau titre, et c’est fini.</p><div class="bx" aria-hidden="true"></div><p style="font:italic 400 12px var(--f-old)">En vente chez tous les disquaires imaginaires.</p></div>
      <button type="button" class="coupon"><b>Bon à découper : abonnement à vie</b>Prix : 0 F. Tes données restent chez toi. Découpe selon le pointillé.</button>
      <div class="colo">Imprimé ${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')} d’après les classements Spotify du ${J.charts.pays.global?.maj || '—'}.<br>Tirage : 1 exemplaire, le tien. Ne pas jeter sur la voie publique.</div>
    </div>
    <i class="ombre loin" aria-hidden="true"></i><i class="ombre pres" aria-hidden="true"></i>
  </article>
  <button type="button" class="rejouer">↻ Rejouer l’arrivée du journal</button>`;
  renderCote(); renderRels(); bind();
  if (plie) arrivee($('.paper', v));
  requestAnimationFrame(fitHl); document.fonts?.ready.then(fitHl); setTimeout(fitHl, 400);
  annonces();
  chargerReseau().then(majSorties).catch(() => { });
  if (J.duree > 60) chargerDzRel().then(majSorties).catch(() => { });
}
function fitHl() {
  const h = J.view && $('.hl', J.view); if (!h || !h.offsetWidth) return;
  const desk = matchMedia('(min-width:1100px)').matches;
  let s = desk ? 84 : 64;
  while (s > 26) { h.style.fontSize = s + 'px'; const lines = Math.round(h.scrollHeight / (s * .98)); if (h.scrollWidth <= h.clientWidth + 1 && lines <= (s <= 34 ? 4 : 3)) break; s -= 2; }
}
addEventListener('resize', () => { if (vis()) fitHl(); });

function uneVisuel() {
  const u = J.une;
  let fig, deck;
  if (u.g === 'sortie') {
    const r = u.rel;
    fig = `<figure style="margin:0"><div class="pic tram">${img(r.pochette, 'cvimg', 'Pochette de ' + r.nom)}<span class="nouv">NOUVEAU</span></div><figcaption>La pochette de « ${esc(r.nom)} ».</figcaption></figure>`;
    deck = `${TYPE[r.type] || 'Sortie'} sorti ${quand(r.date)} : « ${r.nom} ». ${r.why} Notre envoyé spécial raconte.`;
  } else if (u.g === 'montee' || u.g === 'n1') {
    const t = u.t;
    fig = `<figure style="margin:0"><div class="pic tram">${img(t.pochette, 'cvimg', 'Pochette de ' + t.titre)}</div><figcaption>« ${esc(t.titre)} », ${esc(t.artistes?.[0]?.nom || '')}.</figcaption></figure>`;
    deck = u.g === 'montee' ? `« ${t.titre} » gagne ${u.v.N} places ${u.v.P}, et pointe au ${t.rang}e rang. ${base.ecoutesTxt(t.ecoutes)} d’écoutes au compteur.` : `« ${t.titre} » passe en tête du classement mondial Spotify, devant ${u.v.B}. ${base.ecoutesTxt(t.ecoutes)} d’écoutes.`;
  } else {
    const T = tourDuMonde();
    fig = `<figure style="margin:0"><div class="pic"><div class="g4">${T.map(x => `<div><small>${esc(x.nom)}</small><b>${esc(x.t.titre)}</b><span>${esc(x.t.artistes?.[0]?.nom || '')}</span></div>`).join('')}</div></div><figcaption>Les n° 1 du jour.</figcaption></figure>`;
    deck = 'Pas de nouvelle sortie chez tes artistes, pas de montée éclair : on en profite pour faire le tour des n° 1 de la planète.';
  }
  return fig + `<div><p class="deck">${esc(deck)}</p><button type="button" class="more lireUne">Lire l’article ›</button></div>`;
}

// p. 2 : la cote
function ongletsPays(sel) {
  const g = J.charts.pays, P0 = store.get('app.passeport', {});
  const L = [...new Set(['global', pays0, ...Object.keys(P0), 'us', 'gb', 'br', 'jp', 'kr', 'ng', 'es', 'de'])].filter(c => g[c]).slice(0, 9);
  if (!L.includes(sel)) L.push(sel);
  const autres = Object.keys(g).filter(c => !L.includes(c)).sort((a, b) => g[a].nom.localeCompare(g[b].nom, 'fr'));
  return L.map(c => `<button type="button" data-c="${c}" aria-pressed="${c === sel}">${esc(c === 'global' ? 'Monde' : g[c].nom)}</button>`).join('')
    + `<select aria-label="Autres pays"><option value="">Autres pays…</option>${autres.map(c => `<option value="${c}">${esc(g[c].nom)}</option>`).join('')}</select>`;
}
function ligne(code, t, i, grand) {
  const it = pisteDe(code, t), r = getRate(it)?.r, cur = current()?.key === it.key;
  return `<li tabindex="0" data-c="${code}" data-i="${i}" class="${r ? 'rated-' + r : ''}${cur ? ' playing' : ''}" aria-label="${t.rang}, ${esc(t.titre)}, ${esc(it.artists.join(', '))}. Écouter"><span class="rk">${t.rang}</span>${grand ? img(t.pochette, 'cv cvimg') : ''}<div style="min-width:0"><b>${esc(base.titreLisible(t.titre))}</b><span class="ar">${it.artists.map((a, j) => lienArtiste(a, j === 0 ? { sp: it.spArtist || '' } : {})).join(', ')}</span></div><div style="text-align:right">${mvHtml(mouvement(code, t))}${grand && t.ecoutes ? `<span class="ec">${base.ecoutesTxt(t.ecoutes)}</span>` : ''}</div></li>`;
}
const nomC = code => code === 'global' ? 'Monde' : J.charts.pays[code]?.nom || code;
function pisteDe(code, t) {
  return { ...base.pisteClassement(t), world: 'aujourdhui', why: `Top 50 ${nomC(code)} · n° ${t.rang}${t.ecoutes ? ' · ' + base.ecoutesTxt(t.ecoutes) + ' d’écoutes' : ''}` };
}
function renderCote() {
  const v = J.view; $('.cTabs', v).innerHTML = ongletsPays(J.ctry);
  const T = J.charts.pays[J.ctry]?.titres || [];
  const vis5 = T.map((t, i) => [t, i]).filter(([t]) => !estIA(pisteDe(J.ctry, t)) && (!J.cacher || !getRate(pisteDe(J.ctry, t)))).slice(0, 5);
  $('.cRows', v).innerHTML = vis5.map(([t, i]) => ligne(J.ctry, t, i)).join('') || '<li class="empty">Tu as déjà noté tous ces titres.</li>';
  $('.cacher', v)?.setAttribute('aria-checked', J.cacher);
}
function indice() {
  const W = J.charts.pays.global; const tot = (W?.titres || []).reduce((s, t) => s + (t.ecoutes || 0), 0);
  const a = avant('global'), entrees = a ? W.titres.filter(t => !a.ids.includes(idOf(t.uri))).length : null;
  return `<span>Indice<br>Sillons 50</span><svg viewBox="0 0 160 26" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="#1B1714" stroke-width="1.5" points="${(W?.titres || []).slice(0, 16).map((t, i) => `${i * 10.6},${(24 - Math.min(22, Math.log10(Math.max(10, t.ecoutes || 10)) * 2.2)).toFixed(1)}`).join(' ')}"/></svg><b>${base.ecoutesTxt(tot)}</b>`
    + (entrees != null ? `<span class="ne">${entrees} nouvelles entrées depuis ${a.date}</span>` : '');
}
// supplément saumon
let wraps = {};
function surcouche(nom, html) {
  if (!wraps[nom]) {
    const w = document.createElement('div'); w.className = 'qj q-wrap'; w.hidden = true; w.dataset.lateral = '1';
    // la couche reste affichée le temps de sa sortie (couches.js ne la masque pas) : on la masque à la fin du mouvement ;
    // toute fermeture (✕, fond, Échap, changement d'écran) passe par closeLayer, qui retire « on » : on la surveille
    w.dataset.keep = '1'; new MutationObserver(() => { if (!w.classList.contains('on')) sortie(w); }).observe(w, { attributes: true, attributeFilter: ['class'] });
    document.body.appendChild(w); wraps[nom] = w;
  }
  const w = wraps[nom]; w.innerHTML = html; return w;
}
function ouvrir(w, from) {
  const ov = $('.ov', w); w.hidden = false; ov.classList.add('on'); openLayer(w, from);
  $('.scroll', ov).scrollTop = 0;
  $('.x', ov).onclick = () => fermer(w); $('.dim', ov).onclick = () => fermer(w);
  entree(ov);
}
function fermer(w, vite) { if (vite) w._vite = true; closeLayer(w); if (vite) sortie(w); }
function ouvrirSupp(from) {
  const w = surcouche('supp', `<div class="ov supp" role="dialog" aria-modal="true" aria-label="La cote complète, top 50"><div class="dim"></div><div class="scroll"><div class="sheetx">
    <div class="kicker" style="text-align:center;color:#5a4334;font:500 12px/1.3 var(--f-type);letter-spacing:.14em;text-transform:uppercase">Supplément · pages saumon</div>
    <h2>La Cote des Titres</h2><div class="sub">Les 50 valeurs du jour, ${esc(nomC(J.sCtry))}${J.charts.pays[J.sCtry]?.maj ? ' · Spotify, ' + esc(J.charts.pays[J.sCtry].maj) : ''}</div>
    <div class="ctabs sTabs" role="group" aria-label="Pays">${ongletsPays(J.sCtry)}</div>
    <button type="button" class="cacher" role="switch" aria-checked="${J.cacher}"><i aria-hidden="true"></i>Cacher les titres que j’ai déjà notés</button>
    <ol class="rows sRows">${(J.charts.pays[J.sCtry]?.titres || []).map((t, i) => estIA(pisteDe(J.sCtry, t)) || (J.cacher && getRate(pisteDe(J.sCtry, t))) ? '' : ligne(J.sCtry, t, i, true)).join('')}</ol></div></div>
    <button type="button" class="x" aria-label="Fermer le supplément">✕</button></div>`);
  if (!w.hidden && w.classList.contains('on')) { $('.x', w).onclick = () => fermer(w); $('.dim', w).onclick = () => fermer(w); $('.ov', w).classList.add('on'); }
  else ouvrir(w, from);
  w.onclick = e => { if (e.target.closest('.x,.dim')) return; clicCote(e, true); }; w.onchange = e => { if (e.target.matches('select') && e.target.value) { J.sCtry = e.target.value; memoire(J.charts); ouvrirSupp(); $('.sTabs select', w)?.focus(); } };
  w.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('li[data-i]')) clicCote(e, true); };
}
function basculerCacher() { J.cacher = !J.cacher; store.set('app.auj.cacher', J.cacher); renderCote(); if (wraps.supp && !wraps.supp.hidden) { ouvrirSupp(); wraps.supp.querySelector('.cacher')?.focus(); } }
function clicCote(e, supp) {
  if (e.target.closest('.cacher')) { basculerCacher(); if (!supp) J.view.querySelector('.cacher')?.focus(); return; }
  const tab = e.target.closest('.ctabs button[data-c]');
  if (tab) { if (supp) { J.sCtry = tab.dataset.c; memoire(J.charts); ouvrirSupp(); encre($('.sRows', wraps.supp)); wraps.supp.querySelector(`.sTabs [data-c="${J.sCtry}"]`)?.focus(); } else { J.ctry = tab.dataset.c; memoire(J.charts); renderCote(); encre($('.cRows', J.view)); J.view.querySelector(`.cTabs [data-c="${J.ctry}"]`)?.focus(); } return; }
  const li = e.target.closest('li[data-i]'); if (!li) return;
  const code = li.dataset.c, T0 = J.charts.pays[code].titres, i0 = +li.dataset.i;
  const T = T0.filter((t, i) => i === i0 || (!estIA(pisteDe(code, t)) && (!J.cacher || !getRate(pisteDe(code, t)))));
  setQueue(T.map(t => pisteDe(code, t)), { ctx: { label: `Aujourd’hui · Top 50 ${nomC(code)}`, world: 'aujourdhui', kind: 'chart', code }, start: T.indexOf(T0[i0]), autoplay: true });
}

// p. 3 : les sorties
function carteSortie(r, lead) {
  return `<button type="button" class="rart ${lead ? 'lead' : ''} " data-u="${esc(r.uri)}">${img(r.pochette, 'cvimg', '')}${r.mien && (Date.parse(iso10(new Date())) - Date.parse(r.date)) / 864e5 <= 2 ? '<span class="stamp">EXCLUSIF</span>' : ''}<small>${TYPE[r.type] || 'Sortie'} · ${quand(r.date)}</small><b>${lead ? esc(r.an) + ' : «\u00a0' + esc(r.nom) + '\u00a0»' : '«\u00a0' + esc(r.nom) + '\u00a0»'}</b><p>${lead || r.why.includes(r.an) ? '' : '<i>' + esc(r.an) + '.</i> '}${esc(r.why)}</p></button>`;
}
function renderRels() {
  const v = J.view, S = J.S;
  $('.rCols', v).innerHTML = S.toutes.length ? S.toutes.slice(0, matchMedia('(min-width:700px)').matches ? 3 : 4).map((r, i) => carteSortie(r, i === 0)).join('') : `<p class="empty">Pas de sortie chez tes artistes ni dans les classements sur ${DUREES.find(d => d[0] === J.duree)?.[1] || J.duree + ' jours'}.</p>`;
}
function ouvrirToutes(from) {
  const w = surcouche('allr', `<div class="ov allr" role="dialog" aria-modal="true" aria-label="Toutes les sorties"><div class="dim"></div><div class="scroll"><div class="sheetx">
    <div style="text-align:center;font:500 12px/1.3 var(--f-type);letter-spacing:.14em;text-transform:uppercase">Page spéciale</div><h2>Toutes les sorties</h2>
    <div class="sub">${J.S.mines.length ? `${J.S.toutes.length} nouveautés de tes artistes, ${(DUREES.find(d => d[0] === J.duree)?.[1] || '').replace(/^/, 'sur ')}, de la plus proche de tes goûts à la moins proche` : `${J.S.toutes.length} nouveautés d’artistes des classements`}</div>
    <div class="rcols">${J.S.toutes.map((r, i) => carteSortie(r, i === 0)).join('')}</div></div></div>
    <button type="button" class="x" aria-label="Fermer la page des sorties">✕</button></div>`);
  ouvrir(w, from);
  w.onclick = e => { const b = e.target.closest('.rart'); if (b) ouvrirSortie(b.dataset.u, b); };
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
  const why = `${TYPE[r.type] || 'Sortie'} « ${r.nom} » · sorti ${quand(r.date)}`, cover = r.pochette ? big(r.pochette) : '';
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
  return (f?.top || []).map(t => ({ ...base.pisteTop(f, t), world: 'aujourdhui', why: `${f.nom} · titre phare` })).filter(t => !sauf.some(s => memeTitre(s.title, t.title))).slice(0, 5);
}
async function ouvrirSortie(uri, from) {
  const r = J.S.toutes.find(x => x.uri === uri) || J.S.mines.find(x => x.uri === uri) || (J.une?.rel?.uri === uri ? J.une.rel : null); if (!r) return;
  const w = surcouche('art', `<div class="ov art" role="dialog" aria-modal="true" aria-label="Article : ${esc(r.an)}, ${esc(r.nom)}"><div class="dim"></div><div class="scroll"><div class="clipw"><span class="scis" aria-hidden="true">✂</span><div class="clip"><div class="artIn"><p class="loadp">On découpe l’article…</p></div></div></div></div><button type="button" class="x" aria-label="Fermer l’article">✕</button></div>`);
  ouvrir(w, from);
  const [S0, f] = await Promise.all([sortieComplete(r), r.aid ? base.artiste(r.aid).catch(() => null) : null]);
  const L = S0.pistes, PH = await titresPhares(r, L);
  if (w.hidden) return;
  // mémorise les titres de la sortie : l'article ne disparaît que quand tous ont été notés
  if (L.length) { const V = store.get('app.auj.vus', {}); V[r.uri] = L.map(t => ({ key: t.key, title: t.title, artists: t.artists })); const ks = Object.keys(V); for (const k of ks.slice(0, Math.max(0, ks.length - 300))) delete V[k]; store.set('app.auj.vus', V); }
  const genre = ({ album: 'un album', single: 'un single', ep: 'un EP', compilation: 'une compilation' })[r.type] || 'une nouveauté';
  const body = [`${r.an} a publié ${genre}, « ${r.nom} », ${quand(r.date)}.`];
  if (f?.auditeurs) body.push(`${f.nom} compte ${f.auditeurs.toLocaleString('fr-FR')} auditeurs par mois sur Spotify${f.tendance === 1 ? ', en hausse' : f.tendance === -1 ? ', en légère baisse' : ''}${f.villes?.[0] ? ', surtout à ' + f.villes[0][0] : ''}.`);
  // dans les classements du jour : un titre de la sortie, sinon l'artiste ; rien n'est affirmé sans vérification
  const enTop = []; for (const [c, ch] of Object.entries(J.charts?.pays || {})) if ((ch.titres || []).some(t => (t.artistes || []).some(a => norm(a.nom) === norm(r.an)) && L.some(p => memeTitre(p.title, t.titre)))) enTop.push(c);
  if (enTop.length) body.push(`La sortie est déjà dans le Top 50 ${enTop.slice(0, 4).map(nomC).join(', ')}${enTop.length > 4 ? ' et d’autres' : ''}.`);
  else if (r.tops?.length) body.push(`On retrouve ${r.an} aujourd’hui dans le Top 50 ${r.tops.map(nomC).join(', ')}.`);
  else if (J.charts?.pays) body.push(`${r.an} n’est dans aucun Top 50 du jour : à toi de juger.`);
  if (S0.trouve) body.push(r.type === 'single' ? 'Le titre est à écouter ci-dessous.' : `${L.length} titre${L.length > 1 ? 's' : ''}, dans l’ordre ${r.type === 'ep' ? 'de l’EP' : 'de l’album'}.`);
  else body.push('Cette sortie n’est pas encore en écoute ici.');
  const mm = s => s ? Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') : '';
  const spAlb = spLien(r.uri), sp = P.src === 'spotify';
  const ligneT = (t, i, cl) => t.sansExtrait && !sp
    ? `<a class="tlx" href="${esc(t.spUrl || spAlb)}" target="_blank" rel="noopener"><i aria-hidden="true">↗</i><b>${esc(t.title)}</b><span>Ouvrir dans Spotify</span></a>`
    : `<button type="button" data-${cl}="${i}"><i>${PLSVG}</i><b>${esc(t.title)}</b><span>${mm(t.dur) || esc(t.artists[0])}</span></button>`;
  $('.artIn', w).innerHTML = `<div class="k">${TYPE[r.type] || 'Sortie'} · sorti ${quand(r.date)}</div><h2>${esc(r.an)} : « ${esc(r.nom)} »</h2>
    <div class="by"><span>De notre envoyé spécial</span><span>${r.date.split('-').reverse().join('/')}</span></div>
    <figure style="margin:0"><div class="fig tram">${img(r.pochette, 'cvimg', 'Pochette de ' + r.nom).replace('class="cvimg"', 'class="cvimg" style="position:absolute;inset:0;width:100%;height:100%"')}${r.mien && (Date.parse(iso10(new Date())) - Date.parse(r.date)) / 864e5 <= 2 ? '<div class="stamp slam">EXCLUSIF</div>' : ''}</div><figcaption>La pochette de « ${esc(r.nom)} ». Document Spotify.</figcaption></figure>
    <h3 class="tlh">${r.type === 'single' ? 'Le single' : r.type === 'ep' ? 'L’EP, dans l’ordre' : 'L’album, dans l’ordre'}</h3>
    <div class="tl">${L.map((t, i) => ligneT(t, i, 'i')).join('') || (spAlb ? `<a class="tlx" href="${esc(spAlb)}" target="_blank" rel="noopener"><i aria-hidden="true">↗</i><b>« ${esc(r.nom)} »</b><span>Ouvrir dans Spotify</span></a>` : '<p class="empty">Pas encore disponible.</p>')}</div>
    ${L.length > 1 ? `<button type="button" class="keep">▶ Écouter ${r.type === 'ep' ? 'tout l’EP' : 'tout l’album'}</button>` : ''}
    <div class="body">${body.map(p => `<p>${esc(p)}</p>`).join('')}</div>
    <div class="why"><b>Pourquoi on t’en parle</b>${esc(r.why)}</div>
    ${PH.length ? `<h3 class="tlh sec">Pour aller plus loin : les titres phares de ${esc(r.an)}</h3><div class="tl sec">${PH.map((t, i) => ligneT(t, i, 'p')).join('')}</div>` : ''}`;
  w.onclick = e => {
    const b = e.target.closest('.tl button[data-i]'), k = e.target.closest('.keep'), ph = e.target.closest('.tl button[data-p]');
    if (b || k) setQueue(L, { ctx: { label: `Aujourd’hui · ${r.an} · ${r.nom}`, world: 'aujourdhui', kind: 'sortie' }, start: b ? +b.dataset.i : 0, autoplay: true });
    else if (ph) setQueue(PH, { ctx: { label: `Aujourd’hui · ${r.an}`, world: 'aujourdhui' }, start: +ph.dataset.p, autoplay: true });
  };
}
// article de la une (montée, n° 1, tour du monde)
function ouvrirUne(from) {
  const u = J.une;
  if (u.g === 'sortie') return ouvrirSortie(u.rel.uri, from);
  let k, fig, body, why, L;
  if (u.g === 'calme') {
    const T = tourDuMonde(); k = 'Tour du monde des n° 1';
    fig = `<div class="pic" style="position:absolute;inset:0;border:0"><div class="g4">${T.map(x => `<div><small>${esc(x.nom)}</small><b>${esc(x.t.titre)}</b><span>${esc(x.t.artistes?.[0]?.nom || '')}</span></div>`).join('')}</div></div>`;
    body = T.map(x => `${x.nom} : « ${x.t.titre} », ${x.t.artistes?.map(a => a.nom).join(', ')}${x.t.ecoutes ? ' (' + base.ecoutesTxt(x.t.ecoutes) + ' d’écoutes)' : ''}.`);
    why = 'Les jours calmes, on t’emmène voir ce qui tourne ailleurs.'; L = T.map(x => pisteDe(x.c, x.t));
  } else {
    const t = u.t, code = u.code || 'global'; k = u.g === 'montee' ? `Bourse des titres · ${nomC(code)}` : 'Monde · n° 1 du jour';
    fig = img(t.pochette, 'cvimg', '').replace('class="cvimg"', 'class="cvimg" style="position:absolute;inset:0;width:100%;height:100%"');
    body = [u.g === 'montee' ? `« ${t.titre} » gagne ${u.v.N} places ${u.v.P} et pointe désormais au ${t.rang}e rang du Top 50 Spotify.` : `« ${t.titre} » prend la première place du classement mondial Spotify, devant ${u.v.B}.`,
      `${t.artistes?.map(a => a.nom).join(', ')} : ${base.ecoutesTxt(t.ecoutes)} d’écoutes au total pour ce titre.`];
    why = u.g === 'montee' ? 'La plus forte hausse depuis ta dernière lecture du journal.' : 'Un nouveau n° 1 mondial depuis ta dernière lecture du journal.';
    L = [pisteDe(code, t)];
  }
  const w = surcouche('art', `<div class="ov art" role="dialog" aria-modal="true" aria-label="Article de la une"><div class="dim"></div><div class="scroll"><div class="clipw"><span class="scis" aria-hidden="true">✂</span><div class="clip"><div class="artIn">
    <div class="k">${esc(k)}</div><h2>${esc(u.hl)}</h2><div class="by"><span>De notre envoyé spécial</span><span>${new Date().toLocaleDateString('fr-FR')}</span></div>
    <figure style="margin:0"><div class="fig tram">${fig}</div></figure>
    <div class="body">${body.map(p => `<p>${esc(p)}</p>`).join('')}</div><div class="why"><b>Pourquoi on t’en parle</b>${esc(why)}</div>
    <div class="tl">${L.map((t, i) => `<button type="button" data-i="${i}"><i>${PLSVG}</i><b>${esc(t.title)}</b><span>${esc(t.artists[0] || '')}</span></button>`).join('')}</div></div></div></div></div>
    <button type="button" class="x" aria-label="Fermer l’article">✕</button></div>`);
  ouvrir(w, from);
  w.onclick = e => { const b = e.target.closest('.tl button[data-i]'); if (b) setQueue(L, { ctx: { label: 'Aujourd’hui · à la une', world: 'aujourdhui' }, start: +b.dataset.i, autoplay: true }); };
}

// p. 4 : météo des charts (honnête : part du top de chaque pays qu'on retrouve dans le top mondial)
function meteoCharts() {
  const g = J.charts?.pays || {}, Wids = new Set((g.global?.titres || []).map(t => idOf(t.uri)));
  const L = [];
  for (const c of [pays0, 'us', 'gb', 'br', 'jp', 'kr', 'ng', 'de', 'es', 'mx', 'in', 'it']) {
    const ch = g[c]; if (!ch?.titres?.length || L.some(x => x.c === c)) continue;
    const part = ch.titres.filter(t => Wids.has(idOf(t.uri))).length / ch.titres.length;
    const temp = Math.round(4 + part * 30), icon = temp >= 25 ? '☀' : temp >= 18 ? '⛅' : temp >= 11 ? '☁' : temp >= 7 ? '☂' : '❄';
    L.push({ c, nom: ch.nom, temp, icon, part });
  }
  return L.slice(0, 6).sort((a, b) => b.temp - a.temp);
}
function bulletin(M) {
  if (!M.length) return 'Pas de relevé aujourd’hui.';
  const chaud = M[0], froid = M[M.length - 1];
  return `Plus le top d’un pays ressemble au top mondial, plus il fait chaud. Grand beau temps sur ${chaud.nom} (${Math.round(chaud.part * 100)} % de son top en commun avec le monde). Ciel bien à lui sur ${froid.nom} (${Math.round(froid.part * 100)} %) : la scène locale tient bon.`;
}
function necro() {
  const W = J.charts.pays.global, a = avant('global');
  if (!a) return '<p class="empty">Premier relevé sur cet appareil : la rubrique paraîtra demain, quand on saura qui quitte le top.</p>';
  const ids = new Set(W.titres.map(t => idOf(t.uri))), partis = a.ids.filter(id => !ids.has(id)).slice(0, 3);
  if (!partis.length) return '<p class="empty">Personne ne quitte le top aujourd’hui. Le carnet est vide.</p>';
  // les titres sortis ne sont plus dans le classement : on cherche leur nom dans les autres classements du jour
  const all = Object.values(J.charts.pays).flatMap(ch => ch.titres || []);
  return partis.map(id => { const t = all.find(x => idOf(x.uri) === id); const rg = a.ids.indexOf(id) + 1;
    return t ? `<div class="dead"><b>« ${esc(t.titre)} »</b><span><i>${esc(t.artistes?.[0]?.nom || '')}</i> · ${rg}e du monde le ${esc(a.date)}, sorti du classement depuis.</span><button type="button" data-dead="${esc(t.uri)}">▶ Un dernier tour</button></div>`
      : `<div class="dead"><b>Un titre discret</b><span>${rg}e du monde le ${esc(a.date)}, parti sans laisser d’adresse.</span></div>`; }).join('');
}

// p. 5 : petites annonces (pépites du réseau, format compact)
const RUB = [['Offres', ['{N}, {AB} abonnés, cherche oreilles curieuses pour longue relation.', 'Vds titre neuf, peu servi : « {T} ». Faire offre.']],
  ['Rencontres', ['Toi + {N} ? À {D} pas {G}. Premier rendez-vous : 30 secondes.', '{N} cherche auditeur fidèle. {AU} auditeurs par mois, pas un de plus.']],
  ['Perdu / trouvé', ['Trouvé refrain de {N} : « {T} ». Le réclamer à la rédaction.', 'Perdu de vue : {N}. Vu pour la dernière fois à {D} pas {G}.']]];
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
  if (!A.length) { el.innerHTML = '<p class="empty">Pas d’annonce aujourd’hui : la rédaction n’a pas reçu de pépite (réseau d’artistes indisponible).</p>'; return; }
  let n = 0;
  el.innerHTML = RUB.map(([h, tpl]) => { const items = A.slice(n, n + 2); n += 2; if (!items.length) return '';
    return `<h4>${h}</h4>${items.map((a, j) => { const t = a.titres[0]; const txt = tpl[j % tpl.length].replace('{N}', a.nom).replace('{AB}', (a.abonnes || 0).toLocaleString('fr-FR')).replace('{AU}', (a.auditeurs || 0).toLocaleString('fr-FR')).replace('{T}', t[0]).replace('{D}', a.distance).replace('{G}', J.paDem ? 'des tubes du moment' : 'de tes goûts');
      return `<button type="button" data-pa="${A.indexOf(a)}"><b>${esc(txt.split(' ')[0])}</b> ${esc(txt.split(' ').slice(1).join(' '))} <i>Réf. ${hash(a.id) % 9000 + 1000}</i></button>`; }).join('')}`; }).join('')
    + (A[6] ? `<button type="button" class="box" data-pa="6"><b>Pépite !</b>${esc(A[6].nom)} : moins de ${((A[6].abonnes || 0) < 5000 ? '5 000' : '30 000')} abonnés, tout près ${J.paDem ? 'des tubes du moment' : 'de tes goûts'}. Écouter ›</button>` : '');
}
const pistesPA = () => (J.pa || []).map(a => ({ ...base.pisteCompact(a.titres[0], a), world: 'aujourdhui', why: `Petite annonce · ${a.nom}, ${(a.abonnes || 0).toLocaleString('fr-FR')} abonnés, à ${a.distance} pas ${J.paDem ? 'des tubes du moment' : 'de tes goûts'}` }));

// ---------------- mise en scène ----------------
// Tous les mouvements d'Aujourd'hui passent par la Web Animations API : transform et opacity seulement (composités,
// 60 i/s, aucune mise en page pendant le mouvement), interrompables, et ignorés par les règles CSS « html.rm ».
// Mouvement réduit (préférence système ou réglage) : fondus courts uniquement.
const anime = (el, kf, o) => el ? el.animate(kf, { fill: 'both', ...o }) : null;
const fini = L => Promise.all(L.filter(Boolean).map(a => a.finished.catch(() => { })));
const lacher = L => fini(L).then(() => L.forEach(a => a?.cancel()));   // l'état final est celui du CSS : on rend la main
const fondu = (el, d = 180) => anime(el, [{ opacity: 0 }, { opacity: 1 }], { duration: d, easing: 'ease-out' });
/** Encre fraîche : la colonne réimprimée (autre pays, autre période) apparaît en fondu. */
const encre = el => el && anime(el, [{ opacity: .12 }, { opacity: 1 }], { duration: 260, easing: 'ease-out', fill: 'none' });

/** Le journal est lancé sur la table : il arrive en l'air (plus grand, ombre loin et pâle), touche, se tasse, glisse un peu et se pose. */
function arrivee(p) {
  const v = J.view, hint = $('.hint', v), montrer = () => { if ($('.paper.folded', v) === p) hint.classList.add('on'); };
  if (motion.reduced) { fondu(p, 200); montrer(); return; }
  const D = 1500, H = innerHeight, W = Math.min(innerWidth, 900);
  const T = (x, y, r, sx = 1, sy = sx) => `translate(${x}px,${y}px) rotate(${r}deg) scale(${sx},${sy})`;
  const L = [
    anime(p, [
      { offset: 0, transform: T(-W * .28, -H * .95, -19, 1.18), easing: 'cubic-bezier(.25,.6,.4,1)' },   // lancé, en l'air
      { offset: .46, transform: T(7, 36, -.4, 1.004), easing: 'cubic-bezier(.3,0,.4,1)' },              // touche la table
      { offset: .56, transform: T(4, 32, -1.3, 1.008, .986), easing: 'cubic-bezier(.3,0,.3,1)' },       // le papier se tasse
      { offset: .74, transform: T(1, 29, -2.45, .999, 1.003), easing: 'ease-in-out' },                  // glisse encore, frotte
      { offset: 1, transform: T(0, 30, -2.2) }], { duration: D }),
    anime($('.ombre.loin', p), [
      { offset: 0, opacity: .5, transform: 'translate(70px,120px) scale(1.12)' },
      { offset: .38, opacity: .35, transform: 'translate(14px,26px) scale(1.03)' },
      { offset: .5, opacity: 0, transform: 'translate(0px,0px) scale(1)' }, { offset: 1, opacity: 0, transform: 'translate(0px,0px) scale(1)' }], { duration: D, easing: 'cubic-bezier(.25,.6,.4,1)' }),
    anime($('.ombre.pres', p), [{ offset: 0, opacity: 0 }, { offset: .3, opacity: 0 }, { offset: .47, opacity: 1 }, { offset: 1, opacity: 1 }], { duration: D }),
  ];
  lacher(L); setTimeout(montrer, D - 250);
}

/** Dépliage : le rabat (bas de la une, plié derrière) pivote sur son pli et retombe devant, l'ombre du pli s'éclaircit
 *  avec l'angle ; le journal se redresse ; les pages intérieures sortent ensuite. Une seule mise en page, avant le mouvement. */
function depliage(paper) {
  const v = J.view; paper.getAnimations({ subtree: true }).forEach(a => a.cancel());   // arrivée interrompue
  const flap = $('.flap', paper), rest = $('.rest', paper), st = $('.ustamp', paper);
  if (motion.reduced) { paper.classList.remove('folded'); paper.classList.add('open'); fitHl(); fondu($('.flapwrap', paper)); fondu(rest, 220); return; }
  // le journal plié pivote autour de son propre centre, pas de celui de la feuille entière (sinon il saute de côté)
  paper.style.transformOrigin = `50% ${Math.round(paper.offsetHeight / 2)}px`;
  paper.classList.remove('folded'); paper.classList.add('open', 'depli');
  // grain du papier calé sur celui de la feuille entière (pas de saut de texture à la fin)
  const y0 = el => { let y = 0; for (let e = el; e && e !== paper; e = e.offsetParent) y += e.offsetTop; return y; };
  flap.style.backgroundPosition = `0 ${-y0(flap)}px`; rest.style.setProperty('--gy', `${-y0(rest)}px`);
  const R = 560;    // les pages intérieures sortent quand le rabat touche
  const L = [
    anime(paper, [
      { offset: 0, transform: 'translate(0px,30px) rotate(-2.2deg) scale(1)', easing: 'cubic-bezier(.3,0,.3,1)' },
      { offset: .4, transform: 'translate(0px,10px) rotate(-.7deg) scale(1.012)', easing: 'cubic-bezier(.3,.6,.3,1)' },
      { offset: 1, transform: 'translate(0px,0px) rotate(0deg) scale(1)' }], { duration: 1000 }),
    anime(flap, [
      { offset: 0, transform: 'rotateX(-178deg)', easing: 'cubic-bezier(.45,0,.75,.35)' },   // décolle lentement de derrière
      { offset: .58, transform: 'rotateX(-14deg)', easing: 'cubic-bezier(.2,.6,.35,1)' },  // retombe
      { offset: .76, transform: 'rotateX(2.5deg)', easing: 'ease-in-out' },                  // touche, à peine de rebond
      { offset: .88, transform: 'rotateX(-.8deg)', easing: 'ease-in-out' },
      { offset: 1, transform: 'rotateX(0deg)' }], { duration: 960, delay: 60 }),
    anime($('.pliO', flap), [{ offset: 0, opacity: .9 }, { offset: .42, opacity: .85 }, { offset: .6, opacity: .3 }, { offset: .76, opacity: 0 }, { offset: 1, opacity: 0 }], { duration: 960, delay: 60 }),
    anime($('.verso', flap), [{ offset: 0, opacity: 1 }, { offset: .4, opacity: 1 }, { offset: .5, opacity: 0 }, { offset: 1, opacity: 0 }], { duration: 960, delay: 60 }),
    anime(rest, [{ opacity: 0, transform: 'translate(0px,-22px)' }, { opacity: 1, transform: 'translate(0px,0px)' }], { duration: 560, delay: R, easing: 'cubic-bezier(.2,.7,.3,1)' }),
    anime($('.ombre.pres', paper), [{ opacity: 0 }, { opacity: 1 }], { duration: 560, delay: R, easing: 'ease-out' }),
    anime(paper, [{ opacity: 0 }, { opacity: 1 }], { duration: 560, delay: R, easing: 'ease-out', pseudoElement: '::after' }),
    anime($('.top', paper), [{ opacity: 1 }, { opacity: 0 }], { duration: 560, delay: R, easing: 'ease-out', pseudoElement: '::after' }),
  ];
  if (st && !st.hidden) L.push(anime(st, [{ transform: 'rotate(34deg) scale(2.4)', opacity: 0 }, { offset: .55, opacity: 1 }, { transform: 'rotate(14deg) scale(1)', opacity: 1 }], { duration: 420, delay: 900, easing: 'cubic-bezier(.2,1.5,.4,1)' }));
  fini(L).then(() => {
    paper.classList.remove('depli'); paper.style.transformOrigin = ''; flap.style.backgroundPosition = ''; rest.style.removeProperty('--gy');
    L.forEach(a => a?.cancel()); fitHl();
  });
}

/** Bouton de test : remet le journal du jour « pas encore déplié » et rejoue son arrivée (la une du jour ne change pas). */
function rejouer() {
  for (const w of Object.values(wraps)) if (!w.hidden) fermer(w, true);
  store.set('app.auj.deplie', null);
  scrollTo({ top: 0, behavior: 'auto' });
  dessiner();
  $('.paper .top', J.view)?.focus({ preventScroll: true });
}

/** Ouverture d'une surcouche, selon sa nature : coupure posée puis découpée, encart saumon qui glisse hors du journal,
 *  page qu'on tourne. */
function entree(ov) {
  ov.classList.remove('sort'); delete ov.dataset.sort;
  if (motion.reduced) return fondu(ov, 160);
  const H = innerHeight, x = $('.x', ov);
  anime($('.dim', ov), [{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
  anime(x, [{ opacity: 0, transform: 'scale(.5) rotate(-90deg)' }, { opacity: 1, transform: 'scale(1) rotate(0deg)' }], { duration: 320, delay: 280, easing: 'cubic-bezier(.3,1.5,.5,1)' });
  if (ov.classList.contains('art')) {
    const cw = $('.clipw', ov), sc = $('.scis', ov), w = cw.offsetWidth;
    anime(cw, [
      { offset: 0, opacity: 0, transform: 'translate(0px,-46px) rotate(-8deg) scale(1.08)', easing: 'cubic-bezier(.25,.7,.4,1)' },
      { offset: .2, opacity: 1 },
      { offset: .62, transform: 'translate(0px,3px) rotate(-.1deg) scale(.994)', easing: 'ease-in-out' },
      { offset: 1, opacity: 1, transform: 'translate(0px,0px) rotate(-.6deg) scale(1)' }], { duration: 640 });
    // les ciseaux finissent la découpe le long du bord dentelé
    anime(sc, [
      { offset: 0, opacity: 0, transform: 'translate(-14px,0px) rotate(0deg)' }, { offset: .08, opacity: 1 },
      ...[.25, .45, .65, .85].map((o, i) => ({ offset: o, transform: `translate(${w * o}px,${i % 2 ? 0 : 2}px) rotate(${i % 2 ? 0 : -12}deg)` })),
      { offset: .94, opacity: 1 }, { offset: 1, opacity: 0, transform: `translate(${w}px,0px) rotate(0deg)` }], { duration: 760, delay: 360, easing: 'linear' });
  } else if (ov.classList.contains('supp')) {
    anime($('.sheetx', ov), [
      { offset: 0, transform: `translate(0px,${H}px) rotate(5deg)`, easing: 'cubic-bezier(.2,.75,.3,1)' },
      { offset: .72, transform: 'translate(0px,-7px) rotate(-.4deg)', easing: 'ease-in-out' },
      { offset: 1, transform: 'translate(0px,0px) rotate(0deg)' }], { duration: 660 });
  } else if (ov.classList.contains('allr')) {
    const sh = $('.sheetx', ov); sh.style.transformOrigin = `0 ${Math.round(H / 2 - sh.getBoundingClientRect().top)}px`;
    anime(sh, [
      { offset: 0, opacity: 0, transform: 'perspective(1800px) rotateY(-86deg)', easing: 'cubic-bezier(.3,.6,.35,1)' },
      { offset: .1, opacity: 1 },
      { offset: .74, transform: 'perspective(1800px) rotateY(2.5deg)', easing: 'ease-in-out' },
      { offset: 1, opacity: 1, transform: 'perspective(1800px) rotateY(0deg)' }], { duration: 760 });
    anime(sh, [{ opacity: 1 }, { offset: .7, opacity: .15 }, { opacity: 0 }], { duration: 760, easing: 'ease-out', pseudoElement: '::after' });
  }
}
/** Fermeture : la coupure s'envole, l'encart retourne dans le journal, la page se tourne à nouveau. Puis la couche est masquée. */
function sortie(w) {
  const ov = $('.ov', w); if (!ov || ov.dataset.sort) return;
  const fin = () => {
    if (!ov.isConnected || w.classList.contains('on')) return;          // rouverte entre-temps
    ov.getAnimations({ subtree: true }).forEach(a => a.cancel()); ov.classList.remove('on', 'sort'); delete ov.dataset.sort; w.hidden = true; w._vite = false;
  };
  if (w._vite || !ov.classList.contains('on')) return fin();
  ov.dataset.sort = '1'; ov.classList.add('sort');
  const H = innerHeight, L = [];
  if (motion.reduced) L.push(anime(ov, [{ opacity: 0 }], { duration: 140, easing: 'ease-in' }));
  else {
    L.push(anime($('.dim', ov), [{ opacity: 0 }], { duration: 340, easing: 'ease-in' }), anime($('.x', ov), [{ opacity: 0 }], { duration: 140 }));
    if (ov.classList.contains('art')) L.push(anime($('.clipw', ov), [{ offset: 1, opacity: 0, transform: 'translate(0px,-34px) rotate(3deg) scale(1.04)' }], { duration: 300, easing: 'cubic-bezier(.5,0,.75,0)' }));
    else if (ov.classList.contains('supp')) L.push(anime($('.sheetx', ov), [{ offset: .7, opacity: 1 }, { offset: 1, opacity: 0, transform: `translate(0px,${Math.round(H * .75)}px) rotate(4deg)` }], { duration: 340, easing: 'cubic-bezier(.5,0,.75,0)' }));
    else if (ov.classList.contains('allr')) {
      const sh = $('.sheetx', ov); sh.style.transformOrigin = `0 ${Math.round(H / 2 - sh.getBoundingClientRect().top)}px`;
      L.push(anime(sh, [{ offset: .75, opacity: 1 }, { offset: 1, opacity: 0, transform: 'perspective(1800px) rotateY(-80deg)' }], { duration: 360, easing: 'cubic-bezier(.45,0,.7,.3)' }),
        anime(sh, [{ opacity: .5 }], { duration: 360, pseudoElement: '::after' }));
    }
  }
  fini(L).then(fin);
}
/** La petite annonce choisie est entourée au stylo rouge. */
function entourer(b) {
  $$('.pa .stylo', J.view).forEach(x => x.remove());
  const s = document.createElement('span'); s.className = 'stylo'; s.setAttribute('aria-hidden', 'true'); b.appendChild(s);
  if (motion.reduced) fondu(s, 160);
  else anime(s, [{ opacity: 0, transform: 'rotate(-16deg) scale(.8)' }, { opacity: .9, transform: 'rotate(-2deg) scale(1)' }], { duration: 360, easing: 'cubic-bezier(.3,1.4,.5,1)' });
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
    const d = b.closest('[data-dead]'); if (d) { const t = Object.values(J.charts.pays).flatMap(ch => ch.titres || []).find(x => x.uri === d.dataset.dead); if (t) { setQueue([{ ...base.pisteClassement(t), world: 'aujourdhui', why: 'Nécrologie · un dernier tour' }], { ctx: { label: 'Aujourd’hui · un dernier tour', world: 'aujourdhui' }, autoplay: true }); toast(`Recueillement : un dernier tour pour « ${t.titre} »`); } return; }
    const pa = b.closest('[data-pa]'); if (pa) { entourer(pa); setQueue(pistesPA(), { ctx: { label: 'Aujourd’hui · petites annonces', world: 'aujourdhui' }, start: +pa.dataset.pa, autoplay: true }); return; }
    if (b.closest('.coupon')) { toast('Découpé ! Sillons reste gratuit, et tes données restent chez toi.'); return; }
    if (b.closest('.cacher')) { basculerCacher(); J.view.querySelector('.cacher')?.focus(); return; }
    const du = b.closest('.durees [data-d]'); if (du) { J.duree = +du.dataset.d; store.set('app.auj.duree', J.duree); $$('.durees [data-d]', J.view).forEach(x => x.setAttribute('aria-pressed', x === du)); majSorties(); encre($('.rCols', J.view)); if (J.duree > 60 && !J.dzRel) chargerDzRel().then(majSorties); return; }
    if (b.closest('.cTabs, .cRows')) clicCote(e, false);
  };
  v.onchange = e => { if (e.target.matches('.cTabs select') && e.target.value) { J.ctry = e.target.value; memoire(J.charts); renderCote(); encre($('.cRows', J.view)); } };
  v.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('.cRows li[data-i]')) clicCote(e, false); };
}

// suite d'un classement : le Viral 50 du pays s'il existe, puis les Top 50 des autres pays (Monde, ton pays, voisins…)
source('aujourdhui', async (ctx, { neuf }) => {
  if (ctx.kind !== 'chart' || !J.charts) return [];
  const g = J.charts.pays, vir = J.charts.viral?.[ctx.code];
  const listes = [];
  if (vir?.titres?.length) listes.push(vir.titres.map(t => ({ ...base.pisteClassement(t), world: 'aujourdhui', why: `Viral 50 ${nomC(ctx.code)} · n° ${t.rang}` })));
  const ordre = [...new Set(['global', pays0, ...Object.keys(g)])].filter(c => c !== ctx.code && g[c]);
  for (const c of ordre) listes.push(g[c].titres.map(t => pisteDe(c, t)));
  for (const L of listes) { const ok = L.filter(neuf); if (ok.length >= 5) return ok; }
  return [];
});

// la ligne qui joue et les notes se mettent à jour sans tout redessiner
on('player', () => { if (!vis()) return; const k = current()?.key; $$('.rows li[data-i]').forEach(li => { const T = J.charts.pays[li.dataset.c]?.titres?.[+li.dataset.i]; li.classList.toggle('playing', !!T && base.pisteClassement(T).key === k); }); });
on('rates', () => { if (vis() && J.charts) { renderCote(); majSorties(); } });
on('route', r => { if (r === 'aujourdhui') return; for (const w of Object.values(wraps)) if (!w.hidden) fermer(w, true); });
export const aujourdhuiState = J;
