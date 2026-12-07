// Calcula el pp (≈) de todos los mapas de la base → cache/pp.json (por md5).
// Ranked: desde cache/osu/*.osu.gz · Locales: desde tu carpeta Songs / lazer.
// Saltea los que ya están. Volvé a correrlo cuando la base ranked crezca.
// Uso: node tools/build-pp.js
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { mapPp } from '../src/pp.js';
import { buildIndex } from '../src/songsIndex.js';

const load = async (f) => { try { return JSON.parse(await readFile(new URL(`../cache/${f}`, import.meta.url), 'utf8')); } catch { return {}; } };
const OUT = new URL('../cache/pp.json', import.meta.url);
const pp = await load('pp.json');
const ranked = await load('ranked-maps.json');
const local = await load('maps.json');
const index = await buildIndex('D:/osu!/Songs');

const jobs = [];
for (const m of Object.values(ranked)) if (m && !m.skip && !pp[m.md5]) jobs.push({ md5: m.md5, gz: m.beatmapId });
for (const m of Object.values(local)) if (m && !pp[m.md5] && !ranked[m.md5]) jobs.push({ md5: m.md5, path: index.get(m.md5) });
console.log(`Calculando pp de ${jobs.length} mapas…`);

let n = 0;
const t0 = Date.now();
for (const j of jobs) {
  try {
    const text = j.gz != null
      ? gunzipSync(await readFile(new URL(`../cache/osu/${j.gz}.osu.gz`, import.meta.url))).toString('utf8')
      : j.path ? await readFile(j.path, 'utf8') : null;
    if (text) { const r = mapPp(text); if (r) pp[j.md5] = r; }
  } catch { /* archivo raro: lo salteamos */ }
  if (++n % 1000 === 0) { await writeFile(OUT, JSON.stringify(pp)); console.log(`${n}/${jobs.length} (${Math.round((Date.now() - t0) / 1000)}s)`); }
}
await writeFile(OUT, JSON.stringify(pp));
console.log(`Listo: ${Object.keys(pp).length} mapas con pp.`);
