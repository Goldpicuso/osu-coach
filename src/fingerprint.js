// "Huella" de un mapa: números que describen qué tipo de mapa es, para comparar mapas entre sí.
// Sin dependencias de Node (corre también en el navegador).
import { StandardRuleset, Slider } from 'osu-standard-stable';
import { describeObjects } from './analyze.js';

const ruleset = new StandardRuleset();
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

export function fingerprint(beatmap) {
  if (beatmap.originalMode !== 0) return null; // solo mapas de osu!standard
  const mods = ruleset.createModCombination(0);
  const sb = ruleset.applyToBeatmapWithMods(beatmap, mods);
  const attrs = ruleset.createDifficultyCalculator(beatmap).calculateWithMods(mods);
  const objs = describeObjects(sb.hitObjects, 1);
  const n = objs.length;
  if (n < 20) return null;

  const count = (f) => objs.filter(f).length / n;
  const jumps = objs.filter((o) => o.kind === 'salto' || o.kind === 'salto grande');
  const angled = jumps.filter((o) => o.angle !== null);
  const angleShare = (f) => (angled.length ? angled.filter(f).length / angled.length : 0);

  const streams = [];
  for (const o of objs) if (o.stream && o.stream.pos === 0) streams.push(o.stream.length);

  // Ritmo: qué tan variados son los intervalos entre notas (en fracciones de pulso).
  const beat = 60000 / (beatmap.bpm || 120);
  const hist = new Map();
  for (let i = 1; i < n; i++) {
    const r = Math.round(((objs[i].time - objs[i - 1].time) / beat) * 12) / 12;
    if (r > 0 && r <= 2) hist.set(r, (hist.get(r) || 0) + 1);
  }
  const tot = [...hist.values()].reduce((s, v) => s + v, 0) || 1;
  const rhythmEntropy = -[...hist.values()].reduce((s, v) => s + (v / tot) * Math.log2(v / tot), 0);

  const sliders = sb.hitObjects.filter((h) => h instanceof Slider);
  const svs = sliders.map((s) => s.velocity).filter((v) => v > 0);

  const first = sb.hitObjects[0].startTime;
  const last = objs[n - 1].endTime;
  const drain = Math.max(1, (last - first - (beatmap.totalBreakTime || 0)) / 1000);

  const m = beatmap.metadata;
  return {
    // identificación
    beatmapId: m.beatmapId || null, setId: m.beatmapSetId || null,
    artist: m.artist, title: m.title, version: m.version, creator: m.creator,
    // valores "de tabla" (para filtros)
    stars: attrs.starRating, aim: attrs.aimDifficulty, speed: attrs.speedDifficulty,
    ar: sb.difficulty.approachRate, cs: sb.difficulty.circleSize, od: sb.difficulty.overallDifficulty, hp: sb.difficulty.drainRate,
    bpm: beatmap.bpm, length: Math.round(drain), objects: n, maxCombo: attrs.maxCombo,
    // estilo (para similitud)
    style: {
      jumps: count((o) => o.kind === 'salto'),
      bigJumps: count((o) => o.kind === 'salto grande'),
      bursts: count((o) => o.kind === 'burst'),
      streams: count((o) => o.kind === 'stream largo'),
      sliders: sliders.length / n,
      jumpSpacing: mean(jumps.map((o) => o.spacingR)),
      sharpAngles: angleShare((o) => o.angle < 70),
      wideAngles: angleShare((o) => o.angle > 130),
      maxStream: streams.length ? Math.max(...streams) : 0,
      avgStream: mean(streams),
      density: n / drain,
      rhythm: rhythmEntropy,
      svVariety: svs.length > 1 ? std(svs) / mean(svs) : 0,
      aimShare: attrs.aimDifficulty / Math.max(0.01, attrs.aimDifficulty + attrs.speedDifficulty),
      sliderFactor: attrs.sliderFactor,
    },
  };
}
