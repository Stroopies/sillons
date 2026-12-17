// Petits détails : les interactions qui font la différence. Tout se branche sur l'existant (observateur + écouteurs
// globaux), les mondes n'appellent que vibreAnnee (Hier) et tamponVisa (Ailleurs).
//  - disques qu'on lance du doigt (accueil, profil) et qu'on freine en posant le doigt (lecteur) ;
//  - relief des quatre mondes de l'accueil (inclinaison du téléphone, souris sur ordinateur) ;
//  - gerbe de cœurs sur J'aime, rayure sur le disque pour J'aime pas ;
//  - bulles des années 2000 qui éclatent (Hier), tampon EXCLUSIF qui s'abat sur la une (Aujourd'hui),
//    tampon de visa qui s'imprime puis file au passeport (Ailleurs).
import { $, $$, esc, motion } from '../util.js?v=2026.12.18-1';
import { store } from '../store.js?v=2026.12.18-1';
import { capteur, permission } from './pendule.js?v=2026.12.18-1';

const reduit = () => motion.reduced;
const route = () => document.body.dataset.route || 'accueil';
let geste = 0;   // dernier geste de l'utilisateur (la vibration ne répond qu'à un geste)
for (const t of ['pointerdown', 'pointermove', 'wheel', 'keydown']) addEventListener(t, e => { if (t !== 'pointermove' || e.buttons) geste = performance.now(); }, { passive: true, capture: true });

// ---------------- disques qu'on lance ----------------
const DISQUES = [
  { sel: '#hHub', rot: '#hDisc', touch: 'pan-y' },                 // accueil : Surprends-moi
  { sel: '#fDiscW', rot: '#fDisc', touch: 'none', frein: true },   // lecteur : on freine en posant le doigt
  { sel: '.P .disc-w', rot: null, touch: 'pan-y' },                // profil : le disque Face B
];
const lances = new WeakSet();
function lancable(el, d) {
  if (lances.has(el)) return; lances.add(el);
  const cible = () => (d.rot ? $(d.rot) : el) || el;
  const s = { a: 0, w: 0, raf: 0, prise: null };
  el.style.touchAction = d.touch;
  const poser = () => { cible().style.rotate = s.a.toFixed(1) + 'deg'; };
  const angle = (ev, c) => Math.atan2(ev.clientY - c[1], ev.clientX - c[0]) * 180 / Math.PI;
  el.addEventListener('pointerdown', ev => {
    if (ev.button > 0) return;
    const r = cible().getBoundingClientRect(), c = [r.left + r.width / 2, r.top + r.height / 2];
    s.prise = { c, a0: angle(ev, c), x: ev.clientX, y: ev.clientY, t: performance.now(), bouge: false };
    cancelAnimationFrame(s.raf); s.w = 0;
    if (d.frein) el.classList.add('freine');
  });
  el.addEventListener('pointermove', ev => {
    const p = s.prise; if (!p) return;
    if (!p.bouge && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 7) return;
    if (!p.bouge) { p.bouge = true; el.setPointerCapture?.(ev.pointerId); }
    const a = angle(ev, p.c); let da = a - p.a0; da = ((da + 540) % 360) - 180; p.a0 = a;
    const now = performance.now(), dt = Math.max(8, now - p.t) / 1000; p.t = now;
    s.a += da; s.w = s.w * .4 + (da / dt) * .6; poser();
  });
  const lacher = ev => {
    const p = s.prise; if (!p) return; s.prise = null; el.classList.remove('freine');
    if (!p.bouge) return;   // simple toucher : le clic du disque (lecture/pause…) passe normalement
    const mange = e => { e.stopPropagation(); e.preventDefault(); };   // le clic qui suit un lancer n'est pas un toucher
    addEventListener('click', mange, { capture: true, once: true }); setTimeout(() => removeEventListener('click', mange, true), 400);
    if (ev.type === 'pointercancel' || reduit()) return;
    let t0 = 0; const elan = now => { const dt = t0 ? Math.min(.05, (now - t0) / 1000) : 1 / 60; t0 = now; s.a += s.w * dt; s.w *= Math.exp(-1.4 * dt); poser(); if (Math.abs(s.w) > 6 && el.isConnected) s.raf = requestAnimationFrame(elan); };
    s.w = Math.max(-2400, Math.min(2400, s.w)); s.raf = requestAnimationFrame(elan);
  };
  el.addEventListener('pointerup', lacher); el.addEventListener('pointercancel', lacher);
}

// ---------------- relief des quatre mondes de l'accueil ----------------
const relief = { rx: 0, ry: 0, cx: 0, cy: 0, b0: null, g0: null, raf: 0, souris: false };
function boucleRelief() {
  relief.raf = 0;
  const M = route() === 'accueil' && $('#hMondes'); if (!M) return;
  if (capteur.ok && !relief.souris) {
    if (relief.b0 == null) { relief.b0 = capteur.beta; relief.g0 = capteur.gamma; }
    relief.b0 += (capteur.beta - relief.b0) * .01; relief.g0 += (capteur.gamma - relief.g0) * .01;   // suit lentement la tenue du téléphone
    relief.cx = Math.max(-7, Math.min(7, (capteur.beta - relief.b0) * .35)); relief.cy = Math.max(-7, Math.min(7, -(capteur.gamma - relief.g0) * .35));
  }
  relief.rx += (relief.cx - relief.rx) * .12; relief.ry += (relief.cy - relief.ry) * .12;
  const ang = Math.hypot(relief.rx, relief.ry), v = ang > .05 ? `${(relief.rx / ang).toFixed(3)} ${(relief.ry / ang).toFixed(3)} 0 ${ang.toFixed(2)}deg` : '';
  for (const t of M.children) if (!t.matches('.cdisc, #hHub')) t.style.rotate = v;
  if (ang > .05 || capteur.ok || relief.souris) relief.raf = requestAnimationFrame(boucleRelief);
}
const relancerRelief = () => { if (!relief.raf && !reduit()) relief.raf = requestAnimationFrame(boucleRelief); };

// ---------------- J'aime : gerbe de cœurs ; J'aime pas : rayure ----------------
const LIKE = '[data-g="love"], #hLove, #fRate [data-r="like"], #aKeep';
const NOPE = '[data-g="nope"], #hNope, #fRate [data-r="dislike"]';
const COEUR = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 20s-7.5-4.8-7.5-10.3A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.4C19.5 15.2 12 20 12 20z"/></svg>';
function gerbe(b) {
  const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, c = getComputedStyle(b).color;
  for (let i = 0; i < 8; i++) {
    const h = document.createElement('i'); h.className = 'det-coeur'; h.innerHTML = COEUR; h.style.left = cx + 'px'; h.style.top = cy + 'px'; h.style.color = i % 3 ? '#FF5A7A' : c;
    document.body.appendChild(h);
    const a = -Math.PI / 2 + (i - 3.5) * .38 + (Math.random() - .5) * .3, d = 34 + Math.random() * 30, s = .55 + Math.random() * .5;
    h.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(${s}) rotate(${(Math.random() - .5) * 50}deg)`, opacity: 1, offset: .6 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.2}px), calc(-50% + ${Math.sin(a) * d * 1.2 - 14}px)) scale(${s * .8})`, opacity: 0 }], { duration: 720 + Math.random() * 200, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.then(() => h.remove(), () => h.remove());
  }
  b.animate([{ scale: 1 }, { scale: 1.28 }, { scale: .94 }, { scale: 1 }], { duration: 420, easing: 'ease-out' });
}
function rayure(b) {
  const br = b.getBoundingClientRect();
  const disques = ['#fDiscW', '#hHub', '#mini .ring'].map(s => $(s)).filter(e => e && e.offsetParent && e.getBoundingClientRect().width > 20);
  const d = disques.sort((x, y) => { const a = x.getBoundingClientRect(), c = y.getBoundingClientRect(); return Math.hypot(a.left - br.left, a.top - br.top) - Math.hypot(c.left - br.left, c.top - br.top); })[0];
  if (!d) return;
  const r = d.getBoundingClientRect(), R = Math.min(r.width, r.height) / 2, a = (Math.random() * 40 + 20) * Math.PI / 180;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'det-raye');
  Object.assign(svg.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
  const cx = r.width / 2, cy = r.height / 2, x1 = cx - Math.cos(a) * R * .85, y1 = cy - Math.sin(a) * R * .85, x2 = cx + Math.cos(a) * R * .85, y2 = cy + Math.sin(a) * R * .85;
  svg.innerHTML = `<path d="M${x1} ${y1} Q ${cx + R * .2} ${cy - R * .15} ${x2} ${y2}" pathLength="1"/>`;
  document.body.appendChild(svg);
  const p = svg.firstChild;
  p.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 180, easing: 'ease-in', fill: 'both' });
  svg.animate([{ opacity: 1 }, { opacity: 1, offset: .5 }, { opacity: 0 }], { duration: 900, easing: 'ease-out' }).finished.then(() => svg.remove(), () => svg.remove());
  d.animate([{ translate: '0 0' }, { translate: '-2px 1px' }, { translate: '2px -1px' }, { translate: '0 0' }], { duration: 160 });
}

// ---------------- Hier : vibration à chaque année, bulles qui éclatent ----------------
/** Appelée par Hier à chaque année : un petit cran sous le doigt (Android ; l'iPhone ne vibre pas depuis un site). */
export function vibreAnnee(decennie) {
  if (reduit() || !navigator.vibrate || performance.now() - geste > 900) return;
  try { navigator.vibrate(decennie ? 14 : 5); } catch { }
}
function bulle(ev) {
  if (route() !== 'hier' || reduit() || ev.target.closest('button, a, input, [role="slider"], .h-hit, .h-stage, .h-strip, .mbar, #mini, .full')) return;
  for (const b of $$('.h-bg.b5.on .h-bul > i.m')) {
    if (b.dataset.eclate) continue;
    const r = b.getBoundingClientRect(), R = r.width / 2;
    if (Math.hypot(ev.clientX - (r.left + R), ev.clientY - (r.top + R)) > R + 6) continue;
    b.dataset.eclate = '1';
    for (let i = 0; i < 7; i++) {   // gouttelettes
      const g = document.createElement('i'); g.className = 'det-goutte'; g.style.left = r.left + R + 'px'; g.style.top = r.top + R + 'px'; document.body.appendChild(g);
      const a = i / 7 * Math.PI * 2 + Math.random() * .4, d = R * (.9 + Math.random() * .6);
      g.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: .9 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(.3)`, opacity: 0 }], { duration: 420, easing: 'ease-out' }).finished.then(() => g.remove(), () => g.remove());
    }
    b.animate([{ scale: 1, opacity: 1 }, { scale: 1.35, opacity: .5, offset: .5 }, { scale: 1.6, opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.then(() => {
      setTimeout(() => { b.getAnimations().forEach(a => a.effect?.getKeyframes?.().some(k => 'scale' in k) && a.cancel()); b.animate([{ opacity: 0, scale: .3 }, { opacity: 1, scale: 1 }], { duration: 900, easing: 'cubic-bezier(.2,.8,.3,1.2)' }); delete b.dataset.eclate; }, 3500 + Math.random() * 3000);
    }, () => { });
    return;
  }
}

// ---------------- Ailleurs : le tampon de visa ----------------
/** Nouveau pays visité : un visa s'imprime sur le billet, puis file vers le passeport. */
export function tamponVisa(code, pays) {
  if (reduit()) return;
  const dest = ['.ail .ac-ppt', '#aPassBtn'].map(s => $(s)).find(e => e && e.offsetParent);
  const zone = $('.ail .ticket') || $('.ail'); if (!zone) return;
  const z = zone.getBoundingClientRect(), d = new Date();
  const t = document.createElement('div'); t.className = 'det-visa';
  t.innerHTML = `<small>VISA · ${esc(d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }).toUpperCase())}</small><b>${esc(code)}</b><span>${esc(pays)}</span>`;
  t.style.left = (z.left + z.width * .32) + 'px'; t.style.top = (z.top + z.height * .5) + 'px';
  document.body.appendChild(t);
  const rot = -10 + Math.random() * 8;
  const pose = t.animate([{ transform: `translate(-50%,-50%) scale(2.6) rotate(${rot - 14}deg)`, opacity: 0 }, { transform: `translate(-50%,-50%) scale(.9) rotate(${rot}deg)`, opacity: 1, offset: .55 }, { transform: `translate(-50%,-50%) scale(1.04) rotate(${rot}deg)`, offset: .8 }, { transform: `translate(-50%,-50%) scale(1) rotate(${rot}deg)`, opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
  zone.animate([{ translate: '0 0' }, { translate: '0 3px', offset: .5 }, { translate: '0 0' }], { duration: 200, delay: 260 });
  pose.finished.then(() => new Promise(r => setTimeout(r, 1100))).then(() => {
    const a = t.getBoundingClientRect(), b = dest?.getBoundingClientRect();
    const dx = b ? b.left + b.width / 2 - (a.left + a.width / 2) : 0, dy = b ? b.top + b.height / 2 - (a.top + a.height / 2) : -40;
    return t.animate([{ transform: `translate(-50%,-50%) rotate(${rot}deg)`, opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.25) rotate(${rot + 20}deg)`, opacity: .2 }], { duration: 520, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' }).finished;
  }).then(() => { t.remove(); dest?.animate([{ scale: 1 }, { scale: 1.18 }, { scale: .96 }, { scale: 1 }], { duration: 420, easing: 'ease-out' }); }, () => t.remove());
}

// ---------------- Aujourd'hui : le tampon EXCLUSIF ----------------
let vuTampon = null;
const tampons = new WeakSet();
function guetterTampon(el) {
  if (tampons.has(el) || el.hidden || reduit()) return; tampons.add(el);
  const ed = new Date().toISOString().slice(0, 10); if (store.get('app.auj.tampon', '') === ed) return;   // une fois par édition
  vuTampon ??= new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting && e.intersectionRatio > .6) { vuTampon.unobserve(e.target); abattre(e.target); } }, { threshold: [.6] });
  vuTampon.observe(el);
}
function abattre(el) {
  if (el.closest('#guide')) return;
  store.set('app.auj.tampon', new Date().toISOString().slice(0, 10));
  el.style.opacity = '0';
  setTimeout(() => {
    el.style.opacity = '';
    el.animate([{ transform: 'scale(3.2) rotate(32deg)', opacity: 0 }, { transform: 'scale(.88) rotate(12deg)', opacity: 1, offset: .6 }, { transform: 'scale(1.05) rotate(14.5deg)', offset: .82 }, { transform: 'scale(1) rotate(14deg)', opacity: 1 }], { duration: 480, easing: 'cubic-bezier(.35,.6,.4,1)', fill: 'backwards' });
    el.closest('.unehead, .top')?.animate([{ translate: '0 0' }, { translate: '1px 3px', offset: .3 }, { translate: '-1px 0' }, { translate: '0 0' }], { duration: 220, delay: 280 });
  }, 350);
}

// ---------------- branchement ----------------
export function initDetails() {
  if (reduit()) return;
  let prevu = 0;
  const chercher = () => { prevu = 0;
    for (const d of DISQUES) $$(d.sel).forEach(el => lancable(el, d));
    $$('.qj .ustamp:not([hidden])').forEach(guetterTampon);
    if (route() === 'accueil') relancerRelief();
  };
  new MutationObserver(() => { if (!prevu) prevu = requestAnimationFrame(chercher); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  chercher();
  // J'aime / J'aime pas : après le clic, si le bouton est bien passé à « aimé »
  document.addEventListener('click', e => {
    const l = e.target.closest(LIKE), n = !l && e.target.closest(NOPE);
    if (l) { const r = l.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;   // le clic a pu redessiner le bouton : on garde la position du doigt
      // le bouton peut être redessiné par le clic : on retrouve celui qui est à la même place
      let n = 0; const voir = () => { const b = l.isConnected ? l : document.elementFromPoint(x, y)?.closest(LIKE); if (b?.getAttribute('aria-pressed') === 'true') return gerbe(b); if (++n < 8) setTimeout(voir, 50); };
      setTimeout(voir, 30); }
    else if (n) setTimeout(() => rayure(n.isConnected ? n : document.elementFromPoint(e.clientX, e.clientY)?.closest(NOPE) || n), 0);
  }, true);   // en capture : avant que le bouton redessine son icône (la cible du clic serait alors détachée)
  addEventListener('pointerdown', e => {
    bulle(e);
    if (route() === 'accueil' && e.target.closest('.H')) permission();   // iPhone : l'inclinaison demande une autorisation, au premier geste
  }, { passive: true });
  // relief à la souris sur ordinateur
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || route() !== 'accueil') return;
    const M = $('#hMondes'); if (!M) return; const r = M.getBoundingClientRect();
    const dx = (e.clientX - (r.left + r.width / 2)) / r.width, dy = (e.clientY - (r.top + r.height / 2)) / r.height;
    relief.souris = Math.abs(dx) < .9 && Math.abs(dy) < .9;
    relief.cx = relief.souris ? Math.max(-6, Math.min(6, -dy * 9)) : 0; relief.cy = relief.souris ? Math.max(-6, Math.min(6, dx * 9)) : 0;
    relancerRelief();
  }, { passive: true });
  addEventListener('deviceorientation', relancerRelief, { passive: true });
}
