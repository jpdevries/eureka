// Alt text suggestions in the element (01 CON-12d, 02 HTML-68b/HTML-93, 07 STATE-50d). This part ships in the element
// bundle and stays small: it loads eureka-alt.js (10 PERF-29) when the browser is idle, keeps the view the renderer
// reads, and reports to the host. Drafts are only ever suggestions: nothing is saved until a person presses Save.
import type { AltAvailability, AltErrorDetail, AltErrorKind, AltStatusDetail, AltSuggestionDetail, AltSuggestionsOptions, Config, FileEntry, SourceId } from '@markuptips/eureka-core';
import type { AltDraft, AltView } from '@markuptips/eureka-html';
import type { AltEngine, startAlt } from './alt-entry.js';

export interface AltHost {
  config: Config;
  locale: string;
  source(): SourceId | null;
  render(): void;
  /** Dispatch a bubbling `eureka-alt-*` event and call the matching callback. */
  emit(name: 'status' | 'suggestion' | 'error', detail: AltStatusDetail | AltSuggestionDetail | AltErrorDetail): void;
  /** A draft finished for this path (the element fills the dialog's field unless the person has typed). */
  drafted(path: string, text: string): void;
  chunkUrl(): string;
  warn(message: string): void;
  /** Where the dialog's styles go: the element's document or shadow root. */
  root(): Document | ShadowRoot;
}

type ChunkModule = { startAlt: typeof startAlt };
const idle = (fn: () => void): void => { if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: 3000 }); else setTimeout(fn, 200); };
const errorKind = (err: unknown): AltErrorKind => ((err as { kind?: AltErrorKind })?.kind ?? 'backend');
const isAbort = (err: unknown): boolean => (err as Error)?.name === 'AbortError';

export class AltSuggestions {
  #input: unknown; // the host's `altSuggestions`, validated by the chunk
  #options: AltSuggestionsOptions | null = null;
  #host: AltHost;
  #engine: AltEngine | null = null;
  #loading: Promise<void> | null = null;
  #destroyed = false;
  #availability: AltAvailability = 'unavailable';
  #progress: number | null = null;
  #drafts = new Map<string, AltDraft>();
  #saving = false;
  #error: string | null = null;
  #notice: string | null = null; // one-off feedback in the dialog's status line (Copied)
  #lastStatus = 0;
  #target: string | null = null; // the path the open dialog is about

  constructor(input: unknown, host: AltHost) { this.#input = input; this.#host = host; }

  /** Load the chunk when the browser is idle and ask the backend whether it can run here. Downloads no model. */
  start(): void { idle(() => void this.#load()); }

  #load(): Promise<void> {
    this.#loading ??= (async () => {
      try {
        const mod = (await import(/* @vite-ignore */ this.#host.chunkUrl())) as ChunkModule;
        if (this.#destroyed) return;
        const { engine, options, warnings } = await mod.startAlt(this.#input, { locale: this.#host.locale, root: this.#host.root() });
        for (const w of warnings) this.#host.warn(w);
        if (this.#destroyed || !engine || !options) { engine?.destroy(); return; }
        this.#engine = engine; this.#options = options;
        this.#availability = engine.availability;
      } catch (err) {
        this.#availability = 'unavailable';
        this.#emitError(null, 'unsupported', `Alt text suggestions could not start: ${(err as Error)?.message ?? err}`, err);
      }
      this.#status(true);
      this.#host.render();
    })();
    return this.#loading;
  }

  /** What the renderer reads; absent while loading or when no backend can run here, which hides the feature (design §4.2). */
  get view(): AltView | undefined {
    if (!this.#engine?.backend || !this.#options || this.#availability === 'unavailable') return undefined;
    const b = this.#engine.backend;
    return {
      availability: this.#availability, progress: this.#progress, label: b.label, locality: b.locality, ...(b.size ? { size: b.size } : {}),
      maxLength: this.#options.maxLength, canSave: typeof this.#host.config.callbacks.altAccept === 'function',
      drafts: this.#drafts, saving: this.#saving, error: this.#error, notice: this.#notice
    };
  }

  get saving(): boolean { return this.#saving; }
  draft(path: string): AltDraft | undefined { return this.#drafts.get(path); }

  /** The dialog opened for an item: write a draft at once when the item has no alt and the model is ready. */
  opened(entry: FileEntry): void {
    this.#target = entry.path; this.#error = null; this.#notice = null;
    if (this.#availability === 'available' && entry.alt === undefined && !this.#drafts.has(entry.path)) this.suggest(entry);
  }

  /** The dialog closed or moved to another item: stop its job; a ready draft stays cached for next time. */
  closed(): void {
    const path = this.#target;
    this.#target = null; this.#error = null; this.#notice = null;
    if (path === null) return;
    const d = this.#drafts.get(path);
    if (d?.state === 'writing') { this.#drafts.delete(path); this.#engine?.cancelAll(); } // manual jobs only (phase 1): the one running is this one
    else if (d?.state === 'error') this.#drafts.delete(path);
  }
  get target(): string | null { return this.#target; }

  /** Write a draft for this entry (the dialog's Suggest, or opening it). `again` forgets the cached one first. */
  suggest(entry: FileEntry, again = false): void {
    const engine = this.#engine;
    if (!engine || this.#availability !== 'available') return;
    const source = this.#host.source();
    this.#drafts.set(entry.path, { state: 'writing' });
    this.#error = null; this.#notice = null;
    this.#host.render();
    void (async () => {
      if (again) await engine.forget(entry, source);
      try {
        const { text, cached } = await engine.suggest(entry, source, 'manual');
        if (this.#drafts.get(entry.path)?.state !== 'writing') return; // closed meanwhile
        this.#drafts.set(entry.path, { state: 'ready', text, cached });
        this.#host.emit('suggestion', { source, entry, text, backend: engine.backend?.id ?? '', cached });
        this.#host.drafted(entry.path, text);
      } catch (err) {
        if (isAbort(err)) return;
        const message = (err as Error)?.message ?? String(err);
        if (this.#drafts.has(entry.path)) this.#drafts.set(entry.path, { state: 'error', message });
        this.#emitError(entry, errorKind(err), message, err);
      }
      this.#host.render();
    })();
  }

  /** The consent click (design §4.2): download and start the model. Must run inside the click: Chrome needs the gesture. */
  download(then?: () => void): void {
    const engine = this.#engine;
    if (!engine || (this.#availability !== 'downloadable' && this.#availability !== 'downloading')) return;
    this.#availability = 'downloading'; this.#progress = 0; this.#error = null;
    const p = engine.prepare((f) => { this.#progress = f; this.#status(); this.#host.render(); });
    this.#status(true); this.#host.render();
    void p.then(() => {
      this.#availability = engine.availability === 'unavailable' ? 'unavailable' : 'available';
      this.#progress = null;
      this.#status(true); this.#host.render();
      then?.();
    }, (err) => {
      this.#progress = null;
      void engine.refresh().then((a) => { this.#availability = a; this.#status(true); this.#host.render(); });
      this.#error = (err as Error)?.message ?? String(err);
      this.#emitError(null, errorKind(err), this.#error, err);
      this.#host.render();
    });
  }

  /** Feedback for the dialog's status line; cleared by the next draft or when the dialog closes. */
  notify(text: string): void { this.#notice = text; this.#host.render(); }

  /** Save is in flight (07 STATE-50d): the dialog's buttons wait; a failure shows as an alert and keeps the text. */
  setSaving(on: boolean, error: string | null = null): void { this.#saving = on; this.#error = error; this.#host.render(); }
  /** The draft became the item's alt text; it is not a suggestion any more. */
  accepted(path: string): void { this.#drafts.delete(path); }

  /** Navigation or a new listing: nothing written for the old folder is wanted. */
  cancelAll(): void {
    for (const [p, d] of this.#drafts) if (d.state !== 'ready') this.#drafts.delete(p);
    this.#engine?.cancelAll();
  }

  destroy(): void { this.#destroyed = true; this.#engine?.destroy(); this.#engine = null; this.#drafts.clear(); }

  #status(force = false): void {
    const now = Date.now();
    if (!force && now - this.#lastStatus < 250) return; // progress at most four times a second (design §3)
    this.#lastStatus = now;
    const b = this.#engine?.backend ?? null;
    this.#host.emit('status', { backend: b?.id ?? null, label: b?.label ?? null, locality: b?.locality ?? null, availability: this.#availability, ...(this.#progress !== null ? { progress: this.#progress } : {}) });
  }

  #emitError(entry: FileEntry | null, kind: AltErrorKind, message: string, cause: unknown): void {
    this.#host.emit('error', { source: this.#host.source(), entry, kind, message, cause });
  }
}
