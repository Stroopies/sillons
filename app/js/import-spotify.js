// Importer ses likes Spotify sans compte Premium ni connexion : le fichier de « Télécharger tes données » de Spotify
// (Compte › Confidentialité). On accepte le .zip reçu par e-mail tel quel, ou YourLibrary.json déjà extrait.
// Les titres aimés deviennent des J'aime (comme la synchro Spotify) ; rien n'est envoyé nulle part.
import { store } from './store.js?v=2026.12.18-31';
import { emit } from './events.js?v=2026.12.18-31';
import { R, getRate } from './rates.js?v=2026.12.18-31';
import { t as _t, LOC } from './i18n.js?v=2026.12.18-31';

/** Lit un .zip (en-tête central) et rend le contenu texte du premier fichier dont le nom finit par `fin`. */
async function dansLeZip(buf, fin) {
  const d = new DataView(buf), u8 = new Uint8Array(buf);
  let e = -1; for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (d.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('Ce fichier .zip est illisible.');
  const n = d.getUint16(e + 10, true); let p = d.getUint32(e + 16, true);
  for (let k = 0; k < n; k++) {
    if (d.getUint32(p, true) !== 0x02014b50) break;
    const meth = d.getUint16(p + 10, true), taille = d.getUint32(p + 20, true), ln = d.getUint16(p + 28, true), lx = d.getUint16(p + 30, true), lc = d.getUint16(p + 32, true), off = d.getUint32(p + 42, true);
    const nom = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + ln));
    if (nom.endsWith(fin)) {
      const debut = off + 30 + d.getUint16(off + 26, true) + d.getUint16(off + 28, true), brut = u8.subarray(debut, debut + taille);
      if (meth === 0) return new TextDecoder().decode(brut);
      if (meth !== 8 || !('DecompressionStream' in window)) throw new Error('Ouvre le .zip et choisis plutôt le fichier YourLibrary.json qu’il contient.');
      return await new Response(new Blob([brut]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    p += 46 + ln + lx + lc;
  }
  throw new Error('Pas de fichier YourLibrary.json dans ce .zip : c’est bien l’export « Données du compte » de Spotify ?');
}

/** Importe le fichier choisi. Renvoie { nouveaux, total }. */
export async function importerExportSpotify(fichier) {
  const buf = await fichier.arrayBuffer();
  const texte = /\.zip$/i.test(fichier.name) || new Uint8Array(buf, 0, 2).join() === '80,75' ? await dansLeZip(buf, 'YourLibrary.json') : new TextDecoder().decode(buf);
  let j; try { j = JSON.parse(texte); } catch { throw new Error('Ce fichier n’est pas un export Spotify lisible.'); }
  const titres = Array.isArray(j?.tracks) ? j.tracks : null;
  if (!titres) throw new Error('Pas de titres aimés dans ce fichier : il faut YourLibrary.json.');
  let nouveaux = 0; const maintenant = Date.now();
  for (const t of titres) {
    const id = String(t?.uri || '').split(':')[2]; if (!id || !t.track) continue;
    const key = 'sp' + id, it = { key, title: t.track, artists: [t.artist || ''].filter(Boolean) };
    if (getRate(it) || R.dels[key]) continue;   // déjà noté, ou retiré exprès dans Sillons
    R.rates[key] = { key, title: t.track, artists: it.artists, year: 0, cover: '', spUri: t.uri, spArtist: '', r: 'like', at: maintenant - nouveaux, src: 'spotify' };
    nouveaux++;
  }
  if (nouveaux) store.set('rates', R.rates);
  emit('rates', {}); emit('sync', 'rates');
  return { nouveaux, total: titres.length };
}

/** Ouvre le sélecteur de fichier puis importe ; `fini(message, erreur)` reçoit le résultat à afficher. */
export function choisirExportSpotify(fini) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.zip,.json,application/zip,application/json';
  i.onchange = async () => {
    const f = i.files?.[0]; if (!f) return;
    try { const r = await importerExportSpotify(f); fini(r.nouveaux ? `${_t("{0} likes Spotify importés en J’aime.", [r.nouveaux.toLocaleString(LOC)])}` : `${_t("Rien de nouveau : tes {0} likes sont déjà là.", [r.total.toLocaleString(LOC)])}`); }
    catch (e) { fini(e.message || _t("Import impossible."), true); }
  };
  i.click();
}
