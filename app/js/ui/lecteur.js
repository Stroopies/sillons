// Barre du bas (mini-lecteur) et lecteur plein écran (qui devient la « platine » sur ordinateur).
// La barre suit le titre, pas l'écran : elle prend la matière du monde du titre en cours.
import { $, $$, esc, ic, mmss, safeImg } from '../util.js?v=2026.12.18-61';
import { on } from '../events.js?v=2026.12.18-61';
import { P, current, upcoming, toggle, next, prev, play, setSource, audioEl, seekable, setVolume, volume } from '../player.js?v=2026.12.18-61';
import { getRate, profile, signalerIA } from '../rates.js?v=2026.12.18-61';
import { spOn, spDevices, spErrMsg } from '../spotify.js?v=2026.12.18-61';
import { session } from '../store.js?v=2026.12.18-61';
import { themeOf, MONDE } from '../mondes/index.js?v=2026.12.18-61';
import { love, nope, rate, openNuance } from './gestes.js?v=2026.12.18-61';
import { toast } from './toast.js?v=2026.12.18-61';
import { openLayer, closeLayer } from './couches.js?v=2026.12.18-61';
import { lienArtiste, boutonSuivre, basculerSuivi, avecLiens } from './artiste.js?v=2026.12.18-61';
import { on as on2 } from '../events.js?v=2026.12.18-61';
import { pochetteDe } from '../pochettes.js?v=2026.12.18-61';
import { t as _t, fr, tl } from '../i18n.js?v=2026.12.18-61';

/** Pose le disque seulement s'il change : recréer l'élément relancerait l'animation (saut de rotation). */
/** Pochette Spotify en 300 px pour l'étiquette du disque (le robot garde la vignette 64 px). */
export const grande = u => u ? u.replace('/ab67616d00004851', '/ab67616d00001e02').replace('/ab67616d00004851', '/ab67616d00001e02') : u;
export function poser(el, it) { if (!el) return; const k = (it?.key || '') + '|' + (it?.cover || '') + '|' + (it?.world || ''); if (el.dataset.k === k) return; el.dataset.k = k; el.innerHTML = discHtml(it, 'spin'); }
/** Disque d'un titre : l'étiquette porte la pochette (ou le motif du monde). */
export function discHtml(it, cls = '') {
  const img = grande(safeImg(it?.cover === null ? '' : it?.cover || pochetteDe(it))), w = it?.world && MONDE[it.world]; // cover: null = logo voulu (Surprends-moi de l'accueil)
  if (w && !img) return `<i class="dk ${w.dk} ${cls}"></i>`;
  return img ? `<i class="dk dk-cov ${cls}" style="--lc:url('${img}') center/cover no-repeat"></i>` : `<i class="dk dk-acc ${cls}"></i>`;
}
// le mini-lecteur ne rappelle plus « 30 s » à chaque titre : l'extrait est dit une fois, dans le grand lecteur
const srcLabel = () => profile.paused ? 'profil en pause' : P.src === 'spotify' ? 'Spotify' : '';
const longSrc = () => P.src === 'spotify' ? 'Spotify' + (P.device ? ' · ' + P.device : '') : _t("Extrait 30 s");
const LAB = { like: _t("J’aime"), meh: _t("Mitigé"), dislike: _t("J’aime pas") };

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
  const s = $('.src', m); s.textContent = srcLabel(); s.hidden = !s.textContent; s.className = 'src' + (P.src === 'spotify' ? ' sp' : '') + (profile.paused ? ' pz' : '');
  const lv = $('[data-g="love"]', m);
  lv.innerHTML = r === 'meh' ? ic('meh') : r === 'like' ? ic('heartFull') : ic('heart');
  lv.dataset.st = r === 'like' ? 'love' : r === 'meh' ? 'meh' : '';
  lv.setAttribute('aria-label', r === 'like' ? _t("J’aime (touche encore : Mitigé)") : r === 'meh' ? _t("Mitigé (touche pour nuancer)") : _t("J’aime"));
  lv.setAttribute('aria-pressed', r === 'like' || r === 'meh');
  const pl = $('[data-g="toggle"]', m); pl.innerHTML = ic(P.playing ? 'pause' : 'play'); pl.setAttribute('aria-label', P.playing ? _t("Pause") : _t("Lecture"));
  pl.classList.toggle('busy', P.loading);
  $('.open', m).setAttribute('aria-label', `${_t("{0} {1} : ouvrir le lecteur", [it.title, it.artists.join(', ')])}`);   // commence par le texte affiché (commande vocale)
}

// ---------------- plein écran / platine ----------------
// En-tête court : univers + source, sans répéter le titre ni l'artiste (ils sont juste en dessous).
const MONDE_NOM = { hier: _t("Hier"), ailleurs: _t("Ailleurs"), aujourdhui: _t("Aujourd’hui"), demain: _t("Demain") };
const KICK = { hier: _t("Sur les ondes"), ailleurs: _t("Vol en cours"), aujourdhui: _t("Ça joue"), demain: _t("Sur la route") };
const KIND = { sortie: _t("Les sorties"), chart: '' };
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, "'").trim();
function redites(it) { return [it?.title, ...(it?.artists || [])].map(norm).filter(x => x.length > 1); }
/** [univers, source] : « Aujourd’hui », « Les sorties ». */
export function enTete(ctx, it) {
  const bad = redites(it), w = MONDE_NOM[ctx?.world];
  let parts = tl(String(ctx?.label || '')).split(' · ').map(x => x.trim()).filter(x => { const n = norm(x); return n && !bad.some(b => n.includes(b) || b.includes(n)); });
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
function paintFull(it) {
  const f = $('#full'); if (!f) return;
  f.className = 'full ' + themeOf(it) + (P.playing ? '' : ' paused') + (f.classList.contains('on') ? ' on' : '') + (f.classList.contains('big') ? ' big' : '');
  const [u, src] = enTete(P.ctx, it);
  $('#fKick').textContent = KICK[P.ctx?.world] || _t("Ça joue");
  const c = $('#fCtx'); c.textContent = src ? `${u} · ${src}` : u; c.title = tl(P.ctx?.label || '');
  // étiquette de l'univers posée sur le disque (onglet « France, 1985 », tampon de la ville…) ; rien hors univers
  const st = $('#fStamp'); st.textContent = P.ctx?.world ? (src || u) : ''; st.hidden = !P.ctx?.world || !it;
  if (!it) { $('#fFolRow').innerHTML = ''; $('#fT').textContent = _t("Rien en lecture"); $('#fA').textContent = _t("Touche ▶ sur l’accueil pour lancer Surprends-moi."); $('#fWhy').textContent = ''; poser($('#fDisc'), null); return; }
  poser($('#fDisc'), it);
  $('#fT').textContent = it.title; $('#fT').title = it.title;
  $('#fA').innerHTML = it.artists.map((a, i) => lienArtiste(a, i === 0 ? { sp: it.spArtist || '', dz: it.dz || '' } : {})).join(', ');
  $('#fFolRow').innerHTML = it.artists[0] ? boutonSuivre({ nom: it.artists[0] }) : '';
  const fol = $('#fFolRow [data-suivre]'); if (fol) fol.setAttribute('aria-label', (fol.getAttribute('aria-pressed') === 'true' ? ("" + _t("Tu suis") + " ") : ("" + _t("Suivre") + " ")) + it.artists[0]);
  const ia = $('#fIA'); ia.hidden = !it.artists[0]; ia.setAttribute('aria-label', `${_t("Ce titre est fait par IA : ne plus jamais proposer {0}", [it.artists[0] || ''])}`);
  const w = pourquoi(it); $('#fWhy').innerHTML = avecLiens(w, it.whyArt); $('#fWhy').title = it.why || '';
  $('#fSrc').textContent = longSrc();
  const pl = $('#fPlay'); pl.innerHTML = ic(P.playing ? 'pause' : 'play'); pl.setAttribute('aria-label', P.playing ? _t("Pause") : _t("Lecture"));
  const r = getRate(it)?.r;
  for (const b of $$('#fRate button')) b.setAttribute('aria-pressed', b.dataset.r === r);
  $('#fWith').innerHTML = `${ic('spk')}<span>${P.src === 'spotify' ? 'Spotify' : _t("Extraits 30 s")}</span>`;
  $('#fWith').setAttribute('aria-label', `${_t("Écouter avec : {0}. Changer", [P.src === 'spotify' ? 'Spotify' : _t("extraits de 30 secondes")])}`);
  $('#fOther').setAttribute('aria-pressed', profile.paused); { const r = $('#pourAutre'); if (r) r.hidden = !profile.paused; }
  for (const b of $$('#fSrcSw button')) { b.setAttribute('aria-pressed', b.dataset.src === P.src); b.disabled = b.dataset.src === 'spotify' && !spOn(); }
  paintQueue();
}
function paintProgress() {
  const p = P.dur ? Math.min(100, P.t / P.dur * 100) : 0;
  $('#mini .ring')?.style.setProperty('--pg', p);
  $('#fDiscW')?.style.setProperty('--pg', p);
  const bar = $('#fBar'); if (bar) bar.style.setProperty('--pg', p);
  const a = $('#fT0'), b = $('#fT1'); if (a) a.textContent = mmss(P.t); if (b) b.textContent = P.dur ? mmss(P.dur) : '–:––';
  $('#fBarW')?.setAttribute('aria-valuenow', Math.round(p));
}

// ---------------- file d'attente ----------------
function queueHtml() {
  const L = upcoming(40);
  if (!L.length) return `<li class="q-empty">${_t("La file est vide. Surprends-moi en prépare une autre.")}</li>`;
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
    devs.innerHTML = `<p class="dev">${_t("Recherche de tes appareils Spotify…")}</p>`;
    try {
      const L = await spDevices(), cur = session.get('spDevice', null);
      devs.innerHTML = L.length ? `<p class="dev-h">${_t("Appareil")}</p>` + L.map(d => `<button type="button" class="dev-b" data-dev="${esc(d.id)}" aria-pressed="${cur ? cur === d.id : d.is_active}">${esc(d.name)} <small>${esc(d.type || '')}</small></button>`).join('')
        : `<p class="dev">${_t("Aucun appareil Spotify ouvert. Ouvre l’appli Spotify sur ton téléphone ou ton ordinateur.")}</p>`;
    } catch (e) { devs.innerHTML = `<p class="dev">${esc(spErrMsg(e))}</p>`; }
  }
}

export function initLecteur() {
  const mini = $('#mini'), full = $('#full');
  glisserPourFermer(full);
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
    else if (b.id === 'fShare') { partager(current()); return; }
    else if (b.id === 'fOther') { profile.paused = !profile.paused; session.set('other', profile.paused); toast(profile.paused ? _t("Pour quelqu’un d’autre : rien n’est appris pendant cette session.") : _t("Ton profil apprend de nouveau.")); paint(); }
    else if (b.dataset.src) setSource(b.dataset.src, false);
    else if (b.id === 'fBig') setBig();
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
  // « Pour un autre » : un rappel reste visible tant que Sillons n'apprend pas
  const rappel = document.createElement('div'); rappel.id = 'pourAutre'; rappel.className = 'pour-autre'; rappel.setAttribute('role', 'status'); rappel.hidden = true;
  rappel.innerHTML = `<span>${_t("Pour quelqu’un d’autre · Sillons n’apprend rien")}</span><button type="button">${_t("Arrêter")}</button>`;
  rappel.querySelector('button').onclick = () => { profile.paused = false; session.set('other', false); toast(_t("Ton profil apprend de nouveau.")); paint(); };
  document.body.appendChild(rappel);
  on('player', paint); on('rates', paint); on('pochettes', paint); on2('follows', paint); on('spotify', paint); on('progress', paintProgress);
  paint();
}
/** Partager le titre en cours : la feuille de partage du téléphone, sinon le lien copié. Le lien ouvre le titre chez
 *  Spotify (ou Deezer) ; le message invite à découvrir Sillons. */
export async function partager(it) {
  if (!it) return;
  const sp = it.spUri?.startsWith('spotify:track:') ? 'https://open.spotify.com/track/' + it.spUri.split(':')[2] : '';
  const dz = it.dz ? 'https://www.deezer.com/track/' + it.dz : (it.link || '');
  const lien = sp || dz || 'https://stroopies.github.io/sillons/';
  const texte = `${_t("« {0} » de {1}, découvert sur Sillons (stroopies.github.io/sillons)", [it.title, (it.artists || []).join(', ')])}`;
  try {
    if (navigator.share) { await navigator.share({ title: it.title, text: texte, url: lien }); return; }
    await navigator.clipboard.writeText(texte + ' ' + lien); toast(_t("Lien copié : colle-le où tu veux."));
  } catch (e) { if (e?.name !== 'AbortError') toast(_t("Partage impossible ici."), { err: true }); }
}
/** « Ce titre est fait par IA » : l'artiste est exclu partout (mémorisé), le titre passe ; on peut annuler. */
export function iaSignaler(it) {
  const nom = it.artists[0]; if (!nom) return;
  // action définitive : on demande d'abord confirmation
  toast(`${_t("{0} fait de la musique par IA ? Sillons ne le proposera plus jamais.", [nom])}`, { ms: 7000, actions: [{ label: _t("Oui, signaler"), fn: () => {
    signalerIA(nom, true); if (it === current()) next();
    toast(`${_t("{0} est signalé comme musique IA.", [nom])}`, { actions: [{ label: _t("Annuler"), fn: () => signalerIA(nom, false) }] });
  } }] });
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
export function openFull(from) { const f = $('#full'); if (matchMedia('(min-width:1100px)').matches) { setBig(); return; } openLayer(f, from); }
/** Ordinateur : platine « en grand » (F) ; Échap ou un changement d'écran la referment. */
export function setBig(on) {
  const f = $('#full'), b = $('#fBig'); if (!f) return;
  const v = on ?? !f.classList.contains('big'); f.classList.toggle('big', v);
  if (b) { b.textContent = v ? _t("Réduire (F)") : _t("En grand (F)"); b.setAttribute('aria-pressed', String(v)); b.setAttribute('aria-label', v ? _t("Réduire la platine (F ou Échap)") : _t("Platine en grand (F)")); }
}
addEventListener('hashchange', () => { if ($('#full')?.classList.contains('big')) setBig(false); });
export function closeFull() { closeLayer($('#full')); }
export { openNuance };

// volume (platine sur ordinateur)
{ const vol = document.getElementById('fVol'); if (vol) { vol.value = Math.round(volume() * 100); vol.addEventListener('input', () => setVolume(vol.value / 100)); } }
