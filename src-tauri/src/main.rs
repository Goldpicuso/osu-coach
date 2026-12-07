// osu!coach de escritorio: muestra la misma página que la web (carpeta web/) y le da una API local
// en coach://localhost/api/... con lo que el navegador no puede leer solo: tus replays, skins y mapas
// de la carpeta de osu!. Lo demás (perfil, info de mapas, base de mapas) se pide a los servidores publicados.
// Es el equivalente de tools/serve.js, sin Node.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use md5::{Digest, Md5};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::{Duration, Instant, UNIX_EPOCH};
use tauri::http::{Request, Response};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const API: &str = "https://osu-coach-api.osucoach.workers.dev";
const SITE: &str = "https://osu-coach.osucoach.workers.dev";

struct Ctx {
    osu: Option<PathBuf>, // carpeta de osu! (stable)
    data: PathBuf,        // carpeta de datos de la app (índice, base de mapas guardada)
}
static CTX: OnceLock<Ctx> = OnceLock::new();
fn ctx() -> &'static Ctx {
    CTX.get().expect("ctx")
}

// ---------- dónde está osu! ----------
fn looks_like_osu(d: &Path) -> bool {
    d.join("osu!.exe").is_file() || d.join("Songs").is_dir()
}

fn find_osu_dir(data: &Path) -> Option<PathBuf> {
    // 1) elegida a mano (settings.json)  2) OSU_DIR  3) lugares habituales en todos los discos
    let saved = fs::read_to_string(data.join("settings.json")).ok()
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .and_then(|v| v["osuDir"].as_str().map(PathBuf::from));
    let mut cands: Vec<PathBuf> = saved.into_iter().collect();
    if let Ok(d) = std::env::var("OSU_DIR") { cands.push(d.into()); }
    if let Ok(d) = std::env::var("LOCALAPPDATA") { cands.push(Path::new(&d).join("osu!")); }
    for l in b'C'..=b'Z' {
        let root = format!("{}:\\", l as char);
        for sub in ["osu!", "Games\\osu!", "Juegos\\osu!", "Program Files\\osu!", "Program Files (x86)\\osu!"] {
            cands.push(Path::new(&root).join(sub));
        }
    }
    cands.into_iter().find(|d| looks_like_osu(d))
}

fn lazer_dir(sub: &str) -> Option<PathBuf> {
    std::env::var("APPDATA").ok().map(|d| Path::new(&d).join("osu").join(sub)).filter(|d| d.is_dir())
}

// ---------- índice de mapas: md5 del .osu -> ruta ----------
// Igual que src/songsIndex.js: Songs de stable + archivos de lazer (sin nombre: se reconocen por el encabezado).
// Se arma en dos pasos: primero Songs (rápido) y después lazer, que puede tener cientos de miles de archivos.
// Lo ya revisado se guarda en songs-index.json (ruta -> [fecha, md5]) para no volver a leerlo.
type Files = HashMap<String, (u64, Option<String>)>;
struct Index {
    by_md5: HashMap<String, PathBuf>,
    built: Instant,
}
static INDEX: RwLock<Option<Index>> = RwLock::new(None);
static BUILD: Mutex<Option<Files>> = Mutex::new(None); // lo último revisado; además, uno arma a la vez
static LAZER_AT: Mutex<Option<Instant>> = Mutex::new(None);

fn mtime_ms(m: &fs::Metadata) -> u64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn is_osu_file(p: &Path) -> bool {
    let mut buf = [0u8; 32];
    let n = fs::File::open(p).and_then(|mut f| f.read(&mut buf)).unwrap_or(0);
    let s = String::from_utf8_lossy(&buf[..n]);
    s.trim_start_matches('\u{feff}').starts_with("osu file format")
}

fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
    for e in fs::read_dir(dir).into_iter().flatten().flatten() {
        let p = e.path();
        match e.file_type() {
            Ok(t) if t.is_dir() => walk(&p, out),
            Ok(_) => out.push(p),
            Err(_) => {}
        }
    }
}

fn check(files: &mut Files, old: &Files, p: PathBuf, lazer: bool) {
    let Ok(meta) = fs::metadata(&p) else { return };
    let key = p.to_string_lossy().to_string();
    let mt = mtime_ms(&meta);
    if let Some(o) = old.get(&key) {
        if o.0 == mt { files.insert(key, o.clone()); return; }
    }
    let md5 = if !lazer || (meta.len() < 5_000_000 && is_osu_file(&p)) {
        fs::read(&p).ok().map(|b| format!("{:x}", Md5::digest(&b)))
    } else { None };
    files.insert(key, (mt, md5));
}

fn publish(files: &Files) {
    let mut by_md5 = HashMap::new();
    for (p, (_, md5)) in files {
        if let Some(m) = md5 { by_md5.entry(m.clone()).or_insert_with(|| PathBuf::from(p)); }
    }
    *INDEX.write().unwrap() = Some(Index { by_md5, built: Instant::now() });
}

fn cache_file() -> PathBuf {
    ctx().data.join("songs-index.json")
}

/// Paso 1: Songs. Lo de lazer se toma de lo guardado y, si hace falta, se revisa después en segundo plano.
fn rebuild(force: bool) {
    let mut g = BUILD.lock().unwrap();
    if !force && INDEX.read().unwrap().is_some() { return; }
    let old: Files = g.take().unwrap_or_else(|| fs::read_to_string(cache_file()).ok()
        .and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default());
    let lz = lazer_dir("files");
    let is_lz = |k: &str| lz.as_ref().map(|d| Path::new(k).starts_with(d)).unwrap_or(false);
    let mut files: Files = old.iter().filter(|(k, _)| is_lz(k)).map(|(k, v)| (k.clone(), v.clone())).collect();
    if let Some(osu) = &ctx().osu {
        for d in fs::read_dir(osu.join("Songs")).into_iter().flatten().flatten() {
            if !d.file_type().map(|t| t.is_dir()).unwrap_or(false) { continue; }
            for f in fs::read_dir(d.path()).into_iter().flatten().flatten() {
                if f.file_name().to_string_lossy().to_lowercase().ends_with(".osu") { check(&mut files, &old, f.path(), false); }
            }
        }
    }
    publish(&files);
    let _ = fs::write(cache_file(), serde_json::to_string(&files).unwrap_or_default());
    *g = Some(files);
    drop(g);
    // Paso 2: lazer, como mucho cada 5 minutos.
    let mut at = LAZER_AT.lock().unwrap();
    if lz.is_some() && at.map(|t| t.elapsed() > Duration::from_secs(300)).unwrap_or(true) {
        *at = Some(Instant::now());
        std::thread::spawn(move || {
            let mut paths = vec![];
            walk(lz.as_ref().unwrap(), &mut paths);
            let old = BUILD.lock().unwrap().clone().unwrap_or_default();
            let mut lzf = Files::new();
            for p in paths { check(&mut lzf, &old, p, true); } // sin trabar las búsquedas mientras tanto
            let mut g = BUILD.lock().unwrap();
            let mut files: Files = g.take().unwrap_or_default().into_iter().filter(|(k, _)| !is_lz_dir(k)).collect();
            files.extend(lzf);
            publish(&files);
            let _ = fs::write(cache_file(), serde_json::to_string(&files).unwrap_or_default());
            *g = Some(files);
        });
    }
}
fn is_lz_dir(k: &str) -> bool {
    lazer_dir("files").map(|d| Path::new(k).starts_with(d)).unwrap_or(false)
}

/// Busca un mapa por md5. Si no está, vuelve a mirar Songs (quizás lo bajaste recién), como mucho cada 20 s.
fn lookup(md5: &str) -> Option<PathBuf> {
    if INDEX.read().unwrap().is_none() { rebuild(false); }
    let (hit, age) = {
        let g = INDEX.read().unwrap();
        let i = g.as_ref().unwrap();
        (i.by_md5.get(md5).cloned(), i.built.elapsed())
    };
    if hit.is_some() || md5.is_empty() || age < Duration::from_secs(20) { return hit; }
    rebuild(true);
    INDEX.read().unwrap().as_ref().and_then(|i| i.by_md5.get(md5).cloned())
}

fn owned_md5s() -> Vec<String> {
    lookup("");
    INDEX.read().unwrap().as_ref().map(|i| i.by_md5.keys().cloned().collect()).unwrap_or_default()
}

// ---------- respuestas ----------
type Res = Response<Vec<u8>>;

fn res(code: u16, ctype: &str, cache: &str, body: Vec<u8>) -> Res {
    Response::builder().status(code).header("Content-Type", ctype).header("Cache-Control", cache)
        .body(body).unwrap()
}
fn json_res(code: u16, v: Value) -> Res {
    res(code, "application/json; charset=utf-8", "no-store", v.to_string().into_bytes())
}
fn empty(code: u16) -> Res {
    res(code, "text/plain", "no-store", vec![])
}

fn mime(p: &Path) -> &'static str {
    match p.extension().map(|e| e.to_string_lossy().to_lowercase()).as_deref() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("json") | Some("map") => "application/json",
        Some("svg") => "image/svg+xml",
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("mp3") => "audio/mpeg",
        Some("ogg") => "audio/ogg",
        Some("wav") => "audio/wav",
        _ => "application/octet-stream",
    }
}

/// Manda un archivo, con pedidos por partes (el visor los usa para adelantar el audio).
fn send_file(req: &Request<Vec<u8>>, p: &Path, cache: &str) -> Res {
    let Ok(body) = fs::read(p) else { return empty(404) };
    let len = body.len();
    let range = req.headers().get("range").and_then(|v| v.to_str().ok()).and_then(|r| r.strip_prefix("bytes="))
        .and_then(|r| r.split_once('-'));
    if let Some((a, b)) = range {
        let (start, end) = match (a.parse::<usize>().ok(), b.parse::<usize>().ok()) {
            (Some(s), Some(e)) => (s, e.min(len.saturating_sub(1))),
            (Some(s), None) => (s, len.saturating_sub(1)),
            (None, Some(n)) => (len.saturating_sub(n), len.saturating_sub(1)),
            _ => (0, len.saturating_sub(1)),
        };
        if start <= end && end < len {
            return Response::builder().status(206).header("Content-Type", mime(p)).header("Cache-Control", cache)
                .header("Accept-Ranges", "bytes").header("Content-Range", format!("bytes {start}-{end}/{len}"))
                .body(body[start..=end].to_vec()).unwrap();
        }
    }
    Response::builder().status(200).header("Content-Type", mime(p)).header("Cache-Control", cache)
        .header("Accept-Ranges", "bytes").body(body).unwrap()
}

/// Reenvía el pedido a los servidores publicados de osu!coach.
fn fetch(url: &str) -> Result<(u16, String, Vec<u8>), String> {
    let r = match ureq::get(url).timeout(Duration::from_secs(60)).call() {
        Ok(r) | Err(ureq::Error::Status(_, r)) => r,
        Err(e) => return Err(e.to_string()),
    };
    let code = r.status();
    let ctype = r.header("Content-Type").unwrap_or("application/octet-stream").to_string();
    let mut body = vec![];
    r.into_reader().read_to_end(&mut body).map_err(|e| e.to_string())?;
    Ok((code, ctype, body))
}
fn proxy(url: &str) -> Res {
    match fetch(url) {
        Ok((code, ctype, body)) => res(code, &ctype, "no-store", body),
        Err(_) => json_res(502, json!({ "error": "No hay conexión con el servidor de osu!coach." })),
    }
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 3 <= b.len() {
            if let Some(v) = std::str::from_utf8(&b[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
fn hex(s: &str) -> String {
    s.bytes().map(|b| format!("{b:02x}")).collect()
}
fn unhex(s: &str) -> Option<String> {
    if s.len() % 2 != 0 { return None; }
    let bytes: Option<Vec<u8>> = (0..s.len()).step_by(2).map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok()).collect();
    String::from_utf8(bytes?).ok()
}
fn safe_name(s: &str) -> bool {
    !s.is_empty() && !s.contains("..") && !s.contains('/') && !s.contains('\\')
}

fn replay_dirs() -> Vec<PathBuf> {
    let mut v: Vec<PathBuf> = ctx().osu.iter().map(|o| o.join("Replays")).collect();
    v.extend(lazer_dir("exports"));
    v
}

// ---------- API local ----------
fn api(req: &Request<Vec<u8>>, parts: &[String], query: &str) -> Res {
    let what = parts.first().map(String::as_str).unwrap_or("");
    let arg = parts.get(1).map(String::as_str).unwrap_or("");
    match what {
        "status" => {
            // try_lock: mientras se arma el índice no hay que esperar
            let n = INDEX.try_read().ok().and_then(|g| g.as_ref().map(|i| i.by_md5.len())).unwrap_or(0);
            json_res(200, json!({ "local": true, "desktop": true, "online": true,
                "osuDir": ctx().osu.as_ref().map(|p| p.to_string_lossy()), "mapsIndexed": n }))
        }
        "owned" => json_res(200, json!({ "md5s": owned_md5s() })),
        "beatmap" if arg.len() == 32 && arg.bytes().all(|c| c.is_ascii_hexdigit()) => {
            if let Some(p) = lookup(arg) {
                if let Ok(b) = fs::read(&p) {
                    let audio = p.extension().map(|e| e.eq_ignore_ascii_case("osu")).unwrap_or(false)
                        .then(|| format!("/api/audio/{arg}"));
                    return json_res(200, json!({ "osu": String::from_utf8_lossy(&b), "audio": audio, "source": "local" }));
                }
            }
            proxy(&format!("{API}/api/beatmap/{arg}"))
        }
        "audio" => {
            let Some(p) = lookup(arg) else { return empty(404) };
            let text = String::from_utf8_lossy(&fs::read(&p).unwrap_or_default()).into_owned();
            let name = text.lines().find_map(|l| l.strip_prefix("AudioFilename:")).map(|s| s.trim().to_string());
            match (name, p.parent()) {
                (Some(n), Some(dir)) if !n.contains("..") => send_file(req, &dir.join(n), "no-store"),
                _ => empty(404),
            }
        }
        "replays" => {
            let limit = query.split('&').find_map(|kv| kv.strip_prefix("limit=")).and_then(|v| v.parse().ok()).unwrap_or(50usize);
            let mut all = vec![];
            for d in replay_dirs() {
                let mut v = vec![];
                walk(&d, &mut v);
                all.extend(v.into_iter().filter(|p| p.extension().map(|e| e.eq_ignore_ascii_case("osr")).unwrap_or(false)));
            }
            let mut out: Vec<(u64, PathBuf)> = all.into_iter().map(|p| (fs::metadata(&p).map(|m| mtime_ms(&m)).unwrap_or(0), p)).collect();
            out.sort_by(|a, b| b.0.cmp(&a.0));
            let total = out.len();
            let list: Vec<Value> = out.into_iter().take(limit).map(|(mt, p)| json!({
                "id": hex(&p.to_string_lossy()),
                "name": p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default(),
                "mtime": mt,
            })).collect();
            json_res(200, json!({ "replays": list, "total": total }))
        }
        "replay" => {
            let Some(p) = unhex(arg).map(PathBuf::from) else { return empty(400) };
            let ok = p.extension().map(|e| e.eq_ignore_ascii_case("osr")).unwrap_or(false)
                && !p.to_string_lossy().contains("..")
                && replay_dirs().iter().any(|d| p.starts_with(d));
            if ok { send_file(req, &p, "no-store") } else { empty(403) }
        }
        "skins" => {
            let Some(skins) = ctx().osu.as_ref().map(|o| o.join("Skins")) else { return json_res(200, json!({ "skins": [] })) };
            if arg.is_empty() {
                let mut names: Vec<String> = fs::read_dir(&skins).into_iter().flatten().flatten()
                    .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                    .map(|e| e.file_name().to_string_lossy().into_owned()).collect();
                names.sort_by_key(|n| n.to_lowercase());
                return json_res(200, json!({ "skins": names }));
            }
            if !safe_name(arg) { return empty(403); }
            let dir = skins.join(arg);
            match parts.get(2) {
                None => {
                    let files: Vec<String> = fs::read_dir(&dir).into_iter().flatten().flatten()
                        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
                        .map(|e| e.file_name().to_string_lossy().into_owned()).collect();
                    json_res(200, json!({ "name": arg, "files": files }))
                }
                Some(f) if safe_name(f) => send_file(req, &dir.join(f), "max-age=3600"),
                _ => empty(403),
            }
        }
        // Todo lo demás (perfil, .osu por id, ...) lo resuelve el servidor publicado.
        _ => {
            let path = req.uri().path();
            proxy(&format!("{API}{path}{}", if query.is_empty() { String::new() } else { format!("?{query}") }))
        }
    }
}

/// La base de mapas publicada (se actualiza sola cada 6 h). Se guarda una copia para usar sin internet.
fn maps_db() -> Res {
    let copy = ctx().data.join("maps.json");
    let t = std::time::SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    if let Ok((200, _, body)) = fetch(&format!("{SITE}/data/maps.json?t={t}")) {
        if body.starts_with(b"{") {
            let _ = fs::write(&copy, &body);
            return res(200, "application/json", "no-store", body);
        }
    }
    match fs::read(&copy) {
        Ok(b) => res(200, "application/json", "no-store", b),
        Err(_) => json_res(503, json!({ "error": "No pude bajar la base de mapas." })),
    }
}

fn handle(app: &AppHandle, req: &Request<Vec<u8>>) -> Res {
    let uri = req.uri();
    let query = uri.query().unwrap_or("").to_string();
    let path = uri.path().trim_start_matches('/');
    if let Some(rest) = path.strip_prefix("api/") {
        let parts: Vec<String> = rest.split('/').filter(|s| !s.is_empty()).map(pct_decode).collect();
        return api(req, &parts, &query);
    }
    if path == "data/maps.json" { return maps_db(); }
    let file = if path.is_empty() { "index.html".to_string() } else { pct_decode(path) };
    if file.contains("..") { return empty(403); }
    // Archivos de la página: dentro del programa (versión instalada) o en web/ (mientras se programa).
    if let Some(a) = app.asset_resolver().get(file.clone()) {
        return res(200, &a.mime_type, "no-store", a.bytes);
    }
    let disk = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("web").join(&file);
    if cfg!(debug_assertions) && disk.is_file() { return send_file(req, &disk, "no-store"); }
    empty(404)
}

fn main() {
    tauri::Builder::default()
        .register_asynchronous_uri_scheme_protocol("coach", |ctx, req, responder| {
            let app = ctx.app_handle().clone();
            std::thread::spawn(move || responder.respond(handle(&app, &req)));
        })
        .setup(|app| {
            let data = app.path().app_data_dir()?;
            fs::create_dir_all(&data)?;
            let osu = find_osu_dir(&data);
            let _ = CTX.set(Ctx { osu, data });
            std::thread::spawn(|| { lookup(""); }); // arma el índice de mapas en segundo plano
            WebviewWindowBuilder::new(app, "main", WebviewUrl::CustomProtocol("coach://localhost/".parse().unwrap()))
                .title("osu!coach")
                .inner_size(1280.0, 860.0)
                .min_inner_size(900.0, 600.0)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("no se pudo abrir osu!coach");
}
