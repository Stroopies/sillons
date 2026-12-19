// Démarrage de Sillons (nouvelle app) : premier écran immédiat, puis données en arrière-plan.
// Ordre : réglages → accueil dessiné (sans attendre le réseau) → file Surprends-moi (cache local d'abord) →
// connexion Spotify (retour de connexion, profil, likes) → nouvelles sorties → préchauffage de la prochaine file.
import { $, $$, idle, motion, esc } from './util.js?v=2026.12.18-66';
import { on, emit } from './events.js?v=2026.12.18-66';
import { store } from './store.js?v=2026.12.18-66';
import { P, setQueue, extend, next, prev, toggle, upcoming, setSource } from './player.js?v=2026.12.18-66';
import { spOn, meRefresh, syncLikes } from './spotify.js?v=2026.12.18-66';
import { proposerArtistes } from './ui/suggestions.js?v=2026.12.18-66';
import { initNuage } from './nuage.js?v=2026.12.18-66';
import { initSynchro } from './synchro.js?v=2026.12.18-66';
import { chargerIA } from './ia.js?v=2026.12.18-66';
import './suite.js?v=2026.12.18-66';
import './pochettes.js?v=2026.12.18-66';
import { cached, build } from './surprise.js?v=2026.12.18-66';
import { cachedCount, countReleases } from './releases.js?v=2026.12.18-66';
import { MONDES, MONDE } from './mondes/index.js?v=2026.12.18-66';
import { renderMonde } from './mondes/bientot.js?v=2026.12.18-66';
import { renderAccueil, paintNow, paintSticker, home } from './ui/accueil.js?v=2026.12.18-66';
import { renderProfil } from './ui/profil.js?v=2026.12.18-66';
import { initArtiste } from './ui/artiste.js?v=2026.12.18-66';
import { initLecteur, openFull, setBig } from './ui/lecteur.js?v=2026.12.18-66';
import { initPlatine } from './ui/platine.js?v=2026.12.18-66';
import { initDefile } from './ui/defile.js?v=2026.12.18-66';
import { initNuance, rate } from './ui/gestes.js?v=2026.12.18-66';
import { initCouches, openLayer, closeLayer, anyLayer, baseBarre } from './ui/couches.js?v=2026.12.18-66';
import { initGuide, openGuide, guideSeen } from './ui/guide.js?v=2026.12.18-66';
import { initPendules } from './ui/pendule.js?v=2026.12.18-66';
import { initDetails } from './ui/details.js?v=2026.12.18-66';
import { initInvites } from './ui/invites.js?v=2026.12.18-66';
import { stopTransition, passage, enEntree } from './ui/transition.js?v=2026.12.18-66';
import { toast } from './ui/toast.js?v=2026.12.18-66';
import { meDisc } from './ui/header.js?v=2026.12.18-66';
import { flush } from './rates.js?v=2026.12.18-66';
import { checkUpdate } from './ui/maj.js?v=2026.12.18-66';
import { t as _t, fr, tl } from './i18n.js?v=2026.12.18-66';

motion.apply(store.get('app.reduceMotion', false));
const desk = matchMedia('(min-width:1100px)');

// ---------------- les mondes, chargés à la demande (l'accueil s'affiche sans attendre leur code) ----------------
const CHARGE = {
  hier: () => import('./mondes/hier.js?v=2026.12.18-66').then(m => ({ render: m.renderHier, touche: m.hierKey })),
  ailleurs: () => import('./mondes/ailleurs.js?v=2026.12.18-66').then(m => ({ render: m.renderAilleurs, touche: m.ailleursKey })),
  aujourdhui: () => import('./mondes/aujourdhui.js?v=2026.12.18-66').then(m => ({ render: m.renderAujourdhui })),
  demain: () => import('./mondes/demain.js?v=2026.12.18-66').then(m => ({ render: m.renderDemain, touche: m.demainKey })),
};
const MOD = {}, EN_COURS = {};
const monde = k => EN_COURS[k] ??= CHARGE[k]().then(m => (MOD[k] = m));
// ---------------- routes (#/, #/hier, #/ailleurs, #/aujourdhui, #/demain, #/profil) ----------------
// couleur de la barre d'état du téléphone : celle du haut de chaque page (mesurée sur les écrans actuels)
const THEME_COLOR = { '': '#110C0F', hier: '#150E10', ailleurs: '#36302D', aujourdhui: '#110D11', demain: '#0A080E', profil: '#1E150E' };
let route = null;
baseBarre(() => route === 'hier' ? null : THEME_COLOR[route || ''] || null);
function focusTitre(k) { const h = $(`#${k === '' ? 'v-accueil' : MONDE[k] ? 'v-monde' : 'v-profil'} h1, #${k === '' ? 'v-accueil' : MONDE[k] ? 'v-monde' : 'v-profil'} h2`); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
function show(first) {
  const r = (location.hash.replace(/^#\/?/, '') || '').split('/')[0];
  const k = MONDE[r] ? r : r === 'profil' ? 'profil' : '';
  if (k === route) { if (location.hash.split('/')[2]) emit('lien-station', k); return; }   // lien partagé vers le monde déjà ouvert
  const prevR = route; route = k;
  if (!enEntree(k)) { stopTransition(); if (!first && prevR !== null) passage(k, THEME_COLOR[k]); }
  const A = $('#v-accueil'), M = $('#v-monde'), Pf = $('#v-profil');
  A.hidden = k !== ''; M.hidden = !MONDE[k]; Pf.hidden = k !== 'profil';
  if (CHARGE[k]) {
    if (MOD[k]) MOD[k].render(M);
    else { M.innerHTML = ''; monde(k).then(m => { if (route === k) { m.render(M); focusTitre(k); emit('monde-pret', k); } }).catch(() => { M.innerHTML = `<div class="m-err"><p>${_t("Ce monde n’a pas pu se charger. Vérifie ta connexion, puis réessaie.")}</p><button type="button" class="btn p" onclick="location.reload()">${_t("Réessayer")}</button></div>`; }); }
  }
  else if (MONDE[k]) { renderMonde(M, k); M.classList.add('enter'); setTimeout(() => M.classList.remove('enter'), 700); }
  if (k === 'profil') renderProfil(Pf);
  if (k === '') renderAccueil(A);
  document.body.dataset.route = k || 'accueil';
  document.title = (k === '' ? 'Sillons' : (MONDE[k]?.nom || _t("Profil")) + (" " + _t("· Sillons") + ""));
  if (k !== 'hier' && !anyLayer()) $('meta[name="theme-color"]').content = THEME_COLOR[k] || '#121016';
  for (const a of $$('#rail [data-r]')) { if (a.dataset.r === k) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (!first) { scrollTo(0, 0); focusTitre(k); }
  if (k !== '' && prevR === '' && !first) home.out = false;
  emit('route', k);
  if (MOD[k]) emit('monde-pret', k);   // monde déjà chargé : prêt tout de suite (sinon, à l'arrivée de son code)
}
addEventListener('hashchange', () => show(false));

// ---------------- rail (ordinateur) ----------------
function paintRail() {
  $('#railMondes').innerHTML = MONDES.map(m => `<a class="rl" href="#/${m.k}" data-r="${m.k}" title="${esc(m.nom)} : ${esc(m.ligne)} (${m.key.toUpperCase()})"><i class="dk ${m.dk}"></i><span>${esc(m.nom)}</span><kbd class="kb">${m.key.toUpperCase()}</kbd><span class="hint" aria-hidden="true">${esc(m.nom)}<small>${esc(m.ligne)}</small></span></a>`).join('');
  $('#railMe .rl-me').innerHTML = meDisc();
  if (!$('#railSrch')) $('#railMondes').insertAdjacentHTML('afterend', `<button type="button" class="rl rl-srch" id="railSrch" data-cherche-artiste title="${_t("Chercher un artiste, un titre ou un album")}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg><span>${_t("Chercher")}</span></button>`);
}
// la platine est un panneau fixe sur ordinateur, une fenêtre plein écran sur téléphone
function platine() {
  const f = $('#full');
  if (desk.matches) { f.setAttribute('role', 'complementary'); f.setAttribute('aria-label', _t("Platine")); f.removeAttribute('aria-modal'); if (f.classList.contains('on')) closeLayer(f); }
  else { f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', _t("Lecteur")); f.classList.remove('big'); }
}
desk.addEventListener('change', platine);

// ---------------- Surprends-moi ----------------
const CTX = { label: fr("Surprends-moi"), world: 'accueil' };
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
on('queue-end', () => toast(_t("Plus rien de neuf pour l’instant : change de réglage ou note quelques titres pour élargir.")));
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
  if (route === 'hier' && !e.shiftKey && MOD.hier?.touche(e)) { e.preventDefault(); return; }
  if (route === 'ailleurs' && !anyLayer() && MOD.ailleurs?.touche(e)) { e.preventDefault(); return; }
  if (route === 'demain' && !anyLayer() && MOD.demain?.touche(e)) { e.preventDefault(); return; }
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
  if (s === 'annule') toast(_t("Connexion Spotify annulée."));
  else if (s === 'refuse') toast(_t("Spotify refuse ce compte sur l’appli Sillons (limite de comptes). Passe par le Labo pour utiliser ton propre Client ID."), { err: true, ms: 9000 });
  else if (s) toast(_t("Connexion Spotify impossible. Réessaie depuis Profil › Comptes."), { err: true });
}

// ---------------- démarrage ----------------
function boot() {
  paintRail(); platine();
  initCouches(); initLecteur(); initPlatine(); initDefile(); initArtiste(); idle(() => chargerIA().catch(() => { }), 3000); setTimeout(initSynchro, 600); initNuage(); initNuance(); initGuide(); initPendules(); initInvites(); initDetails();
  show(true);
  spotifyReturn();
  const n = cachedCount(); if (n != null) paintSticker(n);
  lancerSurprise();
  if (spOn()) {
    if (store.get('spTok', null) && !store.get('spMe', null)) toast(_t("Spotify connecté. Choisis la source dans Profil › Écoute."));
    meRefresh().then(() => { paintRail(); if (route === '') renderAccueil($('#v-accueil')); });
    if (Date.now() - store.get('spLikesAt', 0) > 12 * 36e5) idle(() => syncLikes().catch(() => { }), 8000);
    // première connexion à Spotify : proposer des artistes à suivre (une fois, après le guide)
    const retour = store.get('app.retourSp', 0); if (retour) store.set('app.retourSp', null);
    if (retour && Date.now() - retour < 15 * 6e4) syncLikes().catch(() => { }).finally(() => proposerArtistes({}));   // Spotify vient d'être relié : likes d'abord, puis tes artistes
    else if (!store.get('app.suggestionsVues', 0)) setTimeout(() => { if (guideSeen()) proposerArtistes({ auto: true }); }, 6000);
  }
  idle(() => countReleases().catch(() => { }), 5000);
  setTimeout(() => idle(() => Object.keys(CHARGE).forEach(k => monde(k).catch(() => { })), 4000), 4000);   // les mondes se chargent en fond : y entrer reste instantané
  setTimeout(() => checkUpdate(true), 2500);
  // service worker : ouverture instantanée et appli disponible hors ligne (en ligne uniquement : https)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) navigator.serviceWorker.register('sw.js').catch(() => { });
  if (!guideSeen() && route === '') setTimeout(openGuide, motion.reduced ? 50 : 700);
}
on('spotify', () => paintRail());
addEventListener('pagehide', flush);
boot();
// onglet caché : les animations en boucle (disques, égaliseurs) s'arrêtent net (cf. disques.css, html.cache)
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('cache', document.hidden));
