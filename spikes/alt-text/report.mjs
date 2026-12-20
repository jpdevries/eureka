#!/usr/bin/env node
// Prints the latest result per runner: a summary table and every draft. `node report.mjs [--md]`.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanup, score } from './src/prompt.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, 'results');
const manifest = new Map(JSON.parse(fs.readFileSync(path.join(here, 'fixtures/manifest.json'), 'utf8')).map((f) => [f.id, f]));
const latest = new Map();
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  if (!(d.items?.length >= 20)) continue; // full runs only
  // rescore against the current manifest and cleanup, so ground-truth fixes apply to earlier runs
  for (const i of d.items) if (!i.error && manifest.has(i.id)) { i.clean = cleanup(i.raw); i.scores = score(manifest.get(i.id), i.raw, i.clean); }
  const ok = d.items.filter((i) => !i.error);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const pick = (k) => ok.map((i) => i.scores[k]).filter((v) => v !== null && v !== undefined);
  Object.assign(d.summary, { subjectHit: mean(pick('mention')), textRecall: mean(pick('text')), inventedNumbers: ok.reduce((a, i) => a + i.scores.inventedNumbers.length, 0), overLength: ok.filter((i) => i.scores.overLength).length, empty: ok.filter((i) => !i.clean).length });
  latest.set(`${d.runner}${d.variant ? ` (${d.variant})` : ''}`, { file: f, ...d });
}
const s = (ms) => (ms == null ? '–' : `${(ms / 1000).toFixed(2)} s`);
const pct = (v) => (v == null ? '–' : `${Math.round(v * 100)}%`);
console.log('| Backend | Download | Load | First draft | Median | p90 | Subject hit | Text recall | Invented numbers | Over 125 | Empty | Stop after abort |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [runner, d] of latest) {
  const m = d.summary;
  const stops = d.abortTest?.trials?.map((t) => (t.stopLatencyMs == null ? `${t.outcome}` : `${Math.round(t.stopLatencyMs)} ms`)).join(', ') ?? '–';
  console.log(`| ${runner} | ${d.load?.bytes ? `${Math.round(d.load.bytes / 1e6)} MB` : '–'} | ${s(d.load?.ms)} | ${s(m.firstDraftMs)} | ${s(m.medianMs)} | ${s(m.p90Ms)} | ${pct(m.subjectHit)} | ${pct(m.textRecall)} | ${m.inventedNumbers} | ${m.overLength} | ${m.empty} | ${stops} |`);
}
for (const [runner, d] of latest) {
  console.log(`\n### ${runner} (${d.file})\n`);
  for (const i of d.items) console.log(`- **${i.id}** (${s(i.ms)}): ${i.error ? `ERROR ${i.error}` : i.clean ?? '(empty)'}${i.scores?.inventedNumbers?.length ? ` _(invented: ${i.scores.inventedNumbers.join(', ')})_` : ''}`);
}
