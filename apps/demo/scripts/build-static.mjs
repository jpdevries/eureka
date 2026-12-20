#!/usr/bin/env node
// Builds the static demo (GitHub Pages): the client-only element plus a service worker that answers the Eureka API in
// the browser. The library is a snapshot of @markuptips/eureka-server's real responses over freshly generated sample media,
// so dimensions, page counts and text previews are exactly what the server reports.
//
//   node scripts/build-static.mjs [--out dist-static]     (after `npm run build` at the repo root)
//
// Output: index.html, sw.js, demo-data.json (sources, every directory listing, and a map from each media URL to its
// file), files/ (the bytes), assets/ (element, stylesheet, icon sprite, catalogs, demo.css), favicon.svg, .nojekyll.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createEurekaHandler, createFilesystemSource, cssAssets, elementAssets, i18nAssets } from '@markuptips/eureka-server';
import { seed } from './seed-media.mjs';
import { buildStatic as buildDataGrid } from '../../../packages/data-grid/demo/build-static.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..');
const argv = process.argv.slice(2);
const OUT = path.resolve(app, argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : 'dist-static');

// ---- the library: generated media behind the real server -------------------------------------------------------------
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'eureka-static-'));
seed(media, { force: true });
fs.rmSync(path.join(media, '.seeded'), { force: true });
const sources = [
  createFilesystemSource({ id: 0, name: 'library', root: media }),
  createFilesystemSource({ id: 1, name: 'gallery', root: path.join(media, 'photos'), readOnly: true }) // shows a browse-only source (11 MS-09)
];
const BASE = '/browser';
const handler = createEurekaHandler({ sources, basePath: BASE });
const server = http.createServer(async (req, res) => { if (!(await handler(req, res))) { res.writeHead(404); res.end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const get = async (u) => { const res = await fetch(origin + u); if (!res.ok) throw new Error(`GET ${u}: ${res.status}`); return res; };
const getJson = async (u) => (await get(u)).json();

// ---- crawl ------------------------------------------------------------------------------------------------------------
const rel = (u) => u.replace(/^\//, '').replace(/\?.*$/, ''); // entry URLs are stored relative to wherever the demo is hosted; the service worker serves by path, so a thumbnail's version query (11 MS-04d) is dropped
const decode = (u) => decodeURIComponent(u);
const data = { sources: await getJson(`${BASE}/media/sources/`), dirs: {}, files: {} };
let bytes = 0;
async function saveFile(url, to) {
  const res = await get(url);
  const buf = Buffer.from(await res.arrayBuffer());
  const abs = path.join(OUT, to);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, buf);
  bytes += buf.length;
  data.files[decode(rel(url))] = { static: to, type: res.headers.get('content-type') ?? 'application/octet-stream' };
}
fs.rmSync(OUT, { recursive: true, force: true });
for (const src of data.sources) {
  const dirs = (data.dirs[src.id] = {});
  const pending = ['/'];
  while (pending.length) {
    const dir = pending.shift();
    const entries = await getJson(`${BASE}/media/sources/${encodeURIComponent(src.id)}?path=${encodeURIComponent(dir)}`);
    dirs[dir] = entries.map((e) => ({ ...e, absoluteURL: rel(e.absoluteURL), ...(e.absolutePreviewURL ? { absolutePreviewURL: rel(e.absolutePreviewURL) } : {}) }));
    for (const e of entries) {
      if (e.foldername) { pending.push(e.path); continue; }
      await saveFile(e.absoluteURL, `files/${src.name}/${e.path}`);
      if (e.absolutePreviewURL && e.absolutePreviewURL !== e.absoluteURL) await saveFile(e.absolutePreviewURL, `files/${src.name}/_previews/${e.path}.preview`);
    }
  }
}
server.close();
fs.rmSync(media, { recursive: true, force: true });

// ---- the site ---------------------------------------------------------------------------------------------------------
const json = JSON.stringify(data);
const version = crypto.createHash('sha256').update(json).digest('hex').slice(0, 12); // a new library resets visitors' changes
fs.writeFileSync(path.join(OUT, 'demo-data.json'), json);
fs.writeFileSync(path.join(OUT, 'sw.js'), fs.readFileSync(path.join(app, 'static', 'sw.js'), 'utf8').replace("'__VERSION__'", JSON.stringify(version)));
fs.copyFileSync(path.join(app, 'static', 'index.html'), path.join(OUT, 'index.html'));
const assets = { ...cssAssets(), ...elementAssets(), ...i18nAssets(), '/assets/demo.css': path.join(app, 'public', 'assets', 'demo.css') };
for (const [url, file] of Object.entries(assets)) {
  if (!fs.existsSync(file)) { if (file.endsWith('.map')) continue; throw new Error(`missing ${file}; run \`npm run build\` at the repo root first`); }
  const abs = path.join(OUT, url);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.copyFileSync(file, abs);
}
fs.copyFileSync(path.join(OUT, 'files', 'library', 'logos', 'favicon.svg'), path.join(OUT, 'favicon.svg')); // the generated mark
buildDataGrid(path.join(OUT, 'data-grid')); // the data grid's own demo pages, from its package
fs.writeFileSync(path.join(OUT, '.nojekyll'), ''); // Pages would otherwise run Jekyll, which drops _previews/
const dirCount = Object.values(data.dirs).reduce((a, d) => a + Object.keys(d).length, 0);
console.log(`static demo in ${path.relative(process.cwd(), OUT) || '.'}: ${data.sources.length} sources, ${dirCount} directories, ${Object.keys(data.files).length} files (${(bytes / 1024).toFixed(0)} KB), version ${version}`);
