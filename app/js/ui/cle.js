// Assistant « Ta clé Spotify » : chacun crée son propre Client ID (niveau Personnel de Spotify, gratuit) et le colle
// dans Sillons. Pas à pas, un écran par étape, tout ce qui doit être recopié a son bouton « Copier ».
// Ouvert à la fin du guide du premier lancement, et par « Relier Spotify » quand aucune clé n'est enregistrée.
// La clé (spCid) n'est pas un secret : elle suit le compte Sillons sur tous les appareils (REGLAGES de nuage.js).
import { esc } from '../util.js?v=2026.12.18-66';
import { store } from '../store.js?v=2026.12.18-66';
import { teinteBarre } from './couches.js?v=2026.12.18-66';
import { REDIRECT, spLogin, spLogout, spOn, canSpotify } from '../spotify.js?v=2026.12.18-66';
import { NU } from '../nuage.js?v=2026.12.18-66';
import { choisirExportSpotify } from '../import-spotify.js?v=2026.12.18-66';
import { toast } from './toast.js?v=2026.12.18-66';
import { t as _t } from '../i18n.js?v=2026.12.18-66';

const DASH = 'https://developer.spotify.com/dashboard';
const VUE = 'app.cleVue';
/** Trouve un Client ID (32 caractères hexadécimaux) dans ce qui a été collé : la clé seule, ou l'adresse de la page de l'appli. */
export const lireCle = s => (String(s || '').match(/(?:^|[^0-9a-f])([0-9a-f]{32})(?![0-9a-f])/i) || [])[1]?.toLowerCase() || '';
export const aCle = () => !!store.get('spCid', '');
export const cleVue = () => !!store.get(VUE, 0);

const NB = 4;   // étapes numérotées : espace développeur, appli, clé, connexion
let dlg = null, et = 'intro', cle = '';

const copier = (val, lab) => `<div class="cl-f"><span class="cl-l">${lab}</span><code>${esc(val)}</code><button type="button" class="cl-c" data-copie="${esc(val)}" aria-label="${_t("Copier {0}", [esc(lab)])}">${_t("Copier")}</button></div>`;
const aide = items => `<details class="cl-aide"><summary>${_t("Un souci ?")}</summary><ul>${items.map(x => `<li>${x}</li>`).join('')}</ul></details>`;
const pas = n => `<div class="cl-pas" aria-label="${_t("Étape {0} sur {1}", [n, NB])}">${Array.from({ length: NB }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}<span>${_t("Étape {0} / {1}", [n, NB])}</span></div>`;
const synchro = () => NU.user ? _t("Ta clé suit ton compte Sillons : fais-le une seule fois, sur ordinateur ou sur téléphone.") : _t("Conseil : c’est plus confortable sur un ordinateur.");

const ECRANS = {
  intro: () => `<h2 id="clH">${_t("Relier Spotify")}</h2>
    <div class="cl-mot">
      <p>${_t("Ces dernières années, Spotify ferme peu à peu l’accès à ses données aux applis indépendantes. Depuis 2026, une appli comme Sillons ne peut servir que <b>5 personnes</b>, sauf si elle appartient à une entreprise vérifiée par Spotify.")}</p>
      <p>${_t("Sillons est un projet perso et gratuit. La solution la plus simple : <b>chacun crée sa propre clé Spotify</b>. C’est gratuit, ça prend 5 minutes, et elle ne sert qu’à toi.")}</p>
    </div>
    <ul class="cl-gain"><li>${_t("Titres en entier au lieu des extraits de 30 s")}</li><li>${_t("Tes likes Spotify pour construire ton profil")}</li><li>${_t("Tes playlists dans Sillons")}</li></ul>
    <p class="cl-n">${_t("Sillons ne voit jamais ton mot de passe : tu te connectes chez Spotify, qui te demande ton accord.")}</p>
    <div class="cl-b"><button type="button" class="cl-btn" data-va="fin-plus-tard">${_t("Plus tard")}</button><button type="button" class="cl-btn go" data-va="premium">${_t("Créer ma clé")}</button></div>
    <button type="button" class="cl-lien" data-va="invite">${_t("Le créateur de Sillons t’a déjà ajouté ? Te connecter directement")}</button>`,

  premium: () => `<h2 id="clH">${_t("As-tu Spotify Premium ?")}</h2>
    <p>${_t("Spotify réserve les clés aux comptes <b>Premium</b>. Sans Premium, Sillons marche quand même : extraits de 30 s, et tes J’aime enregistrés dans Sillons.")}</p>
    <div class="cl-b"><button type="button" class="cl-btn" data-va="sans">${_t("Je n’ai pas Premium")}</button><button type="button" class="cl-btn go" data-va="dash">${_t("Oui, j’ai Premium")}</button></div>`,

  sans: () => `<h2 id="clH">${_t("Pas de souci")}</h2>
    <p>${_t("Écoute les extraits, garde ce qui te plaît avec ♥ : Sillons apprend de tes choix comme avec Spotify.")}</p>
    <p>${_t("<b>Tu peux quand même importer tes likes Spotify</b> : sur spotify.com, Compte › Confidentialité › Télécharger tes données. Spotify t’envoie un fichier .zip par e-mail en quelques jours ; choisis-le ici.")}</p>
    <button type="button" class="cl-btn cl-big" data-import>${_t("Importer mon fichier Spotify")}</button>
    <p class="cl-n">${_t("Si tu passes à Premium un jour : Profil › Relier Spotify.")}</p>
    <div class="cl-b"><button type="button" class="cl-btn go" data-va="fermer">${_t("Compris")}</button></div>`,

  dash: () => `${pas(1)}<h2 id="clH">${_t("Ouvre l’espace développeur")}</h2>
    <p>${_t("Le bouton ouvre le site de Spotify dans un nouvel onglet. <b>Connecte-toi avec ton compte Spotify habituel</b>, celui avec Premium.")}</p>
    <a class="cl-btn go cl-big" href="${DASH}" target="_blank" rel="noopener" data-ouvert>${_t("Ouvrir developer.spotify.com ↗")}</a>
    <p class="cl-n">${_t("La première fois, Spotify te demande d’accepter ses conditions et parfois de confirmer ton adresse e-mail : fais-le, puis reviens ici. {0}", [synchro()])}</p>
    ${aide([_t("La page est en anglais : c’est normal, on te dit exactement quoi faire."), `${_t("Tu ne vois pas le bouton <b>Create app</b> ? Vérifie ton e-mail : Spotify demande parfois de le confirmer avant.")}`])}
    <div class="cl-b"><button type="button" class="cl-btn" data-va="premium">${_t("‹ Retour")}</button><button type="button" class="cl-btn go" data-va="appli">${_t("J’y suis connecté")}</button></div>`,

  appli: () => `${pas(2)}<h2 id="clH">${_t("Crée l’appli")}</h2>
    <p>${_t("Clique sur <b>Create app</b>, puis remplis le formulaire. Copie chaque valeur ici et colle-la dans le bon champ :")}</p>
    ${copier('Sillons', _t("App name"))}
    ${copier(_t("Mon accès à Sillons"), _t("App description"))}
    ${copier(REDIRECT, _t("Redirect URIs"))}
    <p class="cl-n">${_t("Pour <b>Redirect URIs</b>, colle l’adresse puis clique sur <b>Add</b>. Elle doit être identique au caractère près, barre finale comprise.")}</p>
    <p class="cl-vide"><b>Website</b><span>${_t("n’écris rien : laisse ce champ vide")}</span></p>
    <ol class="cl-ol"><li>${_t("Si Spotify demande quelles API tu utilises, coche <b>Web API</b> et <b>Web Playback SDK</b>.")}</li><li>${_t("Coche la case des conditions, puis clique sur <b>Save</b>.")}</li></ol>
    ${aide([`${_t("Tu as déjà une appli ? Tu peux t’en servir : ouvre-la, clique sur <b>Edit</b>, et ajoute juste l’adresse dans <b>Redirect URIs</b>.")}`])}
    <div class="cl-b"><button type="button" class="cl-btn" data-va="dash">${_t("‹ Retour")}</button><button type="button" class="cl-btn go" data-va="cle">${_t("C’est enregistré")}</button></div>`,

  cle: () => `${pas(3)}<h2 id="clH">${_t("Copie ta clé")}</h2>
    <p>${_t("Sur la page de ton appli, copie le <b>Client ID</b>, une suite de 32 lettres et chiffres. Tu peux aussi copier simplement <b>l’adresse de la page</b> dans ton navigateur : Sillons y trouve la clé tout seul.")}</p>
    <div class="cl-in"><input id="clCle" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${_t("Colle ici ta clé ou l’adresse de la page")}" value="${esc(cle)}" aria-describedby="clEtat"><button type="button" class="cl-btn" data-coller>${_t("Coller")}</button></div>
    <p class="cl-etat" id="clEtat" aria-live="polite"></p>
    <p class="cl-n">${_t("Ne copie pas le <b>Client secret</b> : Sillons n’en a pas besoin, et il ne doit être partagé avec personne.")}</p>
    <div class="cl-b"><button type="button" class="cl-btn" data-va="appli">${_t("‹ Retour")}</button><button type="button" class="cl-btn go" data-va="relier" disabled>${_t("Continuer")}</button></div>`,

  relier: () => `${pas(4)}<h2 id="clH">${_t("Dernière étape")}</h2>
    <p>${_t("Sillons t’envoie chez Spotify. Vérifie que c’est bien <b>le même compte</b> que sur l’espace développeur, puis accepte. Tu reviens ici tout seul.")}</p>
    <p class="cl-ok">${_t("Clé enregistrée : <code>{0}…{1}</code>", [esc(cle.slice(0, 6)), esc(cle.slice(-4))])}</p>
    ${aide([`${_t("Spotify affiche <b>INVALID_CLIENT: Invalid redirect URI</b> ? L’adresse de retour n’est pas exactement la bonne : reviens à l’étape 2 et recopie-la avec le bouton Copier.")}`, `${_t("Spotify affiche <b>Invalid client</b> ? La clé est incomplète : refais l’étape 3.")}`, _t("Spotify dit que tu n’es pas autorisé ? Tu es connecté avec un autre compte que celui qui a créé l’appli.")])}
    <div class="cl-b"><button type="button" class="cl-btn" data-va="cle">${_t("‹ Retour")}</button><button type="button" class="cl-btn go cl-big" data-relier>${_t("Relier mon Spotify")}</button></div>`,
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
  e.textContent = c ? `${_t("Clé trouvée : {0}…{1}", [c.slice(0, 6), c.slice(-4)])}` : v ? _t("Pas encore de clé là-dedans : il faut les 32 lettres et chiffres du Client ID.") : '';
}
function fermer() { dlg?.close(); }

async function relier(defaut) {
  if (!canSpotify) return toast(_t("La connexion Spotify fonctionne sur la version en ligne de Sillons."), { err: true });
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
  dlg.innerHTML = `<div class="cl-w"><button type="button" class="cl-x" data-va="fermer" aria-label="${_t("Fermer")}">×</button><div class="cl-in-w"></div></div>`;
  dlg.addEventListener('click', async e => {
    if (e.target === dlg) return fermer();
    const b = e.target.closest('button, a'); if (!b) return;
    if (b.dataset.copie != null) {
      try { await navigator.clipboard.writeText(b.dataset.copie); b.textContent = _t("Copié ✓"); b.classList.add('ok'); setTimeout(() => { b.textContent = _t("Copier"); b.classList.remove('ok'); }, 1600); }
      catch { const c = b.previousElementSibling; getSelection().selectAllChildren(c); toast(_t("Copie impossible ici : le texte est sélectionné, copie-le à la main.")); }
    } else if (b.hasAttribute('data-coller')) {
      try { const t = await navigator.clipboard.readText(); const i = dlg.querySelector('#clCle'); i.value = t.trim(); verifier(); }
      catch { dlg.querySelector('#clCle').focus(); toast(_t("Colle avec un appui long dans le champ (ou Ctrl+V).")); }
    } else if (b.hasAttribute('data-relier')) relier(false);
    else if (b.hasAttribute('data-import')) choisirExportSpotify((m, err) => { toast(m, { err }); if (!err) fermer(); });
    else if (b.hasAttribute('data-ouvert')) store.set(VUE, Date.now());
    else if (b.dataset.va === 'fermer') fermer();
    else if (b.dataset.va === 'fin-plus-tard') { store.set(VUE, Date.now()); fermer(); toast(_t("Tu pourras relier Spotify plus tard : Profil › Relier Spotify.")); }
    else if (b.dataset.va === 'invite') relier(true);
    else if (b.dataset.va) { if (b.dataset.va === 'sans') store.set(VUE, Date.now()); et = b.dataset.va; peindre(); }
  });
  dlg.addEventListener('input', e => { if (e.target.id === 'clCle') verifier(); });
  dlg.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'clCle' && cle) { et = 'relier'; peindre(); } });
  dlg.addEventListener('close', () => { dlg?.remove(); dlg = null; });
  document.body.appendChild(dlg); peindre(); dlg.showModal(); const rend = teinteBarre(); dlg.addEventListener('close', rend);
}
