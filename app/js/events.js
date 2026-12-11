// Petit bus d'événements : les modules de données préviennent l'interface sans s'importer mutuellement.
// Événements utilisés : 'player' (état du lecteur), 'rates' (notes), 'spotify' (connexion), 'surprise' (file prête),
// 'releases' (nouvelles sorties), 'route' (écran affiché), 'net' (réseau), 'settings'.
const L = new Map();
export const on = (ev, fn) => { if (!L.has(ev)) L.set(ev, new Set()); L.get(ev).add(fn); return () => L.get(ev).delete(fn); };
export const emit = (ev, data) => { for (const fn of L.get(ev) || []) { try { fn(data); } catch (e) { console.warn('[' + ev + ']', e); } } };
