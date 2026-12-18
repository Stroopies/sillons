// Couches modales (plein écran mobile, feuilles, guide) : focus déplacé puis rendu, Échap pour fermer,
// le reste de la page devient inerte (ni clic ni tabulation derrière la couche).
import { $ } from '../util.js?v=2026.12.18-30';

const stack = [];
// ---- barre d'état du téléphone (meta theme-color) : chaque couche lui donne sa couleur, rendue à la fermeture ----
const meta = () => document.querySelector('meta[name="theme-color"]');
const rgb = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (m) { const v = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] ?? 1 }; }
  const h = String(c).trim().replace('#', ''); if (/^[0-9a-f]{6}$/i.test(h)) return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 }; return null; };
const hex = o => '#' + [o.r, o.g, o.b].map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('').toUpperCase();
/** La couleur du haut de la couche : son fond si elle couvre le haut de l'écran, sinon la barre actuelle assombrie
 *  comme sous le voile. */
function couleurDe(el) {
  if (el.dataset.tc) return el.dataset.tc;
  const m = meta(); if (!m) return null;
  const cs = getComputedStyle(el), bg = rgb(cs.backgroundColor);   // position sans transformation (une couche peut glisser depuis le bas)
  if (cs.position === 'fixed' && parseFloat(cs.top) <= 2 && el.offsetWidth >= innerWidth - 2 && bg && bg.a >= .9) return hex(bg);
  const cur = rgb(m.content); return cur ? hex({ r: cur.r * .35, g: cur.g * .35, b: cur.b * .35 }) : null;
}
let base = null;   // couleur de la page en cours (main.js) : rendue quand la dernière couche se ferme
export const baseBarre = f => { base = f; };
/** Teinte la barre (fenêtres <dialog>, hors pile) ; renvoie la fonction qui rend la couleur d'avant. */
export function teinteBarre(c) {
  const m = meta(); if (!m) return () => { }; const avant = m.content;
  const cur = rgb(avant); m.content = c || (cur ? hex({ r: cur.r * .3, g: cur.g * .3, b: cur.b * .3 }) : avant);
  return () => { m.content = avant; };
}
function applyInert() {
  const top = stack[stack.length - 1];
  for (const el of document.body.children) {
    if (el.tagName === 'SCRIPT' || el.id === 'toast' || el.id === 'scrim' || el.id === 'pop') continue;
    // sur ordinateur, une couche « latérale » (articles du journal…) laisse le rail et la platine utilisables
    const lateral = top && top.el.dataset.lateral === '1' && matchMedia('(min-width:1100px)').matches && (el.id === 'rail' || el.id === 'full');
    el.inert = !!top && el !== top.el && !lateral;
  }
  $('#scrim')?.classList.toggle('on', !!top && top.el.classList.contains('sheet'));
}
export function openLayer(el, from) {
  if (stack.some(s => s.el === el)) return;
  // une couche plein écran peut imposer sa couleur à la barre d'état (data-tc) ; rendue à la fermeture
  stack.push({ el, from: from || document.activeElement, avant: null });
  el.hidden = false; void el.offsetWidth; el.classList.add('on');
  { const m = meta(), c = m && couleurDe(el); if (c) { stack[stack.length - 1].avant = m.content; m.content = c; } }
  applyInert();
  const f = el.querySelector('[data-autofocus]') || el.querySelector('button:not([disabled]),a[href],[tabindex="0"]');
  setTimeout(() => f?.focus({ preventScroll: true }), 30);
}
export function closeLayer(el) {
  const i = stack.findIndex(s => s.el === el); if (i < 0) return;
  const [s] = stack.splice(i, 1);
  if (s.avant != null) { const tc = meta(); if (tc) tc.content = !stack.length && base ? base() || s.avant : s.avant; }
  el.classList.remove('on');
  setTimeout(() => { if (!el.classList.contains('on') && el.dataset.keep !== '1') el.hidden = true; }, 320);
  applyInert();
  if (s.from && document.contains(s.from)) s.from.focus?.({ preventScroll: true });
}
export const closeTop = () => { const s = stack[stack.length - 1]; if (s) { closeLayer(s.el); return true; } return false; };
export const anyLayer = () => stack.length > 0;
export function initCouches() {
  $('#scrim')?.addEventListener('click', closeTop);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length) { e.preventDefault(); e.stopImmediatePropagation(); closeTop(); } }, true);
}
