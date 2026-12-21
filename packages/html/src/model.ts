// What every render function receives, and how to build it on the server.
import { buildDisplayRecord, cssSafe, createTranslator, initialState, reduce, resolveConfig, selectCurrentTree, type AltAvailability, type Config, type Entry, type PartialConfig, type Source, type State, type TreeNode, type Translator, type Keymap, type Catalog, type HostAction } from '@markuptips/eureka-core';

export type Level = 0 | 1;

export interface Ids {
  /** The instance prefix `{p}` (02 HTML-04). */
  p: string;
  id(suffix: string): string;
  item(kind: string, path: string): string;
}
export function createIds(prefix: string): Ids {
  // Row-scoped ids append to the row's own id (02 HTML-64, the useId() rule: derive, never re-create), so one valid id per row
  // names everything inside it: {p}row__{safe}, {p}row__{safe}__media, {p}row__{safe}__expand. Tree items, their groups and their icons keep their own kinds (tree, treegroup, treetoggle, treeleaf).
  return { p: prefix, id: (s) => prefix + s, item: (kind, path) => (kind === 'row' || kind.startsWith('tree') ? `${prefix}${kind}__${cssSafe(path)}` : `${prefix}row__${cssSafe(path)}__${kind}`) };
}

export interface Ctx {
  state: State;
  t: Translator;
  ids: Ids;
  level: Level;
  /** Base URL of the icon sprite, e.g. "./assets/img/icons.svg". */
  iconSprite: string;
  /** Rendered on the server for a notice after a no-JS upload. */
  uploaded?: string[];
  /** True when the page location came from the request (a POST navigate or a query), not the server default (07 STATE-40). */
  locationRequested?: boolean;
  /** Level 0: the Go to folder text that named no folder, for the notice and to refill the field (03 NOJS-32b). */
  gotoNotFound?: string;
  /** Level 0: a refused action's message (03 NOJS-35), rendered as an alert the page focuses. */
  error?: string;
  /** Level 1+: the Go to folder field's text (02 HTML-11a); element-local, never in State. */
  goto?: string;
  /** Level 1+: a Move to… / Copy to… destination that named no folder (02 HTML-91a), for the dialog's label; element-local. */
  moveMissing?: string;
  /** The instance's keymap (with host overrides) for the shortcuts reference (05 KEY-A5); the default keymap when absent. */
  keymap?: Keymap;
  /** Names modifier keys for the platform in the shortcuts reference ("Option" on a Mac). */
  platform?: 'mac' | 'other';
  /** Non-English catalog the page was rendered with, embedded for the element (09 I18N-12). */
  catalog?: Catalog;
  /** Host-defined actions, validated (01 CON-12a); rendered at Level 1+ only. The element passes them; servers do not. */
  actions?: readonly HostAction[];
  /** Host-defined cards, validated (01 CON-12b): card name → custom element tag; rendered at Level 1+ only. The element passes them; servers do not. */
  cards?: Readonly<Record<string, string>>;
  /** Host-defined previews, validated (01 CON-12c): card name → the custom element that is the Quick Preview's body; Level 1+ only. */
  previews?: Readonly<Record<string, string>>;
  /** The directory the keyboard was last on in the tree, for its one tab stop (05 KEY-B13); element-local, never in State. */
  treeFocus?: string;
  /** The row whose context menu is open (02 HTML-71); element-local, never in State. */
  contextMenu?: { path: string };
  /** Animated items the user asked to play (02 HTML-66b); element-local. */
  playing?: ReadonlySet<string>;
  /** Which filter example the placeholder shows (02 HTML-40a); the element advances it on `intervals.searchBarPlaceholder`. */
  placeholderIndex?: number;
  /** Worker-rendered text thumbnails by path (blob URLs), for text files the API gives no preview (02 HTML-66c); element-local. */
  textThumbnails?: ReadonlyMap<string, string>;
  /**
   * Row markup memo for incremental client renders (10 PERF-11): `previous` holds the markup of each row
   * as last rendered, keyed by path; the listing fills `next` and emits a keep-placeholder
   * (`<tr id data-eureka-keep>`) for rows whose markup is unchanged, which the morph leaves untouched.
   */
  rowMemo?: RowMemo;
  /** Level 1+: a windowed listing (10 PERF-12b): only these item ranges are rendered, with spacer rows between them. */
  window?: ListingWindow;
  /** Level 1+: alt text suggestions (01 CON-12d), present only when a backend can be used here; element-local. */
  alt?: AltView;
}

/** A draft for one item (02 HTML-93): being written, ready to review, or failed. */
export type AltDraft = { state: 'writing' } | { state: 'ready'; text: string; cached: boolean } | { state: 'error'; message: string };
/** What the alt text row action and dialog render from (02 HTML-68b, HTML-93). */
export interface AltView {
  availability: AltAvailability;
  /** Model download progress, 0..1, while downloading. */
  progress: number | null;
  /** The backend's name for the consent and remote notes; `locality` 'remote' means the picture leaves the browser. */
  label: string;
  locality: 'device' | 'remote';
  /** Approximate download in bytes, when the backend knows it. */
  size?: number;
  maxLength: number;
  /** The host persists accepted text (`callbacks.altAccept`); without it the dialog offers Copy instead of Save. */
  canSave: boolean;
  drafts: ReadonlyMap<string, AltDraft>;
  saving: boolean;
  /** The last save or download failure, shown in the dialog as an alert. */
  error: string | null;
  /** One-off feedback for the dialog's status line ("Copied the alt text"). */
  notice?: string | null;
}
/**
 * The rows of a windowed listing (02 HTML-60b). `ranges` are [start, end) indexes into the visible items, in order;
 * `spacers[k]` is the block size in px of the spacer before `ranges[k]`, and the last entry the one after the last range,
 * so there is always one more spacer than ranges. A spacer of 0 is left out.
 */
export interface ListingWindow { ranges: ReadonlyArray<readonly [number, number]>; spacers: readonly number[] }
export interface RowMemo { previous: ReadonlyMap<string, string>; next: Map<string, string> }

export interface PageInput {
  sources: Source[];
  source: Source;
  path: string;
  entries: Entry[];
  tree: TreeNode[];
  lang: string;
  basePath: string;
  uploaded?: string[];
  locationRequested?: boolean;
  /** A no-JS Go to folder named no folder (03 NOJS-32b): the typed text, shown in a notice and kept in the field. */
  gotoNotFound?: string;
  /** A no-JS action the server refused (03 NOJS-35): the message, shown in an alert the page focuses. */
  error?: string;
  config?: PartialConfig;
  timeZone?: string;
  /** Catalog of the request locale (09 I18N-12); omitted for English, which is compiled in. Embedded in the page for hydration. */
  catalog?: Catalog;
}

/** Build a render context from server-side inputs (what @markuptips/eureka-server's renderPage receives). */
export function contextFromPage(input: PageInput, level: Level = 0): Ctx {
  const config: Config = resolveConfig({ basePath: input.basePath, currentDirectory: input.path, mediaSource: input.source.id, lang: input.lang, ...(input.config ?? {}) });
  const t = createTranslator(input.lang, input.catalog ?? {}, input.timeZone ? { timeZone: input.timeZone } : {});
  let state = initialState({ config, locale: input.lang });
  if (!input.lang.toLowerCase().startsWith('en') && !(input.catalog && Object.keys(input.catalog).length)) state = reduce(state, { type: 'locale/catalogMissing' }); // rendered in English (09 I18N-03)
  state = reduce(state, { type: 'sources/loaded', sources: input.sources });
  state = reduce(state, { type: 'source/select', id: input.source.id });
  state = reduce(state, { type: 'directory/navigate', source: input.source.id, path: input.path });
  state = reduce(state, { type: 'tree/loaded', source: input.source.id, nodes: input.tree });
  const records = Object.fromEntries(input.entries.map((e) => [e.path, buildDisplayRecord(e, { locale: input.lang, timeZone: input.timeZone, t })]));
  state = reduce(state, { type: 'listing/loaded', source: input.source.id, path: input.path, entries: input.entries, records });
  return { state, t, ids: createIds(config.storagePrefix), level, iconSprite: `${config.assetsBasePath.replace(/\/+$/, '')}/img/icons.svg`, ...(input.uploaded ? { uploaded: input.uploaded } : {}), ...(input.locationRequested ? { locationRequested: true } : {}), ...(input.gotoNotFound !== undefined ? { gotoNotFound: input.gotoNotFound } : {}), ...(input.error ? { error: input.error } : {}), ...(input.catalog && Object.keys(input.catalog).length ? { catalog: input.catalog } : {}) };
}

/** The part of state a server embeds for hydration (03 NOJS-41, 07 STATE-40). */
export function hydrationState(state: State, { requested = false }: { requested?: boolean } = {}): Record<string, unknown> {
  return {
    location: requested ? 'requested' : 'default',
    sources: { all: state.sources.all, current: state.sources.current, status: 'ready' },
    tree: { bySource: { [String(state.listing.source)]: selectCurrentTree(state) }, open: state.tree.open, status: 'ready' },
    listing: { source: state.listing.source, path: state.listing.path, entries: state.listing.entries, status: 'ready' },
    view: { mode: state.view.mode, sort: state.view.sort, panelOpen: state.view.panelOpen, chooseMode: state.view.chooseMode }
  };
}
