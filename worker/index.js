// osu!coach — Cloudflare Worker: intermediario chico con la API de osu!.
// Guarda la clave de la API (que no puede estar en la página) y responde con CORS abierto.
// Rutas:
//   GET /api/beatmap/:md5   → { osu, beatmapId, setId }  (el .osu del mapa de un replay)
//   GET /api/osu/:id        → { osu }                    (el .osu por id de dificultad)
//   GET /api/user/:nombre   → { user, scores }           (perfil + top 100)
//   GET /api/status         → { online: true }
// Secretos (wrangler secret put): OSU_CLIENT_ID, OSU_CLIENT_SECRET

const BASE = 'https://osu.ppy.sh';
const UA = 'osu-coach (herramienta de práctica; https://github.com/)';

let token = null, tokenExp = 0; // vive mientras la instancia del worker esté caliente

async function getToken(env) {
  if (token && Date.now() < tokenExp - 60000) return token;
  const r = await fetch(`${BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ client_id: Number(env.OSU_CLIENT_ID), client_secret: env.OSU_CLIENT_SECRET, grant_type: 'client_credentials', scope: 'public' }),
  });
  if (!r.ok) throw new Error(`token ${r.status}: ${(await r.text()).slice(0, 120)}`);
  const j = await r.json();
  token = j.access_token; tokenExp = Date.now() + j.expires_in * 1000;
  return token;
}

async function api(env, path, params = {}) {
  const url = new URL(`/api/v2/${path}`, BASE);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
  const r = await fetch(url, { headers: { Authorization: `Bearer ${await getToken(env)}`, Accept: 'application/json', 'User-Agent': UA } });
  if (!r.ok) { const e = new Error(`API ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

async function osuFile(id) {
  // Caché de Cloudflare: el mismo .osu no se vuelve a pedir a osu! por un día.
  const r = await fetch(`${BASE}/osu/${id}`, { headers: { 'User-Agent': UA }, cf: { cacheTtl: 86400, cacheEverything: true } });
  if (!r.ok) throw new Error(`osu ${r.status}`);
  return r.text();
}

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (o, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache, ...cors } });

export default {
  async fetch(req, env, ctx) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const url = new URL(req.url);
    const [, , what, arg] = url.pathname.split('/'); // /api/<what>/<arg>
    try {
      if (what === 'status') return json({ online: true });

      if (what === 'beatmap' && /^[0-9a-f]{32}$/.test(arg)) {
        // caché por md5 (un mapa nunca cambia sin cambiar su md5)
        const cache = caches.default, key = new Request(`https://cache.osu-coach/beatmap/${arg}`);
        const hit = await cache.match(key);
        if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), ...cors } });
        let b;
        try { b = await api(env, 'beatmaps/lookup', { checksum: arg }); }
        catch (e) {
          if (e.status === 404) return json({ error: 'No encontré el mapa de este replay en osu! (puede ser un mapa no subido o una versión vieja).' }, 404);
          throw e;
        }
        const res = json({ osu: await osuFile(b.id), beatmapId: b.id, setId: b.beatmapset_id }, 200, 'public, max-age=604800');
        ctx.waitUntil(cache.put(key, res.clone()));
        return res;
      }

      if (what === 'osu' && /^\d+$/.test(arg)) return json({ osu: await osuFile(arg) }, 200, 'public, max-age=86400');

      if (what === 'user' && arg) {
        const name = decodeURIComponent(arg).trim().slice(0, 40);
        let user;
        try { user = await api(env, `users/${encodeURIComponent(/^\d+$/.test(name) ? name : `@${name}`)}/osu`); }
        catch (e) {
          if (e.status === 404) return json({ error: `No encontré al jugador "${name}".` }, 404);
          throw e;
        }
        const pages = await Promise.all([0, 50].map((offset) => api(env, `users/${user.id}/scores/best`, { mode: 'osu', limit: 50, offset })));
        const scores = pages.flat();
        return json({
          user: {
            id: user.id, username: user.username, avatar: user.avatar_url, cover: user.cover?.url ?? user.cover_url,
            country: user.country_code, pp: user.statistics?.pp, rank: user.statistics?.global_rank,
            countryRank: user.statistics?.country_rank, acc: user.statistics?.hit_accuracy, playcount: user.statistics?.play_count,
          },
          scores: scores.map((s) => ({
            id: s.id, pp: s.pp, acc: s.accuracy, mods: s.mods, rank: s.rank, combo: s.max_combo, perfect: s.perfect,
            misses: s.statistics?.count_miss ?? s.statistics?.miss ?? 0, date: s.created_at ?? s.ended_at,
            beatmapId: s.beatmap?.id, md5: s.beatmap?.checksum, stars: s.beatmap?.difficulty_rating, version: s.beatmap?.version,
            bpm: s.beatmap?.bpm, length: s.beatmap?.hit_length, setId: s.beatmapset?.id, title: s.beatmapset?.title,
            artist: s.beatmapset?.artist, creator: s.beatmapset?.creator,
          })),
        }, 200, 'public, max-age=300');
      }
      return json({ error: 'no existe' }, 404);
    } catch (e) {
      console.log('error', url.pathname, e.message);
      return json({ error: `Error hablando con osu! (${e.message}). Probá de nuevo en un rato.` }, 502);
    }
  },
};
