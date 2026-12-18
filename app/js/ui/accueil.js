// Accueil « Le carrefour des sillons » : un seul disque, quatre mondes autour.
// 1. Le disque au centre = Surprends-moi : le toucher lance / met en pause (ou y revient si autre chose joue) ;
//    la barre dessous montre ce qui joue, avec suivant / j'aime / j'aime pas.
// 2. Les quatre tuiles-mondes : chacune montre son quart du MÊME disque (un centre commun, des rayons communs,
//    sept plages communes), gravé à sa façon, et une étiquette vivante. Toucher une tuile ouvre le monde.
// 3. « Tes sillons » : Reprendre en tête, puis les sources les plus lancées (lancements.js), en pistes numérotées.
import { $, $$, esc, ic, safeImg, ajuster } from '../util.js?v=2026.12.18-61';
import { pochetteDe } from '../pochettes.js?v=2026.12.18-61';
import { on } from '../events.js?v=2026.12.18-61';
import { P, current, toggle, next, setQueue } from '../player.js?v=2026.12.18-61';
import { getRate, R } from '../rates.js?v=2026.12.18-61';
import { store } from '../store.js?v=2026.12.18-61';
import { MONDES } from '../mondes/index.js?v=2026.12.18-61';
import { meLink } from './header.js?v=2026.12.18-61';
import { love, nope } from './gestes.js?v=2026.12.18-61';
import { poser, openFull } from './lecteur.js?v=2026.12.18-61';
import { entrerMonde } from './transition.js?v=2026.12.18-61';
import { openGuide } from './guide.js?v=2026.12.18-61';
import { lancements, score, nomDe, relancer, lancerListe, enCours, cleDe } from '../lancements.js?v=2026.12.18-61';
import { cached } from '../surprise.js?v=2026.12.18-61';
import { NAME } from '../archives.js?v=2026.12.18-61';
import { t as _t, fr, tl, LOC, tn } from '../i18n.js?v=2026.12.18-61';
// Demain est chargé à la demande : son résumé (station en cours) arrive dès que le module est là
let demainResume = () => { throw 0; };
import('../mondes/demain.js?v=2026.12.18-61').then(m => { demainResume = m.demainResume; if (document.getElementById('et-demain')) paintMondes(); }).catch(() => { });

export const home = { state: 'loading', rel: null, out: false };

// ---------------- les sillons gravés ----------------
// Unités du dessin : le disque central a un rayon de 100. Chaque tuile porte le même SVG (viewBox centré sur 0,0),
// placé en CSS pour que son centre tombe exactement sur le centre du disque : les cercles se raccordent d'une tuile
// à l'autre quelle que soit la taille de l'écran. Les plages (TR) et le bord (RIM) sont communs aux quatre mondes.
const TR = [[112, 128], [132, 150], [154, 169], [173, 190], [194, 208], [212, 230], [234, 250]];
const RIM = 254, VB = 260;
const h = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
const f1 = n => n.toFixed(1);
const C = (r, st, w, x = '') => `<circle r="${f1(r)}" stroke="${st}" stroke-width="${f1(w)}"${x}/>`;
/** Fines rainures serrées d'une plage, pas et épaisseur variables (déterministes). */
function rainures(a, b, i, st, pas, w) {
  let o = '', r = a + .9, j = 0;
  while (r < b - .5) { o += C(r, st, w * (.65 + .7 * h(i * 97 + j))); r += pas * (.8 + .45 * h(i * 31 + j++)); }
  return o;
}
const ERA = ['#3D5AFE', '#55C3F0', '#C9CDD2', '#FF8FB8', '#E8A33D', '#F26B1D', '#C8202F'];   // du centre (2010) au bord (1950)
function gravure(k) {
  let d = '', o = '';
  const gaps = TR.slice(1).map(([a], i) => (TR[i][1] + a) / 2);
  if (k === 'hier') {
    o += C(181, '#120b07', 146);
    TR.forEach(([a, b], i) => { o += C((a + b) / 2, ERA[i], b - a, ' opacity=".82"') + rainures(a, b, i, 'rgba(18,9,4,.55)', 1.7, .7); });
    gaps.forEach(g => { o += C(g, 'rgba(255,228,190,.22)', .6); });
    o += C(RIM, 'rgba(255,226,170,.4)', .9) + C(110, 'rgba(255,226,170,.25)', .6);
  } else if (k === 'ailleurs') {
    o += C(181, '#F3E9D4', 146);
    TR.forEach(([a, b], i) => { o += rainures(a, b, i + 10, '#1F4FA0', 2.3, .5).replace(/\/>/g, ' opacity=".3"/>'); });
    gaps.concat([RIM]).forEach(g => { o += C(g, '#C8312B', 2.6, ' stroke-dasharray="7 7"') + C(g, '#1F4FA0', 2.6, ' stroke-dasharray="7 7" stroke-dashoffset="7"'); });
    o += C(110, '#14315C', .7, ' opacity=".5"');
  } else if (k === 'aujourdhui') {
    d = [.55, .85, 1.15].map((r, i) => `<pattern id="ht${i}" width="3.6" height="3.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="1.8" cy="1.8" r="${r}" fill="#1B1714"/></pattern>`).join('');
    TR.forEach(([a, b], i) => {
      o += i % 2 ? rainures(a, b, i + 20, '#1B1714', 2.5, .55).replace(/\/>/g, ' opacity=".5"/>')
        : C((a + b) / 2, `url(#ht${(i / 2) % 3})`, b - a, ' opacity=".6"');
    });
    gaps.forEach((g, i) => { const c = i === 2 ? '#B3261E' : '#1B1714'; o += C(g - 1.2, c, 1.5) + C(g + 1.1, c, .45); });
    o += C(RIM, '#1B1714', 2.2) + C(RIM - 2.4, '#1B1714', .5) + C(110, '#1B1714', .8);
  } else {
    d = '<radialGradient id="dsun" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="252"><stop offset=".44" stop-color="#2DE2E6"/><stop offset=".62" stop-color="#FF2A6D"/><stop offset=".82" stop-color="#FFB347"/><stop offset="1" stop-color="#FFE66B"/></radialGradient>';
    o += C(181, 'rgba(8,3,18,.55)', 146) + C(181, 'url(#dsun)', 140, ' opacity=".16"');
    TR.forEach(([a, b], i) => { o += rainures(a, b, i + 30, '#D9A6FF', 1.9, .5).replace(/\/>/g, ' opacity=".22"/>'); });
    gaps.concat([RIM]).forEach((g, i) => { const c = i % 2 ? '#2DE2E6' : '#FF5AA8'; o += C(g, c, 4.5, ' opacity=".22"') + C(g, c, 1, ' opacity=".95"'); });
  }
  return `<svg class="grv" viewBox="${-VB} ${-VB} ${2 * VB} ${2 * VB}" aria-hidden="true" focusable="false">${d ? `<defs>${d}</defs>` : ''}<g fill="none">${o}</g></svg>`;
}

const POS = { hier: 'tl', ailleurs: 'tr', aujourdhui: 'bl', demain: 'br' };
const KICK = { hier: _t("Sur ta radio"), ailleurs: _t("Passeport"), aujourdhui: _t("À la une"), demain: _t("Sur ton autoradio") };
const DE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="1.5" fill="currentColor"/><circle cx="15" cy="15" r="1.5" fill="currentColor"/><circle cx="15" cy="9" r="1.5" fill="currentColor"/><circle cx="9" cy="15" r="1.5" fill="currentColor"/></svg>';

function greeting() { const h = new Date().getHours(); return h < 6 || h >= 18 ? _t("Bonsoir") : _t("Bonjour"); }
const dateCourte = () => new Date().toLocaleDateString(LOC, { weekday: 'short', day: 'numeric', month: 'short' });
const dateDuJour = () => new Date().toLocaleDateString(LOC, { weekday: 'long', day: 'numeric', month: 'long' });

export function renderAccueil(view) {
  const me = store.get('spMe', null), name = (me?.name || '').split(' ')[0];
  view.innerHTML = `<div class="H">
    <header class="top">
      <a class="logo" href="#/" aria-label="${_t("Sillons, accueil")}"><i aria-hidden="true"></i>Sillons</a>
      <div class="topr"><button type="button" class="srch-b" data-cherche-artiste aria-label="${_t("Chercher un artiste, un titre ou un album")}" title="${_t("Chercher")}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg></button>${meLink(false)}</div>
    </header>
    <div class="hello"><h1>${greeting()}${name ? ' ' + esc(name) : ''}.</h1><span><i class="ct">${esc(dateCourte())}</i><i class="lg">${_t("{0} · où va-t-on ?</i>", [esc(dateDuJour())])}</span><button type="button" class="help" id="hHelp" aria-label="${_t("Revoir le guide")}" title="${_t("Revoir le guide")}"><i aria-hidden="true">?</i></button></div>
    <div class="hgrid">
    <div class="carre">
      <section class="cx" id="hMondes" aria-label="${_t("Les quatre mondes, et Surprends-moi au centre")}">
        ${MONDES.map(m => `<button type="button" class="w ${POS[m.k]} w-${m.k}" id="w-${m.k}" data-k="${m.k}">
          <span class="geo" aria-hidden="true">${gravure(m.k)}<span class="reflet"></span></span><span class="veil" aria-hidden="true"></span>
          <span class="tt" aria-hidden="true"><span class="nm">${esc(m.nom)}</span>${m.k === 'aujourdhui' ? '<span class="rule"></span>' : ''}<span class="ac">${esc(m.ligne)}</span></span>
          <span class="stt" aria-hidden="true"><span class="k">${KICK[m.k]}</span><b id="et-${m.k}"></b><small id="es-${m.k}"></small></span>
          ${m.k === 'ailleurs' ? `<span class="avion" aria-hidden="true">${_t("Par avion")}</span>` : ''}
          ${m.k === 'aujourdhui' ? '<span class="sticker" id="hSticker" aria-hidden="true" hidden></span>' : ''}
        </button>`).join('')}
        <button type="button" class="cdisc" id="hHub" aria-label="${_t("Surprends-moi")}"><span class="hd" id="hDisc"></span><span class="hpp" id="hPP" aria-hidden="true">${DE}</span></button>
      </section>
      <section class="sur" id="hNow" aria-labelledby="hTitle">
        <span class="sur-d" aria-hidden="true"><i></i></span>
        <button type="button" class="sur-t" id="hOpen" aria-label="${_t("Ouvrir le lecteur")}">
          <span class="eb"><span class="eq" aria-hidden="true"><b></b><b></b><b></b></span><span id="hEb">${_t("Surprends-moi · au centre")}</span></span>
          <span class="tl1"><b id="hTitle">${_t("On prépare ta file…</b>")}</span><span class="ar" id="hArt"></span>
          <span class="why" id="hWhy"></span>
        </button>
        <div class="ctl" aria-live="off">
          <button type="button" class="retry" id="hRetry" hidden>${_t("{0}Réessayer", [ic('retry')])}</button>
          <button type="button" id="hNext" aria-label="${_t("Passer (sans noter)")}">${ic('next')}</button>
          <button type="button" class="kp" id="hLove" data-g="love" aria-label="${_t("J’aime")}" aria-pressed="false">${ic('heart')}</button>
          <button type="button" id="hNope" aria-label="${_t("J’aime pas (et passer)")}">${ic('nope')}</button>
        </div>
        <span class="sur-p" aria-hidden="true"><i id="hProg"></i></span>
        <p class="vh" aria-live="polite" id="hLive"></p>
      </section>
    </div>
    <section class="rac" id="hRac" aria-labelledby="hRacT">
      <div class="hq"><h2 id="hRacT">${_t("Tes sillons")}</h2><span class="sub" id="hRacS"></span></div>
      <div class="rg" id="hRg"></div>
      <section class="rec" id="hRec" aria-labelledby="hRecT" hidden><div class="rec-in">
        <div class="hq"><h2 id="hRecT">${_t("Derniers coups de cœur")}</h2><span class="sub">${_t("face B · tes J’aime récents")}</span></div>
        <ul class="rec-g" id="hRecG"></ul></div></section>
    </section>
    </div>
  </div>`;
  bindAccueil(view);
  ajusterTuiles(view);
}
// les noms des mondes changent de longueur selon la langue : chacun tient dans sa tuile
const ajusterTuiles = v => requestAnimationFrame(() => { for (const n of $$('.w .nm', v)) ajuster(n, n.closest('.tt'), 14); });
addEventListener('resize', () => { const v = document.getElementById('v-accueil'); if (v && !v.hidden) ajusterTuiles(v); });

// ---------------- Surprends-moi : le disque au centre + la barre ----------------
let lastLive = '';
export function paintNow() {
  const it = current(), H = $('.H'); if (!H) return;
  H.classList.toggle('paused', !P.playing);
  const t = $('#hTitle'), eb = $('#hEb'), hub = $('#hHub'), pp = $('#hPP'), sur = $('#hNow');
  const ctl = $$('#hNow .ctl button:not(.retry)');
  if (!it) {
    poser($('#hDisc'), null);
    const err = home.state === 'error';
    $('#hRetry').hidden = !err; for (const b of ctl) { b.disabled = true; b.hidden = err; }
    if (err) { eb.textContent = _t("Hors ligne"); t.textContent = _t("Pas de réseau"); $('#hArt').textContent = ''; $('#hWhy').textContent = _t("Surprends-moi attend la connexion."); }
    else { eb.textContent = _t("Surprends-moi · on prépare ta file"); t.textContent = _t("On cherche pour toi…"); $('#hArt').innerHTML = ''; $('#hWhy').innerHTML = '<span class="skel"></span>'; }
    sur.classList.toggle('loading', !err); H.classList.add('vide-now');
    hub.setAttribute('aria-label', err ? _t("Surprends-moi (hors ligne)") : _t("Surprends-moi (préparation)")); pp.innerHTML = DE;
    return;
  }
  sur.classList.remove('loading'); H.classList.remove('vide-now');
  if (P.ctx?.world !== 'accueil') { const g = $('#hProg'); if (g) g.style.transform = 'scaleX(0)'; } $('#hRetry').hidden = true;
  for (const b of ctl) { b.disabled = false; b.hidden = false; }
  const autre = P.ctx?.world !== 'accueil'; H.classList.toggle('autre', autre);
  eb.textContent = (P.playing ? _t("Ça joue") : P.loading ? _t("Chargement") : _t("Prêt")) + ' · ' + (autre ? (tl(P.ctx?.label) || _t("ta file")) : _t("Surprends-moi"));
  poser($('#hDisc'), { key: 'accueil', cover: null });   // le disque du carrefour garde toujours le logo des quatre mondes
  t.textContent = it.title; $('#hArt').textContent = it.artists.join(', '); $('#hWhy').textContent = it.why || '';   // dans le bouton « ouvrir le lecteur » : pas de lien ici (bouton dans un bouton)
  pp.innerHTML = autre ? DE : ic(P.playing ? 'pause' : 'play');
  { const l = autre ? _t("Revenir à Surprends-moi") : P.playing ? _t("Pause (Surprends-moi)") : _t("Lecture (Surprends-moi)"); hub.setAttribute('aria-label', l); hub.title = l; }
  hub.classList.toggle('invite', !autre && !P.playing && !P.loading);
  const r = getRate(it)?.r, lv = $('#hLove');
  lv.innerHTML = ic(r === 'meh' ? 'meh' : r === 'like' ? 'heartFull' : 'heart'); lv.setAttribute('aria-pressed', r === 'like' || r === 'meh');
  lv.setAttribute('aria-label', r === 'like' ? _t("J’aime (touche encore : Mitigé)") : r === 'meh' ? _t("Mitigé (touche pour nuancer)") : _t("J’aime"));
  const live = `${it.title}, ${it.artists.join(', ')}`; if (live !== lastLive) { lastLive = live; $('#hLive').textContent = live; }
}
export function paintSticker(n) {
  home.rel = n; const s = $('#hSticker'); if (!s) return;
  s.hidden = !n; if (n) s.innerHTML = n === 1 ? `${_t("1<br>sortie")}` : `${_t("{0}<br>sorties", [n > 99 ? '99+' : n])}`;
  paintMondes();
}

// ---------------- les quatre mondes : étiquettes vivantes ----------------
function etiquettes() {
  const L = lancements(), der = w => L.filter(e => e.world === w).sort((a, b) => b.at - a.at)[0];
  const h = store.get('app.hier', null), dh = der('hier');
  const hier = h && NAME[h.c] ? { t: `${NAME[h.c]}, ${h.y}`, s: dh ? _t("ta dernière radio") : _t("réglée sur") } : { t: _t("Un pays, une année"), s: _t("ses tubes à la radio") };
  const pp = Object.keys(store.get('app.passeport', {}) || {}).length, da = der('ailleurs');
  const ail = da ? { t: nomDe(da).t, s: `${_t("dernière escale{0}", [pp ? ` ${tn(pp, '· {n} tampon', '· {n} tampons')}` : ''])}` } : pp ? { t: `${tn(pp, '{n} tampon', '{n} tampons')}`, s: _t("sur ton passeport") } : { t: _t("Passeport vierge"), s: _t("pars où tu veux") };
  const une = store.get('app.auj.une', null), auj0 = new Date().toISOString().slice(0, 10);
  const auj = home.rel ? { t: `${tn(home.rel, '{n} sortie pour toi', '{n} sorties pour toi')}`, s: _t("chez tes artistes") }
    : une?.jour === auj0 && une.une?.hl ? { t: une.une.hl, s: _t("à la une") } : { t: _t("L’édition du jour"), s: _t("les Top 50 du monde") };
  let dem = { t: _t("Radio Passerelle"), s: _t("tes futurs coups de cœur") };
  try { const d = demainResume(); dem = { t: `${d.nom}`, s: `${_t("{0} FM · ta station", [d.fq.toFixed(1).replace('.', ',')])}` }; } catch { }
  return { hier, ailleurs: ail, aujourdhui: auj, demain: dem };
}
function paintMondes() {
  const E = etiquettes();
  for (const m of MONDES) {
    const el = $('#et-' + m.k), b = $('#w-' + m.k); if (!el) continue; const e = E[m.k];
    el.textContent = e.t; $('#es-' + m.k).textContent = e.s;
    b.setAttribute('aria-label', `${_t("{0} : {1}. {2} : {3}, {4}. Entrer", [m.nom, m.ligne, KICK[m.k], e.t, e.s])}`);
  }
}

// ---------------- Tes sillons : les raccourcis gravés sur une face A ----------------
// Chaque raccourci est une piste de la face (A1, A2…) sur un vinyle noir satiné : numéro, nom, provenance (pictogramme
// monochrome), ▶. Une plage finement rainurée sépare deux pistes ; la piste est un peu plus haute si on la relance souvent. A1 = Reprendre : le bras est posé
// sur le sillon, à la place du titre où l'on s'était arrêté.
const TEINTE = { hier: 'hier', ailleurs: 'ailleurs', aujourdhui: 'aujourdhui', demain: 'demain', spotify: 'spotify' };
// provenance : un petit pictogramme monochrome (plus de liserés de couleur)
const GL = {
  hier: '<rect x="3" y="8" width="18" height="12" rx="2"/><circle cx="15.5" cy="14" r="3"/><path d="M6.5 12.5h4M6.5 15.5h4M8 8l8-5"/>',
  ailleurs: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3 3.2 3 13.8 0 17M12 3.5c-3 3.2-3 13.8 0 17"/>',
  aujourdhui: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M7.5 8.5h9M7.5 12h4M7.5 15.5h4M14 12h2.5v3.5H14z"/>',
  demain: '<circle cx="12" cy="13" r="2"/><path d="M8.2 9.2a5.4 5.4 0 0 0 0 7.6M15.8 9.2a5.4 5.4 0 0 1 0 7.6M5.4 6.4a9.4 9.4 0 0 0 0 13.2M18.6 6.4a9.4 9.4 0 0 1 0 13.2"/>',
  spotify: '<path d="M4 7h11M4 12h11M4 17h7M18 5v10.5"/><circle cx="16" cy="16" r="2.4"/>',
  profil: '<path d="M12 19.5s-7-4.5-7-9.6A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.3c0 5.1-7 9.6-7 9.6z"/>',
};
const glyphe = k => `<svg class="gl" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${GL[k] || GL.profil}</g></svg>`;
const LIB = { jaime: fr("Mes notes · J’aime (aléatoire)"), likes: fr("Playlist · Titres likés (aléatoire)") };
const enItem = (x, why) => ({ ...x, spUri: x.spUri || x.uri, preview: '', why });
function listeJaime() { return Object.values(R.rates).filter(e => e.r === 'like').map(e => enItem(e, _t("Tes notes · J’aime"))); }
function listeLikes() { return (R.likes || []).map(l => enItem({ key: l.key, spUri: l.uri, title: l.title, artists: l.artists, spArtist: l.spArtist, cover: l.cover, year: l.year }, _t("Ta playlist · Titres likés"))); }
/** Sources toujours prêtes, proposées tant que l'historique est court. */
function suggestions(dejaK) {
  const S = [];
  const nJ = Object.values(R.rates).filter(e => e.r === 'like').length;
  if (nJ >= 3) S.push({ sug: 'jaime', k: cleDe({ label: LIB.jaime }), t: _t("Mes J’aime"), s: `${_t("Tes notes · {0} titres", [nJ])}`, world: 'profil', f: 0 });
  if ((R.likes || []).length >= 3) S.push({ sug: 'likes', k: cleDe({ label: LIB.likes }), t: _t("Titres likés"), s: `${_t("Spotify · {0} titres", [R.likes.length])}`, world: 'spotify', f: 0 });
  return S.filter(x => !dejaK.has(x.k));
}
const fois = n => n > 1 ? `${_t("{0} écoutes", [n])}` : n === 1 ? _t("1 écoute") : _t("nouveau");
function piste(x, n, { big = false, now = false } = {}) {
  const tk = TEINTE[x.world] || 'profil', num = 'A' + n;
  const pos = big && x.tot ? `${_t("titre {0} sur {1}", [x.pos + 1, x.tot])}` : '';
  const lab = big ? `${_t("Piste {0}. Reprendre {1} ({2}){3}", [num, x.t, x.s, x.piste ? ("" + _t(", au") + " ") + pos + ' : ' + x.piste : ''])}`
    : `${_t("Piste {0}. {1}{2} ({3}){4}", [num, now ? ("" + _t("En cours :") + " ") : ("" + _t("Lancer") + " "), x.t, x.s, x.n ? ', ' + fois(x.n) : ''])}`;
  const p = big && x.tot > 1 ? Math.min(.96, Math.max(.04, x.pos / (x.tot - 1))) : 0;
  return `<button type="button" class="rc t-${tk}${big ? ' big' : ''}${now ? ' joue' : ''}" data-lk="${esc(x.k)}"${x.sug ? ` data-sug="${x.sug}"` : ''} aria-label="${esc(lab)}" style="--f:${(x.f || 0).toFixed(2)}${big ? `;--p:${p.toFixed(3)}` : ''}">
    <span class="sg" aria-hidden="true"></span>
    <span class="n" aria-hidden="true">${num}</span>
    <span class="tx" aria-hidden="true">${big ? `<span class="kk">${_t("Reprendre{0}", [pos ? ' · ' + pos : ''])}</span>` : ''}<b>${esc(x.t)}</b><small>${glyphe(tk)}<i class="ori">${esc(x.s)}</i>${big && x.piste ? ` · ${esc(x.piste)}` : ''}</small></span>
    ${!big && x.n ? `<span class="fq" aria-hidden="true">${x.n}×</span>` : ''}
    <span class="go" aria-hidden="true">${now ? '<span class="eq"><b></b><b></b><b></b></span>' : ic('play')}</span>
    ${big ? '<span class="bras" aria-hidden="true"><span class="lu"></span><span class="tige"></span><span class="tete"></span><span class="pivot"></span></span>' : ''}
  </button>`;
}
const VIERGE = `<svg class="vg" viewBox="0 0 120 120" aria-hidden="true" focusable="false"><defs><radialGradient id="vgl" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="#3a2c22"/><stop offset=".55" stop-color="#1a130e"/><stop offset="1" stop-color="#0d0907"/></radialGradient></defs>
  <circle cx="60" cy="60" r="56" fill="url(#vgl)"/><circle cx="60" cy="60" r="55.2" fill="none" stroke="rgba(255,226,190,.25)" stroke-width=".8"/>
  <path d="M60 4.6a55.4 55.4 0 0 1 55.4 55.4" fill="none" stroke="rgba(255,236,210,.35)" stroke-width="1.6" stroke-linecap="round"/>
  <g fill="none" stroke="rgba(255,226,190,.28)" stroke-width=".6"><circle cx="60" cy="60" r="53"/><circle cx="60" cy="60" r="51.6"/><circle cx="60" cy="60" r="50.2" stroke-dasharray="40 300"/></g>
  <g fill="none" stroke="rgba(255,226,190,.16)" stroke-dasharray="2 4" stroke-width=".8"><circle cx="60" cy="60" r="43"/><circle cx="60" cy="60" r="34"/></g>
  <circle cx="60" cy="60" r="19" fill="#FF8A63" opacity=".18"/><circle cx="60" cy="60" r="19" fill="none" stroke="#FF8A63" stroke-dasharray="3 3" stroke-width="1"/><circle cx="60" cy="60" r="2.6" fill="#0d0907"/>
  <g class="burin"><path d="M118 8 L74 9" stroke="#CDBBA6" stroke-width="2.4" stroke-linecap="round"/><rect x="66" y="5" width="9" height="7" rx="1.5" fill="#E9DCC8"/><path d="M68 12 L70 15.5 L72 12" fill="#FF8A63"/></g></svg>`;
function paintRaccourcis() {
  const g = $('#hRg'); if (!g) return;
  const L = lancements(), now = Date.now(), cur = enCours();
  const recent = L.slice().sort((a, b) => b.at - a.at);
  const smax = Math.max(1e-6, ...L.map(e => score(e, now)));
  const vue = e => {
    const nm = nomDe(e), i0 = Math.max(0, e.items?.findIndex(x => x.key === e.last) ?? 0), first = e.items?.[i0];
    const lik = e.k === cleDe({ label: LIB.likes });
    return { k: e.k, t: nm.t, s: nm.s, world: lik ? 'spotify' : e.world, n: e.n || 0, f: score(e, now) / smax, pos: i0, tot: e.items?.length || 0,
      piste: first ? `${first.title}${(first.artists || [])[0] ? ' · ' + first.artists[0] : ''}` : '' };
  };
  // Reprendre : la dernière source lancée (moins de 10 jours), si ce n'est pas elle qui joue déjà
  const r0 = recent[0] && now - recent[0].at < 10 * 864e5 && recent[0].k !== cur ? recent[0] : null;
  const MAXT = r0 ? 11 : 12; // le CSS en montre 6 sur téléphone, davantage quand la place le permet
  const autres = L.filter(e => e !== r0).sort((a, b) => score(b, now) - score(a, now)).slice(0, MAXT).map(vue);
  const sug = suggestions(new Set(L.map(e => e.k))).slice(0, Math.max(0, MAXT - autres.length));
  const items = autres.concat(sug);
  let n = 1, html = r0 ? piste(vue(r0), n++, { big: true }) : '';
  html += items.map(x => piste(x, n++, { now: x.k === cur })).join('');
  if (!L.length) html += `<div class="vide${items.length ? ' court' : ''}">${VIERGE}<p><span class="kk">${_t("Disque vierge · face A")}</span>${_t("<b>Tes sillons se graveront ici.</b> Chaque radio que tu lances devient une piste, à reprendre d’un toucher.")}</p></div>`;
  g.innerHTML = `<span class="lead" aria-hidden="true"></span>${html}<span class="rim" aria-hidden="true"></span>`;
  g.classList.toggle('vierge', !L.length);
  $('#hRacS').textContent = L.length ? _t("face A · tes plus relancés") : _t("face A · encore vierge");
}
// Grands écrans : la place sous « Tes sillons » montre tes derniers J'aime (masqué sur téléphone, cf. accueil.css).
let recL = [];
function paintRecents() {
  const g = $('#hRecG'); if (!g) return;
  recL = Object.values(R.rates).filter(e => e.r === 'like' && e.title).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 30);
  $('#hRec').hidden = recL.length < 4;
  g.innerHTML = recL.map((e, i) => { const img = safeImg(e.cover || pochetteDe(e)), a = (e.artists || [])[0] || '';
    return `<li><button type="button" class="rk" data-i="${i}" aria-label="${(a ? _t("Écouter {0} de {1}, puis tes autres J’aime", [esc(e.title), esc(a)]) : _t("Écouter {0}, puis tes autres J’aime", [esc(e.title)]))}"><span class="cv" style="--h:${[...(e.title + a)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7)}" aria-hidden="true">${img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : `<i>${esc((a || e.title)[0] || '♪')}</i>`}</span><span class="t" aria-hidden="true"><b>${esc(e.title)}</b><small>${esc(a)}${e.year ? ' · ' + e.year : ''}</small></span></button></li>`; }).join('');
}
function lancerRecent(i) {
  const L = listeJaime(), k = recL[i]?.key, j = L.findIndex(x => x.key === k); if (j < 0) return;
  const reste = L.filter((_, n) => n !== j).sort(() => Math.random() - .5);
  setQueue([L[j], ...reste], { ctx: { label: LIB.jaime, tout: true }, autoplay: true });
}
function lancerRaccourci(b) {
  const k = b.dataset.lk, sug = b.dataset.sug;
  if (k === enCours()) { openFull(b); return; }
  b.classList.add('lance'); setTimeout(() => b.classList.remove('lance'), 600);
  if (sug === 'jaime') lancerListe(listeJaime(), LIB.jaime);
  else if (sug === 'likes') lancerListe(listeLikes(), LIB.likes);
  else relancer(k);
}

// ---------------- liaisons ----------------
function relancerSurprise() {
  const c = cached();
  if (c) setQueue(c, { ctx: { label: fr("Surprends-moi"), world: 'accueil' }, autoplay: true });
  else document.dispatchEvent(new CustomEvent('retry'));
}
function toucherDisque() {
  if (!current()) { if (home.state === 'error') document.dispatchEvent(new CustomEvent('retry')); return; }
  if (P.ctx?.world !== 'accueil') relancerSurprise(); else toggle();
}
function bindAccueil(view) {
  $('#hHub', view).onclick = toucherDisque;
  $('#hNext', view).onclick = () => next();
  $('#hLove', view).onclick = () => love();
  $('#hNope', view).onclick = () => nope();
  $('#hOpen', view).onclick = e => current() && openFull(e.currentTarget);
  $('#hRetry', view).onclick = () => view.dispatchEvent(new CustomEvent('retry', { bubbles: true }));
  $('#hHelp', view).onclick = () => openGuide();
  $('#hRg', view).addEventListener('click', e => { const b = e.target.closest('.rc'); if (b) lancerRaccourci(b); });
  $('#hRecG', view).addEventListener('click', e => { const b = e.target.closest('.rk'); if (b) lancerRecent(+b.dataset.i); });
  $$('.w', view).forEach(b => b.addEventListener('click', () => entrerMonde(b.dataset.k, b)));
  lastLive = ''; paintNow(); paintRaccourcis(); paintRecents(); paintMondes(); if (home.rel != null) paintSticker(home.rel);
}
/** Le guide montre les mondes : on met une tuile en avant. */
export function selectWorld(k) { $$('.w').forEach((b, i) => b.classList.toggle('on', i === k)); }

const vis = () => !!$('#hRg')?.isConnected;
let lastCtx = null;
on('player', () => { paintNow(); if (vis() && P.ctx !== lastCtx) { lastCtx = P.ctx; paintRaccourcis(); } });
on('rates', () => { paintNow(); if (vis()) paintRecents(); });
on('pochettes', () => { if (vis()) paintRecents(); });
on('progress', () => { const g = $('#hProg'); if (!g) return; const f = P.ctx?.world === 'accueil' && P.dur ? Math.min(1, P.t / P.dur) : 0; g.style.transform = `scaleX(${f.toFixed(4)})`; });
on('lancements', () => { if (vis()) { paintRaccourcis(); paintMondes(); } });
on('releases', n => paintSticker(n));
