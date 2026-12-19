// Platine (ordinateur, ≥ 1100 px) : panneau de droite masquable et redimensionnable, comme les volets de Spotify.
// Réglage propre à cet appareil (largeur d'écran) : clé locale « app.platine », non synchronisée.
// Barre du bas (ordinateur, souris) : un bouton volume, utile quand la platine est masquée ou la fenêtre étroite.
import { $ } from '../util.js?v=2026.12.18-66';
import { store } from '../store.js?v=2026.12.18-66';
import { t as _t } from '../i18n.js?v=2026.12.18-66';
import { setVolume, volume } from '../player.js?v=2026.12.18-66';

const MIN = 300, DEF = 360;
const bureau = () => matchMedia('(min-width:1100px)').matches;
const max = () => Math.max(MIN, Math.min(620, innerWidth - 88 - 520));   // le monde garde au moins 520 px
const etat = () => ({ w: DEF, ferme: false, ...(store.get('app.platine', {}) || {}) });
const ICO_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM15 5v14M9 10l2 2-2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICO_O = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM15 5v14M11 10l-2 2 2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICO_V = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

function appliquer(e = etat(), annoncer = true) {
  const w = Math.max(MIN, Math.min(max(), e.w || DEF));
  document.documentElement.style.setProperty('--platw-u', w + 'px');
  document.body.classList.toggle('sans-platine', !!e.ferme);
  const p = $('.plat-poignee'); if (p) p.setAttribute('aria-valuenow', w);
  // les mondes recalculent leur mise en page (disque d'Hier, colonnes du journal…)
  if (annoncer) requestAnimationFrame(() => dispatchEvent(new Event('resize')));
}
const sauver = x => { const e = { ...etat(), ...x }; store.set('app.platine', e); appliquer(e); };
export const masquerPlatine = () => sauver({ ferme: true });
export const montrerPlatine = () => sauver({ ferme: false });

export function initPlatine() {
  const full = $('#full'), mini = $('#mini'); if (!full || !mini) return;
  // bouton « masquer » dans l'en-tête de la platine, poignée sur son bord gauche
  full.querySelector('.fh')?.insertAdjacentHTML('beforeend', `<button type="button" class="plat-x" aria-label="${_t("Masquer la platine")}" title="${_t("Masquer la platine")}">${ICO_X}</button>`);
  full.insertAdjacentHTML('afterbegin', `<div class="plat-poignee" role="separator" aria-orientation="vertical" tabindex="0" aria-label="${_t("Largeur de la platine")}" aria-valuemin="${MIN}" aria-valuemax="620" title="${_t("Glisse pour changer la largeur · double-clic : largeur d’origine")}"></div>`);
  full.querySelector('.plat-x').addEventListener('click', e => { e.stopPropagation(); masquerPlatine(); mini.querySelector('.plat')?.focus(); });
  // barre du bas : volume (souris) et retour de la platine (ordinateur, platine masquée)
  mini.insertAdjacentHTML('beforeend', `<button type="button" class="b vol" aria-label="${_t("Volume")}" aria-expanded="false" title="${_t("Volume")}">${ICO_V}</button>
    <button type="button" class="b plat" aria-label="${_t("Afficher la platine")}" title="${_t("Afficher la platine")}">${ICO_O}</button>
    <div class="mvolp" hidden><label class="sr" for="mVol">${_t("Volume")}</label><input type="range" id="mVol" min="0" max="100" step="1"><span></span></div>`);
  // et en haut à droite, là où était la platine
  document.body.insertAdjacentHTML('beforeend', `<button type="button" class="plat-ouvrir" aria-label="${_t("Afficher la platine")}" title="${_t("Afficher la platine")}">${ICO_O}<span>${_t("Platine")}</span></button>`);
  document.querySelector('.plat-ouvrir').addEventListener('click', () => { montrerPlatine(); $('#full .plat-x')?.focus(); });
  const pop = mini.querySelector('.mvolp'), rng = pop.querySelector('input'), lab = pop.querySelector('span'), bv = mini.querySelector('.vol');
  const majV = () => { const v = Math.round(volume() * 100); rng.value = v; lab.textContent = v; const f = $('#fVol'); if (f) f.value = v; };
  rng.addEventListener('input', () => { setVolume(rng.value / 100); lab.textContent = rng.value; const f = $('#fVol'); if (f) f.value = rng.value; });
  $('#fVol')?.addEventListener('input', majV);
  const fermerPop = () => { pop.hidden = true; bv.setAttribute('aria-expanded', 'false'); };
  // capture : ces boutons ne doivent pas ouvrir le lecteur plein écran (clic sur la barre)
  mini.addEventListener('click', e => {
    if (e.target.closest('.vol')) { e.stopImmediatePropagation(); majV(); pop.hidden = !pop.hidden; bv.setAttribute('aria-expanded', String(!pop.hidden)); if (!pop.hidden) rng.focus(); return; }
    if (e.target.closest('.plat')) { e.stopImmediatePropagation(); montrerPlatine(); return; }
    if (e.target.closest('.mvolp')) { e.stopImmediatePropagation(); return; }
    // ordinateur, platine masquée : toucher la barre ramène la platine plutôt que d'ouvrir le plein écran téléphone
    if (bureau() && document.body.classList.contains('sans-platine') && e.target.closest('.open')) { e.stopImmediatePropagation(); montrerPlatine(); }
  }, true);
  mini.addEventListener('pointerup', e => { if (e.target.closest('.vol,.plat,.mvolp')) e.stopImmediatePropagation(); }, true);
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !e.target.closest('.mvolp,.vol')) fermerPop(); });
  pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); fermerPop(); bv.focus(); } });

  // poignée : glisser, flèches, double-clic
  const p = full.querySelector('.plat-poignee');
  p.addEventListener('pointerdown', e => {
    e.preventDefault(); p.setPointerCapture(e.pointerId); p.classList.add('on'); document.body.classList.add('redim');
    const bouge = ev => { document.documentElement.style.setProperty('--platw-u', Math.max(MIN, Math.min(max(), innerWidth - ev.clientX)) + 'px'); };
    const fin = ev => { p.removeEventListener('pointermove', bouge); p.classList.remove('on'); document.body.classList.remove('redim'); sauver({ w: Math.round(Math.max(MIN, Math.min(max(), innerWidth - ev.clientX))) }); };
    p.addEventListener('pointermove', bouge); p.addEventListener('pointerup', fin, { once: true }); p.addEventListener('pointercancel', fin, { once: true });
  });
  p.addEventListener('dblclick', () => sauver({ w: DEF }));
  p.addEventListener('keydown', e => { const d = { ArrowLeft: 16, ArrowRight: -16, Home: 999, End: -999 }[e.key]; if (d == null) return; e.preventDefault(); sauver({ w: Math.max(MIN, Math.min(max(), etat().w + d)) }); });
  appliquer(etat(), false);
  addEventListener('resize', () => { const e = etat(), w = Math.max(MIN, Math.min(max(), e.w)); document.documentElement.style.setProperty('--platw-u', w + 'px'); });
}
