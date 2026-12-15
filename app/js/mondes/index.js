// Les quatre mondes : nom, ligne d'explication, disque, couleurs (classe w-*), touche clavier, transition d'entrée.
// Les écrans eux-mêmes seront construits aux étapes suivantes (voir mondes/bientot.js pour l'écran provisoire).

const YEAR = new Date().getFullYear();
const hhmm = v => { v = Math.round(v); return Math.floor(v / 60) + 'h' + String(v % 60).padStart(2, '0'); };

export const MONDES = [
  {
    k: 'hier', nom: 'Hier', ligne: 'Les tubes d’une autre époque', cap: 'Un pays, une année : ce qui passait à la radio.',
    dk: 'dk-hier', theme: 'w-hier', key: 'h', guide: 'remonter le temps, pays par pays',
    bientot: ['Sept époques, de 1950 à aujourd’hui, sur un même disque qu’on tourne.', 'Un cadran pour l’année, un annuaire pour le pays.', 'Les tubes qui passaient à la radio, prêts à écouter.'],
    trans: { from: () => YEAR, to: () => 1950, fmt: v => String(Math.round(v)), sub: 'Remonter le temps. La musique continue pendant le voyage.' },
  },
  {
    k: 'ailleurs', nom: 'Ailleurs', ligne: 'La musique d’un autre pays', cap: 'Une destination, ses titres en cartes postales.',
    dk: 'dk-air', theme: 'w-ail', key: 'a', guide: 'voyager : la musique d’un autre pays',
    bientot: ['Un tableau des départs et une carte pour choisir ta destination.', 'Une station continue de cartes postales à retourner.', 'L’heure et le ciel de là-bas, pendant que ça joue.'],
    trans: { from: () => 0, to: () => 100, fmt: v => 'Embarquement ' + Math.round(v) + '\u00a0%', sub: 'La station tourne, les cartes arrivent bientôt.' },
  },
  {
    k: 'aujourdhui', nom: 'Aujourd’hui', ligne: 'Ce qui sort, ce qui cartonne', cap: 'Le journal du jour : les tops et tes sorties.',
    dk: 'dk-news', theme: 'w-auj', key: 'j', guide: 'les tops et les sorties du jour',
    bientot: ['« Le Quotidien Sillons » : un journal plié qu’on déplie.', 'Le top 50 Monde d’abord, puis chaque pays.', 'Un article par nouvelle sortie chez tes artistes.'],
    trans: { from: () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() - 20; }, to: () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }, fmt: hhmm, sub: 'Édition du jour.' },
  },
  {
    k: 'demain', nom: 'Demain', ligne: 'Tes futurs coups de cœur', cap: 'La radio de tes futurs coups de cœur.',
    dk: 'dk-sun', theme: 'w-dem', key: 'd', guide: 'tes futurs coups de cœur',
    bientot: ['Une radio de nuit : plus on descend, moins c’est connu.', 'Quatre niveaux : Comme d’habitude, Un peu à côté, Bien loin, Inconnu total.', 'Une aiguille qu’on fait glisser pour changer de station.'],
    trans: { from: () => YEAR, to: () => YEAR + 51, fmt: v => String(Math.round(v)), sub: 'La fréquence émet du fond de la ville.' },
  },
];
export const MONDE = Object.fromEntries(MONDES.map(m => [m.k, m]));
/** Habillage par défaut des titres de Surprends-moi (accueil). */
export const THEME_OF = w => MONDE[w]?.theme || 'w-acc';
export const DISC_OF = w => MONDE[w]?.dk || '';
/** Habillage d'un titre : le monde du titre, et pour Hier la palette de son époque (la barre suit le morceau). */
export const themeOf = it => it?.world === 'hier' && it.era != null ? 'w-hier w-e' + it.era : THEME_OF(it?.world);
