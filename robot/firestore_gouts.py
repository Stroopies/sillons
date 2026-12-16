"""Lecture des goûts anonymes des utilisateurs (Firestore du projet sillons-d139d).

Documents : utilisateurs/{uid}/gouts/resume = {version: 1, maj: <ms>, artistes: [{n: nom normalisé, w: poids, s: 1 si suivi}]}
(écrits par l'appli, app/js/nuage.js › resume()).

Accès : compte de service en LECTURE SEULE, clé JSON dans la variable d'environnement
FIREBASE_SERVICE_ACCOUNT (secret GitHub Actions). Si elle est absente ou illisible, on renvoie None et
le robot continue comme avant.

CONFIDENTIALITÉ (dépôt et logs publics) : les uid ne sont jamais conservés (chaque résumé devient un
utilisateur anonyme numéroté en mémoire), aucun nom d'artiste ni aucune liste n'est écrit dans les
logs, meta.json ou la branche donnees ; les erreurs ne donnent que le type d'exception.
"""

from __future__ import annotations

import json
import os
import time

VARIABLE = "FIREBASE_SERVICE_ACCOUNT"
PROJET = "sillons-d139d"


def message_sur(e, brut=""):
    """Message d'erreur sans aucun extrait de la clé (ni clé privée, ni identifiants du compte)."""
    m = f"{type(e).__name__}: {e}"
    try:
        info = json.loads(brut) if brut else {}
    except Exception:
        info = {}
    for champ in ("private_key", "private_key_id", "client_id", "client_email"):
        v = info.get(champ)
        if isinstance(v, str) and v:
            for morceau in [v] + [l for l in v.splitlines() if len(l) > 8]:
                m = m.replace(morceau, "[masqué]")
    import re as _re
    m = _re.sub(r"-----BEGIN[^-]*-----.*?-----END[^-]*-----", "[masqué]", m, flags=_re.S)
    m = _re.sub(r"[A-Za-z0-9+/=]{40,}", "[masqué]", m)
    return m[:300]


def cle_disponible():
    return bool((os.environ.get(VARIABLE) or "").strip())


def lire_resumes(max_age_jours=60, client=None):
    """→ (utilisateurs, compteurs) ; utilisateurs = [{"u": "1", "artistes": [{"nom_norm", "poids", "suivi"}]}].
    `client` : client Firestore déjà construit (tests) ; sinon construit depuis la clé du secret."""
    compteurs = {"resumes_lus": 0, "resumes_trop_vieux": 0, "resumes_invalides": 0}
    if client is None:
        brut = (os.environ.get(VARIABLE) or "").strip()
        if not brut:
            return None, {"etat": "pas de clé (goûts partagés ignorés)"}
        try:
            from google.cloud import firestore
            from google.oauth2 import service_account

            info = json.loads(brut)
            cred = service_account.Credentials.from_service_account_info(info)
            client = firestore.Client(project=info.get("project_id") or PROJET, credentials=cred)
        except Exception as e:  # message nettoyé de tout extrait de la clé
            return None, {"etat": f"connexion impossible ({message_sur(e, brut)})"}
    limite = (time.time() - max_age_jours * 86400) * 1000
    utilisateurs = []
    try:
        for doc in client.collection_group("gouts").stream():
            if getattr(doc, "id", None) != "resume":
                continue
            d = doc.to_dict() or {}
            if d.get("version") != 1 or not isinstance(d.get("artistes"), list):
                compteurs["resumes_invalides"] += 1
                continue
            try:
                maj = float(d.get("maj") or 0)
            except (TypeError, ValueError):
                maj = 0
            if maj < limite:
                compteurs["resumes_trop_vieux"] += 1
                continue
            arts = []
            for a in d["artistes"][:500]:
                if not isinstance(a, dict) or not isinstance(a.get("n"), str) or not a["n"].strip():
                    continue
                try:
                    w = float(a.get("w") or 0)
                except (TypeError, ValueError):
                    continue
                if w > 0:
                    arts.append({"nom_norm": a["n"].strip(), "poids": w, "suivi": bool(a.get("s"))})
            if arts:
                compteurs["resumes_lus"] += 1
                utilisateurs.append({"u": str(len(utilisateurs) + 1), "artistes": arts})
    except Exception as e:
        return None, {**compteurs, "etat": f"lecture impossible ({message_sur(e, (os.environ.get(VARIABLE) or '').strip())})"}
    compteurs["etat"] = "ok"
    return utilisateurs, compteurs
