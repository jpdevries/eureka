#!/usr/bin/env node
// Bundles the element with esbuild. The TanStack engine is a dynamic import, so it lands in its own chunk and the
// vanilla path never downloads it; the sizes printed here are the spike's bundle-cost numbers.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'dist');
const result = await build({
  entryPoints: { 'a11y-table': path.join(here, 'src/define.ts') },
  bundle: true, splitting: true, format: 'esm', target: ['es2022'], platform: 'browser',
  outdir: out, absWorkingDir: here, chunkNames: 'chunk-[name]-[hash]', sourcemap: true, minify: true, legalComments: 'none', logLevel: 'warning', metafile: true
});
const sizes = {};
for (const f of Object.keys(result.metafile.outputs)) {
  if (!f.endsWith('.js')) continue;
  const buf = fs.readFileSync(path.join(here, f));
  const name = path.basename(f).replace(/-[A-Z0-9]{8}\.js$/, '.js');
  sizes[name] = { bytes: buf.length, gzip: zlib.gzipSync(buf).length };
  console.log(`wrote ${f} (${buf.length} bytes, ${sizes[name].gzip} gzip)`);
}
fs.writeFileSync(path.join(out, 'sizes.json'), JSON.stringify(sizes, null, 2) + '\n');
