// Monde Demain : au volant, la radio de tes futurs coups de cœur (maquette validée phase2/demain-v4.html).
//  - le pare-brise : le soleil synthwave qu'on couche choisit QUI on entend, du plus connu au plus confidentiel
//    (5 crans = les 5 tranches d'abonnés de la base : 1 M et plus … moins de 5 000) ; palmiers et lampadaires
//    défilent en vraie perspective ;
//  - la radio : une seule façade (station, fréquence, ⏭, cadran dont on glisse l'aiguille) et une rangée de
//    4 niveaux qui choisissent À QUEL POINT ça te ressemble : Comme d'habitude (voisins directs de tes artistes),
//    Un peu à côté (2 pas), Bien loin (3 pas et plus), Inconnu total (aucun lien connu avec tes goûts) ;
//  - le brouillage ne vient qu'en changeant de station.
// Données : réseau d'artistes du robot (compact/, une tranche à la fois) + tes notes, J'aime et artistes suivis.
// Le décor (stations, fréquences) est inventé ; les artistes et les titres sont réels, la raison aussi.
import { $, $$, esc, motion } from '../util.js?v=2026.12.18-66';
import { store } from '../store.js?v=2026.12.18-66';
import { on } from '../events.js?v=2026.12.18-66';
import { P, current, upcoming, setQueue, next, play, source } from '../player.js?v=2026.12.18-66';
import { R, getRate, alreadyKnown, isExcludedArtist } from '../rates.js?v=2026.12.18-66';
import { header } from '../ui/header.js?v=2026.12.18-66';
import { toast } from '../ui/toast.js?v=2026.12.18-66';
import { lienArtiste, avecLiens } from '../ui/artiste.js?v=2026.12.18-66';
import { distances } from '../gouts.js?v=2026.12.18-66';
import * as base from '../base.js?v=2026.12.18-66';
import { VERSION } from '../version.js?v=2026.12.18-66';
import { t as _t, fr, tl, LOC, LANGUE } from '../i18n.js?v=2026.12.18-66';

for (const href of [new URL('../../css/demain.css?v=' + VERSION, import.meta.url).href,
  'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=DM+Mono:wght@500&family=Orbitron:wght@700&display=swap']) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
}

// ---------------- réglages ----------------
// Le soleil : 5 crans = les 5 tranches d'abonnés Spotify de la base (on ne charge que la tranche du cran).
const LV = [
  { t: 'e', k: '1M+', f: _t('Artistes : 1 M d’abonnés et plus'), nom: _t("Plein soleil"), amb: '#FF8A4C' },
  { t: 'd', k: '150k', f: _t('Artistes : 150 000 à 1 M d’abonnés'), nom: _t("Heure dorée"), amb: '#FF5C6D' },
  { t: 'c', k: '30k', f: _t('Artistes : 30 000 à 150 000 abonnés'), nom: _t("Crépuscule"), amb: '#C23C8A' },
  { t: 'b', k: '5k', f: _t('Artistes : 5 000 à 30 000 abonnés'), nom: _t("Heure bleue"), amb: '#6A4AC0' },
  { t: 'a', k: '<5k', f: _t('Artistes : moins de 5 000 abonnés'), nom: _t("Nuit noire"), amb: '#3A5AA0' },
];
// Les 4 niveaux : distance dans le graphe des « artistes proches » (Spotify), comptée depuis tes artistes.
const DIST = [
  [_t("Comme d’habitude"), _t("des voisins directs de tes artistes")],
  [_t("Un peu à côté"), _t("à deux pas de tes artistes")],
  [_t("Bien loin"), _t("à trois pas ou plus de tes goûts")],
  [_t("Inconnu total"), _t("aucun lien connu avec tes écoutes")],
];
const SHORT = [`${_t("Comme<br>d’habitude")}`, `${_t("Un peu<br>à côté")}`, `${_t("Bien<br>loin")}`, `${_t("Inconnu<br>total")}`];
const FQ = [[89.4, 94.8, 99.1, 104.2], [88.6, 93.3, 98.6, 103.5], [90.2, 94.2, 100.7, 105.9], [88.1, 91.3, 97.4, 102.8], [87.6, 92.7, 96.0, 106.6]];
const ST_FR = [["Canal Lumière", "Plein Phare", "Grand Large", "Ciel Ouvert"], ["Radio Passerelle", "Néon Doux", "Vitres Hautes", "Fil d’Or"], ["Ondes du Large", "Radio Brume", "Lanterne", "Écho du Soir"], ["Radio Lointaine", "Basse Altitude", "Station Polaire", "Signal Est"], ["Ici Radio Fosse", "Ici Radio Fosse", "Ici Radio Fosse", "Ici Radio Fosse"]];
const ST = ST_FR.map(r => r.map(x => _t(x)));
const SUNC = [['#FFE066', '#FF9A3D', '#FF2A6D'], ['#FFB13D', '#FF6A3D', '#E0306E'], ['#FF8A5B', '#E2487F', '#9B3BFF'], ['#C26AD8', '#7A4BE0', '#3D6BE0'], ['#6A6AE8', '#3D4FC8', '#2DBFE6']];
const LIT = [['#FFE066', '#FFB13D'], ['#FFB13D', '#FF6A3D'], ['#FF6A8A', '#FF2A6D'], ['#D6A8FF', '#A57BFF']];
const F0 = 87.5, F1 = 108;
const SKIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5l8 7-8 7zM12 5l8 7-8 7z"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rh = n => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mixA = (a, b, t) => { const A = hex(a), B = hex(b); return A.map((v, i) => Math.round(v + (B[i] - v) * t)); };
const mix = (a, b, t) => `rgb(${mixA(a, b, t).join(',')})`;
const rgba = (a, b, t, al) => `rgba(${mixA(a, b, t).join(',')},${al})`;
const deNom = n => LANGUE !== 'fr' ? n : (/^[aeiouàâäéèêëîïôöùûüœæ]/i.test(n) ? 'd’' : 'de ') + n;   // élision : en français seulement   // « proche d’Angèle », « proche de Stromae »
const nfr = n => Number(n || 0).toLocaleString(LOC).replace(/\u202f/g, '\u00a0');
const court = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : nfr(n);

// ---------------- état ----------------
const saved = store.get('app.dem', {});
const D = {
  view: null, lvl: clamp(saved.lvl ?? 1, 0, 4), slot: clamp(saved.slot ?? 0, 0, 3), s: 0, target: 0, settled: -1,
  dist: 0, raf: 0, last: 0, dragging: false, W: 390, k: 1, busy: 0, onAir: null, gen: 0,
  stations: new Map(),      // `${lvl}-${slot}` → { items, faible }
  data: new Map(),          // tranche → { rows, titres, ids, ix, byK }
};
D.s = D.target = D.lvl;
const vis = () => !!D.view?.isConnected && !D.view.hidden && D.view.classList.contains('dem');
const key = () => `${D.lvl}-${D.slot}`;
const stationNom = () => ST[D.lvl][D.slot], stationNomFr = () => ST_FR[D.lvl][D.slot];
const freq = () => FQ[D.lvl][D.slot];
const save = () => store.set('app.dem', { lvl: D.lvl, slot: D.slot });
/** Pour l'accueil : la station réglée (nom, fréquence). */
export const demainResume = () => ({ nom: stationNom(), fq: freq() });

// ---------------- la base, une tranche à la fois ----------------
async function tranche(t) {
  if (D.data.has(t)) return D.data.get(t);
  const [ix, ids, f, T] = await Promise.all([base.compactIndex(), base.compactIds(), base.compactTranche(t), base.compactTitres(t)]);
  if (!ix || !ids || !f) return null;
  const d = { rows: f.artistes || [], titres: T || new Map(), ids, ix, byK: new Map((f.artistes || []).map(r => [r[0], r])) };
  D.data.set(t, d); return d;
}
/** Construit une station (cran du soleil × niveau) : 40 titres d'artistes différents, avec une raison réelle. */
async function construire(lvl, slot, { exclure = new Set(), sansArtistes = new Set() } = {}) {
  if (!(await base.compactDispo().catch(() => false))) return null;
  const L = LV[lvl], d = await tranche(L.t); if (!d) return null;
  // distance propre à cet utilisateur (ses artistes suivis, aimés, likés), jamais celle du compte du robot
  const DS = await distances([L.t]); if (!DS) return null;
  const G = { noms: DS.graines, rejetes: DS.rejetes };
  const info = r => DS.parK.get(r[0]);
  const distEff = r => info(r)?.d ?? 99;
  const vus = new Set(store.get('app.dem.vus', []));
  const connu = r => (!DS.demarrage && distEff(r) === 0) || G.noms.has(r[2]) || G.rejetes.has(r[2]) || isExcludedArtist({ artists: [r[1]] });
  const garde = (r, ok) => !connu(r) && ok(distEff(r)) && d.titres.get(r[0])?.length;
  // paliers : le réglage exact, puis élargi d'un cran, puis de deux (jamais vers l'inconnu pour les 3 premiers niveaux)
  const PALIERS = [
    [x => x === 1, x => x >= 1 && x <= 2, x => x >= 1 && x <= 3],
    [x => x === 2, x => x >= 1 && x <= 3, x => x >= 1 && x <= 4],
    [x => x >= 3 && x < 99, x => x >= 2 && x < 99, x => x >= 1 && x < 99],
    [x => x === 99, () => true, () => true],
  ][slot];
  const pasEncore = r => !sansArtistes.has(d.ids.ids?.[r[0]]?.[0]) && !sansArtistes.has(r[2]);
  let pool = [], faible = false;
  for (const [i, ok] of PALIERS.entries()) {   // signal faible (peu d'artistes, ou tous déjà passés) : palier suivant, et on le dit
    pool = d.rows.filter(r => garde(r, ok)); faible = i > 0;
    if (pool.filter(pasEncore).length >= 8) break;
  }
  const neufs = pool.filter(pasEncore);
  if (neufs.length) pool = neufs;   // sinon seulement : d'autres titres des mêmes artistes (titres déjà passés exclus)
  const frais = pool.filter(r => !vus.has(d.ids.ids?.[r[0]]?.[0]));
  if (frais.length >= 12) pool = frais;
  const score = r => Math.random() * (r[4] === 1 ? 1.5 : 1) * (distEff(r) === 1 ? 1.3 : 1);
  pool = pool.map(r => [score(r), r]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const out = [], noms = new Set();
  for (const r of pool) {
    if (out.length >= 40) break;
    if (noms.has(r[2])) continue;   // homonymes : un seul « Shadow » par file
    const art = base.compactArtiste(r, d.ids, d.ix);
    const T = [...(d.titres.get(r[0]) || [])].sort((a, b) => (b[3] ? 1 : 0) - (a[3] ? 1 : 0));
    for (const tt of T) {
      const it = { ...base.pisteCompact(tt, art), world: 'demain', spArtist: art.id || '' };
      if (exclure.has(it.key) || alreadyKnown(it) || getRate(it)?.r === 'dislike') continue;
      if (art.image && !it.cover) it.cover = art.image;
      it.why = raison(art, info(r), DS.demarrage);
      { const x = info(r); if (x?.via && x.d <= 2) it.whyArt = [x.via]; }
      it.demain = { id: art.id, lvl, slot };
      out.push(it); noms.add(r[2]); break;
    }
  }
  return { items: out, faible };
}
function raison(art, x, demarrage) {
  let a;
  if (!x) a = _t("Hors de ton réseau : aucun lien connu avec tes goûts");
  else if (x.d <= 1) a = demarrage ? `${_t("Proche {0}, {1}", [deNom(x.via), x.why])}` : `${_t("Proche {0}, {1}", [deNom(x.via), x.why])}`;
  else if (x.d === 2) a = `${_t("À deux pas {0}{1}", [deNom(x.via), x.par ? ("" + _t(", via") + " ") + x.par : ''])}`;
  else a = `${_t("À {0} pas {1}{2}", [x.d, demarrage ? _t("des Top 50 du jour") : _t("de tes goûts"), x.par ? ("" + _t(", via") + " ") + x.par : ''])}`;
  const f = [`${_t("{0} abonnés", [nfr(art.abonnes || 0)])}`, `${_t("{0} auditeurs par mois{1}", [court(art.auditeurs || 0), art.tendance === 1 ? _t(", en hausse") : ''])}`];
  return a + ' · ' + f.join(' · ');
}

// ---------------- rendu ----------------
export function renderDemain(view) {
  D.view = view; view.removeAttribute('style'); delete view.dataset.c; delete view.dataset.e;
  view.className = 'view dem w-dem';
  view.innerHTML = `${header({ titre: _t("Demain"), monde: 'demain' })}<h1 class="vh">${_t("Demain, la radio de tes futurs coups de cœur")}</h1>
  <div class="dm-w"><div class="dm-st">
    <canvas class="scene" role="slider" tabindex="0" aria-label="${_t("Soleil : plus il est bas, plus les artistes sont confidentiels")}" aria-valuemin="0" aria-valuemax="4"></canvas>
    <svg class="cabin" aria-hidden="true"></svg>
    <div class="fresh" aria-hidden="true"><i></i><b></b></div>
    <div class="hint" aria-hidden="true">${_t("<i></i>Couche le soleil")}</div>
    <svg class="dash" aria-hidden="true"></svg>
    <svg class="wheel" viewBox="0 0 250 250" aria-hidden="true"><defs><linearGradient id="dmLea" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a3440"/><stop offset=".4" stop-color="#1a171f"/><stop offset="1" stop-color="#0a090c"/></linearGradient></defs>
      <circle cx="125" cy="125" r="108" fill="none" stroke="#050407" stroke-width="26"/><circle cx="125" cy="125" r="108" fill="none" stroke="url(#dmLea)" stroke-width="22"/>
      <circle cx="125" cy="125" r="108" fill="none" stroke="#6a6274" stroke-width="1" stroke-dasharray="3 4" opacity=".7"/><path d="M40 58A108 108 0 0 1 180 32" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="3" stroke-linecap="round"/><path d="M111 17.9A108 108 0 0 1 139 17.9" stroke="#FF5A1F" stroke-width="4" fill="none"/></svg>
  </div>    <div class="d-rail" role="group" aria-label="${_t("Hauteur du soleil : qui on entend")}">${LV.map((L, i) => `<button type="button" data-l="${i}" aria-label="${esc(L.k)} : ${L.nom}, ${esc(L.f.replace('Artistes : ', ''))}" aria-pressed="false"><span>${esc(L.k)}</span></button>`).join('')}<div class="bead"></div></div>
    <div class="dm-cons">
    <section class="dm-carnet" aria-label="${_t("Carnet de route")}"><div class="dm-in"></div></section>
    <div class="radio">
      <span class="wink" aria-hidden="true">${_t("ondes interdites")}</span>
      <div class="ra"><div class="st"><b class="stn"></b><span class="what"></span></div><span class="eq" aria-hidden="true"><i style="--d:.42s"></i><i style="--d:.31s"></i><i style="--d:.55s"></i><i style="--d:.37s"></i><i style="--d:.48s"></i></span><span class="fq"><span class="fqv"></span><small>${_t("FM")}</small></span><button type="button" class="seek"></button></div>
      <div class="dial" role="slider" tabindex="0" aria-label="${_t("Fréquence : glisser l’aiguille pour changer de station")}" aria-valuemin="87.5" aria-valuemax="108">
        <div class="win"><div class="trail"></div><div class="tk"></div><div class="nums">${[88, 92, 96, 100, 104, 108].map(v => `<span style="left:${(v - F0) / (F1 - F0) * 100}%">${v}</span>`).join('')}</div><i class="mark"></i><i class="mark"></i><i class="mark"></i><i class="mark"></i><div class="needle"><i></i></div></div><div class="snow"></div>
      </div>
      <div class="pre-h" aria-hidden="true"><span>${_t("Tes goûts")}</span><i></i><span>${_t("L’inconnu")}</span></div>
      <div class="pre" role="group" aria-label="${_t("Jusqu’où s’éloigner de tes goûts")}"><i class="lit" aria-hidden="true"></i>${DIST.map(([n, d], i) => `<button type="button" data-p="${i}" aria-pressed="false" aria-label="${n} : ${d}">${SHORT[i]}</button>`).join('')}</div>
      <p class="dm-now" aria-live="polite"></p>
    </div>
    <section class="dm-arrets" aria-label="${_t("Prochains titres")}"><div class="dm-in"></div></section>
    </div>
</div>`;
  if (store.get('app.dem.vu', false)) $('.hint', view).classList.add('off');
  D.cv = $('.scene', view); D.ctx = D.cv.getContext('2d', { alpha: false }); CQ.key = '';
  D.io?.disconnect(); D.horsChamp = false; D.io = new IntersectionObserver(([e]) => { D.horsChamp = !e.isIntersecting; if (!D.horsChamp) kick(); }); D.io.observe(D.cv); D.settled = -1; D.last = 0;
  bind(); radio.init(); labels(D.lvl, true); paintRadio(); fit(); draw(performance.now()); kick();
  document.fonts?.ready.then(() => { if (vis()) fit(); });
  // la feuille de style et les polices arrivent après le premier rendu : on recale quand la radio change de taille
  D.ro?.disconnect(); D.ro = new ResizeObserver(() => { if (vis()) fit(); }); D.ro.observe($('.radio', view));
  // prépare la station en silence (sans couper ce qui joue)
  preparer(false);
}

// mise en page : la scène fait 390 × 750 (unités de la maquette) ; plus large sur ordinateur ou écran bas
function fit() {
  const v = D.view; if (!v?.isConnected) return;
  const desk = matchMedia('(min-width:1100px)').matches, vv = window.visualViewport;
  const Wv = v.clientWidth || innerWidth, VH = Math.round(vv ? vv.height : innerHeight);
  const safeB = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b-px')) || 0;
  const Hav = Math.max(420, VH - (desk ? 0 : 74 + 26 + safeB));
  const w = $('.dm-w', v), st = $('.dm-st', v), rd = $('.radio', v);
  w.style.height = Hav + 'px';
  // la radio garde sa taille réelle (cibles de 44 px) ; le pare-brise prend la place qui reste au-dessus
  // écran bas : la ligne « À l'antenne » devient invisible (elle reste lue par les lecteurs d'écran)
  v.classList.remove('court'); if (Hav - (rd.offsetHeight || 250) < 4 * 44 + 44 + 90) v.classList.add('court');
  const Rh = rd.offsetHeight || 250, avail = Hav - Rh - 4;
  // ordinateur : le pare-brise remplit la hauteur ; on rogne au besoin le haut du pavillon (60 unités) plutôt que de laisser du vide
  const crop = desk ? 60 : 0;
  const k = Math.max(.45, Math.min(Wv / 390, avail / (480 - crop), desk ? 2.4 : 1.6)), W = Math.max(390, Math.ceil(Wv / k));
  const top = Math.max(-crop * k, avail - 480 * k);
  D.k = k; D.W = W; D.top = top;
  st.style.width = W + 'px'; st.style.transform = `translate(${(Wv - W * k) / 2}px,${top}px) scale(${k})`;
  // graduation du soleil : à droite du pare-brise, en vrais pixels (crans d'au moins 44 px)
  const sp = Math.max(44, 51 * k), rail = $('.d-rail', v), rTop = Math.max(56, Math.min(top + 152 * k, avail - 4 * sp - 50));
  D.sp = sp; rail.style.top = rTop + 'px'; rail.style.height = (4 * sp + 44) + 'px';
  $$('.d-rail button', v).forEach((b, i) => { b.style.top = (22 + i * sp) + 'px'; });
  const dpr = Math.min(2.5, (devicePixelRatio || 1) * k, Math.sqrt(1.5e6 / (W * 480)));   // grand écran : pas plus de ~1,5 Mpx à redessiner (le décor est doux)
  D.dpr = dpr; D.cv.width = Math.round(W * dpr); D.cv.height = Math.round(480 * dpr); D.cv.style.width = W + 'px';
  const cx = W / 2;
  $('.cabin', v).setAttribute('viewBox', `0 0 ${W} 480`); $('.cabin', v).style.width = W + 'px';
  $('.cabin', v).innerHTML = `<defs><linearGradient id="dmHl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c0a10"/><stop offset="1" stop-color="#1c1822"/></linearGradient>
    <linearGradient id="dmPl" x1="0" x2="1"><stop offset="0" stop-color="#050407"/><stop offset=".7" stop-color="#16131c"/><stop offset="1" stop-color="#2a2532"/></linearGradient>
    <linearGradient id="dmPr" x1="1" x2="0"><stop offset="0" stop-color="#050407"/><stop offset=".7" stop-color="#16131c"/><stop offset="1" stop-color="#2a2532"/></linearGradient>
    <linearGradient id="dmMir" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1c40"/><stop offset=".55" stop-color="#140f22"/><stop offset="1" stop-color="#07060c"/></linearGradient>
    <linearGradient id="dmGl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".07"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path d="M70 120L150 120L40 470H-30z" fill="url(#dmGl)"/><path d="M${W - 150} 120L${W - 132} 120L${W - 196} 470H${W - 218}z" fill="url(#dmGl)" opacity=".45"/>
    <path d="M0 0H${W}V112Q${cx} 128 0 112z" fill="url(#dmHl)"/><path d="M0 112Q${cx} 128 ${W} 112" fill="none" stroke="#3a3346" stroke-width="2"/><path d="M0 116Q${cx} 132 ${W} 116" fill="none" stroke="#000" stroke-width="3" opacity=".6"/>
    <path d="M14 92H150Q156 92 154 104L150 114Q80 118 18 112Z" fill="#221d2a" stroke="#332c3d"/><path d="M${W - 150} 104Q${W - 78} 110 ${W - 14} 100V92H${W - 148}Z" fill="#221d2a" stroke="#332c3d"/>
    <path d="M0 108L48 114L10 480H0z" fill="url(#dmPl)"/><path d="M48 114L10 480" stroke="#3b3446" stroke-width="1.5"/>
    <path d="M${W} 108L${W - 48} 114L${W - 10} 480H${W}z" fill="url(#dmPr)"/><path d="M${W - 48} 114L${W - 10} 480" stroke="#3b3446" stroke-width="1.5"/>
    <rect x="${cx - 5}" y="118" width="10" height="14" rx="3" fill="#1c1822"/><rect x="${cx - 59}" y="128" width="118" height="30" rx="12" fill="#0d0b12" stroke="#2f2a38" stroke-width="2"/>
    <rect x="${cx - 55}" y="132" width="110" height="22" rx="9" fill="url(#dmMir)"/><path d="M${cx - 55} 147H${cx + 55}" stroke="#2DE2E6" stroke-opacity=".35"/><path d="M${cx - 49} 134L${cx - 19} 134L${cx - 35} 152H${cx - 55}z" fill="#fff" opacity=".07"/>
    <path d="M${cx - 137} 462L${cx + 1} 446" stroke="#0a090d" stroke-width="5" stroke-linecap="round"/><path d="M${cx - 135} 458L${cx - 1} 443" stroke="#2f2a38" stroke-width="1.2"/>
    <path d="M${cx + 11} 450L${cx + 145} 458" stroke="#0a090d" stroke-width="5" stroke-linecap="round"/><path d="M${cx + 13} 446L${cx + 143} 454" stroke="#2f2a38" stroke-width="1.2"/>`;
  $('.dash', v).setAttribute('viewBox', `0 0 ${W} 374`); $('.dash', v).style.width = W + 'px';
  $('.dash', v).innerHTML = `<defs><linearGradient id="dmDb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#241f2c"/><stop offset=".14" stop-color="#14111a"/><stop offset="1" stop-color="#060509"/></linearGradient></defs>
    <path d="M0 10Q${cx} -14 ${W} 10V374H0z" fill="url(#dmDb)"/><path class="ambl" d="M20 6Q${cx} -14 ${W - 20} 6" fill="none" stroke="${LV[D.lvl].amb}" stroke-opacity=".55" stroke-width="2"/>
    <g stroke="#0a090d" stroke-width="2.5" stroke-linecap="round"><path d="M${cx - 65} 13h130M${cx - 61} 19h122"/></g>
    <g transform="translate(${W - 108} 30)"><rect width="76" height="16" rx="6" fill="#0b0a0e" stroke="#2f2a38"/><g stroke="#2f2a38" stroke-width="1.5"><path d="M5 5h66M5 8h66M5 11h66"/></g></g>`;
  const rl = (rd.getBoundingClientRect().left - w.getBoundingClientRect().left - (Wv - W * k) / 2) / k;
  $('.wheel', v).style.left = (rl - 74) + 'px';
  $('.fresh', v).style.left = (cx - 9) + 'px';
  rangees();
  if (D.ctx) draw(performance.now());
}
addEventListener('resize', () => { if (vis()) fit(); });
window.visualViewport?.addEventListener('resize', () => { if (vis()) fit(); });

// ---------------- la route (Canvas, vraie perspective) ----------------
const HY = 330, FOC = 300, CAM = 1.3, SR = 84, SY0 = 210, STEP = (HY + SR - 6 - 210) / 4, ZMAX = 150, SPACE = 14;
const PAL = [
  ['#3A0F6B', '#C2358A', '#FFB86B', '#22103A', '#FF9A8A'],
  ['#2E0E5E', '#A62B7C', '#FF8A4C', '#1C0D33', '#FF7A7A'],
  ['#1C0C45', '#5C1E78', '#E2487F', '#140A2A', '#B04A9A'],
  ['#0B0C30', '#1F2563', '#6A3A8C', '#0B0A20', '#3A3F80'],
  ['#03030A', '#070A1E', '#141A3A', '#05050C', '#151A33'],
];
const palAt = (s, i) => { const a = Math.floor(clamp(s, 0, 3.999)), t = clamp(s, 0, 4) - a; return mix(PAL[a][i], PAL[a + 1][i], t); };
const STARS = Array.from({ length: 140 }, (_, i) => [rh(i + .1), 110 + rh(i + .2) * (HY - 140), rh(i + .3) * 1.2 + .5, rh(i + .4) * 6]);
const CLOUDS = [[170, 260, .9], [206, 180, .7], [246, 300, 1], [150, 140, .5], [282, 220, .8]];
const TOWERS = [[44, 40, 18], [64, 26, 12], [82, 58, 16], [102, 34, 14], [120, 46, 12], [262, 36, 14], [278, 62, 18], [298, 44, 12], [314, 30, 16], [332, 52, 14]];
const sunC = document.createElement('canvas');

// Rendu en calques : ce qui ne dépend que du soleil (ciel, horizon, sol, route, capot) est peint une fois
// dans des canvas hors écran ; chaque image ne redessine que ce qui bouge (étoiles, nuages, rayures du soleil,
// grille, pointillés, palmiers). Pendant que le soleil glisse, on peint en direct (pas de calque à refaire).
const LY = { A: [0, HY], B: [258, 480], C: [HY + 28, 480] };     // bandes verticales des trois calques
const CQ = { key: '' };
function calque(nom, f, W, dpr, args) {
  const [y0, y1] = LY[nom]; let c = CQ[nom]; if (!c) c = CQ[nom] = document.createElement('canvas');
  const w = Math.round(W * dpr), h = Math.round((y1 - y0) * dpr); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const o = c.getContext('2d'); o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, w, h); o.setTransform(dpr, 0, 0, dpr, 0, -y0 * dpr); f(o, args);
}
const blit = (ctx, nom, W) => { const [y0, y1] = LY[nom]; ctx.drawImage(CQ[nom], 0, y0, W, y1 - y0); };

function draw(t) {
  const ctx = D.ctx, W = D.W, H = 480, cx = W / 2, s = D.s, red = motion.reduced; if (!ctx) return;
  const proj = (X, Y, z) => [cx + FOC * X / z, HY + FOC * (CAM - Y) / z];
  const dark = s / 4, sy = SY0 + s * STEP, RW = 6 - s * 1.0, a = { W, H, cx, s, dark, sy, RW, proj };
  ctx.setTransform(D.dpr, 0, 0, D.dpr, 0, 0);
  const still = !D.dragging && Math.abs(D.target - D.s) < .001;
  const key = still ? `${W}|${D.dpr}|${s}|${D.lx || 0}|${D.ly || 0}` : '';
  if (still && CQ.key !== key) { calque('A', fondCiel, W, D.dpr, a); calque('B', fondSol, W, D.dpr, a); calque('C', capot, W, D.dpr, a); CQ.key = key; D.paints = (D.paints || 0) + 1; }
  if (still) blit(ctx, 'A', W); else fondCiel(ctx, a);
  // étoiles (scintillent)
  const sa = clamp((s - 1.3) / 1.8, 0, 1), mx = cx - 99 + (D.lx || 0), my = 196 + (D.ly || 0), ma = clamp(s - 2.6, 0, 1);
  if (sa > 0) { ctx.fillStyle = '#fff'; STARS.forEach(([x, y, r, k]) => { const X = x * W; if (ma > 0 && Math.abs(X - mx) < 16 && Math.abs(y - my) < 16) return; ctx.globalAlpha = sa * (red ? .8 : .55 + .45 * Math.sin(t / 600 + k)); ctx.fillRect(X, y, r, r); }); ctx.globalAlpha = 1; }
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, HY); ctx.clip();
  const cA = 1 - clamp((s - 2.5) / 1.5, 0, .75), drift = red ? 0 : (t / 120) % W;
  const cc = palAt(s, 4).replace('rgb', 'rgba');
  CLOUDS.forEach(([y, w, al], i) => {
    const x = ((i * 97 * W / 390 + drift * (.4 + al * .3)) % (W + w)) - w * .6;
    const cg = ctx.createLinearGradient(0, y - 4, 0, y + 6); cg.addColorStop(0, 'rgba(0,0,0,0)'); cg.addColorStop(.6, cc.replace(')', `,${.55 * al * cA})`)); cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(x + w / 2, y, w / 2, 4 + al * 3, 0, 0, Math.PI * 2); ctx.fill();
  });
  // soleil rayé : les rayures défilent (petit canvas hors écran)
  const Dm = SR * 2 + 4; if (sunC.width !== Math.round(Dm * D.dpr)) { sunC.width = sunC.height = Math.round(Dm * D.dpr); }
  const o = sunC.getContext('2d'); o.setTransform(D.dpr, 0, 0, D.dpr, 0, 0); o.clearRect(0, 0, Dm, Dm); o.globalCompositeOperation = 'source-over';
  const sg = o.createLinearGradient(0, 2, 0, Dm - 2); sg.addColorStop(0, mix('#FFE66B', '#FF7A3D', dark)); sg.addColorStop(.5, mix('#FF9A3D', '#FF2A6D', dark)); sg.addColorStop(1, mix('#FF2A6D', '#7A1FA0', dark));
  o.beginPath(); o.arc(Dm / 2, Dm / 2, SR, 0, Math.PI * 2); o.fillStyle = sg; o.fill();
  o.globalCompositeOperation = 'destination-out';
  const off = red ? 0 : (t / 90) % 13;
  for (let k = -1; k < 8; k++) { const yy = Dm / 2 - 6 + k * 13 + off; const hh = 1.5 + Math.max(0, (yy - Dm / 2)) * .11; if (yy > Dm / 2 - 8) o.fillRect(0, yy, Dm, hh); }
  if (sy - SR < HY) ctx.drawImage(sunC, cx - Dm / 2, sy - Dm / 2, Dm, Dm);
  ctx.restore();
  if (still) blit(ctx, 'B', W); else fondSol(ctx, a);
  // grille qui défile (hors de la route et de ses bas-côtés)
  const ga = 1 - s * .2, gOff = D.dist % 6, XE = RW + 1.6; ctx.lineWidth = 1.1;
  for (let z = 6 - gOff; z < ZMAX; z += 6) {
    if (z < 2.2) continue; const y = HY + FOC * CAM / z, xl = cx - FOC * XE / z, xr = cx + FOC * XE / z, al = clamp(1 - z / ZMAX, 0, 1);
    ctx.strokeStyle = rgba('#FF2AAA', '#5A50C0', dark, ga * al * .8); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(xl, y); ctx.moveTo(xr, y); ctx.lineTo(W, y); ctx.stroke();
  }
  const lanes = Math.max(0, 3 - Math.round(s * .75));
  ctx.fillStyle = 'rgba(255,200,87,.92)';
  for (let L = 1; L <= lanes; L++) {
    const X = -RW + 2 * RW * L / (lanes + 1), dOff = D.dist % 12;
    for (let z = 12 - dOff; z < ZMAX; z += 12) {
      const z2 = z + 4; if (z < 2.4) continue;
      const [a1, b1] = proj(X - .08, 0, z), [a2, b2] = proj(X + .08, 0, z), [a3, b3] = proj(X + .08, 0, z2), [a4, b4] = proj(X - .08, 0, z2);
      ctx.globalAlpha = clamp((ZMAX - z) / 60, 0, 1) * .92; ctx.beginPath(); ctx.moveTo(a1, b1); ctx.lineTo(a2, b2); ctx.lineTo(a3, b3); ctx.lineTo(a4, b4); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // catadioptres des lignes de rive : de petits plots néon qui défilent, atténués au loin
  const rc = rgba('#2DE2E6', '#8F7BFF', clamp(s / 3, 0, 1), 1), rOff = D.dist % 8;
  ctx.fillStyle = rc;
  for (let z = 8 - rOff; z < 70; z += 8) {
    if (z < 2.3) continue; const al = clamp(1 - z / 70, 0, 1) * (.7 - dark * .25), r = Math.min(2.2, Math.max(.5, .028 * FOC / z));
    ctx.globalAlpha = al; for (const X of [-RW - .35, RW + .35]) { const [px, py] = proj(X, 0, z); ctx.fillRect(px - r, py - r * .5, r * 2, r); }
  }
  ctx.globalAlpha = 1;
  // palmiers et lampadaires, du plus loin au plus proche
  const lampOn = clamp((s - .6) / 1.2, 0, 1) * (1 - clamp(s - 3.1, 0, 1));
  const col = mix('#24103E', '#040309', dark), rim = s < 2.5 ? `rgba(255,122,176,${.7 * (1 - s / 2.5)})` : null;
  const objs = [], n0 = Math.floor(D.dist / SPACE);
  for (let n = n0 - 1; n < n0 + ZMAX / SPACE + 1; n++) {
    // chaque côté a sa propre distance : un objet ne disparaît qu'une fois sorti du pare-brise (z < 1,2)
    const z = n * SPACE - D.dist;
    objs.push({ z, kind: 'palm', X: -(RW + 3.5), seed: n * 2 });
    objs.push({ z: z + SPACE / 2, kind: n % 2 ? 'palm' : 'lamp', X: RW + 3.5, seed: n * 2 + 1 });
  }
  objs.sort((p, q) => q.z - p.z).forEach(ob => {
    if (ob.z < 1.2 || ob.z > ZMAX) return;
    const al = clamp((ZMAX - ob.z) / 40, 0, 1);
    if (ob.kind === 'palm') palm(ctx, proj, ob.X, ob.z, ob.seed, col, rim, al); else lampPost(ctx, proj, ob.X, ob.z, col, lampOn, al);
  });
  if (still) blit(ctx, 'C', W); else capot(ctx, a);
  if (sy - SR < HY - 8 && !red) { ctx.setLineDash([3, 6]); ctx.lineDashOffset = -t / 60; ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(cx, sy, SR + 12, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke(); ctx.setLineDash([]); }
}
/** Calque A : ciel, halo du soleil, lune. */
function fondCiel(ctx, { W, cx, s, dark, sy }) {
  let g = ctx.createLinearGradient(0, 100, 0, HY); g.addColorStop(0, palAt(s, 0)); g.addColorStop(.55, palAt(s, 1)); g.addColorStop(1, palAt(s, 2));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, HY);
  const ma = clamp(s - 2.6, 0, 1), mx = cx - 99 + (D.lx || 0), my = 196 + (D.ly || 0);
  if (ma > 0) {
    ctx.save(); ctx.globalAlpha = ma; ctx.beginPath(); ctx.arc(mx, my, 14, 0, 7); ctx.clip(); ctx.fillStyle = '#E8ECFF'; ctx.fillRect(mx - 16, my - 16, 32, 32); ctx.beginPath(); ctx.arc(mx + 7, my - 5, 13, 0, 7); ctx.fillStyle = palAt(s, 0); ctx.fill(); ctx.restore();
    ctx.save(); ctx.globalAlpha = ma; const mg = ctx.createRadialGradient(mx, my, 13, mx, my, 50); mg.addColorStop(0, 'rgba(200,210,255,.14)'); mg.addColorStop(1, 'rgba(200,210,255,0)'); ctx.fillStyle = mg; ctx.fillRect(mx - 56, my - 56, 112, 112); ctx.restore();
  }
  const R2 = SR * 2.6, halo = ctx.createRadialGradient(cx, sy, SR * .5, cx, sy, R2); halo.addColorStop(0, `rgba(255,150,80,${.45 * (1 - dark * .7)})`); halo.addColorStop(.5, `rgba(255,60,140,${.18 * (1 - dark * .7)})`); halo.addColorStop(1, 'rgba(255,60,140,0)');
  ctx.fillStyle = halo; ctx.fillRect(cx - R2, Math.max(0, sy - R2), R2 * 2, Math.min(HY, sy + R2) - Math.max(0, sy - R2));
}
/** Calque B : montagnes, tours, sol, bas-côtés, route et ses lignes de rive, brume d'horizon. */
function fondSol(ctx, { W, H, cx, s, dark, sy, RW, proj }) {
  const sx = x => x < 195 ? x * cx / 195 : W - (390 - x) * cx / 195;
  ctx.fillStyle = rgba('#5A1E7A', '#0A0A1E', dark, .9);
  ctx.beginPath(); ctx.moveTo(0, HY); [[0, 304], [30, 292], [62, 304], [96, 286], [140, 308], [170, HY]].forEach(([x, y]) => ctx.lineTo(sx(x), y)); ctx.fill();
  ctx.beginPath(); ctx.moveTo(sx(220), HY); [[250, 304], [290, 286], [330, 300], [360, 290], [390, 302], [390, HY]].forEach(([x, y]) => ctx.lineTo(sx(x), y)); ctx.fill();
  const mt = pts => { ctx.beginPath(); ctx.moveTo(sx(pts[0][0]), HY); pts.forEach(([x, y]) => ctx.lineTo(sx(x), y)); ctx.closePath(); ctx.fillStyle = mix('#2A0F45', '#06050E', dark); ctx.fill(); ctx.strokeStyle = rgba('#FF5AB0', '#5A6AC0', dark, .8 - dark * .45); ctx.lineWidth = 1.3; ctx.stroke(); };
  mt([[20, 314], [44, 298], [68, 312], [98, 302], [130, HY]]); mt([[262, HY], [296, 304], [322, 316], [350, 298], [380, 310], [390, HY]]);
  const shifts = [0]; for (let k = 1; cx - 195 - k * 300 > -400; k++) shifts.push(-k * 300, k * 300);
  shifts.forEach(sh => TOWERS.forEach(([x0, h0, w], ti) => {
    const x = x0 + cx - 195 + sh, h = sh ? h0 * (.6 + rh(ti + sh) * .6) : h0; if (x > W || x + w < 0) return;
    ctx.fillStyle = mix('#2E1250', '#07060F', dark); ctx.fillRect(x, HY - h, w, h);
    ctx.fillStyle = `rgba(255,122,176,${.55 - dark * .5})`; ctx.fillRect(x + (x < cx ? w - 1.2 : 0), HY - h, 1.2, h);
    for (let yy = HY - h + 4; yy < HY - 3; yy += 6) for (let xx = x + 2.5; xx < x + w - 3; xx += 4.5) { const r = rh(xx * 3.1 + yy * 7.7 + ti); if (r > 1 - (1 - s / 3.4) * .65) { ctx.fillStyle = r > .92 ? '#9FF3F0' : '#FFC857'; ctx.fillRect(xx, yy, 1.8, 2.6); } }
  }));
  let g = ctx.createLinearGradient(0, HY - 26, 0, HY + 16); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.6, rgba('#FF8AA0', '#2A3A80', dark, .35 * (1 - dark * .5))); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, HY - 26, W, 42);
  // sol et grille fuyante
  g = ctx.createLinearGradient(0, HY, 0, H); g.addColorStop(0, palAt(s, 3)); g.addColorStop(1, '#030208'); ctx.fillStyle = g; ctx.fillRect(0, HY, W, H - HY);
  const ga = 1 - s * .2; ctx.lineWidth = 1.1;
  for (let X = -90; X <= 90; X += 5) { if (Math.abs(X) < RW + 1.6) continue; const [x2, y2] = proj(X, 0, 2.2); ctx.strokeStyle = rgba('#FF2AAA', '#5A50C0', dark, ga * .55); ctx.beginPath(); ctx.moveTo(cx, HY); ctx.lineTo(x2, y2); ctx.stroke(); }
  const band = (Xa, Xb) => { const [p1, q1] = proj(Xa, 0, 2.2), [p2] = proj(Xb, 0, 2.2); ctx.beginPath(); ctx.moveTo(cx, HY); ctx.lineTo(p1, q1); ctx.lineTo(p2, q1); ctx.closePath(); };
  // bas-côtés sombres (terre battue), puis l'asphalte
  g = ctx.createLinearGradient(0, HY, 0, H); g.addColorStop(0, rgba('#1A0F2C', '#0B0A14', dark, .0)); g.addColorStop(.25, rgba('#120A1E', '#08070F', dark, .9)); g.addColorStop(1, '#050309');
  ctx.fillStyle = g; band(-RW - 1.6, -RW); ctx.fill(); band(RW, RW + 1.6); ctx.fill();
  band(-RW, RW);
  g = ctx.createLinearGradient(0, HY, 0, H); g.addColorStop(0, mix('#1A0F2C', '#0B0A14', dark)); g.addColorStop(1, '#08060D'); ctx.fillStyle = g; ctx.fill();
  const rv = clamp(1 - (sy - SR * .3 - HY) / SR, 0, 1) * (1 - dark * .6);
  if (rv > 0) { g = ctx.createLinearGradient(0, HY, 0, H); g.addColorStop(0, rgba('#FFB070', '#FF2A6D', dark, .45 * rv)); g.addColorStop(1, 'rgba(255,80,120,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - 5, HY); ctx.lineTo(cx + 5, HY); ctx.lineTo(cx + 55, H); ctx.lineTo(cx - 55, H); ctx.fill(); }
  // lignes de rive : fines, néon, plus pâles au loin (largeur en perspective), avec un léger halo
  const nt = clamp(s / 3, 0, 1), lc = al => { const gg = ctx.createLinearGradient(0, HY, 0, H); gg.addColorStop(0, rgba('#2DE2E6', '#8F7BFF', nt, 0)); gg.addColorStop(.35, rgba('#2DE2E6', '#8F7BFF', nt, al * .45)); gg.addColorStop(1, rgba('#2DE2E6', '#8F7BFF', nt, al)); return gg; };
  const vmax = .9 - dark * .3;
  ctx.fillStyle = lc(vmax * .12); band(-RW - .12, -RW + .4); ctx.fill(); band(RW - .4, RW + .12); ctx.fill();
  ctx.fillStyle = lc(vmax); band(-RW + .08, -RW + .2); ctx.fill(); band(RW - .2, RW - .08); ctx.fill();
  // brume d'horizon : la route et la grille s'y fondent
  g = ctx.createLinearGradient(0, HY - 4, 0, HY + 46); g.addColorStop(0, rgba('#FF8AA0', '#1A2050', dark, .5 - dark * .2)); g.addColorStop(.25, rgba('#B04A9A', '#141A3A', dark, .28)); g.addColorStop(1, rgba('#B04A9A', '#141A3A', dark, 0));
  ctx.fillStyle = g; ctx.fillRect(0, HY - 4, W, 50);
}
/** Calque C : faisceau des phares (bords doux) et capot. */
function capot(ctx, { W, H, cx, s, dark }) {
  const hl = clamp((s - 1.4) / 1.6, 0, 1);
  if (hl > 0) for (let i = 0; i < 4; i++) {
    const wB = 95 + i * 22, wT = 12 + i * 4, g = ctx.createLinearGradient(0, H, 0, HY + 30); g.addColorStop(0, `rgba(255,240,190,${.075 * hl})`); g.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - wB, H); ctx.lineTo(cx + wB, H); ctx.lineTo(cx + wT, HY + 30); ctx.lineTo(cx - wT, HY + 30); ctx.closePath(); ctx.fill();
  }
  const hood = 430;
  ctx.beginPath(); ctx.moveTo(-10, H); ctx.lineTo(-10, hood + 34); ctx.quadraticCurveTo(cx, hood - 4, W + 10, hood + 34); ctx.lineTo(W + 10, H); ctx.closePath();
  let g = ctx.createLinearGradient(0, hood, 0, H); g.addColorStop(0, mix('#3a1e52', '#12101e', dark)); g.addColorStop(1, '#06050A'); ctx.fillStyle = g; ctx.fill();
  g = ctx.createRadialGradient(cx, hood + 16, 4, cx, hood + 16, 150); g.addColorStop(0, rgba('#FFB070', '#7A8AFF', dark, .5 - dark * .3)); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(cx, hood + 18, 170, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = rgba('#FF7AB0', '#2DE2E6', dark, .55); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-10, hood + 34); ctx.quadraticCurveTo(cx, hood - 4, W + 10, hood + 34); ctx.stroke();
}
function palm(ctx, proj, X, z, seed, col, rim, alpha) {
  const Hm = 8.5 + rh(seed) * 2.5, lean = (X < 0 ? -1 : 1) * (.6 + rh(seed + 3) * .8);
  const [bx, by] = proj(X, 0, z), k = FOC / z, [tx, ty] = proj(X + lean, Hm, z);
  ctx.globalAlpha = alpha;
  const w0 = .45 * k, w1 = .26 * k, mx = (bx + tx) / 2 + lean * .3 * k, my = (by + ty) / 2;
  ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(bx - w0, by); ctx.quadraticCurveTo(mx - w1, my, tx - w1 / 2, ty); ctx.lineTo(tx + w1 / 2, ty); ctx.quadraticCurveTo(mx + w1, my, bx + w0, by); ctx.fill();
  if (rim) { ctx.strokeStyle = rim; ctx.lineWidth = Math.max(.6, .12 * k); ctx.beginPath(); const sd = X < 0 ? 1 : -1; ctx.moveTo(bx + sd * w0, by); ctx.quadraticCurveTo(mx + sd * w1, my, tx + sd * w1 / 2, ty); ctx.stroke(); }
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i - 4) * .38 + (rh(seed + i) - .5) * .2, L = (3.6 + rh(seed + i * 2) * 1.2) * k;
    const ex = tx + Math.cos(a) * L * 1.15, ey = ty + Math.sin(a) * L * .35 + L * .55;
    const cx1 = tx + Math.cos(a) * L * .6, cy1 = ty + Math.sin(a) * L * .7 - .25 * k, wd = .32 * k;
    ctx.beginPath(); ctx.moveTo(tx, ty - wd * .3); ctx.quadraticCurveTo(cx1, cy1 - wd, ex, ey); ctx.quadraticCurveTo(cx1, cy1 + wd * .4, tx, ty + wd * .5); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(tx, ty + .25 * k, .28 * k, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;
}
function lampPost(ctx, proj, X, z, col, on, alpha) {
  const k = FOC / z, side = X < 0 ? -1 : 1;
  const [bx, by] = proj(X, 0, z), [, ty] = proj(X, 9, z), [ax] = proj(X - side * 2.4, 9, z);
  ctx.globalAlpha = alpha; ctx.strokeStyle = col; ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1, .22 * k); ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, ty + .4 * k); ctx.quadraticCurveTo(bx, ty, ax, ty); ctx.stroke();
  ctx.fillStyle = col; ctx.fillRect(ax - .5 * k, ty - .1 * k, k * 1, .3 * k);
  if (on > 0) {
    ctx.fillStyle = `rgba(255,236,180,${on})`; ctx.fillRect(ax - .45 * k, ty + .18 * k, .9 * k, .12 * k);
    const g = ctx.createRadialGradient(ax, ty + .3 * k, 0, ax, ty + .3 * k, 3.2 * k); g.addColorStop(0, `rgba(255,180,80,${.45 * on})`); g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g; ctx.fillRect(ax - 3.2 * k, ty - 2.9 * k, 6.4 * k, 6.4 * k);
    const [px, py] = proj(X - side * 2.4, 0, z); ctx.fillStyle = `rgba(255,170,70,${.18 * on})`; ctx.beginPath(); ctx.ellipse(px, py, 2.6 * k, .5 * k, 0, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------- boucle d'animation ----------------
let shown = -1;
function labels(n, force) {
  if (n === shown && !force) return; shown = n;
  const v = D.view;
  $$('.d-rail button', v).forEach((b, i) => b.setAttribute('aria-pressed', i === n));
  D.cv.setAttribute('aria-valuenow', n); D.cv.setAttribute('aria-valuetext', `${LV[n].nom}, ${LV[n].f.replace('Artistes : ', '')}`);
  $('.dash .ambl', v)?.setAttribute('stroke', LV[n].amb);
}
function frame(t) {
  D.raf = 0; if (!vis() || document.hidden || D.horsChamp) return;
  const dt = Math.min(50, t - (D.last || t)); D.last = t;
  const red = motion.reduced;
  if (!D.dragging) { const d = D.target - D.s; D.s = red ? D.target : D.s + Math.sign(d) * Math.min(Math.abs(d), dt * .0032 + Math.abs(d) * dt / 300); }
  if (!red && P.playing) D.dist += dt * .016;           // la voiture roule quand la musique joue
  const still = !D.dragging && Math.abs(D.target - D.s) < .001;
  if (still) D.s = D.target;
  // cadence : pleine vitesse quand le soleil bouge, 30 i/s en roulant, ~15 i/s à l'arrêt (scintillement, nuages)
  const pas = still ? (P.playing && !red ? 33 : 66) : 0;
  if (pas && t - (D.drawT || 0) < pas - 4) { D.raf = requestAnimationFrame(frame); return; }
  D.drawT = t;
  labels(Math.round(D.s));
  if (D.beadS !== D.s || D.beadSp !== D.sp) { D.beadS = D.s; D.beadSp = D.sp; $('.d-rail .bead', D.view).style.top = (22 + D.s * (D.sp || 51)) + 'px'; }
  radio.searching(!still);
  if (still && D.settled !== D.target) { const first = D.settled < 0; D.settled = D.target; if (!first && D.lvl !== D.target) { D.lvl = D.target; save(); changer(); } else D.lvl = D.target; }
  draw(t); D.frames = (D.frames || 0) + 1;
  if (t - (D.odoT || 0) > 500) { D.odoT = t; odo(); }
  if (!red || D.dragging || !still) D.raf = requestAnimationFrame(frame);
}
const kick = () => { if (!D.raf && vis()) D.raf = requestAnimationFrame(frame); };
document.addEventListener('visibilitychange', kick);
on('player', () => { if (vis()) { kick(); paintRadio(); } });
on('monde-pret', r => { if (r === 'demain') kick(); });   // aussi quand le code de Demain arrive après la route
const setSun = v => { D.target = clamp(Math.round(v), 0, 4); vu(); kick(); };
function vu() { $('.hint', D.view)?.classList.add('off'); store.set('app.dem.vu', true); }

// ---------------- la radio ----------------
const radio = {
  f: FQ[1][0], tw: 0, dragging: false, burstT: 0, lastP: null,
  init() { this.f = freq(); this.lastP = null; this.place(); },
  pct: f => (f - F0) / (F1 - F0),
  place() {
    const v = D.view; if (!v) return; const p = this.pct(this.f) * 100;
    $('.needle', v).style.left = p + '%'; $('.fqv', v).textContent = this.f.toFixed(1);
    const trail = $('.trail', v);
    if (!motion.reduced && this.lastP !== null && Math.abs(p - this.lastP) > .05) {
      const w = Math.min(28, Math.abs(p - this.lastP) * 6), left = p > this.lastP ? p - w : p;
      trail.style.left = Math.max(0, left) + '%'; trail.style.width = w + '%';
      trail.style.background = `linear-gradient(${p > this.lastP ? 90 : 270}deg,transparent,var(--g3) 70%,#fff)`;
      trail.classList.add('on'); clearTimeout(this.trT); this.trT = setTimeout(() => trail.classList.remove('on'), 60);
    }
    this.lastP = p;
  },
  setStatic(on) { D.view && $('.radio', D.view).classList.toggle('static', on); },
  burst(ms = 420) { if (motion.reduced) return; this.setStatic(true); clearTimeout(this.burstT); this.burstT = setTimeout(() => { if (!this.dragging) this.setStatic(false); }, ms); },
  tune() { if (motion.reduced) return; [$('.radio', D.view), $('.dial', D.view)].forEach(el => { el.classList.remove('tune'); void el.offsetWidth; el.classList.add('tune'); }); },
  tweenTo(f) {
    cancelAnimationFrame(this.tw);
    if (motion.reduced) { this.f = f; this.place(); return; }
    const f0 = this.f, t0 = performance.now();
    const st = t => { const p = Math.min(1, (t - t0) / 420), e = 1 - Math.pow(1 - p, 3); this.f = f0 + (f - f0) * e; this.place(); if (p < 1) this.tw = requestAnimationFrame(st); };
    this.tw = requestAnimationFrame(st);
  },
  searching(on) { if (on === this.was) return; this.was = on; if (!this.dragging) this.setStatic(on && !motion.reduced); },
};
const ecoute = () => P.ctx.world === 'demain' && P.ctx.station === key();
function paintRadio() {
  const v = D.view; if (!v?.isConnected) return;
  const rd = $('.radio', v);
  SUNC[D.lvl].forEach((c, i) => rd.style.setProperty(`--g${i + 1}`, c));
  $('.stn', v).textContent = stationNom();
  const st = D.stations.get(key());
  $('.what', v).textContent = LV[D.lvl].f + (st?.faible ? (" " + _t("· signal faible, réglage élargi") + "") : '');
  FQ[D.lvl].forEach((f, i) => { const m = $$('.mark', v)[i]; m.style.left = radio.pct(f) * 100 + '%'; m.classList.toggle('cur', i === D.slot); });
  $$('.pre button', v).forEach((b, i) => b.setAttribute('aria-pressed', i === D.slot));
  const lit = $('.pre .lit', v); lit.style.transform = `translateX(calc(${D.slot * 100}% + ${D.slot * 6}px))`; lit.style.setProperty('--lc1', LIT[D.slot][0]); lit.style.setProperty('--lc2', LIT[D.slot][1]);
  const dial = $('.dial', v); dial.setAttribute('aria-valuenow', freq()); dial.setAttribute('aria-valuetext', `${_t("{0} FM, {1}, {2}", [freq().toFixed(1), stationNom(), DIST[D.slot][0]])}`);
  const sk = $('.seek', v), on = ecoute();
  sk.innerHTML = on ? SKIP : PLAY; sk.setAttribute('aria-label', on ? _t("Titre suivant sur cette station") : `${_t("Écouter {0}", [stationNom()])}`);
  rd.classList.toggle('off', !on || !P.playing);
  const cur = current(), now = $('.dm-now', v);
  if (D.busy) now.textContent = _t("La radio cherche la station…");
  else if (st && !st.items.length) now.textContent = _t("Rien à capter ici pour l’instant : essaie un autre niveau ou un autre soleil.");
  else if (D.panne) now.textContent = _t("La radio ne capte rien : le réseau d’artistes ne répond pas (réseau ?). Touche ▶ pour réessayer.");
  else if (on && cur) now.innerHTML = `${_t("À l’antenne : {0}, {1}. {2}", [esc(cur.title), lienArtiste(cur.artists[0], { sp: cur.spArtist || '', dz: cur.dz || '' }), avecLiens(cur.why || '', cur.whyArt)])}`;
  else now.textContent = `${_t("{0} : {1}. Touche ▶ pour écouter.", [DIST[D.slot][0], DIST[D.slot][1]])}`;
  panneaux();
}

// ---------------- grand écran : carnet de route (à gauche) et prochains arrêts (à droite) ----------------
// Visibles seulement quand la place le permet (requêtes de conteneur dans demain.css) ; rien n'est stocké de plus.
const raisonCourte = (w, it) => avecLiens(String(w || '').split(' · ')[0], it?.whyArt);
function croises() {   // artistes de Demain passés à l'antenne pendant ce trajet (les plus récents d'abord)
  const vus = new Set(), out = [];
  for (let i = Math.min(P.i, P.queue.length - 1); i >= 0 && out.length < 4; i--) {
    const it = P.queue[i]; if (it?.world !== 'demain' || vus.has(it.artists[0])) continue;
    vus.add(it.artists[0]); out.push(it);
  }
  return out;
}
function odo() {
  const o = D.view && $('.dm-odo b', D.view); if (!o) return;
  const km = (D.dist / 400).toFixed(1).replace('.', ',');
  if (o.textContent !== km) o.textContent = km;
}
function panneaux() {
  const v = D.view, c = v && $('.dm-carnet .dm-in', v), a = v && $('.dm-arrets .dm-in', v); if (!c || !a) return;
  const st = D.stations.get(key()), on = ecoute(), L = LV[D.lvl], nb = store.get('app.dem.vus', []).length, cr = croises();
  const html = `<header class="dm-ph"><h2>${_t("Carnet de route")}</h2><span class="dm-odo" title="${_t("Distance parcourue pendant ce trajet")}">${_t("<b>0,0</b> km")}</span></header>
    <dl class="dm-kv">
      <div><dt><i class="dm-sw" style="--c1:${SUNC[D.lvl][0]};--c2:${SUNC[D.lvl][2]}" aria-hidden="true">${_t("</i>Soleil")}</dt><dd><b>${esc(L.nom)}</b><span>${esc(L.f.replace('Artistes : ', ''))}</span></dd></div>
      <div><dt><i class="dm-sw" style="--c1:${LIT[D.slot][0]};--c2:${LIT[D.slot][1]}" aria-hidden="true">${_t("</i>Cap")}</dt><dd><b>${esc(DIST[D.slot][0])}</b><span>${esc(DIST[D.slot][1])}${st?.faible ? (" " + _t("· signal faible, réglage élargi") + "") : ''}</span></dd></div>
    </dl>
    ${D.lvl < 4 ? `<button type="button" class="dm-next" data-l="${D.lvl + 1}"><i aria-hidden="true">↓</i><span>${_t("Plus confidentiel : <b>{0}</b> · {1}", [esc(LV[D.lvl + 1].nom), esc(LV[D.lvl + 1].f.replace('Artistes : ', ''))])}</span></button>`
      : `<button type="button" class="dm-next" data-l="3"><i aria-hidden="true">↑</i><span>${_t("Un peu plus connu : <b>{0}</b> · {1}", [esc(LV[3].nom), esc(LV[3].f.replace('Artistes : ', ''))])}</span></button>`}
    <div class="dm-cr"><h3>${_t("Croisés en route")} <small>${_t("{0} au compteur", [nb >= 120 ? '120 +' : nb])}</small></h3>
    <p>${cr.length ? cr.map(it => lienArtiste(it.artists[0], { sp: it.spArtist || '', dz: it.dz || '' })).join('<span aria-hidden="true"> · </span>') : _t("Personne encore : touche ▶ pour prendre la route.")}</p></div>`;
  if (c.dataset.h !== html) { c.dataset.h = html; c.innerHTML = html; odo(); }
  // à droite : la suite de la file si on écoute cette station, sinon un aperçu de la station réglée
  const items = on ? upcoming(8).filter(x => x.world === 'demain') : (st?.items || []).slice(0, 8);
  const titre = on ? _t("Prochains arrêts") : `${_t("Au programme · {0}", [esc(stationNom())])}`;
  const corps = items.length ? `<ol class="dm-list">${items.map(it => `<li data-k="${esc(it.key)}">
      <button type="button" class="dm-go" aria-label="${_t("Écouter {0}, {1}", [esc(it.title), esc(it.artists[0])])}">${it.cover ? `<img src="${esc(it.cover)}" alt="" loading="lazy">` : ''}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg></button>
      <span class="dm-tx"><b>${esc(it.title)}</b><span>${lienArtiste(it.artists[0], { sp: it.spArtist || '', dz: it.dz || '' })}</span><small>${raisonCourte(it.why, it)}</small></span></li>`).join('')}</ol>`
    : `<p class="dm-vide">${D.busy ? _t("La radio cherche la station…") : st && !st.items.length ? _t("Rien à capter ici pour l’instant.") : D.panne ? _t("Le réseau d’artistes ne répond pas.") : _t("Touche ▶ pour capter la station.")}</p>`;
  const h2 = `<header class="dm-ph"><h2>${titre}</h2><span>${_t("{0} FM", [freq().toFixed(1)])}</span></header>${corps}`;
  if (a.dataset.h !== h2) { a.dataset.h = h2; a.innerHTML = h2; rangees(); }
}
/** N'affiche que les lignes entières (le panneau a la hauteur de la radio). */
function rangees() {
  const a = D.view && $('.dm-arrets .dm-in', D.view); if (!a || !a.offsetHeight) return;
  const lis = $$('.dm-list li', a); lis.forEach(li => { li.hidden = false; });
  const bas = a.getBoundingClientRect().bottom - 8;
  lis.forEach(li => { if (li.getBoundingClientRect().bottom > bas) li.hidden = true; });
}

// préparer (sans jouer) ou changer de station (en jouant : c'est un geste de l'utilisateur)
async function preparer(jouer) {
  const k = key(), g = ++D.gen;
  if (!D.stations.has(k)) {
    D.busy++; paintRadio();
    const st = await construire(D.lvl, D.slot).catch(e => { console.warn('[demain]', e); return null; });
    D.busy--; D.panne = !st; if (st) D.stations.set(k, st);
    if (g !== D.gen) { paintRadio(); return; }
    if (!st) { paintRadio(); if (jouer) toast(_t("La radio ne capte rien : le réseau d’artistes est injoignable."), { err: true }); return; }
  }
  paintRadio();
  if (jouer) lancer();
}
function lancer(depuis) {
  const st = D.stations.get(key()); if (!st?.items.length) { paintRadio(); return; }
  const items = st.items.filter(it => !alreadyKnown(it));
  D.stations.delete(key());   // la prochaine fois, une nouvelle sélection
  const start = Math.max(0, depuis ? items.findIndex(x => x.key === depuis) : 0);
  setQueue(items, { start, ctx: { label: `${fr("Demain · {0} {1} FM", [stationNomFr(), freq().toFixed(1)])}`, world: 'demain', station: key() }, autoplay: true });
  retenir(items.slice(start, start + 1));
  paintRadio();
}
/** Le soleil a changé de cran : la radio se règle sur la nouvelle station, sans couper le titre en cours ;
 *  c'est ▶ qui la fait passer à l'antenne (le bouton s'allume pour le signaler). */
function changer() {
  radio.burst(); radio.tune(); radio.tweenTo(freq()); paintRadio(); preparer(false);
  const sk = D.view && $('.seek', D.view); if (sk && P.playing && !ecoute()) { sk.classList.remove('invite'); void sk.offsetWidth; sk.classList.add('invite'); }
}
function retenir(items) {
  const vus = store.get('app.dem.vus', []);
  for (const it of items) if (it.demain?.id) { const i = vus.indexOf(it.demain.id); if (i >= 0) vus.splice(i, 1); vus.push(it.demain.id); }
  store.set('app.dem.vus', vus.slice(-120));
}
// chaque titre joué rejoint les « derniers artistes » (pas de répétition d'une station à l'autre)
on('player', () => { const it = current(); if (it?.world === 'demain' && it.demain && it.demain.id !== D.lastId) { D.lastId = it.demain.id; retenir([it]); } });
// la station ne s'arrête pas : le lecteur redemande des titres avant la fin (sans doublons ni artistes déjà passés)
source('demain', async ctx => {
  const [l, s] = (ctx.station || key()).split('-').map(Number);
  const st = await construire(l, s, { exclure: new Set(P.queue.map(x => x.key)), sansArtistes: new Set(P.queue.flatMap(x => [x.demain?.id, base.normaliser(x.artists[0])]).filter(Boolean)) }).catch(() => null);
  return st?.items || [];
});

// ---------------- gestes ----------------
function setSlot(n, { jouer = true } = {}) {
  n = clamp(n, 0, 3); vu(); if (n === D.slot) { if (jouer && !ecoute()) preparer(true); return; }
  D.slot = n; save(); radio.burst(); radio.tune(); radio.tweenTo(freq()); paintRadio(); if (jouer) preparer(true);
}
function bind() {
  const v = D.view, cv = D.cv, dial = $('.dial', v), win = $('.win', dial);
  $$('.d-rail button', v).forEach(b => b.addEventListener('click', e => { if (e.detail === 0 || !railMoved) setSun(+b.dataset.l); }));
  // la graduation se glisse aussi (doigt ou souris) : la perle suit, et se cale sur le cran le plus proche au lâcher
  const rail = $('.d-rail', v); let railY = null, railMoved = false, railS0 = 0;
  const sOf = e => { const r = rail.getBoundingClientRect(); return clamp((e.clientY - r.top - 22) / (D.sp || 51), 0, 4); };
  rail.addEventListener('pointerdown', e => { if (e.button) return; railY = e.clientY; railMoved = false; railS0 = D.s; rail.setPointerCapture(e.pointerId); });
  rail.addEventListener('pointermove', e => {
    if (railY === null) return;
    if (!railMoved && Math.abs(e.clientY - railY) < 5) return;
    railMoved = true; D.dragging = true; vu(); D.s = sOf(e); D.target = D.s; kick();
  });
  const railUp = e => {
    if (railY === null) return; railY = null;
    if (railMoved) { D.dragging = false; setSun(D.s); }
    else { const b = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches?.('.d-rail button')); if (b) setSun(+b.dataset.l); }
    setTimeout(() => { railMoved = false; }, 0);
  };
  rail.addEventListener('pointerup', railUp); rail.addEventListener('pointercancel', e => { if (railY === null) return; railY = null; D.dragging = false; setSun(D.s); railMoved = false; });
  let y0 = 0, s0 = 0;
  // la lune (soleil couché) se prend au doigt et se pose où l'on veut dans le ciel ; ailleurs, on fait glisser le soleil
  const versCiel = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / D.k, (e.clientY - r.top) / D.k]; };
  let lune = null;
  cv.addEventListener('pointerdown', e => {
    const [x, y] = versCiel(e), mx = D.W / 2 - 99 + (D.lx || 0), my = 196 + (D.ly || 0);
    if (D.s > 2.7 && Math.hypot(x - mx, y - my) < 30) { lune = { x, y, lx: D.lx || 0, ly: D.ly || 0 }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; return; }
    D.dragging = true; y0 = e.clientY; s0 = D.s; cv.setPointerCapture(e.pointerId); vu(); kick();
  });
  cv.addEventListener('pointermove', e => {
    if (lune) { const [x, y] = versCiel(e); D.lx = clamp(lune.lx + x - lune.x, 20 - (D.W / 2 - 99), D.W - 20 - (D.W / 2 - 99)); D.ly = clamp(lune.ly + y - lune.y, 120 - 196, HY - 40 - 196); kick(); return; }
    if (!D.dragging) { const [x, y] = versCiel(e); cv.style.cursor = D.s > 2.7 && Math.hypot(x - (D.W / 2 - 99 + (D.lx || 0)), y - (196 + (D.ly || 0))) < 30 ? 'grab' : ''; return; }
    D.s = clamp(s0 + (e.clientY - y0) / D.k / STEP, 0, 4); D.target = D.s; kick();
  });
  const up = () => { if (lune) { lune = null; cv.style.cursor = ''; kick(); return; } if (!D.dragging) return; D.dragging = false; setSun(D.s); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('keydown', e => { const m = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (m) { e.preventDefault(); setSun(D.target + m); } });
  let wl = 0;
  cv.addEventListener('wheel', e => { e.preventDefault(); const t = Date.now(); if (t - wl < 350) return; wl = t; setSun(D.target + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
  // cadran : on glisse l'aiguille, elle se cale sur la station la plus proche
  const fromX = e => { const r = win.getBoundingClientRect(); return F0 + clamp((e.clientX - r.left) / r.width, 0, 1) * (F1 - F0); };
  const nearest = f => { let bi = 0, bd = 99; FQ[D.lvl].forEach((x, i) => { const d = Math.abs(x - f); if (d < bd) { bd = d; bi = i; } }); return [bi, bd]; };
  let slot0 = D.slot;
  const move = e => { radio.f = fromX(e); radio.place(); const [i, bd] = nearest(radio.f), locked = bd < .35; radio.setStatic(!locked && !motion.reduced); if (locked && i !== D.slot) { D.slot = i; paintRadio(); } };
  dial.addEventListener('pointerdown', e => { e.preventDefault(); cancelAnimationFrame(radio.tw); radio.dragging = true; slot0 = D.slot; dial.setPointerCapture(e.pointerId); vu(); move(e); });
  dial.addEventListener('pointermove', e => { if (radio.dragging) move(e); });
  const end = () => { if (!radio.dragging) return; radio.dragging = false; radio.setStatic(false); const [i] = nearest(radio.f); D.slot = i; save(); radio.tweenTo(freq()); paintRadio(); if (i !== slot0 || !ecoute()) preparer(true); };
  dial.addEventListener('pointerup', end); dial.addEventListener('pointercancel', end); dial.addEventListener('lostpointercapture', end);
  dial.addEventListener('keydown', e => { const m = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (m) { e.preventDefault(); setSlot(D.slot + m); } });
  $$('.pre button', v).forEach((b, i) => b.addEventListener('click', () => setSlot(i)));
  $('.dm-carnet', v).addEventListener('click', e => { const b = e.target.closest('.dm-next'); if (b) setSun(+b.dataset.l); });
  // prochains arrêts : jouer à partir d'un titre (dans la file, ou en lançant la station réglée)
  $('.dm-arrets', v).addEventListener('click', e => {
    const b = e.target.closest('.dm-go'); if (!b) return; const k = b.closest('li').dataset.k; vu();
    const i = P.queue.findIndex(x => x.key === k);
    if (ecoute() && i >= 0) play(i); else lancer(k);
  });
  $('.seek', v).addEventListener('click', e => { e.currentTarget.classList.remove('invite'); vu(); if (ecoute()) { radio.burst(260); next(); } else preparer(true); });
}
/** Raccourcis du monde (ordinateur) : ↑ ↓ le soleil, ← → le niveau. */
export function demainKey(e) {
  if (!vis() || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
  const t = e.target; if (t.closest?.('.scene,.dial,button,a,input,select')) return false;
  const m = { ArrowUp: ['s', -1], ArrowDown: ['s', 1], ArrowLeft: ['p', -1], ArrowRight: ['p', 1] }[e.key];
  if (!m) return false;
  if (m[0] === 's') setSun(D.target + m[1]); else setSlot(D.slot + m[1]);
  return true;
}
on('rates', () => { if (vis()) paintRadio(); });
export const demainState = D;
