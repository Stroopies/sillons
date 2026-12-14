// Analyse du son (Web Audio) pour le disque « courbes de niveau » d'Hier.
// Prudence : brancher un <audio> sur Web Audio est définitif. Si l'extrait n'autorise pas le CORS, le son
// deviendrait muet ; si le contexte audio est suspendu, aussi. On ne branche donc que si :
//  - un test CORS sur le serveur des extraits Deezer a réussi ;
//  - ce n'est pas un iPhone / iPad (la lecture écran verrouillé y passe mal par Web Audio) ;
//  - le contexte audio a été créé pendant un toucher et tourne ;
//  - le titre a été chargé en mode CORS (crossOrigin = 'anonymous').
// Sinon, le disque garde son animation simulée (118 bpm).
const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const A = { wanted: false, cors: null, ctx: null, an: null, src: null, buf: null, el: null };

/** Demande l'analyse (le monde Hier affiche l'époque moderne). Lance le test CORS une seule fois. */
export function want(previewUrl) {
  if (iOS || !window.AudioContext || (A.wanted && A.cors !== null)) return;
  A.wanted = true;
  // résultat du test gardé 7 jours (un échec CORS laisse une ligne d'erreur dans la console : une fois suffit)
  const memo = JSON.parse(localStorage.getItem('sillons.app.corsPreview') || 'null');
  if (memo && Date.now() - memo.t < 7 * 864e5) { A.cors = memo.ok; return; }
  if (A.cors === null && previewUrl) {
    A.cors = false;
    const done = ok => { A.cors = ok; localStorage.setItem('sillons.app.corsPreview', JSON.stringify({ ok, t: Date.now() })); };
    fetch(previewUrl, { mode: 'cors', headers: { Range: 'bytes=0-1' } })
      .then(r => done(r.ok || r.status === 206)).catch(() => done(false));
  }
}
/** Faut-il charger les prochains extraits en mode CORS ? */
export const corsLoad = () => A.wanted && A.cors === true && !!A.ctx && A.ctx.state === 'running';
/** À appeler dans un geste utilisateur : crée (ou relance) le contexte audio. */
export function gesture() {
  if (!A.wanted || A.cors !== true) return;
  try { if (!A.ctx) A.ctx = new AudioContext(); if (A.ctx.state === 'suspended') A.ctx.resume(); } catch { }
}
/** Branche l'élément audio (une seule fois), seulement s'il joue un extrait chargé en CORS. */
export function attach(audio) {
  if (A.src || !corsLoad() || audio.crossOrigin !== 'anonymous') return;
  try {
    A.src = A.ctx.createMediaElementSource(audio); A.an = A.ctx.createAnalyser(); A.an.fftSize = 256; A.an.smoothingTimeConstant = .25; // faible latence : petite fenêtre, peu de lissage
    A.src.connect(A.an); A.an.connect(A.ctx.destination); A.buf = new Uint8Array(A.an.frequencyBinCount); A.el = audio;
  } catch (e) { console.warn('Analyse audio indisponible', e.message); }
}
/** Niveau des basses et médiums (0-1), ou null si l'analyse n'est pas branchée. */
export function level() {
  if (!A.an || A.ctx.state !== 'running' || A.el?.paused) return null;
  A.an.getByteFrequencyData(A.buf);
  let s = 0; const n = Math.min(24, A.buf.length); for (let i = 1; i < n; i++) s += A.buf[i]; // basses et bas-médiums
  return Math.min(1, Math.pow(s / (n - 1) / 255, 1.4) * 1.8);
}
export const live = () => !!A.an;
document.addEventListener('pointerdown', gesture, true);
document.addEventListener('keydown', gesture, true);
