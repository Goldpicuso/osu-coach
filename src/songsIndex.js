// Busca el .osu de un replay usando el hash MD5 que guarda el replay.
// Fuentes: la carpeta Songs de stable y el almacenamiento de lazer (%APPDATA%\osu\files,
// donde los archivos no tienen nombre ni extensión: se reconocen por el encabezado "osu file format").
// El índice se guarda en cache/songs-index.json para no recalcularlo cada vez.
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile, mkdir, stat, open } from 'node:fs/promises';
import { join } from 'node:path';

const CACHE = new URL('../cache/songs-index.json', import.meta.url);
export const LAZER_FILES = process.env.APPDATA ? join(process.env.APPDATA, 'osu', 'files') : null;

async function loadCache() {
  try { return JSON.parse(await readFile(CACHE, 'utf8')); } catch { return { files: {} }; }
}

async function isOsuFile(path) {
  const fh = await open(path, 'r');
  try {
    const { bytesRead, buffer } = await fh.read(Buffer.alloc(32), 0, 32, 0);
    return buffer.subarray(0, bytesRead).toString('utf8').replace(/^﻿/, '').startsWith('osu file format');
  } finally { await fh.close(); }
}

// Lista [ruta, esLazer] de candidatos.
async function* candidates(songsDir, lazerDir) {
  if (songsDir) {
    for (const dir of await readdir(songsDir, { withFileTypes: true }).catch(() => [])) {
      if (!dir.isDirectory()) continue;
      const full = join(songsDir, dir.name);
      for (const name of await readdir(full).catch(() => [])) {
        if (name.toLowerCase().endsWith('.osu')) yield [join(full, name), false];
      }
    }
  }
  if (lazerDir) {
    const walk = async function* (d) {
      for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
        const p = join(d, e.name);
        if (e.isDirectory()) yield* walk(p);
        else yield [p, true];
      }
    };
    yield* walk(lazerDir);
  }
}

// files: { [ruta]: { mtime, md5 } }  (md5 null = no es un .osu)
export async function buildIndex(songsDir, lazerDir = LAZER_FILES) {
  const cache = await loadCache();
  const files = {};
  for await (const [path, lazer] of candidates(songsDir, lazerDir)) {
    const { mtimeMs, size } = await stat(path);
    const old = cache.files[path];
    if (old && old.mtime === mtimeMs) { files[path] = old; continue; }
    let md5 = null;
    if (!lazer || (size < 5e6 && await isOsuFile(path))) md5 = createHash('md5').update(await readFile(path)).digest('hex');
    files[path] = { mtime: mtimeMs, md5 };
  }
  await mkdir(new URL('../cache/', import.meta.url), { recursive: true });
  await writeFile(CACHE, JSON.stringify({ files }));
  const byMd5 = new Map();
  for (const [path, { md5 }] of Object.entries(files)) if (md5 && !byMd5.has(md5)) byMd5.set(md5, path);
  return byMd5;
}
