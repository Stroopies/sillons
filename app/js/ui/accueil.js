// Accueil : Surprends-moi qui joue en haut, le bac de disquaire des 4 mondes, la légende et « Entrer ».
// Le bac reprend la maquette moodboard-v5 : pochettes en profondeur (Hier au fond, Demain devant), décalées et
// inclinées ; au toucher, la pochette s'éclaire et son disque va se poser debout derrière le bac (« EN ÉCOUTE ») ;
// un second toucher, le disque ou « Entrer » ouvre le monde. Clavier : flèches + Entrée. Glisser : pochette voisine.
import { $, $$, esc, ic, motion } from '../util.js?v=2026.12.16-33';
import { on } from '../events.js?v=2026.12.16-33';
import { P, current, toggle, next } from '../player.js?v=2026.12.16-33';
import { getRate } from '../rates.js?v=2026.12.16-33';
import { store } from '../store.js?v=2026.12.16-33';
import { MONDES } from '../mondes/index.js?v=2026.12.16-33';
import { discNav, meLink } from './header.js?v=2026.12.16-33';
import { love, nope } from './gestes.js?v=2026.12.16-33';
import { discHtml, poser, openFull } from './lecteur.js?v=2026.12.16-33';
import { entrerMonde } from './transition.js?v=2026.12.16-33';
import { openGuide } from './guide.js?v=2026.12.16-33';

export const home = { state: 'loading', rel: null, sel: 2, out: false, touched: !!store.get('app.bacTouche', false) };

// Les quatre pochettes : illustrations reprises de la maquette (décor, aucune donnée inventée).
const ERAS = '<svg class="eras" viewBox="0 0 208 150" aria-hidden="true"><defs><radialGradient id="hcd"><stop offset=".2" stop-color="#e9ecef"/><stop offset=".55" stop-color="#ffd1ec"/><stop offset=".72" stop-color="#c9ffe0"/><stop offset=".9" stop-color="#bfe3ff"/><stop offset="1" stop-color="#b9bec5"/></radialGradient></defs><g transform="translate(40,26) scale(.82)"><circle cx="70" cy="104" r="21" fill="#151515"/><circle cx="70" cy="104" r="8" fill="#C8202F"/><circle cx="104" cy="98" r="21" fill="#FF8FB8"/><path d="M89,90 L118,84 L120,95 Z" fill="#FFD23F"/><circle cx="104" cy="98" r="6" fill="#151515"/><circle cx="138" cy="92" r="21" fill="url(#hcd)"/><circle cx="138" cy="92" r="6" fill="rgba(255,255,255,.7)" stroke="#9aa1a8" stroke-width=".8"/><circle cx="172" cy="86" r="21" fill="#0f0f11"/><circle cx="172" cy="86" r="14" fill="none" stroke="#FF6B57" stroke-width="1.6" stroke-dasharray="2 3"/><circle cx="172" cy="86" r="17.5" fill="none" stroke="#C9B8FF" stroke-width="1.6" stroke-dasharray="3 4"/><circle cx="172" cy="86" r="7" fill="#1d1d22" stroke="#C9B8FF" stroke-width="1"/></g><g>' +
  ['#C8202F', '#F26B1D', '#E8A33D', '#FF8FB8', '#C9CDD2', '#55C3F0', '#3D5AFE'].map((c, i) => `<rect x="${(12 + i * 26.3).toFixed(1)}" y="52" width="26.3" height="5" fill="${c}"/>`).join('') + '</g></svg>';
const ART = {
  hier: `<div class="art a-hier"><div class="hd"><b>Hier</b><span>Les tubes d’une autre époque</span></div>${ERAS}<small class="yr">1950 → ${new Date().getFullYear()}</small></div>`,
  ailleurs: `<div class="art a-ail"><div class="in"></div><div class="hd"><b>Ailleurs</b><span>La musique d’un autre pays</span></div><div class="tk">✈ PAR AVION</div><div class="st"><i></i></div></div>`,
  aujourdhui: `<div class="art a-auj"><div class="hd"><small>Le Quotidien Sillons</small><b>Aujourd’hui</b><span>Ce qui sort, ce qui cartonne</span></div><div class="rule"></div><div class="ph"></div><div class="tx"></div></div><span class="sticker" id="hSticker" hidden></span>`,
  demain: `<div class="art a-dem"><i class="sunm sun"></i><div class="tw"></div><div class="deep"></div><div class="hd"><b>DEMAIN</b><span>Tes futurs coups de cœur</span></div><small class="fm">RADIO · FM</small></div>`,
};
const POS = [['L', -4, 4, 54, .94], ['R', 3, 146, 110, .96], ['L', -2.5, 8, 166, .98], ['R', 2, 144, 222, 1]];
const TAP = [[150, 68], [285, 174], [150, 182], [285, 238]];

function greeting() { const h = new Date().getHours(); return h < 6 || h >= 18 ? 'Bonsoir' : 'Bonjour'; }

export function renderAccueil(view) {
  const me = store.get('spMe', null), name = (me?.name || '').split(' ')[0];
  view.innerHTML = `<div class="H">
    <div class="glow" aria-hidden="true"></div>
    <header class="top">
      <a class="logo" href="#/" aria-label="Sillons, accueil"><i aria-hidden="true"></i>Sillons</a>
      <div class="topr"><button type="button" class="srch-b" data-cherche-artiste aria-label="Chercher un artiste" title="Chercher un artiste"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg></button>${discNav('')}${meLink(false)}</div>
    </header>
    <p class="hello"><b>${greeting()}${name ? ' ' + esc(name) : ''}.</b> Envie d’autre chose ? Choisis un monde, ou laisse jouer.</p>
    <div class="hgrid">
    <section class="now" id="hNow" aria-labelledby="hTitle" aria-live="polite">
      <button type="button" class="disc-b" id="hDiscB" aria-label="Ouvrir le lecteur"><span id="hDisc"></span></button>
      <div class="nw">
        <div class="eb"><span class="eq" aria-hidden="true"><b></b><b></b><b></b></span><span id="hEb">Surprends-moi</span></div>
        <h2 id="hTitle">On prépare ta file…</h2>
        <div class="ar" id="hArt">&nbsp;</div>
        <div class="why" id="hWhy"></div>
        <div class="ctl">
          <button type="button" class="pp" id="hPlay" aria-label="Lecture">${ic('play')}</button>
          <button type="button" id="hNext" aria-label="Passer (sans noter)">${ic('next')}</button>
          <button type="button" class="kp" id="hLove" data-g="love" aria-label="J’aime" aria-pressed="false">${ic('heart')}</button>
          <button type="button" id="hNope" aria-label="J’aime pas (et passer)">${ic('nope')}</button>
        </div>
      </div>
    </section>
    <div class="bac">
      <div class="hq"><h2>Choisis un monde</h2><span class="hint" id="hHint">${ic('tap')}touche une pochette</span><button type="button" class="help" id="hHelp" aria-label="Revoir le guide"><i>?</i></button></div>
      <div class="crate-w" id="crateW">
        <div class="crate" id="crate" role="listbox" aria-label="Bac à disques : quatre mondes. Touche une pochette pour la sortir, touche-la encore pour entrer." tabindex="0" aria-activedescendant="">
          <div class="listen" id="hListen"><span class="lt">EN ÉCOUTE</span><i class="dk" id="hLd" role="button" tabindex="-1" aria-label="Disque sorti : entrer dans le monde"></i></div>
          ${MONDES.map((m, k) => { const [s, r, x, y, sc] = POS[k]; return `<button type="button" class="fan ${s}" id="fan-${m.k}" data-k="${m.k}" role="option" tabindex="-1" style="--r:${r}deg;--x:${x}px;--y:${y}px;--sc:${sc}"><span class="pkw" aria-hidden="true"><i class="pk dk ${m.dk}"></i></span>${ART[m.k]}</button>`; }).join('')}
          <div class="front" aria-hidden="true"><span style="left:14px">BAC N° 4</span><span style="right:14px">SILLONS</span></div>
          <div class="tap" id="hTap" aria-hidden="true">${ic('tap')}</div>
        </div>
      </div>
      <div class="cap"><div class="t"><b id="capT"></b><span id="capS"></span></div><button type="button" class="go" id="capGo">Entrer ›</button></div>
    </div>
    </div>
  </div>`;
  bindAccueil(view);
}

// ---------------- carte Surprends-moi ----------------
export function paintNow() {
  const it = current(), H = $('.H'); if (!H) return;
  H.classList.toggle('paused', !P.playing);
  const t = $('#hTitle'), eb = $('#hEb');
  if (!it) {
    poser($('#hDisc'), null);
    if (home.state === 'error') {
      eb.textContent = 'Hors ligne'; t.textContent = 'Pas de réseau';
      $('#hArt').textContent = 'Surprends-moi attend la connexion.'; $('#hWhy').innerHTML = `<button type="button" class="retry" id="hRetry">${ic('retry')}Réessayer</button>`;
    } else { eb.textContent = 'Surprends-moi · on prépare ta file'; t.textContent = 'On cherche pour toi…'; $('#hArt').innerHTML = '<span class="skel"></span>'; $('#hWhy').innerHTML = '<span class="skel s2"></span>'; }
    $('#hNow').classList.toggle('loading', home.state !== 'error');
    for (const b of $$('#hNow .ctl button')) b.disabled = true;
    return;
  }
  $('#hNow').classList.remove('loading');
  for (const b of $$('#hNow .ctl button')) b.disabled = false;
  eb.textContent = (P.playing ? 'Ça joue' : P.loading ? 'Chargement' : 'Prêt') + ' · ' + (P.ctx.label || 'Surprends-moi');
  $('#hPlay').classList.toggle('invite', !P.playing && !P.loading);
  poser($('#hDisc'), it.world ? it : { ...it, cover: null });   // Surprends-moi : le disque des quatre mondes
  t.textContent = it.title; $('#hArt').textContent = it.artists.join(', '); $('#hWhy').textContent = it.why || '';
  const pp = $('#hPlay'); pp.innerHTML = ic(P.playing ? 'pause' : 'play'); pp.setAttribute('aria-label', P.playing ? 'Pause' : 'Lecture');
  const r = getRate(it)?.r, lv = $('#hLove');
  lv.innerHTML = ic(r === 'meh' ? 'meh' : r === 'like' ? 'heartFull' : 'heart'); lv.setAttribute('aria-pressed', r === 'like' || r === 'meh');
  lv.setAttribute('aria-label', r === 'like' ? 'J’aime (touche encore : Mitigé)' : r === 'meh' ? 'Mitigé (touche pour nuancer)' : 'J’aime');
}
export function paintSticker(n) {
  home.rel = n; const s = $('#hSticker'); if (!s) return;
  s.hidden = !n; if (n) s.innerHTML = n === 1 ? '1<br>nouvelle<br>sortie' : `${n > 99 ? '99+' : n}<br>nouvelles<br>sorties`;
  const f = $('#fan-aujourdhui'); if (f) f.dataset.extra = n ? `, ${n} nouvelle${n > 1 ? 's' : ''} sortie${n > 1 ? 's' : ''} chez tes artistes` : '';
  layBac(false);
}

// ---------------- le bac ----------------
const scaleOf = () => +getComputedStyle($('#crateW')).getPropertyValue('--k') || 1;
function fitCrate() {
  const w = $('#crateW'); if (!w) return;
  const desk = matchMedia('(min-width:1100px)').matches;
  const k = Math.min(desk ? 1.18 : 1.12, w.clientWidth / 358);
  w.style.setProperty('--k', k.toFixed(3));
}
function placeTap() {
  const tap = $('#hTap'); if (!tap) return;
  if (home.touched) { tap.classList.add('gone'); $('#hHint')?.classList.add('gone'); return; }
  const k = home.sel === 1 ? 0 : 1; tap.style.left = TAP[k][0] + 'px'; tap.style.top = TAP[k][1] + 'px';
}
let lastOut = -1;
function listen(animate) {
  const LS = $('#hListen'), LD = $('#hLd'); if (!LS) return;
  if (!home.out) { LS.classList.remove('on'); LD.tabIndex = -1; lastOut = -1; return; }
  if (lastOut === home.sel) return; lastOut = home.sel;
  LD.className = 'dk ' + MONDES[home.sel].dk; LD.tabIndex = 0;
  LD.setAttribute('aria-label', `Disque sorti (${MONDES[home.sel].nom}) : entrer dans le monde`);
  const fan = $$('.fan')[home.sel];
  if (!animate || motion.reduced) { LS.style.transform = 'none'; LS.classList.add('on'); return; }
  // le disque part de sa pochette et va se poser debout derrière le bac
  const sc = scaleOf(), a = $('.pk', fan).getBoundingClientRect();
  LS.style.transition = 'none'; LS.style.transform = 'none';
  const b = LS.getBoundingClientRect(); LS.style.transform = `translate(${(a.left - b.left) / sc}px,${(a.top - b.top) / sc}px)`;
  void LS.offsetWidth; LS.style.transition = ''; LS.classList.add('on');
  requestAnimationFrame(() => { LS.style.transform = 'none'; });
}
export function layBac(animate = true) {
  const fans = $$('.fan'); if (!fans.length) return;
  fans.forEach((f, k) => {
    const m = MONDES[k], sel = k === home.sel;
    f.setAttribute('aria-selected', sel); f.style.zIndex = k + 1; f.classList.toggle('on', home.out && sel);
    f.setAttribute('aria-label', `${m.nom} : ${m.ligne}${f.dataset.extra || ''}${sel && home.out ? '. Sorti du bac, touche encore pour entrer' : ''}`);
  });
  $('#crate').setAttribute('aria-activedescendant', fans[home.sel].id);
  const m = MONDES[home.sel];
  $('#capT').textContent = m.nom; $('#capS').textContent = m.cap; $('#capGo').setAttribute('aria-label', 'Entrer dans ' + m.nom);
  placeTap(); listen(animate);
}
export function selectWorld(k, out = true) { home.sel = k; home.out = out; layBac(); }
function touch() { if (!home.touched) { home.touched = true; store.set('app.bacTouche', true); placeTap(); } }

function bindAccueil(view) {
  const crate = $('#crate', view);
  // carte Surprends-moi
  $('#hPlay', view).onclick = () => toggle();
  $('#hNext', view).onclick = () => next();
  $('#hLove', view).onclick = () => love();
  $('#hNope', view).onclick = () => nope();
  $('#hDiscB', view).onclick = e => current() && openFull(e.currentTarget);
  $('#hNow', view).addEventListener('click', e => { if (e.target.closest('#hRetry')) view.dispatchEvent(new CustomEvent('retry', { bubbles: true })); });
  $('#hHelp', view).onclick = () => openGuide();
  // pochettes
  $$('.fan', view).forEach((f, k) => f.addEventListener('click', () => { touch(); if (k === home.sel && home.out) entrer(); else { home.sel = k; home.out = true; layBac(); } }));
  $('#hLd', view).addEventListener('click', () => entrer());
  $('#hLd', view).addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); entrer(); } });
  $('#capGo', view).onclick = () => entrer();
  crate.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); touch(); home.sel = Math.max(0, Math.min(3, home.sel + d)); home.out = true; layBac(); }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (home.out) entrer(); else { home.out = true; layBac(); } }
  });
  // glisser à gauche / à droite : pochette voisine
  let x0 = null;
  crate.addEventListener('pointerdown', e => { x0 = e.clientX; });
  crate.addEventListener('pointerup', e => { if (x0 === null) return; const d = (e.clientX - x0) / scaleOf(); if (Math.abs(d) > 40) { touch(); home.sel = Math.max(0, Math.min(3, home.sel + (d < 0 ? 1 : -1))); home.out = true; layBac(); } x0 = null; });
  fitCrate(); layBac(false); paintNow(); if (home.rel != null) paintSticker(home.rel);
}
function entrer() {
  const fan = $$('.fan')[home.sel], from = home.out ? $('#hLd') : $('.pk', fan);
  if (!motion.reduced && home.out) { $('#hListen').classList.add('go'); setTimeout(() => $('#hListen')?.classList.remove('go'), 700); }
  entrerMonde(MONDES[home.sel].k, from);
}

addEventListener('resize', () => { fitCrate(); });
on('player', paintNow); on('rates', paintNow);
on('releases', n => paintSticker(n));
