// Mini-guide du premier lancement : trois cartes avec un projecteur sur la zone concernée.
// « Passer » toujours visible, Échap ferme, se revoit avec le « ? » (ou Profil › Réglages).
import { $, $$, esc, motion } from '../util.js?v=2026.12.17-58';
import { store } from '../store.js?v=2026.12.17-58';
import { MONDES } from '../mondes/index.js?v=2026.12.17-58';
import { openLayer, closeLayer } from './couches.js?v=2026.12.17-58';
import { ouvrirCle, cleVue } from './cle.js?v=2026.12.17-58';
import { spOn } from '../spotify.js?v=2026.12.17-58';

const STEPS = [
  { el: () => $('#hNow'), k: 'Bienvenue', h: 'Ça joue déjà.', b: '<p>Le disque au centre, c’est Surprends-moi : de la musique dès l’ouverture. Touche-le pour lancer ou mettre en pause. Garde ce qui te plaît (♥), écarte le reste (⊘) : l’appli apprend de tes choix.</p>' },
  { el: () => $('#hRac'), k: 'Tes sillons', h: 'Tes sources, en un geste.', b: '<p>Ce que tu lances le plus (une radio d’Hier, un pays, un Top 50, une playlist) se grave ici. « Reprendre » repart du titre où tu t’étais arrêté.</p>' },
  { el: () => $('#hMondes'), k: 'Quatre mondes', h: 'Quatre façons de découvrir.', b: () => '<ul>' + MONDES.map(m => `<li><i class="dk ${m.dk}"></i><span><b>${esc(m.nom)}</b> · ${esc(m.guide)}</span></li>`).join('') + '</ul><p style="margin-top:8px">Touche un monde pour entrer : chacun grave son quart du disque.</p>' },
];
let gi = 0;
function show() {
  const G = $('#guide'), st = STEPS[gi], el = st.el(); if (!el) return close();
  el.scrollIntoView({ block: 'nearest' });
  let r = el.getBoundingClientRect();
  const pad = 8, x = r.left - pad, y = r.top - pad, w = r.right - r.left + pad * 2, h = r.bottom - r.top + pad * 2;
  Object.assign($('#gHole').style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  $('#gK').textContent = `${gi + 1} / 3 · ${st.k}`; $('#gH').textContent = st.h; $('#gB').innerHTML = typeof st.b === 'function' ? st.b() : st.b;
  $$('#guide .dots i').forEach((d, j) => d.classList.toggle('on', j === gi));
  $('#gNext').textContent = gi === 2 ? 'C’est parti' : 'Suivant ›';
  const gt = $('#gTap'); gt.hidden = gi !== 2; gt.style.left = (x + w * .78) + 'px'; gt.style.top = (y + h * .16) + 'px';
  const bub = $('#gBub'), bh = bub.offsetHeight || 220, vh = innerHeight;
  const bw = Math.min(380, innerWidth - 32); bub.style.width = bw + 'px';
  bub.style.left = Math.max(16, Math.min(innerWidth - bw - 16, x + w / 2 - bw / 2)) + 'px';
  bub.style.top = (y + h + 14 + bh < vh - 8 ? y + h + 14 : Math.max(12, y - bh - 14)) + 'px';
}
export function openGuide() {
  if (location.hash && location.hash !== '#/' && location.hash !== '#') { location.hash = '#/'; setTimeout(openGuide, 350); return; }
  gi = 0; const G = $('#guide'); openLayer(G, document.activeElement); requestAnimationFrame(show);
}
function close() {
  const premier = !guideSeen(); closeLayer($('#guide')); store.set('app.guideVu', Date.now());
  // premier lancement : on enchaîne sur la clé Spotify (une seule fois, jamais si Spotify est déjà relié)
  if (premier && !spOn() && !cleVue()) setTimeout(() => ouvrirCle({ depuis: 'guide' }), 450);
}
export function initGuide() {
  $('#gNext').onclick = () => { if (gi < 2) { gi++; show(); } else close(); };
  $('#gSkip').onclick = close;
  addEventListener('resize', () => { if (!$('#guide').hidden) show(); });
}
export const guideSeen = () => !!store.get('app.guideVu', 0);
