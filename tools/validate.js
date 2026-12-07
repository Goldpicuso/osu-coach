// Compara la simulación con lo que osu! guardó en cada replay (sirve para calibrar el análisis).
// Uso: node tools/validate.js [cantidad] [carpeta de replays (incluye subcarpetas)] [carpeta Songs]
import { ScoreDecoder, BeatmapDecoder } from 'osu-parsers';
import { readdir, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { analyze } from '../src/analyze.js';
import { buildIndex } from '../src/songsIndex.js';
import { readReplayExtra } from '../src/replayExtra.js';

const [count = 25, dir = 'D:/osu!/Replays', songs = 'D:/osu!/Songs'] = process.argv.slice(2);

async function walk(d) {
  const out = [];
  for (const e of await readdir(d, { withFileTypes: true })) {
    const p = join(d, e.name);
    if (e.isDirectory()) out.push(...await walk(p));
    else if (e.name.endsWith('.osr')) out.push({ p, n: e.name, t: (await stat(p)).mtimeMs });
  }
  return out;
}

const files = (await walk(dir)).sort((a, b) => b.t - a.t);
const idx = await buildIndex(songs);
let exact = 0, total = 0, d300 = 0, dsigned = 0;
for (const { p, n } of files.slice(0, Number(count))) {
  const name = n.replace(/ \(\d{4}-\d\d-\d\d.*$/, '').slice(0, 46).padEnd(46);
  try {
    const bytes = new Uint8Array(await readFile(p));
    const s = await new ScoreDecoder().decodeFromBuffer(bytes, true);
    const mapPath = idx.get(s.info.beatmapHashMD5);
    if (!mapPath || s.info.rulesetId) { console.log(`${name} (sin mapa o no es standard)`); continue; }
    const r = analyze(s, new BeatmapDecoder().decodeFromString(await readFile(mapPath, 'utf8'), { parseStoryboard: false }), await readReplayExtra(bytes));
    const a = r.score, b = r.simulated;
    const real = `${a.count300}/${a.count100}/${a.count50}/${a.misses}`, sim = `${b.count300}/${b.count100}/${b.count50}/${b.misses}`;
    total++; if (real === sim) exact++; d300 += Math.abs(a.count300 - b.count300); dsigned += b.count300 - a.count300;
    let lz = '';
    if (b.sliderTicksMax !== undefined) lz = `  ticks ${a.sliderTicks}→${b.sliderTicks} finales ${a.sliderEnds}→${b.sliderEnds}`;
    console.log(`${name} ${r.client.padEnd(6)} ${r.map.mods.padEnd(12)} real ${real.padEnd(16)} sim ${sim.padEnd(16)}${a.failedAt !== null ? 'FAIL' : '    '}${lz}`);
  } catch (e) { console.log(`${name} ERROR: ${e.message}`); }
}
console.log(`\nIguales exacto: ${exact}/${total} · diferencia de 300s: ${d300} en total (${dsigned >= 0 ? "+" : ""}${dsigned} = simulados de más)`);


