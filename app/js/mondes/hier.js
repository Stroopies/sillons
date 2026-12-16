// Monde Hier : on tourne un disque pour remonter le temps, de 1950 à aujourd'hui (maquette hier-v2.html, v3.6).
// Sept époques : chacune son disque, son fond, sa typo. Tout garde sa place ; à chaque décennie le disque continue
// de tourner pendant que sa matière se fond dans la suivante (0,45 s), et la languette de l'année marque un cran.
// Pendant un geste rapide, seules les couleurs suivent ; la matière se fond quand le geste ralentit ou s'arrête.
// Données réelles : archives.js (Wikidata + Deezer, logique de l'ancienne app).
import { $, $$, esc, ic, motion, idle } from '../util.js?v=2026.12.16-29';
import { store } from '../store.js?v=2026.12.16-29';
import { on } from '../events.js?v=2026.12.16-29';
import { P, current, setQueue, extend, source } from '../player.js?v=2026.12.16-29';
import { header } from '../ui/header.js?v=2026.12.16-29';
import { toast } from '../ui/toast.js?v=2026.12.16-29';
import { openLayer, closeLayer } from '../ui/couches.js?v=2026.12.16-29';
import { ERAS, eraOf, supHTML, BG, topo, drawViz } from './hier-decor.js?v=2026.12.16-29';
import { COUNTRIES, NAME, RICH, Y_MIN, Y_MAX, windows, cachedTitles, fetchTitles } from '../archives.js?v=2026.12.16-29';
import * as base from '../base.js?v=2026.12.16-29';
import { want as wantAnalyse, level as audioLevel } from '../sonde-son.js?v=2026.12.16-29';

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
    view.innerHTML = `${header({ titre: 'Hier', monde: 'hier' })}<div class="h-err"><h1>Hier n’a pas pu s’afficher</h1><p>${esc(e.message || e)}</p><button type="button" onclick="localStorage.removeItem('sillons.app.hier');location.reload()">Réinitialiser Hier et recharger</button></div>`;
  }
}
function drawHier(view) {
  loadFonts();
  H.view = view; DIAL = dialList();
  view.className = 'view hier w-hier';
  view.dataset.c = H.era; view.dataset.e = H.shown;
  view.innerHTML = `<div class="hs-w"><div class="hs" id="hs">
    <div class="h-bgs" aria-hidden="true">${BG.map((h, i) => `<div class="h-bg b${i}${i === H.shown ? ' on' : ''}">${i === 2 ? '' : '<div class="tex"></div>'}${h}${i === 2 || i === 0 ? '' : i === 6 ? `<div class="band"><svg class="dec" viewBox="0 0 390 844">${topo()}</svg></div>` : '<div class="band"></div><div class="band2"></div>'}</div>`).join('')}</div>
    ${header({ titre: 'Hier', monde: 'hier' }).replace('<span class="ttl">Hier</span>', '<span class="ttl"><b>Hier</b> · <span id="hEra"></span></span>')}
    <div class="h-ttop"><div class="h-eyb">Remonter le temps</div><div class="h-hdw" id="hHdw"><h1 class="h-hd" id="hHd"></h1></div></div>
    <div class="h-stage" id="hStage">
      <div class="h-bezel"></div>
      <div class="h-disc" id="hSups">${ERAS.map((_, i) => supHTML(i)).join('')}</div>
      <div class="h-ring" id="hRing"><div class="tk"></div></div>
      <div class="h-idx" id="hIdx" aria-hidden="true"></div>
      <div class="h-hit" id="hHit" role="slider" tabindex="0" aria-label="Année : tourne le disque (flèches, Page précédente / suivante)" aria-valuemin="${Y_MIN}" aria-valuemax="${Y_MAX}"></div>
    </div>
    <div class="h-cap" id="hCap"></div>
    <div class="h-yr"><button type="button" id="hPrev" aria-label="Année précédente">‹</button>
      <div class="h-fr"><input type="range" id="hRange" min="${Y_MIN}" max="${Y_MAX}" value="${H.year}" aria-label="Année (frise des époques)"><div class="h-dl" aria-hidden="true">${[1960, 1970, 1980, 1990, 2000, 2010, 2020].filter(y => y <= Y_MAX).map(y => `<span style="left:${((y - Y_MIN) / (Y_MAX - Y_MIN) * 100).toFixed(2)}%">'${String(y).slice(2)}</span>`).join('')}</div></div>
      <button type="button" id="hNext" aria-label="Année suivante">›</button></div>
    <div class="h-dial">
      <button type="button" id="hCPrev" aria-label="Pays précédent">‹</button>
      <div class="h-glass" id="hGlass"><div class="h-needle"></div><div class="fade"></div><div class="h-strip" id="hStrip" role="group" aria-label="Pays"></div></div>
      <button type="button" id="hCNext" aria-label="Pays suivant">›</button>
      <button type="button" class="h-find" id="hFind" aria-label="Chercher un pays (annuaire des stations)" title="Chercher un pays"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button>
    </div>
    <button type="button" class="h-go" id="hGo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg><span id="hGoTx"></span></button>
    <div class="h-meta" id="hMeta" aria-live="polite"></div>
  </div></div>`;
  for (let y = Y_MIN; y <= Y_MAX; y += 5) { const s = document.createElement('span'); s.dataset.y = y; s.textContent = y % 10 ? '·' : y; s.style.transform = `rotate(${-(y - Y_MIN) * DPY}deg) translateY(-136px)`; $('#hRing', view).appendChild(s); }
  $$('.h-sup', view)[H.shown].classList.add('on');
  buildStrip(); bind(view); fit(); render(); loop();
  base.hierIndex().then(ix => {
    // premier passage : le pays de l'utilisateur (région de la langue du navigateur) plutôt qu'un pays imposé
    if (H.cAuto && ix?.pays) { H.cAuto = false; const reg = (navigator.languages || [navigator.language]).map(l => (l || '').split('-')[1]).find(Boolean)?.toLowerCase(); const q = reg && ix.pays[reg]?.wikidata; if (q && NAME[q] && q !== H.c && hvis()) { setCountry(q); return; } }
    if (hvis()) renderMeta();
  });
  setTimeout(prefetch, 1200);
}

function buildStrip() {
  const st = $('#hStrip'); if (!st) return;
  st.innerHTML = DIAL.map((q, i) => `<button type="button" data-i="${i}" class="${NAME[q].length > 10 ? 'lg' : ''}">${esc(NAME[q])}</button>`).join('');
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
  const vv = window.visualViewport, W = v.clientWidth || innerWidth, VH = Math.round(vv ? vv.height : innerHeight);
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
    k = Math.min(W / 390, desk ? 1.15 : 1.4);
    let Hu = Hav / k;
    const need = d0 => 130 + 300 * d0 + 262;                    // haut (en-tête, titre) + disque + commandes
    d = Math.max(.6, Math.min(1.2, (Hu - 392) / 300));
    if (need(d) > Hu) { k = Math.max(.6, Hav / need(d)); Hu = Hav / k; }   // écran très bas : on réduit tout
    const e = Math.max(0, Hu - need(d));
    g = Math.min(18, e / 5); const top = Math.min(36, (e - 3 * g) * .45);
    sy = 130 + top; sx = 195 - 150 * d; by = sy + 300 * d; sh = Math.max(Hu, by + 262 + 3 * g);
  }
  hs.classList.toggle('land', land); hs.classList.toggle('shrunk', !land && d < .97);
  const set = (n, val) => hs.style.setProperty(n, val);
  set('--k', k.toFixed(4)); set('--d', d.toFixed(4)); set('--sx', sx.toFixed(1) + 'px'); set('--sy', sy.toFixed(1) + 'px');
  set('--by', by.toFixed(1) + 'px'); set('--g', g.toFixed(1) + 'px'); set('--sw', sw + 'px'); set('--sh', sh.toFixed(1) + 'px'); set('--cx', cx + 'px');
  v.style.setProperty('--k', k.toFixed(4)); v.style.setProperty('--sh', sh.toFixed(1) + 'px');
}
addEventListener('resize', fit);
window.visualViewport?.addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 250));

function render() {
  const v = H.view; if (!hvis()) return;
  const e = ERAS[H.shown], name = NAME[H.c] || '';
  $('#hStage').style.setProperty('--r', H.rot + 'deg');
  $('#hIdx').textContent = H.year;
  for (const s of $$('#hRing span')) { const dd = Math.abs(+s.dataset.y - H.year) * DPY; s.style.opacity = dd < 26 || dd > 150 ? 0 : dd > 105 ? .45 : 1; }
  for (const x of $$('#hSups .yr')) x.textContent = H.year;
  for (const x of $$('#hSups .cty')) x.textContent = name;
  $('#hCap').innerHTML = e.cap;
  $('#hEra').textContent = ERAS[H.era].short;
  const hd = $('#hHd'); hd.innerHTML = `<span><em>${esc(name)}</em>, ${H.year}</span>`;
  const L = name.length; hd.style.setProperty('--kk', L > 12 ? .62 : L > 9 ? .74 : L > 7 ? .84 : L > 5 ? .94 : 1);
  $('#hGoTx').textContent = H.busy ? `On cherche ${name}, ${H.year}…` : `Écouter ${name}, ${H.year}`;
  $('#hGo').classList.toggle('busy', !!H.busy); $('#hGo').setAttribute('aria-busy', !!H.busy);
  $('#hRange').value = H.year;
  const hit = $('#hHit'); hit.setAttribute('aria-valuenow', H.year); hit.setAttribute('aria-valuetext', `${H.year}, ${ERAS[H.era].short}`);
  const ci = DIAL.indexOf(H.c);
  if (!H.sdrag) { const st = $('#hStrip'); st.style.transition = ''; st.style.transform = `translateX(${-(Math.max(0, ci) * 112 + 56)}px)`; H.spos = Math.max(0, ci) * 112 + 56; }
  $$('#hStrip button').forEach((b, i) => b.setAttribute('aria-pressed', i === ci));
  renderMeta();
  const tc = $('meta[name="theme-color"]'); if (tc && !v.hidden) tc.content = getComputedStyle(v).getPropertyValue('--base').trim() || tc.content;
}
/** Ligne sous le bouton : titres prêts, recherche en cours, ou état vide honnête. */
function renderMeta() {
  const m = $('#hMeta'); if (!m) return;
  const name = NAME[H.c];
  if (H.meta && H.meta.c === H.c && H.meta.y === H.year) { m.innerHTML = H.meta.html; return; }
  const [f, t] = windows(H.year)[0], hit = cachedTitles(H.c, f, t), dm = decOf(H.year), nb = base.caseConnue(H.c, dm);
  if (nb >= 12) { m.textContent = `${nb} titres prêts · ${name}, années ${dm >= 2000 ? dm : String(dm).slice(2)}`; return; }
  m.textContent = hit ? `${hit.length} titres prêts · ${name}, ${f}–${t}` : `Les titres connus de ${name}, de ${f} à ${t}`;
}
const setMeta = html => { H.meta = { c: H.c, y: H.year, html }; renderMeta(); };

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
  const dec = Math.floor(y / 10); if (dec !== lastDecade) { lastDecade = dec; cran(); }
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
  const pivot = () => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const ang = e => { const [x, y] = pivot(); return Math.atan2(e.clientY - y, e.clientX - x) * 180 / Math.PI; };
  const wrap = d => d > 180 ? d - 360 : d < -180 ? d + 360 : d;
  let last = null, vel = 0, lt = 0;
  hit.addEventListener('pointerdown', e => { hit.setPointerCapture(e.pointerId); last = ang(e); lt = performance.now(); vel = 0; });
  hit.addEventListener('pointermove', e => {
    if (last === null) return;
    const a = ang(e), d = wrap(a - last), now = performance.now(); last = a;
    // vitesse en années par seconde, lissée : au-delà de ~25 ans/s, c'est un geste rapide
    vel = vel * .6 + Math.abs(d / DPY) / Math.max(8, now - lt) * 1000 * .4; lt = now;
    const r2 = Math.max(0, Math.min((Y_MAX - Y_MIN) * DPY, H.rot + d));
    setYear(Y_MIN + r2 / DPY, { fast: vel > 25 }); H.rot = r2; stage.style.setProperty('--r', H.rot + 'deg');
    if (pendingCommit && vel < 12) commit();
  });
  const end = () => { if (last === null) return; last = null; H.rot = (H.year - Y_MIN) * DPY; if (pendingCommit) commit(); else render(); };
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
  const kOf = () => +getComputedStyle($('#hs')).getPropertyValue('--k') || 1;
  const posMax = () => (DIAL.length - 1) * 112 + 56;
  const place = pos => { strip.style.transition = 'none'; strip.style.transform = `translateX(${-pos}px)`; H.spos = pos;
    const n = Math.max(0, Math.min(DIAL.length - 1, Math.round((pos - 56) / 112))); $$('#hStrip button').forEach((b, i) => b.setAttribute('aria-pressed', i === n)); };
  const caler = () => { H.sdrag = false; const n = Math.max(0, Math.min(DIAL.length - 1, Math.round((H.spos - 56) / 112))); if (DIAL[n] === H.c) render(); else setCountry(DIAL[n], { pushRecent: true }); };
  g.addEventListener('pointerdown', e => {
    if (e.button) return; cancelAnimationFrame(inertie);
    const p0 = H.spos ?? Math.max(0, DIAL.indexOf(H.c)) * 112 + 56;
    sd = { x0: e.clientX, p0, lx: e.clientX, lt: performance.now(), v: 0, moved: false }; dragged = false;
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
  $('#hGo', v).onclick = () => ecouter();
  $('#hFind', v).onclick = e => openDir(e.currentTarget);
  $('#hMeta', v).addEventListener('click', e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    if (b.dataset.act === 'widen') ecouter({ from: +b.dataset.w });
    else if (b.dataset.act === 'mid') setYear(+b.dataset.y);
  });
}

// ---------------- annuaire des stations : saisie + index A-Z ----------------
let dir = null, letter = '';
function openDir(from) {
  if (!dir) {
    dir = document.createElement('section'); dir.className = 'h-dir hier-vars'; dir.id = 'hDir'; dir.hidden = true;
    dir.setAttribute('role', 'dialog'); dir.setAttribute('aria-modal', 'true'); dir.setAttribute('aria-labelledby', 'hDirH');
    const letters = [...new Set(COUNTRIES.map(([, n]) => nf(n)[0]))].sort();
    dir.innerHTML = `<button type="button" class="x" data-close aria-label="Fermer l'annuaire">✕</button><h2 id="hDirH">Annuaire des stations</h2><p class="sub">Tape un pays, ou choisis une initiale</p>
      <input id="hQ" type="search" placeholder="ex. Maroc, Japon…" autocomplete="off" aria-label="Pays" data-autofocus>
      <div class="az" role="group" aria-label="Initiale">${letters.map(l => `<button type="button" data-l="${l}" aria-pressed="false" aria-label="Pays en ${l.toUpperCase()}">${l.toUpperCase()}</button>`).join('')}</div>
      <ul id="hList"></ul>`;
    document.body.appendChild(dir);
    $('#hQ', dir).addEventListener('input', () => { letter = ''; list(); });
    $('#hQ', dir).addEventListener('keydown', e => { if (e.key === 'Enter') { const b = $('#hList button', dir); if (b) b.click(); } e.stopPropagation(); });
    dir.addEventListener('click', e => {
      if (e.target.closest('[data-close]')) { closeLayer(dir); return; }
      const l = e.target.closest('[data-l]'); if (l) { letter = letter === l.dataset.l ? '' : l.dataset.l; $('#hQ', dir).value = ''; list(); return; }
      const p = e.target.closest('[data-q]'); if (p) { closeLayer(dir); setCountry(p.dataset.q, { pushRecent: true }); toast(`Station réglée : ${NAME[p.dataset.q]}`); }
    });
  }
  dir.dataset.c = H.era; dir.dataset.e = H.shown; letter = ''; $('#hQ', dir).value = ''; list();
  openLayer(dir, from);
}
function list() {
  const q = nf($('#hQ', dir).value.trim()), ul = $('#hList', dir);
  const res = COUNTRIES.filter(([, n]) => q ? nf(n).includes(q) : letter ? nf(n)[0] === letter : true).sort((a, b) => a[1].localeCompare(b[1], 'fr'));
  $$('.az button', dir).forEach(b => b.setAttribute('aria-pressed', b.dataset.l === letter));
  ul.innerHTML = res.length ? res.map(([qq, n]) => { const W = windows(H.year)[0], hit = cachedTitles(qq, W[0], W[1]), nb = base.caseConnue(qq, decOf(H.year)); return `<li><button type="button" data-q="${qq}"><span>${esc(n)}</span><small>${qq === H.c ? 'réglé' : nb >= 12 ? nb + ' titres prêts' : hit ? hit.length + ' titres prêts' : ''}</small></button></li>`; }).join('')
    : '<li class="none">Aucun pays à ce nom. Essaie en français : « Allemagne », « Japon »…</li>';
}

// ---------------- écouter ----------------
const toItems = (L, name, y) => L.map(it => {
  const yy = it.year || it.approxDec || y, quand = it.year ? it.year : it.approxDec ? 'années ' + (it.approxDec >= 2000 ? it.approxDec : String(it.approxDec).slice(2)) : y;
  const ec = it.ecoutes ? ` · ${base.ecoutesTxt(it.ecoutes)} d’écoutes Spotify` : '';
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
  setMeta('On cherche les titres connus de l’époque…');
  let started = false, total = [];
  const ctx = { label: `${name}, ${y}`, world: 'hier', c, y };
  const start = L => { if (ac.signal.aborted || !L.length) return; started = true; setQueue(toItems(L, name, y), { ctx, autoplay: true }); toast(`${ERAS[eraOf(y)].go} : ${name}, ${y}`); };
  try {
    if (!from) {
      const B = await baseTitles(c, y).catch(() => null);
      if (ac.signal.aborted) return;
      if (B && B.items.length) {
        total = B.items; start(B.items);
        if (B.items.length >= 12) {
          const dt = 'années ' + (B.dm >= 2000 ? B.dm : String(B.dm).slice(2));
          setMeta(`${B.items.length} titres · ${esc(name)}, ${B.nWin >= 6 ? `${B.f}–${B.t} puis ${dt}` : dt} · comme à la radio`);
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
          setMeta(`Peu de titres connus pour ${esc(name)} à cette époque (${ff}–${tt}).<br>${alt ? `<button type="button" data-act="mid" data-y="${alt}">Essayer ${alt}</button>` : ''}`);
          toast(`Peu de titres connus pour ${name} vers ${y}.`);
        } else setMeta(`${total.length} titres · ${esc(name)}, ${ff}–${tt}${wi + 1 < W.length && total.length < 30 ? ` <br><button type="button" data-act="widen" data-w="${wi + 1}">Élargir à ${W[wi + 1][0]}–${W[wi + 1][1]}</button>` : ''}`);
        break;
      }
    }
    // la combinaison suivante probable : même pays, une demi-décennie plus tard
    idle(() => { const n = windows(Math.min(Y_MAX, y + 5))[0]; if (!cachedTitles(c, n[0], n[1])) fetchTitles(c, n[0], n[1], { prio: 2 }).catch(() => { }); }, 6000);
  } catch (e) {
    if (ac.signal.aborted) return;
    setMeta(`${esc(e.message || 'Recherche impossible')}. <br><button type="button" data-act="widen" data-w="${from}">Réessayer</button>`);
    toast(navigator.onLine ? 'Wikidata ne répond pas pour l’instant. Réessaie dans un moment.' : 'Pas de réseau : Hier a besoin de la connexion.', { err: true });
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
      else { still = false; const it = current(), playing = P.playing && !!it && P.src === 'preview', lv = playing ? audioLevel() : null; drawViz(cv, ts / 1000, P.playing && !!it, lv); H.view.classList.toggle('live', lv != null); }
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
}
on('route', r => { if (r === 'hier') loop(); else cancelAnimationFrame(raf); });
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
