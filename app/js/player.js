// Lecteur commun : une file de titres, deux sources.
// - « 30 s » : extraits Deezer dans un élément <audio>, enchaînement automatique ;
// - « Spotify » : on pilote l'appareil Spotify actif (titres entiers, compte Premium), comme l'ancienne app.
// La source par défaut se règle dans Profil › Écoute (sillons.app.source) ; le plein écran la change pour la session.
import { store, session } from './store.js?v=2026.12.21-4';
import { emit, on } from './events.js?v=2026.12.21-4';
import { freshPreview, genreOf } from './deezer.js?v=2026.12.21-4';
import { getRate, isExcludedArtist, hasGenreExcl, isExcludedGenre, alreadyKnown } from './rates.js?v=2026.12.21-4';
import { keysOf } from './util.js?v=2026.12.21-4';
import { spOn, spUri, spPlayUris, spApi, spState, spErrMsg, preparerSon, spLog, spVolume } from './spotify.js?v=2026.12.21-4';
import { safeImg } from './util.js?v=2026.12.21-4';
import { A as AN, corsLoad, attach } from './sonde-son.js?v=2026.12.21-4';
import { t as _t, fr, tl } from './i18n.js?v=2026.12.21-4';

export const P = {
  queue: [], i: -1,
  src: 'preview',          // 'preview' | 'spotify'
  playing: false, loading: false, blocked: false,
  t: 0, dur: 30,
  ctx: { label: fr("Surprends-moi"), world: 'accueil' },
  device: '',              // nom de l'appareil Spotify
  ext: null,               // titre joué sur Spotify hors de notre file
};
const audio = new Audio(); audio.preload = 'auto'; audio.volume = Math.max(0, Math.min(1, store.get('app.volume', 1) ?? 1));
export const audioEl = audio;

export const current = () => (P.src === 'spotify' && P.ext) || P.queue[P.i] || null;
export const upcoming = (n = 30) => P.queue.slice(P.i + 1, P.i + 1 + n);
const changed = () => emit('player', P);
const toast = (msg, err) => emit('toast', { msg, err });

// ---------- source ----------
export function defaultSource() {
  // sans choix explicite : titres entiers dès que Spotify est relié, extraits de 30 s sinon
  const d = store.get('app.source', null) ?? (spOn() ? 'spotify' : 'preview');
  return d === 'spotify' && !spOn() ? 'preview' : d;
}
P.src = (() => { const s = session.get('src', null) || defaultSource(); return s === 'spotify' && !spOn() ? 'preview' : s; })();
// Spotify relié (ou délié) pendant la session : la source suit, tant qu'aucun choix n'a été fait (réglage ou session)
on('spotify', () => {
  if (store.get('app.source', null) != null || session.get('src', null)) return;
  const v = defaultSource(); if (v === P.src) return;
  if (P.playing) { if (P.src === 'preview') audio.pause(); P.playing = false; }
  P.src = v; P.ext = null; P.t = 0; changed();
});
/** Change la source. persist = true : réglage par défaut (Profil) ; sinon pour la session seulement. */
export function setSource(src, persist) {
  if (src === 'spotify' && !spOn()) { toast(_t("Connecte Spotify dans Profil › Comptes pour écouter les titres entiers."), true); return; }
  if (persist) { store.set('app.source', src); session.set('src', null); } else session.set('src', src);
  if (P.src === src) { changed(); return; }
  const wasPlaying = P.playing; P.src = src; P.ext = null;
  if (src === 'spotify') { audio.pause(); P.t = 0; if (wasPlaying && P.i >= 0) play(P.i); else poll(); }
  else { if (wasPlaying) spApi('/me/player/pause', { method: 'PUT' }).catch(() => { }); P.playing = false; P.t = 0; if (wasPlaying && P.i >= 0) play(P.i); }
  changed();
}

// ---------- file ----------
/** Remplace la file. ctx = { label, world } : le monde du titre habille la barre du bas. */
export function setQueue(items, { ctx, start = 0, autoplay = false } = {}) {
  const cible = items[start], vu = new Set();
  P.queue = items.filter(x => x && !vu.has(x.key) && vu.add(x.key));   // jamais deux fois le même titre dans la file
  P.i = !P.queue.length ? -1 : Math.max(0, cible ? P.queue.findIndex(x => x.key === cible.key) : 0); if (ctx) P.ctx = ctx; P.ext = null;
  if (autoplay && ctx) emit('lance', { ctx, items: P.queue, i: P.i });   // historique des lancements (lancements.js)
  if (autoplay && P.i >= 0) play(P.i, { auto: true }); else changed();
}
/** Ajoute des titres en fin de file (sans doublons). */
export function extend(items) {
  const have = new Set(P.queue.map(x => x.key)); let n = 0;
  for (const it of items) if (!have.has(it.key)) { P.queue.push(it); have.add(it.key); n++; }
  if (n) { if (P.i < 0) P.i = 0; changed(); }
  return n;
}

// ---------- une file qui se renouvelle sans fin ----------
// Chaque monde déclare sa source de titres (source('hier', fn)) ; quand il reste moins de 8 titres à venir, on
// en redemande à la source du contexte en cours, puis à la source de secours ('*' : voisins des derniers artistes
// écoutés, puis Surprends-moi). Jamais un titre déjà joué dans la session, déjà dans la file, ni déjà noté.
const SRCS = new Map();
export const source = (world, fn) => SRCS.set(world, fn);
const joues = new Set(), jouesK = new Set();
export const dejaJoue = it => joues.has(it.key) || keysOf(it).some(k => jouesK.has(k));
function marquer(it) { if (!it) return; joues.add(it.key); for (const k of keysOf(it)) jouesK.add(k); }
let remplir = null;
export function refill({ min = 8 } = {}) {
  if (remplir) return remplir;
  if (P.queue.length - P.i - 1 >= min || !P.queue.length) return Promise.resolve(0);
  const ctx = P.ctx, dans = new Set(P.queue.map(x => x.key)), dansK = new Set(P.queue.flatMap(keysOf));
  const neuf = it => it && it.key && !dans.has(it.key) && !keysOf(it).some(k => dansK.has(k)) && !dejaJoue(it) && !alreadyKnown(it) && !isExcludedArtist(it);
  remplir = (async () => {
    for (const w of [ctx.world, '*']) {
      const fn = SRCS.get(w); if (!fn) continue;
      let L = []; try { L = (await fn(ctx, { neuf, recents: P.queue.slice(Math.max(0, P.i - 12), P.i + 1) })) || []; } catch (e) { console.warn('[suite ' + w + ']', e.message || e); }
      if (P.ctx !== ctx) return 0;          // la file a changé entre-temps
      const ok = []; const vu = new Set();
      for (const it of L) if (neuf(it) && !vu.has(it.key)) { vu.add(it.key); ok.push(it); }
      if (ok.length) return extend(ok);
    }
    return 0;
  })().finally(() => { remplir = null; });
  return remplir;
}

// ---------- lecture ----------
let gen = 0, fails = 0;
async function playable(it) {
  if (!it) return false;
  if (P.ctx?.tout) return true;   // l'utilisateur a choisi lui-même ces titres (ses notes, sa playlist)
  if (getRate(it)?.r === 'dislike' || isExcludedArtist(it)) return false;
  if (hasGenreExcl()) { const g = await genreOf(it).catch(() => ''); if (isExcludedGenre(g)) return false; }
  return true;
}
/** Joue le titre n° i de la file (en sautant ceux que tu as écartés). */
export async function play(i, { auto = false } = {}) {
  const g = ++gen;
  while (i < P.queue.length && !(await playable(P.queue[i]))) { if (g !== gen) return; i++; }
  if (i >= P.queue.length) {
    const n = await refill({ min: 1 }); if (g !== gen) return;
    if (n && i < P.queue.length) return play(i, { auto });
    P.playing = false; changed(); emit('queue-end'); return;
  }
  P.i = i; P.ext = null; P.t = 0; P.loading = true; P.blocked = false; changed();
  const it = P.queue[i]; marquer(it);
  setTimeout(() => refill(), 1500);
  return P.src === 'spotify' ? playSpotify(it, g) : playPreview(it, g, auto);
}
async function playPreview(it, g, auto) {
  P.dur = 30;
  if (!it.preview) await freshPreview(it);
  if (g !== gen) return;
  if (!it.preview) { P.loading = false; return skipBroken(); }
  // mode CORS seulement si l'analyse Web Audio est possible (voir analyse.js) ; une fois branché, toujours
  if (AN.src || corsLoad()) audio.crossOrigin = 'anonymous'; else audio.removeAttribute('crossorigin');
  audio.src = it.preview;
  try { await audio.play(); fails = 0; }
  catch (e) {
    if (g !== gen) return;
    if (e.name === 'NotAllowedError') { P.loading = false; P.playing = false; P.blocked = true; changed(); return; } // lecture auto refusée : un toucher sur ▶ suffira
    // lien d'extrait expiré : on en redemande un frais
    const fresh = await freshPreview(it); if (g !== gen) return;
    if (fresh) { audio.src = fresh; try { await audio.play(); fails = 0; } catch { P.loading = false; return skipBroken(); } }
    else { P.loading = false; return skipBroken(); }
  }
  P.loading = false; changed(); media();
}
function skipBroken() {
  if (++fails > 5) { fails = 0; P.playing = false; changed(); toast(_t("Les extraits ne se chargent pas. Vérifie ta connexion, puis touche ▶."), true); return; }
  if (P.i + 1 < P.queue.length) play(P.i + 1); else { P.playing = false; changed(); }
}
async function playSpotify(it, g) {
  preparerSon(); P.attendu = { key: it.key, t: Date.now() };
  try {
    const batch = P.queue.slice(P.i, P.i + 10);
    const uris = (await Promise.all(batch.map(x => spUri(x).catch(() => null)))).filter(Boolean);
    if (g !== gen) return;
    spLog(("" + _t("demandé :") + " ") + it.title + ' — ' + (it.artists || []).join(', ') + ' → ' + (it.spUri ? _t("trouvé") : 'introuvable') + (uris[0] && uris[0] !== it.spUri ? (" " + _t("(1er envoyé ≠ demandé)") + "") : ''));
    if (!it.spUri) { P.loading = false; toast(`${_t("« {0} » est introuvable sur Spotify : on passe au suivant.", [it.title])}`); return play(P.i + 1); }
    await spPlayUris(uris, session.get('spDevice', null));
    P.spDernier = P.queue.findIndex(x => x.spUri === uris[uris.length - 1]);   // dernier titre confié à Spotify
    P.playing = true; P.loading = false; P.dur = 0; changed(); media();
    setTimeout(poll, 900);
  } catch (e) { if (g !== gen) return; P.loading = false; P.playing = false; changed(); toast(spErrMsg(e), true); }
}
export async function toggle() {
  if (P.src === 'spotify') {
    spLog(_t("bouton lecture/pause (") + (P.playing ? 'pause' : 'reprise') + ')');
    try {
      if (P.playing) { await spApi('/me/player/pause', { method: 'PUT' }); P.playing = false; }
      else if (P.spStarted) { await spApi('/me/player/play', { method: 'PUT' }); P.playing = true; }
      else return play(Math.max(0, P.i));
      changed(); setTimeout(poll, 600);
    } catch (e) { toast(spErrMsg(e), true); }
    return;
  }
  if (!audio.src || P.blocked) return play(Math.max(0, P.i));
  audio.paused ? audio.play().catch(() => play(P.i)) : audio.pause();
}
export const next = () => { if (P.src === 'spotify') spLog('suivant'); return play(P.i + 1); };
export const prev = () => { if (P.src === 'preview' && audio.currentTime > 4) { audio.currentTime = 0; return; } return play(Math.max(0, P.i - 1)); };
/** Se déplacer dans le titre en cours (0 → 1) : extrait 30 s ou appareil Spotify. */
export function seekTo(f) {
  f = Math.max(0, Math.min(1, f)); if (!P.dur) return;
  if (P.src === 'spotify') { const ms = Math.round(f * P.dur * 1000); P.t = f * P.dur; emit('progress', P); spApi(`/me/player/seek?position_ms=${ms}`, { method: 'PUT' }).catch(e => toast(spErrMsg(e), true)); return; }
  if (!audio.src) return; audio.currentTime = Math.min(P.dur - .3, f * P.dur); P.t = audio.currentTime; emit('progress', P);
}
/** Rend une barre (ou un trajet) cliquable et glissable pour avancer dans le titre. */
export function seekable(el) {
  if (!el || el.dataset.seek) return; el.dataset.seek = '1';
  const at = e => { const r = el.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
  let on = false;
  el.addEventListener('pointerdown', e => { if (e.button) return; on = true; el.setPointerCapture(e.pointerId); el.classList.add('seeking'); seekTo(at(e)); });
  el.addEventListener('pointermove', e => { if (on) seekTo(at(e)); });
  const fin = () => { on = false; el.classList.remove('seeking'); };
  el.addEventListener('pointerup', fin); el.addEventListener('pointercancel', fin);
  el.addEventListener('keydown', e => { const d = { ArrowRight: 5, ArrowLeft: -5 }[e.key]; if (!d || !P.dur) return; e.preventDefault(); e.stopPropagation(); seekTo((P.t + d) / P.dur); });
}
export const pause = () => { if (P.src === 'spotify') { if (P.playing) toggle(); } else audio.pause(); };

audio.addEventListener('playing', () => { P.playing = true; P.loading = false; attach(audio); changed(); });
audio.addEventListener('pause', () => { if (P.src === 'preview') { P.playing = false; changed(); } });
audio.addEventListener('timeupdate', () => { if (P.src === 'preview') { P.t = audio.currentTime; P.dur = audio.duration || 30; emit('progress', P); } });
audio.addEventListener('ended', () => {
  // signal implicite faible : titre écouté jusqu'au bout (compteur local, jamais affiché comme une note)
  const it = current(); if (it) { const L = store.get('app.listens', {}); L[it.key] = (L[it.key] || 0) + 1; store.set('app.listens', L); }
  next();
});

// ---------- Spotify : on lit l'état de l'appareil toutes les 5 s quand la page est visible ----------
let lastPoll = 0;
// Spotify ne joue que les titres qu'on lui a confiés (10 à la fois). Avant qu'il arrive au bout, on lui ajoute la suite
// de la file Sillons dans sa liste d'attente, sinon la musique s'arrêtait au bout d'une dizaine de titres (Hier, Ailleurs…).
let ajout = null;
function confierSuite() {
  if (ajout || P.spDernier == null || P.spDernier < 0) return ajout;
  ajout = (async () => {
    if (P.queue.length - P.spDernier - 1 < 5) await refill({ min: 8 }).catch(() => 0);
    let n = 0;
    for (let i = P.spDernier + 1; i < P.queue.length && n < 5; i++) {
      const it = P.queue[i];
      if (!(await playable(it))) { P.spDernier = i; continue; }
      const uri = await spUri(it).catch(() => null);
      if (uri) { await spApi('/me/player/queue?uri=' + encodeURIComponent(uri), { method: 'POST' }); n++; spLog(_t("suite confiée à Spotify :") + ' ' + it.title); }
      P.spDernier = i;
    }
  })().catch(e => spLog(_t("suite non confiée :") + ' ' + (e.message || e))).finally(() => { ajout = null; });
  return ajout;
}
export async function poll() {
  if (P.src !== 'spotify' || !spOn()) return;
  if (document.hidden && Date.now() - lastPoll < 20000) return;   // écran éteint : un coup d'œil de temps en temps suffit
  try {
    const j = await spState(); lastPoll = Date.now();
    if (!j || !j.item) { P.playing = false; P.device = j?.device?.name || P.device; changed(); return; }
    P.spStarted = true; P.playing = j.is_playing; P.t = (j.progress_ms || 0) / 1000; P.dur = (j.item.duration_ms || 0) / 1000; P.device = j.device?.name || '';
    const k = P.queue.findIndex(x => x.spUri === j.item.uri);
    // juste après un « suivant » : Spotify renvoie encore l'ancien titre pendant une ou deux secondes ; s'y recaler
    // ferait revenir la carte postale (et le lecteur) en arrière, puis repartir : on attend le titre demandé
    const att = P.attendu; if (att && Date.now() - att.t < 6000) { if (P.queue[k]?.key !== att.key) { P.t = 0; changed(); return; } P.attendu = null; }
    if (k >= 0) { P.i = k; P.ext = null; if (P.spDernier != null && k >= P.spDernier - 2) confierSuite(); }
    else { const im = j.item.album?.images || []; P.ext = { key: 'sp' + j.item.id, spUri: j.item.uri, title: j.item.name, artists: (j.item.artists || []).map(a => a.name), spArtist: j.item.artists?.[0]?.id || '', cover: safeImg((im[1] || im[0])?.url), year: +(j.item.album?.release_date || '').slice(0, 4) || 0, why: _t("Joué depuis Spotify") }; }
    changed(); media();
  } catch (e) { if (e.status === 401 || /expirée/.test(e.message)) toast(e.message, true); }
}
setInterval(() => { if (P.src === 'spotify') { if (P.playing && P.dur) { P.t = Math.min(P.dur, P.t + 1); emit('progress', P); } if (Date.now() - lastPoll > 5000) poll(); } }, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
on('spotify', s => { if (!s.on && P.src === 'spotify') { P.src = 'preview'; P.playing = false; changed(); } });

// ---------- écran verrouillé / casque : Media Session ----------
function media() {
  if (!('mediaSession' in navigator)) return; const it = current(); if (!it) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: it.title, artist: it.artists.join(', '), album: ("" + _t("Sillons ·") + " ") + tl(P.ctx.label || ''), artwork: it.cover ? [{ src: it.cover, sizes: '250x250', type: 'image/jpeg' }] : [] });
  } catch { }
}
if ('mediaSession' in navigator) {
  const h = { play: () => { spLog(_t("touche média : lecture")); toggle(); }, pause: () => { spLog(_t("touche média : pause")); toggle(); }, nexttrack: () => { spLog(_t("touche média : suivant")); next(); }, previoustrack: () => { spLog(_t("touche média : précédent")); prev(); } };
  for (const [k, f] of Object.entries(h)) { try { navigator.mediaSession.setActionHandler(k, f); } catch { } }
}

/** Volume (0 à 1), mémorisé : extraits 30 s et Spotify (lecteur intégré ou appareil Spotify). */
export const volume = () => audio.volume;
export function setVolume(v) {
  v = Math.max(0, Math.min(1, +v || 0)); audio.volume = v; store.set('app.volume', v);
  if (P.src === 'spotify') spVolume(v);
}
