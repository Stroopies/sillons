// Projection du fond de carte d'Ailleurs (passeport, tableau des départs) : Natural Earth I (Šavrič, Patterson,
// Jenny, 2011), projection de compromis : ni étirée près des pôles comme l'équirectangulaire, ni tordue comme
// Mercator ; le Groenland et l'Europe gardent une forme crédible, les pôles sont des bords arrondis (rien de coupé).
// x = λ · (0,8707 − 0,131979 φ² − 0,013791 φ⁴ + 0,003971 φ¹⁰ − 0,001529 φ¹²)
// y = φ · (1,007226 + 0,015085 φ² − 0,044475 φ⁶ + 0,028874 φ⁸ − 0,005916 φ¹⁰)
// Monde entier dans un cadre W × H (unités SVG), échelle S, centre (CX, CY). Aussi utilisée par app/outils/monde.mjs.
export const S = 166, MARGE = 4;
const XMAX = 2.735384723480633, YMAX = 1.422390506730596; // bord équatorial (λ = π) et pôle (φ = π/2), sphère unité
export const W = Math.ceil(2 * (XMAX * S + MARGE)), H = Math.ceil(2 * (YMAX * S + MARGE));
export const CX = W / 2, CY = H / 2;
const R = Math.PI / 180;
/** Natural Earth I, sphère unité : [x, y] (y vers le nord). */
export function ne1(l, p) {
  const p2 = p * p, p4 = p2 * p2;
  return [l * (0.8707 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4))),
    p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)))];
}
/** Longitude, latitude (degrés) -> [x, y] en unités de la carte (y vers le bas). */
export const proj = (lon, lat) => { const [x, y] = ne1(lon * R, Math.max(-90, Math.min(90, lat)) * R); return [CX + x * S, CY - y * S]; };
