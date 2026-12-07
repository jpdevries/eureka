// Alt text suggestions (01 CON-12b): the shapes a host configures and a backend implements. Pure types.
import type { FileEntry, SourceId } from '../types.js';

/** A backend's readiness, as Chrome's Prompt API reports it; anything else is treated as 'unavailable'. */
export type AltAvailability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
export const ALT_AVAILABILITIES: readonly AltAvailability[] = ['unavailable', 'downloadable', 'downloading', 'available'];

/** The prepared picture: scaled to `maxImageSize` on its long edge (design §4.6). `blob()` encodes it once, on demand. */
export interface AltTextImage {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  /** The URL the picture was read from (a rendition, the preview or the original). */
  url: string;
  blob(): Promise<Blob>;
}

/** What a backend gets with each picture. `prompt` is the filled per-image prompt; `systemPrompt` the instructions. */
export interface AltTextContext {
  entry: FileEntry;
  source: SourceId | null;
  filename: string;
  folder: string;
  language: string;
  maxLength: number;
  systemPrompt: string;
  prompt: string;
  /** What `getContext(entry)` returned, if anything. */
  extra?: string;
}

export interface AltTextBackend {
  /** 'prompt-api', 'transformers', or the host's own name. */
  readonly id: string;
  /** Shown in the consent and status text ("Chrome's built-in model"). */
  readonly label: string;
  /** 'device' keeps the picture in the browser; 'remote' sends it elsewhere, which the consent text says (design §9). */
  readonly locality: 'device' | 'remote';
  /** Approximate download in bytes, for the consent text; unknown when absent. */
  readonly size?: number;
  availability(o: { language: string; systemPrompt: string }): Promise<AltAvailability>;
  /** Download and start the model. Called from a user gesture when availability was 'downloadable' (Prompt API rule). */
  prepare?(o: { language: string; systemPrompt: string; signal: AbortSignal; onProgress(fraction: number): void }): Promise<void>;
  describe(image: AltTextImage, ctx: AltTextContext, o: { signal: AbortSignal }): Promise<string>;
  destroy?(): void;
}

/** The short form of a custom backend (design §6): the scaled picture as a Blob, the context, and the abort signal. */
export type AltTextDescribe = (image: Blob, ctx: AltTextContext, o: { signal: AbortSignal }) => Promise<string>;

/** A store for drafts, keyed by `altCacheKey`. Sync or async; the default lives in memory for the page's lifetime. */
export interface AltTextCache {
  get(key: string): string | undefined | Promise<string | undefined>;
  set(key: string, text: string): void | Promise<void>;
  delete?(key: string): void | Promise<void>;
}

/** The `altText` option (01 CON-12b). Everything but the functions can come from JSON. */
export interface AltTextOptions {
  /** 'auto' (default) tries the built-in backends; a function or an object is the host's own backend. */
  backend: 'auto' | 'prompt-api' | AltTextBackend | AltTextDescribe;
  /** Jobs at once. Default 1. */
  concurrency: number;
  /** Target length in characters, for the prompt and the dialog's counter. Default 125. */
  maxLength: number;
  /** BCP 47 language of the drafts; the instance locale when absent. */
  language?: string;
  /** Replaces the built-in instructions (09: `alt.systemPrompt`). {maxLength} and {language} are filled in. */
  systemPrompt?: string;
  /** Long edge in px a picture is scaled to before inference. Default 768. */
  maxImageSize: number;
  /** Pictures whose long edge is smaller than this get no automatic draft. Default 48. */
  minImageSize: number;
  cache?: AltTextCache;
  /** Which items get a draft automatically. Default: images with no `alt` (an empty `alt` is a person's "decorative"). */
  shouldGenerate?: (entry: FileEntry) => boolean;
  /** Extra context for the prompt: a caption, the article the picture is for. Treated as possibly wrong. */
  getContext?: (entry: FileEntry) => string | undefined | Promise<string | undefined>;
}

/** What the element reports through `altStatus` / `eureka-alt-status` (07 STATE-50b). */
export interface AltStatusDetail { backend: string | null; label: string | null; locality: 'device' | 'remote' | null; availability: AltAvailability; progress?: number }

/** `eureka-alt-accept` (07 STATE-50b): cancelable; `waitUntil` lets a listener hold the dialog open until it has saved. */
export interface AltAcceptDetail { source: SourceId | null; entry: FileEntry; text: string; decorative: boolean; edited: boolean; waitUntil(p: Promise<unknown>): void }
export interface AltSuggestionDetail { source: SourceId | null; entry: FileEntry; text: string; backend: string; cached: boolean }
export interface AltRejectDetail { source: SourceId | null; entry: FileEntry; text: string }
export type AltErrorKind = 'cors' | 'decode' | 'unsupported' | 'quota' | 'backend';
export interface AltErrorDetail { source: SourceId | null; entry: FileEntry | null; kind: AltErrorKind; message: string; cause?: unknown }
