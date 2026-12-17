// Synchro automatique entre appareils, pour chaque utilisateur : compte Google (Firebase Authentication) et
// Firestore, dossier utilisateurs/{uid}/ uniquement (règles : app/outils/firestore.rules).
// - Sans connexion, rien ne change : tout reste local (le SDK n'est même pas chargé).
// - Données : les mêmes clés locales qu'avant (compatibles Labo). Les notes (des milliers d'entrées) sont découpées
//   en 32 paquets par hachage de la clé ; seuls les paquets modifiés sont réécrits, en un seul lot.
// - Fusion par entrée, « le plus récent gagne » (mêmes règles que mergeNotes du Labo, suppressions datées
//   comprises), dans les deux sens ; écoute en temps réel ; écritures mises en file hors ligne (cache IndexedDB).
// - Profil de goûts anonyme pour le robot : utilisateurs/{uid}/gouts/resume (artistes + poids, ni nom ni e-mail),
//   au plus une fois par jour.
import { firebaseConfig, SDK } from './firebase-config.js?v=2026.12.17-31';
import { store, surEcriture } from './store.js?v=2026.12.17-31';
import { on, emit } from './events.js?v=2026.12.17-31';
import { R, IA } from './rates.js?v=2026.12.17-31';
import { fusionner } from './synchro.js?v=2026.12.17-31';
import { graines } from './gouts.js?v=2026.12.17-31';
import { toast } from './ui/toast.js?v=2026.12.17-31';

const N = 32;
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const paquet = k => 'n' + String(hash(k) % N).padStart(2, '0');
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, y) => (o[y] = x[y], o), {}) : x);
// Règle : tout ce qui est propre à l'utilisateur est synchronisé entre ses appareils. Restent locaux seulement les secrets
// (jetons Spotify/GitHub), les caches recalculables (données Spotify, archives, Deezer) et la mécanique de la synchro.
const REGLAGES = ['app.auj.duree', 'app.auj.cacher', 'app.depart', 'app.source', 'app.auj.une',
  'app.auj.deplie', 'app.auj.lus', 'app.auj.premier', 'app.auj.trame', 'app.auj.vus', 'app.dem', 'app.dem.vu', 'app.dem.vus',
  'app.hier', 'app.hier.recent', 'app.guideVu', 'app.instHide', 'app.portraitHide', 'app.portraitOk', 'app.reduceMotion',
  'app.suggestionsVues', 'app.volume', 'autoLike', 'relSeen'];
// états plus lourds : un document chacun, fusionnés (jamais écrasés) pour ne rien perdre quand deux appareils servent en même temps
const NH_L = 10;
const LOURDS = {
  'app.listens': (a, b) => { const o = { ...(a || {}) }; for (const [k, n] of Object.entries(b || {})) o[k] = Math.max(o[k] || 0, n || 0); return o; },
  'app.auj.hist': (a, b) => { const j = { ...(a?.jours || {}) }; for (const [d, v] of Object.entries(b?.jours || {})) j[d] = { ...(j[d] || {}), ...v }; const garde = Object.keys(j).sort().slice(-3); return { ...(a || {}), jours: Object.fromEntries(garde.map(d => [d, j[d]])) }; },
  'app.lancements': (a, b) => {
    const m = new Map(); for (const e of [...(a?.L || []), ...(b?.L || [])]) { if (!e?.label) continue; const k = e.k || (e.world || 'profil') + ':' + e.label, o = m.get(k);
      if (!o) { m.set(k, { ...e }); continue; }
      const r = (e.at || 0) > (o.at || 0) ? { ...o, ...e } : { ...e, ...o }; r.n = Math.max(o.n || 0, e.n || 0); r.h = [...new Set([...(o.h || []), ...(e.h || [])])].sort((x, y) => y - x).slice(0, NH_L); m.set(k, r); }
    return { v: 1, L: [...m.values()].sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 14) };
  },
};
const docLourd = k => 'x_' + k.replace(/\./g, '_');
// Firestore refuse les tableaux imbriqués : les valeurs libres (réglages, états lourds, station d'Ailleurs) voyagent en JSON.
const enJ = v => JSON.stringify(v ?? null), deJ = e => e && typeof e.j === 'string' ? (() => { try { return JSON.parse(e.j); } catch { return null; } })() : e?.v;
const SUIVIES = new Set(['rates', 'dels', 'follows', 'fdels', 'ccov', 'stars', 'ren', 'app.ia', 'app.excl', 'app.passeport', 'app.ailleurs', ...REGLAGES, ...Object.keys(LOURDS)]);

export const NU = { user: null, etat: 'hors', err: '', at: 0 };
let fb = null, col = null, stop = null, distant = new Map(), envoiT = 0, applique = false, envoi = Promise.resolve();
const signal = () => emit('nuage', NU);

async function charger() {
  if (fb) return fb;
  const [a, au, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
  const app = a.initializeApp(firebaseConfig);
  const auth = au.getAuth(app);
  let db; try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) }); } catch { db = fs.getFirestore(app); }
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
const message = e => ({ 'auth/network-request-failed': 'pas de réseau', 'auth/unauthorized-domain': 'ce site n’est pas autorisé dans le projet Firebase', 'auth/popup-blocked': 'fenêtre de connexion bloquée par le navigateur' })[e?.code] || (e?.message || 'erreur inconnue').replace(/^Firebase: /, '');
export async function deconnecter() {
  try { const { auth, au } = await charger(); await au.signOut(auth); } catch { }
  store.set('app.nuage.connecte', null); arreter(); NU.user = null; NU.etat = 'hors'; signal();
}
/** Au démarrage : on ne charge Firebase que si l'utilisateur s'est déjà connecté (ou revient d'une redirection). */
export async function initNuage() {
  if (!store.get('app.nuage.connecte', null) && !store.get('app.nuage.redirect', null)) { inviter(); return; }
  try {
    const { auth, au } = await charger();
    if (store.get('app.nuage.redirect', null)) { store.set('app.nuage.redirect', null); await au.getRedirectResult(auth).catch(e => { NU.err = message(e); signal(); }); }
  } catch (e) { NU.err = 'connexion au compte impossible (' + message(e) + ')'; signal(); }
}

/** Invitation discrète : une fois, après quelques notes, si l'utilisateur n'est pas connecté (puis plus jamais s'il refuse). */
function inviter() {
  const n = store.get('app.nuage.invite', 0) || 0; if (n >= 2) return;
  setTimeout(() => {
    if (NU.user || Object.keys(R.rates).length < 5 || !store.get('app.guideVu', null)) return;
    store.set('app.nuage.invite', n + 1);
    toast('Connecte-toi pour retrouver tes notes sur tous tes appareils.', { ms: 9000, actions: [{ label: 'Continuer avec Google', u: true, fn: () => connecter() }, { label: 'Plus tard', fn: () => store.set('app.nuage.invite', 2) }] });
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
    const snap = await fs.getDocs(col);
    distant = new Map(snap.docs.map(d => [d.id, d.data()]));
    appliquer([...distant.entries()]);          // 1) ce que le compte a déjà, fusionné avec l'appareil (rien ne se perd)
    await pousser();                             // 2) ce que l'appareil a de plus
    stop = fs.onSnapshot(col, s => {            // 3) temps réel
      const ch = []; for (const c of s.docChanges()) { if (c.doc.metadata.hasPendingWrites) continue; const d = c.type === 'removed' ? null : c.doc.data(); if (d) { distant.set(c.doc.id, d); ch.push([c.doc.id, d]); } }
      if (ch.length) { appliquer(ch); planifier(400); }
      NU.etat = 'ok'; NU.at = Date.now(); signal();
    }, e => { NU.etat = 'erreur'; NU.err = message(e); signal(); });
    NU.etat = 'ok'; NU.at = Date.now(); NU.err = ''; signal();
    resume();
  } catch (e) { NU.etat = 'erreur'; NU.err = message(e); signal(); }
}
function arreter() { stop?.(); stop = null; col = null; distant = new Map(); }

// ---------------- local → documents ----------------
function documents() {
  flushLocal();
  const D = {};
  for (let i = 0; i < N; i++) D['n' + String(i).padStart(2, '0')] = { rates: {}, dels: {} };
  for (const [k, e] of Object.entries(R.rates)) { const { preview, ...rest } = e; D[paquet(k)].rates[k] = rest; }
  for (const [k, t] of Object.entries(R.dels)) D[paquet(k)].dels[k] = t;
  D.suivis = { follows: R.follows, fdels: store.get('fdels', {}) };
  D.labo = { ccov: store.get('ccov', {}) };
  D.stars = { stars: store.get('stars', {}) };
  D.ren = { ren: store.get('ren', {}) };
  D.perso = perso();
  for (const k of Object.keys(LOURDS)) { const v = store.get(k, null); if (v != null) D[docLourd(k)] = { k, j: enJ(v) }; }
  return D;
}
const flushLocal = () => { R.rates = store.get('rates', R.rates) || R.rates; };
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
  out.reglages = Object.fromEntries(Object.entries(reg).map(([k, e]) => [k, { j: enJ(e.v), at: e.at || 0 }])); out.supp = supp; out.ailleurs = enJ(store.get('app.ailleurs', null));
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
      else if (id.startsWith('x_') && LOURDS[d?.k]) { const loc = store.get(d.k, null), f = LOURDS[d.k](loc, deJ(d)); if (canon(f) !== canon(loc)) { store.set(d.k, f); emit('sync', d.k); } }
    }
    if (ren) rem.ren = ren;
    fusionner(rem);
    if (p) fusionPerso(p);
  } finally { applique = false; }
}
function fusionPerso(p) {
  let ch = false;
  const supp = store.get('app.nuage.supp', {}), miroir = store.get('app.nuage.miroir', {});
  for (const [k, t] of Object.entries(p.supp || {})) if (t > (supp[k] || 0)) supp[k] = t;
  const tables = { ia: store.get('app.ia', {}), passeport: store.get('app.passeport', {}) }, ex = store.get('app.excl', { artists: {}, genres: {} });
  tables.excl_artists = ex.artists || {}; tables.excl_genres = ex.genres || {};
  for (const t of Object.keys(TABLES)) {
    const L = tables[t];
    for (const [k, e] of Object.entries(p[t] || {})) if (quand(e) > Math.max(L[k] ? quand(L[k]) : -1, supp[t + '|' + k] || 0) && canon(e) !== canon(L[k])) { L[k] = e; ch = true; }
    for (const k of Object.keys(L)) { const s = supp[t + '|' + k]; if (s && s > quand(L[k])) { delete L[k]; ch = true; } }
    miroir[t] = Object.keys(L);
  }
  const reg = store.get('app.nuage.reg', {});
  for (const [k, e] of Object.entries(p.reglages || {})) if (REGLAGES.includes(k) && (e?.at || 0) > (reg[k]?.at || 0)) { const v = deJ(e); reg[k] = { v, at: e.at }; store.set(k, v); emit('sync', k); ch = true; }
  const ai = store.get('app.ailleurs', null);
  const pa = typeof p.ailleurs === 'string' ? deJ({ j: p.ailleurs }) : p.ailleurs;
  if (pa && (pa.at || 0) > (ai?.at || 0)) { store.set('app.ailleurs', pa); ch = true; }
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
    const { db, fs } = fb, D = documents(), b = fs.writeBatch(db); let n = 0;
    for (const [id, d] of Object.entries(D)) {
      const vide = /^n\d\d$/.test(id) && !Object.keys(d.rates).length && !Object.keys(d.dels).length;
      if (vide && !distant.has(id)) continue;
      if (canon(d) === canon(distant.get(id))) continue;
      b.set(fs.doc(col, id), d); distant.set(id, d); n++;
    }
    if (!n) return;
    try { await b.commit(); NU.at = Date.now(); NU.etat = 'ok'; NU.err = ''; }
    catch (e) { NU.etat = 'erreur'; NU.err = message(e); distant.clear(); }
    signal();
  });
  return envoi;
}
const planifier = (ms = 1500) => { if (!col) return; clearTimeout(envoiT); envoiT = setTimeout(pousser, ms); };
on('rates', () => { if (!applique) planifier(); });
on('follows', () => { if (!applique) planifier(); });
surEcriture(k => { if (!applique && SUIVIES.has(k)) planifier(); });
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
