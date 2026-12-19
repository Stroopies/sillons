import { t as _t } from '../i18n.js?v=2026.12.18-66';
// Les quatre mondes : nom, ligne d'explication, disque, couleurs (classe w-*), touche clavier, transition d'entrée.
// Les écrans eux-mêmes seront construits aux étapes suivantes (voir mondes/bientot.js pour l'écran provisoire).

const YEAR = new Date().getFullYear();
const hhmm = v => { v = Math.round(v); return Math.floor(v / 60) + 'h' + String(v % 60).padStart(2, '0'); };

export const MONDES = [
  {
    k: 'hier', nom: _t("Hier"), ligne: _t("Les tubes d’une autre époque"), cap: _t("Un pays, une année : ce qui passait à la radio."),
    dk: 'dk-hier', theme: 'w-hier', key: 'h', guide: _t("la radio d’une époque : les tubes qui passaient dans un pays, une année"),
    bientot: [_t("Sept époques, de 1950 à aujourd’hui, sur un même disque qu’on tourne."), _t("Un cadran pour l’année, un annuaire pour le pays."), _t("Les tubes qui passaient à la radio, prêts à écouter.")],
    trans: { from: () => YEAR, to: () => 1950, fmt: v => String(Math.round(v)), sub: _t("Remonter le temps. La musique continue pendant le voyage.") },
  },
  {
    k: 'ailleurs', nom: _t("Ailleurs"), ligne: _t("La musique d’un autre pays"), cap: _t("Une destination, ses titres en cartes postales."),
    dk: 'dk-air', theme: 'w-ail', key: 'a', guide: _t("voyager : les artistes d’un pays, sa scène d’hier et d’aujourd’hui"),
    bientot: [_t("Un tableau des départs et une carte pour choisir ta destination."), _t("Une station continue de cartes postales à retourner."), _t("L’heure et le ciel de là-bas, pendant que ça joue.")],
    trans: { from: () => 0, to: () => 100, fmt: v => ("" + _t("Embarquement") + " ") + Math.round(v) + '\u00a0%', sub: _t("La station tourne, les cartes arrivent bientôt.") },
  },
  {
    k: 'aujourdhui', nom: _t("Aujourd’hui"), ligne: _t("Ce qui sort, ce qui cartonne"), cap: _t("Le journal du jour : les tops et tes sorties."),
    dk: 'dk-news', theme: 'w-auj', key: 'j', guide: _t("les tops et les sorties du jour"),
    bientot: [_t("« Le Quotidien Sillons » : un journal plié qu’on déplie."), _t("Le top 50 Monde d’abord, puis chaque pays."), _t("Un article par nouvelle sortie chez tes artistes.")],
    trans: { from: () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() - 20; }, to: () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }, fmt: hhmm, sub: _t("Édition du jour.") },
  },
  {
    k: 'demain', nom: _t("Demain"), ligne: _t("Tes futurs coups de cœur"), cap: _t("La radio de tes futurs coups de cœur."),
    dk: 'dk-sun', theme: 'w-dem', key: 'd', guide: _t("tes futurs coups de cœur"),
    bientot: [_t("Une radio de nuit : plus on descend, moins c’est connu."), _t("Quatre niveaux : Comme d’habitude, Un peu à côté, Bien loin, Inconnu total."), _t("Une aiguille qu’on fait glisser pour changer de station.")],
    trans: { from: () => YEAR, to: () => YEAR + 51, fmt: v => String(Math.round(v)), sub: _t("La fréquence émet du fond de la ville.") },
  },
];
export const MONDE = Object.fromEntries(MONDES.map(m => [m.k, m]));
/** Habillage par défaut des titres de Surprends-moi (accueil). */
export const THEME_OF = w => MONDE[w]?.theme || 'w-acc';
export const DISC_OF = w => MONDE[w]?.dk || '';
/** Habillage d'un titre : le monde du titre, et pour Hier la palette de son époque (la barre suit le morceau). */
export const themeOf = it => it?.world === 'hier' && it.era != null ? 'w-hier w-e' + it.era : THEME_OF(it?.world);
