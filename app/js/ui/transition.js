// Transition d'entrée dans un monde : un cercle aux couleurs du monde s'ouvre depuis le disque touché,
// le disque arrive en tournant et un compteur défile (années, heure, embarquement…), puis l'écran du monde s'affiche.
// Avec « réduire les animations » : on passe directement au monde.
import { $, motion } from '../util.js?v=2026.12.16-48';
import { MONDE } from '../mondes/index.js?v=2026.12.16-48';

let raf = 0, tmo = 0, cible = null;
/** Une entrée animée vers ce monde est-elle en cours ? (la route qui arrive ne doit alors pas l'interrompre) */
export const enEntree = k => { const tr = $('#trans'); return !!tr && !tr.hidden && cible === k; };
export function entrerMonde(k, fromEl) {
  const m = MONDE[k]; if (!m) return;
  if (motion.reduced) { location.hash = '#/' + k; return; }
  const tr = $('#trans'), r = fromEl?.getBoundingClientRect?.();
  tr.style.setProperty('--x', r ? (r.left + r.width / 2) + 'px' : '50%');
  tr.style.setProperty('--y', r ? (r.top + r.height / 2) + 'px' : '50%');
  cible = k; tr.className = 'trans tr-' + ({ ailleurs: 'ail', aujourdhui: 'auj', demain: 'dem' }[k] || k); $('#trDisc').className = 'tdisc dk ' + m.dk; $('#trSub').textContent = m.trans.sub;
  tr.hidden = false; void tr.offsetWidth; tr.classList.add('on');
  const cnt = $('#trCnt'), a = m.trans.from(), b = m.trans.to(), t0 = performance.now();
  cancelAnimationFrame(raf); clearTimeout(tmo);
  const st = t => { const p = Math.min(1, (t - t0) / 1000), e = 1 - Math.pow(1 - p, 3); cnt.textContent = m.trans.fmt(a + (b - a) * e); if (p < 1) raf = requestAnimationFrame(st); };
  cnt.textContent = m.trans.fmt(a); raf = requestAnimationFrame(st);
  tmo = setTimeout(() => { location.hash = '#/' + k; tr.classList.add('out'); tmo = setTimeout(() => { tr.classList.remove('on', 'out'); tr.hidden = true; cible = null; }, 420); }, 1250);
}
/** Interrompt la transition (retour, Échap). */
export function stopTransition() { const tr = $('#trans'); if (!tr || tr.hidden) return; cible = null; cancelAnimationFrame(raf); clearTimeout(tmo); tr.classList.remove('on', 'out'); tr.hidden = true; }

// ---------------- passage d'un univers à l'autre (en-tête, rail, raccourcis, retour) ----------------
// Le disque du monde d'arrivée couvre l'écran une fraction de seconde, puis s'ouvre en cercle sur le nouvel écran
// en tournant d'un demi-tour : court (0,5 s), sans bloquer les gestes. Rien en mouvement réduit.
let pas = null, pasT = 0;
export function passage(k, couleur) {
  if (motion.reduced) return;
  const tr = $('#trans'); if (tr && !tr.hidden) return;          // l'entrée depuis le bac a déjà sa transition
  if (!pas) { pas = document.createElement('div'); pas.className = 'passage'; pas.setAttribute('aria-hidden', 'true'); pas.innerHTML = '<i class="dk"></i>'; document.body.appendChild(pas); }
  const m = MONDE[k];
  pas.querySelector('i').className = 'dk ' + (m ? m.dk : k === 'profil' ? 'dk-me' : 'dk-acc');
  pas.style.setProperty('--pc', couleur || '#121016');
  pas.classList.remove('go'); void pas.offsetWidth; pas.classList.add('go');
  clearTimeout(pasT); pasT = setTimeout(() => pas.classList.remove('go'), 650);
}
