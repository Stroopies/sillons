"""Goûts de référence du robot : fusion de la liste du fondateur et des goûts (anonymes) de
tous les utilisateurs. Le résultat — les « graines » — remplace la seule liste perso pour :
la distance aux goûts (Demain, Pépites), les radios, les proches relus chaque jour, la
priorité des sorties.

Fichier d'entrée attendu (agrégé et anonyme ; source à brancher dans robot/config.json,
« gouts_partages ») :

    {
      "version": 1,
      "genere_le": "2026-12-15T10:00:00Z",
      "utilisateurs": [
        {"u": "<identifiant anonyme stable, ex. hachage>",
         "artistes": [
           {"id": "<id Spotify>", "nom": "Jul", "poids": 4.5},   // id OU nom ; poids > 0 (ex. note moyenne, nb de titres aimés…)
           {"nom": "Laylow", "poids": 1}
         ]}
      ]
    }

Règles de fusion :
- chaque utilisateur garde au plus `max_artistes_par_utilisateur` artistes (ses poids les plus forts) ;
- ses poids sont normalisés pour totaliser 1, et un artiste ne peut pas dépasser `part_max_artiste`
  de ce total : aucun utilisateur, ni aucun artiste d'un utilisateur, ne domine ;
- la liste du fondateur (robot/artistes-perso.json) compte comme un utilisateur, de poids
  `poids_fondateur` (1 = comme les autres) ;
- score d'un artiste = somme des parts ; à score égal, le plus grand nombre d'utilisateurs l'emporte ;
- graines = les `max_graines` meilleurs scores ; un artiste aimé par un seul utilisateur n'entre que si
  `min_utilisateurs` vaut 1.
Tant que `gouts_partages.actif` vaut false, seule la liste du fondateur est utilisée.
"""

from __future__ import annotations

import json
import urllib.request
from pathlib import Path

from outils import USER_AGENT, identifiant, normaliser


def lire_source(source, racine):
    """source : chemin relatif au dépôt, ou URL https. → dict ou None."""
    if not source:
        return None
    if str(source).startswith("https://"):
        req = urllib.request.Request(source, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode("utf-8"))
    return json.loads((Path(racine) / source).read_text(encoding="utf-8"))


def utilisateurs_valides(donnees):
    out = []
    for u in (donnees or {}).get("utilisateurs") or []:
        arts = []
        for a in (u or {}).get("artistes") or []:
            if not isinstance(a, dict):
                continue
            aid = identifiant(a["id"]) if a.get("id") else None
            try:
                poids = float(a.get("poids", 1))
            except (TypeError, ValueError):
                continue
            if poids > 0 and (aid or a.get("nom")):
                arts.append({"id": aid, "nom": a.get("nom"), "poids": poids})
        if arts:
            out.append({"u": str(u.get("u") or len(out)), "artistes": arts})
    return out


def fusionner(perso_ids, utilisateurs, conf, noms_vers_ids):
    """→ (graines ordonnées, détail {id: {score, utilisateurs}}).
    noms_vers_ids : {nom normalisé: id} déjà résolus (les noms non résolus sont ignorés ce passage-ci)."""
    c = conf.get("gouts_partages") or {}
    max_par_u = int(c.get("max_artistes_par_utilisateur", 50))
    part_max = float(c.get("part_max_artiste", 0.2))
    poids_f = float(c.get("poids_fondateur", 1.0))
    min_u = int(c.get("min_utilisateurs", 1))
    max_g = int(c.get("max_graines", 60))
    tous = [{"u": "fondateur", "facteur": poids_f, "artistes": [{"id": a, "poids": 1.0} for a in perso_ids]}]
    tous += [{**u, "facteur": 1.0} for u in utilisateurs]
    score, nb_u = {}, {}
    for u in tous:
        arts = {}
        for a in u["artistes"]:
            aid = a.get("id") or noms_vers_ids.get(a.get("nom_norm") or normaliser(a.get("nom") or ""))
            if aid:
                arts[aid] = max(arts.get(aid, 0), a["poids"])
        meilleurs = sorted(arts.items(), key=lambda x: -x[1])[:max_par_u]
        total = sum(p for _a, p in meilleurs) or 1
        for aid, p in meilleurs:
            part = min(p / total, part_max) * u["facteur"]
            score[aid] = score.get(aid, 0) + part
            nb_u[aid] = nb_u.get(aid, 0) + 1
    ordre = sorted((a for a in score if nb_u[a] >= min_u or a in perso_ids), key=lambda a: (-score[a], -nb_u[a]))
    graines = ordre[:max_g]
    return graines, {a: {"score": round(score[a], 4), "utilisateurs": nb_u[a]} for a in graines}
