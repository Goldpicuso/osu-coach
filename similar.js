// Mapas parecidos a uno (o varios) de referencia.
// Uso: node similar.js "nombre del mapa" ["otro mapa"...] [--stars 5.5-7] [--ar 9-] [--cs 3.5-] [--od -9] [--bpm 180-220]
//                      [--len -240] [--year 2020-] [--n 20] [--mine]
// Busca entre todos los mapas ranked (cache/ranked-maps.json) y marca con ✓ los que ya tenés descargados.
// --mine: solo mapas que tenés. Los nombres buscan en "artista - título [dificultad]".
import { readFile } from 'node:fs/promises';
import { buildScales, averageVector, findSimilar, traits, featureMeans } from './src/similar.js';

const load = async (f) => { try { return JSON.parse(await readFile(new URL(f, import.meta.url), 'utf8')); } catch { return {}; } };
const local = await load('./cache/maps.json');     // mapas de tu carpeta Songs / lazer
const ranked = await load('./cache/ranked-maps.json');
const owned = new Set(Object.keys(local));

const queries = [], filters = {};
let limit = 20, onlyMine = false;
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--mine') { onlyMine = true; continue; }
  if (a.startsWith('--')) {
    const v = args[++i];
    if (a === '--n') { limit = Number(v); continue; }
    const [lo, hi] = v.split('-').map((x) => (x === '' ? null : Number(x)));
    filters[a.slice(2)] = [lo, hi];
  } else queries.push(a.toLowerCase());
}
if (!queries.length) { console.error('Uso: node similar.js "nombre del mapa" [--stars 5.5-7] ...'); process.exit(1); }

// Base de búsqueda: ranked (o solo los tuyos con --mine). Si todavía no hay base ranked, usa la local.
const rankedList = Object.values(ranked).filter((m) => m && !m.skip);
let db = onlyMine || !rankedList.length ? Object.values(local).filter(Boolean) : rankedList;
if (filters.year) {
  const [lo, hi] = filters.year;
  db = db.filter((m) => { const y = m.rankedDate ? Number(m.rankedDate.slice(0, 4)) : null; return y && (lo == null || y >= lo) && (hi == null || y <= hi); });
  delete filters.year;
}

const name = (m) => `${m.artist} - ${m.title} [${m.version}]`;
const all = [...rankedList, ...Object.values(local).filter(Boolean)];
const refs = queries.map((q) => {
  const hits = all.filter((m) => name(m).toLowerCase().includes(q));
  if (!hits.length) { console.error(`No encontré "${q}".`); process.exit(1); }
  return hits.sort((a, b) => b.stars - a.stars)[0]; // si hay varias dificultades, la más difícil
});

const scales = buildScales(db), means = featureMeans(db);
const f1 = (n) => n.toFixed(1);
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const line = (m) => `★${f1(m.stars)}  ${Math.round(m.bpm)} BPM  ${mmss(m.length)}  AR ${f1(m.ar)} CS ${f1(m.cs)} OD ${f1(m.od)}`
  + (m.rankedDate ? `  · ranked ${m.rankedDate.slice(0, 4)}` : '');

console.log('\nReferencia:');
for (const r of refs) console.log(`  ${name(r)}\n    ${line(r)}  ·  ${traits(r, means, scales).join(', ') || 'equilibrado'}`);

const exclude = new Set(refs.map((r) => r.md5));
const res = findSimilar(db, averageVector(refs), { filters: { ...filters, exclude }, limit, scales });
console.log(`\nParecidos (${db.length} mapas ${onlyMine || !rankedList.length ? 'tuyos' : 'ranked'}; ✓ = ya lo tenés):`);
for (const { map, match } of res) {
  const link = map.beatmapId ? `  https://osu.ppy.sh/b/${map.beatmapId}` : '';
  console.log(`  ${String(Math.round(match)).padStart(3)}% ${owned.has(map.md5) ? '✓' : ' '} ${name(map)}  (${map.creator})${link}`);
  console.log(`         ${line(map)}  ·  ${traits(map, means, scales).join(', ') || 'equilibrado'}`);
}
console.log();
