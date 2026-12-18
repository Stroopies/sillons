import { t as _t } from '../i18n.js?v=2026.12.18-52';
// Géographie des destinations d'Ailleurs : pour chaque pays de la base (code ISO), une ville d'arrivée,
// ses coordonnées, un code d'aéroport (pour la carte d'embarquement) et son fuseau horaire (heure locale, hublot).
// Ce ne sont pas des données de la base Spotify : seulement de quoi dessiner le voyage.
// [ville, latitude, longitude, code, fuseau]
export const GEO = {
  fr: ["Paris", 48.86, 2.35, 'CDG', 'Europe/Paris'], be: ["Bruxelles", 50.85, 4.35, 'BRU', 'Europe/Brussels'],
  ch: ["Zurich", 47.37, 8.54, 'ZRH', 'Europe/Zurich'], ca: ["Montréal", 45.5, -73.57, 'YUL', 'America/Toronto'],
  us: ["New York", 40.71, -74.01, 'JFK', 'America/New_York'], gb: ["Londres", 51.51, -0.13, 'LHR', 'Europe/London'],
  ie: ["Dublin", 53.35, -6.26, 'DUB', 'Europe/Dublin'], de: ["Berlin", 52.52, 13.4, 'BER', 'Europe/Berlin'],
  at: ["Vienne", 48.21, 16.37, 'VIE', 'Europe/Vienna'], nl: ["Amsterdam", 52.37, 4.9, 'AMS', 'Europe/Amsterdam'],
  lu: ["Luxembourg", 49.61, 6.13, 'LUX', 'Europe/Luxembourg'], it: ["Rome", 41.9, 12.5, 'FCO', 'Europe/Rome'],
  es: ["Madrid", 40.42, -3.7, 'MAD', 'Europe/Madrid'], pt: ["Lisbonne", 38.72, -9.14, 'LIS', 'Europe/Lisbon'],
  gr: ["Athènes", 37.98, 23.73, 'ATH', 'Europe/Athens'], se: ["Stockholm", 59.33, 18.07, 'ARN', 'Europe/Stockholm'],
  no: ["Oslo", 59.91, 10.75, 'OSL', 'Europe/Oslo'], dk: ["Copenhague", 55.68, 12.57, 'CPH', 'Europe/Copenhagen'],
  fi: ["Helsinki", 60.17, 24.94, 'HEL', 'Europe/Helsinki'], is: ["Reykjavik", 64.15, -21.94, 'KEF', 'Atlantic/Reykjavik'],
  ee: ["Tallinn", 59.44, 24.75, 'TLL', 'Europe/Tallinn'], lv: ["Riga", 56.95, 24.11, 'RIX', 'Europe/Riga'],
  lt: ["Vilnius", 54.69, 25.28, 'VNO', 'Europe/Vilnius'], pl: ["Varsovie", 52.23, 21.01, 'WAW', 'Europe/Warsaw'],
  cz: ["Prague", 50.08, 14.44, 'PRG', 'Europe/Prague'], sk: ["Bratislava", 48.15, 17.11, 'BTS', 'Europe/Bratislava'],
  hu: ["Budapest", 47.5, 19.04, 'BUD', 'Europe/Budapest'], ro: ["Bucarest", 44.43, 26.1, 'OTP', 'Europe/Bucharest'],
  bg: ["Sofia", 42.7, 23.32, 'SOF', 'Europe/Sofia'], ua: ["Kyiv", 50.45, 30.52, 'KBP', 'Europe/Kiev'],
  by: ["Minsk", 53.9, 27.56, 'MSQ', 'Europe/Minsk'], kz: ["Almaty", 43.24, 76.89, 'ALA', 'Asia/Almaty'],
  tr: ["Istanbul", 41.01, 28.98, 'IST', 'Europe/Istanbul'], il: ["Tel-Aviv", 32.09, 34.78, 'TLV', 'Asia/Jerusalem'],
  ae: ["Dubaï", 25.2, 55.27, 'DXB', 'Asia/Dubai'], sa: ["Riyad", 24.71, 46.68, 'RUH', 'Asia/Riyadh'],
  eg: ["Le Caire", 30.04, 31.24, 'CAI', 'Africa/Cairo'], ma: ["Casablanca", 33.57, -7.59, 'CMN', 'Africa/Casablanca'],
  ng: ["Lagos", 6.52, 3.38, 'LOS', 'Africa/Lagos'], za: ["Johannesburg", -26.2, 28.05, 'JNB', 'Africa/Johannesburg'],
  mx: ["Mexico", 19.43, -99.13, 'MEX', 'America/Mexico_City'], gt: ["Guatemala", 14.63, -90.51, 'GUA', 'America/Guatemala'],
  hn: ["Tegucigalpa", 14.07, -87.19, 'TGU', 'America/Tegucigalpa'], sv: ["San Salvador", 13.69, -89.22, 'SAL', 'America/El_Salvador'],
  ni: ["Managua", 12.11, -86.24, 'MGA', 'America/Managua'], cr: ["San José", 9.93, -84.08, 'SJO', 'America/Costa_Rica'],
  pa: ["Panama", 8.98, -79.52, 'PTY', 'America/Panama'], do: ["Saint-Domingue", 18.49, -69.93, 'SDQ', 'America/Santo_Domingo'],
  co: ["Bogota", 4.71, -74.07, 'BOG', 'America/Bogota'], ve: ["Caracas", 10.48, -66.9, 'CCS', 'America/Caracas'],
  ec: ["Quito", -0.18, -78.47, 'UIO', 'America/Guayaquil'], pe: ["Lima", -12.05, -77.04, 'LIM', 'America/Lima'],
  bo: ["La Paz", -16.49, -68.12, 'LPB', 'America/La_Paz'], cl: ["Santiago", -33.45, -70.67, 'SCL', 'America/Santiago'],
  ar: ["Buenos Aires", -34.6, -58.38, 'EZE', 'America/Argentina/Buenos_Aires'], uy: ["Montevideo", -34.9, -56.16, 'MVD', 'America/Montevideo'],
  py: ["Asuncion", -25.26, -57.58, 'ASU', 'America/Asuncion'], br: ["Rio", -22.91, -43.17, 'GIG', 'America/Sao_Paulo'],
  in: ["Bombay", 19.08, 72.88, 'BOM', 'Asia/Kolkata'], pk: ["Karachi", 24.86, 67.01, 'KHI', 'Asia/Karachi'],
  jp: ["Tokyo", 35.68, 139.69, 'HND', 'Asia/Tokyo'], kr: ["Séoul", 37.57, 126.98, 'ICN', 'Asia/Seoul'],
  tw: ["Taipei", 25.03, 121.57, 'TPE', 'Asia/Taipei'], hk: ["Hong Kong", 22.32, 114.17, 'HKG', 'Asia/Hong_Kong'],
  ph: ["Manille", 14.6, 120.98, 'MNL', 'Asia/Manila'], vn: ["Hô Chi Minh-Ville", 10.82, 106.63, 'SGN', 'Asia/Ho_Chi_Minh'],
  th: ["Bangkok", 13.76, 100.5, 'BKK', 'Asia/Bangkok'], my: ["Kuala Lumpur", 3.14, 101.69, 'KUL', 'Asia/Kuala_Lumpur'],
  sg: ["Singapour", 1.35, 103.82, 'SIN', 'Asia/Singapore'], id: ["Jakarta", -6.21, 106.85, 'CGK', 'Asia/Jakarta'],
  au: ["Sydney", -33.87, 151.21, 'SYD', 'Australia/Sydney'], nz: ["Auckland", -36.85, 174.76, 'AKL', 'Pacific/Auckland'],
  ru: ["Moscou", 55.76, 37.62, 'SVO', 'Europe/Moscow'], lb: ["Beyrouth", 33.89, 35.5, 'BEY', 'Asia/Beirut'],
  dz: ["Alger", 36.75, 3.06, 'ALG', 'Africa/Algiers'], tn: ["Tunis", 36.81, 10.18, 'TUN', 'Africa/Tunis'],
  sn: ["Dakar", 14.72, -17.47, 'DSS', 'Africa/Dakar'], ci: ["Abidjan", 5.36, -4.01, 'ABJ', 'Africa/Abidjan'],
  cm: ["Douala", 4.05, 9.77, 'DLA', 'Africa/Douala'], cd: ["Kinshasa", -4.44, 15.27, 'FIH', 'Africa/Kinshasa'],
  gh: ["Accra", 5.6, -0.19, 'ACC', 'Africa/Accra'], jm: ["Kingston", 18.02, -76.8, 'KIN', 'America/Jamaica'],
  cu: ["La Havane", 23.11, -82.37, 'HAV', 'America/Havana'], pr: ["San Juan", 18.47, -66.11, 'SJU', 'America/Puerto_Rico'],
  cn: ["Pékin", 39.9, 116.4, 'PEK', 'Asia/Shanghai'],
};
/**
 * Port d'attache de l'utilisateur (point de départ des voyages) : celui qu'il a choisi (sillons.app.depart), sinon
 * la ville de son fuseau horaire, sinon celle du pays de sa langue, sinon Paris. Propre à chaque appareil.
 */
export const DEPART = { iso: 'fr', g: null };
export function choisirDepart(iso) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const reg = (navigator.languages || [navigator.language]).map(l => (l || '').split('-')[1]).find(Boolean)?.toLowerCase();
  const auto = Object.keys(GEO).find(k => GEO[k][4] === tz) || (reg && GEO[reg] ? reg : 'fr');
  DEPART.iso = iso && GEO[iso] ? iso : auto; DEPART.g = GEO[DEPART.iso]; DEPART.auto = auto;
  return DEPART;
}
/** Distance en km depuis le port d'attache (formule de haversine). */
export function km(lat, lon) {
  const R = 6371, r = Math.PI / 180, [p1, l1] = [DEPART.g[1], DEPART.g[2]];
  const h = Math.sin((lat - p1) * r / 2) ** 2 + Math.cos(p1 * r) * Math.cos(lat * r) * Math.sin((lon - l1) * r / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
/** Heure locale { h, m, txt } dans un fuseau ; repli sur la longitude si le fuseau est inconnu du navigateur. */
export function heureLocale(tz, lon) {
  try {
    const p = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const h = +p.find(x => x.type === 'hour').value, m = +p.find(x => x.type === 'minute').value; return { h, m };
  } catch {
    const d = new Date(Date.now() + Math.round(lon / 15) * 36e5); return { h: d.getUTCHours(), m: d.getUTCMinutes() };
  }
}

/** Continents des destinations (défis du passeport) : [nom, codes ISO]. */
export const CONTINENTS = [
  ["Europe", "fr be ch gb ie de at nl lu it es pt gr se no dk fi is ee lv lt pl cz sk hu ro bg ua by ru".split(' ')],
  ["Afrique", "ma dz tn eg sn ci gh ng cm cd za".split(' ')],
  ["Moyen-Orient", "tr il lb sa ae".split(' ')],
  ["Asie", "kz pk in cn hk tw kr jp ph vn th my sg id".split(' ')],
  ["Amérique du Nord", "ca us mx gt hn sv ni cr pa cu jm do pr".split(' ')],
  ["Amérique du Sud", "co ve ec pe bo br py uy ar cl".split(' ')],
  ["Océanie", 'au nz'.split(' ')],
];
export const continentDe = iso => CONTINENTS.find(([, L]) => L.includes(iso))?.[0] || null;
