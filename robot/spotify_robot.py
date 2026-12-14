"""Robot Spotify de Sillons (Labo).

Lancé une fois par jour par GitHub Actions. Il lit des données PUBLIQUES de Spotify
avec SpotAPI (sans compte ni clé développeur) et les écrit dans data/spotify/robot.json,
que l'ancienne appli (le « Labo ») affiche dans Profil › Robot.

SpotAPI passe par les adresses internes du lecteur web de Spotify : elles peuvent changer
à tout moment. Le robot ne plante donc jamais : chaque étape est protégée et les erreurs
sont notées dans le fichier, pour qu'on sache ce qui a marché.
"""

from __future__ import annotations

import asyncio
import json
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
CONFIG = RACINE / "robot" / "config.json"
SORTIE = RACINE / "data" / "spotify" / "robot.json"


def nombre(valeur):
    """Les nombres d'écoutes arrivent parfois en texte (« 1,234,567 ») : on les convertit."""
    if valeur is None:
        return None
    if isinstance(valeur, (int, float)):
        return int(valeur)
    chiffres = re.sub(r"[^0-9]", "", str(valeur))
    return int(chiffres) if chiffres else None


def norm(texte):
    """Minuscules et espaces normaux (Spotify met des espaces insécables dans « Top 50 : … »)."""
    return re.sub(r"\s+", " ", (texte or "").replace("\xa0", " ").replace("\u202f", " ")).strip().lower()


def noms_artistes(objet):
    artistes = getattr(objet, "artists", None)
    items = getattr(artistes, "items", None) or []
    noms = []
    for a in items:
        profil = getattr(a, "profile", None)
        nom = getattr(profil, "name", None)
        if nom:
            noms.append({"nom": nom, "uri": getattr(a, "uri", None)})
    return noms


def pochette(objet):
    album = getattr(objet, "album_of_track", None)
    cover = getattr(album, "cover_art", None)
    sources = getattr(cover, "sources", None) or []
    if not sources:
        return None
    # la plus petite image suffit pour une liste
    try:
        s = sorted(sources, key=lambda x: getattr(x, "width", None) or 9999)[0]
    except Exception:
        s = sources[0]
    return getattr(s, "url", None)


async def lire_classement(spotify, conf, erreurs):
    from spotapi.charts import chart

    uri = None
    nom_playlist = None
    try:
        if conf.get("playlist"):
            essai = conf["playlist"] if conf["playlist"].startswith("spotify:") else "spotify:playlist:" + conf["playlist"]
            try:
                await spotify.get_playlist(essai)
                uri = essai
            except Exception as e:
                erreurs.append(f"Classement {conf['nom']} : playlist {essai} illisible ({type(e).__name__}), on cherche par nom")
        if uri is None and conf.get("spotapi"):
            uri = chart(conf["spotapi"]).uri
        if uri is None and conf.get("recherche"):
            res = await spotify.search(conf["recherche"], types="playlist", limit=10)
            voulu = norm(conf["recherche"])
            for p in res.playlists:
                proprio = getattr(getattr(p, "owner_v2", None), "data", None)
                nom_proprio = (getattr(proprio, "name", "") or "").lower()
                if norm(p.name) == voulu and nom_proprio == "spotify":
                    uri = p.uri
                    break
            if uri is None:
                # noms localisés (« Top 50 : Belgique »…) : on accepte une playlist de Spotify
                # qui contient « top 50 » et le nom du pays
                pays = [m.lower() for m in conf.get("mots", [conf["nom"]])]
                for p in res.playlists:
                    proprio = getattr(getattr(p, "owner_v2", None), "data", None)
                    n = norm(p.name)
                    if (getattr(proprio, "name", "") or "").lower() == "spotify" and "top 50" in n and any(m in n for m in pays):
                        uri = p.uri
                        break
        if uri is None:
            erreurs.append(f"Classement {conf['nom']} : playlist introuvable")
            return None

        try:
            details = await spotify.get_playlist(uri)
            nom_playlist = getattr(details, "name", None)
        except Exception as e:  # le nom n'est pas indispensable
            erreurs.append(f"Classement {conf['nom']} : métadonnées ({type(e).__name__}: {e})")

        titres = []
        async for page in spotify.get_playlist_tracks(uri, limit=100):
            for t in page:
                titres.append(
                    {
                        "rang": len(titres) + 1,
                        "titre": t.name,
                        "uri": t.uri,
                        "artistes": noms_artistes(t),
                        "ecoutes": nombre(getattr(t, "playcount", None)),
                        "pochette": pochette(t),
                    }
                )
            if len(titres) >= 100:
                break
        return {"cle": conf["cle"], "nom": conf["nom"], "playlist": nom_playlist, "uri": uri, "titres": titres}
    except Exception as e:
        erreurs.append(f"Classement {conf['nom']} : {type(e).__name__}: {e}")
        return None


async def trouver_artiste(spotify, nom, erreurs):
    try:
        res = await spotify.search(nom, types="artist", limit=5)
        for a in res.artists:
            if a.profile.name.lower() == nom.lower():
                return a.uri
        return res.artists[0].uri if res.artists else None
    except Exception as e:
        erreurs.append(f"Recherche de l'artiste {nom} : {type(e).__name__}: {e}")
        return None


async def lire_artiste(spotify, uri, erreurs):
    try:
        a = await spotify.get_artist(uri)
        stats = a.stats
        top = []
        disco = a.discography
        if disco and disco.top_tracks:
            for item in disco.top_tracks.items[:10]:
                t = item.track
                top.append({"titre": t.name, "uri": t.uri, "ecoutes": nombre(t.playcount)})
        villes = []
        if stats and stats.top_cities:
            for v in stats.top_cities.items[:5]:
                villes.append({"ville": v.city, "pays": v.country, "auditeurs": v.number_of_listeners})
        return {
            "nom": a.profile.name,
            "uri": a.uri,
            "auditeurs": stats.monthly_listeners if stats else None,
            "abonnes": stats.followers if stats else None,
            "rang_mondial": stats.world_rank if stats else None,
            "villes": villes,
            "top": top,
        }
    except Exception as e:
        # certains profils (biographie au format inattendu…) ne passent pas le modèle typé :
        # on relit alors la réponse brute et on n'en garde que les chiffres utiles
        try:
            return await lire_artiste_brut(spotify, uri)
        except Exception as e2:
            erreurs.append(f"Artiste {uri} : {type(e).__name__}: {e} / brut : {type(e2).__name__}: {e2}")
            return None


def champ(obj, *noms):
    for n in noms:
        if isinstance(obj, dict) and obj.get(n) is not None:
            return obj[n]
    return None


async def lire_artiste_brut(spotify, uri):
    from spotapi.operations import Operations
    from spotapi.queries import Queries

    variables = {"uri": uri, "locale": "", "preReleaseV2": False, "includeMusicVideoPreviews": False}
    rep = await spotify.queries.query(Operations.QUERY_ARTIST_OVERVIEW.value, variables)
    d = Queries.resource_data(rep, Operations.QUERY_ARTIST_OVERVIEW, None, uri)
    d = dict(d) if not isinstance(d, dict) else d
    stats = champ(d, "stats") or {}
    profil = champ(d, "profile") or {}
    disco = champ(d, "discography") or {}
    tt = champ(disco, "topTracks", "top_tracks") or {}
    top = []
    for item in (champ(tt, "items") or [])[:10]:
        t = champ(item, "track") or {}
        top.append({"titre": champ(t, "name"), "uri": champ(t, "uri"), "ecoutes": nombre(champ(t, "playcount"))})
    nom = champ(profil, "name")
    if not nom:
        raise ValueError("réponse sans nom d'artiste")
    return {
        "nom": nom,
        "uri": uri,
        "auditeurs": nombre(champ(stats, "monthlyListeners", "monthly_listeners")),
        "abonnes": nombre(champ(stats, "followers")),
        "rang_mondial": nombre(champ(stats, "worldRank", "world_rank")) or None,
        "villes": [],
        "top": top,
    }


async def principal():
    debut = time.time()
    erreurs: list[str] = []
    sortie = {
        "genere_le": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "spotapi": None,
        "ok": False,
        "erreurs": erreurs,
        "classements": [],
        "artistes": [],
    }
    try:
        import spotapi
        from spotapi import Catalogue

        from importlib.metadata import version

        sortie["spotapi"] = version("spotapi")
    except Exception as e:
        erreurs.append(f"Import de SpotAPI impossible : {type(e).__name__}: {e}")
        return sortie

    conf = json.loads(CONFIG.read_text(encoding="utf-8"))

    try:
        async with Catalogue(language="fr-FR") as spotify:
            for c in conf.get("classements", []):
                r = await lire_classement(spotify, c, erreurs)
                if r:
                    sortie["classements"].append(r)
                await asyncio.sleep(0.5)

            # artistes : ceux de la config, puis les premiers des classements
            uris: dict[str, None] = {}
            for nom in conf.get("artistes", []):
                u = await trouver_artiste(spotify, nom, erreurs)
                if u:
                    uris[u] = None
            n = int(conf.get("artistes_des_classements", 10))
            for c in sortie["classements"]:
                for t in c["titres"][:n]:
                    for a in t["artistes"][:1]:
                        if a.get("uri"):
                            uris[a["uri"]] = None
            for u in list(uris)[: int(conf.get("max_artistes", 40))]:
                r = await lire_artiste(spotify, u, erreurs)
                if r:
                    sortie["artistes"].append(r)
                await asyncio.sleep(0.3)
    except Exception as e:
        erreurs.append(f"Session Spotify : {type(e).__name__}: {e}")

    sortie["artistes"].sort(key=lambda a: -(a.get("auditeurs") or 0))
    sortie["ok"] = bool(sortie["classements"] or sortie["artistes"])
    sortie["duree_s"] = round(time.time() - debut, 1)
    return sortie


def main():
    sortie = asyncio.run(principal())
    SORTIE.parent.mkdir(parents=True, exist_ok=True)
    SORTIE.write_text(json.dumps(sortie, ensure_ascii=False, indent=1), encoding="utf-8")
    print(
        f"Robot : {len(sortie['classements'])} classements, {len(sortie['artistes'])} artistes, "
        f"{len(sortie['erreurs'])} erreurs"
    )
    for e in sortie["erreurs"]:
        print(" -", e)
    # on ne fait jamais échouer le job : le fichier garde la trace des erreurs
    sys.exit(0)


if __name__ == "__main__":
    main()
