// Cliente mínimo de la API v2 de osu! (credenciales de la app, solo lectura pública).
// Lee OSU_CLIENT_ID y OSU_CLIENT_SECRET del archivo .env del proyecto.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const BASE = 'https://osu.ppy.sh';
const UA = 'osu-coach (herramienta de práctica, en desarrollo)';

async function loadEnv() {
  const env = {};
  try {
    const text = await readFile(new URL('../.env', import.meta.url), 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2];
    }
  } catch { /* sin .env */ }
  return { ...env, ...process.env };
}

let token = null, tokenExpires = 0;

async function getToken() {
  if (token && Date.now() < tokenExpires - 60000) return token;
  const env = await loadEnv();
  if (!env.OSU_CLIENT_ID || !env.OSU_CLIENT_SECRET) throw new Error('Faltan OSU_CLIENT_ID / OSU_CLIENT_SECRET en .env');
  const res = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
    body: JSON.stringify({
      client_id: Number(String(env.OSU_CLIENT_ID).trim()), client_secret: String(env.OSU_CLIENT_SECRET).trim(),
      grant_type: 'client_credentials', scope: 'public',
    }),
  });
  if (!res.ok) throw new Error(`No pude conectar con la API de osu! (${res.status}): revisá el Client ID y el Secret.`);
  const data = await res.json();
  token = data.access_token;
  tokenExpires = Date.now() + data.expires_in * 1000;
  return token;
}

// Espera entre pedidos para no cargar los servidores de osu!.
let last = 0;
async function throttle(ms) {
  const wait = last + ms - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
}

async function withRetry(fn) {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (e) {
      if (attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 5000 * (attempt + 1)));
    }
  }
}

export async function api(path, params = {}) {
  return withRetry(async () => {
    await throttle(1000);
    const url = new URL(`/api/v2/${path}`, BASE);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) url.searchParams.set(k, v);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}`, Accept: 'application/json', 'User-Agent': UA } });
    if (res.status === 429) throw new Error('Demasiados pedidos (429)');
    if (!res.ok) throw new Error(`API ${res.status} en ${path}`);
    return res.json();
  });
}

// El .osu de una dificultad (no necesita token).
export async function downloadOsu(beatmapId) {
  return (await downloadOsuMd5(beatmapId)).text;
}

// El .osu y su md5. El md5 sale de los bytes tal cual: muchos .osu empiezan con una marca invisible (BOM)
// que se pierde al pasarlos a texto, y con el texto el md5 da distinto al de osu! (el que usan los replays).
export async function downloadOsuMd5(beatmapId) {
  return withRetry(async () => {
    await throttle(1000);
    const res = await fetch(`${BASE}/osu/${beatmapId}`, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`Descarga ${res.status} del mapa ${beatmapId}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    return { text: bytes.toString('utf8').replace(/^﻿/, ''), md5: createHash('md5').update(bytes).digest('hex') };
  });
}
