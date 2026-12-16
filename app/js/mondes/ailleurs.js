// Monde Ailleurs : voyager. Une destination = une station (maquette moodboard-v5, notes 09-identite-v4 et 11-identite-v5).
//  - en-tête : la carte d'embarquement (port d'attache de l'utilisateur ✈ code de la destination), talon « EN CONTINU » et passeport ;
//  - choisir : le tableau des départs à palettes + la carte murale en aplats (sans noms), dans une fenêtre
//    ouverte le temps de choisir (téléphone) ou à gauche en grand (ordinateur large) ;
//  - la station : un flux continu de cartes postales du pays, une par morceau (titre en grosses lettres, scène
//    parmi six ambiances) ; on la retourne (verso : artiste, raison, écoutes, année), on la garde (tampon GARDÉ =
//    J'aime) ou on la passe ; hublot au ciel de l'heure locale, heure et météo de là-bas, étiquette de bagage,
//    petit avion qui avance pendant le morceau ;
//  - le passeport (écran secondaire) : pays visités et tampons.
// Données : stock Ailleurs du pays dans la base Spotify (ailleurs/<iso>.json), mélangé ; extraits Deezer par l'id
// pré-trouvé ; repli sur le Top 50 du pays ou sa case Hier récente si le stock manque.
import { $, $$, esc, ic, motion, norm } from '../util.js?v=2026.12.16-37';
import { store } from '../store.js?v=2026.12.16-37';
import { on } from '../events.js?v=2026.12.16-37';
import { P, current, upcoming, setQueue, next, source, seekable } from '../player.js?v=2026.12.16-37';
import { getRate, setRate, isExcludedArtist, profile } from '../rates.js?v=2026.12.16-37';
import { header } from '../ui/header.js?v=2026.12.16-37';
import { toast } from '../ui/toast.js?v=2026.12.16-37';
import { openLayer, closeLayer } from '../ui/couches.js?v=2026.12.16-37';
import { lienArtiste } from '../ui/artiste.js?v=2026.12.16-37';
import * as base from '../base.js?v=2026.12.16-37';
import { GEO, DEPART, choisirDepart, km, heureLocale } from './ailleurs-geo.js?v=2026.12.16-37';
import { TERRES, LACS, proj } from './ailleurs-carte.js?v=2026.12.16-37';
import { VERSION } from '../version.js?v=2026.12.16-37';

// feuille de style du monde, chargée une fois (index.html n'est pas modifié)
for (const href of [new URL('../../css/ailleurs.css?v=' + VERSION, import.meta.url).href, 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Courier+Prime:wght@700&display=swap']) {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l);
}

const PLANE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>';
const SCENES = ['sunset', 'night', 'sea', 'city', 'desert', 'rain'];
const SRC = { top50: 'Top 50 du pays', viral50: 'Viral 50 du pays', playlist: 'playlist du pays', decouvert: 'découvert sur place', artiste: 'artiste du pays' };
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
choisirDepart(store.get('app.depart', null));
const DV = () => DEPART.g[0], DC = () => DEPART.g[3];
function tamponner(iso, champ) {
  const p = passeport(), e = p[iso] || { premier: Date.now(), visites: 0, gardes: 0 };
  e[champ] = (e[champ] || 0) + 1; e.dernier = Date.now(); p[iso] = e; store.set('app.passeport', p);
}
const geo = iso => GEO[iso] || null;
const ville = iso => geo(iso)?.[0] || A.ix?.pays?.[iso]?.nom || iso.toUpperCase();
const nomPays = iso => A.ix?.pays?.[iso]?.nom || iso.toUpperCase();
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
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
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
  // dans chaque groupe : connus (moitié la plus écoutée) et autres, mélangés à part
  const split = L => { L.sort((a, b) => (b.ecoutes || 0) - (a.ecoutes || 0)); const c = Math.ceil(L.length * .45); return { c: shuffle(L.slice(0, c)), a: shuffle(L.slice(c)), n: 0 }; };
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
const ORIG = { pays: 'artiste du pays', audience: 'très écouté dans le pays', etranger: 'succès venu d’ailleurs' };
const decorer = it => ({ ...it, world: 'ailleurs', iso: A.iso, why: `Ailleurs · ${ville(A.iso)}, ${nomPays(A.iso)}${ORIG[it.origine] ? ' · ' + ORIG[it.origine] : it.src && SRC[it.src] ? ' · ' + SRC[it.src] : ''}${it.ecoutes ? ' · ' + base.ecoutesTxt(it.ecoutes) + ' d’écoutes' : ''}` });

/** Charge le stock d'un pays (avec repli) et prépare la station. */
async function charger(iso) {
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
  if (sv?.iso === iso && sv.file?.length) {
    const file = sv.file.filter(x => x && x.key && getRate(x)?.r !== 'dislike').map(x => ({ ...x, preview: '', world: 'ailleurs', iso }));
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
  setQueue(items, { ctx: { label: `Ailleurs · ${ville(A.iso)}`, world: 'ailleurs', iso: A.iso }, autoplay: true });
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
  if (iso !== A.iso) store.set('app.ailleurs', { iso }); A.iso = iso; A.num = 1; A.topKey = null; A.wx = null;
  tamponner(iso, 'visites');
  const ok = await charger(iso);
  if (A.iso !== iso) return;
  if (!ok) { toast(`Pas encore de station pour ${nomPays(iso)} : choisis une autre destination.`, { err: true }); paint(); return; }
  lancer(); meteo(iso);
  const t = $('#aTicket'); if (t && !motion.reduced) { t.classList.remove('print'); void t.offsetWidth; t.classList.add('print'); }
  toast(`Station ${ville(iso)} : les cartes arrivent en continu.`);
  paint();
}

// ---------------- météo (Open-Meteo : gratuit, sans clé, CORS ouvert) ----------------
const WMO = c => c === 0 ? 'ciel clair' : c <= 2 ? 'quelques nuages' : c === 3 ? 'couvert' : c <= 48 ? 'brouillard' : c <= 57 ? 'bruine' : c <= 67 ? 'pluie' : c <= 77 ? 'neige' : c <= 82 ? 'averses' : c <= 86 ? 'averses de neige' : 'orage';
async function meteo(iso) {
  const g = geo(iso); if (!g) return;
  const k = 'sillons.app.meteo.' + iso;
  try { const c = JSON.parse(sessionStorage.getItem(k) || 'null'); if (c && Date.now() - c.at < 30 * 6e4) { A.wx = c; paintInfo(); return; } } catch { }
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g[1]}&longitude=${g[2]}&current=temperature_2m,weather_code&timezone=auto`);
    if (!r.ok) return; const j = await r.json(), cur = j.current; if (!cur || A.iso !== iso) return;
    A.wx = { t: Math.round(cur.temperature_2m), txt: WMO(cur.weather_code), at: Date.now() };
    sessionStorage.setItem(k, JSON.stringify(A.wx)); paintInfo();
  } catch { /* météo facultative : on l'omet */ }
}

// ---------------- rendu ----------------
export function renderAilleurs(view) {
  A.view = view; A.topKey = null; A.prevKey = null; view.removeAttribute('style'); delete view.dataset.c; delete view.dataset.e; view.className = 'view ail w-ail';
  view.innerHTML = `${header({ titre: 'Ailleurs', monde: 'ailleurs' })}
  <div class="a-stamps" aria-hidden="true"><i class="s1">${esc(DV().toUpperCase())}<br>${today()}<br>✦</i><i class="s3">PAR<br>AVION</i></div>
  <div class="a-grid">
    <section class="a-term-in" id="aTermIn" aria-label="Tableau des départs"></section>
    <div class="a-body">
      <h1 class="sr">Ailleurs : une destination, une station</h1>
      <div class="ticket" id="aTicket"></div>
      <div class="vrow" id="aInfo"></div>
      <div class="deck" id="aDeck" aria-live="polite"></div>
      <div class="acts"><button type="button" id="aPass">${ic('next')}Passer</button><button type="button" id="aFlip"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>Retourner</button><button type="button" class="kp2" id="aKeep" aria-pressed="false">${ic('heartFull')}Garder</button></div>
      <div class="flight"><b aria-hidden="true">${DC()}</b><div class="route" id="aRoute"><i id="aPlane" aria-hidden="true">${PLANE}</i></div><b id="aFlD" aria-hidden="true"></b><span id="aLeft" aria-hidden="true"></span></div>
    </div>
  </div>`;
  bind(view);
  const rt = $('#aRoute', view); rt.setAttribute('role', 'slider'); rt.setAttribute('tabindex', '0'); rt.setAttribute('aria-label', 'Avancement du titre : glisser l’avion'); seekable(rt);
  (async () => {
    A.ix = await base.ailleursIndex();
    if (!vis()) return;
    if (!A.ix) { A.horsLigne = true; paintDeck(); return; }
    A.horsLigne = false;
    if (A.iso && !destinations().includes(A.iso)) A.iso = null;
    paintBoard();
    if (A.iso) { if (!A.pool.length || A.pool[0]?.iso !== A.iso) await charger(A.iso); meteo(A.iso); paint(); }
    else { paint(); if (!wide()) openBoard(); }
  })();
  paint();
}
const vis = () => !!A.view?.isConnected && !A.view.hidden && A.view.classList.contains('ail');
const wide = () => matchMedia('(min-width:1360px)').matches;

function paint() { if (!vis()) return; paintTicket(); paintInfo(); paintDeck(); paintFlight(); }
function paintTicket() {
  const el = $('#aTicket'); if (!el) return;
  const g = A.iso && geo(A.iso), n = Object.keys(passeport()).length;
  const d = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).toUpperCase();
  el.innerHTML = `<div class="m">
      ${g ? `<i class="tstamp" aria-hidden="true">${esc(ville(A.iso).toUpperCase())}<br>ARRIVÉE<br>${today()}</i>` : ''}
      <div class="k"><span>CARTE D’EMBARQUEMENT</span><span>${d}</span></div>
      <div class="codes" aria-label="${g ? `${esc(DV())} vers ${esc(ville(A.iso))}` : 'Destination à choisir'}"><b>${DC()}</b>${PLANE}<b>${g ? g[3] : '???'}</b></div>
      <div class="det">${g ? `${esc(DV())} → ${esc(ville(A.iso))}, ${esc(nomPays(A.iso))} · ${km(g[1], g[2]).toLocaleString('fr-FR')} km` : 'Choisis ta destination au tableau des départs'}</div>
      <button type="button" class="chg" id="aOpen">${PLANE}${g ? 'Changer de destination' : 'Choisir une destination'}</button>
    </div>
    <div class="stub"><span class="live"><i></i>EN CONTINU</span><small>CARTE N°</small><b>${g ? A.num : '–'}</b><button type="button" id="aPassBtn" aria-label="Ouvrir le passeport (${n} pays)">PASSE-<br>PORT · ${n}</button></div>`;
}
function paintInfo() {
  const el = $('#aInfo'); if (!el) return;
  const g = A.iso && geo(A.iso);
  if (!g) { el.innerHTML = ''; return; }
  const { h, m } = heureLocale(g[4], g[2]);
  const sky = h < 6 || h >= 21 ? ['linear-gradient(#0B1640,#23306B 70%,#3E3A7A)', '#FFF6DA', '24%'] : h < 9 ? ['linear-gradient(#5B7BC0,#F7A8A0 60%,#FFD9A0)', '#FFE7B0', '70%'] : h >= 17 ? ['linear-gradient(#FF8A5B,#FFC56E 60%,#FFE2A8)', '#FFF3D1', '58%'] : ['linear-gradient(#3E9BE0,#9ED6F2 70%,#E6F6FB)', '#FFF6C9', '26%'];
  const moment = h < 6 ? 'la nuit' : h < 9 ? 'le petit matin' : h < 12 ? 'le matin' : h < 17 ? 'l’après-midi' : h < 21 ? 'le soir' : 'la nuit';
  const hh = String(h).padStart(2, '0'), mm = String(m).padStart(2, '0');
  el.innerHTML = `<div class="hub" aria-hidden="true"><div class="sky" style="--sky:${sky[0]};--sunC:${sky[1]};--sunY:${sky[2]}"><i class="cl c1"></i><i class="cl c2"></i><i class="wing"></i><i class="glare"></i></div></div>
    <div class="vinfo"><b>Station ${esc(ville(A.iso))}</b>
      <div class="lt"><span class="clk" role="img" aria-label="Heure à ${esc(ville(A.iso))} : ${h} h ${mm}">${hh}<i>:</i>${mm}</span><span>là-bas · ${A.wx ? `${A.wx.t} °C, ${esc(A.wx.txt)}` : esc(moment)}</span></div>
      <span class="nx">${stationJoue() ? 'PROCHAINE CARTE : SURPRISE' : A.loading ? 'LES CARTES ARRIVENT…' : 'STATION PRÊTE · TOUCHE ▶'}</span></div>
    <div class="tag" aria-hidden="true"><b>${g[3]}</b><small>FRAGILE<br>MUSIQUE</small><em></em></div>`;
}
// la carte postale d'un morceau
function carte(it, n) {
  const g = geo(A.iso), sc = SCENES[hash(it.key) % SCENES.length], T = it.title, L = T.length;
  const fs = L <= 7 ? 52 : L <= 12 ? 42 : L <= 18 ? 34 : L <= 28 ? 27 : 22;
  const an = it.year || '', col = STAMP_C[hash(A.iso) % STAMP_C.length], gard = getRate(it)?.r === 'like';
  const lieu = esc(ville(A.iso)) + (an ? ', ' + an : '');
  const src = ORIG[it.origine] || (it.src && SRC[it.src] ? SRC[it.src] : 'station du pays');
  // la vraie pochette du titre, habillée en carte postale (motif de scène seulement si la pochette manque)
  const cov = coverUrl(it.cover);
  if (cov) return `<div class="face f photo"><div class="scene"><img src="${esc(cov)}" alt="Pochette de « ${esc(T)} »" loading="lazy" decoding="async"></div>
      <div class="stp"><i style="--c:${col}">${esc(A.iso.toUpperCase())}</i></div><div class="wv"></div><div class="pm">${g[3]}<br>${an || today()}</div>
      <div class="cap"><span class="gr">Bons baisers ${/^[AEIOUÉÈÂ]/i.test(ville(A.iso)) ? 'd’' : 'de '}${esc(ville(A.iso))}${an ? ', ' + an : ''}</span><div class="ttl2" style="font-size:${Math.round(fs * .62)}px">${esc(T)}</div></div>
      <div class="strip"><div style="min-width:0"><b>${esc(it.artists.join(', '))}</b><span>${it.ecoutes ? base.ecoutesTxt(it.ecoutes) + ' d’écoutes · ' : ''}carte n° ${n}</span></div><em>${esc(ville(A.iso).toUpperCase())}<br>${an}</em></div>
      <div class="kept-stamp${gard ? ' on' : ''}">GARDÉ</div><div class="pcprog"></div></div>${verso(it, T, an, col, src)}`;
  return `<div class="face f"><div class="scene sc-${sc}"></div><span class="place">${lieu}</span><div class="ttl" style="font-size:${fs}px">${esc(T)}</div>
      <div class="stp"><i style="--c:${col}">${esc(A.iso.toUpperCase())}</i></div><div class="wv"></div><div class="pm">${g[3]}<br>${an || today()}</div>
      <div class="strip"><div style="min-width:0"><b>${esc(it.artists.join(', '))}</b><span>${it.ecoutes ? base.ecoutesTxt(it.ecoutes) + ' d’écoutes · ' : ''}carte n° ${n}</span></div><em>${esc(ville(A.iso).toUpperCase())}<br>${an}</em></div>
      <div class="kept-stamp${gard ? ' on' : ''}">GARDÉ</div><div class="pcprog"></div></div>${verso(it, T, an, col, src)}`;
}
function verso(it, T, an, col, src) {
  return `<div class="face r"><div><div class="note">${esc(it.artists[0])}, ${esc(src)}.</div>
      <div class="info"><b>« ${esc(T)} »</b><br>${it.artists.map((a, j) => lienArtiste(a, j === 0 ? { sp: it.spArtist || '', dz: it.dz || '' } : {})).join(', ')}${an ? ' · ' + an : ''}<br>${it.ecoutes ? base.ecoutesTxt(it.ecoutes) + ' d’écoutes sur Spotify' : 'écoutes inconnues'}<br><small>${esc(it.why || '')}</small></div></div>
      <div class="adr"><div class="stp"><i style="--c:${col}">${esc(A.iso.toUpperCase())}</i></div><div class="pmk">${esc(ville(A.iso).toUpperCase())}<br>${today()}<br>${new Date().getFullYear()}</div><div>À toi,</div><div>${esc(DV())}</div><div>${esc(nomPays(DEPART.iso))}</div></div></div>`;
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
  d.setAttribute('role', 'group'); d.setAttribute('aria-label', `Carte postale : ${it.title}, ${it.artists[0]}`);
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
  if (A.horsLigne) return vide(`<div class="a-empty"><p>Les destinations ne sont pas joignables pour l’instant (réseau ?).</p><button type="button" class="pill dark" data-retry>Réessayer</button></div>`);
  if (!A.iso) return vide(`<div class="a-empty"><p>Choisis une destination : la station joue ensuite sans fin, une carte postale par morceau.</p><button type="button" class="pill dark" data-open>${PLANE}Tableau des départs</button></div>`);
  if (A.loading && !A.pool.length) return vide(`<div class="a-empty"><p>Les cartes postales arrivent…</p></div>`);
  const joue = stationJoue(), it = joue ? current() : A.pool[0];
  if (!it) { vide(`<div class="a-empty"><p>Pas encore de station pour ${esc(nomPays(A.iso))}.</p><button type="button" class="pill dark" data-open>${PLANE}Changer de destination</button></div>`); return; }
  const key = it.key + (joue ? '' : ':apercu');
  const go = () => { $('#aGo', deck)?.remove(); if (!joue) deck.insertAdjacentHTML('beforeend', `<button type="button" class="a-go" id="aGo">${ic('play')}<span>${A.reprise ? 'Reprendre' : 'Écouter'} la station ${esc(ville(A.iso))}</span></button>`); };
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
    deck.innerHTML = `<div class="boite" aria-hidden="true"><i class="fente"></i><i class="clap"></i><b>PAR AVION</b></div><div class="bac"></div><i class="tampon" aria-hidden="true"></i>`;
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
    avant.classList.add('top'); avant.removeAttribute('aria-hidden'); avant.inert = false; avant.setAttribute('role', 'group'); avant.setAttribute('aria-label', `Carte postale : ${it.title}, ${it.artists[0]}`);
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
  $('#aPlane').style.left = p + '%'; $('#aRoute').style.setProperty('--p', p + '%');
  const left = joue && P.dur ? Math.max(0, Math.ceil(P.dur - P.t)) : null;
  $('#aLeft').textContent = left == null ? '' : Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  const bar = $('#aDeck .pc.top .pcprog'); if (bar) bar.style.width = p + '%';
}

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
  const it = stationJoue() ? current() : A.pool[0];
  if (a === 'pass') { settle(); next(); return; }   // la carte suivante tombe dès que le titre change (paintDeck)
  if (a === 'keep') {
    if (profile.paused) { toast('Profil en pause (pour quelqu’un d’autre) : rien n’est gardé.'); return; }
    const deja = getRate(it)?.r === 'like';
    if (deja) { setRate(it, null); garder(it, false); toast('Carte rendue : retirée de tes J’aime.'); const ks = $('.kept-stamp', top); if (ks) { ks.classList.remove('on'); if (!motion.reduced) ks.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' }); } }
    else {
      setRate(it, 'like'); garder(it, true); tamponner(A.iso, 'gardes'); toast('Gardée · J’aime, tamponnée dans ton passeport.'); paintTicket();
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
    else if (b.id === 'aPassBtn') openPasseport(b);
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
function termHTML(inline) {
  return `<div class="a-term ${inline ? 'inline' : ''}">
    <div class="hd"><div><h2 id="aTermH">Départs</h2><p>${esc(DV().toUpperCase())} · TERMINAL SILLONS · <span class="aClock"></span></p></div>${inline ? '' : '<button type="button" class="x" data-close aria-label="Fermer le tableau">✕</button>'}</div>
    <div class="wall" aria-hidden="true"><svg class="aMap" viewBox="0 -20 921.6 360" preserveAspectRatio="xMidYMid meet"><path class="land" d="${TERRES}"/><path class="hole" d="${LACS}"/>
      <g class="dots"></g><path class="rt" d=""/><rect class="home" x="0" y="0" width="12" height="12" rx="2"/><circle class="dsth" r="9"/><circle class="dst" r="7"/></svg>
      <span class="lg">■ ${esc(DV().toUpperCase())}  ● DESTINATION</span></div>
    <label class="srch"><span class="sr">Chercher une destination</span><input type="search" class="aQ" placeholder="Chercher une destination…" autocomplete="off"></label>
    <div class="board" role="group" aria-label="Destinations"><div class="bh"><span>DESTINATION · VOL · PORTE</span><b>À L’HEURE</b></div><div class="rows"></div></div>
    <div class="st"><span class="aGate"></span><b>EMBARQUEMENT</b></div>
    <button type="button" class="boardbtn" data-board>${PLANE}<span class="aBoardTx">Choisis une destination</span></button>
  </div>`;
}
function rowsHTML() {
  const q = norm(filtre), L = ordreDest().filter(i => !q || norm(ville(i)).includes(q) || norm(nomPays(i)).includes(q));
  return L.length ? L.map(i => `<button type="button" class="brow" data-iso="${i}" aria-pressed="${i === A.pick}" aria-label="${esc(ville(i))}, ${esc(nomPays(i))}, vol ${GEO[i][3]}, porte ${porte(i)}${passeport()[i] ? ', déjà visité' : ''}">${cells(pad(ville(i), 11), 'dst')}${cells(pad(GEO[i][3], 3), 'era')}${cells(pad(porte(i), 2), 'gt')}</button>`).join('')
    : '<p class="none">Aucune destination à ce nom.</p>';
}
function paintBoard() {
  const host = wide() ? $('#aTermIn') : term; if (!host || !A.ix) return;
  if (!host.querySelector('.a-term')) {
    host.innerHTML = termHTML(wide());
    const dots = host.querySelector('.dots');
    dots.innerHTML = destinations().map(i => { const [x, y] = proj(GEO[i][2], GEO[i][1]); return `<circle class="pt" data-iso="${i}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4"><title>${esc(nomPays(i))}</title></circle>`; }).join('');
    const [hx, hy] = proj(DEPART.g[2], DEPART.g[1]); const h = host.querySelector('.home'); h.setAttribute('x', hx - 6); h.setAttribute('y', hy - 6);
    host.addEventListener('click', e => {
      const r = e.target.closest('[data-iso]'); if (r) { choisir(r.dataset.iso, host); if (e.detail > 1 && r.classList.contains('brow')) monter(); return; }
      if (e.target.closest('[data-board]')) monter();
      else if (e.target.closest('[data-close]')) closeLayer(term);
    });
    host.querySelector('.aQ').addEventListener('input', e => { filtre = e.target.value; host.querySelector('.rows').innerHTML = rowsHTML(); });
    host.querySelector('.aQ').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { const b = host.querySelector('.brow'); if (b) choisir(b.dataset.iso, host); } });
  }
  host.querySelector('.rows').innerHTML = rowsHTML();
  const c = new Date(); host.querySelector('.aClock').textContent = String(c.getHours()).padStart(2, '0') + ':' + String(c.getMinutes()).padStart(2, '0');
  choisir(A.pick || A.iso, host, true);
}
function choisir(iso, host, calme) {
  if (!iso || !GEO[iso]) { host.querySelector('.aBoardTx').textContent = 'Choisis une destination'; host.querySelector('[data-board]').disabled = true; return; }
  A.pick = iso;
  $$('.brow', host).forEach(b => b.setAttribute('aria-pressed', b.dataset.iso === iso));
  const [x, y] = proj(GEO[iso][2], GEO[iso][1]), [hx, hy] = proj(DEPART.g[2], DEPART.g[1]);
  const mx = (hx + x) / 2, my = Math.max(-10, Math.min(hy, y) - Math.abs(x - hx) * .22 - 20);
  host.querySelector('.rt').setAttribute('d', `M${hx} ${hy} Q${mx} ${my} ${x} ${y}`);
  host.querySelectorAll('.dst,.dsth').forEach(c => { c.setAttribute('cx', x); c.setAttribute('cy', y); });
  host.querySelectorAll('.pt').forEach(c => c.classList.toggle('on', c.dataset.iso === iso));
  // la carte se cadre sur le trajet (téléphone) ; monde entier sur ordinateur
  if (!wide()) { const x0 = Math.min(hx, x) - 70, x1 = Math.max(hx, x) + 70, y0 = Math.min(hy, y, my) - 40, y1 = Math.max(hy, y) + 40, w = Math.max(360, x1 - x0), hgt = Math.max(150, y1 - y0, w * .45); host.querySelector('.aMap').setAttribute('viewBox', `${((x0 + x1) / 2 - w / 2).toFixed(0)} ${((y0 + y1) / 2 - hgt / 2).toFixed(0)} ${w.toFixed(0)} ${hgt.toFixed(0)}`); }
  host.querySelector('.aGate').textContent = `PORTE ${porte(iso)} · ${ville(iso).toUpperCase()} · ${km(GEO[iso][1], GEO[iso][2]).toLocaleString('fr-FR')} KM`;
  const bt = host.querySelector('[data-board]'); bt.disabled = false;
  host.querySelector('.aBoardTx').textContent = iso === A.iso && stationJoue() ? `Rester à ${ville(iso)}` : `Embarquer pour ${ville(iso)}`;
  if (!calme) flap(host.querySelector(`.brow[data-iso="${iso}"]`), 400);
}
function flap(scope, dur = 650) {
  if (!scope || motion.reduced) return;
  $$('.c', scope).forEach(el => { const v = el.dataset.v; if (v === ' ') return; let n = 0; const max = 3 + Math.floor(Math.random() * 5); const t = setInterval(() => { el.classList.remove('flip'); void el.offsetWidth; el.classList.add('flip'); el.textContent = ++n >= max ? v : CH[Math.floor(Math.random() * CH.length)]; if (n >= max) clearInterval(t); }, dur / 8); });
}
function monter() {
  const iso = A.pick; if (!iso) return;
  if (term && !term.hidden) closeLayer(term);
  if (iso === A.iso && stationJoue()) return;
  embarquer(iso);
}
function openBoard(from) {
  if (wide()) { const q = $('#aTermIn .aQ'); q?.focus(); return; }
  if (!term) { term = document.createElement('section'); term.className = 'a-sheet ail-sheet'; term.hidden = true; term.setAttribute('role', 'dialog'); term.setAttribute('aria-modal', 'true'); term.setAttribute('aria-labelledby', 'aTermH'); document.body.appendChild(term); }
  const blanc = destinations().filter(i => !passeport()[i]);
  A.pick = A.iso || blanc[hash(new Date().toDateString()) % (blanc.length || 1)] || destinations()[0] || null; filtre = '';
  openLayer(term, from); paintBoard();
  const q = term.querySelector('.aQ'); if (q) q.value = '';
  setTimeout(() => $$('.brow', term).slice(0, 12).forEach(r => flap(r, 650)), 250);
  setTimeout(() => term.querySelector('.brow[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' }), 60);
}
matchMedia('(min-width:1360px)').addEventListener('change', () => { if (vis()) { $('#aTermIn').innerHTML = ''; if (term) { closeLayer(term); term.innerHTML = ''; } paintBoard(); } });

// ---------------- passeport ----------------
let pass = null;
function openPasseport(from) {
  if (!pass) {
    pass = document.createElement('section'); pass.className = 'a-sheet pass-sh'; pass.hidden = true; pass.setAttribute('role', 'dialog'); pass.setAttribute('aria-modal', 'true'); pass.setAttribute('aria-labelledby', 'aPassH');
    document.body.appendChild(pass);
    pass.addEventListener('change', e => { const sel = e.target.closest('[data-depart]'); if (!sel) return; store.set('app.depart', sel.value); choisirDepart(sel.value); const st = A.view && $('.a-stamps .s1', A.view); if (st) st.innerHTML = `${esc(DV().toUpperCase())}<br>${today()}<br>✦`; if ($('#aTermIn')) $('#aTermIn').innerHTML = ''; if (term) term.innerHTML = ''; paint(); paintBoard(); openPasseport(); pass.querySelector('[data-depart]')?.focus(); });
    pass.addEventListener('click', e => { if (e.target.closest('[data-close]')) closeLayer(pass); const b = e.target.closest('[data-go]'); if (b) { closeLayer(pass); A.pick = b.dataset.go; embarquer(b.dataset.go); } });
  }
  const P0 = passeport(), L = Object.entries(P0).filter(([i]) => GEO[i]).sort((a, b) => (a[1].premier || 0) - (b[1].premier || 0));
  const g = L.reduce((s, [, e]) => s + (e.gardes || 0), 0), v = L.reduce((s, [, e]) => s + (e.visites || 0), 0);
  const kmTot = L.reduce((s, [i, e]) => s + km(GEO[i][1], GEO[i][2]) * (e.visites || 1), 0);
  const vides = Math.max(6, Math.ceil((L.length + 2) / 3) * 3) - L.length;
  const blanc = destinations().filter(i => !P0[i]); const sug = blanc[hash(new Date().toDateString()) % (blanc.length || 1)];
  const dt = t => { if (!t) return '—'; const d = new Date(t); return `${d.getDate()}·${MOIS[d.getMonth()]}·${String(d.getFullYear()).slice(2)}`; };
  const depuis = t => { const j = Math.floor((Date.now() - t) / 864e5); return j <= 0 ? 'aujourd’hui' : j === 1 ? 'hier' : `il y a ${j} jours`; };
  const recents = Object.entries(P0).filter(([i]) => GEO[i]).sort((a, b) => (b[1].dernier || 0) - (a[1].dernier || 0)).slice(0, 3);
  const FORMES = ['rond', 'rect', 'ovale', 'hexa'];
  const pl = (n, m) => n + ' ' + m + (n > 1 ? 's' : '');
  pass.innerHTML = `<button type="button" class="x" data-close aria-label="Fermer le passeport">✕</button>
    <div class="pp-cov"><h2 id="aPassH">PASSEPORT MUSICAL</h2><p>SILLONS · TITULAIRE : TOI · PORT D’ATTACHE : ${esc(DV().toUpperCase())}</p><label class="pp-dep">Port d’attache <select data-depart>${Object.keys(GEO).sort((a, b) => GEO[a][0].localeCompare(GEO[b][0], 'fr')).map(i => `<option value="${i}" ${i === DEPART.iso ? 'selected' : ''}>${esc(GEO[i][0])}</option>`).join('')}</select></label></div>
    <dl class="pp-st"><div><dt>Pays</dt><dd>${L.length}</dd></div><div><dt>Escales</dt><dd>${v}</dd></div><div><dt>Cartes gardées</dt><dd>${g}</dd></div><div><dt>Km de vol</dt><dd>${kmTot >= 1e4 ? Math.round(kmTot / 1e3) + ' k' : kmTot.toLocaleString('fr-FR')}</dd></div></dl>
    ${recents.length ? `<h3 class="pp-h">Derniers voyages</h3><ul class="pp-rec">${recents.map(([i, e]) => `<li><b>${esc(ville(i))}</b><span>${esc(nomPays(i))} · ${depuis(e.dernier || e.premier)} · ${pl(e.gardes || 0, 'carte')} gardée${(e.gardes || 0) > 1 ? 's' : ''}</span><button type="button" data-go="${i}" aria-label="Retourner à ${esc(ville(i))}">${PLANE}Y retourner</button></li>`).join('')}</ul>` : ''}
    <h3 class="pp-h">Visas et tampons</h3>
    <div class="page" role="list">${L.map(([i, e], k) => { const h = hash(i), f = FORMES[h % FORMES.length], rot = (h % 25) - 12;
      return `<button type="button" role="listitem" class="tp ${f}" data-go="${i}" style="--c:${STAMP_C[h % STAMP_C.length]};--r:${rot}deg" aria-label="${esc(nomPays(i))} : première visite le ${new Date(e.premier || Date.now()).toLocaleDateString('fr-FR')}, ${pl(e.visites || 1, 'visite')}, ${pl(e.gardes || 0, 'carte')} gardée${(e.gardes || 0) > 1 ? 's' : ''}. Y retourner">
        <small>${esc(ville(i).toUpperCase())}</small><b>${esc(GEO[i][3])}</b><em>${dt(e.premier)}</em><span>${e.gardes ? '♥ ' + e.gardes : 'ENTRÉE'}${(e.visites || 1) > 1 ? ' · ×' + e.visites : ''}</span></button>`; }).join('')}${'<i class="empty" aria-hidden="true">VISA</i>'.repeat(vides)}</div>
    <div class="visa">${L.length ? '' : '<b>Pas encore de tampon.</b> Embarque pour une destination : elle se tamponne ici, avec la date et les cartes gardées.<br>'}${sug ? `<b>Page blanche</b> : ${esc(nomPays(sug))}. <button type="button" class="lnk2" data-go="${sug}">Embarquer pour ${esc(ville(sug))} ›</button>` : ''}</div>`;
  openLayer(pass, from);
}

// ---------------- mémoire de la station (sillons.app.ailleurs) ----------------
const slim = it => ({ key: it.key, title: it.title, artists: it.artists, cover: it.cover || '', dz: it.dz, spUri: it.spUri, spArtist: it.spArtist, year: it.year, ecoutes: it.ecoutes, origine: it.origine, src: it.src, why: it.why });
let saveT = 0;
function sauver() {
  if (P.ctx.world !== 'ailleurs' || !A.iso || P.i < 0) return;
  clearTimeout(saveT); saveT = setTimeout(() => {
    const sv = store.get('app.ailleurs', null) || {};
    store.set('app.ailleurs', { iso: A.iso, num: A.num, file: P.queue.slice(P.i, P.i + 30).filter(x => x.iso === A.iso).map(slim), gardees: (sv.iso === A.iso ? sv.gardees || [] : []), at: Date.now() });
  }, 400);
}
function garder(it, on) {
  const sv = store.get('app.ailleurs', null) || { iso: A.iso }; if (sv.iso !== A.iso) return;
  const g = (sv.gardees || []).filter(x => x.key !== it.key); if (on) g.push({ key: it.key, title: it.title, artists: it.artists, cover: it.cover || '', at: Date.now() });
  sv.gardees = g.slice(-60); store.set('app.ailleurs', sv);
}
on('player', sauver);

// ---------------- suivi du lecteur ----------------
on('player', () => { if (vis()) { peindreDeck(); paintFlight(); const nx = $('#aInfo .nx'); if (nx) nx.textContent = stationJoue() ? 'PROCHAINE CARTE : SURPRISE' : 'STATION PRÊTE · TOUCHE ▶'; } });
on('progress', () => { if (vis()) paintFlight(); });
on('rates', () => { if (vis()) { const it = stationJoue() ? current() : A.pool[0]; if (it) { const g = getRate(it)?.r === 'like'; $('#aKeep')?.setAttribute('aria-pressed', g); $('#aDeck .pc.top .kept-stamp')?.classList.toggle('on', g); } } });
setInterval(() => { if (vis() && !document.hidden) paintInfo(); }, 30000);
// en quittant Ailleurs (retour, raccourci, autre monde), ses fenêtres se ferment
on('route', r => { if (r === 'ailleurs') return; for (const el of [term, pass]) if (el && !el.hidden) closeLayer(el); });
export const ailleursState = A;

