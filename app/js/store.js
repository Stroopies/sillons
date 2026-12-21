// Stockage local partagé avec l'ancienne app (même origine, même préfixe « sillons. », mêmes formats JSON).
// Clés reprises telles quelles : rates, dels, follows, spTok, spCid, spVer, spMap4, spLikes, spLikesAt, spMe,
// autoLike, autoSp, spPl, relSeen, mode, dz2.* (cache Deezer).
// Les clés propres à la nouvelle app commencent par « sillons.app. » : on les lit avec store.get('app.xxx').

const ecoute = new Set();
/** Être prévenu de chaque écriture (synchro entre appareils). */
export const surEcriture = f => ecoute.add(f);
/** Retire la moitié la plus ancienne des caches reconstructibles ; false s'il n'y a plus rien à retirer. */
function faireDeLaPlace() {
  const ks = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^sillons\.(dz2|wd)\./.test(k)) ks.push(k); }
  if (!ks.length) return false;
  const age = k => { try { return JSON.parse(localStorage.getItem(k))?.t || 0; } catch { return 0; } };
  ks.map(k => [k, age(k)]).sort((a, b) => a[1] - b[1]).slice(0, Math.ceil(ks.length / 2)).forEach(([k]) => { try { localStorage.removeItem(k); } catch { } });
  return true;
}
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('sillons.' + k)) ?? d; } catch { return d; } },
  set(k, v) {
    if (v === null) { try { localStorage.removeItem('sillons.' + k); } catch { } }
    else {
      // stockage plein : on fait de la place dans les caches qui se reconstruisent seuls (Deezer, Wikidata), puis on réessaie.
      // Avant, l'écriture échouait sans bruit : une donnée synchronisée reçue d'un autre appareil n'était jamais gardée, et
      // cet appareil renvoyait sans fin son ancienne version (aller-retour de synchro).
      const txt = JSON.stringify(v);
      for (let essai = 0; ; essai++) {
        try { localStorage.setItem('sillons.' + k, txt); store.plein = false; break; }
        catch (e) { if (essai >= 4 || !faireDeLaPlace()) { store.plein = true; console.warn('Stockage local plein ou indisponible', k); break; } }
      }
    }
    for (const f of ecoute) try { f(k); } catch { }
  },
};

/** Réglages de session (source choisie dans le plein écran, « pour quelqu'un d'autre »…) : oubliés à la fermeture. */
export const session = {
  get(k, d) { try { return JSON.parse(sessionStorage.getItem('sillons.app.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { v === null ? sessionStorage.removeItem('sillons.app.' + k) : sessionStorage.setItem('sillons.app.' + k, JSON.stringify(v)); } catch { } },
};
