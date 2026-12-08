// Arma la carpeta dist/ lista para publicar (Cloudflare Pages / GitHub Pages):
// la página + la base de mapas compacta (data/maps.json) + config.js con la dirección del Worker.
// Uso: node tools/export-site.js [url del worker]
//   ej: node tools/export-site.js https://osu-coach-api.tunombre.workers.dev
import { readFile, writeFile, mkdir, copyFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { toRow, makeData, SITE_FILES, HEADERS } from './map-rows.js';

// Con --solo-pagina: deja la base que ya está publicada (la baja de la página) y solo actualiza el código.
//   Sirve cuando cambiaste la página pero tu cache/ está atrasada respecto de la base publicada.
const argv = process.argv.slice(2);
const api = (argv.find((a) => !a.startsWith('--')) || '').replace(/\/$/, '');
const ONLY_PAGE = argv.includes('--solo-pagina');
const SITE = 'https://osu-coach.osucoach.workers.dev';
const published = ONLY_PAGE ? await (await fetch(`${SITE}/data/maps.json?t=${Date.now()}`, { cache: 'no-store' })).text() : null;
if (ONLY_PAGE && !published.startsWith('{')) throw new Error('No pude bajar la base publicada');
const root = new URL('../', import.meta.url);
const dist = new URL('../dist/', import.meta.url);
const load = async (f) => { try { return JSON.parse(await readFile(new URL(`cache/${f}`, root), 'utf8')); } catch { return {}; } };

await rm(dist, { recursive: true, force: true });
await mkdir(new URL('data/', dist), { recursive: true });

// 1) archivos de la página
for (const f of SITE_FILES) {
  await copyFile(new URL(`web/${f}`, root), new URL(f, dist));
}
await writeFile(new URL('config.js', dist), `window.COACH_API = ${JSON.stringify(api)};\n`);
// index.html carga config.js antes que app.js. lib.js se guarda 1 h en el navegador: con ?v=<huella> se baja
// el nuevo apenas se publica (si no, app.js nuevo + lib.js viejo = cosas que faltan, como habilidades nuevas).
const libV = createHash('md5').update(await readFile(new URL('lib.js', dist))).digest('hex').slice(0, 8);
const html = (await readFile(new URL('index.html', dist), 'utf8')).replace('<script src="lib.js"></script>', `<script src="config.js"></script>\n<script src="lib.js?v=${libV}"></script>`);
if (!html.includes(`lib.js?v=${libV}`)) throw new Error('No encontré <script src="lib.js"> en index.html');
await writeFile(new URL('index.html', dist), html);
// Cabeceras de caché para Cloudflare Pages
await writeFile(new URL('_headers', dist), HEADERS);
// Lista de archivos de la página: la actualización automática (tools/update-maps.js) los vuelve a publicar tal cual.
await writeFile(new URL('files.json', dist), JSON.stringify([...SITE_FILES, 'config.js']));

if (ONLY_PAGE) {
  await writeFile(new URL('data/maps.json', dist), published);
  console.log(`dist/ listo · solo la página (base publicada: ${JSON.parse(published).maps.length} mapas)${api ? ` · API ${api}` : ''}`);
  process.exit(0);
}

// 2) base de mapas: columnas fijas para que pese poco
const ranked = await load('ranked-maps.json');
const pp = await load('pp.json');
const apiList = (await load('ranked-list.json')).maps ?? {};
const rows = [];
for (const m of Object.values(ranked)) {
  if (!m || m.skip) continue;
  rows.push(toRow(m, pp[m.md5], apiList[m.beatmapId]?.stars));
}
const data = makeData(rows);
const text = JSON.stringify(data);
await writeFile(new URL('data/maps.json', dist), text);
console.log(`dist/ listo · ${rows.length} mapas · maps.json ${(text.length / 1e6).toFixed(1)} MB${api ? ` · API ${api}` : ' · (sin URL de Worker todavía)'}`);
