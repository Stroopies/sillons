// Fiche artiste (couche transversale : mondes, lecteur, profil, recherche) et « Suivre » : ouvert en touchant un nom d'artiste ([data-artiste]) n'importe où.
// Données : fiche de la base Spotify du robot (artistes/<seau>.json), sinon sa ligne compacte (compact/), puis Deezer.
// Suivre : clé partagée « follows » (format de l'ancienne app et du Labo, inchangé : clé = id d'artiste Deezer,
// { id, name, pic, fans, at }, avec « fdels » pour les retraits) et, si Spotify est connecté, le suivi Spotify.
import { $, esc, norm } from '../util.js?v=2026.12.18-66';
import { store } from '../store.js?v=2026.12.18-66';
import { emit, on } from '../events.js?v=2026.12.18-66';
import { R, estIA, signalerIA, getRate, isSpLiked } from '../rates.js?v=2026.12.18-66';
import { setQueue, current, P } from '../player.js?v=2026.12.18-66';
import { dz, fromDz } from '../deezer.js?v=2026.12.18-66';
import { spOn, spApi } from '../spotify.js?v=2026.12.18-66';
import { toast } from './toast.js?v=2026.12.18-66';
import { openLayer, closeLayer } from './couches.js?v=2026.12.18-66';
import * as base from '../base.js?v=2026.12.18-66';
import { VERSION } from '../version.js?v=2026.12.18-66';
import { t as _t, fr, tl, LOC, tn } from '../i18n.js?v=2026.12.18-66';

{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../../css/artiste.css?v=' + VERSION, import.meta.url).href; document.head.appendChild(l); }

const nfr = n => Number(n || 0).toLocaleString(LOC).replace(/ /g, ' ');
const court = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : nfr(n);
const big = u => String(u || '').replace(/ab6761610000(f178|5174)/, 'ab6761610000e5eb').replace(/ab67616d0000(4851|1e02)/, 'ab67616d0000b273');
const TYPE = { album: _t("Album"), single: _t("Single"), ep: 'EP', compilation: _t("Compilation") };
const ALEA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 4.8C14.3 16 15.5 17 17.5 17H21M3 17h3.5c1.3 0 2.3-.5 3-1.3M14.5 8.3c.8-.8 1.7-1.3 3-1.3H21M18 4l3 3-3 3M18 14l3 3-3 3"/></svg>';
const PL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4l13 8-13 8z"/></svg>';

// ---------------- suivre ----------------
/** Suis-tu cet artiste ? (par id Deezer, sinon par nom) */
export function suivi(a) {
  if (a.dzId && R.follows[String(a.dzId)]) return String(a.dzId);
  const n = norm(a.nom); const e = Object.entries(R.follows).find(([, f]) => norm(f.name) === n); return e ? e[0] : null;
}
/** Id de l'artiste sur Deezer (nécessaire à la clé « follows ») : fiche, titre Deezer, puis recherche stricte par nom. */
async function dzArtiste(a) {
  if (a.dzA) return a.dzA;
  let id = a.fiche?.deezer_artiste || a.dzId || null;
  if (!id && a.dzTrack) { const t = await dz('/track/' + a.dzTrack).catch(() => null); if (t?.artist && norm(t.artist.name) === norm(a.nom)) id = t.artist.id; }
  if (!id) { const s = await dz('/search/artist?limit=5&q=' + encodeURIComponent(a.nom)).catch(() => null); id = (s?.data || []).find(x => norm(x.name) === norm(a.nom))?.id || null; }
  if (!id) return null;
  const d = await dz('/artist/' + id).catch(() => null);
  a.dzA = { id: String(id), name: d?.name || a.nom, pic: d?.picture_medium || '', fans: d?.nb_fan ?? null, big: d?.picture_xl || d?.picture_big || '' };
  return a.dzA;
}
export async function basculerSuivi(a, btn) {
  const k = suivi(a);
  const F = store.get('follows', {}), D = store.get('fdels', {});
  if (k) {
    delete F[k]; D[k] = Date.now(); store.set('follows', F); store.set('fdels', D); R.follows = F;
    toast(`${_t("Tu ne suis plus {0}.", [a.nom])}`); spSuivre(a, false);
  } else {
    if (btn) { btn.disabled = true; btn.querySelector('span').textContent = _t("Un instant…"); }
    const d = await dzArtiste(a).catch(() => null);
    if (btn) btn.disabled = false;
    if (!d) { toast(`${_t("Impossible de retrouver {0} pour l’ajouter à tes artistes suivis.", [a.nom])}`, { err: true }); emit('follows', {}); return; }
    F[d.id] = { id: +d.id || d.id, name: d.name, pic: d.pic, fans: d.fans, at: Date.now() }; delete D[d.id];
    store.set('follows', F); store.set('fdels', D); R.follows = F;
    toast(`${_t("Tu suis {0} : ses sorties arriveront dans Aujourd’hui.", [d.name])}`); spSuivre(a, true);
  }
  emit('follows', {}); emit('rates', {});
}
/** Suivre plusieurs artistes d'un coup (proposition d'après Spotify) : [{ nom, spId }]. Renvoie le nombre ajouté. */
export async function suivreEnLot(L) {
  const F = store.get('follows', {}), D = store.get('fdels', {}); let n = 0; const ids = [];
  for (const a of L) {
    if (suivi(a)) continue;
    const d = await dzArtiste(a).catch(() => null); if (!d) continue;
    F[d.id] = { id: +d.id || d.id, name: d.name, pic: d.pic, fans: d.fans, at: Date.now() }; delete D[d.id]; n++;
    if (a.spId) ids.push(a.spId);
  }
  store.set('follows', F); store.set('fdels', D); R.follows = F;
  if (spOn()) for (let i = 0; i < ids.length; i += 50) await spApi(`/me/following?type=artist&ids=${ids.slice(i, i + 50).join(',')}`, { method: 'PUT' }).catch(() => { });
  emit('follows', {}); emit('rates', {}); return n;
}
/** Ne plus suivre plusieurs artistes dans Sillons (clés de « follows ») ; rien n'est changé sur Spotify. */
export function nePlusSuivreEnLot(cles) {
  const F = store.get('follows', {}), D = store.get('fdels', {}); let n = 0;
  for (const k of cles) if (F[k]) { delete F[k]; D[k] = Date.now(); n++; }
  store.set('follows', F); store.set('fdels', D); R.follows = F;
  emit('follows', {}); emit('rates', {}); return n;
}
async function spSuivre(a, oui) {
  if (!spOn()) return;
  const id = a.spId || a.fiche?.id; if (!id) return;
  try { await spApi(`/me/following?type=artist&ids=${encodeURIComponent(id)}`, { method: oui ? 'PUT' : 'DELETE' }); }
  catch (e) { if (e.status === 403 || e.status === 401) toast(_t("Suivi enregistré dans Sillons. Pour suivre aussi sur Spotify, reconnecte Spotify dans Profil (nouvelle autorisation).")); }
}
export const boutonSuivre = (a, cls = '') => { const k = suivi(a); return `<button type="button" class="fol ${cls}" data-suivre aria-pressed="${!!k}"><i aria-hidden="true">${k ? '✓' : '+'}</i><span>${k ? _t("Suivi") : _t("Suivre")}</span></button>`; };

// ---------------- données ----------------
async function charger(a) {
  // 1) la fiche de la base (par id Spotify, sinon par nom)
  let f = a.spId ? await base.artiste(a.spId).catch(() => null) : null;
  if (!f) f = await base.artisteParNom(a.nom).catch(() => null);
  if (f && norm(f.nom) !== norm(a.nom) && !a.spId) f = null;
  const o = { nom: f?.nom || a.nom, spId: f?.id || a.spId || null, fiche: f, src: f ? 'base' : null };
  if (f) {
    Object.assign(o, { image: big(f.image), auditeurs: f.auditeurs, abonnes: f.abonnes, tendance: f.tendance, villes: f.villes || [], rang: f.rang_mondial, rangPays: f.rang_pays || null,
      top: (f.top || []).map(t => ({ ...base.pisteTop(f, t), year: t.annee || undefined })),
      proches: (f.proches || []).slice(0, 12).map(([id, nom]) => ({ id, nom })),
      sorties: (f.sorties_recentes?.length ? f.sorties_recentes : f.derniere_sortie ? [f.derniere_sortie] : []).slice(0, 6),
      classements: f.classements || [], pays: f.pays || [], debut: f.debut, fin: f.fin });
    return o;
  }
  // 2) la ligne compacte (sans fiche détaillée)
  if (await base.compactDispo().catch(() => false)) {
    const m = await base.compactParNoms([a.nom], { max: 5 }).catch(() => null), hit = m?.get(base.normaliser(a.nom));
    if (hit) {
      const [ids, ix] = await Promise.all([base.compactIds(), base.compactIndex()]);
      const art = base.compactArtiste(hit.row, ids, ix), T = await base.compactTitres(hit.t).catch(() => null);
      const pr = await base.compactParK((art.proches || []).slice(0, 12), ids).catch(() => new Map());
      Object.assign(o, { src: 'compact', spId: art.id, image: big(art.image), auditeurs: art.auditeurs, abonnes: art.abonnes, tendance: art.tendance, villes: [],
        top: (T?.get(hit.row[0]) || []).map(tt => base.pisteCompact(tt, art)), proches: [...pr.values()].map(x => { const c = base.compactArtiste(x.row, ids, ix); return { id: c.id, nom: c.nom, img: c.image || '' }; }), sorties: [] });
      if (o.top.length >= 3) return o;
    }
  }
  // 3) Deezer
  const d = await dzArtiste(a).catch(() => null);
  if (!d && !o.top?.length) o.horsLigne = !navigator.onLine || await Promise.race([dz('/search/artist?limit=1&q=a').then(() => false, () => true), new Promise(r => setTimeout(r, 4000, true))]);
  if (d) {
    const [top, rel, alb] = await Promise.all([dz(`/artist/${d.id}/top?limit=10`).catch(() => null), dz(`/artist/${d.id}/related?limit=12`).catch(() => null), dz(`/artist/${d.id}/albums?limit=6`).catch(() => null)]);
    Object.assign(o, { src: o.src || 'deezer', image: o.image || d.big, abonnes: o.abonnes ?? d.fans, fansDz: d.fans,
      top: o.top?.length ? o.top : (top?.data || []).map(t => ({ ...fromDz(t), artists: [t.artist?.name || a.nom] })),
      proches: o.proches?.length ? o.proches : (rel?.data || []).map(x => ({ nom: x.name, dz: x.id, img: x.picture_medium || '' })),
      sorties: (alb?.data || []).sort((x, y) => String(y.release_date).localeCompare(String(x.release_date))).slice(0, 6).map(x => ({ nom: x.title, type: x.record_type, date: x.release_date, pochette: x.cover_medium })) });
  }
  return o;
}

// ---------------- recherche d'artiste ----------------
/** Artistes dont le nom commence par (ou contient) la saisie : index de la base, puis catalogue d'écoute. */
export async function chercherArtistes(q) {
  const k = base.normaliser(q); if (k.length < 2) return [];
  const out = [], vu = new Set();
  const ix = await base.index().catch(() => null);
  if (ix?.noms) {
    const L = [];
    for (const [n, arr] of Object.entries(ix.noms)) { const p = n.startsWith(k) ? 0 : n.includes(k) ? 1 : -1; if (p >= 0) for (const [id, aud] of arr) L.push({ n, id, aud: aud || 0, p }); }
    L.sort((a, b) => a.p - b.p || b.aud - a.aud);
    for (const x of L.slice(0, 40)) { if (out.length >= 8) break; if (vu.has(x.id)) continue; vu.add(x.id); const f = await base.artiste(x.id).catch(() => null); out.push({ nom: f?.nom || x.n, spId: x.id, aud: x.aud, image: f?.image || '' }); }
  }
  if (out.length < 3) {
    const d = await dz('/search/artist?limit=8&q=' + encodeURIComponent(q)).catch(() => null);
    for (const a of d?.data || []) { if (out.length >= 8 || out.some(o => norm(o.nom) === norm(a.name))) continue; out.push({ nom: a.name, fans: a.nb_fan, image: a.picture_medium || '' }); }
  }
  return out;
}
export const resultatsHtml = L => L.length ? L.map(a => `<li><button type="button" class="res" data-artiste="${esc(a.nom)}"${a.spId ? ` data-sp="${esc(a.spId)}"` : ''}>${a.image ? `<img src="${esc(a.image)}" alt="" loading="lazy">` : `<span class="ini" aria-hidden="true">${esc(a.nom[0] || '?')}</span>`}<span><b>${esc(a.nom)}</b><small>${a.aud ? court(a.aud) + (" " + _t("auditeurs par mois") + "") : a.fans ? court(a.fans) + ' fans' : ''}${suivi({ nom: a.nom }) ? (" " + _t("· suivi") + "") : ''}</small></span></button></li>`).join('') : `<li class="vide">${_t("Aucun artiste à ce nom.")}</li>`;
/** Branche un champ de recherche (saisie → résultats, avec un court délai). */
export function brancherRecherche(input, liste) {
  let t = 0, g = 0;
  input.addEventListener('input', () => { clearTimeout(t); const q = input.value.trim(); if (q.length < 2) { liste.innerHTML = ''; return; }
    t = setTimeout(async () => { const my = ++g; liste.innerHTML = `<li class="vide">${_t("Recherche…")}</li>`; const L = await chercherArtistes(q); if (my === g) liste.innerHTML = resultatsHtml(L); }, 250); });
  input.addEventListener('keydown', e => e.stopPropagation());
}
const LOUPE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4" stroke="currentColor" stroke-width="2"/></svg>';
const barre = (titre = '') => `<div class="a-bar"><span class="grab" aria-hidden="true"></span>${pile.length > 1 ? `<button type="button" class="ax" data-back aria-label="${_t("Revenir à {0}", [esc(pile[pile.length - 2].nom)])}">‹</button>` : ''}<span class="a-bt" aria-hidden="true">${esc(titre)}</span><button type="button" class="ax" data-cherche aria-label="${_t("Chercher un autre artiste")}">${LOUPE}</button><button type="button" class="ax" data-close data-autofocus aria-label="${_t("Fermer la fiche")}">✕</button></div>`;
// ---------------- recherche (artistes, titres, albums) et dernières recherches ----------------
// « app.recherches » (synchronisé) : ce qu'on a ouvert depuis la recherche, du plus récent au plus ancien (10 au plus).
// { k: 'artiste' | 'titre' | 'album', nom, sous, img, sp?, dz? }
const recents = () => { const L = store.get('app.recherches', []); return Array.isArray(L) ? L : []; };
function retenir(x) {
  if (!x?.nom || !x.k) return;
  const id = x.k + '|' + (x.dz || x.sp || norm(x.nom));
  const L = recents().filter(y => (y.k + '|' + (y.dz || y.sp || norm(y.nom))) !== id);
  store.set('app.recherches', [{ k: x.k, nom: x.nom, sous: x.sous || '', img: x.img || '', ...(x.sp ? { sp: x.sp } : {}), ...(x.dz ? { dz: x.dz } : {}) }, ...L].slice(0, 10));
}
const rec = x => `data-rec="${esc(JSON.stringify(x))}"`;
const RS = { q: '', f: 'tout', g: 0, artistes: [], titres: [], albums: [] };
const KIND = { artiste: _t("Artiste"), titre: _t("Titre"), album: _t("Album") };
const vignette = (img, nom, rond) => img ? `<img src="${esc(img)}" alt="" loading="lazy"${rond ? '' : ' class="sq"'}>` : `<span class="ini${rond ? '' : ' sq'}" aria-hidden="true">${esc([...String(nom || '?')][0] || '?')}</span>`;
function recentsHtml() {
  const L = recents();
  if (!L.length) return `<p class="r-aide">${_t("Tes dernières recherches apparaîtront ici.")}</p>`;
  return `<div class="r-h"><h3>${_t("Recherches récentes")}</h3><button type="button" class="r-eff" data-reff>${_t("Effacer")}</button></div>
    <ul class="resl">${L.map((x, i) => `<li><button type="button" class="res" data-rrec="${i}"${x.k === 'artiste' ? ` data-artiste="${esc(x.nom)}"${x.sp ? ` data-sp="${esc(x.sp)}"` : ''}` : ''}>${vignette(x.img, x.nom, x.k === 'artiste')}<span><b>${esc(x.nom)}</b><small>${KIND[x.k] || ''}${x.sous ? ' · ' + esc(x.sous) : ''}</small></span></button></li>`).join('')}</ul>`;
}
const artRes = (L, n) => L.slice(0, n).map(a => `<li><button type="button" class="res" data-artiste="${esc(a.nom)}"${a.spId ? ` data-sp="${esc(a.spId)}"` : ''} ${rec({ k: 'artiste', nom: a.nom, sp: a.spId || undefined, img: a.image || '', sous: a.aud ? court(a.aud) + ' ' + _t("auditeurs par mois") : '' })}>${vignette(a.image, a.nom, true)}<span><b>${esc(a.nom)}</b><small>${a.aud ? court(a.aud) + (" " + _t("auditeurs par mois") + "") : a.fans ? court(a.fans) + ' fans' : _t("Artiste")}${suivi({ nom: a.nom }) ? (" " + _t("· suivi") + "") : ''}</small></span></button></li>`).join('');
const titRes = (L, n) => L.slice(0, n).map((t, i) => `<li><button type="button" class="res tr" data-rtitre="${i}" aria-label="${_t("Écouter {0}, de {1}", [esc(t.title), esc(t.artists[0] || '')])}">${vignette(t.cover, t.title)}<span><b>${esc(t.title)}</b><small>${esc(t.artists[0] || '')}${t.albNom ? ' · ' + esc(t.albNom) : ''}</small></span><i class="r-pl" aria-hidden="true">${PL}</i></button></li>`).join('');
const albRes = (L, n) => L.slice(0, n).map(a => `<li><button type="button" class="res" data-ralbum="${esc(a.id)}" data-anom="${esc(a.nom)}">${vignette(a.img, a.nom)}<span><b>${esc(a.nom)}</b><small>${esc([TYPE[a.type] || _t("Album"), a.artiste, a.nb ? tn(a.nb, '{n} titre', '{n} titres') : ''].filter(Boolean).join(' · '))}</small></span></button></li>`).join('');
function resultatsTout() {
  const { f, artistes: A, titres: T, albums: B } = RS, seul = f !== 'tout';
  const sec = (k, titre, L, html, n) => (f === 'tout' || f === k) && L.length ? `<section class="r-sec"><div class="r-h"><h3>${titre}</h3>${!seul && L.length > n ? `<button type="button" class="r-eff" data-rf="${k}">${_t("Tout voir")}</button>` : ''}</div><ul class="resl">${html(L, seul ? 20 : n)}</ul></section>` : '';
  const out = sec('artistes', _t("Artistes"), A, artRes, 4) + sec('titres', _t("Titres"), T, titRes, 5) + sec('albums', _t("Albums"), B, albRes, 4);
  return out || `<p class="r-aide">${_t("Rien trouvé pour « {0} ».", [esc(RS.q)])}</p>`;
}
async function chercher(q) {
  const my = ++RS.g; RS.q = q;
  const out = sh?.querySelector('.r-out'); if (out) out.innerHTML = `<p class="r-aide">${_t("Recherche…")}</p>`;
  const [A, T, B] = await Promise.all([
    chercherArtistes(q).catch(() => []),
    dz('/search/track?limit=20&q=' + encodeURIComponent(q)).then(r => (r?.data || []).filter(t => t.preview || t.id).map(t => ({ ...fromDz(t), artists: [t.artist?.name || ''], albNom: t.album?.title || '', why: _t("Trouvé en cherchant « {0} »", [q]) }))).catch(() => []),
    dz('/search/album?limit=20&q=' + encodeURIComponent(q)).then(r => (r?.data || []).map(a => ({ id: String(a.id), nom: a.title, artiste: a.artist?.name || '', img: a.cover_medium || '', type: a.record_type, nb: a.nb_tracks }))).catch(() => []),
  ]);
  if (my !== RS.g || !sh || sh.dataset.etat !== 'recherche') return;
  Object.assign(RS, { artistes: A, titres: T, albums: B });
  const o = sh.querySelector('.r-out'); if (o) o.innerHTML = resultatsTout();
}
function peindreRecherche() {
  const o = sh?.querySelector('.r-out'); if (!o) return;
  if (RS.q.length < 2) { o.innerHTML = recentsHtml(); return; }
  o.innerHTML = resultatsTout();
}
/** Couche de recherche (accueil, rail, fiche d'artiste) : artistes, titres et albums ; dernières recherches tant que le champ est vide. */
export function ouvrirRecherche(from, garder = false) {
  const s = couche(); pile = [{ vue: 'recherche', nom: _t("la recherche") }]; cur = null; s.dataset.etat = 'recherche'; if (!garder) { RS.q = ''; RS.f = 'tout'; }
  const F = [['tout', _t("Tout")], ['artistes', _t("Artistes")], ['titres', _t("Titres")], ['albums', _t("Albums")]];
  s.innerHTML = `${barre()}<div class="a-srch"><h2 id="artH">${_t("Chercher")}</h2><p class="sub">${_t("Un artiste, un titre ou un album.")}</p>
    <label class="rch"><span class="sr">${_t("Artiste, titre ou album")}</span><input type="search" placeholder="${_t("Artiste, titre, album…")}" autocomplete="off" enterkeyhint="search" data-autofocus></label>
    <div class="r-f" role="group" aria-label="${_t("Chercher parmi")}">${F.map(([k, l]) => `<button type="button" data-rf="${k}" aria-pressed="${k === RS.f}">${l}</button>`).join('')}</div>
    <div class="r-out" aria-live="polite">${RS.q.length >= 2 ? resultatsTout() : recentsHtml()}</div></div>`;
  s.querySelector('[data-cherche]')?.remove();
  const input = s.querySelector('input'); let t = 0; if (garder) input.value = RS.q;
  input.addEventListener('input', () => { clearTimeout(t); const q = input.value.trim(); if (q.length < 2) { RS.g++; RS.q = ''; peindreRecherche(); return; } t = setTimeout(() => chercher(q), 300); });
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { clearTimeout(t); const q = input.value.trim(); if (q.length >= 2) chercher(q); input.blur(); } });
  if (s.hidden) montrer(s, from); else if (garder) s.querySelector('[data-close]')?.focus({ preventScroll: true }); else input.focus();
}
function filtrer(f) {
  RS.f = f; sh.querySelectorAll('[data-rf]').forEach(b => { if (b.closest('.r-f')) b.setAttribute('aria-pressed', b.dataset.rf === f); });
  peindreRecherche();
}
async function ouvrirRecent(i) {
  const x = recents()[i]; if (!x) return;
  retenir(x);
  if (x.k === 'album') return ouvrirAlbum({ id: x.dz, nom: x.nom });
  if (x.k === 'titre') { const t = await dz('/track/' + x.dz).catch(() => null); if (!t?.id) return toast(_t("Ce titre n’est plus disponible."), { err: true });
    setQueue([{ ...fromDz(t), artists: [t.artist?.name || x.sous], why: _t("Dans tes recherches récentes") }], { ctx: { label: fr("Recherche · {0}", [x.nom]), world: 'accueil' }, autoplay: true }); }
}

// ---------------- petites aides ----------------
/** Hors classement mondial : son rang dans son pays d'après les auditeurs/mois (calculé par le robot sur toute la base),
 *  pour son premier pays, sinon le pays où il est le mieux classé. */
const rangPays = o => { const R = o.rangPays; if (!R) return null; const P0 = (o.pays || [])[0];
  const iso = P0 && R[P0] ? P0 : Object.keys(R).sort((a, b) => R[a][0] - R[b][0])[0]; if (!iso) return null;
  return ['n° ' + R[iso][0], `${drapeau(iso)} ${paysNom(iso)}`, iso]; };
// discographie (Deezer) façon Spotify : « Sorties populaires », « Albums », « Singles et EP » ; « Tout afficher » ouvre la liste complète
const DISC = { f: 'pop' };
const parDate = L => [...L].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
function discFiltre(cat, f) {
  if (f === 'album') return parDate(cat.filter(a => a.type === 'album'));
  if (f === 'single') return parDate(cat.filter(a => a.type === 'single' || a.type === 'ep'));
  return [...cat].filter(a => a.type !== 'compile').sort((a, b) => (b.fans ?? 0) - (a.fans ?? 0)).slice(0, 20);
}
const discChips = (f, cat) => `<div class="a-ord" role="group" aria-label="${_t("Discographie")}">${[['pop', _t("Sorties populaires")], ['album', _t("Albums")], ['single', _t("Singles et EP")]]
  .filter(([k]) => k === 'pop' || discFiltre(cat, k).length).map(([k, l]) => `<button type="button" data-disc="${k}" aria-pressed="${f === k}">${l}</button>`).join('')}</div>`;
const duree = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** Tes titres aimés de cet artiste : tes notes « J'aime » et tes titres likés sur Spotify (sans doublon). */
function likesDe(nom) {
  const k = norm(nom), vu = new Set(), out = [];
  const pousser = t => { const c = norm(t.title); if (!c || vu.has(c)) return; vu.add(c); out.push(t); };
  notesDe(nom).filter(e => e.r === 'like').sort((a, b) => (b.at || 0) - (a.at || 0)).forEach(e => pousser({ ...e, preview: e.preview || '' }));
  for (const l of R.likes || []) if ((l.artists || []).some(a => norm(a) === k)) pousser({ key: l.key, spUri: l.uri, title: l.title, artists: l.artists, spArtist: l.spArtist, cover: l.cover, year: l.year, preview: '' });
  return out;
}
const likesBtn = o => o.likes?.length ? `<div class="a-lkw"><button type="button" class="a-lk" data-lkall><i aria-hidden="true">♥</i><span>${tn(o.likes.length, 'Écouter ton titre liké', 'Écouter tes {n} titres likés')}</span></button></div>` : '<div class="a-lkw" hidden></div>';
const topsHtml = o => { const N = o.top?.length || 0; return N ? `<ol class="a-tops${plus || N <= 5 ? ' tous' : ''}">${o.top.map((t, i) => ligne(t, i, 'data-t')).join('')}</ol>${N > 5 ? `<button type="button" class="a-more" data-plus aria-expanded="${plus}">${plus ? _t("Moins de titres") : `${_t("Voir les {0} titres", [N])}`}</button>` : ''}`
  : `<p class="a-vide">${_t("Aucun titre jouable pour l’instant.{0}", [o.horsLigne ? (" " + _t("Le réseau ne répond pas.") + "") : ''])}</p>`; };
const albumsHtml = L => { const now = Date.now(); return L.map(a => { const neuf = a.date && now - new Date(a.date) < 45 * 864e5;
  return `<li><button type="button" data-ralbum="${esc(a.id)}" data-anom="${esc(a.nom)}" aria-label="${_t("{0} ({1}), voir l’album", [esc(a.nom), TYPE_S[a.type] || _t("Album")])}"><span class="cv" style="--h:${teinte(a.nom)}">${a.img ? `<img src="${esc(a.img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}${neuf ? `${_t("<em>Nouveau</em>")}` : ''}</span><b>${esc(a.nom)}</b><small>${esc([(a.date || '').slice(0, 4), TYPE_S[a.type] || ''].filter(Boolean).join(' · '))}</small></button></li>`; }).join(''); };
const drapeau = iso => /^[a-z]{2}$/i.test(iso || '') ? String.fromCodePoint(...[...iso.toUpperCase()].map(c => 127397 + c.charCodeAt(0))) : '';
let DN = null;
const paysNom = iso => { try { DN ||= new Intl.DisplayNames([LOC], { type: 'region' }); return DN.of(iso.toUpperCase()) || iso.toUpperCase(); } catch { return iso.toUpperCase(); } };
const teinte = s => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
const initiales = n => (String(n).match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map(w => [...w][0]).join('').toUpperCase();
const NOTE = { like: ['♥', _t("J’aime")], meh: ['≈', _t("Mitigé")], dislike: ['✕', _t("J’aime pas")] };
const moisAn = t => new Date(t).toLocaleDateString(LOC, { month: 'long', year: 'numeric' });
const dateC = s => s ? new Date(s).toLocaleDateString(LOC, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const noteDe = t => getRate(t)?.r || (isSpLiked(t) ? 'like' : null);
/** Tes notes sur les titres de cet artiste (toutes sources). */
const notesDe = nom => { const k = norm(nom); return Object.values(R.rates).filter(e => (e.artists || []).some(a => norm(a) === k)); };
const pl = (n, s, p = s + 's') => tn(n, `{n} ${s}`, `{n} ${p}`);

// ---------------- la couche ----------------
let sh = null, pile = [], cur = null, plus = false;
const ordi = () => matchMedia('(min-width:1100px)').matches;
function montrer(s, from) {
  // sur ordinateur, la fiche s'ouvre dans la colonne centrale : le rail et la platine restent utilisables
  s.dataset.lateral = ordi() ? '1' : ''; s.setAttribute('aria-modal', String(!ordi()));
  s.style.transform = ''; openLayer(s, from);
}
function couche() {
  if (sh) return sh;
  sh = document.createElement('section'); sh.className = 'sheet art-sh'; sh.hidden = true;
  sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-labelledby', 'artH');
  document.body.appendChild(sh);
  sh.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    // dans la discographie complète, la croix ramène à la fiche de l'artiste (pas hors de la fiche)
    if (b.hasAttribute('data-close') && cur?.vue === 'disco' && pile.length > 1) { pile.pop(); const p = pile.pop(); if (p) rouvrir(p); return; }
    if (b.hasAttribute('data-close')) return closeLayer(sh);
    if (b.hasAttribute('data-back')) { pile.pop(); const p = pile.pop(); if (p) rouvrir(p); return; }
    if (b.hasAttribute('data-suivre')) return basculerSuivi(cur, b);
    if (b.hasAttribute('data-cherche')) return ouvrirRecherche(b);
    if (b.hasAttribute('data-retry')) { const p = pile.pop(); return rouvrir(p || cur); }
    if (b.hasAttribute('data-ia-a')) { const on = !estIA({ artists: [cur.nom] }); signalerIA(cur.nom, on); toast(on ? `${_t("{0} est marqué comme musique IA : plus jamais proposé.", [cur.nom])}` : `${_t("{0} n’est plus marqué comme IA.", [cur.nom])}`); b.setAttribute('aria-pressed', on); b.textContent = on ? _t("Marqué IA · annuler") : _t("Musique générée par IA ?"); return; }
    if (b.dataset.rf) return filtrer(b.dataset.rf);
    if (b.hasAttribute('data-reff')) { store.set('app.recherches', []); return peindreRecherche(); }
    if (b.dataset.rrec != null) return ouvrirRecent(+b.dataset.rrec);
    if (b.dataset.rtitre != null) { const i = +b.dataset.rtitre, t = RS.titres[i]; if (!t) return;
      retenir({ k: 'titre', nom: t.title, sous: t.artists[0], img: t.cover, dz: String(t.dz) });
      return setQueue(RS.titres.slice(i), { ctx: { label: fr("Recherche · {0}", [RS.q]), world: 'accueil' }, autoplay: true }); }
    if (b.dataset.ralbum) { const a = [...RS.albums, ...(cur?.data?.albums || [])].find(x => x.id === b.dataset.ralbum);
      if (a && sh.dataset.etat === 'recherche') retenir({ k: 'album', nom: a.nom, sous: a.artiste, img: a.img, dz: a.id });
      return ouvrirAlbum({ id: b.dataset.ralbum, nom: b.dataset.anom || a?.nom || '' }, b); }
    if (b.dataset.rang) return ouvrirClassement(b.dataset.rang);
    if (b.hasAttribute('data-lkall')) return jouer('likes', 0);
    if (b.dataset.al != null) return jouer('album', +b.dataset.al);
    if (b.dataset.lk != null) return jouer('likes', +b.dataset.lk);
    if (b.hasAttribute('data-altout')) return jouer('album', 0);
    if (b.hasAttribute('data-alalea')) return jouer('album', 0, true);
    if (b.dataset.t != null) return jouer('top', +b.dataset.t);
    if (b.dataset.n != null) return jouer('notes', +b.dataset.n);
    if (b.hasAttribute('data-tout')) return jouer('top', 0);
    if (b.hasAttribute('data-alea')) return jouer('top', 0, true);
    if (b.dataset.disc) { DISC.f = b.dataset.disc; return peindreDisco(cur?.data || {}); }
    if (b.hasAttribute('data-toutdisco')) return ouvrirDisco(cur?.data);
    if (b.dataset.ddf) { DT.f = b.dataset.ddf; sh.querySelectorAll('[data-ddf]').forEach(x => x.setAttribute('aria-pressed', x === b)); const c = sh.querySelector('.dd-c'); if (c) { c.innerHTML = discoBlocs(cur.data.cat); observerDisco(sh, cur.g); } return; }
    if (b.dataset.dplay) return jouerDisco(b.dataset.dplay);
    if (b.dataset.dt) { const [id, i] = b.dataset.dt.split(':'); return jouerDisco(id, +i); }
    if (b.hasAttribute('data-plus')) { plus = !plus; sh.querySelector('.a-tops')?.classList.toggle('tous', plus); b.setAttribute('aria-expanded', plus); b.textContent = plus ? _t("Moins de titres") : `${_t("Voir les {0} titres", [cur.data.top.length])}`; return; }
    if (b.dataset.aller) return aller(b.dataset.aller);
    const p = b.closest('[data-proche]'); if (p) return ouvrir({ nom: p.dataset.proche, spId: p.dataset.sp || null });
  });
  // la barre prend un fond (et le nom) une fois la photo passée
  sh.addEventListener('scroll', () => { sh.classList.toggle('scrolled', sh.scrollTop > (ordi() ? 40 : 170)); }, { passive: true });
  // focus piégé : Tab tourne dans la fiche (sur ordinateur, rail et platine restent accessibles à la souris)
  sh.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const F = [...sh.querySelectorAll('button:not([disabled]),a[href],input,[tabindex="0"]')].filter(x => x.offsetParent !== null && !x.closest('[hidden]'));
    if (!F.length) return; const i = F.indexOf(document.activeElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); F[F.length - 1].focus(); } else if (!e.shiftKey && i === F.length - 1) { e.preventDefault(); F[0].focus(); }
  });
  glisser(sh);
  return sh;
}
/** Téléphone : glisser la fiche vers le bas (depuis le haut de la fiche) pour la fermer. */
function glisser(s) {
  let y0 = null, x0 = 0, dy = 0, t0 = 0, actif = false;
  const debut = (x, y, t) => { if (ordi() || s.scrollTop > 0 || t.closest('.a-rail, input')) return; y0 = y; x0 = x; dy = 0; t0 = performance.now(); actif = false; };
  const bouge = (x, y, e) => {
    if (y0 == null) return; dy = y - y0;
    if (!actif) { if (Math.abs(x - x0) > Math.abs(dy) || dy < 6) { if (dy < -4 || Math.abs(x - x0) > 10) y0 = null; return; } actif = true; s.classList.add('drag'); }
    if (e.cancelable) e.preventDefault();
    s.style.transform = `translateY(${Math.max(0, dy)}px)`;
  };
  const fin = () => {
    if (y0 == null) return; y0 = null; if (!actif) return; s.classList.remove('drag');
    const v = dy / Math.max(1, performance.now() - t0);
    if (dy > 120 || v > .6) { s.style.transform = ''; closeLayer(s); } else s.style.transform = '';
    setTimeout(() => { s.classList.remove('drag'); }, 0);
  };
  s.addEventListener('touchstart', e => debut(e.touches[0].clientX, e.touches[0].clientY, e.target), { passive: true });
  s.addEventListener('touchmove', e => bouge(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false });
  s.addEventListener('touchend', fin); s.addEventListener('touchcancel', fin);
  // souris / stylet : depuis la barre ou la photo seulement (sinon on gênerait la sélection)
  s.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' && e.target.closest('.a-bar, .a-hero') && !e.target.closest('button')) debut(e.clientX, e.clientY, e.target); });
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') bouge(e.clientX, e.clientY, e); });
  addEventListener('pointerup', e => { if (e.pointerType !== 'touch') fin(); });
}
function jouer(liste, i, alea = false) {
  const nom = cur?.data?.nom; if (!nom) return;
  const src = { notes: cur.data.notes, top: cur.data.top, album: cur.data.album, likes: cur.data.likes }[liste];
  const why = t => liste === 'notes' ? `${_t("{0} · dans tes notes", [nom])}` : liste === 'likes' ? `${_t("{0} · un titre que tu aimes", [nom])}` : liste === 'album' ? `${_t("{0} · l’album", [nom])}`
    : `${_t("{0} · titre phare{1}", [nom, t.ecoutes ? ' · ' + base.ecoutesTxt(t.ecoutes) + (" " + _t("d’écoutes") + "") : ''])}`;
  let L = (src || []).map(t => ({ ...t, world: t.world || 'accueil', why: t.why || why(t) }));
  if (!L.length) return;
  // le titre touché d'abord, puis la suite de la liste, puis le début : toute la liste s'enchaîne
  L = alea ? L.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]) : L.slice(i).concat(L.slice(0, i));
  const label = liste === 'album' ? fr("Album · {0}", [nom]) : liste === 'likes' ? fr("Artiste · {0} · tes likés", [nom]) : fr("Artiste · {0}{1}", [nom, alea ? " · aléatoire" : '']);
  setQueue(L, { ctx: { label, world: 'artiste' }, start: 0, autoplay: true });
}
function enCours() {
  if (!sh || sh.hidden) return;
  const k = current()?.key, it = current();
  for (const b of sh.querySelectorAll('.a-tr')) {
    const on = !!it && (b.dataset.key === k || (it.title && String(it.title).toLowerCase() === b.dataset.tn && (it.artists || []).some(a => norm(a) === norm(cur?.nom))));
    b.classList.toggle('joue', on); if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    b.classList.toggle('pause', on && !P.playing);
  }
}
function notesMaj() {
  if (!sh || sh.hidden || !cur?.data) return;
  for (const b of sh.querySelectorAll('.a-tr')) { const L = b.dataset.n != null ? cur.data.notes : b.dataset.al != null ? cur.data.album : b.dataset.lk != null ? cur.data.likes : cur.data.top, t = L?.[+(b.dataset.t ?? b.dataset.n ?? b.dataset.al ?? b.dataset.lk)]; const v = b.querySelector('.a-nt'); if (t && v) v.outerHTML = badge(noteDe(t)); }
  const m = sh.querySelector('.a-toi'); if (m) m.outerHTML = toiHtml(cur.data);
  if (cur.vue !== 'album' && cur.vue !== 'classement') { cur.data.likes = likesDe(cur.data.nom); const k = sh.querySelector('.a-lkw'); if (k) k.outerHTML = likesBtn(cur.data); }
}
const badge = r => r ? `<span class="a-nt ${r}" title="${NOTE[r][1]}"><i aria-hidden="true">${NOTE[r][0]}</i><em>${NOTE[r][1]}</em></span>` : '<span class="a-nt"></span>';
const avatar = (nom, img, cls = '') => img ? `<span class="a-av ${cls}"><img src="${esc(img)}" alt="" loading="lazy" onerror="this.remove()"><i aria-hidden="true">${esc(initiales(nom))}</i></span>` : `<span class="a-av ${cls}" style="--h:${teinte(nom)}"><i aria-hidden="true">${esc(initiales(nom))}</i></span>`;
function ligne(t, i, attr) {
  const r = noteDe(t), meta = attr === 'data-al' ? esc([(t.artists || []).join(', '), t.duree ? duree(t.duree) : ''].filter(Boolean).join(' · '))
    : [t.ecoutes ? base.ecoutesTxt(t.ecoutes) + (" " + _t("d’écoutes") + "") : '', t.year || ''].filter(Boolean).join(' · ') || esc([(t.artists || []).join(', '), t.albNom || ''].filter(Boolean).join(' · '));
  return `<li><button type="button" class="a-tr" ${attr}="${i}" data-key="${esc(t.key || '')}" data-tn="${esc(String(t.title || '').toLowerCase())}" aria-label="${_t("Écouter {0}{1}", [esc(t.title), r ? ' (' + NOTE[r][1].toLowerCase() + ')' : ''])}">
    <span class="rk" aria-hidden="true">${i + 1}</span><span class="cv" style="--h:${teinte(t.title || '')}">${t.cover ? `<img src="${esc(t.cover)}" alt="" loading="lazy" onerror="this.remove()">` : ''}<i class="pl" aria-hidden="true">${PL}</i><i class="eq" aria-hidden="true"><b></b><b></b><b></b></i></span>
    <span class="tt"><b>${esc(t.title)}</b><small>${meta}</small></span>${badge(r)}</button></li>`;
}
function toiHtml(o) {
  const N = notesDe(o.nom), c = { like: 0, meh: 0, dislike: 0 }; for (const e of N) if (c[e.r] != null) c[e.r]++;
  const k = suivi({ nom: o.nom, dzId: o.fiche?.deezer_artiste }), f = k ? R.follows[k] : null;
  const bits = [c.like ? `<span class="like">♥ ${pl(c.like, 'titre aimé', 'titres aimés')}</span>` : '', c.meh ? `<span>≈ ${pl(c.meh, 'mitigé', 'mitigés')}</span>` : '', c.dislike ? `<span>✕ ${pl(c.dislike, 'pas aimé', 'pas aimés')}</span>` : '',
    f?.at ? `<span>${_t("suivi depuis {0}", [moisAn(f.at)])}</span>` : ''].filter(Boolean);
  return bits.length ? `<p class="a-toi">${_t("<b>Toi &amp; {0}</b>{1}", [esc(o.nom), bits.join('')])}</p>` : '<p class="a-toi vide" hidden></p>';
}
function html(o) {
  const nom = o.nom, P0 = (o.pays || [])[0];
  const annees = o.debut ? (o.fin && o.fin < new Date().getFullYear() - 1 ? `${o.debut}–${o.fin}` : `depuis ${o.debut}`) : '';
  const tend = o.tendance === 1 ? `<span class="up">${_t("▲ en hausse")}</span>` : o.tendance === -1 ? `<span class="dn">${_t("▼ en baisse")}</span>` : '';
  const meta = [P0 ? `<span>${drapeau(P0)} ${esc(paysNom(P0))}</span>` : '', annees ? `<span>${annees}</span>` : '', tend].filter(Boolean).join('<i aria-hidden="true">·</i>');
  const chiffres = [o.auditeurs != null ? [court(o.auditeurs), _t("auditeurs/mois")] : null, o.abonnes != null ? [court(o.abonnes), o.src === 'deezer' ? 'fans' : _t("abonnés")] : null, o.rang ? ['n° ' + o.rang, _t("mondial"), 'monde'] : rangPays(o)].filter(Boolean);
  const N = o.top?.length || 0, k = suivi({ nom, dzId: o.fiche?.deezer_artiste });
  const ia = estIA({ artists: [nom] });
  const autres = o.notes || [];
  return `${barre(nom)}
  <div class="a-grid">
  <header class="a-hero${o.image ? '' : ' sans'}" style="--h:${teinte(nom)}">
    <div class="a-ph">${o.image ? `<img src="${esc(o.image)}" alt="" onerror="this.parentNode.parentNode.classList.add('sans');this.remove()">` : ''}<i aria-hidden="true">${esc(initiales(nom))}</i></div>
    <div class="a-id"><p class="a-k">${_t("Fiche artiste")}</p><h2 id="artH">${esc(nom)}</h2>${meta ? `<p class="a-m">${meta}</p>` : ''}</div>
  </header>
  <div class="a-side">
    <div class="a-act">
      ${N ? `<button type="button" class="a-play" data-tout>${PL}<span>${_t("Écouter")}</span></button><button type="button" class="a-alea" data-alea aria-label="${_t("Lecture aléatoire des titres de {0}", [esc(nom)])}" title="${_t("Lecture aléatoire")}">${ALEA}</button>` : ''}
      ${boutonSuivre({ nom, dzId: o.fiche?.deezer_artiste }, 'big')}
    </div>
    <p class="a-fh">${k ? _t("Ses sorties arrivent dans Aujourd’hui.") : _t("Suis-le pour recevoir ses sorties dans Aujourd’hui.")}</p>
    ${chiffres.length ? `<dl class="a-num">${chiffres.map(([v, l, rg]) => `<div><dt>${String(l).replace('/', '/<wbr>')}</dt><dd>${rg ? `<button type="button" class="a-rg" data-rang="${esc(rg)}" aria-label="${_t("{0} {1} : voir le classement", [v, esc(l)])}">${v}<i aria-hidden="true">›</i></button>` : v}</dd></div>`).join('')}</dl>` : ''}
    ${toiHtml(o)}
    ${likesBtn(o)}
  </div>
  <div class="a-main">
    <section class="a-sec a-tsec" aria-labelledby="artT"><h3 id="artT">${_t("Titres populaires")}</h3>${topsHtml(o)}</section>
    ${autres.length ? `<section class="a-sec" aria-labelledby="artN"><h3 id="artN">${_t("Aussi dans tes notes")}</h3><ol class="a-tops tous a-nts">${autres.map((t, i) => ligne(t, i, 'data-n')).join('')}</ol></section>` : ''}
    <section class="a-sec a-disco" aria-labelledby="artS" ${o.sorties?.length ? '' : 'hidden'}><div class="a-sh"><h3 id="artS">${_t("Discographie")}</h3><button type="button" class="a-tout" data-toutdisco hidden>${_t("Tout afficher")}</button></div>
      <div class="a-dch"></div><ul class="a-rail a-srt a-alb">${sortiesHtml(o.sorties || [])}</ul></section>
    <section class="a-sec a-orig" aria-labelledby="artO" hidden><h3 id="artO">${_t("D’où vient {0}", [esc(nom)])}</h3><div class="a-dest"></div>${o.villes?.length ? `<p class="a-vil">${_t("Écouté surtout à {0}{1}.", [o.villes.slice(0, 3).map(v => `<b>${esc(v[0])}</b>`).join(', '), o.classements?.length ? ` ${_t("· dans le Top 50 du jour de {0}", [pl(o.classements.length, 'pays')])}` : ''])}</p>` : ''}</section>
    ${o.proches?.length ? `<section class="a-sec" aria-labelledby="artP"><h3 id="artP">${_t("Artistes proches")}</h3><ul class="a-rail a-prc">${o.proches.map(p => `<li><button type="button" data-proche="${esc(p.nom)}" ${p.id ? `data-sp="${esc(p.id)}"` : ''} aria-label="${_t("Fiche de {0}", [esc(p.nom)])}">${avatar(p.nom, p.img)}<span>${esc(p.nom)}</span></button></li>`).join('')}</ul></section>` : ''}
    <footer class="a-ft"><span>${_t("Source : {0}{1}.", [o.src === 'base' ? _t("base Spotify de Sillons") : o.src === 'compact' ? _t("réseau d’artistes de Sillons") : o.src === 'deezer' ? _t("catalogue d’écoute") : '—', o.spDisco ? (" " + _t("· discographie Spotify") + "") : ''])}</span><button type="button" class="ia-a" data-ia-a aria-pressed="${ia}">${ia ? _t("Marqué IA · annuler") : _t("Musique générée par IA ?")}</button></footer>
  </div></div>`;
}
const TYPE_S = { album: _t("Album"), single: _t("Single"), ep: 'EP', compilation: _t("Compilation"), appears_on: _t("Participation") };
function sortiesHtml(L) {
  const now = Date.now();
  return L.map(s => { const neuf = s.date && now - new Date(s.date) < 45 * 864e5, href = s.uri?.startsWith('spotify:album:') ? 'https://open.spotify.com/album/' + s.uri.split(':').pop() : s.lien || '';
    const inner = `<span class="cv" style="--h:${teinte(s.nom || '')}">${s.pochette ? `<img src="${esc(big(s.pochette))}" alt="" loading="lazy" onerror="this.remove()">` : ''}${neuf ? `${_t("<em>Nouveau</em>")}` : ''}</span><b>${esc(s.nom)}</b><small>${TYPE_S[s.type] || esc(s.type || '')}${s.date ? ' · ' + (neuf ? dateC(s.date) : String(s.date).slice(0, 4)) : ''}</small>`;
    return `<li>${href ? `<a href="${esc(href)}" target="_blank" rel="noopener" aria-label="${_t("{0} ({1}), ouvrir sur Spotify", [esc(s.nom), TYPE_S[s.type] || 'sortie'])}">${inner}</a>` : `<div>${inner}</div>`}</li>`; }).join('');
}
function squelette(a) {
  return `${barre(a.nom)}<div class="a-grid ld" aria-busy="true"><header class="a-hero sans" style="--h:${teinte(a.nom)}"><div class="a-ph"><i aria-hidden="true">${esc(initiales(a.nom))}</i></div><div class="a-id"><p class="a-k">${_t("Fiche artiste")}</p><h2 id="artH">${esc(a.nom)}</h2><p class="a-m"><span class="a-sk w40"></span></p></div></header>
    <div class="a-side"><div class="a-act"><span class="a-sk btn"></span><span class="a-sk btn"></span></div><p class="sr" role="status">${_t("Chargement de la fiche…")}</p></div>
    <div class="a-main"><section class="a-sec"><h3>${_t("Titres populaires")}</h3>${'<div class="a-sk row"></div>'.repeat(5)}</section></div></div>`;
}
/** Ailleurs (station du pays) et Hier (pays × année des débuts) : liens seulement s'ils mènent quelque part. */
async function origines(o, g) {
  const P0 = (o.pays || [])[0]; if (!P0) return;
  const [ai, hi] = await Promise.all([base.ailleursIndex().catch(() => null), base.hierIndex().catch(() => null)]);
  if (cur?.g !== g) return;
  const out = [], pa = ai?.pays?.[P0], ph = hi?.pays?.[P0], an = o.debut ? Math.max(1950, Math.min(new Date().getFullYear(), o.debut)) : null;
  if (pa) out.push(`<button type="button" class="a-og a-og-ail" data-aller="ailleurs"><small>${_t("Ailleurs · par avion")}</small>${_t("<b>{0} Embarquer pour {1}</b>", [drapeau(P0), esc(pa.nom || paysNom(P0))])}<span>${_t("La station du pays, ses titres du moment")}</span></button>`);
  if (ph && an) out.push(`<button type="button" class="a-og a-og-hier" data-aller="hier"><small>${_t("Hier · le disque du temps")}</small>${_t("<b>Remonter en {0}</b>", [an])}<span>${_t("{0}, l’année de ses débuts", [esc(ph.nom || paysNom(P0))])}</span></button>`);
  const s = sh?.querySelector('.a-orig'); if (!s || !out.length && !s.querySelector('.a-vil')) return;
  s.querySelector('.a-dest').innerHTML = out.join(''); s.hidden = false;
  cur.aller = { iso: P0, q: ph?.wikidata || pa?.wikidata || null, annee: an };
}
function aller(monde) {
  const d = cur?.aller; if (!d) return;
  closeLayer(sh);
  const go = () => emit('aller', { monde, ...d });
  if (document.body.dataset.route === monde) return go();
  const off = on('monde-pret', r => { off(); if (r === monde) setTimeout(go, 0); });   // le monde peut se charger à la demande
  location.hash = '#/' + monde;
}
/** Proches sans photo : celles des fiches déjà chargées (aucun fichier en plus). */
async function photosProches(o, g) {
  // règle : toujours une photo. 1) base d'artistes du robot (tous les seaux utiles), 2) Spotify si relié, 3) Deezer par le nom
  const L = o.proches || [], poser = p => { const b = sh?.querySelector(`[data-proche="${CSS.escape(p.nom)}"] .a-av`); if (b) b.outerHTML = avatar(p.nom, p.img); };
  const ids = L.filter(p => !p.img && p.id).map(p => p.id);
  if (ids.length) {
    const m = await base.artistes(ids, { maxSeaux: 16 }).catch(() => null);
    if (cur?.g !== g) return;
    for (const p of L) { const f = m?.get(p.id); if (!p.img && f?.image) { p.img = f.image; poser(p); } }
  }
  const sp = L.filter(p => !p.img && p.id && /^[0-9A-Za-z]{22}$/.test(p.id));
  if (sp.length && spOn()) for (let i = 0; i < sp.length; i += 50) {
    const j = await spApi('/artists?ids=' + sp.slice(i, i + 50).map(p => p.id).join(',')).catch(() => null);
    if (cur?.g !== g) return;
    for (const x of j?.artists || []) { const p = x && sp.find(q => q.id === x.id), u = x?.images?.at(-2)?.url || x?.images?.[0]?.url; if (p && u) { p.img = u; poser(p); } }
  }
  const reste = L.filter(p => !p.img);
  for (let i = 0; i < reste.length; i += 6) await Promise.all(reste.slice(i, i + 6).map(async p => {
    const r = await dz('/search/artist?limit=5&q=' + encodeURIComponent(p.nom)).catch(() => null);
    const x = (r?.data || []).find(d => norm(d.name) === norm(p.nom)), u = x?.picture_medium;
    if (u && !/\/artist\/\/|images\/artist\/\//.test(u) && cur?.g === g) { p.img = u; poser(p); }
  }));
}
/** Spotify connecté : photo manquante et discographie (albums et singles, les plus récents d'abord). */
async function spotify(o, g) {
  if (!spOn() || !o.spId) return;
  const [ar, al] = await Promise.all([o.image ? null : spApi(`/artists/${o.spId}`).catch(() => null), spApi(`/artists/${o.spId}/albums?include_groups=album,single&limit=20`).catch(() => null)]);
  if (cur?.g !== g || !sh) return;
  const img = ar?.images?.[0]?.url;
  if (img && !o.image) { o.image = img; const h = sh.querySelector('.a-hero'); if (h) { h.classList.remove('sans'); h.querySelector('.a-ph').insertAdjacentHTML('afterbegin', `<img src="${esc(img)}" alt="">`); } }
  const L = (al?.items || []).map(x => ({ nom: x.name, type: x.album_type, date: x.release_date, pochette: x.images?.[1]?.url || x.images?.[0]?.url, uri: x.uri }));
  if (L.length) {
    const vu = new Set(); o.sorties = L.sort((a, b) => String(b.date).localeCompare(String(a.date))).filter(x => { const k = norm(x.nom); if (vu.has(k)) return false; vu.add(k); return true; }).slice(0, 12); o.spDisco = true;
    const s = sh.querySelector('.a-disco'); if (s && !o.cat?.length) { s.querySelector('ul').innerHTML = sortiesHtml(o.sorties); s.hidden = false; }
  }
}
/** Ouvre le profil d'un artiste : { nom, spId?, dzTrack? }. */
export async function ouvrir(a, from) {
  if (!a?.nom) return;
  const s = couche(), g = Symbol(), neuf = s.hidden;
  if (neuf) pile = [];
  cur = { ...a, vue: 'artiste', g }; pile.push({ vue: 'artiste', nom: a.nom, spId: a.spId || null, dzTrack: a.dzTrack || null }); if (pile.length > 12) pile.shift();
  plus = false; s.dataset.etat = 'charge';
  s.innerHTML = squelette(a); s.classList.remove('scrolled');
  if (neuf) montrer(s, from); else s.querySelector('[data-close]')?.focus({ preventScroll: true });
  s.scrollTop = 0;
  setTimeout(() => { if (cur?.g === g && s.dataset.etat === 'charge') s.querySelector('.a-side')?.insertAdjacentHTML('beforeend', `<p class="a-lent" role="status">${_t("Le réseau est lent, la fiche arrive…")}</p>`); }, 5000);
  const o = await charger(a).catch(e => { console.warn('[artiste]', e); return null; });
  if (cur.g !== g || s.hidden) return;
  if (!o || (!o.top?.length && !o.fiche && o.src == null)) {
    const err = !o || o.horsLigne;
    s.dataset.etat = 'vide';
    s.querySelector('.a-main').innerHTML = `<div class="a-err" role="status"><b>${err ? _t("La fiche ne répond pas") : `${_t("On ne connaît pas encore {0}", [esc(a.nom)])}`}</b><p>${err ? _t("Le réseau semble coupé. Réessaie dans un instant.") : _t("Ni la base de Sillons ni le catalogue d’écoute n’ont de titre à son nom. Vérifie l’orthographe ou cherche-le.")}</p>${err ? `<button type="button" class="a-play" data-retry>${_t("Réessayer")}</button>` : `<button type="button" class="a-play" data-cherche>${_t("Chercher un artiste")}</button>`}</div>`;
    s.querySelector('.a-grid')?.removeAttribute('aria-busy'); s.querySelector('.a-side').innerHTML = ''; s.querySelector('.a-m')?.remove();
    return;
  }
  const kt = new Set((o.top || []).map(t => norm(t.title)));
  o.notes = notesDe(o.nom).filter(e => !kt.has(norm(e.title))).sort((x, y) => ({ like: 0, meh: 1, dislike: 2 }[x.r] - { like: 0, meh: 1, dislike: 2 }[y.r]) || (y.at || 0) - (x.at || 0)).slice(0, 6).map(e => ({ ...e, preview: e.preview || '' }));
  o.likes = likesDe(o.nom);
  cur.data = o; cur.spId = o.spId; cur.fiche = o.fiche; cur.nom = o.nom; if (o.fiche?.deezer_artiste) cur.dzId = o.fiche.deezer_artiste;
  pile[pile.length - 1].nom = o.nom; pile[pile.length - 1].spId = o.spId;
  s.dataset.etat = 'ok';
  const f = document.activeElement && s.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
  s.innerHTML = html(o);
  (f && [...s.querySelectorAll('.a-bar [aria-label]')].find(x => x.getAttribute('aria-label') === f) || s.querySelector('[data-close]'))?.focus({ preventScroll: true });
  enCours();
  origines(o, g); photosProches(o, g); spotify(o, g); deezerPlus(o, g);
}
/** Catalogue d'écoute : jusqu'à 50 titres populaires (après ceux de la base) et les albums, du plus écouté au moins écouté. */
async function deezerPlus(o, g) {
  const d = await dzArtiste({ nom: o.nom, fiche: o.fiche, dzId: o.fiche?.deezer_artiste, dzA: cur?.dzA }).catch(() => null);
  if (!d || cur?.g !== g) return;
  const [top, al] = await Promise.all([dz(`/artist/${d.id}/top?limit=50`).catch(() => null), dz(`/artist/${d.id}/albums?limit=100`).catch(() => null)]);
  if (cur?.g !== g || !sh) return;
  const vu = new Set((o.top || []).map(t => norm(base.titreLisible(t.title))));
  const plusT = (top?.data || []).filter(t => { const k = norm(base.titreLisible(t.title)); if (vu.has(k)) return false; vu.add(k); return true; })
    .map(t => ({ ...fromDz(t), artists: [t.artist?.name || o.nom], albNom: t.album?.title || '' }));
  if (plusT.length && (o.top || []).length < 50) {
    o.top = (o.top || []).concat(plusT).slice(0, 50);
    const sec = sh.querySelector('.a-tsec'); if (sec) { sec.innerHTML = `<h3 id="artT">${_t("Titres populaires")}</h3>${topsHtml(o)}`; enCours(); }
  }
  // catalogue complet (albums, EP, singles, compilations) ; un même titre en plusieurs éditions : on garde la plus écoutée
  const best = new Map();
  (al?.data || []).forEach((a, i) => {
    const x = { id: String(a.id), nom: a.title, img: a.cover_medium || '', type: ['album', 'ep', 'single', 'compile'].includes(a.record_type) ? a.record_type : 'album', date: a.release_date || '', fans: a.fans ?? -i, artiste: o.nom };
    const k = x.type + '|' + norm(x.nom.replace(/\s*[\(\[].*$/, '')), y = best.get(k); if (!y || (x.fans ?? 0) > (y.fans ?? 0)) best.set(k, x);
  });
  o.cat = parDate([...best.values()]);
  peindreDisco(o);
}
function peindreDisco(o) {
  const s = sh?.querySelector('.a-disco'); if (!s || !o.cat?.length) return;
  if (!discFiltre(o.cat, DISC.f).length) DISC.f = 'pop';
  s.querySelector('.a-dch').innerHTML = discChips(DISC.f, o.cat);
  s.querySelector('ul').innerHTML = albumsHtml(discFiltre(o.cat, DISC.f));
  s.querySelector('[data-toutdisco]').hidden = false; s.hidden = false;
}

// ---------------- discographie complète (« Tout afficher ») ----------------
const DT = { f: 'tout' };
function discoBlocs(cat) {
  const L = DT.f === 'album' ? cat.filter(a => a.type === 'album') : DT.f === 'single' ? cat.filter(a => a.type === 'single' || a.type === 'ep') : cat;
  return parDate(L).map(a => `<section class="dd-b" data-dalb="${esc(a.id)}"><header><span class="cv" style="--h:${teinte(a.nom)}">${a.img ? `<img src="${esc(a.img)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>
    <div><h3><button type="button" class="dd-t" data-ralbum="${esc(a.id)}" data-anom="${esc(a.nom)}">${esc(a.nom)}</button></h3><p>${esc([TYPE_S[a.type] || _t("Album"), (a.date || '').slice(0, 4)].filter(Boolean).join(' · '))}<span class="dd-n"></span></p>
    <button type="button" class="a-play dd-p" data-dplay="${esc(a.id)}" aria-label="${_t("Écouter {0}", [esc(a.nom)])}">${PL}</button></div></header>
    <ol class="a-tops tous dd-l" aria-busy="true"><li class="a-sk row"></li><li class="a-sk row"></li></ol></section>`).join('') || `<p class="a-vide">${_t("Rien dans cette catégorie.")}</p>`;
}
/** Liste complète, de la plus récente à la plus ancienne, chaque sortie avec ses titres (chargés en arrivant à l'écran). */
export function ouvrirDisco(d) {
  if (!d?.cat?.length) return;
  const s = couche(), g = Symbol(), titre = _t("Discographie · {0}", [d.nom]);
  cur = { vue: 'disco', nom: d.nom, g, data: { nom: d.nom, cat: d.cat, pistes: {} } }; pile.push({ vue: 'disco', nom: d.nom, cat: d.cat }); if (pile.length > 12) pile.shift();
  s.dataset.etat = 'ok'; s.classList.remove('scrolled'); s.scrollTop = 0;
  const F = [['tout', _t("Tout")], ['album', _t("Albums")], ['single', _t("Singles et EP")]];
  s.innerHTML = `${barre(titre)}<div class="a-ddv"><p class="a-k">${_t("Discographie")}</p><h2 id="artH">${esc(d.nom)}</h2>
    <div class="a-ord dd-f" role="group" aria-label="${_t("Filtrer")}">${F.map(([k, l]) => `<button type="button" data-ddf="${k}" aria-pressed="${DT.f === k}">${l}</button>`).join('')}<span class="dd-o">${_t("Date de sortie")} ↓</span></div>
    <div class="dd-c">${discoBlocs(d.cat)}</div></div>`;
  { const x = $('[data-close]', s); if (x) x.setAttribute('aria-label', _t("Revenir à {0}", [d.nom])); }
  s.querySelector('[data-close]')?.focus({ preventScroll: true });
  observerDisco(s, g);
}
function observerDisco(s, g) {
  const io = new IntersectionObserver(E => E.forEach(e => { if (!e.isIntersecting) return; io.unobserve(e.target); chargerPistes(e.target, g); }), { root: s, rootMargin: '400px 0px' });
  s.querySelectorAll('.dd-b').forEach(b => io.observe(b));
}
async function pistesAlbum(id) {
  if (cur?.data?.pistes?.[id]) return cur.data.pistes[id];
  const d = await dz('/album/' + id).catch(() => null); if (!d?.id) return [];
  const T = (d.tracks?.data || []).map(t => ({ ...fromDz({ ...t, album: { id: d.id, cover_medium: d.cover_medium } }), artists: [t.artist?.name || d.artist?.name || ''], duree: t.duration || 0, albNom: d.title }));
  if (cur?.data?.pistes) cur.data.pistes[id] = T; return T;
}
async function chargerPistes(b, g) {
  const id = b.dataset.dalb, T = await pistesAlbum(id); if (cur?.g !== g) return;
  const ol = b.querySelector('.dd-l'); ol.removeAttribute('aria-busy');
  ol.innerHTML = T.length ? T.map((t, i) => ligne(t, i, `data-dt="${id}:${i}" data-al`).replace(' data-al="' + i + '"', '')).join('') : `<li class="a-vide">${_t("Aucun titre jouable.")}</li>`;
  const n = b.querySelector('.dd-n'); if (n && T.length) n.textContent = ' · ' + tn(T.length, '{n} titre', '{n} titres');
  enCours();
}
async function jouerDisco(id, i = 0) {
  const T = await pistesAlbum(id); if (!T.length) return toast(_t("Aucun titre jouable."), { err: true });
  const a = cur?.data?.cat?.find(x => x.id === id);
  setQueue(T.slice(i).map(t => ({ ...t, world: 'artiste', why: `${_t("{0} · l’album", [a?.nom || t.albNom])}` })), { ctx: { label: fr("Album · {0}", [a?.nom || T[0].albNom]), world: 'artiste' }, start: 0, autoplay: true });
}

// ---------------- vue album ----------------
/** Ouvre un album (id Deezer) dans la couche : pochette, titres, écoute. */
export async function ouvrirAlbum(a, from) {
  if (!a?.id) return;
  const s = couche(), g = Symbol(), neuf = s.hidden;
  if (neuf) pile = [];
  cur = { vue: 'album', id: a.id, nom: a.nom || '', g }; pile.push({ vue: 'album', id: a.id, nom: a.nom || _t("Album") }); if (pile.length > 12) pile.shift();
  s.dataset.etat = 'charge'; s.classList.remove('scrolled');
  s.innerHTML = `${barre(a.nom)}<div class="a-albv ld" aria-busy="true"><header class="al-hero"><span class="al-cv a-sk"></span><div><p class="a-k">${_t("Album")}</p><h2 id="artH">${esc(a.nom || '')}</h2></div></header><p class="sr" role="status">${_t("Chargement de l’album…")}</p>${'<div class="a-sk row"></div>'.repeat(6)}</div>`;
  if (neuf) montrer(s, from); else s.querySelector('[data-close]')?.focus({ preventScroll: true });
  s.scrollTop = 0;
  const d = await dz('/album/' + a.id).catch(() => null);
  if (cur?.g !== g || s.hidden) return;
  if (!d?.id) { s.dataset.etat = 'vide'; s.querySelector('.a-albv').outerHTML = `<div class="a-err" role="status"><b>${_t("L’album ne répond pas")}</b><p>${_t("Réessaie dans un instant.")}</p><button type="button" class="a-more" data-retry>${_t("Réessayer")}</button></div>`; return; }
  const art = d.artist?.name || '', cv = d.cover_xl || d.cover_big || d.cover_medium || '';
  const T = (d.tracks?.data || []).map(t => ({ ...fromDz({ ...t, album: { id: d.id, cover_medium: d.cover_medium } }), artists: [t.artist?.name || art], duree: t.duration || 0, albNom: d.title }));
  cur.data = { nom: d.title, album: T }; cur.nom = d.title; pile[pile.length - 1].nom = d.title;
  const tot = T.reduce((n, t) => n + (t.duree || 0), 0), an = (d.release_date || '').slice(0, 4);
  const meta = [TYPE_S[d.record_type] || _t("Album"), an, tn(T.length, '{n} titre', '{n} titres'), tot ? `${Math.round(tot / 60)} min` : ''].filter(Boolean).join(' · ');
  s.dataset.etat = 'ok';
  s.innerHTML = `${barre(d.title)}<div class="a-albv">
    <header class="al-hero"><span class="al-cv" style="--h:${teinte(d.title)}">${cv ? `<img src="${esc(cv)}" alt="" onerror="this.remove()">` : ''}</span>
      <div><p class="a-k">${esc(meta)}</p><h2 id="artH">${esc(d.title)}</h2>${art ? `<p class="al-art">${lienArtiste(art, { cls: 'al-a' })}</p>` : ''}</div></header>
    ${T.length ? `<div class="a-act"><button type="button" class="a-play" data-altout>${PL}<span>${_t("Écouter")}</span></button><button type="button" class="a-alea" data-alalea aria-label="${_t("Lecture aléatoire de l’album")}" title="${_t("Lecture aléatoire")}">${ALEA}</button></div>
    <ol class="a-tops tous al-t">${T.map((t, i) => ligne(t, i, 'data-al')).join('')}</ol>` : `<p class="a-vide">${_t("Aucun titre jouable dans cet album.")}</p>`}
    ${d.label ? `<p class="al-lab">${esc(d.label)}${d.release_date ? ' · ' + esc(dateC(d.release_date)) : ''}</p>` : ''}
  </div>`;
  s.querySelector('[data-close]')?.focus({ preventScroll: true });
  enCours();
}

// ---------------- vue classement ----------------
/** Le classement où figure l'artiste ouvert : monde (rang Spotify) ou pays (auditeurs/mois). Fichiers du robot. */
async function ouvrirClassement(cle, moi = cur?.data ? { id: cur.data.spId, nom: cur.data.nom, img: cur.data.image, aud: cur.data.auditeurs, rang: cle === 'monde' ? cur.data.rang : cur.data.rangPays?.[cle]?.[0] } : null) {
  const s = couche(), g = Symbol();
  const titre = cle === 'monde' ? _t("Classement mondial") : `${_t("Classement · {0}", [paysNom(cle)])}`;
  cur = { vue: 'classement', cle, moi, nom: titre, g }; pile.push({ vue: 'classement', cle, moi, nom: titre }); if (pile.length > 12) pile.shift();
  s.dataset.etat = 'charge'; s.classList.remove('scrolled');
  s.innerHTML = `${barre(titre)}<div class="a-clv" aria-busy="true"><p class="a-k">${cle === 'monde' ? '🌍' : drapeau(cle)} ${_t("Classement")}</p><h2 id="artH">${esc(titre)}</h2><p class="sr" role="status">${_t("Chargement du classement…")}</p>${'<div class="a-sk row"></div>'.repeat(8)}</div>`;
  s.scrollTop = 0; s.querySelector('[data-close]')?.focus({ preventScroll: true });
  const d = await base.safe(`artistes/classements/${cle}.json`);
  if (cur?.g !== g || s.hidden) return;
  const sub = cle === 'monde' ? _t("Les artistes les plus écoutés sur Spotify dans le monde, selon Spotify.") : _t("Les artistes de ce pays, classés par auditeurs mensuels sur Spotify.");
  if (!d?.artistes?.length) { s.dataset.etat = 'vide'; s.querySelector('.a-clv').innerHTML = `<p class="a-k">${_t("Classement")}</p><h2 id="artH">${esc(titre)}</h2><p class="a-vide">${_t("La liste complète arrive avec la prochaine mise à jour de la base de Sillons. Reviens un peu plus tard.")}</p>`; return; }
  const ligneC = ([id, nom, img, aud, rang], estMoi) => `<li${estMoi ? ' class="moi" aria-current="true"' : ''}><button type="button" data-proche="${esc(nom)}" data-sp="${esc(id)}" aria-label="${_t("N° {0}, {1} : voir la fiche", [rang, esc(nom)])}"><span class="cr">${rang}</span>${avatar(nom, img)}<span class="cn"><b>${esc(nom)}</b>${aud ? `<small>${court(aud)} ${_t("auditeurs/mois")}</small>` : ''}</span></button></li>`;
  const dedans = moi && d.artistes.some(x => x[0] === moi.id);
  const queue = moi && !dedans && moi.rang ? `<li class="sep" aria-hidden="true">⋯</li>${ligneC([moi.id || '', moi.nom, moi.img || '', moi.aud, moi.rang], true)}` : '';
  s.dataset.etat = 'ok';
  s.querySelector('.a-clv').outerHTML = `<div class="a-clv"><p class="a-k">${cle === 'monde' ? '🌍' : drapeau(cle)} ${_t("Classement")}</p><h2 id="artH">${esc(titre)}</h2><p class="sub">${sub} ${d.total ? tn(d.total, '{n} artiste classé.', '{n} artistes classés.') : ''}</p>
    <ol class="cl-l">${d.artistes.map(x => ligneC(x, moi && x[0] === moi.id)).join('')}${queue}</ol></div>`;
  const m = s.querySelector('.cl-l .moi'); if (m) requestAnimationFrame(() => m.scrollIntoView({ block: 'center' }));
}
/** Revenir à une vue de la pile (fiche, album, classement). */
function rouvrir(p) { if (!p) return; if (p.vue === 'disco') return ouvrirDisco(p); if (p.vue === 'recherche') return ouvrirRecherche(null, true); if (p.vue === 'album') return ouvrirAlbum(p); if (p.vue === 'classement') return ouvrirClassement(p.cle, p.moi); return ouvrir(p); }
on('follows', () => { if (sh && !sh.hidden && cur?.data) { const b = sh.querySelector('[data-suivre]'); if (b) b.outerHTML = boutonSuivre(cur, 'big'); const h = sh.querySelector('.a-fh'); if (h) h.textContent = suivi(cur) ? _t("Ses sorties arrivent dans Aujourd’hui.") : _t("Suis-le pour recevoir ses sorties dans Aujourd’hui."); notesMaj(); } });
on('rates', notesMaj);
on('player', enCours);
on('route', () => { if (sh && !sh.hidden) closeLayer(sh); });

/** Un nom d'artiste qu'on peut toucher. */
/** Texte d'une raison (« Proche de X », « Parce que tu aimes A et B ») où les artistes cités deviennent des liens vers leur fiche. */
export function avecLiens(texte, noms) {
  let h = esc(texte || '');
  for (const n of (noms || []).filter(Boolean)) { const e = esc(n), i = h.indexOf(e); if (i >= 0) h = h.slice(0, i) + lienArtiste(n, { cls: 'a-lnk-why' }) + h.slice(i + e.length); }
  return h;
}
export const lienArtiste = (nom, { sp = '', dz = '', cls = '' } = {}) => `<button type="button" class="a-lnk ${cls}" data-artiste="${esc(nom)}"${sp ? ` data-sp="${esc(sp)}"` : ''}${dz ? ` data-dzt="${esc(dz)}"` : ''} aria-label="${_t("Profil de {0}", [esc(nom)])}">${esc(nom)}</button>`;
export function initArtiste() {
  document.addEventListener('click', e => {
    const c = e.target.closest('[data-cherche-artiste]'); if (c) { e.preventDefault(); return ouvrirRecherche(c); }
    const rc = e.target.closest('[data-rec]'); if (rc) try { retenir(JSON.parse(rc.dataset.rec)); } catch { }
    const rr = e.target.closest('[data-rrec]'); if (rr) { const x = recents()[+rr.dataset.rrec]; if (x) retenir(x); }
    const b = e.target.closest('[data-artiste]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    ouvrir({ nom: b.dataset.artiste, spId: b.dataset.sp || null, dzTrack: b.dataset.dzt || null }, b);
  }, true);
}
