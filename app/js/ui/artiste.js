// Profil d'artiste (couche) et « Suivre » : ouvert en touchant un nom d'artiste ([data-artiste]) n'importe où.
// Données : fiche de la base Spotify du robot (artistes/<seau>.json), sinon sa ligne compacte (compact/), puis Deezer.
// Suivre : clé partagée « follows » (format de l'ancienne app et du Labo, inchangé : clé = id d'artiste Deezer,
// { id, name, pic, fans, at }, avec « fdels » pour les retraits) et, si Spotify est connecté, le suivi Spotify.
import { $, esc, norm } from '../util.js?v=2026.12.14-25';
import { store } from '../store.js?v=2026.12.14-25';
import { emit, on } from '../events.js?v=2026.12.14-25';
import { R } from '../rates.js?v=2026.12.14-25';
import { setQueue } from '../player.js?v=2026.12.14-25';
import { dz, fromDz } from '../deezer.js?v=2026.12.14-25';
import { spOn, spApi } from '../spotify.js?v=2026.12.14-25';
import { toast } from './toast.js?v=2026.12.14-25';
import { openLayer, closeLayer } from './couches.js?v=2026.12.14-25';
import * as base from '../base.js?v=2026.12.14-25';
import { VERSION } from '../version.js?v=2026.12.14-25';

{ const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../../css/artiste.css?v=' + VERSION, import.meta.url).href; document.head.appendChild(l); }

const nfr = n => Number(n || 0).toLocaleString('fr-FR').replace(/ /g, ' ');
const court = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : nfr(n);
const big = u => String(u || '').replace(/ab6761610000(f178|5174)/, 'ab6761610000e5eb').replace(/ab67616d0000(4851|1e02)/, 'ab67616d0000b273');
const TYPE = { album: 'Album', single: 'Single', ep: 'EP', compilation: 'Compilation' };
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
    toast(`Tu ne suis plus ${a.nom}.`); spSuivre(a, false);
  } else {
    if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Un instant…'; }
    const d = await dzArtiste(a).catch(() => null);
    if (btn) btn.disabled = false;
    if (!d) { toast(`Impossible de retrouver ${a.nom} sur Deezer pour l’ajouter à tes artistes suivis.`, { err: true }); emit('follows', {}); return; }
    F[d.id] = { id: +d.id || d.id, name: d.name, pic: d.pic, fans: d.fans, at: Date.now() }; delete D[d.id];
    store.set('follows', F); store.set('fdels', D); R.follows = F;
    toast(`Tu suis ${d.name} : ses sorties arriveront dans Aujourd’hui.`); spSuivre(a, true);
  }
  emit('follows', {}); emit('rates', {});
}
async function spSuivre(a, oui) {
  if (!spOn()) return;
  const id = a.spId || a.fiche?.id; if (!id) return;
  try { await spApi(`/me/following?type=artist&ids=${encodeURIComponent(id)}`, { method: oui ? 'PUT' : 'DELETE' }); }
  catch (e) { if (e.status === 403 || e.status === 401) toast('Suivi enregistré dans Sillons. Pour suivre aussi sur Spotify, reconnecte Spotify dans Profil (nouvelle autorisation).'); }
}
export const boutonSuivre = (a, cls = '') => { const k = suivi(a); return `<button type="button" class="fol ${cls}" data-suivre aria-pressed="${!!k}"><i aria-hidden="true">${k ? '✓' : '+'}</i><span>${k ? 'Suivi' : 'Suivre'}</span></button>`; };

// ---------------- données ----------------
async function charger(a) {
  // 1) la fiche de la base (par id Spotify, sinon par nom)
  let f = a.spId ? await base.artiste(a.spId).catch(() => null) : null;
  if (!f) f = await base.artisteParNom(a.nom).catch(() => null);
  if (f && norm(f.nom) !== norm(a.nom) && !a.spId) f = null;
  const o = { nom: f?.nom || a.nom, spId: f?.id || a.spId || null, fiche: f, src: f ? 'base' : null };
  if (f) {
    Object.assign(o, { image: big(f.image), auditeurs: f.auditeurs, abonnes: f.abonnes, tendance: f.tendance, villes: f.villes || [], rang: f.rang_mondial,
      top: (f.top || []).map(t => ({ ...base.pisteTop(f, t), year: t.annee || undefined })),
      proches: (f.proches || []).slice(0, 12).map(([id, nom]) => ({ id, nom })),
      sorties: (f.sorties_recentes?.length ? f.sorties_recentes : f.derniere_sortie ? [f.derniere_sortie] : []).slice(0, 6),
      classements: f.classements || [], pays: f.pays || [], debut: f.debut });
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
        top: (T?.get(hit.row[0]) || []).map(tt => base.pisteCompact(tt, art)), proches: [...pr.values()].map(x => ({ id: ids.ids?.[x.row[0]]?.[0], nom: x.row[1] })), sorties: [] });
      if (o.top.length >= 3) return o;
    }
  }
  // 3) Deezer
  const d = await dzArtiste(a).catch(() => null);
  if (d) {
    const [top, rel, alb] = await Promise.all([dz(`/artist/${d.id}/top?limit=10`).catch(() => null), dz(`/artist/${d.id}/related?limit=12`).catch(() => null), dz(`/artist/${d.id}/albums?limit=6`).catch(() => null)]);
    Object.assign(o, { src: o.src || 'deezer', image: o.image || d.big, abonnes: o.abonnes ?? d.fans, fansDz: d.fans,
      top: o.top?.length ? o.top : (top?.data || []).map(t => ({ ...fromDz(t), artists: [t.artist?.name || a.nom] })),
      proches: o.proches?.length ? o.proches : (rel?.data || []).map(x => ({ nom: x.name, dz: x.id })),
      sorties: (alb?.data || []).sort((x, y) => String(y.release_date).localeCompare(String(x.release_date))).slice(0, 6).map(x => ({ nom: x.title, type: x.record_type, date: x.release_date, pochette: x.cover_medium })) });
  }
  return o;
}

// ---------------- la couche ----------------
let sh = null, pile = [], cur = null;
function couche() {
  if (sh) return sh;
  sh = document.createElement('section'); sh.className = 'sheet art-sh'; sh.hidden = true;
  sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true'); sh.setAttribute('aria-labelledby', 'artH');
  document.body.appendChild(sh);
  sh.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-close')) return closeLayer(sh);
    if (b.hasAttribute('data-back')) { pile.pop(); const p = pile.pop(); if (p) ouvrir(p); return; }
    if (b.hasAttribute('data-suivre')) return basculerSuivi(cur, b);
    if (b.dataset.t != null) return jouer(+b.dataset.t);
    if (b.hasAttribute('data-tout')) return jouer(0);
    const p = b.closest('[data-proche]'); if (p) return ouvrir({ nom: p.dataset.proche, spId: p.dataset.sp || null });
  });
  return sh;
}
function jouer(i) {
  const L = (cur?.data?.top || []).map(t => ({ ...t, world: t.world || 'accueil', why: t.why || `${cur.data.nom} · titre phare${t.ecoutes ? ' · ' + base.ecoutesTxt(t.ecoutes) + ' d’écoutes' : ''}` }));
  if (!L.length) return;
  setQueue(L, { ctx: { label: `Artiste · ${cur.data.nom}`, world: 'artiste' }, start: i, autoplay: true });
}
function html(o) {
  const tend = o.tendance === 1 ? '<span class="up">▲ en hausse</span>' : o.tendance === -1 ? '<span class="dn">▼ en baisse</span>' : o.tendance === 0 ? '<span>stable</span>' : '';
  const stats = [o.auditeurs != null ? `<div><b>${court(o.auditeurs)}</b><small>auditeurs par mois</small></div>` : '', o.abonnes != null ? `<div><b>${court(o.abonnes)}</b><small>${o.src === 'deezer' ? 'fans Deezer' : 'abonnés'}</small></div>` : '', o.rang ? `<div><b>n° ${o.rang}</b><small>mondial</small></div>` : ''].join('');
  const date = s => s ? new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return `<div class="grab" aria-hidden="true"></div>
    <div class="ah">${pile.length > 1 ? '<button type="button" class="x" data-back aria-label="Artiste précédent">‹</button>' : ''}<button type="button" class="x" data-close aria-label="Fermer le profil">✕</button></div>
    <div class="hero">${o.image ? `<img src="${esc(o.image)}" alt="" class="ph">` : `<span class="ph none" aria-hidden="true">${esc((o.nom || '?')[0])}</span>`}
      <div class="id"><h2 id="artH">${esc(o.nom)}</h2><p class="tnd">${[tend, o.debut ? `en activité depuis ${o.debut}` : ''].filter(Boolean).join(' · ')}</p>${boutonSuivre({ nom: o.nom, dzId: o.fiche?.deezer_artiste }, 'big')}</div></div>
    ${stats ? `<div class="stt">${stats}</div>` : ''}
    ${o.villes?.length ? `<p class="vil"><b>Où on l’écoute :</b> ${o.villes.map(v => `${esc(v[0])} (${court(v[2])})`).join(' · ')}</p>` : ''}
    ${o.classements?.length ? `<p class="vil"><b>Dans les Top 50 du jour :</b> ${o.classements.length} pays</p>` : ''}
    <h3>Titres phares ${o.top?.length ? '<button type="button" class="tout" data-tout>▶ Tout écouter</button>' : ''}</h3>
    <ol class="tops">${(o.top || []).map((t, i) => `<li><button type="button" data-t="${i}"><i>${PL}</i><span><b>${esc(t.title)}</b><small>${t.ecoutes ? base.ecoutesTxt(t.ecoutes) + ' d’écoutes' : esc(t.artists.join(', '))}${t.year ? ' · ' + t.year : ''}</small></span></button></li>`).join('') || '<li class="vide">Pas de titre disponible.</li>'}</ol>
    ${o.sorties?.length ? `<h3>Sorties récentes</h3><ul class="srt">${o.sorties.map(s => `<li>${s.pochette ? `<img src="${esc(s.pochette)}" alt="" loading="lazy">` : '<span class="cv"></span>'}<span><b>${esc(s.nom)}</b><small>${TYPE[s.type] || esc(s.type || '')} · ${date(s.date)}</small></span></li>`).join('')}</ul>` : ''}
    ${o.proches?.length ? `<h3>Artistes proches</h3><div class="prc">${o.proches.map(p => `<button type="button" data-proche="${esc(p.nom)}" ${p.id ? `data-sp="${esc(p.id)}"` : ''}>${esc(p.nom)}</button>`).join('')}</div>` : ''}
    <p class="src">Source : ${o.src === 'base' ? 'base Spotify de Sillons' : o.src === 'compact' ? 'réseau d’artistes de Sillons' : o.src === 'deezer' ? 'Deezer' : '—'}.</p>`;
}
/** Ouvre le profil d'un artiste : { nom, spId?, dzTrack? }. */
export async function ouvrir(a, from) {
  if (!a?.nom) return;
  const s = couche(), g = Symbol();
  cur = { ...a, g }; pile.push(a); if (pile.length > 12) pile.shift();
  s.innerHTML = `<div class="grab" aria-hidden="true"></div><div class="ah"><button type="button" class="x" data-close aria-label="Fermer le profil">✕</button></div><h2 id="artH" class="ld">${esc(a.nom)}</h2><p class="sub">Le profil arrive…</p>`;
  if (s.hidden) openLayer(s, from);
  s.scrollTop = 0;
  const o = await charger(a).catch(e => { console.warn('[artiste]', e); return null; });
  if (cur.g !== g || s.hidden) return;
  if (!o) { s.querySelector('.sub').textContent = 'Profil indisponible pour l’instant (réseau ?).'; return; }
  cur.data = o; cur.spId = o.spId; cur.fiche = o.fiche; cur.nom = o.nom; if (o.fiche?.deezer_artiste) cur.dzId = o.fiche.deezer_artiste;
  s.innerHTML = html(o);
  s.querySelector('[data-close]')?.focus({ preventScroll: true });
}
on('follows', () => { if (sh && !sh.hidden && cur) { const b = sh.querySelector('[data-suivre]'); if (b) b.outerHTML = boutonSuivre(cur, 'big'); } });
on('route', () => { if (sh && !sh.hidden) closeLayer(sh); });

/** Un nom d'artiste qu'on peut toucher. */
export const lienArtiste = (nom, { sp = '', dz = '', cls = '' } = {}) => `<button type="button" class="a-lnk ${cls}" data-artiste="${esc(nom)}"${sp ? ` data-sp="${esc(sp)}"` : ''}${dz ? ` data-dzt="${esc(dz)}"` : ''} aria-label="Profil de ${esc(nom)}">${esc(nom)}</button>`;
export function initArtiste() {
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-artiste]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    ouvrir({ nom: b.dataset.artiste, spId: b.dataset.sp || null, dzTrack: b.dataset.dzt || null }, b);
  }, true);
}
