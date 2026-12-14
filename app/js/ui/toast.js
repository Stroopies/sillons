// Bandeau de message (annoncé aux lecteurs d'écran), avec actions éventuelles (« Annuler », « L'artiste »…).
import { $, esc } from '../util.js?v=2026.12.14-28';
import { on } from '../events.js?v=2026.12.14-28';

let t = null;
/** toast('Texte', { err, ms, actions: [{ label, fn, u }] }) */
export function toast(msg, { err = false, ms, actions = [], html = false } = {}) {
  const el = $('#toast');
  el.innerHTML = `<p>${html ? msg : esc(msg)}</p>${actions.length ? `<div class="ch">${actions.map((a, i) => `<button type="button" data-i="${i}" class="${a.u ? 'u' : ''}">${esc(a.label)}</button>`).join('')}</div>` : ''}`;
  el.classList.toggle('err', err); el.classList.add('on');
  el.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const a = actions[+b.dataset.i]; hide(); a.fn?.(); };
  clearTimeout(t); t = setTimeout(hide, ms ?? (actions.length ? 5000 : err ? 6000 : 2800));
}
export function hide() { clearTimeout(t); $('#toast')?.classList.remove('on'); }
on('toast', ({ msg, err }) => toast(msg, { err }));
