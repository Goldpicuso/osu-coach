// Recomendaciones de práctica.
// Un replay:            node practice.js "replay.osr"
// Análisis completo:    node practice.js --last 30 [--dir "D:\osu!\Replays"] [--player Goldpicuso]
// Opciones:             --mine (solo mapas que tenés) · --n 5 (mapas por sección)
import { buildIndex } from './src/songsIndex.js';
import { analyzeFile, latestReplays, loadJson } from './src/nodeLoad.js';
import { collectWeaknesses, playerLevel, recommend } from './src/recommend.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes(`--${k}`);
const single = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--') && !['--mine'].includes(args[i - 1])));
const last = Number(opt('last', 0));
if (!single && !last) { console.error('Uso: node practice.js "replay.osr"  ó  node practice.js --last 30'); process.exit(1); }

const index = await buildIndex(opt('songs', 'D:/osu!/Songs'));
const files = single ? [single] : await latestReplays(opt('dir', 'D:/osu!/Replays'), last * 2);

// ---------- análisis ----------
let results = [];
for (const f of files) {
  try { results.push(await analyzeFile(f, index)); } catch { /* sin mapa, sin datos o no es standard */ }
}
if (!single) {
  const player = opt('player') ?? mostCommon(results.map((r) => r.score.player));
  results = results.filter((r) => r.score.player === player).slice(0, last);
  console.log(`\nAnálisis completo de ${player}: ${results.length} replays`);
}
if (!results.length) { console.error('No pude analizar ningún replay.'); process.exit(1); }

const weaknesses = collectWeaknesses(results);
const levels = results.map(playerLevel);
const level = { stars: median(levels.map((l) => l.stars)), bpm: median(levels.map((l) => l.bpm)) };

if (single) {
  const r = results[0];
  console.log(`\n${r.map.title}  (${r.map.mods})  ·  ${(r.score.accuracy * 100).toFixed(2)}%  ${r.score.misses}x miss`);
}
console.log(`Nivel de referencia: ★${level.stars.toFixed(1)} a ~${Math.round(level.bpm)} BPM`);

if (!weaknesses.length) { console.log('\nNo encontré debilidades claras para entrenar. ¡Bien ahí!\n'); process.exit(0); }
console.log('\nQué entrenar:');
for (const w of weaknesses) {
  const f = w.findings[0];
  console.log(`  • ${f.title}${results.length > 1 ? `  (en ${w.count} de ${results.length} replays)` : ''}`);
  if (results.length === 1) console.log(`      ${f.detail}`);
}

// ---------- mapas ----------
const ranked = Object.values(await loadJson(new URL('./cache/ranked-maps.json', import.meta.url))).filter((m) => m && !m.skip);
const local = await loadJson(new URL('./cache/maps.json', import.meta.url));
const owned = new Set(Object.keys(local));
const onlyOwned = flag('mine') || ranked.length === 0;
const db = onlyOwned ? Object.values(local).filter(Boolean) : ranked;

const sections = recommend(db, weaknesses, level, {
  perFocus: Number(opt('n', 5)), exclude: new Set(results.map((r) => r.md5)), owned, onlyOwned,
});
const f1 = (n) => n.toFixed(1);
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
console.log(`\nMapas para practicar (${db.length} mapas ${onlyOwned ? 'tuyos' : 'ranked'}; ✓ = ya lo tenés):`);
for (const s of sections) {
  console.log(`\n▸ ${s.label}  —  apuntá a ★${f1(s.target.stars)} y ~${Math.round(s.target.bpm)} BPM`);
  for (const { map, fit, owned: has } of s.maps) {
    const link = map.beatmapId ? `  https://osu.ppy.sh/b/${map.beatmapId}` : '';
    console.log(`   ${has ? '✓' : ' '} ${map.artist} - ${map.title} [${map.version}]${link}`);
    console.log(`       ★${f1(map.stars)}  ${Math.round(map.bpm)} BPM  ${mmss(map.length)}  ·  encaja ${Math.round(fit * 100)}%`);
  }
}
console.log();

function median(a) { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function mostCommon(a) { const c = {}; for (const x of a) c[x] = (c[x] || 0) + 1; return Object.entries(c).sort((x, y) => y[1] - x[1])[0]?.[0]; }
