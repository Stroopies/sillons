// Synchro des notes entre appareils : la même que le Labo (index.html racine), par un dépôt GitHub privé de
// l'utilisateur. Fichier notes.json (API Contents), mêmes clés locales (sillons.ghRepo, sillons.ghToken), même
// contenu ({app:'Sillons',version:2,savedAt,rates,dels,follows,fdels,ccov,stars,ren}) et mêmes règles de fusion
// (pour chaque entrée, la plus récente gagne : note ou suppression datée). Les champs dont la nouvelle appli ne se
// sert pas (ccov, stars, ren) sont relus et réécrits tels quels ; les liens d'extraits (preview) ne sont jamais écrits.
// La clé n'est envoyée qu'à api.github.com, jamais affichée ni écrite dans la console.
import { store } from './store.js?v=2026.12.18-46';
import { on, emit } from './events.js?v=2026.12.18-46';
import { R, reindex, flush } from './rates.js?v=2026.12.18-46';
import { t as _t } from './i18n.js?v=2026.12.18-46';

export const gh = { repo: store.get('ghRepo', ''), token: store.get('ghToken', ''), sha: null };
export const S = { ok: false, err: '', at: 0, busy: false };
export const ghOn = () => !!(gh.repo && gh.token);
const API = 'https://api.github.com/repos/';
let saveT = 0, saving = Promise.resolve(), lastPull = 0, fusion = false;

const loc = () => ({ fdels: store.get('fdels', {}), ccov: store.get('ccov', {}), stars: store.get('stars', {}), ren: store.get('ren', {}) });
function payload() {
  flush();
  const rates = {}; for (const [k, e] of Object.entries(R.rates)) { const { preview, ...rest } = e; rates[k] = rest; }
  const L = loc();
  return { app: 'Sillons', version: 2, savedAt: Date.now(), rates, dels: R.dels, follows: R.follows, fdels: L.fdels, ccov: L.ccov, stars: L.stars, ren: L.ren };
}
/** JSON aux clés triées : deux appareils qui ont la même valeur obtiennent exactement la même chaîne. */
export const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, y) => (o[y] = x[y], o), {}) : x);
const sansP = e => { if (!e || typeof e !== 'object') return e; const { preview, ...r } = e; return r; };
/** e (distant) l'emporte sur o (local) : plus récent ; à date égale, la version canonique la plus grande (sans l'extrait),
 *  pour que tous les appareils gardent la même et n'aient plus rien à se renvoyer. */
export const gagne = (e, o) => { const a = e?.at || 0, b = o?.at || 0; return a > b || (a === b && !!o && canon(sansP(e)) > canon(sansP(o))); };
/** Fusion (reprise de mergeNotes du Labo) : renvoie true si quelque chose a changé ici. */
export function fusionner(rem) {
  let changed = false, folChanged = false;
  const L = loc(), RT = R.rates, D = R.dels, F0 = R.follows, FD0 = L.fdels;
  for (const [k, e] of Object.entries(rem.rates || {})) if ((e.at || 0) > (D[k] || 0) && (!RT[k] || gagne(e, RT[k]))) { RT[k] = e; delete D[k]; changed = true; }
  for (const [k, t] of Object.entries(rem.dels || {})) if (t > (D[k] || 0) && t > (RT[k]?.at || 0)) { if (RT[k]) { delete RT[k]; changed = true; } D[k] = t; }
  for (const [k, e] of Object.entries(rem.ccov || {})) if (!L.ccov[k] || gagne(e, L.ccov[k])) { L.ccov[k] = e; changed = true; }
  for (const [k, e] of Object.entries(rem.follows || {})) if ((e.at || 0) > (FD0[k] || 0) && (!F0[k] || gagne(e, F0[k]))) { F0[k] = e; delete FD0[k]; changed = folChanged = true; }
  for (const [k, t] of Object.entries(rem.fdels || {})) if (t > (FD0[k] || 0) && t > (F0[k]?.at || 0)) { if (F0[k]) { delete F0[k]; changed = folChanged = true; } FD0[k] = t; }
  for (const [k, e] of Object.entries(rem.stars || {})) if (!L.stars[k] || gagne(e, L.stars[k])) { L.stars[k] = e; changed = true; }
  if (rem.ren) {
    const a = L.ren, b = rem.ren;
    if (b.id && (b.at || 0) > (a.at || 0)) { a.id = b.id; a.name = b.name; a.at = b.at; changed = true; }
    if (b.backup && (b.backup.at || 0) > (a.backup?.at || 0)) { a.backup = b.backup; changed = true; }
    if ((b.doneAt || 0) > (a.doneAt || 0)) { a.doneAt = b.doneAt; changed = true; }
    a.added = a.added || {}; for (const [u, t] of Object.entries(b.added || {})) if (!a.added[u] || t < a.added[u]) { a.added[u] = t; changed = true; }
    if (b.famId && (b.famAt || 0) > (a.famAt || 0)) { a.famId = b.famId; a.famAt = b.famAt; changed = true; }
    if (b.famCfg && (b.famCfg.at || 0) > (a.famCfg?.at || 0)) { a.famCfg = b.famCfg; changed = true; }
    if ((b.famDone || 0) > (a.famDone || 0)) { a.famDone = b.famDone; changed = true; }
    a.famX = a.famX || {}; for (const [u, e] of Object.entries(b.famX || {})) if ((e.at || 0) > (a.famX[u]?.at || 0)) { a.famX[u] = e; changed = true; }
  }
  if (changed) {
    store.set('rates', RT); store.set('dels', D); store.set('follows', F0); store.set('fdels', FD0);
    store.set('ccov', L.ccov); store.set('stars', L.stars); store.set('ren', L.ren);
    reindex(); fusion = true; emit('rates', {}); if (folChanged) emit('follows', {}); fusion = false;
  }
  return changed;
}

// ---------------- GitHub ----------------
const b64enc = str => { const by = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < by.length; i += 0x8000) bin += String.fromCharCode(...by.subarray(i, i + 0x8000)); return btoa(bin); };
const b64dec = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));
const ghErr = st => new Error(st === 401 ? _t("clé GitHub refusée ou expirée") : st === 403 ? _t("la clé n’a pas le droit d’écrire (Contents : Read and write)") : st === 404 ? _t("dépôt introuvable, ou la clé n’y a pas accès") : ("" + _t("erreur GitHub") + " ") + st);
const ghFetch = (url, opt = {}) => fetch(API + gh.repo + url, { ...opt, cache: 'no-store', headers: { Authorization: 'Bearer ' + gh.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(opt.headers || {}) } });
async function ghGet() {
  const r = await ghFetch('/contents/notes.json');
  if (r.status === 404) { gh.sha = null; return null; }
  if (!r.ok) throw ghErr(r.status);
  const j = await r.json(); gh.sha = j.sha;
  if (j.content && j.encoding === 'base64') return JSON.parse(b64dec(j.content));
  const r2 = await ghFetch('/contents/notes.json', { headers: { Accept: 'application/vnd.github.raw+json' } });   // fichier > 1 Mo
  if (!r2.ok) throw ghErr(r2.status); return JSON.parse(await r2.text());
}
async function ghPut(retry = true) {
  const r = await ghFetch('/contents/notes.json', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: _t("Sillons : notes mises à jour"), content: b64enc(JSON.stringify(payload())), ...(gh.sha ? { sha: gh.sha } : {}) }) });
  if ((r.status === 409 || r.status === 422) && retry) { const rem = await ghGet(); if (rem) fusionner(rem); return ghPut(false); }   // modifié ailleurs entre-temps
  if (!r.ok) throw ghErr(r.status);
  gh.sha = (await r.json()).content?.sha || null;
}
const etat = () => emit('synchro', S);
/** Envoi (différé, à la file) de l'état local. */
export function envoyer() {
  if (!ghOn()) return Promise.resolve();
  saving = saving.then(async () => {
    S.busy = true; etat();
    try { await ghPut(); S.ok = true; S.err = ''; S.at = Date.now(); }
    catch (e) { S.ok = false; S.err = e.message; }
    S.busy = false; etat();
  });
  return saving;
}
/** Tirage : lit notes.json, fusionne, puis renvoie si l'état local diffère. */
export async function tirer() {
  if (!ghOn()) return;
  lastPull = Date.now(); S.busy = true; etat();
  try {
    const rem = await ghGet();
    if (rem) fusionner(rem);
    S.ok = true; S.err = ''; S.at = Date.now();
    const p = payload(), same = rem && JSON.stringify({ r: rem.rates, d: rem.dels || {}, f: rem.follows || {}, fd: rem.fdels || {}, o: rem.ccov || {}, s: rem.stars || {}, n: rem.ren || {} }) === JSON.stringify({ r: p.rates, d: p.dels, f: p.follows, fd: p.fdels, o: p.ccov, s: p.stars, n: p.ren });
    S.busy = false; etat();
    if (!same && (Object.keys(R.rates).length || rem)) await envoyer();
  } catch (e) { S.ok = false; S.err = e.message; S.busy = false; etat(); }
}
const planifier = () => { if (fusion || !ghOn()) return; clearTimeout(saveT); saveT = setTimeout(envoyer, 2500); };
on('rates', planifier); on('follows', planifier);
document.addEventListener('visibilitychange', () => { if (!document.hidden && ghOn() && Date.now() - lastPull > 30000) tirer(); });

/** Connexion (depuis Profil) : vérifie le dépôt, enregistre, synchronise. Renvoie un message. */
export async function connecter(repo, token) {
  repo = String(repo || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Écris le dépôt sous la forme pseudo/nom, par exemple gaylor/sillons-notes.');
  token = String(token || '').trim() || (repo === gh.repo ? gh.token : '');
  if (!token) throw new Error('Colle ta clé d’accès GitHub.');
  const r = await fetch(API + repo, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (!r.ok) throw ghErr(r.status);
  const j = await r.json();
  gh.repo = repo; gh.token = token; gh.sha = null; store.set('ghRepo', repo); store.set('ghToken', token);
  await tirer(); await saving;
  if (!S.ok) throw new Error(S.err);
  return `${_t("Connecté à {0}. {1} notes synchronisées.", [repo, Object.keys(R.rates).length])}` + (j.private ? '' : (" " + _t("Attention : ce dépôt est public, tes notes y sont visibles par tous.") + ""));
}
export function desactiver() { gh.repo = ''; gh.token = ''; gh.sha = null; store.set('ghRepo', null); store.set('ghToken', null); S.ok = false; S.err = ''; S.at = 0; etat(); }
/** Démarrage : tirage si la synchro est configurée sur cet appareil (par l'appli ou par le Labo). */
export function initSynchro() { if (ghOn()) tirer(); }
