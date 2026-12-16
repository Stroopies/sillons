// Profil (forme de la maquette ux-v5) : ton disque, tes goûts en une phrase, tes quatre mondes, tes notes,
// l'écoute, les comptes, les réglages et le Labo (l'ancienne app, réservée au fondateur).
// Tout est calculé à partir de tes vraies notes (sillons.rates) et de tes likes Spotify.
import { $, $$, esc, ic, nfr, motion } from '../util.js?v=2026.12.16-24';
import { on, emit } from '../events.js?v=2026.12.16-24';
import { store, session } from '../store.js?v=2026.12.16-24';
import { R, IA, signalerIA, counts, decades, portrait, setRate, unexclude, profile } from '../rates.js?v=2026.12.16-24';
import { spOn, spLogin, spLogout, syncLikes, canSpotify, spErrMsg, spJournal, spPlaylists, spPlaylistTitres } from '../spotify.js?v=2026.12.16-24';
import { P, setSource, defaultSource, setQueue } from '../player.js?v=2026.12.16-24';
import { header, meDisc } from './header.js?v=2026.12.16-24';
import { toast } from './toast.js?v=2026.12.16-24';
import { openGuide } from './guide.js?v=2026.12.16-24';
import { brancherRecherche, basculerSuivi } from './artiste.js?v=2026.12.16-24';
import { gh, S as SY, ghOn, connecter, desactiver, tirer } from '../synchro.js?v=2026.12.16-24';
import { NU, connecter as nuConnecter, deconnecter as nuDeconnecter, synchroniserMaintenant } from '../nuage.js?v=2026.12.16-24';
import { proposerArtistes } from './suggestions.js?v=2026.12.16-24';
import { discHtml } from './lecteur.js?v=2026.12.16-24';
import { inst, install, platform, VERSION, checkUpdate } from './maj.js?v=2026.12.16-24';

const LAB = { like: 'J’aime', meh: 'Mitigé', dislike: 'J’aime pas' };
const ui = { tab: 'like', shown: 30, fix: false };
let view = null;

export function renderProfil(v) { view = v; v.className = 'view profil P'; draw(); }

function tg(id, on, label) { return `<button type="button" class="tg" role="switch" id="${id}" aria-checked="${!!on}" aria-label="${esc(label)}"></button>`; }

const nf = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const filtre = (L, q) => { q = nf(q).trim(); return q ? L.filter(e => nf(e.title + ' ' + (e.artists || []).join(' ')).includes(q)) : L; };
const notesListe = () => filtre(Object.values(R.rates).filter(e => e.r === ui.tab).sort((a, b) => (b.at || 0) - (a.at || 0)), ui.nq);
const melange = L => { L = L.slice(); for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; } return L; };
/** Joue le titre choisi, puis le reste de la liste dans un ordre aléatoire. */
function jouerChoisi(L, i, label) { const it = L[i]; if (!it) return; setQueue([it, ...melange(L.filter((_, j) => j !== i))], { ctx: { label, tout: true }, autoplay: true }); }
const enItem = (x, why) => ({ ...x, spUri: x.spUri || x.uri, preview: '', why });
/** Playlists Spotify : chargées une fois à l'ouverture du profil. */
function chargerPlaylists() { if (!spOn() || ui.pls !== undefined) return; ui.pls = null; spPlaylists().then(L => { ui.pls = L; }).catch(e => { ui.pls = { err: spErrMsg(e) }; }).finally(() => { if (view?.isConnected) draw(); }); }

function playlistsHtml() {
  if (!spOn()) return '<p class="muted">Connecte Spotify (Profil › Comptes) pour retrouver tes playlists ici.</p>';
  if (ui.plOpen != null) {
    if (!ui.plT) return `<button type="button" class="pill sm" id="plBack">‹ Mes playlists</button><p class="muted">Chargement de « ${esc(ui.plNom)} »…</p>`;
    const L = filtre(ui.plT, ui.plQ);
    return `<div class="pl-h"><button type="button" class="pill sm" id="plBack">‹ Mes playlists</button><b>${esc(ui.plNom)}</b><button type="button" class="pill sm" id="plShuffle">${ic('play')} Lecture aléatoire</button></div>
      <label class="rch"><span class="sr">Chercher dans la playlist</span><input type="search" id="plQ" placeholder="Chercher dans « ${esc(ui.plNom)} »…" autocomplete="off" value="${esc(ui.plQ || '')}"></label>
      <ul class="nl pl-tl">${L.slice(0, ui.plShown || 100).map((e, i) => `<li><button type="button" class="pl-row" data-plt="${i}">${discHtml(e)}<span class="pl-t"><b>${esc(e.title)}</b><small>${esc((e.artists || []).join(', '))}</small></span></button></li>`).join('') || '<li class="empty">Aucun titre.</li>'}</ul>`;
  }
  const P0 = R.likes?.length ? [{ id: 'likes', nom: 'Titres likés', n: R.likes.length, img: '' , likes: true }] : [];
  const pls = P0.concat(Array.isArray(ui.pls) ? ui.pls : []);
  const etat = ui.pls == null ? '<p class="muted">Chargement de tes playlists…</p>' : ui.pls.err ? `<p class="muted">${esc(ui.pls.err)}</p>` : '';
  return `${pls.length ? `<ul class="pl-l">${pls.map((p, i) => `<li><button type="button" class="pl-b" data-pl="${i}"><span class="pl-i${p.likes ? ' pl-like' : ''}" ${p.img ? `style="background-image:url('${esc(p.img)}')"` : ''}>${p.likes ? ic('heartFull') : ''}</span><span class="pl-t"><b>${esc(p.nom)}</b><small>${nfr(p.n)} titre${p.n > 1 ? 's' : ''}</small></span><span class="pl-go" aria-hidden="true">›</span></button></li>`).join('')}</ul>` : ''}${etat}`;
}
async function ouvrirPlaylist(i) {
  const P0 = R.likes?.length ? [{ id: 'likes', nom: 'Titres likés', likes: true }] : [];
  const p = P0.concat(Array.isArray(ui.pls) ? ui.pls : [])[+i]; if (!p) return;
  ui.plOpen = p.id; ui.plNom = p.nom; ui.plQ = ''; ui.plT = null; draw();
  try {
    const L = p.likes ? R.likes.map(l => ({ key: l.key, spUri: l.uri, title: l.title, artists: l.artists, spArtist: l.spArtist, cover: l.cover, year: l.year })) : await spPlaylistTitres(p.id, 1000);
    ui.plT = L.map(x => enItem(x, 'Ta playlist · ' + p.nom));
  } catch (err) { toast(spErrMsg(err), { err: true }); ui.plOpen = null; }
  draw();
}

function draw() {
  chargerPlaylists();
  if (!view) return;
  const c = counts(), me = spOn() ? store.get('spMe', null) : null, nF = Object.keys(R.follows).length;
  const first = Object.values(R.rates).reduce((m, e) => e.src !== 'spotify' && e.at && e.at < m ? e.at : m, Date.now());
  const since = c.total ? new Date(first).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
  const pr = portrait(), hide = store.get('app.portraitHide', {});
  const D = decades(), mx = Math.max(1, ...D.list.map(d => d[1]));
  const list = notesListe();
  const scroll = scrollY;
  view.innerHTML = `${header({ titre: 'Profil', profil: true })}
  <div class="pv"><div class="ph">
    <section class="me" aria-label="Toi">
      ${meDisc('me-big')}
      <div><h1>${esc(me?.name || 'Ton profil')}</h1>
      <p>${since ? 'Sillons depuis ' + esc(since) + ' · ' : ''}${nfr(c.total)} note${c.total > 1 ? 's' : ''}${c.spotify ? ` · ${nfr(c.spotify)} likes Spotify importés` : ''}${nF ? ` · ${nfr(nF)} artiste${nF > 1 ? 's' : ''} suivi${nF > 1 ? 's' : ''}` : ''}</p></div>
    </section>

    <section class="phrase" aria-labelledby="ph-h">
      <small id="ph-h">Tes goûts en une phrase</small>
      ${pr ? `<q>${pr.map(p => p.mark ? `<mark>${esc(p.txt)}</mark>` : esc(p.txt)).join('')}</q>
      <div class="row"><button type="button" class="f" id="phOk" aria-pressed="${!!store.get('app.portraitOk', 0)}">${store.get('app.portraitOk', 0) ? 'C’est moi ✓' : 'C’est moi'}</button><button type="button" id="phFix" aria-expanded="${ui.fix}">Corriger</button></div>
      <div class="fix ${ui.fix ? 'on' : ''}" id="phFixBox">${pr.filter(p => p.mark).map(p => `<div><span>${esc(p.txt)}</span><button type="button" data-hide="${esc(p.id)}">Pas moi</button></div>`).join('')}
        ${Object.keys(hide).length ? `<div><span>${Object.keys(hide).length} élément(s) écarté(s) du portrait</span><button type="button" id="phReset">Tout remettre</button></div>` : ''}</div>`
      : `<q class="empty">Pas encore assez de notes pour te décrire. Note quelques titres avec ♥ et ⊘ : la phrase se construira toute seule.</q>`}
    </section>

    <div class="pt"><h2>Tes quatre mondes</h2><span>Touche pour y aller</span></div>
    <div class="facets">
      <a class="fc h" href="#/hier"><i class="dk dk-hier"></i><b>Hier · ta frise</b>
        ${D.list.length ? `<strong>${(d => 'Années ' + (d >= 2000 ? d : String(d).slice(2)))([...D.list].sort((a, b) => b[1] - a[1])[0][0])}</strong><span class="histo" aria-label="Tes J’aime par décennie">${D.list.map(([d, v]) => `<i style="height:${Math.max(8, Math.round(v / mx * 100))}%" title="${d} : ${v}"></i>`).join('')}</span>` : '<strong>À remplir</strong><span class="soon">Tes J’aime dessineront ta frise.</span>'}</a>
      <a class="fc a" href="#/ailleurs"><i class="dk dk-air"></i><b>Passeport</b><strong>Bientôt</strong><span class="soon">Un tampon par pays aimé.</span></a>
      <a class="fc j" href="#/aujourdhui"><i class="dk dk-news"></i><b>Tes artistes</b><strong>${nF ? nfr(nF) + ' suivi' + (nF > 1 ? 's' : '') : 'Aucun suivi'}</strong><span class="soon">${nF ? 'Leurs sorties arrivent dans le journal.' : 'Tu pourras suivre tes artistes.'}</span></a>
      <a class="fc d" href="#/demain"><i class="dk dk-sun"></i><b>Ta profondeur</b><strong>Bientôt</strong><span class="depth" aria-hidden="true"></span></a>
    </div>

    <div class="pt"><h2 id="folH">Artistes suivis</h2><span>${nfr(nF)}</span>${spOn() ? `<button type="button" class="pill sm" id="suggBtn">Suggestions d’après Spotify</button>` : ''}</div>
    <div class="card fol-c">
      <label class="rch"><span class="sr">Chercher un artiste à suivre</span><input type="search" id="folQ" placeholder="Chercher un artiste à suivre…" autocomplete="off" value="${esc(ui.folQ || '')}"></label>
      <ul class="resl" id="folRes" aria-live="polite"></ul>
      <ul class="fl" aria-labelledby="folH">${Object.entries(R.follows).sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr')).map(([k, f]) => `<li><button type="button" class="a-lnk" data-artiste="${esc(f.name)}">${esc(f.name)}</button><button type="button" class="unf" data-unf="${esc(f.name)}" aria-label="Ne plus suivre ${esc(f.name)}">Ne plus suivre</button></li>`).join('') || '<li class="muted">Tu ne suis encore personne : cherche un artiste ci-dessus, ou touche « Suivre » dans le lecteur.</li>'}</ul>
    </div>

    <div class="pt"><h2 id="plH">Mes playlists</h2></div>
    <div class="card pl-c" aria-labelledby="plH">${playlistsHtml()}</div>

    <div class="pt"><h2>Mes notes</h2><span>${nfr(c.total)}</span><button type="button" class="pill sm" id="notesPlay">${ic('play')} Lecture aléatoire</button></div>
    <label class="rch"><span class="sr">Chercher dans mes notes</span><input type="search" id="notesQ" placeholder="Chercher un titre ou un artiste dans mes notes…" autocomplete="off" value="${esc(ui.nq || '')}"></label>
    <div class="tabs" role="tablist" aria-label="Mes notes">${['like', 'meh', 'dislike'].map(r => `<button type="button" role="tab" id="tab-${r}" aria-controls="notesList" aria-selected="${ui.tab === r}" tabindex="${ui.tab === r ? 0 : -1}" data-tab="${r}">${ic(r === 'like' ? 'heart' : r === 'meh' ? 'meh' : 'nope')}${LAB[r]} <small>${nfr(c[r] || 0)}</small></button>`).join('')}</div>
    <ul class="nl" id="notesList" role="tabpanel" aria-labelledby="tab-${ui.tab}">${list.slice(0, ui.shown).map((e, i) => `<li><button type="button" class="nl-play" data-play="${i}" aria-hidden="true" tabindex="-1">${discHtml(e)}</button><button type="button" class="nl-txt" data-play="${i}" aria-label="Écouter ${esc(e.title)}, ${esc((e.artists || []).join(', '))}"><b>${esc(e.title)}</b><span>${esc((e.artists || []).join(', '))}${e.src === 'spotify' ? ' · like Spotify' : ''}</span></button>
      <span class="mini-seg" role="group" aria-label="Changer la note">${['dislike', 'meh', 'like'].map(r => `<button type="button" data-k="${esc(e.key)}" data-r="${r}" aria-pressed="${e.r === r}" aria-label="${LAB[r]}">${ic(r === 'like' ? 'heart' : r === 'meh' ? 'meh' : 'nope')}</button>`).join('')}</span></li>`).join('') || '<li class="empty">Aucune note ici pour l’instant.</li>'}</ul>
    ${list.length > ui.shown ? `<button type="button" class="more" id="notesMore">Afficher plus (${nfr(list.length - ui.shown)})</button>` : ''}

    <div class="pt"><h2>Écoute</h2></div>
    <div class="card">
      <div class="li"><div>Écouter avec, par défaut<small>Le plein écran le change pour la session.</small></div>
        <div class="sw2" role="group" aria-label="Source par défaut">${[['preview', '30 s'], ['spotify', 'Spotify']].map(([k, l]) => `<button type="button" data-src="${k}" aria-pressed="${(store.get('app.source', null) ?? defaultSource()) === k}" ${k === 'spotify' && !spOn() ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>
      <div class="li"><div>Pour quelqu’un d’autre<small>Rien n’est appris pendant cette session.</small></div>${tg('tgOther', profile.paused, 'Pour quelqu’un d’autre')}</div>
      <div class="li col"><div>Exclusions<small>Artistes et genres écartés avec ⊘ › Préciser.</small></div>
        ${[...Object.entries(R.excl.artists).map(([k, e]) => ['artists', k, 'Artiste', e.name]), ...Object.entries(R.excl.genres).map(([k, e]) => ['genres', k, 'Genre', e.name])].map(([kind, k, l, n]) => `<div class="ex"><span>${l} · <b>${esc(n)}</b></span><button type="button" data-unex="${kind}|${esc(k)}">Annuler</button></div>`).join('') || '<p class="muted">Aucune exclusion.</p>'}</div>
      <div class="li col"><div>Musique générée par IA<small>Jamais proposée : artistes IA reconnus publiquement, ceux que tu signales (« Fait par IA ? ») et la liste du robot.</small></div>
        ${Object.entries(IA.toi).map(([k, e]) => `<div class="ex"><span>IA · <b>${esc(e.name)}</b></span><button type="button" data-unia="${esc(e.name)}">Annuler</button></div>`).join('') || '<p class="muted">Tu n’as signalé aucun artiste.</p>'}</div>
    </div>

    <div class="pt"><h2 id="syH">Synchro entre appareils</h2></div>
    <div class="card sync-c" aria-labelledby="syH">
      <p class="muted">Connecte-toi avec ton compte Google : tes notes, tes artistes suivis et tes réglages te suivent automatiquement sur ton téléphone et ton ordinateur. Sans compte, tout reste dans ce navigateur.</p>
      <p class="sy-st" role="status">${NU.user ? (NU.etat === 'erreur' ? `Connecté (${esc(NU.user.email || NU.user.nom)}), mais la synchro a échoué : ${esc(NU.err)}.` : NU.etat === 'synchro' ? `Synchronisation de ${esc(NU.user.email || NU.user.nom)}…` : `Connecté : <b>${esc(NU.user.email || NU.user.nom)}</b>${NU.at ? ' · à jour à ' + new Date(NU.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}.`) : NU.etat === 'connexion' ? 'Connexion…' : 'Pas connecté.'}${NU.err && !NU.user ? `<br><span class="err">${esc(NU.err)}</span>` : ''}</p>
      <div class="sy-b">${NU.user ? '<button type="button" class="pill" id="nuNow">Synchroniser maintenant</button><button type="button" class="pill" id="nuOut">Se déconnecter</button>' : '<button type="button" class="pill go" id="nuIn">Continuer avec Google</button>'}</div>
      <details class="sy-gh"${ghOn() && !NU.user ? ' open' : ''}><summary>Synchro par dépôt GitHub (ancienne méthode, partagée avec le Labo)</summary>

      <p class="muted">Tes notes et tes artistes suivis, identiques sur ton téléphone et ton ordinateur, grâce à un dépôt GitHub privé à toi. C’est la même synchro que le Labo : si elle y est déjà réglée sur cet appareil, elle marche ici aussi.</p>
      <p class="sy-st" role="status">${ghOn() ? (SY.busy ? `Synchronisation avec ${esc(gh.repo)}…` : SY.err ? `Connecté à ${esc(gh.repo)}, mais la dernière synchro a échoué : ${esc(SY.err)}.` : `Connecté à <b>${esc(gh.repo)}</b>${SY.at ? ' · dernière synchro à ' + new Date(SY.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : ''}.`) : 'Pas de synchro sur cet appareil : tes notes restent dans ce navigateur.'}${ui.syMsg ? `<br><span class="${ui.syErr ? 'err' : ''}">${esc(ui.syMsg)}</span>` : ''}</p>
      <form id="syForm" class="sy-f" autocomplete="off">
        <label>Dépôt (pseudo/nom)<input type="text" id="syRepo" value="${esc(gh.repo)}" placeholder="ton-pseudo/sillons-notes" spellcheck="false" autocapitalize="off"></label>
        <label>Clé d’accès GitHub${ghOn() ? ' <small>(laisse vide pour garder la clé enregistrée)</small>' : ''}<input type="password" id="syTok" placeholder="${ghOn() ? '••••••••' : 'github_pat_…'}" autocomplete="off" spellcheck="false"></label>
        <button type="submit" class="pill">${ghOn() ? 'Mettre à jour' : 'Connecter'}</button>
      </form>
      ${ghOn() ? '<div class="sy-b"><button type="button" class="pill" id="syNow">Synchroniser maintenant</button><button type="button" class="pill" id="syOff">Désactiver sur cet appareil</button></div>' : ''}
          </details>
    </div>

    <div class="pt"><h2>Comptes</h2></div>
    <div class="card">
      <div class="li"><div>Spotify<small>${spOn() ? `Connecté${me?.name ? ' (' + esc(me.name) + ')' : ''} · ${nfr(R.likes.length)} likes${store.get('spLikesAt', 0) ? ', synchronisés le ' + new Date(store.get('spLikesAt', 0)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''}` : canSpotify ? 'Non connecté. Les extraits de 30 s marchent sans compte.' : 'La connexion se fait sur la version en ligne de Sillons.'}</small></div>
        ${spOn() ? '<button type="button" class="pill" id="spOut">Se déconnecter</button>' : `<button type="button" class="pill dark" id="spIn" ${canSpotify ? '' : 'disabled'}>Connecter</button>`}</div>
      ${spOn() ? `<div class="li"><div>Synchroniser mes likes Spotify<small>Ils deviennent des J’aime (déjà fait toutes les 12 h).</small></div><button type="button" class="pill" id="spSync">Synchroniser</button></div>
      <div class="li"><div>Mes J’aime → titres likés Spotify<small>Chaque J’aime est aussi liké sur Spotify.</small></div>${tg('tgAutoLike', store.get('autoLike', true), 'Envoyer mes J’aime vers Spotify')}</div>
      <details class="sp-diag"><summary>Diagnostic du lecteur Spotify</summary><pre id="spDiag" style="white-space:pre-wrap;font-size:12px;max-height:240px;overflow:auto">${esc(spJournal.join('\n') || 'Rien pour l’instant : lance un titre en mode Spotify, puis reviens ici.')}</pre><button type="button" class="pill" id="spDiagCopy">Copier le diagnostic</button></details>` : ''}
    </div>

    <div class="pt"><h2>Réglages</h2></div>
    <div class="card">
      <div class="li"><div>Réduire les animations<small>Disques fixes, pas de transitions. Suit aussi le réglage du téléphone.</small></div>${tg('tgMotion', store.get('app.reduceMotion', false), 'Réduire les animations')}</div>
      <div class="li"><div>Le guide du premier lancement</div><button type="button" class="pill" id="reGuide">Revoir le guide</button></div>
      <div class="li col"><div class="li-in"><div>Installer l’appli<small>${inst.installed ? 'Sillons tourne en appli installée sur cet appareil.' : inst.prompt ? 'Sur ' + (platform === 'desktop' ? 'cet ordinateur' : 'ton écran d’accueil') + ', comme une vraie appli.' : 'Une icône Sillons sur ' + (platform === 'desktop' ? 'ton ordinateur' : 'ton écran d’accueil') + '.'}</small></div>
        <button type="button" class="pill dark" id="instBtn" ${inst.installed ? 'disabled' : ''}>${inst.installed ? 'Installée' : 'Installer l’appli'}</button></div>
        ${ui.instMsg ? `<p class="inst-msg" role="status">${esc(ui.instMsg)}</p>` : ''}</div>
      <div class="li"><div>Version<small>${esc(VERSION)} · vérifiée à chaque ouverture</small></div><button type="button" class="pill" id="majBtn">Chercher une mise à jour</button></div>
    </div>

    <details class="labo"><summary>Le Labo <small>RÉSERVÉ AU FONDATEUR</small></summary>
      <p>Renégat (notes de 1 à 5 et réordonnancement de playlist), synchronisation GitHub, Archives, Tops et Pépites restent dans l’ancienne app pour l’instant. Tes notes sont partagées entre les deux.</p>
      <p><a class="pill dark" href="../">Ouvrir le Labo (ancienne app) ${ic('ext')}</a></p>
    </details>
  </div></div>`;
  if (scroll) scrollTo(0, scroll);
  $('#syForm', view)?.addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.currentTarget, b = f.querySelector('button'); b.disabled = true; b.textContent = 'Vérification…';
    try { ui.syMsg = await connecter($('#syRepo', view).value, $('#syTok', view).value); ui.syErr = false; } catch (e) { ui.syMsg = 'Connexion impossible : ' + e.message; ui.syErr = true; }
    draw();
  });
  const q = $('#folQ', view), res = $('#folRes', view);
  if (q) { brancherRecherche(q, res); q.addEventListener('input', () => { ui.folQ = q.value; }); if (ui.folQ) q.dispatchEvent(new Event('input')); }
  // recherche dans mes notes / dans une playlist : on redessine, puis on rend le curseur où il était
  for (const [id, k] of [['notesQ', 'nq'], ['plQ', 'plQ']]) {
    const inp = $('#' + id, view); if (!inp) continue;
    let tq = 0;
    inp.addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(() => { ui[k] = inp.value; const pos = inp.selectionStart; draw(); const n = $('#' + id, view); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch { } } }, 200); });
  }
}

function bind() {
  document.addEventListener('click', async e => {
    if (!view || !view.isConnected || !view.contains(e.target)) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'phOk') { store.set('app.portraitOk', Date.now()); toast('Merci : ton portrait est validé.'); draw(); }
    else if (t.id === 'phFix') { ui.fix = !ui.fix; draw(); }
    else if (t.dataset.hide) { const h = store.get('app.portraitHide', {}); h[t.dataset.hide] = Date.now(); store.set('app.portraitHide', h); draw(); }
    else if (t.id === 'phReset') { store.set('app.portraitHide', null); draw(); }
    else if (t.dataset.tab) { ui.tab = t.dataset.tab; ui.shown = 30; draw(); $(`#tab-${ui.tab}`)?.focus(); }
    else if (t.dataset.k && t.dataset.r) { const e2 = R.rates[t.dataset.k]; if (!e2) return; setRate(e2, e2.r === t.dataset.r ? null : t.dataset.r); }
    else if (t.dataset.play != null) { const L = notesListe().map(e => enItem(e, 'Tes notes · ' + LAB[ui.tab])); jouerChoisi(L, +t.dataset.play, 'Mes notes · ' + LAB[ui.tab]); }
    else if (t.id === 'notesPlay') { const L = melange(notesListe().map(e => enItem(e, 'Tes notes · ' + LAB[ui.tab]))); if (L.length) setQueue(L, { ctx: { label: 'Mes notes · ' + LAB[ui.tab] + ' (aléatoire)', tout: true }, autoplay: true }); }
    else if (t.dataset.pl != null) { await ouvrirPlaylist(t.dataset.pl); }
    else if (t.id === 'plBack') { ui.plOpen = null; ui.plT = null; ui.plQ = ''; draw(); }
    else if (t.dataset.plt != null) { const L = filtre(ui.plT || [], ui.plQ); jouerChoisi(L, +t.dataset.plt, 'Playlist · ' + ui.plNom); }
    else if (t.id === 'plShuffle') { const L = melange(filtre(ui.plT || [], ui.plQ)); if (L.length) setQueue(L, { ctx: { label: 'Playlist · ' + ui.plNom + ' (aléatoire)', tout: true }, autoplay: true }); }
    else if (t.id === 'suggBtn') { t.disabled = true; await proposerArtistes(); t.disabled = false; }
    else if (t.id === 'notesMore') { ui.shown += 50; draw(); }
    else if (t.dataset.src) { setSource(t.dataset.src, true); draw(); }
    else if (t.id === 'tgOther') { profile.paused = !profile.paused; session.set('other', profile.paused); emit('player', P); draw(); }
    else if (t.id === 'nuIn') { await nuConnecter(); draw(); }
    else if (t.id === 'nuOut') { await nuDeconnecter(); toast('Déconnecté : tes notes restent sur cet appareil.'); draw(); }
    else if (t.id === 'nuNow') { await synchroniserMaintenant(); toast('Synchronisé.'); draw(); }
    else if (t.id === 'syNow') { ui.syMsg = ''; await tirer(); draw(); }
    else if (t.id === 'syOff') { desactiver(); ui.syMsg = 'Synchro désactivée sur cet appareil (tes notes restent dans le dépôt).'; ui.syErr = false; draw(); }
    else if (t.dataset.unia) { signalerIA(t.dataset.unia, false); }
    else if (t.dataset.unf) { await basculerSuivi({ nom: t.dataset.unf }); draw(); }
    else if (t.dataset.unex) { const [kind, k] = t.dataset.unex.split('|'); unexclude(kind, k); }
    else if (t.id === 'spDiagCopy') { try { await navigator.clipboard.writeText(spJournal.join('\n')); toast('Diagnostic copié.'); } catch { toast('Copie impossible : sélectionne le texte à la main.', { err: true }); } }
    else if (t.id === 'spIn') { try { await spLogin(); } catch (err) { toast(err.message, { err: true }); } }
    else if (t.id === 'spOut') { spLogout(); toast('Spotify déconnecté sur cet appareil.'); draw(); }
    else if (t.id === 'spSync') { t.disabled = true; t.textContent = 'Synchronisation…'; try { const n = await syncLikes(); toast(`${nfr(R.likes.length)} likes synchronisés${n ? `, dont ${n} nouveaux J’aime` : ''}.`); } catch (err) { toast(spErrMsg(err), { err: true }); } draw(); }
    else if (t.id === 'tgAutoLike') { store.set('autoLike', !store.get('autoLike', true)); draw(); }
    else if (t.id === 'tgMotion') { const v = !store.get('app.reduceMotion', false); store.set('app.reduceMotion', v); motion.apply(v); draw(); }
    else if (t.id === 'reGuide') openGuide();
    else if (t.id === 'instBtn') { const r = await install(); ui.instMsg = r.msg; draw(); }
    else if (t.id === 'majBtn') { t.disabled = true; const v = await checkUpdate(true); toast(v == null ? 'Impossible de vérifier (réseau ?).' : v === VERSION ? 'Sillons est à jour.' : 'Nouvelle version trouvée : touche « Recharger » en haut.'); draw(); }
  });
  // onglets : flèches gauche / droite
  document.addEventListener('keydown', e => {
    const t = e.target.closest?.('[role="tab"][data-tab]'); if (!t || !view?.contains(t)) return;
    const order = ['like', 'meh', 'dislike'], d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
    e.preventDefault(); ui.tab = order[(order.indexOf(ui.tab) + d + 3) % 3]; draw(); $(`#tab-${ui.tab}`)?.focus();
  });
}
bind();
on('rates', () => { if (view?.isConnected) draw(); });
on('spotify', () => { if (view?.isConnected) draw(); });
on('install', () => { if (view?.isConnected) draw(); });
on('nuage', () => { if (view?.isConnected) draw(); });
on('synchro', () => { if (view?.isConnected && !view.contains(document.activeElement?.closest?.('#syForm'))) draw(); });
