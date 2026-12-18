// Partager une station : un lien qui rouvre Sillons sur la même station (Hier : pays + année ; Ailleurs : pays).
// Forme du lien : …/sillons/app/#/hier/FR-1978 ou …/sillons/app/#/ailleurs/JP. Le routeur ne lit que le premier
// segment (le monde) ; le monde lit le second à son affichage avec prendreArg(), qui le retire aussitôt de l'adresse
// (un rechargement ne force donc pas la station une deuxième fois). Rien n'est envoyé nulle part : le lien ne
// contient que le monde et la station.
import { toast } from './ui/toast.js?v=2026.12.18-46';
import { t as _t } from './i18n.js?v=2026.12.18-46';

const BASE = 'https://stroopies.github.io/sillons/app/';

export const lienStation = (monde, arg) => `${BASE}#/${monde}/${encodeURIComponent(arg)}`;

/** Second segment de l'adresse pour ce monde (« FR-1978 »), ou '' ; retiré de l'adresse une fois lu. */
export function prendreArg(monde) {
  const [k, a] = location.hash.replace(/^#\/?/, '').split('/');
  if (k !== monde || !a) return '';
  history.replaceState(null, '', location.pathname + location.search + '#/' + monde);
  try { return decodeURIComponent(a); } catch { return ''; }
}

/** Feuille de partage du téléphone, sinon copie du lien. */
export async function partagerStation({ titre, texte, url }) {
  try {
    if (navigator.share) { await navigator.share({ title: titre, text: texte, url }); return; }
    await navigator.clipboard.writeText(`${texte} ${url}`); toast(_t("Lien copié : colle-le où tu veux."));
  } catch (e) { if (e?.name !== 'AbortError') toast(_t("Partage impossible ici."), { err: true }); }
}

export const ICONE_PARTAGE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></g></svg>';
