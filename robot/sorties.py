"""Pistes des sorties récentes (single → son titre, album / EP → tous les titres dans l'ordre),
avec l'id Deezer de chaque piste pour l'extrait.

Spotify : `get_album_tracks` donne les pistes dans l'ordre (disque, numéro), avec durée et artistes.
Deezer : SpotAPI ne fournit pas l'ISRC ; on cherche donc l'album correspondant sur Deezer
(`artist:"A" album:"T"`, titre et artiste identiques après normalisation, nombre de pistes le plus
proche) et on apparie piste par piste par titre normalisé ; à défaut, chaque piste restante passe
par la recherche stricte artiste + titre (deezer.py).
Cache : etat/sorties.json (une sortie n'est relue que si elle n'a pas encore toutes ses pistes
Deezer, au plus une fois tous les 3 jours).
"""

from __future__ import annotations

import asyncio
import urllib.parse

from outils import JOUR, age_jours, cle_titre, identifiant, nombre, normaliser


async def lire_pistes(appel, album_uri):
    async def lecture():
        pistes = []
        async for page in appel.spotify.get_album_tracks(album_uri, limit=50):
            for t in page:
                arts = []
                for a in getattr(getattr(t, "artists", None), "items", None) or []:
                    nom = getattr(getattr(a, "profile", None), "name", None)
                    if nom:
                        arts.append([identifiant(getattr(a, "uri", None)), nom])
                pistes.append({
                    "n": getattr(t, "track_number", None) or len(pistes) + 1,
                    "disque": getattr(t, "disc_number", None) or 1,
                    "titre": t.name,
                    "uri": t.uri,
                    "duree_ms": nombre(getattr(getattr(t, "duration", None), "total_milliseconds", None)),
                    "artistes": arts,
                    "ecoutes": nombre(getattr(t, "playcount", None)),
                })
            if len(pistes) >= 200:
                break
        pistes.sort(key=lambda p: (p["disque"], p["n"]))
        return pistes

    return await appel(f"album {album_uri}", lecture)


async def album_deezer(http_dz, nom, artiste, nb_pistes):
    """→ (id album Deezer, liste des pistes Deezer) ou (None, [])."""
    voulu, art = cle_titre(nom), normaliser(artiste)
    for q in (f'artist:"{artiste}" album:"{nom}"', f"{artiste} {nom}"):
        rep = await http_dz.get_json("https://api.deezer.com/search/album?limit=10&q=" + urllib.parse.quote(q))
        cands = []
        for al in (rep or {}).get("data") or []:
            n_art = normaliser((al.get("artist") or {}).get("name"))
            if cle_titre(al.get("title")) == voulu and n_art and (n_art == art or n_art in art or art in n_art):
                cands.append(al)
        if cands:
            cands.sort(key=lambda al: abs((al.get("nb_tracks") or 0) - nb_pistes))
            al = cands[0]
            pistes = await http_dz.get_json(f"https://api.deezer.com/album/{al['id']}/tracks?limit=200")
            return al["id"], (pistes or {}).get("data") or []
    return None, []


def apparier(pistes, pistes_dz):
    """Associe chaque piste Spotify à une piste Deezer : titre normalisé identique (dans l'ordre),
    sinon même position si les deux albums ont le même nombre de pistes et que ≥ 60 % des titres concordent."""
    libres = list(pistes_dz)
    trouve = {}
    for i, p in enumerate(pistes):
        k = cle_titre(p["titre"])
        for d in libres:
            if k and k in (cle_titre(d.get("title")), cle_titre(d.get("title_short"))):
                trouve[i] = d["id"]
                libres.remove(d)
                break
    if len(pistes) == len(pistes_dz) and pistes and len(trouve) >= 0.6 * len(pistes):
        for i, p in enumerate(pistes):
            if i not in trouve and pistes_dz[i]["id"] not in trouve.values():
                trouve[i] = pistes_dz[i]["id"]
    return trouve


async def traiter_sortie(appel, http_dz, dz, s, cache, journal):
    aid = identifiant(s["uri"])
    e = cache.get(aid) or {}
    if not e.get("pistes"):
        try:
            e["pistes"] = [{k: v for k, v in p.items()} for p in await lire_pistes(appel, s["uri"])]
            e["lu_le"] = JOUR
            journal.compte("sorties_pistes_lues")
        except Exception as ex:
            journal.compte("sorties_erreurs")
            if journal.compteurs.get("sorties_erreurs", 0) <= 5:
                journal.erreur(f"Pistes de {s.get('nom')} ({aid}) : {type(ex).__name__}: {ex}")
            return
    pistes = e["pistes"]
    manquantes = [p for p in pistes if not p.get("deezer")]
    if manquantes and age_jours(e.get("dz_le")) >= 3:
        try:
            dz_id, pistes_dz = await album_deezer(http_dz, s.get("nom"), s["artiste"][1], len(pistes))
            e["deezer_album"] = dz_id or 0
            if dz_id:
                for i, d in apparier(pistes, pistes_dz).items():
                    pistes[i]["deezer"] = d
            e["dz_le"] = JOUR
            journal.compte("sorties_deezer_albums_trouves" if dz_id else "sorties_deezer_albums_absents")
        except Exception as ex:
            journal.compte("sorties_deezer_erreurs")
            if journal.compteurs.get("sorties_deezer_erreurs", 0) <= 5:
                journal.erreur(f"Deezer album {s.get('nom')} : {type(ex).__name__}: {ex}")
    # pistes encore sans extrait : recherche stricte titre + artiste (file Deezer, priorité haute)
    for p in pistes:
        if not p.get("deezer"):
            dz.ajouter(0, identifiant(p["uri"]), p["titre"], [a[1] for a in p.get("artistes") or []] or [s["artiste"][1]])
    cache[aid] = e


async def phase_sorties(appel, http_dz, dz, sorties, cache, journal, part, lot=6):
    """sorties : liste ordonnée par priorité de {nom, uri, artiste:[id, nom], …}."""
    a_faire = []
    for s in sorties:
        e = cache.get(identifiant(s["uri"])) or {}
        if not e.get("pistes") or (any(not p.get("deezer") for p in e["pistes"]) and age_jours(e.get("dz_le")) >= 3):
            a_faire.append(s)
    journal.compte("sorties_a_traiter", len(a_faire))
    for i in range(0, len(a_faire), lot):
        if journal.reste(part) <= 0:
            journal.compte("sorties_reportees", len(a_faire) - i)
            break
        await asyncio.gather(*(traiter_sortie(appel, http_dz, dz, s, cache, journal) for s in a_faire[i:i + lot]))


def pistes_publiees(e, dz):
    """Pistes au format publié (id Deezer complété par le cache de la recherche titre + artiste)."""
    out = []
    for p in (e or {}).get("pistes") or []:
        q = {"n": p["n"], "titre": p["titre"], "uri": p["uri"], "duree_ms": p.get("duree_ms"), "artistes": p.get("artistes") or []}
        if p.get("disque", 1) != 1:
            q["disque"] = p["disque"]
        d = p.get("deezer") or (dz.id_de(identifiant(p["uri"])) if dz else None)
        if d:
            q["deezer"] = d
        out.append(q)
    return out
