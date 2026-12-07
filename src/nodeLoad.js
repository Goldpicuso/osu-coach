// Ayudas solo para Node (lectura de archivos): replay + mapa → análisis.
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { ScoreDecoder, BeatmapDecoder } from 'osu-parsers';
import { analyze } from './analyze.js';
import { readReplayExtra } from './replayExtra.js';

export async function loadReplay(replayPath, index) {
  const bytes = new Uint8Array(await readFile(replayPath));
  const score = await new ScoreDecoder().decodeFromBuffer(bytes, true);
  if (score.info.rulesetId !== 0) throw new Error('no es osu!standard');
  const mapPath = index.get(score.info.beatmapHashMD5);
  if (!mapPath) throw new Error('no encontré el mapa');
  const beatmap = new BeatmapDecoder().decodeFromString(await readFile(mapPath, 'utf8'), { parseStoryboard: false });
  return { score, beatmap, mapPath, replayInfo: await readReplayExtra(bytes) };
}

export async function analyzeFile(replayPath, index) {
  const { score, beatmap, replayInfo } = await loadReplay(replayPath, index);
  const r = analyze(score, beatmap, replayInfo);
  r.md5 = score.info.beatmapHashMD5;
  return r;
}

// Los .osr más nuevos de una carpeta (y sus subcarpetas).
export async function latestReplays(dir, n) {
  const out = [];
  const walk = async (d) => {
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith('.osr')) out.push({ p, t: (await stat(p)).mtimeMs });
    }
  };
  await walk(dir);
  return out.sort((a, b) => b.t - a.t).slice(0, n).map((x) => x.p);
}

export async function loadJson(url, def = {}) {
  try { return JSON.parse(await readFile(url, 'utf8')); } catch { return def; }
}
