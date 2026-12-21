// <eureka-browser>: light-DOM custom element over @markuptips/eureka-core and @markuptips/eureka-html.
// It enhances the server-rendered Level 0 form (hydrating from the embedded
// state) or renders itself from the API when there is none, and from then on
// re-renders the instance markup from state through a keyed morph, so focus,
// scroll position and media playback survive updates.
import {
  ancestors, basename, buildDisplayRecord, displayName, sidecarsOf, transferProblem, selectIsChecked, bulkHostActions, hostActionApplies, hostActionBindings, hostIdOf, normalizeCards, normalizeHostActions, catalogCandidates, createEngineClient, createKeymap, createStore, createTranslator, findTreeNode, getFilterCompiler, gotoParent, normalizeGotoPath, resolveGotoPath, initialState, looksStructured, selectCan, setFilterCompiler, joinPath, loadPersisted, markWelcomed, normalizePath, persist, resolveLocale, selectChosen, selectFocused, selectVisibleFiles, selectVisibleItems, splitSourcePath, VIEW_MODES,
  type AltAcceptDetail, type AltErrorDetail, type AltStatusDetail, type AltSuggestionDetail, type Catalog, type Config, type DialogKind, type DisplayRecord, type EngineClient, type Entry, type EurekaApi, type Event as EurekaEvent, type FileEntry, type FilterCompiler, type ExpandDetail, type HostAction, type HostActionDetail, type Keymap, type MutationKind, type PartialConfig, type SortBy, type SortDir, type SourceId, type State, type Store, type Translator, type ViewMode
} from '@markuptips/eureka-core';
import { createIds, instance, type Ctx, type Ids, type ListingWindow } from '@markuptips/eureka-html';
import { AltSuggestions } from './alt.js';
import { ATTRIBUTES, buildConfig } from './config.js';
import { applyDataStyles, fragmentFrom, morphChildren } from './morph.js';
import { ListingWindower, scrollerOf, type Anchor } from './window.js';

interface Hydrated {
  location?: 'requested' | 'default';
  sources?: State['sources'];
  tree?: State['tree'];
  listing?: { source: SourceId; path: string; entries: Entry[]; status?: string };
}

const AUTO_DISMISS_MS = 8000;
/** View modes without the inline row toolbar (HTML-68): the popover menu stands in for it there (HTML-71). */
const MENU_MODES = new Set<ViewMode>(['thumb', 'grid', 'masonry']);
/** The one data type a row drag carries (02 HTML-91b): never `Files`, so the upload drop area ignores it. */
const MOVE_TYPE = 'application/x-eureka-paths';
const NAVIGATION_KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter', ' ', 'Escape', '?']);
const TREE_ITEM = '.eureka__tree-link'; // a directory in the source panel's tree (02 HTML-32)
const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]):not([type=reset]), textarea, select, [contenteditable=""], [contenteditable="true"]';

function safeStorage(): Storage | null { try { return globalThis.localStorage ?? null; } catch { return null; } }
function errorMessage(err: unknown): string { return err instanceof Error ? err.message : String(err); }

/** The one instance on the page that keeps its location in the URL (07 STATE-53). */
let historyOwner: object | null = null;

export class EurekaBrowser extends HTMLElement {
  static get observedAttributes(): string[] { return [...ATTRIBUTES]; }

  #userConfig: PartialConfig | undefined;
  #actionsProperty: HostAction[] | undefined; // the `actions` property, which wins over config.actions (01 CON-12a)
  #hostActions: HostAction[] = []; // validated host actions the instance renders and binds
  #cardsProperty: Record<string, string> | undefined; // the `cards` property, which wins over config.cards (01 CON-12b)
  #cards: Record<string, string> = {}; // validated: card name → custom element tag
  #cardEntries = new WeakMap<Element, Entry>(); // the entry each card element was last handed (07 STATE-50b)
  #previewsProperty: Record<string, string> | undefined; // the `previews` property, which wins over config.previews (01 CON-12c)
  #apiObject: EurekaApi | undefined; // the `api` property as an object (07 STATE-51a): the host's own client, which wins over `endpoints.api`
  #apiLifted: string | undefined; // a string `api` property set before the upgrade, written as the attribute on connect
  #previews: Record<string, string> = {}; // validated: card name → the custom element that is the Quick Preview's body
  #keyOpenedPreview = false; // the preview was opened by a key that may still be down (05 KEY-B12)
  #pressedBackdrop = false; // the pointer went down on the preview's backdrop, not inside the dialog
  #warned = new Set<string>();
  #config!: Config;
  #store!: Store;
  #engine!: EngineClient;
  #t!: Translator;
  #ids!: Ids;
  #keymap!: Keymap;
  #iconSprite = '';
  #started = false;
  #starting = false;
  #queued = false;
  #abort: AbortController | null = null;
  #timers = new Set<ReturnType<typeof setTimeout>>();
  #dialogOpener: Element | null = null;
  #focusNext: (() => Element | null | undefined) | null = null;
  #announcement = '';
  #dragging = false;
  #keyboard = false; // keyboard navigation seen since the last pointer use (06 A11Y-55)
  #contextTarget: string | null = null; // row path whose popover menu is open (02 HTML-71)
  #playing = new Set<string>(); // animated items the user asked to play (02 HTML-66b)
  #textThumbs = new Map<string, string>(); // worker-rendered text thumbnails, path → blob URL (02 HTML-66c, thumbnails: 'client')
  #thumbPending = new Set<string>();
  #treeFocus: { cd: string; at: string } | null = null; // the tree item the keyboard was last on, and the location it was at then (05 KEY-B13)
  #treeTyped = { text: '', at: 0 }; // type-ahead in the tree (05 KEY-B13)
  #branchesLoading = new Map<string, Promise<void>>(); // tree branches being fetched (11 MS-43), shared so a second caller can wait
  #placeholderIndex = 0; // which filter example the placeholder shows (02 HTML-40a)
  #gotoText = ''; // the Go to folder field's text (02 HTML-11a)
  #goingTo = false; // a navigation the Go to folder field started keeps its text
  #historyOn = false; // 07 STATE-53: this instance keeps its location in the page URL
  #urlWhere: string | null = null; // the `source||path` the URL holds; a different one pushes
  #urlItem: string | null = null; // a row id from the URL fragment, applied once its listing arrives
  #urlTimer: ReturnType<typeof setTimeout> | null = null; // debounced replaceState for focus moves
  #gotoNotice: string | null = null; // the last unknown-path notification, replaced by the next
  #moveMissing: string | undefined; // a Move to… destination that named no folder (02 HTML-91a)
  #dragPaths: string[] | null = null; // rows being dragged onto a folder (02 HTML-91b)
  #dropTarget: HTMLElement | null = null;
  #filterChunk: Promise<void> | null = null; // the side-loaded query parser (10 PERF-29)
  #thumbObserver: IntersectionObserver | null = null;
  #chooseBar: HTMLElement | null = null; // 04 LAY-15a: measured into --eureka-choose-bar-block-size
  #chooseBarObserver: ResizeObserver | null = null;
  #revealFocused = false; // a keyboard move to reveal again once the render that follows it has laid out
  #mediaBound = new WeakSet<Element>();
  #contextOrigin: { x: number; y: number } | null = null; // pointer position for engines without anchor positioning
  #contextDismiss: AbortController | null = null;
  #storage: Storage | null = null;
  #restartQueued = false;
  #rowMarkup = new Map<string, string>(); // last rendered row markup by path (PERF-11)
  #windower = new ListingWindower(this, (relaid) => { if (relaid || this.#windower.stale()) this.#queueWindow(relaid); }); // 10 PERF-12a..e
  #winAnchor: Anchor | null = null; // the first row in view before a window move, put back after (PERF-12d)
  #winReveal: string | null = null; // a row about to be focused or shown that the window must render (PERF-12c)
  #winFrame = 0;
  #winReplans = 0; // re-plans since the last scroll, so measuring can never loop
  #winWidth = 0;
  #sizeObserver: ResizeObserver | null = null;
  #alt: AltSuggestions | null = null; // alt text suggestions (01 CON-12d), when the host turned them on
  #altEdited = false; // the person typed in the alt text field since the last draft, which a new draft must not overwrite
  #altWhere = ''; // source||path the alt jobs belong to; moving elsewhere cancels them

  constructor() {
    super();
    // a `config` set before the element was upgraded shadows the accessor; lift it
    if (Object.prototype.hasOwnProperty.call(this, 'config')) {
      const v = (this as unknown as { config: PartialConfig }).config;
      delete (this as unknown as { config?: PartialConfig }).config;
      this.#userConfig = v;
    }
    if (Object.prototype.hasOwnProperty.call(this, 'actions')) {
      const v = (this as unknown as { actions: HostAction[] }).actions;
      delete (this as unknown as { actions?: HostAction[] }).actions;
      this.#actionsProperty = v;
    }
    if (Object.prototype.hasOwnProperty.call(this, 'cards')) {
      const v = (this as unknown as { cards: Record<string, string> }).cards;
      delete (this as unknown as { cards?: Record<string, string> }).cards;
      this.#cardsProperty = v;
    }
    if (Object.prototype.hasOwnProperty.call(this, 'previews')) {
      const v = (this as unknown as { previews: Record<string, string> }).previews;
      delete (this as unknown as { previews?: Record<string, string> }).previews;
      this.#previewsProperty = v;
    }
    if (Object.prototype.hasOwnProperty.call(this, 'api')) { // 07 STATE-51a: an object set before the upgrade
      const v = (this as unknown as { api: EurekaApi | string | null | undefined }).api;
      delete (this as unknown as { api?: unknown }).api;
      if (v !== null && typeof v === 'object') this.#apiObject = v;
      else if (typeof v === 'string') this.#apiLifted = v; // a framework wrote the base URL as a property: it becomes the attribute once connected
    }
  }

  // ---- host API (07 STATE-52) ------------------------------------------------------
  get config(): PartialConfig | undefined { return this.#userConfig; }
  set config(v: PartialConfig | undefined) { this.#userConfig = v; if (this.#started) this.#queueRestart(); }
  /**
   * The host's own API client (07 STATE-51a): an object with the methods of `EurekaApi`, for a backend that is not the
   * REST API (a static site reading another service from the browser). Set, it wins over the `api` attribute, the
   * engine runs on the main thread (an object cannot cross into a Worker), and the instance restarts. A string is the
   * `api` attribute by another road, for frameworks that write a property whenever the element has one of that name;
   * `null` or `undefined` clears the object when one is set and the attribute otherwise.
   */
  get api(): EurekaApi | string | undefined { return this.#apiObject ?? this.getAttribute('api') ?? undefined; }
  set api(v: EurekaApi | string | null | undefined) {
    const had = this.#apiObject;
    if (typeof v === 'string') {
      this.#apiObject = undefined;
      if (this.getAttribute('api') !== v) this.setAttribute('api', v); // restarts through attributeChangedCallback
      else if (had && this.#started) this.#queueRestart();
      return;
    }
    const next = v !== null && typeof v === 'object' ? v : undefined;
    if (next === had) { if (!next && this.hasAttribute('api')) this.removeAttribute('api'); return; }
    this.#apiObject = next;
    if (this.#started) this.#queueRestart();
  }
  /** Host-defined actions (01 CON-12a). Setting them re-renders and re-binds their shortcuts without restarting the instance. */
  get actions(): HostAction[] | undefined { return this.#actionsProperty; }
  set actions(v: HostAction[] | undefined) { this.#actionsProperty = v; if (this.#started) { this.#applyActions(); this.#render(); } }
  /** Host-defined cards (01 CON-12b): an entry's `card` name → the tag of a custom element the host defines. Setting them re-renders without restarting the instance. */
  get cards(): Record<string, string> | undefined { return this.#cardsProperty; }
  set cards(v: Record<string, string> | undefined) { this.#cardsProperty = v; if (this.#started) { this.#applyCards(); this.#render(); } }
  /** Host-defined previews (01 CON-12c): an entry's `card` name → the tag of the custom element that is the Quick Preview's body. Applied the next time a preview opens or redraws. */
  get previews(): Record<string, string> | undefined { return this.#previewsProperty; }
  set previews(v: Record<string, string> | undefined) { this.#previewsProperty = v; if (this.#started) { this.#applyPreviews(); this.#render(); } }
  /**
   * Move focus to the row of the entry at `path` in the current listing, rendering it first in a windowed listing, and
   * say whether it did (07 STATE-52c). For a host that showed something of its own for an item (`eureka-expand`
   * cancelled) and is handing focus back: the row it started from may have been redrawn since.
   */
  focusItem(path: string): boolean {
    if (!this.#started) return false;
    const row = this.#rowFor(path);
    if (row) return this.#focusRow(row);
    if (!this.#windower.active || !selectVisibleItems(this.#store.getState()).some((i) => i.path === path)) return false;
    this.#revealRow(path, true);
    return true;
  }
  /** The card element of the entry at `path` in the current listing, or null: no card, a mode that shows none, or a row a windowed listing has not rendered (07 STATE-52a). */
  cardFor(path: string): HTMLElement | null {
    for (const el of this.querySelectorAll<HTMLElement>('.eureka__td-media > .eureka__card')) if (el.dataset.path === path) return el;
    return null;
  }
  /** Read-only snapshot of the store. */
  get state(): State | undefined { return this.#store?.getState(); }
  get store(): Store | undefined { return this.#store; }
  get engineMode(): 'worker' | 'inline' | undefined { return this.#engine?.mode; }

  async navigate(source: SourceId | string, path: string): Promise<void> {
    if (!this.#started) return;
    if (!this.#goingTo) this.#gotoText = ''; // a stale path would read as the current one (02 HTML-11a)
    const sid = this.#sourceId(source);
    const state = this.#store.getState();
    if (String(sid) !== String(state.listing.source)) { this.#store.dispatch({ type: 'source/select', id: sid }); void this.#loadTree(sid); }
    await this.#loadDirectory(sid, path);
  }
  setView(mode: ViewMode): void { if (this.#started && VIEW_MODES.includes(mode)) this.#store.dispatch({ type: 'view/setMode', mode }); }
  /** Re-fetches the current folder in place: rows, filter, focus and selection stay (07 STATE-22). */
  async refresh(): Promise<void> { await this.#refresh(false); }
  /**
   * Does what Escape would do at this moment and says whether anything was dismissed (05 KEY-B5a): the topmost dialog,
   * else the row menu, else the filter's text while the filter has focus, else the checked items. For a host whose own
   * dialog hears Escape before this element can (a listener in the capture phase on the document): call it there and
   * keep the host dialog open when it returns true.
   */
  dismiss(): boolean {
    if (!this.#started) return false;
    const dialog = Array.from(this.querySelectorAll<HTMLDialogElement>('dialog.eureka__modal[open]')).pop();
    if (dialog) { dialog.close(); return true; }
    if (this.#contextTarget !== null) { this.#closeContextMenu(true); return true; }
    const active = this.ownerDocument.activeElement;
    if (this.#clearFocusedFilter(active)) return true;
    const state = this.#store.getState();
    if (state.view.filter || (active instanceof Element && this.contains(active) && active.matches(TEXT_FIELD)) || !(state.selection.checked.length || state.selection.inverted)) return false;
    this.#store.dispatch({ type: 'selection/clear' });
    return true;
  }
  /** Choose the effective selection (single: focused item; multiple: checked items). */
  choose(): void { this.#choose(); }

  // ---- lifecycle ----------------------------------------------------------------------
  connectedCallback(): void {
    if (this.#apiLifted !== undefined) { const v = this.#apiLifted; this.#apiLifted = undefined; if (this.getAttribute('api') !== v) this.setAttribute('api', v); }
    if (this.#started || this.#starting) return;
    if (document.readyState === 'loading' && !this.firstElementChild) { document.addEventListener('DOMContentLoaded', () => { if (this.isConnected) void this.#start(); }, { once: true }); return; }
    void this.#start();
  }
  disconnectedCallback(): void { this.#teardown(); }
  attributeChangedCallback(): void { if (this.#started) this.#queueRestart(); }

  #queueRestart(): void {
    if (this.#restartQueued) return;
    this.#restartQueued = true;
    queueMicrotask(() => { this.#restartQueued = false; if (this.isConnected) { this.#teardown(); void this.#start(); } });
  }

  #teardown(): void {
    this.#thumbObserver?.disconnect(); this.#thumbObserver = null;
    this.#chooseBarObserver?.disconnect(); this.#chooseBarObserver = null; this.#chooseBar = null;
    this.#sizeObserver?.disconnect(); this.#sizeObserver = null;
    if (this.#winFrame) { cancelAnimationFrame(this.#winFrame); this.#winFrame = 0; }
    this.#windower.off();
    for (const url of this.#textThumbs.values()) URL.revokeObjectURL(url);
    this.#textThumbs.clear(); this.#thumbPending.clear();
    this.#contextDismiss?.abort(); this.#contextDismiss = null; this.#contextTarget = null;
    this.#abort?.abort(); this.#abort = null;
    for (const t of this.#timers) clearTimeout(t); this.#timers.clear();
    if (this.#urlTimer) { clearTimeout(this.#urlTimer); this.#urlTimer = null; }
    if (historyOwner === this) historyOwner = null;
    this.#engine?.terminate();
    this.#alt?.destroy(); this.#alt = null;
    this.#started = false;
  }

  async #start(): Promise<void> {
    this.#starting = true;
    const config = buildConfig(this, this.#userConfig);
    this.#config = config;
    const prefix = config.storagePrefix;
    this.#ids = createIds(prefix);
    this.#iconSprite = `${config.assetsBasePath.replace(/\/+$/, '')}/img/icons.svg`;
    this.#storage = config.useLocalStorage ? safeStorage() : null;
    this.#historyOn = config.history && (historyOwner === null || historyOwner === this);
    if (config.history && !this.#historyOn) console.warn('[eureka] another <eureka-browser> on this page already keeps its location in the URL; this one does not (07 STATE-53).');
    if (this.#historyOn) historyOwner = this;
    this.#urlWhere = null;
    const stored = loadPersisted(this.#storage, prefix, { location: config.rememberLocation }); // 01 CON-11a
    const linked = this.#historyOn ? this.#locationFromUrl(stored.location?.source ?? config.mediaSource) : null;
    const persisted = linked ? { ...stored, location: linked } : stored; // a linked location wins over the persisted one (STATE-53, as STATE-40)
    const hydrated = this.#readHydration(prefix);
    const locale = resolveLocale(config.lang, document.documentElement.lang, navigator.languages);
    const embedded = this.#readEmbeddedCatalog(prefix, locale); // the server's catalog for its locale (09 I18N-12)
    this.#t = createTranslator(locale, embedded ?? {});
    this.#applyActions();
    this.#applyCards();
    this.#applyPreviews();
    this.#setupAlt(locale);

    // A default server location yields to the visitor's persisted one; a requested location (POST navigate, ?path=) wins (07 STATE-40).
    let init: NonNullable<Parameters<typeof initialState>[0]['hydrated']> | undefined;
    if (hydrated) {
      const h = hydrated.listing;
      const samePlace = !!h && !!persisted.location && String(persisted.location.source) === String(h.source) && normalizePath(persisted.location.path) === normalizePath(h.path);
      const keepListing = !!h && (hydrated.location === 'requested' || !persisted.location || samePlace);
      const path = keepListing && h ? normalizePath(h.path) : normalizePath(persisted.location?.path ?? config.currentDirectory);
      init = {
        ...(hydrated.sources ? { sources: hydrated.sources } : {}),
        ...(hydrated.tree ? { tree: { ...hydrated.tree, open: [...new Set([...(hydrated.tree.open ?? []), ...(persisted.treeOpen ?? []), ...ancestors(path)])] } } : {}),
        ...(keepListing && h ? { listing: { source: h.source, path: normalizePath(h.path), entries: h.entries, records: {}, status: 'ready' as const, requestId: 0 } } : {})
      };
    }
    let state = initialState({ config, locale, persisted, ...(init ? { hydrated: init } : {}) });
    this.#store = createStore(state);
    const api = config.endpoints.api ?? config.basePath;
    const workerSetting = config.endpoints.worker;
    const own = this.#apiObject; // 07 STATE-51a: the host's client answers every request, inline, since an object cannot cross into a Worker
    const workerUrl = own || workerSetting === 'inline' || workerSetting === 'none' ? null : workerSetting ? workerSetting : new URL('./eureka-worker.js', import.meta.url);
    this.#engine = createEngineClient({ locale, headers: config.headers, basePath: api, workerUrl, ...(own ? { apiFor: () => own } : {}) });

    // A no-JS Go to folder that named no folder (03 NOJS-32b): keep the typed text, the notice and the focus through hydration.
    const gotoMissed = this.querySelector<HTMLElement>(`#${this.#ids.id('goto-status')}`)?.textContent?.trim();
    const gotoInput = this.querySelector<HTMLInputElement>('input[name="eureka__goto"]');
    if (gotoMissed && gotoInput) this.#gotoText = gotoInput.value;
    this.#bind();
    this.#started = true; this.#starting = false;
    this.#render();
    if (gotoMissed) { this.#gotoNotice = this.#notify(gotoMissed) ?? null; this.querySelector<HTMLInputElement>('input[name="eureka__goto"]')?.focus(); }
    this.#store.subscribe((s) => { this.#queueRender(); persist(this.#storage, prefix, s); });
    if (looksStructured(state.view.filter) && !getFilterCompiler()) void this.#loadFilterParser(); // a remembered or hydrated query (10 PERF-29)
    const every = config.intervals.searchBarPlaceholder;
    if (typeof every === 'number' && every > 0) { const t = setInterval(() => { this.#placeholderIndex++; this.#queueRender(); }, Math.max(every, 50)); this.#timers.add(t as unknown as ReturnType<typeof setTimeout>); } // 02 HTML-40a
    const poll = config.intervals.fetchDirectoryContents;
    if (typeof poll === 'number' && poll > 0) { const t = setInterval(() => { if (!this.#store.getState().dialog && document.visibilityState !== 'hidden') void this.#refresh(false); }, Math.max(poll, 1000)); this.#timers.add(t as unknown as ReturnType<typeof setTimeout>); } // 07 STATE-22

    if (init?.listing) this.#store.dispatch({ type: 'listing/records', records: this.#recordsFor(init.listing.entries, locale) });
    if (config.welcome && (config.alwaysWelcome || !persisted.welcomed)) this.#notify(this.#t('welcomeToEureka'), 'info', { sticky: true, learnMore: config.learnMore, id: 'welcome' }); // the renderer adds the hints checkbox and the ? hint (02 HTML-96)

    if (embedded) this.#store.dispatch({ type: 'locale/catalogLoaded' }); else void this.#loadCatalog(locale);
    state = this.#store.getState();
    if (!init?.sources) await this.#loadSources();
    const source = this.#store.getState().listing.source;
    if (source === null) return;
    if (!init?.tree) void this.#loadTree(source); else void this.#ensureTreePath(source, this.#store.getState().listing.path);
    if (!init?.listing) await this.#loadDirectory(source, this.#store.getState().listing.path);
  }

  /** Validate the host actions and bind their shortcut slots after the built-ins (01 CON-12a, 05 KEY-A1a); warn once per problem. */
  #applyActions(): void {
    // with the Quick Preview off, Space in single mode selects as before: its preview binding is left out (05 KEY-B10)
    const overrides = { ...(this.#config.keymap ? { overrides: this.#config.keymap } : {}), ...(this.#config.quickPreview ? {} : { without: ['KEY-21a'] }) };
    const { actions, warnings } = normalizeHostActions(this.#actionsProperty ?? this.#config.actions);
    const { bindings, warnings: keyWarnings } = hostActionBindings(actions, createKeymap(overrides));
    for (const w of [...warnings, ...keyWarnings]) if (!this.#warned.has(w)) { this.#warned.add(w); console.warn(w); }
    this.#hostActions = actions;
    this.#keymap = createKeymap({ ...overrides, extra: bindings });
  }

  /** Validate the host's cards (01 CON-12b); warn once per problem. */
  #applyCards(): void {
    const { cards, warnings } = normalizeCards(this.#cardsProperty ?? this.#config.cards);
    for (const w of warnings) if (!this.#warned.has(w)) { this.#warned.add(w); console.warn(w); }
    this.#cards = cards;
  }

  /** Validate the host's previews (01 CON-12c); warn once per problem. */
  #applyPreviews(): void {
    const { cards, warnings } = normalizeCards(this.#previewsProperty ?? this.#config.previews, 'previews');
    for (const w of warnings) if (!this.#warned.has(w)) { this.#warned.add(w); console.warn(w); }
    this.#previews = cards;
  }

  /**
   * Hand each card element its entry (07 STATE-50b): once its tag is defined, so the assignment reaches the class's
   * setter, and again only when a refresh brought a different object for the same path. The Quick Preview's host
   * element gets its entry the same way (02 HTML-97b).
   */
  #handCards(state: State): void {
    const cards = this.querySelectorAll<HTMLElement>('.eureka__td-media > .eureka__card, .eureka__preview__body > .eureka__preview__content');
    if (!cards.length) return;
    const byPath = new Map<string, Entry>();
    for (const e of state.listing.entries) byPath.set(e.path, e);
    for (const el of cards) {
      const entry = byPath.get(el.dataset.path ?? '');
      if (!entry || this.#cardEntries.get(el) === entry) continue;
      this.#cardEntries.set(el, entry);
      const tag = el.localName;
      const hand = () => { if (this.#cardEntries.get(el) === entry) (el as HTMLElement & { entry?: Entry }).entry = entry; };
      if (customElements.get(tag)) hand(); else void customElements.whenDefined(tag).then(hand);
    }
  }

  /**
   * Activate a host action (07 STATE-50a): a cancelable `eureka-action` with the entries, then the action's own `run`
   * unless a listener cancelled it. Row actions get the row's entry; bulk actions the chosen items they apply to.
   */
  #runHostAction(id: string | undefined, path: string | undefined): boolean {
    const action = this.#hostActions.find((a) => a.id === id);
    if (!action) return false;
    const state = this.#store.getState();
    let entries: Entry[];
    if (path !== undefined) { const entry = this.#fileAt(path) ?? this.#folderAt(path); entries = entry && hostActionApplies(action, entry) ? [entry] : []; }
    else entries = bulkHostActions([action], selectChosen(state))[0]?.entries ?? [];
    if (!entries.length) return false;
    const detail: HostActionDetail = { id: action.id, scope: path !== undefined ? 'row' : 'bulk', source: state.listing.source, entries };
    const proceed = this.dispatchEvent(new CustomEvent('eureka-action', { detail, bubbles: true, cancelable: true }));
    if (proceed && action.run) { try { action.run(entries, detail); } catch (err) { this.#fail(errorMessage(err), err); } }
    return true;
  }

  // ---- alt text suggestions (01 CON-12d, 02 HTML-93, 07 STATE-50d) ---------------------------------------------
  /** When `altSuggestions` is on, the controller loads eureka-alt.js once the browser is idle (10 PERF-29), which validates it. */
  #setupAlt(locale: string): void {
    this.#alt?.destroy(); this.#alt = null; this.#altWhere = '';
    const input = this.#config.altSuggestions;
    if (input === undefined || input === null || input === false) return; // off: the chunk never loads
    this.#alt = new AltSuggestions(input, {
      config: this.#config, locale,
      source: () => this.#store?.getState().listing.source ?? null,
      render: () => this.#queueRender(),
      emit: (name, detail) => this.#emitAlt(name, detail),
      // a draft fills the field unless the person has typed since the last one
      drafted: (path, text) => { const d = this.#store.getState().dialog; if (d?.kind === 'altText' && d.target === path && !this.#altEdited) this.#store.dispatch({ type: 'dialog/input', value: text }); },
      chunkUrl: () => this.#config.endpoints.alt ?? new URL('./eureka-alt.js', import.meta.url).href, // a non-literal import stays a real network import in the bundle
      warn: (w) => { if (!this.#warned.has(w)) { this.#warned.add(w); console.warn(w); } },
      root: () => { const r = this.getRootNode(); return r instanceof ShadowRoot ? r : this.ownerDocument; }
    });
    this.#alt.start();
  }

  /** After each render: moving to another folder cancels jobs; the dialog opening or closing starts or stops its draft. */
  #syncAlt(state: State): void {
    const alt = this.#alt!;
    const where = `${state.listing.source}||${state.listing.path}`;
    if (where !== this.#altWhere) { if (this.#altWhere) alt.cancelAll(); this.#altWhere = where; }
    const target = state.dialog?.kind === 'altText' ? state.dialog.target ?? null : null;
    if (target === alt.target) return;
    const before = alt.target !== null ? this.#fileAt(alt.target) : undefined;
    if (before) this.#rejectAltDraft(before); // closed with a draft nobody saved
    alt.closed();
    this.#altEdited = false;
    const item = target !== null ? this.#fileAt(target) : undefined;
    if (item) alt.opened(item);
  }

  /** A ready draft was dismissed (Cancel, Escape, Suggest again): tell the host. The draft stays cached unless replaced. */
  #rejectAltDraft(entry: FileEntry): void {
    const d = this.#alt?.draft(entry.path);
    if (d?.state === 'ready') this.#emitAlt('reject', { source: this.#store.getState().listing.source, entry, text: d.text });
  }

  /** Mirror an alt event to its callback (07 STATE-50 pattern); a callback that throws is logged, never fatal. */
  #emitAlt(name: 'status' | 'suggestion' | 'error' | 'reject', detail: unknown): void {
    this.dispatchEvent(new CustomEvent(`eureka-alt-${name}`, { detail, bubbles: true }));
    const cb = this.#config.callbacks;
    try {
      if (name === 'status') cb.altStatus?.(detail as AltStatusDetail);
      else if (name === 'suggestion') { const d = detail as AltSuggestionDetail; cb.altSuggestion?.(d.entry, d.text, d); }
      else if (name === 'error') { const d = detail as AltErrorDetail; cb.altError?.(d.entry, d); }
      else { const d = detail as { source: SourceId | null; entry: FileEntry; text: string }; cb.altReject?.(d.entry, d); }
    } catch (err) { console.error(err); }
  }

  /**
   * Save (07 STATE-50d): a cancelable `eureka-alt-accept`, then `callbacks.altAccept` unless a listener cancelled it.
   * Pessimistic like rename (STATE-21): the entry changes only once every promise has resolved; a failure keeps the
   * dialog open with the text and an alert.
   */
  async #saveAlt(path: string, text: string, decorative: boolean): Promise<void> {
    const alt = this.#alt, entry = this.#fileAt(path), save = this.#config.callbacks.altAccept;
    if (!alt || !entry || alt.saving || typeof save !== 'function') return;
    const draft = alt.draft(path);
    const base = { source: this.#store.getState().listing.source, entry, text, decorative, edited: draft?.state !== 'ready' || draft.text !== text };
    const waits: Promise<unknown>[] = [];
    const detail: AltAcceptDetail = { ...base, waitUntil: (p) => { waits.push(Promise.resolve(p)); } };
    alt.setSaving(true);
    try {
      if (this.dispatchEvent(new CustomEvent('eureka-alt-accept', { detail, bubbles: true, cancelable: true }))) waits.push(Promise.resolve(save(entry, text, base)));
      await Promise.all(waits);
    } catch (err) { alt.setSaving(false, errorMessage(err)); return; }
    alt.accepted(path); alt.setSaving(false);
    this.#store.dispatch({ type: 'items/altChanged', path, alt: text });
    const changed = this.#fileAt(path); // the row's description and the filter read the alt from its record (02 HTML-64)
    if (changed) this.#store.dispatch({ type: 'listing/records', records: this.#recordsFor([changed], this.#store.getState().locale.tag) });
    this.#store.dispatch({ type: 'dialog/close' });
    this.#announce(this.#t(decorative ? 'alt.savedDecorative' : 'alt.saved', { filename: displayName(entry) }));
  }

  /** Without a host that saves, the text can still be taken away. Feedback goes to the dialog's own status line: the page outside a modal dialog is inert. */
  async #copyAlt(): Promise<void> {
    const field = this.querySelector<HTMLTextAreaElement>(`#${this.#ids.id('dialog-input')}`);
    const text = field?.value.trim();
    if (!field || !text) return;
    try { await navigator.clipboard.writeText(text); this.#alt?.notify(this.#t('alt.copied')); } catch { field.select(); }
  }

  #readEmbeddedCatalog(prefix: string, locale: string): Catalog | null {
    const script = this.querySelector<HTMLScriptElement>(`script[type="application/json"]#${CSS.escape(prefix + 'catalog')}`);
    if (!script?.textContent) return null;
    const lang = script.getAttribute('lang') ?? '';
    if (lang && lang.toLowerCase().split('-')[0] !== locale.toLowerCase().split('-')[0]) return null;
    try { const v = JSON.parse(script.textContent) as Catalog; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }

  #readHydration(prefix: string): Hydrated | null {
    const script = this.querySelector(`script[type="application/json"]#${CSS.escape(prefix + 'state')}`);
    if (!script?.textContent) return null;
    try { const v = JSON.parse(script.textContent) as Hydrated; return v && typeof v === 'object' ? v : null; } catch { return null; }
  }

  #recordsFor(entries: Entry[], locale: string): Record<string, DisplayRecord> {
    const out: Record<string, DisplayRecord> = {};
    for (const e of entries) out[e.path] = buildDisplayRecord(e, { locale, t: this.#t });
    return out;
  }

  async #loadCatalog(locale: string): Promise<void> {
    const base = this.#config.endpoints.i18n;
    if (!base || locale.toLowerCase().startsWith('en')) return;
    this.#store.dispatch({ type: 'locale/catalogLoading' });
    for (const tag of catalogCandidates(locale)) {
      try {
        const res = await fetch(`${base.replace(/\/+$/, '')}/${tag}.json`, { headers: this.#config.headers });
        if (!res.ok) continue;
        const catalog = (await res.json()) as Catalog;
        this.#t = createTranslator(locale, catalog);
        this.#store.dispatch({ type: 'locale/catalogLoaded' });
        this.#store.dispatch({ type: 'listing/records', records: this.#recordsFor(this.#store.getState().listing.entries, locale) });
        return;
      } catch { /* try the next candidate */ }
    }
    this.#store.dispatch({ type: 'locale/catalogMissing' });
  }

  // ---- rendering ---------------------------------------------------------------------
  #queueRender(): void {
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => { if (this.#queued) this.#render(); });
  }

  #render(): void {
    this.#queued = false;
    if (!this.#started) return;
    let state = this.#store.getState();
    if (state.dialog?.kind === 'preview' && !this.#fileAt(state.dialog.target)) { // the previewed item left the listing (a refresh): close before drawing, so the listing is not left inert (02 HTML-97)
      this.#store.dispatch({ type: 'dialog/close' });
      this.#focusNext ??= () => this.#rowFor(this.#store.getState().selection.focused) ?? this.#rows()[0];
      state = this.#store.getState();
    }
    const next = new Map<string, string>();
    const listingWindow = this.#planWindow(state);
    const ctx: Ctx = { state, t: this.#t, ids: this.#ids, level: 1, iconSprite: this.#iconSprite, rowMemo: { previous: this.#rowMarkup, next }, ...(listingWindow ? { window: listingWindow } : {}), keymap: this.#keymap, actions: this.#hostActions, cards: this.#cards, previews: this.#previews, placeholderIndex: this.#placeholderIndex, goto: this.#gotoText, ...(this.#moveMissing !== undefined ? { moveMissing: this.#moveMissing } : {}), platform: /Mac|iPhone|iPad/.test(navigator.platform) ? 'mac' : 'other', ...(this.#contextTarget ? { contextMenu: { path: this.#contextTarget } } : {}), ...(this.#treeFocus?.at === this.#treeAt(state) ? { treeFocus: this.#treeFocus.cd } : {}), playing: this.#playing, textThumbnails: this.#textThumbs, ...(this.#alt?.view ? { alt: this.#alt.view } : {}) };
    const byId = new Map<string, string>();
    morphChildren(this, fragmentFrom(instance(ctx).value), { resolveKeep: (id) => { if (!byId.size) for (const [p, m] of next) byId.set(this.#ids.item('row', basename(p)), m); return byId.get(id); } });
    applyDataStyles(this); // nodes the morph adopted whole: their proportions, depth and spacer sizes, before anything measures (02 HTML-06)
    this.#rowMarkup = next;
    this.#handCards(state);
    this.#afterRender(state);
  }

  /** Images already complete after a render (cached, or nodes the render re-created) get the loaded mark at once (04 LAY-51). */
  #markLoadedMedia(): void {
    for (const img of this.querySelectorAll<HTMLImageElement>('.eureka__td-media img:not(.eureka__loaded)')) if (img.complete && img.naturalWidth > 0) img.classList.add('eureka__loaded');
  }

  /**
   * The rows to render (10 PERF-12a..e): undefined renders every row; otherwise the windower plans blocks around what is
   * in view and the pinned rows, and records where the first visible row is so the move can be undone on screen.
   */
  #planWindow(state: State): ListingWindow | undefined {
    const items = selectVisibleItems(state);
    const limit = this.#config.windowing;
    if (limit === false || items.length <= limit || state.view.mode === 'masonry') { this.#windower.off(); return undefined; }
    const at = (path: string | null): number => (path === null ? -1 : items.findIndex((it) => it.path === path));
    const pins = [Math.max(0, at(state.selection.focused))];
    for (const p of [this.#winReveal, this.#contextTarget]) { const i = at(p); if (i >= 0) pins.push(i); }
    const v = state.view;
    const input = { key: `${v.mode}|${v.chooseMode}|${state.listing.source}|${state.listing.path}`, mode: v.mode, items, list: [state.listing.entries, v.filter, v.sort.by, v.sort.dir], pins };
    this.#winAnchor = this.#windower.sameList(input) ? this.#windower.capture() : null;
    return this.#windower.plan(input);
  }

  /** After a render: put the view back, measure what was drawn, and plan again if the window should move. */
  #settleWindow(): void {
    if (!this.#windower.active) return;
    this.#windower.restore(this.#winAnchor); this.#winAnchor = null;
    this.#sizeObserver ??= new ResizeObserver(() => {
      const w = Math.round(this.getBoundingClientRect().width);
      if (w === this.#winWidth) return;
      this.#winWidth = w; this.#windower.invalidate(); this.#winReplans = 0; this.#queueWindow(true);
    });
    if (!this.#winWidth) { this.#winWidth = Math.round(this.getBoundingClientRect().width); this.#sizeObserver.observe(this); }
    const relaid = this.#windower.measure();
    if (relaid || this.#windower.stale()) this.#queueWindow(relaid);
  }

  /** Re-render on the next frame when the window wants other blocks (scroll, resize, a measurement that moved things). */
  #queueWindow(force = false): void {
    if (this.#winFrame || !this.#windower.active) return;
    this.#winFrame = requestAnimationFrame(() => {
      this.#winFrame = 0;
      if (!this.#started || !this.#windower.active || this.#winReplans > 8) return;
      if (force || this.#windower.stale()) { this.#winReplans++; this.#render(); }
    });
  }

  #afterRender(state: State): void {
    this.#settleWindow();
    this.#applyKeyboard();
    this.#markLoadedMedia();
    this.#syncAnimations();
    this.#observeTextPlaceholders();
    this.#observeChooseBar();
    if (this.#contextTarget && !this.#menu()) this.#closeContextMenu(false); // the row left the listing
    const dialog = this.querySelector<HTMLDialogElement>('dialog.eureka__modal');
    if (dialog && !dialog.open) { try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); } }
    if (this.#focusNext) {
      const next = this.#focusNext(); this.#focusNext = null;
      if (next instanceof HTMLElement) next.focus();
    } else if (!dialog && this.#dialogOpener) {
      const opener = this.#dialogOpener; this.#dialogOpener = null;
      const active = document.activeElement;
      if ((!active || active === document.body || !this.contains(active)) && opener.isConnected && opener instanceof HTMLElement) opener.focus();
    }
    if (!dialog) this.#dialogOpener = null;
    if (this.#revealFocused) {
      // The render after a keyboard move can grow the row (its actions, 04 LAY-21) or make the choose bar stick (LAY-15a): reveal it again.
      this.#revealFocused = false;
      const active = document.activeElement;
      if (active instanceof HTMLTableRowElement && this.contains(active)) active.scrollIntoView({ block: 'nearest' });
    }
    if (this.#historyOn) { this.#applyUrlItem(); this.#syncUrl(); }
    if (this.#alt) this.#syncAlt(state);
    const announcer = this.querySelector('[data-announcer]');
    if (announcer && announcer.textContent !== this.#announcement) announcer.textContent = this.#announcement;
    if (this.#dragging) this.#applyDragging(true);
    if (this.#dropTarget) { if (this.#dropTarget.isConnected) this.#dropTarget.classList.add('eureka__drop-target'); else this.#dropTarget = null; }
    this.dispatchEvent(new CustomEvent('eureka-statechange', { detail: { state }, bubbles: true }));
  }

  #announce(text: string): void { this.#announcement = text; this.#queueRender(); }

  // ---- DOM events ----------------------------------------------------------------------
  #bind(): void {
    this.#abort = new AbortController();
    const signal = this.#abort.signal;
    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, opts: AddEventListenerOptions = {}) => this.addEventListener(type, fn as EventListener, { signal, ...opts });
    on('click', (e) => this.#onClick(e));
    on('change', (e) => this.#onChange(e));
    on('input', (e) => this.#onInput(e));
    on('submit', (e) => this.#onSubmit(e));
    on('focusin', (e) => this.#onFocusIn(e));
    on('keydown', (e) => { if (NAVIGATION_KEYS.has(e.key)) this.#setKeyboard(true); }, { capture: true });
    on('pointerdown', () => this.#setKeyboard(false), { capture: true });
    on('contextmenu', (e) => this.#onContextMenu(e));
    on('keydown', (e) => this.#onKeyDown(e));
    on('keyup', (e) => this.#onKeyUp(e));
    on('pointerdown', (e) => { this.#pressedBackdrop = e.target instanceof HTMLDialogElement && e.target.matches('.eureka__preview-modal'); });
    on('dblclick', (e) => this.#onDblClick(e));
    on('toggle', (e) => this.#onToggle(e), { capture: true });
    on('close', (e) => this.#onDialogClose(e), { capture: true });
    on('dragenter', (e) => this.#onDrag(e));
    on('dragover', (e) => this.#onDrag(e));
    on('dragleave', (e) => { if (!(e.relatedTarget instanceof Node) || !this.contains(e.relatedTarget)) this.#setDragging(false); });
    on('drop', (e) => this.#onDrop(e));
    on('dragstart', (e) => this.#onRowDragStart(e));
    on('dragend', () => this.#endRowDrag());
    on('paste', (e) => this.#onPaste(e));
    on('load', (e) => { const t = e.target; if (t instanceof HTMLImageElement && t.closest('.eureka__td-media')) t.classList.add('eureka__loaded'); }, { capture: true }); // the skeleton tone goes once the picture paints (04 LAY-51)
    document.addEventListener('fullscreenchange', () => this.#onFullscreenChange(), { signal });
    document.addEventListener('scroll', () => { if (this.#windower.active) { this.#winReplans = 0; this.#queueWindow(); } }, { capture: true, passive: true, signal }); // 10 PERF-12b: the listing body or the page
    if (this.#historyOn) window.addEventListener('popstate', () => void this.#onPopState(), { signal }); // 07 STATE-53
  }

  #root(): HTMLElement | null { return this.querySelector<HTMLElement>(':scope > .eureka'); }
  #rows(): HTMLTableRowElement[] { return Array.from(this.querySelectorAll<HTMLTableRowElement>('tbody > tr[data-path]')); }
  #filterInput(): HTMLInputElement | null { return this.querySelector<HTMLInputElement>('input[name="eureka__filter"]'); }
  /** Escape in the filter while it holds text clears it, in every engine (05 KEY-B5a); false when `target` is not that field or it is empty. */
  #clearFocusedFilter(target: EventTarget | null): boolean {
    const filter = this.#filterInput();
    if (!filter || target !== filter || filter.value === '') return false;
    filter.value = '';
    this.#store.dispatch({ type: 'view/setFilter', text: '' });
    this.#announceCount();
    return true;
  }
  #folderAt(path: string | undefined): Entry | undefined { return path === undefined ? undefined : this.#store.getState().listing.entries.find((e) => e.path === path && !(typeof e.filename === 'string' && e.filename.length > 0)); }
  #fileAt(path: string | undefined): FileEntry | undefined { return path === undefined ? undefined : (this.#store.getState().listing.entries.find((e) => e.path === path && typeof e.filename === 'string') as FileEntry | undefined); }
  #sourceId(v: SourceId | string): SourceId {
    const s = this.#store.getState().sources.all.find((x) => String(x.id) === String(v));
    return s ? s.id : (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v);
  }

  #onClick(e: MouseEvent): void {
    const target = e.target as Element;
    const sortBtn = target.closest<HTMLElement>('button[data-sort-by]');
    if (sortBtn) {
      const by = sortBtn.dataset.sortBy as SortBy; const sort = this.#store.getState().view.sort;
      this.#setSort(by, sort.by === by ? (sort.dir === 'ascending' ? 'descending' : 'ascending') : sort.dir);
      return;
    }
    const textarea = target.closest<HTMLTextAreaElement>('textarea[data-select-all]');
    if (textarea) { textarea.select(); return; }
    if (target instanceof HTMLDialogElement && target.matches('.eureka__preview-modal')) { if (this.#pressedBackdrop) target.close(); return; } // a press on the backdrop closes the preview, which holds no input to lose (02 HTML-97)
    const el = target.closest<HTMLElement>('[data-action]');
    if (!el) { // a plain click on a file row selects it in single mode (STATE-11); focus follows through focusin
      const row = target.closest<HTMLTableRowElement>('tr[data-path]:not([data-kind="folder"])');
      if (row?.dataset.path && this.#store.getState().view.chooseMode === 'single' && !target.closest('a, button, input, select, textarea, label, details')) this.#store.dispatch({ type: 'selection/select', path: row.dataset.path });
      return;
    }
    if (el.closest('.eureka__context-menu')) queueMicrotask(() => this.#closeContextMenu(!this.#store.getState().dialog)); // the action ran; the menu goes, focus to the row unless a dialog took it
    const state = this.#store.getState();
    switch (el.dataset.action) {
      case 'toggle-panel': this.#togglePanel(); break;
      case 'shortcuts': this.#openDialog('shortcuts', undefined, el); break;
      case 'refresh': void this.#refresh(true); break; // 02 HTML-11b; aria-disabled while one runs, which #refresh ignores
      case 'play': { const p = el.dataset.path; if (p) this.#toggleAnimation(p); break; }
      case 'host': this.#runHostAction(el.dataset.hostAction, el.dataset.path); break; // 07 STATE-50a; a choose-bar button has no data-path (bulk)
      case 'menu': { const row = el.closest<HTMLTableRowElement>('tr[data-path]'); if (row) { const r = el.getBoundingClientRect(); this.#openContextMenu(row, { x: r.right, y: r.bottom + 4, align: 'end' }); } break; } // the tile menu (02 HTML-71a) drops from its button
      case 'navigate': e.preventDefault(); void this.navigate(el.dataset.source ?? state.listing.source ?? '', el.dataset.cd ?? '/'); break;
      case 'create-directory': this.#openDialog('createDirectory', undefined, el); break;
      case 'upload': e.preventDefault(); this.#pickFiles(); break;
      case 'dismiss': this.#dismiss(el.dataset.id ?? ''); break;
      case 'choose': {
        const item = this.#fileAt(el.dataset.path);
        const preview = el.closest<HTMLDialogElement>('dialog.eureka__preview-modal');
        if (preview && item) { this.#store.dispatch({ type: 'selection/select', path: item.path }); preview.close(); } // Choose in the preview selects and chooses, as Enter on the row does (02 HTML-97)
        if (item) this.#choose([item]); else this.#choose();
        break;
      }
      case 'expand': // 02 HTML-97: a plain activation opens the Quick Preview; a modifier key leaves the link to the browser (a new tab, a download)
        if (!this.#config.quickPreview || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) break;
        e.preventDefault();
        this.#openPreview(el.dataset.path ?? el.closest<HTMLElement>('tr[data-path]')?.dataset.path);
        break;
      case 'crop': this.#openDialog('crop', el.dataset.path, el); break;
      case 'alt': if (this.#alt?.view && this.#fileAt(el.dataset.path)) this.#openDialog('altText', el.dataset.path, el); break; // 02 HTML-68b
      case 'alt-download': { const item = this.#fileAt(el.dataset.path); this.#alt?.download(() => { if (item && this.#alt?.target === item.path && item.alt === undefined) this.#alt.suggest(item); }); break; } // the click is the gesture Chrome needs (design §4.3)
      case 'alt-suggest': { const item = this.#fileAt(el.dataset.path); if (item) { this.#rejectAltDraft(item); this.#altEdited = false; this.#alt?.suggest(item, true); } break; }
      case 'alt-decorative': if (el.dataset.path) void this.#saveAlt(el.dataset.path, '', true); break;
      case 'alt-copy': void this.#copyAlt(); break;
      case 'rename': this.#openDialog('rename', el.dataset.path, el); break;
      case 'delete': if (el.dataset.path) this.#requestDelete([el.dataset.path], el); break;
      case 'move': case 'copy': if (el.dataset.path) this.#openDialog(el.dataset.action as 'move' | 'copy', undefined, el, [el.dataset.path]); break; // 02 HTML-91a
      case 'move-many': case 'copy-many': this.#openDialog(el.dataset.action === 'copy-many' ? 'copy' : 'move', undefined, el, selectChosen(state).map((f) => f.path)); break; // 02 HTML-90b
      case 'close': this.#close(); break;
      case 'focus-filter': e.preventDefault(); this.#filterInput()?.focus(); break;
      case 'clear-filter': e.preventDefault(); this.#store.dispatch({ type: 'view/setFilter', text: '' }); this.#filterInput()?.focus(); break;
      case 'dialog-cancel': el.closest('dialog')?.close(); break;
      case 'create-file': {
        const handler = this.#config.handlers.createFile;
        const r = handler?.(state.listing.source ?? '', state.listing.path);
        if (r?.onClick) { e.preventDefault(); r.onClick(state.listing.source ?? '', state.listing.path); }
        break;
      }
      default: break; // download: a plain link
    }
  }

  #onChange(e: Event): void {
    const t = e.target as HTMLInputElement | HTMLSelectElement;
    switch (t.dataset.control) {
      case 'browsing': { const { sourceId, path } = splitSourcePath(t.value); void this.navigate(sourceId, path); return; }
      case 'source': void this.navigate(t.value, '/'); return;
      case 'sort-by': this.#setSort(t.value as SortBy); return;
      case 'sort-dir': this.#setSort(undefined, t.value as SortDir); return;
      case 'hints': this.#store.dispatch({ type: 'view/setHints', on: (t as HTMLInputElement).checked }); return;
      default: break;
    }
    if (!(t instanceof HTMLInputElement)) return;
    if (t.name === 'eureka__view') { if (t.checked) this.#store.dispatch({ type: 'view/setMode', mode: t.value as ViewMode }); return; }
    if (t.name === this.#ids.id('choose-mode')) { if (t.checked) this.#store.dispatch({ type: 'view/setChooseMode', mode: t.value === 'multiple' ? 'multiple' : 'single' }); return; }
    if (t.id === this.#ids.id('invert')) { this.#store.dispatch({ type: 'selection/invert', on: t.checked }); return; }
    if (t.name === 'eureka__fullscreen') { this.#toggleFullscreen(t.checked); return; }
    if (t.name === 'eureka__chosen_items') { if (t.dataset.path) this.#store.dispatch({ type: 'selection/toggle', path: t.dataset.path, checked: t.checked }); return; }
    if (t.name === 'eureka__selected_item') { if (t.dataset.path && t.checked) this.#store.dispatch({ type: 'selection/select', path: t.dataset.path }); return; } // the single-mode radio (STATE-11)
    if (t.name === 'eureka__uploadFiles') { const files = Array.from(t.files ?? []); t.value = ''; void this.#upload(files); return; }
    if (t.name === 'eureka__move-folder') { if (t.checked) { this.#moveMissing = undefined; this.#store.dispatch({ type: 'dialog/input', value: t.value }); } return; } // the picked folder writes into the field (02 HTML-91a)
  }

  #onInput(e: Event): void {
    const t = e.target as HTMLInputElement;
    if (t.name === 'eureka__filter') { if (looksStructured(t.value)) void this.#loadFilterParser(); this.#store.dispatch({ type: 'view/setFilter', text: t.value }); this.#announceCount(); return; } // a qualifier typed or pasted loads the parser even if focus never fired (10 PERF-29)
    if (t.id === this.#ids.id('dialog-input')) {
      if (t.name === 'alt') this.#altEdited = true;
      if (t.name === 'eureka__move-to') { this.#moveMissing = undefined; const parent = gotoParent(t.value); if (parent !== null) void this.#loadGotoBranch(parent); } // completion past the loaded depth, as Go to folder (02 HTML-91a)
      this.#store.dispatch({ type: 'dialog/input', value: t.value }); return;
    }
    if (t.name === 'eureka__goto') { this.#gotoText = t.value; const parent = gotoParent(t.value); if (parent !== null) void this.#loadGotoBranch(parent); return; } // completion one level past what is loaded (02 HTML-11a)
  }

  #onSubmit(e: SubmitEvent): void {
    const form = e.target as HTMLFormElement;
    const kind = form.dataset.form;
    const state = this.#store.getState();
    switch (kind) {
      case 'download-many': {
        if (!this.#config.allowDownloadMultiple || state.listing.source === null) { e.preventDefault(); return; }
        const names = selectChosen(state).map((f) => f.filename);
        const own = this.#apiObject;
        if (!own) { form.action = this.#zipRequest(state.listing.source, state.listing.path, names).url; return; } // the browser handles the download response (HTML-90)
        // 07 STATE-51a: the host's client says where the archive comes from and with which fields; one that has no archive says so by throwing
        try {
          const zip = own.zipRequest(state.listing.source, state.listing.path, names);
          for (const input of form.querySelectorAll('input[type="hidden"]')) input.remove();
          for (const [name, value] of zip.fields ?? []) { const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; form.prepend(input); }
          form.action = zip.url;
        } catch (err) {
          e.preventDefault();
          this.#fail(this.#t('download.failed', { error: err instanceof Error ? err.message : String(err) }), err);
        }
        return;
      }
      case 'delete-many': e.preventDefault(); this.#requestDelete(selectChosen(state).map((f) => f.path), form.querySelector('button')); return;
      case 'create-directory': { e.preventDefault(); const name = (new FormData(form).get('name') as string | null)?.trim(); if (name) void this.#createDirectory(name); return; }
      case 'rename': { e.preventDefault(); const name = (new FormData(form).get('name') as string | null)?.trim(); if (name && form.dataset.path) void this.#rename(form.dataset.path, name); return; }
      case 'confirm-delete': { e.preventDefault(); const paths = form.dataset.path ? [form.dataset.path] : selectChosen(state).map((f) => f.path); void this.#delete(paths); return; }
      case 'crop': e.preventDefault(); void this.#crop(form); return;
      case 'alt': { e.preventDefault(); const text = (new FormData(form).get('alt') as string | null)?.trim() ?? ''; if (text && form.dataset.path) void this.#saveAlt(form.dataset.path, text, false); return; }
      case 'move': e.preventDefault(); void this.#submitMove(form); return;
      case 'goto': { e.preventDefault(); const input = form.querySelector<HTMLInputElement>('input[name="eureka__goto"]'); void this.#goTo(input?.value ?? ''); return; }
      default: e.preventDefault(); // filter, browsing, sort, view, upload: handled on input/change
    }
  }

  #onFocusIn(e: FocusEvent): void {
    if ((e.target as Element).matches?.('input[name="eureka__filter"]')) void this.#loadFilterParser(); // 10 PERF-29
    const row = (e.target as Element).closest<HTMLTableRowElement>('tr[data-path]');
    if (row?.dataset.path) this.#store.dispatch({ type: 'selection/focus', path: row.dataset.path });
    const item = e.target as HTMLElement;
    if (item.matches?.(TREE_ITEM) && item.dataset.cd) { // the tree's tab stop follows the focus (05 KEY-B13); the next render agrees through ctx.treeFocus
      this.#treeFocus = { cd: item.dataset.cd, at: this.#treeAt(this.#store.getState()) };
      for (const other of this.querySelectorAll<HTMLElement>(TREE_ITEM)) other.tabIndex = other === item ? 0 : -1;
    }
  }

  /** The location a remembered tree focus belongs to: once the directory or the source changes, the tab stop is the current directory again. */
  #treeAt(state: State): string { return `${String(state.listing.source)}\n${state.listing.path}`; }

  /** The tree items that are shown, in order: every item none of whose ancestors is closed. */
  #treeItems(): HTMLElement[] {
    const shown = (item: Element): boolean => {
      for (let group = item.parentElement?.closest('.eureka__tree-children'); group; group = group.parentElement?.closest('.eureka__tree-children')) if (group.previousElementSibling?.querySelector('details:not([open])')) return false;
      return true;
    };
    return Array.from(this.querySelectorAll<HTMLElement>(TREE_ITEM)).filter(shown);
  }

  /**
   * The folder tree is one tab stop (05 KEY-B13, the ARIA tree view pattern): Up and Down move through the items that are
   * shown, Right opens a closed item and then moves to its first child, Left closes an open item and then moves to its
   * parent, Home and End go to the first and last item, Enter and Space go into the directory. Opening and closing set the
   * disclosure's own `open`, so its toggle event does the rest (state, and the fetch of a branch not loaded yet).
   */
  #onTreeKeyDown(e: KeyboardEvent, item: HTMLElement): boolean {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
    const items = this.#treeItems();
    const i = items.indexOf(item);
    const node = item.closest('.eureka__tree-node');
    const toggle = item.previousElementSibling instanceof HTMLDetailsElement ? item.previousElementSibling : null;
    let next: HTMLElement | null | undefined;
    switch (e.key) {
      case 'ArrowDown': next = items[i + 1]; break;
      case 'ArrowUp': next = items[i - 1]; break;
      case 'Home': next = items[0]; break;
      case 'End': next = items[items.length - 1]; break;
      case 'ArrowRight': if (toggle && !toggle.open) toggle.open = true; else if (toggle) next = node?.children[1]?.querySelector<HTMLElement>(TREE_ITEM); break;
      case 'ArrowLeft': if (toggle?.open && item.dataset.cd !== '/') toggle.open = false; else next = node?.parentElement?.closest('.eureka__tree-node')?.firstElementChild?.querySelector<HTMLElement>(TREE_ITEM); break;
      case 'Enter': case ' ': if (!e.repeat) item.click(); break;
      default: return false;
    }
    e.preventDefault();
    next?.focus();
    return true;
  }

  /** Type-ahead in the tree (05 KEY-B13): a character moves to the next shown item whose name starts with it; characters typed in quick succession are matched together. */
  #treeTypeAhead(e: KeyboardEvent, item: HTMLElement): void {
    if (e.key.length !== 1 || e.key === ' ' || e.altKey || e.ctrlKey || e.metaKey) return;
    const now = Date.now();
    const text = (now - this.#treeTyped.at < 500 ? this.#treeTyped.text : '') + e.key.toLowerCase();
    this.#treeTyped = { text, at: now };
    const items = this.#treeItems();
    const from = items.indexOf(item) + (text.length === 1 ? 1 : 0); // one character moves on from here; a longer run may stay
    const next = [...items.slice(from), ...items.slice(0, from)].find((l) => (l.textContent ?? '').trim().toLowerCase().startsWith(text));
    if (next) { e.preventDefault(); next.focus(); }
  }

  #onDblClick(e: MouseEvent): void {
    const folderRow = (e.target as Element).closest<HTMLTableRowElement>('tr[data-kind="folder"]');
    if (folderRow?.dataset.path) { const st = this.#store.getState(); if (st.listing.source !== null) void this.navigate(st.listing.source, folderRow.dataset.path); return; }
    if ((e.target as Element).closest('.eureka__badge--animated')) return; // the play badge toggles; it does not choose
    const cell = (e.target as Element).closest<HTMLElement>('.eureka__td-media');
    const row = cell?.closest<HTMLTableRowElement>('tr[data-path]');
    const item = this.#fileAt(row?.dataset.path);
    if (item) { e.preventDefault(); this.#choose([item]); }
  }

  #onToggle(e: Event): void {
    const d = e.target as HTMLDetailsElement;
    if (!(d instanceof HTMLDetailsElement) || !d.matches('details[data-cd]')) return;
    if (d.firstElementChild === document.activeElement && d.nextElementSibling instanceof HTMLElement) d.nextElementSibling.focus(); // a click on the disclosure leaves the focus on its tree item, never on a control assistive technology cannot see (05 KEY-B13)
    const cd = d.dataset.cd;
    if (!cd || cd === '/') return;
    const open = this.#store.getState().tree.open.includes(cd);
    if (open !== d.open) this.#store.dispatch({ type: 'tree/toggle', path: cd, open: d.open });
    if (d.open) { const l = this.#store.getState().listing; if (l.source !== null) void this.#loadBranch(l.source, cd); } // past the loaded depth: fetch (11 MS-43)
  }

  #onDialogClose(e: Event): void {
    if (!(e.target as Element).matches?.('dialog.eureka__modal')) return;
    const d = this.#store.getState().dialog;
    this.#store.dispatch({ type: 'dialog/close' });
    if (d?.kind === 'preview' && d.target !== undefined) this.#focusAfterPreview(d.target);
  }

  /**
   * Open the Quick Preview of the file at `path` (02 HTML-97), after a cancelable `eureka-expand` (07 STATE-50c): a
   * host that cancels shows its own. In single mode the item becomes the selected one, as a click on its row makes it.
   */
  #openPreview(path: string | undefined): boolean {
    const item = this.#fileAt(path);
    if (!item) return false;
    const state = this.#store.getState();
    const detail: ExpandDetail = { source: state.listing.source, entries: [item] };
    if (!this.dispatchEvent(new CustomEvent('eureka-expand', { detail, bubbles: true, cancelable: true }))) return true;
    if (state.view.chooseMode === 'single') this.#store.dispatch({ type: 'selection/select', path: item.path });
    this.#dialogOpener = null; // focus returns to the item's row, looked up by path when the preview closes (06 A11Y-73)
    this.#store.dispatch({ type: 'dialog/open', kind: 'preview', target: item.path });
    return true;
  }

  /** Focus after the preview closes (06 A11Y-73): the row of the item it showed, or the nearest row when the item is gone. */
  #focusAfterPreview(path: string): void {
    // after the render that lifts `inert` from the listing: a row cannot take focus before it
    if (this.#windower.active && !this.#rowFor(path) && selectVisibleItems(this.#store.getState()).some((i) => i.path === path)) { this.#revealRow(path, true); return; }
    this.#focusNext = () => {
      const row = this.#rowFor(path) ?? this.#rowFor(this.#store.getState().selection.focused) ?? this.#rows()[0];
      row?.scrollIntoView({ block: 'nearest' });
      return row;
    };
    this.#queueRender();
  }

  /** A key released (05 KEY-B12): the Space that opened the preview comes up on Close, which must not take it for a press. */
  #onKeyUp(e: KeyboardEvent): void {
    if (e.key !== ' ' || !this.#keyOpenedPreview) return;
    this.#keyOpenedPreview = false;
    if ((e.target as Element).closest?.('dialog.eureka__preview-modal')) e.preventDefault();
  }

  #onKeyDown(e: KeyboardEvent): void {
    const target = e.target as HTMLElement;
    if (!e.repeat) this.#keyOpenedPreview = false; // a new press: the key that opened a preview has come up
    if (target.closest('dialog.eureka__modal')) {
      if (e.key === 'Escape') e.stopPropagation(); // our dialogs own their keys; Escape is native, and ours alone: a host dialog around the browser must not hear it too (05 KEY-B5a)
      else if (e.repeat && (e.key === ' ' || e.key === 'Enter') && target.closest('dialog.eureka__preview-modal')) e.preventDefault(); // a held key acts once: it does not shut the preview it opened (05 KEY-B12)
      return;
    }
    if (e.repeat && (e.key === ' ' || e.key === 'Enter') && target.closest('tr[data-path], a[data-action="expand"]')) { e.preventDefault(); return; } // nor reopen one it shut, nor choose or tick again and again
    if (e.key === ' ' && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && this.#config.quickPreview && target.matches('a[data-action="expand"]')) { // Space on the Expand link activates it, as on a button (05 KEY-B12)
      e.preventDefault(); e.stopPropagation();
      if (this.#openPreview(target.dataset.path ?? target.closest<HTMLElement>('tr[data-path]')?.dataset.path)) this.#keyOpenedPreview = true;
      return;
    }
    if (target.closest('.eureka__context-menu')) { this.#onMenuKeyDown(e); return; }
    const row = target.closest<HTMLTableRowElement>('tr[data-path]');
    const toolbar = target.closest<HTMLElement>('[data-row-actions]');
    if (toolbar && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) { // KEY-B2 (APG toolbar)
      const controls = Array.from(toolbar.querySelectorAll<HTMLElement>('a, button')).filter((c) => !c.hasAttribute('disabled'));
      const i = controls.indexOf(target);
      if (e.key === 'ArrowLeft' && i === 0 && row) { e.preventDefault(); row.focus(); return; } // back to the row, like moving to the previous cell
      const next = e.key === 'Home' ? controls[0] : e.key === 'End' ? controls[controls.length - 1] : controls[(i + (e.key === 'ArrowRight' ? 1 : controls.length - 1)) % controls.length];
      if (next) { e.preventDefault(); for (const c of controls) c.tabIndex = c === next ? 0 : -1; next.focus(); }
      return;
    }
    if (row && target === row && e.key === 'ArrowRight' && !MENU_MODES.has(this.#store.getState().view.mode)) { // into the row's actions, like moving to the next cell (KEY-B2); tiles have no inline toolbar, so ArrowRight moves across (KEY-B1a)
      const first = row.querySelector<HTMLElement>('[data-row-actions] a, [data-row-actions] button');
      if (first) { e.preventDefault(); first.focus(); }
      return;
    }
    if (e.key === 'Escape' && !e.isComposing && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && this.#clearFocusedFilter(target)) { e.preventDefault(); e.stopPropagation(); return; } // 05 KEY-B5a
    const treeItem = target.matches(TREE_ITEM);
    if (treeItem && this.#onTreeKeyDown(e, target)) return; // 05 KEY-B13
    if (!row && !toolbar && this.#pageListing(e, target)) return; // the Page keys, Home and End outside the rows page the listing body (05 KEY-B1b)
    const inTextField = target.matches(TEXT_FIELD);
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    const state = this.#store.getState();
    const m = this.#keymap.match(e, { inRow: !!row, inTextField, isMac, chooseMode: state.view.chooseMode });
    if (!m) { if (treeItem) this.#treeTypeAhead(e, target); return; } // a bound key ("/", "?") stays the instance's
    const item = this.#fileAt(row?.dataset.path);
    const folder = row?.dataset.kind === 'folder' ? this.#folderAt(row.dataset.path) : undefined; // a subfolder item (02 HTML-62)
    const rows = this.#rows();
    const index = row ? rows.indexOf(row) : -1;
    const tiles = MENU_MODES.has(state.view.mode); // items laid out in two dimensions (KEY-B1a)
    let handled = true;
    switch (m.binding.action) {
      case 'toggleSourcePanel': this.#togglePanel(); break;
      case 'setView': { const mode = m.arg as ViewMode | undefined; if (mode && (mode !== 'masonry' || this.#config.allowMasonry)) this.#store.dispatch({ type: 'view/setMode', mode }); else handled = false; break; }
      case 'setSource': { const s = state.sources.all.find((x) => String(x.id) === m.arg); if (s) void this.navigate(s.id, '/'); else handled = false; break; }
      case 'upload': if (this.#can('upload')) this.#pickFiles(); else handled = false; break;
      case 'createDirectory': this.#openDialog('createDirectory', undefined, target); break;
      case 'showShortcuts': this.#openDialog('shortcuts', undefined, target); break;
      case 'createFile': { const h = this.#config.handlers.createFile; const r = h?.(state.listing.source ?? '', state.listing.path); if (r?.onClick) r.onClick(state.listing.source ?? '', state.listing.path); else if (r?.href) window.open(r.href, r.target ?? '_self'); else handled = false; break; }
      case 'focusFilter': { const f = this.#filterInput(); if (f) { f.focus(); f.select(); } else handled = false; break; }
      case 'goToFolder': { const f = this.querySelector<HTMLInputElement>('input[name="eureka__goto"]'); if (f) { f.focus(); f.select(); } else handled = false; break; } // 05 KEY-B6a
      case 'refresh': if (state.listing.source !== null) void this.#refresh(true); else handled = false; break; // 05 KEY-B6b
      case 'sortAscending': this.#setSort(undefined, 'ascending'); break;
      case 'sortDescending': this.#setSort(undefined, 'descending'); break;
      case 'sortBy': if (m.arg) this.#setSort(m.arg as SortBy); else handled = false; break;
      case 'chooseSingle': this.#store.dispatch({ type: 'view/setChooseMode', mode: 'single' }); break;
      case 'chooseMultiple': if (this.#config.allowChooseMultiple) this.#store.dispatch({ type: 'view/setChooseMode', mode: 'multiple' }); else handled = false; break;
      case 'invertSelection': if (state.view.chooseMode === 'multiple') this.#store.dispatch({ type: 'selection/invert' }); else handled = false; break;
      case 'deselectAll':
        // nothing checked: the key is not ours, so a host dialog around the browser can close on it (05 KEY-B5a)
        if (state.dialog || (e.key === 'Escape' && (state.view.filter || inTextField)) || !(state.selection.checked.length || state.selection.inverted)) { handled = false; break; }
        this.#store.dispatch({ type: 'selection/clear' }); break;
      // row scope
      case 'chooseItem': if (item && target === row) { if (state.view.chooseMode === 'single') this.#store.dispatch({ type: 'selection/select', path: item.path }); this.#choose([item]); } else if (folder && target === row && state.listing.source !== null) void this.navigate(state.listing.source, folder.path); else handled = false; break; // Enter opens a folder (05 KEY-B7)
      case 'expandItem': // 05 KEY-B10
        if (!item) handled = false;
        else if (this.#config.quickPreview) { if (this.#openPreview(item.path)) this.#keyOpenedPreview = true; }
        else { const name = this.#ids.item('row', item.filename); window.open(item.absoluteURL, name.startsWith('_') ? `e${name}` : name); } // the row's named context (HTML-68): a repeat Expand reuses the tab, which `noopener` would prevent
        break;
      case 'openContextMenu': if (row && item && MENU_MODES.has(state.view.mode)) this.#openContextMenu(row); else handled = false; break;
      case 'toggleAnimation': if (item?.animated) this.#toggleAnimation(item.path); else handled = false; break;
      case 'downloadItem': { const link = item && this.#config.allowDownload ? row?.querySelector<HTMLAnchorElement>('a[data-action="download"]') : null; if (link) link.click(); else handled = false; break; }
      case 'deleteItem': if ((item ?? folder) && (target === row || !!toolbar)) this.#requestDelete([(item ?? folder)!.path], row); else handled = false; break;
      case 'renameItem': if (item ?? folder) this.#openDialog('rename', (item ?? folder)!.path, row ?? target); else handled = false; break;
      case 'moveItem': case 'copyItem': if ((item ?? folder) && this.#can('move')) this.#openDialog(m.binding.action === 'copyItem' ? 'copy' : 'move', undefined, row ?? target, [(item ?? folder)!.path]); else handled = false; break; // 05 KEY-23a/b
      case 'toggleItemChecked':
        if (item && target === row && state.view.chooseMode === 'single') this.#store.dispatch({ type: 'selection/select', path: state.selection.selected === item.path ? null : item.path }); // Space selects in single mode (STATE-11)
        else if (item && target === row && state.view.chooseMode === 'multiple') this.#store.dispatch({ type: 'selection/toggle', path: item.path, checked: !(state.selection.inverted !== state.selection.checked.includes(item.path)) });
        else handled = false; break;
      case 'nextRow': handled = this.#focusRow(tiles && row ? this.#tileNeighbour(row, rows, 'down') : rows[index + 1]); break;
      case 'previousRow': handled = this.#focusRow(tiles && row ? this.#tileNeighbour(row, rows, 'up') : rows[index - 1]); break;
      case 'itemRight': handled = tiles && !!row && target === row && this.#focusRow(this.#tileNeighbour(row, rows, 'right')); break;
      case 'itemLeft': handled = tiles && !!row && target === row && this.#focusRow(this.#tileNeighbour(row, rows, 'left')); break;
      case 'firstRow': handled = this.#focusEdge(rows, 'first'); break;
      case 'lastRow': handled = this.#focusEdge(rows, 'last'); break;
      case 'pageDown': handled = this.#pageRows(row, rows, index, 1); break; // 05 KEY-B1b
      case 'pageUp': handled = this.#pageRows(row, rows, index, -1); break;
      default: { const host = hostIdOf(m.binding.action); handled = host !== null && !!row && (target === row || !!toolbar) && this.#runHostAction(host, row.dataset.path); } // 05 KEY-A1a
    }
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }

  /**
   * The tile drawn next to `from` in a direction (05 KEY-B1a). Thumb, grid and masonry lay rows out in two dimensions, and
   * masonry's column fallback runs DOM order down a column, so neighbours come from the drawn boxes, not the DOM index.
   * Up/down take the nearest tile overlapping this one's column, then the one most nearly centred on it; left/right take
   * the nearest column, then the tile whose middle is closest to this one's, so moving across a masonry layout lands at the
   * same height. Nothing further counts (the bottom of a masonry column, the short last row of a grid): at an edge the
   * arrow does nothing, as in the ARIA grid pattern.
   */
  #tileNeighbour(from: HTMLTableRowElement, rows: HTMLTableRowElement[], dir: 'up' | 'down' | 'left' | 'right'): HTMLTableRowElement | undefined {
    const a = from.getBoundingClientRect();
    const midX = (r: DOMRect) => (r.left + r.right) / 2;
    const midY = (r: DOMRect) => (r.top + r.bottom) / 2;
    const slack = 1; // sub-pixel layout
    let best: HTMLTableRowElement | undefined;
    let bestScore = [Infinity, Infinity];
    for (const row of rows) {
      if (row === from) continue;
      const b = row.getBoundingClientRect();
      if (!b.width && !b.height) continue; // not laid out
      const vertical = dir === 'down' || dir === 'up';
      const gap = dir === 'down' ? b.top - a.bottom : dir === 'up' ? a.top - b.bottom : dir === 'right' ? b.left - a.right : a.left - b.right;
      if (gap < -slack) continue; // not on that side
      if (vertical && !(b.left < a.right - slack && b.right > a.left + slack)) continue; // another column
      if (!vertical && Math.abs(midY(b) - midY(a)) > Math.max(a.height, b.height)) continue; // another row
      const score = [Math.round(gap), vertical ? Math.abs(midX(b) - midX(a)) : Math.abs(midY(b) - midY(a))];
      if (score[0]! < bestScore[0]! || (score[0] === bestScore[0] && score[1]! < bestScore[1]!)) { best = row; bestScore = score; }
    }
    return best;
  }

  /** Home/End (05 KEY-B1): the first or last item, which in a windowed listing may need its block rendered first (10 PERF-12c). */
  #focusEdge(rows: HTMLTableRowElement[], edge: 'first' | 'last'): boolean {
    if (!this.#windower.active) return this.#focusRow(edge === 'first' ? rows[0] : rows[rows.length - 1]);
    const items = selectVisibleItems(this.#store.getState());
    const item = edge === 'first' ? items[0] : items[items.length - 1];
    if (!item) return false;
    const row = this.#rowFor(item.path);
    if (row) return this.#focusRow(row);
    this.#revealRow(item.path, true);
    return true;
  }

  /** Render a row that may be outside the window, then focus it or just scroll it into view (10 PERF-12c). */
  #revealRow(path: string, focus: boolean): void {
    this.#winReveal = path;
    if (focus) this.#store.dispatch({ type: 'selection/focus', path });
    this.#focusNext = () => {
      const row = this.#rowFor(path);
      if (row) { this.#winReveal = null; row.scrollIntoView({ block: 'nearest' }); }
      return focus ? row : null;
    };
    this.#queueRender();
  }

  #focusRow(row: HTMLTableRowElement | undefined): boolean {
    if (!row) return false;
    row.focus();
    row.scrollIntoView({ block: 'nearest' });
    this.#revealFocused = true;
    this.#queueRender();
    return true;
  }

  /**
   * Page Down and Page Up on a row (05 KEY-B1b): focus moves by one page of the listing's scroller, the lines of the focused
   * row's pitch that fit it times the items on its line (one in table and list), and the listing scrolls the distance the
   * focus moved, so the focused item keeps its place on screen and what was under it is the next page. At the first or last
   * item nothing moves. In a windowed listing the target's block is rendered first (10 PERF-12c).
   */
  #pageRows(row: HTMLTableRowElement | null, rows: HTMLTableRowElement[], index: number, dir: 1 | -1): boolean {
    if (!row || index < 0) return false;
    const items = selectVisibleItems(this.#store.getState());
    const at = items.findIndex((i) => i.path === row.dataset.path);
    if (at < 0) return false;
    const a = row.getBoundingClientRect();
    const top = (r: HTMLTableRowElement) => r.getBoundingClientRect().top;
    const slack = 1; // sub-pixel layout
    let first = index, last = index; // the focused row's line, among the drawn rows
    while (first > 0 && Math.abs(top(rows[first - 1]!) - a.top) <= slack) first--;
    while (last < rows.length - 1 && Math.abs(top(rows[last + 1]!) - a.top) <= slack) last++;
    const neighbour = rows[last + 1] ?? rows[first - 1];
    const pitch = Math.max(1, neighbour ? Math.abs(top(neighbour) - a.top) : a.height); // one line, the gap between lines included
    const scroller = scrollerOf(row);
    const page = scroller ? scroller.clientHeight : window.innerHeight;
    const to = Math.max(0, Math.min(items.length - 1, at + dir * Math.max(1, Math.floor(page / pitch)) * (last - first + 1)));
    if (to === at) return true;
    const path = items[to]!.path;
    const settle = (next: HTMLTableRowElement) => {
      next.focus({ preventScroll: true });
      const delta = next.getBoundingClientRect().top - a.top;
      if (scroller) scroller.scrollTop += delta; else window.scrollBy(0, delta);
      next.scrollIntoView({ block: 'nearest' }); // a row that was off screen before the move is at least brought on
      this.#revealFocused = true;
      this.#queueRender();
    };
    const next = this.#rowFor(path);
    if (next) { settle(next); return true; }
    this.#winReveal = path; // outside the window: its block is rendered first (10 PERF-12c)
    this.#store.dispatch({ type: 'selection/focus', path });
    this.#focusNext = () => { const r = this.#rowFor(path); if (r) { this.#winReveal = null; settle(r); } return null; };
    this.#queueRender();
    return true;
  }

  /**
   * Page Up, Page Down, Home and End from the rest of the instance (the toolbar, the filter, the heading) page the listing body
   * while it scrolls on its own (05 KEY-B1b; 04 LAY-12): in the wide frame the page does not scroll, so these are the keys that
   * page the listing from outside it. Left to the browser: a text field's or a select's own use of Home and End and a select's
   * of the Page keys, a part that scrolls on its own (the tree), and every key while the page or a host's box around the
   * instance is what scrolls the listing.
   */
  #pageListing(e: KeyboardEvent, target: HTMLElement): boolean {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return false;
    const paging = e.key === 'PageUp' || e.key === 'PageDown';
    if (!paging && e.key !== 'Home' && e.key !== 'End') return false;
    const body = this.querySelector<HTMLElement>('.eureka__table > tbody');
    const s = body && scrollerOf(body);
    if (!s || !this.contains(s)) return false;
    if (target.matches(paging ? 'select, textarea, [contenteditable=""], [contenteditable="true"]' : TEXT_FIELD)) return false;
    for (let el: HTMLElement | null = target; el && el !== this; el = el.parentElement) if (el !== s && /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return false;
    e.preventDefault();
    if (e.key === 'Home') s.scrollTop = 0;
    else if (e.key === 'End') s.scrollTop = s.scrollHeight;
    else s.scrollBy({ top: (e.key === 'PageDown' ? 1 : -1) * s.clientHeight });
    return true;
  }

  /** 04 LAY-15a: rows keep clear of the stuck choose bar by its measured block size (WCAG 2.4.11). */
  #observeChooseBar(): void {
    const bar = this.querySelector<HTMLElement>(':scope > .eureka > .eureka__choose-bar');
    if (bar === this.#chooseBar) return;
    this.#chooseBar = bar;
    this.#chooseBarObserver ??= new ResizeObserver(() => {
      const b = this.#chooseBar;
      if (b) this.style.setProperty('--eureka-choose-bar-block-size', `${Math.ceil(b.getBoundingClientRect().height)}px`);
    });
    this.#chooseBarObserver.disconnect();
    if (bar) this.#chooseBarObserver.observe(bar);
    else this.style.setProperty('--eureka-choose-bar-block-size', '0px'); // no bar (no choose or close callback): rows need no room below them
  }

  // ---- drag and drop, paste (HTML-34, Level 2) -----------------------------------------
  #canDrop(): boolean { return this.#can('upload') && this.#config.doDragNDrop && !this.#store.getState().pending.uploading; }
  #hasFiles(dt: DataTransfer | null): boolean { return !!dt && Array.from(dt.types ?? []).includes('Files'); }
  #onDrag(e: DragEvent): void {
    if (this.#onRowDrag(e)) return;
    if (!this.#canDrop() || !this.#hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    this.#setDragging(true);
  }
  #onDrop(e: DragEvent): void {
    if (this.#onRowDrop(e)) return;
    if (!this.#canDrop() || !this.#hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    this.#setDragging(false);
    void this.#upload(Array.from(e.dataTransfer?.files ?? []));
  }
  // ---- dragging rows onto folders (02 HTML-91b, Level 2): a pointer shortcut for Move to… / Copy to… ------------------------
  #onRowDragStart(e: DragEvent): void {
    const row = (e.target as Element).closest?.<HTMLTableRowElement>('tr[data-path][draggable="true"]');
    if (!row?.dataset.path || !e.dataTransfer || !this.#can('move')) return;
    const state = this.#store.getState();
    const path = row.dataset.path;
    // a checked row carries every chosen item (multiple mode); any other row itself
    const paths = state.view.chooseMode === 'multiple' && selectIsChecked(state, path) ? selectChosen(state).map((f) => f.path) : [path];
    e.dataTransfer.clearData(); // an image inside the row would otherwise offer itself (and Files) to the drop
    e.dataTransfer.setData(MOVE_TYPE, JSON.stringify({ source: state.listing.source, paths }));
    e.dataTransfer.effectAllowed = 'copyMove';
    this.#dragPaths = paths;
  }
  /** The folder a dragged row is over, when it can receive the rows: a tree folder or a folder row. */
  #dropFolder(e: DragEvent): { el: HTMLElement; cd: string } | null {
    if (!this.#dragPaths || !Array.from(e.dataTransfer?.types ?? []).includes(MOVE_TYPE)) return null;
    const t = e.target as Element;
    const link = t.closest?.<HTMLElement>('.eureka__tree-link[data-cd]');
    const folderRow = link ? null : t.closest?.<HTMLElement>('tr[data-kind="folder"][data-path]');
    const el = link ?? folderRow;
    const cd = link?.dataset.cd ?? folderRow?.dataset.path;
    if (!el || cd === undefined || transferProblem(this.#dragPaths, cd) !== null) return null;
    return { el, cd };
  }
  #setDropTarget(el: HTMLElement | null): void {
    if (this.#dropTarget === el) return;
    this.#dropTarget?.classList.remove('eureka__drop-target');
    this.#dropTarget = el;
    el?.classList.add('eureka__drop-target');
  }
  #endRowDrag(): void { this.#dragPaths = null; this.#setDropTarget(null); }
  /** dragenter/dragover of a row drag: accept only over a folder that can receive it; Option (Alt) copies, as in Finder. */
  #onRowDrag(e: DragEvent): boolean {
    if (!this.#dragPaths) return false;
    const target = this.#dropFolder(e);
    this.#setDropTarget(target?.el ?? null);
    if (target) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = e.altKey ? 'copy' : 'move'; }
    return true;
  }
  #onRowDrop(e: DragEvent): boolean {
    if (!this.#dragPaths) return false;
    const target = this.#dropFolder(e);
    const paths = this.#dragPaths;
    this.#endRowDrag();
    if (target) { e.preventDefault(); void this.#transfer(paths, target.cd, e.altKey); }
    return true;
  }

  #onPaste(e: ClipboardEvent): void {
    if (!this.#config.allowUploads) return;
    const files = Array.from(e.clipboardData?.files ?? []);
    if (!files.length) return;
    if ((e.target as HTMLElement).matches?.(TEXT_FIELD) && !e.clipboardData?.types.every((t) => t === 'Files')) return;
    e.preventDefault();
    const stamp = Date.now();
    void this.#upload(files.map((f, i) => (/^(image|file)\.\w+$/i.test(f.name) ? new File([f], `paste-image.${stamp}${files.length > 1 ? `-${i + 1}` : ''}.${f.name.split('.').pop()}`, { type: f.type }) : f)));
  }
  #setDragging(on: boolean): void { if (this.#dragging !== on) { this.#dragging = on; this.#applyDragging(on); } }
  // ---- text thumbnails rendered in the worker (02 HTML-66c, thumbnails: 'client') -----------------------------
  // Only for text files the API gave no preview, only once they scroll into view, a few at a time, never when the
  // visitor asked for less data. The result is a small SVG blob, not a bitmap, so a long listing stays cheap.
  #observeTextPlaceholders(): void {
    const placeholders = this.querySelectorAll<HTMLElement>('.eureka__text-placeholder[data-text-path]');
    if (!placeholders.length || this.#config.thumbnails !== 'client' || typeof IntersectionObserver === 'undefined') return;
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData || matchMedia('(prefers-reduced-data: reduce)').matches) return;
    this.#thumbObserver ??= new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { this.#thumbObserver?.unobserve(e.target); void this.#renderTextThumbnail((e.target as HTMLElement).dataset.textPath ?? ''); }
    }, { root: this, rootMargin: '200px' });
    for (const p of placeholders) this.#thumbObserver.observe(p);
  }
  async #renderTextThumbnail(path: string): Promise<void> {
    if (!path || this.#textThumbs.has(path) || this.#thumbPending.has(path)) return;
    const item = this.#fileAt(path);
    if (!item) return;
    while (this.#thumbPending.size >= 4) await new Promise((r) => setTimeout(r, 50)); // concurrency cap
    this.#thumbPending.add(path);
    try {
      const { result } = await this.#engine.request({ type: 'textThumbnail', url: item.absoluteURL, filename: item.filename });
      const url = URL.createObjectURL(new Blob([result.svg], { type: 'image/svg+xml' }));
      this.#textThumbs.set(path, url);
      this.#queueRender();
    } catch { /* binary, cross-origin without CORS, or a fetch error: the icon stays */ }
    finally { this.#thumbPending.delete(path); }
  }

  // ---- animated media (02 HTML-66b): still until played; the markup declares the state, this applies it ----
  #toggleAnimation(path: string): void {
    if (this.#playing.has(path)) this.#playing.delete(path); else this.#playing.add(path);
    this.#render();
  }
  #syncAnimations(): void {
    // SVG in an <object>: pause or unpause SMIL and CSS animations in the (same-origin) document. Cross-origin documents cannot be
    // reached and play according to their own prefers-reduced-motion rule.
    for (const obj of this.querySelectorAll<HTMLObjectElement>('object.eureka__media-object')) {
      const apply = () => {
        const doc = obj.contentDocument; const root = doc?.documentElement as (SVGSVGElement & { pauseAnimations?(): void; unpauseAnimations?(): void }) | null | undefined;
        if (!doc || !root) return;
        const playing = obj.dataset.playing === 'true';
        const existing: Element | null = doc.getElementById('eureka-pause');
        if (playing) { root.unpauseAnimations?.(); existing?.remove(); }
        else { root.pauseAnimations?.(); if (!existing) { const style = doc.createElementNS('http://www.w3.org/2000/svg', 'style'); style.id = 'eureka-pause'; style.textContent = '* { animation-play-state: paused !important; }'; root.append(style); } }
      };
      if (!this.#mediaBound.has(obj)) { this.#mediaBound.add(obj); obj.addEventListener('load', apply); }
      apply();
    }
    // Raster animations (GIF, APNG, WebP): a canvas snapshot of the current frame stands in while paused.
    for (const wrap of this.querySelectorAll<HTMLElement>('.eureka__media-animated')) {
      const img = wrap.querySelector('img'); const canvas = wrap.querySelector('canvas');
      if (!img || !canvas || canvas.dataset.drawn) continue;
      const draw = () => { if (!img.naturalWidth) return; canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; canvas.getContext('2d')?.drawImage(img, 0, 0); canvas.dataset.drawn = 'true'; };
      if (img.complete) draw(); else if (!this.#mediaBound.has(img)) { this.#mediaBound.add(img); img.addEventListener('load', draw, { once: true }); }
    }
  }

  // ---- context menu (02 HTML-71, 05 KEY-29): a manual popover anchored to the row ---------------
  #menu(): HTMLElement | null { return this.querySelector<HTMLElement>(`#${CSS.escape(this.#ids.id('context-menu'))}`); }
  #rowFor(path: string | null): HTMLTableRowElement | null { return path === null ? null : Array.from(this.#rows()).find((r) => r.dataset.path === path) ?? null; }
  #menuItems(): HTMLElement[] { return Array.from(this.#menu()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []); }

  #onContextMenu(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    if (target.closest('.eureka__context-menu') || target.matches(TEXT_FIELD)) return;
    const row = target.closest<HTMLTableRowElement>('tr[data-path]');
    if (!row || !this.#fileAt(row.dataset.path)) return;
    if (!MENU_MODES.has(this.#store.getState().view.mode)) return; // table and list show the toolbar on the row; the native menu stays
    e.preventDefault();
    row.focus();
    this.#openContextMenu(row, { x: e.clientX, y: e.clientY });
  }

  #openContextMenu(row: HTMLTableRowElement, origin: { x: number; y: number; align?: 'start' | 'end' } | null = null): void {
    if (this.#contextTarget === row.dataset.path && this.#menu()?.matches(':popover-open')) return;
    this.#closeContextMenu(false);
    this.#contextTarget = row.dataset.path ?? null;
    this.#contextOrigin = origin;
    this.#render();
    const menu = this.#menu();
    if (!menu || typeof menu.showPopover !== 'function') { this.#contextTarget = null; return; }
    // A pointer-opened menu sits at the pointer, like a native one; a keyboard-opened menu anchors to its row (CSS anchor
    // positioning), or is placed under the row's start where the engine cannot anchor.
    const place = (x: number, y: number) => {
      menu.classList.add('eureka__context-menu--placed');
      menu.style.left = `${x}px`; menu.style.top = `${y}px`;
    };
    const rect = row.getBoundingClientRect();
    if (origin) place(origin.x, origin.y);
    else if (!CSS.supports('anchor-name', '--eureka-context-row')) place(rect.left + 16, rect.bottom);
    menu.showPopover();
    if (menu.classList.contains('eureka__context-menu--placed')) { // keep it inside the viewport now that it has a size
      const m = menu.getBoundingClientRect();
      if (origin?.align === 'end') menu.style.left = `${origin.x - m.width}px`; // a menu button: hang from its end edge
      const x = Math.max(8, Math.min(parseFloat(menu.style.left), window.innerWidth - m.width - 8));
      const y = Math.max(8, Math.min(parseFloat(menu.style.top), window.innerHeight - m.height - 8));
      menu.style.left = `${x}px`; menu.style.top = `${y}px`;
    }
    this.#menuItems()[0]?.focus();
    this.#contextDismiss = new AbortController();
    const signal = this.#contextDismiss.signal;
    document.addEventListener('pointerdown', (ev) => { if (!(ev.target instanceof Node) || !menu.contains(ev.target)) this.#closeContextMenu(false); }, { capture: true, signal });
    menu.addEventListener('toggle', (ev) => { if ((ev as ToggleEvent).newState === 'closed' && this.#contextTarget) this.#closeContextMenu(false); }, { signal });
    window.addEventListener('resize', () => this.#closeContextMenu(false), { signal });
  }

  #closeContextMenu(refocusRow: boolean): void {
    if (this.#contextTarget === null) return;
    const row = this.#rowFor(this.#contextTarget);
    const menu = this.#menu();
    this.#contextDismiss?.abort(); this.#contextDismiss = null;
    this.#contextTarget = null; this.#contextOrigin = null;
    if (menu?.matches(':popover-open')) menu.hidePopover();
    this.#render();
    if (refocusRow) row?.focus();
  }

  #onMenuKeyDown(e: KeyboardEvent): void {
    const items = this.#menuItems();
    const target = e.target as HTMLElement;
    const i = items.indexOf(target);
    const go = (n: number) => { e.preventDefault(); items[(n + items.length) % items.length]?.focus(); };
    switch (e.key) {
      case 'ArrowDown': go(i + 1); return;
      case 'ArrowUp': go(i - 1); return;
      case 'Home': go(0); return;
      case 'End': go(items.length - 1); return;
      case 'Escape': e.preventDefault(); e.stopPropagation(); this.#closeContextMenu(true); return;
      case 'Tab': e.preventDefault(); this.#closeContextMenu(true); return;
      case ' ': if (target instanceof HTMLAnchorElement) { e.preventDefault(); target.click(); } return; // buttons activate on Space natively
      default: {
        if (e.key.length !== 1 || e.altKey || e.ctrlKey || e.metaKey) return;
        const letter = e.key.toLowerCase();
        const order = [...items.slice(i + 1), ...items.slice(0, i + 1)];
        const hit = order.find((el) => (el.querySelector('.eureka__menuitem-label')?.textContent ?? el.textContent ?? '').trim().toLowerCase().startsWith(letter));
        if (hit) { e.preventDefault(); hit.focus(); }
      }
    }
  }

  #setKeyboard(on: boolean): void { if (this.#keyboard !== on) { this.#keyboard = on; this.#applyKeyboard(); } }
  #applyKeyboard(): void { const root = this.#root(); if (!root) return; if (this.#keyboard) root.setAttribute('data-keyboard', 'true'); else root.removeAttribute('data-keyboard'); }
  #applyDragging(on: boolean): void {
    this.#root()?.classList.toggle('eureka__dragover', on);
    this.querySelector('.eureka__drop-area')?.classList.toggle('eureka__drop-area--active', on);
  }

  // ---- fullscreen (HTML-48) ---------------------------------------------------------------
  #fullscreenTarget(): HTMLElement { return this.closest<HTMLElement>('.eureka-root') ?? this; }
  #toggleFullscreen(on: boolean): void {
    const target = this.#fullscreenTarget();
    if (on) { if (target.requestFullscreen) target.requestFullscreen().catch(() => this.#store.dispatch({ type: 'view/setFullscreen', on: false })); }
    else if (document.fullscreenElement) void document.exitFullscreen();
  }
  #onFullscreenChange(): void {
    const on = !!document.fullscreenElement && this.#fullscreenTarget().contains(document.fullscreenElement);
    if (this.#store.getState().view.fullscreen !== on) this.#store.dispatch({ type: 'view/setFullscreen', on });
  }

  // ---- state helpers ----------------------------------------------------------------------
  #setSort(by?: SortBy, dir?: SortDir): void {
    this.#store.dispatch({ type: 'view/setSort', ...(by ? { by } : {}), ...(dir ? { dir } : {}) });
    const sort = this.#store.getState().view.sort;
    this.#announce(`${this.#t({ filename: 'name', dimensions: 'dimensions', fileSize: 'fileSize', editedOn: 'editedOn' }[sort.by])}, ${this.#t(sort.dir === 'ascending' ? 'sort.ascending' : 'sort.descending')}`);
  }
  #announceCount(): void { this.#announce(this.#t('listing.count', { n: selectVisibleFiles(this.#store.getState()).length })); }
  #openDialog(kind: DialogKind, target: string | undefined, opener: Element | null | undefined, targets?: string[]): void {
    if (kind === 'rename' && !this.#can('rename')) return;
    if (kind === 'move' || kind === 'copy') { if (!this.#can('move') || !targets?.length) return; this.#moveMissing = undefined; }
    if (kind === 'createDirectory' && !this.#can('createDirectory')) return;
    if (kind === 'crop' && !(this.#config.allowCrop && this.#can('upload'))) return; // a crop is saved as an upload (01 CON-04)
    if (opener?.closest('.eureka__context-menu')) opener = this.#rowFor(this.#contextTarget) ?? opener; // the menu closes; focus returns to its row
    this.#dialogOpener = opener ?? document.activeElement;
    this.#store.dispatch({ type: 'dialog/open', kind, ...(target !== undefined ? { target } : {}), ...(targets ? { targets } : {}) });
  }
  #notify(message: string, kind: 'info' | 'danger' = 'info', { sticky = false, learnMore, id }: { sticky?: boolean; learnMore?: string; id?: string } = {}): string | undefined {
    const before = new Set(this.#store.getState().notifications.map((n) => n.id));
    this.#store.dispatch({ type: 'notification/push', message, kind, sticky, ...(learnMore ? { learnMore } : {}), ...(id ? { id } : {}) });
    const added = this.#store.getState().notifications.find((n) => !before.has(n.id));
    if (added && !sticky) { const t = setTimeout(() => { this.#timers.delete(t); this.#store.dispatch({ type: 'notification/dismiss', id: added.id }); }, AUTO_DISMISS_MS); this.#timers.add(t); }
    return added?.id;
  }
  #dismiss(id: string): void {
    if (id === 'welcome') markWelcomed(this.#storage, this.#config.storagePrefix);
    this.#store.dispatch({ type: 'notification/dismiss', id });
  }
  #fail(message: string, err: unknown): void {
    this.#notify(message, 'danger', { sticky: true });
    this.dispatchEvent(new CustomEvent('eureka-error', { detail: { message, cause: err }, bubbles: true }));
  }
  #pickFiles(): void {
    if (!this.#can('upload')) return;
    const existing = this.querySelector<HTMLInputElement>('input[name="eureka__uploadFiles"]');
    if (existing) { existing.click(); return; }
    const input = document.createElement('input');
    input.type = 'file'; input.multiple = true;
    const state = this.#store.getState();
    const accept = state.sources.all.find((s) => String(s.id) === String(state.listing.source))?.accept; // the source's file types (01 CON-04a)
    if (accept?.length) input.accept = accept.join(',');
    input.addEventListener('change', () => void this.#upload(Array.from(input.files ?? [])), { once: true });
    input.click();
  }
  #zipRequest(source: SourceId, cd: string, names: string[]): { url: string } {
    const base = (this.#config.endpoints.api ?? this.#config.basePath).replace(/\/+$/, '');
    return { url: `${base}/media/attachments/${encodeURIComponent(String(source))}`, ...{ cd, names } };
  }

  #choose(items?: FileEntry[]): void {
    if (!this.#config.allowChoose) return;
    const state = this.#store.getState();
    const chosen = items ?? selectChosen(state);
    if (!chosen.length) return;
    const payload: FileEntry | FileEntry[] = state.view.chooseMode === 'multiple' && !items ? chosen : (chosen.length === 1 ? chosen[0]! : chosen);
    this.dispatchEvent(new CustomEvent('eureka-choose', { detail: { items: chosen }, bubbles: true }));
    this.#config.callbacks.choose?.(payload);
  }
  #close(): void {
    this.dispatchEvent(new CustomEvent('eureka-close', { bubbles: true }));
    this.#config.callbacks.close?.();
  }

  // ---- effects: loading ----------------------------------------------------------------------
  /** Open or close the source panel. Closing it hides whatever has focus inside it, so focus goes to the toggle that brings it back (05 KEY-B6). */
  #togglePanel(): void {
    const active = document.activeElement;
    if (this.#store.getState().view.panelOpen && active && this.querySelector('.eureka__pathbrowser')?.contains(active)) this.#focusNext ??= () => this.querySelector<HTMLElement>('.eureka__panel-toggle');
    this.#store.dispatch({ type: 'view/togglePanel' });
  }
  #can(kind: MutationKind): boolean { return selectCan(this.#store.getState())[kind]; }
  /** A 403 on a mutation: the backend is read-only after all (11 MS-09). Re-read the sources so their capabilities, and the controls, follow. */
  #refusedMutation(err: unknown): void { if ((err as { status?: number })?.status === 403) void this.#loadSources(); }
  /** Fetch eureka-filter.js once; it registers the compiler on import, after which the listing re-renders (10 PERF-29). */
  #loadFilterParser(): Promise<void> {
    if (getFilterCompiler()) return Promise.resolve();
    this.#filterChunk ??= (async () => {
      const url = this.#config.endpoints.filter ?? new URL('./eureka-filter.js', import.meta.url).href; // a non-literal import stays a real network import in the bundle
      const mod = (await import(/* @vite-ignore */ url)) as { compileFilter: FilterCompiler };
      setFilterCompiler(mod.compileFilter); // in this bundle's registry: the chunk has its own copy of core
      this.#queueRender();
    })().catch((err) => { this.#filterChunk = null; this.#fail(errorMessage(err), err); });
    return this.#filterChunk;
  }
  async #loadSources(): Promise<void> {
    try {
      const { result } = await this.#engine.request({ type: 'listSources' });
      this.#store.dispatch({ type: 'sources/loaded', sources: result });
    } catch (err) { this.#store.dispatch({ type: 'sources/failed', error: errorMessage(err) }); this.#fail(errorMessage(err), err); }
  }
  async #loadTree(source: SourceId): Promise<void> {
    this.#store.dispatch({ type: 'tree/loading' });
    try {
      const { result } = await this.#engine.request({ type: 'listTree', source, depth: this.#config.treeDepth });
      this.#store.dispatch({ type: 'tree/loaded', source, nodes: result });
      await this.#ensureTreePath(source, this.#store.getState().listing.path);
    } catch (err) { this.#fail(errorMessage(err), err); }
  }
  /** Fetch the children of one node that the server cut off (11 MS-43); a no-op when loaded, and the same fetch when already in flight. */
  #loadBranch(source: SourceId, cd: string): Promise<void> {
    const key = `${String(source)}:${cd}`;
    const node = findTreeNode(this.#store.getState().tree.bySource[String(source)] ?? [], cd);
    if (!node || node.children) return Promise.resolve();
    const inFlight = this.#branchesLoading.get(key);
    if (inFlight) return inFlight;
    const load = (async () => {
      try {
        const { result } = await this.#engine.request({ type: 'listTree', source, cd, depth: this.#config.treeDepth });
        this.#store.dispatch({ type: 'tree/branchLoaded', source, cd, nodes: result });
      } catch (err) { this.#fail(errorMessage(err), err); } finally { this.#branchesLoading.delete(key); }
    })();
    this.#branchesLoading.set(key, load);
    return load;
  }
  /**
   * Go to folder (02 HTML-11a): walk the typed path through the tree, fetching cut-off branches on the way (11 MS-43), and
   * navigate there with focus left in the field; a path that names no folder is an info notification, not an error.
   */
  async #goTo(text: string): Promise<void> {
    const source = this.#store.getState().listing.source;
    if (source === null) return;
    if (!this.#store.getState().tree.bySource[String(source)]) await this.#loadTree(source);
    const tree = () => this.#store.getState().tree.bySource[String(source)] ?? [];
    let res = resolveGotoPath(tree(), text);
    while (res.status === 'unloaded') {
      await this.#loadBranch(source, res.at);
      if (!findTreeNode(tree(), res.at)?.children) { res = { status: 'missing', path: normalizeGotoPath(text) }; break; } // the fetch failed (and said so)
      res = resolveGotoPath(tree(), text);
    }
    if (this.#gotoNotice) { this.#store.dispatch({ type: 'notification/dismiss', id: this.#gotoNotice }); this.#gotoNotice = null; }
    if (res.status === 'missing') {
      const name = this.#store.getState().sources.all.find((s) => String(s.id) === String(source))?.name ?? String(source);
      this.#gotoNotice = this.#notify(this.#t('goto.notFound', { path: res.path, source: name })) ?? null;
      return;
    }
    this.#gotoText = res.path;
    this.#goingTo = true;
    try { await this.navigate(source, res.path); } finally { this.#goingTo = false; }
  }
  /** Fetch cut-off branches along `parent` so the completion list reaches one level below it; stops at a folder that does not exist. */
  async #loadGotoBranch(parent: string): Promise<void> {
    const source = this.#store.getState().listing.source;
    if (source === null) return;
    for (let i = 0; i < 32; i++) {
      const nodes = this.#store.getState().tree.bySource[String(source)] ?? [];
      const res = resolveGotoPath(nodes, parent);
      const at = res.status === 'unloaded' ? res.at : res.status === 'found' && res.path !== '/' && !findTreeNode(nodes, res.path)?.children ? res.path : null;
      if (at === null) return;
      await this.#loadBranch(source, at);
      if (!findTreeNode(this.#store.getState().tree.bySource[String(source)] ?? [], at)?.children) return; // the fetch failed (and said so)
    }
  }
  /** Load every cut-off node along `path` so the tree shows the branch to the current directory. */
  async #ensureTreePath(source: SourceId, path: string): Promise<void> {
    const p = normalizePath(path);
    if (p === '/') return;
    const segs = p.split('/');
    for (let i = 0; i < segs.length; i++) {
      const at = segs.slice(0, i + 1).join('/');
      const node = findTreeNode(this.#store.getState().tree.bySource[String(source)] ?? [], at);
      if (!node) return;
      if (!node.children) await this.#loadBranch(source, at);
    }
  }
  async #loadDirectory(source: SourceId, path: string): Promise<void> {
    const p = normalizePath(path);
    this.#winReveal = null;
    this.#store.dispatch({ type: 'directory/navigate', source, path: p });
    const requestId = this.#store.getState().listing.requestId;
    this.dispatchEvent(new CustomEvent('eureka-navigate', { detail: { source, path: p }, bubbles: true }));
    try {
      const { result } = await this.#engine.request({ type: 'listDirectory', source, path: p });
      if (this.#store.getState().listing.requestId !== requestId) return; // superseded (STATE-20)
      this.#store.dispatch({ type: 'listing/loaded', source, path: p, entries: result.entries, records: result.records });
      this.#announceCount();
      void this.#ensureTreePath(source, p);
    } catch (err) {
      if (this.#store.getState().listing.requestId !== requestId) return;
      this.#store.dispatch({ type: 'listing/failed', error: this.#t('listing.failed', { cd: p, error: errorMessage(err) }) });
      this.#fail(this.#t('listing.failed', { cd: p, error: errorMessage(err) }), err);
    }
  }

  /**
   * Refresh in place (07 STATE-22): no navigate, so rows, filter, sort, focus and selection stay. `announce` (the button and its
   * shortcut) says so in the status region; `refresh()` and polling stay quiet, since nothing was asked for. After a failed load
   * it loads the folder again; while one runs or the folder is still loading it does nothing.
   */
  async #refresh(announce: boolean): Promise<void> {
    if (!this.#started) return;
    const l = this.#store.getState().listing;
    if (l.source === null || l.refreshing || l.status === 'loading' || l.status === 'idle') return;
    if (l.status === 'error') { await this.#loadDirectory(l.source, l.path); return; }
    const at = { source: l.source, path: l.path };
    this.#store.dispatch({ type: 'listing/refreshing' });
    try {
      const { result } = await this.#engine.request({ type: 'listDirectory', source: at.source, path: at.path });
      if (!this.#stillHere(at)) return; // navigated meanwhile: that navigation's listing wins (STATE-20)
      // A focused row the new listing lacks hands focus to the row that took its place, as after a delete (05 KEY-B3, KEY-B6b).
      const active = document.activeElement;
      const row = active instanceof Element && this.contains(active) ? active.closest<HTMLTableRowElement>('tbody > tr[data-path]') : null;
      const index = row ? this.#rows().indexOf(row) : -1;
      this.#store.dispatch({ type: 'listing/loaded', source: at.source, path: at.path, entries: result.entries, records: result.records });
      if (row && index >= 0 && !result.entries.some((x) => x.path === row.dataset.path)) {
        this.#focusNext = () => { const rows = this.#rows(); return rows[Math.min(index, rows.length - 1)] ?? this.querySelector<HTMLElement>('.eureka__empty-row [role="status"]'); };
      }
      if (announce) this.#announce(`${this.#t('refresh.done', { cd: at.path })} ${this.#t('listing.count', { n: selectVisibleFiles(this.#store.getState()).length })}`);
      void this.#ensureTreePath(at.source, at.path);
    } catch (err) {
      if (!this.#stillHere(at)) return;
      this.#store.dispatch({ type: 'listing/refreshFailed' });
      this.#fail(this.#t('listing.failed', { cd: at.path, error: errorMessage(err) }), err);
    }
  }

  // ---- location in the URL (07 STATE-53) -----------------------------------------------------
  /** `?source=&path=` (the Level 0 GET, 03 NOJS-32b) and a row-id fragment, or null when the URL names no location. */
  #locationFromUrl(fallbackSource: SourceId | undefined): { source: SourceId; path: string } | null {
    const url = new URL(location.href);
    const hash = decodeURIComponent(url.hash.slice(1));
    this.#urlItem = hash.startsWith(this.#ids.id('row__')) ? hash : null;
    const source = url.searchParams.get('source');
    const path = url.searchParams.get('path');
    if (source === null && path === null) return null;
    return { source: (source !== null && source !== '' ? this.#sourceId(source) : fallbackSource) as SourceId, path: normalizePath(path ?? '/') };
  }
  /** A linked item becomes the focused row once its listing is in (scrolled to, and focused unless focus is elsewhere). */
  #applyUrlItem(): void {
    const id = this.#urlItem;
    const l = this.#store.getState().listing;
    if (id === null || (l.status !== 'ready' && l.status !== 'error')) return;
    this.#urlItem = null;
    // from the items, not the DOM: in a windowed listing the linked row may not be rendered yet (10 PERF-12c)
    const item = l.status === 'ready' ? selectVisibleItems(this.#store.getState()).find((it) => this.#ids.item('row', basename(it.path)) === id) : undefined;
    const path = item?.path;
    if (!path) return;
    this.#store.dispatch({ type: 'selection/focus', path });
    const active = document.activeElement;
    this.#revealRow(path, !active || active === document.body || this.contains(active));
  }
  /** Writes the location: a new folder pushes once its listing has arrived; the first location and focus moves replace (debounced). */
  #syncUrl(): void {
    const s = this.#store.getState();
    const l = s.listing;
    if (l.source === null || this.#urlItem !== null || (l.status !== 'ready' && l.status !== 'error')) return;
    const where = `${l.source}||${l.path}`;
    const url = new URL(location.href);
    url.searchParams.set('source', String(l.source));
    if (l.path === '/') url.searchParams.delete('path'); else url.searchParams.set('path', l.path);
    const rowId = s.selection.focused ? this.#rowFor(s.selection.focused)?.id : undefined;
    if (rowId) url.hash = rowId;
    else if (decodeURIComponent(url.hash.slice(1)).startsWith(this.#ids.id('row__'))) url.hash = '';
    const push = this.#urlWhere !== null && where !== this.#urlWhere;
    this.#urlWhere = where;
    const write = (fn: 'pushState' | 'replaceState') => { if (url.href !== location.href) { try { history[fn]({ eureka: where }, '', url); } catch { /* the browser's rate limit on history calls */ } } };
    if (this.#urlTimer) { clearTimeout(this.#urlTimer); this.#urlTimer = null; }
    if (push) write('pushState');
    else if (url.href !== location.href) this.#urlTimer = setTimeout(() => { this.#urlTimer = null; write('replaceState'); }, 250);
  }
  /** Back and Forward: go to the entry's folder without pushing, then restore its focused item. */
  async #onPopState(): Promise<void> {
    if (!this.#started) return;
    if (this.#urlTimer) { clearTimeout(this.#urlTimer); this.#urlTimer = null; }
    const l = this.#store.getState().listing;
    const loc = this.#locationFromUrl(l.source ?? undefined) ?? { source: l.source as SourceId, path: '/' };
    this.#urlWhere = `${loc.source}||${loc.path}`;
    if (String(loc.source) !== String(l.source) || loc.path !== l.path) await this.navigate(loc.source, loc.path);
    else this.#queueRender();
  }

  // ---- effects: mutations -------------------------------------------------------------------
  #current(): { source: SourceId; path: string } | null { const l = this.#store.getState().listing; return l.source === null ? null : { source: l.source, path: l.path }; }
  #stillHere(at: { source: SourceId; path: string }): boolean { const l = this.#store.getState().listing; return String(l.source) === String(at.source) && l.path === at.path; }

  async #upload(files: File[]): Promise<void> {
    const at = this.#current();
    if (!files.length || !at || !this.#can('upload')) return;
    this.#store.dispatch({ type: 'items/uploading', files: files.map((f) => f.name) });
    try {
      const { result } = await this.#engine.request({ type: 'upload', source: at.source, path: at.path, files });
      if (!this.#stillHere(at)) { this.#store.dispatch({ type: 'items/uploadFailed', error: 'moved' }); return; }
      this.#store.dispatch({ type: 'items/uploaded', entries: result.entries });
      this.#store.dispatch({ type: 'listing/records', records: result.records });
      this.#notify(this.#t('uploaded.nFiles', { n: files.length, cd: at.path }));
    } catch (err) {
      this.#store.dispatch({ type: 'items/uploadFailed', error: errorMessage(err) });
      this.#fail(this.#t('upload.failed', { error: errorMessage(err) }), err);
      this.#refusedMutation(err);
    }
  }

  #requestDelete(paths: string[], opener: Element | null | undefined): void {
    if (!this.#can('delete') || !paths.length) return;
    if (this.#config.confirmBeforeDelete) { this.#openDialog('confirmDelete', paths.length === 1 ? paths[0] : undefined, opener); return; }
    void this.#delete(paths);
  }
  async #delete(paths: string[]): Promise<void> {
    const at = this.#current();
    if (!at || !paths.length) return;
    const state = this.#store.getState();
    const visible = selectVisibleFiles(state);
    const gone = new Set(paths);
    const firstIndex = visible.findIndex((f) => gone.has(f.path));
    const names = paths.map((p) => basename(p));
    const previous = state.listing.entries;
    const focusWasInside = this.contains(document.activeElement);
    this.#store.dispatch({ type: 'items/deleting', paths });
    try {
      const { result } = await this.#engine.request({ type: 'delete', source: at.source, paths, ...(paths.length > 1 ? { cd: at.path } : {}) });
      this.#store.dispatch({ type: 'items/deleted', paths, ...(this.#stillHere(at) ? { entries: result.entries } : {}) });
      if (this.#stillHere(at)) this.#store.dispatch({ type: 'listing/records', records: result.records });
      this.#notify(paths.length === 1 ? this.#t('deleted.item', { filename: names[0] }) : this.#t('deleted.nItems', { n: paths.length }));
      if (focusWasInside && firstIndex >= 0) this.#focusNext = () => { const rows = this.#rows(); return rows[Math.min(firstIndex, rows.length - 1)] ?? this.querySelector<HTMLElement>('.eureka__empty-row [role="status"]'); };
      this.#queueRender();
    } catch (err) {
      this.#store.dispatch({ type: 'items/deleteFailed', paths, entries: previous, error: errorMessage(err) });
      this.#fail(this.#t('delete.failed', { filename: names.join(', '), error: errorMessage(err) }), err);
      this.#refusedMutation(err);
    }
  }

  async #rename(path: string, name: string): Promise<void> {
    const at = this.#current();
    if (!at || !this.#can('rename')) return;
    const to = joinPath(at.path, name);
    this.#store.dispatch({ type: 'items/renaming', path });
    try {
      const { result } = await this.#engine.request({ type: 'rename', source: at.source, path, name });
      this.#store.dispatch({ type: 'items/renamed', from: path, to, entries: result.entries });
      this.#store.dispatch({ type: 'listing/records', records: result.records });
      this.#notify(this.#t('renamed.item', { from: basename(path), to: name }));
      this.#winReveal = to; // the renamed row may sort outside the window (10 PERF-12c)
      this.#focusNext = () => this.#rows().find((r) => r.dataset.path === to) ?? null; // KEY-B4
    } catch (err) {
      this.#store.dispatch({ type: 'items/renameFailed', error: errorMessage(err) });
      this.#fail(this.#t('rename.failed', { filename: basename(path), error: errorMessage(err) }), err);
      this.#refusedMutation(err);
    }
  }

  /**
   * Move to… / Copy to… submitted (02 HTML-91a): resolve the typed folder as Go to folder does, fetching cut-off branches;
   * an unknown folder keeps the dialog open with the reason in the field's label.
   */
  async #submitMove(form: HTMLFormElement): Promise<void> {
    const d = this.#store.getState().dialog;
    const at = this.#current();
    if (!d || (d.kind !== 'move' && d.kind !== 'copy') || !at) return;
    const paths = d.targets ?? (d.target ? [d.target] : []);
    const text = (new FormData(form).get('eureka__move-to') as string | null) ?? d.input ?? '';
    if (transferProblem(paths, text) !== null) return;
    const tree = () => this.#store.getState().tree.bySource[String(at.source)] ?? [];
    if (!this.#store.getState().tree.bySource[String(at.source)]) await this.#loadTree(at.source);
    let res = resolveGotoPath(tree(), text);
    while (res.status === 'unloaded') {
      await this.#loadBranch(at.source, res.at);
      if (!findTreeNode(tree(), res.at)?.children) { res = { status: 'missing', path: normalizeGotoPath(text) }; break; }
      res = resolveGotoPath(tree(), text);
    }
    if (res.status === 'missing') { this.#moveMissing = text; this.#render(); this.querySelector<HTMLInputElement>('input[name="eureka__move-to"]')?.focus(); return; }
    if (transferProblem(paths, res.path) !== null) return;
    await this.#transfer(paths, res.path, d.kind === 'copy');
  }

  /**
   * Move or copy items of the current listing into the folder `to` (11 MS-06a), one request each in listing order, stopping
   * at the first failure. A sidecar whose video goes too is left to the server (MS-06b). Focus follows 05 KEY-B3a; the
   * outcome is a notification, a failure an alert, after which the listing is fetched again to show what happened.
   */
  async #transfer(paths: string[], to: string, copy: boolean): Promise<void> {
    const at = this.#current();
    if (!at || !paths.length || !this.#can('move')) return;
    const state = this.#store.getState();
    const entries = state.listing.entries;
    const order = new Map(this.#rows().map((r, i) => [r.dataset.path ?? '', i]));
    const sorted = [...paths].sort((a, b) => (order.get(a) ?? Infinity) - (order.get(b) ?? Infinity));
    const videos = new Set(sorted.map((p) => basename(p)));
    const going = sorted.filter((p) => { const e = entries.find((x) => x.path === p); return !(e?.captionFor && videos.has(e.captionFor)); }); // travels with its video
    const withCaptions = going.some((p) => sidecarsOf(entries, basename(p), { exclusive: !copy }).length > 0);
    const rows = this.#rows();
    const firstIndex = rows.findIndex((r) => r.dataset.path !== undefined && paths.includes(r.dataset.path));
    const focusInListing = (!!document.activeElement?.closest?.('tbody') && this.contains(document.activeElement)) || !!state.dialog; // a drag from elsewhere leaves focus alone
    const folder = normalizeGotoPath(to);
    this.#store.dispatch({ type: 'items/moving', paths: going, to: folder, copy });
    const done: string[] = [];
    let last: { entries: Entry[]; records: Record<string, DisplayRecord> } | null = null;
    for (const path of going) {
      try {
        const { result } = await this.#engine.request({ type: 'move', source: at.source, path, to: folder, copy });
        done.push(path); last = result;
      } catch (err) {
        const rest = going.filter((p) => !done.includes(p));
        if (done.length) this.#store.dispatch({ type: 'items/moved', paths: done, to: folder, copy, ...(last && this.#stillHere(at) ? { entries: last.entries } : {}) });
        this.#store.dispatch({ type: 'items/moveFailed', paths: rest, error: errorMessage(err) });
        this.#store.dispatch({ type: 'dialog/close' });
        const name = basename(path);
        const reason = (err as { status?: number })?.status === 409 ? this.#t('move.exists', { name, folder }) : errorMessage(err);
        this.#fail(this.#t(copy ? 'copy.failed' : 'move.failed', { filename: name, error: reason }), err);
        this.#refusedMutation(err);
        void this.#reloadListing(at);
        return;
      }
    }
    const here = this.#stillHere(at);
    this.#store.dispatch({ type: 'items/moved', paths: done, to: folder, copy, ...(last && here ? { entries: last.entries } : {}) });
    if (last && here) this.#store.dispatch({ type: 'listing/records', records: last.records });
    const item = paths.length === 1 ? basename(paths[0]!) : this.#t('listing.count', { n: paths.length });
    const message = this.#t(copy ? 'copied.item' : 'moved.item', { item, folder });
    this.#notify(withCaptions ? this.#t('moved.withCaptions', { message }) : message);
    if (!copy && focusInListing && firstIndex >= 0) this.#focusNext = () => { const r = this.#rows(); return r[Math.min(firstIndex, r.length - 1)] ?? this.querySelector<HTMLElement>('.eureka__empty-row [role="status"]'); }; // KEY-B3a
    this.#queueRender();
  }

  /** Fetch the current listing again without leaving it (selection and dialog kept), after a partial failure. */
  async #reloadListing(at: { source: SourceId; path: string }): Promise<void> {
    try {
      const { result } = await this.#engine.request({ type: 'listDirectory', source: at.source, path: at.path });
      if (this.#stillHere(at)) this.#store.dispatch({ type: 'listing/loaded', source: at.source, path: at.path, entries: result.entries, records: result.records });
    } catch { /* the failure was already reported */ }
  }

  async #createDirectory(name: string): Promise<void> {
    const at = this.#current();
    if (!at || !this.#can('createDirectory')) return;
    const path = joinPath(at.path, name);
    try {
      await this.#engine.request({ type: 'createDirectory', source: at.source, path });
      this.#store.dispatch({ type: 'directory/created', path });
      this.#notify(this.#t('created.directory', { name }));
    } catch (err) {
      this.#refusedMutation(err); this.#fail(this.#t('directory.createFailed', { error: errorMessage(err) }), err); }
  }

  async #crop(form: HTMLFormElement): Promise<void> {
    const item = this.#fileAt(form.dataset.path);
    const at = this.#current();
    if (!item || !at) return;
    const fd = new FormData(form);
    const num = (k: string) => Number(fd.get(k) ?? 0);
    const saveAs = String(fd.get('saveAs') ?? item.filename).trim() || item.filename;
    const ext = saveAs.split('.').pop()?.toLowerCase();
    const mimeType = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
    try {
      const { result } = await this.#engine.request({ type: 'crop', url: item.absoluteURL, crop: { x: num('x'), y: num('y'), width: num('width'), height: num('height') }, mimeType });
      this.#store.dispatch({ type: 'dialog/close' });
      await this.#upload([new File([result], saveAs, { type: mimeType })]);
    } catch (err) { this.#fail(this.#t('crop.failed', { filename: item.filename, error: errorMessage(err) }), err); }
  }
}

/** Register the element under `tag` (default "eureka-browser") unless something already did. */
export function define(tag = 'eureka-browser'): typeof EurekaBrowser {
  if (!customElements.get(tag)) customElements.define(tag, EurekaBrowser);
  return EurekaBrowser;
}

export type { EurekaEvent, FileEntry, PartialConfig, SourceId, State, ViewMode };
