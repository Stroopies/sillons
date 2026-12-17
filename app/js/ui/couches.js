// Couches modales (plein écran mobile, feuilles, guide) : focus déplacé puis rendu, Échap pour fermer,
// le reste de la page devient inerte (ni clic ni tabulation derrière la couche).
import { $ } from '../util.js?v=2026.12.17-60';

const stack = [];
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
  const tc = document.querySelector('meta[name="theme-color"]'), avant = el.dataset.tc && tc ? tc.content : null;
  if (avant != null) tc.content = el.dataset.tc;
  stack.push({ el, from: from || document.activeElement, avant });
  el.hidden = false; void el.offsetWidth; el.classList.add('on');
  applyInert();
  const f = el.querySelector('[data-autofocus]') || el.querySelector('button:not([disabled]),a[href],[tabindex="0"]');
  setTimeout(() => f?.focus({ preventScroll: true }), 30);
}
export function closeLayer(el) {
  const i = stack.findIndex(s => s.el === el); if (i < 0) return;
  const [s] = stack.splice(i, 1);
  if (s.avant != null) { const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = s.avant; }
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
