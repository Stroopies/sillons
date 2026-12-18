"""Robot Spotify de Sillons — version 3 (base cumulative pour Hier, Ailleurs et Demain).

Lancé plusieurs fois par jour par GitHub Actions (et à chaque modification de robot/**).
Il lit des données PUBLIQUES de Spotify avec SpotAPI (adresses internes du lecteur web,
sans compte ni clé), complétées par Wikidata (pays et époques des artistes) et Deezer
(identifiants des extraits de 30 s). La base est CUMULATIVE : chaque passage repart de
l'état précédent (branche git `donnees`), rafraîchit en priorité les classements et les
artistes perso, puis une tranche tournante du reste, puis explore du nouveau, et s'arrête
proprement avant la fin de son budget de temps. Format des fichiers : robot/FORMAT.md.

Le robot ne fait jamais échouer le workflow : les erreurs sont consignées dans meta.json.

Variables d'environnement :
  DONNEES         dossier contenant l'état précédent (copie de la branche `donnees`), défaut ./donnees
  SORTIE          dossier où écrire la nouvelle base (publiée sur la branche `donnees`), défaut ./donnees_nouv
  BUDGET_MINUTES  remplace budget_minutes de robot/config.json
"""

from __future__ import annotations

import asyncio
import os
import re
import shutil
import sys
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from deezer import Deezer  # noqa: E402
from outils import (  # noqa: E402
    JOUR, Appels, HttpPoli, Journal, age_jours, champ, chemin, cle_titre, date_sortie,
    ecrire_json, identifiant, lire_json, nombre, normaliser, petite_image, seau,
)
import classements as classements_epoque  # noqa: E402
import firestore_gouts  # noqa: E402
import gouts  # noqa: E402
import ia  # noqa: E402
import sorties as sorties_mod  # noqa: E402
import wikidata  # noqa: E402

RACINE = Path(__file__).resolve().parent.parent
CONFIG = RACINE / "robot" / "config.json"
PERSO = RACINE / "robot" / "artistes-perso.json"
IDS_CLASSEMENTS = RACINE / "robot" / "charts_ids.json"
MAIN_DATA = RACINE / "data" / "spotify"
ETAT_IN = Path(os.environ.get("DONNEES") or RACINE / "donnees")
SORTIE = Path(os.environ.get("SORTIE") or RACINE / "donnees_nouv")

VERSION = "3.0"
DECENNIES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]
COMPIL = re.compile(r"\b(best of|greatest|hits|anthology|anthologie|integrale|collection|essential|essentials|gold|"
                    r"platinum|very best|remaster|remastered|live|en concert|en public|coffret|the singles|"
                    r"les plus belles|tubes|story|definitive)\b")


# ---------------------------------------------------------------------------
# Titres de playlists
# ---------------------------------------------------------------------------

def titre_playlist(t, rang):
    artistes = []
    for a in getattr(getattr(t, "artists", None), "items", None) or []:
        nom = getattr(getattr(a, "profile", None), "name", None)
        if nom:
            artistes.append({"nom": nom, "uri": getattr(a, "uri", None)})
    album = getattr(t, "album_of_track", None)
    return {
        "rang": rang,
        "titre": t.name,
        "uri": t.uri,
        "artistes": artistes,
        "ecoutes": nombre(getattr(t, "playcount", None)),
        "pochette": petite_image(getattr(getattr(album, "cover_art", None), "sources", None), 60),
        "album": getattr(album, "uri", None),
        "album_nom": getattr(album, "name", None),
        "duree_ms": nombre(getattr(getattr(t, "track_duration", None), "total_milliseconds", None)),
    }


def compact(t, source=None, annee=None):
    """Titre au format compact des fichiers Hier / Ailleurs / Demain."""
    arts = t.get("artistes") or []
    if arts and isinstance(arts[0], dict):
        arts = [[identifiant(a.get("uri")), a.get("nom")] for a in arts]
    out = {
        "titre": t["titre"],
        "id": identifiant(t["uri"]) if t.get("uri") else t.get("id"),
        "artistes": arts,
        "ecoutes": t.get("ecoutes"),
        "pochette": t.get("pochette"),
    }
    if annee or t.get("annee"):
        out["annee"] = annee or t.get("annee")
    if source:
        out["source"] = source
    return out


async def lire_titres(appel, uri, maximum):
    async def lecture():
        titres = []
        async for page in appel.spotify.get_playlist_tracks(uri, limit=min(100, maximum)):
            for t in page:
                titres.append(titre_playlist(t, len(titres) + 1))
            if len(titres) >= maximum:
                break
        return titres[:maximum]

    return await appel(f"playlist {uri}", lecture)


def proprio_de(pl):
    return getattr(getattr(getattr(pl, "owner_v2", None), "data", None), "name", None) or ""


def convertir_titres(titres):
    return [compact(t) for t in titres if t.get("uri")]


def contient_mot(texte_norm, mots):
    return any(re.search(rf"(^| ){re.escape(m)}( |$)", texte_norm) for m in mots)


# ---------------------------------------------------------------------------
# Classements (Top 50 et Viral 50)
# ---------------------------------------------------------------------------

def mots_pays(p):
    _iso, fr, en, _q, autres = p
    mots = {normaliser(fr), normaliser(en)} | {normaliser(m) for m in autres}
    return {m for m in mots if m}


def est_classement_du_pays(nom_playlist, proprio, mots, prefixe="top 50"):
    n = normaliser(nom_playlist)
    if (proprio or "").lower() != "spotify":
        return False
    if not n.startswith(prefixe) or (prefixe == "top 50" and "viral" in n):
        return False
    return contient_mot(n[len(prefixe):].strip(), mots)


async def chercher_classement(appel, p, journal, prefixe):
    mots = mots_pays(p)
    affiche = "Top 50" if prefixe == "top 50" else "Viral 50"
    for requete in (f"{affiche} {p[1]}", f"{affiche} - {p[2]}", f"{affiche} {p[2]}"):
        try:
            res = await appel(f"recherche {requete}", lambda q=requete: appel.spotify.search(q, types="playlist", limit=30))
        except Exception as e:
            journal.erreur(f"{affiche} {p[0]} : recherche « {requete} » : {type(e).__name__}: {e}")
            continue
        for pl in res.playlists:
            if est_classement_du_pays(pl.name, proprio_de(pl), mots, prefixe):
                return pl.uri, pl.name
    return None, None


async def verifier_candidat(appel, p, uri, journal):
    try:
        det = await appel(f"playlist {uri}", lambda: appel.spotify.get_playlist(uri))
    except Exception as e:
        journal.erreur(f"Classement {p[0]} : identifiant proposé {uri} illisible ({type(e).__name__})")
        return None
    proprio = proprio_de(det) or "Spotify"
    if est_classement_du_pays(det.name, proprio, mots_pays(p)):
        return det.name
    journal.erreur(f"Classement {p[0]} : identifiant proposé {uri} = « {det.name} » ({proprio}), refusé")
    return None


async def lire_classement(appel, p, memo, conf, journal, prefixe="top 50"):
    cle = p[0] if prefixe == "top 50" else "viral:" + p[0]
    connu = memo.get(cle) or {}
    candidat = (conf.get("ids_connus") or {}).get(cle) if prefixe == "top 50" else None
    if candidat and not candidat.startswith("spotify:"):
        candidat = "spotify:playlist:" + candidat
    if candidat and not connu.get("uri") and connu.get("candidat_teste") != candidat:
        nom = await verifier_candidat(appel, p, candidat, journal)
        if nom:
            connu = memo[cle] = {"uri": candidat, "playlist": nom, "pays": p[1], "trouve_le": JOUR}
        else:
            connu = memo[cle] = {**connu, "candidat_teste": candidat}
    if connu.get("absent_le") and not connu.get("uri") and age_jours(connu["absent_le"]) < 7:
        return None
    maximum = int(conf.get("titres_par_classement", 50))
    uri, nom_pl = connu.get("uri"), connu.get("playlist")
    if uri:
        try:
            titres = await lire_titres(appel, uri, maximum)
            if len(titres) >= 10:
                return uri, nom_pl, titres
            journal.erreur(f"Classement {cle} : playlist mémorisée {uri} presque vide ({len(titres)}), on recherche")
        except Exception as e:
            journal.erreur(f"Classement {cle} : playlist mémorisée {uri} illisible ({type(e).__name__}: {e}), on recherche")
    uri, nom_pl = await chercher_classement(appel, p, journal, prefixe)
    if not uri:
        memo[cle] = {**{k: v for k, v in connu.items() if k == "candidat_teste"}, "absent_le": JOUR, "pays": p[1]}
        return None
    titres = await lire_titres(appel, uri, maximum)
    memo[cle] = {"uri": uri, "playlist": nom_pl, "pays": p[1], "trouve_le": JOUR}
    return uri, nom_pl, titres


async def phase_classements(appel, conf, pays, memo, ancien, journal, prefixe):
    t0 = time.time()
    resultats = {}

    async def un(p):
        try:
            r = await lire_classement(appel, p, memo, conf, journal, prefixe)
        except Exception as e:
            journal.erreur(f"Classement {prefixe} {p[0]} : {type(e).__name__}: {e}")
            r = None
        if r:
            uri, nom_pl, titres = r
            resultats[p[0]] = {"nom": p[1], "nom_en": p[2], "wikidata": p[3], "playlist": nom_pl,
                               "uri": uri, "maj": JOUR, "titres": titres}
        elif p[0] in ancien:
            resultats[p[0]] = ancien[p[0]]

    await asyncio.gather(*(un(p) for p in pays))
    journal.phase("classements_s" if prefixe == "top 50" else "viral_s", t0)
    return {p[0]: resultats[p[0]] for p in pays if p[0] in resultats}


# ---------------------------------------------------------------------------
# Fiches d'artistes
# ---------------------------------------------------------------------------

def sortie_depuis_brut(r):
    if not isinstance(r, dict):
        return None
    uri, nom = champ(r, "uri"), champ(r, "name")
    if not uri or not nom:
        return None
    return {"nom": nom, "uri": uri, "type": (champ(r, "type") or "").lower() or None,
            "date": date_sortie(champ(r, "date")),
            "pochette": petite_image(chemin(r, "coverArt", "sources"), 60)}


def recente(date_txt, jours):
    return bool(date_txt) and len(date_txt) >= 10 and age_jours(date_txt) <= jours


def fiche_depuis_brut(d, aid, jours_sorties):
    profil = champ(d, "profile") or {}
    nom = champ(profil, "name")
    if not nom:
        raise ValueError("réponse sans nom d'artiste")
    stats = champ(d, "stats") or {}
    disco = champ(d, "discography") or {}

    villes = [[champ(v, "city"), champ(v, "country"), nombre(champ(v, "numberOfListeners"))]
              for v in (chemin(stats, "topCities", "items") or [])[:3]]

    sorties = {}
    derniere = sortie_depuis_brut(champ(disco, "latest"))
    if derniere:
        sorties[derniere["uri"]] = derniere
    for r in chemin(disco, "popularReleasesAlbums", "items") or []:
        s = sortie_depuis_brut(r)
        if s:
            sorties.setdefault(s["uri"], s)
    for groupe in ("albums", "singles", "compilations"):
        for g in chemin(disco, groupe, "items") or []:
            for r in chemin(g, "releases", "items") or []:
                s = sortie_depuis_brut(r)
                if s:
                    sorties.setdefault(s["uri"], s)

    top = []
    for item in (chemin(disco, "topTracks", "items") or [])[:10]:
        t = champ(item, "track") or {}
        if not champ(t, "uri"):
            continue
        album = champ(t, "albumOfTrack") or {}
        s = sorties.get(champ(album, "uri"))
        e = {"titre": champ(t, "name"), "id": identifiant(champ(t, "uri")), "ecoutes": nombre(champ(t, "playcount")),
             "pochette": petite_image(chemin(album, "coverArt", "sources"), 60)}
        if s and s.get("date"):
            e["annee"] = nombre(s["date"][:4])
            if s.get("type") == "compilation" or COMPIL.search(normaliser(s.get("nom"))):
                e["compil"] = 1
        autres = [[identifiant(champ(a, "uri")), chemin(a, "profile", "name")]
                  for a in (chemin(t, "artists", "items") or []) if identifiant(champ(a, "uri")) != aid]
        if autres:
            e["avec"] = autres
        top.append(e)

    proches = []
    for a in chemin(d, "relatedContent", "relatedArtists", "items") or []:
        u, n = champ(a, "uri"), chemin(a, "profile", "name")
        if u and n:
            proches.append([identifiant(u), n])

    recentes = sorted((s for s in sorties.values() if recente(s["date"], jours_sorties)), key=lambda s: s["date"], reverse=True)
    if derniere is None and sorties:
        derniere = max(sorties.values(), key=lambda s: s["date"] or "")
    verif = chemin(d, "onPlatformReputationTrait", "verification", "isVerified")
    bio_ia = ia.analyser_bio(chemin(profil, "biography", "text"))
    persona = chemin(d, "onPlatformReputationTrait", "verification", "aiPersona")
    return {
        **({"bio_ia": bio_ia} if bio_ia else {}),
        **({"ai_persona": persona} if persona else {}),
        "nom": nom,
        "image": petite_image(chemin(d, "visuals", "avatarImage", "sources"), 150),
        "auditeurs": nombre(champ(stats, "monthlyListeners")),
        "abonnes": nombre(champ(stats, "followers")),
        "rang_mondial": nombre(champ(stats, "worldRank")) or None,
        "villes": villes,
        "verifie": verif if isinstance(verif, bool) else None,
        "proches": proches,
        "top": top,
        "derniere_sortie": derniere,
        "sorties_recentes": recentes,
    }


def tendance(fiche, ancienne):
    if ancienne:
        if ancienne.get("maj") and ancienne["maj"] < JOUR:
            fiche["auditeurs_avant"], fiche["date_avant"] = ancienne.get("auditeurs"), ancienne.get("maj")
        else:
            fiche["auditeurs_avant"], fiche["date_avant"] = ancienne.get("auditeurs_avant"), ancienne.get("date_avant")
        if ancienne.get("maj") == "2000-01-01":  # fiche migrée de la v2 : pas de vraie valeur précédente
            fiche["auditeurs_avant"], fiche["date_avant"] = ancienne.get("auditeurs"), "2026-12-14"
    else:
        fiche["auditeurs_avant"] = fiche["date_avant"] = None
    a, b = fiche.get("auditeurs"), fiche.get("auditeurs_avant")
    fiche["tendance"] = None if a is None or b is None else (1 if a > b else -1 if a < b else 0)


class Base:
    """Toutes les fiches d'artistes (id → fiche), avec lecture polie et rafraîchissement."""

    def __init__(self, appel, journal, fiches, jours_sorties):
        self.appel = appel
        self.journal = journal
        self.fiches = fiches
        self.jours = jours_sorties
        self.echecs = {}

    async def lire(self, aid, detail_sorties=False):
        from spotapi.operations import Operations
        from spotapi.queries import Queries

        uri = "spotify:artist:" + aid
        variables = {"uri": uri, "locale": "", "preReleaseV2": False, "includeMusicVideoPreviews": False}
        try:
            rep = await self.appel(f"artiste {aid}", lambda: self.appel.spotify.queries.query(Operations.QUERY_ARTIST_OVERVIEW.value, variables))
            d = Queries.resource_data(rep, Operations.QUERY_ARTIST_OVERVIEW, None, uri)
            fiche = fiche_depuis_brut(d if isinstance(d, dict) else dict(d), aid, self.jours)
        except Exception as e:
            self.journal.compte("artistes_en_echec")
            self.echecs[aid] = JOUR
            if self.journal.compteurs.get("artistes_en_echec", 0) <= 20:
                self.journal.erreur(f"Artiste {aid} : {type(e).__name__}: {e}")
            return False
        if detail_sorties:
            try:
                det = await self.sorties_detaillees(uri)
                connues = {s["uri"] for s in fiche["sorties_recentes"]}
                fiche["sorties_recentes"] += [s for s in det if s["uri"] not in connues]
                fiche["sorties_recentes"].sort(key=lambda s: s["date"] or "", reverse=True)
            except Exception as e:
                self.journal.erreur(f"Sorties de {aid} : {type(e).__name__}: {e}")
        ancienne = self.fiches.get(aid)
        for cle in ("wikidata", "pays", "debut", "fin", "deezer_artiste"):
            if ancienne and ancienne.get(cle) is not None:
                fiche[cle] = ancienne[cle]
        fiche["maj"] = JOUR
        tendance(fiche, ancienne)
        if not ancienne:
            self.journal.compte("artistes_nouveaux")
        self.fiches[aid] = fiche
        self.journal.compte("artistes_lus")
        return True

    async def sorties_detaillees(self, uri):
        async def lecture():
            out = []
            async for page in self.appel.spotify.get_artist_releases(uri, kind="all", limit=20):
                for r in page:
                    d = getattr(r, "date", None)
                    dd = {"year": getattr(d, "year", None), "month": getattr(d, "month", None), "day": getattr(d, "day", None)} if d else None
                    out.append({"nom": r.name, "uri": r.uri, "type": (r.type or "").lower() or None, "date": date_sortie(dd),
                                "pochette": petite_image(getattr(getattr(r, "cover_art", None), "sources", None), 60)})
                break
            return out

        toutes = await self.appel(f"sorties {uri}", lecture)
        return [s for s in toutes if recente(s["date"], self.jours)]

    def a_lire(self, aid, max_age):
        if not aid or self.echecs.get(aid) == JOUR:
            return False
        f = self.fiches.get(aid)
        return f is None or age_jours(f.get("maj")) >= max_age

    async def lire_lot(self, ids, part, lot=24, detail=False):
        """Lit les fiches par lots jusqu'à la fraction `part` du budget ; renvoie le nombre de reports."""
        ids = list(dict.fromkeys(i for i in ids if i))
        for i in range(0, len(ids), lot):
            if self.journal.reste(part) <= 0:
                return len(ids) - i
            await asyncio.gather(*(self.lire(a, detail) for a in ids[i:i + lot]))
        return 0


def appliquer_wikidata(fiches, wd_cache):
    """Reporte sur les fiches les infos Wikidata (Q, pays, début/fin d'activité, id Deezer)."""
    for iso, e in wd_cache.items():
        for sp, info in (e.get("artistes") or {}).items():
            f = fiches.get(sp)
            if f is None:
                continue
            f["wikidata"] = info.get("q")
            f["debut"], f["fin"] = info.get("debut"), info.get("fin")
            if info.get("deezer"):
                f["deezer_artiste"] = info["deezer"]
            pays = set(f.get("pays") or [])
            pays.add(iso)
            f["pays"] = sorted(pays)


# ---------------------------------------------------------------------------
# Graphe (Demain)
# ---------------------------------------------------------------------------

def distances(fiches, perso_ids, max_dist=8, exclus=frozenset()):
    """Distance aux goûts perso (parcours en largeur des proches) ; les artistes IA sont sautés."""
    dist = {a: 0 for a in perso_ids}
    file = deque(perso_ids)
    while file:
        a = file.popleft()
        if dist[a] >= max_dist:
            continue
        for pid, _n in (fiches.get(a) or {}).get("proches") or []:
            if pid not in dist and pid not in exclus:
                dist[pid] = dist[a] + 1
                file.append(pid)
    return dist


# ---------------------------------------------------------------------------
# Construction de Hier / Ailleurs
# ---------------------------------------------------------------------------

def pays_wikidata(wd_cache):
    """id Spotify d'artiste → pays Wikidata (parmi les 54 pays de Hier)."""
    out = {}
    for iso, e in wd_cache.items():
        for sp in (e.get("artistes") or {}):
            out.setdefault(sp, set()).add(iso)
    return out


def construire_hier(pays54, wd_cache, fiches, etat_pays, conf, exclus=frozenset(), cl_cases=None, cl_cache=None, classements=None):
    """Cases Hier. Ordre (FORMAT.md § 5) : titres des classements d'époque du pays (source « classement »), puis
    playlists rétro officielles, puis titres phares d'artistes du pays ; pays sans classements : ancien ordre."""
    max_case = int(conf.get("hier_titres_par_case", 100))
    par_artiste = int(conf.get("hier_max_par_artiste", 4))
    par_artiste_cl = int((conf.get("classements_epoque") or {}).get("max_par_artiste", 6))
    cl_cases, cl_cache = cl_cases or {}, cl_cache or {}
    pays_wd = pays_wikidata(wd_cache)
    top50_de = {}
    for iso_c, c in (classements or {}).items():
        for t in c.get("titres") or []:
            for a in t.get("artistes") or []:
                top50_de.setdefault(identifiant(a.get("uri")), set()).add(iso_c)
    hier = {}
    for p in pays54:
        iso = p[0]
        cache_origine = {}

        def origine(aid, iso=iso, cache_origine=cache_origine):
            if aid not in cache_origine:
                if aid in pays_wd:
                    cache_origine[aid] = "pays" if iso in pays_wd[aid] else "etranger"
                else:
                    autres = top50_de.get(aid, set()) - {iso, "global"}
                    cache_origine[aid] = origine_artiste(fiches.get(aid), iso, bool(autres))
            return cache_origine[aid]

        wd = wd_cache.get(iso) or {}
        annees_titres, annees_chansons = {}, {}
        for sp, cle, an, spt in wd.get("chansons") or []:
            if spt:
                spt = identifiant(spt)
                annees_titres[spt] = min(an, annees_titres.get(spt, 9999))
            if cle:
                annees_chansons[(sp, cle)] = min(an, annees_chansons.get((sp, cle), 9999))
        cases = {d: {} for d in DECENNIES}
        approx = {d: {} for d in DECENNIES}
        for sp, info in (wd.get("artistes") or {}).items():
            f = fiches.get(sp)
            if not f or sp in exclus:
                continue
            debut, fin = info.get("debut"), info.get("fin")
            for t in f.get("top") or []:
                an = annees_titres.get(t["id"]) or annees_chansons.get((sp, cle_titre(t["titre"])))
                source = "wikidata" if an else None
                if not an and t.get("annee") and not t.get("compil"):
                    a = t["annee"]
                    if (debut is None or debut - 2 <= a <= debut + 45) and (fin is None or a <= fin + 3):
                        an, source = a, "album"
                base_t = {**t, "artistes": [[sp, f["nom"]]] + (t.get("avec") or [])}
                if any(a[0] in exclus for a in base_t["artistes"]):
                    continue  # un des artistes du titre est classé IA
                if an:
                    d = an // 10 * 10
                    if d in cases:
                        cases[d][t["id"]] = {**compact(base_t, source, an), "_a": sp}
                elif debut:
                    d = max(1950, min(2020, debut // 10 * 10))
                    approx[d][t["id"]] = {**compact(base_t, "approx"), "_a": sp}
                    approx[d][t["id"]].pop("annee", None)
        for dec, entree in ((etat_pays.get(iso) or {}).get("retro") or {}).items():
            d = int(dec)
            if d not in cases:
                continue
            for pl in entree.get("playlists") or []:
                for t in pl.get("titres") or []:
                    if any(a[0] in exclus for a in t.get("artistes") or []):
                        continue
                    if t.get("id") and t["id"] not in cases[d]:
                        cases[d][t["id"]] = {**t, "source": "playlist", "_a": t["artistes"][0][0] if t.get("artistes") else ""}
        sortie = {}
        for d in DECENNIES:
            choisis, compte, ids = [], {}, set()
            par_ecoutes = lambda v: sorted(v, key=lambda t: -(t.get("ecoutes") or 0))  # noqa: E731
            du_classement = []
            try:
                titres_cl = classements_epoque.titres_classement(cl_cases.get(iso) or {}, cl_cache, d)
            except Exception as e:  # un souci dans les classements ne doit jamais bloquer Hier
                print(f"  ! Hier {iso} {d} : classements ignorés ({type(e).__name__}: {e})", flush=True)
                titres_cl = []
            for t in titres_cl:
                if t.get("artistes") and not any(a[0] in exclus for a in t["artistes"]):
                    du_classement.append({**t, "_a": t["artistes"][0][0]})
            if du_classement:  # classements d'époque, puis playlists rétro, puis artistes du pays
                listes = ((du_classement, max_case, par_artiste_cl),
                          (par_ecoutes(t for t in cases[d].values() if t.get("source") == "playlist"), max_case, par_artiste),
                          (par_ecoutes(t for t in cases[d].values() if t.get("source") != "playlist"), max_case, par_artiste),
                          (par_ecoutes(approx[d].values()), 50, par_artiste))
            else:  # comportement d'avant : tout mêlé, par écoutes actuelles
                listes = ((par_ecoutes(cases[d].values()), max_case, par_artiste), (par_ecoutes(approx[d].values()), 50, par_artiste))
            for liste, plafond, max_a in listes:
                for t in liste:
                    if len(choisis) >= plafond:
                        break
                    a = t.get("_a")
                    double = (cle_titre(t["titre"]), t.get("ecoutes"))
                    if t["id"] in ids or double in ids or compte.get(a, 0) >= max_a:
                        continue
                    compte[a] = compte.get(a, 0) + 1
                    ids.add(t["id"])
                    ids.add(double)
                    choisis.append({**{k: v for k, v in t.items() if k != "_a"}, "origine": origine(a) if a else "inconnu"})
            sortie[d] = choisis
        hier[iso] = sortie
    return hier


def locaux_par_pays(fiches):
    out = {}
    for aid, f in fiches.items():
        isos = set(f.get("pays") or [])
        v = f.get("villes") or []
        if v and v[0][1]:
            isos.add(str(v[0][1]).lower())
        for iso in isos:
            out.setdefault(iso, []).append(aid)
    for iso in out:
        out[iso].sort(key=lambda a: -(fiches[a].get("auditeurs") or 0))
    return out


ORDRE_ORIGINE = {"pays": 0, "audience": 1, "inconnu": 2, "etranger": 3}
ORDRE_SOURCE = {"top50": 0, "viral50": 1, "playlist": 2, "decouvert": 3, "artiste": 4}


def origine_artiste(f, iso, ailleurs_dans_top50):
    """Origine d'un artiste vis-à-vis d'un pays :
    « pays » (Wikidata : nationalité / pays d'origine / lieu de formation = ce pays),
    « etranger » (Wikidata donne un ou des autres pays),
    « audience » (pas de pays Wikidata, mais clairement local : au moins 2 de ses 3 premières villes
    dans le pays, première ville comprise, et absent des Top 50 des autres pays),
    « inconnu » sinon."""
    if not f:
        return "inconnu"
    pays = f.get("pays") or []
    if pays:
        return "pays" if iso in pays else "etranger"
    villes = [str(v[1] or "").lower() for v in f.get("villes") or []]
    if villes and villes[0] == iso and sum(1 for v in villes if v == iso) >= min(2, len(villes)) and not ailleurs_dans_top50:
        return "audience"
    return "inconnu"


def construire_ailleurs(pays_tous, classements, viraux, etat_pays, fiches, conf, exclus=frozenset()):
    maximum = int(conf.get("ailleurs_titres_max", 800))
    ailleurs = {}
    locaux = locaux_par_pays(fiches)
    top50_de = {}  # id artiste → pays dont le Top 50 le contient
    for iso_c, c in classements.items():
        for t in c.get("titres") or []:
            for a in t.get("artistes") or []:
                top50_de.setdefault(identifiant(a.get("uri")), set()).add(iso_c)
    for p in pays_tous:
        iso = p[0]
        if iso == "global":
            continue
        cache_origine = {}

        def origine(aid):
            if aid not in cache_origine:
                autres = top50_de.get(aid, set()) - {iso, "global"}
                cache_origine[aid] = origine_artiste(fiches.get(aid), iso, bool(autres))
            return cache_origine[aid]

        candidats = []
        for t in (classements.get(iso) or {}).get("titres") or []:
            candidats.append((compact(t), "top50"))
        for t in (viraux.get(iso) or {}).get("titres") or []:
            candidats.append((compact(t), "viral50"))
        e = etat_pays.get(iso) or {}
        for pl in (e.get("playlists") or {}).values():
            for t in pl.get("titres") or []:
                candidats.append((t, pl.get("source") or "playlist"))
        for aid in locaux.get(iso, [])[:400]:
            if origine(aid) not in ("pays", "audience"):
                continue  # artiste étranger écouté surtout ici : pas une « station » du pays
            f = fiches[aid]
            for t in (f.get("top") or [])[:5]:
                candidats.append((compact({**t, "artistes": [[aid, f["nom"]]] + (t.get("avec") or [])}), "artiste"))
        titres, doubles = {}, set()
        lignes = []
        for t, source in candidats:
            if not t.get("id") or not t.get("artistes"):
                continue
            if any(a[0] in exclus for a in t["artistes"]):
                continue  # titre d'un artiste classé IA
            o = origine(t["artistes"][0][0])
            lignes.append((ORDRE_ORIGINE[o], ORDRE_SOURCE.get(source, 5), -(t.get("ecoutes") or 0), t, source, o))
        lignes.sort(key=lambda x: x[:3])
        for _o, _s, _e, t, source, o in lignes:
            if len(titres) >= maximum:
                break
            double = (cle_titre(t.get("titre")), t.get("ecoutes"))
            if t["id"] in titres or double in doubles:
                continue
            doubles.add(double)
            titres[t["id"]] = {**t, "source": source, "origine": o}
        liste = list(titres.values())
        ailleurs[iso] = {"nom": p[1], "wikidata": p[3],
                         "playlists": [[k, v.get("nom"), v.get("source")] for k, v in (e.get("playlists") or {}).items()],
                         "maj_playlists": e.get("maj"),
                         "origines": {o: sum(1 for t in liste if t["origine"] == o) for o in ORDRE_ORIGINE},
                         "titres": liste}
    return ailleurs


# ---------------------------------------------------------------------------
# Ailleurs et Hier : recherche de playlists Spotify par pays / décennie
# ---------------------------------------------------------------------------

VERSION_AILLEURS = 2  # à augmenter pour forcer une nouvelle exploration de tous les pays


def mots_scene(p, conf):
    """Noms du pays + adjectifs / scènes locales (config « adjectifs »), normalisés."""
    return mots_pays(p) | {normaliser(m) for m in (conf.get("adjectifs") or {}).get(p[0], [])} - {""}


def playlist_generique(n):
    return n.startswith(("top 50", "viral 50", "radio ", "this is ", "daily mix")) or n.endswith(" radio")


async def playlists_pays(appel, p, etat, locaux, journal, conf):
    """Playlists officielles Spotify liées au pays (nom du pays, adjectif ou scène locale dans le titre)
    + playlists « découvert sur » de ses artistes locaux, si elles nomment aussi le pays."""
    iso = p[0]
    e = etat.setdefault(iso, {})
    nouvelles = {}
    mots = mots_scene(p, conf)
    adjs = (conf.get("adjectifs") or {}).get(iso, [])
    nmax = int(conf.get("ailleurs_playlists", 8))
    requetes = [f"{adjs[1]} hits" if len(adjs) > 1 else f"{p[2]} hits", adjs[0] if adjs else p[1], p[1], f"{p[2]} music"]
    requetes += [a for a in adjs[2:4]]
    for requete in dict.fromkeys(requetes):
        try:
            res = await appel(f"recherche {requete}", lambda q=requete: appel.spotify.search(q, types="playlist", limit=30))
        except Exception as ex:
            journal.erreur(f"Ailleurs {iso} : recherche « {requete} » : {type(ex).__name__}: {ex}")
            continue
        for pl in res.playlists:
            n = normaliser(pl.name)
            if proprio_de(pl).lower() != "spotify" or playlist_generique(n) or not contient_mot(n, mots):
                continue
            nouvelles.setdefault(identifiant(pl.uri), {"nom": pl.name, "source": "playlist"})
        if len(nouvelles) >= nmax:
            break
    nouvelles = dict(list(nouvelles.items())[:nmax])
    for aid in locaux[:3]:
        try:
            pls = await appel(f"découvert {aid}", lambda a=aid: appel.spotify.get_artist_discovered_on("spotify:artist:" + a))
        except Exception as ex:
            journal.compte("decouvert_erreurs")
            if journal.compteurs.get("decouvert_erreurs", 0) <= 3:
                journal.erreur(f"Découvert sur ({aid}) : {type(ex).__name__}: {ex}")
            continue
        pris = 0
        for pl in pls:
            if pl is None or pris >= 2 or proprio_de(pl).lower() != "spotify":
                continue
            n = normaliser(pl.name)
            if playlist_generique(n) or not contient_mot(n, mots):
                continue
            if identifiant(pl.uri) not in nouvelles:
                nouvelles[identifiant(pl.uri)] = {"nom": pl.name, "source": "decouvert"}
                pris += 1
    playlists = {}
    for pid, info in nouvelles.items():
        try:
            titres = await lire_titres(appel, "spotify:playlist:" + pid, 100)
            playlists[pid] = {**info, "lu_le": JOUR, "titres": convertir_titres(titres)}
        except Exception as ex:
            journal.erreur(f"Ailleurs {iso} : playlist {pid} : {type(ex).__name__}: {ex}")
    e["playlists"] = playlists
    e["maj"] = JOUR
    e["v"] = VERSION_AILLEURS
    journal.compte("ailleurs_pays_explores")


def mots_decennie(d):
    court = str(d)[2:]
    return [f"{court}s", f"annees {court}", f"{d}s", f"{d}", f"{court}"]


async def playlists_retro(appel, p, d, etat, journal):
    """Playlists rétro officielles Spotify pour (pays, décennie)."""
    iso = p[0]
    e = etat.setdefault(iso, {}).setdefault("retro", {})
    court = str(d)[2:]
    mots = mots_pays(p)
    trouvees = {}
    for requete in (f"{court}s {p[2]}", f"années {court} {p[1]}"):
        try:
            res = await appel(f"recherche {requete}", lambda q=requete: appel.spotify.search(q, types="playlist", limit=20))
        except Exception as ex:
            journal.erreur(f"Hier {iso} {d} : recherche « {requete} » : {type(ex).__name__}: {ex}")
            continue
        for pl in res.playlists:
            n = normaliser(pl.name)
            if proprio_de(pl).lower() == "spotify" and contient_mot(n, mots_decennie(d)) and contient_mot(n, mots):
                trouvees.setdefault(identifiant(pl.uri), pl.name)
        if len(trouvees) >= 2:
            break
    playlists = []
    for pid, nom in list(trouvees.items())[:2]:
        try:
            titres = await lire_titres(appel, "spotify:playlist:" + pid, 100)
            playlists.append({"id": pid, "nom": nom, "titres": convertir_titres(titres)})
        except Exception as ex:
            journal.erreur(f"Hier {iso} {d} : playlist {pid} : {type(ex).__name__}: {ex}")
    e[str(d)] = {"lu_le": JOUR, "playlists": playlists}
    journal.compte("hier_retro_cherchees")
    if playlists:
        journal.compte("hier_retro_trouvees")


# ---------------------------------------------------------------------------
# Chargement de l'état précédent
# ---------------------------------------------------------------------------

def charger_fiches():
    fiches = {}
    for f in sorted((ETAT_IN / "artistes").glob("[0-9][0-9]*.json")):
        for aid, fiche in (lire_json(f, {}).get("artistes") or {}).items():
            fiches[aid] = fiche
    if fiches:
        return fiches, "branche donnees"
    # migration depuis la v2 (fichiers data/spotify/artists-*.json de la branche main)
    for f in sorted(MAIN_DATA.glob("artists-*.json")):
        if f.name == "artists-index.json":
            continue
        for aid, fiche in (lire_json(f, {}).get("artistes") or {}).items():
            fiche = {k: v for k, v in fiche.items() if k not in ("uri", "nom_norm", "genres", "sources")}
            fiche["top"] = [{"titre": t.get("titre"), "id": identifiant(t.get("uri")), "ecoutes": t.get("ecoutes")}
                            for t in fiche.get("top") or []]
            fiche["maj"] = "2000-01-01"  # format v2 : à relire en priorité (années et pochettes des titres)
            fiches[aid] = fiche
    return fiches, "migration v2" if fiches else "vide"


def charger_dossier(nom):
    return {f.stem: lire_json(f, {}) for f in (ETAT_IN / "etat" / nom).glob("*.json")}


# ---------------------------------------------------------------------------
# Programme principal
# ---------------------------------------------------------------------------

async def resoudre_perso(appel, perso, journal):
    ids = []
    for entree in perso:
        if isinstance(entree, str):
            entree = {"nom": entree}
        if not isinstance(entree, dict):
            continue
        aid = identifiant(entree.get("uri")) if entree.get("uri") else None
        nom = entree.get("nom")
        if not aid and nom:
            try:
                res = await appel(f"recherche artiste {nom}", lambda n=nom: appel.spotify.search(n, types="artist", limit=10))
                voulu = normaliser(nom)
                candidats = list(res.artists)
                exact = [a for a in candidats if normaliser(a.profile.name) == voulu]
                choix = (exact or candidats or [None])[0]
                aid = identifiant(choix.uri) if choix else None
                if not aid:
                    journal.erreur(f"Artiste perso « {nom} » introuvable")
            except Exception as e:
                journal.erreur(f"Recherche de l'artiste perso « {nom} » : {type(e).__name__}: {e}")
        if aid:
            ids.append(aid)
    return list(dict.fromkeys(ids))


async def resoudre_ia_connus(appel, conf, journal):
    """ia_connus : noms (correspondance EXACTE du nom normalisé, sinon ignoré) ou uri / id Spotify."""
    out = {}
    for x in conf.get("ia_connus") or []:
        if not isinstance(x, str) or not x.strip():
            continue
        if x.startswith("spotify:artist:") or re.fullmatch(r"[0-9A-Za-z]{22}", x):
            out[identifiant(x)] = x
            continue
        try:
            res = await appel(f"recherche IA {x}", lambda n=x: appel.spotify.search(n, types="artist", limit=10))
            exact = [a for a in res.artists if normaliser(a.profile.name) == normaliser(x)]
            if exact:
                out[identifiant(exact[0].uri)] = x
            else:
                journal.erreur(f"IA connu « {x} » : aucun artiste Spotify au nom exact")
        except Exception as e:
            journal.erreur(f"IA connu « {x} » : {type(e).__name__}: {e}")
    return out


def resoudre_par_base(fiches):
    """nom normalisé → id de l'artiste le plus écouté de la base portant ce nom."""
    meilleur = {}
    for aid, f in fiches.items():
        k = normaliser(f.get("nom"))
        if k and (k not in meilleur or (f.get("auditeurs") or 0) > meilleur[k][1]):
            meilleur[k] = (aid, f.get("auditeurs") or 0)
    return {k: v[0] for k, v in meilleur.items()}


async def resoudre_silencieux(appel, noms_norm):
    """Recherche Spotify STRICTE (nom normalisé identique) de noms venant des goûts des utilisateurs.
    Silencieuse : aucun nom n'est écrit dans les logs ni dans meta.json (confidentialité)."""
    out = {}

    async def un(k):
        try:
            res = await appel("recherche (goûts)", lambda: appel.spotify.search(k, types="artist", limit=10), essais=2)
            exact = [a for a in res.artists if normaliser(a.profile.name) == k]
            if exact:
                out[k] = identifiant(exact[0].uri)
        except Exception:
            pass

    for i in range(0, len(noms_norm), 8):
        await asyncio.gather(*(un(k) for k in noms_norm[i:i + 8]))
    return out


async def principal(journal, meta, conf):
    memo = lire_json(IDS_CLASSEMENTS, {})
    memo.pop("_aide", None)
    perso_brut = lire_json(PERSO, {})
    perso = perso_brut.get("artistes", []) if isinstance(perso_brut, dict) else (perso_brut if isinstance(perso_brut, list) else [])
    charts_prec = lire_json(ETAT_IN / "charts.json", None) or lire_json(MAIN_DATA / "charts.json", {}) or {}
    fiches, origine = charger_fiches()
    meta["etat_precedent"] = origine
    meta["artistes_au_depart"] = len(fiches)
    etat_pays = charger_dossier("pays")
    wd_cache = charger_dossier("wikidata")
    cl_etat = charger_dossier("classements")  # classements d'époque (Wikipédia) : pages lues et rapprochements Spotify
    cl_etat.setdefault("pages", {})
    cl_etat.setdefault("spotify", {})
    deezer_cache = lire_json(ETAT_IN / "etat" / "deezer.json", {})
    radios = lire_json(ETAT_IN / "demain" / "radios.json", {}).get("radios", {})
    cache_sorties = lire_json(ETAT_IN / "etat" / "sorties.json", {})
    pays_top = list(conf["pays"])
    pays_tous = pays_top + list(conf.get("pays_sans_top50_spotify", {}).get("liste", []))
    pays54 = [p for p in pays_tous if p[3]]
    appliquer_wikidata(fiches, wd_cache)
    # rythme : une fois le plafond d'artistes atteint, un seul passage complet par jour ;
    # les autres passages du jour sont « légers » (classements, perso, Deezer) et courts
    rythme = lire_json(ETAT_IN / "etat" / "rythme.json", {})
    plein = len(fiches) >= int(conf.get("max_artistes", 40000))
    leger = plein and rythme.get("complet_le") == JOUR
    if leger:
        journal.budget = min(journal.budget, float(conf.get("budget_leger_minutes", 8)) * 60)
        meta["budget_s"] = journal.budget
    meta["mode"] = "léger" if leger else "complet"
    meta["base_pleine"] = plein
    R_rythme = {"complet_le": rythme.get("complet_le") if leger else JOUR, "plein": plein}
    R = {"classements": charts_prec.get("pays", {}), "viraux": charts_prec.get("viral", {}), "fiches": fiches,
         "perso_ids": [], "memo": memo, "etat_pays": etat_pays, "wd": wd_cache, "deezer": deezer_cache,
         "radios": radios, "pays_tous": pays_tous, "pays54": pays54, "dz": None, "rythme": R_rythme,
         "sorties": cache_sorties, "graines": [], "cl": cl_etat}

    try:
        from importlib.metadata import version
        from spotapi import Catalogue
        meta["spotapi"] = version("spotapi")
    except Exception as e:
        journal.erreur(f"Import de SpotAPI impossible : {type(e).__name__}: {e}")
        return R

    http_wd = HttpPoli("wikidata", journal, par_seconde=float(conf.get("wikidata_par_seconde", 0.5)), concurrence=1, timeout=70)
    http_dz = HttpPoli("deezer", journal, par_seconde=float(conf.get("deezer_par_seconde", 7)), concurrence=3, timeout=20)
    dz = Deezer(http_dz, deezer_cache, journal)
    R["dz"] = dz
    fin_spotify = {"ok": False}

    # titres déjà publiés sans id Deezer : dans la file dès le début
    for c in (charts_prec.get("pays") or {}).values():
        for t in c.get("titres") or []:
            dz.ajouter(0, identifiant(t.get("uri")), t.get("titre"), [a.get("nom") for a in t.get("artistes") or []])
    for f in (ETAT_IN / "hier").glob("*/*.json"):
        for t in lire_json(f, {}).get("titres") or []:
            dz.ajouter(3, t.get("id"), t.get("titre"), [a[1] for a in t.get("artistes") or []])
    for f in (ETAT_IN / "ailleurs").glob("[a-z][a-z].json"):
        for t in (lire_json(f, {}).get("titres") or [])[:400]:
            dz.ajouter(4, t.get("id"), t.get("titre"), [a[1] for a in t.get("artistes") or []])

    def deezer_continue():
        if journal.reste(0.96) <= 0:
            return False
        return not (fin_spotify["ok"] and not dz.file)

    tache_dz = asyncio.create_task(dz.travailler(deezer_continue))
    tache_wd = asyncio.create_task(wikidata.tache_wikidata(http_wd, [] if leger else pays54, wd_cache, journal, lambda: journal.reste(0.6) > 0))
    conf_cl = conf.get("classements_epoque") or {}
    tache_cl = None
    if conf_cl.get("actif", True) and not leger:  # Wikipédia, en parallèle (pages d'années passées lues une seule fois)
        http_wp = HttpPoli("wikipedia", journal, par_seconde=float(conf_cl.get("wikipedia_par_seconde", 1)), concurrence=1, timeout=60)
        lecteur = classements_epoque.LecteurWikipedia(http_wp, cl_etat["pages"], journal)
        tache_cl = asyncio.create_task(lecteur.lire(classements_epoque.pages_candidates(conf_cl, [p[0] for p in pays54]),
                                                    lambda: journal.reste(0.5) > 0, int(conf_cl.get("pages_par_passage", 400))))

    try:
        async with Catalogue(language="fr-FR") as spotify:
            appel = Appels(spotify, journal, int(conf.get("concurrence", 4)), float(conf.get("pause_s", 0.2)))
            base = Base(appel, journal, fiches, int(conf.get("jours_sorties", 60)))

            # 1) classements
            R["classements"] = await phase_classements(appel, conf, pays_tous, memo, R["classements"], journal, "top 50")
            for c in R["classements"].values():
                for t in c["titres"]:
                    dz.ajouter(0, identifiant(t["uri"]), t["titre"], [a["nom"] for a in t["artistes"]])
            if conf.get("viral", True):
                R["viraux"] = await phase_classements(appel, conf, pays_top, memo, R["viraux"], journal, "viral 50")

            # 1 bis) artistes IA connus (liste ia_connus) : résolus par nom exact, lus ; sonde des marqueurs
            t0 = time.time()
            R["ia_connus"] = await resoudre_ia_connus(appel, conf, journal)
            await base.lire_lot([a for a in R["ia_connus"] if base.a_lire(a, 7)], 0.9)
            if conf.get("ia_sonde", True) and not leger:
                try:
                    R["ia_sonde"] = await ia.sonder(appel, http_dz, conf.get("ia_sonde_noms") or [], journal)
                except Exception as e:
                    journal.erreur(f"Sonde IA : {type(e).__name__}: {e}")
            journal.phase("ia_s", t0)

            # 2) artistes perso (chaque jour), leurs radios, leurs proches
            t0 = time.time()
            perso_ids = await resoudre_perso(appel, perso, journal)
            R["perso_ids"] = perso_ids
            # goûts de référence (« graines ») = fondateur + goûts anonymes de tous les utilisateurs (Firestore).
            # CONFIDENTIEL : les graines ne servent qu'en interne (quoi relire, explorer, quelles sorties traiter
            # d'abord) ; rien de ce qui en dépend n'est publié nommément (voir FORMAT.md § 10 bis).
            utilisateurs, cpt_gouts = [], {}
            gp = conf.get("gouts_partages") or {}
            if gp.get("actif"):
                if gp.get("source") == "firestore":
                    res_, cpt_gouts = await asyncio.to_thread(firestore_gouts.lire_resumes, int(gp.get("max_age_jours", 60)))
                    utilisateurs = res_ or []
                elif gp.get("source"):
                    try:
                        utilisateurs = gouts.utilisateurs_valides(gouts.lire_source(gp.get("source"), RACINE))
                    except Exception as e:
                        journal.erreur(f"Goûts partagés : {type(e).__name__}")
            noms_ids = resoudre_par_base(fiches)
            poids_noms = {}
            for u in utilisateurs:
                for a in u["artistes"]:
                    k = a.get("nom_norm") or normaliser(a.get("nom") or "")
                    if k and not a.get("id") and k not in noms_ids:
                        poids_noms[k] = poids_noms.get(k, 0) + 1
            a_chercher = sorted(poids_noms, key=lambda k: -poids_noms[k])[:int(gp.get("max_noms_a_resoudre", 200))]
            trouves = await resoudre_silencieux(appel, a_chercher)
            noms_ids.update(trouves)
            graines, _detail = gouts.fusionner(perso_ids, utilisateurs, conf, noms_ids)
            R["graines"] = graines
            meta["gouts"] = {"actif": bool(gp.get("actif")), "source": gp.get("source") if gp.get("actif") else None,
                             **{k: v for k, v in cpt_gouts.items()}, "utilisateurs_pris_en_compte": len(utilisateurs) + 1,
                             "graines": len(graines), "graines_hors_fondateur": sum(1 for a in graines if a not in perso_ids),
                             "noms_resolus_par_recherche": len(trouves), "noms_non_resolus": len(poids_noms) - len(trouves)}
            await base.lire_lot([a for a in graines if base.a_lire(a, 1)], 0.9, detail=True)
            for aid in perso_ids:  # radios publiées : seulement la liste publique du fondateur
                if age_jours((radios.get(aid) or {}).get("maj")) < 1:
                    continue
                try:
                    res = await appel(f"radio {aid}", lambda a=aid: spotify.get_radio("spotify:artist:" + a))
                    if res:
                        titres = await lire_titres(appel, res.uri, 50)
                        radios[aid] = {"nom": (fiches.get(aid) or {}).get("nom"), "playlist": res.uri, "maj": JOUR,
                                       "titres": convertir_titres(titres)}
                        journal.compte("radios_lues")
                except Exception as e:
                    journal.erreur(f"Radio {aid} : {type(e).__name__}: {e}")
            for r in radios.values():
                for t in r.get("titres") or []:
                    dz.ajouter(1, t["id"], t["titre"], [a[1] for a in t["artistes"]])
            niveau1 = [pid for a in graines for pid, _n in (fiches.get(a) or {}).get("proches") or []]
            await base.lire_lot([a for a in niveau1 if base.a_lire(a, 1)], 0.9)
            for a in graines + niveau1:
                for t in (fiches.get(a) or {}).get("top") or []:
                    dz.ajouter(1 if a in graines else 2, t["id"], t["titre"], [fiches[a]["nom"]])
            journal.phase("perso_s", t0)

            # 2 bis) pistes des sorties récentes (graines d'abord, puis les plus récentes) + extraits Deezer
            t0 = time.time()
            liste_s = liste_sorties(fiches, set(graines), set(perso_ids), int(conf.get("jours_sorties", 60)), frozenset())
            await sorties_mod.phase_sorties(appel, http_dz, dz, liste_s, R["sorties"], journal, 0.3)
            journal.phase("sorties_s", t0)

            if not leger:  # passage léger : classements, perso et Deezer seulement
                # 3) artistes des classements : principaux (3 jours), invités (7 jours)
                t0 = time.time()
                principaux, invites = [], []
                for c in R["classements"].values():
                    for t in c["titres"]:
                        for i, a in enumerate(t["artistes"]):
                            (principaux if i == 0 else invites).append(identifiant(a.get("uri")))
                a_lire = [a for a in principaux if base.a_lire(a, 3)] + [a for a in invites if base.a_lire(a, 7)]
                a_lire = sorted(dict.fromkeys(a_lire), key=lambda a: (fiches.get(a) or {}).get("maj") or "")
                journal.compte("classements_artistes_reportes", await base.lire_lot(a_lire, 0.35))
                journal.phase("artistes_classements_s", t0)

                # 4) Hier : artistes Wikidata des 54 pays, case par case (rang 0 de chaque case, puis rang 1…)
                t0 = time.time()
                files = []
                for p in pays54:
                    wart = (wd_cache.get(p[0]) or {}).get("artistes") or {}
                    par_dec = {d: [] for d in DECENNIES}
                    for sp, info in wart.items():
                        deb = info.get("debut")
                        if not deb:
                            continue
                        for d in DECENNIES:
                            if d - 10 <= deb < d + 10 and (info.get("fin") is None or info["fin"] >= d):
                                par_dec[d].append((info.get("liens") or 0, sp))
                    for d in DECENNIES:
                        files.append([sp for _l, sp in sorted(par_dec[d], reverse=True)[:int(conf.get("hier_artistes_par_case", 40))]])
                ordre = []
                for rang in range(max((len(f) for f in files), default=0)):
                    for f in files:
                        if rang < len(f):
                            ordre.append(f[rang])
                a_lire = [a for a in dict.fromkeys(ordre) if base.a_lire(a, 60)]
                journal.compte("hier_artistes_a_lire", len(a_lire))
                journal.compte("hier_artistes_reportes", await base.lire_lot(a_lire, 0.55))
                appliquer_wikidata(fiches, wd_cache)
                journal.phase("hier_artistes_s", t0)

                # 4 bis) Hier : rapprochement Spotify des titres des classements d'époque (Wikipédia)
                t0 = time.time()
                if tache_cl is not None:
                    try:
                        cl_cases = {p[0]: classements_epoque.titres_par_case(cl_etat["pages"].get("pages") or {}, p[0]) for p in pays54}
                        await classements_epoque.phase_rapprochement(
                            appel, cl_cases, cl_etat["spotify"], journal, lambda: journal.reste(0.62) > 0,
                            int(conf_cl.get("recherches_par_passage", 1200)), int(conf_cl.get("titres_par_case_max", 150)))
                    except Exception as e:
                        journal.erreur(f"Classements d'époque (Spotify) : {type(e).__name__}: {e}")
                journal.phase("hier_classements_s", t0)

                # 5) Ailleurs (playlists par pays, hebdomadaire) et playlists rétro de Hier (mensuel)
                t0 = time.time()
                locaux = locaux_par_pays(fiches)
                pays_ordre = sorted((p for p in pays_tous if p[0] != "global"), key=lambda p: (etat_pays.get(p[0]) or {}).get("maj") or "")
                a_explorer = [p for p in pays_ordre if age_jours((etat_pays.get(p[0]) or {}).get("maj")) >= 7
                              or (etat_pays.get(p[0]) or {}).get("v") != VERSION_AILLEURS]
                for i in range(0, len(a_explorer), 3):
                    if journal.reste(0.7) <= 0:
                        break
                    await asyncio.gather(*(playlists_pays(appel, p, etat_pays, locaux.get(p[0], []), journal, conf) for p in a_explorer[i:i + 3]))
                    await asyncio.sleep(0)
                retro = []
                for p in pays54:
                    for d in DECENNIES:
                        lu = ((etat_pays.get(p[0]) or {}).get("retro") or {}).get(str(d), {}).get("lu_le")
                        if age_jours(lu) >= 30:
                            retro.append((lu or "", p, d))
                retro.sort(key=lambda x: x[0])
                for i in range(0, len(retro), 4):
                    if journal.reste(0.78) <= 0:
                        break
                    await asyncio.gather(*(playlists_retro(appel, p, d, etat_pays, journal) for _l, p, d in retro[i:i + 4]))
                journal.phase("ailleurs_retro_s", t0)

                # 6) Demain : exploration en largeur depuis les artistes perso, puis rafraîchissement tournant
                t0 = time.time()
                for _tour in range(8):
                    if journal.reste(0.88) <= 0:
                        break
                    dist = distances(fiches, graines, int(conf.get("distance_max", 6)))
                    plein = len(fiches) >= int(conf.get("max_artistes", 40000))
                    frontiere = sorted((d, a) for a, d in dist.items() if base.a_lire(a, 30) and (a in fiches or not plein))
                    if not frontiere:
                        break
                    await base.lire_lot([a for _d, a in frontiere[:1500]], 0.88)
                if journal.reste(0.9) > 0:
                    vieilles = sorted((f.get("maj") or "", a) for a, f in fiches.items() if age_jours(f.get("maj")) >= 14)
                    journal.compte("rotation_reportes", await base.lire_lot([a for _m, a in vieilles[:3000]], 0.9))
                journal.phase("exploration_s", t0)
    except Exception as e:
        journal.erreur(f"Session Spotify : {type(e).__name__}: {e}")

    # 7) construction de Hier / Ailleurs (leurs titres vont à Deezer), puis fin de Deezer
    t0 = time.time()
    try:
        await asyncio.wait_for(asyncio.shield(tache_wd), timeout=max(1, journal.reste(0.62)))
    except Exception:
        pass
    if not tache_wd.done():
        tache_wd.cancel()
    if tache_cl is not None and not tache_cl.done():
        tache_cl.cancel()
    appliquer_wikidata(fiches, wd_cache)
    R["ia"] = ia.classer(fiches, conf, R.get("ia_connus") or {}, {})
    exclus = frozenset(R["ia"])
    try:
        cl_cases = {p[0]: classements_epoque.titres_par_case(cl_etat["pages"].get("pages") or {}, p[0]) for p in pays54}
    except Exception as e:
        journal.erreur(f"Classements d'époque : {type(e).__name__}: {e}")
        cl_cases = {}
    R["hier"] = construire_hier(pays54, wd_cache, fiches, etat_pays, conf, exclus, cl_cases, cl_etat["spotify"], R["classements"])
    R["ailleurs"] = construire_ailleurs(pays_tous, R["classements"], R["viraux"], etat_pays, fiches, conf, exclus)
    for cases in R["hier"].values():
        for titres in cases.values():
            for t in titres:
                dz.ajouter(3, t["id"], t["titre"], [a[1] for a in t["artistes"]])
    for a in R["ailleurs"].values():
        for t in a["titres"][:400]:
            dz.ajouter(4, t["id"], t["titre"], [x[1] for x in t["artistes"]])
    for aid, f in fiches.items():
        for t in (f.get("top") or [])[:3]:
            dz.ajouter(6, t["id"], t["titre"], [f["nom"]])
    journal.compteurs["deezer_file_avant_fin"] = len(dz.file)
    fin_spotify["ok"] = True
    try:
        await asyncio.wait_for(tache_dz, timeout=max(1, journal.reste(0.97)))
    except Exception:
        pass
    journal.compteurs["deezer_file_restante"] = len(dz.file)
    journal.phase("construction_deezer_s", t0)
    return R


# ---------------------------------------------------------------------------
# Écriture
# ---------------------------------------------------------------------------

def avec_deezer(t, dz):
    if dz:
        i = dz.id_de(t.get("id") or identifiant(t.get("uri")))
        if i:
            t["deezer"] = i
    return t


def liste_sorties(fiches, priorite, publics, jours, exclus):
    """Sorties récentes de toute la base, sans doublon : celles des graines (`priorite`, interne) d'abord, puis par
    date ; 4 000 au plus. Le champ publié « perso » ne marque que la liste publique du fondateur (`publics`)."""
    sorties, vus, uniques = [], set(), []
    for aid, f in fiches.items():
        if aid in exclus:
            continue
        for s in f.get("sorties_recentes") or []:
            if recente(s.get("date"), jours):
                sorties.append({**{k: v for k, v in s.items() if k != "pistes"}, "artiste": [aid, f["nom"]], "perso": aid in publics,
                                "_p": aid in priorite})
    sorties.sort(key=lambda s: (s["_p"], s["date"] or "", s["uri"]), reverse=True)
    for s in sorties:
        s.pop("_p", None)
    for s in sorties:
        if s["uri"] not in vus:
            vus.add(s["uri"])
            uniques.append(s)
    return uniques[:4000]


def ecrire_tout(R, journal, meta, conf):
    dz = R.get("dz")
    fiches, perso_ids = R["fiches"], R["perso_ids"]
    tailles = {}
    gen = meta["genere_le"]
    ia_liste = R.get("ia") or {}
    exclus = frozenset(ia_liste)
    graines = R.get("graines") or perso_ids  # interne seulement (priorité des sorties)
    dist = distances(fiches, perso_ids, int(conf.get("distance_max", 6)), exclus)  # distance publiée : liste publique
    dans_classements = {}
    for iso, c in R["classements"].items():
        for t in c.get("titres") or []:
            for a in t.get("artistes") or []:
                dans_classements.setdefault(identifiant(a.get("uri")), set()).add(iso)

    # classements (les titres IA restent, marqués « ia »: 1, car ce sont les vrais classements)
    for c in list(R["classements"].values()) + list(R["viraux"].values()):
        for t in c.get("titres") or []:
            avec_deezer(t, dz)
            if any(identifiant(a.get("uri")) in exclus for a in t.get("artistes") or []):
                t["ia"] = 1
            else:
                t.pop("ia", None)
    # noms des titres passés par le top mondial ces derniers jours : la rubrique « Ils quittent le top » doit
    # pouvoir nommer un titre sorti du classement, même sur un appareil qui ne l'avait pas vu (au plus 300, les plus récents)
    noms = {}
    def _note(t):
        u = t.get("uri") or ""
        if u.startswith("spotify:track:") and t.get("titre"):
            ar = (t.get("artistes") or [{}])[0]
            noms[u.split(":")[-1]] = [t["titre"], ar.get("nom", "") if isinstance(ar, dict) else "", u]
    for i, v in (charts_prec.get("noms") or {}).items():
        if isinstance(v, list) and len(v) >= 3:
            noms[i] = v
    for t in ((charts_prec.get("pays") or {}).get("global") or {}).get("titres") or []:
        _note(t)
    for t in ((R["classements"] or {}).get("global") or {}).get("titres") or []:
        _note(t)
    noms = dict(list(noms.items())[-300:])
    tailles["charts.json"] = ecrire_json(SORTIE / "charts.json", {"genere_le": gen, "pays": R["classements"], "viral": R["viraux"], "noms": noms})

    # rang dans son pays (auditeurs/mois), pour chaque pays d'origine connu (Wikidata) : { iso: [rang, nombre d'artistes classés] }
    par_pays = {}
    for aid, f in fiches.items():
        if aid in exclus or not f.get("auditeurs"):
            continue
        for iso in f.get("pays") or []:
            par_pays.setdefault(iso, []).append((f["auditeurs"], aid))
    for f in fiches.values():
        f.pop("rang_pays", None)
    for iso, L in par_pays.items():
        L.sort(reverse=True)
        for i, (_, aid) in enumerate(L):
            fiches[aid].setdefault("rang_pays", {})[iso] = [i + 1, len(L)]
    meta["rang_pays"] = {"pays": len(par_pays), "artistes": sum(len(L) for L in par_pays.values())}

    # listes de classement (fiche artiste : toucher son rang) : monde = rang Spotify, pays = auditeurs/mois ; 100 premiers par pays
    def _ligne(aid, rang):
        f = fiches[aid]
        return [aid, f.get("nom", ""), f.get("image") or "", f.get("auditeurs"), rang]
    monde = sorted(((f["rang_mondial"], aid) for aid, f in fiches.items() if aid not in exclus and f.get("rang_mondial")))
    tailles["artistes/classements/monde.json"] = ecrire_json(SORTIE / "artistes" / "classements" / "monde.json",
        {"genere_le": gen, "total": len(monde), "artistes": [_ligne(aid, r) for r, aid in monde[:500]]})
    for iso, L in par_pays.items():
        if len(L) < 3 or not re.fullmatch(r"[a-z]{2}", str(iso)):
            continue
        tailles[f"artistes/classements/{iso}.json"] = ecrire_json(SORTIE / "artistes" / "classements" / f"{iso}.json",
            {"genere_le": gen, "iso": iso, "total": len(L), "artistes": [_ligne(aid, i + 1) for i, (_, aid) in enumerate(L[:100])]})

    # fiches d'artistes, par seau (id → seau)
    par_seau, noms = {}, {}
    for aid, f in fiches.items():
        f["distance"] = dist.get(aid)
        f["classements"] = sorted(dans_classements.get(aid, []))
        if aid in exclus:
            f["ia"] = ia_liste[aid][1]
        else:
            f.pop("ia", None)
        for t in f.get("top") or []:
            avec_deezer(t, dz)
        s = seau(aid)
        par_seau.setdefault(s, {})[aid] = f
        noms.setdefault(normaliser(f.get("nom")), []).append([aid, f.get("auditeurs"), s])
    for n in noms:
        noms[n].sort(key=lambda x: -(x[1] or 0))
    for s, contenu in sorted(par_seau.items()):
        tailles[f"artistes/{s}.json"] = ecrire_json(SORTIE / "artistes" / f"{s}.json", {"genere_le": gen, "seau": s, "artistes": contenu})
    tailles["artistes/index.json"] = ecrire_json(SORTIE / "artistes" / "index.json",
                                                 {"genere_le": gen, "noms": dict(sorted(noms.items())), "perso": perso_ids})

    # sorties récentes (graines d'abord pour le plafond, puis tri par date), avec leurs pistes
    uniques = sorted(liste_sorties(fiches, set(graines), set(perso_ids), int(conf.get("jours_sorties", 60)), exclus),
                     key=lambda s: (s["date"] or "", s["uri"]), reverse=True)
    avec_pistes = 0
    for s_ in uniques:
        e = R["sorties"].get(identifiant(s_["uri"]))
        if e and e.get("pistes"):
            s_["pistes"] = sorties_mod.pistes_publiees(e, dz)
            if e.get("deezer_album"):
                s_["deezer_album"] = e["deezer_album"]
            avec_pistes += 1
    par_uri = {s_["uri"]: s_ for s_ in uniques}
    for aid, f in fiches.items():  # mêmes pistes dans les fiches (dernière sortie, sorties récentes)
        for s_ in ([f.get("derniere_sortie")] if f.get("derniere_sortie") else []) + (f.get("sorties_recentes") or []):
            if s_.get("uri") in par_uri and par_uri[s_["uri"]].get("pistes"):
                s_["pistes"] = par_uri[s_["uri"]]["pistes"]
    n_pistes = sum(len(s_.get("pistes") or []) for s_ in uniques)
    n_dz = sum(1 for s_ in uniques for p in s_.get("pistes") or [] if p.get("deezer"))
    meta["sorties"] = {"sorties": len(uniques), "avec_pistes": avec_pistes, "pistes": n_pistes, "pistes_avec_deezer": n_dz,
                       "taux_extraits": round(n_dz / n_pistes, 3) if n_pistes else None}
    tailles["releases.json"] = ecrire_json(SORTIE / "releases.json", {"genere_le": gen, "sorties": uniques})

    # Hier
    index_hier, pleines, pauvres = {}, 0, []
    noms_pays = {p[0]: p for p in R["pays_tous"]}
    for iso, cases in (R.get("hier") or {}).items():
        index_hier[iso] = {"nom": noms_pays[iso][1], "wikidata": noms_pays[iso][3], "cases": {}}
        for d, titres in cases.items():
            for t in titres:
                avec_deezer(t, dz)
            ecrire_json(SORTIE / "hier" / iso / f"{d}.json", {"genere_le": gen, "pays": iso, "decennie": d, "titres": titres})
            index_hier[iso]["cases"][str(d)] = len(titres)
            if len(titres) >= 30:
                pleines += 1
            else:
                pauvres.append(f"{iso}-{d}:{len(titres)}")
    cl = R.get("cl") or {}
    tailles["etat/classements/pages.json"] = ecrire_json(SORTIE / "etat" / "classements" / "pages.json", cl.get("pages") or {})
    tailles["etat/classements/spotify.json"] = ecrire_json(SORTIE / "etat" / "classements" / "spotify.json", cl.get("spotify") or {})
    pages_cl = (cl.get("pages") or {}).get("pages") or {}
    n_cl = {}
    for cases in (R.get("hier") or {}).values():
        for titres in cases.values():
            for t in titres:
                if t.get("source") == "classement":
                    n_cl[t.get("origine")] = n_cl.get(t.get("origine"), 0) + 1
    meta_cl = {"pages_lues": len(pages_cl), "pays": sorted({v.get("pays") for v in pages_cl.values() if v.get("entrees")}),
               "rapprochements": sum(1 for v in (cl.get("spotify") or {}).values() if v.get("t")),
               "sans_correspondance": sum(1 for v in (cl.get("spotify") or {}).values() if not v.get("t")),
               "titres_classement_publies": sum(n_cl.values()), "par_origine": n_cl}
    tailles["hier/index.json"] = ecrire_json(SORTIE / "hier" / "index.json", {"genere_le": gen, "decennies": DECENNIES, "pays": index_hier})
    meta["hier"] = {"cases": sum(len(v["cases"]) for v in index_hier.values()), "cases_30_titres_ou_plus": pleines,
                    "cases_non_vides": sum(1 for v in index_hier.values() for n in v["cases"].values() if n),
                    "titres": sum(n for v in index_hier.values() for n in v["cases"].values()), "cases_pauvres": pauvres,
                    "classements": meta_cl}

    # Ailleurs
    index_ailleurs = {}
    for iso, a in (R.get("ailleurs") or {}).items():
        for t in a["titres"]:
            avec_deezer(t, dz)
        ecrire_json(SORTIE / "ailleurs" / f"{iso}.json", {"genere_le": gen, "pays": iso, **a})
        index_ailleurs[iso] = {"nom": a["nom"], "wikidata": a["wikidata"], "titres": len(a["titres"]),
                               "origines": a.get("origines"), "maj_playlists": a.get("maj_playlists")}
    tailles["ailleurs/index.json"] = ecrire_json(SORTIE / "ailleurs" / "index.json", {"genere_le": gen, "pays": index_ailleurs})
    nb = sorted(v["titres"] for v in index_ailleurs.values())
    meta["ailleurs"] = {"pays": len(nb), "titres": sum(nb),
                        "titres_origine_pays": sum((v.get("origines") or {}).get("pays", 0) for v in index_ailleurs.values()), "min": nb[0] if nb else 0, "mediane": nb[len(nb) // 2] if nb else 0,
                        "pays_moins_de_200": sorted(k for k, v in index_ailleurs.items() if v["titres"] < 200)}

    # Demain
    reseau = sorted(([aid, f.get("nom"), f.get("auditeurs"), f.get("abonnes"), dist.get(aid), seau(aid)]
                     for aid, f in fiches.items() if dist.get(aid) is not None and aid not in exclus), key=lambda x: (x[4], -(x[2] or 0)))
    non_lus = sum(1 for a in dist if a not in fiches)
    tailles["demain/reseau.json"] = ecrire_json(SORTIE / "demain" / "reseau.json",
                                                {"genere_le": gen, "perso": perso_ids, "artistes": reseau, "non_lus": non_lus})
    if perso_ids:  # radios : seulement la liste publique du fondateur
        R["radios"] = {a: r for a, r in R["radios"].items() if a in perso_ids}
    for r in R["radios"].values():
        r["titres"] = [t for t in r.get("titres") or [] if not any(a[0] in exclus for a in t.get("artistes") or [])]
        for t in r.get("titres") or []:
            avec_deezer(t, dz)
    tailles["demain/radios.json"] = ecrire_json(SORTIE / "demain" / "radios.json", {"genere_le": gen, "radios": R["radios"]})
    par_dist = {}
    for x in reseau:
        par_dist[str(x[4])] = par_dist.get(str(x[4]), 0) + 1
    meta["demain"] = {"artistes_relies": len(reseau), "par_distance": par_dist, "non_lus_dans_le_graphe": non_lus,
                      "radios": len(R["radios"]),
                      "relies_moins_de_30k_abonnes": sum(1 for x in reseau if (x[3] or 0) < 30000)}

    # état du robot
    for iso, e in R["etat_pays"].items():
        ecrire_json(SORTIE / "etat" / "pays" / f"{iso}.json", e)
    for iso, e in R["wd"].items():
        ecrire_json(SORTIE / "etat" / "wikidata" / f"{iso}.json", e)
    tailles["etat/deezer.json"] = ecrire_json(SORTIE / "etat" / "deezer.json", R["deezer"])
    ecrire_json(SORTIE / "etat" / "rythme.json", R.get("rythme") or {})
    gardees = {identifiant(s_["uri"]) for s_ in uniques}
    ecrire_json(SORTIE / "etat" / "sorties.json", {k: v for k, v in R["sorties"].items() if k in gardees or age_jours(v.get("lu_le")) < 90})
    ecrire_compacts({a: f for a, f in fiches.items() if a not in exclus}, dist, dz, gen, tailles, meta)
    tailles["ia/liste.json"] = ecrire_json(SORTIE / "ia" / "liste.json", {
        "genere_le": gen, "artistes": sorted(([a, v[0], v[1]] for a, v in ia_liste.items()), key=lambda x: x[1].lower())})
    if R.get("ia_sonde"):
        ecrire_json(SORTIE / "ia" / "sonde.json", {"genere_le": gen, "artistes": R["ia_sonde"]}, lisible=True)
    elif (ETAT_IN / "ia" / "sonde.json").exists():
        shutil.copy(ETAT_IN / "ia" / "sonde.json", SORTIE / "ia" / "sonde.json")
    meta["ia"] = "ia/liste.json"
    raisons = {}
    for _n, r_ in ia_liste.values():
        cle = "declare" if r_.startswith("a:") else "signaux"
        raisons[cle] = raisons.get(cle, 0) + 1
    personas = {}
    for f in fiches.values():
        if f.get("ai_persona"):
            personas[str(f["ai_persona"])] = personas.get(str(f["ai_persona"]), 0) + 1
    meta["ia_artistes"] = {"total": len(ia_liste), **raisons, "valeurs_aiPersona": personas,
                           "exemples": [[a, v[0], v[1]] for a, v in list(ia_liste.items())[:15]]}
    meta["deezer"] = {"titres_testes": len(R["deezer"]), "titres_avec_id": sum(1 for v in R["deezer"].values() if v and v[0])}
    meta["wikidata"] = {"pays_en_cache": len(R["wd"]),
                        "artistes": sum(len(e.get("artistes") or {}) for e in R["wd"].values()),
                        "chansons": sum(len(e.get("chansons") or []) for e in R["wd"].values())}
    fichiers = list(SORTIE.rglob("*.json"))
    meta["taille_totale_octets"] = sum(f.stat().st_size for f in fichiers)
    meta["nombre_de_fichiers"] = len(fichiers)
    meta["plus_gros_fichiers_mo"] = sorted(((round(f.stat().st_size / 1e6, 2), str(f.relative_to(SORTIE))) for f in fichiers), reverse=True)[:8]
    meta["tailles_octets"] = tailles


TRANCHES = [("a", 0, 5000), ("b", 5000, 30000), ("c", 30000, 150000), ("d", 150000, 1000000), ("e", 1000000, None)]
PREFIXE_IMAGE = "https://i.scdn.co/image/"


def ecrire_compacts(fiches, dist, dz, gen, tailles, meta):
    """Fichiers compacts (compact/) : l'essentiel de chaque artiste, sans ouvrir les seaux.
    Chaque artiste reçoit un numéro k (ordre : distance aux goûts, puis auditeurs) ; ids.json
    donne k → [id, tranche] ; les proches sont des numéros k. Tranches par nombre d'abonnés."""
    import gzip
    import json as _json

    ordre = sorted(fiches, key=lambda a: (dist.get(a, 99), -(fiches[a].get("auditeurs") or 0)))
    k_de = {a: k for k, a in enumerate(ordre)}

    def tranche(f):
        ab = f.get("abonnes") or 0
        for nom, mini, maxi in TRANCHES:
            if ab >= mini and (maxi is None or ab < maxi):
                return nom
        return "a"

    ids, par_tranche, titres_par_tranche = [], {t[0]: [] for t in TRANCHES}, {t[0]: [] for t in TRANCHES}
    for k, aid in enumerate(ordre):
        f = fiches[aid]
        tr = tranche(f)
        ids.append([aid, tr])
        image = f.get("image") or ""
        titres = []
        for t in (f.get("top") or [])[:3]:
            d = dz.id_de(t["id"]) if dz else t.get("deezer")
            titres.append([(t["titre"] or "")[:80], t["id"], t.get("ecoutes")] + ([d] if d else []))
        par_tranche[tr].append([
            k, f.get("nom"), normaliser(f.get("nom")), f.get("auditeurs"), f.get("tendance"), f.get("abonnes"),
            dist.get(aid), image[len(PREFIXE_IMAGE):] if image.startswith(PREFIXE_IMAGE) else image,
            [k_de[p] for p, _n in (f.get("proches") or [])[:10] if p in k_de],
        ])
        titres_par_tranche[tr].append([k, titres])
    infos = {}
    tailles["compact/ids.json"] = ecrire_json(SORTIE / "compact" / "ids.json", {"genere_le": gen, "ids": ids})
    for nom, mini, maxi in TRANCHES:
        chemin_f = SORTIE / "compact" / f"{nom}.json"
        tailles[f"compact/{nom}.json"] = ecrire_json(chemin_f, {"genere_le": gen, "tranche": nom, "abonnes_min": mini,
                                                               "abonnes_max": maxi, "artistes": par_tranche[nom]})
        chemin_t = SORTIE / "compact" / f"{nom}-titres.json"
        tailles[f"compact/{nom}-titres.json"] = ecrire_json(chemin_t, {"genere_le": gen, "tranche": nom, "titres": titres_par_tranche[nom]})
        infos[nom] = {"abonnes_min": mini, "abonnes_max": maxi, "artistes": len(par_tranche[nom]),
                      "octets_gzip": len(gzip.compress(chemin_f.read_bytes(), 6)),
                      "titres_octets_gzip": len(gzip.compress(chemin_t.read_bytes(), 6))}
    f_ids = SORTIE / "compact" / "ids.json"
    ids_gz = len(gzip.compress(f_ids.read_bytes(), 6))
    ecrire_json(SORTIE / "compact" / "index.json", {"genere_le": gen, "prefixe_image": PREFIXE_IMAGE, "ids_octets_gzip": ids_gz,
                                                    "tranches": infos,
                                                    "colonnes": ["k", "nom", "nom_norm", "auditeurs", "tendance", "abonnes",
                                                                 "distance", "image", "proches"],
                                                    "colonnes_titres": ["titre", "id", "ecoutes", "deezer"]})
    meta["compacts"] = {**infos, "ids_octets_gzip": ids_gz,
                        "artistes_gzip_mo": round((ids_gz + sum(v["octets_gzip"] for v in infos.values())) / 1e6, 2),
                        "titres_gzip_mo": round(sum(v["titres_octets_gzip"] for v in infos.values()) / 1e6, 2)}


def ecrire_robot_v1(R, meta):
    """Ancien fichier data/spotify/robot.json (Labo › Profil › Robot), sur la branche main."""
    fiches = R["fiches"]
    cls = []
    for iso in ["global", "fr", "us", "be", "gb"]:
        c = R["classements"].get(iso)
        if c:
            cls.append({"cle": iso, "nom": c["nom"], "playlist": c.get("playlist"), "uri": c["uri"],
                        "titres": [{k: t.get(k) for k in ("rang", "titre", "uri", "artistes", "ecoutes", "pochette")} for t in c["titres"]]})
    ids = list(R["perso_ids"])
    for c in cls:
        for t in c["titres"][:10]:
            for a in t["artistes"][:1]:
                ids.append(identifiant(a.get("uri")))
    arts = []
    for aid in dict.fromkeys(ids):
        f = fiches.get(aid)
        if f:
            arts.append({"nom": f["nom"], "uri": "spotify:artist:" + aid, "auditeurs": f.get("auditeurs"), "abonnes": f.get("abonnes"),
                         "rang_mondial": f.get("rang_mondial"),
                         "villes": [{"ville": v[0], "pays": v[1], "auditeurs": v[2]} for v in f.get("villes") or []],
                         "top": [{"titre": t["titre"], "uri": "spotify:track:" + t["id"], "ecoutes": t.get("ecoutes")} for t in f.get("top") or []]})
        if len(arts) >= 40:
            break
    arts.sort(key=lambda a: -(a.get("auditeurs") or 0))
    return ecrire_json(MAIN_DATA / "robot.json", {
        "genere_le": meta["genere_le"], "spotapi": meta.get("spotapi"), "ok": meta["ok"], "erreurs": meta["erreurs"][:30],
        "classements": cls, "artistes": arts, "duree_s": meta.get("duree_s"),
        "remarque": "Format v1 conservé pour le Labo ; la base complète est sur la branche « donnees » (voir robot/FORMAT.md).",
    }, lisible=True)


def main():
    conf = lire_json(CONFIG, {})
    budget = float(os.environ.get("BUDGET_MINUTES") or conf.get("budget_minutes", 45)) * 60
    journal = Journal(budget)
    meta = {"genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"), "date": JOUR, "version": VERSION,
            "spotapi": None, "ok": False, "budget_s": budget, "erreurs": journal.erreurs}
    if SORTIE.exists() and SORTIE.resolve() != ETAT_IN.resolve():
        shutil.rmtree(SORTIE)
    SORTIE.mkdir(parents=True, exist_ok=True)
    R = None
    try:
        R = asyncio.run(principal(journal, meta, conf))
    except Exception as e:
        import traceback
        traceback.print_exc()
        journal.erreur(f"Robot : {type(e).__name__}: {e}")
    if R is None or not R.get("fiches"):
        meta["duree_s"] = round(journal.ecoule(), 1)
        ecrire_json(MAIN_DATA / "meta.json", meta, lisible=True)
        (SORTIE / "ECHEC").write_text("échec : rien n'est publié sur la branche donnees\n")
        print("Robot : échec avant toute donnée ; la branche donnees n'est pas modifiée.")
        sys.exit(0)
    t0 = time.time()
    try:
        frais = [k for k, c in R["classements"].items() if c.get("maj") == JOUR]
        meta["ok"] = bool(frais)
        ecrire_tout(R, journal, meta, conf)
        memo = {"_aide": "Identifiants des playlists « Top 50 » / « Viral 50 » officielles, trouvés et mis à jour par le robot. "
                         "« absent_le » : rien trouvé ce jour-là (nouvel essai 7 jours plus tard).", **dict(sorted(R["memo"].items()))}
        ecrire_json(IDS_CLASSEMENTS, memo, lisible=True)
        meta["compteurs"] = {**journal.compteurs, "classements": len(R["classements"]), "classements_du_jour": len(frais),
                             "viraux": len(R["viraux"]), "artistes": len(R["fiches"]),
                             "artistes_du_jour": sum(1 for f in R["fiches"].values() if f.get("maj") == JOUR),
                             "artistes_perso": len(R["perso_ids"]), "erreurs": journal.nb_erreurs}
        meta["classements_absents"] = sorted(k for k, v in R["memo"].items() if isinstance(v, dict) and v.get("absent_le"))
    except Exception as e:
        import traceback
        traceback.print_exc()
        journal.erreur(f"Écriture : {type(e).__name__}: {e}")
        (SORTIE / "ECHEC").write_text(f"échec d'écriture : {e}\n")
    journal.durees["ecriture_s"] = round(time.time() - t0, 1)
    meta["durees"] = journal.durees
    meta["duree_s"] = round(journal.ecoule(), 1)
    try:
        ecrire_json(SORTIE / "meta.json", meta, lisible=True)
        ecrire_json(MAIN_DATA / "meta.json", meta, lisible=True)
        ecrire_robot_v1(R, meta)
    except Exception as e:
        print("Écriture de meta/robot.json impossible :", e)
    print(f"Robot v{VERSION} : {meta.get('compteurs')}")
    print(f"Durées : {journal.durees}")
    print(f"Hier : {meta.get('hier', {}).get('cases_30_titres_ou_plus')} cases ≥ 30 titres ; Ailleurs : {meta.get('ailleurs')} ; "
          f"Demain : {meta.get('demain')} ; Deezer : {meta.get('deezer')} ; Wikidata : {meta.get('wikidata')}")
    sys.exit(0)


if __name__ == "__main__":
    main()
