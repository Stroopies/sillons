// Génère app/js/mondes/monde-110m.js : le fond de carte d'Ailleurs (passeport, tableau des départs), hors ligne.
// Source : world-atlas (Natural Earth 1:110 M, domaine public), pays en TopoJSON -> chemins SVG par pays,
// projetés comme ailleurs-carte.js (équirectangulaire : x = (lon + 180) × 2,56 ; y = (76 − lat) × 2,56), clé ISO alpha-2.
// Usage (une fois, quand on veut régénérer) :
//   mkdir /tmp/geo && cd /tmp/geo && npm init -y && npm install world-atlas topojson-client i18n-iso-countries
//   node /home/claude/sillons/app/outils/monde.mjs /tmp/geo/node_modules
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const nm = path.resolve(process.argv[2] || 'node_modules');
const req = createRequire(path.join(nm, 'x.js'));
const topo = req('world-atlas/countries-110m.json');
const { feature } = req('topojson-client');
const iso = req('i18n-iso-countries');

const K = 2.56, P = (lon, lat) => [Math.round((lon + 180) * K * 10), Math.round((76 - lat) * K * 10)]; // dixièmes d'unité
const SPECIAUX = { Kosovo: 'xk', 'N. Cyprus': 'xnc', Somaliland: 'xso' };
const out = {};
for (const f of feature(topo, topo.objects.countries).features) {
  if (f.id === '010') continue; // Antarctique : hors du cadre
  const a2 = (f.id && iso.numericToAlpha2(f.id))?.toLowerCase() || SPECIAUX[f.properties.name];
  if (!a2) { console.warn('sans code :', f.id, f.properties.name); continue; }
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '';
  for (const poly of polys) for (const ring of poly) {
    // anneaux à cheval sur l'antiméridien (Russie, Fidji) : on les déroule vers l'est au lieu d'un trait à travers la carte
    const saute = ring.some(([l], i) => i && Math.abs(l - ring[i - 1][0]) > 180);
    const pts = ring.map(([lon, lat]) => P(saute && lon < 0 ? lon + 360 : lon, lat));
    let s = '', [x0, y0] = pts[0], n = 0;
    for (let i = 1; i < pts.length - 1; i++) { const dx = pts[i][0] - x0, dy = pts[i][1] - y0; if (!dx && !dy) continue; s += ' ' + (dx / 10) + ' ' + (dy / 10); x0 += dx; y0 += dy; n++; }
    if (n >= 2) d += `M${pts[0][0] / 10} ${pts[0][1] / 10}l${s.trim()}z`;
  }
  out[a2] = (out[a2] || '') + d.replace(/ -/g, '-');
}
const dest = path.join(path.dirname(fileURLToPath(import.meta.url)), '../js/mondes/monde-110m.js');
const js = `// Fond de carte d'Ailleurs, généré par app/outils/monde.mjs (ne pas modifier à la main).
// Natural Earth 1:110 M via world-atlas (domaine public). Un chemin SVG par pays, clé ISO alpha-2, projection
// d'ailleurs-carte.js : x = (longitude + 180) × 2,56 ; y = (76 − latitude) × 2,56.
export const PAYS = ${JSON.stringify(out).replace(/","/g, '",\n"')};
`;
writeFileSync(dest, js);
console.log(Object.keys(out).length, 'pays,', (js.length / 1024).toFixed(1), 'Ko ->', dest);
