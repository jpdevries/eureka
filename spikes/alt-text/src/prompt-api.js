// Chrome's Prompt API runner (main thread: the API is not exposed to workers). One base session holds the system
// prompt; each image runs on a clone so drafts don't share context (design §4.7).
import { SYSTEM, userPrompt } from './prompt.js';

export const OPTIONS = { expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
let base = null;

export const present = () => typeof globalThis.LanguageModel !== 'undefined';
export async function availability(options = OPTIONS) { return present() ? LanguageModel.availability(options) : 'absent'; }

/** All output languages the design cares about, to see which Chrome refuses on this machine. */
export async function languageMatrix() {
  if (!present()) return null;
  const out = {};
  for (const lang of ['en', 'es', 'de', 'fr', 'ja', 'nl', 'it', 'pt']) {
    try { out[lang] = await LanguageModel.availability({ expectedInputs: [{ type: 'text', languages: [lang] }, { type: 'image' }], expectedOutputs: [{ type: 'text', languages: [lang] }] }); }
    catch (err) { out[lang] = `error: ${err.name}`; }
  }
  return out;
}

/** Create the base session. Must run inside a user gesture (design §4.3). */
export async function prepare(onProgress) {
  const t0 = performance.now();
  base = await LanguageModel.create({ ...OPTIONS, initialPrompts: [{ role: 'system', content: SYSTEM }], monitor(m) { m.addEventListener('downloadprogress', (e) => onProgress?.(e.loaded)); } });
  return { ms: performance.now() - t0, contextWindow: base.contextWindow ?? null, contextUsage: base.contextUsage ?? null };
}

export async function describe(bitmap, fixture, signal) {
  const s = await base.clone({ signal });
  const t0 = performance.now();
  let first = null; let raw = '';
  try {
    const stream = s.promptStreaming([{ role: 'user', content: [{ type: 'text', value: userPrompt(fixture) }, { type: 'image', value: bitmap }] }], { signal });
    for await (const chunk of stream) { first ??= performance.now() - t0; raw += chunk; }
    return { raw, ms: performance.now() - t0, firstTokenMs: first, contextUsage: s.contextUsage ?? null };
  } finally { s.destroy(); bitmap.close?.(); }
}

/** Does create() work with no transient activation? Called from a timer well after the last gesture. */
export async function createWithoutActivation() {
  const active = navigator.userActivation?.isActive ?? null;
  try { const s = await LanguageModel.create(OPTIONS); s.destroy(); return { userActivationActive: active, created: true }; }
  catch (err) { return { userActivationActive: active, created: false, error: `${err.name}: ${err.message}` }; }
}

export function destroy() { base?.destroy(); base = null; }
