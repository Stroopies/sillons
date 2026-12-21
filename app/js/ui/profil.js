// Profil · direction C « La face B » : ton disque (étiquette à ton nom, anneau = part de chaque monde), tes comptes
// et ta synchro en haut, ta musique en un geste (B1–B4, ouverts sur place comme des intercalaires), le portrait de
// tes goûts, puis les réglages en 5 groupes repliés (Écoute ; Ce que je ne veux pas entendre ; Aujourd'hui ; Appli ;
// Avancé : GitHub, diagnostic Spotify, le Labo). Tout est calculé à partir de tes vraies données ; aucun format
// localStorage n'est modifié et aucune nouvelle préférence n'est créée (l'état replié/ouvert reste dans la page).
import { $, esc, ic, nfr, motion, safeImg, idle, norm } from '../util.js?v=2026.12.21-1';
import { on, emit } from '../events.js?v=2026.12.21-1';
import { store, session } from '../store.js?v=2026.12.21-1';
import { R, IA, signalerIA, counts, decades, portrait, setRate, unexclude, profile } from '../rates.js?v=2026.12.21-1';
import { spOn, spLogin, spLogout, syncLikes, canSpotify, spErrMsg, spJournal, spPlaylists, spPlaylistTitres, spApi } from '../spotify.js?v=2026.12.21-1';
import { origineDe, paysAimes, analyser } from '../origines.js?v=2026.12.21-1';
import { lancements } from '../lancements.js?v=2026.12.21-1';
import { DEPART, GEO } from '../mondes/ailleurs-geo.js?v=2026.12.21-1';
import { P, setSource, defaultSource, setQueue } from '../player.js?v=2026.12.21-1';
import { header } from './header.js?v=2026.12.21-1';
import { toast } from './toast.js?v=2026.12.21-1';
import { choisirExportSpotify } from '../import-spotify.js?v=2026.12.21-1';
import { openGuide, revoirMondes } from './guide.js?v=2026.12.21-1';
import { ouvrirCle, aCle } from './cle.js?v=2026.12.21-1';
import { brancherRecherche, basculerSuivi } from './artiste.js?v=2026.12.21-1';
import { gh, S as SY, ghOn, connecter, desactiver, tirer } from '../synchro.js?v=2026.12.21-1';
import { NU, connecter as nuConnecter, deconnecter as nuDeconnecter, synchroniserMaintenant, supprimerCompte, exporterDonnees } from '../nuage.js?v=2026.12.21-1';
import { proposerArtistes } from './suggestions.js?v=2026.12.21-1';
import { discHtml } from './lecteur.js?v=2026.12.21-1';
import { cachedCount } from '../releases.js?v=2026.12.21-1';
import { inst, install, platform, VERSION, checkUpdate } from './maj.js?v=2026.12.21-1';
import { t as _t, fr, tl, LOC, tn, PRETES, LANGUES, changerLangue } from '../i18n.js?v=2026.12.21-1';

const LAB = { like: _t("J’aime"), meh: _t("Mitigé"), dislike: _t("J’aime pas") };
// les quatre mondes, aux couleurs du logo
const MO = [['hier', _t("Hier"), '#E8A33D'], ['ailleurs', _t("Ailleurs"), '#2A5CB8'], ['aujourdhui', _t("Aujourd’hui"), '#EFE9DC'], ['demain', _t("Demain"), '#FF3D8E']];
const DUREES = [[7, _t("7 jours")], [30, _t("30 jours")], [90, _t("3 mois")], [180, _t("6 mois")]];
const ui = { tab: 'like', shown: 30, fix: false, open: null, acc: null, reg: new Set(), lkShown: 60, anim: null, vu: false };
let view = null;

// icônes au trait (maquette C)
const T = {
  shuffle: '<path d="M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3M18 5l2 2-2 2M18 15l2 2-2 2"/>',
  chev: '<path d="m9 6 6 6-6 6"/>', cloud: '<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.2 9.6 4.3 4.3 0 0 0 7 18z"/>',
  spot: '<circle cx="12" cy="12" r="9"/><path d="M7.5 9.6c3-1 6.6-.7 9.2.8M8 12.8c2.5-.7 5.1-.4 7.1.8M8.6 15.8c1.8-.5 3.6-.3 5 .5"/>',
  check: '<path d="m5 12.5 4 4 10-10"/>', speaker: '<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="14" r="3.5"/><circle cx="12" cy="7" r="1"/>',
  nope: '<circle cx="12" cy="12" r="8"/><path d="m6.5 6.5 11 11"/>', news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7M7 16h4"/>',
  app: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/>', code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  list: '<path d="M4 6h12M4 11h12M4 16h7"/><circle cx="17" cy="17" r="2.5"/><path d="M19.5 17V9l2 1"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 5-5 8-5s6.5 1 8 5"/>', notes: '<path d="m4 7 2 2 3.5-3.5M13 8h7M4 15l2 2 3.5-3.5M13 16h7"/>',
  off: '<path d="M3 3l18 18M8.5 8.6A6 6 0 0 0 6.2 9.6 4.3 4.3 0 0 0 7 18h10c.5 0 1-.1 1.4-.3M12 6a6 6 0 0 1 5.6 4A4 4 0 0 1 20 16"/>',
};
const I = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${T[n]}</svg>`;

export function renderProfil(v) { view = v; v.className = "view profil P"; ui.ana = false; zSig = ''; draw(); }

/** Outils de développeur (synchro GitHub, diagnostic, Labo) : seulement pour qui les utilise déjà ou ouvre l'appli avec ?dev. */
const dev = () => { if (/[?&]dev\b/.test(location.search)) store.set('app.dev', 1); return !!store.get('app.dev', 0) || ghOn(); };
function tg(id, on, label) { return `<button type="button" class="tg" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`; }

const nf = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const filtre = (L, q) => { q = nf(q).trim(); return q ? L.filter(e => nf(e.title + ' ' + (e.artists || []).join(' ')).includes(q)) : L; };
const notesListe = () => filtre(Object.values(R.rates).filter(e => e.r === ui.tab).sort((a, b) => (b.at || 0) - (a.at || 0)), ui.nq);
const melange = L => { L = L.slice(); for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
/** Joue le titre choisi, puis le reste de la liste dans un ordre aléatoire. */
/** Dans une liste rangée (titres likés, playlist) : le titre touché, puis la suite de la liste dans son ordre, comme Spotify. */
function jouerDansLOrdre(L, i, label) { const it = L[i]; if (!it) return; setQueue(L.slice(i), { ctx: { label, tout: true }, autoplay: true }); }
function jouerChoisi(L, i, label) { const it = L[i]; if (!it) return; setQueue([it, ...melange(L.filter((_, j) => j !== i))], { ctx: { label, tout: true }, autoplay: true }); }
const enItem = (x, why) => ({ ...x, spUri: x.spUri || x.uri, preview: '', why });
/** B1 · tout ce que tu aimes : tes J'aime (les plus récents d'abord), puis tes likes Spotify pas encore notés. */
function likesTous() {
  const J = Object.values(R.rates).filter(e => e.r === 'like').sort((a, b) => (b.at || 0) - (a.at || 0)), vus = new Set(J.map(e => e.key));
  const S = (R.likes || []).filter(l => l && !vus.has(l.key) && !((R.dels[l.key] || 0) >= (l.added || 1))).map(l => ({ key: l.key, spUri: l.uri, title: l.title, artists: l.artists, spArtist: l.spArtist, cover: l.cover, year: l.year }));
  return J.concat(S);
}
const likesListe = () => filtre(likesTous(), ui.lq).map(e => enItem(e, _t("Tes titres likés")));
/** Playlists Spotify : chargées une fois, à la première ouverture de B2. */
function chargerPlaylists() {
  if (!spOn() || ui.pls !== undefined) return; ui.pls = null;
  Promise.all([spPlaylists(), recentesSpotify()]).then(([L, rec]) => { ui.pls = L; ui.plRec = rec; }).catch(e => { ui.pls = { err: spErrMsg(e) }; }).finally(() => { if (view?.isConnected) draw(); });
}
/** Playlists jouées récemment sur Spotify (n'importe quel appareil) : id → dernière écoute. Sans le droit
 *  user-read-recently-played (ancienne connexion) ou en cas d'erreur : rien, sans message. */
async function recentesSpotify() {
  const m = new Map();
  try { for (const x of (await spApi('/me/player/recently-played?limit=50'))?.items || []) { const u = x?.context?.type === 'playlist' ? x.context.uri : ''; if (!u) continue; const id = u.split(':').pop(), t = Date.parse(x.played_at) || 0; if (t > (m.get(id) || 0)) m.set(id, t); } } catch { }
  return m;
}
/** B2 rangé par dernière utilisation (Spotify + lancements depuis Sillons) ; à défaut, l'ordre de Spotify. */
function plsTriees() {
  if (!Array.isArray(ui.pls)) return [];
  const lan = new Map();
  for (const e of lancements()) { const lab = String(e.label || '').replace(/\s*\(aléatoire\)\s*$/i, ''); if (lab.startsWith('Playlist · ')) { const k = norm(lab.slice(11)); lan.set(k, Math.max(lan.get(k) || 0, e.at || 0)); } }
  return ui.pls.map((p, i) => ({ ...p, vu: Math.max(ui.plRec?.get(p.id) || 0, lan.get(norm(p.nom)) || 0), i })).sort((a, b) => b.vu - a.vu || a.i - b.i);
}
const quand = t => { if (!t) return ''; const j = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 864e5); return j <= 0 ? _t("écoutée aujourd’hui") : j === 1 ? _t("écoutée hier") : j < 7 ? `${_t("écoutée il y a {0} jours", [j])}` : ("" + _t("écoutée le") + " ") + new Date(t).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }); };

/**
 * Part de chaque monde (l'anneau) : ton utilisation réelle de l'appli — chaque source lancée (app.lancements) compte pour
 * son monde, plus les écoutes (app.listens) des titres de sa file. Disque vierge tant que rien n'a été lancé.
 */
function partsMondes() {
  const W = Object.fromEntries(MO.map(m => [m[0], 0])), lis = store.get('app.listens', {}) || {}, L = store.get('app.lancements', null)?.L || [];
  for (const e of L) {
    if (!e || !(e.world in W)) continue;
    W[e.world] += 3 * (e.n || 1);
    for (const it of e.items || []) { if (it?.key) W[e.world] += Math.min(lis[it.key] || 0, 5); }
  }
  const tot = Object.values(W).reduce((s, x) => s + x, 0); if (!tot) return null;
  // pourcentages entiers dont la somme fait 100 (plus forts restes)
  const raw = MO.map(([k]) => W[k] / tot * 100), p = raw.map(Math.floor); let r = 100 - p.reduce((s, x) => s + x, 0);
  raw.map((x, i) => [x - p[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (r > 0) { p[i]++; r--; } });
  const out = MO.map(([k, nom, col], i) => ({ k, nom, col, v: raw[i], pc: p[i] })); return out;
}

/** Ton disque : sillons, reflets, anneau d'une seule pièce (segments jointifs sur un même cercle), étiquette en HTML. */
function disque(parts, nom, photo) {
  const c = 150, rr = 71;
  let s = `<svg class="disc" viewBox="0 0 300 300" aria-hidden="true" focusable="false">`;
  // le vinyle lui-même (sillons, reflets, bord) est le même que les petits disques de navigation : <i class="dk pf-dk"> sous ce dessin
  if (!parts) s += `<circle cx="${c}" cy="${c}" r="${rr}" fill="none" stroke="rgba(255,226,190,.3)" stroke-width="8" stroke-dasharray="3 5"/>`;
  else {
    // un seul cercle de base, puis chaque part posée dessus (longueurs normalisées à 100, léger recouvrement : aucune couture)
    const P1 = parts.filter(p => p.v > 0); s += `<g transform="rotate(-90 ${c} ${c})"><circle cx="${c}" cy="${c}" r="${rr}" fill="none" stroke="${P1[0].col}" stroke-width="9"/>`;
    let a = 0; for (const p of P1) { s += `<circle cx="${c}" cy="${c}" r="${rr}" pathLength="100" fill="none" stroke="${p.col}" stroke-width="9" stroke-dasharray="${Math.min(100, p.v + .25).toFixed(2)} 100" stroke-dashoffset="${(-a).toFixed(2)}"/>`; a += p.v; }
    s += '</g>';
  }
  s += `<circle cx="${c}" cy="${c}" r="62" fill="#F1E6D2"/><circle cx="${c}" cy="${c}" r="58" fill="none" stroke="#C9B48F" stroke-width=".8"/></svg>`;
  const ini = (nom || '').trim()[0]?.toUpperCase() || '';
  return `<div class="disc-w${ui.vu ? '' : ' entre'}"><i class="dk pf-dk" aria-hidden="true"></i>${s}<div class="lab"><span class="fb">${_t("Face B")}</span>
    <span class="av${photo || ini ? '' : ' vide'}">${photo ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer" decoding="async">` : ini ? `<b>${esc(ini)}</b>` : ''}<i></i></span>
    <span class="nm${!nom || nom.length > 10 ? ' long' : ''}">${esc(nom || _t("Ton disque"))}</span></div></div>`;
}

/**
 * Tes décennies : un sillon par décennie (du plus ancien, dehors, au plus récent), épaisseur = tes J'aime. Aucune
 * étiquette sous les arcs (illisible au-delà de 8 décennies) : la valeur s'affiche au centre au toucher / survol d'un
 * arc ou d'une case de la légende (la décennie la plus aimée par défaut), et la légende sous le dessin donne tout en clair.
 */
const nomDec = d => _t("années {0}", [d >= 2000 ? d : String(d).slice(2)]);
function arcs(list) {
  let D = list.filter(([d]) => d >= 1950); if (!D.length) return '';
  const hi = Math.max(D[D.length - 1][0], new Date().getFullYear() - new Date().getFullYear() % 10), m = new Map(D);
  D = []; for (let d = 1950; d <= hi; d += 10) /* toutes les décennies depuis les années 50, même vides */ D.push([d, m.get(d) || 0]);
  const mx = Math.max(...D.map(x => x[1])), n = D.length, cx = 160, cy = 150, st = Math.min(18.5, 116 / n), pic = D.find(x => x[1] === mx)[0];
  let o = `<svg class="arcs" viewBox="0 0 320 154" role="img" aria-label="${_t("Tes J’aime par décennie : {0}", [D.map(([d, v]) => `${nomDec(d)} ${v}`).join(', ')])}">`;
  D.forEach(([d, v], i) => {
    const r = 146 - i * st, sw = v ? 2 + v / mx * Math.min(12, st - 4) : 1, top = d === pic, a = `M${(cx - r).toFixed(1)} ${cy} A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${(cx + r).toFixed(1)} ${cy}`;
    o += `<g class="arc${top ? ' top on' : ''}${v ? '' : ' vide'}" data-dec="${d}" data-v="${v}"><path class="hit" d="${a}" stroke-width="${st.toFixed(1)}"/><path class="vis" d="${a}" stroke-width="${sw.toFixed(1)}"/></g>`;
  });
  o += `<text class="cv" x="${cx}" y="${cy - 14}" text-anchor="middle">${nfr(mx)}</text><text class="cl" x="${cx}" y="${cy - 2}" text-anchor="middle">${nomDec(pic)}</text></svg>`;
  return o + `<ul class="dec-l" aria-label="${_t("J’aime par décennie")}">${D.map(([d, v]) => `<li><button type="button" data-dec="${d}" aria-pressed="${d === pic}" aria-label="${_t("{0}’ {1} : {2}, {3} J’aime", [String(d).slice(2), nfr(v), nomDec(d), nfr(v)])}"><span>${String(d).slice(2)}’</span><b>${nfr(v)}</b></button></li>`).join('')}</ul>`;
}
/** Montre une décennie au centre du dessin (toucher, survol, clavier), sans redessiner le profil. */
function montrerDec(d) {
  const w = view && $('.dec-w', view); if (!w) return;
  const g = $(`.arc[data-dec="${d}"]`, w); if (!g) return;
  w.querySelectorAll('.arc').forEach(x => x.classList.toggle('on', x === g));
  w.querySelectorAll('.dec-l button').forEach(b => b.setAttribute('aria-pressed', b.dataset.dec === String(d)));
  $('.cv', w).textContent = nfr(+g.dataset.v); $('.cl', w).textContent = nomDec(+d);
}
/** Tes pays : tous tes titres aimés (J'aime + likes Spotify), d'après le pays d'origine de leur artiste principal. */
function paysHtml() {
  const { L, inconnus, enAttente, total } = paysAimes();
  if (!total) return `<p class="wait">${_t("Tes J’aime dessineront ici la carte de tes pays.")}</p>`;
  if (!L.length) return `<p class="wait" role="status">${enAttente ? _t("On cherche d’où viennent tes artistes…") : _t("Le pays de tes artistes est encore inconnu de la base.")}</p>`;
  const top = L.slice(0, 8), reste = L.slice(8), nR = reste.reduce((s, x) => s + x[1], 0), mx = top[0][1], connus = L.reduce((s, x) => s + x[1], 0);
  const barre = (n, p1) => `<i style="transform:scaleX(${Math.min(1, Math.max(.03, n / mx)).toFixed(3)})"${p1 ? ' class="p1"' : ''}></i>`;
  const lignes = top.map(([iso, n], i) => GEO[iso]
    ? `<li><button type="button" data-pays="${esc(iso)}" aria-label="${_t("{0} : {1} titres aimés. Ouvrir sa station dans Ailleurs", [esc(nomPays(iso)), nfr(n)])}"><span>${esc(nomPays(iso))}</span><s>${barre(n, !i)}</s><em>${nfr(n)}</em></button></li>`
    : `<li><div class="pr"><span>${esc(nomPays(iso))}</span><s>${barre(n, !i)}</s><em>${nfr(n)}</em></div></li>`).join('');
  return `<ul class="pays">${lignes}${nR ? `<li><div class="pr au"><span>${tn(reste.length, '{n} autre pays', '{n} autres pays')}</span><s></s><em>${nfr(nR)}</em></div></li>` : ''}</ul>
    <p class="pays-n">${_t("{0} titres situés sur {1}{2}{3}. Touche un pays pour sa station.", [nfr(connus), nfr(total), inconnus ? ` ${_t("· {0} sans pays connu (ignorés)", [nfr(inconnus)])}` : '', enAttente ? ` · <span role="status">${_t("{0} en cours d’analyse", [nfr(enAttente)])}</span>` : ''])}</p>`;
}
let NOMS = null;
const nomPays = iso => { try { NOMS ||= new Intl.DisplayNames([LOC], { type: 'region' }); return NOMS.of(String(iso).toUpperCase()) || iso; } catch { return String(iso).toUpperCase(); } };

/** État de la synchro Google, tel qu'il est vraiment : réception, envoi en attente, à jour, échec. */
const nuTexte = () => !NU.user ? '' : NU.etat === 'erreur' ? _t("Échec de la synchro") : NU.etat === 'synchro' ? _t("Synchronisation…")
  : NU.envoi ? _t("Envoi de tes changements…") : NU.at ? ("" + _t("À jour à") + " ") + new Date(NU.at).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' }) : _t("Connecté");
let nuVu = '';
function accHtml(me) {
  nuVu = (NU.user?.uid || '') + '|' + (NU.etat === 'erreur') + '|' + NU.err;
  const pseudo = NU.user ? (NU.user.email || NU.user.nom) : '';
  const spTxt = spOn() ? `${_t("Relié{0}", [me?.name ? ' · ' + me.name : ''])}` : '';
  const g = NU.user
    ? `<button type="button" class="acc" id="accG" aria-expanded="${ui.acc === 'g'}" aria-controls="accP">${I('cloud')}<span class="t">${_t("<b>Synchro Google</b>")}<small id="nuSt"></small></span><span class="dot${NU.etat === 'erreur' ? ' ko' : ''}" role="img" aria-label="${NU.etat === 'erreur' ? _t("en erreur") : 'active'}"></span></button>`
    : `<button type="button" class="acc go" id="nuIn"${NU.etat === 'connexion' ? ' aria-busy="true"' : ''}>${I('cloud')}<span class="t"><b>${NU.etat === 'connexion' ? _t("Connexion…") : _t("Continuer avec Google")}</b><small>${_t("Tes notes sur téléphone et ordinateur")}</small></span></button>`;
  const s = spOn()
    ? `<button type="button" class="acc" id="accS" aria-expanded="${ui.acc === 's'}" aria-controls="accP">${I('spot')}<span class="t">${_t("<b>Spotify</b>")}<small>${esc(spTxt)}</small></span><span class="dot" role="img" aria-label="${_t("relié")}"></span></button>`
    : `<button type="button" class="acc" id="spIn" ${canSpotify ? '' : 'disabled'}>${I('spot')}<span class="t">${_t("<b>Relier Spotify</b>")}<small>${canSpotify ? _t("Facultatif : titres entiers, likes, playlists") : _t("Sur la version en ligne de Sillons")}</small></span></button>`;
  let p = '';
  if (ui.acc === 'g' && NU.user) p = `<div class="accp${ui.anim === 'acc' ? ' in' : ''}" id="accP" role="region" aria-label="${_t("Synchro Google")}"><p class="sy-st" role="status">${NU.etat === 'erreur' ? `${_t("Connecté ({0}), mais la synchro a échoué : {1}.", [esc(pseudo), esc(NU.err)])}` : `${_t("Connecté : <b>{0}</b>. Tes notes, tes artistes suivis et tes réglages te suivent sur tous tes appareils.", [esc(pseudo)])}`}</p>
    <div class="sy-b"><button type="button" class="pill" id="nuNow">${_t("Synchroniser maintenant")}</button><button type="button" class="pill" id="nuOut">${_t("Se déconnecter")}</button></div>
    <p class="sy-st"><button type="button" class="lien-x" id="nuSuppr">${_t("Supprimer mon compte Sillons…")}</button></p></div>`;
  else if (ui.acc === 's' && spOn()) p = `<div class="accp${ui.anim === 'acc' ? ' in' : ''}" id="accP" role="region" aria-label="${_t("Spotify")}"><p class="sy-st">${_t("{0}{1} likes{2}. Ils deviennent des J’aime (déjà fait toutes les 12 h).", [me?.name ? `${_t("Compte <b>{0}</b> ·", [esc(me.name)])} ` : '', nfr(R.likes.length), store.get('spLikesAt', 0) ? ("" + _t(", synchronisés le") + " ") + new Date(store.get('spLikesAt', 0)).toLocaleDateString(LOC, { day: 'numeric', month: 'short' }) : ''])}</p>
    <div class="sy-b"><button type="button" class="pill" id="spSync">${_t("Synchroniser mes likes")}</button><button type="button" class="pill" id="spOut">${_t("Se déconnecter")}</button><button type="button" class="pill" id="spCle">${store.get('spCid', '') ? _t("Changer de clé") : _t("Utiliser ma propre clé")}</button></div></div>`;
  const err = NU.err && !NU.user ? `<p class="acc-err" role="alert">${esc(NU.err)}</p>` : '';
  const gh2 = ghOn() && !NU.user ? `<p class="acc-note">${_t("Synchro par dépôt GitHub active sur cet appareil (Réglages › Avancé).")}</p>` : '';
  return `<div class="acz" data-z="accs"><div class="accs${NU.user ? "" : " un"}">${g}${s}</div>${p}${err}${gh2}</div>`;
}

/** Une ligne de la face B (même grammaire que « Tes sillons » de l'accueil) + son intercalaire ouvert sur place. */
function rangee(id, k, vis, titre, meta, panneau, extra = '') {
  const o = ui.open === id;
  return `<div class="tr${o ? ' on' : ''}" data-z="tr-${id}"><button type="button" class="tr-b" data-fb="${id}" aria-expanded="${o}" aria-controls="fb-${id}"><span class="k">${k}</span>${vis}<span class="t"><b>${titre}</b><small>${meta}</small></span>${extra ? '' : `<span class="go2" aria-hidden="true">${I('chev', 'cv')}</span>`}</button>${extra}</div>
    <div class="fbp${o && ui.anim === id ? ' in' : ''}" id="fb-${id}" data-z="fb-${id}" role="region" aria-label="${titre}" ${o ? '' : 'hidden'}>${o ? panneau() : ''}</div>`;
}
const chevB = (id, label) => `<button type="button" class="go2" data-fb="${id}" aria-expanded="${ui.open === id}" aria-controls="fb-${id}" aria-label="${ui.open === id ? _t("Refermer") : _t("Ouvrir")} ${label}">${I('chev', 'cv')}</button>`;

function b1() {
  const L = likesListe();
  if (!likesTous().length) return `<p class="hint">${_t("Touche ♥ dans le lecteur : tes J’aime se rangent ici{0}.", [spOn() ? _t(", avec tes likes Spotify") : ''])}</p>`;
  return `<label class="rch"><span class="sr">${_t("Chercher dans mes titres likés")}</span><input type="search" id="likesQ" placeholder="${_t("Chercher un titre ou un artiste…")}" autocomplete="off" value="${esc(ui.lq || '')}"></label>
    <ul class="nl">${L.slice(0, ui.lkShown).map((e, i) => `<li><button type="button" class="pl-row" data-lk="${i}">${discHtml(e)}<span class="pl-t"><b>${esc(e.title)}</b><small>${esc((e.artists || []).join(', '))}</small></span></button></li>`).join('') || `<li class="empty">${_t("Aucun titre ne correspond.")}</li>`}</ul>
    ${L.length > ui.lkShown ? `<button type="button" class="more" id="likesMore">${_t("Afficher plus ({0})", [nfr(L.length - ui.lkShown)])}</button>` : ''}`;
}
function b2() {
  if (!spOn()) return `<p class="hint">${_t("Relie Spotify (en haut de la page) pour retrouver tes playlists ici.")}</p>`;
  if (ui.plOpen != null) {
    if (!ui.plT) return `<button type="button" class="pill sm" id="plBack">${_t("‹ Mes playlists")}</button><p class="muted" role="status">${_t("Chargement de « {0} »…", [esc(ui.plNom)])}</p>`;
    const L = filtre(ui.plT, ui.plQ);
    return `<div class="pl-h"><button type="button" class="pill sm" id="plBack">${_t("‹ Mes playlists")}</button><b>${esc(ui.plNom)}</b><button type="button" class="pill sm or" id="plShuffle">${_t("{0} Aléatoire", [I('shuffle')])}</button></div>
      <label class="rch"><span class="sr">${_t("Chercher dans la playlist")}</span><input type="search" id="plQ" placeholder="${_t("Chercher dans « {0} »…", [esc(ui.plNom)])}" autocomplete="off" value="${esc(ui.plQ || '')}"></label>
      <ul class="nl pl-tl">${L.slice(0, ui.plShown || 100).map((e, i) => `<li><button type="button" class="pl-row" data-plt="${i}">${discHtml(e)}<span class="pl-t"><b>${esc(e.title)}</b><small>${esc((e.artists || []).join(', '))}</small></span></button></li>`).join('') || `<li class="empty">${_t("Aucun titre.")}</li>`}</ul>`;
  }
  const pls = plsTriees();
  const etat = ui.pls == null ? `<p class="muted" role="status">${_t("Chargement de tes playlists…")}</p>` : ui.pls.err ? `<p class="muted">${esc(ui.pls.err)}</p>` : !pls.length ? `<p class="hint">${_t("Aucune playlist sur ton compte Spotify.")}</p>` : '';
  return `${pls.length ? `<ul class="pl-l">${pls.map((p, i) => `<li><button type="button" class="pl-b" data-pl="${i}"><span class="pl-i" ${safeImg(p.img) ? `style="background-image:url('${esc(p.img)}')"` : ''}></span><span class="pl-t"><b>${esc(p.nom)}</b><small>${tn(p.n, '{n} titre{0}', '{n} titres{0}', [p.vu ? ' · ' + quand(p.vu) : ''])}</small></span>${I('chev', 'cv')}</button></li>`).join('')}</ul>` : ''}${etat}`;
}
function b3() {
  const F = Object.entries(R.follows).sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr'));
  return `<button type="button" class="pill sm" id="suggBtn">${_t("{0} Suggestions d’après tes écoutes", [I('user')])}</button>
    <label class="rch"><span class="sr">${_t("Chercher un artiste à suivre")}</span><input type="search" id="folQ" placeholder="${_t("Chercher un artiste à suivre…")}" autocomplete="off" value="${esc(ui.folQ || '')}"></label>
    <ul class="resl" id="folRes" aria-live="polite"></ul>
    <ul class="fl" aria-label="${_t("Artistes suivis")}">${F.map(([k, f]) => `<li><span class="fa" ${safeImg(f.pic) ? `style="background-image:url('${esc(f.pic)}')"` : ''}>${safeImg(f.pic) ? '' : esc((f.name || '?')[0].toUpperCase())}</span><button type="button" class="a-lnk" data-artiste="${esc(f.name)}">${esc(f.name)}</button><button type="button" class="unf" data-unf="${esc(f.name)}" aria-label="${_t("Ne plus suivre {0}", [esc(f.name)])}">${_t("Ne plus suivre")}</button></li>`).join('') || `<li class="hint">${_t("Tu ne suis encore personne : cherche un artiste ci-dessus, ou touche « Suivre » dans le lecteur. Ses sorties arriveront dans Aujourd’hui.")}</li>`}</ul>`;
}
function b4(c) {
  const list = notesListe();
  if (!c.total) return `<p class="hint">${_t("♥, mitigé ou ⊘ dans le lecteur : tout ce que tu notes se range ici, et tu peux changer d’avis.")}</p>`;
  return `<label class="rch"><span class="sr">${_t("Chercher dans mes notes")}</span><input type="search" id="notesQ" placeholder="${_t("Chercher un titre ou un artiste dans mes notes…")}" autocomplete="off" value="${esc(ui.nq || '')}"></label>
    <div class="tabs" role="tablist" aria-label="${_t("Mes notes")}">${['like', 'meh', 'dislike'].map(r => `<button type="button" role="tab" id="tab-${r}" aria-controls="notesList" aria-selected="${ui.tab === r}" tabindex="${ui.tab === r ? 0 : -1}" data-tab="${r}">${ic(r === 'like' ? 'heart' : r === 'meh' ? 'meh' : 'nope')}${LAB[r]} <small>${nfr(c[r] || 0)}</small></button>`).join('')}</div>
    <div class="nl-h"><span>${_t("Touche un titre : il joue, puis la suite au hasard.")}</span><button type="button" class="pill sm or" id="notesPlay">${_t("{0} Aléatoire", [I('shuffle')])}</button></div>
    <ul class="nl" id="notesList" role="tabpanel" aria-labelledby="tab-${ui.tab}">${list.slice(0, ui.shown).map((e, i) => `<li><button type="button" class="nl-play" data-play="${i}" aria-hidden="true" tabindex="-1">${discHtml(e)}</button><button type="button" class="nl-txt" data-play="${i}" aria-label="${_t("Écouter {0}, {1}", [esc(e.title), esc((e.artists || []).join(', '))])}"><b>${esc(e.title)}</b><span>${esc((e.artists || []).join(', '))}${e.src === 'spotify' ? (" " + _t("· like Spotify") + "") : ''}</span></button>
      <span class="mini-seg" role="group" aria-label="${_t("Changer la note de {0}", [esc(e.title)])}">${['dislike', 'meh', 'like'].map(r => `<button type="button" data-k="${esc(e.key)}" data-r="${r}" aria-pressed="${e.r === r}" aria-label="${LAB[r]}">${ic(r === 'like' ? 'heart' : r === 'meh' ? 'meh' : 'nope')}</button>`).join('')}</span></li>`).join('') || `<li class="empty">${_t("Aucune note ici pour l’instant.")}</li>`}</ul>
    ${list.length > ui.shown ? `<button type="button" class="more" id="notesMore">${_t("Afficher plus ({0})", [nfr(list.length - ui.shown)])}</button>` : ''}`;
}

/** Un groupe de réglages replié (<details>), dont l'état ouvert est gardé le temps de la session de page. */
const groupe = (id, icone, titre, resume, corps) => `<details class="prg" data-g="${id}" data-z="g-${id}"><summary>${I(icone)}<span class="t"><b>${titre}</b><small>${resume}</small></span>${I('chev', 'cv')}</summary><div class="rg-in">${corps}</div></details>`;

/** Ligne d'état de la synchro GitHub (mise à jour seule, sans redessiner les réglages). */
const ghStatut = () => `${ghOn() ? (SY.busy ? `${_t("Synchronisation avec {0}…", [esc(gh.repo)])}` : SY.err ? `${_t("Connecté à {0}, mais la dernière synchro a échoué : {1}.", [esc(gh.repo), esc(SY.err)])}` : `${_t("Connecté à <b>{0}</b>{1}.", [esc(gh.repo), SY.at ? (" " + _t("· dernière synchro à") + " ") + new Date(SY.at).toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' }) : ''])}`) : _t("Pas de synchro GitHub sur cet appareil.")}${ui.syMsg ? `<br><span class="${ui.syErr ? 'err' : ''}">${esc(ui.syMsg)}</span>` : ''}`;
/** Un groupe de réglages est-il ouvert ? (l'état vit dans ui.reg, pas dans le HTML : un redessin ne rejoue rien) */
const ouvertG = g => ui.reg.has(g) || (g === 'gh' && ghOn() && !NU.user && !ui.reg.has('!gh'));

function reglages(me) {
  const src = store.get('app.source', null) ?? defaultSource(), auto = store.get('autoLike', true);
  const ex = [...Object.entries(R.excl.artists).map(([k, e]) => ['artists', k, _t("Artiste"), e.name]), ...Object.entries(R.excl.genres).map(([k, e]) => ['genres', k, _t("Genre"), e.name])];
  const nIA = Object.keys(IA.toi).length, du = store.get('app.auj.duree', 30), cach = store.get('app.auj.cacher', false);
  const ecoute = `<div class="li"><div>${_t("Écouter avec, par défaut")}<small>${_t("Le plein écran le change pour la session.")}</small></div>
      <div class="sw2" role="group" aria-label="${_t("Source par défaut")}">${[['preview', '30 s'], ['spotify', 'Spotify']].map(([k, l]) => `<button type="button" data-src="${k}" aria-pressed="${src === k}" ${k === 'spotify' && !spOn() ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>
    ${spOn() ? `<div class="li"><div>${_t("Mes J’aime → titres likés Spotify")}<small>${_t("Chaque J’aime est aussi liké sur Spotify.")}</small></div>${tg('tgAutoLike', auto, _t("Envoyer mes J’aime vers Spotify"))}</div>` : ''}
    <div class="li"><div>${_t("Pour quelqu’un d’autre")}<small>${_t("Rien n’est appris pendant cette session.")}</small></div>${tg('tgOther', profile.paused, _t("Pour quelqu’un d’autre"))}</div>`;
  const pas = `<div class="li col"><div>${_t("Exclusions")}<small>${_t("Artistes et genres écartés avec ⊘ › Préciser.")}</small></div>
      ${ex.map(([kind, k, l, n]) => `<div class="ex"><span>${l} · <b>${esc(n)}</b></span><button type="button" data-unex="${kind}|${esc(k)}">${_t("Annuler")}</button></div>`).join('') || `<p class="muted">${_t("Aucune exclusion.")}</p>`}</div>
    <div class="li col"><div>${_t("Musique générée par IA")}<small>${_t("Jamais proposée : artistes IA reconnus publiquement, ceux que tu signales (« Fait par IA ? ») et la liste du robot.")}</small></div>
      ${Object.entries(IA.toi).map(([, e]) => `<div class="ex"><span>${_t("IA · <b>{0}</b>", [esc(e.name)])}</span><button type="button" data-unia="${esc(e.name)}">${_t("Annuler")}</button></div>`).join('') || `<p class="muted">${_t("Tu n’as signalé aucun artiste.")}</p>`}</div>`;
  const auj = `<div class="li col"><div>${_t("Sorties de tes artistes")}<small>${_t("La période couverte par le journal d’Aujourd’hui.")}</small></div>
      <div class="sw2 sw4" role="group" aria-label="${_t("Période des sorties")}">${DUREES.map(([n, l]) => `<button type="button" data-duree="${n}" aria-pressed="${n === du}">${l}</button>`).join('')}</div></div>
    <div class="li"><div>${_t("Cacher les titres déjà notés")}<small>${_t("Dans les Top 50 d’Aujourd’hui.")}</small></div>${tg('tgCacher', cach, _t("Cacher les titres que j’ai déjà notés"))}</div>`;
  const lgCour = store.get('app.langue', null);
  const appli = `<div class="li col"><div>${_t("Langue")}<small>${_t("Par défaut, celle de ton appareil.")}</small></div>
      <div class="sw2 lng" role="group" aria-label="${_t("Langue de l’appli")}"><button type="button" data-lang="" aria-pressed="${!lgCour}">${_t("Appareil")}</button>${PRETES.map(l => `<button type="button" data-lang="${l}" lang="${l}" aria-pressed="${lgCour === l}">${LANGUES[l]}</button>`).join('')}</div></div>
    <div class="li"><div>${_t("Tes données")}<small>${_t("Ce que Sillons garde, et pourquoi.")}</small></div><a class="pill" href="confidentialite.html">${_t("Confidentialité")}</a></div>
    <div class="li"><div>${_t("Importer mes likes Spotify")}<small>${_t("Sans Premium : le fichier « Télécharger tes données » de Spotify (Compte › Confidentialité), reçu par e-mail.")}</small></div><button type="button" class="pill" id="impSp">${_t("Choisir le fichier")}</button></div>
    <div class="li"><div>${_t("Télécharger mes données")}<small>${_t("Un fichier avec tes notes, tes artistes et tes réglages.")}</small></div><button type="button" class="pill" id="dlData">${_t("Télécharger")}</button></div>
    <div class="li"><div>${_t("Réduire les animations")}<small>${_t("Disques fixes, pas de transitions. Suit aussi le réglage du téléphone.")}</small></div>${tg('tgMotion', store.get('app.reduceMotion', false), _t("Réduire les animations"))}</div>
    <div class="li"><div>${_t("Le guide du premier lancement")}</div><button type="button" class="pill" id="reGuide">${_t("Revoir le guide")}</button></div>
    <div class="li"><div>${_t("Les guides des mondes")}<small>${_t("Ils se remontrent à la prochaine entrée dans chaque monde")}</small></div><button type="button" class="pill" id="reMondes">${_t("Revoir")}</button></div>
    <div class="li col"><div class="li-in"><div>${_t("Installer l’appli")}<small>${inst.installed ? _t("Sillons tourne en appli installée sur cet appareil.") : inst.prompt ? ("" + _t("Sur") + " ") + (platform === 'desktop' ? _t("cet ordinateur") : _t("ton écran d’accueil")) + _t(", comme une vraie appli.") : ("" + _t("Une icône Sillons sur") + " ") + (platform === 'desktop' ? _t("ton ordinateur") : _t("ton écran d’accueil")) + '.'}</small></div>
      <button type="button" class="pill" id="instBtn" ${inst.installed ? 'disabled' : ''}>${inst.installed ? _t("Installée") : _t("Installer")}</button></div>
      ${ui.instMsg ? `<p class="inst-msg" role="status">${esc(ui.instMsg)}</p>` : ''}</div>
    <div class="li"><div>${_t("Version")}<small>${_t("{0} · vérifiée à chaque ouverture", [esc(VERSION)])}</small></div><button type="button" class="pill" id="majBtn">${_t("Chercher une mise à jour")}</button></div>`;
  const avance = `<details class="sy-gh sub" data-g="gh"><summary>${_t("Synchro par dépôt GitHub")} <small>${_t("ancienne méthode, partagée avec le Labo")}</small></summary>
      <p class="muted">${_t("Tes notes et tes artistes suivis, identiques sur ton téléphone et ton ordinateur, grâce à un dépôt GitHub privé à toi. C’est la même synchro que le Labo : si elle y est déjà réglée sur cet appareil, elle marche ici aussi.")}</p>
      <p class="sy-st" id="ghSt" role="status"></p>
      <form id="syForm" class="sy-f" autocomplete="off">
        <label>${_t("Dépôt (pseudo/nom)")}<input type="text" id="syRepo" value="${esc(gh.repo)}" placeholder="${_t("ton-pseudo/sillons-notes")}" spellcheck="false" autocapitalize="off"></label>
        <label>${_t("Clé d’accès GitHub{0}", [ghOn() ? ` <small>${_t("(laisse vide pour garder la clé enregistrée)")}</small>` : ''])}<input type="password" id="syTok" placeholder="${ghOn() ? '••••••••' : 'github_pat_…'}" autocomplete="off" spellcheck="false"></label>
        <button type="submit" class="pill">${ghOn() ? _t("Mettre à jour") : _t("Connecter")}</button>
      </form>
      ${ghOn() ? `<div class="sy-b"><button type="button" class="pill" id="syNow">${_t("Synchroniser maintenant")}</button><button type="button" class="pill" id="syOff">${_t("Désactiver sur cet appareil")}</button></div>` : ''}
    </details>
    ${spOn() ? `<details class="sp-diag sub" data-g="diag"><summary>${_t("Diagnostic du lecteur Spotify")}</summary><pre id="spDiag">${esc(spJournal.join('\n') || _t("Rien pour l’instant : lance un titre en mode Spotify, puis reviens ici."))}</pre><button type="button" class="pill" id="spDiagCopy">${_t("Copier le diagnostic")}</button></details>` : ''}
    <div class="labo"><p>${_t("<b>Le Labo</b>")} <small>${_t("RÉSERVÉ AU FONDATEUR")}</small></p>
      <p>${_t("Renégat (notes de 1 à 5 et réordonnancement de playlist), Archives, Tops et Pépites restent dans l’ancienne app pour l’instant. Tes notes sont partagées entre les deux.")}</p>
      <p><a class="pill" href="../?labo">${_t("Ouvrir le Labo (ancienne app) {0}", [ic('ext')])}</a></p></div>`;
  return `<div class="reg">
    ${groupe('ecoute', 'speaker', _t("Écoute"), `${_t("{0} par défaut{1}{2}", [src === 'spotify' ? 'Spotify' : _t("Extraits 30 s"), spOn() ? (" " + _t("· J’aime") + " ") + (auto ? _t("envoyés") : _t("non envoyés")) + (" " + _t("à Spotify") + "") : '', profile.paused ? (" " + _t("· pour quelqu’un d’autre") + "") : ''])}`, ecoute)}
    ${groupe('pas', 'nope', _t("Ce que je ne veux pas entendre"), ex.length || nIA ? `${tn(ex.length, '{n} exclusion', '{n} exclusions')} · ${tn(nIA, '{n} artiste IA signalé', '{n} artistes IA signalés')}` : _t("Rien d’écarté · la musique IA est toujours filtrée"), pas)}
    ${groupe('auj', 'news', _t("Aujourd’hui"), `${_t("Sorties sur {0}{1}", [DUREES.find(d => d[0] === du)?.[1] || du + ' jours', cach ? (" " + _t("· titres notés cachés") + "") : ''])}`, auj)}
    ${groupe('appli', 'app', _t("Appli"), `${_t("Animations, installer, guide · v{0}", [esc(VERSION)])}`, appli)}
    ${dev() ? groupe('avance', 'code', _t("Avancé"), `${_t("Synchro GitHub{0}, diagnostic Spotify, le Labo", [ghOn() ? ' (active)' : ''])}`, avance) : ''}
  </div>`;
}

/**
 * Pose le profil par zones (en-tête, disque, comptes, chaque rangée et chaque intercalaire de la face B, goûts, chaque
 * groupe de réglages…) : seule une zone dont le HTML a changé est remplacée ; le reste du DOM (groupe ouvert, liste
 * qu'on fait défiler, champ en cours de saisie, animation) n'est pas touché. Si seules des pochettes (.dk) ont changé
 * dans une zone (lots de l'événement « pochettes »), on n'échange que ces images. Renvoie les zones remplacées.
 */
let zSig = ''; const zHtml = new Map();
// classes d'animation d'entrée passagères (in, entre) : hors de la comparaison, sinon la fin d'une animation reconstruirait la zone
const cle = h => h.replace(/ class="([^"]*?) (?:in|entre)"/g, ' class="$1"');
function poser(html) {
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const Z = [...tpl.content.querySelectorAll('[data-z]')];
  const sq = tpl.content.cloneNode(true); for (const z of sq.querySelectorAll('[data-z]')) z.replaceWith(document.createComment(z.dataset.z));
  const box = document.createElement('div'); box.append(sq); const sig = box.innerHTML;
  if (sig !== zSig || !view.firstElementChild) {
    zSig = sig; zHtml.clear(); for (const z of Z) zHtml.set(z.dataset.z, cle(z.outerHTML));
    view.replaceChildren(tpl.content); return [view];
  }
  const neufs = [];
  for (const z of Z) {
    const id = z.dataset.z, h = cle(z.outerHTML); if (zHtml.get(id) === h) continue;
    const old = view.querySelector(`[data-z="${id}"]`); zHtml.set(id, h);
    if (!old) { zSig = ''; return poser(html); }
    if (memeSansPochettes(old, z)) continue;
    old.replaceWith(z); neufs.push(z);
  }
  return neufs;
}
/** Échange en place les pochettes (.dk) qui diffèrent, si c'est la seule différence entre l'ancienne zone et la neuve. */
function memeSansPochettes(old, z) {
  const a = [...old.querySelectorAll('i.dk')], b = [...z.querySelectorAll('i.dk')]; if (a.length !== b.length || !a.length) return false;
  const nu = n => { const c = n.cloneNode(true); c.querySelectorAll('i.dk').forEach(x => x.remove()); c.querySelectorAll('[data-b]').forEach(x => x.removeAttribute('data-b')); return cle(c.outerHTML); };
  if (nu(old) !== nu(z)) return false;
  a.forEach((x, i) => { if (x.outerHTML !== b[i].outerHTML) x.replaceWith(b[i].cloneNode(true)); });
  return true;
}
/** Lignes d'état mises à jour seules (synchro Google, synchro GitHub) : hors du HTML des zones, donc sans redessin. */
function majEtats() {
  const n = $('#nuSt', view); if (n && n.textContent !== nuTexte()) n.textContent = nuTexte();
  const g = $('#ghSt', view); if (g) { const h = ghStatut(); if (g.innerHTML !== h) g.innerHTML = h; }
}

function draw() {
  if (!view) return;
  const c = counts(), me = spOn() ? store.get('spMe', null) : null, nF = Object.keys(R.follows).length;
  const nom = me?.name || NU.user?.nom || (NU.user?.email || '').split('@')[0] || '';
  const photo = safeImg(me?.img) || safeImg(spOn() ? store.get('app.spPhoto', null)?.url : '') || safeImg(NU.user?.photo);
  const own = Object.values(R.rates).filter(e => e.src !== 'spotify' && e.at), first = own.reduce((m, e) => Math.min(m, e.at), Date.now());
  const since = own.length ? new Date(first).toLocaleDateString(LOC, { month: 'long', year: 'numeric' }) : '';
  const parts = partsMondes(), pr = portrait(), hide = store.get('app.portraitHide', {}), D = decades(); D.list = (D.list || []).filter(([d]) => d >= 1950); // rien avant les années 50
  const PA = paysAimes(), nouveau = !c.total && !parts && !nF;
  const nLk = likesTous().length, nRel = cachedCount(), nPl = Array.isArray(ui.pls) ? ui.pls.length : null;
  chargerPlaylists();
  // on rend le focus là où il était (le profil se redessine à chaque changement)
  const a = document.activeElement, foc = a && view.contains(a) ? (a.id ? '#' + CSS.escape(a.id) : a.dataset.fb ? `[data-fb="${a.dataset.fb}"]${a.classList.contains('go2') ? '.go2' : '.tr-b'}` : a.dataset.src ? `[data-src="${a.dataset.src}"]` : a.dataset.duree ? `[data-duree="${a.dataset.duree}"]` : a.matches('summary') ? `[data-g="${a.parentElement.dataset.g}"]>summary` : null) : null;
  const scroll = scrollY;
  const faces = Object.values(R.follows).slice(0, 3);
  const html = `${header({ titre: _t("Profil"), profil: true }).replace(/^\s*<header/, '<header data-z="hd"')}
  <div class="pv">${navigator.onLine === false ? `<p class="horsl" data-z="horsl" role="status">${_t("{0} Hors ligne : tes notes restent ici et se synchroniseront au retour du réseau.", [I('off')])}</p>` : ''}
  <div class="top"><div class="cg"><div class="cg-in">
    <section class="hero" data-z="hero" aria-labelledby="pfNom">
      <h1 class="sr" id="pfNom">${_t("Profil de {0}", [esc(nom || 'toi')])}</h1>
      ${disque(parts, nom, photo)}
      <p class="cap">${(since ? `${_t("Pressé depuis {0} ·", [esc(since)])} ` : !c.total ? ("" + _t("Disque vierge ·") + " ") : '') + tn(c.total, '{n} note', '{n} notes')}</p>
      ${parts ? `<ul class="leg" aria-label="${_t("Part de chaque monde dans ce que tu lances et écoutes")}">${parts.map(p => `<li><a href="#/${p.k}"><i style="background:${p.col}"></i>${p.nom} <b>${p.pc} %</b></a></li>`).join('')}</ul>
        <p class="leg-n">${_t("La part de chaque monde dans ce que tu lances et écoutes dans Sillons.")}</p>`
      : `<p class="leg-v">${_t("Écoute dans les quatre mondes : ton disque prendra leurs couleurs.")}</p>`}
    </section>
    ${accHtml(me)}
  </div></div><div class="cd">
    <div class="sec"><h2 id="fbH">${_t("Face B")}</h2><span>${_t("ta musique")}</span></div>
    <div class="fbl" role="group" aria-labelledby="fbH">
      ${rangee('b1', 'B1', `<span class="cvl">${ic('heartFull')}</span>`, _t("Titres likés"), nLk ? `${tn(nLk, '{n} titre', '{n} titres')}` : `<span class="hint">${_t("Touche ♥ dans le lecteur pour remplir ta face B.")}</span>`, b1,
        nLk ? `<button type="button" class="go2 p" id="likesPlay" aria-label="${_t("Lecture aléatoire de tes titres likés")}">${I('shuffle')}</button>${chevB('b1', _t("tes titres likés"))}` : '')}
      ${rangee('b2', 'B2', spOn() && Array.isArray(ui.pls) && ui.pls.some(p => safeImg(p.img)) ? `<span class="stack">${plsTriees().filter(p => safeImg(p.img)).slice(0, 3).map(p => `<span class="cv" style="background-image:url('${esc(p.img)}')"></span>`).join('')}</span>` : `<span class="cvn">${I('list')}</span>`, _t("Mes playlists"), spOn() ? (nPl != null ? `${tn(nPl, '{n} playlist Spotify', '{n} playlists Spotify')}` : _t("Tes playlists Spotify")) : `<span class="hint">${_t("Relie Spotify pour les retrouver ici.")}</span>`, b2)}
      ${rangee('b3', 'B3', faces.length ? `<span class="faces">${faces.map((f, i) => `<i style="${safeImg(f.pic) ? `background-image:url('${esc(f.pic)}')` : `background:${['#E9DAC2', '#FF8A5C', '#D9B45A'][i]}`}">${safeImg(f.pic) ? '' : esc((f.name || '?')[0].toUpperCase())}</i>`).join('')}</span>` : `<span class="cvn">${I('user')}</span>`, _t("Artistes suivis"), nF ? `${tn(nF, '{n} suivi', '{n} suivis')}${nRel ? ` ${tn(nRel, '· {n} sortie neuve', '· {n} sorties neuves')}` : ''}` : `<span class="hint">${_t("« Suivre » un artiste : ses sorties arrivent dans le journal.")}</span>`, b3)}
      ${rangee('b4', 'B4', `<span class="cvn">${I('notes')}</span>`, _t("Mes notes"), c.total ? `${_t("{0} J’aime", [nfr(c.like)])} · ${tn(c.meh, '{n} mitigé', '{n} mitigés')} · ${_t("{0} J’aime pas", [nfr(c.dislike)])}` : `<span class="hint">${_t("J’aime, Mitigé ou J’aime pas : tout ce que tu notes.")}</span>`, () => b4(c),
        c.total ? `<button type="button" class="go2 p" id="notesShuffle" aria-label="${_t("Lecture aléatoire de mes notes {0}", [LAB[ui.tab]])}">${I('shuffle')}</button>${chevB('b4', 'mes notes')}` : '')}
    </div>

    <div class="sec" data-z="gsec"><h2 id="ph-h">${_t("Tes goûts")}</h2><span>${c.like ? `${_t("d’après tes {0} J’aime", [nfr(c.like)])}` : _t("encore vierge")}</span></div>
    <section class="phr" data-z="phr" aria-labelledby="ph-h">
      ${pr ? `<q>${pr.map(p => p.mark ? `<mark>${esc(p.txt)}</mark>` : esc(p.txt)).join('')}</q>
      <div class="bt"><button type="button" class="chip${store.get('app.portraitOk', 0) ? ' ok' : ''}" id="phOk" aria-pressed="${!!store.get('app.portraitOk', 0)}">${I('check')}${store.get('app.portraitOk', 0) ? _t("C’est moi ✓") : _t("C’est moi")}</button><button type="button" class="chip" id="phFix" aria-expanded="${ui.fix}" aria-controls="phFixBox">${_t("Corriger")}</button></div>
      <div class="fix ${ui.fix ? 'on' : ''}" id="phFixBox">${pr.filter(p => p.mark).map(p => `<div><span>${esc(p.txt)}</span><button type="button" data-hide="${esc(p.id)}">${_t("Pas moi")}</button></div>`).join('')}
        ${Object.keys(hide).length ? `<div><span>${_t("{0} élément(s) écarté(s) du portrait", [Object.keys(hide).length])}</span><button type="button" id="phReset">${_t("Tout remettre")}</button></div>` : ''}</div>`
      : `<p class="wait">${_t("Ton portrait se gravera après tes 5 premiers J’aime{0} : tes artistes, tes décennies, tes pays.", [c.like ? ` ${_t("(encore {0})", [5 - c.like])}` : ''])}</p>`}
    </section>
  </div></div>

  ${D.list.length || PA.total ? `<div class="gg" data-z="gg">
    <section class="box"><h3>${_t("Tes décennies")} <small>${D.list.length ? _t("pic : années {0}", [(d => d >= 2000 ? d : String(d).slice(2))([...D.list].sort((a, b) => b[1] - a[1])[0][0])]) : ''}</small></h3>
      ${D.list.length ? `<div class="dec-w">${arcs(D.list)}</div><p class="cap">${_t("Un sillon par décennie · touche-en un pour son compte")}</p>` : `<p class="wait">${_t("Tes J’aime graveront un sillon par décennie.")}</p>`}</section>
    <section class="box" id="pfPays"><h3>${_t("Tes pays")} <small>${PA.L.length ? `${tn(PA.L.length, '{n} pays', '{n} pays')}` : ''}</small></h3>
      ${paysHtml()}</section>
  </div>` : ''}

  <div class="sec" id="pfReg"><h2>${_t("Réglages")}</h2><span>${_t("notes de pressage")}</span></div>
  ${reglages(me)}
  <p class="foot">${_t("Sillons · version {0}", [esc(VERSION)])}</p>
  </div>`;
  const neufs = poser(html);
  view.classList.toggle('nv', nouveau);
  ui.anim = null; ui.vu = true;
  // origine des artistes aimés : calcul paresseux (une fois par ouverture du profil, quand le navigateur est libre)
  if (!ui.ana && PA.total) { ui.ana = true; idle(() => analyser(() => !!view?.isConnected && !view.hidden && location.hash.startsWith('#/profil')), 3000); }
  // zones neuves : état ouvert des groupes (sans animation : ui.reg ne change pas), lignes d'état, focus, écouteurs
  for (const d of view.querySelectorAll('details[data-g]')) { const o = ouvertG(d.dataset.g); if (d.open !== o) d.open = o; }
  majEtats();
  if (!neufs.length) return;
  if (scroll && scrollY !== scroll) scrollTo(0, scroll);
  if (foc && !view.contains(document.activeElement)) $(foc, view)?.focus({ preventScroll: true });
  const dans = sel => { const n = $(sel, view); return n && !n.dataset.b && neufs.some(z => z.contains(n)) ? (n.dataset.b = 1, n) : null; };
  dans('#syForm')?.addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.currentTarget, b = f.querySelector('button'); b.disabled = true; b.textContent = _t("Vérification…");
    try { ui.syMsg = await connecter($('#syRepo', view).value, $('#syTok', view).value); ui.syErr = false; } catch (e) { ui.syMsg = ("" + _t("Connexion impossible :") + " ") + e.message; ui.syErr = true; }
    draw();
  });
  const q = dans('#folQ'), res = $('#folRes', view);
  if (q) { brancherRecherche(q, res); q.addEventListener('input', () => { ui.folQ = q.value; }); if (ui.folQ) q.dispatchEvent(new Event('input')); }
  // recherche dans mes notes / mes likés / une playlist : on redessine, puis on rend le curseur où il était
  for (const [id, k] of [['notesQ', 'nq'], ['plQ', 'plQ'], ['likesQ', 'lq']]) {
    const inp = dans('#' + id); if (!inp) continue;
    let tq = 0;
    inp.addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(() => { ui[k] = inp.value; const pos = inp.selectionStart; draw(); const n = $('#' + id, view); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { } } }, 200); });
  }
}

async function ouvrirPlaylist(i) {
  const p = plsTriees()[+i]; if (!p) return;
  ui.plOpen = p.id; ui.plNom = p.nom; ui.plQ = ''; ui.plT = null; draw();
  try { ui.plT = (await spPlaylistTitres(p.id, 1000)).map(x => enItem(x, ("" + _t("Ta playlist ·") + " ") + p.nom)); }
  catch (err) { toast(spErrMsg(err), { err: true }); ui.plOpen = null; }
  draw(); $('#plBack', view)?.focus();
}
/** Tes pays › un pays : sa station dans Ailleurs (même enregistrement que « embarquer »). */
function ouvrirPays(iso) {
  if (store.get('app.ailleurs', null)?.iso !== iso) store.set('app.ailleurs', { iso });
  import('../mondes/ailleurs.js?v=2026.12.21-1').then(({ ailleursState: A }) => { if (A.iso !== iso) { A.iso = iso; A.num = 1; A.pool = []; } location.hash = '#/ailleurs'; });
}
const regler = (k, v) => { store.set(k, v); emit('sync', k); };

function bind() {
  document.addEventListener('click', async e => {
    if (!view || !view.isConnected || !view.contains(e.target)) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.dec) { montrerDec(t.dataset.dec); return; }
    if (t.dataset.pays) { ouvrirPays(t.dataset.pays); return; }
    if (t.dataset.fb) { const id = t.dataset.fb; ui.open = ui.open === id ? null : id; ui.anim = ui.open; draw(); if (ui.open) $(`#fb-${id} input, #fb-${id} button`, view)?.focus({ preventScroll: true }); else $(`[data-fb="${id}"].tr-b`, view)?.focus(); }
    else if (t.id === 'accG' || t.id === 'accS') { const k = t.id === 'accG' ? 'g' : 's'; ui.acc = ui.acc === k ? null : k; ui.anim = 'acc'; draw(); }
    else if (t.id === 'phOk') { store.set('app.portraitOk', Date.now()); toast(_t("Merci : ton portrait est validé.")); draw(); }
    else if (t.id === 'phFix') { ui.fix = !ui.fix; draw(); }
    else if (t.dataset.hide) { const h = store.get('app.portraitHide', {}); h[t.dataset.hide] = Date.now(); store.set('app.portraitHide', h); draw(); }
    else if (t.id === 'phReset') { store.set('app.portraitHide', null); draw(); }
    else if (t.dataset.tab) { ui.tab = t.dataset.tab; ui.shown = 30; draw(); $(`#tab-${ui.tab}`)?.focus(); }
    else if (t.dataset.k && t.dataset.r) { const e2 = R.rates[t.dataset.k]; if (!e2) return; setRate(e2, e2.r === t.dataset.r ? null : t.dataset.r); }
    else if (t.dataset.play != null) { const L = notesListe().map(e => enItem(e, ("" + _t("Tes notes ·") + " ") + LAB[ui.tab])); jouerChoisi(L, +t.dataset.play, ("" + _t("Mes notes ·") + " ") + LAB[ui.tab]); }
    else if (t.id === 'notesPlay' || t.id === 'notesShuffle') { const L = melange(notesListe().map(e => enItem(e, ("" + _t("Tes notes ·") + " ") + LAB[ui.tab]))); if (L.length) setQueue(L, { ctx: { label: ("" + fr("Mes notes ·") + " ") + LAB[ui.tab] + (" " + fr("(aléatoire)") + ""), tout: true }, autoplay: true }); else toast(_t("Aucune note ici pour l’instant.")); }
    else if (t.dataset.lk != null) { jouerDansLOrdre(likesListe(), +t.dataset.lk, _t("Mes titres likés")); }
    else if (t.id === 'likesPlay') { const L = melange(likesListe()); if (L.length) setQueue(L, { ctx: { label: fr("Mes titres likés (aléatoire)"), tout: true }, autoplay: true }); }
    else if (t.id === 'likesMore') { ui.lkShown += 100; draw(); }
    else if (t.dataset.pl != null) { await ouvrirPlaylist(t.dataset.pl); }
    else if (t.id === 'plBack') { ui.plOpen = null; ui.plT = null; ui.plQ = ''; draw(); $('[data-pl]', view)?.focus(); }
    else if (t.dataset.plt != null) { const L = filtre(ui.plT || [], ui.plQ); jouerDansLOrdre(L, +t.dataset.plt, ("" + _t("Playlist ·") + " ") + ui.plNom); }
    else if (t.id === 'plShuffle') { const L = melange(filtre(ui.plT || [], ui.plQ)); if (L.length) setQueue(L, { ctx: { label: ("" + fr("Playlist ·") + " ") + ui.plNom + (" " + fr("(aléatoire)") + ""), tout: true }, autoplay: true }); }
    else if (t.id === 'suggBtn') { t.disabled = true; await proposerArtistes(); t.disabled = false; }
    else if (t.id === 'notesMore') { ui.shown += 50; draw(); }
    else if (t.dataset.src) { setSource(t.dataset.src, true); draw(); }
    else if (t.dataset.duree) { regler('app.auj.duree', +t.dataset.duree); draw(); }
    else if (t.id === 'tgCacher') { regler('app.auj.cacher', !store.get('app.auj.cacher', false)); draw(); }
    else if (t.id === 'tgOther') { profile.paused = !profile.paused; session.set('other', profile.paused); emit('player', P); draw(); }
    else if (t.id === 'nuIn') { await nuConnecter(); draw(); }
    else if (t.id === 'nuOut') { await nuDeconnecter(); ui.acc = null; toast(_t("Déconnecté : tes notes restent sur cet appareil.")); draw(); }
    else if (t.id === 'nuNow') { await synchroniserMaintenant(); toast(_t("Synchronisé.")); draw(); }
    else if (t.id === 'syNow') { ui.syMsg = ''; await tirer(); draw(); }
    else if (t.id === 'syOff') { desactiver(); ui.syMsg = _t("Synchro désactivée sur cet appareil (tes notes restent dans le dépôt)."); ui.syErr = false; draw(); }
    else if (t.dataset.unia) { signalerIA(t.dataset.unia, false); }
    else if (t.dataset.unf) { await basculerSuivi({ nom: t.dataset.unf }); draw(); }
    else if (t.dataset.unex) { const [kind, k] = t.dataset.unex.split('|'); unexclude(kind, k); }
    else if (t.id === 'spDiagCopy') { try { await navigator.clipboard.writeText(spJournal.join('\n')); toast(_t("Diagnostic copié.")); } catch { toast(_t("Copie impossible : sélectionne le texte à la main."), { err: true }); } }
    else if (t.id === 'spIn') { if (!aCle()) ouvrirCle({ depuis: 'profil' }); else try { await spLogin(); } catch (err) { toast(err.message, { err: true }); } }
    else if (t.id === 'spCle') ouvrirCle({ depuis: 'changer' });
    else if (t.id === 'spOut') { spLogout(); ui.acc = null; ui.pls = undefined; ui.plOpen = null; toast(_t("Spotify déconnecté sur cet appareil.")); draw(); }
    else if (t.id === 'spSync') { t.disabled = true; t.textContent = _t("Synchronisation…"); try { const n = await syncLikes(); toast(`${_t("{0} likes synchronisés{1}.", [nfr(R.likes.length), n ? `${_t(", dont {0} nouveaux J’aime", [n])}` : ''])}`); } catch (err) { toast(spErrMsg(err), { err: true }); } draw(); }
    else if (t.id === 'tgAutoLike') { store.set('autoLike', !store.get('autoLike', true)); draw(); }
    else if (t.dataset.lang != null) { if ((t.dataset.lang || null) !== store.get('app.langue', null)) changerLangue(t.dataset.lang || null); }
    else if (t.id === 'tgMotion') { const v = !store.get('app.reduceMotion', false); store.set('app.reduceMotion', v); motion.apply(v); draw(); }
    else if (t.id === 'reGuide') openGuide();
    else if (t.id === 'impSp') choisirExportSpotify((m, err) => { toast(m, { err }); draw(); });
    else if (t.id === 'dlData') { exporterDonnees(); toast('Fichier « sillons-mes-donnees.json » téléchargé.'); }
    else if (t.id === 'nuSuppr') toast(_t("Supprimer ton compte efface pour toujours tes notes, artistes et réglages en ligne. Ce qui est sur cet appareil reste."), { ms: 9000, actions: [{ label: _t("Supprimer"), u: true, fn: async () => {
      try { await supprimerCompte(); ui.acc = null; toast(_t("Compte supprimé. Tes données en ligne sont effacées.")); draw(); }
      catch (err) { toast(("" + _t("Suppression impossible :") + " ") + (err.message || err), { err: true }); }
    } }] });
    else if (t.id === 'reMondes') { revoirMondes(); toast(_t("Les guides se remontreront à ta prochaine entrée dans chaque monde.")); }
    else if (t.id === 'instBtn') { const r = await install(); ui.instMsg = r.msg; draw(); }
    else if (t.id === 'majBtn') { t.disabled = true; const v = await checkUpdate(true); toast(v == null ? _t("Impossible de vérifier (réseau ?).") : v === VERSION ? _t("Sillons est à jour.") : _t("Nouvelle version trouvée : touche « Recharger » en haut.")); draw(); }
  });
  // tes décennies : survol / toucher d'un arc → sa valeur au centre
  document.addEventListener('pointerover', e => { const g = e.target.closest?.('.arc[data-dec]'); if (g && view?.contains(g)) montrerDec(g.dataset.dec); });
  document.addEventListener('focusin', e => { const b = e.target.closest?.('.dec-l [data-dec]'); if (b && view?.contains(b)) montrerDec(b.dataset.dec); });
  // groupes de réglages : on retient ceux qui sont ouverts (le profil se redessine souvent)
  document.addEventListener('toggle', e => {
    const d = e.target; if (!view?.contains?.(d) || !d.dataset?.g) return;
    // un <details> recréé ou rouvert par le code émet aussi un toggle « de confiance » : on n'anime que si l'état change vraiment
    const g = d.dataset.g, avant = ouvertG(g); if (d.open) { ui.reg.add(g); ui.reg.delete('!' + g); if (!avant) { d.classList.add('ouvre'); setTimeout(() => d.classList.remove('ouvre'), 400); } } else { ui.reg.delete(g); ui.reg.add('!' + g); }
  }, true);
  // onglets : flèches gauche / droite
  document.addEventListener('keydown', e => {
    const t = e.target.closest?.('[role="tab"][data-tab]'); if (!t || !view?.contains(t)) return;
    const order = ['like', 'meh', 'dislike'], d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault(); ui.tab = order[(order.indexOf(ui.tab) + d + 3) % 3]; draw(); $(`#tab-${ui.tab}`)?.focus();
  });
}
bind();
// un seul redessin par image, même si la synchro émet plusieurs événements d'affilée (notes, lancements, état)
let reT = 0;
const re = () => { if (!view?.isConnected || reT) return; reT = requestAnimationFrame(() => { reT = 0; if (view?.isConnected) draw(); }); };
on('rates', re); on('spotify', re); on('install', re);
// pochettes trouvées (par lots) : on n'échange que les images des listes ouvertes, rien d'autre
on('pochettes', re);
// état de la synchro : on ne retouche que sa ligne (pas tout le profil, ni la liste B1 qu'on est en train de faire défiler)
on('nuage', () => {
  const sm = view?.isConnected && $('#nuSt', view);
  if (sm && nuVu === (NU.user?.uid || '') + '|' + (NU.etat === 'erreur') + '|' + NU.err) sm.textContent = nuTexte(); else re();
}); on('releases', re); on('lancements', re); on('origines', re);
// synchro GitHub : seulement sa ligne d'état (le formulaire, le groupe ouvert et le focus restent)
on('synchro', () => { if (view?.isConnected) majEtats(); });
addEventListener('online', re); addEventListener('offline', re);
