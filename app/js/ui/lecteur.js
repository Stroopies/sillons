// Barre du bas (mini-lecteur) et lecteur plein écran (qui devient la « platine » sur ordinateur).
// La barre suit le titre, pas l'écran : elle prend la matière du monde du titre en cours.
import { $, $$, esc, ic, mmss, safeImg } from '../util.js?v=2026.12.17-11';
import { on } from '../events.js?v=2026.12.17-11';
import { P, current, upcoming, toggle, next, prev, play, setSource, audioEl, seekable, setVolume, volume } from '../player.js?v=2026.12.17-11';
import { getRate, profile, signalerIA } from '../rates.js?v=2026.12.17-11';
import { spOn, spDevices, spErrMsg } from '../spotify.js?v=2026.12.17-11';
import { session } from '../store.js?v=2026.12.17-11';
import { themeOf, MONDE } from '../mondes/index.js?v=2026.12.17-11';
import { love, nope, rate, openNuance } from './gestes.js?v=2026.12.17-11';
import { toast } from './toast.js?v=2026.12.17-11';
import { openLayer, closeLayer } from './couches.js?v=2026.12.17-11';
import { lienArtiste, boutonSuivre, basculerSuivi } from './artiste.js?v=2026.12.17-11';
import { on as on2 } from '../events.js?v=2026.12.17-11';

/** Pose le disque seulement s'il change : recréer l'élément relancerait l'animation (saut de rotation). */
export function poser(el, it) { if (!el) return; const k = (it?.key || '') + '|' + (it?.cover || '') + '|' + (it?.world || ''); if (el.dataset.k === k) return; el.dataset.k = k; el.innerHTML = discHtml(it, 'spin'); }
/** Disque d'un titre : l'étiquette porte la pochette (ou le motif du monde). */
export function discHtml(it, cls = '') {
  const img = safeImg(it?.cover), w = it?.world && MONDE[it.world];
  if (w && !img) return `<i class="dk ${w.dk} ${cls}"></i>`;
  return img ? `<i class="dk dk-cov ${cls}" style="--lc:url('${img}') center/cover no-repeat"></i>` : `<i class="dk dk-acc ${cls}"></i>`;
}
const srcLabel = () => profile.paused ? 'profil en pause' : P.src === 'spotify' ? 'Spotify' : '30 s';
const longSrc = () => P.src === 'spotify' ? 'Spotify' + (P.device ? ' · ' + P.device : '') : 'Extrait 30 s';
const LAB = { like: 'J’aime', meh: 'Mitigé', dislike: 'J’aime pas' };

// ---------------- barre du bas ----------------
function paintMini(it) {
  const m = $('#mini'); if (!m) return;
  m.hidden = !it;
  if (!it) return;
  m.className = 'mini ' + themeOf(it) + (P.playing ? '' : ' paused');
  const r = getRate(it)?.r;
  poser($('.ring', m), it);
  $('.tx b', m).textContent = it.title;
  $('.tx em', m).textContent = it.artists.join(', ');
  const s = $('.src', m); s.textContent = srcLabel(); s.className = 'src' + (P.src === 'spotify' ? ' sp' : '') + (profile.paused ? ' pz' : '');
  const lv = $('[data-g="love"]', m);
  lv.innerHTML = r === 'meh' ? ic('meh') : r === 'like' ? ic('heartFull') : ic('heart');
  lv.dataset.st = r === 'like' ? 'love' : r === 'meh' ? 'meh' : '';
  lv.setAttribute('aria-label', r === 'like' ? 'J’aime (touche encore : Mitigé)' : r === 'meh' ? 'Mitigé (touche pour nuancer)' : 'J’aime');
  lv.setAttribute('aria-pressed', r === 'like' || r === 'meh');
  const pl = $('[data-g="toggle"]', m); pl.innerHTML = ic(P.playing ? 'pause' : 'play'); pl.setAttribute('aria-label', P.playing ? 'Pause' : 'Lecture');
  pl.classList.toggle('busy', P.loading);
  $('.open', m).setAttribute('aria-label', `Ouvrir le lecteur : ${it.title}, ${it.artists.join(', ')}`);
}

// ---------------- plein écran / platine ----------------
// En-tête court : univers + source, sans répéter le titre ni l'artiste (ils sont juste en dessous).
const MONDE_NOM = { hier: 'Hier', ailleurs: 'Ailleurs', aujourdhui: 'Aujourd’hui', demain: 'Demain' };
const KICK = { hier: 'Sur les ondes', ailleurs: 'Vol en cours', aujourdhui: 'Ça joue', demain: 'Sur la route' };
const KIND = { sortie: 'Les sorties', chart: '' };
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'").trim();
function redites(it) { return [it?.title, ...(it?.artists || [])].map(norm).filter(x => x.length > 1); }
/** [univers, source] : « Aujourd’hui », « Les sorties ». */
export function enTete(ctx, it) {
  const bad = redites(it), w = MONDE_NOM[ctx?.world];
  let parts = String(ctx?.label || '').split(' · ').map(x => x.trim()).filter(x => { const n = norm(x); return n && !bad.some(b => n.includes(b) || b.includes(n)); });
  if (w && norm(parts[0]) === norm(w)) parts.shift();
  if (!parts.length && KIND[ctx?.kind]) parts = [KIND[ctx.kind]];
  if (!w) return [parts.shift() || 'Sillons', parts.join(' · ')];
  return [w, parts.join(' · ')];
}
/** Contexte sans redite : « Single « titre (live…) » · sorti hier » → « Single · sorti hier ». */
function pourquoi(it) {
  const bad = redites(it);
  return String(it.why || '').replace(/\s*«\s*([^»]*)»\s*/g, (m, q) => bad.some(b => norm(q).includes(b)) ? ' ' : m)
    .replace(/\s{2,}/g, ' ').replace(/^\s*·\s*|\s*·\s*$/g, '').trim();
}
// ---------------- l'objet de chaque univers (décor : aria-hidden, le sens est porté par les vrais contrôles) ----------------
const pad = n => String(n).padStart(2, '0');
const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const DECENNIE = ['années 50', 'années 60', 'années 70', 'années 80', 'années 90', 'années 2000', 'années 2010'];
const STATIONS = ['Paris', 'Luxembourg', 'Monte-Carlo', 'Londres', 'Bruxelles'];
const LIGNES = '<i class="gl"></i>'.repeat(9);
function decor(it) {
  const d = $('#fDeco'), sc = $('#fSc'); if (!d || !sc) return;
  const w = it?.world || 'acc', [u, src] = enTete(P.ctx, it), h = hash(it?.key || it?.title || 'x');
  const k = [w, it?.era, it?.key, P.i, P.ctx?.label].join('|'); if (d.dataset.k === k) return; d.dataset.k = k;
  let D = '', S = '';
  if (w === 'hier') {
    const e = +it.era || 0, an = P.ctx?.y || '';
    D = `<i class="rg"></i><i class="rair">On air</i><i class="rplate"><b>Sillons</b><small>${esc(an ? 'Modèle ' + an : DECENNIE[e] || '')}</small></i>`;
    S = `<span class="fm"><em>FM</em>${[88, 92, 96, 100, 104, 108].map(x => `<b>${x}</b>`).join('')}<em>MHz</em></span>` + (e < 3 ? `<span class="po">${STATIONS.map(x => `<b>${x}</b>`).join('')}</span>` : '<span class="st"><em>Stéréo</em><em>Tuner</em><em>Auto</em></span>');
  } else if (w === 'ailleurs') {
    const ville = src || 'Ailleurs', lb = 'ABCDEF';
    D = `<i class="bp-h"><b>Sillons Air</b><span>Carte d’embarquement</span></i>
      <i class="bp-f"><span><small>Vol</small><b>SL ${100 + h % 900}</b></span><span><small>Porte</small><b>${lb[h % 6]}${1 + h % 24}</b></span><span><small>Siège</small><b>${pad((P.i || 0) + 1)}${lb[(h >> 3) % 6]}</b></span><span><small>Vers</small><b>${esc(ville)}</b></span></i>`;
    S = `<b>Ici</b><b>${esc((P.ctx?.iso || ville.slice(0, 3)).toUpperCase())}</b>`;
  } else if (w === 'aujourdhui') {
    const t = new Date(), n = Math.floor((t - new Date(2024, 0, 1)) / 864e5);
    const jour = t.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    D = `<i class="np-m">Le Quotidien Sillons</i><i class="np-d"><span>${esc(jour)}</span><span>N° ${n}</span></i>
      <i class="np-c"><b>À la une</b><em>${esc(src || 'Édition du jour')}</em>${LIGNES}</i>`;
  } else if (w === 'demain') {
    D = `<i class="sky"></i><i class="flr"><i class="grd"></i></i>
      <i class="hud tl"><small>Fréquence</small><b>${esc(src || 'Demain')}</b></i><i class="hud tr"><small>Piste</small><b>${pad((P.i || 0) + 1)}</b></i>
      <i class="hud bl"><small>Reste</small><b id="fRest">–:––</b></i><i class="hud br"><small>Signal</small><b class="sig"><i></i><i></i><i></i><i></i><i></i></b></i>`;
  }
  d.innerHTML = D; sc.innerHTML = S;
}
/** Le cadre de l'objet (poste, carte d'embarquement, page, console) va du haut jusqu'aux commandes. */
function fitObj() {
  const f = $('#full'), o = $('#fObj'); if (!f || !o) return;
  const m = $('.fmain', f), c = $('.ctl', f); if (!m || !c) return;
  o.style.height = Math.max(0, Math.round(c.getBoundingClientRect().bottom - m.getBoundingClientRect().top + 10)) + 'px';
}
function paintFull(it) {
  const f = $('#full'); if (!f) return;
  f.className = 'full ' + themeOf(it) + (P.playing ? '' : ' paused') + (f.classList.contains('on') ? ' on' : '') + (f.classList.contains('big') ? ' big' : '');
  const [u, src] = enTete(P.ctx, it);
  $('#fKick').textContent = KICK[P.ctx?.world] || 'Ça joue';
  const c = $('#fCtx'); c.textContent = src ? `${u} · ${src}` : u; c.title = P.ctx?.label || '';
  $('#fStamp').textContent = src || u;
  const cov = safeImg(it?.cover), img = $('#fCov'), art = $('#fArt');
  if (img.dataset.src !== (cov || '')) { img.dataset.src = cov || ''; if (cov) { img.onerror = () => art.classList.add('nocov'); img.src = cov; } else img.removeAttribute('src'); }
  art.classList.toggle('nocov', !cov);
  if (!it) { $('#fFolRow').innerHTML = ''; $('#fT').textContent = 'Rien en lecture'; $('#fA').textContent = 'Touche ▶ sur l’accueil pour lancer Surprends-moi.'; $('#fWhy').textContent = ''; poser($('#fDisc'), null); return; }
  poser($('#fDisc'), it);
  $('#fT').textContent = it.title; $('#fT').title = it.title;
  $('#fA').innerHTML = it.artists.map((a, i) => lienArtiste(a, i === 0 ? { sp: it.spArtist || '', dz: it.dz || '' } : {})).join(', ');
  $('#fFolRow').innerHTML = it.artists[0] ? boutonSuivre({ nom: it.artists[0] }) : '';
  const fol = $('#fFolRow [data-suivre]'); if (fol) fol.setAttribute('aria-label', (fol.getAttribute('aria-pressed') === 'true' ? 'Tu suis ' : 'Suivre ') + it.artists[0]);
  const ia = $('#fIA'); ia.hidden = !it.artists[0]; ia.setAttribute('aria-label', `Ce titre est fait par IA : ne plus jamais proposer ${it.artists[0] || ''}`);
  const w = pourquoi(it); $('#fWhy').textContent = w; $('#fWhy').title = it.why || '';
  $('#fSrc').textContent = longSrc();
  const pl = $('#fPlay'); pl.innerHTML = ic(P.playing ? 'pause' : 'play'); pl.setAttribute('aria-label', P.playing ? 'Pause' : 'Lecture');
  const r = getRate(it)?.r;
  for (const b of $$('#fRate button')) b.setAttribute('aria-pressed', b.dataset.r === r);
  f.classList.toggle('lk', r === 'like');
  decor(it); requestAnimationFrame(fitObj);
  $('#fWith').innerHTML = `${ic('spk')}<span>${P.src === 'spotify' ? 'Spotify' : 'Extraits 30 s'}</span>`;
  $('#fWith').setAttribute('aria-label', `Écouter avec : ${P.src === 'spotify' ? 'Spotify' : 'extraits de 30 secondes'}. Changer`);
  $('#fOther').setAttribute('aria-pressed', profile.paused);
  for (const b of $$('#fSrcSw button')) { b.setAttribute('aria-pressed', b.dataset.src === P.src); b.disabled = b.dataset.src === 'spotify' && !spOn(); }
  paintQueue();
}
function paintProgress() {
  const p = P.dur ? Math.min(100, P.t / P.dur * 100) : 0;
  $('#mini .ring')?.style.setProperty('--p', p);
  $('#fDiscW')?.style.setProperty('--p', p);
  $('#full .fmain')?.style.setProperty('--p', p.toFixed(1));
  const rest = $('#fRest'); if (rest) rest.textContent = P.dur ? '−' + mmss(Math.max(0, P.dur - P.t)) : '–:––';
  const bar = $('#fBar'); if (bar) bar.style.setProperty('--p', p);
  const a = $('#fT0'), b = $('#fT1'); if (a) a.textContent = mmss(P.t); if (b) b.textContent = P.dur ? mmss(P.dur) : '–:––';
  $('#fBarW')?.setAttribute('aria-valuenow', Math.round(p));
}

// ---------------- file d'attente ----------------
function queueHtml() {
  const L = upcoming(40);
  if (!L.length) return '<li class="q-empty">La file est vide. Surprends-moi en prépare une autre.</li>';
  return L.map((it, k) => { const r = getRate(it)?.r; return `<li><button type="button" class="q-it" data-q="${P.i + 1 + k}">${discHtml(it)}<span class="q-tx"><b>${esc(it.title)}</b><span>${esc(it.artists.join(', '))}</span></span><em>${r ? LAB[r] : ''}</em></button></li>`; }).join('');
}
function paintQueue() { const h = queueHtml(); for (const ul of $$('.qlist')) if (ul.dataset.h !== h) { ul.innerHTML = h; ul.dataset.h = h; } }

function paint() { const it = current(); paintMini(it); paintFull(it); paintProgress(); }

// ---------------- feuilles : source et file ----------------
async function openSource(from) {
  const sh = $('#shSrc');
  const devs = $('#shDevs'); devs.innerHTML = '';
  for (const b of $$('.opt', sh)) { b.setAttribute('aria-checked', b.dataset.src === P.src); b.disabled = b.dataset.src === 'spotify' && !spOn(); }
  $('#shSpNo').hidden = spOn();
  openLayer(sh, from);
  if (spOn()) {
    devs.innerHTML = '<p class="dev">Recherche de tes appareils Spotify…</p>';
    try {
      const L = await spDevices(), cur = session.get('spDevice', null);
      devs.innerHTML = L.length ? '<p class="dev-h">Appareil</p>' + L.map(d => `<button type="button" class="dev-b" data-dev="${esc(d.id)}" aria-pressed="${cur ? cur === d.id : d.is_active}">${esc(d.name)} <small>${esc(d.type || '')}</small></button>`).join('')
        : '<p class="dev">Aucun appareil Spotify ouvert. Ouvre l’appli Spotify sur ton téléphone ou ton ordinateur.</p>';
    } catch (e) { devs.innerHTML = `<p class="dev">${esc(spErrMsg(e))}</p>`; }
  }
}

export function initLecteur() {
  const mini = $('#mini'), full = $('#full');
  glisserPourFermer(full);
  if (window.ResizeObserver) new ResizeObserver(fitObj).observe($('.fmain', full));
  // barre du bas
  mini.addEventListener('click', e => {
    const g = e.target.closest('[data-g]')?.dataset.g;
    if (g === 'love') love(); else if (g === 'nope') nope(); else if (g === 'toggle') toggle();
    else if (e.target.closest('.open')) openFull(e.target.closest('.open'));
  });
  // glisser la barre vers le haut ouvre aussi le plein écran (geste doublé par le toucher)
  let y0 = null; mini.addEventListener('pointerdown', e => { y0 = e.clientY; }); mini.addEventListener('pointerup', e => { if (y0 != null && y0 - e.clientY > 40) openFull(); y0 = null; });
  // plein écran
  full.addEventListener('click', e => {
    if (Date.now() - (+full.dataset.glisse || 0) < 400) { e.stopPropagation(); e.preventDefault(); return; }
    const b = e.target.closest('button,[data-q]'); if (!b) return;
    if (b.hasAttribute('data-ia')) { const it = current(); if (it) iaSignaler(it); return; }
    if (b.hasAttribute('data-suivre')) { const it = current(); if (it) basculerSuivi({ nom: it.artists[0], spId: it.spArtist || null, dzTrack: it.dz || null }, b); return; }
    if (b.id === 'fClose') closeFull();
    else if (b.id === 'fPlay') toggle();
    else if (b.id === 'fNext') next();
    else if (b.id === 'fPrev') prev();
    else if (b.dataset.r) rate(b.dataset.r);
    else if (b.id === 'fWith') openSource(b);
    else if (b.id === 'fQueue' || b.id === 'fQBtn') openLayer($('#shQ'), b);
    else if (b.id === 'fOther') { profile.paused = !profile.paused; session.set('other', profile.paused); toast(profile.paused ? 'Pour quelqu’un d’autre : rien n’est appris pendant cette session.' : 'Ton profil apprend de nouveau.'); paint(); }
    else if (b.dataset.src) setSource(b.dataset.src, false);
    else if (b.id === 'fBig') full.classList.toggle('big');
    else if (b.dataset.q) play(+b.dataset.q);
  });
  // barre de temps : cliquable et glissable (extrait 30 s ou Spotify)
  seekable($('#fBarW'));
  // feuille « Écouter avec »
  $('#shSrc').addEventListener('click', e => {
    const o = e.target.closest('.opt'); if (o && !o.disabled) { setSource(o.dataset.src, false); for (const b of $$('#shSrc .opt')) b.setAttribute('aria-checked', b.dataset.src === P.src); if (o.dataset.src === 'spotify') openSource(); return; }
    const d = e.target.closest('[data-dev]'); if (d) { session.set('spDevice', d.dataset.dev); for (const b of $$('#shDevs [data-dev]')) b.setAttribute('aria-pressed', b === d); if (P.src === 'spotify' && P.playing) play(P.i); return; }
    if (e.target.closest('[data-close]')) closeLayer($('#shSrc'));
  });
  $('#shQ').addEventListener('click', e => { const q = e.target.closest('[data-q]'); if (q) { play(+q.dataset.q); closeLayer($('#shQ')); } else if (e.target.closest('[data-close]')) closeLayer($('#shQ')); });
  $('#platQ').addEventListener('click', e => { const q = e.target.closest('[data-q]'); if (q) play(+q.dataset.q); });
  profile.paused = !!session.get('other', false);
  on('player', paint); on('rates', paint); on2('follows', paint); on('spotify', paint); on('progress', paintProgress);
  paint();
}
/** « Ce titre est fait par IA » : l'artiste est exclu partout (mémorisé), le titre passe ; on peut annuler. */
export function iaSignaler(it) {
  const nom = it.artists[0]; if (!nom) return;
  signalerIA(nom, true); if (it === current()) next();
  toast(`${nom} est marqué comme musique IA : plus jamais proposé.`, { actions: [{ label: 'Annuler', fn: () => signalerIA(nom, false) }] });
}
/** Téléphone : glisser l'en-tête ou la pochette vers le bas ferme le lecteur (transform seulement). */
function glisserPourFermer(full) {
  let y0 = null, dy = 0, t0 = 0, id = null;
  const fin = () => { full.style.transform = ''; full.style.transition = ''; full.classList.remove('drag'); y0 = null; };
  full.addEventListener('pointerdown', e => {
    if (matchMedia('(min-width:1100px)').matches || !full.classList.contains('on') || !e.target.closest('.fh,.fart,.ft') || e.target.closest('[data-artiste],[data-suivre]')) return;
    y0 = e.clientY; dy = 0; t0 = performance.now(); id = e.pointerId;
  });
  full.addEventListener('pointermove', e => {
    if (y0 == null || e.pointerId !== id) return;
    dy = Math.max(0, e.clientY - y0); if (dy < 6) return;
    if (!full.classList.contains('drag')) { full.classList.add('drag'); try { full.setPointerCapture(id); } catch (_) {} }
    full.style.transition = 'none'; full.style.transform = `translateY(${dy}px)`;
  });
  const up = e => {
    if (y0 == null || e.pointerId !== id) return;
    const v = dy / Math.max(1, performance.now() - t0), go = dy > 120 || (dy > 40 && v > .6), drag = full.classList.contains('drag');
    if (drag) full.dataset.glisse = Date.now();   // le clic qui suit un glissé ne compte pas
    full.style.transition = ''; full.style.transform = '';
    if (go) closeFull();
    fin();
  };
  full.addEventListener('pointerup', up); full.addEventListener('pointercancel', e => { if (e.pointerId === id) fin(); });
}
export function openFull(from) { const f = $('#full'); if (matchMedia('(min-width:1100px)').matches) { f.classList.toggle('big'); return; } openLayer(f, from); }
export function closeFull() { closeLayer($('#full')); }
export { openNuance };

// volume (platine sur ordinateur)
{ const vol = document.getElementById('fVol'); if (vol) { vol.value = Math.round(volume() * 100); vol.addEventListener('input', () => setVolume(vol.value / 100)); } }
