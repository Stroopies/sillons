// Monde Ailleurs : voyager. Une destination = une station (maquette moodboard-v5, notes 09-identite-v4 et 11-identite-v5).
//  - en-tête : la carte d'embarquement (port d'attache de l'utilisateur ✈ code de la destination), talon « EN CONTINU » et passeport ;
//  - choisir : le tableau des départs à palettes + la carte murale en aplats (sans noms), dans une fenêtre
//    ouverte le temps de choisir (téléphone) ou à gauche en grand (ordinateur large) ;
//  - la station : un flux continu de cartes postales du pays, une par morceau (titre en grosses lettres, scène
//    parmi six ambiances) ; on la retourne (verso : artiste, raison, écoutes, année), on la garde (tampon GARDÉ =
//    J'aime) ou on la passe ; hublot au ciel de l'heure locale, heure et météo de là-bas, étiquette de bagage,
//    petit avion qui avance pendant le morceau ;
//  - le passeport (écran secondaire) : visas conseillés d'après tes goûts, défis par continent, carte du monde de tes écoutes.
// Données : stock Ailleurs du pays dans la base Spotify (ailleurs/<iso>.json), mélangé ; extraits Deezer par l'id
// pré-trouvé ; repli sur le Top 50 du pays ou sa case Hier récente si le stock manque.
import { $, $$, esc, ic, motion, norm } from '../util.js?v=2026.12.18-66';
import { prendreArg, lienStation, partagerStation, ICONE_PARTAGE } from '../partage.js?v=2026.12.18-66';
import { on as surEvt } from '../events.js?v=2026.12.18-66';
import { store } from '../store.js?v=2026.12.18-66';
import { canon } from '../synchro.js?v=2026.12.18-66';
import { on } from '../events.js?v=2026.12.18-66';
import { P, current, upcoming, setQueue, next, source, seekable } from '../player.js?v=2026.12.18-66';
import { getRate, setRate, isExcludedArtist, profile } from '../rates.js?v=2026.12.18-66';
import { header } from '../ui/header.js?v=2026.12.18-66';
import { toast } from '../ui/toast.js?v=2026.12.18-66';
import { openLayer, closeLayer } from '../ui/couches.js?v=2026.12.18-66';
import { lienArtiste } from '../ui/artiste.js?v=2026.12.18-66';
import * as base from '../base.js?v=2026.12.18-66';
import { GEO, DEPART, CONTINENTS, continentDe, choisirDepart, km, heureLocale } from './ailleurs-geo.js?v=2026.12.18-66';
import { distances } from '../gouts.js?v=2026.12.18-66';
import { proj, W as MW, H as MH } from './ailleurs-carte.js?v=2026.12.18-66';
import { PAYS, SPHERE, GRAT } from './monde-110m.js?v=2026.12.18-66';
import { NU } from '../nuage.js?v=2026.12.18-66';
import { spOn, spApi } from '../spotify.js?v=2026.12.18-66';
import { VERSION } from '../version.js?v=2026.12.18-66';
import { t as _t, fr, tl, pays, LOC, tn, LANGUE } from '../i18n.js?v=2026.12.18-66';

// feuille de style du monde, chargée une fois (index.html n'est pas modifié)
for (const href of [new URL('../../css/ailleurs.css?v=' + VERSION, import.meta.url).href, 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Courier+Prime:wght@700&display=swap']) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
}

const PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
const SCENES = ['sunset', 'night', 'sea', 'city', 'desert', 'rain'];
const SRC = { top50: _t("Top 50 du pays"), viral50: _t("Viral 50 du pays"), playlist: _t("playlist du pays"), decouvert: _t("découvert sur place"), artiste: _t("artiste du pays") };
const STAMP_C = ['#14315C', '#B8402A', '#0F5F6E', '#7A1F2B', '#1F4FA0'];
const hash = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7) >>> 0;
/** Pochette en grand (Spotify : 640 px ; Deezer : 500 px). */
const coverUrl = u => !u || !/^https:/.test(u) ? '' : u.replace(/ab67616d0000(4851|1e02)/, 'ab67616d0000b273').replace(/\/(56x56|120x120|250x250)-/, '/500x500-');
const MOIS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const today = () => { const d = new Date(); return `${d.getDate()}·${MOIS[d.getMonth()]}`; };

// ---------------- état ----------------
const SAVED = store.get('app.ailleurs', null) || {};
const A = {
  iso: SAVED.iso || null, pick: null,
  ix: null, pool: [], pi: 0, name: '', view: null, num: 1, loading: false, flipped: false, topKey: null, wx: null,
};
const passeport = () => store.get('app.passeport', {});
// Port d'attache : fixé une fois pour le compte, d'après le pays où l'on se trouve à la première ouverture (fuseau
// horaire, sinon région de la langue), puis synchronisé. Horodatage « ancien » et décroissant avec le temps : la valeur
// déjà présente sur le compte l'emporte toujours, et entre deux appareils neufs, la plus ancienne gagne.
if (store.get('app.depart', null) == null) {
  const iso = choisirDepart(null).auto; store.set('app.depart', iso);
  const reg = store.get('app.nuage.reg', {}); if (!reg['app.depart']) { reg['app.depart'] = { v: iso, at: Math.round((4e12 - Date.now()) / 1e3) }; store.set('app.nuage.reg', reg); }
}
choisirDepart(store.get('app.depart', null));
const DV = () => DEPART.g[0], DC = () => DEPART.g[3];
function tamponner(iso, champ) {
  const p = passeport(), e = p[iso] || { premier: Date.now(), visites: 0, gardes: 0 };
  e[champ] = (e[champ] || 0) + 1; e.dernier = Date.now(); p[iso] = e; store.set('app.passeport', p);
}
const geo = iso => GEO[iso] || null;
const villeFr = iso => geo(iso)?.[0] || A.ix?.pays?.[iso]?.nom || iso.toUpperCase();   // en français : pour les libellés enregistrés
const ville = iso => geo(iso)?.[0] ? _t(geo(iso)[0]) : nomPays(iso);
const nomPays = iso => pays(iso, A.ix?.pays?.[iso]?.nom || iso.toUpperCase());
/** Pays proposés : ceux du stock Ailleurs de la base (et dont on sait dessiner le voyage). */
const destinations = () => Object.keys(A.ix?.pays || {}).filter(iso => GEO[iso] && (A.ix.pays[iso].titres || 0) > 0);

// ---------------- mélange de la station ----------------
/**
 * Mélange « intelligent » : sans doublons ni titres notés « J'aime pas » ou d'artistes écartés ;
 * on alterne deux titres connus (moitié la plus écoutée) et un moins connu, sans reprendre un artiste
 * parmi les 4 précédents quand c'est possible.
 */
/**
 * Mélange de la station (sans doublons, sans titres notés « J'aime pas » ni artistes écartés).
 * Origine des titres (champ `origine` du robot) : `pays` (artistes du pays) en priorité, `audience` (artistes très
 * écoutés dans le pays) ensuite, `inconnu` en complément ; `etranger` exclu sauf si le stock est trop maigre.
 * Ordre : motif pays, pays, audience, pays, pays, inconnu… ; dans chaque groupe, deux connus pour un moins connu,
 * et jamais un des 4 derniers artistes quand c'est possible.
 * Anciennes données sans `origine` : on se rabat sur la source (« artiste » = du pays).
 */
function melange(titres, sansCles = new Set()) {
  const seen = new Set(), G = { pays: [], audience: [], inconnu: [], etranger: [] };
  const avecOrigine = titres.some(t => t.origine);
  for (const t of titres) {
    const it = base.piste(t), k = norm(it.title) + '|' + norm(it.artists[0]);
    if (seen.has(t.id) || seen.has(k) || sansCles.has(it.key)) continue; seen.add(t.id); seen.add(k);
    if (getRate(it)?.r === 'dislike' || isExcludedArtist(it)) continue;
    it.src = t.source;
    it.origine = avecOrigine ? (G[t.origine] ? t.origine : 'inconnu') : (t.source === 'artiste' ? 'pays' : 'inconnu');
    G[it.origine].push(it);
  }
  // Ailleurs = musique locale uniquement : « inconnu » et « etranger » seulement si le pays n'a presque rien
  if (G.pays.length + G.audience.length >= 40) G.inconnu = [];
  else if (G.pays.length + G.audience.length + G.inconnu.length < 40) G.inconnu.push(...G.etranger);
  // dans chaque groupe : tirage aléatoire pondéré (Efraimidis-Spirakis, clé u^(1/w)) : les titres les plus écoutés
  // sortent plus souvent en tête, sans jamais être toujours les mêmes ; connus / moins connus alternent ensuite
  const poids = it => Math.pow(1 + Math.log10(1 + (it.ecoutes || 0)), 2.2);
  const tirage = L => L.map(it => [Math.pow(Math.random() || 1e-9, 1 / poids(it)), it]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
  const split = L => { const m = L.map(x => x.ecoutes || 0).sort((a, b) => b - a)[Math.floor(L.length * .45)] || 0, T = tirage(L); return { c: T.filter(x => (x.ecoutes || 0) > m), a: T.filter(x => (x.ecoutes || 0) <= m), n: 0 }; };
  const S = { pays: split(G.pays), audience: split(G.audience), inconnu: split(G.inconnu) };
  const last = [], out = [];
  const take = B => { if (!B.length) return null; let j = B.findIndex((x, n) => n < 12 && !last.includes(norm(x.artists[0]))); if (j < 0) j = 0; return B.splice(j, 1)[0]; };
  const from = g => { const s2 = S[g]; if (!s2.c.length && !s2.a.length) return null; const it = s2.n++ % 3 === 2 ? take(s2.a) || take(s2.c) : take(s2.c) || take(s2.a); return it; };
  const MOTIF = ['pays', 'pays', 'audience', 'pays', 'pays', 'pays'], ORDRE = ['pays', 'audience', 'inconnu'];
  for (let n = 0; ; n++) {
    const it = from(MOTIF[n % MOTIF.length]) || ORDRE.map(from).find(Boolean);
    if (!it) break; out.push(it); last.push(norm(it.artists[0])); if (last.length > 4) last.shift();
  }
  return out;
}
const ORIG = { pays: _t("artiste du pays"), audience: _t("très écouté dans le pays"), etranger: _t("succès venu d’ailleurs") };
const decorer = it => ({ ...it, world: 'ailleurs', iso: A.iso, why: `${_t("Ailleurs · {0}, {1}{2}{3}", [ville(A.iso), nomPays(A.iso), ORIG[it.origine] ? ' · ' + ORIG[it.origine] : it.src && SRC[it.src] ? ' · ' + SRC[it.src] : '', it.ecoutes ? ' · ' + base.ecoutesTxt(it.ecoutes) + (" " + _t("d’écoutes") + "") : ''])}` });

/** Charge le stock d'un pays (avec repli) et prépare la station. */
async function charger(iso, reprise = true) {
  A.loading = true; paint();
  let titres = (await base.ailleurs(iso))?.titres || [];
  // musique locale de TOUTES les époques : on ajoute les titres d'artistes du pays rangés par décennie (cases Hier),
  // jamais les tubes étrangers qu'on y écoutait (source « playlist » / « classement » sans origine locale)
  const ix = await base.hierIndex().catch(() => null), decs = ix?.decennies || [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
  if (ix?.pays?.[iso]) {
    const cases = await Promise.all(decs.map(d => base.hierCase(iso, d).catch(() => [])));
    for (const L of cases) for (const t of L) {
      const local = t.origine ? (t.origine === 'pays' || t.origine === 'audience') : !['playlist', 'classement', 'radio'].includes(t.source);
      if (local) titres.push({ ...t, origine: t.origine || 'pays', source: t.source || 'artiste' });
    }
  }
  if (titres.length < 20) { // repli : Top 50 du pays, puis sa case Hier récente
    const t = await base.top50(iso).catch(() => null);
    if (t?.titres) titres = titres.concat(t.titres.map(x => ({ titre: x.titre, id: x.uri.split(':').pop(), artistes: x.artistes.map(a => [a.uri.split(':').pop(), a.nom]), ecoutes: x.ecoutes, pochette: x.pochette, deezer: x.deezer, source: 'top50' })));
    if (titres.length < 20) for (const d of [2020, 2010]) titres = titres.concat(await base.hierCase(iso, d).catch(() => []));
  }
  A.loading = false;
  if (A.iso !== iso) return false;
  A.pool = melange(titres).map(decorer); A.pi = 0;
  // la station reprend où on l'avait laissée (carte courante et cartes suivantes), même après un rechargement
  const sv = store.get('app.ailleurs', null);
  if (reprise && sv?.iso === iso && sv.file?.length) {
    // raisons écrites dans la langue de l'appareil qui a enregistré la file : reprises seulement dans la même langue
    const ml = (sv.lg || 'fr') === LANGUE;
    const file = sv.file.filter(x => x && x.key && getRate(x)?.r !== 'dislike').map(x => ({ ...x, preview: '', world: 'ailleurs', iso, ...(ml ? {} : { why: undefined }) }));
    const k = new Set(file.map(x => x.key)); A.pool = file.concat(A.pool.filter(x => !k.has(x.key))); A.num = sv.num || 1; A.reprise = file.length;
  }
  return A.pool.length > 0;
}
// une seule source de vérité : le contexte du lecteur (la station en cours) et le titre réellement joué
const stationJoue = () => !!current() && P.ctx.world === 'ailleurs' && P.ctx.iso === A.iso;
function lancer() {
  if (!A.pool.length) return;
  A.reprise = null;
  if (!passeport()[A.iso]) { tamponner(A.iso, 'visites'); paintTicket(); }
  const items = A.pool.slice(0, 30); A.pi = items.length;
  setQueue(items, { ctx: { label: `${fr("Ailleurs · {0}", [villeFr(A.iso)])}`, world: 'ailleurs', iso: A.iso }, autoplay: true });
}
/** La pile ne se vide jamais : player.js redemande des titres avant la fin ; une fois le stock passé, on le
 *  remélange (les titres déjà joués dans la session sont écartés par le lecteur), puis les voisins prennent le relais. */
source('ailleurs', async ctx => {
  if (!A.pool.length || ctx.iso !== A.iso) return [];
  if (A.pi >= A.pool.length) { A.pool = melange(A.pool.map(x => ({ titre: x.title, id: (x.spUri || '').split(':').pop(), artistes: (x.artists || []).map(n => ['', n]), ecoutes: x.ecoutes, pochette: x.cover, deezer: x.dz, origine: x.origine, source: x.src }))).map(decorer); A.pi = 0; }
  const more = A.pool.slice(A.pi, A.pi + 30); A.pi += more.length; return more;
});

// ---------------- embarquer ----------------
async function embarquer(iso) {
  if (!GEO[iso]) return;
  // un nouveau départ (même vers la station déjà choisie) : nouvelle file tirée au hasard ; seule « Reprendre la
  // station » (ouverture d'Ailleurs) reprend la file enregistrée. Les cartes gardées de la station restent.
  const sv = store.get('app.ailleurs', null);
  store.set('app.ailleurs', sv?.iso === iso && sv.gardees ? { iso, gardees: sv.gardees } : { iso }); A.iso = iso; A.num = 1; A.topKey = null; A.wx = null; A.prevKey = null;
  tamponner(iso, 'visites');
  const ok = await charger(iso, false);
  if (A.iso !== iso) return;
  if (!ok) { toast(`${_t("Pas encore de station pour {0} : choisis une autre destination.", [nomPays(iso)])}`, { err: true }); paint(); return; }
  lancer(); meteo(iso);
  const t = $('#aTicket'); if (t && !motion.reduced) { t.classList.remove('print'); void t.offsetWidth; t.classList.add('print'); }
  toast(`${_t("Station {0} : les cartes arrivent en continu.", [ville(iso)])}`);
  paint();
}

// ---------------- météo (Open-Meteo : gratuit, sans clé, CORS ouvert) ----------------
const WMO = c => c === 0 ? _t("ciel clair") : c <= 2 ? _t("quelques nuages") : c === 3 ? _t('couvert') : c <= 48 ? _t('brouillard') : c <= 57 ? _t('bruine') : c <= 67 ? _t('pluie') : c <= 77 ? _t('neige') : c <= 82 ? _t('averses') : c <= 86 ? _t("averses de neige") : _t('orage');
async function meteo(iso) {
  const g = geo(iso); if (!g) return;
  const k = 'sillons.app.meteo.' + iso;
  try { const c = JSON.parse(sessionStorage.getItem(k) || 'null'); if (c && Date.now() - c.at < 30 * 6e4) { A.wx = c; paintInfo(); paintCarnet(); return; } } catch { }
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g[1]}&longitude=${g[2]}&current=temperature_2m,weather_code&timezone=auto`);
    if (!r.ok) return; const j = await r.json(), cur = j.current; if (!cur || A.iso !== iso) return;
    A.wx = { t: Math.round(cur.temperature_2m), txt: WMO(cur.weather_code), at: Date.now() };
    sessionStorage.setItem(k, JSON.stringify(A.wx)); paintInfo(); paintCarnet();
  } catch { /* météo facultative : on l'omet */ }
}

// ---------------- rendu ----------------
export function renderAilleurs(view) {
  A.view = view; A.topKey = null; A.prevKey = null; carnetSig = ''; A.deckIso = null; A.fq = null; A.fbar = null; view.removeAttribute('style'); delete view.dataset.c; delete view.dataset.e; view.className = 'view ail w-ail';
  view.innerHTML = `${header({ titre: _t("Ailleurs"), monde: 'ailleurs' })}
  <div class="a-stamps" aria-hidden="true"><i class="s1">${esc(DV().toUpperCase())}<br>${today()}<br>✦</i><i class="s3">${_t("PAR<br>AVION</i>")}</div>
  <div class="a-grid">
    <div class="a-body">
      <h1 class="sr">${_t("Ailleurs : une destination, une station")}</h1>
      <div class="ticket" id="aTicket"></div>
      <div class="vrow" id="aInfo"></div>
      <div class="deck" id="aDeck" aria-live="polite"></div>
      <div class="acts"><button type="button" id="aPass">${_t("{0}Passer", [ic('next')])}</button><button type="button" id="aFlip"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>${_t("Retourner")}</button><button type="button" class="kp2" id="aKeep" aria-pressed="false">${_t("{0}Garder", [ic('heartFull')])}</button></div>
      <div class="flight"><b aria-hidden="true">${DC()}</b><div class="route" id="aRoute"><i id="aPlane" aria-hidden="true">${PLANE}</i></div><b id="aFlD" aria-hidden="true"></b><span id="aLeft" aria-hidden="true"></span></div>
      <div class="a-gd" id="aGard"></div>
    </div>
    <aside class="a-carnet" id="aCarnet" aria-label="${_t("Carnet de voyage")}"></aside>
    <aside class="a-cote" id="aCote" aria-label="${_t("Passeport et prochaines escales")}"></aside>
  </div>`;
  bind(view);
  const rt = $('#aRoute', view); rt.setAttribute('role', 'slider'); rt.setAttribute('tabindex', '0'); rt.setAttribute('aria-label', _t("Avancement du titre : glisser l’avion")); rt.setAttribute('aria-valuemin', '0'); rt.setAttribute('aria-valuemax', '100'); rt.setAttribute('aria-valuenow', '0'); seekable(rt);
  lienEnAttente = prendreArg('ailleurs') || lienEnAttente;
  (async () => {
    A.ix = await base.ailleursIndex();
    if (!vis()) return;
    if (!A.ix) { A.horsLigne = true; paintDeck(); return; }
    A.horsLigne = false;
    if (A.iso && !destinations().includes(A.iso)) A.iso = null;
    paintBoard();
    if (A.iso) { if (!A.pool.length || A.pool[0]?.iso !== A.iso) await charger(A.iso); meteo(A.iso); paint(); }
    else { paint(); if (!carnetVu() && !lienEnAttente) openBoard(); }
    appliquerLien();
  })();
  paint();
}
/** Lien partagé (#/ailleurs/JP) : le tableau des départs s'ouvre sur ce pays, prêt à embarquer. */
let lienEnAttente = '';
function appliquerLien() {
  const iso = (lienEnAttente || prendreArg('ailleurs')).toLowerCase(); lienEnAttente = '';
  if (!iso || !GEO[iso] || !destinations().includes(iso)) return;
  openBoard(null, iso); paintBoard();
}
surEvt('lien-station', k => { if (k === 'ailleurs' && vis() && A.ix) appliquerLien(); });
function partagerAilleurs() {
  if (!A.iso) return;
  partagerStation({ titre: `${_t("Station {0} · Sillons", [ville(A.iso)])}`, texte: `${_t("Pars écouter {0} sur Sillons", [nomPays(A.iso)])}`, url: lienStation('ailleurs', A.iso) });
}
const vis = () => !!A.view?.isConnected && !A.view.hidden && A.view.classList.contains('ail');

function paint() { if (!vis()) return; paintTicket(); paintInfo(); paintDeck(); paintFlight(); paintCarnet(); }
function paintTicket() {
  const el = $('#aTicket'); if (!el) return;
  const g = A.iso && geo(A.iso), n = Object.keys(passeport()).length;
  const d = new Date().toLocaleDateString(LOC, { day: 'numeric', month: 'short' }).toUpperCase();
  el.innerHTML = `<div class="m">
      ${g ? `<i class="tstamp" aria-hidden="true">${_t("{0}<br>ARRIVÉE<br>{1}</i>", [esc(ville(A.iso).toUpperCase()), today()])}` : ''}
      <div class="k"><span>${_t("CARTE D’EMBARQUEMENT")}</span><span>${d}</span></div>
      <div class="codes" aria-label="${g ? `${esc(DV())} vers ${esc(ville(A.iso))}` : _t("Destination à choisir")}"><b>${DC()}</b>${PLANE}<b>${g ? g[3] : '???'}</b></div>
      <div class="det">${g ? `${_t("{0} → {1}, {2} · {3} km", [esc(DV()), esc(ville(A.iso)), esc(nomPays(A.iso)), km(g[1], g[2]).toLocaleString(LOC)])}` : _t("Choisis ta destination au tableau des départs")}</div>
      <div class="chgs"><button type="button" class="chg" id="aOpen">${PLANE}${g ? `<span class="lo">${_t("Changer de destination")}</span><span class="sh">${_t("Changer")}</span>` : `<span class="lo">${_t("Choisir une destination")}</span><span class="sh">${_t("Choisir")}</span>`}</button>${g ? `<button type="button" class="chg shr" id="aShare" aria-label="${_t("Partager la station {0}", [esc(ville(A.iso))])}" title="${_t("Partager cette station")}">${ICONE_PARTAGE}</button>` : ''}</div>
    </div>
    <div class="stub"><span class="live">${_t("<i></i>EN CONTINU")}</span><small>${_t("CARTE N°")}</small><b>${g ? A.num : '–'}</b><button type="button" id="aPassBtn" aria-label="${_t("Ouvrir le passeport ({0} pays)", [n])}">${_t("PASSE-<br>PORT · {0}", [n])}</button><em class="bc" aria-hidden="true"></em><small class="gate">${g ? 'PORTE ' + porte(A.iso) : _t("PORTE –")}</small></div>`;
}
function paintInfo() {
  const el = $('#aInfo'); if (!el) return;
  const g = A.iso && geo(A.iso);
  if (!g) { el.innerHTML = ''; return; }
  const { h, m } = heureLocale(g[4], g[2]);
  const hh = String(h).padStart(2, '0'), mm = String(m).padStart(2, '0');
  // sur ordinateur, l'heure de la fiche d'escale (carnet) suit aussi
  const ck = $('#aCarnet .ac-clk'); if (ck && ck.textContent !== hh + ':' + mm) ck.textContent = hh + ':' + mm;
  const nx = $('#aCarnet .ac-nx'); if (nx) nx.textContent = nxTxt();
  el.innerHTML = `${hubHTML(h)}
    <div class="vinfo"><div class="vst">${_t("<b>Station {0}</b>", [esc(ville(A.iso))])}<button type="button" class="vshr" id="aShare2" aria-label="${_t("Partager la station {0}", [esc(ville(A.iso))])}" title="${_t("Partager cette station")}">${ICONE_PARTAGE}</button></div>
      <div class="lt"><span class="clk" role="img" aria-label="${_t("Heure à {0} : {1} h {2}", [esc(ville(A.iso)), h, mm])}">${hh}<i>:</i>${mm}</span><span>${_t("là-bas · {0}", [A.wx ? `${A.wx.t} °C, ${esc(A.wx.txt)}` : esc(moment(h))])}</span></div>
      <span class="nx">${nxTxt()}</span></div>
    ${tagHTML(g)}`;
}
const moment = h => h < 6 ? _t("la nuit") : h < 9 ? _t("le petit matin") : h < 12 ? _t("le matin") : h < 17 ? _t("l’après-midi") : h < 21 ? _t("le soir") : _t("la nuit");
const nxTxt = () => stationJoue() ? _t("PROCHAINE CARTE : SURPRISE") : A.loading ? _t("LES CARTES ARRIVENT…") : _t("STATION PRÊTE · TOUCHE ▶");
const tagHTML = g => `<div class="tag" aria-hidden="true"><b>${g[3]}</b><small>${_t("FRAGILE<br>MUSIQUE")}</small><em></em></div>`;
/** Le hublot : ciel de l'heure locale de la destination. */
function hubHTML(h) {
  const sky = h < 6 || h >= 21 ? [_t("linear-gradient(#0B1640,#23306B 70%,#3E3A7A)"), '#FFF6DA', '24%'] : h < 9 ? [_t("linear-gradient(#5B7BC0,#F7A8A0 60%,#FFD9A0)"), '#FFE7B0', '70%'] : h >= 17 ? [_t("linear-gradient(#FF8A5B,#FFC56E 60%,#FFE2A8)"), '#FFF3D1', '58%'] : [_t("linear-gradient(#3E9BE0,#9ED6F2 70%,#E6F6FB)"), '#FFF6C9', '26%'];
  return `<div class="hub" aria-hidden="true"><div class="sky" style="--sky:${sky[0]};--sunC:${sky[1]};--sunY:${sky[2]}"><i class="cl c1"></i><i class="cl c2"></i><i class="wing"></i><i class="glare"></i></div></div>`;
}
// la carte postale d'un morceau
function carte(it, n) {
  const g = geo(A.iso), sc = SCENES[hash(it.key) % SCENES.length], T = it.title, L = T.length;
  const fs = L <= 7 ? 52 : L <= 12 ? 42 : L <= 18 ? 34 : L <= 28 ? 27 : 22;
  const an = it.year || '', col = STAMP_C[hash(A.iso) % STAMP_C.length], gard = getRate(it)?.r === 'like';
  const lieu = esc(ville(A.iso)) + (an ? ', ' + an : '');
  const src = ORIG[it.origine] || (it.src && SRC[it.src] ? SRC[it.src] : _t("station du pays"));
  // la vraie pochette du titre, habillée en carte postale (motif de scène seulement si la pochette manque)
  const cov = coverUrl(it.cover);
  if (cov) return `<div class="face f photo"><div class="scene"><img src="${esc(cov)}" alt="${_t("Pochette de « {0} »", [esc(T)])}" loading="lazy" decoding="async"></div>
      <div class="stp"><i style="--c:${col}">${esc(A.iso.toUpperCase())}</i></div><div class="wv"></div><div class="pm">${g[3]}<br>${an || today()}</div>
      <div class="cap"><span class="gr">${_t("Bons baisers {0}{1}{2}", [/^[AEIOUÉÈÂ]/i.test(ville(A.iso)) ? 'd’' : 'de ', esc(ville(A.iso)), an ? ', ' + an : ''])}</span><div class="ttl2" style="font-size:calc(${Math.round(fs * .62)}px * var(--pk,1))">${esc(T)}</div></div>
      <div class="strip"><div style="min-width:0"><b>${esc(it.artists.join(', '))}</b><span>${_t("{0}carte n° {1}", [it.ecoutes ? base.ecoutesTxt(it.ecoutes) + (" " + _t("d’écoutes ·") + " ") : '', n])}</span></div><em>${esc(ville(A.iso).toUpperCase())}<br>${an}</em></div>
      <div class="kept-stamp${gard ? ' on' : ''}">${_t("GARDÉ")}</div><div class="pcprog"></div></div>${verso(it, T, an, col, src)}`;
  return `<div class="face f"><div class="scene sc-${sc}"></div><span class="place">${lieu}</span><div class="ttl" style="font-size:calc(${fs}px * var(--pk,1))">${esc(T)}</div>
      <div class="stp"><i style="--c:${col}">${esc(A.iso.toUpperCase())}</i></div><div class="wv"></div><div class="pm">${g[3]}<br>${an || today()}</div>
      <div class="strip"><div style="min-width:0"><b>${esc(it.artists.join(', '))}</b><span>${_t("{0}carte n° {1}", [it.ecoutes ? base.ecoutesTxt(it.ecoutes) + (" " + _t("d’écoutes ·") + " ") : '', n])}</span></div><em>${esc(ville(A.iso).toUpperCase())}<br>${an}</em></div>
      <div class="kept-stamp${gard ? ' on' : ''}">${_t("GARDÉ")}</div><div class="pcprog"></div></div>${verso(it, T, an, col, src)}`;
}
function verso(it, T, an, col, src) {
  return `<div class="face r"><div><div class="note">${esc(it.artists[0])}, ${esc(src)}.</div>
      <div class="info"><b>« ${esc(T)} »</b><br>${it.artists.map((a, j) => lienArtiste(a, j === 0 ? { sp: it.spArtist || '', dz: it.dz || '' } : {})).join(', ')}${an ? ' · ' + an : ''}<br>${it.ecoutes ? base.ecoutesTxt(it.ecoutes) + (" " + _t("d’écoutes sur Spotify") + "") : _t("écoutes inconnues")}<br><small>${esc(it.why || '')}</small></div></div>
      <div class="adr"><div class="stp"><i style="--c:${col}">${esc(A.iso.toUpperCase())}</i></div><div class="pmk">${esc(ville(A.iso).toUpperCase())}<br>${today()}<br>${new Date().getFullYear()}</div><div>${_t("À toi,")}</div><div>${esc(DV())}</div><div>${esc(nomPays(DEPART.iso))}</div></div></div>`;
}
// ---------------- la boîte aux lettres : une carte postale par titre ----------------
// Chaque titre joué est une carte poussée par la fente de la boîte aux lettres (le clapet se soulève, reste ouvert le
// temps du passage puis retombe avec un petit rebond) ; elle plane et se pose sur les précédentes, qui forment
// l'historique (3 cartes au plus sous celle du dessus). La pile garde ses éléments : on déplace, on ne redessine pas.
// Une seule transition par changement de titre ; un nouveau geste termine net le geste en cours. Pendant les
// mouvements : transform et opacité seulement (ombres pré-rendues). Mouvement réduit : fondus courts.
const R_ = Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, tr = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
function bz(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t;
  return x => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1, t = x; for (let i = 0; i < 22; i++) { const v = sx(t); if (Math.abs(v - x) < 1e-5) break; if (v < x) lo = t; else hi = t; t = (lo + hi) / 2; } return sy(t); };
}
const ech = (n, f) => Array.from({ length: n + 1 }, (_, i) => ({ offset: i / n, ...f(i / n) }));
const POSE = [[0, 0, -1.2], [9, 7, 3], [-11, 10, -3.8], [5, 14, 1.8]];
const pose = h => { const [x, y, r] = POSE[Math.min(h, 3)]; return `translate(${x}px,${y}px) rotate(${r}deg)`; };
const VIVES = new Set();
/** Anime vers l'état déjà posé en style (fill backwards : rien ne reste figé après la fin). */
const anime = (el, kf, o) => { if (!el) return null; const a = el.animate(kf, { fill: 'backwards', ...o }); VIVES.add(a); const f = () => VIVES.delete(a); a.finished.then(f, f); return a; };
/** Termine net tout geste en cours (état final appliqué). */
function settle() { for (const a of [...VIVES]) { try { a.finish(); } catch { a.cancel(); } VIVES.delete(a); } }
const fonduCarte = el => el && el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 170, easing: 'ease-out' });

function carteEl(it, n) {
  const d = document.createElement('div'); d.className = 'pc top'; d.dataset.k = it.key;
  d.setAttribute('role', 'group'); d.setAttribute('aria-label', `${_t("Carte postale : {0}, {1}", [it.title, it.artists[0]])}`);
  d.innerHTML = `<i class="psh" aria-hidden="true"></i><div class="lv"><div class="c3">${carte(it, n)}</div></div>`;
  d.style.transform = pose(0); d.dataset.h = 0;
  return d;
}
/** La carte du dessus devient une carte de l'historique (h) : plus interactive, plus annoncée. */
function versHistorique(c) {
  c.classList.remove('top', 'flip'); c.removeAttribute('role'); c.removeAttribute('aria-label'); c.setAttribute('aria-hidden', 'true'); c.inert = true;
  const b = $('.pcprog', c); if (b) b.remove();
  $('.c3', c).style.transform = '';
}
/** Le clapet de la fente : poussé par la carte, il reste ouvert le temps du passage, retombe, rebondit et tremble.
 *  Il repart de son angle du moment si une carte arrive pendant qu'il retombe (rien ne saute). */
function clapet(D) {
  const f = $('#aDeck .boite .clap'); if (!f) return;
  const m = new DOMMatrix(getComputedStyle(f).transform), a0 = Math.round(Math.atan2(m.m23, m.m22) / R_ * 10) / 10;
  f.getAnimations().forEach(a => a.cancel());
  const ouvert = Math.max(330, D * .42), T = ouvert + 620, at = ms => ms / T, rx = a => ({ transform: `perspective(160px) rotateX(${a}deg)` });
  f.animate([
    { offset: 0, ...rx(a0), easing: 'cubic-bezier(.25,.6,.35,1)' },
    { offset: at(170), ...rx(-76), easing: 'ease-in-out' },          // poussé par la carte
    { offset: at(ouvert), ...rx(-70), easing: 'cubic-bezier(.55,0,1,.55)' },   // reste ouvert pendant le passage
    { offset: at(ouvert + 200), ...rx(0), easing: 'cubic-bezier(.2,.6,.4,1)' },  // retombe
    { offset: at(ouvert + 300), ...rx(-16), easing: 'cubic-bezier(.5,0,.8,.4)' }, // petit rebond
    { offset: at(ouvert + 390), ...rx(0), easing: 'ease-out' },
    { offset: at(ouvert + 450), ...rx(-3.2), easing: 'ease-in-out' },   // léger tremblement
    { offset: at(ouvert + 510), ...rx(1.1), easing: 'ease-in-out' },
    { offset: at(ouvert + 570), ...rx(-.9), easing: 'ease-in-out' },
    { offset: 1, ...rx(0) }], { duration: T, fill: 'backwards' });
}
/** Chute par la fente puis planée amortie jusqu'à la pile (échantillonnée en images clés). */
function chute(c, D, amp) {
  const H = c.offsetHeight, y0 = -(c.offsetTop + H + 26), y1 = -Math.round(H * .32), [px, py, pr] = POSE[0];
  const fall = bz(.6, 0, 1, .6), land = bz(.25, .55, .35, 1);
  const f = t => { if (t < .28) return { x: 0, y: lerp(y0, y1, fall(t / .28)), r: 0 };
    const u = tr(t, .28, 1), d = Math.pow(1 - u, 1.3), w = 2 * Math.PI * 1.2 * u;
    return { x: amp * Math.sin(w) * d + px * u, y: lerp(y1, py, land(u)), r: -amp * .42 * Math.sin(w + .7) * d + pr * u }; };
  anime(c, ech(36, t => { const s = f(t); return { transform: `translate(${s.x.toFixed(2)}px,${s.y.toFixed(2)}px) rotate(${s.r.toFixed(2)}deg)` }; }), { duration: D, easing: 'linear' });
  anime($('.psh', c), [{ opacity: 0, transform: 'translate(20px,32px) scale(1.04)' }, { offset: .62, opacity: 0, transform: 'translate(20px,32px) scale(1.04)' }, { opacity: 1, transform: 'none' }], { duration: D, easing: 'cubic-bezier(.4,0,.6,1)' });
  clapet(D);
}
/** Les cartes déjà posées encaissent l'impact et se décalent d'un cran ; au-delà de 3, elles sortent de la pile. */
function pousser(bac, delay) {
  for (const o of $$('.pc', bac)) {
    if (o.classList.contains('top')) continue;
    const h = +o.dataset.h + 1; if (h > 3) { o.remove(); continue; }
    o.dataset.h = h; const de = o.style.transform; o.style.transform = pose(h);
    if (h <= 2 && delay != null) anime(o, [{ transform: de }, { transform: pose(h) }], { duration: 260, delay, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
}

// les événements du lecteur arrivent en rafale (chargement, lecture, file allongée…) : on ne regarde le titre
// joué qu'une fois le calme revenu ; la transition dépend seulement du changement de titre
let deckT = 0;
const peindreDeck = () => { clearTimeout(deckT); deckT = setTimeout(paintDeck, 70); };
function paintDeck() {
  const deck = $('#aDeck'); if (!deck) return;
  const vide = html => { settle(); deck.innerHTML = html; A.topKey = null; A.deckIso = null; };
  if (A.horsLigne) return vide(`<div class="a-empty"><p>${_t("Les destinations ne sont pas joignables pour l’instant (réseau ?).")}</p><button type="button" class="pill dark" data-retry>${_t("Réessayer")}</button></div>`);
  if (!A.iso) return vide(`<div class="a-empty"><p>${_t("Choisis une destination : la station joue ensuite sans fin, une carte postale par morceau.")}</p><button type="button" class="pill dark" data-open>${_t("{0}Tableau des départs", [PLANE])}</button></div>`);
  if (A.loading && !A.pool.length) return vide(`<div class="a-empty"><p>${_t("Les cartes postales arrivent…")}</p></div>`);
  const joue = stationJoue(), it = joue ? current() : A.pool[0];
  if (!it) { vide(`<div class="a-empty"><p>${_t("Pas encore de station pour {0}.", [esc(nomPays(A.iso))])}</p><button type="button" class="pill dark" data-open>${_t("{0}Changer de destination", [PLANE])}</button></div>`); return; }
  const key = it.key + (joue ? '' : ':apercu');
  const go = () => { $('#aGo', deck)?.remove(); if (!joue) deck.insertAdjacentHTML('beforeend', `<button type="button" class="a-go" id="aGo">${ic('play')}<span>${_t("{0} la station {1}", [A.reprise ? _t("Reprendre") : _t("Écouter"), esc(ville(A.iso))])}</span></button>`); };
  if (key === A.topKey) { $('#aKeep').setAttribute('aria-pressed', getRate(it)?.r === 'like'); return; }
  let bac = $('.bac', deck);
  const top = bac && $('.pc.top', bac), memeStation = !!bac && A.deckIso === A.iso;
  // même carte (l'aperçu devient la station qui joue) : rien ne bouge
  if (memeStation && top?.dataset.k === it.key) { A.topKey = key; A.prevKey = joue ? it.key : null; go(); $('#aKeep').setAttribute('aria-pressed', getRate(it)?.r === 'like'); return; }
  settle();
  const avant = memeStation && $$('.pc', bac).find(c => +c.dataset.h === 1);
  const retour = !!avant && avant.dataset.k === it.key;
  if (joue && A.prevKey && A.prevKey !== it.key) A.num = Math.max(1, A.num + (retour ? -1 : 1));
  A.prevKey = joue ? it.key : null; A.topKey = key; A.flipped = false; $('#aFlip')?.setAttribute('aria-pressed', false);
  const nb = $('#aTicket .stub b'); if (nb && A.iso) nb.textContent = A.num;
  if (!memeStation) {
    // nouvelle station (ou premier affichage) : la boîte aux lettres, puis la première carte
    deck.innerHTML = `<div class="boite" aria-hidden="true"><i class="fente"></i><i class="clap">${_t("</i><b>PAR AVION</b>")}</div><div class="bac"></div><i class="tampon" aria-hidden="true"></i>`;
    bac = $('.bac', deck); A.deckIso = A.iso;
    const c = carteEl(it, A.num); bac.appendChild(c); swipe(c);
    if (motion.reduced) fonduCarte(c); else chute(c, 1000, 15);
  } else if (retour) {
    // retour au titre précédent : la carte du dessus est ramassée et glisse hors de la pile, la précédente se redresse
    if (top) {
      versHistorique(top); top.style.zIndex = 9;
      if (motion.reduced) top.remove();
      else { const a = top.animate([{ transform: top.style.transform }, { offset: .22, transform: 'translate(4px,-12px) rotate(0deg) scale(1.03)', easing: 'cubic-bezier(.5,0,.75,0)' }, { transform: 'translate(460px,-30px) rotate(12deg) scale(1.03)' }], { duration: 420, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'forwards' }); a.finished.then(() => top.remove(), () => top.remove()); }
    }
    for (const o of $$('.pc', bac)) { if (o === top) continue; const h = +o.dataset.h - 1; const de = o.style.transform; o.dataset.h = h; o.style.transform = pose(h); if (!motion.reduced && h <= 1) anime(o, [{ transform: de }, { transform: pose(h) }], { duration: 380, delay: 110, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
    avant.classList.add('top'); avant.removeAttribute('aria-hidden'); avant.inert = false; avant.setAttribute('role', 'group'); avant.setAttribute('aria-label', `${_t("Carte postale : {0}, {1}", [it.title, it.artists[0]])}`);
    $('.face.f', avant)?.insertAdjacentHTML('beforeend', '<div class="pcprog"></div>'); swipe(avant);
    if (motion.reduced) fonduCarte(avant);
  } else {
    // titre suivant : une nouvelle carte tombe par la fente sur la pile
    if (top) versHistorique(top);
    const c = carteEl(it, A.num); bac.appendChild(c); swipe(c);
    if (motion.reduced) { pousser(bac, null); fonduCarte(c); }
    else { pousser(bac, Math.round(780 * .86)); chute(c, 780, 11); }
  }
  go();
  $('#aKeep').setAttribute('aria-pressed', getRate(it)?.r === 'like');
}
function paintFlight() {
  const g = A.iso && geo(A.iso); const fl = $('#aFlD'); if (!fl) return;
  fl.textContent = g ? g[3] : '';
  const joue = stationJoue(), p = joue && P.dur ? Math.min(100, P.t / P.dur * 100) : 0;
  // avancement : transform seulement (avion, trait, barre de la carte), et seulement quand il a bougé d'un cran
  const left = joue && P.dur ? Math.max(0, Math.ceil(P.dur - P.t)) : null, lt = left == null ? '' : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  const pl = $('#aLeft'); if (pl.textContent !== lt) pl.textContent = lt;
  const q = Math.round(p * 5) / 5, top = $('#aDeck .pc.top .pcprog');
  if (q === A.fq && top === A.fbar) return; A.fq = q; A.fbar = top;
  $('#aPlane').style.transform = `translateX(${q}%)`; $('#aRoute').style.setProperty('--p', q / 100);
  if (top) top.style.transform = `scaleX(${q / 100})`;
  const rt = $('#aCarnet .ac-rt'), av = $('#aCarnet .ac-av');
  if (rt && av && rt.getAttribute('d')) { try {
    if (A.rtD !== rt) { A.rtD = rt; A.rtL = rt.getTotalLength(); A.rtP = new Map(); }
    const k = Math.round(q), L = A.rtL; let t = A.rtP.get(k);
    if (!t) { const d = L * k / 100, a = rt.getPointAtLength(d), b2 = rt.getPointAtLength(Math.min(L, d + 1)), b1 = rt.getPointAtLength(Math.max(0, d - 1)); t = `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${(Math.atan2(b2.y - b1.y, b2.x - b1.x) * 180 / Math.PI + 90).toFixed(0)})`; A.rtP.set(k, t); }
    if (av.getAttribute('transform') !== t) av.setAttribute('transform', t); } catch { } }
}

// ---------------- carnet de voyage (ordinateur et tablette, ≥ 900 px) ----------------
// À côté de la station : le vol en cours sur une carte (quand le tableau des départs n'est pas affiché en grand),
// la fiche d'escale (heure, décalage, météo, tampons), les cartes gardées ici, les prochaines escales conseillées
// (visas du passeport) et le carnet des dernières escales. Lecture seule des données existantes.
const carnetVu = () => matchMedia('(min-width:900px)').matches;
// carnet sur deux colonnes (≥ 1600) puis très large (≥ 2300) : plus de cartes gardées et d'escales montrées
const MQ_L = [matchMedia('(min-width:1600px)'), matchMedia('(min-width:2300px)')];
const large = () => MQ_L.filter(m => m.matches).length;
MQ_L.forEach(m => m.addEventListener('change', () => { carnetSig = ''; if (vis()) paintCarnet(); }));
const arc = (iso) => { const [x, y] = proj(GEO[iso][2], GEO[iso][1]), [hx, hy] = proj(DEPART.g[2], DEPART.g[1]); const mx = (hx + x) / 2, my = Math.max(-10, Math.min(hy, y) - Math.abs(x - hx) * .22 - 20); return { x, y, hx, hy, my, d: `M${hx.toFixed(1)} ${hy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}` }; };
function decalage(iso) {
  const a = heureLocale(GEO[iso][4], GEO[iso][2]), b = heureLocale(DEPART.g[4], DEPART.g[2]);
  let d = (a.h * 60 + a.m) - (b.h * 60 + b.m); if (d > 720) d -= 1440; if (d < -720) d += 1440;
  if (!d) return ("" + _t("même heure que") + " ") + DV();
  const h = Math.floor(Math.abs(d) / 60), m = Math.abs(d) % 60;
  return `${_t("{0}{1} h{2} par rapport à {3}", [d > 0 ? '+' : '−', h, m ? String(m).padStart(2, '0') : '', DV()])}`;
}
let carnetSig = '';
// la carte du vol, dans le carnet : cadrée sur le trajet, au format de son cadre (AR_V), jamais rognée
const AR_V = 1.3;
function paintCarnet() {
  const el = $('#aCarnet'), cote = $('#aCote'), gd = $('#aGard'); if (!el) return;
  if (!carnetVu()) { if (el.innerHTML) { el.innerHTML = ''; if (cote) cote.innerHTML = ''; if (gd) gd.innerHTML = ''; carnetSig = ''; } return; }
  const iso = A.iso && GEO[iso0()] ? A.iso : null, P0 = passeport(), e = iso && P0[iso], g = iso && GEO[iso];
  const sv = store.get('app.ailleurs', null) || {}, gard = iso && sv.iso === iso ? (sv.gardees || []).slice().reverse() : [];
  const lg = large(), hist = Object.entries(P0).filter(([i]) => GEO[i] && i !== iso).sort((a, b) => (b[1].dernier || 0) - (a[1].dernier || 0)).slice(0, [4, 5, 6][lg]);
  const wx = A.wx ? `${A.wx.t} °C · ${A.wx.txt}` : '';
  const vz = (visasMem?.v || []).filter(v => !P0[v.iso] && GEO[v.iso]);
  const sig = JSON.stringify([iso, DEPART.iso, e, gard.map(x => x.key), hist, wx, lg, A.ix ? 1 : 0, visasMem?.sig, Object.keys(P0).length]);
  if (sig === carnetSig && el.firstElementChild && cote?.firstElementChild) return; carnetSig = sig;
  const r = iso && arc(iso);
  // cadrage du trajet : boîte au format du cadre, la pulsation de la destination est un élément HTML posé en %
  const vb = r && (() => { const x0 = Math.min(r.hx, r.x) - 70, x1 = Math.max(r.hx, r.x) + 70, y0 = Math.min(r.hy, r.y, r.my) - 46, y1 = Math.max(r.hy, r.y) + 46, w = Math.max(300, x1 - x0, AR_V * (y1 - y0)), h = w / AR_V; return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h]; })();
  const kmTx = g ? km(g[1], g[2]).toLocaleString(LOC) : '';
  // sans destination : la carte du monde (port d'attache et escales déjà tamponnées) et de quoi choisir
  const monde = () => { const [hx, hy] = proj(DEPART.g[2], DEPART.g[1]), w = MW * .92, h = w / AR_V, v = [(MW - w) / 2, Math.max(0, Math.min(MH - h, hy - h * .45)), w, h];
    return `<section class="ac-blk ac-vol" aria-labelledby="acVolH"><h3 class="sr" id="acVolH">${_t("Prochain vol à choisir")}</h3>
    <div class="ac-map" role="img" aria-label="${_t("Carte : {0} déjà visités depuis {1}", [pl(Object.keys(P0).length, 'pays').replace('payss', 'pays'), esc(DV())])}">
      <svg viewBox="${v.map(x => x.toFixed(1)).join(' ')}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><path class="ac-glb" d="${SPHERE}"/><path class="ac-land" d="${terre()}"/>
        ${Object.keys(P0).filter(i => GEO[i]).map(i => { const [x, y] = proj(GEO[i][2], GEO[i][1]); return `<circle class="ac-dst" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/>`; }).join('')}
        <rect class="ac-home" x="${(hx - 7).toFixed(1)}" y="${(hy - 7).toFixed(1)}" width="14" height="14" rx="2"/></svg>
      <span class="ac-lg">${_t("{0} · À CHOISIR", [esc(DV().toUpperCase())])}</span><i class="ac-tp" aria-hidden="true"></i></div></section>`; };
  const vol = !iso ? monde() : `<section class="ac-blk ac-vol" aria-labelledby="acVolH"><h3 class="sr" id="acVolH">${_t("Vol en cours, {0} → {1}", [esc(DC()), esc(g[3])])}</h3>
    <div class="ac-map" role="img" aria-label="${_t("Carte : vol de {0} vers {1}, {2} km", [esc(DV()), esc(ville(iso)), kmTx])}">
      <svg viewBox="${vb.map(v => v.toFixed(1)).join(' ')}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
        <path class="ac-glb" d="${SPHERE}"/><path class="ac-land" d="${terre()}"/><path class="ac-rt" d="${r.d}"/>
        <rect class="ac-home" x="${(r.hx - 6).toFixed(1)}" y="${(r.hy - 6).toFixed(1)}" width="12" height="12" rx="2"/><circle class="ac-dst" cx="${r.x.toFixed(1)}" cy="${r.y.toFixed(1)}" r="6"/>
        <g class="ac-av"><path d="M0 -11 1.6 -5 9 0 9 2 1.6 0 1.2 6 3.6 8 3.6 9.5 0 8.5 -3.6 9.5 -3.6 8 -1.2 6 -1.6 0 -9 2 -9 0 -1.6 -5z"/></g>
      </svg><i class="ac-ping" aria-hidden="true" style="left:${((r.x - vb[0]) / vb[2] * 100).toFixed(2)}%;top:${((r.y - vb[1]) / vb[3] * 100).toFixed(2)}%"></i>
      <span class="ac-lg">${_t("{0} · {1} KM · {2}", [esc(DV().toUpperCase()), kmTx, esc(ville(iso).toUpperCase())])}</span><i class="ac-tp" aria-hidden="true"></i></div></section>`;
  const { h, m } = iso ? heureLocale(g[4], g[2]) : { h: 0, m: 0 };
  const esc_ = !iso ? '' : `<section class="ac-blk ac-esc" aria-labelledby="acEscH">
    <div class="ac-eh">${hubHTML(h)}<div class="ac-et"><h3 class="ac-h" id="acEscH">${_t("Escale")} <span>· ${esc(_t(continentDe(iso) || ''))}</span></h3><p class="ac-pays">${esc(nomPays(iso))}</p><p class="ac-nx">${nxTxt()}</p></div>${tagHTML(g)}</div>
    <dl class="ac-dl"><div><dt>${_t("Heure locale")}</dt><dd><span class="ac-clk">${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}</span><small>${esc(decalage(iso))}</small></dd></div>
      <div><dt>${_t("Météo")}</dt><dd>${A.wx ? `${A.wx.t} °C<small>${esc(A.wx.txt)}</small>` : '—'}</dd></div>
      <div><dt>${_t("Station")}</dt><dd>${A.ix?.pays?.[iso]?.titres ? A.ix.pays[iso].titres.toLocaleString(LOC) + ' titres' : '—'}<small>${_t("musique locale")}</small></dd></div>
      <div><dt>${_t("Passeport")}</dt><dd>${e ? (e.visites > 1 ? `${_t("{0}<sup>e</sup> visite", [e.visites])}` : `${_t("1<sup>re</sup> visite")}`) : _t("première visite")}<small>${e ? pl(e.gardes || 0, 'carte', 'gardée') : ''}</small></dd></div></dl></section>`;
  const hst = `<section class="ac-blk ac-hist" aria-labelledby="acHistH"><h3 class="ac-h" id="acHistH">${_t("Dernières escales")} <span>${pl(Object.keys(P0).length, 'pays').replace('payss', 'pays')}</span></h3>
    ${hist.length ? `<ul class="ac-list">${hist.map(([i, x]) => `<li><button type="button" class="ac-go" data-ac-go="${i}" aria-label="${_t("Repartir pour {0}, {1}", [esc(ville(i)), esc(nomPays(i))])}"><span class="ac-code" style="--c:${STAMP_C[hash(i) % STAMP_C.length]}">${esc(GEO[i][3])}</span><span class="ac-tx"><b>${esc(ville(i))}, ${esc(nomPays(i))}</b><small>${dtl(x.dernier || x.premier).replace(/ \d{4}$/, '')} · ${pl(x.visites || 1, 'visite')}${x.gardes ? ' · ♥ ' + x.gardes : ''}</small></span></button></li>`).join('')}</ul>`
      : `<p class="ac-vide">${_t("Ton carnet est vierge : chaque escale y laissera un tampon.")}</p>`}</section>`;
  el.innerHTML = `<div class="ac-hd"><h2 class="ac-ti">${_t("Carnet de voyage")}</h2><span>${iso ? ("" + _t("VOL SL") + " ") + (1000 + hash(iso) % 9000) : esc(DV().toUpperCase())}</span></div>${vol + esc_ + hst}`;
  // à gauche : le passeport posé sur le bureau (ouvre le livret), et les visas conseillés
  const peek = Object.entries(P0).filter(([i]) => GEO[i]).sort((a, b) => (b[1].dernier || 0) - (a[1].dernier || 0)).slice(0, 2);
  const np = Object.keys(P0).length;
  if (cote) cote.innerHTML = `<button type="button" class="ac-ppt" data-ac-pass aria-label="${_t("Ouvrir le passeport ({0} pays, {1} visas)", [np, vz.length])}">${peek.map(([i], k) => `<i class="ac-peek" style="--c:${STAMP_C[hash(i) % STAMP_C.length]};top:${22 + k * 30}%" aria-hidden="true">${esc(GEO[i][3])}</i>`).join('')}
      <span class="ac-ppin" aria-hidden="true">${_t("{0}<b>PASSEPORT</b>", [CREST])}<small>${_t("SILLONS · VOYAGEUR<br>{0} · {1}", [pl(np, 'pays').replace('payss', 'pays'), pl(vz.length, 'visa')])}</small><span class="ac-op">${_t("Ouvrir")}</span></span></button>
    <section class="ac-blk ac-next" aria-labelledby="acNextH"><h3 class="ac-h" id="acNextH">${_t("Prochaines escales")} <span>${_t("visas")}</span></h3>
    ${vz.length ? `<ul class="ac-list">${vz.slice(0, 4).map(v => `<li><button type="button" class="ac-go" data-ac-go="${v.iso}" aria-label="${_t("Embarquer pour {0}, {1}", [esc(ville(v.iso)), esc(nomPays(v.iso))])}"><span class="ac-code" style="--c:${STAMP_C[hash(v.iso) % STAMP_C.length]}">${esc(GEO[v.iso][3])}</span><span class="ac-tx"><b>${esc(ville(v.iso))}, ${esc(nomPays(v.iso))}</b><small>${esc(v.nom ? v.nom + ' ' + v.raison : v.raison)}</small></span></button></li>`).join('')}</ul>`
      : `<p class="ac-vide">${A.ix ? _t("Les visas se préparent…") : _t("Les visas reviendront avec le réseau.")}</p>`}</section>`;
  // sous la carte : les cartes gardées ici, posées sur le sous-main
  if (gd) gd.innerHTML = !iso ? '' : `<p class="ac-gl">${_t("Gardées ici")}<small>${gard.length} À ${esc(ville(iso).toUpperCase())}</small></p>${gard.length ? `<ul class="ac-pcs">${gard.slice(0, [4, 5, 6][lg]).map(x => { const c = coverUrl(x.cover); return `<li style="--r:${((hash(x.key) % 7) - 3) * .8}deg"><span class="ac-ph">${c ? `<img src="${esc(c)}" alt="" loading="lazy" decoding="async">` : `<i class="sc-${SCENES[hash(x.key) % SCENES.length]}"></i>`}</span><b>${esc(x.title)}</b><small>${esc((x.artists || []).join(', '))}</small></li>`; }).join('')}</ul>`
    : `<p class="ac-vide">${_t("Garde une carte (♥) : elle se pose ici, avec ses voisines de voyage.")}</p>`}`;
  paintFlight();
  // visas périmés (pays visité depuis) : on les recalcule une fois
  if (A.ix && (!visasMem || vz.length < visasMem.v.length)) visasConseilles().then(() => { carnetSig = ''; if (vis()) paintCarnet(); }).catch(() => { });
}
const iso0 = () => A.iso || '';

// ---------------- gestes ----------------
/** Retourner : on ramasse la carte pour la lire ; elle bascule vers soi d'un seul tenant (axe horizontal). */
function retourner(top, to) {
  settle(); A.flipped = to; top.classList.toggle('flip', to); $('#aFlip').setAttribute('aria-pressed', to);
  const c3 = $('.c3', top), lv = $('.lv', top);
  c3.style.transform = to ? 'rotateX(180deg)' : '';
  if (motion.reduced) { fonduCarte(lv); return; }
  const D = 600;
  anime(c3, [{ transform: `rotateX(${to ? 0 : 180}deg)` }, { transform: `rotateX(${to ? 180 : 0}deg)` }], { duration: D, easing: 'cubic-bezier(.45,0,.2,1)' });
  anime(lv, [{ transform: 'none' }, { offset: .45, transform: 'translateY(-8px) scale(1.06)' }, { transform: 'none' }], { duration: D, easing: 'cubic-bezier(.45,0,.55,1)' });
  anime($('.psh', top), [{ transform: 'none', opacity: 1 }, { offset: .45, transform: 'translate(4px,16px) scale(1,.3)', opacity: .55 }, { transform: 'none', opacity: 1 }], { duration: D, easing: 'cubic-bezier(.45,0,.2,1)' });
}
/** Garder : un tampon encreur en bois descend et frappe la carte ; l'encre GARDÉ se dépose à l'impact. */
function frapper(top, d0) {
  const ks = $('.kept-stamp', top); if (!ks) return;
  ks.classList.add('on');
  if (motion.reduced) { ks.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' }); return; }
  const t = $('#aDeck .tampon'), D = 640;
  anime(t, [{ visibility: 'visible', transform: 'translate(90px,-460px) rotate(-14deg)', easing: 'cubic-bezier(.55,0,.85,.4)' }, { offset: .4, visibility: 'visible', transform: 'translate(0px,0px) rotate(-14deg) scaleY(1)', easing: 'ease-out' },
    { offset: .48, visibility: 'visible', transform: 'translate(0px,3px) rotate(-14deg) scaleY(.94)', easing: 'cubic-bezier(.3,0,.2,1)' }, { offset: .56, visibility: 'visible', transform: 'translate(0px,-6px) rotate(-14deg) scaleY(1)', easing: 'cubic-bezier(.45,0,.55,1)' },
    { visibility: 'visible', transform: 'translate(130px,-460px) rotate(-4deg)' }], { duration: D, delay: d0 });
  anime(ks, [{ opacity: 0, transform: 'rotate(-14deg) scale(1.02)' }, { opacity: 1, transform: 'rotate(-14deg) scale(1)' }], { duration: 50, delay: d0 + 250, easing: 'linear' });
  anime($('.lv', top), [{ transform: 'scale(1)' }, { offset: .35, transform: 'scale(.975)' }, { transform: 'scale(1)' }], { duration: 240, delay: d0 + 250, easing: 'cubic-bezier(.3,0,.3,1)' });
}
function act(a) {
  if (!A.iso) { openBoard(); return; }
  const top = $('#aDeck .pc.top');
  if (a === 'flip') { if (top) retourner(top, !A.flipped); return; }
  if (!stationJoue()) { lancer(); if (a === 'pass') return; }
  const it = (stationJoue() && current()) || A.pool[0];
  if (a === 'pass') { settle(); next(); return; }   // la carte suivante tombe dès que le titre change (paintDeck)
  if (a === 'keep' && it) {
    if (profile.paused) { toast(_t("Profil en pause (pour quelqu’un d’autre) : rien n’est gardé.")); return; }
    const deja = getRate(it)?.r === 'like';
    if (deja) { setRate(it, null); garder(it, false); toast(_t("Carte rendue : retirée de tes J’aime.")); const ks = $('.kept-stamp', top); if (ks) { ks.classList.remove('on'); if (!motion.reduced) ks.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }); } }
    else {
      setRate(it, 'like'); garder(it, true); tamponner(A.iso, 'gardes'); toast(_t("Gardée · J’aime, tamponnée dans ton passeport.")); paintTicket();
      if (top) { let d0 = 0; if (A.flipped) { retourner(top, false); d0 = 380; } else settle(); frapper(top, d0); }
    }
    $('#aKeep').setAttribute('aria-pressed', !deja);
  }
}
/** Glisser la carte du dessus : à gauche passer, à droite garder, une touche la retourne. */
function swipe(top) {
  if (!top) return; let sx = null, dx = 0;
  const lacher = () => { const de = top.style.transform; top.style.transform = pose(0); if (!motion.reduced && Math.abs(dx) > 2) anime(top, [{ transform: de }, { transform: pose(0) }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  top.addEventListener('pointerdown', e => { if (e.button || e.target.closest('[data-artiste], a') || !top.classList.contains('top')) return; settle(); sx = e.clientX; dx = 0; top.setPointerCapture(e.pointerId); });
  top.addEventListener('pointermove', e => { if (sx === null) return; dx = e.clientX - sx; top.style.transform = `${pose(0)} translateX(${dx}px) rotate(${dx / 18}deg)`; });
  top.addEventListener('pointerup', () => { if (sx === null) return; sx = null; lacher(); if (dx < -80) act('pass'); else if (dx > 80) act('keep'); else if (Math.abs(dx) < 6) act('flip'); });
  top.addEventListener('pointercancel', () => { if (sx === null) return; sx = null; lacher(); });
}
function bind(v) {
  v.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'aPass') act('pass'); else if (b.id === 'aFlip') act('flip'); else if (b.id === 'aKeep') act('keep');
    else if (b.id === 'aGo') lancer();
    else if (b.hasAttribute('data-retry')) renderAilleurs(A.view);
    else if (b.id === 'aOpen' || b.hasAttribute('data-open')) openBoard(b);
    else if (b.id === 'aShare' || b.id === 'aShare2') partagerAilleurs();
    else if (b.id === 'aPassBtn' || b.hasAttribute('data-ac-pass')) openPasseport(b);
    else if (b.dataset.acGo) partir(b.dataset.acGo);
  });
}
/** Raccourcis du monde : → passer, ↑ / ↓ retourner (appelé par main.js). */
export function ailleursKey(e) {
  if (e.target.closest?.('input')) return false;
  if (e.key === 'ArrowRight' && !e.shiftKey) { act('pass'); return true; }
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { act('flip'); return true; }
  return false;
}

// ---------------- tableau des départs + carte murale ----------------
let term = null, filtre = '';
const CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const pad = (s, n) => (String(s).toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Z0-9 -]/g, ' ') + ' '.repeat(n)).slice(0, n);
const cells = (txt, cls) => `<span class="cells ${cls}" aria-hidden="true">${[...txt].map(ch => `<span class="c" data-v="${ch}">${ch === ' ' ? '' : ch}</span>`).join('')}</span>`;
const porte = iso => 'ABCDE'[hash(iso) % 5] + (1 + hash(iso + 'p') % 9);
function ordreDest() {
  const P0 = passeport(), D = destinations();
  const vus = D.filter(i => P0[i]).sort((a, b) => (P0[b].dernier || 0) - (P0[a].dernier || 0));
  const autres = D.filter(i => !P0[i]).sort((a, b) => ville(a).localeCompare(ville(b), 'fr'));
  return [...vus, ...autres];
}
function termHTML() {
  return `<div class="a-term">
    <div class="hd"><div><h2 id="aTermH">${_t("Départs")}</h2><p>${_t("{0} · TERMINAL SILLONS ·", [esc(DV().toUpperCase())])} <span class="aClock"></span></p></div><button type="button" class="x" data-close aria-label="${_t("Fermer le tableau")}">✕</button></div>
    <div class="wall" aria-hidden="true"><svg class="aMap" viewBox="0 0 ${MW} ${MH}" preserveAspectRatio="xMidYMid meet"><path class="glb" d="${SPHERE}"/><path class="land" d="${terre()}"/>
      <g class="dots"></g><path class="rt" d=""/><rect class="home" x="0" y="0" width="12" height="12" rx="2"/><circle class="dst" r="7"/></svg><i class="ping"></i>
      <span class="lg">${_t("■ {0}  ● DESTINATION", [esc(DV().toUpperCase())])}</span>
      <span class="zm"><button type="button" data-zm="1" tabindex="-1" title="${_t("Zoomer")}">+</button><button type="button" data-zm="-1" tabindex="-1" title="${_t("Dézoomer")}">−</button><button type="button" data-zm="0" tabindex="-1" title="${_t("Vue d’ensemble")}">⤢</button></span></div>
    <label class="srch"><span class="sr">${_t("Chercher une destination")}</span><input type="search" class="aQ" placeholder="${_t("Chercher une destination…")}" autocomplete="off"></label>
    <div class="board" role="group" aria-label="${_t("Destinations")}"><div class="bh"><span>${_t("DESTINATION · VOL · PORTE")}</span>${_t("<b>À L’HEURE</b>")}</div><div class="rows"></div></div>
    <div class="st"><span class="aGate"></span>${_t("<b>EMBARQUEMENT</b>")}</div>
    <button type="button" class="boardbtn" data-board>${PLANE}<span class="aBoardTx">${_t("Choisis une destination")}</span></button>
  </div>`;
}
function rowsHTML() {
  const q = norm(filtre), L = ordreDest().filter(i => !q || norm(ville(i)).includes(q) || norm(nomPays(i)).includes(q));
  return L.length ? L.map(i => `<button type="button" class="brow" data-iso="${i}" aria-pressed="${i === A.pick}" aria-label="${_t("{0}, {1}, vol {2}, porte {3}{4}", [esc(ville(i)), esc(nomPays(i)), GEO[i][3], porte(i), passeport()[i] ? _t(", déjà visité") : ''])}"><span aria-hidden="true">${cells(pad(ville(i), 11), 'dst')}${cells(pad(GEO[i][3], 3), 'era')}${cells(pad(porte(i), 2), 'gt')}</span></button>`).join('')
    : `<p class="none">${_t("Aucune destination à ce nom.")}</p>`;
}
function paintBoard() {
  const host = term; if (!host) return;
  // l'index des destinations n'est pas encore arrivé : le tableau l'annonce (il se remplit tout seul à l'arrivée)
  if (!A.ix) { if (!host.firstElementChild) host.innerHTML = `<div class="a-term a-att"><div class="hd"><div><h2 id="aTermH">${_t("Départs")}</h2><p>${_t("Mise à jour du tableau…")}</p></div><button type="button" class="x" data-close aria-label="${_t("Fermer")}">✕</button></div></div>`;
    host.onclick = e => { if (e.target.closest('[data-close]') || e.target === term) closeLayer(term); }; return; }
  if (host.querySelector('.a-att')) { host.innerHTML = ''; host.onclick = null; }
  if (!host.querySelector('.a-term')) {
    host.innerHTML = termHTML(); host._vb = null; host._zoome = false;
    const dots = host.querySelector('.dots');
    dots.innerHTML = destinations().map(i => { const [x, y] = proj(GEO[i][2], GEO[i][1]); return `<circle class="pt" data-iso="${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"><title>${esc(nomPays(i))}</title></circle>`; }).join('');
    const [hx, hy] = proj(DEPART.g[2], DEPART.g[1]); const h = host.querySelector('.home'); h.setAttribute('x', hx - 6); h.setAttribute('y', hy - 6);
    zoomCarte(host);
    host.addEventListener('click', e => {
      if (host._glisse) { host._glisse = false; return; }
      const zb = e.target.closest('[data-zm]'); if (zb) return zoomPas(host, +zb.dataset.zm);
      const r = e.target.closest('[data-iso]'); if (r) { choisir(r.dataset.iso, host); if (e.detail > 1 && r.classList.contains('brow')) monter(); return; }
      if (e.target.closest('[data-board]')) monter();
      else if (e.target.closest('[data-close]') || e.target === term) closeLayer(term);
    });
    host.querySelector('.aQ').addEventListener('input', e => { filtre = e.target.value; host.querySelector('.rows').innerHTML = rowsHTML(); });
    host.querySelector('.aQ').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { const b = host.querySelector('.brow'); if (b) choisir(b.dataset.iso, host); } });
  }
  host.querySelector('.rows').innerHTML = rowsHTML();
  const c = new Date(); host.querySelector('.aClock').textContent = String(c.getHours()).padStart(2, '0') + ':' + String(c.getMinutes()).padStart(2, '0');
  choisir(A.pick || A.iso, host, true);
}
function choisir(iso, host, calme) {
  if (!iso || !GEO[iso]) { host.querySelector('.aBoardTx').textContent = _t("Choisis une destination"); host.querySelector('[data-board]').disabled = true; return; }
  A.pick = iso;
  $$('.brow', host).forEach(b => b.setAttribute('aria-pressed', b.dataset.iso === iso));
  const [x, y] = proj(GEO[iso][2], GEO[iso][1]), [hx, hy] = proj(DEPART.g[2], DEPART.g[1]);
  const mx = (hx + x) / 2, my = Math.max(-10, Math.min(hy, y) - Math.abs(x - hx) * .22 - 20);
  host.querySelector('.rt').setAttribute('d', `M${hx} ${hy} Q${mx} ${my} ${x} ${y}`);
  host.querySelectorAll('.dst').forEach(c => { c.setAttribute('cx', x); c.setAttribute('cy', y); });
  host.querySelectorAll('.pt').forEach(c => c.classList.toggle('on', c.dataset.iso === iso));
  // la carte se cadre sur le trajet (téléphone) ; monde entier sur ordinateur
  if (!carnetVu() && !host._zoome) { const x0 = Math.min(hx, x) - 70, x1 = Math.max(hx, x) + 70, y0 = Math.min(hy, y, my) - 40, y1 = Math.max(hy, y) + 40, w = Math.max(360, x1 - x0), hgt = Math.max(150, y1 - y0, w * .45); host.querySelector('.aMap').setAttribute('viewBox', `${((x0 + x1) / 2 - w / 2).toFixed(0)} ${((y0 + y1) / 2 - hgt / 2).toFixed(0)} ${w.toFixed(0)} ${hgt.toFixed(0)}`); }
  host.querySelector('.aGate').textContent = `${_t("PORTE {0} · {1} · {2} KM", [porte(iso), ville(iso).toUpperCase(), km(GEO[iso][1], GEO[iso][2]).toLocaleString(LOC)])}`;
  const bt = host.querySelector('[data-board]'); bt.disabled = false;
  host.querySelector('.aBoardTx').textContent = iso === A.iso && stationJoue() ? `${_t("Rester à {0}", [ville(iso)])}` : `${_t("Embarquer pour {0}", [ville(iso)])}`;
  if (!calme) flap(host.querySelector(`.brow[data-iso="${iso}"]`), 400);
  requestAnimationFrame(() => pingTerm(host));
}
// ---- carte des départs : zoom (molette, pincement, double-clic, boutons) et déplacement (glisser) ----
const vbDe = svg => svg.getAttribute('viewBox').split(/\s+/).map(Number);
function poserVB(host, [x, y, w, h]) {
  // la molette et les doigts envoient bien plus d'événements que d'images : on ne redessine la carte qu'une fois par image
  const svg = host.querySelector('.aMap'), cur = host._vb || vbDe(svg);
  const W0 = MW, H0 = MH; w = Math.max(W0 / 12, Math.min(W0 * 1.05, w)); h = w * (cur[3] / cur[2]);
  x = Math.max(-W0 * .05, Math.min(W0 * 1.05 - w, x)); y = Math.max(-H0 * .1, Math.min(H0 * 1.1 - h, y));
  host._vb = [x, y, w, h];
  if (host._rafVB) return;
  host._rafVB = requestAnimationFrame(() => {
    host._rafVB = 0; const v = host._vb; if (!v) return; [x, y, w, h] = v;
    svg.setAttribute('viewBox', `${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
    const k = w / W0; host.querySelectorAll('.pt').forEach(c => c.setAttribute('r', Math.max(1.2, 4 * Math.sqrt(k) * 1.6).toFixed(2))); host.querySelector('.dst')?.setAttribute('r', (7 * Math.max(.35, Math.sqrt(k) * 1.4)).toFixed(2));
    pingTerm(host);
  });
}

function zoomA(host, f, px, py) {
  const svg = host.querySelector('.aMap'), r = svg.getBoundingClientRect(), [x, y, w, h] = host._vb || vbDe(svg);
  // point visé, en unités de carte, depuis le cadrage voulu (pas celui encore affiché) : xMidYMid meet
  const s = Math.max(w / r.width, h / r.height), ox = x - (r.width * s - w) / 2, oy = y - (r.height * s - h) / 2;
  const p = { x: ox + ((px ?? r.left + r.width / 2) - r.left) * s, y: oy + ((py ?? r.top + r.height / 2) - r.top) * s };
  host._zoome = true; poserVB(host, [p.x - (p.x - x) * f, p.y - (p.y - y) * f, w * f, h * f]);
}
function zoomPas(host, d) {
  if (!d) { host._zoome = false; host._vb = null; const svg = host.querySelector('.aMap'); svg.setAttribute('viewBox', `0 0 ${MW} ${MH}`); poserVB(host, [0, 0, MW, MH]); host._zoome = false; return choisir(A.pick || A.iso, host, true); }
  zoomA(host, d > 0 ? .6 : 1 / .6);
}
function zoomCarte(host) {
  const wall = host.querySelector('.wall'), svg = host.querySelector('.aMap'); if (!wall || !svg) return;
  wall.addEventListener('wheel', e => { e.preventDefault(); zoomA(host, Math.exp(e.deltaY * .0016), e.clientX, e.clientY); }, { passive: false });
  wall.addEventListener('dblclick', e => { e.preventDefault(); zoomA(host, .5, e.clientX, e.clientY); });
  const P = new Map(); let base = null;
  wall.addEventListener('pointerdown', e => { if (e.target.closest('[data-zm]')) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY }); base = { vb: host._vb || vbDe(svg), pts: new Map(P), bouge: 0 }; });
  wall.addEventListener('pointermove', e => {
    if (!P.has(e.pointerId) || !base) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svg.getBoundingClientRect(), [x, y, w, h] = base.vb, s = Math.max(w / r.width, h / r.height);
    if (P.size === 1) {
      const a = base.pts.get(e.pointerId); if (!a) return; const dx = e.clientX - a.x, dy = e.clientY - a.y; base.bouge = Math.max(base.bouge, Math.hypot(dx, dy));
      if (base.bouge > 4) { if (!wall.hasPointerCapture(e.pointerId)) wall.setPointerCapture(e.pointerId); host._zoome = true; poserVB(host, [x - dx * s, y - dy * s, w, h]); }
    } else if (P.size === 2) {
      const [p1, p2] = [...P.values()], [q1, q2] = [...base.pts.values()]; if (!q2) { base = { vb: host._vb || vbDe(svg), pts: new Map(P), bouge: 9 }; return; }
      const d0 = Math.hypot(q1.x - q2.x, q1.y - q2.y), d1 = Math.hypot(p1.x - p2.x, p1.y - p2.y); if (!d0 || !d1) return;
      base.bouge = 9; const f = d0 / d1, cx = (q1.x + q2.x) / 2 - r.left, cy = (q1.y + q2.y) / 2 - r.top, px = x + cx * s, py = y + cy * s;
      host._zoome = true; poserVB(host, [px - (px - x) * f, py - (py - y) * f, w * f, h * f]);
    }
  });
  const fin = e => { P.delete(e.pointerId); if (base?.bouge > 4) host._glisse = true; setTimeout(() => { host._glisse = false; }, 0); base = P.size ? { vb: host._vb || vbDe(svg), pts: new Map(P), bouge: 9 } : null; };
  wall.addEventListener('pointerup', fin); wall.addEventListener('pointercancel', fin);
}
/** Pulsation de la destination : un élément HTML (transform + opacité, composé) posé sur le point de la carte, plutôt
 *  qu'un cercle SVG animé qui faisait redessiner toute la carte murale à chaque image. */
function pingTerm(host) {
  const svg = host?.querySelector('.aMap'), d = host?.querySelector('.dst'), pi = host?.querySelector('.wall .ping'); if (!svg || !d || !pi) return;
  const m = d.getScreenCTM(), w = host.querySelector('.wall').getBoundingClientRect(); if (!m || !w.width) return;
  const pt = new DOMPoint(+d.getAttribute('cx'), +d.getAttribute('cy')).matrixTransform(m);
  pi.style.transform = `translate(${(pt.x - w.left).toFixed(1)}px,${(pt.y - w.top).toFixed(1)}px)`;
}
addEventListener('resize', () => { if (term && !term.hidden) pingTerm(term); });
function flap(scope, dur = 650) {
  if (!scope || motion.reduced) return;
  // une seule horloge pour toute la rangée (avant : une par lettre, chacune forçant une mise en page) ; le volet qui
  // bascule est une animation composée, pas un redémarrage d'animation CSS. La carte reste fluide pendant ce temps.
  const L = $$('.c', scope).filter(el => el.dataset.v !== ' ').map(el => ({ el, v: el.dataset.v, n: 0, max: 3 + Math.floor(Math.random() * 5) }));
  if (!L.length) return;
  clearInterval(scope._flap);
  scope._flap = setInterval(() => {
    let reste = 0;
    for (const c of L) { if (c.n >= c.max) continue; c.n++; c.el.textContent = c.n >= c.max ? c.v : CH[Math.floor(Math.random() * CH.length)];
      c.el.animate([{ transform: 'none' }, { transform: 'scaleY(.2)' }, { transform: 'none' }], { duration: 90 }); if (c.n < c.max) reste++; }
    if (!reste) clearInterval(scope._flap);
  }, dur / 8);
}
function monter() {
  const iso = A.pick; if (!iso) return;
  if (term && !term.hidden) closeLayer(term);
  if (iso === A.iso && stationJoue()) return;
  embarquer(iso);
}
function openBoard(from, choix) {
  if (!term) { term = document.createElement('section'); term.className = 'a-sheet ail-sheet'; term.hidden = true; term.setAttribute('role', 'dialog'); term.setAttribute('aria-modal', 'true'); term.setAttribute('aria-labelledby', 'aTermH'); document.body.appendChild(term); }
  const blanc = destinations().filter(i => !passeport()[i]);
  A.pick = choix || A.iso || blanc[hash(new Date().toDateString()) % (blanc.length || 1)] || destinations()[0] || null; filtre = '';
  if (carnetVu()) delete term.dataset.tc; else term.dataset.tc = '#0A090F';   // téléphone : le tableau couvre l'écran, la barre d'état prend sa couleur
  suivreVoile(term); openLayer(term, from); paintBoard();
  const q = term.querySelector('.aQ'); if (q) q.value = '';
  setTimeout(() => $$('.brow', term).slice(0, 12).forEach(r => flap(r, 650)), 250);
  setTimeout(() => term.querySelector('.brow[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }), 60);
  setTimeout(() => pingTerm(term), 480);
}
matchMedia('(min-width:900px)').addEventListener('change', () => { carnetSig = ''; if (vis()) paintCarnet(); });
matchMedia('(min-width:900px)').addEventListener('change', () => { if (term) { if (!term.hidden) closeLayer(term); term.innerHTML = ''; } });

// ---------------- passeport ----------------
// Deux usages : 1) des VISAS pour des pays jamais visités, choisis d'après tes goûts, et des défis par continent ;
// 2) la CARTE DU MONDE de tes écoutes (pays colorés selon l'activité, favori, découvertes du mois, fiche par pays).
// Données : sillons.app.passeport = { iso: { premier, dernier, visites, gardes } } (inchangé).
let pass = null, fiche = null, visasMem = null;
const W_D = [1, .6, .35, .15];
/**
 * Visas conseillés. Affinité d'un pays jamais visité = somme pondérée (1 artiste suivi/aimé, .6 à un pas, .35 à deux,
 * .15 à trois dans gouts.distances) des artistes LOCAUX de son Top 50 (hors Top 50 Monde, artistes présents dans
 * ≥ 3 Top 50 de pays et stars à ≥ 30 M d'auditeurs), divisée par max(8, nb d'artistes locaux) ; raison = l'artiste le plus proche de tes goûts. Un par continent d'abord ; jamais ton port d'attache.
 * Les 6 meilleurs sont ensuite vérifiés sur le stock local du pays (même calcul sur ses artistes « pays »/« audience »).
 * Sans goûts (ou sans réseau) : visas « du jour », un par continent, parmi les stations les mieux fournies.
 */
async function visasConseilles() {
  const P0 = passeport(), D = destinations().filter(i => !P0[i] && i !== DEPART.iso), sig = D.join() + DEPART.iso;
  if (visasMem?.sig === sig) return visasMem.v;
  const [c, dist] = await Promise.all([base.classements().catch(() => null), distances().catch(() => null)]);
  const out = [];
  if (c?.pays && dist && !dist.demarrage && dist.graines?.size) {
    const kParNom = new Map(); for (const r of dist.rows.values()) if (!kParNom.has(r[2])) kParNom.set(r[2], r[0]);
    const noms = iso => { const m = new Map(); for (const t of c.pays[iso]?.titres || []) for (const a of t.artistes || []) { const n = base.normaliser(a.nom); if (n && !m.has(n)) m.set(n, a.nom); } return m; };
    const freq = new Map(); for (const iso of Object.keys(c.pays)) if (iso !== 'global') for (const n of noms(iso).keys()) freq.set(n, (freq.get(n) || 0) + 1);
    const monde = new Set(noms('global').keys());
    for (const iso of D) {
      if (!c.pays[iso]) continue;
      const L = [...noms(iso)].filter(([n]) => !monde.has(n) && (freq.get(n) || 0) < 3);
      let s = 0, best = null;
      for (const [n, nom] of L) {
        const k = kParNom.get(n), v = k != null && dist.parK.get(k); if (!v || v.d > 3) continue;
        if ((dist.rows.get(k)?.[3] || 0) >= 3e7) continue; // star mondiale (≥ 30 M d'auditeurs) : ne dit rien du pays
        s += W_D[v.d]; if (!best || v.d < best.d) best = { ...v, nom };
      }
      if (best) out.push({ iso, conseil: true, aff: s / Math.max(8, L.length), nom: best.nom,
        raison: best.d === 0 ? `${_t("fait partie des artistes {0}", [best.why])}` : `${best.d === 1 ? _t("est proche de") : _t("gravite autour de")} ${best.via}, ${best.why}` });
    }
    // vérification sur le stock local des 6 meilleurs (artistes « pays »/« audience » de ailleurs/<iso>.json, le même
    // fichier que la station chargera) : l'affinité devient la part pondérée de SES artistes locaux proches de tes goûts
    out.sort((a, b) => b.aff - a.aff);
    const vus0 = new Set(), cand = [...out.filter(v => !vus0.has(continentDe(v.iso)) && vus0.add(continentDe(v.iso))), ...out].filter((v, i, L) => L.indexOf(v) === i).slice(0, 6);
    const ids = await base.compactIds().catch(() => null), kDe = new Map();
    if (ids?.ids) for (const [k, x] of Object.entries(ids.ids)) if (x?.[0]) kDe.set(x[0], +k);
    await Promise.all(cand.map(async v => {
      const st = await base.ailleurs(v.iso).catch(() => null), arts = new Map();
      for (const t of st?.titres || []) if (t.origine !== 'etranger') for (const [id, nom] of (t.artistes || []).slice(0, 1)) if (id && (!arts.has(id) || t.origine === 'pays')) arts.set(id, [nom, t.origine === 'audience' ? .5 : 1]);
      let sc = 0, best = null; // un artiste « audience » (très écouté là-bas, pas du pays) compte moitié
      for (const [id, [nom, w]] of arts) { const pk = dist.parK.get(kDe.get(id)); if (!pk || pk.d > 3) continue; sc += W_D[pk.d] * w; if (!best || pk.d + (1 - w) * 2 < best.d + (1 - best.w) * 2) best = { ...pk, nom, w }; }
      v.local = arts.size ? sc / Math.max(15, arts.size) : 0;
      if (best) { v.nom = best.nom; v.ou = best.w < 1 ? _t("très écouté là-bas") : _t("artiste du pays"); v.raison = best.d === 0 ? `${_t("fait partie des artistes {0}", [best.why])}` : `${best.d === 1 ? _t("est proche de") : _t("gravite autour de")} ${best.via}, ${best.why}`; }
    }));
    cand.sort((a, b) => (b.local - a.local) || (b.aff - a.aff));
    const vus = new Set(), tri = [...cand.filter(v => !vus.has(continentDe(v.iso)) && vus.add(continentDe(v.iso))), ...cand];
    out.length = 0; for (const v of tri) if (out.length < 3 && !out.includes(v)) out.push(v);
  }
  // complément neutre : pays variés (un par continent) et populaires (stations les mieux fournies), tournant chaque jour
  const jour = new Date().toDateString(), pris = new Set(out.map(v => v.iso));
  const conts = CONTINENTS.map(([nom, L]) => [nom, L.filter(i => D.includes(i) && !pris.has(i)).sort((a, b) => (A.ix.pays[b].titres || 0) - (A.ix.pays[a].titres || 0))]).filter(([, L]) => L.length);
  conts.sort((a, b) => hash(jour + a[0]) - hash(jour + b[0]));
  for (const [nom, L] of conts) {
    if (out.length >= 3) break;
    const iso = L[hash(jour + nom) % Math.min(4, L.length)], vierge = !Object.keys(P0).some(i => continentDe(i) === nom);
    out.push({ iso, conseil: false, raison: `${_t("station bien fournie ({0} titres locaux){1}", [A.ix.pays[iso].titres, vierge ? ` ${_t("· premier pas {0} {1}", [nom === 'Moyen-Orient' ? 'au' : 'en', _t(nom)])}` : ''])}` });
  }
  visasMem = { sig, v: out };
  return out;
}
const dtc = t => { if (!t) return '—'; const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}·${MOIS[d.getMonth()]}·${String(d.getFullYear()).slice(2)}`; };
const dtl = t => t ? new Date(t).toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const pl = (n, m, f = '') => { const p = x => /s$/.test(x) ? x : x + 's'; return tn(n, `{n} ${m}${f ? ' ' + f : ''}`, `{n} ${p(m)}${f ? ' ' + p(f) : ''}`); };   // clés « {n} visa|{n} visas » du dictionnaire
/** Niveau d'activité d'un pays sur la carte : 0 jamais, 1 escale, 2 habitué, 3 coup de cœur (score = visites + 2 × gardées). */
const niveau = e => { if (!e) return 0; const s = (e.visites || 1) + 2 * (e.gardes || 0); return s >= 8 ? 3 : s >= 3 ? 2 : 1; };
const NIV = [_t("Pas encore"), _t("Escale"), _t("Habitué"), _t("Coup de cœur")];
const favori = P0 => Object.entries(P0).filter(([i, e]) => GEO[i] && e.gardes).sort((a, b) => (b[1].gardes - a[1].gardes) || ((b[1].visites || 0) - (a[1].visites || 0)))[0]?.[0] || null;
const duMois = (P0) => { const d = new Date(), m0 = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); return Object.entries(P0).filter(([i, e]) => GEO[i] && (e.premier || 0) >= m0).sort((a, b) => a[1].premier - b[1].premier).map(([i]) => i); };
const CREST = `<svg class="pp-crest" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="32" cy="32" r="16" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="32" cy="32" r="10" fill="none" stroke="currentColor" stroke-width="1"/><circle cx="32" cy="32" r="3.5" fill="currentColor"/><path d="M3 32h58M32 3c-9 8-9 50 0 58M32 3c9 8 9 50 0 58" fill="none" stroke="currentColor" stroke-width="1"/></svg>`;
const MAPVB = [0, 0, MW, MH]; // monde entier (Natural Earth I, ailleurs-carte.js)
let TERRE = '';
/** Toutes les terres en un chemin (tableau des départs, liseré des côtes du passeport). */
const terre = () => TERRE || (TERRE = Object.values(PAYS).join(''));
// Photo d'identité gravée (sans compte, ou si la photo du compte ne charge pas) : silhouette sur fond hachuré.
const SIL = `<svg class="sil" viewBox="0 0 76 96" aria-hidden="true" focusable="false"><defs><pattern id="ppHach" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)"><path d="M0 1.6h3.2" stroke="#14315C" stroke-opacity=".16" stroke-width=".9"/></pattern></defs>
  <rect width="76" height="96" fill="#E8DCBC"/><rect width="76" height="96" fill="url(#ppHach)"/>
  <path d="M38 20c-8.6 0-14 6.4-14 15 0 6 2.6 11.3 6.3 14.4L28.6 55C18 57.4 10.4 63.6 9 74L8 96h60l-1-22c-1.4-10.4-9-16.6-19.6-19l-1.7-5.6C49.4 46.3 52 41 52 35c0-8.6-5.4-15-14-15z" fill="#14315C" fill-opacity=".8"/>
  <path d="M24 33c4-7 24-7 28 0M27 63c6 4 16 4 22 0" fill="none" stroke="#F2E5C6" stroke-opacity=".35" stroke-width="1"/></svg>`;
// ---- livret : pages à tourner (double page sur ordinateur, page simple sur téléphone) ----
// Rubriques ; chacune occupe une ou plusieurs pages selon la place (pagination mesurée, jamais de défilement).
const SECT = [['idt', _t("Titulaire")], ['vis', _t("Visas")], ['map', _t("Carte")], ['dfs', _t("Défis")], ['tps', _t("Tampons")]];
const MQ_DOUBLE = _t("(min-width:900px) and (min-height:560px)");
const B = { mode: 'p', views: [], vi: 0, T: null, carte: null, vu: 0, S: [], cle: '', mem: null, tot: 0 };
const COVER = { cover: true };
const pages$ = () => $$('.pp-book > .pp-pg[data-s]', pass);
const pg$ = id => pass && $(`.pp-book > .pp-pg[data-s="${id}"]`, pass);
let depsh = null;

/** Points de la carte : stations disponibles + pays déjà visités qu'on sait placer. */
function pointsCarte(P0) {
  const S = new Set([...destinations(), ...Object.keys(P0).filter(i => GEO[i])]);
  return [...S].map(i => { const [x, y] = proj(GEO[i][2], GEO[i][1]); return { i, x: x - MAPVB[0], y: y - MAPVB[1], n: niveau(P0[i]) }; }).sort((a, b) => a.n - b.n);
}
/** Planisphère : les pays eux-mêmes colorés selon l'activité (pas de station, station ouverte, escale, habitué, coup de cœur). */
function carteHTML(P0, fav, neufs) {
  const [hx, hy] = proj(DEPART.g[2], DEPART.g[1]), DST = new Set(destinations());
  const cl = i => P0[i] && GEO[i] ? 'n' + niveau(P0[i]) : DST.has(i) ? 'n0' : 'nx', rk = c => c === 'nx' ? -1 : +c[1];
  const L = Object.keys(PAYS).map(i => [i, cl(i), neufs.includes(i)]).sort((a, b) => (a[2] - b[2]) || (rk(a[1]) - rk(b[1])));
  return `<div class="pp-mz"><svg class="pp-mapsvg" width="${MAPVB[2]}" height="${MAPVB[3]}" viewBox="${MAPVB.join(' ')}" aria-hidden="true" focusable="false">
      <defs><pattern id="ppMer" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 1.5h3" stroke="#14315C" stroke-opacity=".045" stroke-width=".7"/></pattern></defs>
      <path class="mer" d="${SPHERE}"/><path d="${SPHERE}" fill="url(#ppMer)"/><path class="grat" d="${GRAT}"/>
      <path class="cote" d="${terre()}"/>
      <g class="pays">${L.map(([i, c, n]) => `<path class="${c}${n ? ' neuf' : ''}" data-iso="${i}" d="${PAYS[i]}"/>`).join('')}</g>
      <path class="selp" d=""/><path class="glb" d="${SPHERE}"/></svg></div>
    <div class="pp-pins" aria-hidden="true">${pointsCarte(P0).map(p => `<i class="pin n${p.n}${neufs.includes(p.i) ? ' neuf' : ''}${fav === p.i ? ' fav' : ''}" data-iso="${p.i}" data-x="${p.x.toFixed(1)}" data-y="${p.y.toFixed(1)}"><b>${esc(nomPays(p.i))}</b></i>`).join('')}
      <i class="pin home" data-x="${(hx - MAPVB[0]).toFixed(1)}" data-y="${(hy - MAPVB[1]).toFixed(1)}"><b>${esc(DV())}</b></i></div>
    <div class="pp-zm"><button type="button" data-z="1" aria-label="${_t("Zoomer")}">+</button><button type="button" data-z="-1" aria-label="${_t("Dézoomer")}">−</button><button type="button" data-z="0" aria-label="${_t("Recentrer la carte")}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="2"/></svg></button></div>`;
}
/**
 * Carte vivante : zoom (pincer, molette, + / −, double-clic), déplacement (glisser, flèches), recentrer.
 * Le fond (SVG) est déplacé par transform ; les repères (petits pays, port d'attache, favori, étiquettes) sont des
 * éléments HTML placés à l'écran (taille constante). Toucher = le pays sous le doigt (sa forme) ; pour les petits
 * pays, la pastille la plus proche (16 px) l'emporte ; en mer, la pastille la plus proche (30 px).
 */
function carteVive(box, P0, onSel) {
  const mz = $('.pp-mz', box), pinsEl = $('.pp-pins', box), selp = $('.selp', box);
  const pins = $$('.pin', pinsEl).map(el => ({ el, iso: el.dataset.iso || null, x: +el.dataset.x, y: +el.dataset.y }));
  const formes = new Map($$('.pays path', box).map(p => [p.dataset.iso, p]));
  const M = { k: 1, tx: 0, ty: 0, bw: 0, bh: 0, kmin: 1, kmax: 8, sel: null, raf: 0, pr: new Map(), tw: 0, pt: false };
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));
  /** Petits pays (ou absents du fond de carte) : une pastille visible pour les trouver et les toucher. */
  function petits() {
    if (M.pt) return; M.pt = true;
    for (const p of pins) if (p.iso) { const f = formes.get(p.iso); let t = !f; if (f) try { const b = f.getBBox(); t = b.width * b.height < 40; } catch { M.pt = false; } p.el.classList.toggle('pt', t); }
  }
  function borne() {
    const cw = MAPVB[2] * M.k, ch = MAPVB[3] * M.k;
    M.tx = cw <= M.bw ? (M.bw - cw) / 2 : lim(M.tx, M.bw - cw, 0);
    M.ty = ch <= M.bh ? (M.bh - ch) / 2 : lim(M.ty, M.bh - ch, 0);
  }
  function peindre() {
    M.raf = 0; mz.style.transform = `translate(${M.tx.toFixed(1)}px,${M.ty.toFixed(1)}px) scale(${M.k.toFixed(4)})`;
    for (const p of pins) p.el.style.transform = `translate(${(M.tx + p.x * M.k).toFixed(1)}px,${(M.ty + p.y * M.k).toFixed(1)}px)`;
    pinsEl.classList.toggle('zl', M.k >= M.kmin * 2.3);
    const [zp, zm] = $$('.pp-zm [data-z]', box); zp.disabled = M.k >= M.kmax - 1e-3; zm.disabled = M.k <= M.kmin + 1e-3;
  }
  const plan = () => { if (!M.raf) M.raf = requestAnimationFrame(peindre); };
  let repos = 0; const geste = () => { box.classList.add('geste'); clearTimeout(repos); repos = setTimeout(() => { if (!M.pr.size) box.classList.remove('geste'); }, 260); }; // calque composé pendant le geste, retracé net au repos
  function zoomA(k, cx, cy) { k = lim(k, M.kmin, M.kmax); const mx = (cx - M.tx) / M.k, my = (cy - M.ty) / M.k; M.k = k; M.tx = cx - mx * k; M.ty = cy - my * k; borne(); plan(); }
  /** Va doucement vers (k, centre x,y en unités carte). */
  function voler(k, x, y) {
    k = lim(k, M.kmin, M.kmax); const t = { k, tx: M.bw / 2 - x * k, ty: M.bh / 2 - y * k };
    const s = { k: M.k, tx: M.tx, ty: M.ty }; cancelAnimationFrame(M.tw);
    if (motion.reduced) { Object.assign(M, t); borne(); plan(); return; }
    geste(); setTimeout(geste, 300);
    const t0 = performance.now(), d = 380;
    const pas = now => { const u = Math.min(1, (now - t0) / d), e = 1 - Math.pow(1 - u, 3);
      M.k = s.k + (t.k - s.k) * e; M.tx = s.tx + (t.tx - s.tx) * e; M.ty = s.ty + (t.ty - s.ty) * e; borne(); peindre(); if (u < 1) M.tw = requestAnimationFrame(pas); };
    M.tw = requestAnimationFrame(pas);
  }
  function recentrer(doux) {
    if (!M.bw) return;
    const vis = pins.filter(p => !p.iso || P0[p.iso]);
    const xs = vis.map(p => p.x), ys = vis.map(p => p.y), pad = 50;
    const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    const kfill = Math.max(M.bw / MAPVB[2], M.bh / MAPVB[3]), lo = M.bw < M.bh * 1.3 ? kfill : M.kmin;
    const k = lim(Math.min(M.bw / (x1 - x0), M.bh / (y1 - y0)), lo, kfill), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (doux) voler(k, cx, cy); else { M.k = k; M.tx = M.bw / 2 - cx * k; M.ty = M.bh / 2 - cy * k; borne(); peindre(); }
  }
  function mesurer() {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    petits();
    const prem = !M.bw, cx = (M.bw / 2 - M.tx) / M.k, cy = (M.bh / 2 - M.ty) / M.k;
    M.bw = w; M.bh = h; M.kmin = Math.min(w / MAPVB[2], h / MAPVB[3]); M.kmax = Math.max(w / MAPVB[2], h / MAPVB[3]) * 7;
    if (prem) recentrer(false); else { M.k = lim(M.k, M.kmin, M.kmax); M.tx = w / 2 - cx * M.k; M.ty = h / 2 - cy * M.k; borne(); peindre(); }
  }
  function choisir(iso, fly) {
    M.sel = iso; for (const p of pins) p.el.classList.toggle('sel', !!iso && p.iso === iso);
    selp.setAttribute('d', (iso && PAYS[iso]) || '');
    if (iso && fly) { const p = pins.find(q => q.iso === iso); if (p) voler(Math.max(M.k, M.kmin * 2.6), p.x, p.y); }
    onSel(iso);
  }
  function proche(cx, cy, r, seulsPetits) {
    let best = null, bd = r;
    for (const p of pins) { if (!p.iso || (seulsPetits && !p.el.classList.contains('pt'))) continue; const d = Math.hypot(M.tx + p.x * M.k - cx, M.ty + p.y * M.k - cy); if (d < bd) { bd = d; best = p.iso; } }
    return best;
  }
  const choisissables = new Set(pins.map(p => p.iso).filter(Boolean));
  function viser(cx, cy, X, Y) {
    const petit = proche(cx, cy, 16, true); if (petit) return petit;
    // les formes des pays ne sont « touchables » que le temps de viser : au survol, pas de test de tracé sur ~180 chemins
    box.classList.add('vise'); const f = document.elementsFromPoint(X, Y).find(el => el.matches?.('.pays path'))?.dataset.iso; box.classList.remove('vise');
    if (f && choisissables.has(f)) return f;
    return proche(cx, cy, 30, false);
  }
  // gestes : un doigt déplace, deux doigts zooment ; un appui sans bouger choisit le pays touché
  let g = null;
  const loc = e => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  box.addEventListener('pointerdown', e => {
    if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
    cancelAnimationFrame(M.tw); box.classList.add('geste'); clearTimeout(repos); box.setPointerCapture(e.pointerId); M.pr.set(e.pointerId, loc(e));
    const P = [...M.pr.values()];
    if (P.length === 1) g = { t: 'pan', x: P[0][0], y: P[0][1], tx: M.tx, ty: M.ty, bouge: false, X: e.clientX, Y: e.clientY };
    else if (P.length === 2) { const [a, b] = P; g = { t: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, k: M.k, mx: (a[0] + b[0]) / 2, my: (a[1] + b[1]) / 2, ux: ((a[0] + b[0]) / 2 - M.tx) / M.k, uy: ((a[1] + b[1]) / 2 - M.ty) / M.k, bouge: true }; }
  });
  box.addEventListener('pointermove', e => {
    if (!M.pr.has(e.pointerId) || !g) return; M.pr.set(e.pointerId, loc(e)); const P = [...M.pr.values()];
    if (g.t === 'pan' && P.length === 1) { const dx = P[0][0] - g.x, dy = P[0][1] - g.y; if (Math.hypot(dx, dy) > 6) g.bouge = true; if (g.bouge) { M.tx = g.tx + dx; M.ty = g.ty + dy; borne(); plan(); box.classList.add('drag'); } }
    else if (g.t === 'pinch' && P.length >= 2) { const [a, b] = P, d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      M.k = lim(g.k * d / g.d, M.kmin, M.kmax); M.tx = mx - g.ux * M.k; M.ty = my - g.uy * M.k; borne(); plan(); }
  });
  const fin = e => {
    if (!M.pr.has(e.pointerId)) return; const [x, y] = M.pr.get(e.pointerId); M.pr.delete(e.pointerId); box.classList.remove('drag'); if (!M.pr.size) geste();
    if (e.type === 'pointerup' && g?.t === 'pan' && !g.bouge && !M.pr.size) { const iso = viser(x, y, e.clientX, e.clientY); if (iso || M.sel) choisir(iso, false); }
    if (M.pr.size === 1) { const [p] = [...M.pr.values()]; g = { t: 'pan', x: p[0], y: p[1], tx: M.tx, ty: M.ty, bouge: true }; } else if (!M.pr.size) g = null;
  };
  box.addEventListener('pointerup', fin); box.addEventListener('pointercancel', fin);
  box.addEventListener('wheel', e => { e.preventDefault(); geste(); const [x, y] = loc(e); zoomA(M.k * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018)), x, y); }, { passive: false });
  box.addEventListener('dblclick', e => { if (e.target.closest('button')) return; const [x, y] = loc(e); cancelAnimationFrame(M.tw); zoomA(M.k * 2, x, y); });
  box.addEventListener('click', e => { const z = e.target.closest('[data-z]'); if (!z) return; const d = +z.dataset.z;
    if (!d) recentrer(true); else { const k = M.k * (d > 0 ? 1.8 : 1 / 1.8), cx = (M.bw / 2 - M.tx) / M.k, cy = (M.bh / 2 - M.ty) / M.k; voler(k, cx, cy); } });
  box.addEventListener('keydown', e => {
    const P = { ArrowLeft: [70, 0], ArrowRight: [-70, 0], ArrowUp: [0, 70], ArrowDown: [0, -70] }[e.key];
    if (P) { M.tx += P[0]; M.ty += P[1]; borne(); plan(); }
    else if (e.key === '+' || e.key === '=') zoomA(M.k * 1.5, M.bw / 2, M.bh / 2);
    else if (e.key === '-' || e.key === '_') zoomA(M.k / 1.5, M.bw / 2, M.bh / 2);
    else if (e.key === '0') recentrer(true);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  const ro = new ResizeObserver(mesurer); ro.observe(box);
  return { choisir, recentrer, fini: () => ro.disconnect(), M };
}
function selHTML(iso, P0) {
  if (!iso) return `<p class="pp-selv">${_t("Touche un pays de la carte ou un de tes pays pour voir sa fiche.")}</p>`;
  const e = P0[iso], n = niveau(e), t = A.ix?.pays?.[iso]?.titres;
  return `<span class="sw n${n}" aria-hidden="true"></span><div class="pp-selt"><b>${esc(nomPays(iso))}</b><span>${e ? `${NIV[n]} · ${pl(e.visites || 1, 'visite')}${e.gardes ? ` · ♥ ${e.gardes}` : ''}` : `${_t("{0} · pas encore visité{1}", [esc(ville(iso)), t ? ` ${_t("· {0} titres", [t])}` : ''])}`}</span></div>
    <button type="button" class="pp-sf" data-fiche="${iso}">${_t("Fiche")}</button><button type="button" class="pp-sg" data-go="${iso}" aria-label="${e ? _t("Y retourner") : ("" + _t("Embarquer pour") + " ") + esc(ville(iso))}">${PLANE}</button>`;
}
function visaHTML(v) {
  const i = v.iso, g = GEO[i], c = STAMP_C[hash(i) % STAMP_C.length];
  return `<li class="pp-visa" style="--c:${c}">
    <div class="vb"><span class="vh">${v.conseil ? _t("VISA CONSEILLÉ") : _t("VISA DU JOUR")} · N° ${String(hash(i + 'v') % 90000 + 10000)}</span><b${nomPays(i).length > 20 ? ' class="xl"' : nomPays(i).length > 12 ? ' class="lg"' : ''}>${esc(nomPays(i))}</b><span class="vc">${esc(g[0].toUpperCase())} · ${esc(g[3])} · ${esc(continentDe(i) || '')}</span></div>
    <button type="button" class="vgo" data-go="${i}" aria-label="${_t("Embarquer pour {0}, {1}", [esc(g[0]), esc(nomPays(i))])}">${_t("{0}Embarquer", [PLANE])}</button>
    <p>${v.conseil ? `${_t("Proche de ce que tu aimes : <em>{0}</em>, {1}, {2}.", [esc(v.nom), esc(v.ou || _t("au Top 50 du pays")), esc(v.raison)])}` : `${_t("Pour voir du pays : <em>{0}</em>.", [esc(v.raison)])}`}</p>
    <i class="slot" aria-hidden="true">${_t("À<br>TAMPON-<br>NER</i>")}
  </li>`;
}
function defisHTML(P0, D) {
  return CONTINENTS.map(([nom, L]) => {
    const dispo = L.filter(i => D.includes(i)); if (!dispo.length) return '';
    const vus = dispo.filter(i => P0[i]).length, but = Math.min(5, dispo.length), ok = vus >= but;
    const proch = dispo.filter(i => !P0[i] && i !== DEPART.iso).sort((a, b) => (A.ix.pays[b].titres || 0) - (A.ix.pays[a].titres || 0))[hash(new Date().toDateString() + nom) % 3] || dispo.find(i => !P0[i]);
    return `<li class="pp-def${ok ? ' ok' : ''}">
      <div class="dt"><b>${esc(nom)}</b></div>
      <div class="dl2"><span class="dots" role="img" aria-label="${_t("{0} sur {1}", [Math.min(vus, but), but])}">${Array.from({ length: but }, (_, k) => `<i class="${k < vus ? 'on' : ''}"></i>`).join('')}</span><span class="dn">${Math.min(vus, but)}/${but} pays${ok && vus < dispo.length ? ` · ${vus}/${dispo.length}` : ''}</span></div>
      ${ok ? `<i class="medal" aria-label="${_t("Défi {0} réussi", [esc(nom)])}">${_t("✦<br>{0}<br>VALIDÉ</i>", [esc(nom.toUpperCase())])}` : proch ? `<button type="button" class="dgo" data-go="${proch}" aria-label="${_t("Prochaine escale en {0} : {1}, {2}", [esc(nom), esc(ville(proch)), esc(nomPays(proch))])}">${esc(ville(proch))} ›</button>` : ''}
    </li>`;
  }).filter(Boolean);
}

// ---- pagination : chaque rubrique remplit autant de pages qu'il faut, sans défilement ----
function nouvellePage(S, k) {
  const s = document.createElement('section');
  s.className = `pp-pg pp-${S.id} at-r`; s.dataset.s = S.id; s.dataset.k = k; s.dataset.t = S.t; s.setAttribute('role', 'region');
  s.innerHTML = `<div class="pp-in">${k ? `<h3 class="pp-h">${S.t} <small>${_t("suite")}</small></h3>` : S.head}${S.list || ''}</div><span class="pp-no" aria-hidden="true"></span>`;
  $('.pp-book', pass).appendChild(s);
  return [s, S.list ? $('.pp-in', s).lastElementChild : $('.pp-in', s)];
}
const deborde = el => { const i = el.firstElementChild; return i.scrollHeight > i.clientHeight + 1; };
function paginer() {
  // le focus était dans une page qu'on refait : on le rendra au même bouton (même classe et mêmes données)
  const f = document.activeElement, fp = f?.closest?.('.pp-book > .pp-pg[data-s]');
  const fsel = fp && fp.dataset.s !== 'map' && f !== fp ? (f.classList.length ? '.' + [...f.classList].join('.') : f.tagName.toLowerCase()) + Object.entries(f.dataset).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}="${CSS.escape(v)}"]`).join('') : null;
  for (const el of pages$()) if (el.dataset.s !== 'map') el.remove();
  const out = [];
  for (const S of B.S) {
    if (S.id === 'map') { out.push(pg$('map')); continue; }
    let k = 0, [el, box] = nouvellePage(S, 0), n = 0; out.push(el);
    for (const it of S.items) {
      const h = it.h ?? it; box.insertAdjacentHTML('beforeend', h); n++;
      if (n > 1 && deborde(el)) {
        box.lastElementChild.remove(); n--; if (it.opt) continue;
        [el, box] = nouvellePage(S, ++k); out.push(el); box.insertAdjacentHTML('beforeend', h); n = 1;
      }
    }
    // cases « VISA » libres : on remplit la dernière page de tampons
    if (S.vide) for (let j = 0; j < 30; j++) { box.insertAdjacentHTML('beforeend', S.vide); if (deborde(el)) { box.lastElementChild.remove(); break; } }
  }
  const blanc = () => { const s = document.createElement('section'); s.className = 'pp-pg pp-blank'; s.dataset.s = 'blank'; s.dataset.k = 0; s.dataset.t = _t("Page libre"); s.setAttribute('role', 'region');
    s.innerHTML = `<div class="pp-in"><span class="bl" aria-hidden="true">${_t("{0}<b>VISAS</b>", [CREST])}</span></div><span class="pp-no" aria-hidden="true"></span>`; $('.pp-book', pass).appendChild(s); return s; };
  const map = pg$('map'), im = out.indexOf(map);
  if (B.mode === 'd') {
    const av = out.slice(0, im), ap = out.slice(im + 1);
    if (av.length % 2) av.push(blanc()); if (ap.length % 2) ap.push(blanc());
    const paires = L => L.reduce((V, el, i) => (i % 2 ? V[V.length - 1].push(el) : V.push([el]), V), []);
    B.views = [...paires(av), [map], ...paires(ap)];
  } else B.views = out.map(el => [el]);
  for (const v of B.views) for (const el of v) { el.classList.remove('at-l', 'at-r', 'at-w'); el.classList.add(B.mode === 'p' ? 'at-r' : v.length === 1 ? 'at-w' : el === v[0] ? 'at-l' : 'at-r'); }
  // numéros de page (la carte occupe deux pages en double page)
  let n = 1;
  for (const v of B.views) for (const el of v) { const a = n, b = B.mode === 'd' && v.length === 1 ? n + 1 : n; n = b + 1; el._no = [a, b]; }
  B.tot = n - 1;
  for (const v of B.views) for (const el of v) { const [a, b] = el._no;
    el.setAttribute('aria-label', `${_t("{0}{1}, {2} sur {3}", [el.dataset.t, +el.dataset.k ? ` (${_t("suite")})` : '', a === b ? _t("page {0}", [a]) : `${_t("pages {0} et {1}", [a, b])}`, B.tot])}`);
    $('.pp-no', el).textContent = a === b ? `— ${a} —` : `— ${a} · ${b} —`; }
  // on reste sur la même page (ou la dernière de la même rubrique)
  let vi = 0;
  if (B.mem) { const [s, k] = B.mem; let best = -1, bk = -1;
    B.views.forEach((v, i) => { for (const el of v) if (el.dataset.s === s && +el.dataset.k <= k && +el.dataset.k > bk) { bk = +el.dataset.k; best = i; } });
    if (best >= 0) vi = best; }
  poser(vi);
  if (fsel) ($(`.pp-book > .pp-pg.cur ${fsel}`, pass) || $('.pp-book', pass)).focus({ preventScroll: true });
}

// ---- tourne des pages ----
/** Ce qu'une vue montre d'un côté du pli : { el, wide } ou null. */
function cote(v, side) {
  if (v === COVER) return side === 'r' ? { el: $('.pp-book > .pp-cvp', pass) } : null;
  if (B.mode === 'p') return side === 'r' ? { el: v[0] } : null;
  return v.length === 1 ? { el: v[0], wide: true } : { el: side === 'l' ? v[0] : v[1] };
}
/** Une face (copie inerte d'une page, coupée à la moitié pour la carte en double page), opaque. */
function face(v, side, verso) {
  const f = document.createElement('div'), c = cote(v, side); f.className = 'pp-face ' + (side === 'l' ? 'gauche' : 'droite');
  if (!c) { f.classList.add(verso ? 'verso' : 'rien'); return f; }
  const k = c.el.cloneNode(true); k.classList.remove('cur'); if (c.wide) k.classList.add('cw');
  for (const x of k.querySelectorAll('[id]')) x.removeAttribute('id');
  f.appendChild(k); return f;
}
const ombre = (f, c) => { const i = document.createElement('i'); i.className = c; f.appendChild(i); return i; };
/**
 * Prépare une tourne. Sous le feuillet : les pages dessous (ul/ur, ombre portée douce qui croît puis décroît).
 * Le feuillet se cintre : il est fait de NB bandes verticales imbriquées (chacune pivote un peu plus que la
 * précédente, la courbure suit la progression puis se détend à l'arrivée) ; chaque bande porte un morceau du recto
 * et du verso (copies inertes et opaques des pages : une seule face visible à la fois, bascule exacte quand la bande
 * est de chant) et un dégradé de courbure dont seule l'opacité varie. Trajectoire en arc : le feuillet se soulève un
 * peu (translateZ / translateY) au milieu de la tourne. Seuls transform et opacity sont animés.
 */
const NB = 4, CINTRE = 9, LEVE = 26;
function preparer(from, to) {
  const book = $('.pp-book', pass), vf = from < 0 ? COVER : B.views[from], vt = B.views[to], fwd = to > from;
  const lay = document.createElement('div'); lay.className = 'pp-anim'; lay.setAttribute('aria-hidden', 'true'); lay.inert = true;
  const ul = face(fwd ? vf : vt, 'l'), ur = face(fwd ? vt : vf, 'r');
  ul.classList.add('ul'); ur.classList.add('ur');
  const leaf = document.createElement('div'); leaf.className = 'pp-leaf';
  const O = { ul: ombre(ul, 'sh'), ur: ombre(ur, 'sh') }, BD = [];
  let parent = leaf;
  for (let k = 0; k < NB; k++) {
    const bd = document.createElement('div'); bd.className = 'pp-bd' + (k ? '' : ' b0'); bd.style.setProperty('--n', NB);
    for (const [nom, v, side, verso, dec] of [['f', fwd ? vf : vt, 'r', false, k], ['b', fwd ? vt : vf, 'l', true, NB - 1 - k]]) {
      const pc = document.createElement('div'); pc.className = 'pp-pc ' + nom;
      // la bande déborde d'1 px vers la bande suivante (pas de jour entre bandes) : à droite pour le recto, à gauche
      // pour le verso (retourné, ce débord se retrouve lui aussi côté bande suivante et jamais sur le dos du livret)
      const x0 = nom === 'b' ? (" " + _t("+ 1px") + "") : '';
      const fc = face(v, side, verso); fc.style.cssText = `display:block;left:calc(${-dec} * (100% - 1px)${x0});width:calc(${NB} * (100% - 1px))`;
      pc.appendChild(fc); O[nom + k] = pc; const pl = O['s' + nom + k] = ombre(pc, 'pl'); pl.style.cssText = `right:auto;left:calc(${-dec} * (100% - 1px)${x0});width:calc(${NB} * (100% - 1px))`; bd.appendChild(pc); // reflet : un seul dégradé continu découpé entre les bandes (pas de rayures)
    }
    parent.appendChild(bd); BD.push(bd); parent = bd;
  }
  lay.append(ul, ur, leaf); book.appendChild(lay);
  book.classList.add('turning');
  // angle du feuillet : 0 = posé à droite, 180 = posé à gauche (double page) ; en page simple il s'efface vers le
  // dos jusqu'à 90° (de chant), pour que toute la durée de la tourne reste visible à l'écran
  const amax = B.mode === 'p' ? 90 : 180, sg = fwd ? 1 : -1, ang = p => (fwd ? p : 1 - p) * amax;
  const R = Math.PI / 180;
  /** Angle total de la bande k (le bord libre devance le dos à l'aller, le suit au retour). */
  const angK = (p, k) => { const a = ang(p); return a + k * sg * CINTRE * Math.sin(a / amax * Math.PI); };
  const st = p => {
    const a = ang(p), q = a / amax, s = Math.sin(q * Math.PI), b = sg * CINTRE * s, o = { ul: s * q * 1.1, ur: s * (1 - q) * 1.1 };
    for (let k = 0; k < NB; k++) { const A = a + k * b, vu = A <= 90, sh = Math.min(1, Math.abs(Math.sin(a * R)) * .8); // même intensité sur toutes les bandes : le dégradé reste continu
      o['f' + k] = vu ? 1 : 0; o['b' + k] = vu ? 0 : 1; o['sf' + k] = vu ? sh : 0; o['sb' + k] = vu ? 0 : sh; }
    return { leaf: `translate3d(0,${(-5 * s).toFixed(2)}px,${(LEVE * s).toFixed(2)}px) rotateY(${(-a).toFixed(2)}deg)`, bd: `rotateY(${(-b).toFixed(2)}deg)`, o };
  };
  const NOMS = Object.keys(st(0).o);
  const T = { from, to, fwd, p: 0, anims: [], ok: true,
    set(p) { T.p = p; const s = st(p); leaf.style.transform = s.leaf; for (let k = 1; k < NB; k++) BD[k].style.transform = s.bd; for (const n of NOMS) O[n].style.opacity = s.o[n]; },
    jouer(p1, dur, easing = 'cubic-bezier(.45,.05,.25,1)') {
      const p0 = T.p; T.ok = p1 > .5;
      if (Math.abs(p1 - p0) < 1e-3) { T.set(p1); T.anims = []; return Promise.resolve(); }
      const N = 24, K = [], d = p1 - p0, eps = 1e-5 * Math.sign(d);
      for (let i = 0; i <= N; i++) K.push([i / N, st(p0 + d * i / N)]);
      // bascules recto/verso de chaque bande : deux images-clés au même instant, exactement quand la bande est de chant
      for (let k = 0; k < NB; k++) for (let i = 0; i < N; i++) {
        let lo = p0 + d * i / N, hi = p0 + d * (i + 1) / N; const f = p => angK(p, k) - 90;
        if (f(lo) * f(hi) >= 0) continue;
        for (let n = 0; n < 30; n++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
        const pc = (lo + hi) / 2, o = (pc - p0) / d; K.push([o, st(pc - eps)], [o, st(pc + eps)]);
      }
      K.sort((x, y) => x[0] - y[0]);
      const opt = { duration: dur, easing, fill: 'forwards' };
      T.anims = [leaf.animate(K.map(([o, s]) => ({ offset: o, transform: s.leaf })), opt),
        ...BD.slice(1).map(el => el.animate(K.map(([o, s]) => ({ offset: o, transform: s.bd })), opt)),
        ...NOMS.map(n => O[n].animate(K.map(([o, s]) => ({ offset: o, opacity: s.o[n] })), opt))];
      T.p = p1; return Promise.all(T.anims.map(a => a.finished)).catch(() => {});
    },
    clore(ok) { if (B.T !== T) return; B.T = null; if (ok) poser(to); lay.remove(); book.classList.remove('turning'); if (B.repag) { B.repag = false; disposer(true); } },
  };
  T.set(0); B.T = T; return T;
}
/** Termine tout de suite la tourne en cours (à l'endroit où elle allait). */
function finir() { const T = B.T; if (!T) return; for (const a of T.anims) try { a.finish(); } catch {} T.clore(T.ok); }
function tourner(to, from) {
  finir(); from ??= B.vi;
  if (!pass || to < 0 || to >= B.views.length || to === from) return;
  if (motion.reduced) { poser(to); for (const el of B.views[to]) el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' }); return; }
  const T = preparer(from, to);
  T.jouer(1, B.mode === 'd' ? 680 : 620).then(() => T.clore(true));
}
function poser(vi) {
  B.vi = vi; const v = B.views[vi]; B.mem = [v[0].dataset.s, +v[0].dataset.k];
  for (const el of $$('.pp-book > .pp-pg[data-s]', pass)) el.classList.toggle('cur', v.includes(el));
  const a = v[0]._no[0], b = v[v.length - 1]._no[1], carte = v.some(el => el.dataset.s === 'map');
  $('.pp-ind', pass).innerHTML = (a === b ? `${_t("Page {0} sur {1}", [a, B.tot])}` : `${_t("Pages {0}–{1} sur {2}", [a, b, B.tot])}`) + (carte ? `<small>${_t("glisse ici pour tourner")}</small>` : '');
  for (const t of $$('[data-tab]', pass)) { if (v.some(el => el.dataset.s === t.dataset.tab)) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current'); }
  const pr = $('.pp-prev', pass), nx = $('.pp-next', pass), foc = document.activeElement;
  pr.disabled = vi === 0; nx.disabled = vi === B.views.length - 1;
  if (foc === pr && pr.disabled) nx.focus(); else if (foc === nx && nx.disabled) pr.focus();
}
/** Mode (double page ou page simple), taille du livret d'après la place disponible, puis pagination. */
function disposer(force) {
  if (!pass) return;
  const mode = matchMedia(MQ_DOUBLE).matches ? 'd' : 'p', desk = $('.pp-desk', pass);
  const r = desk.getBoundingClientRect();
  let pw, ph;
  if (mode === 'd') { ph = Math.min(r.height - 6, 860); pw = Math.min((r.width - 24) / 2, ph * .76, 620); ph = Math.min(ph, pw / .6); }
  else { pw = Math.min(r.width, 540); ph = Math.min(r.height - 6, pw * 2.1); }
  pw = Math.floor(pw); ph = Math.floor(ph);
  pass.style.setProperty('--pw', pw + 'px'); pass.style.setProperty('--ph', ph + 'px');
  const cle = `${mode}${pw}x${ph}`;
  if (!force && cle === B.cle && B.views.length) return;
  finir(); B.cle = cle; B.mode = mode; pass.dataset.mode = mode;
  paginer();
}
/** Nouvelle pagination (polices chargées, visas arrivés) : tout de suite, ou à la fin de la tourne en cours. */
function repaginer() { if (!pass || pass.hidden) return; if (B.T) B.repag = true; else disposer(true); }
function aller(id) { const i = B.views.findIndex(v => v.some(el => el.dataset.s === id)); if (i >= 0) tourner(i); }

// port d'attache reçu du compte (autre appareil) : on le prend sans rouvrir le passeport
on('sync', k => { if (k !== 'app.depart') return; choisirDepart(store.get('app.depart', null));
  const st = A.view && $('.a-stamps .s1', A.view); if (st) st.innerHTML = `${esc(DV().toUpperCase())}<br>${today()}<br>✦`;
  if (term) term.innerHTML = ''; try { paint(); paintBoard(); } catch {} const dv = pass && $('.depv', pass); if (dv) dv.textContent = DV(); });
/** Nouveau port d'attache : on redessine Ailleurs et le passeport. */
function changerDepart(iso) {
  store.set('app.depart', iso); choisirDepart(iso);
  const st = A.view && $('.a-stamps .s1', A.view); if (st) st.innerHTML = `${esc(DV().toUpperCase())}<br>${today()}<br>✦`;
  if (term) term.innerHTML = '';
  paint(); paintBoard(); openPasseport();
  setTimeout(() => pass?.querySelector('.pp-chg')?.focus({ preventScroll: true }), 40);
}
/** Choisir son port d'attache : petite fiche par-dessus le passeport, liste filtrable. */
function openDepart(from) {
  if (!depsh) {
    depsh = document.createElement('section'); depsh.className = 'pp-fiche pp-dsh'; depsh.hidden = true; depsh.setAttribute('role', 'dialog'); depsh.setAttribute('aria-modal', 'true'); depsh.setAttribute('aria-labelledby', 'ppDepH');
    document.body.appendChild(depsh);
    depsh.addEventListener('click', e => {
      if (e.target.closest('[data-fclose]')) { closeLayer(depsh); return; }
      const b = e.target.closest('[data-dep]'); if (b) { closeLayer(depsh); if (b.dataset.dep !== DEPART.iso) changerDepart(b.dataset.dep); }
    });
    depsh.addEventListener('input', e => { const q = norm(e.target.value || ''); for (const li of $$('.dl li', depsh)) li.hidden = !!q && !norm(li.textContent).includes(q); });
    depsh.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); $('.dl li:not([hidden]) button', depsh)?.click(); } });
  }
  const L = Object.keys(GEO).sort((a, b) => GEO[a][0].localeCompare(GEO[b][0], 'fr'));
  depsh.innerHTML = `<div class="fb" data-fclose aria-hidden="true"></div>
    <div class="fc" style="--c:#14315C">
      <button type="button" class="x" data-fclose aria-label="${_t("Fermer sans changer")}">✕</button>
      <span class="fk">${_t("PORT D’ATTACHE")}</span><h3 id="ppDepH">${_t("D’où pars-tu ?")}</h3>
      <p class="fcity">${_t("Les distances, les vols et ta carte partent d’ici.")}</p>
      <input type="search" class="dq" placeholder="${_t("Ville ou pays…")}" aria-label="${_t("Chercher une ville ou un pays")}" autocomplete="off" data-autofocus>
      <ul class="dl" aria-label="${_t("Villes")}">${L.map(i => `<li><button type="button" data-dep="${i}" aria-pressed="${i === DEPART.iso}"><b>${esc(GEO[i][0])}</b><span>${esc(nomPays(i))}</span></button></li>`).join('')}</ul>
    </div>`;
  openLayer(depsh, from);
}

function visasPrets(V) {
  const S = B.S.find(s => s.id === 'vis'); if (!S) return;
  if (!V.some(x => x.conseil)) S.head = S.head.replace(/<p class="pp-sub">.*<\/p>/, '<p class="pp-sub">Des pays où tu n’es jamais allé, variés et bien fournis. Note ou suis des artistes : les visas suivront tes goûts.</p>');
  S.list = '<ul class="pp-visas"></ul>';
  S.items = V.length ? V.map(visaHTML) : [`<li class="pp-wait">${_t("Tous les visas sont tamponnés : tu as fait le tour du monde.")}</li>`];
}
// ---- photo du titulaire : Spotify (si connecté) > compte Google (nuage) > silhouette gravée ----
// Cache léger sillons.app.spPhoto = { url, t } : l'image de profil Spotify, redemandée au plus une fois par jour.
let photoEnCours = null;
function photoSpotify() {
  if (!spOn()) return '';
  const c = store.get('app.spPhoto', null);
  const qui = store.get('spMe', null)?.name || '';
  if (!c || !(Date.now() - (c.t || 0) < 864e5) || (c.qui ?? qui) !== qui) rafraichirPhoto(); // autre compte Spotify : on redemande
  return c?.url && /^https:/.test(c.url) ? c.url : '';
}
function rafraichirPhoto() {
  if (photoEnCours) return;
  photoEnCours = spApi('/me').then(j => {
    const im = (j?.images || []).filter(x => x?.url).sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '';
    const url = /^https:/.test(im) ? im : '', avant = store.get('app.spPhoto', null)?.url || '';
    store.set('app.spPhoto', { url, t: Date.now(), qui: j?.display_name || j?.id || '' });
    if (url !== avant) majPhoto();
  }).catch(() => {}).finally(() => { photoEnCours = null; });
}
function photoHTML() {
  const sp = photoSpotify(), g = NU.user?.photo && /^https:/.test(NU.user.photo) ? NU.user.photo : '', src = sp || g;
  return src ? `<img src="${esc(src)}"${sp && g ? ` data-repli="${esc(g)}"` : ''} alt="" referrerpolicy="no-referrer" decoding="async">` : '';
}
/** La photo a changé (Spotify répond après l'ouverture) : on la remplace dans le livret, sans le refaire. */
function majPhoto() {
  const S = B.S.find(x => x.id === 'idt'); if (!S || !pass || pass.hidden) return;
  const h = photoHTML(), it = S.items[0].replace(/<img [^>]*>/, '');
  S.items[0] = it.replace('<i class="sc">', h + '<i class="sc">');
  for (const ph of $$('.pp-idt .ph', pass)) { ph.querySelector('img')?.remove(); ph.querySelector('.sc')?.insertAdjacentHTML('beforebegin', h); }
}
// déconnexion de Spotify (ou autre compte) : la photo en cache ne vaut plus
on('spotify', e => { if (e && e.on === false) store.set('app.spPhoto', null); });

function openPasseport(from) {
  const deja = pass && !pass.hidden && pass.classList.contains('on');
  if (!pass) {
    pass = document.createElement('section'); pass.className = 'pass-sh'; pass.hidden = true; pass.setAttribute('role', 'dialog'); pass.setAttribute('aria-modal', 'true'); pass.setAttribute('aria-labelledby', 'aPassH');
    document.body.appendChild(pass);
    // photo qui ne charge pas : la suivante (Google après Spotify), sinon la silhouette gravée
    pass.addEventListener('error', e => { const im = e.target; if (!im.matches?.('.ph img')) return; const r = im.dataset.repli; if (r) { im.removeAttribute('data-repli'); im.src = r; } else im.remove(); }, true);
    pass.addEventListener('click', e => {
      if (pass._glisse) { pass._glisse = false; e.preventDefault(); e.stopPropagation(); return; }
      if (e.target.closest('[data-close]')) { closeLayer(pass); return; }
      const t = e.target.closest('[data-tab],[data-aller]'); if (t) { aller(t.dataset.tab || t.dataset.aller); return; }
      if (e.target.closest('.pp-prev')) { tourner(B.vi - 1); return; }
      if (e.target.closest('.pp-next')) { tourner(B.vi + 1); return; }
      const dp = e.target.closest('.pp-chg'); if (dp) { openDepart(dp); return; }
      const c = e.target.closest('[data-pick]'); if (c) { B.carte?.choisir(c.dataset.pick, true); return; }
      const b = e.target.closest('[data-go]'); if (b) { partir(b.dataset.go); return; }
      const f = e.target.closest('[data-fiche]'); if (f) { openFiche(f.dataset.fiche, f); return; }
    }, true);
    pass.addEventListener('keydown', e => {
      if (e.target.closest('select,input,.pp-mapbox') || e.altKey || e.ctrlKey || e.metaKey) return;
      const d = { ArrowRight: 1, PageDown: 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (d) { e.preventDefault(); tourner(B.vi + d); } else if (e.key === 'Home') { e.preventDefault(); tourner(0); } else if (e.key === 'End') { e.preventDefault(); tourner(B.views.length - 1); }
    });
    // glisser pour tourner, sur toute page et sur la barre du bas : le feuillet suit le doigt, on lâche après
    // un tiers (ou d'un geste vif) pour tourner, sinon il retombe. Sur la carte, glisser déplace la carte.
    let g = null;
    pass.addEventListener('pointerdown', e => {
      g = null;
      if (!e.target.closest('.pp-book,.pp-ctl') || e.target.closest('.pp-mapbox,input,select') || (e.pointerType === 'mouse' && e.button)) return;
      const ul = e.target.closest('.pp-tes ul,.pp-hl ul'); if (ul && ul.scrollWidth > ul.clientWidth + 2) return;
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, T: null, dir: 0, w: (B.mode === 'd' ? 1.1 : .8) * parseFloat(getComputedStyle(pass).getPropertyValue('--pw')), t: performance.now(), vx: 0, lx: e.clientX };
    });
    pass.addEventListener('pointermove', e => {
      if (!g || e.pointerId !== g.id) return; const dx = e.clientX - g.x, dy = e.clientY - g.y, now = performance.now();
      g.vx = .6 * g.vx + .4 * (e.clientX - g.lx) / Math.max(1, now - g.t); g.lx = e.clientX; g.t = now;
      if (!g.T) {
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) { if (Math.abs(dy) > 18) g = null; return; }
        finir();
        g.dir = dx < 0 ? 1 : -1; const to = B.vi + g.dir; if (to < 0 || to >= B.views.length) { g = null; return; }
        if (motion.reduced) { g = null; tourner(to); pass._glisse = true; return; }
        g.T = preparer(B.vi, to); g.x0 = e.clientX; try { pass.setPointerCapture(e.pointerId); } catch {}
      }
      g.T.set(Math.max(0, Math.min(1, -g.dir * (e.clientX - g.x0 + Math.sign(dx) * 4) / g.w)));
    });
    const lacher = e => {
      if (!g || e.pointerId !== g.id) return; const T = g.T, dir = g.dir, vx = g.vx; g = null; if (!T) return;
      pass._glisse = true; setTimeout(() => { pass._glisse = false; }, 0);
      const ok = e.type === 'pointerup' && (T.p > .3 || -dir * vx > .4) && !(-dir * vx < -.3);
      T.jouer(ok ? 1 : 0, Math.max(220, (ok ? 1 - T.p : T.p) * (B.mode === 'd' ? 680 : 620)), 'cubic-bezier(.25,.6,.35,1)').then(() => T.clore(ok));
    };
    pass.addEventListener('pointerup', lacher); pass.addEventListener('pointercancel', lacher);
    pass.addEventListener('dragstart', e => { if (e.target.closest?.('.pp-book,.pp-ctl') || e.target.nodeType === 3) e.preventDefault(); });
    addEventListener('resize', () => { if (pass && !pass.hidden) disposer(); });
  }
  const P0 = passeport(), D = destinations(), L = Object.entries(P0).filter(([i]) => GEO[i]).sort((a, b) => (a[1].premier || 0) - (b[1].premier || 0));
  const g = L.reduce((s, [, e]) => s + (e.gardes || 0), 0), v = L.reduce((s, [, e]) => s + (e.visites || 0), 0);
  const kmTot = L.reduce((s, [i, e]) => s + km(GEO[i][1], GEO[i][2]) * (e.visites || 1), 0);
  const fav = favori(P0), neufs = duMois(P0), FORMES = ['rond', 'rect', 'ovale', 'hexa'];
  const mois = new Date().toLocaleDateString(LOC, { month: 'long' });
  const tes = [...L].sort((a, b) => (niveau(b[1]) - niveau(a[1])) || ((b[1].dernier || 0) - (a[1].dernier || 0)));
  const u = NU.user, nom = (u?.nom || '').trim().split(/\s+/)[0] || _t("Toi");
  const photo = photoHTML();
  B.S = [
    { id: 'idt', t: _t("Titulaire"), head: `<h3 class="pp-h">${_t("Titulaire")}</h3><span class="wm" aria-hidden="true">${CREST}</span>`, items: [
      `<div class="idg"><div class="ph" aria-hidden="true">${SIL}${photo}<i class="sc"></i></div><dl>
        <div><dt>${_t("Nom")}</dt><dd>${esc(nom.toUpperCase())}</dd></div><div><dt>${_t("Délivré le")}</dt><dd>${L.length ? dtc(L[0][1].premier) : dtc(Date.now())}</dd></div>
        <div class="dep"><dt>${_t("Port d’attache")}</dt><dd><span class="depv">${esc(DV())}</span><button type="button" class="pp-chg" aria-haspopup="dialog" aria-label="${_t("Changer de port d’attache, actuellement {0}", [esc(DV())])}"><span>${_t("Changer")}</span></button></dd></div></dl></div>`,
      `<dl class="pp-st"><div><dt>${_t("Pays")}</dt><dd>${L.length}<small>/${D.length}</small></dd></div><div><dt>${_t("Escales")}</dt><dd>${v}</dd></div><div><dt>${_t("Gardées")}</dt><dd>${g}</dd></div><div><dt>${_t("Km de vol")}</dt><dd>${kmTot >= 1e4 ? Math.round(kmTot / 1e3) + 'k' : kmTot.toLocaleString(LOC)}</dd></div></dl>`,
      ...(L.length ? [
        `<div class="pp-hl fav"><small>${_t("Pays favori")}</small>${fav ? `<button type="button" data-fiche="${fav}"><b>★ ${esc(nomPays(fav))}</b><span>${pl(P0[fav].gardes, 'carte', 'gardée')}</span></button>` : `<p>${_t("Garde des cartes : le pays qui en a le plus devient ton favori.")}</p>`}</div>`,
        `<div class="pp-hl neufs"><small>${_t("Découvertes de {0}", [esc(mois)])}</small>${neufs.length ? `<ul>${neufs.map(i => `<li><button type="button" data-fiche="${i}">${esc(nomPays(i))}</button></li>`).join('')}</ul>` : `<p>${_t("Aucun nouveau pays ce mois-ci : un visa t’attend page suivante.")}</p>`}</div>`,
      ] : [`<div class="pp-new"><p>${_t("Ton passeport est vierge. Chaque pays écouté dans Ailleurs y laisse un tampon, colore sa carte et fait avancer tes défis.")}</p><button type="button" class="pp-cta" data-aller="vis">${_t("Choisir un premier visa ›")}</button></div>`]),
      { opt: true, h: `<p class="mrz" aria-hidden="true">${_t("P&lt;SLN{0}&lt;&lt;{1}&lt;&lt;&lt;{2}&lt;{3}&lt;&lt;", [esc(pad(DV(), 9).replace(/ /g, '<')), esc(norm(nom).toUpperCase().slice(0, 8)), String(L.length).padStart(3, '0'), String(g).padStart(4, '0')])}</p>` },
    ] },
    { id: 'vis', t: _t("Visas"), head: `<h3 class="pp-h">${_t("Visas")}</h3><p class="pp-sub">${_t("Des pays où tu n’es jamais allé, choisis d’après tes goûts. Embarque : le visa est tamponné.")}</p>`, list: '<ul class="pp-visas" aria-busy="true"></ul>',
      items: [`<li class="pp-wait">${_t("Le consulat étudie ton dossier…")}</li>`] },
    { id: 'map' },
    { id: 'dfs', t: _t("Défis"), head: `<h3 class="pp-h">${_t("Défis")} <small>${_t("5 pays par continent = 1 tampon")}</small></h3>`, list: '<ul class="pp-defis"></ul>', items: defisHTML(P0, D) },
    { id: 'tps', t: _t("Tampons"), head: `<h3 class="pp-h">${_t("Tampons d’entrée")}</h3>${L.length ? '' : `<p class="pp-sub">${_t("Pas encore de tampon : chaque destination se tamponne ici, avec la date et tes cartes gardées.")}</p>`}`, list: '<div class="page" role="list"></div>',
      vide: `<i class="empty" aria-hidden="true">${_t("VISA</i>")}`,
      items: L.map(([i, e]) => { const h = hash(i), f = FORMES[h % FORMES.length], rot = (h % 25) - 12;
        return `<button type="button" role="listitem" class="tp ${f}" data-fiche="${i}" style="--c:${STAMP_C[h % STAMP_C.length]};--r:${rot}deg" aria-label="${_t("{0} : première visite le {1}, {2}, {3}. Ouvrir la fiche", [esc(nomPays(i)), new Date(e.premier || Date.now()).toLocaleDateString(LOC), pl(e.visites || 1, 'visite'), pl(e.gardes || 0, 'carte', 'gardée')])}">
          <small>${esc(ville(i).toUpperCase())}</small><b>${esc(GEO[i][3])}</b><em>${dtc(e.premier)}</em><span>${e.gardes ? '♥ ' + e.gardes : _t("ENTRÉE")}${(e.visites || 1) > 1 ? ' · ×' + e.visites : ''}</span></button>`; }) },
  ];
  const V0 = visasMem?.v; if (V0) visasPrets(V0);
  B.carte?.fini(); B.carte = null;
  pass.innerHTML = `<div class="pp-dim" data-close aria-hidden="true"></div>
  <div class="pp-stage">
    <header class="pp-top">${CREST}<h2 id="aPassH">${_t("Passeport musical")}</h2><button type="button" class="x" data-close aria-label="${_t("Fermer le passeport")}">✕</button></header>
    <nav class="pp-tabs" aria-label="${_t("Marque-pages du passeport")}">${SECT.map(([id, t], k) => `<button type="button" data-tab="${id}" style="--k:${k}">${t}</button>`).join('')}</nav>
    <div class="pp-desk"><div class="pp-book" tabindex="-1" data-autofocus aria-roledescription="${_t("livret")}" aria-label="${_t("Passeport, tourne les pages avec les flèches ou en glissant")}">
      <section class="pp-pg pp-cvp at-r" aria-hidden="true"><div class="pp-in">${_t("{0}<b>PASSEPORT<br>MUSICAL</b>", [CREST])}<span>${_t("SILLONS")}</span><small>${_t("LIBRE CIRCULATION DES ÉCOUTES")}</small></div><span class="pp-no"></span></section>
      <section class="pp-pg pp-map" data-s="map" data-k="0" data-t="Carte" role="region"><div class="pp-in"><div class="pp-mh"><h3 class="pp-h">${_t("Carte de tes écoutes")}</h3><span>${L.length ? `${_t("{0} pays sur {1}", [L.length, D.length])}` : `${_t("{0} stations ouvertes", [D.length])}`}</span></div>
        <div class="pp-mapbox" tabindex="0" role="group" aria-label="${_t("Planisphère : {0} pays visités", [L.length])}" aria-describedby="ppMapAide">${carteHTML(P0, fav, neufs)}<i class="pli" aria-hidden="true"></i></div>
        <p id="ppMapAide" class="sr">${_t("Glisse pour déplacer la carte, pince ou utilise la molette pour zoomer. Au clavier : flèches pour déplacer, plus et moins pour zoomer, zéro pour recentrer. Pour tourner la page, glisse sur la marge ou la barre du bas.")}</p>
        <div class="pp-sel" aria-live="polite">${selHTML(null, P0)}</div>
        <div class="pp-tes"><small id="ppTesH">${_t("Tes pays")}</small>${tes.length ? `<ul aria-labelledby="ppTesH">${tes.map(([i, e]) => `<li><button type="button" data-pick="${i}" aria-pressed="false"><i class="sw n${niveau(e)}" aria-hidden="true"></i>${esc(nomPays(i))}</button></li>`).join('')}</ul>` : `<p>${_t("Pas encore de pays : les pays clairs ont une station ouverte, touche-en un puis embarque.")}</p>`}</div>
        <ul class="pp-lg" aria-label="${_t("Légende")}">${[0, 1, 2, 3].map(n => `<li><i class="sw n${n}" aria-hidden="true"></i>${n ? NIV[n] : _t("Station ouverte")}</li>`).join('')}<li><i class="sw neuf" aria-hidden="true">${_t("</i>Nouveau ce mois")}</li><li><i class="sw home" aria-hidden="true"></i>${esc(DV())}</li></ul>
      </div><span class="pp-no" aria-hidden="true"></span></section>
    </div></div>
    <div class="pp-ctl"><button type="button" class="pp-prev" aria-label="${_t("Page précédente")}"><span aria-hidden="true">‹</span></button><span class="pp-ind" aria-live="polite"></span><button type="button" class="pp-next" aria-label="${_t("Page suivante")}"><span aria-hidden="true">›</span></button></div>
  </div>`;
  B.views = []; B.T = null; B.cle = '';
  B.carte = carteVive($('.pp-mapbox', pass), P0, iso => {
    $('.pp-sel', pass).innerHTML = selHTML(iso, P0);
    for (const b of $$('[data-pick]', pass)) { const on = b.dataset.pick === iso; b.setAttribute('aria-pressed', on); if (on) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: motion.reduced ? 'auto' : 'smooth' }); }
  });
  suivreVoile(pass); if (!deja) openLayer(pass, from);
  disposer(true); B.vu = 1;
  // à l'ouverture, la couverture se soulève et le livret s'ouvre (sauf mouvement réduit)
  if (!deja && !motion.reduced) { const T = preparer(-1, B.vi); setTimeout(() => { if (B.T === T) T.jouer(1, B.mode === 'd' ? 820 : 700).then(() => T.clore(true)); }, 240); }
  if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(() => repaginer());
  visasConseilles().then(V => {
    if (!pass || pass.hidden || V === V0) return; visasPrets(V);
    repaginer();
  });
}
function partir(iso) {
  if (fiche && !fiche.hidden) closeLayer(fiche);
  if (pass && !pass.hidden) closeLayer(pass);
  A.pick = iso; embarquer(iso);
}
/** Fiche d'un pays : dates, visites, cartes gardées, « Y retourner » (ou « Embarquer » s'il n'est pas encore visité). */
function openFiche(iso, from) {
  if (!GEO[iso]) return;
  if (!fiche) {
    fiche = document.createElement('section'); fiche.className = 'pp-fiche ail-sheet'; fiche.hidden = true; fiche.setAttribute('role', 'dialog'); fiche.setAttribute('aria-modal', 'true'); fiche.setAttribute('aria-labelledby', 'ppFicheH');
    document.body.appendChild(fiche);
    fiche.addEventListener('click', e => { if (e.target.closest('[data-fclose]')) closeLayer(fiche); const b = e.target.closest('[data-go]'); if (b) partir(b.dataset.go); });
  }
  const e = passeport()[iso], g = GEO[iso], c = STAMP_C[hash(iso) % STAMP_C.length], fav = favori(passeport()) === iso;
  fiche.innerHTML = `<div class="fb" data-fclose aria-hidden="true"></div>
    <div class="fc" style="--c:${c}">
      <button type="button" class="x" data-fclose aria-label="${_t("Fermer la fiche")}">✕</button>
      <span class="fk">${e ? _t("FICHE D’ENTRÉE") : _t("PAYS À DÉCOUVRIR")} · ${esc(_t(continentDe(iso) || ''))}</span>
      <h3 id="ppFicheH">${esc(nomPays(iso))}${fav ? ` <span class="fv">${_t("★ favori")}</span>` : ''}</h3>
      <p class="fcity">${_t("{0} · {1} · {2} km de {3}", [esc(g[0]), esc(g[3]), km(g[1], g[2]).toLocaleString(LOC), esc(DV())])}</p>
      ${e ? `<dl><div><dt>${_t("Première visite")}</dt><dd>${dtl(e.premier)}</dd></div><div><dt>${_t("Dernière visite")}</dt><dd>${dtl(e.dernier || e.premier)}</dd></div>
        <div><dt>${_t("Visites")}</dt><dd>${e.visites || 1}</dd></div><div><dt>${_t("Cartes gardées")}</dt><dd>${e.gardes || 0}</dd></div></dl>
        <i class="fst" aria-hidden="true">${esc(g[3])}<br>${dtc(e.premier)}<br>${e.gardes ? '♥ ' + e.gardes : _t("ENTRÉE")}</i>` : `<p class="fnone">${_t("Pas encore de tampon pour ce pays. {0}", [A.ix?.pays?.[iso]?.titres ? `${_t("Sa station compte {0} titres locaux.", [A.ix.pays[iso].titres])}` : ''])}</p>`}
      <button type="button" class="fgo" data-go="${iso}">${PLANE}${e ? _t("Y retourner") : ("" + _t("Embarquer pour") + " ") + esc(g[0])}</button>
    </div>`;
  openLayer(fiche, from);
}

// ---------------- mémoire de la station (sillons.app.ailleurs) ----------------
const slim = it => ({ key: it.key, title: it.title, artists: it.artists, cover: it.cover || '', dz: it.dz, spUri: it.spUri, spArtist: it.spArtist, year: it.year, ecoutes: it.ecoutes, origine: it.origine, src: it.src, why: it.why });
let saveT = 0, dejaSauve = '';
function sauver() {
  if (P.ctx.world !== 'ailleurs' || !A.iso || P.i < 0) return;
  // seulement quand la lecture avance vraiment ici (autre titre, autre station) : pas à chaque seconde de lecture,
  // et jamais pour réaffirmer sa station juste après en avoir reçu une autre d'un autre appareil (ping-pong)
  const sig = A.iso + '|' + A.num + '|' + (P.queue[P.i]?.key || ''); if (sig === dejaSauve) return; dejaSauve = sig;
  clearTimeout(saveT); saveT = setTimeout(() => {
    const sv = store.get('app.ailleurs', null) || {};
    const nv = { iso: A.iso, num: A.num, lg: LANGUE, file: P.queue.slice(P.i, P.i + 30).filter(x => x.iso === A.iso).map(slim), gardees: (sv.iso === A.iso ? sv.gardees || [] : []) };
    // rien de changé (le lecteur prévient à chaque seconde de lecture) : on n'écrit pas, sinon la date seule change,
    // la synchro renvoie tout et deux appareils ouverts se renvoient la station sans fin
    const { at: _a, lg: _l, ...ancien } = sv, { lg: _m, ...nv0 } = nv; if (canon(ancien) === canon(JSON.parse(JSON.stringify(nv0)))) return;
    store.set('app.ailleurs', { ...nv, at: Date.now() });
  }, 400);
}
function garder(it, on) {
  const sv = store.get('app.ailleurs', null) || { iso: A.iso }; if (sv.iso !== A.iso) return;
  const g = (sv.gardees || []).filter(x => x.key !== it.key); if (on) g.push({ key: it.key, title: it.title, artists: it.artists, cover: it.cover || '', at: Date.now() });
  sv.gardees = g.slice(-60); store.set('app.ailleurs', sv);
}
on('player', sauver);
// pendant le passeport ou le tableau des départs, la station derrière le voile ne s'anime plus (rien à repeindre)
const voile = () => A.view?.classList.toggle('a-voile', [term, pass].some(el => el && el.classList.contains('on')));
const voileObs = new MutationObserver(voile);
const suivreVoile = el => el && !el._voile && (el._voile = 1, voileObs.observe(el, { attributes: true, attributeFilter: ['class'] }));

// ---------------- suivi du lecteur ----------------
on('player', () => { if (vis()) { peindreDeck(); paintFlight(); for (const nx of $$('#aInfo .nx, #aCarnet .ac-nx', A.view)) nx.textContent = nxTxt(); } });
on('progress', () => { if (vis()) paintFlight(); });
on('rates', () => { if (vis()) { const it = stationJoue() ? current() : A.pool[0]; if (it) { const g = getRate(it)?.r === 'like'; $('#aKeep')?.setAttribute('aria-pressed', g); $('#aDeck .pc.top .kept-stamp')?.classList.toggle('on', g); } setTimeout(paintCarnet, 0); } });
setInterval(() => { if (vis() && !document.hidden) paintInfo(); }, 30000);
// en quittant Ailleurs (retour, raccourci, autre monde), ses fenêtres se ferment
// fiche artiste › « Embarquer pour son pays »
on('aller', e => { if (e?.monde !== 'ailleurs' || !GEO[e.iso] || !vis()) return; setTimeout(() => { for (const el of [fiche, term, pass]) if (el && !el.hidden) closeLayer(el); }, 0); embarquer(e.iso); });
on('route', r => { if (r === 'ailleurs') return; for (const el of [fiche, term, pass]) if (el && !el.hidden) closeLayer(el); });
export const ailleursState = A;

