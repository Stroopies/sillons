// Archives (monde Hier) : les titres d'un pays autour d'une année, d'après Wikidata puis Deezer.
// Logique reprise de l'ancienne app (loadArchives) :
//  1) titres datés dans Wikidata (chansons, singles), classés par notoriété (nombre de pages Wikipédia),
//     puis retrouvés sur Deezer (extrait, ISRC) avec une correspondance stricte artiste + titre ;
//  2) artistes du pays actifs sur la période (Wikidata), puis leurs titres sortis pendant la période (Deezer) ;
//  3) pour un artiste à plusieurs pays, le « pays principal » est calculé par points (œuvres, nationalité, formation…).
// Mêmes requêtes et mêmes clés de cache que l'ancienne app (sillons.wd.*, 7 jours), donc caches partagés.
// En plus : le résultat final d'une combinaison pays × fenêtre est gardé (sillons.app.hier.<Q>.<de>.<à>, 7 jours).
import { pays } from './i18n.js?v=2026.12.18-39';
import { dz, fromDz } from './deezer.js?v=2026.12.18-39';
import { norm, sleep } from './util.js?v=2026.12.18-39';
import { store } from './store.js?v=2026.12.18-39';

// Pays de l'ancienne app (identifiant Wikidata, nom français)
export const COUNTRIES = [['Q142', 'France'], ['Q31', 'Belgique'], ['Q39', 'Suisse'], ['Q16', 'Canada'], ['Q30', 'États-Unis'], ['Q145', 'Royaume-Uni'], ['Q27', 'Irlande'], ['Q183', 'Allemagne'], ['Q40', 'Autriche'], ['Q55', 'Pays-Bas'], ['Q38', 'Italie'], ['Q29', 'Espagne'], ['Q45', 'Portugal'], ['Q41', 'Grèce'], ['Q34', 'Suède'], ['Q20', 'Norvège'], ['Q35', 'Danemark'], ['Q33', 'Finlande'], ['Q189', 'Islande'], ['Q36', 'Pologne'], ['Q213', 'Tchéquie'], ['Q218', 'Roumanie'], ['Q212', 'Ukraine'], ['Q159', 'Russie'], ['Q43', 'Turquie'], ['Q801', 'Israël'], ['Q822', 'Liban'], ['Q262', 'Algérie'], ['Q1028', 'Maroc'], ['Q948', 'Tunisie'], ['Q79', 'Égypte'], ['Q1041', 'Sénégal'], ['Q1008', 'Côte d\'Ivoire'], ['Q1009', 'Cameroun'], ['Q974', 'RD Congo'], ['Q1033', 'Nigeria'], ['Q117', 'Ghana'], ['Q258', 'Afrique du Sud'], ['Q766', 'Jamaïque'], ['Q241', 'Cuba'], ['Q1183', 'Porto Rico'], ['Q96', 'Mexique'], ['Q739', 'Colombie'], ['Q717', 'Venezuela'], ['Q419', 'Pérou'], ['Q298', 'Chili'], ['Q414', 'Argentine'], ['Q155', 'Brésil'], ['Q668', 'Inde'], ['Q148', 'Chine'], ['Q17', 'Japon'], ['Q884', 'Corée du Sud'], ['Q408', 'Australie'], ['Q664', 'Nouvelle-Zélande']];
/** Code ISO de chaque pays (pour son nom dans la langue choisie). */
export const ISO = {"Q142": "fr", "Q31": "be", "Q39": "ch", "Q16": "ca", "Q30": "us", "Q145": "gb", "Q27": "ie", "Q183": "de", "Q40": "at", "Q55": "nl", "Q38": "it", "Q29": "es", "Q45": "pt", "Q41": "gr", "Q34": "se", "Q20": "no", "Q35": "dk", "Q33": "fi", "Q189": "is", "Q36": "pl", "Q213": "cz", "Q218": "ro", "Q212": "ua", "Q159": "ru", "Q43": "tr", "Q801": "il", "Q822": "lb", "Q262": "dz", "Q1028": "ma", "Q948": "tn", "Q79": "eg", "Q1041": "sn", "Q1008": "ci", "Q1009": "cm", "Q974": "cd", "Q1033": "ng", "Q117": "gh", "Q258": "za", "Q766": "jm", "Q241": "cu", "Q1183": "pr", "Q96": "mx", "Q739": "co", "Q717": "ve", "Q419": "pe", "Q298": "cl", "Q414": "ar", "Q155": "br", "Q668": "in", "Q148": "cn", "Q17": "jp", "Q884": "kr", "Q408": "au", "Q664": "nz"};
export const NAME_FR = Object.fromEntries(COUNTRIES);   // en français : pour les libellés enregistrés
export const NAME = Object.fromEntries(COUNTRIES.map(([q, n]) => [q, pays(ISO[q], n)]));
/** Pays a priori les plus fournis dans Wikidata (pour pré-remplir le cadran). */
export const RICH = ['Q142', 'Q30', 'Q145', 'Q183', 'Q38', 'Q17', 'Q155', 'Q29', 'Q16', 'Q34', 'Q766', 'Q1033', 'Q241', 'Q96', 'Q79', 'Q414'];
export const Y_MIN = 1950, Y_MAX = new Date().getFullYear();

// ---------------- Wikidata : requêtes de l'ancienne app ----------------
const D = y => `"${y}-01-01T00:00:00Z"^^xsd:dateTime`;
const where = (c, light) => c ? `{ ?artist wdt:P27 wd:${c} } UNION { ?artist wdt:P495 wd:${c} }` + (light ? '' : ` UNION { ?artist wdt:P740/wdt:P17 wd:${c} }`) : '';
const songsQuery = (c, f, t) => `SELECT ?song ?songLabel ?artist ?artistLabel ?year ?links ?sc WHERE {
  { SELECT ?song ?artist (MIN(YEAR(?d)) AS ?year) (MAX(?l) AS ?links) WHERE {
    ${where(c, true)}
    ?song wdt:P175 ?artist; wdt:P31 ?t; wdt:P577 ?d; wikibase:sitelinks ?l.
    VALUES ?t { wd:Q134556 wd:Q7366 wd:Q105543609 }
    FILTER(?d >= ${D(f)} && ?d < ${D(t + 1)})
  } GROUP BY ?song ?artist ORDER BY DESC(?links) LIMIT 220 }
  OPTIONAL { ?song wdt:P495 ?sc }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en,mul". }
} ORDER BY DESC(?links)`;
const artistsQuery = (c, f, t) => `SELECT ?artist ?artistLabel ?links ?dz ?sp WHERE {
  ${where(c)}
  ?artist wdt:P2031 ?s. FILTER(?s >= ${D(f - 15)} && ?s < ${D(t + 1)})
  ?artist wdt:P1902 ?sp.
  OPTIONAL { ?artist wdt:P2722 ?dz }
  OPTIONAL { ?artist wdt:P2032 ?e } FILTER(!BOUND(?e) || ?e >= ${D(f)})
  ?artist wikibase:sitelinks ?links.
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en,mul". }
} ORDER BY DESC(?links) LIMIT 150`;

// une ou deux requêtes à la fois, nouvelles tentatives si le service est saturé, résultats gardés 7 jours (clés de l'ancienne app)
let wdActive = 0; const wdWait = [];
const wdSlot = () => new Promise(r => { if (wdActive < 2) { wdActive++; r(); } else wdWait.push(r); });
const wdFree = () => { const n = wdWait.shift(); if (n) n(); else wdActive--; };
const WD_TTL = 7 * 864e5;
function wdCacheGet(key) { try { const c = JSON.parse(localStorage.getItem('sillons.wd.' + key)); if (c && Date.now() - c.t < WD_TTL) return c.d; } catch { } return null; }
function wdCacheSet(key, d) {
  const v = JSON.stringify({ t: Date.now(), d });
  for (let i = 0; i < 2; i++) {
    try { localStorage.setItem('sillons.wd.' + key, v); return; }
    catch { // plein : on vide les plus vieux
      const ks = Object.keys(localStorage).filter(k => k.startsWith('sillons.wd.')).map(k => { try { return [k, JSON.parse(localStorage.getItem(k)).t]; } catch { return [k, 0]; } }).sort((x, y) => x[1] - y[1]);
      ks.slice(0, Math.ceil(ks.length / 2)).forEach(([k]) => localStorage.removeItem(k));
    }
  }
}
function wdq(q, key, onWait) {
  const c = wdCacheGet(key); if (c) return Promise.resolve(c);
  const run = async () => {
    let last;
    for (let attempt = 0; attempt < 4; attempt++) {
      let r; const ac = new AbortController(), to = setTimeout(() => ac.abort(), 45000);
      try { r = await fetch('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), { signal: ac.signal }); }
      catch (e) { clearTimeout(to); last = new Error(!navigator.onLine ? 'Pas de réseau' : ac.signal.aborted ? 'Wikidata ne répond pas' : 'Impossible de joindre Wikidata'); if (!navigator.onLine || (ac.signal.aborted && attempt >= 1)) break; onWait?.('Wikidata est lent, nouvel essai…'); await sleep(2000); continue; }
      clearTimeout(to);
      if (r.ok) { const j = (await r.json()).results.bindings; wdCacheSet(key, j); return j; }
      if (r.status === 429) { const w = Math.min(30, +(r.headers.get('Retry-After') || 5) + attempt * 3); onWait?.(`Wikidata est très sollicité, nouvel essai dans ${w} s…`); await sleep(w * 1000); last = new Error('Wikidata est saturé pour le moment'); continue; }
      if (r.status >= 500) { last = new Error('Wikidata a mis trop de temps à répondre'); if (attempt >= 1) break; onWait?.('Wikidata est lent, nouvel essai…'); await sleep(3000); continue; }
      throw new Error('Erreur Wikidata ' + r.status);
    }
    throw last;
  };
  return wdSlot().then(() => run().finally(wdFree));
}
const isQ = s => /^Q\d+$/.test(s || '');
const qid = b => b?.value?.split('/').pop();

// ---------------- pays principal d'un artiste (repris tel quel de l'ancienne app) ----------------
const primCache = new Map();
const titleKey = t => norm(String(t || '').replace(/\s*[\(\[][^\)\]]*[\)\]]/g, ''));
async function primaryCountries(ids) {
  const todo = [...new Set(ids)].filter(id => !primCache.has(id));
  for (let i = 0; i < todo.length; i += 120) {
    const chunk = todo.slice(i, i + 120).sort();
    const q = `SELECT ?a ?kind ?c ?start (COUNT(?w) AS ?n) WHERE {
      VALUES ?a { ${chunk.map(x => 'wd:' + x).join(' ')} }
      { ?a p:P27 ?s. ?s ps:P27 ?c. FILTER NOT EXISTS { ?s wikibase:rank wikibase:DeprecatedRank } OPTIONAL { ?s pq:P580 ?start } BIND("cit" AS ?kind) }
      UNION { ?a wdt:P495 ?c. BIND("orig" AS ?kind) }
      UNION { ?a wdt:P740/wdt:P17 ?c. BIND("form" AS ?kind) }
      UNION { ?a wdt:P19/wdt:P17 ?c. BIND("birth" AS ?kind) }
      UNION { ?a wdt:P551/wdt:P17 ?c. BIND("res" AS ?kind) }
      UNION { ?a wdt:P1412 ?lg; wdt:P27 ?c. ?c wdt:P37 ?lg. BIND("lang" AS ?kind) }
      UNION { ?w wdt:P175 ?a; wdt:P495 ?c. BIND("work" AS ?kind) }
    } GROUP BY ?a ?kind ?c ?start`;
    let rows; try { rows = await wdq(q, 'p3:' + chunk.join(',')); } catch { continue; }
    const by = new Map();
    for (const b of rows) {
      const a = qid(b.a), c = qid(b.c); if (!by.has(a)) by.set(a, { cand: new Map(), works: new Map(), cit: [], birth: new Set(), res: new Set(), lang: new Set(), seen: new Set() }); const o = by.get(a);
      const k = b.kind.value;
      if (k === 'work') { o.works.set(c, (o.works.get(c) || 0) + +b.n.value); continue; }
      if (k === 'birth' || k === 'res' || k === 'lang') { o[k].add(c); continue; }
      if (!o.cand.has(c)) o.cand.set(c, 0);
      const once = k + c; if (o.seen.has(once) && k !== 'cit') continue; o.seen.add(once);
      if (k === 'cit') { if (!o.cit.some(x => x.c === c)) o.cand.set(c, o.cand.get(c) + 2); o.cit.push({ c, t: b.start ? Date.parse(b.start.value) : null }); }
      else o.cand.set(c, o.cand.get(c) + (k === 'orig' ? 3 : 1));
    }
    for (const o of by.values()) for (const [k, w] of [['lang', 1.5], ['res', 2], ['birth', .5]]) for (const c of o[k]) if (o.cand.has(c)) o.cand.set(c, o.cand.get(c) + w);
    const mixed = [];
    for (const id of chunk) {
      const o = by.get(id); if (!o || !o.cand.size) { primCache.set(id, null); continue; }
      { const wt = [...o.works.values()].reduce((n, x) => n + x, 0); if (wt >= 2) for (const [c, n] of o.works) if (n / wt >= .5 && !o.cand.has(c)) o.cand.set(c, 0); }
      if (o.cand.size === 1) { primCache.set(id, { cand: new Set(o.cand.keys()), prim: new Set(o.cand.keys()), titles: null }); continue; }
      const tot = [...o.cand.keys()].reduce((n, c) => n + (o.works.get(c) || 0), 0);
      if (tot) for (const c of o.cand.keys()) o.cand.set(c, o.cand.get(c) + 4.5 * (o.works.get(c) || 0) / tot);
      const dated = o.cit.filter(x => x.t != null).sort((x, y) => y.t - x.t);
      if (dated.length >= 2 && dated[0].t > dated[dated.length - 1].t) o.cand.set(dated[0].c, o.cand.get(dated[0].c) + 1);
      const best = Math.max(...o.cand.values());
      primCache.set(id, { cand: new Set(o.cand.keys()), prim: new Set([...o.cand].filter(([, v]) => v >= best - 0.01).map(([c]) => c)), titles: new Map() });
      if (tot) mixed.push(id);
    }
    for (let j = 0; j < mixed.length; j += 60) {
      const part = mixed.slice(j, j + 60);
      const q2 = `SELECT ?a ?t ?l ?c WHERE {
        VALUES ?a { ${part.map(x => 'wd:' + x).join(' ')} }
        ?w wdt:P175 ?a; wdt:P495 ?c.
        OPTIONAL { ?w wdt:P1476 ?t }
        OPTIONAL { ?w rdfs:label ?l. FILTER(LANG(?l) IN ("fr","en","mul","it","es","pt","de","ar")) }
      }`;
      let r2; try { r2 = await wdq(q2, 'pw:' + part.join(',')); } catch { continue; }
      for (const b of r2) { const a = qid(b.a), c = qid(b.c), T = primCache.get(a)?.titles; if (!T) continue;
        for (const t of [b.t?.value, b.l?.value]) { const k = titleKey(t); if (!k) continue; if (!T.has(k)) T.set(k, new Set()); T.get(k).add(c); } }
    }
  }
}
function trackInCountry(id, title, c, songCountries) {
  const p = primCache.get(id); if (!p) return true; if (p.cand.size <= 1) return p.cand.has(c);
  if (songCountries && songCountries.size) return songCountries.has(c);
  const known = p.titles?.get(titleKey(title)); if (known) return known.has(c);
  return p.prim.has(c);
}

// ---------------- fenêtre d'années ----------------
/** Fenêtre autour d'une année : ±2 ans, puis ±5, puis toute la décennie élargie (ordre d'élargissement). */
export function windows(y) {
  const cl = v => Math.max(Y_MIN, Math.min(Y_MAX, v));
  const W = [[cl(y - 2), cl(y + 2)], [cl(y - 5), cl(y + 5)], [cl(y - 9), cl(y + 9)]];
  return W.filter((w, i) => i === 0 || w[0] !== W[i - 1][0] || w[1] !== W[i - 1][1]);
}
const CKEY = (c, f, t) => `app.hier.${c}.${f}.${t}`;
const slimIt = it => ({ key: it.key, dz: it.dz, aid: it.aid, alb: it.alb, title: it.title, artists: it.artists, cover: it.cover, link: it.link, isrc: it.isrc, year: it.year, links: it.links || 0, rank: it.rank || 0, spArtist: it.spArtist || '' });
/** Titres déjà trouvés pour cette combinaison (cache local), ou null. */
export function cachedTitles(c, f, t) {
  const v = store.get(CKEY(c, f, t), null);
  return v && Date.now() - v.t < WD_TTL ? v.items.map(x => ({ ...x, preview: '' })) : null;
}

/**
 * Cherche les titres d'un pays sur une fenêtre d'années.
 * onPartial(items) est appelé dès qu'une poignée de titres écoutables est prête ; renvoie la liste finale
 * (titres trouvés sur Deezer, avec extrait), triés : notoriété Wikidata d'abord, puis popularité Deezer.
 * prio : 0 quand l'utilisateur attend, 2 pour le préchargement.
 */
export async function fetchTitles(c, f, t, { onPartial, onWait, prio = 0, signal } = {}) {
  const hit = cachedTitles(c, f, t); if (hit) { onPartial?.(hit); return hit; }
  const out = [], seen = new Set(), dp = { prio: Math.max(prio, 0) };
  let emitted = false;
  const add = it => {
    const ks = [it.key, 't' + norm(it.title) + '|' + norm(it.artists[0])]; if (it.dz) ks.push('d' + it.dz);
    if (ks.some(k => seen.has(k))) return; ks.forEach(k => seen.add(k)); out.push(it);
    if (!emitted && onPartial && out.length >= 6) { emitted = true; onPartial(sorted()); }
  };
  const sorted = () => out.slice().sort((a, b) => (b.links || 0) - (a.links || 0) || (b.rank || 0) - (a.rank || 0));
  const stop = () => signal?.aborted;

  // Branche 1 : titres datés de Wikidata, retrouvés sur Deezer
  const songsB = (async () => {
    const v = await wdq(songsQuery(c, f, t), `s:${c}:${f}:${t}`, onWait);
    if (stop()) return;
    const m = new Map();
    for (const b of v) {
      const id = qid(b.song), tt = b.songLabel?.value || ''; if (isQ(tt)) continue;
      const a = b.artistLabel?.value || '', aid = qid(b.artist);
      const o = m.get(id) || { wd: id, title: tt, artists: [], aids: [], sc: new Set(), year: +b.year.value, links: +b.links.value };
      if (b.sc) o.sc.add(qid(b.sc));
      if (a && !isQ(a) && !o.artists.includes(a)) { o.artists.push(a); if (aid) o.aids.push(aid); }
      o.year = Math.min(o.year, +b.year.value); m.set(id, o);
    }
    let rows = [...m.values()].filter(o => o.artists.length).sort((x, y) => y.links - x.links).slice(0, 60);
    await primaryCountries(rows.flatMap(o => o.aids)); if (stop()) return;
    rows = rows.filter(o => !o.aids.length || o.aids.some(id => trackInCountry(id, o.title, c, o.sc))).slice(0, 40);
    // correspondance Deezer stricte : artiste principal ET titre (repris d'enrich())
    await Promise.all(rows.map(async (o, n) => {
      const a = o.artists[0], tt = o.title.replace(/\s*\(.*?\)\s*/g, ' ').trim(), opt = { prio: n < 12 ? dp.prio : Math.max(dp.prio, 1) };
      const wt = titleKey(o.title), arts = o.artists.map(norm).filter(Boolean);
      const ok = tr => { const na = norm(tr.artist?.name || ''), nt = titleKey(tr.title); return na && nt && wt && arts.some(x => x === na || x.includes(na) || na.includes(x)) && (nt === wt || nt.startsWith(wt) || wt.startsWith(nt)); };
      try {
        let tr = ((await dz(`/search?limit=5&q=${encodeURIComponent(`artist:"${a}" track:"${tt}"`)}`, opt)).data || []).find(ok);
        if (!tr) tr = ((await dz(`/search?limit=5&q=${encodeURIComponent(a + ' ' + tt)}`, opt)).data || []).find(ok);
        if (tr && !stop()) add({ ...fromDz(tr), year: o.year, links: o.links });
      } catch { }
    }));
  })();

  // Branche 2 : artistes du pays actifs sur la période, puis leurs titres sortis pendant la période (Deezer)
  const artsB = (async () => {
    let v;
    try { v = await wdq(artistsQuery(c, f, t), `a:${c}:${f}:${t}`, onWait); }
    catch { v = await wdq(artistsQuery(c, f, t).replace(/ UNION \{ \?artist wdt:P740\/wdt:P17 wd:Q\d+ \}/, ''), `a2:${c}:${f}:${t}`, onWait); }
    if (stop()) return;
    const seenA = new Set(); let artists = [];
    for (const b of v) { const id = qid(b.artist), name = b.artistLabel?.value; if (seenA.has(id) || isQ(name)) continue; seenA.add(id); artists.push({ wd: id, name, dz: b.dz?.value || '', sp: b.sp?.value || '', links: +b.links.value }); }
    artists = artists.slice(0, 45);
    // on ne garde que les artistes dont c'est le pays principal
    await primaryCountries(artists.map(a => a.wd)); if (stop()) return;
    artists = artists.filter(a => { const p = primCache.get(a.wd); if (!p) return true; if (p.prim.has(c)) return true; return !!(p.titles && [...p.titles.values()].some(s => s.has(c))); });
    for (let i = 0; i < artists.length && !stop(); i += 15) {
      await Promise.all(artists.slice(i, i + 15).map(a => artistTracks(a, c, f, t, add, i ? Math.max(dp.prio, 1) : dp.prio).catch(() => { })));
      if (out.length >= 60) break;
    }
  })();

  const [r1, r2] = await Promise.allSettled([songsB, artsB]);
  if (r1.status === 'rejected' && r2.status === 'rejected') throw r1.reason;
  const L = sorted();
  if (!stop()) store.set(CKEY(c, f, t), { t: Date.now(), items: L.slice(0, 80).map(slimIt) });
  if (!emitted) onPartial?.(L);
  return L;
}
async function artistTracks(a, c, f, t, add, prio) {
  let id = a.dz;
  if (!id) {
    const d = await dz(`/search/artist?limit=5&q=${encodeURIComponent(a.name)}`, { prio });
    const same = (d.data || []).filter(x => norm(x.name) === norm(a.name));
    // plusieurs artistes du même nom, ou un artiste Deezer bien plus connu que ne le laisse penser Wikipédia : sans doute un homonyme
    if (same.length !== 1) return; const hit = same[0]; if ((hit.nb_fan || 0) > 40000 * Math.max(1, a.links)) return; id = hit.id;
  }
  const [top, albums] = await Promise.all([dz(`/artist/${id}/top?limit=50`, { prio }), dz(`/artist/${id}/albums?limit=100`, { prio })]);
  const year = new Map((albums.data || []).map(al => [al.id, +(al.release_date || '').slice(0, 4)]));
  let n = 0;
  for (const tr of top.data || []) {
    if (String(tr.artist?.id) !== String(id)) continue; // titre où l'artiste n'est qu'invité
    const y = year.get(tr.album?.id); if (!y || y < f || y > t) continue;
    if (!trackInCountry(a.wd, tr.title, c)) continue;
    add({ ...fromDz(tr), year: y, links: 0, spArtist: a.sp });
    if (++n >= 4) break; // 4 titres par artiste au plus : de la variété
  }
}
