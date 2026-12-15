// The `altText` option (01 CON-12b): validated like host actions (CON-12a), bad parts dropped with a warning, never thrown.
import { extname } from '../paths.js';
import { mediaKind } from '../format.js';
import type { FileEntry } from '../types.js';
import type { AltTextOptions } from './types.js';

export const ALT_DEFAULTS: Readonly<Omit<AltTextOptions, 'cache' | 'shouldGenerate' | 'getContext' | 'language' | 'systemPrompt'>> = Object.freeze({
  backend: 'auto', concurrency: 1, maxLength: 125, maxImageSize: 768, minImageSize: 48
});

const BUILT_IN = new Set(['auto', 'prompt-api']);
const PLANNED = new Set(['transformers']); // design §12 phase 2
const isFn = (v: unknown): v is (...a: never[]) => unknown => typeof v === 'function';
const posInt = (v: unknown, min: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;

/**
 * `false`, absent or `null` is off. `true` or `{}` is on with the defaults. Unknown backends, bad numbers and non-function
 * callbacks are dropped with a warning; an unusable backend turns the feature off, since a host that asked for one
 * backend must not silently get another (design §6).
 */
export function normalizeAltText(input: unknown): { options: AltTextOptions | null; warnings: string[] } {
  const warnings: string[] = [];
  if (input === undefined || input === null || input === false) return { options: null, warnings };
  if (input === true) return { options: { ...ALT_DEFAULTS }, warnings };
  if (typeof input !== 'object' || Array.isArray(input)) return { options: null, warnings: ['Eureka: `altText` must be true, false or an object; alt text suggestions are off.'] };
  const o = input as Partial<Record<keyof AltTextOptions, unknown>>;
  const out: AltTextOptions = { ...ALT_DEFAULTS };
  if (o.backend !== undefined) {
    const b = o.backend;
    if (isFn(b)) out.backend = b as AltTextOptions['backend'];
    else if (b && typeof b === 'object' && typeof (b as { describe?: unknown }).describe === 'function' && typeof (b as { availability?: unknown }).availability === 'function' && typeof (b as { id?: unknown }).id === 'string') out.backend = b as AltTextOptions['backend'];
    else if (typeof b === 'string' && BUILT_IN.has(b)) out.backend = b as 'auto' | 'prompt-api';
    else if (typeof b === 'string' && PLANNED.has(b)) return { options: null, warnings: [`Eureka: the "${b}" alt text backend is not available yet; alt text suggestions are off.`] };
    else return { options: null, warnings: [`Eureka: unknown alt text backend ${JSON.stringify(typeof b === 'object' ? '[object]' : b)}; alt text suggestions are off.`] };
  }
  const num = (k: 'concurrency' | 'maxLength' | 'maxImageSize' | 'minImageSize', min: number) => {
    const v = o[k];
    if (v === undefined) return;
    if (posInt(v, min)) out[k] = v; else warnings.push(`Eureka: altText.${k} must be an integer of at least ${min}; using ${out[k]}.`);
  };
  num('concurrency', 1); num('maxLength', 20); num('maxImageSize', 64); num('minImageSize', 0);
  for (const k of ['language', 'systemPrompt'] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (typeof v === 'string' && v.trim()) out[k] = v; else warnings.push(`Eureka: altText.${k} must be a non-empty string; ignored.`);
  }
  for (const k of ['shouldGenerate', 'getContext'] as const) {
    const v = o[k];
    if (v === undefined) continue;
    if (isFn(v)) (out as unknown as Record<string, unknown>)[k] = v; else warnings.push(`Eureka: altText.${k} must be a function; ignored.`);
  }
  if (o.cache !== undefined) {
    const c = o.cache as { get?: unknown; set?: unknown } | null;
    if (c && isFn(c.get) && isFn(c.set)) out.cache = o.cache as AltTextOptions['cache']; else warnings.push('Eureka: altText.cache needs get() and set(); using the in-memory cache.');
  }
  for (const k of Object.keys(o)) if (!(k in ALT_DEFAULTS) && !['language', 'systemPrompt', 'shouldGenerate', 'getContext', 'cache'].includes(k)) warnings.push(`Eureka: unknown option altText.${k}; ignored.`);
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
