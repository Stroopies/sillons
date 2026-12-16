// Stockage local partagé avec l'ancienne app (même origine, même préfixe « sillons. », mêmes formats JSON).
// Clés reprises telles quelles : rates, dels, follows, spTok, spCid, spVer, spMap4, spLikes, spLikesAt, spMe,
// autoLike, autoSp, spPl, relSeen, mode, dz2.* (cache Deezer).
// Les clés propres à la nouvelle app commencent par « sillons.app. » : on les lit avec store.get('app.xxx').

const ecoute = new Set();
/** Être prévenu de chaque écriture (synchro entre appareils). */
export const surEcriture = f => ecoute.add(f);
export const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('sillons.' + k)) ?? d; } catch { return d; } },
  set(k, v) {
    try { v === null ? localStorage.removeItem('sillons.' + k) : localStorage.setItem('sillons.' + k, JSON.stringify(v)); }
    catch (e) { console.warn('Stockage local plein ou indisponible', k); }
    for (const f of ecoute) try { f(k); } catch { }
  },
};

/** Réglages de session (source choisie dans le plein écran, « pour quelqu'un d'autre »…) : oubliés à la fermeture. */
export const session = {
  get(k, d) { try { return JSON.parse(sessionStorage.getItem('sillons.app.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { v === null ? sessionStorage.removeItem('sillons.app.' + k) : sessionStorage.setItem('sillons.app.' + k, JSON.stringify(v)); } catch { } },
};
