// « Il y a encore des choses plus bas » : dans les panneaux qui défilent (lecteur plein écran, platine, feuilles),
// un fondu et une flèche en bas tant qu'on n'a pas atteint la fin. Les options du bas ne paraissent plus absentes.
import { anyLayer } from './couches.js?v=2026.12.21-2';
import { t as _t } from '../i18n.js?v=2026.12.21-2';
const SEL = '#full, .sheet, .sg-s, dialog.fen, .qlist, .h-alist, .ail-sheet .rows';
const vus = new WeakSet();
function majSeul(c) {
  const r = c.scrollHeight - c.clientHeight - c.scrollTop, p = c.parentElement?.closest(SEL);
  c.classList.toggle('d-plus', c.scrollHeight > c.clientHeight + 8 && r > 8 && !p?.classList.contains('d-plus'));
}
function maj(el) {
  const reste = el.scrollHeight - el.clientHeight - el.scrollTop;
  // une liste qui défile dans un panneau qui défile aussi : une seule pastille à la fois, celle du panneau d'abord
  const parent = el.parentElement?.closest(SEL);
  el.classList.toggle('d-plus', el.scrollHeight > el.clientHeight + 8 && reste > 8 && !parent?.classList.contains('d-plus'));
  el.querySelectorAll(SEL).forEach(c => { if (vus.has(c) && c !== el) majSeul(c); });
  const ind = el.lastElementChild?.classList?.contains('d-ind') ? el.lastElementChild : null;
  if (ind) { const bg = getComputedStyle(el).backgroundColor; if (bg && bg !== 'rgba(0, 0, 0, 0)') ind.style.setProperty('--d-bg', bg); }
}
function suivre(el) {
  if (vus.has(el)) return; vus.add(el);
  const ind = document.createElement('div'); ind.className = 'd-ind'; ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = `<button type="button" tabindex="-1"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>${_t("Plus bas")}</button>`;
  ind.querySelector('button').addEventListener('click', e => { e.stopPropagation(); el.scrollBy({ top: el.clientHeight * .7, behavior: 'smooth' }); });
  el.append(ind);
  let f = 0; const tard = () => { cancelAnimationFrame(f); f = requestAnimationFrame(() => { if (el.lastElementChild !== ind) el.append(ind); maj(el); }); };
  el.addEventListener('scroll', tard, { passive: true });
  new ResizeObserver(tard).observe(el);
  new MutationObserver(tard).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  tard();
}
export function initDefile() {
  const scan = () => document.querySelectorAll(SEL).forEach(suivre);
  scan(); let t = 0;
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { scan(); majReg(); }, 300); }).observe(document.body, { childList: true, subtree: true });
  // Profil : la page défile avec la fenêtre, et les réglages sont tout en bas. Une pastille « Réglages » le signale
  // tant qu'on ne les voit pas ; un geste y mène.
  const b = document.createElement('button'); b.type = 'button'; b.id = 'versReg'; b.className = 'vers-reg'; b.hidden = true;
  b.innerHTML = `<span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
  b.onclick = () => document.getElementById('pfReg')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  document.body.append(b);
  let raf = 0; const maj = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; majReg(); }); };
  addEventListener('scroll', maj, { passive: true }); addEventListener('resize', maj); addEventListener('hashchange', () => setTimeout(majReg, 400));
  majReg();
}
function majReg() {
  const b = document.getElementById('versReg'); if (!b) return;
  const r = document.getElementById('pfReg'), vis = r && r.offsetParent;
  const cache = !vis || r.getBoundingClientRect().top < innerHeight - 90 || anyLayer() || !!document.querySelector('dialog[open]');
  b.querySelector('span').textContent = _t("Réglages"); b.setAttribute('aria-label', _t("Aller aux réglages, en bas de la page"));
  b.hidden = cache;
}
