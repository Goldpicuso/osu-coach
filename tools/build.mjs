// Empaqueta src/ para el navegador → web/lib.js (window.CoachLib).
// rosu-pp-js viene compilado para Node (lee su .wasm con fs). Acá le damos versiones de navegador
// de fs / path / util: el .wasm queda embebido en el paquete y se lee de memoria.
import { build } from 'esbuild';

const nodeShims = {
  name: 'node-shims',
  setup(b) {
    b.onResolve({ filter: /^(fs|path|util)$/ }, (a) => ({ path: a.path, namespace: 'shim' }));
    b.onLoad({ filter: /.*/, namespace: 'shim' }, (a) => {
      if (a.path === 'fs') return { contents: 'import w from "rosu-pp-js/rosu_pp_js_bg.wasm"; export function readFileSync() { return w; }', resolveDir: process.cwd() };
      if (a.path === 'path') return { contents: 'export function join(...p) { return p.join("/"); }' };
      return { contents: 'export const TextDecoder = globalThis.TextDecoder, TextEncoder = globalThis.TextEncoder; export function inspect(x) { return String(x); }' };
    });
  },
};

await build({
  entryPoints: ['web/src/lib.js'],
  bundle: true,
  format: 'iife',
  globalName: 'CoachLib',
  platform: 'browser',
  minify: true,
  sourcemap: true,
  outfile: 'web/lib.js',
  loader: { '.wasm': 'binary' },
  define: { __dirname: '""' },
  plugins: [nodeShims],
  logLevel: 'info',
});
