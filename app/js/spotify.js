// Spotify : connexion PKCE, jeton partagé avec l'ancienne app (sillons.spTok), recherche des titres, lecture.
// Règles Spotify de février 2026 (comme l'ancienne app) : ajout aux titres likés par PUT /me/library?uris=…,
// ajout à une playlist par /playlists/{id}/items.
// La connexion part de /app/ mais l'adresse de retour enregistrée chez Spotify est la racine : on y envoie
// l'utilisateur avec state=app ; l'ancienne app échange le code puis renvoie vers app/.
import { store } from './store.js?v=2026.12.21-2';
import { norm } from './util.js?v=2026.12.21-2';
import { emit, on } from './events.js?v=2026.12.21-2';
import { dz } from './deezer.js?v=2026.12.21-2';
import { R, setLikes, getRate, isSpLiked, flush } from './rates.js?v=2026.12.21-2';
import { t as _t, LOC } from './i18n.js?v=2026.12.21-2';

const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing user-top-read user-read-recently-played user-library-read user-library-modify playlist-read-private playlist-modify-private playlist-modify-public user-follow-read user-follow-modify streaming user-read-email user-read-private';
const CID_DEFAULT = 'f39828c48f0e40f58ef7233e6df8d266';
const onLocal = location.origin === 'http://127.0.0.1:8888';
export const canSpotify = onLocal || location.protocol === 'https:';
/** Adresse de retour : la racine de Sillons (celle enregistrée dans l'appli Spotify). */
export const REDIRECT = onLocal ? 'http://127.0.0.1:8888/' : new URL('../', location.href).href.replace(/index\.html$/, '');
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const sp = { cid: store.get('spCid', '') || CID_DEFAULT, tok: store.get('spTok', null), map: store.get('spMap4', {}) };
export const spOn = () => !!(sp.tok && sp.tok.refresh);

export async function spLogin() {
  if (!canSpotify) throw new Error('La connexion Spotify fonctionne sur la version en ligne de Sillons.');
  flush(); sp.cid = store.get('spCid', '') || CID_DEFAULT;
  store.set('app.retourSp', Date.now());   // au retour, Sillons propose tes artistes à suivre (main.js)   // la clé a pu changer (assistant, autre appareil)
  const ver = b64u(crypto.getRandomValues(new Uint8Array(48))); store.set('spVer', ver);
  const ch = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
  location.href = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({ client_id: sp.cid, response_type: 'code', redirect_uri: REDIRECT, code_challenge_method: 'S256', code_challenge: ch, scope: SCOPES, state: 'app' });
}
async function token(body) {
  sp.cid = store.get('spCid', '') || CID_DEFAULT;
  const r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: sp.cid, ...body }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.error || _t("Connexion Spotify refusée"));
  sp.tok = { access: j.access_token, refresh: j.refresh_token || sp.tok?.refresh, exp: Date.now() + j.expires_in * 1000, scope: j.scope || sp.tok?.scope || '' }; store.set('spTok', sp.tok);
}
let refreshing = null;
async function access(force) {
  if (!spOn()) throw new Error('Spotify n\'est pas connecté');
  // un autre onglet (l'ancienne app) a pu rafraîchir le jeton entre-temps
  const t = store.get('spTok', null); if (t?.refresh && t.exp > (sp.tok.exp || 0)) sp.tok = t;
  if (force || Date.now() > sp.tok.exp - 60000) {
    refreshing ||= token({ grant_type: 'refresh_token', refresh_token: sp.tok.refresh }).finally(() => { refreshing = null; });
    try { await refreshing; } catch (e) { spLogout(); throw new Error('Session Spotify expirée : reconnecte-toi dans Profil › Comptes.'); }
  }
  return sp.tok.access;
}
export async function spApi(path, opt = {}, retry = true) {
  const t = await access();
  const r = await fetch('https://api.spotify.com/v1' + path, { method: opt.method || 'GET', body: opt.body ? JSON.stringify(opt.body) : undefined, headers: { Authorization: 'Bearer ' + t, ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
  if (r.status === 401 && retry) { await access(true); return spApi(path, opt, false); }
  if (r.status === 429 && retry) { await new Promise(s => setTimeout(s, Math.min(10, +(r.headers.get('Retry-After') || 2)) * 1000)); return spApi(path, opt, false); }
  const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch { }
  if (!r.ok) { const e = new Error(j?.error?.message || (("" + _t("Erreur Spotify") + " ") + r.status)); e.status = r.status; e.reason = j?.error?.reason; throw e; }
  return j;
}
export function spLogout() { sp.tok = null; store.set('spTok', null); emit('spotify', { on: false }); }

/** Message clair pour une erreur Spotify. */
export function spErrMsg(e) {
  if (e.status === 403 && e.reason === 'PREMIUM_REQUIRED') return _t("Spotify refuse : la lecture demande un compte Premium.");
  if (e.status === 403) return _t("Spotify refuse l'action : il faut un compte Premium autorisé sur l'appli Sillons.");
  if (e.status === 404) return _t("Spotify n’a pas répondu : ouvre l’appli Spotify, puis touche ▶ à nouveau.");
  return e.message || _t("Erreur Spotify");
}

// ---- retrouver le morceau sur Spotify, en vérifiant que c'est bien le bon (repris de l'ancienne app) ----
function good(tr, it) {
  const want = norm(it.title), got = norm(tr.name);
  const titleOk = want && got && (got === want || (() => { const w = new Set(want.split(' ')), g = got.split(' '); return g.filter(x => w.has(x)).length / Math.max(w.size, g.length) >= .6; })());
  const names = (tr.artists || []).map(a => norm(a.name)), ids = (tr.artists || []).map(a => a.id);
  const artistOk = (it.spArtist && ids.includes(it.spArtist)) || it.artists.some(a => { const n = norm(a); return n && names.some(x => x === n || x.includes(n) || n.includes(x)); });
  return titleOk && artistOk;
}
let mapT = null;
export async function spUri(it) {
  if (it.spUri !== undefined) return it.spUri;
  if (sp.map[it.key] !== undefined) { it.spUri = sp.map[it.key]; return it.spUri; }
  if (!it.isrc && it.dz) { try { const d = await dz('/track/' + it.dz, { prio: 0 }); it.isrc = d?.isrc || ''; } catch { } } // l'ISRC identifie l'enregistrement exact
  const a = it.artists[0] || '', t = it.title.replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ').trim();
  const tries = [it.isrc && `isrc:${it.isrc}`, `track:"${t}" artist:"${a}"`, `${a} ${t}`].filter(Boolean);
  let found = null;
  for (const q of tries) {
    const L = (await spApi('/search?type=track&limit=10&q=' + encodeURIComponent(q)))?.tracks?.items || [];
    found = q.startsWith('isrc:') ? (L[0] && good(L[0], it) ? L[0] : null) : (L.find(tr => norm(tr.name) === norm(it.title) && good(tr, it)) || L.find(tr => good(tr, it)));
    if (found) break;
  }
  it.spUri = found ? found.uri : null;
  if (it.spUri) { sp.map = { ...store.get('spMap4', {}), ...sp.map, [it.key]: it.spUri }; clearTimeout(mapT); mapT = setTimeout(() => store.set('spMap4', sp.map), 500); }
  return it.spUri;
}

// ---- « J'aime » dans Sillons → titres likés Spotify (si l'option de l'ancienne app « autoLike » est active) ----
on('like', async it => {
  if (!spOn() || !store.get('autoLike', true) || isSpLiked(it)) return;
  try {
    const u = await spUri(it); if (!u) return;
    await spApi('/me/library?uris=' + encodeURIComponent(u), { method: 'PUT' });
    const l = { key: 'sp' + u.split(':').pop(), uri: u, title: it.title, artists: it.artists, spArtist: it.spArtist || '', cover: it.cover || '', year: it.year || 0, added: Date.now() };
    setLikes([l, ...R.likes]);
    const e = getRate(it); if (e && !e.spUri) e.spUri = u;
  } catch (e) { console.warn('Like Spotify', e.message); }
});

// ---- profil Spotify (nom, photo) : même clé que l'ancienne app ----
export async function meRefresh() {
  if (!spOn()) return null; const m = store.get('spMe', null);
  if (m && Date.now() - m.at < 864e5) return m;
  try { const j = await spApi('/me'); const me = { name: j?.display_name || j?.id || '', img: (j?.images || []).sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '', at: Date.now() }; store.set('spMe', me); emit('spotify', { on: true }); return me; }
  catch { return m; }
}

// ---- synchronisation des titres likés Spotify (même format que l'ancienne app ; ils deviennent des J'aime) ----
export async function syncLikes() {
  if (!spOn()) return 0;
  let url = '/me/tracks?limit=50'; const all = [];
  while (url) {
    const j = await spApi(url);
    for (const x of j?.items || []) { const t = x.track; if (!t || !t.id) continue; const im = t.album?.images || [];
      all.push({ key: 'sp' + t.id, uri: t.uri, title: t.name, artists: (t.artists || []).map(a => a.name), spArtist: t.artists?.[0]?.id || '', cover: (im[1] || im[0])?.url || '', year: +(t.album?.release_date || '').slice(0, 4) || 0, added: Date.parse(x.added_at) || 0 }); }
    url = j?.next ? j.next.replace('https://api.spotify.com/v1', '') : null;
  }
  setLikes(all); store.set('spLikesAt', Date.now());
  let n = 0;
  // un like Spotify retiré ensuite dans Sillons (suppression datée, d'ici ou d'un autre appareil) ne revient pas, sauf s'il a été reliké depuis
  for (const l of all) { if (getRate(l) || (R.dels[l.key] || 0) >= (l.added || 1)) continue; R.rates[l.key] = { key: l.key, title: l.title, artists: l.artists, year: l.year, cover: l.cover, spUri: l.uri, spArtist: l.spArtist, r: 'like', at: l.added || Date.now(), src: 'spotify' }; n++; }
  if (n) { store.set('rates', R.rates); }
  emit('rates', {}); return n;
}

// ---- lecture sur l'appareil Spotify actif ----
export async function spDevices() { const d = await spApi('/me/player/devices'); return (d?.devices || []).filter(x => !x.is_restricted); }
export async function spPlayUris(uris, deviceId) {
  const go = (id, pos) => (spLog(("" + _t("commande lecture →") + " ") + (id === W.id ? 'navigateur' : id ? _t("autre appareil") : _t("appareil actif")) + ' · ' + uris.length + ' titres'), spApi('/me/player/play' + (id ? '?device_id=' + encodeURIComponent(id) : ''), { method: 'PUT', body: pos ? { uris, position_ms: pos } : { uris } }));
  if (!mobile) {
    // ordinateur : le lecteur intégré d'abord (jamais deux appareils qui se disputent le son)
    if (!W.id) emit('toast', { msg: _t("Préparation du lecteur Spotify…") });
    const web = await lecteurWeb();
    if (web && (!deviceId || deviceId === web)) {
      try { await go(web); return; }
      catch (e) {
        if (e.status !== 404) throw e;
        // page restée ouverte longtemps sans musique : Spotify a oublié le lecteur intégré sans prévenir (aucun « not_ready »).
        // On le reconnecte et on relance, au lieu de demander de recharger la page.
        const w2 = await relancerLecteurWeb();
        if (w2) { await go(w2); return; }
      }
    }
    try { await go(deviceId); return; } catch (e) { if (e.status !== 404) throw e; }
    const dev = (await spDevices().catch(() => []))[0];
    if (dev) { await go(dev.id); return; }
    const e = new Error(lecteurWebErreur() || _t("Le lecteur Spotify n’a pas démarré : recharge la page, ou ouvre l’appli Spotify.")); e.status = 0; throw e;
  }
  try { await go(deviceId); return; }
  catch (e) { if (e.status !== 404) throw e; }
  const dev = (await spDevices().catch(() => []))[0];
  if (dev) { await go(dev.id); return; }
  // téléphone : on lance l'appli Spotify, puis on reprend dès qu'elle apparaît
  await reveillerSpotify(uris, go);
}
/** Reconnecte le lecteur intégré (nouvel identifiant d'appareil) ; null s'il ne revient pas. */
async function relancerLecteurWeb() {
  spLog(_t("lecteur : oublié par Spotify, reconnexion"));
  W.id = null; W.pret = null; W.err = '';
  try { await W.player?.disconnect(); } catch { }
  return lecteurWeb();
}
/** À appeler pendant le geste de l'utilisateur (toucher ▶) : le navigateur autorise alors le son du lecteur intégré. */
export function preparerSon() { try { W.player?.activateElement?.(); } catch { } }

// ---- lecteur Spotify intégré (ordinateur, compte Premium) ----
const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const W = { id: null, player: null, pret: null, err: '', errAt: 0 };
/** Journal de diagnostic du lecteur Spotify (40 dernières lignes, sans jeton ni donnée personnelle). */
export const spJournal = [];
export function spLog(m) { spJournal.push(new Date().toLocaleTimeString(LOC) + ' ' + m); if (spJournal.length > 40) spJournal.shift(); }
const RAISONS = { auth: _t("Pour écouter Spotify directement dans Sillons, reconnecte Spotify une fois (Profil › Comptes)."), compte: _t("Le lecteur Spotify intégré demande un compte Premium."), init: _t("Ce navigateur ne peut pas faire tourner le lecteur Spotify intégré."), lent: _t("Le lecteur Spotify intégré met trop de temps à démarrer : réessaie dans un instant."), lecture: _t("Le lecteur Spotify intégré n’arrive pas à lire les titres : reconnecte Spotify (Profil › Comptes), ou ouvre l’appli Spotify.") };
export const lecteurWebErreur = () => W.err ? RAISONS[W.err] : '';
/** Identifiant d'appareil du lecteur intégré, ou null (téléphone, pas Premium, permission manquante…). */
export function lecteurWeb(attendre = 20000) {
  if (mobile || !spOn()) return Promise.resolve(null);
  if (W.err === 'auth') return Promise.resolve(null);
  // jeton obtenu sans la permission « streaming » (connexion antérieure) : le lecteur ne pourrait rien jouer
  const sc = (store.get('spTok', null) || sp.tok)?.scope;
  if (sc && !/\bstreaming\b/.test(sc)) { W.err = 'auth'; return Promise.resolve(null); }
  if (W.id) return Promise.resolve(W.id);
  if (W.err && W.err !== 'lent' && Date.now() - W.errAt < 6e5) return Promise.resolve(null);
  if (!W.pret) {
    W.pret = new Promise(res => {
      W.res = res;
      const echec = r => { spLog(("" + _t("lecteur : échec") + " ") + r); W.err = r; W.errAt = Date.now(); W.pret = null; res(null); };
      const creer = () => {
        if (W.player) { W.player.connect(); return; }
        const pl = new window.Spotify.Player({ name: _t("Sillons (navigateur)"), volume: Math.max(0, Math.min(1, store.get('app.volume', 0.8) ?? 0.8)), getOAuthToken: cb => access().then(cb).catch(() => cb('')) });
        W.player = pl;
        pl.addListener('ready', ({ device_id }) => { spLog(_t("lecteur : prêt")); if (W.err === 'auth') return; W.id = device_id; W.err = ''; emit('spotify', { on: true, web: true }); W.res?.(device_id); });
        pl.addListener('not_ready', () => { spLog(_t("lecteur : plus prêt")); W.id = null; });
        pl.addListener('autoplay_failed', () => { spLog(_t("lecteur : son bloqué par le navigateur")); emit('toast', { msg: _t("Le navigateur a bloqué le son : touche ▶ une fois."), err: true }); });
        pl.addListener('playback_error', ({ message }) => {
          spLog(_t("lecteur : erreur de lecture (") + message + ')');
          const n = Date.now(); W.errs = (W.errs || []).filter(t => n - t < 15000); W.errs.push(n);
          if (W.errs.length >= 3) { echec('lecture'); W.id = null; try { pl.pause(); pl.disconnect(); } catch { } emit('toast', { msg: RAISONS.lecture, err: true }); }
        });
        let dernier = '';
        pl.addListener('player_state_changed', st => { if (!st) { spLog(_t("lecteur : état vide")); return; } const t = st.track_window?.current_track; const l = (st.paused ? 'pause' : 'lecture') + ' · ' + (t ? t.name + ' — ' + (t.artists || []).map(a => a.name).join(', ') : '?') + ' · ' + Math.round((st.position || 0) / 1000) + ' s'; if (l.replace(/ · \d+ s$/, '') !== dernier) { dernier = l.replace(/ · \d+ s$/, ''); spLog(("" + _t("état :") + " ") + l); } });
        pl.addListener('account_error', () => echec('compte'));
        pl.addListener('initialization_error', () => echec('init'));
        pl.addListener('authentication_error', () => { echec('auth'); W.id = null; try { pl.disconnect(); } catch { } emit('toast', { msg: RAISONS.auth, err: true }); });
        pl.connect();
      };
      if (window.Spotify?.Player) creer();
      else if (!document.getElementById('spSdk')) { window.onSpotifyWebPlaybackSDKReady = creer; const sc = document.createElement('script'); sc.id = 'spSdk'; sc.src = 'https://sdk.scdn.co/spotify-player.js'; sc.onerror = () => echec('init'); document.head.appendChild(sc); }
    });
  }
  // on attend le lecteur au plus « attendre » ms, sans l'abandonner : s'il arrive plus tard, il servira au prochain titre
  return Promise.race([W.pret, new Promise(r => setTimeout(() => { if (!W.id && !W.err) { W.err = 'lent'; W.errAt = Date.now(); } r(W.id); }, attendre))]);
}
// retour sur la page après plus de 20 min : on reconnecte le lecteur intégré tout de suite, avant même le prochain ▶
let cache = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { cache = Date.now(); return; }
  if (!mobile && W.player && cache && Date.now() - cache > 20 * 6e4) {
    cache = 0;   // jamais pendant que la musique joue (onglet caché pendant l'écoute)
    W.player.getCurrentState().then(st => { if (!st || st.paused) return relancerLecteurWeb(); }).catch(() => { });
  }
});
// le navigateur n'autorise le son qu'après un geste : on « débloque » le lecteur au premier toucher
addEventListener('pointerdown', () => { try { W.player?.activateElement?.(); } catch { } }, { capture: true });
// sur ordinateur, on prépare le lecteur intégré dès que Spotify est connecté (il apparaît alors comme appareil)
if (!mobile) setTimeout(() => { if (spOn()) lecteurWeb(); }, 1500);

// ---- réveiller l'appli Spotify (téléphone, ou ordinateur sans lecteur intégré) ----
let attente = null;
async function reveillerSpotify(uris, go) {
  attente = { uris, go, at: Date.now() };
  emit('toast', { msg: _t("Ouverture de Spotify… la lecture démarre dès qu’il est prêt.") });
  const tr = String(uris[0] || '');
  // ouvrir l'appli sur le bon titre : elle commence à jouer, puis Sillons reprend la main sur la suite
  try { location.href = tr.startsWith('spotify:') ? tr : 'spotify:'; } catch { }
  const id = await chercherAppareil(25000);
  if (!id) { const e = new Error('Spotify ne s’est pas ouvert'); e.status = 404; throw e; }
  attente = null;
  // l'appli joue déjà le titre : on garde le même appareil et la même position, on y ajoute seulement la suite
  const st = await spApi('/me/player').catch(() => null);
  if (st?.device?.id === id && st?.item?.uri === tr) await go(id, st.progress_ms || 0);
  else await go(id);
}
async function chercherAppareil(ms) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    await new Promise(r => setTimeout(r, document.hidden ? 1500 : 1200));
    if (document.hidden) continue;
    const d = (await spDevices().catch(() => []))[0]; if (d) return d.id;
  }
  return null;
}
/** État complet du lecteur Spotify (appareil, titre, position), ou null si rien ne joue. */
export const spState = () => spApi('/me/player');


/** Volume Spotify : lecteur intégré directement, sinon l'appareil Spotify actif (envoi regroupé). */
let volT = 0;
export function spVolume(v) {
  if (W.player && W.id) { W.player.getCurrentState().then(st => { if (st) W.player.setVolume(v); else envoyer(); }).catch(envoyer); return; }
  envoyer();
  function envoyer() { clearTimeout(volT); volT = setTimeout(() => spApi('/me/player/volume?volume_percent=' + Math.round(v * 100), { method: 'PUT' }).catch(() => { }), 300); }
}

// ---- playlists de l'utilisateur ----
/** Les playlists Spotify de l'utilisateur (50 premières, les siennes et celles qu'il suit). */
export async function spPlaylists() {
  const out = []; let url = '/me/playlists?limit=50';
  for (let n = 0; url && n < 4; n++) { const j = await spApi(url); out.push(...(j?.items || []).filter(Boolean)); url = j?.next ? j.next.replace('https://api.spotify.com/v1', '') : null; }
  return out.map(p => ({ id: p.id, nom: p.name, n: p.items?.total ?? p.tracks?.total ?? 0, img: p.images?.[0]?.url || '', moi: p.owner?.id === store.get('spMe', null)?.id }));
}
/** Les titres d'une playlist, dans l'ordre, au format des titres de l'appli. */
export async function spPlaylistTitres(id, max = 300) {
  const out = []; let url = `/playlists/${id}/items?limit=100`;
  for (let n = 0; url && out.length < max; n++) {
    const j = await spApi(url);
    for (const x of j?.items || []) {
      const t = x?.item || x?.track; if (!t || t.type && t.type !== 'track' || !t.id) continue;
      const im = t.album?.images || [];
      out.push({ key: 'sp' + t.id, spUri: t.uri, title: t.name, artists: (t.artists || []).map(a => a.name), spArtist: t.artists?.[0]?.id || '', cover: (im[1] || im[0])?.url || '', year: +(t.album?.release_date || '').slice(0, 4) || 0, isrc: t.external_ids?.isrc || '' });
    }
    url = j?.next ? j.next.replace('https://api.spotify.com/v1', '') : null;
  }
  return out;
}
