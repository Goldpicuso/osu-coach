// Datos compactos para el visor de replays: objetos (con caminos de slider ya calculados),
// cuadros del cursor y resultados del análisis. Sin dependencias de Node (corre también en el navegador).
import { StandardRuleset, Slider, Spinner } from 'osu-standard-stable';

const ruleset = new StandardRuleset();
const HR = 16;
const r1 = (n) => Math.round(n * 10) / 10;

export function viewerData(score, beatmap, analysis) {
  const raw = score.info.rawMods;
  const hr = (raw & HR) !== 0;
  const mods = ruleset.createModCombination(raw);
  const sb = ruleset.applyToBeatmapWithMods(beatmap, mods);
  // Posiciones sin HR (consistentes con el análisis); si hay HR damos vuelta todo para verlo como en el juego.
  const pm = hr ? ruleset.applyToBeatmapWithMods(beatmap, ruleset.createModCombination(raw & ~HR)) : sb;
  const fy = (y) => (hr ? 384 - y : y);

  const results = analysis.objects; // mismos objetos en el mismo orden, sin spinners
  let k = 0;
  const objects = pm.hitObjects.map((h, i) => {
    const ref = sb.hitObjects[i];
    const base = { t: Math.round(h.startTime), combo: h.currentComboIndex + 1, color: h.comboIndexWithOffsets };
    if (h instanceof Spinner) return { ...base, type: 'spinner', end: Math.round(h.endTime) };
    const res = results[k++] ?? {};
    const hit = res.hit ? { x: res.hit.x, y: fy(res.hit.y), t: res.hit.t } : null;
    const o = {
      ...base, x: r1(h.stackedStartPosition.x), y: r1(fy(h.stackedStartPosition.y)),
      result: res.result, err: res.err, hit, missKind: res.missKind, sliderBreak: res.sliderBreak, kind: res.kind,
    };
    if (h instanceof Slider) {
      // Camino del slider muestreado cada ~6 px (relativo a la cabeza).
      const len = h.path.distance;
      const steps = Math.max(2, Math.ceil(len / 6));
      const path = [];
      for (let s = 0; s <= steps; s++) {
        const p = h.path.positionAt(s / steps);
        path.push(r1(p.x), r1(hr ? -p.y : p.y));
      }
      Object.assign(o, { type: 'slider', end: Math.round(h.endTime), spans: h.spans, path, missedEnd: res.missedEnd });
    } else o.type = 'circle';
    return o;
  });

  // Cursor: [t, x, y, teclas] planos para que pese poco.
  const frames = [];
  for (const f of score.replay.frames) frames.push(Math.round(f.startTime), r1(f.position.x), r1(f.position.y), f.buttonState & 15);

  const colors = (beatmap.colors?.comboColors ?? []).map((c) => `rgb(${c.red},${c.green},${c.blue})`);
  return {
    radius: sb.hitObjects[0]?.radius ?? 32,
    preempt: sb.hitObjects[0]?.timePreempt ?? 600,
    fadeIn: sb.hitObjects[0]?.timeFadeIn ?? 400,
    rate: analysis.map.rate ?? 1,
    hardRock: hr,
    colors: colors.length ? colors : ['rgb(255,102,170)', 'rgb(102,204,255)', 'rgb(136,221,85)', 'rgb(255,204,51)'],
    audioLeadIn: beatmap.general?.audioLeadIn ?? 0,
    objects, frames,
  };
}
