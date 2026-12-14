"""Robot Spotify de Sillons — version 2 (« base Spotify » quotidienne).

Lancé chaque jour par GitHub Actions (et à chaque modification de robot/**). Il lit des
données PUBLIQUES de Spotify avec SpotAPI (adresses internes du lecteur web, sans compte
ni clé) et publie dans data/spotify/ une petite base en fichiers JSON lisibles par un site
statique : classements par pays, fiches d'artistes, sorties récentes. Le détail des
fichiers est documenté dans robot/FORMAT.md.

Principes :
- le robot ne fait JAMAIS échouer le workflow : chaque appel est protégé, les erreurs
  sont consignées dans data/spotify/meta.json ;
- il reste poli avec Spotify : peu d'appels simultanés, petites pauses, réessais avec
  attente sur les erreurs 429/5xx ;
- il respecte un budget de temps : ce qui n'a pas pu être rafraîchi aujourd'hui garde
  ses données précédentes (avec leur date) et passe en priorité au prochain passage
  (rotation par ancienneté).
"""

from __future__ import annotations

import asyncio
import json
import re
import sys
import time
import unicodedata
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
DOSSIER_ROBOT = RACINE / "robot"
CONFIG = DOSSIER_ROBOT / "config.json"
PERSO = DOSSIER_ROBOT / "artistes-perso.json"
IDS_CLASSEMENTS = DOSSIER_ROBOT / "charts_ids.json"
SORTIE = RACINE / "data" / "spotify"

VERSION = "2.0"
AUJOURDHUI = datetime.now(timezone.utc).date()
JOUR = AUJOURDHUI.isoformat()


# ---------------------------------------------------------------------------
# Petits utilitaires
# ---------------------------------------------------------------------------

def nombre(valeur):
    """Les nombres arrivent parfois en texte (« 1,234,567 ») : on les convertit en entier."""
    if valeur is None or isinstance(valeur, bool):
        return None
    if isinstance(valeur, (int, float)):
        return int(valeur)
    chiffres = re.sub(r"[^0-9]", "", str(valeur))
    return int(chiffres) if chiffres else None


def normaliser(texte):
    """Normalisation des noms (identique côté JavaScript, voir FORMAT.md) :
    décomposition NFKD, suppression des accents, recomposition NFC, minuscules, tout ce qui n'est ni
    lettre ni chiffre devient une espace, espaces multiples réduites, bords retirés."""
    t = unicodedata.normalize("NFKD", texte or "")
    t = "".join(c for c in t if not unicodedata.category(c).startswith("M"))
    t = unicodedata.normalize("NFC", t).lower()
    t = re.sub(r"[\W_]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def lettre_fichier(nom_normalise):
    """Fichier d'artistes : première lettre a-z, « 0 » pour un chiffre, « _ » sinon."""
    c = (nom_normalise or "_")[0]
    if "a" <= c <= "z":
        return c
    if c.isdigit():
        return "0"
    return "_"


def identifiant(uri):
    return (uri or "").rsplit(":", 1)[-1] or None


def champ(obj, *noms):
    """Lit le premier champ présent (les réponses brutes sont en camelCase)."""
    if not isinstance(obj, dict):
        return None
    for n in noms:
        if obj.get(n) is not None:
            return obj[n]
    return None


def chemin(obj, *cles):
    for c in cles:
        obj = obj.get(c) if isinstance(obj, dict) else None
    return obj


def petite_image(sources, mini=0):
    """Choisit la plus petite image (au moins `mini` pixels de large si possible)."""
    liste = []
    for s in sources or []:
        url = s.get("url") if isinstance(s, dict) else getattr(s, "url", None)
        larg = (s.get("width") if isinstance(s, dict) else getattr(s, "width", None)) or 9999
        if url:
            liste.append((larg, url))
    if not liste:
        return None
    liste.sort()
    for larg, url in liste:
        if larg >= mini:
            return url
    return liste[-1][1]


def date_sortie(d):
    """{year, month, day, precision} → « AAAA-MM-JJ » (ou « AAAA-MM » / « AAAA »)."""
    if not isinstance(d, dict):
        return None
    an, mois, jour = nombre(d.get("year")), nombre(d.get("month")), nombre(d.get("day"))
    if not an:
        iso = d.get("isoString")
        return iso[:10] if isinstance(iso, str) else None
    if mois and jour:
        return f"{an:04d}-{mois:02d}-{jour:02d}"
    if mois:
        return f"{an:04d}-{mois:02d}"
    return f"{an:04d}"


def lire_json(fichier, defaut):
    try:
        return json.loads(Path(fichier).read_text(encoding="utf-8"))
    except Exception:
        return defaut


def ecrire_json(fichier, donnees, lisible=False):
    fichier = Path(fichier)
    fichier.parent.mkdir(parents=True, exist_ok=True)
    if lisible:
        texte = json.dumps(donnees, ensure_ascii=False, indent=1)
    else:
        texte = json.dumps(donnees, ensure_ascii=False, separators=(",", ":"))
    fichier.write_text(texte + "\n", encoding="utf-8")
    return fichier.stat().st_size


def squelette(obj, profondeur=0):
    """Structure des clés d'une réponse brute (mode debug, pour voir ce que Spotify renvoie)."""
    if profondeur > 6:
        return "…"
    if isinstance(obj, dict):
        return {k: squelette(v, profondeur + 1) for k, v in list(obj.items())[:40]}
    if isinstance(obj, list):
        return [squelette(obj[0], profondeur + 1), f"({len(obj)} éléments)"] if obj else []
    if isinstance(obj, str):
        return obj[:60]
    return obj


# ---------------------------------------------------------------------------
# Journal : erreurs, durées, compteurs (publié dans meta.json)
# ---------------------------------------------------------------------------

class Journal:
    def __init__(self):
        self.debut = time.time()
        self.erreurs: list[str] = []
        self.nb_erreurs = 0
        self.durees: dict[str, float] = {}
        self.compteurs: dict[str, int] = {"requetes": 0, "reessais": 0, "erreurs_429": 0, "erreurs_5xx": 0}

    def erreur(self, message):
        self.nb_erreurs += 1
        if len(self.erreurs) < 150:
            self.erreurs.append(message[:300])
        print("  !", message[:300], flush=True)

    def compte(self, cle, n=1):
        self.compteurs[cle] = self.compteurs.get(cle, 0) + n

    def ecoule(self):
        return time.time() - self.debut


class Appels:
    """Toutes les requêtes passent ici : concurrence limitée, pauses, réessais 429/5xx."""

    def __init__(self, spotify, journal, concurrence, pause):
        self.spotify = spotify
        self.journal = journal
        self.sem = asyncio.Semaphore(concurrence)
        self.pause = pause
        self.frein = 0.0  # pause supplémentaire après un 429

    async def __call__(self, etiquette, fabrique, essais=3):
        derniere = None
        for essai in range(essais):
            async with self.sem:
                self.journal.compte("requetes")
                try:
                    resultat = await asyncio.wait_for(fabrique(), timeout=60)
                    await asyncio.sleep(self.pause + self.frein)
                    return resultat
                except asyncio.CancelledError:
                    raise
                except Exception as e:  # noqa: BLE001 — on consigne tout
                    derniere = e
                    statut = getattr(e, "status_code", None)
                    texte = f"{type(e).__name__}: {e}"
                    temporaire = (
                        statut in (408, 425, 429, 500, 502, 503, 504)
                        or isinstance(e, (asyncio.TimeoutError, TimeoutError, ConnectionError))
                        or "429" in texte
                        or "timed out" in texte.lower()
                    )
                    if statut == 429 or "429" in texte:
                        self.journal.compte("erreurs_429")
                        self.frein = min(2.0, self.frein + 0.3)
                    elif statut and statut >= 500:
                        self.journal.compte("erreurs_5xx")
                    if not temporaire or essai == essais - 1:
                        break
            self.journal.compte("reessais")
            await asyncio.sleep([3, 10, 30][min(essai, 2)])
        raise derniere


# ---------------------------------------------------------------------------
# Classements
# ---------------------------------------------------------------------------

def mots_pays(p):
    iso, fr, en, _q, autres = p
    mots = {normaliser(fr), normaliser(en)} | {normaliser(m) for m in autres}
    return {m for m in mots if m}


def est_top50_du_pays(nom_playlist, proprio, mots):
    n = normaliser(nom_playlist)
    if (proprio or "").lower() != "spotify":
        return False
    if not n.startswith("top 50") or "viral" in n:
        return False
    reste = n[len("top 50"):].strip()
    return any(re.search(rf"(^| ){re.escape(m)}( |$)", reste) for m in mots)


async def chercher_top50(appel, p, journal):
    """Cherche la playlist officielle « Top 50 » d'un pays (nom localisé ou anglais)."""
    mots = mots_pays(p)
    for requete in (f"Top 50 {p[1]}", f"Top 50 - {p[2]}", f"Top 50 {p[2]}"):
        try:
            res = await appel(f"recherche {requete}", lambda q=requete: appel.spotify.search(q, types="playlist", limit=30))
        except Exception as e:
            journal.erreur(f"Classement {p[0]} : recherche « {requete} » : {type(e).__name__}: {e}")
            continue
        for pl in res.playlists:
            proprio = getattr(getattr(getattr(pl, "owner_v2", None), "data", None), "name", "") or ""
            if est_top50_du_pays(pl.name, proprio, mots):
                return pl.uri, pl.name
    return None, None


def titre_classement(t, rang):
    artistes = []
    for a in getattr(getattr(t, "artists", None), "items", None) or []:
        nom = getattr(getattr(a, "profile", None), "name", None)
        if nom:
            artistes.append({"nom": nom, "uri": getattr(a, "uri", None)})
    album = getattr(t, "album_of_track", None)
    duree = getattr(getattr(t, "track_duration", None), "total_milliseconds", None)
    return {
        "rang": rang,
        "titre": t.name,
        "uri": t.uri,
        "artistes": artistes,
        "ecoutes": nombre(getattr(t, "playcount", None)),
        "pochette": petite_image(getattr(getattr(album, "cover_art", None), "sources", None), 60),
        "album": getattr(album, "uri", None),
        "album_nom": getattr(album, "name", None),
        "duree_ms": nombre(duree),
    }


async def lire_titres(appel, uri, maximum):
    async def lecture():
        titres = []
        async for page in appel.spotify.get_playlist_tracks(uri, limit=min(100, maximum)):
            for t in page:
                titres.append(titre_classement(t, len(titres) + 1))
            if len(titres) >= maximum:
                break
        return titres[:maximum]

    return await appel(f"playlist {uri}", lecture)


async def verifier_candidat(appel, p, uri, journal):
    """Vérifie qu'un identifiant proposé (config « ids_connus ») est bien le Top 50 du pays."""
    try:
        det = await appel(f"playlist {uri}", lambda: appel.spotify.get_playlist(uri))
    except Exception as e:
        journal.erreur(f"Classement {p[0]} : identifiant proposé {uri} illisible ({type(e).__name__})")
        return None
    proprio = getattr(getattr(getattr(det, "owner_v2", None), "data", None), "name", None) or "Spotify"
    if est_top50_du_pays(det.name, proprio, mots_pays(p)):
        return det.name
    journal.erreur(f"Classement {p[0]} : identifiant proposé {uri} = « {det.name} » ({proprio}), refusé")
    return None


async def lire_classement(appel, p, memo, conf, journal):
    iso = p[0]
    connu = memo.get(iso) or {}
    candidat = (conf.get("ids_connus") or {}).get(iso)
    if candidat and not candidat.startswith("spotify:"):
        candidat = "spotify:playlist:" + candidat
    if candidat and not connu.get("uri") and connu.get("candidat_teste") != candidat:
        nom = await verifier_candidat(appel, p, candidat, journal)
        if nom:
            connu = memo[iso] = {"uri": candidat, "playlist": nom, "pays": p[1], "trouve_le": JOUR}
        else:
            connu = memo[iso] = {**connu, "candidat_teste": candidat}
    # pays sans Top 50 connu : on ne réessaie qu'une fois par semaine
    if connu.get("absent_le") and not connu.get("uri"):
        try:
            if (AUJOURDHUI - date.fromisoformat(connu["absent_le"])).days < 7:
                return None
        except ValueError:
            pass
    maximum = int(conf.get("titres_par_classement", 50))
    uri = connu.get("uri")
    nom_pl = connu.get("playlist")
    if uri:
        try:
            titres = await lire_titres(appel, uri, maximum)
            if len(titres) >= 10:
                return uri, nom_pl, titres
            journal.erreur(f"Classement {iso} : playlist mémorisée {uri} presque vide ({len(titres)}), on recherche")
        except Exception as e:
            journal.erreur(f"Classement {iso} : playlist mémorisée {uri} illisible ({type(e).__name__}: {e}), on recherche")
    uri, nom_pl = await chercher_top50(appel, p, journal)
    if not uri:
        memo[iso] = {**{k: v for k, v in connu.items() if k == "candidat_teste"}, "absent_le": JOUR, "pays": p[1]}
        return None
    titres = await lire_titres(appel, uri, maximum)
    memo[iso] = {"uri": uri, "playlist": nom_pl, "pays": p[1], "trouve_le": JOUR}
    return uri, nom_pl, titres


async def phase_classements(appel, conf, memo, ancien, journal):
    t0 = time.time()
    pays = list(conf["pays"]) + list(conf.get("pays_sans_top50_spotify", {}).get("liste", []))
    resultats = {}

    async def un(p):
        try:
            r = await lire_classement(appel, p, memo, conf, journal)
        except Exception as e:
            journal.erreur(f"Classement {p[0]} : {type(e).__name__}: {e}")
            r = None
        if r:
            uri, nom_pl, titres = r
            resultats[p[0]] = {
                "nom": p[1], "nom_en": p[2], "wikidata": p[3], "playlist": nom_pl,
                "uri": uri, "maj": JOUR, "titres": titres,
            }
        elif p[0] in ancien:  # on garde la version précédente, avec sa date
            resultats[p[0]] = ancien[p[0]]

    await asyncio.gather(*(un(p) for p in pays))
    ordre = [p[0] for p in pays]
    journal.durees["classements_s"] = round(time.time() - t0, 1)
    return {k: resultats[k] for k in ordre if k in resultats}


# ---------------------------------------------------------------------------
# Artistes
# ---------------------------------------------------------------------------

async def resoudre_perso(appel, perso, journal):
    """Transforme la liste perso (noms et/ou uri) en uri Spotify."""
    uris = []
    for entree in perso:
        if isinstance(entree, str):
            entree = {"nom": entree}
        if not isinstance(entree, dict):
            continue
        uri = entree.get("uri")
        if uri and not uri.startswith("spotify:"):
            uri = "spotify:artist:" + uri
        nom = entree.get("nom")
        if not uri and nom:
            try:
                res = await appel(f"recherche artiste {nom}", lambda n=nom: appel.spotify.search(n, types="artist", limit=5))
                voulu = normaliser(nom)
                candidats = list(res.artists)
                exact = [a for a in candidats if normaliser(a.profile.name) == voulu]
                choix = (exact or candidats or [None])[0]
                uri = choix.uri if choix else None
                if not uri:
                    journal.erreur(f"Artiste perso « {nom} » introuvable")
            except Exception as e:
                journal.erreur(f"Recherche de l'artiste perso « {nom} » : {type(e).__name__}: {e}")
        if uri:
            uris.append(uri)
    return list(dict.fromkeys(uris))


def sortie_depuis_brut(r):
    if not isinstance(r, dict):
        return None
    uri = champ(r, "uri")
    nom = champ(r, "name")
    if not uri or not nom:
        return None
    return {
        "nom": nom,
        "uri": uri,
        "type": (champ(r, "type") or "").lower() or None,
        "date": date_sortie(champ(r, "date")),
        "pochette": petite_image(chemin(r, "coverArt", "sources") or chemin(r, "cover_art", "sources"), 60),
    }


def recente(date_txt, jours):
    if not date_txt or len(date_txt) < 10:
        return False
    try:
        return (AUJOURDHUI - date.fromisoformat(date_txt[:10])).days <= jours
    except ValueError:
        return False


def fiche_depuis_brut(d, uri, jours_sorties):
    """Construit la fiche d'un artiste à partir de la réponse brute de queryArtistOverview."""
    profil = champ(d, "profile") or {}
    nom = champ(profil, "name")
    if not nom:
        raise ValueError("réponse sans nom d'artiste")
    stats = champ(d, "stats") or {}
    disco = champ(d, "discography") or {}

    villes = []
    for v in (chemin(stats, "topCities", "items") or chemin(stats, "top_cities", "items") or [])[:3]:
        villes.append([champ(v, "city"), champ(v, "country"), nombre(champ(v, "numberOfListeners", "number_of_listeners"))])

    top = []
    for item in (chemin(disco, "topTracks", "items") or chemin(disco, "top_tracks", "items") or [])[:10]:
        t = champ(item, "track") or {}
        if champ(t, "uri"):
            top.append({"titre": champ(t, "name"), "uri": champ(t, "uri"), "ecoutes": nombre(champ(t, "playcount"))})

    proches = []
    rel = chemin(d, "relatedContent", "relatedArtists", "items") or chemin(d, "related_content", "related_artists", "items") or []
    for a in rel:
        u = champ(a, "uri")
        n = chemin(a, "profile", "name")
        if u and n:
            proches.append([identifiant(u), n])

    sorties = {}
    derniere = sortie_depuis_brut(champ(disco, "latest"))
    if derniere:
        sorties[derniere["uri"]] = derniere
    for groupe in ("albums", "singles", "compilations"):
        for g in chemin(disco, groupe, "items") or []:
            for r in chemin(g, "releases", "items") or []:
                s = sortie_depuis_brut(r)
                if s:
                    sorties.setdefault(s["uri"], s)
    recentes = sorted((s for s in sorties.values() if recente(s["date"], jours_sorties)), key=lambda s: s["date"], reverse=True)
    if derniere is None and sorties:
        derniere = max(sorties.values(), key=lambda s: s["date"] or "")

    verif = chemin(d, "onPlatformReputationTrait", "verification", "isVerified")
    return {
        "nom": nom,
        "uri": uri,
        "image": petite_image(chemin(d, "visuals", "avatarImage", "sources"), 150),
        "auditeurs": nombre(champ(stats, "monthlyListeners", "monthly_listeners")),
        "abonnes": nombre(champ(stats, "followers")),
        "rang_mondial": nombre(champ(stats, "worldRank", "world_rank")) or None,
        "villes": villes,
        "genres": [],  # Spotify ne fournit pas de genres sur la fiche publique (voir FORMAT.md)
        "verifie": verif if isinstance(verif, bool) else None,
        "proches": proches,
        "top": top,
        "derniere_sortie": derniere,
        "sorties_recentes": recentes,
    }


async def lire_artiste(appel, uri, jours_sorties, debug=None):
    from spotapi.operations import Operations
    from spotapi.queries import Queries

    variables = {"uri": uri, "locale": "", "preReleaseV2": False, "includeMusicVideoPreviews": False}
    rep = await appel(f"artiste {uri}", lambda: appel.spotify.queries.query(Operations.QUERY_ARTIST_OVERVIEW.value, variables))
    d = Queries.resource_data(rep, Operations.QUERY_ARTIST_OVERVIEW, None, uri)
    d = d if isinstance(d, dict) else dict(d)
    if debug is not None and "artiste" not in debug:
        debug["artiste"] = squelette(d)
    return fiche_depuis_brut(d, uri, jours_sorties)


async def sorties_detaillees(appel, uri, jours):
    """Pour les artistes perso : première page de la discographie complète (plus fiable)."""
    async def lecture():
        out = []
        async for page in appel.spotify.get_artist_releases(uri, kind="all", limit=20):
            for r in page:
                cover = getattr(getattr(r, "cover_art", None), "sources", None)
                d = getattr(r, "date", None)
                dd = {"year": getattr(d, "year", None), "month": getattr(d, "month", None), "day": getattr(d, "day", None)} if d else None
                out.append({
                    "nom": r.name, "uri": r.uri, "type": (r.type or "").lower() or None,
                    "date": date_sortie(dd), "pochette": petite_image(cover, 60),
                })
            break
        return out

    toutes = await appel(f"sorties {uri}", lecture)
    return [s for s in toutes if recente(s["date"], jours)]


def tendance(fiche, ancienne):
    """Garde la valeur de la veille (ou du dernier passage d'un autre jour) pour la tendance."""
    if ancienne:
        if ancienne.get("maj") and ancienne["maj"] < JOUR:
            fiche["auditeurs_avant"] = ancienne.get("auditeurs")
            fiche["date_avant"] = ancienne.get("maj")
        else:  # nouveau passage le même jour : on garde la référence précédente
            fiche["auditeurs_avant"] = ancienne.get("auditeurs_avant")
            fiche["date_avant"] = ancienne.get("date_avant")
    else:
        fiche["auditeurs_avant"] = None
        fiche["date_avant"] = None
    a, b = fiche.get("auditeurs"), fiche.get("auditeurs_avant")
    fiche["tendance"] = None if a is None or b is None else (1 if a > b else -1 if a < b else 0)


def charger_anciens_artistes():
    base = {}
    for f in sorted(SORTIE.glob("artists-*.json")):
        if f.name == "artists-index.json":
            continue
        contenu = lire_json(f, {})
        for cle, fiche in (contenu.get("artistes") or {}).items():
            if isinstance(fiche, dict) and fiche.get("uri"):
                base[fiche["uri"]] = fiche
    return base


async def phase_artistes(appel, conf, classements, perso_uris, anciens, journal, debug):
    t0 = time.time()
    jours = int(conf.get("jours_sorties", 60))
    limite = float(conf.get("budget_minutes", 20)) * 60
    base = dict(anciens)
    sources: dict[str, set] = {}

    def ajoute(uri, source):
        if uri and uri.startswith("spotify:artist:"):
            sources.setdefault(uri, set()).add(source)

    for u in perso_uris:
        ajoute(u, "perso")

    async def traiter(uri, detail_sorties=False):
        if journal.ecoule() > limite:
            return False
        try:
            fiche = await lire_artiste(appel, uri, jours, debug)
            if detail_sorties:
                try:
                    det = await sorties_detaillees(appel, uri, jours)
                    connues = {s["uri"] for s in fiche["sorties_recentes"]}
                    fiche["sorties_recentes"] += [s for s in det if s["uri"] not in connues]
                    fiche["sorties_recentes"].sort(key=lambda s: s["date"] or "", reverse=True)
                except Exception as e:
                    journal.erreur(f"Sorties de {uri} : {type(e).__name__}: {e}")
        except Exception as e:
            journal.erreur(f"Artiste {uri} : {type(e).__name__}: {e}")
            journal.compte("artistes_en_echec")
            return False
        fiche["maj"] = JOUR
        tendance(fiche, base.get(uri))
        base[uri] = fiche
        journal.compte("artistes_lus")
        return True

    # 1) artistes perso (chaque jour, avec sorties détaillées)
    await asyncio.gather(*(traiter(u, True) for u in perso_uris))
    journal.durees["artistes_perso_s"] = round(time.time() - t0, 1)

    # 2) leurs artistes proches (2e niveau, chaque jour : vivier des Pépites)
    t1 = time.time()
    nmax = int(conf.get("max_proches_perso", 20))
    niveau2 = []
    for u in perso_uris:
        for pid, _nom in (base.get(u, {}).get("proches") or [])[:nmax]:
            pu = "spotify:artist:" + pid
            ajoute(pu, "proche:" + identifiant(u))
            if pu not in perso_uris:
                niveau2.append(pu)
    niveau2 = list(dict.fromkeys(niveau2))
    await asyncio.gather(*(traiter(u) for u in niveau2))
    journal.durees["artistes_proches_s"] = round(time.time() - t1, 1)

    # 3) artistes des classements (principaux puis invités) et 3e niveau (proches des proches,
    #    pour trouver de petits artistes) ; rotation : jamais lus d'abord, puis les plus anciens
    t2 = time.time()
    niveau3 = []
    if conf.get("niveau3", True):
        n3 = int(conf.get("max_proches_niveau3", 10))
        for u in niveau2:
            for pid, _nom in (base.get(u, {}).get("proches") or [])[:n3]:
                pu = "spotify:artist:" + pid
                ajoute(pu, "proche2:" + identifiant(u))
                niveau3.append(pu)
    principaux, invites = [], []
    for iso, c in classements.items():
        for t in c.get("titres", []):
            for i, a in enumerate(t.get("artistes", [])):
                ajoute(a.get("uri"), "top:" + iso)
                (principaux if i == 0 else invites).append(a.get("uri"))
    deja = set(perso_uris) | set(niveau2)
    file = []
    vus = set()
    for groupe, liste in ((0, principaux), (1, niveau3), (2, invites if conf.get("invites", True) else [])):
        for u in liste:
            if u and u not in vus and u not in deja:
                vus.add(u)
                connu = base.get(u)
                if connu and connu.get("maj") == JOUR:
                    continue
                # jamais lu → d'abord ; sinon le plus ancien d'abord
                age = connu.get("maj") if connu else "0000"
                file.append((groupe, age, u))
    file.sort()
    journal.compte("artistes_a_rafraichir", len(file))
    lot = 24
    for i in range(0, len(file), lot):
        if journal.ecoule() > limite:
            journal.compte("artistes_reportes", len(file) - i)
            break
        await asyncio.gather(*(traiter(u) for _g, _a, u in file[i:i + lot]))
    journal.durees["artistes_classements_s"] = round(time.time() - t2, 1)

    # 4) sources à jour, oubli des artistes qui ne sont plus suivis depuis longtemps
    oubli = int(conf.get("jours_oubli", 45))
    finale = {}
    for uri, fiche in base.items():
        src = sorted(sources.get(uri, set()))
        if not src:
            try:
                if (AUJOURDHUI - date.fromisoformat(fiche.get("maj", "2000-01-01"))).days > oubli:
                    continue
            except ValueError:
                continue
            src = ["ancien"]
        fiche["sources"] = src
        finale[uri] = fiche
    return finale


# ---------------------------------------------------------------------------
# Écriture des fichiers
# ---------------------------------------------------------------------------

def ecrire_sorties(classements, artistes, perso_uris, journal, meta):
    tailles = {}
    tailles["charts.json"] = ecrire_json(SORTIE / "charts.json", {"genere_le": meta["genere_le"], "pays": classements})

    # fiches découpées par première lettre du nom normalisé
    par_lettre: dict[str, dict] = {}
    index_noms: dict[str, list] = {}
    index_ids: dict[str, str] = {}
    for uri, fiche in artistes.items():
        n = normaliser(fiche["nom"])
        fiche["nom_norm"] = n
        lettre = lettre_fichier(n)
        aid = identifiant(uri)
        par_lettre.setdefault(lettre, {})[aid] = fiche
        index_noms.setdefault(n, []).append([aid, fiche.get("auditeurs"), lettre])
        index_ids[aid] = lettre
    for n in index_noms:  # homonymes : le plus écouté d'abord
        index_noms[n].sort(key=lambda x: -(x[1] or 0))
    for ancien in SORTIE.glob("artists-*.json"):
        if ancien.name != "artists-index.json" and ancien.stem.split("-", 1)[1] not in par_lettre:
            ancien.unlink()
    for lettre, contenu in sorted(par_lettre.items()):
        tailles[f"artists-{lettre}.json"] = ecrire_json(
            SORTIE / f"artists-{lettre}.json",
            {"genere_le": meta["genere_le"], "lettre": lettre, "artistes": dict(sorted(contenu.items()))},
        )
    tailles["artists-index.json"] = ecrire_json(
        SORTIE / "artists-index.json",
        {"genere_le": meta["genere_le"], "noms": dict(sorted(index_noms.items())), "ids": index_ids,
         "perso": [identifiant(u) for u in perso_uris]},
    )

    # toutes les sorties récentes, de la plus récente à la plus ancienne
    sorties = []
    for uri, fiche in artistes.items():
        for s in fiche.get("sorties_recentes") or []:
            sorties.append({**s, "artiste": [identifiant(uri), fiche["nom"]], "perso": "perso" in fiche.get("sources", [])})
    sorties.sort(key=lambda s: (s["date"] or "", s["uri"]), reverse=True)
    vus, uniques = set(), []
    for s in sorties:  # un album à plusieurs artistes n'apparaît qu'une fois (artiste principal lu en premier)
        if s["uri"] not in vus:
            vus.add(s["uri"])
            uniques.append(s)
    tailles["releases.json"] = ecrire_json(SORTIE / "releases.json", {"genere_le": meta["genere_le"], "sorties": uniques[:3000]})
    meta["compteurs"]["sorties_recentes"] = len(uniques)
    return tailles


def ecrire_robot_v1(classements, artistes, perso_uris, meta):
    """Ancien fichier robot.json (Labo › Profil › Robot), dérivé des nouvelles données."""
    anciens_pays = ["global", "fr", "us", "be", "gb"]
    cls = []
    for iso in anciens_pays:
        c = classements.get(iso)
        if c:
            cls.append({
                "cle": iso, "nom": c["nom"], "playlist": c.get("playlist"), "uri": c["uri"],
                "titres": [{k: t.get(k) for k in ("rang", "titre", "uri", "artistes", "ecoutes", "pochette")} for t in c["titres"]],
            })
    uris = list(perso_uris)
    for c in cls:
        for t in c["titres"][:10]:
            for a in t["artistes"][:1]:
                if a.get("uri"):
                    uris.append(a["uri"])
    arts = []
    for u in list(dict.fromkeys(uris)):
        f = artistes.get(u)
        if not f:
            continue
        arts.append({
            "nom": f["nom"], "uri": u, "auditeurs": f.get("auditeurs"), "abonnes": f.get("abonnes"),
            "rang_mondial": f.get("rang_mondial"),
            "villes": [{"ville": v[0], "pays": v[1], "auditeurs": v[2]} for v in f.get("villes") or []],
            "top": f.get("top") or [],
        })
        if len(arts) >= 40:
            break
    arts.sort(key=lambda a: -(a.get("auditeurs") or 0))
    return ecrire_json(SORTIE / "robot.json", {
        "genere_le": meta["genere_le"], "spotapi": meta.get("spotapi"), "ok": meta["ok"],
        "erreurs": meta["erreurs"][:30], "classements": cls, "artistes": arts, "duree_s": meta["duree_s"],
        "remarque": "Format v1 conservé pour le Labo ; la base complète est décrite dans robot/FORMAT.md.",
    }, lisible=True)


# ---------------------------------------------------------------------------
# Programme principal
# ---------------------------------------------------------------------------

async def principal(journal, meta):
    conf = lire_json(CONFIG, {})
    memo = lire_json(IDS_CLASSEMENTS, {})
    memo.pop("_aide", None)
    perso_brut = lire_json(PERSO, {})
    perso = perso_brut.get("artistes", []) if isinstance(perso_brut, dict) else (perso_brut if isinstance(perso_brut, list) else [])
    ancien_charts = (lire_json(SORTIE / "charts.json", {}) or {}).get("pays", {}) or {}
    anciens_artistes = charger_anciens_artistes()
    debug = {} if conf.get("debug") else None
    classements, artistes, perso_uris = ancien_charts, anciens_artistes, []

    try:
        from importlib.metadata import version
        from spotapi import Catalogue

        meta["spotapi"] = version("spotapi")
    except Exception as e:
        journal.erreur(f"Import de SpotAPI impossible : {type(e).__name__}: {e}")
        return classements, artistes, perso_uris, memo, debug

    try:
        async with Catalogue(language="fr-FR") as spotify:
            appel = Appels(spotify, journal, int(conf.get("concurrence", 4)), float(conf.get("pause_s", 0.15)))
            classements = await phase_classements(appel, conf, memo, ancien_charts, journal)
            t = time.time()
            perso_uris = await resoudre_perso(appel, perso, journal)
            journal.durees["perso_resolution_s"] = round(time.time() - t, 1)
            artistes = await phase_artistes(appel, conf, classements, perso_uris, anciens_artistes, journal, debug)
            if debug is not None:
                try:
                    async for page in spotify.get_playlist_items("spotify:playlist:37i9dQZEVXbMDoHDwVN2tF", limit=1):
                        debug["titre_playlist"] = repr(page[0])[:500]
                        break
                except Exception as e:
                    debug["titre_playlist"] = f"{type(e).__name__}: {e}"
    except Exception as e:
        journal.erreur(f"Session Spotify : {type(e).__name__}: {e}")
    return classements, artistes, perso_uris, memo, debug


def main():
    journal = Journal()
    meta = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "date": JOUR,
        "version": VERSION,
        "spotapi": None,
        "ok": False,
        "erreurs": journal.erreurs,
    }
    classements, artistes, perso_uris, memo = {}, {}, [], {}
    debug = None
    try:
        classements, artistes, perso_uris, memo, debug = asyncio.run(principal(journal, meta))
    except Exception as e:
        journal.erreur(f"Robot : {type(e).__name__}: {e}")

    try:
        frais = [k for k, c in classements.items() if c.get("maj") == JOUR]
        meta["ok"] = bool(frais)
        meta["duree_s"] = round(journal.ecoule(), 1)
        meta["durees"] = journal.durees
        meta["compteurs"] = {
            **journal.compteurs,
            "classements": len(classements),
            "classements_du_jour": len(frais),
            "artistes": len(artistes),
            "artistes_du_jour": sum(1 for a in artistes.values() if a.get("maj") == JOUR),
            "artistes_perso": len(perso_uris),
            "erreurs": journal.nb_erreurs,
        }
        meta["classements_absents"] = sorted(k for k, v in memo.items() if isinstance(v, dict) and v.get("absent_le"))
        t = time.time()
        meta["tailles_octets"] = ecrire_sorties(classements, artistes, perso_uris, journal, meta)
        meta["tailles_octets"]["robot.json"] = ecrire_robot_v1(classements, artistes, perso_uris, meta)
        meta["durees"]["ecriture_s"] = round(time.time() - t, 1)
        memo_ecrit = {"_aide": "Identifiants des playlists « Top 50 » officielles, trouvés et mis à jour par le robot. "
                               "« absent_le » : pas de Top 50 trouvé ce jour-là (nouvel essai 7 jours plus tard).",
                      **dict(sorted(memo.items()))}
        ecrire_json(IDS_CLASSEMENTS, memo_ecrit, lisible=True)
        if debug:
            ecrire_json(SORTIE / "debug.json", debug, lisible=True)
    except Exception as e:
        journal.erreur(f"Écriture : {type(e).__name__}: {e}")
    meta["duree_s"] = round(journal.ecoule(), 1)
    ecrire_json(SORTIE / "meta.json", meta, lisible=True)

    print(f"Robot v{VERSION} : {meta.get('compteurs')}")
    print(f"Durées : {journal.durees}")
    # on ne fait jamais échouer le job : meta.json garde la trace des erreurs
    sys.exit(0)


if __name__ == "__main__":
    main()
