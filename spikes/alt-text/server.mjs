#!/usr/bin/env node
// Static server for the spike, bound to 127.0.0.1. Serves the harness, the fixtures, the bundled worker and ORT's wasm
// (so nothing comes from a CDN), and saves result files POSTed by the harness to results/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 3110;
const roots = [['/ort/', path.join(here, 'node_modules/onnxruntime-web/dist')], ['/', here]];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.css': 'text/css', '.map': 'application/json' };
fs.mkdirSync(path.join(here, 'results'), { recursive: true });

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  // crossOriginIsolated lets ORT use wasm threads; credentialless keeps the cross-origin model fetches working.
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'POST' && url.pathname === '/results') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const name = `${String(data.runner).replace(/[^a-z0-9.-]+/gi, '-')}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
        fs.writeFileSync(path.join(here, 'results', name), JSON.stringify(data, null, 2) + '\n');
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ saved: `results/${name}` }));
        console.log(`saved results/${name}`);
      } catch (err) { res.writeHead(400).end(String(err)); }
    });
    return;
  }
  const [prefix, root] = roots.find(([p]) => url.pathname.startsWith(p));
  let file = path.join(root, decodeURIComponent(url.pathname.slice(prefix.length)));
  if (!file.startsWith(root)) return res.writeHead(403).end();
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return res.writeHead(404).end('not found');
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`alt text spike at http://localhost:${port}`));
