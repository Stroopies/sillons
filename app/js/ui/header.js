// En-tête commun : retour, libellé, les 4 petits disques des mondes, et « ton disque » (accès au Profil).
import { esc, ic, safeImg } from '../util.js?v=2026.12.18-23';
import { MONDES } from '../mondes/index.js?v=2026.12.18-23';
import { store } from '../store.js?v=2026.12.18-23';
import { spOn } from '../spotify.js?v=2026.12.18-23';

/** Les 4 petits disques (liens vers les mondes). cur = monde affiché. */
export const discNav = cur => `<nav class="mnav" aria-label="Mondes">${MONDES.map(m =>
  `<a href="#/${m.k}" class="mnav-d" ${m.k === cur ? 'aria-current="page"' : ''} aria-label="${esc(m.nom)}" title="${esc(m.nom)} (${m.key.toUpperCase()})"><i class="dk ${m.dk}"></i></a>`).join('')}</nav>`;

/** « Ton disque » : un vinyle dont l'étiquette porte ta photo Spotify ou ton initiale. */
export function meDisc(cls = '') {
  const me = spOn() ? store.get('spMe', null) : null, img = safeImg(me?.img);
  const ini = (me?.name || '').trim()[0]?.toUpperCase() || '';
  return `<i class="dk dk-me ${cls}" ${img ? `style="--lc:url('${img}') center/cover no-repeat"` : ''}>${img ? '' : `<b class="ini">${esc(ini || '♪')}</b>`}</i>`;
}
export const meLink = (cur) => `<a href="#/profil" class="me-btn" ${cur ? 'aria-current="page"' : ''} aria-label="Ton profil" title="Ton profil (P)">${meDisc()}</a>`;

/** Barre du haut d'un écran (monde ou profil). */
export function header({ titre, monde = '', profil = false }) {
  return `<header class="mbar">
    <a class="back" href="#/" aria-label="Retour à l'accueil">${ic('back')}</a>
    <span class="ttl">${esc(titre)}</span>
    ${monde ? `<button type="button" class="aide" data-aide="${esc(monde)}" aria-label="Revoir le guide ${/^[AEIOUaeiou]/.test(titre) ? 'd’' : 'de '}${esc(titre)}" title="Revoir le guide">?</button>` : ''}
    ${discNav(monde)}
    ${meLink(profil)}
  </header>`;
}
