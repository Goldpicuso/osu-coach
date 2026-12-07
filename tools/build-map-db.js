// Calcula la huella de todos los mapas de osu!standard en la carpeta Songs → cache/maps.json
// Uso: node tools/build-map-db.js [carpeta Songs]
import { readFile, writeFile } from 'node:fs/promises';
import { BeatmapDecoder } from 'osu-parsers';
import { buildIndex } from '../src/songsIndex.js';
import { fingerprint } from '../src/fingerprint.js';

const songs = process.argv[2] || 'D:/osu!/Songs';
const OUT = new URL('../cache/maps.json', import.meta.url);

let db = {};
try { db = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* primera vez */ }

const index = await buildIndex(songs); // md5 -> ruta
const decoder = new BeatmapDecoder();
let done = 0, added = 0, skipped = 0;
const t0 = Date.now();
const save = () => writeFile(OUT, JSON.stringify(db));

for (const [md5, path] of index) {
  done++;
  if (md5 in db) continue;
  try {
    const bm = decoder.decodeFromString(await readFile(path, 'utf8'), { parseStoryboard: false });
    const fp = fingerprint(bm);
    db[md5] = fp ? { md5, ...fp } : null; // null = no es standard o es muy corto
    fp ? added++ : skipped++;
  } catch (e) {
    db[md5] = null; skipped++;
  }
  if (done % 250 === 0) {
    await save();
    console.log(`${done}/${index.size}  (${Math.round((Date.now() - t0) / 1000)}s)`);
  }
}
await save();
console.log(`Listo: ${added} mapas nuevos, ${skipped} salteados, ${Object.values(db).filter(Boolean).length} en total.`);
