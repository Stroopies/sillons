// Guides : projecteur sur la vraie interface et bulle d'explication.
// - Accueil (premier lancement) : six étapes, la dernière propose Spotify (assistant de clé) et la synchro Google.
// - Chaque monde : quelques étapes à la première entrée (app.guideMondes, synchronisé).
// « Passer » toujours visible, Échap ferme ; se revoit avec le « ? » de l'accueil et dans Profil › Réglages.
import { $, $$, esc, motion } from '../util.js?v=2026.12.21-7';
import { store } from '../store.js?v=2026.12.21-7';
import { on } from '../events.js?v=2026.12.21-7';
import { MONDES } from '../mondes/index.js?v=2026.12.21-7';
import { openLayer, closeLayer } from './couches.js?v=2026.12.21-7';
import { ouvrirCle } from './cle.js?v=2026.12.21-7';
import { spOn } from '../spotify.js?v=2026.12.21-7';
import { NU, connecter as nuConnecter } from '../nuage.js?v=2026.12.21-7';
import { t as _t } from '../i18n.js?v=2026.12.21-7';
const replierJournal = () => import('../mondes/aujourdhui.js?v=2026.12.21-7').then(m => m.replierJournal());

/** Premier élément visible parmi des sélecteurs (le rail sur ordinateur, l'en-tête sur téléphone…). */
const vis = (...sel) => { for (const s of sel) for (const e of $$(s)) { const r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden') return e; } return null; };

const grand = () => matchMedia('(min-width:1100px)').matches;   // ordinateur : platine à droite
const ok = b => b ? `<em class="g-ok">${_t("✓ fait</em>")}` : '';
const optG = () => `<button type="button" class="g-opt" data-g="gg"${NU.user ? ' disabled' : ''}><span class="g-ic gg">G</span><span class="g-t"><b>${NU.user ? _t("Synchro Google active") : _t("Continuer avec Google")}</b><span>${NU.user ? esc(NU.user.email || NU.user.nom || _t("Connecté")) : _t("Un clic, avec ton compte Google")}</span></span>${ok(!!NU.user)}</button>`;
const optS = () => `<button type="button" class="g-opt" data-g="sp"${spOn() ? ' disabled' : ''}><span class="g-ic sp">♫</span><span class="g-t"><b>${spOn() ? _t("Spotify relié") : _t("Relier Spotify")}</b><span>${spOn() ? _t("Titres entiers et likes") : _t("Un assistant t’accompagne · 5 min")}</span></span>${ok(spOn())}</button>`;

const ACCUEIL = [
  { el: () => null, k: _t('Bienvenue'), h: _t("Bienvenue dans Sillons."), b: `<p>${_t("Sillons te fait découvrir la musique autrement : par époque, par pays, par l’actualité du jour, et vers des artistes que tu ne connais pas encore.")}</p><p style="margin-top:8px">${_t("Tout est réel : de vrais titres, de vrais classements, mis à jour chaque jour.")}</p>` },
  { el: () => vis('#hMondes'), k: _t('Quatre mondes'), h: _t("Quatre façons de découvrir."), b: () => '<ul>' + MONDES.map(m => `<li><i class="dk ${m.dk}"></i><span><b>${esc(m.nom)}</b> · ${esc(m.guide)}</span></li>`).join('') + `</ul><p style="margin-top:8px">${_t("Touche un monde pour y entrer : un guide t’y attend la première fois.")}</p>` },
  { el: () => vis('#hHub'), k: _t('Surprends-moi'), h: _t("Et si tu ne sais pas quoi écouter…"), b: `<p>${_t("Le disque au centre, c’est <b>Surprends-moi</b> : un peu des quatre mondes, choisi pour toi. Touche-le pour lancer ou mettre en pause.")}</p>`, tap: true },
  { el: () => vis('#hNow .ctl', '#hNow', '#mini'), k: _t('Tes goûts'), h: _t("Garde, écarte."), b: `<p class="g-chs">${_t('<span class="g-ch"><i>♥</i> J’aime</span> garde le titre dans tes J’aime.')}</p><p class="g-chs">${_t('<span class="g-ch"><i>⊘</i> J’aime pas</span> l’écarte pour de bon : il ne reviendra plus.')}</p><p style="margin-top:8px">${_t("Chaque geste affine ce que Sillons te propose, dans les quatre mondes.")}</p>` },
  { el: () => vis('#hRac'), k: _t('Tes sillons'), h: _t("Tes sources, en un geste."), b: `<p>${_t("Ce que tu lances le plus (une radio d’Hier, un pays, un Top 50, une playlist) se grave ici. « Reprendre » repart du titre où tu t’étais arrêté.")}</p>` },
  { el: () => vis('#railMe', '.H a.me-btn', 'a.me-btn'), k: _t('Ton profil'), h: _t("Ta face B."), b: `<p>${_t("Tes J’aime, tes artistes suivis, tes playlists, et tous les réglages. Les guides se revoient aussi d’ici.")}</p>` },
  { el: () => null, k: _t('Ton compte'), h: _t("Dernier réglage."), fin: true, nx: _t("Aller à mon profil"), b: `<p>${_t("On passe dans ton profil pour préparer ton compte :")}</p><ul class="g-ul"><li>${_t("<b>Google</b> : sans compte, tout reste sur cet appareil (change de téléphone ou vide ton navigateur, et tes J’aime disparaissent). Avec, tout est sauvegardé et identique sur ton téléphone et ton ordinateur.")}</li><li>${_t("<b>Spotify</b> : les titres en entier, et tes likes pour construire ton profil.")}</li></ul><p style="margin-top:8px">${_t("Les deux sont facultatifs.")}</p>`,
    apres: () => { location.hash = '#/profil'; setTimeout(() => lancer(PROFIL), 900); } },
];
const PROFIL = [
  { el: () => vis('#nuIn', '#accG'), k: _t('Ton compte'), h: _t("Synchro Google."), fin: true, b: () => `<p>${_t("Sans compte, tes J’aime, tes artistes suivis et ta progression ne vivent que sur cet appareil : un nouveau téléphone ou un navigateur vidé, et tout est perdu.")}</p><p style="margin-top:8px">${_t("Avec Google, tout est <b>sauvegardé</b> et <b>synchronisé</b> : commence sur ton téléphone, continue sur ton ordinateur. Sillons ne lit que ton nom et ta photo.")}</p>${optG()}` },
  { el: () => vis('#spIn', '#accS'), k: _t('Ton compte'), h: _t("Spotify."), fin: true, nx: _t("Terminé"), b: () => `<p>${_t("Relie ton compte Spotify pour écouter les titres en entier et importer tes likes. Ensuite, Sillons te propose des artistes à suivre.")}</p>${optS()}` },
];

// Mondes : pret() dit quand l'écran est prêt à être expliqué (ex. Ailleurs : une fois le tableau des départs refermé).
const MONDE = {
  hier: { pret: () => !!vis('#hStage'), etapes: [
    { el: () => null, k: _t('Hier'), h: _t("Une radio qui remonte le temps."), b: `<p>${_t("Choisis une année et un pays : Sillons te passe les tubes qui tournaient à la radio là-bas, à ce moment-là. De 1950 à aujourd’hui, chaque époque a son disque, son décor et sa typo.")}</p><p style="margin-top:8px">${_t("C’est la radio de l’époque : des artistes du pays, mais aussi les tubes étrangers qui y passaient. Pour découvrir les artistes d’un pays, va plutôt dans <b>Ailleurs</b>.")}</p>` },
    { el: () => vis('#hStage'), k: _t('Hier'), h: _t("Choisis l’année."), b: `<p>${_t("Fais tourner le disque, ou glisse sur la frise juste en dessous. Les flèches avancent d’un an.")}</p>` },
    { el: () => vis('#hGlass'), k: _t('Hier'), h: _t("Puis le pays."), b: `<p>${_t("Les flèches changent de station. La <b>loupe</b> ouvre l’annuaire : tous les pays par continent, et tes dernières stations.")}</p>` },
    { el: () => vis('#hGo'), k: _t('Hier'), h: _t("Et écoute."), b: `<p>${_t("La radio de ce pays, cette année-là. Le programme défile tout seul ; ce que tu lances se grave dans Tes sillons, sur l’accueil.")}</p>` },
    { el: () => grand() ? vis('#full', '#fRate') : vis('#mini', '#fBar'), k: _t('Hier'), h: _t("Comme partout."), b: () => grand() ? `<p>${_t("À droite, la platine : <b>J’aime</b> garde un titre, <b>J’aime pas</b> l’écarte. En dessous, la file d’attente ; touche l’artiste pour ouvrir sa fiche.")}</p>` : `<p class="g-chs">${_t('<span class="g-ch"><i>♥</i> J’aime</span> garde un titre, <span class="g-ch"><i>⊘</i> J’aime pas</span> l’écarte.')}</p><p style="margin-top:8px">${_t("Touche le lecteur pour l’ouvrir en grand : file d’attente et fiche de l’artiste.")}</p>` },
  ] },
  ailleurs: { pret: () => !$('.ail-sheet.on') && !!vis('#aDeck .pc'), etapes: [
    { el: () => null, k: _t('Ailleurs'), h: _t("Un voyage en musique."), b: `<p>${_t("Choisis une destination : la station du pays joue sans fin, avec l’heure et le temps qu’il fait là-bas.")}</p><p style="margin-top:8px">${_t("À la différence d’<b>Hier</b>, qui rejoue la radio d’une époque (tubes étrangers compris), ici ne passent que des <b>artistes du pays</b>, d’hier et d’aujourd’hui : de quoi découvrir sa scène.")}</p>` },
    { el: () => vis('#aDeck'), k: _t('Ailleurs'), h: _t("Une carte postale par titre."), b: `<p>${_t("<b>Retourner</b> montre le verso de la carte, <b>Passer</b> va à la carte suivante.")}</p>` },
    { el: () => vis('#aKeep'), k: _t('Ailleurs'), h: _t("Garde tes préférées."), b: `<p>${_t("<b>Garder</b> ajoute le titre à tes J’aime.")}</p>` },
    { el: () => vis('#aOpen'), k: _t('Ailleurs'), h: _t("Change de destination."), b: `<p>${_t("Le tableau des départs : cherche un pays ou laisse-toi tenter par un vol au hasard.")}</p>` },
    { el: () => vis('#aPassBtn'), k: _t('Ailleurs'), h: _t("Ton passeport."), b: `<p>${_t("Chaque pays écouté y laisse un visa. Combien de tampons iras-tu chercher ?")}</p>` },
  ] },
  aujourdhui: { pret: () => { if (!vis('.qj .paper')) return false; if (!$('.qj .paper.folded')) { replierJournal(); return false; } return true; }, etapes: [   // journal replié pour le tuto
    { el: () => vis('.qj .paper .top', '.qj .paper'), k: _t('Aujourd’hui'), h: _t("Le journal du jour."), tap: true, faire: () => !$('.qj .paper.folded'), anim: () => $('.qj .paper'), b: `<p>${_t("<b>Le Quotidien Sillons</b> est imprimé chaque matin à partir des vrais classements Spotify de dizaines de pays.")}</p><p class="g-faire">${_t("Touche-le pour le déplier.")}</p>` },
    { el: () => vis('.qj .unebox', '.qj .unehead'), k: _t('Aujourd’hui'), haut: true, h: _t("La une."), b: `<p>${_t("Le fait du jour : une sortie d’un de tes artistes, une grosse montée, un nouveau n° 1. Touche un article pour l’ouvrir, à côté pour le refermer.")}</p>` },
    { el: () => vis('.qj .qp2'), k: _t('Aujourd’hui'), haut: true, h: _t("La cote des titres."), b: `<p>${_t("Page 2 : le top 50 de chaque pays, à écouter d’un geste. Change de pays avec les onglets.")}</p><p style="margin-top:8px">${_t("Pour les 50 titres, touche « La cote complète » : le classement entier s’ouvre dans le <b>supplément</b>, des pages saumon glissées dans le journal, comme dans un vrai quotidien.")}</p>` },
    { el: () => vis('.qj .qp3'), k: _t('Aujourd’hui'), haut: true, h: _t("Tes sorties."), b: `<p>${_t("Page 3 : les nouveautés des artistes que tu suis, en coupures de presse. « Toutes les sorties » tourne la page vers la liste complète. Plus tu suis d’artistes, plus elle est riche.")}</p>` },
    { el: () => vis('.qj .qp4'), k: _t('Aujourd’hui'), haut: true, h: _t("Météo et carnet."), b: `<p>${_t("Page 4 : la météo des charts (quels pays s’ouvrent au top mondial) et le carnet des titres qui quittent le top.")}</p>` },
    { el: () => vis('.qj .qp5'), k: _t('Aujourd’hui'), haut: true, h: _t("Les petites annonces."), b: `<p>${_t("Page 5 : des pépites à découvrir, toutes à écouter. Bonne lecture !")}</p>` },
  ] },
  demain: { pret: () => !!vis('.dem .d-rail'), etapes: [
    { el: () => null, k: _t('Demain'), h: _t("La route de tes futurs coups de cœur."), b: `<p>${_t("Une autoradio qui ne passe que des artistes que tu ne connais pas encore, choisis à partir de tes goûts. Plus tu gardes et écartes de titres, plus elle tombe juste.")}</p>` },
    { el: () => vis('.dem .d-rail'), k: _t('Demain'), h: _t("Le soleil règle la notoriété."), b: `<p>${_t("Plus il est bas, plus les artistes sont confidentiels : de plus d’un million d’abonnés à moins de 5 000.")}</p>` },
    { el: () => vis('.dem .radio'), k: _t('Demain'), h: _t("Jusqu’où t’éloigner ?"), b: `<p>${_t("L’aiguille et les quatre boutons sous le cadran règlent la même chose : chaque station est un degré d’éloignement. « Comme d’habitude » : des voisins directs de tes artistes. Jusqu’à « inconnu total » : aucun lien avec ce que tu écoutes.")}</p><p>${_t("Glisse l’aiguille ou touche un bouton, ▶ pour écouter. Chaque titre dit pourquoi il est là.")}</p>` },
    { el: () => null, k: _t('Demain'), h: _t("Bonne route."), b: `<p>${_t("Plus bas, les prochains titres et ton carnet de route. ♥ un titre, et son artiste rejoint tes goûts.")}</p>` },
  ] },
};

let G = null;   // guide en cours : { etapes, i, fin() }
// le guide a pu être fermé par Échap (pile des couches) : il n'est plus en cours
const actif = () => { if (G && !$('#guide').classList.contains('on')) G = null; return !!G; };
const vusMondes = () => store.get('app.guideMondes', {}) || {};
const fixe = el => { for (let e = el; e && e !== document.body; e = e.parentElement) if (/fixed|sticky/.test(getComputedStyle(e).position)) return true; return false; };
/** Place le projecteur, la main et la bulle sur l'élément de l'étape (appelé à chaque image pendant un défilement). */
function placer() {
  if (!G) return;
  const st = G.etapes[G.i], el = st.el?.();
  let r = el?.getBoundingClientRect(); const pad = 8;
  if (r && st.haut && r.height > innerHeight * .5) r = { left: r.left, right: r.right, top: Math.max(r.top, 64), bottom: Math.max(r.top, 64) + innerHeight * .42 };
  // projecteur gardé dans l'écran (un journal penché déborde sur les côtés)
  const x = r ? Math.max(4, r.left - pad) : innerWidth / 2, y = r ? Math.max(4, r.top - pad) : innerHeight * .42;
  const w = r ? Math.min(innerWidth - 4, r.right + pad) - x : 0, h = r ? Math.min(innerHeight - 4, r.bottom + pad) - y : 0;
  Object.assign($('#gHole').style, { left: x + 'px', top: y + 'px', width: Math.max(0, w) + 'px', height: Math.max(0, h) + 'px' });
  const gt = $('#gTap'); gt.hidden = !st.tap || !r; if (r) { gt.style.left = (x + w * .7) + 'px'; gt.style.top = (y + h * .6) + 'px'; }
  const bub = $('#gBub'), bw = Math.min(st.fin ? 420 : 380, innerWidth - 32); bub.style.width = bw + 'px';
  const bh = bub.offsetHeight || 220, vh = innerHeight;
  bub.style.left = Math.max(16, Math.min(innerWidth - bw - 16, x + w / 2 - bw / 2)) + 'px';
  // sous l'élément si ça tient, sinon au-dessus ; sinon collée au bord où il reste le plus de place (sans cacher le haut)
  const dessous = vh - (y + h), dessus = y;
  const tientDessous = y + h + 14 + bh < vh - 8, tientDessus = y - bh - 14 >= 12;
  if (r && (h > vh * .6 || (!tientDessous && !tientDessus)) && (x > bw + 40 || innerWidth - (x + w) > bw + 40)) {   // pas de place dessus/dessous : à côté   // colonne haute (platine) : bulle à côté
    bub.style.left = (x > bw + 40 ? x - bw - 20 : x + w + 20) + 'px'; bub.style.top = Math.max(12, (vh - bh) / 2) + 'px'; return true;
  }
  bub.style.top = (!r ? Math.max(12, (vh - bh) / 2) : y + h + 14 + bh < vh - 8 ? y + h + 14 : y - bh - 14 >= 12 ? y - bh - 14 : dessous >= dessus ? vh - bh - 12 : 12) + 'px';
  return !!r;
}
/** Suit l'élément pendant un moment (défilement doux, journal qui finit de se poser). */
function suivre(ms = 1400) {
  const g = G, fin = performance.now() + ms; cancelAnimationFrame(g?.raf);
  const pas = () => { if (G !== g) return; placer(); if (performance.now() < fin) g.raf = requestAnimationFrame(pas); };
  pas();
}
function show() {
  if (!G) return;
  const st = G.etapes[G.i], el = st.el?.();
  // défilement doux jusqu'à l'élément, pour qu'on voie où l'on va
  if (el) {
    const b = el.getBoundingClientRect(), doux = motion.reduced ? 'auto' : 'smooth';
    if (fixe(el)) { /* panneau fixe (platine sur ordinateur) : rien à faire défiler */ }
    else if (st.haut && b.height > innerHeight * .5) scrollTo({ top: scrollY + b.top - 72, behavior: doux });   // grand bloc (pages du journal) : on montre son haut
    else if (b.top < 64 || b.bottom > innerHeight - 8) scrollTo({ top: Math.max(0, scrollY + b.top - (innerHeight - b.height) / 2), behavior: doux });
  }
  const n = G.etapes.length;
  $('#gK').textContent = `${G.i + 1} / ${n} · ${st.k}`; $('#gH').textContent = st.h; $('#gB').innerHTML = typeof st.b === 'function' ? st.b() : st.b;
  $('#guide .dots').innerHTML = Array.from({ length: n }, (_, j) => `<i class="${j === G.i ? 'on' : ''}"></i>`).join('');
  $('#gNext').textContent = st.nx || (G.i === n - 1 ? _t("C’est parti") : _t("Suivant ›"));
  $('#gSkip').textContent = st.fin ? _t("Plus tard") : _t("Passer");
  // retour : pas vers une étape « à faire soi-même » (le geste est déjà fait) ni à la première
  const pv = $('#gPrev'); if (pv) pv.hidden = G.i === 0 || !!G.etapes[G.i - 1]?.faire;
  $('#gBub').classList.toggle('fin', !!st.fin);
  const r = placer(); suivre();
  // étape à faire soi-même : le projecteur laisse passer le doigt, on continue tout seul une fois le geste fait
  const libre = !!st.faire && r; $('#guide').classList.toggle('libre', libre); $('#gNext').hidden = libre;
  if ($('#main')) $('#main').inert = !libre;
  clearInterval(G.attente);
  if (libre) { const g = G; g.attente = setInterval(() => { if (G !== g) return clearInterval(g.attente); if (!st.faire()) return placer(); clearInterval(g.attente); $('#guide').classList.remove('libre'); $('#guide').classList.add('cache'); $('#main').inert = true;
    // le guide s'efface le temps de l'animation (ex. le journal qui se déplie), puis revient à l'étape suivante
    const t0 = performance.now(); let calme = 0;
    const apres = () => { if (G !== g) return $('#guide').classList.remove('cache');
      const anim = (st.anim?.() || document).getAnimations({ subtree: true }).some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
      calme = anim ? 0 : calme + 1;
      if ((calme < 3 || performance.now() - t0 < 600) && performance.now() - t0 < 5000) return setTimeout(apres, 120);
      $('#guide').classList.remove('cache'); if (g.i < g.etapes.length - 1) { g.i++; show(); } else close(true); };
    setTimeout(apres, 300); }, 150); }
}
function lancer(etapes, fin) {
  if (actif()) return;
  G = { etapes, i: 0, fin }; openLayer($('#guide'), document.activeElement); requestAnimationFrame(show);
}
function close(suivant) { if (!G) return; clearInterval(G.attente); $('#guide').classList.remove('libre', 'cache'); $('#gNext').hidden = false; const f = G.fin, ap = suivant ? G.etapes[G.i]?.apres : null; G = null; closeLayer($('#guide')); f?.(); ap?.(); }

export function openGuide() {
  if (location.hash && location.hash !== '#/' && location.hash !== '#') { location.hash = '#/'; setTimeout(openGuide, 350); return; }
  lancer(ACCUEIL, () => store.set('app.guideVu', Date.now()));
}
/** Guide d'un monde, s'il n'a jamais été vu (ou force). Attend que l'écran soit prêt, abandonne si on en sort. */
export function guideMonde(k, force, delai = 900) {
  const M = MONDE[k]; if (!M || (!force && vusMondes()[k]) || actif()) return;
  let n = 0;
  const essai = () => {
    if ((document.body.dataset.route || '') !== k || actif()) return;
    if (!M.pret()) { if (++n < 400) setTimeout(essai, 700); return; }   // Ailleurs : on attend que la destination soit choisie
    lancer(M.etapes, () => store.set('app.guideMondes', { ...vusMondes(), [k]: Date.now() }));
  };
  setTimeout(essai, delai);
}
export const revoirMondes = () => store.set('app.guideMondes', {});

export function initGuide() {
  $('#gNext').onclick = () => { if (!G) return; if (G.i < G.etapes.length - 1) { G.i++; show(); } else close(true); };
  $('#gSkip').onclick = () => close(false);
  $('#gPrev').onclick = () => { if (!G || G.i === 0) return; clearInterval(G.attente); G.i--; show(); };
  $('#gB').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b || b.disabled) return;
    if (b.dataset.g === 'sp') { close(); setTimeout(() => ouvrirCle({ depuis: 'guide' }), 380); }
    else if (b.dataset.g === 'gg') nuConnecter();   // dans le geste (fenêtre Google)
  });
  on('nuage', () => { if (G?.etapes[G.i]?.fin) show(); });
  on('spotify', () => { if (G?.etapes[G.i]?.fin) show(); });
  on('route', k => { if (actif() && G.etapes[G.i]?.faire) close(false); if (k && MONDE[k] && guideSeen()) guideMonde(k); });   // on est parti ailleurs pendant une étape à faire
  addEventListener('resize', () => { if (G) placer(); });
  // « ? » de la barre d'un monde : son guide, tout de suite
  document.addEventListener('click', e => { const b = e.target.closest('[data-aide]'); if (b) guideMonde(b.dataset.aide, true, 0); });
  $('#railAide')?.addEventListener('click', () => { const r = document.body.dataset.route; if (MONDE[r]) guideMonde(r, true, 0); else openGuide(); });
}
export const guideSeen = () => !!store.get('app.guideVu', 0);
