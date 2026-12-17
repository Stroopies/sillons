// Guides : projecteur sur la vraie interface et bulle d'explication.
// - Accueil (premier lancement) : six étapes, la dernière propose Spotify (assistant de clé) et la synchro Google.
// - Chaque monde : quelques étapes à la première entrée (app.guideMondes, synchronisé).
// « Passer » toujours visible, Échap ferme ; se revoit avec le « ? » de l'accueil et dans Profil › Réglages.
import { $, $$, esc } from '../util.js?v=2026.12.17-59';
import { store } from '../store.js?v=2026.12.17-59';
import { on } from '../events.js?v=2026.12.17-59';
import { MONDES } from '../mondes/index.js?v=2026.12.17-59';
import { openLayer, closeLayer } from './couches.js?v=2026.12.17-59';
import { ouvrirCle } from './cle.js?v=2026.12.17-59';
import { spOn } from '../spotify.js?v=2026.12.17-59';
import { NU, connecter as nuConnecter } from '../nuage.js?v=2026.12.17-59';

/** Premier élément visible parmi des sélecteurs (le rail sur ordinateur, l'en-tête sur téléphone…). */
const vis = (...sel) => { for (const s of sel) for (const e of $$(s)) { const r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden') return e; } return null; };

const ok = b => b ? '<em class="g-ok">✓ fait</em>' : '';
const ACCUEIL = [
  { el: () => vis('#hHub'), k: 'Bienvenue', h: 'Ça joue déjà.', b: '<p>Le disque, c’est <b>Surprends-moi</b> : de la musique choisie pour toi dès l’ouverture. Touche-le pour lancer ou mettre en pause.</p>', tap: true },
  { el: () => vis('#hMondes'), k: 'Quatre mondes', h: 'Quatre façons de découvrir.', b: () => '<ul>' + MONDES.map(m => `<li><i class="dk ${m.dk}"></i><span><b>${esc(m.nom)}</b> · ${esc(m.guide)}</span></li>`).join('') + '</ul><p style="margin-top:8px">Touche un monde pour y entrer : un petit guide t’y attend la première fois.</p>' },
  { el: () => vis('#hNow .ctl', '#hNow', '#mini'), k: 'Tes goûts', h: 'Garde, écarte.', b: '<p><b>♥</b> garde un titre dans tes J’aime, <b>⊘</b> l’écarte pour de bon. Chaque geste affine ce que Sillons te propose, dans les quatre mondes.</p>' },
  { el: () => vis('#hRac'), k: 'Tes sillons', h: 'Tes sources, en un geste.', b: '<p>Ce que tu lances le plus (une radio d’Hier, un pays, un Top 50, une playlist) se grave ici. « Reprendre » repart du titre où tu t’étais arrêté.</p>' },
  { el: () => vis('#railMe', '.H a.me-btn', 'a.me-btn'), k: 'Ton profil', h: 'Ta face B.', b: '<p>Tes J’aime, tes artistes suivis, tes playlists, et tous les réglages. Le guide se revoit aussi d’ici.</p>' },
  { el: () => null, k: 'Ta platine', h: 'Dernier réglage', fin: true, b: () => `<p>Deux options, facultatives. Tu peux les faire plus tard depuis ton profil.</p>
      <button type="button" class="g-opt" data-g="sp"><span class="g-ic sp">♫</span><span class="g-t"><b>Relier Spotify</b><span>Titres entiers, tes likes pour ton profil · 5 min</span></span>${ok(spOn())}</button>
      <button type="button" class="g-opt" data-g="gg"${NU.user ? ' disabled' : ''}><span class="g-ic gg">G</span><span class="g-t"><b>Synchroniser avec Google</b><span>${NU.user ? 'Connecté : ' + esc(NU.user.email || NU.user.nom || 'ton compte') : 'Tes J’aime sur ton téléphone et ton ordinateur · 1 clic'}</span></span>${ok(!!NU.user)}</button>` },
];

// Mondes : pret() dit quand l'écran est prêt à être expliqué (ex. Ailleurs : une fois le tableau des départs refermé).
const MONDE = {
  hier: { pret: () => !!vis('#hStage'), etapes: [
    { el: () => vis('#hStage'), k: 'Hier', h: 'Choisis l’année.', b: '<p>Fais tourner le disque, ou glisse sur la frise juste en dessous : de 1950 à aujourd’hui.</p>' },
    { el: () => vis('#hGlass'), k: 'Hier', h: 'Puis le pays.', b: '<p>Les flèches changent de station ; la loupe ouvre l’annuaire de tous les pays.</p>' },
    { el: () => vis('#hGo'), k: 'Hier', h: 'Et écoute.', b: '<p>Les titres qui passaient à la radio dans ce pays, cette année-là. ♥ et ⊘ marchent ici aussi.</p>' },
  ] },
  ailleurs: { pret: () => !$('.ail-sheet.on') && !!vis('#aDeck .pc'), etapes: [
    { el: () => vis('#aDeck'), k: 'Ailleurs', h: 'Des cartes postales.', b: '<p>Chaque titre du pays choisi arrive en carte postale. <b>Retourner</b> montre son verso, <b>Passer</b> va à la suivante.</p>' },
    { el: () => vis('#aKeep'), k: 'Ailleurs', h: 'Garde tes préférées.', b: '<p><b>Garder</b> l’ajoute à tes J’aime.</p>' },
    { el: () => vis('#aPassBtn', '#aOpen'), k: 'Ailleurs', h: 'Ton passeport.', b: '<p>Chaque pays écouté y laisse un visa. Pour partir ailleurs, touche « Changer de destination ».</p>' },
  ] },
  aujourdhui: { pret: () => !!vis('.qj .paper'), etapes: [
    { el: () => vis('.qj .paper'), k: 'Aujourd’hui', h: 'Le journal du jour.', b: '<p>Touche-le pour le déplier : la une, la météo des charts, les tops du monde et les sorties de tes artistes.</p>' },
    { el: () => null, k: 'Aujourd’hui', h: 'Lis, écoute.', b: '<p>Touche un article pour l’ouvrir, à côté pour le refermer. Dans la cote, chaque titre se lance d’un geste. En bas, « Toutes les sorties » tourne la page.</p>' },
  ] },
  demain: { pret: () => !!vis('.dem .d-rail'), etapes: [
    { el: () => vis('.dem .d-rail'), k: 'Demain', h: 'Le soleil règle la notoriété.', b: '<p>Plus il est bas, plus les artistes sont confidentiels : de plus d’un million d’abonnés à moins de 5 000.</p>' },
    { el: () => vis('.dem .pre'), k: 'Demain', h: 'Jusqu’où t’éloigner ?', b: '<p>De « comme d’habitude » (des voisins de tes artistes) à « inconnu total ».</p>' },
    { el: () => vis('.dem .dial'), k: 'Demain', h: 'Cherche ta station.', b: '<p>Glisse l’aiguille pour changer de radio, puis ▶ pour écouter. Chaque station, c’est un artiste à découvrir.</p>' },
  ] },
};

let G = null;   // guide en cours : { etapes, i, fin() }
// le guide a pu être fermé par Échap (pile des couches) : il n'est plus en cours
const actif = () => { if (G && !$('#guide').classList.contains('on')) G = null; return !!G; };
const vusMondes = () => store.get('app.guideMondes', {}) || {};
function show() {
  if (!G) return;
  const st = G.etapes[G.i], el = st.el?.();
  if (el) { el.scrollIntoView({ block: 'nearest' }); if (el.getBoundingClientRect().top < 0) scrollTo(0, 0); }
  const r = el?.getBoundingClientRect(), pad = 8;
  const x = r ? r.left - pad : innerWidth / 2, y = r ? r.top - pad : innerHeight * .42, w = r ? r.width + pad * 2 : 0, h = r ? r.height + pad * 2 : 0;
  Object.assign($('#gHole').style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  const n = G.etapes.length;
  $('#gK').textContent = `${G.i + 1} / ${n} · ${st.k}`; $('#gH').textContent = st.h; $('#gB').innerHTML = typeof st.b === 'function' ? st.b() : st.b;
  $('#guide .dots').innerHTML = Array.from({ length: n }, (_, j) => `<i class="${j === G.i ? 'on' : ''}"></i>`).join('');
  $('#gNext').textContent = G.i === n - 1 ? 'C’est parti' : 'Suivant ›';
  $('#gSkip').textContent = st.fin ? 'Plus tard' : 'Passer';
  const gt = $('#gTap'); gt.hidden = !st.tap || !r; if (r) { gt.style.left = (x + w * .7) + 'px'; gt.style.top = (y + h * .6) + 'px'; }
  const bub = $('#gBub'); bub.classList.toggle('fin', !!st.fin);
  const bw = Math.min(st.fin ? 420 : 380, innerWidth - 32); bub.style.width = bw + 'px';
  const bh = bub.offsetHeight || 220, vh = innerHeight;
  bub.style.left = Math.max(16, Math.min(innerWidth - bw - 16, x + w / 2 - bw / 2)) + 'px';
  bub.style.top = (!r ? Math.max(12, (vh - bh) / 2) : y + h + 14 + bh < vh - 8 ? y + h + 14 : Math.max(12, y - bh - 14)) + 'px';
}
function lancer(etapes, fin) {
  G = { etapes, i: 0, fin }; openLayer($('#guide'), document.activeElement); requestAnimationFrame(show);
}
function close() { if (!G) return; const f = G.fin; G = null; closeLayer($('#guide')); f?.(); }

export function openGuide() {
  if (location.hash && location.hash !== '#/' && location.hash !== '#') { location.hash = '#/'; setTimeout(openGuide, 350); return; }
  lancer(ACCUEIL, () => store.set('app.guideVu', Date.now()));
}
/** Guide d'un monde, s'il n'a jamais été vu (ou force). Attend que l'écran soit prêt, abandonne si on en sort. */
export function guideMonde(k, force) {
  const M = MONDE[k]; if (!M || (!force && vusMondes()[k]) || actif()) return;
  let n = 0;
  const essai = () => {
    if ((document.body.dataset.route || '') !== k || actif()) return;
    if (!M.pret()) { if (++n < 400) setTimeout(essai, 700); return; }   // Ailleurs : on attend que la destination soit choisie
    lancer(M.etapes, () => store.set('app.guideMondes', { ...vusMondes(), [k]: Date.now() }));
  };
  setTimeout(essai, 900);
}
export const revoirMondes = () => store.set('app.guideMondes', {});

export function initGuide() {
  $('#gNext').onclick = () => { if (!G) return; if (G.i < G.etapes.length - 1) { G.i++; show(); } else close(); };
  $('#gSkip').onclick = close;
  $('#gB').addEventListener('click', e => {
    const b = e.target.closest('[data-g]'); if (!b || b.disabled) return;
    if (b.dataset.g === 'sp') { close(); setTimeout(() => ouvrirCle({ depuis: 'guide' }), 380); }
    else if (b.dataset.g === 'gg') nuConnecter();   // dans le geste (fenêtre Google)
  });
  on('nuage', () => { if (G?.etapes[G.i]?.fin) show(); });
  on('spotify', () => { if (G?.etapes[G.i]?.fin) show(); });
  on('route', k => { if (k && MONDE[k] && guideSeen()) guideMonde(k); });
  addEventListener('resize', () => { if (G) show(); });
}
export const guideSeen = () => !!store.get('app.guideVu', 0);
