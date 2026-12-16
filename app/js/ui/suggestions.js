// Mise en route du profil : après la connexion à Spotify, Sillons propose une grille d'artistes à suivre,
// tirée des goûts Spotify de l'utilisateur (ses artistes les plus écoutés, ceux qu'il suit déjà sur Spotify,
// et ceux qui reviennent le plus dans ses titres likés). Une seule fois d'office, puis depuis Profil.
import { esc, norm } from '../util.js?v=2026.12.16-29';
import { store } from '../store.js?v=2026.12.16-29';
import { R } from '../rates.js?v=2026.12.16-29';
import { spOn, spApi } from '../spotify.js?v=2026.12.16-29';
import { suivi, suivreEnLot } from './artiste.js?v=2026.12.16-29';
import { toast } from './toast.js?v=2026.12.16-29';

const FAIT = 'app.suggestionsVues';

/** Artistes proposés, du plus au moins probable : { nom, spId, img, raison, coche }. */
async function proposer() {
  const M = new Map();
  const add = (nom, spId, img, pts, raison) => {
    const k = norm(nom); if (!k) return;
    const o = M.get(k) || { nom, spId: '', img: '', score: 0, raisons: [] };
    o.spId ||= spId || ''; o.img ||= img || ''; o.score += pts; if (raison && !o.raisons.includes(raison)) o.raisons.push(raison);
    M.set(k, o);
  };
  const lire = async url => { try { return await spApi(url); } catch { return null; } };
  const [court, moyen, long, suivis] = await Promise.all([
    lire('/me/top/artists?limit=50&time_range=short_term'), lire('/me/top/artists?limit=50&time_range=medium_term'),
    lire('/me/top/artists?limit=50&time_range=long_term'), lire('/me/following?type=artist&limit=50')]);
  for (const [j, w, r] of [[court, 30, 'écouté ces dernières semaines'], [moyen, 40, 'parmi tes plus écoutés'], [long, 25, 'écouté depuis longtemps']])
    (j?.items || []).forEach((a, i) => add(a.name, a.id, a.images?.at(-2)?.url || a.images?.[0]?.url, w * (1 - i / 60), r));
  for (const a of suivis?.artists?.items || []) add(a.name, a.id, a.images?.at(-2)?.url || a.images?.[0]?.url, 60, 'suivi sur Spotify');
  const n = new Map();
  for (const l of R.likes || []) { const a = l.artists?.[0]; if (!a) continue; const o = n.get(a) || { c: 0, id: l.spArtist }; o.c++; n.set(a, o); }
  for (const [nom, o] of n) if (o.c >= 2) add(nom, o.id, '', Math.min(50, 8 * o.c), `${o.c} titres likés`);
  return [...M.values()].filter(o => !suivi(o)).sort((a, b) => b.score - a.score).slice(0, 48)
    .map((o, i) => ({ ...o, raison: o.raisons[0] || '', coche: i < 16 || o.raisons.includes('suivi sur Spotify') }));
}

let dlg = null;
/** Ouvre la proposition. auto : seulement si jamais montrée et Spotify connecté. */
export async function proposerArtistes({ auto = false } = {}) {
  if (!spOn() || (auto && store.get(FAIT, 0))) return;
  const L = await proposer().catch(() => []);
  if (!L.length) { if (!auto) toast('Pas encore assez d’écoutes Spotify pour te proposer des artistes.'); return; }
  store.set(FAIT, Date.now());
  dlg?.remove(); dlg = document.createElement('dialog'); dlg.className = 'sugg'; dlg.setAttribute('aria-labelledby', 'suggH');
  const peindre = () => {
    const n = L.filter(a => a.coche).length;
    dlg.innerHTML = `<div class="sg-in"><h2 id="suggH">Tes artistes</h2>
      <p>D’après ton compte Spotify. Suis-les pour recevoir leurs sorties dans Aujourd’hui et affiner tes découvertes. Touche un artiste pour le cocher ou le décocher.</p>
      <ul class="sg-g">${L.map((a, i) => `<li><button type="button" class="sg-a" data-i="${i}" aria-pressed="${a.coche}"><span class="sg-p" ${a.img ? `style="background-image:url('${esc(a.img)}')"` : ''}>${a.img ? '' : esc(a.nom.slice(0, 1).toUpperCase())}</span><b>${esc(a.nom)}</b><small>${esc(a.raison)}</small><i aria-hidden="true">✓</i></button></li>`).join('')}</ul>
      <div class="sg-b"><button type="button" class="pill" data-tous>${n === L.length ? 'Tout décocher' : 'Tout cocher'}</button><span></span><button type="button" class="pill" data-plus-tard>Plus tard</button><button type="button" class="pill go" data-ok ${n ? '' : 'disabled'}>Suivre ${n} artiste${n > 1 ? 's' : ''}</button></div></div>`;
  };
  peindre();
  dlg.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) { if (e.target === dlg) dlg.close(); return; }
    if (b.dataset.i != null) { const a = L[+b.dataset.i]; a.coche = !a.coche; b.setAttribute('aria-pressed', a.coche); const n = L.filter(x => x.coche).length; const ok = dlg.querySelector('[data-ok]'); ok.disabled = !n; ok.textContent = `Suivre ${n} artiste${n > 1 ? 's' : ''}`; }
    else if (b.hasAttribute('data-tous')) { const tous = L.every(a => a.coche); L.forEach(a => { a.coche = !tous; }); peindre(); }
    else if (b.hasAttribute('data-plus-tard')) dlg.close();
    else if (b.hasAttribute('data-ok')) {
      b.disabled = true; b.textContent = 'Un instant…';
      const n = await suivreEnLot(L.filter(a => a.coche).map(a => ({ nom: a.nom, spId: a.spId })));
      dlg.close(); toast(n ? `Tu suis ${n} artiste${n > 1 ? 's' : ''} : leurs sorties arriveront dans Aujourd’hui.` : 'Aucun artiste n’a pu être ajouté.', { err: !n });
    }
  });
  dlg.addEventListener('close', () => dlg?.remove());
  document.body.appendChild(dlg); dlg.showModal();
}
