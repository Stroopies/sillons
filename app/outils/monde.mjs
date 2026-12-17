// Génère app/js/mondes/monde-110m.js : le fond de carte d'Ailleurs (passeport, tableau des départs), hors ligne.
// Source : world-atlas (Natural Earth 1:110 M, domaine public), pays en TopoJSON -> chemins SVG par pays (clé ISO
// alpha-2, Antarctique compris : « aq »), projetés avec la projection d'ailleurs-carte.js (Natural Earth I, monde
// entier). Aussi : le contour du globe (SPHERE, la mer) et un canevas de méridiens et parallèles (GRAT, tous les 30°).
// Les anneaux à cheval sur l'antiméridien (Russie, Fidji) sont coupés à ±180° (rien ne déborde du globe) ;
// l'Antarctique descend jusqu'au pôle (bord inférieur arrondi de la projection).
// Usage (une fois, quand on veut régénérer) :
//   mkdir /tmp/geo && cd /tmp/geo && npm init -y && npm install world-atlas topojson-client i18n-iso-countries
//   node /home/claude/sillons/app/outils/monde.mjs /tmp/geo/node_modules
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ici = path.dirname(fileURLToPath(import.meta.url));
const nm = path.resolve(process.argv[2] || 'node_modules');
const req = createRequire(path.join(nm, 'x.js'));
const topo = req('world-atlas/countries-110m.json');
const { feature } = req('topojson-client');
const iso = req('i18n-iso-countries');
// la projection est celle de l'appli (module ES du navigateur, chargé tel quel)
const src = readFileSync(path.join(ici, '../js/mondes/ailleurs-carte.js'), 'utf8');
const { proj, W, H } = await import('data:text/javascript,' + encodeURIComponent(src));

const P = (lon, lat) => proj(lon, lat).map(v => Math.round(v * 10)); // dixièmes d'unité
const SPECIAUX = { Kosovo: 'xk', 'N. Cyprus': 'xnc', Somaliland: 'xso', Antarctica: 'aq' };

/** Coupe un anneau (lon, lat) par le demi-plan lon ≤ L (s = 1) ou lon ≥ L (s = −1) ; densifie le long de la coupe. */
function couper(ring, L, s) {
  const dedans = p => s * (p[0] - L) <= 1e-9, out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], ia = dedans(a), ib = dedans(b);
    if (ia) out.push(a);
    if (ia !== ib) { const t = (L - a[0]) / (b[0] - a[0]); out.push([L, a[1] + t * (b[1] - a[1])]); }
  }
  // le long de la coupe, le bord du globe est courbe : on ajoute des points tous les 2°
  const d = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i], b = out[(i + 1) % out.length]; d.push(a);
    if (Math.abs(a[0] - L) < 1e-9 && Math.abs(b[0] - L) < 1e-9) { const n = Math.floor(Math.abs(b[1] - a[1]) / 2); for (let k = 1; k < n; k++) d.push([L, a[1] + (b[1] - a[1]) * k / n]); }
  }
  return d;
}
/** Anneau -> morceaux (lon, lat) dans [−180, 180]. */
function morceaux(ring, pole) {
  if (!ring.some(([l], i) => i && Math.abs(l - ring[i - 1][0]) > 180)) return [ring];
  if (pole) { // Antarctique : la fermeture le long de l'antiméridien passe par le pôle Sud
    const r = [];
    for (let i = 0; i < ring.length; i++) { const p = ring[i]; if (i && Math.abs(p[0] - ring[i - 1][0]) > 180) r.push([ring[i - 1][0], -90], [p[0], -90]); r.push(p); }
    return [r];
  }
  const u = [ring[0]];
  for (let i = 1; i < ring.length; i++) { let l = ring[i][0]; while (l - u[i - 1][0] > 180) l -= 360; while (l - u[i - 1][0] < -180) l += 360; u.push([l, ring[i][1]]); }
  const min = Math.min(...u.map(p => p[0])), max = Math.max(...u.map(p => p[0])), R = [];
  if (min < -180) R.push(couper(u, -180, -1), couper(u.map(([l, a]) => [l + 360, a]), 180, 1));
  if (max > 180) R.push(couper(u, 180, 1), couper(u.map(([l, a]) => [l - 360, a]), -180, -1));
  return R.filter(r => r.length >= 3);
}
/** Anneau (lon, lat) -> chemin SVG relatif, au dixième. */
function chemin(r, ferme = true) {
  const pts = r.map(([lon, lat]) => P(lon, lat));
  if (ferme && pts.length > 1 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
  let s = '', [x0, y0] = pts[0], n = 0;
  for (let i = 1; i < pts.length; i++) { const dx = pts[i][0] - x0, dy = pts[i][1] - y0; if (!dx && !dy) continue; s += ' ' + (dx / 10) + ' ' + (dy / 10); x0 += dx; y0 += dy; n++; }
  if (ferme && n < 2) return '';
  return `M${pts[0][0] / 10} ${pts[0][1] / 10}l${s.trim()}${ferme ? 'z' : ''}`.replace(/ -/g, '-');
}
const out = {};
for (const f of feature(topo, topo.objects.countries).features) {
  const a2 = SPECIAUX[f.properties.name] || (f.id && iso.numericToAlpha2(f.id))?.toLowerCase();
  if (!a2) { console.warn('sans code :', f.id, f.properties.name); continue; }
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '';
  for (const poly of polys) for (const ring of poly) for (const m of morceaux(ring, a2 === 'aq')) d += chemin(m);
  out[a2] = (out[a2] || '') + d;
}
// contour du globe : bord est (180°) du pôle Nord au pôle Sud, puis bord ouest (−180°) en remontant
const bord = [];
for (let a = 90; a >= -90; a -= 1) bord.push([180, a]);
for (let a = -90; a <= 90; a += 1) bord.push([-180, a]);
const SPHERE = chemin(bord);
let GRAT = '';
for (let l = -150; l <= 150; l += 30) { const m = []; for (let a = -90; a <= 90; a += 3) m.push([l, a]); GRAT += chemin(m, false); }
for (let a = -60; a <= 60; a += 30) { const m = []; for (let l = -180; l <= 180; l += 4) m.push([l, a]); GRAT += chemin(m, false); }

const dest = path.join(ici, '../js/mondes/monde-110m.js');
const js = `// Fond de carte d'Ailleurs, généré par app/outils/monde.mjs (ne pas modifier à la main).
// Natural Earth 1:110 M via world-atlas (domaine public). Un chemin SVG par pays, clé ISO alpha-2 (Antarctique : aq),
// projection Natural Earth I d'ailleurs-carte.js, cadre ${W} × ${H}. SPHERE : contour du globe ; GRAT : méridiens et parallèles (30°).
export const SPHERE = ${JSON.stringify(SPHERE)};
export const GRAT = ${JSON.stringify(GRAT)};
export const PAYS = ${JSON.stringify(out).replace(/","/g, '",\n"')};
`;
writeFileSync(dest, js);
console.log(Object.keys(out).length, 'pays,', (Buffer.byteLength(js) / 1024).toFixed(1), 'Ko ->', dest);
