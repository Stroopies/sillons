// « Il y a encore des choses plus bas » : dans les panneaux qui défilent (lecteur plein écran, platine, feuilles),
// un fondu et une flèche en bas tant qu'on n'a pas atteint la fin. Les options du bas ne paraissent plus absentes.
const SEL = '#full, .sheet, .sg-s, dialog.fen';
const vus = new WeakSet();
function maj(el) {
  const reste = el.scrollHeight - el.clientHeight - el.scrollTop;
  el.classList.toggle('d-plus', el.scrollHeight > el.clientHeight + 8 && reste > 8);
  const ind = el.lastElementChild?.classList?.contains('d-ind') ? el.lastElementChild : null;
  if (ind) { const bg = getComputedStyle(el).backgroundColor; if (bg && bg !== 'rgba(0, 0, 0, 0)') ind.style.setProperty('--d-bg', bg); }
}
function suivre(el) {
  if (vus.has(el)) return; vus.add(el);
  const ind = document.createElement('div'); ind.className = 'd-ind'; ind.setAttribute('aria-hidden', 'true');
  ind.innerHTML = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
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
  new MutationObserver(() => { clearTimeout(t); t = setTimeout(scan, 300); }).observe(document.body, { childList: true });
}
