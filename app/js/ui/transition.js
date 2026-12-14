// Transition d'entrée dans un monde : un cercle aux couleurs du monde s'ouvre depuis le disque touché,
// le disque arrive en tournant et un compteur défile (années, heure, embarquement…), puis l'écran du monde s'affiche.
// Avec « réduire les animations » : on passe directement au monde.
import { $, motion } from '../util.js?v=2026.12.14-22';
import { MONDE } from '../mondes/index.js?v=2026.12.14-22';

let raf = 0, tmo = 0;
export function entrerMonde(k, fromEl) {
  const m = MONDE[k]; if (!m) return;
  if (motion.reduced) { location.hash = '#/' + k; return; }
  const tr = $('#trans'), r = fromEl?.getBoundingClientRect?.();
  tr.style.setProperty('--x', r ? (r.left + r.width / 2) + 'px' : '50%');
  tr.style.setProperty('--y', r ? (r.top + r.height / 2) + 'px' : '50%');
  tr.className = 'trans tr-' + k; $('#trDisc').className = 'tdisc dk ' + m.dk; $('#trSub').textContent = m.trans.sub;
  tr.hidden = false; void tr.offsetWidth; tr.classList.add('on');
  const cnt = $('#trCnt'), a = m.trans.from(), b = m.trans.to(), t0 = performance.now();
  cancelAnimationFrame(raf); clearTimeout(tmo);
  const st = t => { const p = Math.min(1, (t - t0) / 1000), e = 1 - Math.pow(1 - p, 3); cnt.textContent = m.trans.fmt(a + (b - a) * e); if (p < 1) raf = requestAnimationFrame(st); };
  cnt.textContent = m.trans.fmt(a); raf = requestAnimationFrame(st);
  tmo = setTimeout(() => { location.hash = '#/' + k; tr.classList.add('out'); tmo = setTimeout(() => { tr.classList.remove('on', 'out'); tr.hidden = true; }, 420); }, 1250);
}
/** Interrompt la transition (retour, Échap). */
export function stopTransition() { const tr = $('#trans'); if (!tr || tr.hidden) return; cancelAnimationFrame(raf); clearTimeout(tmo); tr.classList.remove('on', 'out'); tr.hidden = true; }
