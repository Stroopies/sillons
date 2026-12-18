// Invitations aux gestes : la première fois, un doigt fantôme montre le geste caché d'un écran (tourner le disque
// d'Hier, glisser la bande des pays, glisser l'aiguille de Demain, lancer le disque de l'accueil, attraper l'étiquette
// d'Ailleurs), avec une phrase courte. Une seule invitation par visite d'écran, trois fois au plus par geste, et plus
// jamais une fois le geste fait (app.invites, synchronisé : même mémoire sur le téléphone et l'ordinateur).
// Rien si « réduire les animations », tant que le tuto de l'écran n'a pas été vu, pendant un tuto (il efface l'invitation
// en s'ouvrant), ou si l'utilisateur touche déjà l'écran.
import { store } from '../store.js?v=2026.12.18-61';
import { on } from '../events.js?v=2026.12.18-61';
import { motion } from '../util.js?v=2026.12.18-61';
import { t as _t } from '../i18n.js?v=2026.12.18-61';

const CLE = 'app.invites', MAX = 3, ATTENTE = 2600;
const INVITES = [
  { k: 'accueil-disque', route: '', sel: '#hHub', geste: 'tourner', txt: _t("Lance le disque du doigt") },
  { k: 'hier-disque', route: 'hier', sel: '#hHit', geste: 'tourner', pos: 'dedans', txt: _t("Tourne le disque pour changer d’année") },
  { k: 'hier-pays', route: 'hier', sel: '#hGlass', geste: 'glisser', txt: _t("Glisse pour changer de pays") },
  { k: 'ailleurs-tag', route: 'ailleurs', sel: '.ail .tag', geste: 'balancer', txt: _t("Attrape l’étiquette") },
  { k: 'demain-aiguille', route: 'demain', sel: '.dem .dial', geste: 'glisser', pos: 'dessus', txt: _t("Glisse l’aiguille pour changer de station") },
];

const etat = () => store.get(CLE, {}) || {};
const noter = (k, v) => store.set(CLE, { ...etat(), [k]: v });
const vu = k => { const v = etat()[k]; return v === -1 || v >= MAX; };
const guideOuvert = () => !!document.querySelector('#guide.on') || !!document.querySelector('dialog[open]');
// jamais avant d'avoir vu le guide de l'écran : la première visite appartient au tuto
const guideVu = route => route === '' ? !!store.get('app.guideVu', 0) : !!(store.get('app.guideMondes', {}) || {})[route];
const visible = el => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 30 && r.height > 20 && r.top >= 40 && r.bottom <= innerHeight - 40 ? r : null; };

let timer = 0, enCours = null, touche = 0;

function chemin(geste, r) {
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  if (geste === 'tourner') {
    const R = Math.min(r.width, r.height) * .36, pts = [];
    for (let a = -150; a <= -30; a += 10) { const t = a * Math.PI / 180; pts.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }
    return pts;
  }
  if (geste === 'balancer') return [[cx - 4, cy], [cx + 26, cy + 6], [cx - 18, cy + 2], [cx + 10, cy + 4], [cx, cy]];
  const d = Math.min(70, r.width * .3);
  return [[cx + d, cy], [cx - d, cy]];
}

function montrer(inv, el, r) {
  enCours?.remove();
  const box = document.createElement('div'); box.className = 'gst-inv'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<i class="iv-doigt"></i><span class="iv-txt"><b>${inv.txt}</b></span>`;
  document.body.appendChild(box); enCours = box;
  const doigt = box.firstElementChild, txt = box.lastElementChild, pts = chemin(inv.geste, r);
  // la phrase : sous la cible (au-dessus si la place manque), au-dessus ou dans la cible quand dessous il y a des boutons
  const tw = Math.min(360, innerWidth - 24), tx = Math.max(12, Math.min(innerWidth - tw - 12, r.left + r.width / 2 - tw / 2));
  const top = inv.pos === 'dedans' ? r.top + r.height * .62 : inv.pos === 'dessus' && r.top > 110 ? r.top - 46 : r.bottom + 44 < innerHeight - 90 ? r.bottom + 10 : r.top - 46;
  txt.style.cssText = `left:${tx}px;width:${tw}px;top:${top}px`;
  const kf = pts.map(([x, y], i) => ({ transform: `translate(${x - 17}px,${y - 17}px) scale(${i === 0 ? .8 : 1})`, opacity: i === 0 ? 0 : 1 }));
  kf.push({ ...kf.at(-1), opacity: 0 });
  doigt.animate(kf, { duration: 1500, iterations: 2, easing: 'ease-in-out' });
  const fin = () => { box.classList.add('part'); setTimeout(() => box.remove(), 400); if (enCours === box) enCours = null; };
  setTimeout(fin, 3400);
  noter(inv.k, (etat()[inv.k] || 0) + 1);
}

function planifier(route) {
  clearTimeout(timer); enCours?.remove(); enCours = null;
  if (motion.reduced) return;
  const t0 = performance.now();
  timer = setTimeout(() => {
    if (touche > t0 || guideOuvert() || !guideVu(route) || (document.body.dataset.route || 'accueil') !== (route || 'accueil')) return;
    for (const inv of INVITES) {
      if (inv.route !== route || vu(inv.k)) continue;
      const el = document.querySelector(inv.sel), r = visible(el);
      if (r) return montrer(inv, el, r);
    }
  }, ATTENTE);
}

export function initInvites() {
  addEventListener('pointerdown', e => {
    touche = performance.now();
    if (enCours) { enCours.remove(); enCours = null; }
    // le geste est fait : on ne le montrera plus
    for (const inv of INVITES) if (etat()[inv.k] !== -1 && e.target.closest?.(inv.sel)) noter(inv.k, -1);
  }, { capture: true, passive: true });
  addEventListener('scroll', () => { if (enCours) { enCours.remove(); enCours = null; } }, { passive: true });
  // un tuto qui s'ouvre (ou qu'on relance avec « ? ») efface aussitôt l'invitation, et annule celle en attente
  const g = document.getElementById('guide');
  if (g) new MutationObserver(() => { if (!g.classList.contains('on')) return; clearTimeout(timer); if (enCours) { enCours.remove(); enCours = null; } }).observe(g, { attributes: true, attributeFilter: ['class'] });
  on('route', k => { if (k === '') planifier(''); else clearTimeout(timer); });
  on('monde-pret', k => planifier(k));
  if ((document.body.dataset.route || 'accueil') === 'accueil') planifier('');
}
