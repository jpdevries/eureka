// Core types. Shapes follow spec/schema/*.json; keep them in sync.
import type { HostAction } from './host-actions.js';
import type { AltAcceptDetail, AltErrorDetail, AltRejectDetail, AltStatusDetail, AltSuggestionDetail, AltSuggestionsInput } from './alt/types.js';

export type SourceId = number | string;

/** What a source lets clients change (01 CON-04, 11 MS-09). A field left out means allowed; `readOnly` is every field false. */
export interface MutationCapabilities { upload?: boolean; createDirectory?: boolean; rename?: boolean; delete?: boolean; /** Move and copy within the source (11 MS-06a). */ move?: boolean }
export interface SourceCapabilities extends MutationCapabilities { /** Entries may carry `location` and the location qualifiers are live (01 CON-05). */ location?: boolean }
export type MutationKind = keyof MutationCapabilities;
export const MUTATIONS: readonly MutationKind[] = ['upload', 'createDirectory', 'rename', 'delete', 'move'];
export const READ_ONLY: Readonly<Required<MutationCapabilities>> = Object.freeze({ upload: false, createDirectory: false, rename: false, delete: false, move: false });
export interface Source {
  id: SourceId; name: string; capabilities?: SourceCapabilities;
  /** The file types the source accepts on upload, as an `accept` attribute lists them (`.csv`, `text/csv`, `image/*`); absent, anything. Written to the upload input; the server refuses the rest with 415. */
  accept?: string[];
}
/** Does the source allow this mutation? Absent capabilities allow everything. */
export const sourceAllows = (source: Source | undefined, kind: MutationKind): boolean => source?.capabilities?.[kind] !== false;

export interface TreeNode { name: string; cd: string; children?: TreeNode[]; open?: boolean }

export interface Rendition { url: string; width: number; height?: number; type?: string }
export type TrackKind = 'subtitles' | 'captions' | 'descriptions' | 'chapters' | 'metadata';
/** A text track of a video (02 HTML-66g); the reference drivers fill these from WebVTT sidecars (11 MS-04c). */
export interface Track { src: string; kind?: TrackKind; srclang?: string; label?: string; default?: boolean }

export interface Entry {
  filename?: string;
  foldername?: string;
  directory: string;
  path: string;
  absoluteURL: string;
  absolutePreviewURL?: string;
  editedOn: number | string;
  dimensions?: [number, number];
  /** Pages of a multi-page original (TIFF directories; later PDF pages), shown next to the dimensions; absent or 1 for one picture (11 MS-76). */
  pages?: number;
  fileSize: number;
  /** A text alternative for the entry's picture; the picture carries it and the row's description ends with it (02 HTML-64, 06 A11Y-03). */
  alt?: string;
  /** A display name, shown and spoken in place of the filename or folder name, which stays the identifier (02 HTML-67a). */
  title?: string;
  /** The name of the kind of thing this entry is, which a host maps to an element of its own (11 MS-04f, 01 CON-12b). Data, never markup. */
  card?: string;
  renditions?: Rendition[];
  /** The media moves on its own (SVG SMIL/CSS animation, multi-frame GIF/APNG/WebP); shown still until played (02 HTML-66b). */
  animated?: boolean;
  /** Creation time, same shape as `editedOn`; absent when the backend has none (S3) (01, 11). */
  createdOn?: number | string;
  /** Where the media was captured, decimal degrees; only when the source opted in (`capabilities.location`, 01 CON-05). */
  location?: { lat: number; lng: number; alt?: number };
  /** Text tracks of a video, rendered as `<track>` children (02 HTML-66g). */
  tracks?: Track[];
  /** On a WebVTT sidecar paired with a video in the same directory: the video's filename (11 MS-04c). */
  captionFor?: string;
}
export type FileEntry = Entry & { filename: string };
export type FolderEntry = Entry & { foldername: string };
export const isFile = (e: Entry): e is FileEntry => typeof e.filename === 'string' && e.filename.length > 0;
export const isFolder = (e: Entry): e is FolderEntry => !isFile(e) && typeof e.foldername === 'string';

export type ViewMode = 'table' | 'thumb' | 'grid' | 'list' | 'masonry';
export const VIEW_MODES: readonly ViewMode[] = ['table', 'thumb', 'grid', 'list', 'masonry'];
export type SortBy = 'filename' | 'dimensions' | 'fileSize' | 'editedOn';
export type SortDir = 'ascending' | 'descending';
export interface Sort { by: SortBy; dir: SortDir }
export type ChooseMode = 'single' | 'multiple';
export type Status = 'idle' | 'loading' | 'ready' | 'error';
export type MediaKind = 'image' | 'video' | 'audio' | 'pdf' | 'text' | 'other';

export interface Notification {
  id: string;
  message: string;
  kind: 'info' | 'danger';
  sticky: boolean;
  learnMore?: string;
  createdAt: number;
}

/** Per-entry display strings, computed once per locale (07 STATE-12, 10 PERF-01). */
export interface DisplayRecord {
  path: string;
  kind: MediaKind;
  icon: string;
  sizeText: string;
  dimensionsText: string;
  /** "3 pages" for a multi-page original, else empty (11 MS-76). */
  pagesText: string;
  dateShort: string;
  dateLong: string;
  dateVerbose: string;
  description: string;
  haystack: string;
}

export type DialogKind = 'createDirectory' | 'rename' | 'crop' | 'confirmDelete' | 'shortcuts' | 'move' | 'copy' | 'altText' | 'preview';

export interface Intervals { fetchDirectoryContents: false | number; updateSourceTree: false | number; searchBarPlaceholder: false | number }

export interface CreateFileHandlerResult { href: string; target?: string; onClick?: (sourceId: SourceId, cd: string) => void }

export interface Config {
  basePath: string;
  uid: string;
  storagePrefix: string;
  lang?: string;
  mediaSource?: SourceId;
  currentDirectory: string;
  mode: ViewMode;
  sort: Sort;
  treeHidden: boolean;
  /** Subfolders appear as items at the top of the listing, opening on activation (02 HTML-62). Off: folders live only in the tree. */
  listFolders: boolean;
  /** Leave caption sidecars paired with a video (`captionFor`) out of the listing; they still play as tracks (01 CON-06). */
  hideCaptionFiles: boolean;
  /** Levels of the folder tree requested at once; deeper nodes load when opened (11 MS-43). */
  treeDepth: number;
  useLocalStorage: boolean;
  /** Remember where the visitor left off (07 STATE-30). False: the location is neither read nor written, so the instance always opens at `mediaSource`/`currentDirectory` (01 CON-11a). */
  rememberLocation: boolean;
  /** Keep the location in the page URL: `?source=&path=` and the focused row as the fragment (07 STATE-53). One instance per page. */
  history: boolean;
  /** Above this many items, render only the rows near the viewport (10 PERF-12a); `false` renders every row. */
  windowing: number | false;
  allowChoose: boolean;
  allowChooseMultiple: boolean;
  allowInvertSelection: boolean;
  allowUploads: boolean;
  doDragNDrop: boolean;
  allowRename: boolean;
  allowDelete: boolean;
  /** Move to… and Copy to… (02 HTML-91a), with the source capability `move` (01 CON-04); Level 1+ only. */
  allowMove: boolean;
  confirmBeforeDelete: boolean;
  allowDownload: boolean;
  allowDownloadMultiple: boolean;
  /** Expand opens the Quick Preview, a modal over the listing (02 HTML-97). False: Expand opens the file in the row's tab. Level 1+ only. */
  quickPreview: boolean;
  allowCrop: boolean;
  allowMasonry: boolean;
  /** Text thumbnails (02 HTML-66c): 'server' shows previews the API supplies; 'client' also renders them in the worker for text files without one; 'none' shows icons. */
  thumbnails: 'server' | 'client' | 'none';
  allowFullscreen: boolean;
  enlargeFocusedRows: boolean;
  emphasisFocusedMediaItem: boolean;
  welcome: boolean;
  alwaysWelcome: boolean;
  learnMore: string;
  headers: Record<string, string>;
  endpoints: { i18n?: string } & Record<string, string | undefined>;
  assetsBasePath: string;
  iconSVG: string;
  intervals: Intervals;
  callbacks: {
    choose?: (items: FileEntry | FileEntry[]) => void;
    close?: () => void;
    /** Save accepted alt text (07 STATE-50d). Its promise holds the dialog open; Save is offered only when this is set. */
    altAccept?: (entry: FileEntry, text: string, detail: Omit<AltAcceptDetail, 'waitUntil'>) => void | Promise<unknown>;
    altReject?: (entry: FileEntry, detail: AltRejectDetail) => void;
    altSuggestion?: (entry: FileEntry, text: string, detail: AltSuggestionDetail) => void;
    altError?: (entry: FileEntry | null, detail: AltErrorDetail) => void;
    altStatus?: (detail: AltStatusDetail) => void;
  };
  handlers: { createFile?: (sourceId: SourceId, cd: string) => CreateFileHandlerResult };
  keymap?: Record<string, string[]>;
  /** Host-defined actions on rows and the choose bar (01 CON-12a); Level 1+ only. */
  actions?: HostAction[];
  /** Host-defined cards: an entry's `card` name → the tag of a custom element the host defines (01 CON-12b); Level 1+ only. */
  cards?: Record<string, string>;
  /** Host-defined previews: an entry's `card` name → the tag of the custom element that is the Quick Preview's body (01 CON-12c); Level 1+ only. */
  previews?: Record<string, string>;
  /** Alt text suggestions (01 CON-12d), off by default. `'on-device'`, or an object with a `backend`, turns them on: the value says where pictures are described. Level 1+ only. */
  altSuggestions: AltSuggestionsInput;
}

export type PartialConfig = { [K in keyof Config]?: Config[K] extends object ? Partial<Config[K]> : Config[K] } & Record<string, unknown>;

export const defaultConfig: Config = Object.freeze({
  basePath: '/',
  uid: '0',
  storagePrefix: 'eureka__',
  currentDirectory: '/',
  mode: 'table',
  sort: { by: 'filename', dir: 'ascending' },
  treeHidden: true,
  listFolders: true,
  hideCaptionFiles: false,
  treeDepth: 3,
  useLocalStorage: true,
  rememberLocation: true,
  history: false,
  windowing: 300,
  allowChoose: true,
  allowChooseMultiple: true,
  allowInvertSelection: true,
  allowUploads: true,
  doDragNDrop: true,
  allowRename: true,
  allowDelete: true,
  allowMove: true,
  confirmBeforeDelete: false,
  allowDownload: true,
  allowDownloadMultiple: true,
  quickPreview: true,
  allowCrop: true,
  allowMasonry: true,
  thumbnails: 'server',
  allowFullscreen: true,
  enlargeFocusedRows: false,
  emphasisFocusedMediaItem: true,
  welcome: true,
  alwaysWelcome: false,
  learnMore: 'https://github.com/markuptips/eureka',
  headers: {},
  endpoints: {},
  assetsBasePath: './assets/',
  iconSVG: './img/icons.svg',
  intervals: { fetchDirectoryContents: false, updateSourceTree: false, searchBarPlaceholder: false },
  callbacks: {},
  handlers: {},
  altSuggestions: false
}) as Config;

/** Merge host options over the defaults. Unknown keys are kept (01 CON-10). */
export function resolveConfig(options: PartialConfig = {}): Config {
  const o = options as Partial<Config>;
  return {
    ...defaultConfig,
    ...o,
    sort: { ...defaultConfig.sort, ...(o.sort ?? {}) },
    headers: { ...defaultConfig.headers, ...(o.headers ?? {}) },
    endpoints: { ...defaultConfig.endpoints, ...(o.endpoints ?? {}) },
    intervals: { ...defaultConfig.intervals, ...(o.intervals ?? {}) },
    callbacks: { ...defaultConfig.callbacks, ...(o.callbacks ?? {}) },
    handlers: { ...defaultConfig.handlers, ...(o.handlers ?? {}) }
  };
}
