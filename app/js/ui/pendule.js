// Pendentifs : les objets suspendus de l'appli (étiquette « Fragile musique » d'Ailleurs, désodorisant soleil de Demain)
// se balancent pour de vrai. Un pendule amorti, poussé par une petite brise ; on le lance du doigt (on l'attrape, on le
// lâche avec son élan) ; sur téléphone il reste d'aplomb quand on incline l'écran et sursaute quand on le secoue.
// Un seul observateur trouve les pendentifs dès qu'ils apparaissent : les mondes n'ont rien à appeler.
import { motion } from '../util.js?v=2026.12.18-66';

const CIBLES = '.ail .tag, .dem .fresh';
const vus = new WeakSet(), actifs = new Set();
let incl = 0, secousse = 0, capteurs = false, demande = false, raf = 0, dernier = 0;
/** Inclinaison du téléphone, partagée avec les autres détails (relief des mondes de l'accueil). */
export const capteur = { gamma: 0, beta: 0, ok: false };

/** Capteurs du téléphone. Sur iPhone il faut une permission, demandée au premier geste sur un pendentif. */
function ecouterCapteurs() {
  if (capteurs) return; capteurs = true;
  addEventListener('deviceorientation', e => {
    if (e.gamma == null) return;
    const paysage = Math.abs(screen.orientation?.angle ?? window.orientation ?? 0) === 90;
    const g = paysage ? (e.beta || 0) * Math.sign(screen.orientation?.angle ?? window.orientation ?? 1) : e.gamma;
    incl = Math.max(-35, Math.min(35, g));
    capteur.gamma = e.gamma; capteur.beta = e.beta || 0; capteur.ok = true;
  });
  addEventListener('devicemotion', e => { const x = e.acceleration?.x; if (x != null && Math.abs(x) > 1.2) secousse += x * 9; });
}
export function permission() {
  if (demande) return; demande = true;
  const D = window.DeviceOrientationEvent, M = window.DeviceMotionEvent;
  if (D?.requestPermission) Promise.all([D.requestPermission().catch(() => 'denied'), M?.requestPermission?.().catch(() => 'denied')]).then(r => { if (r[0] === 'granted') ecouterCapteurs(); });
  else ecouterCapteurs();
}

function pendre(el) {
  if (vus.has(el)) return; vus.add(el);
  const p = { el, th: 0, w: 0, prise: null, phase: Math.random() * 6 };
  el.style.animation = 'none'; el.classList.add('pendu');
  // le point d'attache ne bouge pas pendant la rotation : on le mesure à plat, une fois, au moment de la prise
  const pivot = () => { const t = el.style.transform; el.style.transform = 'none'; const r = el.getBoundingClientRect(), o = getComputedStyle(el).transformOrigin.split(' ').map(parseFloat); el.style.transform = t; return [r.left + o[0], r.top + o[1]]; };
  const angle = ev => { const [px, py] = p.prise.piv; return Math.atan2(ev.clientX - px, ev.clientY - py) * -180 / Math.PI; };
  el.addEventListener('pointerdown', ev => {
    permission(); ev.preventDefault(); ev.stopPropagation(); el.setPointerCapture?.(ev.pointerId);
    p.prise = { piv: pivot(), t: performance.now(), a: 0 }; p.prise.d = angle(ev) - p.th; p.w = 0;
  });
  el.addEventListener('pointermove', ev => {
    if (!p.prise) return; const now = performance.now(), a = Math.max(-80, Math.min(80, angle(ev) - p.prise.d)), dt = Math.max(8, now - p.prise.t) / 1000;
    p.w = p.w * .5 + ((a - p.th) / dt) * .5; p.th = a; p.prise.t = now;
  });
  const lacher = () => { if (!p.prise) return; p.prise = null; p.w = Math.max(-900, Math.min(900, p.w)); };
  el.addEventListener('pointerup', lacher); el.addEventListener('pointercancel', lacher);
  el.addEventListener('click', ev => ev.stopPropagation());
  actifs.add(p); if (!raf) { dernier = 0; raf = requestAnimationFrame(boucle); }
}

function boucle(now) {
  raf = 0;
  const dt = dernier ? Math.min(.05, (now - dernier) / 1000) : 1 / 60; dernier = now;
  const s = secousse; secousse = 0;
  for (const p of actifs) {
    if (!p.el.isConnected) { actifs.delete(p); continue; }
    if (p.prise || !p.el.offsetParent) { if (!p.prise) continue; }
    else {
      // brise légère (la voiture roule, le guichet vit) + aplomb : un objet suspendu reste vertical quand l'écran penche
      const repos = -incl + 5 * Math.sin(now / 1000 * 1.9 + p.phase), k = 38, c = 2.1;
      p.w += (-k * (p.th - repos) - c * p.w) * dt + s;
      p.th += p.w * dt; p.th = Math.max(-85, Math.min(85, p.th));
    }
    p.el.style.transform = `rotate(${p.th.toFixed(2)}deg)`;
  }
  if (actifs.size && !document.hidden) raf = requestAnimationFrame(boucle);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && actifs.size && !raf) { dernier = 0; raf = requestAnimationFrame(boucle); } });

export function initPendules() {
  if (motion.reduced) return;   // « réduire les animations » : les pendentifs restent immobiles
  const chercher = () => document.querySelectorAll(CIBLES).forEach(pendre);
  new MutationObserver(chercher).observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
  chercher();
  // Android et ordinateurs : pas de permission à demander
  if (!window.DeviceOrientationEvent?.requestPermission) ecouterCapteurs();
}
