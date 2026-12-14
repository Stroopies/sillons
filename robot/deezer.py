"""Deezer : retrouver l'identifiant Deezer d'un titre Spotify (pour l'extrait de 30 s).

On cherche « artist:"A" track:"T" » puis « A T » sur api.deezer.com, et on n'accepte qu'une
correspondance stricte (comme spGood de l'ancienne appli) : titres identiques après
normalisation (sans « feat. », sans « - Remastered »…), et artiste identique ou inclus.
On stocke l'id du titre Deezer (l'URL de l'extrait expire, l'id non).
"""

from __future__ import annotations

import asyncio
import heapq
import itertools
import urllib.parse

from outils import JOUR, age_jours, cle_titre, normaliser

URL = "https://api.deezer.com/search?limit=10&q="


def correspond(item, titre, artistes):
    voulu = cle_titre(titre)
    if not voulu:
        return False
    titres = {cle_titre(item.get("title")), cle_titre(item.get("title_short"))}
    if voulu not in titres:
        return False
    nom = normaliser((item.get("artist") or {}).get("name"))
    if not nom:
        return False
    for a in artistes:
        n = normaliser(a)
        if n and (n == nom or n in nom or nom in n):
            return True
    return False


class Deezer:
    """File de titres à résoudre (par priorité) + cache {id spotify: [id deezer ou 0, date]}."""

    def __init__(self, http, cache, journal):
        self.http = http
        self.cache = cache
        self.journal = journal
        self.file = []
        self.vus = set()
        self.ordre = itertools.count()

    def connu(self, tid):
        e = self.cache.get(tid)
        if not e:
            return False
        if e[0]:
            return True
        return age_jours(e[1]) < 30  # pas trouvé : on réessaie après 30 jours

    def id_de(self, tid):
        e = self.cache.get(tid)
        return e[0] if e and e[0] else None

    def ajouter(self, prio, tid, titre, artistes):
        if not tid or not titre or not artistes or tid in self.vus or self.connu(tid):
            return
        self.vus.add(tid)
        heapq.heappush(self.file, (prio, next(self.ordre), tid, titre, artistes))

    async def resoudre(self, titre, artistes):
        a = artistes[0]
        propre = cle_titre(titre) or titre
        for q in (f'artist:"{a}" track:"{propre}"', f"{a} {propre}"):
            rep = await self.http.get_json(URL + urllib.parse.quote(q))
            if isinstance(rep, dict) and rep.get("error"):
                code = (rep["error"] or {}).get("code")
                if code == 4:  # quota dépassé : on patiente et on réessaie une fois
                    self.journal.compte("deezer_quota")
                    await asyncio.sleep(6)
                    rep = await self.http.get_json(URL + urllib.parse.quote(q))
                else:
                    raise RuntimeError(f"erreur Deezer {rep['error']}")
            for item in (rep or {}).get("data") or []:
                if correspond(item, titre, artistes):
                    return item.get("id")
        return None

    async def travailler(self, continuer, ouvriers=3):
        async def ouvrier():
            while continuer():
                if not self.file:
                    await asyncio.sleep(1)
                    continue
                _p, _o, tid, titre, artistes = heapq.heappop(self.file)
                try:
                    dz = await self.resoudre(titre, artistes)
                    self.cache[tid] = [dz or 0, JOUR]
                    self.journal.compte("deezer_trouves" if dz else "deezer_absents")
                except Exception as e:  # noqa: BLE001
                    self.journal.compte("deezer_erreurs")
                    if self.journal.compteurs.get("deezer_erreurs", 0) <= 5:
                        self.journal.erreur(f"Deezer « {titre} » : {type(e).__name__}: {e}")

        await asyncio.gather(*(ouvrier() for _ in range(ouvriers)))
