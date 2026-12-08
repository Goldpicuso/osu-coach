// Cambia la versión de la app de escritorio en los dos lugares donde está.
// Uso: npm run app:version 0.2.0
import { readFile, writeFile } from 'node:fs/promises';

const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) { console.error('Uso: npm run app:version 0.2.0'); process.exit(1); }
const conf = new URL('../src-tauri/tauri.conf.json', import.meta.url);
const cargo = new URL('../src-tauri/Cargo.toml', import.meta.url);
const c = JSON.parse(await readFile(conf, 'utf8'));
const old = c.version;
c.version = v;
await writeFile(conf, JSON.stringify(c, null, 2) + '\n');
await writeFile(cargo, (await readFile(cargo, 'utf8')).replace(/^version = ".*"$/m, `version = "${v}"`));
console.log(`Versión de la app: ${old} → ${v}`);
