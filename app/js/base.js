import { t as _t } from './i18n.js?v=2026.12.18-66';
// Base Spotify de Sillons : construite chaque jour par le robot (robot/spotify_robot.py) sur la branche « donnees »,
// lue en https://raw.githubusercontent.com/Stroopies/sillons/donnees/… (CORS ouvert). Format : robot/FORMAT.md.
//
// Principes :
//  - chargement paresseux : seuls les fichiers utiles sont lus (jamais toute la base) ;
//  - cache à deux niveaux : mémoire (session) + IndexedDB (fichier, date du passage du robot, date de lecture) ;
//  - « périmé mais utile » : un fichier d'un passage précédent est servi tout de suite s'il a moins de 12 h,
//    puis rafraîchi en arrière-plan ; hors ligne ou base injoignable, on sert la dernière copie connue ;
//  - aucune donnée de la base n'est écrite dans le code : tout vient des fichiers.
// API (voir la fin du fichier) : artistes (nom / id), case Hier pays × décennie, stock Ailleurs d'un pays,
// réseau et radios de Demain, classements, sorties, et conversion vers les pistes du lecteur (ids Deezer pré-trouvés).

export const BASE_URL = 'https://raw.githubusercontent.com/Stroopies/sillons/donnees/';
const DB = 'sillons-base', STORE = 'fichiers';
const FRESH_MS = 12 * 36e5, KEEP_MS = 10 * 864e5;

// ---------------- normalisation (identique au robot, FORMAT.md § 1) ----------------
export const normaliser = s => (s || '').normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Seau (fichier artistes/<seau>.json) d'un id d'artiste Spotify. */
export const seau = id => String([...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 256).padStart(3, '0');
const idOf = uri => String(uri || '').split(':').pop();

// ---------------- IndexedDB (silencieux si indisponible : navigation privée, quota…) ----------------
let dbP = null;
function db() {
  if (dbP) return dbP;
  dbP = new Promise(res => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'path' });
      r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null);
    } catch { res(null); }
  });
  return dbP;
}
async function idbGet(path) {
  const d = await db(); if (!d) return null;
  return new Promise(res => { try { const q = d.transaction(STORE).objectStore(STORE).get(path); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch { res(null); } });
}
async function idbPut(rec) {
  const d = await db(); if (!d) return;
  try { d.transaction(STORE, 'readwrite').objectStore(STORE).put(rec); } catch { }
}
/** Ménage : on oublie les fichiers non relus depuis 10 jours. */
async function idbPrune() {
  const d = await db(); if (!d) return;
  try {
    const st = d.transaction(STORE, 'readwrite').objectStore(STORE), q = st.openCursor();
    q.onsuccess = () => { const c = q.result; if (!c) return; if (Date.now() - (c.value.at || 0) > KEEP_MS) c.delete(); c.continue(); };
  } catch { }
}

// ---------------- état du dernier passage du robot ----------------
const mem = new Map(), inflight = new Map();
export const etat = { gen: null, date: null, ok: null, erreur: null };
let metaP = null;
/** meta.json : lu une fois par session (sans cache HTTP), sinon dernière copie connue. */
export function meta() {
  if (metaP) return metaP;
  metaP = (async () => {
    try {
      const r = await fetch(BASE_URL + 'meta.json?t=' + Math.floor(Date.now() / 6e4), { cache: 'no-store' });
      if (!r.ok) throw new Error('base ' + r.status);
      const m = await r.json(); etat.gen = m.genere_le; etat.date = m.date; etat.ok = true;
      idbPut({ path: 'meta.json', gen: m.genere_le, at: Date.now(), data: m });
      return m;
    } catch (e) {
      const c = await idbGet('meta.json'); etat.ok = false; etat.erreur = e.message;
      if (c) { etat.gen = c.gen; etat.date = c.data?.date; return c.data; }
      return null;
    }
  })();
  setTimeout(idbPrune, 20000);
  return metaP;
}

async function download(path, gen) {
  const r = await fetch(BASE_URL + path + (gen ? '?v=' + encodeURIComponent(gen) : ''));
  if (!r.ok) { const e = new Error(("" + _t("Base :") + " ") + path + ' ' + r.status); e.status = r.status; throw e; }
  const data = await r.json();
  mem.set(path, data); idbPut({ path, gen, at: Date.now(), data });
  return data;
}
/**
 * Lit un fichier de la base (chemin relatif, ex. « hier/fr/1980.json »).
 * Renvoie null si le fichier n'existe pas (404) ou si la base est injoignable sans copie locale.
 */
export function get(path, { strict = false } = {}) {
  if (mem.has(path)) return Promise.resolve(mem.get(path));
  if (inflight.has(path)) return inflight.get(path);
  const p = (async () => {
    const [m, c] = await Promise.all([meta(), idbGet(path)]);
    const gen = m?.genere_le || null;
    if (c && (c.gen === gen || !gen)) { mem.set(path, c.data); return c.data; }
    if (c && !strict && Date.now() - c.at < FRESH_MS) { // copie d'un passage précédent : servie tout de suite, rafraîchie en fond
      mem.set(path, c.data); download(path, gen).catch(() => { }); return c.data;
    }
    try { return await download(path, gen); }
    catch (e) { if (c) { mem.set(path, c.data); return c.data; } if (e.status === 404) return null; throw e; }
  })().finally(() => inflight.delete(path));
  inflight.set(path, p);
  return p;
}
/** Lecture qui ne lève jamais : null en cas de problème. */
export const safe = (path, o) => get(path, o).catch(() => null);
/** Fichier déjà en mémoire (aucune requête), ou undefined. */
export const peek = path => mem.get(path);
/** Libère la copie en mémoire d'un gros fichier lu une seule fois (la copie IndexedDB reste). */
export const oublier = path => { mem.delete(path); };

// ---------------- artistes ----------------
export const index = () => safe('artistes/index.json');
/** [id, auditeurs, seau] de l'artiste le plus écouté portant ce nom, ou null. */
export async function idParNom(nom) {
  const ix = await index(); return ix?.noms?.[normaliser(nom)]?.[0] || null;
}
/** Fiche d'un artiste (par id ou uri Spotify), ou null si pas encore dans la base. */
export async function artiste(idOuUri) {
  const id = idOf(idOuUri); if (!id) return null;
  const f = await safe(`artistes/${seau(id)}.json`);
  const a = f?.artistes?.[id]; return a ? { id, ...a } : null;
}
/** Fiche d'un artiste à partir de son nom (Deezer, notes…). */
export async function artisteParNom(nom) { const r = await idParNom(nom); return r ? artiste(r[0]) : null; }
/** Plusieurs fiches à la fois, en limitant le nombre de seaux (fichiers) lus. */
export async function artistes(ids, { maxSeaux = 8 } = {}) {
  const by = new Map();
  for (const id of ids.map(idOf)) { const s = seau(id); if (!by.has(s)) by.set(s, []); by.get(s).push(id); }
  const order = [...by.keys()].sort((a, b) => (mem.has(`artistes/${b}.json`) - mem.has(`artistes/${a}.json`))).slice(0, maxSeaux);
  const out = new Map();
  await Promise.all(order.map(async s => { const f = await safe(`artistes/${s}.json`); for (const id of by.get(s)) { const a = f?.artistes?.[id]; if (a) out.set(id, { id, ...a }); } }));
  return out;
}

// ---------------- fichiers compacts (compact/, FORMAT.md § 7 bis) ----------------
// Les numéros k changent à chaque passage : tous les fichiers compacts doivent venir du MÊME passage
// (lecture « stricte » : jamais une copie d'un passage précédent tant que le réseau répond), et on ne stocke jamais k.
export const TRANCHES = ['e', 'd', 'c', 'b', 'a']; // des plus écoutés aux plus confidentiels
const strictGet = path => safe('compact/' + path, { strict: true });
export const compactIndex = () => strictGet('index.json');
export const compactIds = () => strictGet('ids.json');
/** Tranche d'artistes : { artistes: [[k, nom, nom_norm, auditeurs, tendance, abonnes, distance, image, proches(k)]] } */
export const compactTranche = t => strictGet(t + '.json');
/** Titres phares d'une tranche : Map k → [[titre, id Spotify, écoutes, id Deezer?], …] */
const titresMem = new Map();
export async function compactTitres(t) {
  const f = await strictGet(t + '-titres.json'); if (!f) return null;
  if (titresMem.get(t)?.f !== f) titresMem.set(t, { f, m: new Map(f.titres) });
  return titresMem.get(t).m;
}
/** Le format compact est-il publié (et cohérent avec meta.json) ? */
export async function compactDispo() {
  const [m, ix] = await Promise.all([meta(), compactIndex()]);
  return !!(ix?.tranches && (!m?.genere_le || !ix.genere_le || ix.genere_le === m.genere_le));
}
/** Objet artiste lisible depuis une ligne compacte. */
export function compactArtiste(row, ids, ix) {
  const [k, nom, nn, aud, tend, ab, dist, img, proches] = row;
  return { k, id: ids?.ids?.[k]?.[0] || null, nom, nom_norm: nn, auditeurs: aud, tendance: tend, abonnes: ab, distance: dist, image: img ? (ix?.prefixe_image || 'https://i.scdn.co/image/') + img : null, proches: proches || [] };
}
/**
 * Cherche des artistes par nom normalisé dans les tranches, des plus écoutées aux plus confidentielles,
 * en s'arrêtant dès que tous sont trouvés (on ne charge que les tranches utiles). Renvoie Map nom_norm → { row, t }.
 */
export async function compactParNoms(noms, { max = 3 } = {}) {
  const want = new Set(noms.map(normaliser).filter(Boolean)), out = new Map();
  for (const t of TRANCHES.slice(0, max)) {
    if (out.size >= want.size) break;
    const f = await compactTranche(t); if (!f) return null;
    for (const r of f.artistes) if (want.has(r[2]) && !out.has(r[2])) out.set(r[2], { row: r, t });
  }
  return out;
}
/** Lignes compactes de plusieurs k, en ne lisant que les tranches concernées. Map k → { row, t }. */
export async function compactParK(ks, ids) {
  const by = new Map();
  for (const k of ks) { const t = ids?.ids?.[k]?.[1]; if (!t) continue; if (!by.has(t)) by.set(t, new Set()); by.get(t).add(k); }
  const out = new Map();
  await Promise.all([...by].map(async ([t, set]) => { const f = await compactTranche(t); for (const r of f?.artistes || []) if (set.has(r[0])) out.set(r[0], { row: r, t }); }));
  return out;
}
/** Piste du lecteur depuis un titre compact [titre, id, écoutes, deezer?] et son artiste. */
export const pisteCompact = (tt, art) => piste({ titre: tt[0], id: tt[1], ecoutes: tt[2], deezer: tt[3], artistes: [[art.id || '', art.nom]] });
/** Demain (préparé) : artistes compacts filtrés par distance et abonnés, avec leurs titres. */
export async function reseauCompact({ dmin = 1, dmax = 3, abonnesMax = 30000, tranches = ['a', 'b'] } = {}) {
  const [ix, ids] = await Promise.all([compactIndex(), compactIds()]); if (!ix || !ids) return null;
  const out = [];
  for (const t of tranches) {
    const [f, T] = await Promise.all([compactTranche(t), compactTitres(t)]);
    for (const r of f?.artistes || []) if (r[6] != null && r[6] >= dmin && r[6] <= dmax && (r[5] ?? 0) < abonnesMax) out.push({ ...compactArtiste(r, ids, ix), titres: T?.get(r[0]) || [] });
  }
  return out;
}

// ---------------- Hier ----------------
export const hierIndex = () => safe('hier/index.json');
/** Code ISO (fr, us…) d'un pays de l'ancienne appli (identifiant Wikidata Q…). */
export async function isoDe(q) {
  const ix = await hierIndex(); if (!ix) return null;
  return Object.entries(ix.pays || {}).find(([, p]) => p.wikidata === q)?.[0] || null;
}
/** Nombre de titres d'une case (sans requête si l'index est déjà chargé), ou null. */
export function caseConnue(q, dec) {
  const ix = mem.get('hier/index.json'); if (!ix) return null;
  const p = Object.values(ix.pays || {}).find(x => x.wikidata === q); return p ? (p.cases?.[dec] ?? 0) : 0;
}
/** Titres (format compact) d'une case pays × décennie, les plus écoutés d'abord. [] si la case est vide. */
export async function hierCase(iso, dec) {
  const ix = await hierIndex(); if (!ix?.pays?.[iso] || !(ix.pays[iso].cases?.[dec] > 0)) return [];
  return (await safe(`hier/${iso}/${dec}.json`))?.titres || [];
}

// ---------------- Ailleurs, Aujourd'hui, Demain (préparés pour les prochains mondes) ----------------
export const ailleursIndex = () => safe('ailleurs/index.json');
/** Stock d'une station d'Ailleurs : { pays, nom, wikidata, playlists, titres }. */
export const ailleurs = iso => safe(`ailleurs/${iso}.json`);
/** Tous les classements (Top 50 + Viral 50). Gros fichier (~1,6 Mo) : seulement quand il le faut. */
export const classements = () => safe('charts.json');
/** Top 50 d'un pays (iso, « global » = Monde, ou Q Wikidata). */
export async function top50(pays = 'global') {
  const c = await classements(); if (!c) return null;
  return /^Q\d+$/.test(pays) ? Object.values(c.pays || {}).find(p => p.wikidata === pays) || null : c.pays?.[pays] || null;
}
/** Sorties des 60 derniers jours (plus récentes d'abord). */
export const sorties = () => safe('releases.json');
/** Réseau des artistes reliés aux goûts perso : { perso, artistes: [[id, nom, auditeurs, abonnés, distance, seau]] }. */
export const reseau = () => safe('demain/reseau.json');
/** Radios Spotify des artistes perso. */
export const radios = () => safe('demain/radios.json');
/** Artistes du réseau à une distance et sous une notoriété données (ex. pépites : distance 2-3, < 30 000 abonnés). */
export async function reseauFiltre({ dmin = 0, dmax = 5, abonnesMax = Infinity, abonnesMin = 0 } = {}) {
  const r = await reseau(); if (!r) return [];
  return r.artistes.filter(a => a[4] >= dmin && a[4] <= dmax && (a[3] ?? 0) < abonnesMax && (a[3] ?? 0) >= abonnesMin);
}

// ---------------- pistes du lecteur ----------------
/** Écoutes lisibles : « 464 M », « 12 k ». */
export const ecoutesTxt = n => n == null ? '' : n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',').replace(',0', '') + (" " + _t("Md") + "") : n >= 1e6 ? Math.round(n / 1e6) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : String(n);
/**
 * Titre de la base → piste du lecteur. Clé « dz<id> » si l'id Deezer est connu (mêmes clés de notes que les
 * titres Deezer), sinon « sp<id> » (mêmes clés que les likes Spotify). L'extrait sera demandé à Deezer par son id
 * au moment de jouer ; en mode Spotify, l'uri sert directement.
 */
/** Titre lisible : sans « - Remastered 2004 », « - Original Version 1983 », « [feat. …] » (le titre Spotify complet reste pour la recherche). */
export const titreLisible = t => String(t || '').replace(/\s+-\s+[^-]*\b(remaster\w*|remasteris\w*|version|mono|st[ée]r[ée]o|live|edit|mix|enregistr\w*)\b.*$/i, '').replace(/\s*[\(\[](feat|ft|with)\.?\s[^\)\]]*[\)\]]/gi, '').trim() || String(t || '');
export function piste(t, { artistes: arts, annee } = {}) {
  const A = arts || (t.artistes || []).map(a => a[1]);
  const it = {
    key: t.deezer ? 'dz' + t.deezer : 'sp' + t.id, title: titreLisible(t.titre || t.nom || ''), artists: A.filter(Boolean),
    spUri: 'spotify:track:' + idOf(t.id || t.uri), spArtist: t.artistes?.[0]?.[0] || '', cover: t.pochette || '', preview: '',
    ecoutes: t.ecoutes ?? null,
  };
  if (t.deezer) it.dz = t.deezer;
  const y = t.annee ?? annee; if (y) it.year = y;
  return it;
}
/** Titre phare d'une fiche d'artiste → piste. */
export const pisteTop = (fiche, t) => piste({ ...t, artistes: [[fiche.id, fiche.nom], ...(t.avec || [])] });
/** Titre d'un classement (charts.json, uris complètes) → piste. */
export const pisteClassement = t => piste({ titre: t.titre, id: idOf(t.uri), artistes: (t.artistes || []).map(a => [idOf(a.uri), a.nom]), ecoutes: t.ecoutes, pochette: t.pochette, deezer: t.deezer });
