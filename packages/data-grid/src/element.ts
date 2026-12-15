// <a11y-table>: enhances a server-rendered <table> in place. The server's rows stay the row nodes; sorting moves them,
// filtering and paging detach and reattach them, and only rows the server never sent (a later page in server mode)
// are created, with the same render functions the server used. Table mode keeps the native table; the `interactive`
// attribute turns on the WAI-ARIA data grid pattern on the same DOM.
import { DEFAULT_PAGE_SIZE, formatCellFull, isActions, isQueryParam, isRedacted, nextDir, normalizeColumn, pageSizeOptions, paramName, parseCell, parsePageSizes, parseQuery, queryParams, toggleDetail, toggleExpanded } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { BLOCK_ROWS, RowWindow, type Anchor } from './window.js';
import { BlockSource } from './blocks.js';
import { cellContent, countText, discloseIn, num, renderDetailRow, renderFacetControls, renderGroupControls, renderRow, rowsText, statusText, type CellOptions, type GroupRender } from './render.js';
import { chordLabel, keyshortcuts, matchesChord } from './keys.js';
import type { Action, Aggregate, Cell, Column, ColumnType, Engine, Query, QueryDefaults, Row, Selection, View } from './types.js';

interface Source { query(q: Query): Promise<View> | View }

/** Server-side mode: the endpoint answers the same Query -> View the engines do; the browser holds one page. */
class RemoteSource implements Source {
  constructor(private readonly src: string) {}
  async query(q: Query): Promise<View> {
    const url = new URL(this.src, location.href);
    for (const [k, v] of queryParams(q)) url.searchParams.set(k, v);
    if (q.facets) url.searchParams.set('facets', '1');
    const res = await fetch(url, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`a11y-table: ${res.status} from ${url}`);
    return (await res.json()) as View;
  }
}

const INTERACTIVE = 'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';
/** The controls inside a row that rows mode (GRID-56d) moves along: never the row itself. */
const ROW_CONTROLS = 'button, a[href], input:not([type="hidden"]), select, textarea';
/** Where typing belongs to the field: no row shortcut and no menu key fires there (05 KEY-A3). */
const TEXT_FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]):not([type=reset]), textarea, select, [contenteditable=""], [contenteditable="true"]';
/** The drawer's breakpoint (GRID-27a): the frame's release point (GRID-94), as the stylesheet's reflow query has it. */
const DRAWER_MEDIA = '(max-width: 48em), (max-height: 34em)';
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const chordsOf = (form: HTMLFormElement): string[] => form.dataset.keys?.split(/\s+/).filter(Boolean) ?? [];
/** The text that names the row in an action's name: the visually hidden part of its button ("EXC-0004"). */
const actionContext = (form: HTMLFormElement | undefined): string => form?.querySelector('button .visually-hidden')?.textContent?.trim() ?? '';
/** The text of a node without its visually hidden parts (a link's "(opens in its own tab)"). */
function visibleText(node: Node): string {
  if (node instanceof Element && node.classList.contains('visually-hidden')) return '';
  if (!node.hasChildNodes()) return node.textContent ?? '';
  return [...node.childNodes].map(visibleText).join('');
}
/** A cell's own text: the base of a `<ruby>` without its reading, else the visible text content. */
function cellText(td: HTMLTableCellElement): string {
  const ruby = td.querySelector('ruby');
  if (!ruby) return visibleText(td).trim();
  return [...ruby.childNodes].filter((n) => !(n instanceof Element && (n.tagName === 'RT' || n.tagName === 'RP'))).map(visibleText).join('').trim();
}
/** An action as its rendered form holds it: the button's label without the row context, the URL, the method and the hidden fields. */
function actionFromForm(form: HTMLFormElement): Action {
  const button = form.querySelector('button');
  const label = button ? [...button.childNodes].filter((n) => !(n instanceof Element && (n.classList.contains('visually-hidden') || n.tagName === 'KBD'))).map((n) => n.textContent ?? '').join('').trim() : '';
  const fields: Record<string, string> = {};
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type="hidden"]')) fields[input.name] = input.value;
  const a: Action = { label, action: form.getAttribute('action') ?? '', method: form.getAttribute('method')?.toLowerCase() === 'get' ? 'get' : 'post', fields };
  const keys = chordsOf(form); if (keys.length) a.keys = keys;
  if (form.dataset.primary !== undefined) a.primary = true;
  if (button?.classList.contains('dangerous')) a.dangerous = true;
  return a;
}
/** A header's `data-format` (GRID-51a): JSON `Intl.DateTimeFormat` options; anything else is no format. */
function parseFormat(json: string): Intl.DateTimeFormatOptions | undefined {
  try { const o: unknown = JSON.parse(json); return o && typeof o === 'object' && !Array.isArray(o) ? o as Intl.DateTimeFormatOptions : undefined; } catch { return undefined; }
}
/** What a failed change asked for, for its message (GRID-96): "the sorted view", "the filtered view", "the grouped view", "page 3", else "the view". */
function failureText(patch: Partial<Query>): string {
  const what = 'sort' in patch ? 'the sorted view' : 'filter' in patch || 'filters' in patch ? 'the filtered view' : 'groupBy' in patch ? 'the grouped view' : 'page' in patch && !('pageSize' in patch) && !('expanded' in patch) ? `page ${num(patch.page!)}` : 'the view';
  return `Couldn't load ${what}.`;
}
const mark = (name: string) => performance.mark(`a11y-table:${name}:start`);
const measure = (name: string) => { performance.mark(`a11y-table:${name}:end`); performance.measure(`a11y-table:${name}`, `a11y-table:${name}:start`, `a11y-table:${name}:end`); };

export class A11yTable extends HTMLElement {
  static observedAttributes = ['interactive', 'rows', 'menu-button'];
  #table!: HTMLTableElement;
  #tbody!: HTMLTableSectionElement;
  #columns: Column[] = [];
  /** Ids of the redacted columns: their value is never held here, whatever arrives. */
  #redacted: string[] = [];
  #warnedRedacted = false;
  #count = 0;
  #query!: Query;
  #view: View | null = null;
  #source!: Source;
  #engine: Engine | null = null;
  #rowNodes = new Map<string, HTMLTableRowElement>();
  /** Group rows, by key; `data-sig` records what they were drawn from, since aggregates and state change under them. */
  #groupNodes = new Map<string, HTMLTableRowElement>();
  #status!: HTMLElement;
  #form: HTMLFormElement | null = null;
  #groupBox: HTMLElement | null = null;
  #facetBox: HTMLElement | null = null;
  #nextAnnouncement: string | null = null;
  /** The message drawn after the status region when the source failed (GRID-96), with its Try again button, and what the button runs. */
  #error: HTMLParagraphElement | null = null;
  #errorText: Text | null = null;
  #retry: (() => void) | null = null;
  /** Where focus was when the failure was drawn, for the moment the message leaves while its button has focus. */
  #errorFocus: Element | null = null;
  #pageText: HTMLElement | null = null;
  #prev: HTMLButtonElement | null = null;
  #next: HTMLButtonElement | null = null;
  #sizeSelect: HTMLSelectElement | null = null;
  #filterInput: HTMLInputElement | null = null;
  #locale = 'en-US';
  /** The grid's name (the `name` attribute): prefixes its query parameters and control ids so several grids share a page. */
  #name: string | undefined;
  /** What the URL does not say: the own-tab setting's default (the `new-tabs` attribute). */
  #defaults: QueryDefaults = {};
  /** The own-tab setting the rows were last drawn with; a change repaints the link cells that follow it. */
  #lastTabs = false;
  #scroller: HTMLElement | null = null;
  /** What was last drawn, as far as the frame's scroll goes: a new sort, filter, grouping, page or size starts at the top (GRID-94). */
  #lastViewKey = '';
  // windowing (the `windowing` attribute): only blocks of rows near the viewport are in the DOM once a view has more rows than the threshold
  #window: RowWindow | null = null;
  #threshold = Infinity;
  #winAnchor: Anchor | null = null;
  #winFrame = 0;
  #winReplans = 0;
  #lastRendered: View | null = null;
  /** The first view when built from the table's rows (GRID-62a): their nodes record no signature from it, so the first fetched view repaints none of them. */
  #markupView: View | null = null;
  /** The rows of that first view when they seed a continuous scroll's cache (GRID-69a): the same, by row, until the server's block replaces them. */
  #markupRows = new WeakSet<Row>();
  /** A continuous scroll over a `src` dataset (`windowing="src"`, GRID-69a): the status region should say the rows on screen once the window has settled (after a Page key, Home or End). */
  #rangeWanted = false;
  /** A grid-mode move to a row whose block is still on its way (GRID-69a): made when it arrives. */
  #pendingMove: { row: number; col: number; focus: boolean | FocusOptions; view: View } | null = null;
  /** The message drawn is about a block of rows, not a view: it leaves when the plan no longer wants a failed block, and comes back when it does. */
  #blockError = false;
  /** Try again was pressed for a block: a failure right after it is announced again. */
  #blockRetry = false;
  #spacerNodes: HTMLTableRowElement[] = [];
  /** Each drawn or drawable row's position in the view (row id to index), for the current cell and the window's pins. */
  #indexOf = new Map<string, number>();
  /** A row the next draw must hold whatever the scroll position (one about to be focused). */
  #pin: number | null = null;
  /** The selection column (GRID-58), read from its header; its checkboxes and `#selected` are kept the same. */
  #select: Selection | null = null;
  // detail rows (GRID-59): one node per row whose detail is shown, under the row; `#detailSrc` records what each was drawn from
  #detailNodes = new Map<string, HTMLTableRowElement>();
  #detailSrc = new WeakMap<Element, string>();
  #detailContext: string | undefined;
  #lastDetails: string[] = [];
  // the filter panel (GRID-27): the head the toggle hides and shows; its state is remembered per grid in sessionStorage
  #panelEl: HTMLElement | null = null;
  #panelToggle: HTMLButtonElement | null = null;
  // the drawer (GRID-27a): with `panel="drawer"`, while the viewport is below the frame's release point the head is a modal drawer
  #drawerMedia: MediaQueryList | null = null;
  #drawerOpen = false;
  #drawerBar: HTMLElement | null = null;
  #drawerClose: HTMLButtonElement | null = null;
  #scrim: HTMLElement | null = null;
  #inerted: Element[] = [];
  // the row actions menu (GRID-56b): one popover for the grid, filled from the row it opens on
  #menu: HTMLElement | null = null;
  #menuRow: HTMLTableRowElement | null = null;
  #menuReturn: HTMLElement | null = null;
  #menuDismiss: AbortController | null = null;
  // rows mode (GRID-56d): the rows one tab stop, as the media browser's listing; off while grid mode is on
  #rows = false;
  // grid mode
  #grid = false;
  /** Row 0 is the header row, row k the view's row k-1, drawn or not; `detail` puts the current cell in that row's detail row. */
  #cur: { row: number; col: number; detail?: boolean } = { row: 0, col: 0 };
  #selected = new Set<string>();
  #editing: { td: HTMLTableCellElement; input: HTMLInputElement; previous: string; html: string } | null = null;
  #pending: Promise<void> = Promise.resolve();
  ready: Promise<void>;
  #resolveReady!: () => void;

  constructor() { super(); this.ready = new Promise<void>((r) => { this.#resolveReady = r; }); }

  get query(): Query { return this.#query; }
  get view(): View | null { return this.#view; }
  get selected(): string[] { return [...this.#selected]; }
  get engineName(): string { return this.#engine?.name ?? 'remote'; }

  /**
   * Re-run the current query and redraw: with `src`, a fresh fetch; with an engine, a re-sort and re-filter over the
   * rows as they are now. For a host that saved a change elsewhere, or after `updateRow` when the row should move.
   */
  refresh(): Promise<void> { return this.#run({}); }

  /**
   * Change a row from outside (a host's own edit dialog, a server answer): the given cells, links, actions, display
   * text and languages replace the row's, the engine is told, and the row is repainted in place with the same
   * markup the server used; it stays where it is until the next query or `refresh()`. A redacted column's value is
   * never taken, only its display text. Returns false for a row the grid does not have.
   */
  updateRow(id: string, patch: Partial<Pick<Row, 'cells' | 'links' | 'actions' | 'display' | 'lang' | 'detail'>>): boolean {
    const tr = this.#rowNodes.get(id);
    const current = this.#view?.rows.find((r) => r?.id === id && !r.group); // a sparse view (GRID-69a) has holes
    if (!tr && !current) return false;
    const cells = { ...(patch.cells ?? {}) };
    for (const rid of this.#redacted) delete cells[rid];
    for (const [columnId, value] of Object.entries(cells)) if (this.#columnById(columnId)) this.#engine?.update(id, columnId, value);
    const row = current ?? this.#rowFromDom(tr!);
    Object.assign(row.cells, cells);
    if (patch.links) row.links = { ...row.links, ...patch.links };
    if (patch.actions) row.actions = { ...row.actions, ...patch.actions };
    if (patch.display) row.display = { ...row.display, ...patch.display };
    if (patch.lang) row.lang = { ...row.lang, ...patch.lang };
    if (patch.detail !== undefined) row.detail = patch.detail;
    if (tr) { this.#repaintRow(tr, row); if (!this.#engine) tr.dataset.sig = JSON.stringify(row); }
    return true;
  }

  /** Redraw every cell of a row's node from the row, keeping the node (its focus, its selection, its position). */
  #repaintRow(tr: HTMLTableRowElement, row: Row): void {
    if (this.#editing?.td.parentElement === tr) this.#cancelEdit();
    for (const c of this.#columns) {
      const td = tr.querySelector<HTMLTableCellElement>(`td[data-column="${c.id}"]`);
      if (!td) continue;
      const v = row.cells[c.id] ?? null;
      if (c.type !== 'text' && c.type !== 'link' && !isRedacted(c) && !isActions(c) && v !== null) td.dataset.value = String(v); else delete td.dataset.value;
      const l = row.lang?.[c.id] ?? c.lang;
      if (l) td.setAttribute('lang', l); else td.removeAttribute('lang');
      td.innerHTML = this.#cellHtml(row, c);
    }
    this.#paintActions(tr);
    const d = this.#detailNodes.get(row.id);
    if (d?.isConnected && row.detail !== undefined && this.#detailSrc.get(d) !== row.detail) { d.cells[0]!.innerHTML = row.detail; this.#detailSrc.set(d, row.detail); if (this.#grid) this.#prepareGridRow(d); if (this.#rows) this.#prepareRowsRow(d); }
    if (this.#grid) { this.#prepareGridRow(tr); this.#settleCurrentCell(); }
    if (this.#rows) this.#prepareRowsRow(tr);
  }
  /** A cell's content as the row has it now: the detail toggle, when this is the first drawn column of a row with a detail, then the value. */
  #cellHtml(row: Row, c: Column): string { const o = this.#cellOptions(); return discloseIn(row, c, this.#columns, this.#locale, o) + cellContent(row, c, this.#locale, this.#columns, o); }

  /** What a row's markup depends on right now: the own-tab setting, the selection column and the selected rows. */
  #cellOptions(): CellOptions {
    const span = this.#columns.filter((c) => !(c.hidden && !isRedacted(c))).length + (this.#select ? 1 : 0);
    return { newTabs: this.#query.newTabs, name: this.#name, disclose: { control: 'button', query: this.#query, span, ...(this.#detailContext ? { context: this.#detailContext } : {}) }, ...(this.#select ? { select: this.#select, selected: this.#selected } : {}) };
  }
  /** Rows can be selected: the `selectable` attribute, or a selection column. */
  #selectable(): boolean { return this.hasAttribute('selectable') || !!this.#select; }
  /** Several rows at once: `multiselect`, or a selection column (checkboxes are many). */
  #multi(): boolean { return this.hasAttribute('multiselect') || !!this.#select; }
  /** The index of the first data cell in a row: 1 after a selection cell. */
  get #first(): number { return this.#select ? 1 : 0; }

  connectedCallback(): void {
    if (this.hasAttribute('data-ready')) return;
    this.#pending = this.#hydrate().catch((e) => { console.error(e); });
  }

  attributeChangedCallback(name: string): void {
    if (!this.hasAttribute('data-ready')) return;
    if (name === 'interactive') this.#setGridMode(this.hasAttribute('interactive'));
    else if (name === 'rows') this.#setRowsMode(this.hasAttribute('rows') && !this.#grid);
    else if (name === 'menu-button') { this.#closeMenu(false); for (const tr of this.#tbody.querySelectorAll<HTMLTableRowElement>('tr[data-id]:not([data-group])')) this.#paintActions(tr); } // the button comes or goes on every row
  }

  async #hydrate(): Promise<void> {
    mark('hydrate');
    const table = this.querySelector('table');
    if (!table?.tBodies[0]) throw new Error('a11y-table: no <table> with a <tbody> to enhance');
    this.#table = table; this.#tbody = table.tBodies[0];
    this.#scroller = table.closest<HTMLElement>('.a11y-table__scroll');
    const windowing = this.getAttribute('windowing');
    // `windowing="src"` with `src` and no rows block: one continuous scroll over the dataset, every view windowed (GRID-69a)
    const srcScroll = windowing === 'src' && this.hasAttribute('src') && !this.querySelector('script[type="application/json"][data-rows]');
    if (windowing !== null) {
      this.#threshold = srcScroll ? 0 : Number(windowing) || 300;
      this.#window = new RowWindow(this.#tbody);
      document.addEventListener('scroll', () => { if (this.#window?.active) { this.#winReplans = 0; this.#queueWindow(); } }, { capture: true, passive: true });
      let width = this.offsetWidth;
      new ResizeObserver(() => { const w = this.offsetWidth; if (w !== width && this.#window?.active) { width = w; this.#window.invalidate(); this.#winReplans = 0; this.#queueWindow(true); } }).observe(this);
    }
    this.#locale = this.getAttribute('locale') || document.documentElement.lang || 'en-US';
    this.#columns = [...table.querySelectorAll<HTMLTableCellElement>('thead th[data-column]')].map((th) => normalizeColumn({
      id: th.dataset.column!, label: th.textContent!.trim(), type: (th.dataset.type as ColumnType) || 'text',
      sortable: th.hasAttribute('data-sortable'), editable: th.hasAttribute('data-editable'), groupable: th.hasAttribute('data-groupable'),
      ...(th.dataset.aggregate ? { aggregate: th.dataset.aggregate as Aggregate } : {}), ...(th.dataset.facet ? { facet: th.dataset.facet as 'values' | 'range' } : {}),
      ...(th.dataset.lang ? { lang: th.dataset.lang } : {}), ...(th.dataset.sortBy ? { sortBy: th.dataset.sortBy } : {}), ...(th.dataset.ruby ? { ruby: th.dataset.ruby } : {}), ...(th.hasAttribute('data-hidden') ? { hidden: true } : {}),
      // a datetime header without a zone takes the element's, else the browser's; the server's renderer always writes one
      ...(th.dataset.type === 'datetime' ? { timeZone: th.dataset.timeZone || this.getAttribute('time-zone') || Intl.DateTimeFormat().resolvedOptions().timeZone } : {}), ...(th.dataset.context ? { context: th.dataset.context } : {}),
      ...(th.dataset.format ? { format: parseFormat(th.dataset.format) } : {}),
      ...(th.dataset.newTab !== undefined ? { newTab: th.dataset.newTab === 'blank' ? 'blank' : th.dataset.newTab === 'true' } : {})
    }));
    this.#redacted = this.#columns.filter(isRedacted).map((c) => c.id);
    const selectTh = table.querySelector<HTMLTableCellElement>('thead th[data-select]');
    if (selectTh) {
      this.#select = { name: selectTh.dataset.select!, ...(selectTh.dataset.selectForm ? { form: selectTh.dataset.selectForm } : {}), ...(selectTh.dataset.selectContext ? { context: selectTh.dataset.selectContext } : {}) };
      for (const input of this.#tbody.querySelectorAll<HTMLInputElement>('td.a11y-table__select input[type="checkbox"]:checked')) this.#selected.add(input.value);
    }
    const url = new URL(location.href);
    this.#name = this.getAttribute('name') || undefined;
    this.#defaults = { newTabs: this.hasAttribute('new-tabs') };
    const sizeAttr = this.getAttribute('page-size');
    const pageSize = sizeAttr === 'all' ? 0 : sizeAttr ? Number(sizeAttr) : DEFAULT_PAGE_SIZE;
    this.#query = parseQuery(url.searchParams, this.#columns, { pageSize, facets: !!this.querySelector('.a11y-table__facets'), name: this.#name, ...this.#defaults }); // facets only when there are controls to show them
    this.#lastTabs = this.#query.newTabs;
    this.#lastDetails = this.#query.details;
    this.#detailContext = table.dataset.detailContext || this.getAttribute('detail-context') || undefined;
    for (const tr of this.#tbody.rows) {
      if (tr.dataset.detailOf) { this.#detailNodes.set(tr.dataset.detailOf, tr); this.#detailSrc.set(tr, tr.cells[0]?.innerHTML ?? ''); }
      else if (tr.dataset.id && !tr.hasAttribute('data-group')) this.#rowNodes.set(tr.dataset.id, tr);
    }

    const src = this.getAttribute('src');
    const json = this.querySelector<HTMLScriptElement>('script[type="application/json"][data-rows]');
    const viewBlock = src && !json ? this.querySelector<HTMLScriptElement>('script[type="application/json"][data-view]') : null;
    let rows: Row[];
    if (json) rows = this.#scrub(JSON.parse(json.textContent || '[]') as Row[]);
    else rows = [...this.#tbody.rows].filter((tr) => !tr.hasAttribute('data-group')).map((tr) => this.#rowFromDom(tr));
    // with `src` the first view is the markup's unless the element is told to fetch it (GRID-62a)
    const first = src && !json && this.getAttribute('src-hydrate') !== 'fetch' ? this.#firstView(rows, viewBlock) : null;
    this.#count = Number(this.getAttribute('count')) || first?.count || rows.length;
    if (src && !json) {
      this.#source = srcScroll ? new BlockSource(new RemoteSource(src), (rows) => this.#scrub(rows)) : new RemoteSource(src);
    } else {
      this.#engine = await this.#createEngine(this.getAttribute('engine'));
      this.#engine.setData(rows, this.#columns);
      this.#source = this.#engine;
    }
    this.#enhanceControls();
    this.#setGridMode(this.hasAttribute('interactive'));
    this.#setRowsMode(this.hasAttribute('rows') && !this.#grid);
    // The server already drew this query; the first render only reconciles attributes (and, in server mode, nothing moves).
    try {
      // a continuous scroll (GRID-69a) starts at the page the server drew: the markup's first view seeds the cache at that page (GRID-62a), else the
      // block holding it is fetched; its first row is pinned, so the server's rows keep their nodes, and scrolled to
      const scroll = this.#source instanceof BlockSource ? this.#source : null;
      if (scroll && first) { if (first === this.#markupView) for (const r of first.rows) this.#markupRows.add(r); this.#view = scroll.seed(this.#query, first); }
      else this.#view = first ?? this.#scrubView(await this.#source.query(this.#query));
      const start = scroll ? first?.start ?? (this.#query.pageSize > 0 ? (this.#query.page - 1) * this.#query.pageSize : 0) : 0;
      if (start > 0) this.#pin = start;
      this.#render(this.#view, false);
      if (start > 0) this.#nodeAt(start + 1)?.scrollIntoView({ block: 'start' });
    } catch (e) {
      // a source that answers an error leaves the server's table as it is and says so (GRID-96); an engine's error is ours
      if (this.#engine) throw e;
      this.#fail("Couldn't load the table.", () => this.#run({}), e);
    }
    // the panel's remembered state, applied after the first render (a hydrating host sees the server's markup first) when the URL does not say
    if (this.#panelToggle && this.#query.panel && !url.searchParams.has(paramName('panel', this.#name)) && this.#storedPanel() === '0') { this.#query = { ...this.#query, panel: false }; this.#applyPanel(false); this.#writeUrl(); }
    this.#syncDrawer();
    measure('hydrate');
    this.setAttribute('data-ready', this.engineName);
    this.#resolveReady();
  }

  async #createEngine(name: string | null): Promise<Engine> {
    if (name === 'tanstack') { const m = await import('./engine-tanstack.js'); return new m.TanStackEngine(this.#locale); }
    return new VanillaEngine(this.#locale);
  }

  #rowFromDom(tr: HTMLTableRowElement): Row {
    const cells: Record<string, Cell> = {};
    let display: Record<string, string> | undefined, lang: Record<string, string> | undefined, links: Record<string, string> | undefined, actions: Record<string, Action[]> | undefined;
    for (const c of this.#columns) {
      const td = tr.querySelector<HTMLTableCellElement>(`td[data-column="${c.id}"]`);
      if (isRedacted(c)) { if (td) (display ??= {})[c.id] = cellText(td); continue; } // the text, never a value
      if (!td) { cells[c.id] = null; continue; } // a hidden column draws no cell: rows with hidden values must arrive as JSON
      if (isActions(c)) { cells[c.id] = null; (actions ??= {})[c.id] = [...td.querySelectorAll('form')].map(actionFromForm); continue; }
      if (c.type === 'link') { const a = td.querySelector('a[href]'); if (a) (links ??= {})[c.id] = a.getAttribute('href')!; }
      const raw = td.dataset.value;
      cells[c.id] = raw !== undefined ? (c.type === 'number' ? Number(raw) : raw) : cellText(td) || null;
      const l = td.getAttribute('lang');
      if (l && l !== c.lang) (lang ??= {})[c.id] = l;
    }
    const row: Row = { id: tr.dataset.id!, cells };
    const d = this.#detailNodes.get(row.id); // a shown detail row is the detail; a toggle without one says there is a detail the page did not send
    if (d) row.detail = this.#detailSrc.get(d) ?? d.cells[0]?.innerHTML ?? ''; else if (tr.querySelector('.a11y-table__disclose')) row.detail = '';
    if (display) row.display = display;
    if (lang) row.lang = lang;
    if (links) row.links = links;
    if (actions) row.actions = actions;
    return row;
  }

  /** Rows that arrive with a value for a redacted column lose it here, before anything stores or reads them; one warning. */
  #scrub(rows: Row[]): Row[] {
    if (!this.#redacted.length) return rows;
    let leaked = false;
    for (const r of rows) { if (!r) continue; for (const id of this.#redacted) if (r.cells && id in r.cells) { delete r.cells[id]; leaked = true; } } // a sparse view has holes
    if (leaked && !this.#warnedRedacted) { this.#warnedRedacted = true; console.warn(`a11y-table: rows arrived with a value for a redacted column (${this.#redacted.join(', ')}); dropped. The server should not send it.`); }
    return rows;
  }
  /** A view from a remote source may carry what the server should have left out. */
  #scrubView(view: View): View { if (this.#redacted.length && !this.#engine) this.#scrub(view.rows); return view; }
  /**
   * The first view from the server's markup (GRID-62a), so hydrating asks the server for nothing it already drew: the view block
   * when the page carries one (`script[data-view]`: the counts, the facets and, when it holds them, the rows), else the table's
   * rows with `aria-rowcount` and the first row's `aria-rowindex` for the counts. Null when the markup cannot carry the view (a
   * grouped view whose rows are not in the block: the group rows are not readable from the table), so it is fetched as before.
   */
  #firstView(rows: Row[], block: HTMLScriptElement | null): (View & { count?: number }) | null {
    const q = this.#query;
    let v: Partial<View> & { count?: number } = {};
    if (block) { try { v = JSON.parse(block.textContent || '{}') as typeof v; } catch (e) { console.error(e); return null; } }
    if (v.rows) {
      if (typeof v.visible !== 'number' || typeof v.pageCount !== 'number' || typeof v.page !== 'number') return null;
      return this.#scrubView({ ...v, rows: v.rows, total: v.total ?? v.visible, start: v.start ?? 0 } as View);
    }
    if (q.groupBy.length) return null;
    const rc = Number(this.#table.getAttribute('aria-rowcount'));
    const visible = v.visible ?? (rc > 1 ? rc - 1 : rows.length);
    const firstIndex = Number(this.#tbody.querySelector('tr[data-id]:not([data-group])')?.getAttribute('aria-rowindex'));
    const start = v.start ?? (firstIndex >= 2 ? firstIndex - 2 : 0);
    const pageCount = v.pageCount ?? (q.pageSize > 0 ? Math.max(1, Math.ceil(visible / q.pageSize)) : 1);
    const page = v.page ?? (q.pageSize > 0 ? Math.min(pageCount, Math.floor(start / q.pageSize) + 1) : 1);
    const view: View & { count?: number } = { rows, total: v.total ?? visible, visible, pageCount, page, start, ...(v.groupKeys ? { groupKeys: v.groupKeys } : {}), ...(v.facets ? { facets: v.facets } : {}), ...(v.count ? { count: v.count } : {}) };
    this.#markupView = view;
    return view;
  }

  // ---- controls ---------------------------------------------------------------
  #enhanceControls(): void {
    // sort links become buttons: same text, no navigation
    for (const th of this.#table.querySelectorAll<HTMLTableCellElement>('thead th[data-sortable]:not([data-hidden])')) { // a hidden column has no control
      const a = th.querySelector('a');
      if (isRedacted(this.#columnById(th.dataset.column!))) { th.removeAttribute('data-sortable'); if (a) a.replaceWith(...a.childNodes); continue; } // no sort control, whatever the header said
      const btn = document.createElement('button');
      btn.type = 'button'; btn.dataset.sort = th.dataset.column!; btn.textContent = (a ?? th).textContent!.trim();
      if (a) a.replaceWith(btn); else th.replaceChildren(btn);
    }
    // detail toggles become buttons with the same name and state: no navigation (GRID-59)
    for (const a of this.#tbody.querySelectorAll<HTMLAnchorElement>('a.a11y-table__disclose')) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'a11y-table__disclose'; btn.dataset.detail = a.closest('tr')?.dataset.id ?? '';
      for (const attr of ['aria-expanded', 'aria-controls']) { const v = a.getAttribute(attr); if (v !== null) btn.setAttribute(attr, v); }
      btn.replaceChildren(...a.childNodes); a.replaceWith(btn);
    }
    // the filter panel's toggle becomes a button with the same name and state (GRID-27)
    const toggle = this.querySelector<HTMLElement>('.a11y-table__paneltoggle');
    if (toggle) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = toggle.className; btn.dataset.panel = ''; // the same classes: an icon toggle stays one
      for (const attr of ['aria-expanded', 'aria-controls']) { const v = toggle.getAttribute(attr); if (v !== null) btn.setAttribute(attr, v); }
      btn.replaceChildren(...toggle.childNodes); toggle.replaceWith(btn); this.#panelToggle = btn;
      const id = btn.getAttribute('aria-controls');
      this.#panelEl = (id && document.getElementById(id)) || this.querySelector<HTMLElement>('.a11y-table__head');
      btn.addEventListener('click', () => { if (this.#inDrawer()) this.#setDrawer(!this.#drawerOpen); else void this.#togglePanel(!this.#query.panel); });
      if (this.getAttribute('panel') === 'drawer' && this.#panelEl) { this.#drawerMedia = matchMedia(DRAWER_MEDIA); this.#drawerMedia.addEventListener('change', () => this.#syncDrawer()); }
    }
    // row actions (GRID-56a): every actions cell gets its toolbar and menu button; the keys, the menu and the primary action are wired once
    for (const tr of this.#tbody.querySelectorAll<HTMLTableRowElement>('tr[data-id]:not([data-group])')) this.#paintActions(tr);
    this.#table.addEventListener('keydown', this.#onActionKeys);
    this.addEventListener('keydown', this.#onPageKeys); // after the table's own key handlers (GRID-94a)
    this.#table.addEventListener('focusout', this.#onFocusLost);
    this.#table.addEventListener('dblclick', this.#onDblclick);
    this.#table.addEventListener('contextmenu', this.#onContextMenu);
    // an action form submits as it would without script unless the host handles the event and prevents it
    this.#table.addEventListener('submit', (e) => {
      const form = (e.target as Element).closest<HTMLFormElement>('form.a11y-table__action');
      if (!form) return;
      const tr = form.closest('tr'), td = form.closest('td');
      const a = actionFromForm(form);
      const ok = this.dispatchEvent(new CustomEvent('a11y-table-action', { bubbles: true, cancelable: true, detail: { rowId: tr?.dataset.id, columnId: td?.dataset.column, ...a } }));
      if (!ok) e.preventDefault();
    });
    // a selection checkbox changed by hand: the selection follows it (GRID-58)
    this.#table.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (!this.#select || input.type !== 'checkbox' || !input.closest('td.a11y-table__select')) return;
      const tr = input.closest('tr'); if (tr) this.#setSelected(tr, input.checked);
    });
    // the host's form submits what the element holds as selected, drawn or not: a selected row filtered or paged out has no checkbox in the document
    if (this.#select) {
      const form = (this.#select.form ? document.getElementById(this.#select.form) : this.#table.closest('form')) as HTMLFormElement | null;
      form?.addEventListener('formdata', (e) => { const name = this.#select!.name; const present = new Set(e.formData.getAll(name)); for (const id of this.#selected) if (!present.has(id)) e.formData.append(name, id); });
    }
    this.#table.addEventListener('click', (e) => {
      const mb = (e.target as Element).closest<HTMLButtonElement>('button.a11y-table__menubutton');
      if (mb) { const tr = mb.closest('tr'); const r = mb.getBoundingClientRect(); if (tr) this.#openMenu(tr, { x: r.right, y: r.bottom + 4, align: 'end' }, mb); return; }
      const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-sort], button[data-toggle], button[data-detail]');
      if (!btn) return;
      e.preventDefault();
      if (btn.dataset.detail !== undefined) this.#toggleDetail(btn.dataset.detail, this.#grid ? 'cell' : 'button');
      else if (btn.dataset.toggle !== undefined) this.#toggleGroup(btn.dataset.toggle, 'button');
      else if (this.#columnById(btn.dataset.sort!)?.sortable) this.#run({ sort: { id: btn.dataset.sort!, dir: nextDir(this.#query.sort, btn.dataset.sort!) }, page: 1 });
    });
    // the filter form submits in place; keystrokes filter as they come; the group-by and facet controls apply on change
    const form = this.#form = this.querySelector<HTMLFormElement>('form.a11y-table__filter');
    if (form) {
      this.#filterInput = form.querySelector<HTMLInputElement>(`input[name="${paramName('q', this.#name)}"]`);
      form.querySelector('.a11y-table__search button[type="submit"], :scope > button[type="submit"]')?.remove(); // keystrokes filter now; Enter still submits in place
      form.addEventListener('submit', (e) => { e.preventDefault(); this.#run({ filter: this.#filterInput?.value ?? '', ...this.#fieldFilters(), page: 1 }); });
      this.#filterInput?.addEventListener('input', () => this.#run({ filter: this.#filterInput!.value, page: 1 }));
      this.#groupBox = form.querySelector('.a11y-table__groupby'); this.#facetBox = form.querySelector('.a11y-table__facets');
      form.addEventListener('change', (e) => {
        const el = e.target as HTMLSelectElement | HTMLInputElement;
        if (el.name === paramName('g', this.#name)) { const groupBy = [...form.querySelectorAll<HTMLSelectElement>(`select[name="${paramName('g', this.#name)}"]`)].map((s) => s.value).filter((v, i, a) => v && a.indexOf(v) === i); this.#run({ groupBy, expanded: [], page: 1 }); }
        else if (el.name === paramName('tabs', this.#name) && el instanceof HTMLInputElement && el.type === 'checkbox') this.#run({ newTabs: el.checked });
        else if (el.name.startsWith(paramName('f.', this.#name))) this.#run({ ...this.#fieldFilters(), page: 1 });
      });
      form.addEventListener('click', (e) => {
        const btn = (e.target as Element).closest<HTMLButtonElement>('button[data-expand]');
        if (btn) this.#run({ expanded: btn.dataset.expand === 'all' ? 'all' : [] });
      });
    }
    // live region, right after the filter
    this.#status = document.createElement('div');
    this.#status.className = 'a11y-table__status'; this.#status.setAttribute('role', 'status'); this.#status.setAttribute('aria-live', 'polite');
    // with a collapsible panel the region sits before the scroller, never inside the hidden head
    if ((this.#panelToggle || this.hasAttribute('panel')) && this.#scroller) this.#scroller.insertAdjacentElement('beforebegin', this.#status);
    else (form ?? this.#table).insertAdjacentElement(form ? 'afterend' : 'beforebegin', this.#status);
    // pagination links become buttons
    const nav = this.querySelector('nav.a11y-table__pagination');
    const scroll = this.#source instanceof BlockSource; // a continuous scroll: the page text says the rows on screen, and nothing pages (GRID-69a)
    if (nav) {
      const mk = (label: string, delta: number) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.delta = String(delta); b.addEventListener('click', () => { if (b.getAttribute('aria-disabled') !== 'true') this.#run({ page: (this.#view?.page ?? 1) + delta }); }); return b; };
      this.#pageText = nav.querySelector('.a11y-table__page');
      if (scroll) nav.replaceChildren(this.#pageText ?? '');
      else { this.#prev = mk('Previous page', -1); this.#next = mk('Next page', 1); nav.replaceChildren(this.#prev, ' ', this.#pageText ?? '', ' ', this.#next); }
    }
    const sizeForm = this.querySelector<HTMLFormElement>('form.a11y-table__size');
    if (sizeForm && scroll) sizeForm.remove(); // the scroll is the page
    else if (sizeForm) {
      this.#sizeSelect = sizeForm.querySelector('select');
      // `page-sizes` (10,20,50,all): the element's own list of options, replacing the server's; the current size is always among them
      const sizes = parsePageSizes(this.getAttribute('page-sizes'));
      if (sizes && this.#sizeSelect) this.#sizeSelect.replaceChildren(...pageSizeOptions(sizes, this.#query.pageSize).map((s) => new Option(s === 0 ? 'All' : num(s), s === 0 ? 'all' : String(s), false, s === this.#query.pageSize)));
      sizeForm.querySelector('button[type="submit"]')?.remove(); // the select applies itself now
      sizeForm.addEventListener('submit', (e) => e.preventDefault());
      this.#sizeSelect?.addEventListener('change', () => { const v = this.#sizeSelect!.value; this.#run({ pageSize: v === 'all' ? 0 : Number(v), page: 1 }); });
    }
  }

  /** The column filters as the facet controls hold them. */
  #fieldFilters(): { filters: Record<string, string> } {
    const filters: Record<string, string> = {};
    for (const c of this.#columns) {
      if (!c.facet || !this.#form) continue;
      if (c.facet === 'values') { const v = this.#form.querySelector<HTMLSelectElement>(`select[name="${paramName(`f.${c.id}`, this.#name)}"]`)?.value ?? ''; if (v) filters[c.id] = v; }
      else {
        const min = this.#form.querySelector<HTMLInputElement>(`input[name="${paramName(`f.${c.id}.min`, this.#name)}"]`)?.value.trim() ?? '', max = this.#form.querySelector<HTMLInputElement>(`input[name="${paramName(`f.${c.id}.max`, this.#name)}"]`)?.value.trim() ?? '';
        if (min || max) filters[c.id] = `${min}..${max}`;
      }
    }
    return { filters };
  }

  /** Expand or collapse a group; focus stays on the toggle (or, in grid mode, on the current cell) across the redraw. */
  #toggleGroup(key: string, focus: 'button' | 'cell' | 'row'): Promise<void> {
    const tr = this.#groupNodes.get(key);
    const opening = tr?.dataset.expanded !== 'true';
    const label = tr?.querySelector('[data-toggle]')?.textContent?.trim() ?? '';
    const count = tr?.querySelector('.a11y-table__count')?.textContent?.trim() ?? '';
    this.#nextAnnouncement = `${label} ${opening ? 'expanded' : 'collapsed'}${count ? `, ${count}` : ''}.`;
    return this.#run({ expanded: toggleExpanded(this.#query.expanded, key, this.#view?.groupKeys ?? []) }).then(() => {
      if (focus === 'cell' && this.#grid) this.#cellAt(this.#cur.row, this.#cur.col)?.focus();
      else if (focus === 'row' && this.#rows) this.#groupNodes.get(key)?.focus(); // rows mode: the row itself
      else this.#groupNodes.get(key)?.querySelector<HTMLButtonElement>('button[data-toggle]')?.focus();
    });
  }

  /** Show or hide a row's detail (GRID-59): the same view redrawn with the detail row under it; focus stays on the toggle, or on the current cell in grid mode. */
  #toggleDetail(id: string, focus: 'button' | 'cell'): Promise<void> {
    const open = !this.#query.details.includes(id);
    const label = this.#rowNodes.get(id)?.querySelector('.a11y-table__disclose')?.textContent?.trim() || `Details for ${id}`;
    this.#nextAnnouncement = `${label} ${open ? 'shown' : 'hidden'}.`;
    return this.#run({ details: toggleDetail(this.#query.details, id) }, false).then(() => {
      if (focus === 'cell' && this.#grid) this.#cellAt(this.#cur.row, this.#cur.col)?.focus();
      else this.#rowNodes.get(id)?.querySelector<HTMLButtonElement>('button[data-detail]')?.focus();
      this.dispatchEvent(new CustomEvent('a11y-table-detail', { bubbles: true, detail: { rowId: id, open } }));
    });
  }

  /** Show or hide the filter panel (GRID-27): the head's `hidden`, the toggle's state, the URL's `panel`, the stored state, and an announcement. */
  #togglePanel(open: boolean): Promise<void> {
    this.#applyPanel(open);
    this.#nextAnnouncement = open ? 'Filters shown.' : 'Filters hidden.';
    return this.#run({ panel: open }, false);
  }
  #applyPanel(open: boolean): void {
    if (!this.#inDrawer()) { if (this.#panelEl) this.#panelEl.hidden = !open; this.#panelToggle?.setAttribute('aria-expanded', String(open)); } // in the drawer the head and the toggle show the drawer's state
    try { sessionStorage.setItem(this.#panelKey(), open ? '1' : '0'); } catch { /* no storage: the URL still carries it */ }
  }
  /** The state to the URL (GRID-64): every other parameter, another grid's included, kept as it is right now. */
  #writeUrl(): void {
    const keep = new URLSearchParams([...new URL(location.href).searchParams].filter(([k]) => !isQueryParam(k, this.#name)));
    const params = queryParams(this.#query, keep, this.#name, this.#defaults).toString();
    history.replaceState(null, '', location.pathname + (params ? `?${params}` : ''));
  }
  #panelKey(): string { return `a11y-table:panel:${this.#name ?? location.pathname}`; }
  #storedPanel(): string | null { try { return sessionStorage.getItem(this.#panelKey()); } catch { return null; } }

  // ---- the drawer (GRID-27a) --------------------------------------------------
  /** `panel="drawer"` and the viewport is below the frame's release point: the head is a drawer, closed unless opened here. */
  #inDrawer(): boolean { return !!this.#drawerMedia?.matches; }
  /**
   * The viewport crossed the breakpoint, or the element hydrated. Below it the head becomes a drawer that starts closed, whatever
   * `panel` says (the page never opens a modal on its own); above it the panel is laid out as `panel` says, with the drawer's
   * state left behind. `panel` in the URL and the remembered state are the panel's, never the drawer's.
   */
  #syncDrawer(): void {
    const head = this.#panelEl, toggle = this.#panelToggle;
    if (!this.#drawerMedia || !head || !toggle) return;
    if (this.#inDrawer()) { toggle.setAttribute('aria-haspopup', 'dialog'); this.#setDrawer(false, false); return; }
    if (this.#drawerOpen) this.#setDrawer(false, false);
    this.removeAttribute('data-drawer'); toggle.removeAttribute('aria-haspopup');
    head.hidden = !this.#query.panel; toggle.setAttribute('aria-expanded', String(this.#query.panel));
  }
  /**
   * Open or close the drawer: the head is a modal dialog named by the heading in the bar the element adds (the toggle's label,
   * with a Close button), the rest of the page is inert but for the status region, so announcements still reach (WCAG 4.1.3),
   * focus goes to Close when it opens and back to the toggle when it closes (2.4.3). Escape, Close and a click on the scrim close it.
   */
  #setDrawer(open: boolean, focus = true): void {
    const head = this.#panelEl!, toggle = this.#panelToggle!;
    this.#drawerOpen = open;
    this.setAttribute('data-drawer', open ? 'open' : 'closed');
    toggle.setAttribute('aria-expanded', String(open));
    head.hidden = !open;
    if (!open) {
      head.removeAttribute('role'); head.removeAttribute('aria-modal'); head.removeAttribute('aria-labelledby');
      if (this.#drawerBar) this.#drawerBar.hidden = true;
      this.#scrim?.remove();
      this.#setInert(false);
      if (focus) toggle.focus();
      return;
    }
    if (!this.#drawerBar) {
      const bar = document.createElement('div'); bar.className = 'a11y-table__drawerbar';
      const title = document.createElement('h2'); title.className = 'a11y-table__drawertitle'; title.id = `${head.id || 'a11y-table-panel'}-title`; title.textContent = toggle.textContent?.trim() || 'Filters';
      const close = document.createElement('button'); close.type = 'button'; close.className = 'a11y-table__drawerclose'; close.textContent = 'Close';
      close.addEventListener('click', () => this.#setDrawer(false));
      bar.append(title, close); head.prepend(bar);
      head.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.#drawerOpen && !e.defaultPrevented) { e.preventDefault(); this.#setDrawer(false); } });
      this.#drawerBar = bar; this.#drawerClose = close;
    }
    this.#drawerBar.hidden = false;
    head.setAttribute('role', 'dialog'); head.setAttribute('aria-modal', 'true'); head.setAttribute('aria-labelledby', this.#drawerBar.firstElementChild!.id);
    if (!this.#scrim) { this.#scrim = document.createElement('div'); this.#scrim.className = 'a11y-table__scrim'; this.#scrim.addEventListener('click', () => this.#setDrawer(false)); }
    head.insertAdjacentElement('beforebegin', this.#scrim);
    this.#setInert(true);
    if (focus) this.#drawerClose!.focus();
  }
  /** Everything outside the head is inert while the drawer is open: the siblings of the head and of each of its ancestors, except the status region and the scrim. Undone in the same order. */
  #setInert(on: boolean): void {
    if (!on) { for (const el of this.#inerted) el.removeAttribute('inert'); this.#inerted = []; return; }
    const keep = new Set<Element | null>([this.#status, this.#scrim]);
    for (let el: Element | null = this.#panelEl; el && el !== document.body; el = el.parentElement) {
      for (const sib of el.parentElement?.children ?? []) if (sib !== el && !keep.has(sib) && !sib.hasAttribute('inert')) { sib.setAttribute('inert', ''); this.#inerted.push(sib); }
    }
  }

  /** Redraw the group-by and facet controls for the new view, keeping focus (and the caret) where it was. */
  #syncControls(view: View): void {
    const q = this.#query;
    const swap = (box: HTMLElement | null, html: string): HTMLElement | null => {
      if (!box) return null;
      const tpl = document.createElement('template'); tpl.innerHTML = html;
      const next = tpl.content.firstElementChild as HTMLElement | null;
      if (!next || box.innerHTML === next.innerHTML) return box;
      const active = document.activeElement as HTMLElement | null;
      const inside = active && box.contains(active) ? active as HTMLInputElement : null;
      const caret = inside && inside.type === 'text' ? inside.selectionStart : null;
      box.replaceWith(next);
      if (inside?.name) {
        const el = next.querySelector<HTMLInputElement>(inside.dataset.level !== undefined ? `[name="${inside.name}"][data-level="${inside.dataset.level}"]` : `[name="${inside.name}"]`);
        el?.focus(); if (el && caret !== null) el.setSelectionRange(caret, caret);
      }
      return next;
    };
    this.#groupBox = swap(this.#groupBox, renderGroupControls(q, this.#columns, 'button', undefined, this.#name));
    if (view.facets) this.#facetBox = swap(this.#facetBox, renderFacetControls(q, this.#columns, view.facets, this.#locale, this.#name)); // a view without facets (the markup's, GRID-62a) leaves the counts the server drew
  }

  /** Apply a change to the query, ask the source (unless the change needs no new view: a detail toggled), draw and announce. Calls are serialised so a slow fetch never draws over a newer one. */
  #run(patch: Partial<Query>, requery = true): Promise<void> {
    const q = { ...this.#query, ...patch };
    this.#pending = this.#pending.then(async () => {
      const prev = this.#query;
      this.#query = q;
      mark('query');
      let view: View;
      try { view = requery || !this.#view ? this.#scrubView(await (this.#source instanceof BlockSource ? this.#source.query(q, this.#window?.visible()?.[0] ?? 0) : this.#source.query(q))) : this.#view; }
      catch (e) {
        measure('query');
        if (this.#query !== q) return; // superseded
        // the table still shows the old view, so the query, `aria-sort`, the URL and the controls go back to it (GRID-96)
        this.#query = prev;
        if (this.#view) this.#syncQuery(this.#view);
        this.#fail(this.#view ? failureText(patch) : "Couldn't load the table.", () => this.#run(patch, requery), e);
        return;
      }
      measure('query');
      if (this.#query !== q) return; // superseded
      this.#view = view;
      this.#clearError();
      this.#render(view, true);
    }).catch((e) => console.error(e));
    return this.#pending;
  }

  /** The source failed: log it, draw the message with its Try again button after the status region, and announce it (GRID-96). */
  #fail(text: string, retry: () => void, error: unknown): void {
    console.error(error);
    if (!this.#error) {
      this.#error = document.createElement('p'); this.#error.className = 'a11y-table__error';
      this.#errorText = document.createTextNode('');
      const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Try again';
      button.addEventListener('click', () => this.#retry?.());
      this.#error.append(this.#errorText, ' ', button);
    }
    if (!this.#error.isConnected) { this.#status.insertAdjacentElement('afterend', this.#error); this.#errorFocus = document.activeElement; }
    this.#errorText!.data = text;
    this.#retry = retry;
    this.#announce(`${text} Try again.`);
  }
  /** The message leaves with the next view; focus on its button goes back to where it was, else to the table's own stop. */
  #clearError(): void {
    if (!this.#error?.isConnected) return;
    const inside = this.#error.contains(document.activeElement);
    this.#error.remove(); this.#retry = null; this.#blockError = false;
    if (inside) {
      const back = this.#errorFocus instanceof HTMLElement && this.#errorFocus.isConnected && this.#errorFocus !== document.body ? this.#errorFocus : this.#table.querySelector<HTMLElement>('[tabindex="0"]') ?? this.#filterInput;
      back?.focus();
    }
    this.#errorFocus = null;
  }
  /** The controls that mirror the query, without touching the rows: `aria-sort`, the size select, the URL, the group-by and facet controls. */
  #syncQuery(view: View): void {
    this.#syncSort();
    if (this.#sizeSelect) this.#sizeSelect.value = this.#query.pageSize === 0 ? 'all' : String(this.#query.pageSize);
    this.#writeUrl();
    this.#syncControls(view);
  }
  #syncSort(): void {
    const sort = this.#query.sort;
    for (const th of this.#table.querySelectorAll<HTMLTableCellElement>('thead th[data-column]')) {
      if (sort && sort.id === th.dataset.column) th.setAttribute('aria-sort', sort.dir); else th.removeAttribute('aria-sort');
    }
  }

  // ---- rendering --------------------------------------------------------------
  /** Draw the view. `replan` is a redraw of the same view for the window only: the rows move, nothing else is touched. */
  #render(view: View, announce: boolean, replan = false): void {
    mark('render');
    const q = this.#query;
    if (!replan) this.#syncSort();
    if (this.#grid) this.#table.setAttribute('role', q.groupBy.length ? 'treegrid' : 'grid');
    const paged = view.visible > view.rows.length;
    if (!replan) { const index = new Map<string, number>(); view.rows.forEach((r, i) => index.set(r.id, i)); this.#indexOf = index; if (this.#grid) this.#cur.row = Math.min(this.#cur.row, view.rows.length); } // forEach skips a sparse view's holes
    // the window: which rows get nodes, and a spacer for each gap (GRID-69); without it every row of the page is drawn
    // a new order or set of rows (a sort, a filter, a grouping, a page, a size) starts at the top of the frame, before the window plans for it; a toggle keeps the place (GRID-94)
    const viewKey = JSON.stringify([q.sort, q.filter, q.filters, q.groupBy, q.page, q.pageSize]);
    if (!replan && this.#scroller && this.hasAttribute('frame') && viewKey !== this.#lastViewKey && announce) this.#scroller.scrollTop = 0;
    const win = this.#window && view.rows.length > this.#threshold ? this.#window : null;
    if (!win) this.#window?.off();
    const sameRows = view === this.#lastRendered; this.#lastRendered = view;
    const anchor = win && sameRows ? win.capture() : null;
    const pins: number[] = []; if (this.#grid && this.#cur.row > 0) pins.push(this.#cur.row - 1); if (this.#pin !== null) pins.push(this.#pin); this.#pin = null;
    const blocks = this.#source instanceof BlockSource ? this.#source : null;
    const plan = win ? win.plan(view.rows.length, pins, blocks?.has) : { ranges: [[0, view.rows.length]] as Array<[number, number]>, spacers: [0, 0], missing: [] };
    const windowed = !!win;
    if (paged || windowed) this.#table.setAttribute('aria-rowcount', String(view.visible + 1)); else this.#table.removeAttribute('aria-rowcount');
    // rows: reuse the nodes we have, create the ones we don't, put them in order, detach the rest
    const tbody = this.#tbody;
    const wanted: HTMLTableRowElement[] = [];
    let tpl: HTMLTemplateElement | null = null;
    const g: GroupRender = { control: 'button', query: q, groupKeys: view.groupKeys ?? [], treegrid: this.#grid };
    const cells = this.#cellOptions();
    const tabsChanged = q.newTabs !== this.#lastTabs; this.#lastTabs = q.newTabs;
    if (!replan && q.details !== this.#lastDetails) {
      // the shown details changed: the toggles of the rows that opened or closed say so (rows drawn below take it from their markup)
      const was = new Set(this.#lastDetails), now = new Set(q.details);
      for (const id of [...was, ...now]) if (was.has(id) !== now.has(id)) this.#rowNodes.get(id)?.querySelector('.a11y-table__disclose')?.setAttribute('aria-expanded', String(now.has(id)));
      this.#lastDetails = q.details;
    }
    const usedGroups = new Set<string>();
    const spacer = (k: number, height: number): HTMLTableRowElement | null => {
      if (!(height > 0)) return null;
      let tr = this.#spacerNodes[k];
      if (!tr) { tr = document.createElement('tr'); tr.className = 'a11y-table__spacer'; tr.setAttribute('aria-hidden', 'true'); this.#spacerNodes[k] = tr; }
      tr.style.blockSize = `${Math.round(height)}px`;
      return tr;
    };
    // each range after its gap's spacer, in DOM order: the spacer stands for the rows above the range, so it goes right before the
    // range's first row (drawn or not yet here), never above the ranges before it (through 3.0.0-alpha.13 every spacer was pushed
    // first, so with the current cell's block and the blocks in view apart the rows of the two ranges met with the gap above both)
    const drawn: Array<[number, HTMLTableRowElement | null]> = [];
    plan.ranges.forEach(([from, to], k) => { const sp = spacer(k, plan.spacers[k]!); for (let i = from; i < to; i++) drawn.push([i, i === from ? sp : null]); });
    for (const [i, sp] of drawn) {
      if (sp) wanted.push(sp);
      const row = view.rows[i];
      if (!row) continue; // a block drawn in part: the seeded page's rows until its block arrives (GRID-62a, GRID-69a)
      if (blocks) this.#indexOf.set(row.id, i); // rows of a block that arrived after the view was indexed
      let tr: HTMLTableRowElement | undefined;
      if (row.group) {
        // a group row is redrawn when anything it shows changed: its state, its count, its aggregates, its position
        const sig = JSON.stringify([row.group.expanded, row.group.count, row.cells, row.tree, this.#grid]);
        tr = this.#groupNodes.get(row.id);
        if (!tr || tr.dataset.sig !== sig) {
          tpl ??= document.createElement('template');
          tpl.innerHTML = renderRow(row, this.#columns, null, this.#locale, g, cells); // the selection cell, empty, keeps the columns aligned
          const fresh = tpl.content.firstElementChild as HTMLTableRowElement;
          fresh.dataset.sig = sig;
          if (tr?.isConnected) tr.replaceWith(fresh);
          tr = fresh; this.#groupNodes.set(row.id, tr);
          if (this.#grid) this.#prepareGridRow(tr);
          if (this.#rows) this.#prepareRowsRow(tr);
        }
        usedGroups.add(row.id);
      } else {
        tr = this.#rowNodes.get(row.id);
        // with a remote source the server is the truth and a row it sends may have changed since its node was drawn:
        // the node is repainted when the row differs from what it was drawn from. A node without a signature is the
        // server's own markup for the row (hydration, or the first fetch after a first view from the markup, GRID-62a):
        // it records the row and is not repainted; a view built from the table's rows records nothing.
        const sig = this.#engine || view === this.#markupView || this.#markupRows.has(row) ? '' : JSON.stringify(row);
        if (!tr) {
          tpl ??= document.createElement('template');
          tpl.innerHTML = renderRow(row, this.#columns, null, this.#locale, undefined, cells);
          tr = tpl.content.firstElementChild as HTMLTableRowElement;
          this.#rowNodes.set(row.id, tr);
          this.#paintActions(tr);
          if (this.#grid) this.#prepareGridRow(tr);
          if (this.#rows) this.#prepareRowsRow(tr);
          if (sig) tr.dataset.sig = sig;
        } else if (sig && tr.dataset.sig !== sig) {
          if (tr.dataset.sig !== undefined) this.#repaintRow(tr, row);
          tr.dataset.sig = sig;
        } else if (tabsChanged) {
          // the own-tab setting changed: the link cells that follow it get or lose their targets
          for (const c of this.#columns) if (c.type === 'link' && c.newTab === undefined) { const td = tr.querySelector<HTMLTableCellElement>(`td[data-column="${c.id}"]`); if (td) td.innerHTML = this.#cellHtml(row, c); }
          if (this.#grid) this.#prepareGridRow(tr);
          if (this.#rows) this.#rove(tr);
        }
        if (row.tree) tr.dataset.depth = String(row.tree.depth); else delete tr.dataset.depth;
        if (row.tree && this.#grid) { tr.setAttribute('aria-level', String(row.tree.depth + 1)); tr.setAttribute('aria-setsize', String(row.tree.setSize)); tr.setAttribute('aria-posinset', String(row.tree.posInSet)); }
        else { tr.removeAttribute('aria-level'); tr.removeAttribute('aria-setsize'); tr.removeAttribute('aria-posinset'); }
      }
      if (paged || windowed) tr.setAttribute('aria-rowindex', String(view.start + i + 2)); else tr.removeAttribute('aria-rowindex');
      if (windowed) tr.dataset.index = String(i); else delete tr.dataset.index;
      wanted.push(tr);
      if (!row.group && row.detail !== undefined && q.details.includes(row.id)) {
        // the detail row under its row: drawn once, redrawn when the row's detail changed
        let d = this.#detailNodes.get(row.id);
        if (!d || this.#detailSrc.get(d) !== row.detail) {
          tpl ??= document.createElement('template');
          tpl.innerHTML = renderDetailRow(row, cells);
          const fresh = tpl.content.firstElementChild as HTMLTableRowElement;
          if (d?.isConnected) d.replaceWith(fresh);
          d = fresh; this.#detailNodes.set(row.id, d); this.#detailSrc.set(d, row.detail);
          if (this.#grid) this.#prepareGridRow(d);
          if (this.#rows) this.#prepareRowsRow(d);
        }
        if (row.tree) d.dataset.depth = String(row.tree.depth); else delete d.dataset.depth;
        wanted.push(d);
      }
    }
    { const sp = spacer(plan.ranges.length, plan.spacers[plan.ranges.length]!); if (sp) wanted.push(sp); }
    if (!replan) for (const key of this.#groupNodes.keys()) if (!usedGroups.has(key) && !this.#groupNodes.get(key)!.isConnected) this.#groupNodes.delete(key);
    // detach what is not wanted first, so a wanted node already in place is not moved (moving a node drops its focus)
    const keepNodes = new Set<Element>(wanted);
    for (const child of [...tbody.children]) if (!keepNodes.has(child)) child.remove();
    const active = document.activeElement;
    let node = tbody.firstElementChild;
    for (const tr of wanted) {
      if (node === tr) { node = node.nextElementSibling; continue; }
      tbody.insertBefore(tr, node);
    }
    while (node) { const gone = node; node = node.nextElementSibling; gone.remove(); }
    if (active instanceof HTMLElement && active !== document.activeElement && active.isConnected && tbody.contains(active)) active.focus({ preventScroll: true }); // a reorder moved the focused row
    if (win) {
      win.restore(anchor);
      win.measure();
      if (win.stale()) this.#queueWindow();
    }
    // a continuous scroll (GRID-69a): the blocks the plan is missing are fetched, the ones far from it dropped, and the page text says the rows on screen
    const inView = win && blocks ? win.visible() : null;
    const range: [number, number] | undefined = inView ? [inView[0] + 1, inView[1] + 1] : undefined;
    if (win && blocks) {
      const planned = [...plan.missing]; for (const [from, to] of plan.ranges) for (let k = Math.floor(from / BLOCK_ROWS); k * BLOCK_ROWS < to; k++) planned.push(k);
      for (const id of blocks.drop(planned)) { const tr = this.#rowNodes.get(id); if (tr && !tr.isConnected) this.#rowNodes.delete(id); }
      this.#loadBlocks(blocks, plan.missing, view);
      // while the rows in view are on their way the last text stands: an empty line would move the frame's edge, and the rows that fit with it
      if (this.#pageText && (range || !view.visible)) this.#pageText.textContent = range ? rowsText(range, view.visible) : '';
      // a Page key's rows are said on the next frame, from the same look at the screen as the text once the draw has settled
      if (this.#rangeWanted && !plan.missing.length && (range || !replan)) { if (replan && range) this.#queueWindow(); else this.#rangeWanted = false; }
    }
    if (replan) { if (this.#grid) this.#settleCurrentCell(); if (this.#rows) this.#settleCurrentRow(); measure('render'); return; }
    // caption, pagination, size, url, status
    const summary = this.#table.querySelector('.a11y-table__summary');
    if (summary) summary.textContent = `(${countText(view, q, this.#count)})`;
    if (this.#pageText && !blocks) this.#pageText.textContent = `Page ${num(view.page)} of ${num(view.pageCount)}`;
    this.#prev?.setAttribute('aria-disabled', String(view.page <= 1));
    this.#next?.setAttribute('aria-disabled', String(view.page >= view.pageCount));
    if (this.#sizeSelect) this.#sizeSelect.value = q.pageSize === 0 ? 'all' : String(q.pageSize);
    this.#writeUrl();
    this.#syncControls(view);
    if (announce) this.#announce(this.#nextAnnouncement ?? statusText(view, q, this.#columns, this.#count, range));
    this.#nextAnnouncement = null;
    if (this.#scroller && this.hasAttribute('frame')) {
      // a focused row scrolled into view must land below the stuck header row
      const head = this.#table.tHead?.offsetHeight ?? 0;
      if (head) this.#scroller.style.scrollPaddingBlockStart = `${head}px`;
    }
    this.#lastViewKey = viewKey;
    if (this.#grid) this.#settleCurrentCell();
    if (this.#rows) this.#settleCurrentRow();
    measure('render');
    if (this.#menuRow && !this.#menuRow.isConnected) this.#closeMenu(false); // the menu's row left the table
    this.dispatchEvent(new CustomEvent('a11y-table-view', { bubbles: true, detail: { query: q, total: view.total, visible: view.visible, page: view.page, pageCount: view.pageCount, rows: view.rows.length, drawn: drawn.length } }));
  }

  /** Plan the window again on the next frame, if the scroll position wants other blocks (at most a few times per scroll, so a bad measurement cannot loop). */
  #queueWindow(force = false): void {
    if (this.#winFrame || !this.#window?.active) return;
    this.#winFrame = requestAnimationFrame(() => {
      this.#winFrame = 0;
      if (!this.#view || !this.#window?.active || this.#winReplans > 8) return;
      if (force || this.#window.stale()) { this.#winReplans++; this.#render(this.#view, false, true); }
      else if (this.#source instanceof BlockSource) {
        // a scroll that stayed within the drawn blocks draws nothing, but the page text still says the rows on screen now (GRID-69a)
        const v = this.#window.visible();
        if (v) {
          const text = rowsText([v[0] + 1, v[1] + 1], this.#view.visible);
          if (this.#pageText && this.#pageText.textContent !== text) this.#pageText.textContent = text;
          if (this.#rangeWanted) { this.#rangeWanted = false; this.#announce(text + '.'); }
        }
      }
    });
  }

  /** Fetch the blocks a plan is missing (GRID-69a); when rows arrive the same view is drawn again, and a move waiting on them is made. A block that fails is said so, with Try again (GRID-96). */
  #loadBlocks(source: BlockSource, missing: number[], view: View): void {
    if (!missing.length) { if (this.#blockError) this.#clearError(); return; } // no failed block is wanted any more
    void source.fetch(missing).then(({ arrived, failed, error }) => {
      if (view !== this.#view) return;
      if (failed) {
        // said once per message, and again after a Try again that failed; a plan that keeps wanting the block keeps the message
        const text = `Couldn't load rows ${num(failed[0])} to ${num(failed[1])}.`;
        if (!this.#error?.isConnected || this.#errorText?.data !== text || this.#blockRetry) this.#fail(text, () => { source.retry(); this.#blockRetry = true; if (this.#view) this.#render(this.#view, false, true); }, error);
        this.#blockError = true; this.#blockRetry = false;
      } else if (this.#blockError) this.#clearError();
      if (!arrived) return;
      const move = this.#pendingMove?.view === view ? this.#pendingMove : null; this.#pendingMove = null;
      if (move) this.#pin = move.row - 1;
      this.#render(view, false, true);
      if (move) this.#moveTo(move.row, move.col, !!move.focus); // a page move gave up its own scrolling: the browser brings the cell on
    });
  }

  #announce(text: string): void {
    // clear first so the same sentence twice is still announced
    this.#status.textContent = '';
    requestAnimationFrame(() => { this.#status.textContent = text; });
  }

  // ---- grid mode (WAI-ARIA APG data grid) -------------------------------------
  #setGridMode(on: boolean): void {
    if (on === this.#grid) return;
    if (on) this.#setRowsMode(false); // grid mode keeps its cell model (GRID-56d)
    this.#grid = on;
    const t = this.#table;
    if (on) {
      t.setAttribute('role', this.#query.groupBy.length ? 'treegrid' : 'grid');
      if (this.#multi()) t.setAttribute('aria-multiselectable', 'true');
      let help = this.querySelector<HTMLElement>('.a11y-table__help');
      if (!help) {
        help = document.createElement('p'); help.className = 'a11y-table__help visually-hidden'; help.id = `a11y-table-help-${Math.random().toString(36).slice(2, 8)}`;
        help.textContent = 'Use the arrow keys to move between cells, Home and End within a row, Control Home and Control End across the grid, Page Up and Page Down by rows.' + (this.hasAttribute('editable') ? ' Press Enter or F2 to edit a cell and Escape to stop editing.' : '') + (this.#selectable() ? ' Press Space to select a row.' : '') + (this.#columns.some((c) => c.groupable) ? ' On a group row, Right Arrow expands it and Left Arrow collapses it; Left Arrow on a row inside a group moves to its group.' : '') + (t.querySelector('.a11y-table__disclose') ? ' Enter on a row\'s details toggle shows its details; Down Arrow moves into them.' : '') + (t.querySelector('.a11y-table__action') ? ' Enter on a row runs its primary action; Shift F10 opens its actions menu.' : '');
        t.insertAdjacentElement('beforebegin', help);
      }
      t.setAttribute('aria-describedby', help.id);
      for (const th of t.tHead?.rows[0]?.cells ?? []) { th.tabIndex = -1; th.querySelector('button')?.setAttribute('tabindex', '-1'); }
      for (const tr of this.#rowNodes.values()) this.#prepareGridRow(tr);
      for (const tr of this.#groupNodes.values()) this.#prepareGridRow(tr);
      for (const tr of this.#detailNodes.values()) this.#prepareGridRow(tr);
      this.#cur = { row: 0, col: 0 };
      this.#settleCurrentCell();
      t.addEventListener('keydown', this.#onKeydown);
      t.addEventListener('click', this.#onClick);
      t.addEventListener('focusin', this.#onFocusin);
    } else {
      t.removeAttribute('role'); t.removeAttribute('aria-multiselectable'); t.removeAttribute('aria-describedby');
      for (const th of t.tHead?.rows[0]?.cells ?? []) { th.removeAttribute('tabindex'); th.querySelector('button')?.removeAttribute('tabindex'); }
      for (const tr of this.#rowNodes.values()) { tr.removeAttribute('aria-selected'); for (const td of tr.cells) td.removeAttribute('tabindex'); for (const w of tr.querySelectorAll('[tabindex="-1"]')) w.removeAttribute('tabindex'); this.#rove(tr); }
      for (const tr of [...this.#groupNodes.values(), ...this.#detailNodes.values()]) { for (const td of tr.cells) td.removeAttribute('tabindex'); for (const w of tr.querySelectorAll('[tabindex="-1"]')) w.removeAttribute('tabindex'); }
      t.removeEventListener('keydown', this.#onKeydown);
      t.removeEventListener('click', this.#onClick);
      t.removeEventListener('focusin', this.#onFocusin);
      if (this.hasAttribute('rows')) this.#setRowsMode(true);
    }
    if (this.#view && this.hasAttribute('data-ready')) this.#render(this.#view, false); // the tree attributes follow the role
  }

  #prepareGridRow(tr: HTMLTableRowElement): void {
    for (const td of tr.cells) td.tabIndex = -1;
    for (const w of tr.querySelectorAll<HTMLElement>(INTERACTIVE)) w.setAttribute('tabindex', '-1'); // links and action buttons are reached from their cell, not by Tab
    if (tr.hasAttribute('data-group') || tr.dataset.detailOf) return;
    if (this.#selectable()) tr.setAttribute('aria-selected', String(this.#selected.has(tr.dataset.id!)));
  }

  /** The group a row belongs to, as a position: the nearest group row above it one level up, drawn or not. */
  #parentIndex(row: number): number | null {
    const rows = this.#view?.rows ?? [];
    const depth = rows[row - 1]?.tree?.depth ?? 0;
    if (!depth) return null;
    for (let i = row - 2; i >= 0; i--) if (rows[i]?.group && rows[i]!.tree?.depth === depth - 1) return i + 1; // a sparse view (GRID-69a): a parent outside the cache is not found
    return null;
  }

  /** Rows the grid moves over: the header row and the view's rows, whether or not each has a node right now. */
  #rowCount(): number { return 1 + (this.#view?.rows.length ?? 0); }
  /** The position of a row's node: 0 for the header, else its index in the view plus one; -1 for a spacer or a stale node. */
  #indexOfNode(tr: HTMLTableRowElement): number {
    if (tr.parentElement === this.#table.tHead) return 0;
    const id = tr.dataset.id ?? tr.dataset.detailOf; // a detail row sits at its row's position
    const i = id ? this.#indexOf.get(id) : undefined;
    return i === undefined ? -1 : i + 1;
  }
  /** The drawn detail row under the row at a position, if its detail is shown. */
  #detailAt(row: number): HTMLTableRowElement | null {
    const r = this.#view?.rows[row - 1]; if (!r || r.group) return null;
    const d = this.#detailNodes.get(r.id);
    return d?.isConnected ? d : null;
  }
  /** The node at a position, if it is drawn. */
  #nodeAt(row: number): HTMLTableRowElement | null {
    if (row === 0) return this.#table.tHead?.rows[0] ?? null;
    const r = this.#view?.rows[row - 1]; if (!r) return null;
    const tr = r.group ? this.#groupNodes.get(r.id) : this.#rowNodes.get(r.id);
    return tr?.isConnected ? tr : null;
  }
  /** The node at a position, drawing its block first when the window has left it out. */
  #ensureDrawn(row: number): HTMLTableRowElement | null {
    let tr = this.#nodeAt(row);
    if (!tr && this.#window?.active && this.#view && row > 0) { this.#pin = row - 1; this.#render(this.#view, false, true); tr = this.#nodeAt(row); }
    return tr;
  }
  #cellAt(row: number, col: number): HTMLTableCellElement | null { return this.#nodeAt(row)?.cells[col] ?? null; }

  /** Exactly one cell is the tab stop. After a render the current cell may be gone; clamp to what the view has. */
  #settleCurrentCell(): void {
    this.#cur.row = Math.max(0, Math.min(this.#cur.row, this.#rowCount() - 1));
    const node = this.#nodeAt(this.#cur.row);
    this.#cur.col = Math.max(0, Math.min(this.#cur.col, (node?.cells.length ?? 1) - 1));
    const detail = this.#cur.detail ? this.#detailAt(this.#cur.row) : null; // a detail row that went away hands the tab stop back to its row
    if (!detail) delete this.#cur.detail;
    const current = detail ? detail.cells[0]! : node?.cells[this.#cur.col] ?? null;
    for (const td of this.#table.querySelectorAll<HTMLTableCellElement>('td[tabindex="0"], th[tabindex="0"]')) if (td !== current) td.tabIndex = -1;
    if (current) current.tabIndex = 0;
  }

  /** Make a cell current and focus it (`focus` false: the tab stop alone; focus options: focused that way, say without scrolling). Returns the cell. */
  #moveTo(row: number, col: number, focus: boolean | FocusOptions = true): HTMLTableCellElement | null {
    row = Math.max(0, Math.min(row, this.#rowCount() - 1));
    const node = this.#ensureDrawn(row);
    if (!node && row > 0 && this.#view && this.#source instanceof BlockSource && !this.#view.rows[row - 1]) {
      // the row's block is on its way (the draw above asked for it): the move is made when it arrives (GRID-69a)
      this.#pendingMove = { row, col, focus, view: this.#view };
      return null;
    }
    col = Math.max(0, Math.min(col, (node?.cells.length ?? 1) - 1));
    this.#cur = { row, col };
    this.#settleCurrentCell();
    if (this.#window?.active) {
      // the window pins the current cell's block: the plan it holds pinned the cell before the move, so the blocks it kept
      // for that cell stay drawn, and the rows on screen are said for the old place, until the plan is told the pin moved
      this.#window.repin(row > 0 ? [row - 1] : []);
      this.#winReplans = 0; this.#queueWindow();
    }
    const cell = node?.cells[col] ?? null;
    if (focus) cell?.focus(typeof focus === 'object' ? focus : undefined);
    return cell;
  }
  /**
   * Control+Home (GRID-94a): the first header cell, and the rows' own scroller back at its top, so the first rows are under the
   * header; the header is stuck to the scroller's top, so focusing it alone scrolls nothing and the last rows stayed on screen.
   */
  #toTop(): void {
    this.#moveTo(0, 0);
    const s = this.#ownScroller();
    if (s) s.scrollTop = 0;
  }
  /** The rows' own scroller while it is what scrolls them (the frame, GRID-94), else null: then the page scrolls them and the browser's keys page it. */
  #ownScroller(): HTMLElement | null {
    const s = this.#scroller;
    return s && /(auto|scroll)/.test(getComputedStyle(s).overflowY) && s.scrollHeight > s.clientHeight ? s : null;
  }
  /** One page of the rows' own scroller: its height under the stuck header row. */
  #pageHeight(s: HTMLElement): number { return Math.max(1, s.clientHeight - (this.#table.tHead?.offsetHeight ?? 0)); }
  /** Rows per Page Up and Page Down (GRID-72, GRID-94a): `page-step` when set, else the rows of `tr`'s height that fit one page of the rows' own scroller, else 10. */
  #pageStep(tr: HTMLTableRowElement): number {
    const set = Number(this.getAttribute('page-step'));
    if (set >= 1) return Math.floor(set);
    const s = this.#ownScroller();
    return s ? Math.max(1, Math.floor(this.#pageHeight(s) / Math.max(1, tr.getBoundingClientRect().height))) : 10;
  }
  /**
   * A Page Up or Page Down move (GRID-94a). `move` focuses the cell or row a page away, with the focus options it is given, and
   * returns what it focused. In the rows' own scroller the move is made without scrolling and the scroller is then moved the
   * distance the focus moved, so the current row keeps its place on screen and the rows under it are the next page (the ARIA
   * grid pattern's Page Down); outside it the browser brings the focused cell or row into view, as for any move.
   */
  #page(from: HTMLTableRowElement, move: (o?: FocusOptions) => HTMLElement | null | undefined): void {
    const s = this.#ownScroller();
    if (!s) { move(); return; }
    const top = from.getBoundingClientRect().top;
    const tr = move({ preventScroll: true })?.closest('tr');
    if (!tr) return;
    s.scrollTop += tr.getBoundingClientRect().top - top;
    if (tr.parentElement === this.#table.tHead) { s.scrollTop = 0; return; } // a Page Up that lands on the stuck header: the first rows under it
    tr.scrollIntoView({ block: 'nearest' }); // a row that was off screen before the move is at least brought on
  }
  /**
   * Page Up, Page Down, Home and End from anywhere in the element page the rows' own scroller (the frame, GRID-94a): from the
   * head's filter, the foot's pagination, a header's sort button or a row's link they scroll the rows by a page and to the ends,
   * as outside the frame they scroll the page. Left alone: a key a grid or rows move took, a text field's or a select's own use
   * of Home and End and a select's or a textarea's of the Page keys, the actions menu, and a part that scrolls on its own (the
   * panel's head), which the browser pages.
   */
  #onPageKeys = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const paging = e.key === 'PageUp' || e.key === 'PageDown';
    if (!paging && e.key !== 'Home' && e.key !== 'End') return;
    const s = this.#ownScroller();
    if (!s) return;
    const target = e.target as HTMLElement;
    if (target.matches(paging ? 'select, textarea, [contenteditable=""], [contenteditable="true"]' : TEXT_FIELD) || target.closest('[role="menu"]')) return;
    if (this.#drawerOpen && this.#panelEl?.contains(target)) return; // the drawer is modal: nothing behind it moves
    for (let el: HTMLElement | null = target; el && el !== this; el = el.parentElement) if (el !== s && /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight) return;
    e.preventDefault();
    if (e.key === 'Home') s.scrollTop = 0;
    else if (e.key === 'End') s.scrollTop = s.scrollHeight;
    else s.scrollBy({ top: (e.key === 'PageDown' ? 1 : -1) * this.#pageHeight(s) });
    if (this.#source instanceof BlockSource) { this.#rangeWanted = true; this.#winReplans = 0; this.#queueWindow(); } // the rows on screen, once they are drawn (GRID-69a)
  };
  /** Into the detail row under a row (GRID-59); false when there is none shown. The column is remembered for the way back up. */
  #moveToDetail(row: number): boolean {
    const d = this.#detailAt(row); if (!d) return false;
    this.#cur = { row, col: this.#cur.col, detail: true };
    this.#settleCurrentCell();
    d.cells[0]!.focus();
    return true;
  }

  #onFocusin = (e: FocusEvent): void => {
    const cell = (e.target as Element).closest<HTMLTableCellElement>('td, th');
    if (!cell || this.#editing) return;
    const tr = cell.parentElement as HTMLTableRowElement;
    const row = this.#indexOfNode(tr), col = cell.cellIndex;
    if (row < 0) return;
    if (tr.dataset.detailOf) { if (!this.#cur.detail || row !== this.#cur.row) { this.#cur = { row, col: this.#cur.col, detail: true }; this.#settleCurrentCell(); } return; }
    if (row !== this.#cur.row || col !== this.#cur.col || this.#cur.detail) { this.#cur = { row, col }; this.#settleCurrentCell(); }
  };

  #onClick = (e: MouseEvent): void => {
    const cell = (e.target as Element).closest<HTMLTableCellElement>('td, th');
    if (!cell || this.#editing?.td === cell) return;
    if ((e.target as Element).closest(INTERACTIVE)) return; // the sort button handles itself
    const tr = cell.parentElement as HTMLTableRowElement;
    const at = this.#indexOfNode(tr); if (at < 0) return;
    if (tr.dataset.detailOf) { this.#moveToDetail(at); return; }
    this.#moveTo(at, cell.cellIndex);
    if (tr.parentElement === this.#tbody && !tr.hasAttribute('data-group') && this.#selectable() && (e.shiftKey || e.ctrlKey || e.metaKey)) this.#toggleSelect(tr);
  };

  #onKeydown = (e: KeyboardEvent): void => {
    if (this.#editing) { this.#editKey(e); return; }
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLTableCellElement>('td, th');
    if (!cell) return;
    const inWidget = target !== cell; // focus is inside the cell's content (a sort button, a group toggle)
    const { row, col } = this.#cur;
    const ctrl = e.ctrlKey || e.metaKey;
    const tr = cell.parentElement as HTMLTableRowElement;
    const step = this.#pageStep(tr);
    const group = tr.hasAttribute('data-group') ? tr.dataset.id! : null;
    const expanded = tr.dataset.expanded === 'true';
    const first = this.#first; // the group toggle's cell; a selection cell sits before it
    let handled = true;
    if (tr.dataset.detailOf && !inWidget) {
      // the detail cell (GRID-59): Up returns to its row, Down goes on to the next; Enter reaches what is inside
      switch (e.key) {
        case 'ArrowUp': this.#moveTo(row, col); break;
        case 'ArrowDown': this.#moveTo(row + 1, col); break;
        case 'Home': ctrl ? this.#toTop() : this.#moveTo(row, 0); break;
        case 'End': ctrl ? this.#moveTo(this.#rowCount() - 1, Number.MAX_SAFE_INTEGER) : this.#moveTo(row, Number.MAX_SAFE_INTEGER); break;
        case 'PageDown': this.#page(tr, (o) => this.#moveTo(row + step, col, o ?? true)); break;
        case 'PageUp': this.#page(tr, (o) => this.#moveTo(row - step, col, o ?? true)); break;
        case 'Enter': { const w = cell.querySelector<HTMLElement>(INTERACTIVE); if (w) this.#focusIn(w, tr); else handled = false; break; }
        default: handled = false;
      }
      if (handled) e.preventDefault();
      return;
    }
    switch (e.key) {
      // treegrid: on a group's first cell Right Arrow opens a closed group and Left Arrow closes an open one;
      // Left Arrow on the first cell of a row inside a group goes to the group
      // inside a cell with several controls (an actions cell), Right and Left Arrow move between them
      case 'ArrowRight': if (inWidget) { handled = this.#siblingWidget(cell, target, 1); break; } if (group && col === first && !expanded) this.#toggleGroup(group, 'cell'); else this.#moveTo(row, col + 1); break;
      case 'ArrowLeft': {
        if (inWidget) { handled = this.#siblingWidget(cell, target, -1); break; }
        if (group && col === first && expanded) { this.#toggleGroup(group, 'cell'); break; }
        const parent = col <= first ? this.#parentIndex(row) : null;
        if (parent !== null) this.#moveTo(parent, first); else this.#moveTo(row, col - 1); // to the group's toggle cell
        break;
      }
      case 'ArrowDown': if (tr.dataset.detailOf || !this.#moveToDetail(row)) this.#moveTo(row + 1, col); break; // through a shown detail
      case 'ArrowUp': if (tr.dataset.detailOf || row < 2 || !this.#moveToDetail(row - 1)) this.#moveTo(row - 1, col); break;
      case 'Home': ctrl ? this.#toTop() : this.#moveTo(row, 0); break;
      case 'End': ctrl ? this.#moveTo(this.#rowCount() - 1, Number.MAX_SAFE_INTEGER) : this.#moveTo(row, Number.MAX_SAFE_INTEGER); break;
      case 'PageDown': this.#page(tr, (o) => this.#moveTo(row + step, col, o ?? true)); break;
      case 'PageUp': this.#page(tr, (o) => this.#moveTo(row - step, col, o ?? true)); break;
      case 'Enter': case 'F2': {
        if (inWidget) { handled = false; break; }
        // one button is pressed; a link, or the first of several controls, is focused (Enter again follows or presses it)
        const widgets = [...cell.querySelectorAll<HTMLElement>(INTERACTIVE)].filter((w) => !w.classList.contains('a11y-table__menubutton')); // the menu button is reached with the arrows, not counted
        const primary = e.key === 'Enter' && !group ? this.#primaryOf(tr) : null;
        if (widgets.length) { const w = widgets[0]!; if (e.key === 'Enter' && widgets.length === 1 && (w instanceof HTMLButtonElement || (w instanceof HTMLAnchorElement && !e.shiftKey))) w.click(); else this.#focusIn(w, tr); } // one button is pressed, one link followed (Shift+Enter focuses it instead)
        else if (this.#canEdit(cell)) this.#startEdit(cell);
        else if (primary) this.#runAction(primary);
        else handled = false;
        break;
      }
      case 'Escape': if (inWidget) cell.focus(); else handled = false; break;
      case ' ': {
        if (!inWidget && group) this.#toggleGroup(group, 'cell');
        else if (!inWidget && tr.parentElement === this.#tbody && this.#selectable()) this.#toggleSelect(tr); else handled = false;
        break;
      }
      default:
        // typing into an editable cell starts editing with that character, as spreadsheets do
        if (!inWidget && e.key.length === 1 && !ctrl && !e.altKey && this.#canEdit(cell)) this.#startEdit(cell, e.key); else handled = false;
    }
    if (handled) e.preventDefault();
  };

  // ---- row actions (GRID-56a..c): a toolbar per actions cell, one menu, shortcuts and a primary action ----------
  /** An enhanced actions cell: its forms in a `role="toolbar"` named for the row, a menu button after them, every shortcut shown and declared. */
  #paintActions(tr: HTMLTableRowElement): void {
    for (const td of tr.querySelectorAll<HTMLTableCellElement>('td.a11y-table__actions')) {
      const forms = [...td.querySelectorAll<HTMLFormElement>('form.a11y-table__action')];
      let bar = td.querySelector<HTMLElement>(':scope > .a11y-table__toolbar');
      if (!forms.length) { bar?.remove(); continue; }
      if (!bar) { bar = document.createElement('div'); bar.className = 'a11y-table__toolbar'; bar.setAttribute('role', 'toolbar'); td.prepend(bar); }
      const name = `Actions for ${actionContext(forms[0]) || tr.dataset.id}`;
      bar.setAttribute('aria-label', name);
      for (const f of forms) {
        if (f.parentElement !== bar) bar.append(f);
        const b = f.querySelector('button'); if (!b) continue;
        const keys = chordsOf(f);
        b.querySelector('kbd')?.remove();
        if (keys.length) { b.setAttribute('aria-keyshortcuts', keyshortcuts(keys)); b.append(this.#kbd(keys[0]!)); } else b.removeAttribute('aria-keyshortcuts');
      }
      let mb = bar.querySelector<HTMLButtonElement>('button.a11y-table__menubutton');
      if (this.getAttribute('menu-button') === 'none') { mb?.remove(); mb = null; } // the menu stays on the right click and the keys (GRID-56a)
      else if (!mb) {
        mb = document.createElement('button'); mb.type = 'button'; mb.className = 'a11y-table__menubutton'; mb.setAttribute('aria-haspopup', 'menu'); mb.setAttribute('aria-expanded', 'false');
        const glyph = document.createElement('span'); glyph.setAttribute('aria-hidden', 'true'); glyph.textContent = '⋯';
        const text = document.createElement('span'); text.className = 'visually-hidden';
        mb.append(glyph, text);
      }
      if (mb) { mb.querySelector('.visually-hidden')!.textContent = name; bar.append(mb); } // last, after the forms
      for (const n of [...td.childNodes]) if (n.nodeType === Node.TEXT_NODE && !n.textContent!.trim()) n.remove(); // the renderer's spaces between forms
    }
    this.#rove(tr);
  }
  #kbd(chord: string): HTMLElement { const k = document.createElement('kbd'); k.className = 'a11y-table__kbd'; k.setAttribute('aria-hidden', 'true'); k.textContent = chordLabel(chord, MAC); return k; }
  /** Table mode: one tab stop per toolbar, on `current` or the first control; grid mode keeps every control at -1 (GRID-71). */
  #rove(tr: HTMLTableRowElement, current?: HTMLElement): void {
    if (this.#grid) return;
    if (this.#rows) { this.#roveRow(tr, current); return; }
    for (const bar of tr.querySelectorAll<HTMLElement>('.a11y-table__toolbar')) {
      const controls = [...bar.querySelectorAll<HTMLElement>('button, a[href]')];
      const stop = current && controls.includes(current) ? current : controls[0];
      for (const c of controls) c.tabIndex = c === stop ? 0 : -1;
    }
  }
  #primaryOf(tr: HTMLTableRowElement): HTMLFormElement | null { return tr.querySelector<HTMLFormElement>('form.a11y-table__action[data-primary]'); }
  /** Where focus goes when a move inside `tr` cannot land (GRID-56e): the row in rows mode, the current cell in grid mode, the toolbar's first drawn control in table mode. */
  #fallbackIn(tr: HTMLTableRowElement): HTMLElement | null {
    if (this.#rows) return tr;
    if (this.#grid) return tr.querySelector<HTMLElement>('td[tabindex="0"]') ?? tr.cells[0] ?? null;
    return [...tr.querySelectorAll<HTMLElement>('.a11y-table__toolbar :is(button, a[href])')].find((c) => c.offsetParent !== null) ?? null;
  }
  /** Focus a control in `tr` and say what took focus: the control, or (when the host's CSS keeps it from being focusable at that moment) the fallback, so a keyboard user is never dropped out of the grid (GRID-56e). Null when focus stayed where it was. */
  #focusIn(el: HTMLElement, tr: HTMLTableRowElement): HTMLElement | null {
    el.focus();
    const a = document.activeElement;
    if (a === el) return el;
    if (a && a !== document.body && this.contains(a)) return null; // not focusable: focus stayed inside the grid
    const back = this.#fallbackIn(tr); back?.focus();
    return back && document.activeElement === back ? back : null;
  }
  /** Focus that leaves the grid for nowhere (`relatedTarget` null) because the control holding it is no longer drawn (a host's stylesheet hid the actions line under the keys) comes back to the row, cell or toolbar (GRID-56e). A click elsewhere or the window losing focus leaves a drawn control, and is left alone. */
  #onFocusLost = (e: FocusEvent): void => {
    if (e.relatedTarget !== null || this.#editing) return;
    const el = e.target as HTMLElement, tr = el.closest('tr');
    if (!tr || tr.parentElement !== this.#tbody || el === tr || !el.isConnected || el.offsetParent !== null) return;
    this.#fallbackIn(tr)?.focus();
  };
  /** The link Enter follows on a data row without a primary action (GRID-56d): the context column's, else the only link among the row's cells, the actions cell apart. */
  #loneLink(tr: HTMLTableRowElement): HTMLAnchorElement | null {
    const ctx = this.#columns.find(isActions)?.context ?? this.#select?.context ?? this.#detailContext;
    const inContext = ctx ? tr.querySelector<HTMLAnchorElement>(`:scope > td[data-column="${ctx}"] a[href]`) : null;
    if (inContext) return inContext;
    const links = tr.querySelectorAll<HTMLAnchorElement>(':scope > td:not(.a11y-table__actions) a[href]');
    return links.length === 1 ? links[0]! : null;
  }
  /** Run an action as its form would: the submit event, the `a11y-table-action` event, and the submission unless the host prevents it. */
  #runAction(form: HTMLFormElement): void { form.requestSubmit(); }
  /** The data row focus or the pointer is in, when it is this table's. */
  #actionRow(target: Element): HTMLTableRowElement | null {
    const tr = target.closest<HTMLTableRowElement>('tr[data-id]:not([data-group])');
    return tr && tr.parentElement === this.#tbody ? tr : null;
  }
  /** Keys in a data row: a shortcut runs its action (GRID-56c), Shift+F10 or the Menu key opens the menu (GRID-56b), and in table mode the toolbar's arrows move its tab stop (GRID-56a). */
  #onActionKeys = (e: KeyboardEvent): void => {
    if (this.#editing) return;
    const target = e.target as HTMLElement;
    if (target.matches(TEXT_FIELD)) return;
    const tr = this.#actionRow(target); if (!tr) return;
    if (e.key !== 'Shift' && (e.altKey || e.ctrlKey || e.metaKey || e.key.length > 1)) {
      for (const f of tr.querySelectorAll<HTMLFormElement>('form.a11y-table__action[data-keys]')) {
        if (chordsOf(f).some((k) => matchesChord(e, k))) { e.preventDefault(); e.stopImmediatePropagation(); this.#runAction(f); return; }
      }
    }
    if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
      if (tr.querySelector('form.a11y-table__action')) { e.preventDefault(); e.stopImmediatePropagation(); this.#openMenu(tr, null); }
      return;
    }
    const bar = target.closest<HTMLElement>('.a11y-table__toolbar');
    if (!bar || this.#grid || this.#rows) return; // rows mode moves along the whole row's controls (GRID-56d)
    const controls = [...bar.querySelectorAll<HTMLElement>('button, a[href]')];
    const i = controls.indexOf(target.closest<HTMLElement>('button, a[href]')!);
    let n: number;
    switch (e.key) {
      case 'ArrowRight': n = (i + 1) % controls.length; break;
      case 'ArrowLeft': n = (i - 1 + controls.length) % controls.length; break;
      case 'Home': n = 0; break;
      case 'End': n = controls.length - 1; break;
      default: return;
    }
    e.preventDefault();
    const got = this.#focusIn(controls[n]!, tr); if (got && bar.contains(got)) this.#rove(tr, got);
  };
  /** A double click on a data row, away from its controls and from a cell being edited, runs its primary action (GRID-56c). */
  #onDblclick = (e: MouseEvent): void => {
    const target = e.target as HTMLElement;
    const widget = target.closest<HTMLElement>(INTERACTIVE); // the current cell carries tabindex="0" in grid mode: not a control
    if (this.#editing || (widget && !widget.matches('td, th, tr')) || target.matches(TEXT_FIELD)) return; // a row or cell with a tabindex is not a control
    const tr = this.#actionRow(target), td = target.closest('td');
    if (!tr || !td || this.#canEdit(td)) return;
    const primary = this.#primaryOf(tr);
    if (primary) { e.preventDefault(); this.#runAction(primary); }
  };
  /** The context menu over a data row with actions is the row's actions menu, at the pointer (GRID-56b). */
  #onContextMenu = (e: MouseEvent): void => {
    const target = e.target as HTMLElement;
    if (this.#editing || target.matches(TEXT_FIELD)) return;
    const tr = this.#actionRow(target);
    if (!tr || !tr.querySelector('form.a11y-table__action')) return;
    e.preventDefault();
    if (this.#grid) { const td = target.closest('td'); const at = this.#indexOfNode(tr); if (td && at > 0) this.#moveTo(at, td.cellIndex); }
    else if (this.#rows && !tr.contains(document.activeElement)) tr.focus(); // the row is current, and focus returns to it
    this.#openMenu(tr, { x: e.clientX, y: e.clientY });
  };
  /** Open the actions menu for a row: one `popover="manual" role="menu"`, its items the row's actions, at the pointer, under the row's start, or hanging from the menu button. */
  #openMenu(tr: HTMLTableRowElement, origin: { x: number; y: number; align?: 'start' | 'end' } | null, opener?: HTMLButtonElement): void {
    this.#closeMenu(false);
    const forms = [...tr.querySelectorAll<HTMLFormElement>('form.a11y-table__action')];
    if (!forms.length) return;
    let menu = this.#menu;
    if (!menu) {
      menu = document.createElement('div'); menu.className = 'a11y-table__menu'; menu.id = `${this.#name ? `${this.#name}-` : 'a11y-table-'}menu`;
      menu.setAttribute('role', 'menu'); menu.setAttribute('popover', 'manual');
      menu.addEventListener('keydown', this.#onMenuKeydown);
      menu.addEventListener('click', (e) => {
        const item = (e.target as Element).closest<HTMLElement>('[role="menuitem"]'); const row = this.#menuRow;
        if (!item || !row) return;
        const form = row.querySelectorAll<HTMLFormElement>('form.a11y-table__action')[Number(item.dataset.index)];
        this.#closeMenu(true); // focus is back on the row before the action runs, unless the host then takes it
        if (form) this.#runAction(form);
      });
      this.append(menu); this.#menu = menu;
    }
    if (typeof menu.showPopover !== 'function') return; // no popover support: the toolbar still offers every action
    menu.setAttribute('aria-label', `Actions for ${actionContext(forms[0]) || tr.dataset.id}`);
    menu.replaceChildren(...forms.map((f, i) => {
      const item = document.createElement('button'); item.type = 'button'; item.setAttribute('role', 'menuitem'); item.tabIndex = -1; item.dataset.index = String(i);
      if (f.querySelector('button')?.classList.contains('dangerous')) item.classList.add('dangerous');
      const label = document.createElement('span'); label.className = 'a11y-table__menulabel'; label.textContent = actionFromForm(f).label; item.append(label);
      const keys = chordsOf(f); if (keys.length) { item.setAttribute('aria-keyshortcuts', keyshortcuts(keys)); item.append(this.#kbd(keys[0]!)); }
      return item;
    }));
    this.#menuRow = tr; tr.dataset.menu = 'open'; tr.dataset.menuFrom = opener ? 'button' : origin ? 'pointer' : 'keyboard'; // the row the menu is for, and what opened it, for the stylesheet (rows mode keeps its actions line drawn)
    const active = document.activeElement as HTMLElement | null;
    this.#menuReturn = opener ?? (this.#grid ? tr.querySelector<HTMLElement>('td[tabindex="0"]') ?? tr.cells[0]! : this.#rows ? (active && tr.contains(active) ? active : tr) : tr.querySelector<HTMLElement>('.a11y-table__toolbar [tabindex="0"], .a11y-table__toolbar button'));
    opener?.setAttribute('aria-expanded', 'true');
    const rect = tr.getBoundingClientRect();
    const o = origin ?? { x: rect.left + 16, y: rect.bottom };
    menu.style.left = `${o.x}px`; menu.style.top = `${o.y}px`;
    menu.showPopover();
    const m = menu.getBoundingClientRect(); // now that it has a size: hang an end-aligned menu from its edge and keep it in the viewport
    const x = Math.max(8, Math.min(o.align === 'end' ? o.x - m.width : o.x, window.innerWidth - m.width - 8));
    const y = Math.max(8, Math.min(o.y, window.innerHeight - m.height - 8));
    menu.style.left = `${x}px`; menu.style.top = `${y}px`;
    menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    this.#menuDismiss = new AbortController();
    const { signal } = this.#menuDismiss;
    document.addEventListener('pointerdown', (ev) => { if (!(ev.target instanceof Node) || !menu!.contains(ev.target)) this.#closeMenu(false); }, { capture: true, signal });
    window.addEventListener('resize', () => this.#closeMenu(false), { signal });
    menu.addEventListener('toggle', (ev) => { if ((ev as ToggleEvent).newState === 'closed') this.#closeMenu(false); }, { signal });
  }
  /** Close the menu; with `refocus`, focus goes back where it came from (the row's cell, its toolbar's tab stop, or the menu button). */
  #closeMenu(refocus: boolean): void {
    const menu = this.#menu;
    if (!menu || !this.#menuRow) return;
    this.#menuDismiss?.abort(); this.#menuDismiss = null;
    const back = this.#menuReturn, row = this.#menuRow; this.#menuRow = null; this.#menuReturn = null;
    if (menu.matches(':popover-open')) menu.hidePopover();
    // focus goes back before the button reads collapsed: in rows mode the actions line is drawn while the menu is open or the row has focus, and a hidden button cannot take focus
    if (refocus && back?.isConnected) { const tr = back.closest('tr'); if (tr && this.#rows && row.dataset.menuFrom !== 'pointer') tr.dataset.focus = 'keyboard'; const got = tr ? this.#focusIn(back, tr) : (back.focus(), back); if (tr && got && got !== tr && got.closest('.a11y-table__toolbar, tr')) this.#rove(tr, got); }
    for (const mb of this.#table.querySelectorAll('.a11y-table__menubutton[aria-expanded="true"]')) mb.setAttribute('aria-expanded', 'false');
    delete row.dataset.menu; delete row.dataset.menuFrom;
  }
  /** Keys in the menu: Up and Down wrap, Home and End, a letter jumps to the next item starting with it, Escape and Tab close and return focus. */
  #onMenuKeydown = (e: KeyboardEvent): void => {
    const items = [...(this.#menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(e.target as HTMLElement);
    const go = (n: number) => { e.preventDefault(); items[(n + items.length) % items.length]?.focus(); };
    switch (e.key) {
      case 'ArrowDown': go(i + 1); return;
      case 'ArrowUp': go(i - 1); return;
      case 'Home': go(0); return;
      case 'End': go(items.length - 1); return;
      case 'Escape': e.preventDefault(); e.stopPropagation(); this.#closeMenu(true); return;
      case 'Tab': e.preventDefault(); this.#closeMenu(true); return;
      default: {
        if (e.key.length !== 1 || e.altKey || e.ctrlKey || e.metaKey) return;
        const letter = e.key.toLowerCase();
        const hit = [...items.slice(i + 1), ...items.slice(0, i + 1)].find((el) => (el.querySelector('.a11y-table__menulabel')?.textContent ?? '').trim().toLowerCase().startsWith(letter));
        if (hit) { e.preventDefault(); hit.focus(); }
      }
    }
  };

  // ---- rows mode (GRID-56d): the rows as the media browser's listing, one tab stop with a roving tabindex ----------
  /** Rows mode is on: the `rows` attribute, in table mode (grid mode keeps its cell model). */
  #setRowsMode(on: boolean): void {
    if (on === this.#rows) return;
    this.#rows = on;
    const t = this.#table;
    if (on) {
      t.setAttribute('role', 'grid');
      if (this.#multi()) t.setAttribute('aria-multiselectable', 'true');
      let help = this.querySelector<HTMLElement>('.a11y-table__help--rows');
      if (!help) {
        help = document.createElement('p'); help.className = 'a11y-table__help a11y-table__help--rows visually-hidden'; help.id = `a11y-table-rows-help-${Math.random().toString(36).slice(2, 8)}`;
        help.textContent = 'Use the up and down arrow keys to move between rows, Home and End for the first and last, the right arrow key for a row\'s controls and actions, and Escape to return to the row.' + (t.querySelector('.a11y-table__action[data-primary]') ? ' Enter on a row runs its primary action.' : '') + (this.#columns.some((c) => c.type === 'link' && !(c.hidden && !isRedacted(c))) ? (t.querySelector('.a11y-table__action[data-primary]') ? ' On a row without a primary action, Enter follows its link.' : ' Enter on a row follows its link.') : '') + (t.querySelector('.a11y-table__action') ? ' Shift F10 opens a row\'s actions menu.' : '') + (this.#selectable() ? ' Space selects a row.' : '') + (this.#columns.some((c) => c.groupable) ? ' Enter on a group row expands or collapses it.' : '') + (t.querySelector('.a11y-table__disclose') ? ' Down Arrow on a row with its details shown moves into them.' : '');
        t.insertAdjacentElement('beforebegin', help);
      }
      t.setAttribute('aria-describedby', help.id);
      // the layout's column count: the drawn columns without the actions column, plus the selection column
      t.style.setProperty('--_a11y-cols', String(this.#columns.filter((c) => !isActions(c) && !(c.hidden && !isRedacted(c))).length + (this.#select ? 1 : 0)));
      for (const tr of t.tHead?.rows ?? []) { tr.setAttribute('role', 'row'); for (const th of tr.cells) th.setAttribute('role', 'columnheader'); }
      for (const tr of this.#tbody.rows) this.#prepareRowsRow(tr);
      this.#settleCurrentRow();
      t.addEventListener('keydown', this.#onRowsKeydown);
      t.addEventListener('focusin', this.#onRowsFocusin);
      t.addEventListener('focusout', this.#onRowsFocusout);
    } else {
      t.removeAttribute('role'); t.removeAttribute('aria-multiselectable'); t.removeAttribute('aria-describedby');
      t.style.removeProperty('--_a11y-cols');
      this.querySelector('.a11y-table__help--rows')?.remove();
      for (const tr of t.tHead?.rows ?? []) { tr.removeAttribute('role'); for (const th of tr.cells) th.removeAttribute('role'); }
      for (const tr of this.#tbody.rows) {
        for (const a of ['tabindex', 'role', 'aria-label', 'aria-selected', 'data-focus']) tr.removeAttribute(a);
        for (const td of tr.cells) td.removeAttribute('role');
        for (const w of tr.querySelectorAll<HTMLElement>(ROW_CONTROLS)) w.removeAttribute('tabindex');
        this.#rove(tr); // table mode: the toolbar's tab stop
      }
      t.removeEventListener('keydown', this.#onRowsKeydown);
      t.removeEventListener('focusin', this.#onRowsFocusin);
      t.removeEventListener('focusout', this.#onRowsFocusout);
    }
  }
  /** A row as rows mode needs it: a focus target at -1 (the current row is settled separately), explicit row and cell roles (the layout changes `display`, which WebKit takes the table roles from), its name, its selection. */
  #prepareRowsRow(tr: HTMLTableRowElement): void {
    if (tr.classList.contains('a11y-table__spacer')) return;
    if (tr.tabIndex !== 0) tr.tabIndex = -1;
    tr.setAttribute('role', 'row');
    for (const td of tr.cells) td.setAttribute('role', td.tagName === 'TH' ? 'rowheader' : 'gridcell');
    tr.setAttribute('aria-label', this.#rowLabel(tr));
    if (this.#selectable() && tr.dataset.id && !tr.hasAttribute('data-group')) tr.setAttribute('aria-selected', String(this.#selected.has(tr.dataset.id)));
    this.#rove(tr);
  }
  /** What a row is called: the context column's text (the actions column's `context`, else the selection's, else the detail's, else the first drawn column), a group's label and count, "Details for {row}" for a detail row. */
  #rowLabel(tr: HTMLTableRowElement): string {
    if (tr.dataset.detailOf) { const own = this.#rowNodes.get(tr.dataset.detailOf); return `Details for ${own ? this.#rowLabel(own) : tr.dataset.detailOf}`; }
    if (tr.hasAttribute('data-group')) return tr.querySelector('.a11y-table__groupcell')?.textContent?.replace(/\s+/g, ' ').trim() || tr.dataset.id || '';
    const ctx = this.#columns.find(isActions)?.context ?? this.#select?.context ?? this.#detailContext;
    const c = (ctx && this.#columnById(ctx)) || this.#columns.find((x) => !isActions(x) && !(x.hidden && !isRedacted(x)));
    const td = c ? tr.querySelector<HTMLTableCellElement>(`td[data-column="${c.id}"]`) : null;
    return (td && cellText(td)) || tr.dataset.id || '';
  }
  /** The rows the arrows move over: the body's rows in order, spacers left out. */
  #rowTargets(): HTMLTableRowElement[] { return [...this.#tbody.rows].filter((tr) => !tr.classList.contains('a11y-table__spacer')); }
  /** Exactly one body row is the tab stop; after a render the current row may be gone, and the first row takes over. */
  #settleCurrentRow(): void {
    const current = [...this.#tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr[tabindex="0"]')];
    if (current.length === 1) { this.#rove(current[0]!); return; }
    for (const tr of current.slice(1)) { tr.tabIndex = -1; this.#rove(tr); }
    if (!current.length) { const first = this.#rowTargets()[0]; if (first) { first.tabIndex = 0; this.#rove(first); } }
  }
  /** Make a row the tab stop, with `control` (or its last stop) as its roving control. */
  #setCurrentRow(tr: HTMLTableRowElement, control?: HTMLElement): void {
    for (const old of this.#tbody.querySelectorAll<HTMLTableRowElement>(':scope > tr[tabindex="0"]')) if (old !== tr) { old.tabIndex = -1; this.#rove(old); }
    tr.tabIndex = 0;
    this.#rove(tr, control);
  }
  /** The current row's controls are one stop (`current`, the one that was, or the first); every other row's controls are -1. */
  #roveRow(tr: HTMLTableRowElement, current?: HTMLElement): void {
    const controls = [...tr.querySelectorAll<HTMLElement>(ROW_CONTROLS)];
    const stop = tr.tabIndex === 0 ? (current && controls.includes(current) ? current : controls.find((c) => c.tabIndex === 0) ?? controls[0]) : null;
    for (const c of controls) c.tabIndex = c === stop ? 0 : -1;
  }
  /** Focus lands in a body row: that row is current, and a control inside it is its stop. Keyboard focus (`:focus-visible`) marks the row `data-focus="keyboard"` (GRID-56e). */
  #onRowsFocusin = (e: FocusEvent): void => {
    const target = e.target as HTMLElement;
    const tr = target.closest('tr');
    if (!tr || tr.parentElement !== this.#tbody || tr.classList.contains('a11y-table__spacer')) return;
    if (target.matches(':focus-visible')) tr.dataset.focus = 'keyboard';
    const control = target === tr ? undefined : target.closest<HTMLElement>(ROW_CONTROLS) ?? undefined;
    if (tr.tabIndex === 0 && !control) return;
    this.#setCurrentRow(tr, control);
  };
  /** Focus leaves a body row for another row, the page or nowhere: the row's keyboard mark goes (a move within the row keeps it, so the actions line it draws never hides a control under the keys). */
  #onRowsFocusout = (e: FocusEvent): void => {
    const tr = (e.target as HTMLElement).closest('tr');
    if (tr && !(e.relatedTarget instanceof Node && tr.contains(e.relatedTarget))) delete tr.dataset.focus;
  };
  /** Keys in rows mode: Up and Down between rows (from a control too), Home and End, Page Up and Page Down; Right into a row's controls, Right and Left along them (Right wraps, Left on the first returns to the row), Escape back to the row; Enter runs the primary action or toggles a group; Space selects. */
  #onRowsKeydown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return; // a shortcut, or the browser's
    const target = e.target as HTMLElement;
    if (target.matches(TEXT_FIELD)) return;
    const tr = target.closest('tr');
    if (!tr || tr.parentElement !== this.#tbody || tr.classList.contains('a11y-table__spacer')) return;
    const onRow = target === tr;
    const control = onRow ? null : target.closest<HTMLElement>(ROW_CONTROLS);
    if (!onRow && !control) return;
    tr.dataset.focus = 'keyboard'; // the keys are in use: the actions line is drawn before the controls are counted
    const rows = this.#rowTargets(), at = rows.indexOf(tr);
    const step = this.#pageStep(tr);
    const go = (i: number, o?: FocusOptions) => { const next = rows[Math.max(0, Math.min(i, rows.length - 1))]; if (next) { next.dataset.focus = 'keyboard'; next.focus(o); e.preventDefault(); } return next; };
    const controls = [...tr.querySelectorAll<HTMLElement>(ROW_CONTROLS)].filter((c) => c.offsetParent !== null || c === control); // the hidden actions line is drawn once the row has focus
    const group = tr.hasAttribute('data-group') ? tr.dataset.id! : null;
    switch (e.key) {
      case 'ArrowDown': go(at + 1); return;
      case 'ArrowUp': go(at - 1); return;
      case 'PageDown': this.#page(tr, (o) => go(at + step, o)); return; // from a control too, as Up and Down (GRID-94a)
      case 'PageUp': this.#page(tr, (o) => go(at - step, o)); return;
      case 'Home': if (onRow) go(0); else if (controls[0]) { this.#focusIn(controls[0], tr); e.preventDefault(); } return;
      case 'End': if (onRow) go(rows.length - 1); else if (controls.length) { this.#focusIn(controls[controls.length - 1]!, tr); e.preventDefault(); } return;
      case 'ArrowRight': {
        if (onRow && group && tr.dataset.expanded !== 'true') { e.preventDefault(); void this.#toggleGroup(group, 'row'); return; }
        const i = control ? controls.indexOf(control) : -1;
        const next = controls[(i + 1) % Math.max(1, controls.length)];
        if (next) { this.#focusIn(next, tr); e.preventDefault(); }
        return;
      }
      case 'ArrowLeft': {
        if (onRow) { if (group && tr.dataset.expanded === 'true') { e.preventDefault(); void this.#toggleGroup(group, 'row'); } return; }
        const i = controls.indexOf(control!);
        e.preventDefault();
        if (i <= 0) tr.focus(); else this.#focusIn(controls[i - 1]!, tr);
        return;
      }
      case 'Escape': if (control) { e.preventDefault(); tr.focus(); } return;
      case 'Enter': {
        if (!onRow || e.shiftKey) return; // a control's own Enter; a modified Enter is the browser's
        if (group) { e.preventDefault(); void this.#toggleGroup(group, 'row'); return; }
        if (!tr.dataset.id) return;
        const primary = this.#primaryOf(tr);
        if (primary) { e.preventDefault(); this.#runAction(primary); return; }
        const link = this.#loneLink(tr); // no primary action: the row's link, if it has one (its context column's, else its only one)
        if (link) { e.preventDefault(); link.click(); }
        return;
      }
      case ' ': {
        if (!onRow) return;
        if (group) { e.preventDefault(); void this.#toggleGroup(group, 'row'); }
        else if (tr.dataset.id && this.#selectable()) { e.preventDefault(); this.#toggleSelect(tr); }
        return;
      }
      default:
    }
  };

  /** Focus the next or previous control inside the cell; false when there is none that way (the key then keeps its default). */
  #siblingWidget(cell: HTMLTableCellElement, from: HTMLElement, step: 1 | -1): boolean {
    const widgets = [...cell.querySelectorAll<HTMLElement>(INTERACTIVE)];
    const next = widgets[widgets.indexOf(from.closest<HTMLElement>(INTERACTIVE)!) + step];
    if (!next) return false;
    this.#focusIn(next, cell.closest('tr')!);
    return true;
  }

  #toggleSelect(tr: HTMLTableRowElement): void { this.#setSelected(tr, !this.#selected.has(tr.dataset.id!)); }
  /** Select or deselect a row: the set, the row's `aria-selected` (grid mode), its checkbox (a selection column) and the event. */
  #setSelected(tr: HTMLTableRowElement, on: boolean): void {
    const id = tr.dataset.id!;
    if (on === this.#selected.has(id)) { this.#reflectSelected(tr); return; }
    if (on) { if (!this.#multi()) { for (const old of this.#selected) { const node = this.#rowNodes.get(old); if (node) { this.#selected.delete(old); this.#reflectSelected(node); } } this.#selected.clear(); } this.#selected.add(id); }
    else this.#selected.delete(id);
    this.#reflectSelected(tr);
    this.dispatchEvent(new CustomEvent('a11y-table-select', { bubbles: true, detail: { selected: this.selected } }));
  }
  #reflectSelected(tr: HTMLTableRowElement): void {
    const on = this.#selected.has(tr.dataset.id!);
    if (this.#grid || this.#rows) tr.setAttribute('aria-selected', String(on));
    const box = tr.querySelector<HTMLInputElement>('td.a11y-table__select input[type="checkbox"]');
    if (box && box.checked !== on) box.checked = on;
  }

  #columnById(id: string): Column | undefined { return this.#columns.find((c) => c.id === id); }
  #column(cell: HTMLTableCellElement): Column | undefined { return this.#columnById(cell.dataset.column!); }
  /** Editable columns only: a column without `data-editable`, and a redacted one whatever it says, keep Enter, F2 and typing inert. */
  #canEdit(cell: HTMLTableCellElement): boolean { return this.hasAttribute('editable') && cell.tagName === 'TD' && !cell.parentElement!.hasAttribute('data-group') && !!this.#column(cell)?.editable; }

  #startEdit(td: HTMLTableCellElement, initial?: string): void {
    const column = this.#column(td)!;
    // the value's text: a ruby reading is not part of it; a formatted date (GRID-51a) opens with its full form, so the time is not lost
    const previous = column.format && td.dataset.value !== undefined ? formatCellFull(column, td.dataset.value, this.#locale) : cellText(td);
    const html = td.innerHTML;
    const input = document.createElement('input');
    input.type = 'text'; input.value = initial ?? previous; input.setAttribute('aria-label', `${column.label}, editing`);
    if (column.type === 'number') input.inputMode = 'decimal';
    td.classList.add('a11y-table__editing'); td.replaceChildren(input);
    this.#editing = { td, input, previous, html };
    input.addEventListener('blur', this.#onEditBlur);
    input.focus(); if (initial === undefined) input.select();
  }

  #onEditBlur = (): void => { if (this.#editing) this.#commitEdit(); };

  #editKey(e: KeyboardEvent): void {
    if (e.key === 'Enter') { e.preventDefault(); this.#commitEdit(); this.#editing?.td.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); this.#cancelEdit(); }
    else if (e.key === 'Tab') { this.#commitEdit(); } // then Tab leaves the grid, as from any cell
    e.stopPropagation();
  }

  #endEdit(): HTMLTableCellElement {
    const { td, input } = this.#editing!;
    input.removeEventListener('blur', this.#onEditBlur);
    this.#editing = null;
    td.classList.remove('a11y-table__editing');
    return td;
  }

  #cancelEdit(): void { const { html } = this.#editing!; const td = this.#endEdit(); td.innerHTML = html; td.focus(); }

  #commitEdit(): void {
    const { td, input, previous, html } = this.#editing!;
    const column = this.#column(td)!;
    const value = parseCell(column, input.value);
    const text = formatCellFull(column, value, this.#locale);
    this.#endEdit();
    if (text === previous) { td.innerHTML = html; td.focus(); return; }
    const tr = td.parentElement as HTMLTableRowElement;
    if (column.type !== 'text' && value !== null) td.dataset.value = String(value); else delete td.dataset.value;
    this.#engine?.update(tr.dataset.id!, column.id, value); // the engine re-sorts on the next query; the row stays put now
    // repaint from the row so a ruby reading and the cell's language survive the edit
    const row = this.#view?.rows.find((r) => r?.id === tr.dataset.id);
    if (row) { row.cells[column.id] = value; td.innerHTML = this.#cellHtml(row, column); } else td.textContent = text;
    td.focus();
    this.dispatchEvent(new CustomEvent('a11y-table-change', { bubbles: true, detail: { rowId: tr.dataset.id, columnId: column.id, value, previous } }));
  }
}
