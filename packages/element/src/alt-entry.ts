// eureka-alt.js: alt text suggestions as their own chunk (10 PERF-29, 01 CON-12d). Loaded only when the host turned
// the feature on. It holds the backends, image preparation, the queue and the cache; the element keeps the UI.
// A separately built chunk has its own copy of core, which is fine: nothing here shares module state with the element.
import { ALT_SYSTEM_PROMPT, altCacheKey, normalizeAltSuggestions, altUserPrompt, asAvailability, basename, chooseAltBackend, cleanupDraft, createAltQueue, createMemoryCache, fillSystemPrompt, parentPath, type AltAvailability, type AltErrorKind, type AltPriority, type AltTextBackend, type AltTextCache, type AltTextContext, type AltTextDescribe, type AltTextImage, type AltSuggestionsOptions, type FileEntry, type SourceId } from '@markuptips/eureka-core';

/** A failure with a kind the element can report (07 STATE-50d `eureka-alt-error`). */
export class AltError extends Error {
  constructor(readonly kind: AltErrorKind, message: string, cause?: unknown) { super(message, { cause }); this.name = 'AltError'; }
}

// ---- Chrome's Prompt API (design §6). Main thread only: the API is not exposed to workers. -------------------------
interface LMSession { prompt(input: unknown, o?: { signal?: AbortSignal }): Promise<string>; clone(o?: { signal?: AbortSignal }): Promise<LMSession>; destroy(): void }
interface LMStatic { availability(o: unknown): Promise<string>; create(o: unknown): Promise<LMSession> }
const LM = (): LMStatic | undefined => (globalThis as { LanguageModel?: LMStatic }).LanguageModel;
/** Output languages Chrome accepts (verified in Chrome 157, spikes/alt-text/FINDINGS.md); others answer 'unavailable'. */
const PROMPT_API_LANGUAGES = new Set(['en', 'es', 'de', 'fr', 'ja']);

export function promptApiBackend(): AltTextBackend {
  let base: Promise<LMSession> | null = null;
  const options = (language: string) => {
    const lang = language.split('-')[0]!.toLowerCase();
    return { expectedInputs: [{ type: 'text', languages: [lang] }, { type: 'image' }], expectedOutputs: [{ type: 'text', languages: [lang] }] };
  };
  const session = (o: { language: string; systemPrompt: string; signal?: AbortSignal; onProgress?: (f: number) => void }) => {
    base ??= LM()!.create({ ...options(o.language), initialPrompts: [{ role: 'system', content: o.systemPrompt }], ...(o.signal ? { signal: o.signal } : {}), monitor(m: EventTarget) { m.addEventListener('downloadprogress', (e) => o.onProgress?.((e as ProgressEvent).loaded)); } })
      .catch((err) => { base = null; throw err; });
    return base;
  };
  return {
    id: 'prompt-api',
    label: 'Chrome’s built-in model',
    locality: 'device',
    async availability({ language }) {
      if (!LM() || !PROMPT_API_LANGUAGES.has(language.split('-')[0]!.toLowerCase())) return 'unavailable';
      return asAvailability(await LM()!.availability(options(language)));
    },
    // Chrome needs a user gesture only while the model is downloadable or downloading (spike); this runs from the consent click.
    async prepare(o) { await session(o); },
    async describe(image, ctx, { signal }) {
      const s = await (await session({ language: ctx.language, systemPrompt: ctx.systemPrompt })).clone({ signal }); // a clone per picture: no shared context
      try { return await s.prompt([{ role: 'user', content: [{ type: 'text', value: ctx.prompt }, { type: 'image', value: image.bitmap }] }], { signal }); }
      catch (err) { if ((err as Error)?.name === 'QuotaExceededError') throw new AltError('quota', 'The picture and its context do not fit the model’s context window.', err); throw err; }
      finally { s.destroy(); }
    },
    destroy() { void base?.then((s) => s.destroy(), () => {}); base = null; }
  };
}

/** The short form of a host backend: the scaled picture as a Blob. Remote unless the host says otherwise (design §9). */
export function customBackend(fn: AltTextDescribe): AltTextBackend {
  return { id: 'custom', label: 'the host', locality: 'remote', availability: async () => 'available', describe: async (image, ctx, o) => fn(await image.blob(), ctx, o) };
}

// ---- image preparation (design §4.6) -----------------------------------------------------------------------------
/** The smallest picture that is big enough: a rendition at least `maxEdge` wide, else the largest, then the preview, then the original. */
export function pickImageUrl(entry: FileEntry, maxEdge: number): string {
  const rends = [...(entry.renditions ?? [])].filter((r) => !r.type || /^image\/(jpeg|png|webp|gif|avif)$/.test(r.type)).sort((a, b) => a.width - b.width);
  const fit = rends.find((r) => r.width >= maxEdge) ?? rends[rends.length - 1];
  return fit?.url ?? entry.absolutePreviewURL ?? entry.absoluteURL;
}

export async function prepareImage(entry: FileEntry, maxEdge: number, signal: AbortSignal): Promise<AltTextImage> {
  const url = pickImageUrl(entry, maxEdge);
  let blob: Blob;
  try {
    // never the listing's <img>: it may be cross-origin without crossorigin (a tainted canvas), lazy, or thumbnail-sized
    const res = await fetch(url, { mode: 'cors', credentials: 'same-origin', signal });
    if (!res.ok) throw new AltError('backend', `The picture could not be read (HTTP ${res.status}).`);
    blob = await res.blob();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError' || err instanceof AltError) throw err;
    const origin = (() => { try { return new URL(url, location.href).origin; } catch { return url; } })();
    throw new AltError('cors', `The picture could not be read from ${origin}; the server must allow cross-origin requests (CORS).`, err);
  }
  let bitmap: ImageBitmap;
  try { bitmap = await decode(blob, maxEdge); } catch (err) { throw new AltError('decode', 'This browser cannot decode the picture.', err); }
  let encoded: Promise<Blob> | null = null;
  return {
    bitmap, width: bitmap.width, height: bitmap.height, url,
    blob: () => (encoded ??= (async () => { const c = new OffscreenCanvas(bitmap.width, bitmap.height); c.getContext('2d')!.drawImage(bitmap, 0, 0); return c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }); })())
  };
}

async function decode(blob: Blob, maxEdge: number): Promise<ImageBitmap> {
  if (blob.type === 'image/svg+xml') { // createImageBitmap does not take SVG blobs everywhere: through an <img>, on white
    const src = URL.createObjectURL(blob);
    try {
      const img = new Image(); img.src = src; await img.decode();
      const w = img.naturalWidth || maxEdge, h = img.naturalHeight || maxEdge;
      const k = maxEdge / Math.max(w, h);
      const c = new OffscreenCanvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      return c.transferToImageBitmap();
    } finally { URL.revokeObjectURL(src); }
  }
  const probe = await createImageBitmap(blob);
  const k = Math.min(1, maxEdge / Math.max(probe.width, probe.height));
  if (k === 1) return probe;
  probe.close();
  return createImageBitmap(blob, { resizeWidth: Math.round(probe.width * k), resizeHeight: Math.round(probe.height * k), resizeQuality: 'medium' });
}

// ---- the engine ------------------------------------------------------------------------------------------------
export interface AltEngine {
  readonly backend: AltTextBackend | null;
  readonly availability: AltAvailability;
  /** Ask the backend again (after a download, or when the host's situation changed). */
  refresh(): Promise<AltAvailability>;
  /** Download and start the model. Call from the consent click: Chrome needs the gesture. */
  prepare(onProgress: (fraction: number) => void): Promise<void>;
  /** A draft for this entry: from the cache, or written now. Rejects with AbortError when cancelled. */
  suggest(entry: FileEntry, source: SourceId | null, priority: AltPriority): Promise<{ text: string; cached: boolean }>;
  /** Forget the cached draft (Suggest again). */
  forget(entry: FileEntry, source: SourceId | null): Promise<void>;
  cancel(entry: FileEntry, source: SourceId | null): void;
  cancelAll(): void;
  destroy(): void;
}

// ---- the dialog's styles (02 HTML-93) ----------------------------------------------------------------------------
// They ship here, not in eureka.css (10 PERF-26): the dialog only exists once this chunk has run. A constructed sheet in
// the stylesheet's own components layer, so themes and host overrides win as they do for everything else, and CSP's
// style-src does not apply to it.
export const ALT_CSS = `@layer eureka.components{
.eureka__alt-preview{display:grid;place-items:center;background:var(--very-subtle);border-radius:.25rem;padding:.25rem}
.eureka__alt-preview img{max-inline-size:100%;max-block-size:min(14rem,30vh);object-fit:contain}
.eureka__alt-modal textarea{inline-size:100%;box-sizing:border-box;resize:vertical;font:inherit}
.eureka__alt-modal textarea[aria-busy=true]{opacity:.6}
.eureka__alt-modal p{margin:0}
.eureka__alt-hint,.eureka__alt-count{color:var(--subtle);font-size:.875em}
.eureka__alt-count--over,.eureka__alt-error{color:var(--dangerous)}
.eureka__alt-status{min-block-size:1.45em}
.eureka__alt-consent{display:grid;gap:.5rem}
.eureka__alt-consent progress{inline-size:100%}
}`;
const styled = new WeakSet<Document | ShadowRoot>();

/** Add the dialog's styles to the document or shadow root the element lives in, once. */
export function adoptAltStyles(root: Document | ShadowRoot): void {
  if (styled.has(root)) return;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(ALT_CSS);
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    styled.add(root);
  } catch { /* no constructed stylesheets here: the dialog still works, unstyled */ }
}

/**
 * Validate the host's `altSuggestions` (01 CON-12d) and start an engine for it. Validation lives here, not in the element
 * bundle: it only matters once the feature is on. Null when the option turns the feature off.
 */
export async function startAlt(input: unknown, env: { locale: string; root?: Document | ShadowRoot }): Promise<{ engine: AltEngine | null; options: AltSuggestionsOptions | null; warnings: string[] }> {
  const { options, warnings } = normalizeAltSuggestions(input);
  const engine = options ? await createAltEngine(options, env) : null;
  if (engine?.backend && env.root) adoptAltStyles(env.root);
  return { engine, options, warnings };
}

export async function createAltEngine(options: AltSuggestionsOptions, env: { locale: string }): Promise<AltEngine> {
  const language = options.language ?? env.locale;
  const systemPrompt = fillSystemPrompt(options.systemPrompt ?? ALT_SYSTEM_PROMPT, { maxLength: options.maxLength, language });
  const b = options.backend;
  const candidates = typeof b === 'function' ? [customBackend(b)] : typeof b === 'object' ? [b] : [promptApiBackend()]; // 'on-device' and 'prompt-api' are the same until Transformers.js lands (design §12)
  const pick = async () => {
    const chosen = await chooseAltBackend(candidates, { language, systemPrompt });
    backend = chosen?.backend ?? null; availability = chosen?.availability ?? 'unavailable';
    return availability;
  };
  let backend: AltTextBackend | null = null;
  let availability: AltAvailability = 'unavailable';
  await pick();
  const cache: AltTextCache = options.cache ?? createMemoryCache();
  const queue = createAltQueue({ concurrency: options.concurrency });
  const keyFor = (entry: FileEntry, source: SourceId | null) => altCacheKey({ source, path: entry.path, editedOn: entry.editedOn, fileSize: entry.fileSize, backend: backend?.id ?? '', language, prompt: systemPrompt });
  const prepareCtl = new AbortController();

  return {
    get backend() { return backend; },
    get availability() { return availability; },
    refresh: pick,
    async prepare(onProgress) {
      if (!backend) throw new AltError('unsupported', 'No alt text backend is available in this browser.');
      if (backend.prepare) await backend.prepare({ language, systemPrompt, signal: prepareCtl.signal, onProgress });
      availability = asAvailability(await backend.availability({ language, systemPrompt }).catch(() => 'available'));
    },
    async suggest(entry, source, priority) {
      if (!backend || availability === 'unavailable') throw new AltError('unsupported', 'No alt text backend is available in this browser.');
      const key = keyFor(entry, source);
      const hit = await cache.get(key);
      if (hit !== undefined) return { text: hit, cached: true };
      const active = backend;
      const job = queue.add(key, priority, async (signal) => {
        const extra = options.getContext ? await options.getContext(entry) : undefined;
        const image = await prepareImage(entry, options.maxImageSize, signal);
        const ctx: AltTextContext = { entry, source, filename: basename(entry.path), folder: parentPath(entry.path), language, maxLength: options.maxLength, systemPrompt, prompt: altUserPrompt(entry, extra), ...(extra ? { extra } : {}) };
        try {
          const raw = await active.describe(image, ctx, { signal });
          const text = cleanupDraft(raw, options.maxLength);
          if (text === null) throw new AltError('backend', 'The model returned no usable description.');
          return text;
        } finally { image.bitmap.close(); }
      });
      const text = await job.promise;
      await cache.set(key, text);
      return { text, cached: false };
    },
    async forget(entry, source) { await cache.delete?.(keyFor(entry, source)); },
    cancel(entry, source) { queue.cancel(keyFor(entry, source)); },
    cancelAll() { queue.cancelAll(); },
    destroy() { queue.cancelAll(); prepareCtl.abort(); for (const c of candidates) c.destroy?.(); }
  };
}
