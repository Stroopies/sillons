// Les gestes de goût, identiques partout (barre du bas, carte d'accueil, plein écran, clavier) :
// ♥ = J'aime ; un 2e toucher sur un ♥ plein → Mitigé (avec « Nuancer › ») ; sur Mitigé → la feuille de nuance.
// ⊘ = J'aime pas : le titre passe aussitôt, et un bandeau propose de préciser (ce titre, l'artiste, le genre) ou d'annuler.
// Passer (⏭) n'est jamais une note.
import { $, esc, ic } from '../util.js?v=2026.12.18-38';
import { getRate, setRate, exclude, profile } from '../rates.js?v=2026.12.18-38';
import { genreOf } from '../deezer.js?v=2026.12.18-38';
import { P, next, play, current } from '../player.js?v=2026.12.18-38';
import { toast, hide } from './toast.js?v=2026.12.18-38';
import { themeOf } from '../mondes/index.js?v=2026.12.18-38';
import { t as _t } from '../i18n.js?v=2026.12.18-38';

const LAB = { like: _t("J’aime"), meh: _t("Mitigé"), dislike: _t("J’aime pas") };
const paused = () => { if (profile.paused) { toast(_t("Profil en pause (pour quelqu’un d’autre) : rien n’est noté.")); return true; } return false; };

export function love(it = current()) {
  if (!it || paused()) return;
  const r = getRate(it)?.r;
  if (r === 'meh') return openNuance(it);
  if (r === 'like') {
    setRate(it, 'meh');
    toast(`${_t("<b>Mitigé</b> · « {0} » reviendra rarement.", [esc(it.title)])}`, { html: true, actions: [{ label: _t("Nuancer ›"), fn: () => openNuance(it) }] });
    return;
  }
  setRate(it, 'like');
  toast(`${_t("<b>J’aime</b> · ajouté à tes J’aime. Touche ♥ encore pour nuancer.")}`, { html: true });
}

export function nope(it = current()) {
  if (!it) return;
  if (profile.paused) { next(); toast(_t("Profil en pause : titre passé, rien n’est noté.")); return; }
  const idx = P.queue.indexOf(it), before = setRate(it, 'dislike');
  if (it === current()) next();
  toast(`${_t("<b>J’aime pas</b> · « {0} » ne reviendra pas. Préciser :", [esc(it.title)])}`, {
    html: true, ms: 5000, actions: [
      { label: _t("Ce titre"), fn: () => { } },
      { label: _t("L’artiste"), fn: () => { exclude('artists', it.artists[0]); toast(`${_t("Plus de titres de {0}. Annulable dans Profil › Écoute.", [it.artists[0]])}`); skipIfExcluded(); } },
      { label: _t("Le genre"), fn: async () => { const g = await genreOf(it).catch(() => ''); if (!g) { toast(_t("Genre inconnu pour ce titre : seul le titre est écarté.")); return; } exclude('genres', g); toast(`${_t("Genre « {0} » écarté. Annulable dans Profil › Écoute.", [g])}`); skipIfExcluded(); } },
      { label: _t("Annuler"), u: true, fn: () => { setRate(it, before); if (idx >= 0) play(idx); toast(_t("Annulé.")); } },
    ],
  });
}
function skipIfExcluded() { const c = current(); if (c) play(P.i); }

/** Note explicite (plein écran, clavier 1-2-3) : retoucher la note active la retire. */
export function rate(r, it = current()) {
  if (!it || paused()) return;
  const cur = getRate(it)?.r;
  if (cur === r) { setRate(it, null); toast(`${_t("Note retirée pour « {0} ».", [it.title])}`); return; }
  if (r === 'dislike') return nope(it);
  setRate(it, r); toast(`<b>${LAB[r]}</b> · « ${esc(it.title)} »`, { html: true });
}

// ---------- feuille de nuance (au-dessus de la barre) ----------
let nuIt = null;
export function openNuance(it = current()) {
  if (!it) return; nuIt = it; hide();
  const pop = $('#pop'), r = getRate(it)?.r;
  pop.className = 'pop ' + themeOf(it);
  pop.innerHTML = `<p>${_t("Nuancer ta note · <b>{0}</b>", [esc(it.title)])}</p>
    <div class="seg" role="group" aria-label="${_t("Ta note")}">${[['dislike', 'nope'], ['meh', 'meh'], ['like', 'heart']].map(([k, i]) =>
      `<button type="button" data-r="${k}" aria-pressed="${r === k}">${ic(i)}<span>${LAB[k]}</span></button>`).join('')}</div>
    <div class="pop-row"><button type="button" class="lnk" data-r="none">${_t("Retirer la note")}</button><a class="lnk" href="#/profil">${_t("Mes goûts ›")}</a><button type="button" class="lnk" data-r="close">${_t("Fermer")}</button></div>`;
  pop.hidden = false; requestAnimationFrame(() => pop.classList.add('on'));
  pop.querySelector('[aria-pressed="true"], .seg button')?.focus({ preventScroll: true });
}
export function closeNuance() { const pop = $('#pop'); if (pop.hidden) return; pop.classList.remove('on'); setTimeout(() => { pop.hidden = true; }, 200); }
export function initNuance() {
  const pop = $('#pop');
  pop.addEventListener('click', e => {
    const b = e.target.closest('[data-r]'); if (e.target.closest('a')) { closeNuance(); return; } if (!b) return;
    const r = b.dataset.r, it = nuIt; closeNuance(); if (!it || r === 'close') return;
    if (r === 'none') { setRate(it, null); toast(_t("Note retirée.")); }
    else if (r === 'dislike') nope(it);
    else { setRate(it, r); toast(`<b>${LAB[r]}</b> · « ${esc(it.title)} »`, { html: true }); }
  });
  pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeNuance(); } });
  document.addEventListener('pointerdown', e => { if (!pop.hidden && !e.target.closest('#pop, [data-g="love"]')) closeNuance(); });
}
