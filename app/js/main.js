// Démarrage de Sillons (nouvelle app) : premier écran immédiat, puis données en arrière-plan.
// Ordre : réglages → accueil dessiné (sans attendre le réseau) → file Surprends-moi (cache local d'abord) →
// connexion Spotify (retour de connexion, profil, likes) → nouvelles sorties → préchauffage de la prochaine file.
import { $, $$, idle, motion, esc } from './util.js?v=2026.12.18-4';
import { on, emit } from './events.js?v=2026.12.18-4';
import { store } from './store.js?v=2026.12.18-4';
import { P, setQueue, extend, next, prev, toggle, upcoming, setSource } from './player.js?v=2026.12.18-4';
import { spOn, meRefresh, syncLikes } from './spotify.js?v=2026.12.18-4';
import { proposerArtistes } from './ui/suggestions.js?v=2026.12.18-4';
import { initNuage } from './nuage.js?v=2026.12.18-4';
import { initSynchro } from './synchro.js?v=2026.12.18-4';
import { chargerIA } from './ia.js?v=2026.12.18-4';
import './suite.js?v=2026.12.18-4';
import './pochettes.js?v=2026.12.18-4';
import { cached, build } from './surprise.js?v=2026.12.18-4';
import { cachedCount, countReleases } from './releases.js?v=2026.12.18-4';
import { MONDES, MONDE } from './mondes/index.js?v=2026.12.18-4';
import { renderMonde } from './mondes/bientot.js?v=2026.12.18-4';
import { renderAilleurs, ailleursKey } from './mondes/ailleurs.js?v=2026.12.18-4';
import { renderDemain, demainKey } from './mondes/demain.js?v=2026.12.18-4';
import { renderAujourdhui } from './mondes/aujourdhui.js?v=2026.12.18-4';
import { renderHier, hierKey } from './mondes/hier.js?v=2026.12.18-4';
import { renderAccueil, paintNow, paintSticker, home } from './ui/accueil.js?v=2026.12.18-4';
import { renderProfil } from './ui/profil.js?v=2026.12.18-4';
import { initArtiste } from './ui/artiste.js?v=2026.12.18-4';
import { initLecteur, openFull, setBig } from './ui/lecteur.js?v=2026.12.18-4';
import { initNuance, rate } from './ui/gestes.js?v=2026.12.18-4';
import { initCouches, openLayer, closeLayer, anyLayer, baseBarre } from './ui/couches.js?v=2026.12.18-4';
import { initGuide, openGuide, guideSeen } from './ui/guide.js?v=2026.12.18-4';
import { initPendules } from './ui/pendule.js?v=2026.12.18-4';
import { initDetails } from './ui/details.js?v=2026.12.18-4';
import { stopTransition, passage, enEntree } from './ui/transition.js?v=2026.12.18-4';
import { toast } from './ui/toast.js?v=2026.12.18-4';
import { meDisc } from './ui/header.js?v=2026.12.18-4';
import { flush } from './rates.js?v=2026.12.18-4';
import { checkUpdate } from './ui/maj.js?v=2026.12.18-4';

motion.apply(store.get('app.reduceMotion', false));
const desk = matchMedia('(min-width:1100px)');

// ---------------- routes (#/, #/hier, #/ailleurs, #/aujourdhui, #/demain, #/profil) ----------------
// couleur de la barre d'état du téléphone : celle du haut de chaque page (mesurée sur les écrans actuels)
const THEME_COLOR = { '': '#110C0F', hier: '#150E10', ailleurs: '#36302D', aujourdhui: '#110D11', demain: '#0A080E', profil: '#1E150E' };
let route = null;
baseBarre(() => route === 'hier' ? null : THEME_COLOR[route || ''] || null);
function show(first) {
  const r = (location.hash.replace(/^#\/?/, '') || '').split('/')[0];
  const k = MONDE[r] ? r : r === 'profil' ? 'profil' : '';
  if (k === route) return; const prevR = route; route = k;
  if (!enEntree(k)) { stopTransition(); if (!first && prevR !== null) passage(k, THEME_COLOR[k]); }
  const A = $('#v-accueil'), M = $('#v-monde'), Pf = $('#v-profil');
  A.hidden = k !== ''; M.hidden = !MONDE[k]; Pf.hidden = k !== 'profil';
  if (k === 'hier') renderHier(M);
  else if (k === 'ailleurs') renderAilleurs(M);
  else if (k === 'aujourdhui') renderAujourdhui(M);
  else if (k === 'demain') renderDemain(M);
  else if (MONDE[k]) { renderMonde(M, k); M.classList.add('enter'); setTimeout(() => M.classList.remove('enter'), 700); }
  if (k === 'profil') renderProfil(Pf);
  if (k === '') renderAccueil(A);
  document.body.dataset.route = k || 'accueil';
  document.title = (k === '' ? 'Sillons' : (MONDE[k]?.nom || 'Profil') + ' · Sillons');
  if (k !== 'hier' && !anyLayer()) $('meta[name="theme-color"]').content = THEME_COLOR[k] || '#121016';
  for (const a of $$('#rail [data-r]')) { if (a.dataset.r === k) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (!first) { scrollTo(0, 0); const h = $(`#${k === '' ? 'v-accueil' : MONDE[k] ? 'v-monde' : 'v-profil'} h1, #${k === '' ? 'v-accueil' : MONDE[k] ? 'v-monde' : 'v-profil'} h2`); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  if (k !== '' && prevR === '' && !first) home.out = false;
  emit('route', k);
}
addEventListener('hashchange', () => show(false));

// ---------------- rail (ordinateur) ----------------
function paintRail() {
  $('#railMondes').innerHTML = MONDES.map(m => `<a class="rl" href="#/${m.k}" data-r="${m.k}" title="${esc(m.nom)} : ${esc(m.ligne)} (${m.key.toUpperCase()})"><i class="dk ${m.dk}"></i><span>${esc(m.nom)}</span><kbd class="kb">${m.key.toUpperCase()}</kbd><span class="hint" aria-hidden="true">${esc(m.nom)}<small>${esc(m.ligne)}</small></span></a>`).join('');
  $('#railMe .rl-me').innerHTML = meDisc();
  if (!$('#railSrch')) $('#railMondes').insertAdjacentHTML('afterend', '<button type="button" class="rl rl-srch" id="railSrch" data-cherche-artiste title="Chercher un artiste"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg><span>Artiste</span></button>');
}
// la platine est un panneau fixe sur ordinateur, une fenêtre plein écran sur téléphone
function platine() {
  const f = $('#full');
  if (desk.matches) { f.setAttribute('role', 'complementary'); f.setAttribute('aria-label', 'Platine'); f.removeAttribute('aria-modal'); if (f.classList.contains('on')) closeLayer(f); }
  else { f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', 'Lecteur'); f.classList.remove('big'); }
}
desk.addEventListener('change', platine);

// ---------------- Surprends-moi ----------------
const CTX = { label: 'Surprends-moi', world: 'accueil' };
const canAuto = () => P.src === 'preview'; // jamais de lecture automatique sur l'appareil Spotify
let building = false;
async function lancerSurprise({ force = false } = {}) {
  if (building) return; building = true;
  try {
    const c = !force && cached();
    if (c) {
      setQueue(c, { ctx: CTX, autoplay: canAuto() }); home.state = 'ready'; paintNow();
      // préchauffe la file suivante en arrière-plan (pour la prochaine ouverture, et pour prolonger celle-ci)
      idle(() => build({ prio: 2 }).then(L => { if (upcoming(99).length < 15) extend(L); }).catch(() => { }), 4000);
      return;
    }
    home.state = 'loading'; paintNow();
    let started = false;
    const L = await build({ prio: 0, onPartial: L => { if (!L.length) return; if (!started) { started = true; setQueue(L, { ctx: CTX, autoplay: canAuto() }); } else extend(L); } });
    if (!L.length) throw new Error('Aucun titre');
    if (!started) setQueue(L, { ctx: CTX, autoplay: canAuto() }); else extend(L);
    home.state = 'ready'; paintNow();
  } catch (e) {
    if (!P.queue.length) { home.state = 'error'; paintNow(); }
  } finally { building = false; }
}
// fin de file : on en prépare une autre et on enchaîne
// fin de file : player.js a déjà demandé la suite à toutes les sources (voir suite.js) ; rien de neuf nulle part
on('queue-end', () => toast('Plus rien de neuf pour l’instant : change de réglage ou note quelques titres pour élargir.'));
document.addEventListener('retry', () => lancerSurprise({ force: true }));
document.addEventListener('click', e => { const b = e.target.closest('[data-act="surprise"]'); if (!b) return; if (!P.queue.length) lancerSurprise(); else toggle(); });

// ---------------- réseau ----------------
const net = ok => { $('#net').hidden = ok; };
addEventListener('offline', () => net(false));
addEventListener('online', () => { net(true); if (home.state === 'error') lancerSurprise({ force: true }); });
on('net', s => net(s.ok || navigator.onLine));
if (!navigator.onLine) net(false);

// ---------------- clavier (ordinateur) ----------------
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target, typing = t.closest?.('input,textarea,select,[contenteditable="true"]');
  if (typing) return;
  const onCtl = t.closest?.('button,a,[role="slider"],[role="tab"],[role="listbox"]');
  const k = e.key;
  if (k === ' ' && !onCtl) { e.preventDefault(); toggle(); return; }
  if (e.shiftKey && k === 'ArrowRight') { e.preventDefault(); next(); return; }
  if (e.shiftKey && k === 'ArrowLeft') { e.preventDefault(); prev(); return; }
  if (anyLayer() && k !== '?') return;
  if (route === 'hier' && !e.shiftKey && hierKey(e)) { e.preventDefault(); return; }
  if (route === 'ailleurs' && !anyLayer() && ailleursKey(e)) { e.preventDefault(); return; }
  if (route === 'demain' && !anyLayer() && demainKey(e)) { e.preventDefault(); return; }
  if (k === '1' || k === '2' || k === '3') { rate({ 1: 'dislike', 2: 'meh', 3: 'like' }[k]); return; }
  const m = MONDES.find(x => x.key === k.toLowerCase());
  if (m && !e.shiftKey) { location.hash = '#/' + m.k; return; }
  if (k === 'p' || k === 'P') { location.hash = '#/profil'; return; }
  if (k === 's' || k === 'S') { setSource(P.src === 'spotify' ? 'preview' : 'spotify', false); return; }
  if (k === 'f' || k === 'F') { openFull(); return; }
  if (k === '?') { openLayer($('#keys'), t); return; }
  if (k === 'Escape' && $('#full')?.classList.contains('big')) { setBig(false); return; }
  if (k === 'Escape' && route !== '') { location.hash = '#/'; }
});
$('#railKeys').addEventListener('click', e => openLayer($('#keys'), e.currentTarget));
$('#keys').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeLayer($('#keys')); });

// ---------------- retour de connexion Spotify (la racine renvoie ici avec ?spotify=…) ----------------
function spotifyReturn() {
  const q = new URLSearchParams(location.search), s = q.get('spotify');
  if (!s && !q.has('code')) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (s === 'annule') toast('Connexion Spotify annulée.');
  else if (s === 'refuse') toast('Spotify refuse ce compte sur l’appli Sillons (limite de comptes). Passe par le Labo pour utiliser ton propre Client ID.', { err: true, ms: 9000 });
  else if (s) toast('Connexion Spotify impossible. Réessaie depuis Profil › Comptes.', { err: true });
}

// ---------------- démarrage ----------------
function boot() {
  paintRail(); platine();
  initCouches(); initLecteur(); initArtiste(); idle(() => chargerIA().catch(() => { }), 3000); setTimeout(initSynchro, 600); initNuage(); initNuance(); initGuide(); initPendules(); initDetails();
  show(true);
  spotifyReturn();
  const n = cachedCount(); if (n != null) paintSticker(n);
  lancerSurprise();
  if (spOn()) {
    if (store.get('spTok', null) && !store.get('spMe', null)) toast('Spotify connecté. Choisis la source dans Profil › Écoute.');
    meRefresh().then(() => { paintRail(); if (route === '') renderAccueil($('#v-accueil')); });
    if (Date.now() - store.get('spLikesAt', 0) > 12 * 36e5) idle(() => syncLikes().catch(() => { }), 8000);
    // première connexion à Spotify : proposer des artistes à suivre (une fois, après le guide)
    const retour = store.get('app.retourSp', 0); if (retour) store.set('app.retourSp', null);
    if (retour && Date.now() - retour < 15 * 6e4) syncLikes().catch(() => { }).finally(() => proposerArtistes({}));   // Spotify vient d'être relié : likes d'abord, puis tes artistes
    else if (!store.get('app.suggestionsVues', 0)) setTimeout(() => { if (guideSeen()) proposerArtistes({ auto: true }); }, 6000);
  }
  idle(() => countReleases().catch(() => { }), 5000);
  setTimeout(() => checkUpdate(true), 2500);
  if (!guideSeen() && route === '') setTimeout(openGuide, motion.reduced ? 50 : 700);
}
on('spotify', () => paintRail());
addEventListener('pagehide', flush);
boot();
// onglet caché : les animations en boucle (disques, égaliseurs) s'arrêtent net (cf. disques.css, html.cache)
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('cache', document.hidden));
