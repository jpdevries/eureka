// The `altSuggestions` option (01 CON-12d): validated like host actions (CON-12a), bad parts dropped with a warning, never thrown.
import { extname } from '../paths.js';
import { mediaKind } from '../format.js';
import type { FileEntry } from '../types.js';
import type { AltSuggestionsOptions } from './types.js';

/** Everything but `backend`, which has no default: the host says where pictures are described (01 CON-12d). */
export const ALT_DEFAULTS: Readonly<Omit<AltSuggestionsOptions, 'backend' | 'cache' | 'shouldGenerate' | 'getContext' | 'language' | 'systemPrompt'>> = Object.freeze({
  concurrency: 1, maxLength: 125, maxImageSize: 768, minImageSize: 48
});

const BUILT_IN = new Set(['on-device', 'prompt-api']);
const NO_BACKEND = "Eureka: `altSuggestions` must say where pictures are described: 'on-device', or an object with a `backend`; alt text suggestions are off.";
const PLANNED = new Set(['transformers']); // design §12 phase 2
const isFn = (v: unknown): v is (...a: never[]) => unknown => typeof v === 'function';
const posInt = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

/**
 * `false`, absent or `null` is off. On is never a bare `true`: the value names where pictures are described, so
 * nobody turns this on without reading that. A string is a built-in backend (`'on-device'`: whichever built-in model
 * runs in the visitor's browser); an object carries `backend` (required) and the options. Bad numbers and non-function
 * callbacks are dropped with a warning; a missing, unknown or unusable backend turns the feature off, since a host that
 * asked for one backend must not silently get another (design §6).
 */
export function normalizeAltSuggestions(input: unknown): { options: AltSuggestionsOptions | null; warnings: string[] } {
  const warnings: string[] = [];
  if (input === undefined || input === null || input === false) return { options: null, warnings };
  if (typeof input === 'string' && input.trim()) input = { backend: input.trim() };
  if (typeof input !== 'object' || Array.isArray(input)) return { options: null, warnings: [NO_BACKEND] };
  const o = input as Partial<Record<keyof AltSuggestionsOptions, unknown>>;
  if (o.backend === undefined || o.backend === null) return { options: null, warnings: [NO_BACKEND] };
  const out: AltSuggestionsOptions = { ...ALT_DEFAULTS, backend: 'on-device' };
  {
    const b = o.backend;
    if (isFn(b)) out.backend = b as AltSuggestionsOptions['backend'];
    else if (b && typeof b === 'object' && typeof (b as { describe?: unknown }).describe === 'function' && typeof (b as { availability?: unknown }).availability === 'function' && typeof (b as { id?: unknown }).id === 'string') out.backend = b as AltSuggestionsOptions['backend'];
    else if (typeof b === 'string' && BUILT_IN.has(b)) out.backend = b as 'on-device' | 'prompt-api';
    else if (typeof b === 'string' && PLANNED.has(b)) return { options: null, warnings: [`Eureka: the "${b}" alt text backend is not available yet; alt text suggestions are off.`] };
    else return { options: null, warnings: [`Eureka: unknown alt text backend ${JSON.stringify(typeof b === 'object' ? '[object]' : b)}; alt text suggestions are off.`] };
  }
  const num = (k: 'concurrency' | 'maxLength' | 'maxImageSize' | 'minImageSize', min: number) => {
    const v = o[k];
    if (v === undefined) return;
    if (posInt(v, min)) out[k] = v; else warnings.push(`Eureka: altSuggestions.${k} must be an integer of at least ${min}; using ${out[k]}.`);
  };
  num('concurrency', 1); num('maxLength', 20); num('maxImageSize', 64); num('minImageSize', 0);
  for (const k of ['language', 'systemPrompt'] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (typeof v === 'string' && v.trim()) out[k] = v; else warnings.push(`Eureka: altSuggestions.${k} must be a non-empty string; ignored.`);
  }
  for (const k of ['shouldGenerate', 'getContext'] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (isFn(v)) (out as unknown as Record<string, unknown>)[k] = v; else warnings.push(`Eureka: altSuggestions.${k} must be a function; ignored.`);
  }
  if (o.cache !== undefined) {
    const c = o.cache as { get?: unknown; set?: unknown } | null;
    if (c && isFn(c.get) && isFn(c.set)) out.cache = o.cache as AltSuggestionsOptions['cache']; else warnings.push('Eureka: altSuggestions.cache needs get() and set(); using the in-memory cache.');
  }
  for (const k of Object.keys(o)) if (!(k in ALT_DEFAULTS) && !['backend', 'language', 'systemPrompt', 'shouldGenerate', 'getContext', 'cache'].includes(k)) warnings.push(`Eureka: unknown option altSuggestions.${k}; ignored.`);
  return { options: out, warnings };
}

/** Is this file a picture Eureka can draft for? Images only, by extension; the decode check happens when it is read. */
export const isAltCandidate = (entry: FileEntry): boolean => mediaKind(entry.filename) === 'image' && extname(entry.filename) !== '';

/** Default `shouldGenerate` (design §3): an image whose `alt` is missing (not `''`, which a person chose) and not tiny. */
export function defaultShouldGenerate(entry: FileEntry, minImageSize: number): boolean {
  if (!isAltCandidate(entry) || entry.alt !== undefined) return false;
  const d = entry.dimensions;
  return !d || Math.max(d[0], d[1]) >= minImageSize;
}
