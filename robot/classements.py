"""Classements d'époque (Hier) : numéros un et classements annuels publiés sur Wikipédia.

Pour chaque pays de Hier, le robot lit sur Wikipédia (API MediaWiki, HTML rendu) les listes de
numéros un et les classements de fin d'année / top 10 de chaque année depuis 1950, en extrait
les couples (titre, artiste) avec leur importance à l'époque (semaines à la 1re place, rang de
fin d'année, pic), puis les rapproche STRICTEMENT d'un titre Spotify (même titre normalisé,
même artiste, jamais une version live / remix / reprise / karaoké quand l'original existe).

Tout est mis en cache dans l'état du robot (etat/classements/pages.json et spotify.json) :
une page d'une année passée n'est lue qu'une fois ; un rapprochement réussi est gardé 180 jours,
un échec est retenté après 60 jours. Voir FORMAT.md § 5.

Mode d'essai (sans passage complet) :
  ESSAI_PAYS=fr,gb ESSAI_DECENNIES=1980,1990 python robot/classements.py
  variables : ESSAI_SPOTIFY=0 (pas de rapprochement), ESSAI_MAX (titres rapprochés par case, défaut 25),
  ESSAI_ETAT (dossier du cache, défaut /tmp/essai_classements), ESSAI_HTML (dossier de pages
  enregistrées <wiki>|<titre>.html, lues à la place du réseau si présentes, écrites sinon).
"""

from __future__ import annotations

import asyncio
import json
import os
import re
import sys
import urllib.parse
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from outils import AUJOURDHUI, JOUR, age_jours, cle_titre, identifiant, nombre, normaliser, petite_image  # noqa: E402

VERSION_ANALYSE = 1          # à augmenter pour relire toutes les pages après un changement de l'analyseur
PREMIERE_ANNEE = 1950
DECENNIES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020]
ANNEE = re.compile(r"(?<!\d)(19[5-9]\d|20[0-4]\d)(?!\d)")


# ---------------------------------------------------------------------------
# Pages candidates
# ---------------------------------------------------------------------------

def type_page(modele):
    m = modele.lower()
    if "top-ten" in m or "top ten" in m:
        return "top10"
    if "year-end" in m or "top 25 singles for" in m or "top 30 singles" in m or "top 50 singles" in m or "annuel" in m:
        return "fin"
    return "n1"


def pages_candidates(conf_cl, pays_iso, annees=None):
    """[(cle "wiki|titre", iso, type, annee ou None, (min, max) des années)] pour les pays donnés."""
    derniere = AUJOURDHUI.year
    annees = annees or list(range(PREMIERE_ANNEE, derniere + 1))
    out = []
    for iso in pays_iso:
        for src in (conf_cl.get("sources") or {}).get(iso, []):
            wiki, modele = src[0], src[1]
            typ = src[2] if len(src) > 2 else type_page(modele)
            if "{a}" in modele:
                for a in annees:
                    out.append((f"{wiki}|{modele.replace('{a}', str(a))}", iso, typ, a, (a, a)))
            elif "{d}" in modele:
                for d in sorted({a // 10 * 10 for a in annees}):
                    out.append((f"{wiki}|{modele.replace('{d}', str(d))}", iso, typ, None, (d, d + 9)))
            else:
                out.append((f"{wiki}|{modele}", iso, typ, None, (min(annees), max(annees))))
    return out


# ---------------------------------------------------------------------------
# Analyse du HTML rendu (tables « wikitable »)
# ---------------------------------------------------------------------------

_VIDES = {"br", "img", "hr", "meta", "link", "input", "wbr", "col", "source"}


class _Tables(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tables, self.prof, self.cache = [], 0, 0
        self.table = self.ligne = self.cellule = None
        self.titre_sec, self.tampon_titre, self.legende = "", None, None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if self.cache:
            if tag not in _VIDES:
                self.cache += 1
            return
        classe, style = a.get("class") or "", (a.get("style") or "").replace(" ", "").lower()
        if tag in ("sup", "style", "script") or "display:none" in style or \
                any(c in classe.split() for c in ("sortkey", "reference", "mw-editsection", "noprint")):
            if tag not in _VIDES:
                self.cache = 1
            return
        if tag in ("h2", "h3", "h4"):
            self.tampon_titre = []
        elif tag == "table":
            self.prof += 1
            if self.prof == 1 and "wikitable" in classe:
                self.table = {"section": self.titre_sec, "legende": "", "lignes": []}
        elif self.table is None or self.prof != 1:
            if tag == "br" and self.cellule is not None:
                self.cellule["t"].append(" ")
            return
        elif tag == "caption":
            self.legende = []
        elif tag == "tr":
            self._fin_ligne()
            self.ligne = []
        elif tag in ("td", "th"):
            self._fin_cellule()
            if self.ligne is None:
                self.ligne = []
            self.cellule = {"h": tag == "th", "rs": max(1, min(200, nombre(a.get("rowspan")) or 1)),
                            "cs": max(1, min(20, nombre(a.get("colspan")) or 1)), "t": []}
        elif tag == "br" and self.cellule is not None:
            self.cellule["t"].append(" ")

    def handle_endtag(self, tag):
        if self.cache:
            self.cache -= 1
            return
        if tag in ("h2", "h3", "h4") and self.tampon_titre is not None:
            self.titre_sec = " ".join("".join(self.tampon_titre).split())
            self.tampon_titre = None
        elif tag == "table":
            if self.prof == 1 and self.table is not None:
                self._fin_ligne()
                self.tables.append(self.table)
                self.table = None
            self.prof = max(0, self.prof - 1)
        elif self.table is not None and self.prof == 1:
            if tag == "caption" and self.legende is not None:
                self.table["legende"] = " ".join("".join(self.legende).split())
                self.legende = None
            elif tag in ("td", "th"):
                self._fin_cellule()
            elif tag == "tr":
                self._fin_ligne()

    def handle_data(self, data):
        if self.cache:
            return
        if self.tampon_titre is not None:
            self.tampon_titre.append(data)
        if self.legende is not None:
            self.legende.append(data)
        elif self.cellule is not None:
            self.cellule["t"].append(data)

    def _fin_cellule(self):
        if self.cellule is not None and self.ligne is not None:
            self.cellule["t"] = " ".join("".join(self.cellule["t"]).split())
            self.ligne.append(self.cellule)
        self.cellule = None

    def _fin_ligne(self):
        self._fin_cellule()
        if self.ligne and self.table is not None:
            self.table["lignes"].append(self.ligne)
        self.ligne = None


def grille(lignes):
    """Développe rowspan / colspan : liste de lignes de cellules (même objet si fusionnées)."""
    out, attente = [], {}
    for ligne in lignes:
        r, col, i = [], 0, 0
        while i < len(ligne) or col in attente:
            if col in attente:
                reste, c = attente[col]
                r.append(c)
                if reste <= 1:
                    del attente[col]
                else:
                    attente[col] = (reste - 1, c)
                col += 1
                continue
            c = ligne[i]
            i += 1
            for _k in range(c["cs"]):
                r.append(c)
                if c["rs"] > 1:
                    attente[col] = (c["rs"] - 1, c)
                col += 1
        out.append(r)
    return out


def _mots(texte):
    return set(normaliser(texte).split())


MOTS_TITRE = {"single", "singles", "song", "songs", "title", "titre", "titres", "titel", "chanson", "chansons", "cancion",
              "titolo", "brano", "tema", "sang", "lat", "singel", "track", "singolo", "kyoku"}
MOTS_ARTISTE = {"artist", "artists", "artiste", "artistes", "interprete", "interpretes", "performer", "performers",
                "artista", "artistas", "kunstler", "interpret", "artiest", "artiesten", "esecutore", "cantante", "band"}
MOTS_INTERDITS = {"album", "albums", "label", "writer", "writers", "producer", "producers", "songwriter", "songwriters",
                  "auteur", "compositeur", "b", "side"}
MOTS_RANG = {"no", "n", "nr", "pos", "position", "rank", "rang", "ranking", "posizione", "posicion", "place"}
MOTS_SEMAINES = {"weeks", "week s", "semaines", "wochen", "settimane", "semanas", "weken", "veckor", "uker", "uger", "viikot"}


def _colonnes(entetes):
    def premier(pred):
        return [i for i, h in enumerate(entetes) if pred(_mots(h), normaliser(h) or h.strip())]

    titres = premier(lambda m, n: m & MOTS_TITRE and not m & (MOTS_ARTISTE | MOTS_INTERDITS))
    if not titres:
        return None
    ct = titres[0]
    artistes = premier(lambda m, n: m & MOTS_ARTISTE and not m & MOTS_INTERDITS)
    if not artistes:
        return None
    ca = min(artistes, key=lambda i: (abs(i - ct), i < ct))
    semaines = premier(lambda m, n: (m & {"weeks", "semaines", "wochen", "settimane", "semanas", "weken", "veckor", "uker", "uger"})
                       and "peak" not in m)
    rang = premier(lambda m, n: n in MOTS_RANG or n == "#" or (bool(m & MOTS_RANG) and len(m) <= 3 and "peak" not in m))
    pic = premier(lambda m, n: "peak" in m and not m & {"weeks", "reached", "date"})
    dates = premier(lambda m, n: m & {"date", "dates", "week", "issue", "semaine", "reached", "ending", "entered", "datum", "fecha", "data"}
                    and not m & {"weeks"})
    annee_col = premier(lambda m, n: n in ("year", "annee", "jahr", "anno", "ano", "jaar", "ar"))
    sem = semaines[0] if semaines else None
    sem_type = None
    if sem is not None:
        m = _mots(entetes[sem])
        sem_type = "top10" if m & {"ten", "10", "top"} else "n1"
    return {"t": ct, "a": ca, "sem": sem, "sem_type": sem_type, "rang": rang[0] if rang else None,
            "pic": pic[0] if pic else None, "dates": dates, "annee": annee_col[0] if annee_col else None}


_GUILLEMETS = "\"'“”«»„‘’ "
_MARQUES = re.compile(r"[†‡§¶*#♦♠♣♥▲▼↓↑]+")


def nettoyer(texte):
    t = _MARQUES.sub("", texte or "")
    t = re.sub(r"\[[^\]]{0,12}\]", "", t)
    t = " ".join(t.split()).strip(_GUILLEMETS + "-–—")
    return t


def decouper_titres(brut):
    """Titres d'une cellule : segments entre guillemets s'il y en a (« "A"/"B" » = double face A → ["A", "B"]),
    sinon le texte nettoyé ; « (#9) » (rang de fin d'année sur les pages top 10) est retiré."""
    brut = re.sub(r"\(#\d+\)", "", brut or "")
    segments = [a or b for a, b in re.findall(r'"([^"]{1,150})"|“([^”]{1,150})”', brut)]
    parts = segments or [brut]
    return [p for p in (nettoyer(x) for x in parts) if p]


def rang_dans_titre(brut):
    m = re.search(r"\(#(\d{1,3})\)", brut or "")
    return int(m.group(1)) if m else None


def _annee_dans(texte, bornes):
    for m in ANNEE.finditer(texte or ""):
        a = int(m.group(1))
        if bornes[0] <= a <= bornes[1]:
            return a
    return None


def extraire(html, typ, annee_page, bornes):
    """Entrées d'une page : [[titre, artiste, annee, semaines_n1, rang, pic, semaines_top10], …]."""
    p = _Tables()
    p.feed(html or "")
    p.close()
    agreg, ordre = {}, []
    for tab in p.tables:
        contexte = f"{tab['section']} {tab['legende']}"
        mc = _mots(contexte)
        if mc & {"album", "albums", "airplay", "radio", "streaming", "digital", "downloads", "download"} and \
                not mc & {"single", "singles", "song", "songs", "chansons", "titres"}:
            continue
        if mc & {"debuts", "debut", "films", "film"} or ("entries" in mc and mc & {"artist", "multiple"}):
            continue  # tableaux annexes (entrées par artiste, débuts, chansons de films)
        g = grille(tab["lignes"])
        if len(g) < 2:
            continue
        n_ent = 0
        while n_ent < min(2, len(g) - 1) and all(c["h"] for c in g[n_ent]) and len({id(c) for c in g[n_ent]}) > 1:
            n_ent += 1
        if not n_ent:
            continue
        larg = max(len(r) for r in g)
        entetes = []
        for j in range(larg):
            vus = []
            for r in g[:n_ent]:
                if j < len(r) and r[j]["t"] not in vus:
                    vus.append(r[j]["t"])
            entetes.append(" ".join(vus))
        cols = _colonnes(entetes)
        if not cols:
            continue
        annee_sec = None
        if annee_page is None:
            for txt in (tab["legende"], tab["section"]):
                tr = [int(x) for x in ANNEE.findall(txt or "") if bornes[0] <= int(x) <= bornes[1]]
                if len(set(tr)) == 1 and not re.search(r"\d{4}s", txt or ""):
                    annee_sec = tr[0]
                    break
        annee_courante = annee_sec
        ent_norm = {normaliser(h) for h in entetes}
        for r in g[n_ent:]:
            ids = {id(c) for c in r}
            if len(ids) == 1:  # ligne de séparation (ex. « 1985 » sur toute la largeur)
                a = _annee_dans(r[0]["t"], bornes)
                if a:
                    annee_courante = a
                continue
            if max(cols["t"], cols["a"]) >= len(r):
                continue
            titre_brut, artiste = r[cols["t"]]["t"], nettoyer(r[cols["a"]]["t"])
            if not titre_brut or not artiste or normaliser(titre_brut) in ent_norm or len(titre_brut) > 200 or len(artiste) > 200:
                continue
            if annee_page is not None:
                an = annee_page
            else:
                an = None
                for j in ([cols["annee"]] if cols["annee"] is not None else []) + cols["dates"]:
                    if j < len(r):
                        an = _annee_dans(r[j]["t"], bornes)
                        if an:
                            break
                an = an or annee_courante
                if not an:
                    continue
            sem = nombre(r[cols["sem"]]["t"].split(" ")[0]) if cols["sem"] is not None and cols["sem"] < len(r) else None
            rang = nombre(r[cols["rang"]]["t"].split(" ")[0]) if cols["rang"] is not None and cols["rang"] < len(r) else None
            pic = nombre(r[cols["pic"]]["t"].split(" ")[0]) if cols["pic"] is not None and cols["pic"] < len(r) else None
            for titre in decouper_titres(titre_brut):
                cle = (titre, artiste, an)
                e = agreg.get(cle)
                if e is None:
                    e = agreg[cle] = {"n1": 0, "rang": None, "pic": None, "t10": None}
                    ordre.append(cle)
                if typ == "n1":
                    if cols["sem"] is not None and cols["sem_type"] == "n1" and sem:
                        e["n1"] = max(e["n1"], min(sem, 52))
                    else:
                        e["n1"] += 1  # une ligne = une semaine (cellule fusionnée sur plusieurs semaines)
                elif typ == "fin":
                    if rang and 0 < rang <= 200:
                        e["rang"] = min(e["rang"] or 999, rang)
                elif typ == "top10":
                    rf = rang_dans_titre(titre_brut)
                    if rf:
                        e["rang"] = min(e["rang"] or 999, rf)
                    if pic and 0 < pic <= 10:
                        e["pic"] = min(e["pic"] or 99, pic)
                    if sem and 0 < sem < 80:
                        e["t10"] = max(e["t10"] or 0, sem)
    out = []
    for cle in ordre:
        e = agreg[cle]
        out.append([cle[0], cle[1], cle[2], e["n1"] or None, e["rang"], e["pic"], e["t10"]])
    return out


def score(entree, typ):
    _t, _a, _an, n1, rang, pic, t10 = entree
    if typ == "n1":
        return 30 + 10 * min(n1 or 1, 20)
    if typ == "fin":
        return 5 + 55 * max(0, 101 - rang) / 100 if rang else 8
    return 5 + 2 * min(t10 or 1, 20) + 2 * (11 - (pic or 10)) + (5 + 55 * max(0, 101 - rang) / 100 if rang else 0)


# ---------------------------------------------------------------------------
# Lecture de Wikipédia (cache dans l'état du robot)
# ---------------------------------------------------------------------------

def _url(wiki, params):
    return f"https://{wiki}.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"format": "json", "formatversion": "2", "maxlag": "5", **params})


def _a_relire_candidat(info, annee):
    if not info:
        return True
    an_courante = AUJOURDHUI.year
    recent = annee is not None and annee >= an_courante - 1
    if info.get("cible"):
        return False
    return age_jours(info.get("vu")) >= (20 if recent else 180)


def _a_relire_page(info, bornes):
    if not info or info.get("v") != VERSION_ANALYSE:
        return True
    if bornes[1] >= AUJOURDHUI.year - 1:  # page encore vivante (année en cours ou précédente)
        return age_jours(info.get("lu")) >= 7
    return False


class LecteurWikipedia:
    def __init__(self, http, etat, journal, dossier_html=None):
        self.http, self.etat, self.journal = http, etat, journal
        self.etat.setdefault("candidats", {})
        self.etat.setdefault("pages", {})
        self.dossier_html = Path(dossier_html) if dossier_html else None

    async def resoudre(self, candidats, continuer):
        """Existence des pages candidates (50 titres par requête, redirections suivies)."""
        cand = self.etat["candidats"]
        a_voir = [c for c in candidats if _a_relire_candidat(cand.get(c[0]), c[3])]
        par_wiki = {}
        for c in a_voir:
            par_wiki.setdefault(c[0].split("|", 1)[0], []).append(c[0])
        for wiki, cles in par_wiki.items():
            for i in range(0, len(cles), 50):
                if not continuer():
                    return
                lot = cles[i:i + 50]
                titres = [k.split("|", 1)[1] for k in lot]
                try:
                    rep = await self.http.get_json(_url(wiki, {"action": "query", "redirects": "1", "titles": "|".join(titres)}))
                except Exception as e:
                    self.journal.erreur(f"Wikipédia {wiki} (existence) : {type(e).__name__}: {e}")
                    return
                q = rep.get("query") or {}
                carte = {t: t for t in titres}
                for n in q.get("normalized") or []:
                    for t, v in carte.items():
                        if v == n.get("from"):
                            carte[t] = n.get("to")
                redir = {r.get("from"): r.get("to") for r in q.get("redirects") or []}
                for t, v in carte.items():
                    seen = 0
                    while v in redir and seen < 3:
                        v, seen = redir[v], seen + 1
                    carte[t] = v
                existe = {p.get("title") for p in q.get("pages") or [] if not p.get("missing") and not p.get("invalid")}
                for k, t in zip(lot, titres):
                    cand[k] = {"vu": JOUR, "cible": f"{wiki}|{carte[t]}" if carte[t] in existe else None}
                self.journal.compte("classements_candidats_verifies", len(lot))

    async def lire_page(self, cle):
        wiki, titre = cle.split("|", 1)
        fichier = None
        if self.dossier_html:
            fichier = self.dossier_html / (re.sub(r"[^\w.,() -]", "_", cle) + ".html")
            if fichier.exists():
                return fichier.read_text(encoding="utf-8")
        rep = await self.http.get_json(_url(wiki, {"action": "parse", "prop": "text", "redirects": "1", "page": titre,
                                                    "disableeditsection": "1", "disabletoc": "1", "disablelimitreport": "1"}))
        if rep.get("error"):
            raise RuntimeError(rep["error"].get("code"))
        html = (rep.get("parse") or {}).get("text") or ""
        if fichier:
            fichier.parent.mkdir(parents=True, exist_ok=True)
            fichier.write_text(html, encoding="utf-8")
        return html

    async def lire(self, candidats, continuer, maximum):
        """Lit (et analyse) les pages existantes à relire, au plus `maximum`. Ordre : pays tour à tour,
        décennies entrelacées, pour couvrir vite toutes les cases."""
        await self.resoudre(candidats, continuer)
        cand, pages = self.etat["candidats"], self.etat["pages"]
        cibles = {}
        for k, iso, typ, annee, bornes in candidats:
            c = (cand.get(k) or {}).get("cible")
            if not c:
                continue
            if c in cibles:  # même page par plusieurs candidats (redirection vers une page de décennie)
                b = cibles[c][3]
                cibles[c] = (iso, typ, cibles[c][2] if cibles[c][2] == annee else None, (min(b[0], bornes[0]), max(b[1], bornes[1])))
            else:
                cibles[c] = (iso, typ, annee, bornes)
        a_lire = [(c, *v) for c, v in cibles.items() if _a_relire_page(pages.get(c), v[3])]
        par_pays = {}
        for x in sorted(a_lire, key=lambda x: (x[4][0] % 10, -x[4][0])):
            par_pays.setdefault(x[1], []).append(x)
        ordre = []
        for i in range(max((len(v) for v in par_pays.values()), default=0)):
            for v in par_pays.values():
                if i < len(v):
                    ordre.append(v[i])
        lues = 0
        for c, iso, typ, annee, bornes in ordre[:maximum]:
            if not continuer():
                break
            try:
                html = await self.lire_page(c)
                entrees = extraire(html, typ, annee, bornes)
                pages[c] = {"lu": JOUR, "v": VERSION_ANALYSE, "pays": iso, "type": typ, "annee": annee, "entrees": entrees}
                self.journal.compte("classements_pages_lues")
                if not entrees:
                    self.journal.compte("classements_pages_vides")
                lues += 1
            except Exception as e:
                self.journal.erreur(f"Wikipédia {c} : {type(e).__name__}: {e}")
            await asyncio.sleep(0)
        return lues


# ---------------------------------------------------------------------------
# Titres d'une case (pays × décennie), par importance à l'époque
# ---------------------------------------------------------------------------

_INVITES = re.compile(r"\s+(?:feat\.?|featuring|ft\.?|with|avec|con|duet with|presents|pres\.)\s+", re.I)
_SEPARATEURS = re.compile(r"\s*(?:,|&|\+|/|\band\b|\bet\b|\bund\b|\by\b|\be\b|\bx\b|\bvs\.?|\bmed\b|\boch\b|\bog\b|\ben\b)\s*", re.I)


def noms_artiste(texte):
    """Noms normalisés acceptables pour l'artiste principal d'une ligne de classement."""
    principal = _INVITES.split(texte or "")[0]
    noms = {normaliser(texte), normaliser(principal)}
    parts = [p for p in _SEPARATEURS.split(principal) if p and p.strip()]
    if parts:
        noms.add(normaliser(parts[0]))
    return {re.sub(r"^the ", "", n) for n in noms if n}


def cle_entree(titre, artiste):
    return f"{sorted(noms_artiste(artiste), key=len)[0] if noms_artiste(artiste) else ''}|{cle_titre(titre)}"


def titres_par_case(pages, iso, decennies=DECENNIES):
    """{décennie: [ {cle, titre, artiste, annee, score, semaines_n1, rang, pic}, … ] par score décroissant}."""
    cases = {d: {} for d in decennies}
    for info in pages.values():
        if info.get("pays") != iso:
            continue
        typ = info.get("type")
        for e in info.get("entrees") or []:
            titre, artiste, an = e[0], e[1], e[2]
            d = an // 10 * 10 if an else None
            if d not in cases:
                continue
            k = cle_entree(titre, artiste)
            s = score(e, typ)
            x = cases[d].get(k)
            if x is None:
                x = cases[d][k] = {"cle": k, "titre": titre, "artiste": artiste, "annee": an, "score": 0.0, "_meilleur": -1,
                                   "semaines_n1": 0, "rang": None, "pic": None}
            x["score"] += s
            if s > x["_meilleur"]:
                x["_meilleur"], x["annee"] = s, an
            if typ == "n1":
                x["semaines_n1"] += e[3] or 1
            if typ in ("fin", "top10") and e[4] and (x["rang"] is None or e[4] < x["rang"]):
                x["rang"] = e[4]
            if typ == "top10" and e[5] and (x["pic"] is None or e[5] < x["pic"]):
                x["pic"] = e[5]
    out = {}
    for d, v in cases.items():
        liste = sorted(v.values(), key=lambda x: (-x["score"], x["annee"] or 0, x["titre"]))
        for x in liste:
            x.pop("_meilleur", None)
            if not x["semaines_n1"]:
                x["semaines_n1"] = None
        out[d] = liste
    return out


# ---------------------------------------------------------------------------
# Rapprochement strict avec Spotify
# ---------------------------------------------------------------------------

VERSIONS = re.compile(r"\b(live|en public|en concert|en directo|en vivo|dal vivo|ao vivo|acoustic|acoustique|acustico|unplugged|"
                      r"remix|rmx|karaoke|instrumental|cover|tribute|hommage|re recorded|rerecorded|re recording|"
                      r"rerecording|new version|nouvelle version|taylor s version|demo|sped up|slowed|reverb|"
                      r"orchestral|symphonic|made famous|in the style of|originally performed|as made famous|"
                      r"(19|20)\d\d version|version (19|20)\d\d|(19|20)\d\d recording)\b")
VERSIONS_ALBUM = re.compile(r"\b(live|en concert|en public|en vivo|ao vivo|karaoke|tribute|made famous|in the style of|"
                            r"originally performed|cover|covers|lullaby|berceuse|piano tribute)\b")


def _artistes_resultat(t):
    out = []
    for a in getattr(getattr(t, "artists", None), "items", None) or []:
        nom = getattr(getattr(a, "profile", None), "name", None)
        if nom and getattr(a, "uri", None):
            out.append([identifiant(a.uri), nom])
    return out


def candidat_valide(titre, artiste, nom_piste, noms_artistes, album):
    """Même titre normalisé, même artiste principal, pas une autre version (sauf si le classement la nomme)."""
    if cle_titre(nom_piste) != cle_titre(titre):
        return False
    voulus = noms_artiste(artiste)
    trouves = {re.sub(r"^the ", "", normaliser(n)) for n in noms_artistes}
    joint = re.sub(r"^the ", "", normaliser(" & ".join(noms_artistes)))
    if not (voulus & trouves or joint in voulus):
        return False
    n_piste, n_titre = normaliser(nom_piste), normaliser(titre)
    for m in VERSIONS.finditer(n_piste):
        if m.group(0) not in n_titre:
            return False
    if VERSIONS_ALBUM.search(normaliser(album or "")) and not VERSIONS_ALBUM.search(n_titre):
        return False
    return True


def _details(td):
    album = getattr(td, "album_of_track", None)
    date = getattr(album, "date", None)
    an = getattr(date, "year", None) or nombre((getattr(date, "iso_string", None) or "")[:4])
    arts = []
    for groupe in (getattr(td, "first_artist", None), getattr(td, "other_artists", None)):
        for a in getattr(groupe, "items", None) or []:
            nom = getattr(getattr(a, "profile", None), "name", None)
            if nom:
                arts.append([identifiant(getattr(a, "uri", None)) or getattr(a, "id", None), nom])
    return {"titre": td.name, "id": identifiant(td.uri) or td.id, "artistes": arts,
            "ecoutes": nombre(getattr(td, "playcount", None)),
            "pochette": petite_image(getattr(getattr(album, "cover_art", None), "sources", None), 60),
            "sortie": an, "album": getattr(album, "name", None), "type_album": getattr(album, "type", None),
            "duree_ms": nombre(getattr(getattr(td, "duration", None), "total_milliseconds", None))}


async def rapprocher(appel, entree, journal):
    """Titre Spotify de l'entrée de classement, ou None. 1 recherche + 1 à 3 lectures de piste."""
    titre, artiste, annee = entree["titre"], entree["artiste"], entree["annee"]
    principal = _INVITES.split(artiste)[0]
    requete = f"{titre} {principal}"[:120]
    res = await appel(f"recherche classement {requete}", lambda: appel.spotify.search(requete, types="track", limit=10))
    candidats = []
    for t in getattr(res, "tracks", None) or []:
        arts = _artistes_resultat(t)
        duree = nombre(getattr(getattr(t, "duration", None), "total_milliseconds", None)) or 0
        if duree and not (60_000 <= duree <= 15 * 60_000):
            continue
        if candidat_valide(titre, artiste, t.name, [a[1] for a in arts], getattr(getattr(t, "album_of_track", None), "name", None)):
            candidats.append(t)
    if not candidats:
        return None
    vus = []
    for t in candidats[:3]:
        try:
            td = await appel(f"piste {t.uri}", lambda u=t.uri: appel.spotify.get_track(u))
        except Exception as e:
            journal.erreur(f"Classements : piste {t.uri} : {type(e).__name__}: {e}")
            continue
        d = _details(td)
        if not d["id"] or not d["artistes"]:
            continue
        if VERSIONS_ALBUM.search(normaliser(d.get("album") or "")) and not VERSIONS_ALBUM.search(normaliser(titre)):
            continue
        vus.append(d)
        if d["sortie"] and annee and annee - 3 <= d["sortie"] <= annee + 1:
            break  # version d'époque trouvée
    if not vus:
        return None

    def rang_version(d):
        s = d.get("sortie")
        coherent = bool(s and annee and annee - 3 <= s <= annee + 1)
        compil = (d.get("type_album") or "").lower() == "compilation"
        return (not coherent, compil, -(d.get("ecoutes") or 0))

    choix = sorted(vus, key=rang_version)[0]
    choix.pop("type_album", None)
    choix.pop("album", None)
    return choix


async def phase_rapprochement(appel, cases_par_pays, cache, journal, continuer, maximum, par_case=150):
    """Rapproche les entrées non encore résolues, case par case à tour de rôle (les plus importantes d'abord)."""
    files = []
    for iso, cases in cases_par_pays.items():
        for d, liste in cases.items():
            f = []
            for x in liste[:par_case]:
                c = cache.get(x["cle"])
                if c and age_jours(c.get("lu")) < (180 if c.get("t") else 60):
                    continue
                f.append(x)
            if f:
                files.append(f)
    ordre, deja = [], set()
    for i in range(max((len(f) for f in files), default=0)):
        for f in files:
            if i < len(f) and f[i]["cle"] not in deja:
                deja.add(f[i]["cle"])
                ordre.append(f[i])
    ordre = ordre[:maximum]
    journal.compte("classements_a_rapprocher", len(ordre))

    async def un(x):
        try:
            t = await rapprocher(appel, x, journal)
        except Exception as e:
            journal.erreur(f"Classements : recherche « {x['titre']} » : {type(e).__name__}: {e}")
            return
        cache[x["cle"]] = {"lu": JOUR, "t": t}
        journal.compte("classements_rapproches" if t else "classements_sans_correspondance")

    for i in range(0, len(ordre), 4):
        if not continuer():
            break
        await asyncio.gather(*(un(x) for x in ordre[i:i + 4]))


def titres_classement(cases, cache, d):
    """Titres compacts (source « classement ») d'une case, dans l'ordre d'importance à l'époque."""
    out = []
    for x in cases.get(d) or []:
        c = (cache.get(x["cle"]) or {}).get("t")
        if not c:
            continue
        t = {"titre": c["titre"], "id": c["id"], "artistes": c["artistes"], "ecoutes": c.get("ecoutes"),
             "pochette": c.get("pochette"), "annee": x["annee"], "source": "classement"}
        if x.get("rang"):
            t["rang"] = x["rang"]
        if x.get("semaines_n1"):
            t["semaines_n1"] = x["semaines_n1"]
        if x.get("pic"):
            t["pic"] = x["pic"]
        out.append(t)
    return out


# ---------------------------------------------------------------------------
# Mode d'essai
# ---------------------------------------------------------------------------

async def _essai():
    from outils import HttpPoli, Journal, Appels  # noqa: E402
    racine = Path(__file__).resolve().parent
    conf = json.loads((racine / "config.json").read_text(encoding="utf-8"))
    conf_cl = conf.get("classements_epoque") or {}
    pays = [p.strip() for p in os.environ.get("ESSAI_PAYS", "fr,gb").split(",") if p.strip()]
    decs = [int(x) for x in os.environ.get("ESSAI_DECENNIES", "1980").split(",") if x.strip()]
    annees = [a for d in decs for a in range(d, min(d + 10, AUJOURDHUI.year + 1))]
    dossier = Path(os.environ.get("ESSAI_ETAT", "/tmp/essai_classements"))
    etat = json.loads((dossier / "pages.json").read_text(encoding="utf-8")) if (dossier / "pages.json").exists() else {}
    cache = json.loads((dossier / "spotify.json").read_text(encoding="utf-8")) if (dossier / "spotify.json").exists() else {}
    journal = Journal(3600)
    http = HttpPoli("wikipedia", journal, par_seconde=float(conf_cl.get("wikipedia_par_seconde", 1)), concurrence=1, timeout=60)
    lecteur = LecteurWikipedia(http, etat, journal, os.environ.get("ESSAI_HTML"))
    cands = pages_candidates(conf_cl, pays, annees)
    await lecteur.lire(cands, lambda: True, 10_000)
    cases = {iso: titres_par_case(etat["pages"], iso, decs) for iso in pays}
    for iso in pays:
        for d in decs:
            print(f"\n== {iso} {d} : {len(cases[iso][d])} titres de classements ; 12 premiers (avant Spotify) :")
            for x in cases[iso][d][:12]:
                print(f"   {x['score']:6.1f}  {x['annee']}  {x['titre']} — {x['artiste']}  n1={x['semaines_n1']} rang={x['rang']} pic={x['pic']}")
    if os.environ.get("ESSAI_SPOTIFY", "1") != "0":
        from spotapi import Catalogue
        async with Catalogue(language="fr-FR") as spotify:
            appel = Appels(spotify, journal, 4, 0.2)
            await phase_rapprochement(appel, cases, cache, journal, lambda: True, 10_000, int(os.environ.get("ESSAI_MAX", "25")))
        for iso in pays:
            for d in decs:
                liste = titres_classement(cases[iso], cache, d)
                essayes = [x for x in cases[iso][d][:int(os.environ.get("ESSAI_MAX", "25"))]]
                ok = sum(1 for x in essayes if (cache.get(x["cle"]) or {}).get("t"))
                print(f"\n== {iso} {d} : {ok}/{len(essayes)} rapprochés ; 10 premiers titres de la case :")
                for t in liste[:10]:
                    print(f"   {t['annee']}  {t['titre']} — {', '.join(a[1] for a in t['artistes'])}  "
                          f"(n1={t.get('semaines_n1')}, rang={t.get('rang')}, écoutes={t.get('ecoutes')}, id={t['id']})")
                rates = [x for x in essayes if not (cache.get(x["cle"]) or {}).get("t")]
                if rates:
                    print("   non rapprochés : " + " ; ".join(f"{x['titre']} — {x['artiste']}" for x in rates[:12]))
    dossier.mkdir(parents=True, exist_ok=True)
    (dossier / "pages.json").write_text(json.dumps(etat, ensure_ascii=False), encoding="utf-8")
    (dossier / "spotify.json").write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
    pages_ok = [k for k, v in etat["pages"].items() if v.get("pays") in pays]
    print(f"\nPages lues : {len(pages_ok)} ; compteurs : {journal.compteurs} ; erreurs : {journal.erreurs[:10]}")


if __name__ == "__main__":
    asyncio.run(_essai())
