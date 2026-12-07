// Búsqueda de mapas parecidos a partir de las huellas (fingerprint.js).
// Sin dependencias de Node (corre también en el navegador).

// Peso de cada rasgo en la comparación. tf = transformación antes de comparar.
const FEATURES = [
  { key: 'stars', w: 1.0, get: (m) => m.stars },
  { key: 'bpm', w: 0.8, get: (m) => m.bpm },
  { key: 'aimShare', w: 1.0 },
  { key: 'jumps', w: 1.0 },
  { key: 'bigJumps', w: 1.0 },
  { key: 'jumpSpacing', w: 1.0 },
  { key: 'bursts', w: 1.0 },
  { key: 'streams', w: 1.2 },
  { key: 'maxStream', w: 0.6, tf: Math.log1p },
  { key: 'avgStream', w: 0.6, tf: Math.log1p },
  { key: 'sliders', w: 0.8 },
  { key: 'sharpAngles', w: 0.6 },
  { key: 'wideAngles', w: 0.6 },
  { key: 'density', w: 0.8 },
  { key: 'rhythm', w: 0.8 },
  { key: 'svVariety', w: 0.6 },
  { key: 'sliderFactor', w: 0.4 },
];

const value = (f, m) => {
  const v = f.get ? f.get(m) : m.style[f.key];
  return f.tf ? f.tf(v) : v;
};

// Escala de cada rasgo (desvío estándar en la base), para que todos pesen parecido.
export function buildScales(maps) {
  const scales = {};
  for (const f of FEATURES) {
    const vals = maps.map((m) => value(f, m));
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    scales[f.key] = Math.sqrt(vals.reduce((s, v) => s + (v - mean) ** 2, 0) / vals.length) || 1;
  }
  return scales;
}

export function toVector(m) {
  return Object.fromEntries(FEATURES.map((f) => [f.key, value(f, m)]));
}

// Promedio de varios mapas de referencia ("Add another beatmap").
export function averageVector(maps) {
  const v = {};
  for (const f of FEATURES) v[f.key] = maps.reduce((s, m) => s + value(f, m), 0) / maps.length;
  return v;
}

const wsum = FEATURES.reduce((s, f) => s + f.w, 0);

export function similarity(target, m, scales) {
  let d2 = 0;
  for (const f of FEATURES) {
    const z = (value(f, m) - target[f.key]) / scales[f.key];
    d2 += f.w * z * z;
  }
  d2 /= wsum;
  return 100 * Math.exp(-d2 / 0.3); // 100% = idéntico
}

const inRange = (v, r) => !r || ((r[0] == null || v >= r[0]) && (r[1] == null || v <= r[1]));

// filters: { stars:[min,max], ar, cs, od, bpm, length, exclude:Set<md5|beatmapId> }
export function findSimilar(db, target, { filters = {}, limit = 20, scales = buildScales(db) } = {}) {
  const out = [];
  for (const m of db) {
    if (filters.exclude?.has(m.md5)) continue;
    if (!inRange(m.stars, filters.stars) || !inRange(m.ar, filters.ar) || !inRange(m.cs, filters.cs)
      || !inRange(m.od, filters.od) || !inRange(m.bpm, filters.bpm) || !inRange(m.length, filters.length)) continue;
    out.push({ map: m, match: similarity(target, m, scales) });
  }
  out.sort((a, b) => b.match - a.match);
  // Una sola dificultad por set, para que no se llene con el mismo mapa.
  const seen = new Set(), res = [];
  for (const r of out) {
    const key = r.map.setId || `${r.map.artist}|${r.map.title}`;
    if (seen.has(key)) continue;
    seen.add(key); res.push(r);
    if (res.length >= limit) break;
  }
  return res;
}

// Rasgos que más destacan de un mapa (para mostrar "por qué" se parece).
const LABELS = {
  jumps: 'saltos', bigJumps: 'saltos grandes', bursts: 'bursts', streams: 'streams largos',
  sliders: 'sliders', sharpAngles: 'saltos de ida y vuelta', wideAngles: 'saltos en línea',
  rhythm: 'ritmo variado', svVariety: 'cambios de velocidad de slider', density: 'densidad de notas',
};
export function traits(m, means, scales, n = 3) {
  return Object.keys(LABELS)
    .map((k) => ({ k, z: (m.style[k] - means[k]) / scales[k] }))
    .filter((t) => t.z > 0.6)
    .sort((a, b) => b.z - a.z).slice(0, n).map((t) => LABELS[t.k]);
}
export function featureMeans(maps) {
  const means = {};
  for (const f of FEATURES) means[f.key] = maps.reduce((s, m) => s + value(f, m), 0) / maps.length;
  return means;
}
