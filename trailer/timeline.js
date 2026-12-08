// Tiempos del trailer, compartidos por el video (comp.html) y la música (music.mjs).
// Todo va al compás: 128 BPM, 4 tiempos por compás.
export const BPM = 128;
export const BEAT = 60 / BPM;
export const BAR = BEAT * 4;

// Escenas en compases [desde, hasta)
export const SCENES = [
  { id: 'hook', from: 0, to: 2 },
  { id: 'logo', from: 2, to: 3 },
  { id: 'drop', from: 3, to: 5 },
  { id: 'viewer', from: 5, to: 8 },
  { id: 'findings', from: 8, to: 11 },
  { id: 'maps', from: 11, to: 14 },
  { id: 'live', from: 14, to: 17 },
  { id: 'similar', from: 17, to: 20 },
  { id: 'pack', from: 20, to: 22 },
  { id: 'outro', from: 22, to: 25 },
].map((s) => ({ ...s, t0: s.from * BAR, t1: s.to * BAR }));

// Palabras del gancho (segundos desde el inicio); la música toca una nota en cada una.
export const HOOK_WORDS = [
  { t: 0.15, text: 'Why do you', note: 69 },
  { t: 0.5, text: 'keep', note: 72 },
  { t: 1.05, text: 'MISSING', note: 76, big: true },
  { t: 1.95, text: 'the same', note: 74 },
  { t: 2.4, text: 'spot?', note: 72 },
];

export const DURATION = SCENES.at(-1).t1 + 0.6; // un poquito de cola al final
