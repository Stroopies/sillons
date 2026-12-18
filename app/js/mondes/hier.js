// Monde Hier : on tourne un disque pour remonter le temps, de 1950 à aujourd'hui (maquette hier-v2.html, v3.6).
// Sept époques : chacune son disque, son fond, sa typo. Tout garde sa place ; à chaque décennie le disque continue
// de tourner pendant que sa matière se fond dans la suivante (0,45 s), et la languette de l'année marque un cran.
// Pendant un geste rapide, seules les couleurs suivent ; la matière se fond quand le geste ralentit ou s'arrête.
// Données réelles : archives.js (Wikidata + Deezer, logique de l'ancienne app).
import { $, $$, esc, ic, motion, idle } from '../util.js?v=2026.12.18-61';
import { prendreArg, lienStation, partagerStation, ICONE_PARTAGE } from '../partage.js?v=2026.12.18-61';
import { on as surEvt } from '../events.js?v=2026.12.18-61';
import { store } from '../store.js?v=2026.12.18-61';
import { on } from '../events.js?v=2026.12.18-61';
import { P, current, setQueue, extend, source } from '../player.js?v=2026.12.18-61';
import { header } from '../ui/header.js?v=2026.12.18-61';
import { vibreAnnee } from '../ui/details.js?v=2026.12.18-61';
import { toast } from '../ui/toast.js?v=2026.12.18-61';
import { openLayer, closeLayer } from '../ui/couches.js?v=2026.12.18-61';
import { ERAS, eraOf, supHTML, BG, topo, drawViz } from './hier-decor.js?v=2026.12.18-61';
import { COUNTRIES, NAME, NAME_FR, RICH, Y_MIN, Y_MAX, windows, cachedTitles, fetchTitles } from '../archives.js?v=2026.12.18-61';
import * as base from '../base.js?v=2026.12.18-61';
import { want as wantAnalyse, level as audioLevel } from '../sonde-son.js?v=2026.12.18-61';
import { niveauTempo } from '../tempo.js?v=2026.12.18-61';
import { t as _t, tn } from '../i18n.js?v=2026.12.18-61';

/** Le monde Hier est-il affiché ? (#v-monde est partagé entre les mondes) */
const hvis = () => !!H.view?.isConnected && !H.view.hidden && H.view.classList.contains('hier');
const DPY = 12; // degrés par année
const MID = [1956, 1966, 1978, 1984, 1994, 2004, 2018];
const nf = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// ---------------- état (gardé entre deux visites) ----------------
const H = (() => {
  const s = store.get('app.hier', null), old = store.get('arch', null); // l'ancienne app mémorisait {c, from, to}
  const num = x => { const n = Math.round(+x); return Number.isFinite(n) && n >= 1000 ? n : null; };
  const c = NAME[s?.c] ? s.c : old?.c && NAME[old.c] ? old.c : 'Q142';
  const of = num(old?.from), ot = num(old?.to);
  const y = num(s?.y) ?? (of && ot ? Math.round((of + ot) / 2) : of ?? 1978);
  return { c, cAuto: !NAME[s?.c] && !(old?.c && NAME[old.c]), year: Math.max(Y_MIN, Math.min(Y_MAX, y)), recent: store.get('app.hier.recent', []), view: null, busy: false, ac: null, meta: null };
})();
H.rot = (H.year - Y_MIN) * DPY; H.era = eraOf(H.year); H.shown = H.era;
const save = () => store.set('app.hier', { c: H.c, y: H.year });

/** Le cadran : tes derniers pays, puis les pays les plus fournis. */
function dialList() {
  const L = [...new Set([...H.recent, H.c, ...RICH])].filter(q => NAME[q]);
  return L.slice(0, 16);
}
let DIAL = dialList();

// ---------------- polices des époques : chargées seulement en entrant dans Hier ----------------
let fontsLoaded = false;
function loadFonts() {
  if (fontsLoaded) return; fontsLoaded = true;
  const l = document.createElement('link'); l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Anton&family=Nunito:wght@800;900&family=Oswald:wght@600&family=Permanent+Marker&family=Rubik+Mono+One&family=Syne:wght@700;800&family=Tilt+Neon&family=VT323&family=Yellowtail&display=swap';
  document.head.appendChild(l);
}

// ---------------- rendu ----------------
export function renderHier(view) {
  try { drawHier(view); }
  catch (e) {
    // jamais d'écran vide : on dit ce qui se passe et on propose de recharger
    console.error('Hier', e);
    view.className = 'view hier w-hier'; view.dataset.c = 2; view.dataset.e = 2;
    view.innerHTML = `${header({ titre: _t("Hier"), monde: 'hier' })}<div class="h-err"><h1>${_t("Hier n’a pas pu s’afficher")}</h1><p>${esc(e.message || e)}</p><button type="button" onclick="localStorage.removeItem('sillons.app.hier');location.reload()">${_t("Réinitialiser Hier et recharger")}</button></div>`;
  }
}
function drawHier(view) {
  loadFonts();
  H.view = view; DIAL = dialList(); S.fk = S.k = S.pk = '';
  view.className = 'view hier w-hier';
  view.dataset.c = H.era; view.dataset.e = H.shown;
  view.innerHTML = `<div class="h-lay">${sideAnnHTML()}<div class="hs-w"><div class="hs" id="hs">
    <div class="h-bgs" aria-hidden="true">${BG.map((h, i) => `<div class="h-bg b${i}${i === H.shown ? ' on' : ''}">${i === 2 ? '' : '<div class="tex"></div>'}${h}${i === 5 ? BULLES : ''}${i === 2 || i === 0 ? '' : i === 6 ? `<div class="band"><svg class="dec" viewBox="0 0 390 844">${topo()}</svg></div>` : '<div class="band"></div><div class="band2"></div>'}</div>`).join('')}</div>
    ${header({ titre: _t("Hier"), monde: 'hier' })}
    <div class="h-ttop"><div class="h-eyb">${_t("Remonter le temps")}</div><div class="h-hdw" id="hHdw"><h1 class="h-hd" id="hHd"></h1></div></div>
    <div class="h-stage" id="hStage">
      <div class="h-bezel"></div>
      <div class="h-disc" id="hSups">${ERAS.map((_, i) => supHTML(i)).join('')}</div>
      <div class="h-ring" id="hRing"><div class="tk"></div></div>
      <div class="h-idx" id="hIdx" aria-hidden="true"></div>
      <div class="h-hit" id="hHit" role="slider" tabindex="0" aria-label="${_t("Année : tourne le disque (flèches, Page précédente / suivante)")}" aria-valuemin="${Y_MIN}" aria-valuemax="${Y_MAX}"></div>
    </div>
    <div class="h-cap" id="hCap"></div>
    <div class="h-yr"><button type="button" id="hPrev" aria-label="${_t("Année précédente")}">‹</button>
      <div class="h-fr"><input type="range" id="hRange" min="${Y_MIN}" max="${Y_MAX}" value="${H.year}" aria-label="${_t("Année (frise des époques)")}"><div class="h-dl" aria-hidden="true">${[1960, 1970, 1980, 1990, 2000, 2010, 2020].filter(y => y <= Y_MAX).map(y => `<span style="left:${((y - Y_MIN) / (Y_MAX - Y_MIN) * 100).toFixed(2)}%">'${String(y).slice(2)}</span>`).join('')}</div></div>
      <button type="button" id="hNext" aria-label="${_t("Année suivante")}">›</button></div>
    <div class="h-dial">
      <button type="button" id="hCPrev" aria-label="${_t("Pays précédent")}">‹</button>
      <div class="h-glass" id="hGlass"><div class="h-needle"></div><div class="fade"></div><div class="h-strip" id="hStrip" role="group" aria-label="${_t("Pays")}"></div></div>
      <button type="button" id="hCNext" aria-label="${_t("Pays suivant")}">›</button>
      <button type="button" class="h-find" id="hFind" aria-label="${_t("Chercher un pays (annuaire des stations)")}" title="${_t("Chercher un pays")}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button>
    </div>
    <button type="button" class="h-share" id="hShare" aria-label="${_t("Partager cette station")}" title="${_t("Partager cette station")}">${ICONE_PARTAGE}</button>
    <button type="button" class="h-go" id="hGo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg><span id="hGoTx"></span></button>
    <div class="h-meta" id="hMeta" aria-live="polite"></div>
  </div></div>${sideAsideHTML()}</div>`;
  for (let y = Y_MIN; y <= Y_MAX; y += 5) { const s = document.createElement('span'); s.dataset.y = y; s.textContent = y % 10 ? '·' : y; s.style.transform = `rotate(${-(y - Y_MIN) * DPY}deg) translateY(-136px)`; $('#hRing', view).appendChild(s); }
  $$('.h-sup', view)[H.shown].classList.add('on');
  buildStrip(); bind(view); bindSide(view); fit(); render(); loop();
  appliquerLien();
  base.hierIndex().then(ix => {
    // premier passage : le pays de l'utilisateur (région de la langue du navigateur) plutôt qu'un pays imposé
    if (H.cAuto && ix?.pays) { H.cAuto = false; const reg = (navigator.languages || [navigator.language]).map(l => (l || '').split('-')[1]).find(Boolean)?.toLowerCase(); const q = reg && ix.pays[reg]?.wikidata; if (q && NAME[q] && q !== H.c && hvis()) { setCountry(q); return; } }
    if (hvis()) { renderMeta(); side(true); }
  });
  setTimeout(prefetch, 1200);
}

/** Lien partagé (#/hier/Q142-1978) : on règle le pays et l'année, sans lancer la lecture. */
function appliquerLien() {
  const m = /^(Q\d+)-(\d{4})$/.exec(prendreArg('hier')); if (!m || !NAME[m[1]]) return;
  H.cAuto = false; setCountry(m[1], { pushRecent: true }); setYear(+m[2]);
  toast(`${_t("Station partagée : {0}, {1}. Touche « Écouter » pour la lancer.", [NAME[m[1]], m[2]])}`);
}
surEvt('lien-station', k => { if (k === 'hier' && H.view?.isConnected) appliquerLien(); });
function partagerHier() {
  const nom = NAME[H.c], txt = `${_t("Écoute la radio de {0} en {1} sur Sillons", [nom, H.year])}`;
  partagerStation({ titre: `${_t("{0}, {1} · Sillons", [nom, H.year])}`, texte: txt, url: lienStation('hier', `${H.c}-${H.year}`) });
}

function buildStrip() {
  const st = $('#hStrip'); if (!st) return;
  st.innerHTML = DIAL.map((q, i) => `<button type="button" data-i="${i}" class="${NAME[q].length > 14 ? 'lg xl' : NAME[q].length > 10 ? 'lg' : ''}">${esc(NAME[q])}</button>`).join('');
}

/**
 * Mise en page de la scène (unités de la maquette, 390 de large) :
 *  - portrait : la scène prend toute la largeur (k = largeur / 390), puis le disque (--d) grandit ou rétrécit
 *    pour remplir la hauteur visible (barre d'adresse comprise, via visualViewport), barre du bas réservée ;
 *    s'il reste de la place, les commandes s'espacent (--g) ;
 *  - paysage (téléphone couché) : disque à gauche, commandes à droite (scène de 760 de large) ;
 *  - ordinateur : même calcul que le portrait, au centre, sans barre du bas (la platine est à droite).
 */
function fit() {
  const v = H.view, hs = v && $('#hs', v); if (!v?.isConnected || !hs) return;
  const desk = matchMedia('(min-width:1100px)').matches;
  const vv = window.visualViewport, W = (desk && $('.hs-w', v)?.clientWidth) || v.clientWidth || innerWidth, VH = Math.round(vv ? vv.height : innerHeight);
  const safeB = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--safe-b-px')) || 0;
  const reserve = desk ? 8 : 74 + 14 + 14 + safeB;            // barre du bas (mini-lecteur) + marges
  const Hav = Math.max(220, VH - reserve);
  const land = !desk && W > VH * 1.15;
  let k, d, sy, g = 0, sw = 390, sx, cx = 195, sh, by;
  if (land) {
    sw = 760; k = Math.min(W / 760, Hav / 376, 1.3);
    const Hu = Hav / k; d = Math.max(.6, Math.min(1.1, (Hu - 72) / 300));
    sy = Math.max(58, (Hu - 300 * d) / 2 + 20); cx = 195; sx = 195 - 150 * d; by = sy + 300 * d; sh = Math.max(Hu, 380, by + 10);
  } else {
    k = Math.min(W / 390, desk ? (innerWidth >= 2400 ? 1.6 : innerWidth >= 1900 ? 1.4 : 1.15) : 1.4);
    let Hu = Hav / k;
    const T0 = desk ? 88 : 130;                                 // ordinateur : pas d'en-tête de page, le titre remonte
    const need = d0 => T0 + 300 * d0 + 262;                     // haut (en-tête, titre) + disque + commandes
    d = Math.max(.6, Math.min(1.2, (Hu - 392) / 300));
    if (need(d) > Hu) { k = Math.max(.6, Hav / need(d)); Hu = Hav / k; }   // écran très bas : on réduit tout
    const e = Math.max(0, Hu - need(d));
    g = Math.min(18, e / 5); const top = Math.min(36, (e - 3 * g) * .45);
    sy = T0 + top; sx = 195 - 150 * d; by = sy + 300 * d; sh = Math.max(Hu, by + 262 + 3 * g);
  }
  hs.classList.toggle('land', land); hs.classList.toggle('shrunk', !land && d < .97);
  const set = (n, val) => hs.style.setProperty(n, val);
  set('--k', k.toFixed(4)); set('--d', d.toFixed(4)); set('--sx', sx.toFixed(1) + 'px'); set('--sy', sy.toFixed(1) + 'px');
  set('--by', by.toFixed(1) + 'px'); set('--g', g.toFixed(1) + 'px'); set('--sw', sw + 'px'); set('--sh', sh.toFixed(1) + 'px'); set('--cx', cx + 'px');
  v.style.setProperty('--k', k.toFixed(4)); v.style.setProperty('--sh', sh.toFixed(1) + 'px');
  // ordinateur : le décor couvre toute la vue (unités de la scène, divisées par --d), centré sur le disque
  const bg = $('.h-bgs', hs), bs = bg.style;
  if (desk && !land) {
    const vr = v.getBoundingClientRect(), hr = hs.getBoundingClientRect();
    const x0 = (vr.left - hr.left) / k - 4, y0 = (vr.top - hr.top) / k - 4, w = vr.width / k + 8, h = vr.height / k + 8;
    const Cx = cx, Cy = sy + 150 * d, bx = (Cx - x0) / d, by2 = (Cy - y0) / d;
    bs.setProperty('--bcx', bx.toFixed(1) + 'px'); bs.setProperty('--bcy', by2.toFixed(1) + 'px');
    bs.left = (x0 / d).toFixed(1) + 'px'; bs.top = (y0 / d).toFixed(1) + 'px'; bs.width = (w / d).toFixed(1) + 'px'; bs.height = (h / d).toFixed(1) + 'px';
    // (.h-bgs a zoom: var(--d) en CSS : la position est elle aussi zoomée, d'où x0 / d)
    // disque-onde : le canevas suit la taille réelle affichée (k × d × écran), sinon il est étiré
    const cv = $('#hSups .s6 .viz', v), px = Math.min(1024, Math.round(252 * k * d * (devicePixelRatio || 1) / 2) * 2);
    if (cv && px > cv.width) { cv.width = cv.height = px; drawViz(cv, 3, false); }
  } else if (bs.width) { ['--bcx', '--bcy', 'left', 'top', 'width', 'height'].forEach(n => bs.removeProperty(n)); }
  caleSol();
}
/** Sol du décor : jamais sous le texte ni sous les boutons. Mesuré à l'écran (le décor et les commandes n'ont pas la même échelle). */
function caleSol() {
  const m = $('#hMeta'), bg = $('.h-bgs'), dec = bg && $('.h-bg svg.dec', bg); if (!m || !dec) return;
  // tout ce qui est dessiné au pied du décor (sol, trames, vagues : y ≥ 690 dans le cadre 390 × 844) suit le même calage
  if (!bg.dataset.sol) { bg.dataset.sol = 1; for (const sv of bg.querySelectorAll('svg.dec')) for (const el of sv.children) {
    if (el.classList.contains('sol') || el.tagName === 'defs') continue; try { const b = el.getBBox(); if (b.height && b.y >= 690) el.classList.add('sol'); } catch { } } }
  const r = dec.getBoundingClientRect(), u = r.height / 844; if (!u) return;
  const bas = Math.max(m.getBoundingClientRect().bottom, ...[...document.querySelectorAll('#hGo, #hShare')].map(e => e.getBoundingClientRect().bottom));
  const fl = Math.max(0, (bas - r.top) / u + 10 - 714);
  bg.style.setProperty('--fl', fl.toFixed(1) + 'px');
}
addEventListener('resize', fit);
window.visualViewport?.addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 250));

/** Années 2000 (Frutiger Aero) : bulles translucides qui prolongent le motif sur tout le décor ordinateur.
 *  Positions en % de la boîte du décor ; « m » = aussi sur téléphone (bords du cadre, loin du disque).
 *  Dessinées en CSS (dégradés) à la taille réelle : le décor ordinateur est en zoom, pas en scale. */
const BULLES = '<div class="h-bul">' + [
  [6, 14, 46, 0], [15, 34, 22, 0], [3, 52, 70, 0], [11, 76, 34, 1], [21, 90, 52, 0], [27, 8, 18, 0], [33, 62, 26, 0],
  [44, 93, 20, 0], [58, 4, 30, 0], [64, 88, 40, 0], [72, 22, 24, 0], [79, 56, 58, 0], [88, 9, 36, 0], [92, 38, 20, 1],
  [95, 70, 44, 0], [85, 93, 24, 0], [52, 74, 16, 0], [7, 64, 14, 1], [90, 60, 12, 1],
].map(([x, y, r, m], i) => `<i${m ? ' class="m"' : ''} style="left:${x}%;top:${y}%;--r:${r}px;--t:${(17 + (i * 7) % 13)}s;--o:${-(i * 3.1 % 11).toFixed(1)}s"></i>`).join('') + '</div>';

/** Rotation du disque et de la lunette : posée directement sur leurs calques (une variable héritée sur la scène
 *  forçait le recalcul de style de tous les disques et de leurs dessins à chaque cran). */
let rotEls = null;
function setRot(deg) {
  if (!rotEls?.[0]?.isConnected) rotEls = [$('#hRing'), ...$$('#hSups .vin')].filter(Boolean);
  const t = `rotate(${deg}deg)`; for (const e of rotEls) e.style.transform = t;
}
function render() {
  const v = H.view; if (!hvis()) return;
  const e = ERAS[H.shown], name = NAME[H.c] || '';
  setRot(H.rot);
  $('#hIdx').textContent = H.year;
  for (const s of $$('#hRing span')) { const dd = Math.abs(+s.dataset.y - H.year) * DPY, o = String(dd < 26 || dd > 150 ? 0 : dd > 105 ? .45 : 1); if (s.style.opacity !== o) s.style.opacity = o; }
  // seul le disque affiché porte l'année et le pays (les autres sont invisibles ; ils sont mis à jour en devenant visibles)
  const sup = $$('#hSups .h-sup')[H.shown];
  if (sup) { for (const x of $$('.yr', sup)) if (x.textContent !== String(H.year)) x.textContent = H.year; for (const x of $$('.cty', sup)) if (x.textContent !== name) x.textContent = name; }
  $('#hCap').innerHTML = e.cap;

  const hd = $('#hHd'); hd.innerHTML = `<span><em>${esc(name)}</em>, ${H.year}</span>`;
  const L = name.length; hd.style.setProperty('--kk', L > 12 ? .62 : L > 9 ? .74 : L > 7 ? .84 : L > 5 ? .94 : 1);
  const gt = $('#hGoTx'); gt.textContent = H.busy ? `${_t("On cherche {0}, {1}…", [name, H.year])}` : `${_t("Écouter {0}, {1}", [name, H.year])}`;
  // nom de pays long (Vereinigte Staaten…) : le bouton garde le pays et l'année, sans le verbe (le ▶ le dit déjà)
  if (!H.busy && gt.scrollWidth > gt.clientWidth + 1) gt.textContent = `${name}, ${H.year}`;
  $('#hGo').classList.toggle('busy', !!H.busy); $('#hGo').setAttribute('aria-busy', !!H.busy);
  $('#hRange').value = H.year;
  const hit = $('#hHit'); hit.setAttribute('aria-valuenow', H.year); hit.setAttribute('aria-valuetext', `${H.year}, ${ERAS[H.era].short}`);
  const ci = DIAL.indexOf(H.c);
  if (!H.sdrag) { const st = $('#hStrip'); st.style.transition = ''; st.style.transform = `translateX(${-(Math.max(0, ci) * 112 + 56)}px)`; H.spos = Math.max(0, ci) * 112 + 56; }
  $$('#hStrip button').forEach((b, i) => b.setAttribute('aria-pressed', i === ci));
  renderMeta(); side(); caleSol();
  const tc = $('meta[name="theme-color"]'); if (tc && !v.hidden && (H.tcE !== H.era || tc.content !== H.tcC)) { H.tcE = H.era; tc.content = getComputedStyle(v).getPropertyValue('--base').trim() || tc.content; H.tcC = tc.content; }
}
/** Ligne sous le bouton : titres prêts, recherche en cours, ou état vide honnête. */
function renderMeta() {
  const m = $('#hMeta'); if (!m) return;
  const name = NAME[H.c];
  if (H.meta && H.meta.c === H.c && H.meta.y === H.year) { m.innerHTML = H.meta.html; return; }
  const [f, t] = windows(H.year)[0], hit = cachedTitles(H.c, f, t), dm = decOf(H.year), nb = base.caseConnue(H.c, dm);
  if (nb >= 12) { m.textContent = `${_t("{0} titres prêts · {1}, années {2}", [nb, name, dm >= 2000 ? dm : String(dm).slice(2)])}`; return; }
  m.textContent = hit ? `${_t("{0} titres prêts · {1}, {2}–{3}", [hit.length, name, f, t])}` : `${_t("Les titres connus de {0}, de {1} à {2}", [name, f, t])}`;
}
const setMeta = html => { H.meta = { c: H.c, y: H.year, html }; renderMeta(); caleSol(); };

// ---------------- changer d'époque ----------------
let lastDecade = Math.floor(H.year / 10), pendingCommit = false;
/** Fondu enchaîné sur place : décor, disque et titre ensemble (0,45 s ; 0,3 s en mouvement réduit). */
function commit() {
  const v = H.view, n = H.era; pendingCommit = false;
  if (!hvis() || n === H.shown) { render(); return; }
  const rm = motion.reduced, d = rm ? 300 : 380;
  $$('#hHdw .ghost').forEach(g => g.remove());
  const old = $('#hHd'), cs = getComputedStyle(old), gh = old.cloneNode(true); gh.removeAttribute('id'); gh.classList.add('ghost'); gh.setAttribute('aria-hidden', 'true');
  ['fontFamily', 'fontStyle', 'fontWeight', 'fontSize', 'textTransform', 'letterSpacing', 'textShadow'].forEach(p => gh.style[p] = cs[p]);
  $('#hHdw').appendChild(gh);
  gh.animate([{ opacity: 1 }, { opacity: 0 }], { duration: d, fill: 'forwards' }).onfinish = () => gh.remove();
  // l'époque qui s'efface reste dessinée le temps du fondu (.out), les autres ne sont ni stylées ni peintes (content-visibility)
  const sortants = [$$('.h-bg', v)[H.shown], $$('.h-sup', v)[H.shown]].filter(Boolean);
  sortants.forEach(x => x.classList.add('out')); clearTimeout(H.outT);
  H.outT = setTimeout(() => $$('.h-bg.out,.h-sup.out', v).forEach(x => x.classList.remove('out')), d + 120);
  $$('.h-bg', v).forEach((b, i) => b.classList.toggle('on', i === n));
  $$('.h-sup', v).forEach((s, i) => s.classList.toggle('on', i === n));
  v.dataset.e = n; H.shown = n;
  render();
  $('#hHd').animate([{ opacity: 0 }, { opacity: 1 }], { duration: d });
  if (n === 6) wantAnalyse(current()?.preview);
}
function cran() { if (!motion.reduced) $('#hIdx')?.animate([{ transform: 'translateX(-50%) scale(1)' }, { transform: 'translateX(-50%) scale(1.14)', offset: .35 }, { transform: 'translateX(-50%) scale(1)' }], { duration: 240, easing: 'ease-out' }); }
/** fast = geste rapide en cours : couleurs seules, la matière suivra à l'arrêt. */
function setYear(y, { fast = false } = {}) {
  y = Math.max(Y_MIN, Math.min(Y_MAX, Math.round(y)));
  if (y === H.year && !pendingCommit) return;
  H.year = y; H.rot = (y - Y_MIN) * DPY;
  const dec = Math.floor(y / 10), nouvelle = dec !== lastDecade; if (nouvelle) { lastDecade = dec; cran(); }
  vibreAnnee(nouvelle);   // un petit cran sous le doigt (Android)
  const n = eraOf(y);
  if (n !== H.era) { H.era = n; H.view.dataset.c = n; }
  if (H.era !== H.shown) { if (fast) { pendingCommit = true; render(); } else commit(); } else render();
  save(); schedulePrefetch();
}
function setCountry(q, { pushRecent = false } = {}) {
  if (!NAME[q]) return;
  H.c = q;
  if (!DIAL.includes(q)) { DIAL.splice(Math.max(0, DIAL.indexOf(H.c)) + 1, 0, q); buildStrip(); }
  if (pushRecent) { H.recent = [q, ...H.recent.filter(x => x !== q)].slice(0, 5); store.set('app.hier.recent', H.recent); }
  save(); render(); schedulePrefetch();
}
const stepCountry = d => { const i = (DIAL.indexOf(H.c) + d + DIAL.length) % DIAL.length; setCountry(DIAL[i]); };

// ---------------- gestes ----------------
let dragged = false; // glissement du cadran des pays (un clic de clavier reste un clic)
function bind(v) {
  const stage = $('#hStage', v), hit = $('#hHit', v);
  let piv = null;
  const pivot = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const ang = e => { const [x, y] = piv || pivot(); return Math.atan2(e.clientY - y, e.clientX - x) * 180 / Math.PI; };
  const wrap = d => d > 180 ? d - 360 : d < -180 ? d + 360 : d;
  let last = null, vel = 0, lt = 0;
  hit.addEventListener('pointerdown', e => { hit.setPointerCapture(e.pointerId); piv = pivot(); last = ang(e); lt = performance.now(); vel = 0; });
  hit.addEventListener('pointermove', e => {
    if (last === null) return;
    const a = ang(e), d = wrap(a - last), now = performance.now(); last = a;
    // vitesse en années par seconde, lissée : au-delà de ~25 ans/s, c'est un geste rapide
    vel = vel * .6 + Math.abs(d / DPY) / Math.max(8, now - lt) * 1000 * .4; lt = now;
    const r2 = Math.max(0, Math.min((Y_MAX - Y_MIN) * DPY, H.rot + d));
    setYear(Y_MIN + r2 / DPY, { fast: vel > 25 }); H.rot = r2; setRot(H.rot);
    if (pendingCommit && vel < 12) commit();
  });
  const end = () => { piv = null; if (last === null) return; last = null; H.rot = (H.year - Y_MIN) * DPY; if (pendingCommit) commit(); else render(); };
  hit.addEventListener('pointerup', end); hit.addEventListener('pointercancel', end);
  hit.addEventListener('wheel', e => { e.preventDefault(); setYear(H.year + (e.deltaY > 0 ? -1 : 1)); }, { passive: false });
  hit.addEventListener('keydown', e => {
    const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    if (k) { e.preventDefault(); e.stopPropagation(); setYear(H.year + k); }
    if (e.key === 'Home') { e.preventDefault(); setYear(Y_MIN); } if (e.key === 'End') { e.preventDefault(); setYear(Y_MAX); }
    if (e.key === 'Enter') ecouter();
  });
  // la frise : en glissant vite, couleurs seules ; au lâcher, la matière suit
  const range = $('#hRange', v); let rt = 0, ry = H.year;
  range.addEventListener('input', () => { const now = performance.now(), sp = Math.abs(+range.value - ry) / Math.max(8, now - rt) * 1000; rt = now; ry = +range.value; setYear(+range.value, { fast: sp > 25 }); });
  range.addEventListener('change', () => { if (pendingCommit) commit(); });
  range.addEventListener('keydown', e => e.stopPropagation()); // les flèches règlent l'année, pas les raccourcis globaux
  $('#hPrev', v).onclick = () => setYear(H.year - 1); $('#hNext', v).onclick = () => setYear(H.year + 1);
  $('#hCPrev', v).onclick = () => stepCountry(-1); $('#hCNext', v).onclick = () => stepCountry(1);
  $('#hStrip', v).addEventListener('click', e => { const b = e.target.closest('button[data-i]'); if (b && e.detail === 0) setCountry(DIAL[+b.dataset.i], { pushRecent: true }); });
  // le cadran des pays glisse sous le doigt (ou la souris) : il suit en continu, garde de l'élan, puis se cale
  // en douceur sur le pays le plus proche ; un simple toucher choisit le pays touché
  const g = $('#hGlass', v), strip = $('#hStrip', v);
  let sd = null, inertie = 0;
  let kG = 0; const kOf = () => kG || (kG = +getComputedStyle($('#hs')).getPropertyValue('--k') || 1);
  const posMax = () => (DIAL.length - 1) * 112 + 56;
  const place = pos => { strip.style.transition = 'none'; strip.style.transform = `translateX(${-pos}px)`; H.spos = pos;
    const n = Math.max(0, Math.min(DIAL.length - 1, Math.round((pos - 56) / 112))); $$('#hStrip button').forEach((b, i) => b.setAttribute('aria-pressed', i === n)); };
  const caler = () => { H.sdrag = false; const n = Math.max(0, Math.min(DIAL.length - 1, Math.round((H.spos - 56) / 112))); if (DIAL[n] === H.c) render(); else setCountry(DIAL[n], { pushRecent: true }); };
  g.addEventListener('pointerdown', e => {
    if (e.button) return; cancelAnimationFrame(inertie);
    const p0 = H.spos ?? Math.max(0, DIAL.indexOf(H.c)) * 112 + 56;
    kG = 0; sd = { x0: e.clientX, p0, lx: e.clientX, lt: performance.now(), v: 0, moved: false }; dragged = false;
    g.setPointerCapture(e.pointerId);
  });
  g.addEventListener('pointermove', e => {
    if (!sd) return;
    const dx = e.clientX - sd.x0; if (!sd.moved && Math.abs(dx) < 6) return;
    sd.moved = dragged = true; H.sdrag = true;
    const k = kOf(), now = performance.now(), lo = 56, hi = posMax();
    let pos = sd.p0 - dx / k; if (pos < lo) pos = lo - (lo - pos) * .35; if (pos > hi) pos = hi + (pos - hi) * .35;   // butée élastique
    const dt = Math.max(1, now - sd.lt); sd.v = sd.v * .5 + (-(e.clientX - sd.lx) / k / dt) * .5; sd.lx = e.clientX; sd.lt = now;
    place(pos);
  });
  const fin = e => {
    if (!sd) return; const s0 = sd; sd = null;
    if (!s0.moved) { const b = document.elementsFromPoint(e.clientX, e.clientY).find(x => x.matches?.('#hStrip button[data-i]')); if (b) setCountry(DIAL[+b.dataset.i], { pushRecent: true }); return; }
    if (motion.reduced || Math.abs(s0.v) < .05) return caler();
    let v = Math.max(-3, Math.min(3, s0.v)), t0 = performance.now();
    const pas = t => { const dt = Math.min(40, t - t0); t0 = t; v *= Math.pow(.94, dt / 16); let pos = H.spos + v * dt;
      if (pos < 56 || pos > posMax()) { pos = Math.max(56, Math.min(posMax(), pos)); v = 0; }
      place(pos); if (Math.abs(v) > .04) inertie = requestAnimationFrame(pas); else caler(); };
    inertie = requestAnimationFrame(pas);
  };
  g.addEventListener('pointerup', fin); g.addEventListener('pointercancel', fin);
  g.addEventListener('wheel', e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 4) { e.preventDefault(); stepCountry(e.deltaX > 0 ? 1 : -1); } }, { passive: false });
  $('#hGo', v).onclick = () => ecouter(); $('#hShare', v).onclick = partagerHier;
  // grand écran : l'annuaire est déjà ouvert à côté de la radio, la loupe y place le curseur
  // ordinateur : les panneaux (frise, annuaire) se replient ; la loupe les rouvre, champ de recherche prêt
  const plier = ferme => { v.classList.toggle('cote-ferme', ferme); store.set('app.hier.cote', ferme ? 'ferme' : 'ouvert'); requestAnimationFrame(() => { dispatchEvent(new Event('resize')); side(true); }); };
  v.classList.toggle('cote-ferme', store.get('app.hier.cote', 'ouvert') === 'ferme');
  v.addEventListener('click', e => { if (e.target.closest('[data-pli]')) { plier(true); $('#hFind', v)?.focus(); } });
  $('#hFind', v).onclick = e => {
    if (MQ_F.matches && v.classList.contains('cote-ferme')) { plier(false); setTimeout(() => { const q = $('#hAQ', v); q?.focus(); q?.select(); }, 60); return; }
    const q = $('#hAQ', v); if (q && q.offsetParent) { q.focus(); q.select(); } else openDir(e.currentTarget); };
  $('#hMeta', v).addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    if (b.dataset.act === 'widen') ecouter({ from: +b.dataset.w });
    else if (b.dataset.act === 'mid') setYear(+b.dataset.y);
  });
}

// ---------------- annuaire des stations : un carnet d'époque qui sort de derrière le cadran ----------------
// Le champ de saisie est la vitre du cadran (on « règle » en tapant) ; les stations sont rangées par bande
// (continent), avec leur indicatif (code pays) et les titres déjà prêts pour la décennie affichée.
// Clavier : ↑ ↓ (Début / Fin, Page) parcourent, Entrée règle, Échap ferme (couches.js).
const ISO = { Q142: 'FR', Q31: 'BE', Q39: 'CH', Q16: 'CA', Q30: 'US', Q145: 'GB', Q27: 'IE', Q183: 'DE', Q40: 'AT', Q55: 'NL', Q38: 'IT', Q29: 'ES', Q45: 'PT', Q41: 'GR', Q34: 'SE', Q20: 'NO', Q35: 'DK', Q33: 'FI', Q189: 'IS', Q36: 'PL', Q213: 'CZ', Q218: 'RO', Q212: 'UA', Q159: 'RU', Q43: 'TR', Q801: 'IL', Q822: 'LB', Q262: 'DZ', Q1028: 'MA', Q948: 'TN', Q79: 'EG', Q1041: 'SN', Q1008: 'CI', Q1009: 'CM', Q974: 'CD', Q1033: 'NG', Q117: 'GH', Q258: 'ZA', Q766: 'JM', Q241: 'CU', Q1183: 'PR', Q96: 'MX', Q739: 'CO', Q717: 'VE', Q419: 'PE', Q298: 'CL', Q414: 'AR', Q155: 'BR', Q668: 'IN', Q148: 'CN', Q17: 'JP', Q884: 'KR', Q408: 'AU', Q664: 'NZ' };
const BANDES = [
  ['eu', _t("Europe"), _t("Europe"), 'Q142 Q31 Q39 Q145 Q27 Q183 Q40 Q55 Q38 Q29 Q45 Q41 Q34 Q20 Q35 Q33 Q189 Q36 Q213 Q218 Q212 Q159 Q43'],
  ['af', _t("Afrique"), _t("Afrique & Moyen-Orient"), 'Q801 Q822 Q262 Q1028 Q948 Q79 Q1041 Q1008 Q1009 Q974 Q1033 Q117 Q258'],
  ['am', _t("Amériques"), _t("Amériques"), 'Q16 Q30 Q766 Q241 Q1183 Q96 Q739 Q717 Q419 Q298 Q414 Q155'],
  ['as', _t("Asie"), _t("Asie & Océanie"), 'Q668 Q148 Q17 Q884 Q408 Q664'],
].map(([id, court, nom, L]) => ({ id, court, nom, L: L.split(' ') }));
for (const [q] of COUNTRIES) if (!BANDES.some(b => b.L.includes(q))) BANDES[0].L.push(q); // un pays ajouté plus tard ne disparaît pas
let dir = null, dirOpts = [], dirAct = -1;
const decTx = d => _t("années {0}", [d >= 2000 ? d : String(d).slice(2)]);
function nbTitres(q) {
  const dm = decOf(H.year), nb = base.caseConnue(q, dm); if (nb >= 12) return nb;
  const [f, t] = windows(H.year)[0], hit = cachedTitles(q, f, t); return hit?.length || nb || 0;
}
function placeDir() {
  if (!dir) return;
  const r = H.view?.isConnected && matchMedia('(min-width:1100px)').matches ? H.view.getBoundingClientRect() : null;
  dir.style.setProperty('--dx', r ? (r.left + r.width / 2).toFixed(0) + 'px' : '50%');
}
addEventListener('resize', placeDir);
function openDir(from) {
  if (!dir) {
    dir = document.createElement('section'); dir.className = 'h-dir hier-vars'; dir.id = 'hDir'; dir.hidden = true;
    dir.setAttribute('role', 'dialog'); dir.setAttribute('aria-modal', 'true'); dir.setAttribute('aria-labelledby', 'hDirH');
    dir.innerHTML = `<div class="bd" data-close aria-hidden="true"></div>
      <div class="card">
        <header><p class="eyb" id="hDirSub"></p><h2 id="hDirH">${_t("Annuaire des stations")}</h2>
          <button type="button" class="x" data-close aria-label="${_t("Fermer l’annuaire")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
        <label class="vitre"><span class="needle" aria-hidden="true"></span><svg class="lp" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>
          <input id="hQ" type="text" inputmode="search" enterkeyhint="go" spellcheck="false" autocomplete="off" placeholder="${_t("Régler sur… Maroc, JP")}" role="combobox" aria-expanded="true" aria-controls="hList" aria-autocomplete="list" aria-label="${_t("Chercher une station (pays ou code)")}" data-autofocus>
          <button type="button" class="clr" aria-label="${_t("Effacer la recherche")}" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></label>
        <nav class="bandes" aria-label="${_t("Bandes (continents)")}">${BANDES.map(b => `<button type="button" data-b="${b.id}" aria-pressed="false">${b.court}</button>`).join('')}</nav>
        <div class="liste" id="hList" role="listbox" aria-label="${_t("Stations")}"></div>
        <p class="aide" aria-hidden="true"><kbd>↑</kbd><kbd>↓</kbd> ${_t("parcourir ·")} <kbd>${_t("Entrée")}</kbd> ${_t("régler ·")} <kbd>${_t("Échap")}</kbd> ${_t("fermer")}</p>
        <p class="vh" id="hDirLive" aria-live="polite"></p>
      </div>`;
    document.body.appendChild(dir);
    const q = $('#hQ', dir), ls = $('#hList', dir);
    q.addEventListener('input', () => dirList());
    q.addEventListener('keydown', e => {
      const n = dirOpts.length, k = e.key;
      const mv = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[k];
      if (mv && n) { e.preventDefault(); dirActive(Math.max(0, Math.min(n - 1, (dirAct < 0 ? (mv > 0 ? -1 : n) : dirAct) + mv))); }
      else if ((k === 'Home' || k === 'End') && n && !q.value) { e.preventDefault(); dirActive(k === 'Home' ? 0 : n - 1); }
      else if (k === 'Enter') { e.preventDefault(); if (dirAct >= 0) dirPick(dirOpts[dirAct].dataset.q); } // preventDefault : sinon Entrée « clique » aussi la loupe qui reprend le focus, et l'annuaire se rouvre
      if (k !== 'Escape' && k !== 'Tab') e.stopPropagation();
    });
    $('.clr', dir).addEventListener('click', () => { q.value = ''; dirList(); q.focus(); });
    ls.addEventListener('click', e => { const o = e.target.closest('[data-q]'); if (o) dirPick(o.dataset.q); const s = e.target.closest('[data-s]'); if (s) { q.value = ''; dirList(); dirPick(s.dataset.s); } });
    ls.addEventListener('pointermove', e => { const o = e.target.closest('[role="option"]'); if (o && e.pointerType === 'mouse') dirActive(dirOpts.indexOf(o), false); });
    ls.addEventListener('scroll', () => dirBande(), { passive: true });
    dir.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) { closeLayer(dir); return; }
      const b = e.target.closest('[data-b]'); if (!b || b.disabled) return;
      const g = $(`#hG-${b.dataset.b}`, dir); if (!g) return;
      ls.scrollTo({ top: g.offsetTop, behavior: motion.reduced ? 'auto' : 'smooth' });
      const first = $('[role="option"]', g); if (first) dirActive(dirOpts.indexOf(first), false);
    });
  }
  dir.dataset.c = H.era; dir.dataset.e = H.shown;
  $('#hDirSub', dir).textContent = `${_t("{0} · titres prêts, {1}", [H.year, decTx(decOf(H.year))])}`;
  $('#hQ', dir).value = ''; placeDir(); dirList();
  $('#hList', dir).scrollTop = 0;
  openLayer(dir, from); dirBande(); // la carte est visible : les positions des bandes sont justes
}
function dirPick(q) {
  if (!NAME[q]) return;
  closeLayer(dir); const changed = q !== H.c;
  setCountry(q, { pushRecent: true });
  if (changed) toast(`${_t("Station réglée : {0}", [NAME[q]])}`);
}
function dirActive(i, scroll = true) {
  dirAct = i; const q = $('#hQ', dir);
  dirOpts.forEach((o, j) => o.classList.toggle('act', j === i));
  const o = dirOpts[i];
  if (o) { q.setAttribute('aria-activedescendant', o.id); if (scroll) o.scrollIntoView({ block: 'nearest' }); }
  else q.removeAttribute('aria-activedescendant');
}
/** Onglet de bande allumé : celle dont l'en-tête est en haut de la liste. */
function dirBande() {
  const ls = $('#hList', dir), top = ls.scrollTop + 8; let cur = null;
  for (const g of $$('.grp[data-b]', ls)) if (g.offsetTop <= top) cur = g.dataset.b;
  if (!cur) cur = $('.grp[data-b]', ls)?.dataset.b;
  $$('.bandes button', dir).forEach(b => b.setAttribute('aria-pressed', b.dataset.b === cur));
}
function dirList() {
  const qv = $('#hQ', dir).value.trim(), q = nf(qv), ls = $('#hList', dir);
  $('.clr', dir).hidden = !qv;
  const rank = n => { if (!q) return 1; const x = nf(NAME[n]), c = ISO[n]?.toLowerCase(); return c === q ? 3 : x.startsWith(q) || x.split(/[\s'-]/).some(w => w.startsWith(q)) ? 2 : x.includes(q) ? 1 : 0; };
  const row = (n, pre) => {
    const nb = nbTitres(n), on = n === H.c;
    return `<div role="option" id="hO-${pre}${n}" data-q="${n}" aria-selected="${on}" class="${on ? 'on' : ''}"><span class="ind">${ISO[n] || '··'}</span><span class="nm">${esc(NAME[n])}</span><span class="pt" aria-hidden="true"></span>${on ? `<span class="ant">${_t("à l’antenne")}</span>` : nb ? `<span class="nb">${_t("<b>{0}</b> titres", [nb])}</span>` : `<span class="nb nb0" aria-label="${_t("titres à chercher en ligne")}">—</span>`}</div>`;
  };
  let html = '', tot = 0;
  const rec = H.recent.filter(n => NAME[n]).slice(0, 4);
  if (!q && rec.length) html += `<div class="grp rec" role="group" aria-labelledby="hG-recH"><p class="gh" id="hG-recH" role="presentation"><span>${_t("Dernières stations")}</span></p>${rec.map(n => row(n, 'r')).join('')}</div>`;
  // en recherche, la bande qui contient la meilleure station passe devant (Entrée règle la première)
  const best = b => Math.max(0, ...b.L.filter(n => NAME[n]).map(rank));
  for (const b of q ? [...BANDES].sort((x, y) => best(y) - best(x)) : BANDES) {
    const L = b.L.filter(n => NAME[n] && rank(n)).sort((x, y) => rank(y) - rank(x) || NAME[x].localeCompare(NAME[y], 'fr'));
    $(`.bandes [data-b="${b.id}"]`, dir).disabled = !L.length;
    if (!L.length) continue; tot += L.length;
    html += `<div class="grp" role="group" id="hG-${b.id}" data-b="${b.id}" aria-labelledby="hG-${b.id}H"><p class="gh" id="hG-${b.id}H" role="presentation"><span>${b.nom}</span><i>${L.length}</i></p>${L.map(n => row(n, '')).join('')}</div>`;
  }
  if (!tot) {
    const sug = RICH.filter(n => n !== H.c).slice(0, 3);
    html = `<div class="vide" role="presentation"><svg viewBox="0 0 120 40" aria-hidden="true"><path d="M0 20h14l3-9 4 18 3-14 3 10 3-6 3 3h8l2-12 3 22 3-16 2 8 3-4h10l3-6 3 9 2-4h40"/></svg>
      <p class="t">${_t("Aucune station sur «&nbsp;{0}&nbsp;»", [esc(qv)])}</p><p>${_t("Essaie le nom en français («&nbsp;Allemagne&nbsp;», «&nbsp;Japon&nbsp;») ou son code (DE, JP).")}</p>
      <div class="sug">${sug.map(n => `<button type="button" data-s="${n}"><span class="ind">${ISO[n]}</span>${esc(NAME[n])}</button>`).join('')}</div></div>`;
  }
  ls.innerHTML = html;
  dirOpts = $$('[role="option"]', ls);
  $('#hQ', dir).setAttribute('aria-expanded', !!dirOpts.length);
  // au repos : rien d'allumé (on lit) ; dès qu'on tape : la meilleure station s'allume, Entrée la règle
  dirActive(q && dirOpts.length ? 0 : -1, false);
  if (q) ls.scrollTop = 0;
  dirBande();
  $('#hDirLive', dir).textContent = q ? (tot ? `${tn(tot, '{n} station', '{n} stations')}` : _t("Aucune station")) : '';
}


// ---------------- grands écrans : l'annuaire ouvert à côté de la radio, la frise des décennies, le programme ----------------
// Ordinateur ≥ 1280 px : annuaire + frise à droite de la radio ; ≥ 1600 px : annuaire à gauche, frise + programme à droite.
// Rien de tout ça n'existe pour un téléphone (masqué en CSS, jamais rempli tant qu'invisible).
const DECS = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
const SUPS = [_t("45 tours"), _t("33 tours"), 'hi-fi', 'picture disc', 'CD', _t("CD gravé"), _t("MP3, streaming"), 'streaming'];
const vu = el => !!(el && el.offsetParent);
// panneaux d'ordinateur : visibles selon la largeur (sans lire la mise en page à chaque cran)
const MQ_F = matchMedia('(min-width:1280px)'), MQ_P = matchMedia('(min-width:1600px)');
function sideAnnHTML() {
  return `<section class="h-ann h-pan" aria-labelledby="hAH">
    <header class="h-ph"><p class="h-pe" id="hASub"></p><h2 id="hAH">${_t("Annuaire des stations")}</h2><button type="button" class="h-pli" data-pli aria-label="${_t("Replier les panneaux (la loupe les rouvre)")}" title="${_t("Replier les panneaux (la loupe les rouvre)")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></header>
    <label class="h-avit"><span class="vh">${_t("Chercher une station (pays ou code)")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>
      <input id="hAQ" type="search" enterkeyhint="go" spellcheck="false" autocomplete="off" placeholder="${_t("Régler sur… Maroc, JP")}"></label>
    <nav class="h-aband" aria-label="${_t("Bandes (continents)")}">${BANDES.map(b => `<button type="button" data-ab="${b.id}">${b.court}</button>`).join('')}</nav>
    <div class="h-alist" id="hAList"></div>
    <p class="vh" id="hALive" aria-live="polite"></p>
  </section>`;
}
function sideAsideHTML() {
  return `<aside class="h-aside" aria-label="${_t("Autour de la station")}">
    <section class="h-frise h-pan" aria-labelledby="hFH"><header class="h-ph"><p class="h-pe" id="hFSub"></p><h2 id="hFH">${_t("La frise des décennies")}</h2><button type="button" class="h-pli" data-pli aria-label="${_t("Replier les panneaux (la loupe les rouvre)")}" title="${_t("Replier les panneaux (la loupe les rouvre)")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></header>
      <div class="h-fl" id="hFList" role="group" aria-labelledby="hFH">${DECS.map(d => { const e = eraOf(Math.min(Y_MAX, d + 5));
        return `<button type="button" class="h-fd hier-vars" data-c="${e}" data-e="${e}" data-d="${d}"><b>${String(d).slice(2)}</b><small>${SUPS[DECS.indexOf(d)]}</small><span class="h-fb" aria-hidden="true"><i></i></span><em></em></button>`; }).join('')}</div></section>
    <section class="h-prog h-pan" aria-labelledby="hPH"><header class="h-ph"><p class="h-pe" id="hPSub"></p><h2 id="hPH">${_t("Au programme")}</h2></header>
      <ol class="h-pl" id="hPList"></ol></section>
  </aside>`;
}
const S = { k: '', pk: '', prog: null, pt: 0 };
/** Met à jour ce qui est visible à côté de la radio (peu coûteux : ne refait les listes que si pays ou décennie changent). */
function side(force = false) {
  const v = H.view; if (!v?.isConnected) return;
  const ann = $('.h-ann', v), fr = $('.h-frise', v), pr = $('.h-prog', v);
  const dm = decOf(H.year), k = H.c + '|' + dm, name = NAME[H.c] || '';
  const nbs = fr && MQ_F.matches ? DECS.map(d => base.caseConnue(H.c, d) || 0) : null, fk = nbs && H.c + '|' + dm + '|' + nbs.join();
  if (nbs && (force || fk !== S.fk)) {
    S.fk = fk;
    $('#hFSub', v).textContent = `${_t("Titres prêts · {0}", [name])}`;
    const mx = Math.max(1, ...nbs);
    $$('.h-fd', v).forEach((b, i) => {
      const d = DECS[i], on = d === dm, n = nbs[i];
      b.setAttribute('aria-pressed', on); b.disabled = d > Y_MAX;
      b.style.setProperty('--f', (n / mx).toFixed(3));
      b.querySelector('em').innerHTML = n ? `${n}<span> ${_t("titres")}</span>` : 'en ligne';
      b.setAttribute('aria-label', `${_t("Années {0} : {1}", [d >= 2000 ? d : String(d).slice(2), n ? n + (" " + _t("titres prêts") + "") : _t("titres à chercher en ligne")])}`);
    });
  }
  if (ann && MQ_F.matches) { $('#hASub', v).textContent = `${_t("{0} · titres prêts, {1}", [H.year, decTx(dm)])}`; if (force || k !== S.k) annList(); }
  if (ann && MQ_F.matches) S.k = k;
  if (pr && MQ_P.matches && (force || k !== S.pk)) { S.pk = k; clearTimeout(S.pt); S.pt = setTimeout(progLoad, 220); }
}
function annList() {
  const v = H.view, qv = $('#hAQ', v).value.trim(), q = nf(qv), ls = $('#hAList', v);
  const rank = n => { if (!q) return 1; const x = nf(NAME[n]), c = ISO[n]?.toLowerCase(); return c === q ? 3 : x.startsWith(q) || x.split(/[\s'-]/).some(w => w.startsWith(q)) ? 2 : x.includes(q) ? 1 : 0; };
  const row = n => { const nb = nbTitres(n), on = n === H.c;
    return `<button type="button" class="h-ast${on ? ' on' : ''}" data-aq="${n}" aria-pressed="${on}"><span class="h-aind">${ISO[n] || '··'}</span><span class="h-anm">${esc(NAME[n])}</span><span class="h-apt" aria-hidden="true"></span>${on ? `<span class="h-aant">${_t("à l’antenne")}</span>` : nb ? `<span class="h-anb">${_t("<b>{0}</b> titres", [nb])}</span>` : `<span class="h-anb" title="${_t("titres à chercher en ligne")}">—</span>`}</button>`; };
  let html = '', tot = 0;
  const rec = H.recent.filter(n => NAME[n]).slice(0, 4);
  if (!q && rec.length) html += `<div class="h-ag" role="group" aria-label="${_t("Dernières stations")}"><p class="h-agh" aria-hidden="true"><span>${_t("Dernières stations")}</span></p>${rec.map(row).join('')}</div>`;
  const best = b => Math.max(0, ...b.L.filter(n => NAME[n]).map(rank));
  for (const b of q ? [...BANDES].sort((x, y) => best(y) - best(x)) : BANDES) {
    const L = b.L.filter(n => NAME[n] && rank(n)).sort((x, y) => rank(y) - rank(x) || NAME[x].localeCompare(NAME[y], 'fr'));
    const bt = $(`[data-ab="${b.id}"]`, v); if (bt) bt.disabled = !L.length;
    if (!L.length) continue; tot += L.length;
    html += `<div class="h-ag" role="group" id="hAG-${b.id}" aria-label="${b.nom}"><p class="h-agh" aria-hidden="true"><span>${b.nom}</span><i>${L.length}</i></p>${L.map(row).join('')}</div>`;
  }
  if (!tot) html = `<p class="h-avide">${_t("Aucune station sur «&nbsp;{0}&nbsp;». Essaie le nom en français ou son code (DE, JP).", [esc(qv)])}</p>`;
  const st = ls.scrollTop; ls.innerHTML = html; if (!q) ls.scrollTop = st; else ls.scrollTop = 0;
  $('#hALive', v).textContent = q ? (tot ? `${tn(tot, '{n} station', '{n} stations')}` : _t("Aucune station")) : '';
}
async function progLoad() {
  const v = H.view, ol = $('#hPList', v); if (!ol || !vu(ol)) return;
  const c = H.c, y = H.year, dm = decOf(y), name = NAME[c] || '';
  $('#hPSub', v).textContent = `${_t("Les plus écoutés · {0}, {1}", [name, decTx(dm)])}`;
  let L = [];
  try { const iso = await base.isoDe(c); L = iso ? await base.hierCase(iso, dm) : []; } catch { L = []; }
  if (H.c !== c || decOf(H.year) !== dm) return;
  S.prog = { c, y, dm, L: L.slice(0, 60) };
  if (!L.length) { ol.innerHTML = `<li class="h-pvide">${_t("Pas encore de titres prêts pour {0}, {1}. « Écouter » les cherchera en ligne.", [esc(name), decTx(dm)])}</li>`; return; }
  const cur = current()?.key;
  ol.innerHTML = L.slice(0, 40).map((x, i) => { const it = base.piste(x), an = x.annee || '';
    return `<li><button type="button" class="h-pt${it.key === cur ? ' on' : ''}" data-pi="${i}" data-k="${esc(it.key)}" aria-label="${_t("Écouter la station à partir de « {0} », {1}", [esc(it.title), esc(it.artists.join(', '))])}">
      <span class="h-pn" aria-hidden="true">${i + 1}</span><span class="h-pc" aria-hidden="true">${it.cover ? `<img src="${esc(it.cover)}" alt="" loading="lazy" decoding="async">` : ''}</span>
      <span class="h-ptx"><b>${esc(it.title)}</b><small>${esc(it.artists.join(', '))}${an ? ' · ' + an : ''}${it.ecoutes ? ' · ' + base.ecoutesTxt(it.ecoutes) : ''}</small></span>
      <svg class="h-pp" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg></button></li>`; }).join('');
  $$('img', ol).forEach(im => im.addEventListener('error', () => im.remove(), { once: true }));
}
/** La station démarre sur le titre choisi, puis continue comme à la radio. */
function progPlay(i) {
  const P0 = S.prog; if (!P0 || P0.c !== H.c) return;
  const name = NAME[P0.c], y = H.year;
  const L = P0.L.map(x => { const it = base.piste(x); if (!x.annee) it.approxDec = P0.dm; return it; });
  const first = L[i]; if (!first) return;
  const items = toItems([first, ...radio(L.filter((_, j) => j !== i), it => it)], name, y);
  H.ac?.abort();
  setQueue(items, { ctx: { label: `${NAME_FR[P0.c] || name}, ${y}`, world: 'hier', c: P0.c, y }, autoplay: true });   // libellé enregistré : en français
  toast(`${ERAS[eraOf(y)].go} : ${first.title}`);
  setMeta(`${_t("{0} titres · {1}, {2} · comme à la radio", [items.length, esc(name), decTx(P0.dm)])}`);
}
function bindSide(v) {
  const q = $('#hAQ', v); if (!q) return;
  q.addEventListener('input', () => annList());
  q.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); const b = q.value.trim() && $('#hAList .h-ast', v); if (b) { setCountry(b.dataset.aq, { pushRecent: true }); q.value = ''; annList(); } }
    else if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; annList(); }
  });
  $('.h-ann', v).addEventListener('click', e => {
    const s = e.target.closest('[data-aq]'); if (s) { if (s.dataset.aq !== H.c) { setCountry(s.dataset.aq, { pushRecent: true }); toast(`${_t("Station réglée : {0}", [NAME[s.dataset.aq]])}`); } return; }
    const b = e.target.closest('[data-ab]'); if (!b || b.disabled) return;
    const g = $(`#hAG-${b.dataset.ab}`, v), ls = $('#hAList', v); if (g) ls.scrollTo({ top: g.offsetTop - ls.offsetTop, behavior: motion.reduced ? 'auto' : 'smooth' });
  });
  $('#hFList', v).addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (!b || b.disabled) return; const d = +b.dataset.d; setYear(Math.min(Y_MAX, d + (H.year % 10 || 5))); });
  $('#hPList', v).addEventListener('click', e => { const b = e.target.closest('[data-pi]'); if (b) progPlay(+b.dataset.pi); });
}
let sideRz = 0;
addEventListener('resize', () => { clearTimeout(sideRz); sideRz = setTimeout(() => { if (hvis()) side(true); }, 150); });
on('player', () => { const k = current()?.key; if (H.view?.isConnected) $$('#hPList .h-pt').forEach(b => b.classList.toggle('on', b.dataset.k === k)); });

// ---------------- écouter ----------------
const toItems = (L, name, y) => L.map(it => {
  const yy = it.year || it.approxDec || y, quand = it.year ? it.year : it.approxDec ? _t("années {0}", [it.approxDec >= 2000 ? it.approxDec : String(it.approxDec).slice(2)]) : y;
  const ec = it.ecoutes ? ` ${_t("· {0} d’écoutes Spotify", [base.ecoutesTxt(it.ecoutes)])}` : '';
  return { ...it, world: 'hier', era: eraOf(Math.max(Y_MIN, Math.min(Y_MAX, yy))), why: `${name} · ${quand}${ec}` };
});
const decOf = v => Math.max(1950, Math.min(2020, Math.floor(v / 10) * 10));
/** Tirage « radio » : chaque titre a un poids (succès d'époque > playlists rétro > reste, puis écoutes) et l'ordre est
 *  tiré au hasard selon ce poids : jamais deux fois le même ordre, les tubes passent juste un peu plus souvent devant. */
function radio(L, get) {
  const poids = x => {
    if (!x) return 1;
    let w = x.source === 'classement' ? 3 + Math.min(4, (x.semaines_n1 || 0) / 3) + (x.rang ? Math.max(0, 2 - x.rang / 25) : 0) : x.source === 'playlist' ? 2 : 1;
    if (x.ecoutes) w += Math.min(2, Math.log10(x.ecoutes + 1) / 5);
    return w;
  };
  return L.map(o => [o, Math.pow(Math.random(), 1 / poids(get(o)))]).sort((a, b) => b[1] - a[1]).map(z => z[0]);
}
/**
 * Titres de la base Spotify pour un pays autour d'une année : cases précalculées pays × décennie (réponse immédiate).
 * D'abord les titres datés dans la fenêtre (année ±2), dans un ordre tiré au hasard (pondéré par le succès), puis le reste de la décennie.
 * null si le pays n'est pas dans la base.
 */
async function baseTitles(c, y) {
  const iso = await base.isoDe(c); if (!iso) return null;
  const [f, t] = windows(y)[0], dm = decOf(y), decs = [...new Set([decOf(f), dm, decOf(t)])];
  const cases = await Promise.all(decs.map(d => base.hierCase(iso, d).then(L => L.map(x => ({ x, d })))));
  const seen = new Set(), all = [];
  for (const o of cases.flat()) { if (seen.has(o.x.id)) continue; seen.add(o.x.id); all.push(o); }
  // comme à la radio : ordre au hasard, les gros succès de l'époque revenant plus souvent en tête
  const inWin = radio(all.filter(o => o.x.annee >= f && o.x.annee <= t), o => o.x);
  const rest = radio(all.filter(o => o.d === dm && !(o.x.annee >= f && o.x.annee <= t)), o => o.x);
  const items = [...inWin, ...rest].map(o => { const it = base.piste(o.x); if (!o.x.annee) it.approxDec = o.d; return it; });
  return { items, nWin: inWin.length, f, t, dm };
}
/** Suite de la file Hier : le même pays, décennies voisines de plus en plus loin (puis les voisins, via player.js). */
source('hier', async (ctx, { neuf }) => {
  if (!ctx.c) return [];
  const iso = await base.isoDe(ctx.c).catch(() => null); if (!iso) return [];
  const dm = decOf(ctx.y), decs = [0, 10, -10, 20, -20, 30, -30].map(d => dm + d).filter(d => d >= 1950 && d <= 2020);
  for (const d of decs) {
    const L = (await base.hierCase(iso, d).catch(() => [])).map(x => { const it = base.piste(x); if (!x.annee) it.approxDec = d; return it; }).filter(neuf);
    if (L.length >= 5) return toItems(radio(L, it => it).slice(0, 40), NAME[ctx.c] || '', ctx.y);
  }
  return [];
});
async function ecouter({ from = 0 } = {}) {
  const c = H.c, y = H.year, name = NAME[c], W = windows(y);
  H.ac?.abort(); const ac = H.ac = new AbortController();
  H.busy = true; H.meta = null; render();
  setMeta(_t("On cherche les titres connus de l’époque…"));
  let started = false, total = [];
  const ctx = { label: `${NAME_FR[c] || name}, ${y}`, world: 'hier', c, y };
  const start = L => { if (ac.signal.aborted || !L.length) return; started = true; setQueue(toItems(L, name, y), { ctx, autoplay: true }); toast(`${ERAS[eraOf(y)].go} : ${name}, ${y}`); };
  try {
    if (!from) {
      const B = await baseTitles(c, y).catch(() => null);
      if (ac.signal.aborted) return;
      if (B && B.items.length) {
        total = B.items; start(B.items);
        if (B.items.length >= 12) {
          const dt = _t("années {0}", [B.dm >= 2000 ? B.dm : String(B.dm).slice(2)]);
          setMeta(`${_t("{0} titres · {1}, {2} · comme à la radio", [B.items.length, esc(name), B.nWin >= 6 ? `${_t("{0}–{1} puis {2}", [B.f, B.t, dt])}` : dt])}`);
          idle(() => { const n = decOf(y + 10); base.isoDe(c).then(iso => iso && base.hierCase(iso, n)); }, 5000);
          return;
        }
      }
    }
    for (let wi = from; wi < W.length; wi++) {
      const [f, t] = W[wi];
      const L = await fetchTitles(c, f, t, { prio: 0, signal: ac.signal, onPartial: P0 => { if (!started) start(P0); }, onWait: m => setMeta(esc(m)) });
      if (ac.signal.aborted) return;
      const fresh = L.filter(x => !total.some(z => z.key === x.key)); total = total.concat(fresh);
      if (started) extend(toItems(fresh, name, y)); else if (total.length) start(total);
      // assez de titres : on s'arrête ; sinon on élargit tout seul la fenêtre
      if (total.length >= 12 || wi === W.length - 1) {
        const [ff, tt] = W[wi];
        if (!total.length) {
          const alt = MID[eraOf(y)] !== y ? MID[eraOf(y)] : null;
          setMeta(`${_t("Peu de titres connus pour {0} à cette époque ({1}–{2}).<br>{3}", [esc(name), ff, tt, alt ? `<button type="button" data-act="mid" data-y="${alt}">${_t("Essayer {0}", [alt])}</button>` : ''])}`);
          toast(`${_t("Peu de titres connus pour {0} vers {1}.", [name, y])}`);
        } else setMeta(`${_t("{0} titres · {1}, {2}–{3}{4}", [total.length, esc(name), ff, tt, wi + 1 < W.length && total.length < 30 ? ` <br><button type="button" data-act="widen" data-w="${wi + 1}">${_t("Élargir à {0}–{1}", [W[wi + 1][0], W[wi + 1][1]])}</button>` : ''])}`);
        break;
      }
    }
    // la combinaison suivante probable : même pays, une demi-décennie plus tard
    idle(() => { const n = windows(Math.min(Y_MAX, y + 5))[0]; if (!cachedTitles(c, n[0], n[1])) fetchTitles(c, n[0], n[1], { prio: 2 }).catch(() => { }); }, 6000);
  } catch (e) {
    if (ac.signal.aborted) return;
    setMeta(`${esc(e.message || _t("Recherche impossible"))}. <br><button type="button" data-act="widen" data-w="${from}">${_t("Réessayer")}</button>`);
    toast(navigator.onLine ? _t("Wikidata ne répond pas pour l’instant. Réessaie dans un moment.") : _t("Pas de réseau : Hier a besoin de la connexion."), { err: true });
  } finally { if (H.ac === ac) { H.busy = false; render(); } }
}

// ---------------- préchargement : la combinaison où l'on s'arrête, pour que « Écouter » soit rapide ----------------
let pfT = 0, pfBusy = false;
function schedulePrefetch() { clearTimeout(pfT); pfT = setTimeout(prefetch, 1500); }
function prefetch() {
  if (pfBusy || H.busy || !hvis() || !navigator.onLine) return;
  const c = H.c, [f, t] = windows(H.year)[0]; if (cachedTitles(c, f, t)) return;
  const nb = base.caseConnue(c, decOf(H.year));
  if (nb == null && !H.noBase) { base.hierIndex().then(ix => { if (!ix) H.noBase = true; if (H.c === c) { renderMeta(); prefetch(); } }); return; }
  if (nb >= 12) { base.isoDe(c).then(iso => iso && base.hierCase(iso, decOf(H.year))); return; } // case de la base : petit fichier
  pfBusy = true;
  idle(() => fetchTitles(c, f, t, { prio: 2 }).then(() => { if (H.c === c) renderMeta(); }).catch(() => { }).finally(() => { pfBusy = false; }), 3000);
}

// ---------------- disque « courbes de niveau » : respire avec la musique ----------------
let raf = 0, still = false;
function loop() {
  cancelAnimationFrame(raf);
  const cv = $('#hSups .s6 .viz'); if (!cv) return;
  drawViz(cv, 3, false);
  const tick = ts => {
    if (!hvis() || H.view.hidden) return;
    if (H.shown === 6 && !document.hidden) {
      if (motion.reduced) { if (!still) { drawViz(cv, 3, false); still = true; } }
      else { still = false; const it = current(), playing = P.playing && !!it && P.src === 'preview', mes = playing ? audioLevel() : null, lv = mes ?? (P.playing && it ? niveauTempo(it) : null); drawViz(cv, ts / 1000, P.playing && !!it, lv); H.view.classList.toggle('live', mes != null); }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
// fiche artiste › « Remonter en <année> » dans son pays
on('aller', e => { if (e?.monde !== 'hier' || !hvis()) return; if (e.q && NAME[e.q]) setCountry(e.q, { pushRecent: true }); if (e.annee) setYear(e.annee); });
on('route', r => { if (r !== 'hier') cancelAnimationFrame(raf); });
on('monde-pret', r => { if (r === 'hier') loop(); });   // aussi quand le code d'Hier arrive après la route
on('player', () => { if (H.shown === 6 && hvis()) wantAnalyse(current()?.preview); });

/** Raccourcis du monde (← → : année, ↑ ↓ : pays), appelés par main.js quand Hier est affiché. */
export function hierKey(e) {
  if (e.target.closest?.('#hHit,#hRange,input')) return false;
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key], c = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (d && !e.shiftKey) { setYear(H.year + d); return true; }
  if (c) { stepCountry(c); return true; }
  return false;
}
export const hierState = H;
