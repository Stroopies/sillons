# Base Spotify de Sillons — format des fichiers (robot v3)

Le robot `robot/spotify_robot.py` (avec `outils.py`, `wikidata.py`, `deezer.py`) tourne sur
GitHub Actions (`.github/workflows/robot-spotify.yml`) : **3 passages par jour** (5 h 17,
13 h 17, 21 h 17 UTC), bouton « Run workflow », et à chaque push sur `main` touchant
`robot/**` (donc aussi quand le Labo modifie `robot/artistes-perso.json`).

Il lit des données **publiques** de Spotify (bibliothèque SpotAPI : adresses internes du
lecteur web, sans compte ni clé), les complète avec **Wikidata** (pays et époques des
artistes) et **Deezer** (identifiant de l'extrait de 30 s de chaque titre), et publie une
base JSON **cumulative** : chaque passage repart de la base précédente, la rafraîchit et
l'agrandit, puis s'arrête proprement avant la fin de son budget de temps.

## 0. Où lire les données

La base est sur la branche git **`donnees`** (branche orpheline : un seul commit, remplacé
à chaque passage, pour ne pas gonfler l'historique de `main`). URL de base :

```
https://raw.githubusercontent.com/Stroopies/sillons/donnees/
```

ex. `…/donnees/meta.json`, `…/donnees/hier/fr/1980.json`. Ce serveur envoie
`Access-Control-Allow-Origin: *` (lecture par `fetch` depuis GitHub Pages possible) et un
cache de 5 minutes (`Cache-Control: max-age=300`). Conseil : lire `meta.json` d'abord, puis
ajouter `?v=<meta.genere_le>` aux autres URL pour obtenir la version du passage.

Sur `main` ne restent que :
- `data/spotify/robot.json` — ancien format v1 lu par le Labo (Profil › Robot), voir § 9 ;
- `data/spotify/meta.json` — copie du `meta.json` du dernier passage (débogage).

Les anciens fichiers v2 de `main` (`data/spotify/charts.json`, `artists-*.json`,
`releases.json`) sont supprimés par le robot dès que la branche `donnees` est publiée.

| Fichier (branche `donnees`) | Contenu |
|---|---|
| `meta.json` | état du dernier passage : date, durées, compteurs, erreurs, tailles |
| `charts.json` | Top 50 et Viral 50 officiels de tous les pays trouvés + Monde |
| `artistes/index.json` | nom normalisé → artistes (id, auditeurs, seau) + liste perso |
| `artistes/<000…255>.json` | fiches d'artistes, réparties en 256 « seaux » selon l'id |
| `compact/index.json`, `compact/ids.json` | **fichiers compacts** : description des tranches, numéro k → id Spotify |
| `compact/<a…e>.json` | l'essentiel de chaque artiste (nom, auditeurs, tendance, distance, proches…), par tranche d'abonnés |
| `compact/<a…e>-titres.json` | 3 titres phares de chaque artiste de la tranche (avec id Deezer) |
| `releases.json` | sorties des 60 derniers jours (au plus 4 000) |
| `hier/index.json` | nombre de titres de chaque case pays × décennie |
| `hier/<pays>/<décennie>.json` | titres d'un pays pour une décennie (Hier) |
| `ailleurs/index.json` | nombre de titres par pays |
| `ailleurs/<pays>.json` | stock de titres d'un pays (une « station » d'Ailleurs) |
| `demain/reseau.json` | réseau d'artistes reliés aux goûts perso, avec distance et notoriété |
| `demain/radios.json` | radios Spotify des artistes perso |
| `ia/liste.json` | artistes classés « musique générée par IA », avec la raison (exclus de Hier, Ailleurs, Demain, compact, sorties) |
| `ia/sonde.json` | relevé des éventuels marqueurs IA dans les réponses Spotify / Deezer (débogage) |
| `etat/…` | mémoire interne du robot (Wikidata, playlists, cache Deezer) — ne pas lire depuis l'appli |

## 1. Conventions

- JSON UTF-8 compact (`meta.json` indenté). raw.githubusercontent.com compresse en gzip :
  un fichier d'1 Mo pèse ~200 Ko au transfert. Dates UTC : `AAAA-MM-JJ` ou ISO complet.
- Codes pays : ISO 3166-1 alpha-2 en minuscules (`fr`, `be`, `us`…) ; `global` = Monde.
  Chaque pays porte aussi son identifiant **Wikidata** (`Q142` = France) pour faire le lien
  avec la liste `COUNTRIES` de l'ancienne appli.
- Identifiants Spotify : **id seul** (`3IW7ScrzXmPvZhB27hmfgy`) dans les fichiers v3 ;
  l'uri complète est `spotify:artist:<id>` / `spotify:track:<id>` ; le lien web
  `https://open.spotify.com/track/<id>`. Seul `charts.json` garde des uri complètes.
- **Titre compact** (Hier, Ailleurs, radios) :
  ```json
  {"titre": "Dedans", "id": "76afFB8dlUYFhW1INRfi01",
   "artistes": [["4hYxvgmTzS29XAXlo5adgM", "L2B"]],   // [id, nom], le 1er est l'artiste principal
   "ecoutes": 11343765,          // écoutes Spotify totales (tous pays), null si inconnu
   "pochette": "https://i.scdn.co/image/…",          // petite pochette (~64 px) ou null
   "annee": 2025,                // année de sortie si connue (voir Hier)
   "deezer": 3135556,            // id du titre Deezer s'il a été trouvé (sinon absent)
   "source": "top50"}            // d'où vient le titre (voir chaque fichier)
  ```
- **Extrait Deezer** : `deezer` est l'id du titre sur Deezer. L'URL de l'extrait expire ;
  la récupérer au moment de jouer : `https://api.deezer.com/track/<deezer>` → champ `preview`
  (en JSONP depuis le navigateur, comme l'appli le fait déjà pour Deezer). Absent = pas encore
  cherché ou pas de correspondance sûre : chercher en direct comme aujourd'hui.

### Normalisation des noms

Pour retrouver un artiste Spotify à partir d'un nom Deezer (ou saisi) :

```js
function normaliser(s) {
  return (s || '').normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// « Beyoncé » → « beyonce » ; « A$AP Rocky » → « a ap rocky » ; « Heuss L'enfoiré » → « heuss l enfoire »
```

(NFKD, sans accents, NFC, minuscules, tout ce qui n'est ni lettre ni chiffre devient une
espace, espaces réduites, bords retirés. `ø`, `ß`… restent tels quels.)

Pour comparer des **titres** (correspondance Deezer), le robot enlève d'abord « (feat. …) »,
« [ … ] », « - Remastered 2011 » et les parenthèses, puis normalise : c'est la fonction `norm`
de l'ancienne appli.

### Seau d'un artiste

Les fiches sont réparties dans `artistes/<seau>.json`, où le seau (3 chiffres) se calcule depuis l'id :

```js
const seau = id => String([...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 256).padStart(3, '0');
```

## 2. `meta.json`

```json
{
 "genere_le": "2026-12-14T05:17:40+00:00", "date": "2026-12-14", "version": "3.0", "spotapi": "2.1.3",
 "ok": true,                      // au moins un classement rafraîchi aujourd'hui
 "budget_s": 3000, "duree_s": 2950,
 "etat_precedent": "branche donnees",   // ou « migration v2 », « vide »
 "artistes_au_depart": 12000,
 "erreurs": ["…"],                // 200 premières erreurs ; total dans compteurs.erreurs
 "durees": {"classements_s": …, "viral_s": …, "perso_s": …, "artistes_classements_s": …, "hier_artistes_s": …,
            "ailleurs_retro_s": …, "exploration_s": …, "construction_deezer_s": …, "wikidata_s": …, "ecriture_s": …},
 "compteurs": {"spotify_requetes": …, "spotify_429": …, "spotify_reessais": …, "artistes_lus": …, "artistes_nouveaux": …,
               "deezer_requetes": …, "deezer_trouves": …, "deezer_absents": …, "wikidata_requetes": …,
               "classements": 74, "viraux": …, "artistes": …, "artistes_du_jour": …, "erreurs": …},
 "classements_absents": ["dz", "lb", …, "viral:xx"],
 "hier":    {"cases": 432, "cases_non_vides": …, "cases_30_titres_ou_plus": …, "titres": …, "cases_pauvres": ["cu-1950:3", …]},
 "ailleurs":{"pays": 85, "titres": …, "min": …, "mediane": …, "pays_moins_de_200": […]},
 "demain":  {"artistes_relies": …, "par_distance": {"0": 8, "1": 150, …}, "non_lus_dans_le_graphe": …,
             "radios": 8, "relies_moins_de_30k_abonnes": …},
 "deezer":  {"titres_testes": …, "titres_avec_id": …},
 "wikidata":{"pays_en_cache": 54, "artistes": …, "chansons": …},
 "taille_totale_octets": …, "nombre_de_fichiers": …, "plus_gros_fichiers_mo": [[1.2, "charts.json"], …],
 "tailles_octets": {"charts.json": …, …}
}
```

## 3. `charts.json` — classements

```json
{
 "genere_le": "…",
 "pays":  { "global": {…}, "fr": {…}, … },     // Top 50
 "viral": { "fr": {…}, … }                      // Viral 50 (quand Spotify en publie)
}
```
Chaque classement :
```json
{"nom": "France", "nom_en": "France", "wikidata": "Q142", "playlist": "Top 50 France",
 "uri": "spotify:playlist:37i9dQZEVXbIPWwFssbupI", "maj": "2026-12-14",
 "titres": [{"rang": 1, "titre": "Dedans", "uri": "spotify:track:76af…",
             "artistes": [{"nom": "L2B", "uri": "spotify:artist:4hYx…"}],
             "ecoutes": 11343765, "pochette": "https://…", "album": "spotify:album:…", "album_nom": "FAST LIFE",
             "duree_ms": 173800, "deezer": 3135556}]}
```
- `maj` < `meta.date` : Spotify n'a pas répondu, on garde le classement précédent.
- Pas de Top 50 Spotify pour : Russie, Liban, Algérie, Tunisie, Sénégal, Côte d'Ivoire,
  Cameroun, RD Congo, Ghana, Jamaïque, Cuba, Porto Rico, Chine (`meta.classements_absents`,
  nouvel essai chaque semaine). Ces pays ont quand même Hier et Ailleurs.
- Trouver le classement d'un pays de l'ancienne appli :
  `Object.values(charts.pays).find(p => p.wikidata === 'Q142')`.

## 4. Artistes

### `artistes/index.json`
```json
{"genere_le": "…",
 "noms": {"jul": [["3IW7ScrzXmPvZhB27hmfgy", 10798809, "191"]], "<nom normalisé>": [[id, auditeurs, seau], …]},
 "perso": ["3IW7ScrzXmPvZhB27hmfgy", …]}
```
Homonymes : le plus écouté d'abord. **Depuis un nom Deezer** :
`const [id, , s] = idx.noms[normaliser(nom)]?.[0] ?? []` puis `artistes/${s}.json` → `.artistes[id]`.
**Depuis un id** : `artistes/${seau(id)}.json` → `.artistes[id]` (absent = pas encore dans la base).

### `artistes/<seau>.json`
```json
{"genere_le": "…", "seau": "191", "artistes": {
 "3IW7ScrzXmPvZhB27hmfgy": {
  "nom": "Jul",
  "image": "https://i.scdn.co/image/…",     // petite photo (~160 px) ou null
  "auditeurs": 10798809,                      // auditeurs mensuels
  "abonnes": 15238076,                        // abonnés (≈ « fans » Deezer)
  "rang_mondial": null,                       // rang mondial Spotify (top ~500 seulement)
  "villes": [["Paris", "FR", 524071], …],      // 3 premières villes [ville, pays ISO, auditeurs]
  "verifie": true,
  "proches": [["6W5uA6CNMf3hd2j4a2XWCx", "Naps"], …],  // jusqu'à 20 artistes proches [id, nom], ordre Spotify
  "top": [{"titre": "La bandite", "id": "0goe…", "ecoutes": 276790008, "pochette": "https://…",
           "annee": 2015,                     // année de l'album du titre si connue
           "compil": 1,                       // présent si cet album est une compilation / un live / un « best of »
           "avec": [["id", "Invité"]],        // autres artistes du titre (si présents)
           "deezer": 123456}],                // 10 titres phares
  "derniere_sortie": {"nom": "Rien à prouver", "uri": "spotify:album:…", "type": "album", "date": "2026-12-04", "pochette": "…"},
  "sorties_recentes": [ {même format}, … ],    // 60 derniers jours, la plus récente d'abord
  "maj": "2026-12-14",                        // dernière lecture réussie de la fiche
  "auditeurs_avant": 10750000, "date_avant": "2026-12-13",   // valeur du passage d'un jour précédent
  "tendance": 1,                              // 1 hausse, -1 baisse, 0 stable, null inconnu
  "distance": 1,                              // distance aux goûts perso (0 = perso, 1 = proche d'un perso…), null si non relié
  "classements": ["fr", "be"],                // pays dont le Top 50 contient l'artiste aujourd'hui
  "wikidata": "Q3188557", "pays": ["fr"],     // si l'artiste est dans Wikidata (pays d'origine / nationalité)
  "debut": 2014, "fin": null,                 // début / fin d'activité (Wikidata)
  "deezer_artiste": 5409                      // id de l'artiste sur Deezer (Wikidata P2722), si connu
 }}}
```
Champs absents = inconnus. Pas de genres : Spotify ne les publie pas sur la fiche publique.

### `releases.json`
```json
{"genere_le": "…", "sorties": [
 {"nom": "Intense", "uri": "spotify:album:642aznE6EwcuwiQM7Ja1gk", "type": "album", "date": "2026-12-04", "pochette": "…",
  "artiste": ["0LnhY2fzptb0QEs5Q5gM7S", "Laylow"], "perso": true,
  "deezer_album": 812345678,                       // album Deezer correspondant, s'il a été trouvé
  "pistes": [                                       // TOUTES les pistes, dans l'ordre (disque puis numéro)
   {"n": 1, "titre": "…", "uri": "spotify:track:…", "duree_ms": 183000,
    "artistes": [["0LnhY2fzptb0QEs5Q5gM7S", "Laylow"], ["…", "Invité"]],
    "deezer": 3135556}                              // id de la piste Deezer (extrait), absent si introuvable
  ]}]}
```
- `type` : `single`, `ep`, `album` ou `compilation` (Spotify). **Single → jouer sa (ses) piste(s) ;
  album / EP → toutes les `pistes` dans l'ordre.** `disque` apparaît seulement pour un disque > 1.
- Extraits : SpotAPI ne donne pas l'ISRC. Le robot cherche l'album Deezer correspondant (même titre
  et même artiste après normalisation, nombre de pistes le plus proche) et apparie piste par piste
  par titre normalisé (sinon par position si les deux albums ont le même nombre de pistes et
  qu'au moins 60 % des titres concordent) ; chaque piste restante passe par la recherche stricte
  artiste + titre. `meta.sorties` donne le taux de pistes avec extrait.
- `pistes` manque si la sortie n'a pas encore été lue (passage suivant). Les mêmes `pistes` sont
  recopiées dans les fiches d'artistes (`derniere_sortie`, `sorties_recentes`).
- Plus récente d'abord, sans doublon, 4 000 au plus ; `perso: true` = l'artiste fait partie des
  liste publique du fondateur (les sorties des graines de tous les utilisateurs sont traitées en
  priorité, sans être marquées, voir § 10 bis).

## 5. Hier — `hier/index.json` et `hier/<pays>/<décennie>.json`

Décennies : `1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020`. Pays : les 54 pays de
l'ancienne appli (ceux qui ont un identifiant Wikidata).

```json
// hier/index.json
{"decennies": [1950, …, 2020],
 "pays": {"fr": {"nom": "France", "wikidata": "Q142", "cases": {"1950": 42, "1960": 100, …}}, …}}

// hier/fr/1980.json
{"pays": "fr", "decennie": 1980, "titres": [ titre compact, … ]}   // au plus 100, dans l'ordre de la case
```
Chaque titre porte `source` et **`origine`** (`pays` | `audience` | `inconnu` | `etranger`, mêmes
règles que l'Ailleurs, § 6 ; ici le pays Wikidata de l'artiste principal est cherché parmi les
54 pays de Hier). Les titres `source: "classement"` ont en plus, si connus :

```json
{"titre": "Woman In Love", "id": "…", "artistes": [["…", "Barbra Streisand"]], "ecoutes": 123456789,
 "pochette": "…", "annee": 1980,          // année du classement (pas de la sortie Spotify)
 "source": "classement", "semaines_n1": 4, // semaines à la 1re place dans ce pays sur la décennie
 "rang": 2,                                // meilleur rang de fin d'année (classement annuel)
 "pic": 1,                                 // meilleure place (pages « top 10 », ex. Royaume-Uni)
 "origine": "etranger", "deezer": 1234567}
```
**Trouver une case** : `fetch(BASE + 'hier/' + iso + '/' + decennie + '.json')` (réponse
immédiate, fichier de quelques dizaines de Ko). Pour un pays de l'ancienne appli, passer
du Q Wikidata à l'ISO avec `hier/index.json`.

**But** : faire entendre ce qu'on écoutait à l'époque dans le pays (à la radio, dans les
classements), tubes étrangers compris — pas ce qui y est populaire aujourd'hui (la musique locale
de toutes époques est servie par l'Ailleurs, § 6).

Ordre d'une case (pays ayant des classements d'époque) :
1. **titres des classements d'époque** de la décennie (`source: "classement"`), par importance à
   l'époque : score = somme sur les années et les pages de 30 + 10 × semaines à la 1re place
   (listes de numéros un), 5 + 55 × (101 − rang) / 100 (classement de fin d'année),
   5 + 2 × semaines dans le top 10 + 2 × (11 − pic) (pages « top 10 ») ; au plus 6 titres par artiste
   (`classements_epoque.max_par_artiste`) ;
2. puis les titres des **playlists rétro** officielles Spotify du pays (`source: "playlist"`), par écoutes ;
3. puis seulement, en complément, les titres phares d'**artistes du pays** (`wikidata`, `album`),
   par écoutes, et enfin `approx` si la case a moins de 50 titres.

Les pays sans classements trouvés (ou une décennie sans aucun titre rapproché) gardent l'ancien
ordre : tout mêlé par écoutes Spotify actuelles (étapes ci-dessous).

**Classements d'époque** (robot/classements.py, réglages `classements_epoque` de config.json) :
- Source : Wikipédia (API MediaWiki, `action=parse`, HTML rendu ; tables `wikitable` analysées avec
  rowspan / colspan, colonnes reconnues par leur en-tête : titre / single / song, artiste,
  semaines, rang, pic, date). Pages par pays et par année, ex. France : fr « Liste des titres musicaux
  numéro un en France en {année} » (depuis 1958) ; Royaume-Uni : « List of UK singles chart number
  ones of the {décennie}s » + « List of UK top-ten singles in {année} » ; États-Unis : numéros un
  Billboard + « Billboard Year-End Hot 100 singles of {année} » ; Allemagne, Autriche, Suisse,
  Flandre, Pays-Bas, Italie, Espagne, Irlande, Suède, Norvège, Danemark, Finlande, Canada, Mexique,
  Japon (Oricon), Corée, Australie, Nouvelle-Zélande (liste complète : `classements_epoque.sources`).
- Coût : existence des pages vérifiée par lots de 50 titres (`action=query`, redirections suivies,
  une page de décennie n'est lue qu'une fois) ; 1 requête par seconde au plus, une à la fois, au plus
  `pages_par_passage` (400) pages par passage complet, en parallèle du reste jusqu'à 50 % du budget ;
  pays tour à tour et décennies entrelacées. Une page d'une année passée n'est **lue qu'une fois**
  (relue seulement si l'analyseur change, `VERSION_ANALYSE`) ; année en cours et précédente : tous les
  7 jours ; page absente : revérifiée après 180 jours (20 pour les années récentes).
- Rapprochement Spotify **strict** (étape 4 bis, jusqu'à 62 % du budget, au plus
  `recherches_par_passage` = 1 200 titres, les 150 plus importants de chaque case, cases tour à tour) :
  recherche « titre + artiste », puis on ne garde que les pistes au **même titre normalisé**
  (`cle_titre`), dont un artiste est l'artiste principal du classement, durée entre 1 et 15 min,
  **sans** live / remix / acoustique / karaoké / reprise / tribute / réenregistrement / « version 20xx »
  (dans le titre ou l'album) sauf si le classement les nomme ; parmi les 3 premières, lecture de la
  piste et préférence à la version **sortie entre l'année du classement − 3 et + 1**, hors compilation,
  puis la plus écoutée. L'id Deezer est cherché ensuite comme pour tous les titres de Hier.
- État (branche `donnees`) : `etat/classements/pages.json` (`candidats` : titre de page → page réelle
  ou absente ; `pages` : entrées extraites `[titre, artiste, année, semaines_n1, rang, pic, semaines_top10]`)
  et `etat/classements/spotify.json` (clé « artiste|titre » normalisée → titre Spotify ou `null` ;
  réussite gardée 180 jours, échec retenté après 60 jours).
- `meta.hier.classements` : pages lues, pays couverts, rapprochements, titres publiés par origine.
- Essai sans passage complet : `ESSAI_PAYS=fr,gb ESSAI_DECENNIES=1980,1990 python robot/classements.py`
  (voir l'en-tête du fichier ; `ESSAI_SPOTIFY=0` pour ne pas interroger Spotify).

Comment les titres d'artistes du pays et des playlists rétro sont trouvés :
1. Wikidata donne, par pays, les artistes (nationalité P27, pays d'origine P495 ou lieu de
   formation P740) qui ont un **identifiant Spotify** (P1902), avec leur début d'activité
   (P2031, sinon création du groupe P571, sinon naissance + 20 ans) ; et les dates de
   sortie (P577) de leurs chansons.
2. Le robot lit la fiche Spotify des ~40 artistes les plus notables (nombre de liens
   Wikipédia) de chaque case, et range leurs 10 titres phares par **année de sortie** :
   année Wikidata de la chanson si connue (`source: "wikidata"`), sinon année de l'album
   Spotify si ce n'est pas une compilation et qu'elle est cohérente avec la carrière
   (`source: "album"`).
3. S'y ajoutent les titres des playlists rétro officielles Spotify du pays (« 80s France »,
   « Années 80 … », `source: "playlist"`).
4. Tri par **écoutes Spotify réelles** à l'intérieur de chaque groupe, au plus 4 titres par artiste, 100 par case.
5. Si la case a moins de 50 titres, on complète avec des titres d'artistes ayant débuté
   dans la décennie mais dont l'année exacte est inconnue (`source: "approx"`, pas d'`annee`).

Les cases pauvres sont listées dans `meta.hier.cases_pauvres` (`"cu-1950:3"` = Cuba,
années 1950, 3 titres). Elles s'enrichissent au fil des passages (artistes lus, nouvelles
playlists). Pour une case vide, garder la recherche Wikidata/Deezer en direct de l'appli.

## 6. Ailleurs — `ailleurs/index.json` et `ailleurs/<pays>.json`

Pays : tous ceux de `charts.json` + les pays de l'ancienne appli sans Top 50.

```json
// ailleurs/fr.json
{"pays": "fr", "nom": "France", "wikidata": "Q142",
 "playlists": [["37i9dQZF1DX…", "Rap Français", "playlist"], ["…", "…", "decouvert"]],
 "maj_playlists": "2026-12-14",
 "titres": [ titre compact (source = top50 | viral50 | playlist | decouvert | artiste), … ]}   // au plus 800
```
Chaque titre porte `source` et **`origine`** (origine de l'artiste principal du titre) :

| `origine` | sens |
|---|---|
| `pays` | l'artiste est **du pays** d'après Wikidata (nationalité P27, pays d'origine P495 ou lieu de formation P740) |
| `audience` | pas de pays dans Wikidata, mais clairement local : sa 1re ville d'écoute et au moins 2 de ses 3 premières villes sont dans le pays, et il n'est dans aucun Top 50 d'un autre pays |
| `inconnu` | pas de pays Wikidata et audience non concluante |
| `etranger` | Wikidata le rattache à un ou des autres pays (ex. Miley Cyrus ou Bob Marley dans le stock du Brésil) |

**Ordre et sélection** (800 titres au plus) : d'abord les titres d'artistes `pays`, puis
`audience`, `inconnu`, et enfin `etranger` ; à origine égale, Top 50 › Viral 50 › playlists ›
« découvert sur » › titres phares, puis écoutes décroissantes. Les titres phares d'artistes
« locaux » (`source: "artiste"`) ne sont pris que pour les origines `pays` et `audience` : un
artiste étranger dont la 1re ville d'écoute est dans le pays n'y entre plus. Les titres
`etranger` qui restent viennent des classements et playlists du pays (ce qu'on y écoute) ;
pour une station « 100 % locale », filtrer `origine === 'pays' || origine === 'audience'`.
`origines` (dans le fichier et dans `ailleurs/index.json`) compte les titres par origine.

Sources :
- `top50`, `viral50` : classements officiels du pays ;
- `playlist` : playlists officielles Spotify dont le titre nomme le pays, un adjectif ou une scène locale (rafraîchies chaque semaine) ;
- `decouvert` : playlists « découvert sur » des 3 artistes locaux les plus écoutés, si elles nomment aussi le pays ;
- `artiste` : 5 titres phares de chaque artiste d'origine `pays` ou `audience`.

## 7. Demain — `demain/reseau.json` et `demain/radios.json`

Le robot explore en largeur le graphe des **artistes proches** à partir des artistes perso
(distance 0), jusqu'à la distance 5 (`distance_max`), en agrandissant le réseau à chaque
passage, jusqu'à `max_artistes` fiches (40 000) ; ensuite il ne fait plus que les rafraîchir.

```json
// demain/reseau.json
{"perso": ["3IW7…", …],
 "artistes": [[id, nom, auditeurs, abonnes, distance, seau], …],   // trié par distance puis auditeurs décroissants
 "non_lus": 1234}                                                  // artistes connus du graphe mais pas encore lus

// demain/radios.json
{"radios": {"3IW7…": {"nom": "Jul", "playlist": "spotify:playlist:…", "maj": "2026-12-14",
                      "titres": [ titre compact, … ]}}}          // radio Spotify de chaque artiste perso (50 titres)
```
**Recos à une distance / notoriété donnée** : filtrer `reseau.artistes`, par ex.
`a => a[4] >= 2 && a[4] <= 3 && a[3] < 30000` (distance 2 à 3, moins de 30 000 abonnés =
« Pépites »), puis ouvrir la fiche (`artistes/<a[5]>.json`) pour ses titres phares.
Les liens complets sont dans `fiche.proches` (pour calculer d'autres distances, ex. le
nombre de chemins vers les goûts perso).

## 7 bis. Fichiers compacts — `compact/` (Recos, Pépites, Demain sans ouvrir les seaux)

Les seaux `artistes/<seau>.json` (~140 Ko gzip chacun) ne servent qu'aux fiches détaillées.
Pour les listes (Recos, Pépites, Surprends-moi, Demain), `compact/` suffit :

| Fichier | Contenu | Poids gzip (31 000 artistes) |
|---|---|---|
| `compact/index.json` | tranches, colonnes, préfixe des images, tailles | < 1 Ko |
| `compact/ids.json` | `ids[k] = [id Spotify, tranche]` pour chaque numéro k | ~0,56 Mo |
| `compact/a.json` | artistes de **moins de 5 000** abonnés | ~0,6 Mo |
| `compact/b.json` | 5 000 à 30 000 abonnés | ~0,4 Mo |
| `compact/c.json` | 30 000 à 150 000 abonnés | ~0,3 Mo |
| `compact/d.json` | 150 000 à 1 million | ~0,25 Mo |
| `compact/e.json` | 1 million et plus | ~0,15 Mo |
| `compact/<t>-titres.json` | 3 titres phares par artiste de la tranche t | 0,3 à 1,2 Mo chacun |

Chaque artiste a un **numéro k** (0, 1, 2…), attribué à chaque passage par distance aux goûts
croissante puis auditeurs décroissants (k change d'un passage à l'autre : ne pas le stocker
côté appli, stocker l'id). Les proches sont donnés par leur k, ce qui économise beaucoup de place.

```json
// compact/c.json
{"genere_le": "…", "tranche": "c", "abonnes_min": 30000, "abonnes_max": 150000,
 "artistes": [
  // [k, nom, nom_norm, auditeurs, tendance, abonnes, distance, image, proches(k)]
  [97, "Ärsenik", "arsenik", 812345, -1, 141000, 1, "ab6761610000f178…", [3, 12, 98, 140]]
 ]}

// compact/c-titres.json
{"tranche": "c", "titres": [[97, [["Boxe avec les mots", "5x…", 21000000, 123456], …]]]}
//                          [k, [[titre, id Spotify, écoutes, id Deezer (si trouvé)], …]]
```
- `image` : identifiant d'image Spotify ; URL = `index.prefixe_image + image` (`https://i.scdn.co/image/…`), vide si aucune.
- `tendance` : 1 hausse, -1 baisse, 0 stable, null inconnu (auditeurs mensuels vs passage d'un jour précédent).
- `distance` : 0 = artiste perso, 1 = proche d'un perso… null = non relié aux goûts.
- `proches` : k des 10 premiers proches **présents dans la base** (`ids[k]` donne leur id et leur tranche).
- Titres : jusqu'à 3, le 4e élément (id Deezer) n'est présent que s'il a été trouvé.

Exemple — Pépites « moins de 30 000 fans », pas trop loin des goûts, avec un extrait :
```js
const B = 'https://raw.githubusercontent.com/Stroopies/sillons/donnees/compact/';
const get = f => fetch(B + f).then(r => r.json());
const [idx, ids, a, b, ta, tb] = await Promise.all(['index.json', 'ids.json', 'a.json', 'b.json', 'a-titres.json', 'b-titres.json'].map(get));
const titres = new Map([...ta.titres, ...tb.titres]);                 // k → [[titre, id, écoutes, deezer?], …]
const pepites = [...a.artistes, ...b.artistes]
  .filter(([k, , , aud, , , dist]) => dist != null && dist >= 1 && dist <= 3 && aud > 1000)
  .map(([k, nom, , aud, tend, ab, dist, img]) => ({
     id: ids.ids[k][0], nom, auditeurs: aud, tendance: tend, abonnes: ab, distance: dist,
     image: img ? idx.prefixe_image + img : null, titre: (titres.get(k) || [])[0] }));
// titre = [titre, idSpotify, écoutes, idDeezer?] → extrait : https://api.deezer.com/track/<idDeezer> (champ preview)
```
Retrouver un artiste depuis un nom Deezer sans seau : chercher `nom_norm === normaliser(nomDeezer)`
dans les tranches chargées (ou `artistes/index.json`, qui donne aussi la tranche via l'id).
Fiche détaillée (toutes les sorties, 10 titres, villes…) : seulement à l'ouverture, via le seau.

## 7 ter. Musique générée par IA — `ia/liste.json`

`meta.json` contient `"ia": "ia/liste.json"` (l'appli ne lit le fichier que si ce champ existe).

```json
// ia/liste.json
{"genere_le": "…", "artistes": [["<id Spotify>", "The Velvet Sundown", "a:liste ia_connus"],
                                ["<id>", "Nom", "c:sans historique (…) ; d:199498 auditeurs pour 2950 abonnés ; e:image identique à d'autres artistes"]]}
```

**Règle prudente** : un artiste est classé IA seulement
- **(a) sur déclaration** : marqueur Spotify `onPlatformReputationTrait.verification.aiPersona`
  (« LIKELY » pour The Velvet Sundown ; champ relu à chaque mise à jour d'une fiche, gardé dans
  la fiche sous `ai_persona`), liste `ia_connus` de `robot/config.json` (nom Spotify exact, ou uri / id),
  biographie Spotify qui le déclare explicitement (« AI-generated », « artificial intelligence »,
  « généré par IA », « virtual artist »… ; pas « Suno », qui veut dire « écoute » en hindi / ourdou), ou marqueur IA dans les métadonnées ;
- **ou s'il réunit au moins 3 signaux faibles différents, dont obligatoirement un signal fort**
  (aujourd'hui : image identique à celle d'autres artistes ; les autres signaux forts — aiPersona,
  mention IA explicite — classent déjà à eux seuls) ; « rafale de singles + sans historique +
  ratio auditeurs/abonnés » seul ne suffit pas : c'est le profil de nombreux producteurs humains. Signaux :
  - `b` catalogue massif : ≥ 15 sorties en 60 jours, dont ≥ 80 % de singles (approximation du
    critère « > 40 titres en 90 jours » : la base ne voit que les sorties des 60 derniers jours, sans les durées) ;
  - `c` pas d'historique : ni entrée Wikidata, ni compte vérifié, et tous ses titres phares datent de l'an dernier ou de cette année ;
  - `d` audience anormale : plus de 100 000 auditeurs mensuels et plus de 50 fois ses abonnés ;
  - `e` image absente ou identique à celle d'autres artistes ;
  - `bio` simple mention de « AI » dans la biographie (compte comme un signal faible) ;
- **jamais** s'il figure dans `ia_faux_positifs` (nom, uri ou id) : c'est là qu'on corrige une erreur.
  Liste actuelle : Farhan Saeed (« Suno » = « écoute » en ourdou dans sa biographie), DLIMA7
  (producteur crédité sur un titre de funk brésilien avec de vrais MC), el moyeto produciendo et
  Paramveer Singh katoch (aucune preuve d'IA trouvée : dans le doute, pas d'IA).
  `ia_connus` : The Velvet Sundown, Breaking Rust, Xania Monet, Zlata Ko (voix générée par IA d'après
  la presse spécialisée), Sienna Rose (signalée IA par Deezer, presse 2026).

La raison est gardée (`a:…` = déclaration, sinon la liste des signaux), aussi dans la fiche
d'artiste (champ `ia`) et dans `meta.ia_artistes` (total, déclarés, par signaux, exemples).

**Exclusions** : les artistes classés IA (et tout titre dont un des artistes l'est) sont retirés de
`hier/`, `ailleurs/`, `demain/reseau.json` (le parcours des proches ne passe pas par eux),
`demain/radios.json`, `compact/` (donc des Pépites) et `releases.json`. Leurs fiches restent dans
les seaux avec le champ `ia`. Dans `charts.json`, les titres restent (ce sont les vrais classements)
mais portent `"ia": 1`.

**Ce que disent Spotify et Deezer** (sonde du 2026-12-14 sur The Velvet Sundown, Breaking Rust,
Xania Monet) :
- Spotify, aperçu d'artiste : `onPlatformReputationTrait.verification.aiPersona = "LIKELY"` pour
  The Velvet Sundown (champ absent pour les deux autres) → utilisé comme déclaration (a) ;
  sa biographie se déclare « synthetic music project … artificial intelligence » (a) ;
- Spotify, crédits d'un titre : `contributors[].aiAttribution.hasAiAttribution` existe mais vaut
  `false` pour les trois → pas utilisé (coûterait une requête par titre) ;
- Deezer : aucun champ IA dans les réponses artiste / album / piste de l'API publique.
Breaking Rust et Xania Monet ne sont donc reconnus que par la liste `ia_connus`.

**Marqueurs officiels** : la sonde (`ia/sonde.json`, sur `ia_sonde_noms`) relève tout champ des
réponses Spotify (aperçu d'artiste, crédits, album) et Deezer (artiste, album, piste) dont le nom
ou la valeur évoque l'IA. Le résultat du 2026-12-14 est résumé dans `meta.json` et le rapport ; si
un marqueur fiable apparaît, il sera ajouté comme déclaration (a).

## 8. Fraîcheur et ordre de travail d'un passage

**Rythme** : tant que la base n'a pas atteint `max_artistes` (40 000 fiches), chacun des
3 passages quotidiens est **complet**. Une fois le plafond atteint, seul le premier passage
du jour est complet ; les suivants sont **légers** (`meta.mode = "léger"`, budget
`budget_leger_minutes` = 8 min) : classements, artistes perso (s'ils n'ont pas été lus ce
jour-là), radios, recherche Deezer, réécriture des fichiers — environ 100 à 200 requêtes
Spotify au lieu de ~15 000. La date du dernier passage complet est dans `etat/rythme.json`.

Budget d'un passage complet : `budget_minutes` (robot/config.json). Ordre :
1. classements Top 50 + Viral 50 (chaque passage) ;
2. artistes perso (1 fois par jour, sorties détaillées) + leurs radios + leurs proches ;
3. artistes des Top 50 (principaux tous les 3 jours, invités tous les 7 jours), jusqu'à 35 % du budget ;
4. Hier : artistes Wikidata case par case (relus tous les 60 jours), jusqu'à 55 % ;
   4 bis. Hier : rapprochement Spotify des classements d'époque (Wikipédia lu en parallèle depuis le début), jusqu'à 62 % ;
5. Ailleurs : playlists de chaque pays (chaque semaine) puis playlists rétro (chaque mois), jusqu'à 78 % ;
6. Demain : exploration du graphe (artistes jamais lus ou lus il y a plus de 30 jours), puis
   rafraîchissement des fiches les plus anciennes (plus de 14 jours), jusqu'à 90 % ;
7. construction de Hier / Ailleurs, fin de la recherche Deezer, écriture.

En parallèle pendant tout le passage : Wikidata (une requête à la fois, ~1 toutes les 2 s,
User-Agent explicite, cache de 30 jours par pays) et Deezer (≤ 7 requêtes/s ; un titre non
trouvé est réessayé après 30 jours). Spotify : 4 requêtes simultanées au plus, 0,2 s de pause,
réessais à 3 s / 10 s / 30 s sur 429 et 5xx.

Chaque fiche, classement et playlist porte sa date (`maj`, `lu_le`) : comparer à `meta.date`.

## 9. `data/spotify/robot.json` (branche main) — ancien format pour le Labo

`classements` (Monde, France, États-Unis, Belgique, Royaume-Uni ; champs `cle, nom, playlist,
uri, titres[{rang, titre, uri, artistes[{nom, uri}], ecoutes, pochette}]`) et `artistes`
(perso + 10 premiers des classements, 40 au plus : `nom, uri, auditeurs, abonnes,
rang_mondial, villes[{ville, pays, auditeurs}], top[{titre, uri, ecoutes}]`). Dérivé de la
base ; à supprimer quand le Labo lira la branche `donnees`.

## 10. `robot/artistes-perso.json` — liste perso (écrite par le Labo)

```json
{"_aide": "…", "maj": "2026-12-14",
 "artistes": ["Jul", {"nom": "Laylow"}, {"nom": "Damso", "uri": "spotify:artist:2UwqpfQtNuhBwviIC0f2ie", "ajoute_le": "2026-12-14"}]}
```
Entrée = nom (texte) ou objet `{nom, uri?, ajoute_le?}`. Avec `uri` (ou id seul), pas de
recherche ; sinon le robot prend l'artiste Spotify au nom normalisé identique (sinon le
premier résultat). Liste vide acceptée ; une simple liste JSON aussi. Modifier ce fichier sur
`main` (API GitHub « create or update file contents ») relance le robot : la base est
republiée à la fin du passage (jusqu'à `budget_minutes` + 5 min).

## 10 bis. Goûts de référence (« graines ») — tous les utilisateurs

Le robot ne se base plus sur les seuls goûts du fondateur. Les **graines** fusionnent :
- `robot/artistes-perso.json` (le fondateur, compté comme **un utilisateur comme les autres**) ;
- les profils de goûts **anonymes** que l'appli écrit dans Firestore (projet `sillons-d139d`) :
  `utilisateurs/{uid}/gouts/resume` = `{version: 1, maj: <ms>, artistes: [{n: nom normalisé, w: poids, s: 1 si suivi}]}`
  (≤ 500 entrées, au plus une fois par jour, cf. `app/js/nuage.js › resume()`).

**Lecture** : requête *collection group* `gouts` (documents `resume`), avec un compte de service
en **lecture seule** dont la clé est dans le secret GitHub Actions `FIREBASE_SERVICE_ACCOUNT`
(variable d'environnement de la seule étape du robot ; jamais affichée ni écrite). Sans secret, ou si
la lecture échoue, le robot continue avec la seule liste du fondateur (`meta.gouts.etat` dit pourquoi).
Résumés ignorés : `version` ≠ 1, ou `maj` de plus de 60 jours (`max_age_jours`).

**Fusion** (`gouts_partages` dans `robot/config.json`) : pour chaque utilisateur, ses
`max_artistes_par_utilisateur` (50) artistes de plus fort poids, poids ramenés à un total de 1, chaque
artiste plafonné à `part_max_artiste` (20 %) de ce total ; aucun utilisateur ne pèse plus qu'un autre
(`poids_fondateur` = 1). Score = somme des parts ; graines = les `max_graines` (200) meilleurs scores.
Nom normalisé → id Spotify : d'abord la base (artiste le plus écouté de ce nom), sinon recherche
Spotify stricte (nom normalisé identique), au plus `max_noms_a_resoudre` (200) par passage, sans cache publié.

**Usages (internes)** : artistes relus chaque jour avec leurs sorties détaillées et leurs proches,
exploration du réseau (Demain, `compact/`) à partir de toutes les graines, sorties dont les pistes et
extraits sont traités en premier. Ainsi le réseau et les sorties couvrent les goûts de tous.

**Confidentialité** (dépôt, branche `donnees` et logs Actions sont publics) : ni uid, ni résumé
individuel, ni liste de graines n'est publié ou journalisé ; la recherche des noms est silencieuse.
Ce qui est publié et dépend des goûts reste calculé sur la **seule liste publique du fondateur** :
`distance` (fiches, `compact/`, `demain/reseau.json`), `perso` (index, réseau, `releases.json`),
`demain/radios.json`. Chaque appli calcule ses propres distances sur l'appareil (`app/js/gouts.js`).
`meta.gouts` ne contient que des compteurs : `etat`, `resumes_lus`, `resumes_trop_vieux`,
`resumes_invalides`, `utilisateurs_pris_en_compte`, `graines`, `graines_hors_fondateur`,
`noms_resolus_par_recherche`, `noms_non_resolus`. Limite : les artistes aimés par les utilisateurs
entrent dans la base (34 000 fiches, sans indication de leur origine), ce qui est inévitable pour
les servir.

## 11. Réglages (`robot/config.json`)

`budget_minutes`, `concurrence`, `pause_s` (Spotify), `titres_par_classement`, `jours_sorties`,
`viral`, `gouts_partages`, `distance_max`, `max_artistes`, `budget_leger_minutes`, `hier_artistes_par_case`, `hier_titres_par_case`,
`hier_max_par_artiste`, `ailleurs_playlists`, `ailleurs_titres_max`, `wikidata_par_seconde`,
`deezer_par_seconde`, `pays` ([iso, nom fr, nom en, Q Wikidata, mots-clés]),
`pays_sans_top50_spotify`, `ia_connus`, `ia_faux_positifs`, `ia_sonde`, `ia_sonde_noms`, `ids_connus` (identifiants de Top 50 proposés, vérifiés par le robot).
`robot/charts_ids.json` : identifiants de playlists trouvés (écrit par le robot).

## 12. Limites connues

- SpotAPI passe par les adresses internes du lecteur web : Spotify peut les changer ; la
  base garde alors ses dernières données et `meta.erreurs` explique la panne.
- Les années des titres anciens peuvent être fausses quand Spotify ne propose que des
  rééditions : le robot privilégie Wikidata et écarte les compilations, sans garantie.
- Recherche en direct et lecture des extraits restent sur Deezer (avec l'id pré-trouvé).
