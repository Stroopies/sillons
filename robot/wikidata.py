"""Wikidata : artistes d'un pays (avec leur identifiant Spotify) et années de leurs chansons.

Requêtes inspirées de l'onglet Archives de l'ancienne appli (index.html). Politique de
Wikidata respectée : User-Agent explicite, une requête à la fois, pause entre deux requêtes,
réessais espacés, résultats gardés 30 jours dans l'état du robot.
"""

from __future__ import annotations

import time
import urllib.parse

from outils import JOUR, age_jours, cle_titre, nombre

URL = "https://query.wikidata.org/sparql?format=json&query="


def _pays(q):
    return f"{{ ?artist wdt:P27 wd:{q} }} UNION {{ ?artist wdt:P495 wd:{q} }} UNION {{ ?artist wdt:P740/wdt:P17 wd:{q} }}"


def requete_artistes(q, limite):
    return f"""SELECT ?artist ?sp ?links ?s ?inc ?nais ?e ?dz WHERE {{
  {{ SELECT DISTINCT ?artist ?sp ?links WHERE {{
    {_pays(q)}
    ?artist wdt:P1902 ?sp; wikibase:sitelinks ?links.
  }} ORDER BY DESC(?links) LIMIT {limite} }}
  OPTIONAL {{ ?artist wdt:P2031 ?s }}
  OPTIONAL {{ ?artist wdt:P571 ?inc }}
  OPTIONAL {{ ?artist wdt:P569 ?nais }}
  OPTIONAL {{ ?artist wdt:P2032 ?e }}
  OPTIONAL {{ ?artist wdt:P2722 ?dz }}
}}"""


def requete_chansons(q, limite):
    return f"""SELECT ?sp ?titre ?annee ?spt WHERE {{
  {{ SELECT ?song ?sp (MIN(YEAR(?d)) AS ?annee) WHERE {{
    {{ ?artist wdt:P27 wd:{q} }} UNION {{ ?artist wdt:P495 wd:{q} }}
    ?artist wdt:P1902 ?sp.
    ?song wdt:P175 ?artist; wdt:P577 ?d.
  }} GROUP BY ?song ?sp LIMIT {limite} }}
  OPTIONAL {{ ?song wdt:P2207 ?spt }}
  OPTIONAL {{ ?song rdfs:label ?titre_fr FILTER(LANG(?titre_fr) = "fr") }}
  OPTIONAL {{ ?song rdfs:label ?titre_en FILTER(LANG(?titre_en) = "en") }}
  OPTIONAL {{ ?song rdfs:label ?titre_mul FILTER(LANG(?titre_mul) = "mul") }}
  BIND(COALESCE(?titre_fr, ?titre_en, ?titre_mul) AS ?titre)
}}"""


def _val(ligne, cle):
    v = ligne.get(cle)
    return v.get("value") if isinstance(v, dict) else None


def _annee(texte):
    if not texte:
        return None
    try:
        a = int(str(texte).lstrip("+")[:4]) if not str(texte).startswith("-") else None
    except ValueError:
        return None
    return a if a and 1000 < a < 2100 else None


async def interroger(http, requete):
    rep = await http.get_json(URL + urllib.parse.quote(requete), {"Accept": "application/sparql-results+json"})
    return rep.get("results", {}).get("bindings", [])


async def artistes_du_pays(http, q, limite=2500):
    """→ {id spotify: {q, liens, debut, fin, deezer}} ; debut = début d'activité (P2031),
    sinon création du groupe (P571), sinon naissance + 20 ans."""
    lignes = await interroger(http, requete_artistes(q, limite))
    out = {}
    for l in lignes:
        sp = _val(l, "sp")
        if not sp:
            continue
        a = out.setdefault(sp, {"q": (_val(l, "artist") or "").rsplit("/", 1)[-1], "liens": nombre(_val(l, "links")) or 0,
                                "s": None, "inc": None, "nais": None, "fin": None, "deezer": None})
        for cle, champ_ in (("s", "s"), ("inc", "inc"), ("nais", "nais"), ("fin", "e")):
            y = _annee(_val(l, champ_))
            if y and (a[cle] is None or y < a[cle]):
                a[cle] = y
        dz = nombre(_val(l, "dz"))
        if dz:
            a["deezer"] = dz
    for a in out.values():
        a["debut"] = a["s"] or a["inc"] or (a["nais"] + 20 if a["nais"] else None)
        for k in ("s", "inc", "nais"):
            a.pop(k)
    return out


async def chansons_du_pays(http, q, limite=6000):
    """→ liste [id artiste spotify, clé de titre, année, id titre spotify ou None]."""
    lignes = await interroger(http, requete_chansons(q, limite))
    out = []
    for l in lignes:
        sp, titre, an = _val(l, "sp"), _val(l, "titre"), _annee(_val(l, "annee"))
        if sp and an and (titre or _val(l, "spt")):
            out.append([sp, cle_titre(titre) if titre else "", an, _val(l, "spt")])
    return out


async def tache_wikidata(http, pays, cache, journal, limite_temps):
    """Remplit `cache` (iso → {maj, artistes, chansons}) pour les pays absents ou vieux de 30 jours.
    Tourne en parallèle du reste ; s'arrête quand `limite_temps()` devient faux."""
    t0 = time.time()
    a_faire = sorted((p for p in pays if p[3]), key=lambda p: age_jours((cache.get(p[0]) or {}).get("maj")), reverse=True)
    for p in a_faire:
        iso, q = p[0], p[3]
        if age_jours((cache.get(iso) or {}).get("maj")) < 30:
            continue
        if not limite_temps():
            break
        entree = dict(cache.get(iso) or {})
        try:
            entree["artistes"] = await artistes_du_pays(http, q)
            journal.compte("wikidata_pays_artistes")
        except Exception as e:
            journal.erreur(f"Wikidata artistes {iso} : {type(e).__name__}: {e}")
            continue
        try:
            entree["chansons"] = await chansons_du_pays(http, q)
        except Exception as e:
            journal.erreur(f"Wikidata chansons {iso} : {type(e).__name__}: {e}")
            entree.setdefault("chansons", [])
        entree["maj"] = JOUR
        cache[iso] = entree
    journal.durees["wikidata_s"] = round(time.time() - t0, 1)
