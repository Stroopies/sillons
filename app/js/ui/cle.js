// Assistant « Ta clé Spotify » : chacun crée son propre Client ID (niveau Personnel de Spotify, gratuit) et le colle
// dans Sillons. Pas à pas, un écran par étape, tout ce qui doit être recopié a son bouton « Copier ».
// Ouvert à la fin du guide du premier lancement, et par « Relier Spotify » quand aucune clé n'est enregistrée.
// La clé (spCid) n'est pas un secret : elle suit le compte Sillons sur tous les appareils (REGLAGES de nuage.js).
import { esc } from '../util.js?v=2026.12.18-16';
import { store } from '../store.js?v=2026.12.18-16';
import { teinteBarre } from './couches.js?v=2026.12.18-16';
import { REDIRECT, spLogin, spLogout, spOn, canSpotify } from '../spotify.js?v=2026.12.18-16';
import { NU } from '../nuage.js?v=2026.12.18-16';
import { choisirExportSpotify } from '../import-spotify.js?v=2026.12.18-16';
import { toast } from './toast.js?v=2026.12.18-16';

const DASH = 'https://developer.spotify.com/dashboard';
const VUE = 'app.cleVue';
/** Trouve un Client ID (32 caractères hexadécimaux) dans ce qui a été collé : la clé seule, ou l'adresse de la page de l'appli. */
export const lireCle = s => (String(s || '').match(/(?:^|[^0-9a-f])([0-9a-f]{32})(?![0-9a-f])/i) || [])[1]?.toLowerCase() || '';
export const aCle = () => !!store.get('spCid', '');
export const cleVue = () => !!store.get(VUE, 0);

const NB = 4;   // étapes numérotées : espace développeur, appli, clé, connexion
let dlg = null, et = 'intro', cle = '';

const copier = (val, lab) => `<div class="cl-f"><span class="cl-l">${lab}</span><code>${esc(val)}</code><button type="button" class="cl-c" data-copie="${esc(val)}" aria-label="Copier ${esc(lab)}">Copier</button></div>`;
const aide = items => `<details class="cl-aide"><summary>Un souci ?</summary><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></details>`;
const pas = n => `<div class="cl-pas" aria-label="Étape ${n} sur ${NB}">${Array.from({ length: NB }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}<span>Étape ${n} / ${NB}</span></div>`;
const synchro = () => NU.user ? 'Ta clé suit ton compte Sillons : fais-le une seule fois, sur ordinateur ou sur téléphone.' : 'Conseil : c’est plus confortable sur un ordinateur.';

const ECRANS = {
  intro: () => `<h2 id="clH">Relier Spotify</h2>
    <div class="cl-mot">
      <p>Ces dernières années, Spotify ferme peu à peu l’accès à ses données aux applis indépendantes. Depuis 2026, une appli comme Sillons ne peut servir que <b>5 personnes</b>, sauf si elle appartient à une entreprise vérifiée par Spotify.</p>
      <p>Sillons est un projet perso et gratuit. La solution la plus simple : <b>chacun crée sa propre clé Spotify</b>. C’est gratuit, ça prend 5 minutes, et elle ne sert qu’à toi.</p>
    </div>
    <ul class="cl-gain"><li>Titres en entier au lieu des extraits de 30 s</li><li>Tes likes Spotify pour construire ton profil</li><li>Tes playlists dans Sillons</li></ul>
    <p class="cl-n">Sillons ne voit jamais ton mot de passe : tu te connectes chez Spotify, qui te demande ton accord.</p>
    <div class="cl-b"><button type="button" class="cl-btn" data-va="fin-plus-tard">Plus tard</button><button type="button" class="cl-btn go" data-va="premium">Créer ma clé</button></div>
    <button type="button" class="cl-lien" data-va="invite">Le créateur de Sillons t’a déjà ajouté ? Te connecter directement</button>`,

  premium: () => `<h2 id="clH">As-tu Spotify Premium ?</h2>
    <p>Spotify réserve les clés aux comptes <b>Premium</b>. Sans Premium, Sillons marche quand même : extraits de 30 s, et tes J’aime enregistrés dans Sillons.</p>
    <div class="cl-b"><button type="button" class="cl-btn" data-va="sans">Je n’ai pas Premium</button><button type="button" class="cl-btn go" data-va="dash">Oui, j’ai Premium</button></div>`,

  sans: () => `<h2 id="clH">Pas de souci</h2>
    <p>Écoute les extraits, garde ce qui te plaît avec ♥ : Sillons apprend de tes choix comme avec Spotify.</p>
    <p><b>Tu peux quand même importer tes likes Spotify</b> : sur spotify.com, Compte › Confidentialité › Télécharger tes données. Spotify t’envoie un fichier .zip par e-mail en quelques jours ; choisis-le ici.</p>
    <button type="button" class="cl-btn cl-big" data-import>Importer mon fichier Spotify</button>
    <p class="cl-n">Si tu passes à Premium un jour : Profil › Relier Spotify.</p>
    <div class="cl-b"><button type="button" class="cl-btn go" data-va="fermer">Compris</button></div>`,

  dash: () => `${pas(1)}<h2 id="clH">Ouvre l’espace développeur</h2>
    <p>Le bouton ouvre le site de Spotify dans un nouvel onglet. <b>Connecte-toi avec ton compte Spotify habituel</b>, celui avec Premium.</p>
    <a class="cl-btn go cl-big" href="${DASH}" target="_blank" rel="noopener" data-ouvert>Ouvrir developer.spotify.com ↗</a>
    <p class="cl-n">La première fois, Spotify te demande d’accepter ses conditions et parfois de confirmer ton adresse e-mail : fais-le, puis reviens ici. ${synchro()}</p>
    ${aide(['La page est en anglais : c’est normal, on te dit exactement quoi faire.', 'Tu ne vois pas le bouton <b>Create app</b> ? Vérifie ton e-mail : Spotify demande parfois de le confirmer avant.'])}
    <div class="cl-b"><button type="button" class="cl-btn" data-va="premium">‹ Retour</button><button type="button" class="cl-btn go" data-va="appli">J’y suis connecté</button></div>`,

  appli: () => `${pas(2)}<h2 id="clH">Crée l’appli</h2>
    <p>Clique sur <b>Create app</b>, puis remplis le formulaire. Copie chaque valeur ici et colle-la dans le bon champ :</p>
    ${copier('Sillons', 'App name')}
    ${copier('Mon accès à Sillons', 'App description')}
    ${copier(REDIRECT, 'Redirect URIs')}
    <p class="cl-n">Pour <b>Redirect URIs</b>, colle l’adresse puis clique sur <b>Add</b>. Elle doit être identique au caractère près, barre finale comprise.</p>
    <ol class="cl-ol"><li>Si Spotify demande quelles API tu utilises, coche <b>Web API</b> et <b>Web Playback SDK</b>.</li><li>Coche la case des conditions, puis clique sur <b>Save</b>.</li></ol>
    ${aide(['Laisse le champ <b>Website</b> vide, il est facultatif.', 'Tu as déjà une appli ? Tu peux t’en servir : ouvre-la, clique sur <b>Edit</b>, et ajoute juste l’adresse dans <b>Redirect URIs</b>.'])}
    <div class="cl-b"><button type="button" class="cl-btn" data-va="dash">‹ Retour</button><button type="button" class="cl-btn go" data-va="cle">C’est enregistré</button></div>`,

  cle: () => `${pas(3)}<h2 id="clH">Copie ta clé</h2>
    <p>Sur la page de ton appli, copie le <b>Client ID</b>, une suite de 32 lettres et chiffres. Tu peux aussi copier simplement <b>l’adresse de la page</b> dans ton navigateur : Sillons y trouve la clé tout seul.</p>
    <div class="cl-in"><input id="clCle" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Colle ici ta clé ou l’adresse de la page" value="${esc(cle)}" aria-describedby="clEtat"><button type="button" class="cl-btn" data-coller>Coller</button></div>
    <p class="cl-etat" id="clEtat" aria-live="polite"></p>
    <p class="cl-n">Ne copie pas le <b>Client secret</b> : Sillons n’en a pas besoin, et il ne doit être partagé avec personne.</p>
    <div class="cl-b"><button type="button" class="cl-btn" data-va="appli">‹ Retour</button><button type="button" class="cl-btn go" data-va="relier" disabled>Continuer</button></div>`,

  relier: () => `${pas(4)}<h2 id="clH">Dernière étape</h2>
    <p>Sillons t’envoie chez Spotify. Vérifie que c’est bien <b>le même compte</b> que sur l’espace développeur, puis accepte. Tu reviens ici tout seul.</p>
    <p class="cl-ok">Clé enregistrée : <code>${esc(cle.slice(0, 6))}…${esc(cle.slice(-4))}</code></p>
    ${aide(['Spotify affiche <b>INVALID_CLIENT: Invalid redirect URI</b> ? L’adresse de retour n’est pas exactement la bonne : reviens à l’étape 2 et recopie-la avec le bouton Copier.', 'Spotify affiche <b>Invalid client</b> ? La clé est incomplète : refais l’étape 3.', 'Spotify dit que tu n’es pas autorisé ? Tu es connecté avec un autre compte que celui qui a créé l’appli.'])}
    <div class="cl-b"><button type="button" class="cl-btn" data-va="cle">‹ Retour</button><button type="button" class="cl-btn go cl-big" data-relier>Relier mon Spotify</button></div>`,
};

function peindre() {
  dlg.querySelector('.cl-in-w').innerHTML = ECRANS[et]();
  dlg.dataset.et = et;
  if (et === 'cle') verifier();
  const f = dlg.querySelector('#clCle') || dlg.querySelector('.go:not([disabled])');
  setTimeout(() => f?.focus({ preventScroll: true }), 30);
}
function verifier() {
  const i = dlg.querySelector('#clCle'), e = dlg.querySelector('#clEtat'), go = dlg.querySelector('[data-va="relier"]');
  const v = i.value.trim(), c = lireCle(v);
  cle = c;
  go.disabled = !c;
  e.className = 'cl-etat' + (c ? ' ok' : v ? ' ko' : '');
  e.textContent = c ? `Clé trouvée : ${c.slice(0, 6)}…${c.slice(-4)}` : v ? 'Pas encore de clé là-dedans : il faut les 32 lettres et chiffres du Client ID.' : '';
}
function fermer() { dlg?.close(); }

async function relier(defaut) {
  if (!canSpotify) return toast('La connexion Spotify fonctionne sur la version en ligne de Sillons.', { err: true });
  const voulu = defaut ? '' : cle;   // invité : la clé de Sillons (spCid vide)
  if (store.get('spCid', '') !== voulu) { spLogout(); store.set('spCid', voulu); }
  store.set(VUE, Date.now());
  try { await spLogin(); } catch (err) { toast(err.message, { err: true }); }
}

/** Ouvre l'assistant. depuis : 'guide' (premier lancement), 'profil' (bouton Relier), 'changer' (nouvelle clé). */
export function ouvrirCle({ depuis = 'profil' } = {}) {
  if (spOn() && depuis !== 'changer' && depuis !== 'test') return;   // test : bouton temporaire des réglages avancés
  dlg?.remove();
  cle = store.get('spCid', '') || '';
  et = depuis === 'changer' ? 'cle' : 'intro';
  dlg = document.createElement('dialog'); dlg.className = 'cle'; dlg.setAttribute('aria-labelledby', 'clH');
  dlg.innerHTML = `<div class="cl-w"><button type="button" class="cl-x" data-va="fermer" aria-label="Fermer">×</button><div class="cl-in-w"></div></div>`;
  dlg.addEventListener('click', async e => {
    if (e.target === dlg) return fermer();
    const b = e.target.closest('button, a'); if (!b) return;
    if (b.dataset.copie != null) {
      try { await navigator.clipboard.writeText(b.dataset.copie); b.textContent = 'Copié ✓'; b.classList.add('ok'); setTimeout(() => { b.textContent = 'Copier'; b.classList.remove('ok'); }, 1600); }
      catch { const c = b.previousElementSibling; getSelection().selectAllChildren(c); toast('Copie impossible ici : le texte est sélectionné, copie-le à la main.'); }
    } else if (b.hasAttribute('data-coller')) {
      try { const t = await navigator.clipboard.readText(); const i = dlg.querySelector('#clCle'); i.value = t.trim(); verifier(); }
      catch { dlg.querySelector('#clCle').focus(); toast('Colle avec un appui long dans le champ (ou Ctrl+V).'); }
    } else if (b.hasAttribute('data-relier')) relier(false);
    else if (b.hasAttribute('data-import')) choisirExportSpotify((m, err) => { toast(m, { err }); if (!err) fermer(); });
    else if (b.hasAttribute('data-ouvert')) store.set(VUE, Date.now());
    else if (b.dataset.va === 'fermer') fermer();
    else if (b.dataset.va === 'fin-plus-tard') { store.set(VUE, Date.now()); fermer(); toast('Tu pourras relier Spotify plus tard : Profil › Relier Spotify.'); }
    else if (b.dataset.va === 'invite') relier(true);
    else if (b.dataset.va) { if (b.dataset.va === 'sans') store.set(VUE, Date.now()); et = b.dataset.va; peindre(); }
  });
  dlg.addEventListener('input', e => { if (e.target.id === 'clCle') verifier(); });
  dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'clCle' && cle) { et = 'relier'; peindre(); } });
  dlg.addEventListener('close', () => { dlg?.remove(); dlg = null; });
  document.body.appendChild(dlg); peindre(); dlg.showModal(); const rend = teinteBarre(); dlg.addEventListener('close', rend);
}
