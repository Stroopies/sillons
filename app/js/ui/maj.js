// Mises à jour et installation de l'appli.
//  - Mise à jour : au démarrage, puis au retour sur l'appli (au plus toutes les 30 min), on lit version.json sans cache.
//    Si la version en ligne diffère de celle qui tourne, un bandeau propose « Recharger » ; le rechargement passe
//    par une adresse neuve (?v=…) pour ne jamais retomber sur un vieux index.html en cache.
//  - Installation : Chrome fournit « beforeinstallprompt » quand l'appli est installable ; on le garde pour le bouton
//    « Installer l'appli » (Profil › Réglages) et un petit bandeau discret sur l'accueil. Sinon : instructions manuelles.
import { VERSION } from '../version.js?v=2026.12.18-46';
import { store } from '../store.js?v=2026.12.18-46';
import { $, esc } from '../util.js?v=2026.12.18-46';
import { emit, on } from '../events.js?v=2026.12.18-46';
import { t as _t } from '../i18n.js?v=2026.12.18-46';

// ---------------- mise à jour ----------------
let lastCheck = 0, shownFor = '';
export async function checkUpdate(force) {
  if (!force && Date.now() - lastCheck < 30 * 60e3) return null;
  lastCheck = Date.now();
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return null;
    const { version } = await r.json();
    if (version && version !== VERSION && shownFor !== version) { shownFor = version; banner(version); }
    return version;
  } catch { return null; }
}
function banner(v) {
  const b = $('#majBar'); if (!b) return;
  b.innerHTML = `<span>${_t("Nouvelle version de Sillons disponible.")}</span><button type="button" id="majGo">${_t("Recharger")}</button><button type="button" class="x" id="majX" aria-label="${_t("Plus tard")}">✕</button>`;
  b.hidden = false;
  $('#majGo').onclick = () => reloadTo(v);
  $('#majX').onclick = () => { b.hidden = true; };
}
export function reloadTo(v) {
  const u = new URL(location.href); u.searchParams.set('v', v || Date.now());
  location.replace(u.pathname + u.search + u.hash);
}
// après un rechargement « ?v=… », on nettoie l'adresse
{ const u = new URL(location.href); if (u.searchParams.has('v')) { u.searchParams.delete('v'); history.replaceState(null, '', u.pathname + u.search + u.hash); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(false); });

// ---------------- installation ----------------
export const inst = { prompt: null, installed: false };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
inst.installed = standalone();
addEventListener('beforeinstallprompt', e => { e.preventDefault(); inst.prompt = e; emit('install', inst); showInstallBar(); });
addEventListener('appinstalled', () => { inst.installed = true; inst.prompt = null; $('#instBar') && ($('#instBar').hidden = true); emit('install', inst); });

const ua = navigator.userAgent;
export const platform = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(ua) ? 'android' : 'desktop';
/** Instructions manuelles quand le navigateur ne propose pas l'installation lui-même. */
export function manualSteps() {
  if (platform === 'ios') return _t("Dans Safari : touche Partager (le carré avec une flèche), puis « Sur l’écran d’accueil ».");
  if (platform === 'android') return _t("Dans Chrome : menu ⋮ en haut à droite, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».");
  return _t("Dans Chrome ou Edge : l’icône d’installation à droite de la barre d’adresse, ou menu ⋮ › « Installer Sillons ». Si l’appli était installée puis supprimée, elle peut aussi se réinstaller depuis ce menu.");
}
/** Lance l'installation : fenêtre de Chrome si disponible ; sinon renvoie les instructions à afficher. */
export async function install() {
  if (inst.installed) return { done: true, msg: _t("Sillons est déjà installée sur cet appareil.") };
  if (inst.prompt) {
    const p = inst.prompt; inst.prompt = null;
    p.prompt(); const r = await p.userChoice.catch(() => ({ outcome: 'dismissed' }));
    emit('install', inst);
    return r.outcome === 'accepted' ? { done: true, msg: _t("Installation lancée.") } : { done: false, msg: _t("Installation annulée. Tu peux la relancer plus tard depuis ce bouton.") };
  }
  return { done: false, manual: true, msg: manualSteps() };
}
function showInstallBar() {
  const b = $('#instBar'); if (!b || inst.installed || store.get('app.instHide', 0) > Date.now() - 30 * 864e5) return;
  b.innerHTML = `<span>${_t("Installer Sillons sur {0} ?", [platform === 'desktop' ? _t("cet ordinateur") : _t("l’écran d’accueil")])}</span><button type="button" id="instGo">${_t("Installer")}</button><button type="button" class="x" id="instX" aria-label="${_t("Pas maintenant")}">✕</button>`;
  b.hidden = false;
  $('#instGo').onclick = async () => { const r = await install(); b.hidden = true; if (r.msg) emit('toast', { msg: r.msg }); };
  $('#instX').onclick = () => { b.hidden = true; store.set('app.instHide', Date.now()); };
}
on('route', r => { const b = $('#instBar'); if (b && r !== '') b.hidden = true; else if (inst.prompt) showInstallBar(); });
export { VERSION, esc };
