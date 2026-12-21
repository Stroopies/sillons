// Synchro automatique entre appareils, pour chaque utilisateur : compte Google (Firebase Authentication) et
// Firestore, dossier utilisateurs/{uid}/ uniquement (règles : app/outils/firestore.rules).
// - Sans connexion, rien ne change : tout reste local (le SDK n'est même pas chargé).
// - Données : les mêmes clés locales qu'avant (compatibles Labo). Les notes (des milliers d'entrées) sont découpées
//   en 32 paquets par hachage de la clé ; seuls les paquets modifiés sont réécrits, en un seul lot.
// - Fusion par entrée, « le plus récent gagne » (mêmes règles que mergeNotes du Labo, suppressions datées
//   comprises), dans les deux sens ; écoute en temps réel ; écritures mises en file hors ligne (cache IndexedDB).
// - Profil de goûts anonyme pour le robot : utilisateurs/{uid}/gouts/resume (artistes + poids, ni nom ni e-mail),
//   au plus une fois par jour.
import { firebaseConfig, SDK, APP_CHECK } from './firebase-config.js?v=2026.12.21-4';
import { store, surEcriture } from './store.js?v=2026.12.21-4';
import { on, emit } from './events.js?v=2026.12.21-4';
import { R, IA, flush } from './rates.js?v=2026.12.21-4';
import { fusionner, canon } from './synchro.js?v=2026.12.21-4';
import { graines } from './gouts.js?v=2026.12.21-4';
import { toast } from './ui/toast.js?v=2026.12.21-4';
import { t as _t } from './i18n.js?v=2026.12.21-4';
import { norm } from './util.js?v=2026.12.21-4';
import { VERSION as VERSION_APP } from './version.js?v=2026.12.21-4';

const N = 32;
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const paquet = k => 'n' + String(hash(k) % N).padStart(2, '0');
// Règle : tout ce qui est propre à l'utilisateur est synchronisé entre ses appareils. Restent locaux seulement les secrets
// (jetons Spotify/GitHub), les caches recalculables (données Spotify, archives, Deezer) et la mécanique de la synchro.
const REGLAGES = ['app.langue', 'app.recherches', 'app.invites', 'app.auj.duree', 'app.auj.cacher', 'app.depart', 'app.source', 'app.auj.une',
  'app.auj.deplie', 'app.auj.lus', 'app.auj.premier', 'app.auj.trame', 'app.auj.vus', 'app.dem', 'app.dem.vu', 'app.dem.vus',
  'app.hier', 'app.hier.recent', 'app.guideVu', 'app.instHide', 'app.portraitHide', 'app.portraitOk', 'app.reduceMotion',
  'app.suggestionsVues', 'app.volume', 'autoLike', 'relSeen', 'spCid', 'app.cleVue', 'app.guideMondes'];  // spCid : Client ID Spotify (pas un secret)
// états plus lourds : un document chacun, fusionnés (jamais écrasés) pour ne rien perdre quand deux appareils servent en même temps
const NH_L = 10;
// Même clé que lancements.js (cleDe) : une même source n'est qu'une seule entrée, ici comme là-bas. Avant, la fusion gardait
// deux entrées que l'appareil qui joue regroupait aussitôt en une : les deux appareils se renvoyaient la liste sans fin.
const ALEA_L = /\s*(\(aléatoire\)|·\s*aléatoire)\s*$/i;
const cleLancement = e => (e.world && e.world !== 'profil' ? e.world : 'profil') + ':' + norm(String(e.label || '').replace(ALEA_L, ''));
const LOURDS = {
  'app.listens': (a, b) => { const o = { ...(a || {}) }; for (const [k, n] of Object.entries(b || {})) o[k] = Math.max(o[k] || 0, n || 0); return o; },
  'app.auj.hist': (a, b) => { const j = { ...(a?.jours || {}) }; for (const [d, v] of Object.entries(b?.jours || {})) { const o = { ...(j[d] || {}) }; for (const [c, x] of Object.entries(v || {})) if (!(c in o) || canon(x) > canon(o[c])) o[c] = x; j[d] = o; } const garde = Object.keys(j).sort().slice(-3); return { ...(a || {}), jours: Object.fromEntries(garde.map(d => [d, j[d]])), ...((n => Object.keys(n).length ? { noms: n } : {})({ ...(b?.noms || {}), ...(a?.noms || {}) })) }; },
  'app.lancements': (a, b) => {
    // Ordre de passage fixe (date, puis forme canonique) : chaque appareil obtient exactement le même résultat, qu'il parte de
    // ses entrées ou de celles de l'autre. La plus récente l'emporte tout entière (pas de champ hérité de l'ancienne : une entrée
    // d'une version sans « lg » ne doit pas en recevoir un selon l'appareil qui fusionne). Sinon les deux se renvoyaient sans fin la liste.
    const tous = [...(a?.L || []), ...(b?.L || [])].filter(e => e?.label && Array.isArray(e.items)).map(e => ({ ...e, k: cleLancement(e) })).sort((x, y) => (x.at || 0) - (y.at || 0) || (canon(x) < canon(y) ? -1 : canon(x) > canon(y) ? 1 : 0));
    const m = new Map(); for (const e of tous) { const k = e.k, o = m.get(k);
      if (!o) { m.set(k, { ...e }); continue; }
      // même date : champ par champ, la valeur canonique la plus grande (même résultat sur chaque appareil, quel que soit l'ordre)
      const r = (e.at || 0) !== (o.at || 0) ? ((e.at || 0) > (o.at || 0) ? { ...e } : { ...o })
        : Object.fromEntries([...new Set([...Object.keys(o), ...Object.keys(e)])].map(c => [c, !(c in o) ? e[c] : !(c in e) ? o[c] : canon(e[c]) > canon(o[c]) ? e[c] : o[c]])); r.n = Math.max(o.n || 0, e.n || 0); r.h = [...new Set([...(o.h || []), ...(e.h || [])])].sort((x, y) => y - x).slice(0, NH_L); m.set(k, r); }
    return { v: 1, L: [...m.values()].sort((x, y) => (y.at || 0) - (x.at || 0) || (canon(x) < canon(y) ? -1 : 1)).slice(0, 14) };
  },
};
// stockage plein malgré le ménage : la version fusionnée reste en mémoire, pour ne pas renvoyer l'ancienne
const memLourds = new Map();
const docLourd = k => 'x_' + k.replace(/\./g, '_');
// Firestore refuse les tableaux imbriqués : les valeurs libres (réglages, états lourds, station d'Ailleurs) voyagent en JSON.
const enJ = v => canon(v ?? null), deJ = e => e && typeof e.j === 'string' ? (() => { try { return JSON.parse(e.j); } catch { return null; } })() : e?.v;
const SUIVIES = new Set(['rates', 'dels', 'follows', 'fdels', 'ccov', 'stars', 'ren', 'app.ia', 'app.excl', 'app.passeport', 'app.ailleurs', ...REGLAGES, ...Object.keys(LOURDS)]);

// etat : hors | connexion | synchro (réception du compte) | ok | erreur ; envoi : nombre de documents en cours d'envoi
export const NU = { user: null, etat: 'hors', err: '', at: 0, envoi: 0 };
let ailleursLocal = false;
let fb = null, col = null, stop = null, distant = new Map(), envoiT = 0, applique = false, envoi = Promise.resolve(), vu = '';
/** Prévient l'interface seulement si ce qu'elle affiche change (état, erreur, envoi, minute de « À jour à »). */
const signal = () => { const v = [NU.etat, NU.err, !!NU.envoi, NU.user?.uid, Math.floor(NU.at / 6e4)].join('|'); if (v === vu) return; vu = v; emit('nuage', NU); };
/** Forme comparable d'un document : clés triées, valeurs JSON ({j}, ailleurs) décodées (une même valeur, quel que soit
 *  l'appareil ou l'ordre de ses clés, donne la même chaîne). */
const lisJ = x => { try { return JSON.parse(x); } catch { return x; } };
const norme = d => canon(d === undefined ? null : JSON.parse(JSON.stringify(d ?? null, (k, x) => (k === 'j' || k === 'ailleurs') && typeof x === 'string' ? lisJ(x) : x)));

async function charger() {
  if (fb) return fb;
  const [a, au, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const app = a.initializeApp(firebaseConfig);
  // App Check (invisible) : avant Firestore. S'il échoue (bloqueur, réseau), on continue sans : tant que l'application
  // n'est pas imposée dans la console, la synchro marche quand même.
  if (APP_CHECK && /^(stroopies\.github\.io|localhost)$/.test(location.hostname)) try {
    const ac = await import(SDK + 'firebase-app-check.js');
    ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(APP_CHECK), isTokenAutoRefreshEnabled: true });
  } catch (e) { console.warn('App Check indisponible', e); }
  const auth = au.getAuth(app);
  // cache en mémoire seulement : l'appli garde déjà tout dans son stockage local, et le cache IndexedDB de Firestore
  // plante sur certains téléphones (« INTERNAL ASSERTION FAILED: Unexpected state », Safari/iOS, plusieurs onglets)
  let db; try { db = fs.initializeFirestore(app, { localCache: fs.memoryLocalCache() }); } catch { db = fs.getFirestore(app); }
  fb = { app, auth, db, au, fs };
  au.onAuthStateChanged(auth, u => u ? demarrer(u) : arreter());
  return fb;
}

// ---------------- connexion ----------------
const POPUP_KO = new Set(['auth/popup-blocked', 'auth/operation-not-supported-in-environment', 'auth/web-storage-unsupported', 'auth/internal-error']);
/** « Continuer avec Google » : fenêtre surgissante d'abord (marche aussi sur mobile et en appli installée,
 *  sans dépendre des cookies tiers), redirection seulement si la fenêtre est impossible. */
export async function connecter() {
  NU.err = ''; NU.etat = 'connexion'; signal();
  try {
    const { auth, au } = await charger();
    const p = new au.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
    try { await au.signInWithPopup(auth, p); }
    catch (e) {
      if (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') { NU.etat = 'hors'; signal(); return; }
      if (!POPUP_KO.has(e.code)) throw e;
      store.set('app.nuage.redirect', Date.now()); await au.signInWithRedirect(auth, p);
    }
  } catch (e) { NU.etat = 'hors'; NU.err = message(e); signal(); }
}
const message = e => ({ 'auth/network-request-failed': _t("pas de réseau"), 'auth/unauthorized-domain': _t("ce site n’est pas autorisé dans le projet Firebase"), 'auth/popup-blocked': _t("fenêtre de connexion bloquée par le navigateur") })[e?.code] || (e?.message || _t("erreur inconnue")).replace(/^Firebase: /, '');
export async function deconnecter() {
  try { const { auth, au } = await charger(); await au.signOut(auth); } catch { }
  store.set('app.nuage.connecte', null); arreter(); NU.user = null; NU.etat = 'hors'; signal();
}
/** Supprimer mon compte Sillons : efface tout ce qui est en ligne (notes, réglages, profil de goûts) puis le compte
 *  lui-même. Les notes gardées sur cet appareil restent (l'appelant propose de les effacer aussi). */
export async function supprimerCompte() {
  if (!NU.user) throw new Error('Tu n’es pas connecté.');
  const { auth, au, db, fs } = await charger(), uid = NU.user.uid;
  arreter();   // plus aucun envoi : rien ne doit réécrire ce qu'on efface
  const docs = await fs.getDocs(fs.collection(db, 'utilisateurs', uid, 'paquets'));
  for (let i = 0; i < docs.docs.length; i += 400) { const b = fs.writeBatch(db); docs.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
  await fs.deleteDoc(fs.doc(db, 'utilisateurs', uid, 'gouts', 'resume')).catch(() => { });
  const u = auth.currentUser;
  try { await u?.delete(); }
  catch (e) {   // Google exige une connexion récente pour supprimer un compte : on la redemande, une fois
    if (e.code !== 'auth/requires-recent-login') throw e;
    await au.reauthenticateWithPopup(u, new au.GoogleAuthProvider()); await u.delete();
  }
  store.set('app.nuage.connecte', null); store.set('app.nuage.miroir', null); store.set('app.nuage.supp', null); store.set('app.nuage.reg', null);
  NU.user = null; NU.etat = 'hors'; signal();
}
/** Télécharger mes données : un fichier JSON de tout ce que Sillons garde sur cet appareil (sans jetons ni caches). */
export function exporterDonnees() {
  const o = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i); if (!k?.startsWith('sillons.')) continue;
    if (/spTok|spVer|ghTok|token|cache|\.nuage\./i.test(k)) continue;   // jetons et caches recalculables : jamais exportés
    try { o[k.slice(8)] = JSON.parse(localStorage.getItem(k)); } catch { o[k.slice(8)] = localStorage.getItem(k); }
  }
  const b = new Blob([JSON.stringify({ app: 'Sillons', exporte: new Date().toISOString(), donnees: o }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'sillons-mes-donnees.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/** Au démarrage : on ne charge Firebase que si l'utilisateur s'est déjà connecté (ou revient d'une redirection). */
export async function initNuage() {
  if (!store.get('app.nuage.connecte', null) && !store.get('app.nuage.redirect', null)) { inviter(); return; }
  try {
    const { auth, au } = await charger();
    if (store.get('app.nuage.redirect', null)) { store.set('app.nuage.redirect', null); await au.getRedirectResult(auth).catch(e => { NU.err = message(e); signal(); }); }
  } catch (e) { NU.err = _t("connexion au compte impossible (") + message(e) + ')'; signal(); }
}

/** Invitation discrète : une fois, après quelques notes, si l'utilisateur n'est pas connecté (puis plus jamais s'il refuse). */
function inviter() {
  const n = store.get('app.nuage.invite', 0) || 0; if (n >= 2) return;
  setTimeout(() => {
    if (NU.user || Object.keys(R.rates).length < 5 || !store.get('app.guideVu', null)) return;
    store.set('app.nuage.invite', n + 1);
    toast(_t("Tes notes ne sont gardées que sur cet appareil. Connecte-toi pour les sauvegarder et les retrouver partout."), { ms: 9000, actions: [{ label: _t("Continuer avec Google"), u: true, fn: () => connecter() }, { label: _t("Plus tard"), fn: () => store.set('app.nuage.invite', 2) }] });
  }, 20000);
}

// ---------------- démarrage / arrêt de la synchro ----------------
async function demarrer(u) {
  if (NU.user?.uid === u.uid && stop) return;
  arreter();
  NU.user = { uid: u.uid, nom: u.displayName || '', email: u.email || '', photo: u.photoURL || '' }; NU.etat = 'synchro'; signal();
  store.set('app.nuage.connecte', Date.now());
  const { db, fs } = fb;
  col = fs.collection(db, 'utilisateurs', u.uid, 'paquets');
  try {
    // Une seule lecture du compte : le premier instantané de l'écoute en temps réel sert d'état initial (avant, une
    // lecture complète puis l'écoute relisaient tout : deux fois le quota de lectures de Firebase à chaque ouverture).
    let premier = true;
    stop = fs.onSnapshot(col, { includeMetadataChanges: true }, s => {
      if (premier) {
        if (s.metadata?.fromCache) return;      // on attend la réponse du serveur, pas le cache vide du démarrage
        premier = false; if (!col) return;
        distant = new Map((s.docs || []).map(d => [d.id, d.data()]));
        appliquer([...distant.entries()]);      // 1) ce que le compte a déjà, fusionné avec l'appareil (rien ne se perd)
        NU.etat = 'ok'; NU.at = Date.now(); NU.err = ''; signal();   // l'appareil est à jour : l'envoi se fait ensuite
        pousser();                               // 3) ce que l'appareil a de plus (documents modifiés seulement)
        resume(); return;
      }
      // 2) temps réel : seulement ce qui a vraiment changé ailleurs
      const ch = []; for (const c of s.docChanges()) {
        if (c.doc.metadata.hasPendingWrites || c.type === 'removed') continue;
        const d = c.doc.data(), id = c.doc.id; if (!d || norme(d) === norme(distant.get(id))) continue;   // déjà vu (1er instantané, écho)
        distant.set(id, d); recu.set(id, d); repris.add(id); ch.push([id, d]);
      }
      if (ch.length) { appliquer(ch); planifier(400); NU.at = Date.now(); if (NU.etat !== 'erreur') NU.etat = 'ok'; signal(); }
    }, e => { NU.etat = 'erreur'; NU.err = message(e); signal(); relancer(u, e); });
  } catch (e) { NU.etat = 'erreur'; NU.err = message(e); signal(); relancer(u, e); }
}
/** Erreur interne de Firestore (état corrompu) : on repart d'une instance neuve, une fois par minute au plus. */
let derniereRelance = 0;
async function relancer(u, e) {
  if (!/INTERNAL ASSERTION|Unexpected state/i.test(String(e?.message || e)) || Date.now() - derniereRelance < 60e3) return;
  derniereRelance = Date.now(); arreter();
  try { await fb.fs.terminate(fb.db); } catch {}
  try { fb.db = fb.fs.initializeFirestore(fb.app, { localCache: fb.fs.memoryLocalCache() }); } catch { try { fb.db = fb.fs.getFirestore(fb.app); } catch {} }
  setTimeout(() => demarrer(u), 500);
}
function arreter() { stop?.(); stop = null; col = null; distant = new Map(); }

// ---------------- local → documents ----------------
const net = e => { const o = {}; for (const [k, v] of Object.entries(e || {})) if (k !== 'preview' && v !== undefined) o[k] = v; return o; };
function documents() {
  flush();
  const D = {};
  for (let i = 0; i < N; i++) D['n' + String(i).padStart(2, '0')] = { rates: {}, dels: {} };
  for (const [k, e] of Object.entries(R.rates)) D[paquet(k)].rates[k] = net(e);
  for (const [k, t] of Object.entries(R.dels)) D[paquet(k)].dels[k] = t;
  D.suivis = { follows: R.follows, fdels: store.get('fdels', {}) };
  D.labo = { ccov: store.get('ccov', {}) };
  D.stars = { stars: store.get('stars', {}) };
  D.ren = { ren: store.get('ren', {}) };
  D.perso = perso();
  for (const k of Object.keys(LOURDS)) { const v = memLourds.get(k) ?? store.get(k, null); if (v != null) D[docLourd(k)] = { k, j: enJ(LOURDS[k](v, null)) }; }   // forme rangée : la même que celle d'une fusion
  return D;
}
// tables propres à la nouvelle appli : entrées datées + suppressions datées (supp)
const TABLES = { ia: () => store.get('app.ia', {}), excl_artists: () => store.get('app.excl', { artists: {}, genres: {} }).artists || {}, excl_genres: () => store.get('app.excl', { artists: {}, genres: {} }).genres || {}, passeport: () => store.get('app.passeport', {}) };
/** Une du jour : même une sur tous les appareils. Le jour le plus récent l’emporte ; pour un même jour, la une choisie
 * le plus tôt (sa date de synchro décroît avec l’heure du choix). */
const datUne = (v, now) => { const j = Date.parse(v?.jour || ''); if (!j || !v?.t) return now; return j + 864e5 - Math.min(864e5 - 1, Math.max(0, v.t - j)); };
const quand = e => e?.at ?? e?.dernier ?? e?.premier ?? 0;
function perso() {
  const miroir = store.get('app.nuage.miroir', {}), supp = store.get('app.nuage.supp', {}), now = Date.now(), out = {};
  for (const [t, get] of Object.entries(TABLES)) {
    const L = get(); out[t] = L;
    for (const k of miroir[t] || []) if (!(k in L)) supp[t + '|' + k] = Math.max(supp[t + '|' + k] || 0, now);
    miroir[t] = Object.keys(L);
  }
  const reg = store.get('app.nuage.reg', {});
  for (const k of REGLAGES) { const v = store.get(k, null); if (canon(v) !== canon(reg[k]?.v ?? null)) reg[k] = { v, at: k === 'app.auj.une' ? datUne(v, now) : now }; }
  store.set('app.nuage.miroir', miroir); store.set('app.nuage.supp', supp); store.set('app.nuage.reg', reg);
  // seulement les réglages que cette version suit : un réglage retiré (ex. ordre de la discographie) n'est plus envoyé, sinon
  // deux appareils gardaient chacun sa vieille valeur et se la renvoyaient sans fin
  for (const k of Object.keys(reg)) if (!REGLAGES.includes(k)) delete reg[k];
  out.reglages = Object.fromEntries(Object.entries(reg).map(([k, e]) => [k, { j: enJ(e.v), at: e.at || 0 }])); out.supp = supp; out.ailleurs = !ailleursLocal && distant.get('perso')?.ailleurs !== undefined ? distant.get('perso').ailleurs : enJ(store.get('app.ailleurs', null));   // station d'Ailleurs : renvoyée seulement si elle a changé ici (sinon on garde celle du compte : pas de ping-pong, même si les horloges diffèrent)
  return out;
}

// ---------------- documents → local ----------------
function appliquer(docs) {
  applique = true;
  try {
    const rem = { rates: {}, dels: {}, follows: {}, fdels: {}, ccov: {}, stars: {} };
    let ren = null, p = null;
    for (const [id, d] of docs) {
      if (/^n\d\d$/.test(id)) { Object.assign(rem.rates, d.rates || {}); Object.assign(rem.dels, d.dels || {}); }
      else if (id === 'suivis') { rem.follows = d.follows || {}; rem.fdels = d.fdels || {}; }
      else if (id === 'labo') rem.ccov = d.ccov || {};
      else if (id === 'stars') rem.stars = d.stars || {};
      else if (id === 'ren') ren = d.ren || null;
      else if (id === 'perso') p = d;
      else if (id.startsWith('x_') && LOURDS[d?.k]) { const loc = memLourds.get(d.k) ?? store.get(d.k, null), f = LOURDS[d.k](loc, deJ(d)); if (loc == null || canon(f) !== canon(LOURDS[d.k](loc, null))) { store.set(d.k, f); if (store.plein) memLourds.set(d.k, f); else memLourds.delete(d.k); emit('sync', d.k); } }
    }
    if (ren) rem.ren = ren;
    fusionner(rem);
    if (p) fusionPerso(p);
  } finally { applique = false; }
}
const plusRecent = (e, o, qe, qo) => qe > qo || (qe === qo && canon(e) > canon(o));   // à égalité : la même sur chaque appareil
function fusionPerso(p) {
  let ch = false;   // tables (IA, exclusions, passeport) : elles changent ce qui est proposé → 'rates'
  const supp = store.get('app.nuage.supp', {}), miroir = store.get('app.nuage.miroir', {});
  for (const [k, t] of Object.entries(p.supp || {})) if (t > (supp[k] || 0)) supp[k] = t;
  const tables = { ia: store.get('app.ia', {}), passeport: store.get('app.passeport', {}) }, ex = store.get('app.excl', { artists: {}, genres: {} });
  tables.excl_artists = ex.artists || {}; tables.excl_genres = ex.genres || {};
  for (const t of Object.keys(TABLES)) {
    const L = tables[t];
    for (const [k, e] of Object.entries(p[t] || {})) if (quand(e) > (supp[t + '|' + k] ?? -1) && (!(k in L) || plusRecent(e, L[k], quand(e), quand(L[k])))) { L[k] = e; ch = true; }
    for (const k of Object.keys(L)) { const s = supp[t + '|' + k]; if (s && s > quand(L[k])) { delete L[k]; ch = true; } }
    miroir[t] = Object.keys(L);
  }
  const reg = store.get('app.nuage.reg', {});
  for (const [k, e] of Object.entries(p.reglages || {})) if (REGLAGES.includes(k)) { const v = deJ(e); if (!reg[k] || plusRecent(v ?? null, reg[k].v ?? null, e?.at || 0, reg[k].at || 0)) { reg[k] = { v, at: e?.at || 0 }; if (canon(v ?? null) !== canon(store.get(k, null))) { store.set(k, v); emit('sync', k); } } }
  const ai = store.get('app.ailleurs', null);
  const pa = typeof p.ailleurs === 'string' ? deJ({ j: p.ailleurs }) : p.ailleurs;
  if (pa && (!ai || plusRecent(pa, ai, pa.at || 0, ai.at || 0))) store.set('app.ailleurs', pa);
  store.set('app.nuage.supp', supp); store.set('app.nuage.miroir', miroir); store.set('app.nuage.reg', reg);
  if (ch) {
    store.set('app.ia', tables.ia); store.set('app.passeport', tables.passeport); store.set('app.excl', { artists: tables.excl_artists, genres: tables.excl_genres });
    IA.toi = tables.ia; R.excl = { artists: tables.excl_artists, genres: tables.excl_genres };
    emit('rates', {});
  }
}

// ---------------- envoi ----------------
function pousser() {
  if (!col) return Promise.resolve();
  envoi = envoi.then(async () => {
    if (!col) return;
    const { db, fs } = fb, D = documents(), b = fs.writeBatch(db), avant = new Map();
    for (const [id, d] of Object.entries(D)) {
      const vide = /^n\d\d$/.test(id) && !Object.keys(d.rates).length && !Object.keys(d.dels).length;
      if (vide && !distant.has(id)) continue;
      if (norme(d) === norme(distant.get(id))) continue;   // rien de neuf : surtout ne pas renvoyer ce qu'on vient de recevoir
      b.set(fs.doc(col, id), d); avant.set(id, distant.get(id)); distant.set(id, d); surveiller(id, d);
    }
    if (!avant.size) return;
    NU.envoi = avant.size; signal();
    try { await b.commit(); if (avant.has('perso')) ailleursLocal = false; NU.at = Date.now(); if (NU.etat !== 'synchro') NU.etat = 'ok'; NU.err = ''; }
    catch (e) { NU.etat = 'erreur'; NU.err = message(e); for (const [id, d] of avant) if (d === undefined) distant.delete(id); else distant.set(id, d); }   // réessai : ces documents seulement
    NU.envoi = 0; signal();
  });
  return envoi;
}
const planifier = (ms = 1500) => { if (!col) return; clearTimeout(envoiT); envoiT = setTimeout(pousser, Date.now() < frein ? Math.max(ms, 30e3) : ms); };

// ---------------- garde-fou : deux appareils qui se renvoient sans fin le même document ----------------
// La même correction renvoyée 4 fois en une minute juste après avoir reçu le document d'un autre appareil (ping-pong) : on note ce qui change entre ce
// qu'on a reçu et ce qu'on renvoie (app.nuage.boucle, sur cet appareil seulement, pour comprendre la cause), et on
// ralentit les envois à un toutes les 30 s pendant 10 min (sinon le quota d'écritures du jour fond pour tout le monde).
const recu = new Map(), envois = new Map(), repris = new Set(), traces = []; let frein = 0;   // repris : reçu depuis notre dernier envoi
const lisJson = x => { try { return typeof x === 'string' ? JSON.parse(x) : x; } catch { return x; } };
function ecarts(a, b, pre = '', n = 0, out = []) {
  a = lisJson(a); b = lisJson(b);
  if (out.length >= 6 || canon(a ?? null) === canon(b ?? null)) return out;
  // listes : élément par élément (repérés par leur clé « k » quand elles en ont), pour voir quelle entrée diffère
  if (n < 5 && Array.isArray(a) && Array.isArray(b)) {
    const cle = (x, i) => (x && typeof x === 'object' && x.k) || '#' + i, A = new Map(a.map((x, i) => [cle(x, i), x])), B = new Map(b.map((x, i) => [cle(x, i), x]));
    if (canon([...A.keys()]) !== canon([...B.keys()])) out.push({ champ: (pre || '(tout)') + '[ordre]', recu: JSON.stringify([...A.keys()]).slice(0, 400), envoye: JSON.stringify([...B.keys()]).slice(0, 400) });
    for (const k of new Set([...A.keys(), ...B.keys()])) ecarts(A.get(k), B.get(k), (pre || '') + '[' + k + ']', n + 1, out);
    return out;
  }
  if (n < 5 && a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) ecarts(a[k], b[k], pre ? pre + '.' + k : k, n + 1, out);
  } else out.push({ champ: pre || '(tout)', recu: JSON.stringify(a ?? null).slice(0, 160), envoye: JSON.stringify(b ?? null).slice(0, 160) });
  return out;
}
function surveiller(id, d) {
  if (!repris.delete(id)) return;   // seuls comptent les renvois d'un document qu'un autre appareil vient d'envoyer
  // même correction renvoyée encore et encore (mêmes champs, mêmes valeurs, dates à part) : c'est un ping-pong ;
  // deux appareils qui changent chacun autre chose donnent des corrections différentes et ne comptent pas
  const ec = ecarts(recu.get(id), d), sig = id + JSON.stringify(ec.filter(e => !/(^|\.)at$/.test(e.champ)));
  const t = Date.now(), L = (envois.get(sig) || []).filter(x => t - x < 60e3); L.push(t); envois.set(sig, L);
  if (L.length < 4 || t < frein) return;
  frein = t + 10 * 60e3;
  // qui écrit sur cet appareil ? les données suivies écrites localement depuis une minute (hors réception)
  const ecr = {}; for (const [k, x] of traces) if (t - x < 60e3) ecr[k] = (ecr[k] || 0) + 1;
  const top = Object.entries(ecr).sort((a, b) => b[1] - a[1]).slice(0, 4);
  let taille = 0; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); taille += k.length + (localStorage.getItem(k) || '').length; } } catch { }
  const diag = { at: t, doc: id, ecarts: ec, ecritures: Object.fromEntries(top), stockage: { plein: !!store.plein, ko: Math.round(taille * 2 / 1024) } };
  store.set('app.nuage.boucle', diag); console.warn('Sillons · boucle de synchro', diag);
  toast(`${_t("Synchro : deux appareils se renvoient « {0}{1} ». Écrit ici en 1 min : {2}. Envois ralentis ; envoie une capture au créateur.", [id, diag.ecarts[0] ? ' · ' + diag.ecarts[0].champ : '', top.map(([k, n]) => `${k} ×${n}`).join(', ') || 'rien'])}`, { err: true, ms: 30000,
    actions: [{ label: _t("Copier le diagnostic"), u: true, fn: () => navigator.clipboard?.writeText(JSON.stringify({ v: VERSION_APP, ...diag }, null, 1)).then(() => toast(_t("Diagnostic copié : colle-le au créateur.")), () => toast(_t("Copie impossible sur cet appareil."), { err: true })) }] });
}
on('rates', () => { if (!applique) planifier(); });
on('follows', () => { if (!applique) planifier(); });
surEcriture(k => {
  if (applique || !SUIVIES.has(k)) return;
  traces.push([k, Date.now()]); if (traces.length > 400) traces.splice(0, 100);
  if (k === 'app.ailleurs') ailleursLocal = true;
  planifier();
});
addEventListener('pagehide', () => { if (col) { clearTimeout(envoiT); pousser(); } });

// ---------------- profil de goûts anonyme (pour le robot) ----------------
async function resume() {
  if (!col || Date.now() - (store.get('app.nuage.resumeAt', 0) || 0) < 864e5) return;
  const { G } = graines();
  const artistes = [...G.entries()].map(([k, o]) => [k, Math.round(o.w * 10) / 10, o.suivi ? 1 : 0]).sort((a, b) => b[1] - a[1]).slice(0, 500);
  try {
    const { db, fs } = fb;
    await fs.setDoc(fs.doc(db, 'utilisateurs', NU.user.uid, 'gouts', 'resume'), { version: 1, maj: Date.now(), artistes: artistes.map(([n, w, s]) => ({ n, w, s })) });
    store.set('app.nuage.resumeAt', Date.now());
  } catch { }
}
export const nuageActif = () => !!col;
export const synchroniserMaintenant = () => { if (col) return pousser(); };
