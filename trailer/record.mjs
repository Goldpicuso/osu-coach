// Graba la página de verdad (servidor local en http://localhost:5173) en tomas cortas, cuadro por cuadro.
// El reloj de la página está congelado: entre captura y captura se adelanta 1/30 s, así el video sale
// fluido y nítido aunque sacar cada captura tarde más.
// Uso: node record.mjs v   (vertical 9:16)   |   node record.mjs h   (horizontal 16:9)
//      node record.mjs v viewer   (rehace solo esa toma)
// Salida: rec/<v|h>/<toma>/f_00000.jpg ... + meta.json (clics y posiciones medidas).
import { chromium } from 'playwright-core';
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';

const REPLAY = "D:/osu!/Replays/Goldpicuso - Foreground Eclipse - From Under Cover (Caught Up In A Love Song) [Linada's Extra] (2026-12-06) Osu.osr";
const URL = process.env.SITE || 'http://localhost:5173/';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const O = process.argv[2] || 'v';
const ONLY = process.argv[3];
const FPS = 30, STEP = 1000 / FPS;
// vertical: 400x620 css × 2.5 = 1000x1550 px · horizontal: 1280x720 × 1.25 = 1600x900 px
const VIEW = O === 'v' ? { width: 400, height: 620, dsf: 2.5 } : { width: 1280, height: 720, dsf: 1.25 };
const OUT = `rec/${O}`;

const browser = await chromium.launch({ executablePath: CHROME, args: ['--hide-scrollbars'] });
const ctx = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: VIEW.dsf, colorScheme: 'dark' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new globalThis.URL(URL).origin });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('osu-coach-lang', 'en');
    localStorage.setItem('osu-coach-volume', '0');
    // portapapeles de mentira: guarda el texto (el real se traba con el reloj congelado)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { localStorage.setItem('rec-copied', t); }, readText: async () => localStorage.getItem('rec-copied') || '' } });
    if (!sessionStorage.getItem('rec-init')) { localStorage.removeItem('osu-coach-pack'); sessionStorage.setItem('rec-init', '1'); }
  } catch {}
});
// Sin la canción del mapa (tiene dueño) y así el visor usa el reloj congelado.
await ctx.route('**/api/audio/**', (r) => r.abort());
// Corrección en vivo: la página local hace de app de Windows (que avisa cuando terminás un mapa en osu!).
// Solo durante esa toma; la app real lee la carpeta Data/r de osu!, acá le pasamos el replay elegido.
let liveMode = false, livePlayed = false;
const LIVE_NAME = "Foreground Eclipse - From Under Cover (Caught Up In A Love Song) [Linada's Extra]";
await ctx.route('**/api/status', async (r) => {
  if (!liveMode) return r.continue();
  const res = await r.fetch(); const j = await res.json();
  r.fulfill({ json: { ...j, desktop: true, osuDir: 'D:/osu!' } });
});
await ctx.route('**/api/latest', (r) => r.fulfill({ json: { replay: livePlayed
  ? { id: 'LIVE', name: LIVE_NAME, mtime: 2, mine: true }
  : { id: 'OLD', name: 'old', mtime: 1, mine: true } } }));
await ctx.route('**/api/replay/LIVE', async (r) => r.fulfill({ body: await readFile(REPLAY), contentType: 'application/octet-stream' }));
await ctx.route('**/api/update', (r) => r.fulfill({ json: {} }));
// la app usa la base de mapas publicada (la local no la tiene en web/)
await ctx.route('**/data/maps.json', async (r) => { if (!liveMode) return r.continue(); const res = await fetch('https://osu-coach.osucoach.workers.dev/data/maps.json'); r.fulfill({ body: Buffer.from(await res.arrayBuffer()), contentType: 'application/json' }); });
await ctx.route('**/api/owned', (r) => r.fulfill({ json: { md5s: [] } }));
const page = await ctx.newPage();
if (process.env.DEBUG) { page.on('console', (m) => console.log('[page]', m.text())); page.on('request', (q) => q.url().includes('/api/') && console.log('[req]', q.url())); }
await page.clock.install();
page.on('load', () => page.addStyleTag({ content: '#navVol{display:none!important} html{scroll-behavior:auto!important}' }).catch(() => {}));

let cur = null; // toma en grabación
async function frame() {
  const file = `f_${String(cur.n).padStart(5, '0')}.jpg`;
  await page.screenshot({ path: `${cur.dir}/${file}`, type: 'jpeg', quality: 93 });
  cur.n++;
  await page.clock.runFor(STEP);
}
// Deja pasar `ms` de tiempo de la página (grabando si hay toma en curso).
async function wait(ms) {
  if (!cur) { await page.clock.runFor(ms); return; }
  const n = Math.round(ms / STEP);
  for (let i = 0; i < n; i++) await frame();
}
// Hasta que se cumpla una condición (para esperas que dependen de trabajo real).
async function until(fn, max = 120000) {
  const t0 = Date.now();
  while (!(await fn())) {
    if (Date.now() - t0 > max) throw new Error('tiempo agotado');
    if (cur) await frame(); else await page.clock.runFor(STEP);
    await new Promise((r) => setTimeout(r, 30));
  }
}
const measure = (sels) => page.evaluate((sels) => Object.fromEntries(sels.map((q) => { const r = document.querySelector(q)?.getBoundingClientRect(); return [q, r && { x: r.x, y: r.y, w: r.width, h: r.height }]; })), sels);
async function start(name, sels = []) {
  const dir = `${OUT}/${name}`;
  if (ONLY && ONLY !== name) { cur = null; return; }
  await rm(dir, { recursive: true, force: true }); await mkdir(dir, { recursive: true });
  cur = { name, dir, n: 0, clicks: [], rects: await measure(sels) };
}
async function stop(sels = []) {
  if (!cur) return;
  await writeFile(`${cur.dir}/meta.json`, JSON.stringify({ name: cur.name, fps: FPS, w: VIEW.width, h: VIEW.height, dsf: VIEW.dsf, frames: cur.n, clicks: cur.clicks, rects: cur.rects, rectsEnd: await measure(sels) }, null, 1));
  console.log(`${cur.name}: ${cur.n} cuadros (${(cur.n / FPS).toFixed(1)} s)`);
  cur = null;
}
// Clic con marca (para dibujar el toque en el video)
async function tap(selector, { pause = 300 } = {}) {
  const el = page.locator(selector).first();
  const b = await el.boundingBox();
  if (cur && b) cur.clicks.push({ t: cur.n / FPS, x: b.x + b.width / 2, y: b.y + b.height / 2 });
  await wait(pause);
  // clic directo (el clic normal de Playwright espera animaciones y con el reloj congelado se traba)
  const visible = b.y >= 0 && b.y + b.height <= VIEW.height;
  if (visible) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  else await el.evaluate((x) => x.click()); // fuera de la pantalla (los controles del visor en 16:9)
  await page.mouse.move(2, 2); // que el mouse no quede encima de nada (sin menús de hover)
}
// Scroll suave hasta que el elemento quede a `offset` px del borde de arriba
async function glide(selector, { offset = 12, ms = 1100 } = {}) {
  const p = page.evaluate(async ({ selector, offset, ms }) => {
    const el = document.querySelector(selector);
    const to = Math.min(document.documentElement.scrollHeight - innerHeight, el.getBoundingClientRect().top + scrollY - offset);
    const from = scrollY, t0 = performance.now();
    const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    await new Promise((res) => { const f = (now) => { const k = Math.min(1, (now - t0) / ms); scrollTo(0, from + (to - from) * ease(k)); k < 1 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
  }, { selector, offset, ms });
  await wait(ms + STEP * 3);
  await p;
}
const sectionWith = (text) => page.evaluate((text) => {
  const h = [...document.querySelectorAll('h2,h3')].find((x) => x.textContent.includes(text));
  if (!h) return null; h.id ||= 'rec-' + Math.random().toString(36).slice(2); return '#' + h.id;
}, text);
let paused = false;
async function go(hash) {
  await page.goto(URL + hash);
  if (!paused) { await page.clock.pauseAt(Date.now() + 1000); paused = true; } // desde acá el tiempo solo avanza con runFor
  await page.clock.runFor(500);
  await page.waitForTimeout(1000); // fuentes e imágenes (tiempo real)
  await page.evaluate(() => scrollTo(0, 0));
  await page.clock.runFor(1500);
}
async function settle(ms = 1000) { await page.waitForTimeout(ms); } // trabajo real sin avanzar el video

// Corrección en vivo: terminás un mapa → aparece el aviso → "See what I missed" → el análisis
async function liveShot() {
  liveMode = true; livePlayed = false;
  await go('#/analizar');
  await settle(1500);
  await page.clock.runFor(500);
  livePlayed = true; // la próxima consulta (cada 4 a 8 s) encuentra la partida nueva
  // adelantar el reloj sin grabar hasta que la página arme el aviso, y recién ahí grabar
  for (let i = 0; i < 400 && !(await page.evaluate(() => !!document.querySelector('#playCard'))); i++) {
    await page.clock.runFor(100); await new Promise((r) => setTimeout(r, 20));
  }
  // grabar desde que entra el aviso: lo saco y lo vuelvo a poner para que se vea su animación
  await page.evaluate(() => { const c = document.querySelector('#playCard'); window.__card = c; c.remove(); });
  await start('live', []);
  await wait(700);
  await page.evaluate(() => document.body.append(window.__card));
  await settle(400);
  await wait(1700);
  await tap('#playCard .go', { pause: 350 });
  await until(() => page.evaluate(() => !!document.querySelector('#a-result .viewer') && !document.querySelector('#a-result .loading')));
  await settle(800);
  await wait(2500);
  await stop(['#playCard']);
  liveMode = false;
}

// ---------- tomas ----------
if (ONLY === 'live') { await liveShot(); await browser.close(); process.exit(0); }
await go('#/analizar');

// 1) soltar el replay → análisis
await start('drop', ['#a-start', '.drop']);
await wait(1400);
await page.setInputFiles('#osrInput', REPLAY);
await until(() => page.evaluate(() => !!document.querySelector('#a-result .viewer') && !document.querySelector('#a-result .loading')));
await settle(800); // portada del mapa
await wait(3000);
await stop();

// 2) visor: saltar al error y verlo en cámara lenta
await page.evaluate(() => { Element.prototype.scrollIntoView = function () {}; }); // que el visor no mueva la página
await page.evaluate((y) => { const r = document.querySelector('.viewer').getBoundingClientRect(); scrollTo(0, r.top + scrollY - y); }, O === 'v' ? 56 : 0);
await wait(600);
await start('viewer', ['.viewer .stage', '.viewer', '.controls']);
await wait(600);
await tap('#speeds [data-s="0.5"]');
await wait(400);
await tap('#nextE'); // salta 1,2 s antes del error y reproduce
await wait(5200);
await tap('#nextE');
await wait(4800);
await stop();
await page.evaluate(() => document.querySelector('#pp').click()); // pausa
await page.mouse.move(2, 2);

// 3) qué salió mal
const wrongH = await sectionWith('What went wrong');
await start('findings');
await wait(400);
await glide(wrongH, { offset: O === 'v' ? 8 : 60, ms: 1300 });
await wait(3500);
await stop(['.finding.alta', '.findings']);

// 4) mapas para practicar + agregar al pack
const mapsH = await sectionWith('Maps to practice');
await settle(1500);
await start('maps');
await wait(300);
await glide(mapsH, { offset: 8, ms: 1200 });
await wait(700);
await tap('[data-packall]');
await wait(900);
const second = await page.evaluate(() => { const b = document.querySelectorAll('[data-packall]')[1]; if (!b) return null; b.id = 'rec-pa2'; return '#rec-pa2'; });
await glide(second, { offset: O === 'v' ? 200 : 260, ms: 1400 });
await wait(400);
await tap(second);
await wait(1200);
await stop();

// 5) mapas parecidos
await go('#/parecidos');
await settle(1500);
await start('similar');
await wait(500);
await tap('#pInput', { pause: 200 });
for (const ch of 'From Under Cover') { await page.keyboard.type(ch); await wait(66); }
await wait(1000);
await tap('#pSuggest [data-md5] >> nth=0');
await settle(1500); // resultados (trabajo real)
await wait(2000);
await glide('#pText', { offset: O === 'v' ? 120 : 200, ms: 900 });
await tap('#pText', { pause: 200 });
for (const ch of 'nightcore') { await page.keyboard.type(ch); await wait(80); }
await wait(400);
await settle(800);
await wait(2200);
await stop(['#pText']);

// 6) el pack: compartir con un link
await go('#/descargas');
await start('pack');
await wait(1200);
await tap('#packShare');
await wait(2800);
await stop(['.toast']);

// 7) el link compartido abierto
const shared = await page.evaluate(() => localStorage.getItem('rec-copied') || '');
console.log('link:', shared);
if (shared) {
  await go(shared.replace(/^https?:\/\/[^/]+\//, ''));
  await settle(1000);
  await start('shared');
  await wait(3000);
  await stop();
}

// 8) corrección en vivo
await liveShot();

await browser.close();
