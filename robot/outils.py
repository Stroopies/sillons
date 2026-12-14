"""Outils communs du robot Sillons : normalisation, JSON, journal, appels polis (Spotify et HTTP)."""

from __future__ import annotations

import asyncio
import json
import re
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

AUJOURDHUI = datetime.now(timezone.utc).date()
JOUR = AUJOURDHUI.isoformat()
USER_AGENT = "SillonsRobot/3.0 (robot de données du projet open source https://github.com/Stroopies/sillons ; python-urllib)"


# ---------------------------------------------------------------------------
# Textes et nombres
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
    """Normalisation des noms (identique en JavaScript, voir FORMAT.md) : NFKD, sans accents,
    NFC, minuscules, tout ce qui n'est ni lettre ni chiffre devient une espace, bords retirés."""
    t = unicodedata.normalize("NFKD", str(texte or ""))
    t = "".join(c for c in t if not unicodedata.category(c).startswith("M"))
    t = unicodedata.normalize("NFC", t).lower()
    t = re.sub(r"[\W_]+", " ", t)
    return re.sub(r"\s+", " ", t).strip()


_PARASITES = re.compile(r"\((feat|ft|with|con|avec)[^)]*\)|\[[^\]]*\]|\s-\s.*$|\s(feat|ft)\.?\s.*$", re.I)


def cle_titre(titre):
    """Clé de comparaison d'un titre (comme `norm` de l'ancienne appli) : sans « (feat. …) »,
    sans « [..] », sans « - Remastered 2011 », puis normalisée."""
    t = unicodedata.normalize("NFKD", str(titre or ""))
    t = "".join(c for c in t if not unicodedata.category(c).startswith("M")).lower()
    court = _PARASITES.sub("", t)
    court = re.sub(r"\s*[\(\[][^\)\]]*[\)\]]", "", court)
    return normaliser(court) or normaliser(t)


def identifiant(uri):
    return (uri or "").rsplit(":", 1)[-1] or None


def seau(aid, n=256):
    """Fichier d'un artiste : somme des codes des caractères de son id Spotify, modulo 256, sur 3 chiffres."""
    return f"{sum(ord(c) for c in aid) % n:03d}"


def champ(obj, *noms):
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
    """La plus petite image d'au moins `mini` pixels de large (sinon la plus grande)."""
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
    """{year, month, day} → « AAAA-MM-JJ » (ou « AAAA-MM » / « AAAA »)."""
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


def age_jours(texte_date, defaut=99999):
    try:
        return (AUJOURDHUI - date.fromisoformat(str(texte_date)[:10])).days
    except (ValueError, TypeError):
        return defaut


# ---------------------------------------------------------------------------
# Fichiers
# ---------------------------------------------------------------------------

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


# ---------------------------------------------------------------------------
# Journal
# ---------------------------------------------------------------------------

class Journal:
    def __init__(self, budget_s):
        self.debut = time.time()
        self.budget = budget_s
        self.erreurs: list[str] = []
        self.nb_erreurs = 0
        self.durees: dict[str, float] = {}
        self.compteurs: dict[str, int] = {}

    def erreur(self, message):
        self.nb_erreurs += 1
        if len(self.erreurs) < 200:
            self.erreurs.append(str(message)[:300])
        print("  !", str(message)[:300], flush=True)

    def compte(self, cle, n=1):
        self.compteurs[cle] = self.compteurs.get(cle, 0) + n

    def ecoule(self):
        return time.time() - self.debut

    def reste(self, part=1.0):
        """Temps restant avant la fraction `part` du budget (négatif = dépassé)."""
        return self.budget * part - self.ecoule()

    def phase(self, nom, t0):
        self.durees[nom] = round(self.durees.get(nom, 0) + time.time() - t0, 1)
        print(f"[{round(self.ecoule())} s] fin de {nom} ({self.durees[nom]} s) {self.compteurs}", flush=True)


def _temporaire(e):
    statut = getattr(e, "status_code", None) or getattr(e, "code", None)
    texte = f"{type(e).__name__}: {e}"
    return (
        statut in (408, 425, 429, 500, 502, 503, 504)
        or isinstance(e, (asyncio.TimeoutError, TimeoutError, ConnectionError, urllib.error.URLError))
        or "429" in texte
        or "timed out" in texte.lower()
    ), statut


class Appels:
    """Requêtes Spotify : concurrence limitée, pauses, réessais exponentiels sur 429/5xx."""

    def __init__(self, spotify, journal, concurrence, pause):
        self.spotify = spotify
        self.journal = journal
        self.sem = asyncio.Semaphore(concurrence)
        self.pause = pause
        self.frein = 0.0

    async def __call__(self, etiquette, fabrique, essais=3):
        derniere = None
        for essai in range(essais):
            async with self.sem:
                self.journal.compte("spotify_requetes")
                try:
                    resultat = await asyncio.wait_for(fabrique(), timeout=60)
                    await asyncio.sleep(self.pause + self.frein)
                    self.frein = max(0.0, self.frein - 0.01)
                    return resultat
                except asyncio.CancelledError:
                    raise
                except Exception as e:  # noqa: BLE001
                    derniere = e
                    temporaire, statut = _temporaire(e)
                    if statut == 429 or "429" in str(e):
                        self.journal.compte("spotify_429")
                        self.frein = min(3.0, self.frein + 0.5)
                    elif statut and statut >= 500:
                        self.journal.compte("spotify_5xx")
                    if not temporaire or essai == essais - 1:
                        break
            self.journal.compte("spotify_reessais")
            await asyncio.sleep([3, 10, 30][min(essai, 2)])
        raise derniere


class HttpPoli:
    """Client HTTP minimal (urllib dans un fil) avec débit maximal et réessais exponentiels."""

    def __init__(self, nom, journal, par_seconde, concurrence=2, timeout=60):
        self.nom = nom
        self.journal = journal
        self.intervalle = 1.0 / par_seconde
        self.sem = asyncio.Semaphore(concurrence)
        self.verrou = asyncio.Lock()
        self.prochain = 0.0
        self.timeout = timeout

    async def _attendre_tour(self):
        async with self.verrou:
            maintenant = time.monotonic()
            attente = self.prochain - maintenant
            self.prochain = max(maintenant, self.prochain) + self.intervalle
        if attente > 0:
            await asyncio.sleep(attente)

    def _get(self, url, entetes):
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json", **entetes})
        with urllib.request.urlopen(req, timeout=self.timeout) as r:
            return json.loads(r.read().decode("utf-8"))

    async def get_json(self, url, entetes=None, essais=4):
        derniere = None
        for essai in range(essais):
            async with self.sem:
                await self._attendre_tour()
                self.journal.compte(f"{self.nom}_requetes")
                try:
                    return await asyncio.to_thread(self._get, url, entetes or {})
                except Exception as e:  # noqa: BLE001
                    derniere = e
                    temporaire, statut = _temporaire(e)
                    if statut == 429:
                        self.journal.compte(f"{self.nom}_429")
                    if not temporaire:
                        break
            attente = [5, 15, 40, 60][min(essai, 3)]
            ra = getattr(getattr(derniere, "headers", None), "get", lambda *_: None)("Retry-After")
            if ra and str(ra).isdigit():
                attente = max(attente, min(120, int(ra)))
            await asyncio.sleep(attente)
        raise derniere
