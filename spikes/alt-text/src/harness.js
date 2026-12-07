// Harness: probes the machine, prepares one backend (inside the button's user gesture), runs the fixtures one at a time
// (concurrency 1, as the design defaults), measures cancellation, and saves a JSON result per run to results/.
import { cleanup, combinedPrompt, MAX_LENGTH, PROMPT_VERSION, score } from './prompt.js';
import * as promptApi from './prompt-api.js';
import * as mock from './mock.js';

const $ = (id) => document.getElementById(id);
const MAX_EDGE = 768; // design §4.6
const state = { env: null, manifest: [], runner: null, load: null, items: [], abortTest: null, activationTest: null, languages: null };
let worker = null;
let workerModel = null;

const setStatus = (text, value) => { $('status').textContent = text; if (value === undefined) $('progress').removeAttribute('value'); else $('progress').value = value; };
const fmtMs = (ms) => (ms == null ? '–' : ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
const fmtMB = (b) => (b == null ? '–' : `${(b / 1e6).toFixed(0)} MB`);
const isTf = (r) => !['mock', 'prompt-api'].includes(r);

// ---- environment ------------------------------------------------------------------------------------------
async function probe() {
  const est = await navigator.storage?.estimate?.();
  const gpu = await new Promise((resolve) => {
    const w = getWorker();
    const on = ({ data }) => { if (data.type === 'probe') { w.removeEventListener('message', on); resolve(data); } };
    w.addEventListener('message', on);
    w.postMessage({ type: 'probe' });
    setTimeout(() => resolve({ webgpu: 'timeout' }), 5000);
  });
  state.languages = await promptApi.languageMatrix().catch((e) => `error: ${e.message}`);
  state.env = {
    userAgent: navigator.userAgent,
    brands: navigator.userAgentData?.brands?.map((b) => `${b.brand} ${b.version}`) ?? null,
    platform: navigator.userAgentData?.platform ?? navigator.platform,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemoryGB: navigator.deviceMemory ?? null,
    crossOriginIsolated,
    storageQuotaGB: est ? +(est.quota / 1e9).toFixed(1) : null,
    storageUsageMB: est ? +(est.usage / 1e6).toFixed(0) : null,
    webgpuInWorker: gpu,
    promptApi: { present: promptApi.present(), availability: await promptApi.availability().catch((e) => `error: ${e.name}`), byLanguage: state.languages }
  };
  $('env').textContent = JSON.stringify(state.env, null, 2);
}

function getWorker() {
  worker ??= new Worker('/dist/tf-worker.js', { type: 'module' });
  return worker;
}
/** One request to the worker, resolved by the next message of type `until` (or rejected by `error`). */
function ask(msg, until, onMessage) {
  const w = getWorker();
  return new Promise((resolve, reject) => {
    const on = ({ data }) => {
      onMessage?.(data);
      if (data.type === until) { w.removeEventListener('message', on); resolve(data); }
      else if (data.type === 'error') { w.removeEventListener('message', on); reject(Object.assign(new Error(data.message), { stack: data.stack })); }
    };
    w.addEventListener('message', on);
    w.postMessage(msg, msg.bitmap ? [msg.bitmap] : []);
  });
}

// ---- fixtures and image preparation (design §4.6) ------------------------------------------------------------
async function loadManifest() { state.manifest = await (await fetch('/fixtures/manifest.json')).json(); }
function fixtures() {
  const v = $('limit').value;
  return v === 'all' ? state.manifest : v === 'synthetic' ? state.manifest.filter((f) => f.file.startsWith('synthetic/')) : state.manifest.slice(0, Number(v));
}
async function prepImage(fixture) {
  const t0 = performance.now();
  const blob = await (await fetch(`/fixtures/${fixture.file}`)).blob();
  let bitmap;
  if (blob.type === 'image/svg+xml') {
    // createImageBitmap does not take SVG blobs everywhere: decode through an <img>, draw at the target size
    const url = URL.createObjectURL(blob);
    const img = new Image(); img.src = url; await img.decode(); URL.revokeObjectURL(url);
    const w0 = img.naturalWidth || 1024; const h0 = img.naturalHeight || 1024;
    const k = Math.min(1, MAX_EDGE / Math.max(w0, h0)) * (Math.max(w0, h0) < 256 ? 4 : 1);
    const c = new OffscreenCanvas(Math.round(w0 * k), Math.round(h0 * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    bitmap = c.transferToImageBitmap();
  } else {
    const probe = await createImageBitmap(blob);
    const k = Math.min(1, MAX_EDGE / Math.max(probe.width, probe.height));
    bitmap = k < 1 ? await createImageBitmap(blob, { resizeWidth: Math.round(probe.width * k), resizeHeight: Math.round(probe.height * k), resizeQuality: 'medium' }) : probe;
    if (bitmap !== probe) probe.close();
  }
  return { bitmap, prepMs: performance.now() - t0, size: [bitmap.width, bitmap.height], bytes: blob.size };
}

// ---- backends ----------------------------------------------------------------------------------------------
async function prepare() {
  const runner = $('runner').value;
  state.runner = runner; state.items = []; state.abortTest = null; state.activationTest = null; renderRows(); renderSummary();
  const usage0 = (await navigator.storage?.estimate?.())?.usage ?? null;
  if (runner === 'mock') state.load = { ms: 0 };
  else if (runner === 'prompt-api') {
    if (!promptApi.present()) throw new Error('LanguageModel is not defined in this browser (needs desktop Chrome 148+ on supported hardware).');
    const before = await promptApi.availability();
    setStatus(before === 'available' ? 'Creating session…' : 'Downloading Gemini Nano…', 0);
    const r = await promptApi.prepare((f) => setStatus(`Downloading Gemini Nano: ${Math.round(f * 100)}%`, f));
    state.load = { ...r, availabilityBefore: before, availabilityAfter: await promptApi.availability() };
  } else {
    if (workerModel && workerModel !== runner) { worker.terminate(); worker = null; } // one model in memory at a time
    setStatus(`Loading ${runner}…`, 0);
    const dtype = new URLSearchParams(location.search).get('dtype');
    const r = await ask({ type: 'load', model: runner, ...(dtype ? { dtype: JSON.parse(dtype) } : {}) }, 'loaded', (m) => { if (m.type === 'progress' && m.total) setStatus(`Loading ${runner}: ${fmtMB(m.loaded)} of ${fmtMB(m.total)}`, m.loaded / m.total); });
    workerModel = runner;
    state.load = r;
  }
  const usage1 = (await navigator.storage?.estimate?.())?.usage ?? null;
  if (usage0 != null && usage1 != null) state.load.originStorageDeltaMB = +((usage1 - usage0) / 1e6).toFixed(0);
  setStatus(`Ready: ${runner} loaded in ${fmtMs(state.load.ms)}.`, 1);
  for (const id of ['run', 'abort-test', 'save']) $(id).disabled = false;
  $('activation-test').disabled = runner !== 'prompt-api';
  renderSummary();
}

async function describe(runner, fixture, signal) {
  const { bitmap, prepMs, size, bytes } = await prepImage(fixture);
  const filename = $('filename').checked;
  let r;
  if (runner === 'mock') r = await mock.describe(bitmap, fixture, signal);
  else if (runner === 'prompt-api') r = await promptApi.describe(bitmap, { ...fixture, file: filename ? fixture.file : 'image' }, signal);
  else {
    const onAbort = () => getWorker().postMessage({ type: 'interrupt' });
    signal?.addEventListener('abort', onAbort, { once: true });
    try { r = await ask({ type: 'describe', id: fixture.id, bitmap, prompt: combinedPrompt(fixture, { filename }) }, 'described'); }
    finally { signal?.removeEventListener('abort', onAbort); }
  }
  return { ...r, prepMs, inputSize: size, sourceBytes: bytes };
}

async function run() {
  $('run').disabled = true;
  const list = fixtures();
  state.items = [];
  for (const [i, f] of list.entries()) {
    setStatus(`Drafting ${i + 1} of ${list.length}: ${f.id}`, i / list.length);
    try {
      const r = await describe(state.runner, f);
      const clean = cleanup(r.raw);
      state.items.push({ id: f.id, kind: f.kind, file: f.file, truth: f.truth.subject, ...r, clean, scores: score(f, r.raw, clean) });
    } catch (err) {
      state.items.push({ id: f.id, kind: f.kind, file: f.file, truth: f.truth.subject, error: `${err.name}: ${err.message}` });
    }
    renderRows(); renderSummary();
  }
  setStatus(`Done: ${list.length} fixtures.`, 1);
  $('run').disabled = false;
  await save();
}

/** Abort after 300 ms and time how long the backend takes to actually stop (design §4.4). Repeated 3 times. */
async function abortTest() {
  const f = state.manifest.find((m) => m.kind === 'photo') ?? state.manifest[0];
  const trials = [];
  for (let i = 0; i < 3; i++) {
    setStatus(`Cancellation test ${i + 1} of 3…`);
    const ctl = new AbortController();
    const t0 = performance.now(); let abortedAt = null;
    const timer = setTimeout(() => { abortedAt = performance.now(); ctl.abort(); }, 300);
    let outcome;
    try { const r = await describe(state.runner, f, ctl.signal); outcome = r.interrupted ? 'interrupted' : 'completed'; }
    catch (err) { outcome = err.name; }
    clearTimeout(timer);
    const end = performance.now();
    trials.push({ outcome, totalMs: end - t0, stopLatencyMs: abortedAt ? end - abortedAt : null });
  }
  state.abortTest = { fixture: f.id, abortAfterMs: 300, trials };
  setStatus('Cancellation test done.', 1);
  renderSummary();
}

async function activationTest() {
  setStatus('Waiting 7 s so the click\'s transient activation expires…');
  await new Promise((r) => setTimeout(r, 7000));
  state.activationTest = await promptApi.createWithoutActivation();
  setStatus(`create() without activation: ${state.activationTest.created ? 'worked' : 'refused'}.`, 1);
  renderSummary();
}

async function save() {
  const variant = new URLSearchParams(location.search).get('variant') ?? ([PROMPT_VERSION !== 'v1' ? `prompt ${PROMPT_VERSION}` : '', $('filename').checked ? '' : 'no filename'].filter(Boolean).join(', ') || null);
  const body = { runner: state.runner, variant, savedAt: new Date().toISOString(), maxEdge: MAX_EDGE, maxLength: MAX_LENGTH, promptVersion: PROMPT_VERSION, filenameContext: $('filename').checked, env: state.env, load: state.load, summary: summarize(), abortTest: state.abortTest, activationTest: state.activationTest, items: state.items };
  const res = await fetch('/results', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const { saved } = await res.json();
  setStatus(`Saved ${saved}.`, 1);
}

// ---- reporting ---------------------------------------------------------------------------------------------
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
const p90 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)] : null; };
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function summarize() {
  const ok = state.items.filter((i) => !i.error);
  const ms = ok.map((i) => i.ms);
  const pick = (k) => ok.map((i) => i.scores[k]).filter((v) => v !== null && v !== undefined);
  return {
    runner: state.runner, n: state.items.length, errors: state.items.length - ok.length,
    load: state.load,
    firstDraftMs: ok[0]?.ms ?? null, medianMs: median(ms), p90Ms: p90(ms), medianFirstTokenMs: median(ok.map((i) => i.firstTokenMs).filter((v) => v != null)),
    medianPrepMs: median(ok.map((i) => i.prepMs)),
    subjectHit: mean(pick('mention')), textRecall: mean(pick('text')),
    inventedNumbers: ok.reduce((a, i) => a + i.scores.inventedNumbers.length, 0),
    overLength: ok.filter((i) => i.scores.overLength).length, openerStripped: ok.filter((i) => i.scores.openerStripped).length,
    empty: ok.filter((i) => !i.clean).length,
    abortTest: state.abortTest, activationTest: state.activationTest
  };
}
function renderSummary() { $('summary').textContent = state.runner ? JSON.stringify(summarize(), null, 2) : 'No run yet.'; }
function renderRows() {
  const tb = $('rows');
  tb.replaceChildren(...state.items.map((i) => {
    const tr = document.createElement('tr');
    const s = i.scores;
    const checks = i.error ? `<span class="bad">${i.error}</span>` : [
      s.mention != null ? `<span class="${s.mention === 1 ? 'ok' : 'bad'}">subject ${Math.round(s.mention * 100)}%</span>` : '',
      s.text != null ? `<span class="${s.text >= 0.75 ? 'ok' : 'bad'}">text ${Math.round(s.text * 100)}%</span>` : '',
      s.inventedNumbers.length ? `<span class="bad">invented ${s.inventedNumbers.join(', ')}</span>` : '',
      s.overLength ? `<span class="bad">${s.length} chars</span>` : `${s.length} chars`,
      s.openerStripped ? 'opener stripped' : ''
    ].filter(Boolean).join('<br>');
    tr.innerHTML = `<td><img alt="" src="/fixtures/${encodeURI(i.file)}"></td><td>${i.id}<br><small>${i.truth}</small></td><td>${i.clean ?? ''}<details><summary>raw</summary><pre></pre></details></td><td class="num">${fmtMs(i.ms)}<br><small>first token ${fmtMs(i.firstTokenMs)}</small></td><td>${checks}</td>`;
    tr.querySelector('pre').textContent = i.raw ?? '';
    return tr;
  }));
}

const guard = (fn) => async () => { try { await fn(); } catch (err) { console.error(err); setStatus(`Error: ${err.message}`, 0); } };
$('prepare').addEventListener('click', guard(prepare));
$('run').addEventListener('click', guard(run));
$('abort-test').addEventListener('click', guard(abortTest));
$('activation-test').addEventListener('click', guard(activationTest));
$('save').addEventListener('click', guard(save));
$('runner').addEventListener('change', () => { for (const id of ['run', 'abort-test', 'activation-test', 'save']) $(id).disabled = true; setStatus('Idle.', 0); });
await loadManifest();
await probe().catch((err) => { $('env').textContent = `Probe failed: ${err.message}`; });
