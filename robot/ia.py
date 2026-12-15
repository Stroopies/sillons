"""Détection prudente des artistes « IA » (musique générée par intelligence artificielle).

Règle (voir FORMAT.md § IA) : un artiste est classé IA seulement
- s'il est déclaré : liste `ia_connus` de robot/config.json, ou biographie qui le dit
  explicitement (« AI-generated », « intelligence artificielle »…), ou marqueur IA trouvé
  dans les métadonnées (Deezer / Spotify) ;
- ou s'il réunit au moins 3 signaux faibles (b à e) ;
et jamais s'il est dans `ia_faux_positifs`. Chaque classement garde sa raison.

Contient aussi la « sonde » : un relevé, sur quelques artistes connus, de tout champ des
réponses Spotify et Deezer qui ressemblerait à un marqueur IA (publié dans ia/sonde.json).
"""

from __future__ import annotations

import re
import urllib.parse

from outils import AUJOURDHUI, identifiant, normaliser

# déclaration explicite dans une biographie
BIO_FORTE = re.compile(
    r"\b(ai[- ]generated|ai[- ]created|ai[- ]powered|generated (with|by|using) (ai|artificial intelligence)|"
    r"created (with|by|using) (ai|artificial intelligence)|made (with|by|using) (ai|artificial intelligence)|"
    r"artificial intelligence|intelligence artificielle|g[ée]n[ée]r[ée]e? par (l[' ])?(ia|intelligence artificielle)|"
    r"cr[ée]{2}e? (avec|par) (l[' ])?(ia|intelligence artificielle)|ai artist|ai band|ai singer|ai music project|"
    r"virtual artist|artiste virtuel|synthetic (voice|artist|band|music project))\b", re.I)
# (« suno » / « udio » ne sont PAS retenus : « suno » veut dire « écoute » en hindi / ourdou, faux positifs)
# simple mention d'« AI » (signal faible seulement)
BIO_FAIBLE = re.compile(r"(?<![\w.])(AI|A\.I\.)(?![\w.])")

CLE_SUSPECTE = re.compile(r"(^ai[A-Z_]|^ai$|[a-z]Ai[A-Z]|_ai_|generat|synthetic|artificial|disclos)", re.I)
VALEUR_SUSPECTE = re.compile(r"\bAI\b|artificial intelligence|intelligence artificielle|ai[- ]generated|g[ée]n[ée]r[ée] par", re.I)


# valeurs du champ Spotify onPlatformReputationTrait.verification.aiPersona considérées comme une déclaration
PERSONA_DECLARE = {"LIKELY", "CONFIRMED", "DECLARED", "VERIFIED", "YES", "TRUE", "AI"}


def analyser_bio(texte):
    """→ "forte", "faible" ou None."""
    if not texte:
        return None
    t = re.sub(r"<[^>]+>", " ", str(texte))
    if BIO_FORTE.search(t):
        return "forte"
    if BIO_FAIBLE.search(t):
        return "faible"
    return None


def scanner(obj, chemin="", trouves=None, limite=40):
    """Relève les clés / valeurs qui ressemblent à un marqueur IA dans une réponse brute."""
    trouves = [] if trouves is None else trouves
    if len(trouves) >= limite:
        return trouves
    if isinstance(obj, dict):
        for k, v in obj.items():
            p = f"{chemin}.{k}" if chemin else str(k)
            if CLE_SUSPECTE.search(str(k)):
                trouves.append([p, str(v)[:120]])
            scanner(v, p, trouves, limite)
    elif isinstance(obj, list):
        for i, v in enumerate(obj[:30]):
            scanner(v, f"{chemin}[{i}]", trouves, limite)
    elif isinstance(obj, str) and VALEUR_SUSPECTE.search(obj):
        trouves.append([chemin, obj[:160]])
    return trouves


# ---------------------------------------------------------------------------
# Classement
# ---------------------------------------------------------------------------

def signaux_faibles(f, images_partagees):
    """Signaux b à e (approchés avec ce que la base connaît) → liste de raisons courtes."""
    s = []
    sorties = f.get("sorties_recentes") or []
    singles = [x for x in sorties if (x.get("type") or "") == "single"]
    # b. catalogue massif (sur 60 jours, d'après l'aperçu ou la discographie détaillée)
    if len(sorties) >= 15 and len(singles) >= 0.8 * len(sorties):
        s.append(f"b:{len(sorties)} sorties en 60 j dont {len(singles)} singles")
    # c. pas d'historique : ni Wikidata, ni compte vérifié, titres phares tous de l'année passée ou plus récents
    annees = [t.get("annee") for t in f.get("top") or [] if t.get("annee")]
    recent = bool(annees) and min(annees) >= AUJOURDHUI.year - 1
    if not f.get("wikidata") and not f.get("verifie") and recent:
        s.append("c:sans historique (ni Wikidata, ni vérifié, titres récents)")
    # d. audience anormale
    aud, ab = f.get("auditeurs") or 0, f.get("abonnes") or 0
    if aud > 100000 and aud > 50 * max(ab, 1):
        s.append(f"d:{aud} auditeurs pour {ab} abonnés")
    # e. image absente ou partagée avec d'autres artistes
    img = f.get("image")
    if not img:
        s.append("e:pas d'image")
    elif img in images_partagees:
        s.append("e:image identique à d'autres artistes")
    if f.get("bio_ia") == "faible":
        s.append("bio:mentionne « AI »")
    return s


def classer(fiches, conf, connus_ids, marqueurs):
    """→ {id: [nom, raison]} des artistes classés IA.
    connus_ids : {id: nom donné dans ia_connus} ; marqueurs : {id: raison} (métadonnées)."""
    faux = conf.get("ia_faux_positifs") or []
    faux_ids = {identifiant(x) for x in faux if isinstance(x, str) and (x.startswith("spotify:") or len(x) == 22)}
    faux_noms = {normaliser(x) for x in faux if isinstance(x, str)}
    compte_images = {}
    for f in fiches.values():
        if f.get("image"):
            compte_images[f["image"]] = compte_images.get(f["image"], 0) + 1
    partagees = {i for i, n in compte_images.items() if n >= 2}
    ia = {}
    for aid, f in fiches.items():
        nom = f.get("nom") or ""
        if aid in faux_ids or normaliser(nom) in faux_noms:
            continue
        raison = None
        if aid in connus_ids:
            raison = "a:liste ia_connus"
        elif aid in marqueurs:
            raison = "a:" + marqueurs[aid]
        elif str(f.get("ai_persona") or "").upper() in PERSONA_DECLARE:
            raison = f"a:Spotify aiPersona={f['ai_persona']}"
        elif f.get("bio_ia") == "forte":
            raison = "a:biographie déclarant l'IA"
        else:
            s = signaux_faibles(f, partagees)
            # au moins 3 signaux différents ET un signal fort : image partagée entre artistes
            # (rafale de singles + sans historique + ratio auditeurs/abonnés = profil courant de producteurs humains)
            fort = any(x.startswith("e:image identique") for x in s)
            if len({x.split(":")[0] for x in s}) >= 3 and fort:
                raison = " ; ".join(s)
        if raison:
            ia[aid] = [nom, raison]
    return ia


# ---------------------------------------------------------------------------
# Sonde : y a-t-il un marqueur IA dans les réponses Spotify / Deezer ?
# ---------------------------------------------------------------------------

async def sonder(appel, http_dz, noms, journal):
    from spotapi.operations import Operations
    from spotapi.queries import Queries

    rapport = {}
    for nom in noms:
        r = {"spotify": {}, "deezer": {}}
        rapport[nom] = r
        try:
            res = await appel(f"sonde {nom}", lambda n=nom: appel.spotify.search(n, types="artist", limit=5))
            cand = [a for a in res.artists if normaliser(a.profile.name) == normaliser(nom)] or list(res.artists)
            if not cand:
                r["spotify"]["erreur"] = "introuvable"
            else:
                uri = cand[0].uri
                r["spotify"]["id"] = identifiant(uri)
                rep = await appel("sonde artiste", lambda: appel.spotify.queries.query(
                    Operations.QUERY_ARTIST_OVERVIEW.value,
                    {"uri": uri, "locale": "", "preReleaseV2": False, "includeMusicVideoPreviews": False}))
                d = Queries.resource_data(rep, Operations.QUERY_ARTIST_OVERVIEW, None, uri)
                bio = ((d.get("profile") or {}).get("biography") or {}).get("text") or ""
                r["spotify"]["bio_extrait"] = re.sub(r"<[^>]+>", " ", bio)[:300]
                r["spotify"]["bio_ia"] = analyser_bio(bio)
                r["spotify"]["verifie"] = ((d.get("onPlatformReputationTrait") or {}).get("verification") or {}).get("isVerified")
                r["spotify"]["artiste_marqueurs"] = scanner(d)
                tops = ((d.get("discography") or {}).get("topTracks") or {}).get("items") or []
                if tops:
                    turi = (tops[0].get("track") or {}).get("uri")
                    try:
                        cr = await appel("sonde crédits", lambda: appel.spotify.queries.query(
                            Operations.QUERY_TRACK_CREDITS_GROUPED_MODAL.value, {"trackUri": turi}))
                        r["spotify"]["credits_marqueurs"] = scanner(cr)
                        r["spotify"]["credits_roles"] = sorted({str(c.get("role")) for c in
                                                                (((cr.get("trackUnion") or {}).get("creditsTrait") or {}).get("contributors") or {}).get("items") or []})[:20]
                    except Exception as e:
                        r["spotify"]["credits_erreur"] = f"{type(e).__name__}: {e}"[:200]
                    alb = ((tops[0].get("track") or {}).get("albumOfTrack") or {}).get("uri")
                    if alb:
                        try:
                            a = await appel("sonde album", lambda: appel.spotify.get_resource(alb, Operations.GET_ALBUM))
                            r["spotify"]["album_marqueurs"] = scanner(a)
                        except Exception as e:
                            r["spotify"]["album_erreur"] = f"{type(e).__name__}: {e}"[:200]
        except Exception as e:
            r["spotify"]["erreur"] = f"{type(e).__name__}: {e}"[:200]
        try:
            res = await http_dz.get_json("https://api.deezer.com/search/artist?limit=5&q=" + urllib.parse.quote(nom))
            arts = [a for a in res.get("data") or [] if normaliser(a.get("name")) == normaliser(nom)] or (res.get("data") or [])
            if arts:
                dz = arts[0]["id"]
                r["deezer"]["id"] = dz
                art = await http_dz.get_json(f"https://api.deezer.com/artist/{dz}")
                r["deezer"]["artiste_cles"] = sorted(art.keys())
                r["deezer"]["artiste_marqueurs"] = scanner(art)
                albs = await http_dz.get_json(f"https://api.deezer.com/artist/{dz}/albums?limit=3")
                for al in (albs.get("data") or [])[:2]:
                    alb = await http_dz.get_json(f"https://api.deezer.com/album/{al['id']}")
                    r["deezer"].setdefault("album_cles", sorted(alb.keys()))
                    r["deezer"].setdefault("albums_marqueurs", []).append([al["id"], scanner(alb)])
                    pistes = (alb.get("tracks") or {}).get("data") or []
                    if pistes:
                        tr = await http_dz.get_json(f"https://api.deezer.com/track/{pistes[0]['id']}")
                        r["deezer"].setdefault("piste_cles", sorted(tr.keys()))
                        r["deezer"].setdefault("pistes_marqueurs", []).append([pistes[0]["id"], scanner(tr)])
            else:
                r["deezer"]["erreur"] = "introuvable"
        except Exception as e:
            r["deezer"]["erreur"] = f"{type(e).__name__}: {e}"[:200]
    journal.compte("ia_sondes", len(noms))
    return rapport
