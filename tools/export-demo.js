// Genera web/demo-data.js (análisis + recomendaciones + datos del visor) y copia la música a web/demo/.
// Uso: node tools/export-demo.js "replay.osr"
import { writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { dirname, join, extname } from 'node:path';
import { buildIndex } from '../src/songsIndex.js';
import { loadReplay, loadJson } from '../src/nodeLoad.js';
import { analyze } from '../src/analyze.js';
import { viewerData } from '../src/viewerData.js';
import { collectWeaknesses, playerLevel, recommend } from '../src/recommend.js';

const index = await buildIndex('D:/osu!/Songs');
const { score, beatmap, mapPath, replayInfo } = await loadReplay(process.argv[2], index);
const r = analyze(score, beatmap, replayInfo);
r.md5 = score.info.beatmapHashMD5;
const viewer = viewerData(score, beatmap, r);

const ranked = Object.values(await loadJson(new URL('../cache/ranked-maps.json', import.meta.url))).filter((m) => m && !m.skip);
const local = await loadJson(new URL('../cache/maps.json', import.meta.url));
const owned = new Set(Object.keys(local));
const sections = recommend(ranked, collectWeaknesses([r]), playerLevel(r), { perFocus: 4, exclude: new Set([r.md5]), owned });
const mapInfo = local[r.md5] ?? ranked.find((m) => m.md5 === r.md5) ?? {};

// Música: en Songs está junto al .osu (en el almacenamiento de lazer no, por ahora queda sin audio).
const demoDir = new URL('../web/demo/', import.meta.url);
await rm(demoDir, { recursive: true, force: true });
await mkdir(demoDir, { recursive: true });
let audio = null;
const audioName = beatmap.general?.audioFilename;
if (audioName && extname(mapPath) === '.osu') {
  try {
    const out = `audio${extname(audioName).toLowerCase()}`;
    await copyFile(join(dirname(mapPath), audioName), new URL(out, demoDir));
    audio = `demo/${out}`;
  } catch { /* sin audio */ }
}

const pick = (m) => ({
  beatmapId: m.beatmapId, setId: m.setId, artist: m.artist, title: m.title, version: m.version, creator: m.creator,
  stars: m.stars, bpm: m.bpm, length: m.length, ar: m.ar, cs: m.cs, od: m.od, hp: m.hp, status: m.status, rankedDate: m.rankedDate,
});
const data = {
  analysis: { ...r, setId: mapInfo.setId ?? null, beatmapId: mapInfo.beatmapId ?? r.map.beatmapId, missList: undefined },
  viewer: { ...viewer, audio },
  sections: sections.map((s) => ({
    id: s.id, label: s.label, target: s.target, count: s.weakness.count,
    maps: s.maps.map((x) => ({ ...pick(x.map), fit: x.fit, owned: x.owned })),
  })),
};
await writeFile(new URL('../web/demo-data.js', import.meta.url), `window.DEMO = ${JSON.stringify(data)};\n`);
console.log('ok', r.map.title, '· objetos', viewer.objects.length, '· cuadros', viewer.frames.length / 4, '· audio', audio ?? 'no');
