// Uso: node cli.js "ruta/al/replay.osr" [carpeta Songs]
//      node cli.js --json "ruta/al/replay.osr"   (salida cruda)
import { ScoreDecoder, BeatmapDecoder } from 'osu-parsers';
import { analyze } from './src/analyze.js';
import { buildIndex } from './src/songsIndex.js';
import { readReplayExtra } from './src/replayExtra.js';
import { readFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const asJson = args[0] === '--json' && args.shift();
const [replayPath, songsDir = 'D:/osu!/Songs'] = args;
if (!replayPath) { console.error('Uso: node cli.js "replay.osr" [carpeta Songs]'); process.exit(1); }

const bytes = new Uint8Array(await readFile(replayPath));
const score = await new ScoreDecoder().decodeFromBuffer(bytes, true);
const replayInfo = await readReplayExtra(bytes);
if (score.info.rulesetId !== 0) { console.error('Por ahora solo se analiza osu!standard.'); process.exit(1); }
const index = await buildIndex(songsDir);
const mapPath = index.get(score.info.beatmapHashMD5);
if (!mapPath) { console.error('No encontré el mapa de este replay en la carpeta Songs.'); process.exit(1); }
const beatmap = new BeatmapDecoder().decodeFromString(await readFile(mapPath, 'utf8'), { parseStoryboard: false });
const r = analyze(score, beatmap, replayInfo);

if (asJson) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }

const f1 = (n) => n.toFixed(1);
const fmt = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
console.log(`\n${r.map.title}  (${r.map.mods})  ·  replay de ${r.client}`);
console.log(`★${f1(r.map.stars)}  aim ${f1(r.map.aim)} / speed ${f1(r.map.speed)}  ·  ${r.map.bpm} BPM  ·  AR ${f1(r.map.ar)}  OD ${f1(r.map.od)}  CS ${f1(r.map.cs)}`);
console.log(`\nResultado: ${(r.score.accuracy * 100).toFixed(2)}%  300:${r.score.count300} 100:${r.score.count100} 50:${r.score.count50} miss:${r.score.misses}  ·  combo ${r.score.maxCombo}/${r.score.fullCombo}${r.score.fullyPlayed ? '' : r.score.failedAt !== null ? `  (fail en ${fmt(r.score.failedAt)})` : '  (no terminado)'}`);
console.log(`Simulado:  300:${r.simulated.count300} 100:${r.simulated.count100} 50:${r.simulated.count50} miss:${r.simulated.misses}  sliders rotos:${r.simulated.sliderBreaks}`);
if (r.simulated.sliderTicksMax !== undefined) {
  console.log(`Sliders (lazer): ticks ${r.score.sliderTicks}/${r.score.sliderTicksMax} reales, ${r.simulated.sliderTicks}/${r.simulated.sliderTicksMax} simulados · finales ${r.score.sliderEnds}/${r.score.sliderEndsMax} reales, ${r.simulated.sliderEnds}/${r.simulated.sliderEndsMax} simulados`);
}
console.log(`Timing: UR ${f1(r.timing.unstableRate)}  ·  error medio ${f1(r.timing.meanError)} ms (+ = tarde)`);

console.log('\nErrores por tipo de patrón:');
for (const [k, g] of Object.entries(r.byKind)) if (g.n) console.log(`  ${k.padEnd(14)} ${String(g.n).padStart(4)} notas  ${String(g.badRate).padStart(5)}% errores  ${g.miss} miss`);

console.log('\nConclusiones:');
if (!r.findings.length) console.log('  Nada fuera de lo normal en este replay.');
for (const f of r.findings) {
  console.log(`  [${f.severity}] ${f.title}\n     ${f.detail}`);
  if (f.tip) console.log(`     → ${f.tip}`);
}
console.log();

