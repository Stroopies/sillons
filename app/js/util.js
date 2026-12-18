import { t as _t, LOC } from './i18n.js?v=2026.12.18-37';
// Outils partagés : sélecteurs, échappement HTML, normalisation des noms, icônes, préférences de mouvement.

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Échappe une valeur avant de l'insérer dans du HTML. */
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * Normalisation d'un titre ou d'un nom d'artiste (reprise telle quelle de l'ancienne app,
 * pour que les clés des notes restent identiques) : sans accents, sans « feat. », sans ponctuation.
 */
export const norm = s => {
  const t = String(s || '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  const c = t.replace(/\((feat|ft|with|con)[^)]*\)|\[[^\]]*\]|\s-\s.*$|\s(feat|ft)\.?\s.*$/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return c || t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
};
/** Clés « titre|artiste » d'un morceau : une note donnée sur Deezer vaut aussi pour la version Spotify. */
export const keysOf = it => { const t = norm(it.title); if (!t) return []; return (it.artists || []).map(a => norm(a)).filter(Boolean).map(a => t + '|' + a); };

/** Nombre de fans lisible (« 12 k fans »). */
export const fans = n => n == null ? '' : n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + (" " + _t("M fans") + "") : n >= 1e3 ? Math.round(n / 1e3) + ' k fans' : n + ' fans';
export const nfr = n => Number(n || 0).toLocaleString(LOC);
export const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Adresse d'image sûre (https, sans caractères qui casseraient un url("…") CSS). */
export const safeImg = u => typeof u === 'string' && /^https:\/\/[^"'\s()\\]+$/.test(u) ? u : '';
/** Temps « 0:27 ». */
export const mmss = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
/** Exécute une tâche quand le navigateur est libre (jamais pendant le premier affichage). */
export const idle = (fn, timeout = 2500) => ('requestIdleCallback' in window ? requestIdleCallback(fn, { timeout }) : setTimeout(fn, 300));

// ---------- icônes (traits des maquettes) ----------
const P = {
  play: '<path fill="currentColor" d="M7 5v14l12-7z"/>',
  pause: '<path fill="currentColor" d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  next: '<path fill="currentColor" d="M5 5v14l10-7zM16 5h3v14h-3z"/>',
  prev: '<path fill="currentColor" d="M19 5v14L9 12zM5 5h3v14H5z"/>',
  heart: '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 20s-7.5-4.8-7.5-10.3A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.4C19.5 15.2 12 20 12 20z"/>',
  heartFull: '<path fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M12 20s-7.5-4.8-7.5-10.3A4.2 4.2 0 0 1 12 7.3a4.2 4.2 0 0 1 7.5 2.4C19.5 15.2 12 20 12 20z"/>',
  meh: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7.5 13c1.5-1.6 3-1.6 4.5 0s3 1.6 4.5 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  nope: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M6.2 17.8 17.8 6.2" stroke="currentColor" stroke-width="2"/>',
  down: '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  queue: '<path d="M4 6h12M4 11h12M4 16h7M17 14v6l4-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  spk: '<path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ppl: '<circle cx="9" cy="8" r="3.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 5.5a3 3 0 0 1 0 5.6M18 14.3c1.7.6 2.8 2.2 3 4.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  kbd: '<rect x="3" y="6" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  tap: '<path fill="currentColor" d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10l5.2.9a2 2 0 0 1 1.6 2.3l-1 5.3A2 2 0 0 1 15.8 20H11a2 2 0 0 1-1.6-.8L5.6 14a1.4 1.4 0 0 1 2-2z"/>',
  retry: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ext: '<path d="M7 17 17 7M9 7h8v8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
};
export const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[n]}</svg>`;

// ---------- réduire les animations : préférence système OU réglage interne ----------
const mq = matchMedia('(prefers-reduced-motion: reduce)');
export const motion = {
  get reduced() { return document.documentElement.classList.contains('rm'); },
  apply(setting) { document.documentElement.classList.toggle('rm', !!setting || mq.matches); },
};
mq.addEventListener?.('change', () => motion.apply(localStorage.getItem('sillons.app.reduceMotion') === 'true'));

/** Texte d'une ligne qui doit tenir dans son cadre, quelle que soit la langue (« Yesterday », « Gestern »…) :
 *  la police rétrécit pas à pas jusqu'à ce que le texte tienne (jamais sous « min » px). */
export function ajuster(el, cadre = el.parentElement, min = 12) {
  if (!el || !cadre) return;
  el.style.fontSize = '';
  let f = parseFloat(getComputedStyle(el).fontSize), i = 0;
  const large = () => el.scrollWidth > cadre.clientWidth + 1 || el.getBoundingClientRect().width > cadre.getBoundingClientRect().width + 1;
  while (large() && f > min && i++ < 40) { f -= 1; el.style.fontSize = f + 'px'; }
}
