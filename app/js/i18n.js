// Langues de Sillons. Le français est la langue source : chaque texte de l'interface passe par t('texte français'),
// et le dictionnaire de la langue choisie (js/lang/xx.js) donne sa version. Un texte absent du dictionnaire reste en
// français (jamais de trou ni de clé technique à l'écran).
//  - langue : réglage « app.langue » (synchronisé entre appareils) ; sinon la langue de l'appareil ; sinon l'anglais
//    pour une langue que Sillons ne parle pas encore ;
//  - variables : t('Station {0}', [ville]) ; pluriels : tn(n, '{n} titre', '{n} titres') (règles de chaque langue) ;
//  - dates, nombres, noms de pays et de langues : fournis par le navigateur (Intl) dans la langue choisie ;
//  - « ?lang=xx » : pseudo-langue de contrôle (textes rallongés de 40 % et encadrés de ⟦ ⟧) pour repérer les
//    débordements et les textes oubliés avant toute traduction.
// Changer de langue recharge l'appli (tout est recalculé d'un coup, rien ne reste à moitié traduit).
export const LANGUES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', pt: 'Português (BR)' };
export const PRETES = ['fr', 'en', 'es', 'de', 'pt'];   // langues proposées dans le réglage
const LOCALE = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', pt: 'pt-BR', xx: 'fr-FR' };
const CHARGE = { en: () => import('./lang/en.js?v=2026.12.18-66'), es: () => import('./lang/es.js?v=2026.12.18-66'), de: () => import('./lang/de.js?v=2026.12.18-66'), pt: () => import('./lang/pt.js?v=2026.12.18-66') };   // dictionnaires (chemins écrits en clair pour l'empaquetage)

const lire = k => { try { return JSON.parse(localStorage.getItem('sillons.' + k)); } catch { return null; } };
function choisir() {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'xx' || (q && LANGUES[q])) return q;
  const r = lire('app.langue'); if (r && PRETES.includes(r)) return r;
  for (const l of navigator.languages || [navigator.language]) { const c = String(l || '').slice(0, 2).toLowerCase(); if (PRETES.includes(c)) return c; }
  return PRETES.includes('en') ? 'en' : 'fr';
}
export const LANGUE = choisir();
export const LOC = LOCALE[LANGUE] || 'fr-FR';
const PSEUDO = LANGUE === 'xx';
// pseudo-langue : +40 % de longueur (voyelles doublées), repères visibles ; les balises et {variables} sont gardées
const pseudo = s => '⟦' + s.replace(/(<[^>]*>|\{\w+\}|&\w+;)|([aeiouyéèàAEIOU])/g, (m, garde, v) => garde || v + v.toLowerCase()) + '⟧';
let DICT = {};
try { if (CHARGE[LANGUE]) DICT = (await CHARGE[LANGUE]()).default || {}; } catch (e) { console.warn('Langue indisponible', LANGUE, e); }
document.documentElement.lang = PSEUDO ? 'fr' : LANGUE;
// textes écrits en dur dans index.html (barres, rail, platine, secours) : traduits une fois au démarrage
if (LANGUE !== 'fr' && typeof document.createTreeWalker === 'function') {
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; const L = [];
  while ((n = w.nextNode())) if (/[A-Za-zÀ-ÿ]{2,}/.test(n.textContent) && !n.parentElement?.closest('script,style,svg')) L.push(n);
  for (const x of L) { const v = x.textContent, k = v.trim(); if (DICT[k] != null || PSEUDO) x.textContent = v.replace(k, PSEUDO ? pseudo(k) : DICT[k]); }
  for (const e of document.body.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) for (const a of ['aria-label', 'title', 'placeholder', 'alt']) {
    const v = e.getAttribute(a); if (v && /[A-Za-zÀ-ÿ]{2,}/.test(v) && (DICT[v] != null || PSEUDO)) e.setAttribute(a, PSEUDO ? pseudo(v) : DICT[v]);
  }
}


const remplir = (s, v) => v == null ? s : s.replace(/\{(\w+)\}/g, (m, k) => (v[k] ?? m));
/** Texte de l'interface dans la langue choisie. s : le texte français ; v : variables ({0}, {1}… ou {nom}). */
// textes demandés mais absents du dictionnaire (contrôle : window.__sillonsManque dans la console)
const MANQUE = new Set(); if (LANGUE !== 'fr') globalThis.__sillonsManque = MANQUE;
export function t(s, v) {
  if (LANGUE !== 'fr' && !PSEUDO && DICT[s] == null && /[A-Za-zÀ-ÿ]{2}/.test(s)) MANQUE.add(s);
  const r = PSEUDO ? pseudo(s) : DICT[s] ?? s;
  return remplir(r, v);
}
/** Texte enregistré (libellé d'une source dans l'historique, synchronisé) : toujours écrit en français, pour rester la
 *  même clé sur tous les appareils et dans toutes les langues ; traduit seulement à l'affichage avec tl(). */
export const fr = (s, v) => remplir(s, v);
// formes connues des libellés enregistrés ; les morceaux variables sont traduits à leur tour (villes, pays…)
const FORMES = ['Aujourd’hui · Top 50 {0}', 'Aujourd’hui · {0} · {1}', 'Aujourd’hui · {0}', 'Ailleurs · {0}', 'Artiste · {0} · aléatoire', 'Artiste · {0} · tes likés', 'Artiste · {0}', 'Album · {0}', 'Recherche · {0}',
  'Playlist · {0} (aléatoire)', 'Tes notes · {0}', 'Hier · {0}', 'Demain · {0} {1} FM', '{0}, {1}'];
let PAYS_FR = null;
const morceau = x => {
  if (DICT[x] != null || PSEUDO) return t(x);
  if (/^\d+$/.test(x)) return x;
  // nom de pays en français → code ISO → nom dans la langue choisie
  try {
    if (!PAYS_FR) { PAYS_FR = new Map(); const D = new Intl.DisplayNames(['fr'], { type: 'region' }); for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) { const c = String.fromCharCode(a, b), n = D.of(c); if (n && n !== c) PAYS_FR.set(n.toLowerCase(), c); } }
    const iso = PAYS_FR.get(x.toLowerCase()); if (iso) return pays(iso, x);
  } catch { }
  return x;
};
/** Affiche un texte enregistré en français (libellé, raison) dans la langue choisie. */
export function tl(s) {
  s = String(s ?? ''); if (LANGUE === 'fr' || !s) return s;
  if (DICT[s] != null || PSEUDO && !/\d/.test(s)) return t(s);
  for (const f of FORMES) {
    const re = new RegExp('^' + f.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\} FM$/, '([\\d.,]+) FM').replace(/\{(\d)\}/g, '(.+?)') + '$'); const m = re.exec(s);
    if (m) return t(f, m.slice(1).map(morceau));
  }
  return s;
}
const PR = new Intl.PluralRules(LOC);
/** Pluriel : tn(3, '{n} titre', '{n} titres') ; le dictionnaire peut donner d'autres formes ({ one, other, few… }). */
export function tn(n, un, plusieurs, v) {
  const cle = un + '|' + plusieurs, d = DICT[cle], f = PR.select(n);
  if (LANGUE !== 'fr' && !PSEUDO && !d) MANQUE.add(cle);
  let s = PSEUDO ? pseudo(n === 1 ? un : plusieurs) : d ? (d[f] ?? d.other ?? plusieurs) : (n === 1 || (n === 0 && LANGUE === 'fr') ? un : plusieurs);
  return remplir(s, { n: nombre(n), ...(v || {}) });
}
export const nombre = (n, o) => new Intl.NumberFormat(LOC, o).format(n);
export const date = (d, o) => new Date(d).toLocaleDateString(LOC, o);
export const heure = (d, o) => new Date(d).toLocaleTimeString(LOC, o);
let DN = null;
/** Nom d'un pays (code ISO à deux lettres) dans la langue choisie ; repli : le nom donné (souvent français). */
export function pays(iso, repli = '') {
  try { DN ||= new Intl.DisplayNames([LOC], { type: 'region' }); const n = DN.of(String(iso).toUpperCase()); if (n && n !== String(iso).toUpperCase()) return LANGUE === 'fr' || PSEUDO ? (repli || n) : n; } catch { }
  return repli || String(iso).toUpperCase();
}
/** Changer de langue : enregistre (synchronisé) puis recharge l'appli. null = langue de l'appareil. */
export function changerLangue(l) {
  try { if (l) localStorage.setItem('sillons.app.langue', JSON.stringify(l)); else localStorage.removeItem('sillons.app.langue'); } catch { }
  location.reload();
}
