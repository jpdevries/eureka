#!/usr/bin/env node
// Bundles the Transformers.js worker (its web build imports onnxruntime-web by bare specifier).
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
await build({ entryPoints: [path.join(here, 'src/tf-worker.js')], bundle: true, format: 'esm', target: ['es2022'], platform: 'browser', outfile: path.join(here, 'dist/tf-worker.js'), logLevel: 'warning', external: ['node:*'] });
const size = fs.statSync(path.join(here, 'dist/tf-worker.js')).size;
console.log(`wrote spikes/alt-text/dist/tf-worker.js (${(size / 1e6).toFixed(2)} MB)`);
