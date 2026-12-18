// Tes artistes à suivre (depuis Profil › Artistes suivis, et une fois d'office après la connexion à Spotify).
// Fondé d'abord sur ce que tu écoutes vraiment : le nombre de tes titres aimés par artiste (J'aime + likes Spotify),
// tes écoutes dans Sillons (app.listens) et tes artistes les plus écoutés sur Spotify (court et moyen terme) ;
// tes abonnements Spotify n'entrent pas en compte. Ceux que tu suis déjà dans Sillons sont cochés ; les suggestions
// ne le sont pas. Valider suit les cases cochées et ne suit plus les cases décochées (dans Sillons seulement).
import { esc, norm, safeImg } from '../util.js?v=2026.12.18-31';
import { store } from '../store.js?v=2026.12.18-31';
import { teinteBarre } from './couches.js?v=2026.12.18-31';
import { R, isExcludedArtist } from '../rates.js?v=2026.12.18-31';
import { spOn, spApi } from '../spotify.js?v=2026.12.18-31';
import { titresAimes } from '../origines.js?v=2026.12.18-31';
import { suivi, suivreEnLot, nePlusSuivreEnLot } from './artiste.js?v=2026.12.18-31';
import { idParNom, artistes as fichesArtistes } from '../base.js?v=2026.12.18-31';
import { dz } from '../deezer.js?v=2026.12.18-31';
import { toast } from './toast.js?v=2026.12.18-31';
import { t as _t, tn } from '../i18n.js?v=2026.12.18-31';

const FAIT = 'app.suggestionsVues', MAX = 36;
const pl = (n, s) => tn(n, `{n} ${s}`, `{n} ${s}s`);

/** { suivis: [...], sugg: [...] } — chaque artiste : { nom, spId, img, raison, coche, cle (clé follows si suivi) }. */
async function proposer() {
  const M = new Map();
  const get = (nom, spId) => { const k = norm(nom); if (!k) return null; let o = M.get(k); if (!o) M.set(k, o = { nom, k, spId: '', img: '', score: 0, titres: 0, ecoutes: 0, top: '' }); if (spId && !o.spId) o.spId = spId; return o; };
  // 1) tes titres aimés, par artiste crédité
  const parCle = new Map();
  for (const it of titresAimes()) {
    parCle.set(it.key, it);
    (it.artists || []).forEach((a, i) => { const o = get(a, i === 0 ? it.spArtist : ''); if (o) { o.titres++; o.score += 10; } });
  }
  // 2) tes écoutes dans Sillons (titres retrouvés dans tes notes, tes likes ou tes lancements)
  for (const e of store.get('app.lancements', null)?.L || []) for (const it of e.items || []) if (it?.key && !parCle.has(it.key)) parCle.set(it.key, it);
  for (const it of Object.values(R.rates)) if (!parCle.has(it.key)) parCle.set(it.key, it);
  for (const [k, n] of Object.entries(store.get('app.listens', {}) || {})) { const it = parCle.get(k), a = it?.artists?.[0]; const o = a && get(a, it.spArtist); if (o) { o.ecoutes += n; o.score += 3 * Math.min(n, 10); } }
  // 3) tes plus écoutés sur Spotify (ces dernières semaines, ces derniers mois)
  if (spOn()) {
    const lire = url => spApi(url).catch(() => null);
    const [court, moyen] = await Promise.all([lire('/me/top/artists?limit=50&time_range=short_term'), lire('/me/top/artists?limit=50&time_range=medium_term')]);
    for (const [j, w, r] of [[court, 45, _t("très écouté ces dernières semaines")], [moyen, 35, _t("parmi tes plus écoutés sur Spotify")]])
      (j?.items || []).forEach((a, i) => { const o = get(a.name, a.id); if (!o) return; o.score += w * (1 - i / 60); o.top ||= r; o.img ||= a.images?.at(-2)?.url || a.images?.[0]?.url || ''; });
  }
  const raison = o => o.titres >= 2 ? `${_t("{0} titres aimés", [o.titres])}` : o.top || (o.ecoutes >= 3 ? `${_t("{0} écoutes dans Sillons", [o.ecoutes])}` : o.titres ? _t("1 titre aimé") : '');
  // déjà suivis dans Sillons : cochés, les plus écoutés d'abord
  const suivis = Object.entries(R.follows).map(([cle, f]) => { const o = M.get(norm(f.name)); return { nom: f.name, cle, spId: o?.spId || '', img: safeImg(f.pic) || safeImg(o?.img), raison: (o && raison(o)) || _t("suivi dans Sillons"), coche: true, score: o?.score || 0 }; })
    .sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom, 'fr'));
  const sugg = [...M.values()].filter(o => o.score >= 12 && !suivi({ nom: o.nom }) && !isExcludedArtist({ artists: [o.nom] }))
    .sort((a, b) => b.score - a.score).slice(0, MAX).map(o => ({ nom: o.nom, spId: o.spId, img: safeImg(o.img), raison: raison(o), coche: false }));
  // photos manquantes : une requête Spotify par 50 artistes connus par leur id (silencieux si refusé)
  const sans = sugg.filter(a => !a.img && a.spId);
  if (spOn()) for (let i = 0; i < sans.length; i += 50) {
    const j = await spApi('/artists?ids=' + sans.slice(i, i + 50).map(a => a.spId).join(',')).catch(() => null);
    for (const x of j?.artists || []) { const a = x && sans.find(s => s.spId === x.id); if (a) a.img = safeImg(x.images?.at(-2)?.url || x.images?.[0]?.url); }
  }
  return { suivis, sugg };
}

/** Photos encore manquantes (artistes sans identifiant Spotify, ou Spotify qui refuse) : la base d'artistes du robot
 *  d'abord, puis Deezer par le nom. Chaque photo trouvée est posée tout de suite sur sa carte. */
async function completerPhotos(L, poser) {
  const sans = L.filter(a => !a.img); if (!sans.length) return;
  const ids = (await Promise.all(sans.map(a => idParNom(a.nom).catch(() => null)))).map(r => r?.[0] || null);
  const fiches = await fichesArtistes(ids.filter(Boolean), { maxSeaux: 24 }).catch(() => new Map());
  sans.forEach((a, i) => { const f = ids[i] && fiches.get(ids[i]); const u = safeImg(f?.image); if (u) { a.img = u; poser(a); } });
  const reste = sans.filter(a => !a.img);
  for (let i = 0; i < reste.length; i += 6) await Promise.all(reste.slice(i, i + 6).map(async a => {
    const r = await dz('/search/artist?limit=5&q=' + encodeURIComponent(a.nom)).catch(() => null);
    const x = (r?.data || []).find(d => norm(d.name) === norm(a.nom)); const u = safeImg(x?.picture_medium);
    if (u && !/\/artist\/\/|images\/artist\/\//.test(u)) { a.img = u; poser(a); }   // pas l'image vide de Deezer
  }));
}

const CHK = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m5 12.5 4 4 10-10"/></svg>';
let dlg = null;
/** Ouvre la proposition. auto : seulement si jamais montrée et Spotify connecté. */
export async function proposerArtistes({ auto = false } = {}) {
  if (auto && (!spOn() || store.get(FAIT, 0))) return;
  const { suivis, sugg } = await proposer().catch(() => ({ suivis: [], sugg: [] }));
  if (!suivis.length && !sugg.length) { if (!auto) toast(_t("Pas encore assez d’écoutes pour te proposer des artistes : aime quelques titres d’abord.")); return; }
  store.set(FAIT, Date.now());
  const L = [...suivis, ...sugg];
  dlg?.remove(); dlg = document.createElement('dialog'); dlg.className = 'sugg'; dlg.setAttribute('aria-labelledby', 'suggH');
  const carte = (a, i) => `<li><button type="button" class="sg-a" data-i="${i}" aria-pressed="${a.coche}" aria-label="${esc(a.nom)}${a.raison ? ', ' + esc(a.raison) : ''}"><span class="sg-p"${a.img ? ` style="background-image:url('${esc(a.img)}')"` : ''}>${a.img ? '' : esc(a.nom.slice(0, 1).toUpperCase())}</span><i class="sg-c" aria-hidden="true">${CHK}</i><b>${esc(a.nom)}</b><small>${esc(a.raison)}</small></button></li>`;
  const bilan = () => { const plus = L.filter(a => a.coche && !a.cle).length, moins = L.filter(a => !a.coche && a.cle).length; return { plus, moins, txt: plus || moins ? [plus && `${_t("Suivre {0}", [plus])}`, moins && `${_t("Retirer {0}", [moins])}`].filter(Boolean).join(' · ') : _t("Aucun changement") }; };
  const peindre = () => {
    const b = bilan();
    dlg.innerHTML = `<div class="sg-in"><div class="sg-h"><h2 id="suggH">${_t("Tes artistes")}</h2><button type="button" class="sg-x" data-plus-tard aria-label="${_t("Fermer")}">×</button></div>
      <p>${_t("D’après ce que tu écoutes le plus : tes titres aimés, tes écoutes dans Sillons{0}. Coche ceux dont tu veux les sorties dans Aujourd’hui.", [spOn() ? (" " + _t("et ton top Spotify") + "") : ''])}</p>
      <div class="sg-s">${suivis.length ? `<h3>${_t("Tu les suis")} <small>${suivis.length}</small></h3><ul class="sg-g">${suivis.map((a, i) => carte(a, i)).join('')}</ul>` : ''}
      ${sugg.length ? `<h3>${_t("À suivre ?")} <small>${sugg.length}</small></h3><ul class="sg-g">${sugg.map((a, i) => carte(a, suivis.length + i)).join('')}</ul>` : ''}</div>
      <div class="sg-b"><button type="button" class="pill" data-plus-tard>${_t("Plus tard")}</button><button type="button" class="pill go" data-ok ${b.plus || b.moins ? '' : 'disabled'}>${b.txt}</button></div></div>`;
  };
  peindre();
  dlg.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) { if (e.target === dlg) dlg.close(); return; }
    if (b.dataset.i != null) { const a = L[+b.dataset.i]; a.coche = !a.coche; b.setAttribute('aria-pressed', a.coche); const ok = dlg.querySelector('[data-ok]'), x = bilan(); ok.disabled = !(x.plus || x.moins); ok.textContent = x.txt; }
    else if (b.hasAttribute('data-plus-tard')) dlg.close();
    else if (b.hasAttribute('data-ok')) {
      b.disabled = true; b.textContent = _t("Un instant…");
      const moins = nePlusSuivreEnLot(L.filter(a => a.cle && !a.coche).map(a => a.cle));
      const plus = await suivreEnLot(L.filter(a => !a.cle && a.coche).map(a => ({ nom: a.nom, spId: a.spId })));
      dlg.close();
      const voulu = L.filter(a => !a.cle && a.coche).length;
      toast([plus && `${_t("Tu suis {0} de plus", [pl(plus, 'artiste')])}`, moins && `${_t("{0} retiré{1}", [pl(moins, 'artiste'), moins > 1 ? 's' : ''])}`].filter(Boolean).join(' · ') + (plus < voulu ? ` ${_t("({0} introuvable{1})", [voulu - plus, voulu - plus > 1 ? 's' : ''])}` : '') || _t("Rien n’a changé."), { err: voulu > 0 && !plus });
    }
  });
  dlg.addEventListener('close', () => dlg?.remove());
  document.body.appendChild(dlg); dlg.showModal();
  completerPhotos(L, a => { const i = L.indexOf(a), p = dlg?.querySelector(`[data-i="${i}"] .sg-p`); if (p) { p.style.backgroundImage = `url('${a.img}')`; p.textContent = ''; } }).catch(() => { }); const rend = teinteBarre(); dlg.addEventListener('close', rend);
}
