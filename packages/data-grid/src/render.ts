// Pure functions from data to markup. The server renders the whole no-JS page with them; the element renders rows and
// header cells with the same functions, so there is one definition of the table's HTML.
import { DEFAULT_PAGE_SIZE, MAX_GROUP_DEPTH, cellLang, detailId, formatCell, formatCellFull, idPrefix, isActions, isRedacted, isTemporal, linkTarget, nextDir, normalizeColumn, opensOwnTab, pageSizeOptions, paramName, parseRange, queryParams, toWallTime, toggleDetail, toggleExpanded } from './data.js';
import type { Action, Column, Facet, Query, QueryDefaults, Row, Selection, View } from './types.js';

/**
 * What a row's markup depends on beyond the row and the columns: the grid's own-tab setting, the selection column and
 * which rows are selected (`selected` wins over `select.selected`; `name` is kept for hosts that pass it).
 */
export interface CellOptions { newTabs?: boolean; name?: string; select?: Selection; selected?: ReadonlySet<string>; disclose?: Disclose }
/** How rows with a `detail` draw their toggle (GRID-59): a link to the toggled query (no JS) or a button the element handles; `span` is the detail cell's colspan. */
export interface Disclose {
  control: 'link' | 'button';
  query: Query;
  href?: (patch: Partial<Query>) => string;
  /** Drawn columns plus the selection column: what the detail cell spans. */
  span: number;
  /** The column whose text names the row in the toggle's accessible name ("Details for EXC-0004"). Default: the first drawn column. */
  context?: string;
}
/** The first drawn column: the one whose cell holds a row's detail toggle. */
export const firstDrawn = (columns: readonly Column[]): Column | undefined => columns.find((c) => !(c.hidden && !isRedacted(c)));
/** The text inside a link that opens its own tab, visually hidden, so the link's name says what it does. */
export const OWN_TAB_TEXT = ' (opens in its own tab)';
/** The same for a `newTab: 'blank'` column, whose links open a fresh tab every time. */
export const NEW_TAB_TEXT = ' (opens in a new tab)';

export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const nf = new Intl.NumberFormat('en-US');
export const num = (n: number): string => nf.format(n);

/** The search syntax in one sentence, shown under the filter and read as the input's description; `examples` come from the grid's own columns. */
export const searchHintText = (examples: readonly string[]): string => `Words match anywhere; column:value narrows a column${examples.length ? ` (${examples.join(', ')})` : ''}; quotes group words; -column:value excludes.`;
/** The hint with the demo's examples, for pages that render no columns. */
export const SEARCH_HINT = searchHintText(['status:active', 'amount:100..500', 'joined:2024']);
const quoteValue = (v: string): string => (/\s/.test(v) ? `"${v}"` : v);
/**
 * Example terms for this grid's columns, so the hint never names a column the grid lacks and every example finds
 * rows: a `values` facet's first value, a number column's range (its range facet's extremes when computed, else the
 * extremes among `rows`, the page shown; no example when neither says anything) and a date or datetime column's
 * year, at most one of each.
 */
export function searchExamples(columns: readonly Column[], facets?: Record<string, Facet>, rows: readonly Row[] = []): string[] {
  const usable = columns.map(normalizeColumn).filter((c) => !isRedacted(c) && !isActions(c) && !c.hidden);
  const out: string[] = [];
  const values = usable.find((c) => c.facet === 'values');
  if (values) { const f = facets?.[values.id]; const first = f?.kind === 'values' ? f.values.find(([v]) => v !== '')?.[0] : undefined; if (first !== undefined) out.push(`${values.id}:${quoteValue(first)}`); }
  const number = usable.find((c) => c.type === 'number');
  if (number) {
    const f = facets?.[number.id];
    let lo: number | null = null, hi: number | null = null;
    if (f?.kind === 'range') { if (typeof f.min === 'number') lo = f.min; if (typeof f.max === 'number') hi = f.max; }
    else for (const r of rows) { if (r.group) continue; const v = r.cells[number.id]; if (typeof v !== 'number' || Number.isNaN(v)) continue; if (lo === null || v < lo) lo = v; if (hi === null || v > hi) hi = v; }
    if (lo !== null && hi !== null) { const a = Math.floor(lo), b = Math.ceil(hi); out.push(a === b ? `${number.id}:${a}` : `${number.id}:${a}..${b}`); }
  }
  const temporal = usable.find((c) => isTemporal(c));
  if (temporal) { const f = facets?.[temporal.id]; const from = f?.kind === 'range' && f.min ? String(temporal.type === 'datetime' ? toWallTime(f.min, temporal.timeZone) : f.min).slice(0, 4) : ''; out.push(`${temporal.id}:${/^\d{4}$/.test(from) ? from : new Date().getUTCFullYear()}`); }
  if (!out.length) { const text = usable.find((c) => c.type === 'text' || c.type === 'link'); if (text) out.push(`${text.id}:word`); }
  return out;
}

/** A link to the same page with part of the query changed. Params outside the query protocol are kept. */
export function linkTo(path: string, query: Query, patch: Partial<Query>, keep: URLSearchParams = new URLSearchParams(), name?: string, defaults?: QueryDefaults): string {
  const p = queryParams({ ...query, ...patch }, keep, name, defaults);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}

export interface TableOptions {
  title: string;
  columns: readonly Column[];
  view: View;
  query: Query;
  /** Size of the whole dataset, for the caption. */
  count: number;
  /** Builds the no-JS href for a query change. */
  href: (patch: Partial<Query>) => string;
  /** Row offset in the whole set is announced as aria-rowindex when the table shows a page of a larger set. */
  locale?: string;
  /** Extra class on the table (the content-visibility experiment). */
  tableClass?: string;
  /** The grid's name, for the link targets of a named grid. */
  name?: string;
  /** The selection column (GRID-58), first in every row. */
  select?: Selection;
  /** Detail rows (GRID-59) for rows that carry a `detail`: the column that names the row in each toggle's name. */
  detail?: { context?: string };
}

export function countText(view: View, query: Query, count: number): string {
  const fielded = Object.values(query.filters).some(Boolean);
  if (!query.filter && !fielded) return `${num(count)} rows`;
  const what = query.filter ? `“${query.filter}”${fielded ? ' and the field filters' : ''}` : 'the field filters';
  return `${num(view.total)} of ${num(count)} rows match ${what}`;
}

const labels = (ids: readonly string[], columns: readonly Column[]): string => ids.map((id) => columns.find((c) => c.id === id)?.label ?? id).join(', then ');

/** The rows on screen of a continuous scroll (GRID-69a), 1-based and inclusive: "Rows 4,001 to 4,040 of 300,000". */
export const rowsText = (inView: readonly [number, number], visible: number): string => `Rows ${num(inView[0])} to ${num(inView[1])} of ${num(visible)}`;

/**
 * What the live region says after a change (table mode) and what the caption summary shows. With `inView`, the rows
 * on screen of a continuous scroll over a `src` dataset take the place of the page (GRID-69a).
 */
export function statusText(view: View, query: Query, columns: readonly Column[], count: number, inView?: readonly [number, number]): string {
  const parts: string[] = [];
  if (query.sort) { const c = columns.find((x) => x.id === query.sort!.id); if (c) parts.push(`Sorted by ${c.label}, ${query.sort.dir}.`); }
  if (query.groupBy.length) parts.push(`Grouped by ${labels(query.groupBy, columns)}: ${num(view.groupKeys?.filter((k) => !k.includes('>')).length ?? 0)} groups.`);
  parts.push(countText(view, query, count) + '.');
  if (inView) parts.push(rowsText(inView, view.visible) + '.');
  else if (view.pageCount > 1) parts.push(`Page ${num(view.page)} of ${num(view.pageCount)}.`);
  return parts.join(' ');
}

export function renderHeaderCell(column: Column, query: Query, href: (patch: Partial<Query>) => string, control: 'link' | 'button' = 'link'): string {
  column = normalizeColumn(column); // a redacted header carries its type and nothing else: no sort control, no flags
  const sorted = query.sort?.id === column.id && column.sortable; // normalised: a redacted or actions column is never sortable
  const ariaSort = sorted ? ` aria-sort="${query.sort!.dir}"` : '';
  let content = esc(column.label);
  if (column.sortable && !column.hidden) {
    const dir = nextDir(query.sort, column.id);
    content = control === 'link'
      ? `<a href="${esc(href({ sort: { id: column.id, dir }, page: 1 }))}" rel="nofollow">${esc(column.label)}</a>`
      : `<button type="button" data-sort="${esc(column.id)}">${esc(column.label)}</button>`;
  }
  const meta = `${column.sortable ? ' data-sortable' : ''}${column.editable ? ' data-editable' : ''}${column.groupable ? ' data-groupable' : ''}${column.aggregate ? ` data-aggregate="${column.aggregate}"` : ''}${column.facet ? ` data-facet="${column.facet}"` : ''}`
    + `${column.lang ? ` data-lang="${esc(column.lang)}"` : ''}${column.sortBy ? ` data-sort-by="${esc(column.sortBy)}"` : ''}${column.ruby ? ` data-ruby="${esc(column.ruby)}"` : ''}${column.hidden ? ' data-hidden hidden' : ''}`
    + `${column.type === 'datetime' ? ` data-time-zone="${esc(column.timeZone)}"` : ''}${column.format && isTemporal(column) ? ` data-format="${esc(JSON.stringify(column.format))}"` : ''}${isActions(column) && column.context ? ` data-context="${esc(column.context)}"` : ''}${column.type === 'link' && column.newTab !== undefined ? ` data-new-tab="${column.newTab}"` : ''}`;
  return `<th scope="col" data-column="${esc(column.id)}" data-type="${column.type}"${meta}${ariaSort}>${content}</th>`;
}

/** The text that names a row inside an action's accessible name: the `context` column's cell, else the first drawn column's. */
export function rowContext(row: Row, column: Column, columns: readonly Column[], locale = 'en-US'): string {
  return contextText(row, column.context, columns, locale, column);
}
/** The text that names a row: the cell of the column `contextId` names, else of the first drawn column that is not `except` or an actions column. */
export function contextText(row: Row, contextId: string | undefined, columns: readonly Column[], locale = 'en-US', except?: Column): string {
  const c = (contextId && columns.find((x) => x.id === contextId)) || columns.find((x) => x !== except && !isActions(x) && !(x.hidden && !isRedacted(x)));
  if (!c) return '';
  return isRedacted(c) ? row.display?.[c.id] ?? '' : formatCell(c, row.cells[c.id] ?? null, locale);
}
/** The selection column's header: no `data-column` (it is no data column), its options as `data-select-*`, and a hidden "Select". */
export function renderSelectHeader(select: Selection): string {
  return `<th scope="col" class="a11y-table__select" data-select="${esc(select.name)}"${select.form ? ` data-select-form="${esc(select.form)}"` : ''}${select.context ? ` data-select-context="${esc(select.context)}"` : ''}><span class="visually-hidden">Select</span></th>`;
}
/** A data row's selection cell: a checkbox named for the host's form, valued with the row's id, labelled "Select {row}" through visually hidden text. */
export function renderSelectCell(row: Row, columns: readonly Column[], select: Selection, checked: boolean, locale = 'en-US'): string {
  const context = contextText(row, select.context, columns, locale) || row.id;
  return `<td class="a11y-table__select"><label><input type="checkbox" name="${esc(select.name)}" value="${esc(row.id)}"${select.form ? ` form="${esc(select.form)}"` : ''}${checked ? ' checked' : ''}><span class="visually-hidden">Select ${esc(context)}</span></label></td>`;
}
const isSelected = (row: Row, o: CellOptions): boolean => (o.selected ? o.selected.has(row.id) : !!o.select?.selected?.includes(row.id));
/** Is this row's detail shown. */
export const detailOpen = (row: Row, o: CellOptions): boolean => row.detail !== undefined && !row.group && !!o.disclose?.query.details.includes(row.id);
/**
 * A row's detail toggle, for the first data cell: a link to the URL with the detail toggled (no JS) or a button, with
 * `aria-expanded`, `aria-controls` naming the detail row, and the visually hidden name "Details for {row}". Nothing
 * for a row without a detail.
 */
export function renderDisclose(row: Row, columns: readonly Column[], locale = 'en-US', o: CellOptions = {}): string {
  const d = o.disclose;
  if (!d || row.detail === undefined || row.group) return '';
  const open = d.query.details.includes(row.id);
  const label = `<span class="visually-hidden">Details for ${esc(contextText(row, d.context, columns, locale) || row.id)}</span>`;
  const attrs = `class="a11y-table__disclose" aria-expanded="${open}" aria-controls="${esc(detailId(row.id, o.name))}"`;
  return d.control === 'link'
    ? `<a href="${esc(d.href!({ details: toggleDetail(d.query.details, row.id) }))}" rel="nofollow" ${attrs}>${label}</a>`
    : `<button type="button" data-detail="${esc(row.id)}" ${attrs}>${label}</button>`;
}
/** The detail row under a row whose detail is shown: one cell across the table holding the row's own markup. */
export function renderDetailRow(row: Row, o: CellOptions): string {
  return `<tr class="a11y-table__detail" id="${esc(detailId(row.id, o.name))}" data-detail-of="${esc(row.id)}"${row.tree ? ` data-depth="${row.tree.depth}"` : ''}><td colspan="${o.disclose?.span ?? 1}">${row.detail ?? ''}</td></tr>`;
}
/**
 * One action as a small form: hidden fields and a submit button named "Label row" ("Resolve EXC-0004") through visually
 * hidden text. The form says what the element needs to enhance it (GRID-55): `data-keys` (its chords, space-separated),
 * `data-primary`, and the class `dangerous` on the button.
 */
export const renderAction = (a: Action, context: string): string =>
  `<form method="${a.method === 'get' ? 'get' : 'post'}" action="${esc(a.action)}" class="a11y-table__action"${a.keys?.length ? ` data-keys="${esc(a.keys.join(' '))}"` : ''}${a.primary ? ' data-primary' : ''}>${Object.entries(a.fields ?? {}).map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}<button type="submit"${a.dangerous ? ' class="dangerous"' : ''}>${esc(a.label)}${context ? `<span class="visually-hidden"> ${esc(context)}</span>` : ''}</button></form>`;

/**
 * The content of a body cell: the formatted value, wrapped in `<ruby>` with the ruby column's text as `<rt>` when the
 * column has one and the row a reading. The `<rt>` carries its own `lang` when it differs from the cell's. A date or
 * datetime is a `<time>` with the machine value; with a column `format` (GRID-51a) the short text is followed by the
 * full form, visually hidden and in parentheses, and the `<time>` carries it as `title`. A link column's text is a
 * link to `row.links[column]`; an actions column is its forms.
 */
export function cellContent(row: Row, column: Column, locale = 'en-US', columns: readonly Column[] = [], o: CellOptions = {}): string {
  if (isRedacted(column)) return esc(row.display?.[column.id] ?? '');
  if (isActions(column)) { const context = rowContext(row, column, columns, locale); return (row.actions?.[column.id] ?? []).map((a) => renderAction(a, context)).join(' '); }
  const value = row.cells[column.id] ?? null;
  let text = esc(formatCell(column, value, locale));
  if (text && isTemporal(column)) {
    const full = column.format ? esc(formatCellFull(column, value, locale)) : '';
    text = full && full !== text ? `<time datetime="${esc(value)}" title="${full}">${text}<span class="visually-hidden a11y-table__full"> (${full})</span></time>` : `<time datetime="${esc(value)}">${text}</time>`;
  } else if (text && column.type === 'link') {
    const href = row.links?.[column.id];
    // its own tab: a target unique to the row, and the link says so
    if (href) text = opensOwnTab(column, !!o.newTabs) ? `<a href="${esc(href)}" target="${esc(linkTarget(column, href))}">${text}<span class="visually-hidden">${column.newTab === 'blank' ? NEW_TAB_TEXT : OWN_TAB_TEXT}</span></a>` : `<a href="${esc(href)}">${text}</a>`;
  }
  const rubyColumn = column.ruby ? columns.find((c) => c.id === column.ruby && !isRedacted(c)) : undefined;
  const reading = rubyColumn ? formatCell(rubyColumn, row.cells[rubyColumn.id] ?? null, locale) : '';
  if (!text || !reading) return text;
  const rtLang = rubyColumn!.lang && rubyColumn!.lang !== cellLang(row, column) ? ` lang="${esc(rubyColumn!.lang)}"` : '';
  return `<ruby>${text}<rt${rtLang}>${esc(reading)}</rt></ruby>`;
}
const langAttr = (row: Row, column: Column): string => { const l = cellLang(row, column); return l ? ` lang="${esc(l)}"` : ''; };

/** A redacted cell shows the server's display text and carries no `data-value`; the value, if a row has one, is never read. */
export function renderCell(row: Row, column: Column, locale = 'en-US', columns: readonly Column[] = [], o: CellOptions = {}): string {
  if (column.hidden && !isRedacted(column)) return ''; // parsed and searched, never drawn
  if (isRedacted(column)) return `<td data-column="${esc(column.id)}"${langAttr(row, column)}>${discloseIn(row, column, columns, locale, o)}${cellContent(row, column, locale, columns)}</td>`;
  if (isActions(column)) return `<td data-column="${esc(column.id)}" class="a11y-table__actions">${cellContent(row, column, locale, columns)}</td>`;
  const v = row.cells[column.id] ?? null;
  const raw = column.type !== 'text' && column.type !== 'link' && v !== null ? ` data-value="${esc(v)}"` : '';
  return `<td data-column="${esc(column.id)}"${raw}${langAttr(row, column)}>${discloseIn(row, column, columns, locale, o)}${cellContent(row, column, locale, columns, o)}</td>`;
}
/** The detail toggle when `column` is the first drawn column of a row with a detail, else nothing. */
export const discloseIn = (row: Row, column: Column, columns: readonly Column[], locale: string, o: CellOptions): string =>
  (o.disclose && row.detail !== undefined && firstDrawn(columns) === column ? renderDisclose(row, columns, locale, o) : '');

/** How group rows draw their toggle: a link to the toggled query (no JS) or a button the element handles. */
export interface GroupRender {
  control: 'link' | 'button';
  query: Query;
  groupKeys: readonly string[];
  href?: (patch: Partial<Query>) => string;
  /** The table is a treegrid: rows carry aria-level, aria-setsize, aria-posinset and aria-expanded (ARIA allows them on rows only there). */
  treegrid?: boolean;
}

/** `data-depth` always (it drives the indentation); the ARIA tree attributes only inside a treegrid. */
export const treeAttrs = (row: Row, treegrid = false): string => row.tree ? ` data-depth="${row.tree.depth}"${treegrid ? ` aria-level="${row.tree.depth + 1}" aria-setsize="${row.tree.setSize}" aria-posinset="${row.tree.posInSet}"` : ''}` : '';

/** The text of an aggregate cell on a group row. */
export function formatAggregate(column: Column, value: Row['cells'][string], locale = 'en-US'): string {
  if (value === null || value === undefined) return '';
  if (column.aggregate === 'uniqueCount') return `${num(Number(value))} unique`;
  if (column.aggregate === 'count') return num(Number(value));
  return formatCell(column, value, locale);
}

/** A group row: the first cell holds the toggle and the count, the grouping columns their value, the rest their aggregate; a selection column's cell is empty. */
export function renderGroupRow(row: Row, columns: readonly Column[], index: number | null, locale: string, g: GroupRender, o: CellOptions = {}): string {
  const { group } = row;
  if (!group) return '';
  const ai = index === null ? '' : ` aria-rowindex="${index + 2}"`;
  const groupColumn = columns.find((c) => c.id === group.columnId)!;
  const label = group.value === null ? '(blank)' : formatCell(groupColumn, group.value, locale);
  const labelLang = group.value !== null && groupColumn.lang ? ` lang="${esc(groupColumn.lang)}"` : '';
  const rubyColumn = groupColumn.ruby ? columns.find((c) => c.id === groupColumn.ruby && !isRedacted(c)) : undefined;
  const reading = group.value !== null && rubyColumn ? formatCell(rubyColumn, row.cells[rubyColumn.id] ?? null, locale) : '';
  const labelHtml = reading ? `<ruby>${esc(label)}<rt${rubyColumn!.lang && rubyColumn!.lang !== groupColumn.lang ? ` lang="${esc(rubyColumn!.lang)}"` : ''}>${esc(reading)}</rt></ruby>` : esc(label);
  const toggle = g.control === 'link'
    ? `<a href="${esc(g.href!({ expanded: toggleExpanded(g.query.expanded, group.key, g.groupKeys) }))}" rel="nofollow" aria-expanded="${group.expanded}"${labelLang}>${labelHtml}</a>`
    : `<button type="button" data-toggle="${esc(group.key)}" aria-expanded="${group.expanded}"${labelLang}>${labelHtml}</button>`;
  const first = columns.find((c) => !(c.hidden && !isRedacted(c)));
  const cells = columns.map((c) => {
    if (c.hidden && !isRedacted(c)) return '';
    if (c === first) return `<th scope="row" data-column="${esc(c.id)}" class="a11y-table__groupcell">${toggle} <span class="a11y-table__count">${num(group.count)} rows</span></th>`;
    if (isRedacted(c)) return `<td data-column="${esc(c.id)}"></td>`; // nothing rolls up a redacted column
    const v = row.cells[c.id];
    const level = g.query.groupBy.indexOf(c.id); // a grouping column shows its value down to its own level, its aggregate above it
    if (level !== -1 && level <= (row.tree?.depth ?? 0)) return `<td data-column="${esc(c.id)}"${c.lang && v !== null && v !== undefined ? ` lang="${esc(c.lang)}"` : ''}>${v === null || v === undefined ? '' : esc(formatCell(c, v, locale))}</td>`;
    if (!c.aggregate || v === null || v === undefined) return `<td data-column="${esc(c.id)}"></td>`;
    const raw = c.type !== 'text' && c.type !== 'link' ? ` data-value="${esc(v)}"` : '';
    return `<td data-column="${esc(c.id)}"${raw}>${esc(formatAggregate(c, v, locale))}</td>`;
  }).join('');
  const select = o.select ? '<td class="a11y-table__select"></td>' : '';
  return `<tr data-id="${esc(row.id)}" data-group data-expanded="${group.expanded}"${treeAttrs(row, g.treegrid)}${g.treegrid ? ` aria-expanded="${group.expanded}"` : ''} class="a11y-table__group"${ai}>${select}${cells}</tr>`;
}

/** `index` is the row's 0-based position in the whole visible set; pass it when the table shows one page of more. */
export function renderRow(row: Row, columns: readonly Column[], index: number | null, locale = 'en-US', group?: GroupRender, o: CellOptions = {}): string {
  if (row.group && group) return renderGroupRow(row, columns, index, locale, group, o);
  const ai = index === null ? '' : ` aria-rowindex="${index + 2}"`;
  const select = o.select ? renderSelectCell(row, columns, o.select, isSelected(row, o), locale) : '';
  return `<tr data-id="${esc(row.id)}"${treeAttrs(row, group?.treegrid)}${ai}>${select}${columns.map((c) => renderCell(row, c, locale, columns, o)).join('')}</tr>`;
}

export function renderTable(o: TableOptions): string {
  const paged = o.view.visible > o.view.rows.length;
  const rowcount = paged ? ` aria-rowcount="${o.view.visible + 1}"` : '';
  const head = `<thead><tr>${o.select ? renderSelectHeader(o.select) : ''}${o.columns.map((c) => renderHeaderCell(c, o.query, o.href)).join('')}</tr></thead>`;
  const g: GroupRender = { control: 'link', query: o.query, groupKeys: o.view.groupKeys ?? [], href: o.href };
  const span = o.columns.filter((c) => !(c.hidden && !isRedacted(c))).length + (o.select ? 1 : 0);
  const disclose: Disclose = { control: 'link', query: o.query, href: o.href, span, ...(o.detail?.context ? { context: o.detail.context } : {}) };
  const cells: CellOptions = { newTabs: o.query.newTabs, name: o.name, disclose, ...(o.select ? { select: o.select, selected: new Set(o.select.selected) } : {}) };
  const body = `<tbody>${o.view.rows.map((r, i) => renderRow(r, o.columns, paged ? o.view.start + i : null, o.locale, g, cells) + (detailOpen(r, cells) ? '\n' + renderDetailRow(r, cells) : '')).join('\n')}</tbody>`;
  const cls = ['a11y-table__table', o.tableClass].filter(Boolean).join(' ');
  const detailContext = o.detail?.context ? ` data-detail-context="${esc(o.detail.context)}"` : '';
  return `<table class="${cls}"${rowcount}${detailContext}><caption>${esc(o.title)} <span class="a11y-table__summary">(${esc(countText(o.view, o.query, o.count))})</span></caption>${head}${body}</table>`;
}

function hidden(query: Query, except: string[], name?: string, defaults?: QueryDefaults): string {
  const p = queryParams(query, undefined, name, defaults);
  const bare = (k: string) => (name ? k.slice(name.length + 1) : k);
  for (const k of [...p.keys()]) if (except.includes(bare(k)) || (except.includes('f.*') && bare(k).startsWith('f.'))) p.delete(k);
  return [...p.entries()].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
}

const option = (value: string, text: string, selected: boolean) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(text)}</option>`;

/** The group-by selects: one per level in use plus an empty one, and expand/collapse-all once grouped. */
export function renderGroupControls(query: Query, columns: readonly Column[], control: 'link' | 'button' = 'link', href?: (patch: Partial<Query>) => string, name?: string): string {
  const id = idPrefix(name);
  const groupable = columns.filter((c) => c.groupable && !isRedacted(c) && !c.hidden);
  if (!groupable.length) return '';
  const levels = Math.min(MAX_GROUP_DEPTH, query.groupBy.length + 1);
  const selects: string[] = [];
  for (let i = 0; i < levels; i++) {
    const current = query.groupBy[i] ?? '';
    const options = [option('', i === 0 ? 'None' : 'No further grouping', current === ''), ...groupable.filter((c) => c.id === current || !query.groupBy.includes(c.id)).map((c) => option(c.id, c.label, c.id === current))].join('');
    selects.push(`<label for="${id}g${i + 1}">${i === 0 ? 'Group by' : 'then by'}</label> <select id="${id}g${i + 1}" name="${paramName('g', name)}" data-level="${i}">${options}</select>`);
  }
  let all = '';
  if (query.groupBy.length) {
    all = control === 'link'
      ? ` <a href="${esc(href!({ expanded: 'all' }))}" rel="nofollow">Expand all</a> <a href="${esc(href!({ expanded: [] }))}" rel="nofollow">Collapse all</a>`
      : ' <button type="button" data-expand="all">Expand all</button> <button type="button" data-expand="none">Collapse all</button>';
  }
  return `<fieldset class="a11y-table__groupby"><legend>Grouping</legend>${selects.join(' ')}${all}</fieldset>`;
}

/** The per-column filters: a select with counts for a `values` facet, two inputs for a `range` facet. */
export function renderFacetControls(query: Query, columns: readonly Column[], facets: Record<string, Facet> | undefined, locale = 'en-US', name?: string): string {
  const faceted = columns.filter((c) => c.facet && !isRedacted(c) && !c.hidden);
  if (!faceted.length) return '';
  const controls = faceted.map((c) => {
    const id = `${idPrefix(name)}f-${c.id}`;
    const facet = facets?.[c.id];
    const current = query.filters[c.id] ?? '';
    if (c.facet === 'values') {
      const values = facet?.kind === 'values' ? facet.values : [];
      const opts = [option('', `Any ${c.label.toLowerCase()}`, current === ''), ...values.map(([v, n]) => option(v, `${v === '' ? '(blank)' : v} (${num(n)})`, v === current))];
      if (current && !values.some(([v]) => v === current)) opts.push(option(current, `${current} (0)`, true));
      return `<span class="a11y-table__facet"><label for="${id}">${esc(c.label)}</label> <select id="${id}" name="${esc(paramName(`f.${c.id}`, name))}">${opts.join('')}</select></span>`;
    }
    const [min, max] = parseRange(current);
    const range = facet?.kind === 'range' ? facet : null;
    const type = c.type === 'date' ? 'date' : c.type === 'datetime' ? 'datetime-local' : 'number';
    // a datetime range is entered and shown as wall-clock time in the column's zone
    const ph = (v: Row['cells'][string] | undefined) => (v === null || v === undefined ? '' : ` placeholder="${esc(c.type === 'datetime' ? toWallTime(v, c.timeZone) : v)}"`);
    const step = c.type === 'number' ? ' step="any"' : '';
    return `<span class="a11y-table__facet a11y-table__range"><span class="a11y-table__facetlabel" id="${id}-label">${esc(c.label)}</span> <label for="${id}-min"><span class="visually-hidden">${esc(c.label)} </span>from</label> <input type="${type}"${step} id="${id}-min" name="${esc(paramName(`f.${c.id}.min`, name))}" value="${esc(min)}"${ph(range?.min ?? null)}> <label for="${id}-max"><span class="visually-hidden">${esc(c.label)} </span>to</label> <input type="${type}"${step} id="${id}-max" name="${esc(paramName(`f.${c.id}.max`, name))}" value="${esc(max)}"${ph(range?.max ?? null)}></span>`;
  });
  return `<fieldset class="a11y-table__facets"><legend>Filter by field</legend>${controls.join(' ')}</fieldset>`;
}

export interface FilterFormOptions {
  /** With columns, the form also carries the group-by controls, and the facet controls unless `facets` is false. */
  columns?: readonly Column[];
  facets?: boolean;
  view?: View;
  href?: (patch: Partial<Query>) => string;
  locale?: string;
  /** The grid's name: prefixes control ids and field names so two grids share one page and one URL. */
  name?: string;
  /** The host's defaults for what the URL does not say (the own-tab setting), so the form writes only what differs. */
  defaults?: QueryDefaults;
  /** The hint under the filter: your own sentence, `false` for none, or (default) the syntax with examples from the columns. */
  hint?: string | false;
  /**
   * The filter box's `placeholder`: a literal query that works as typed (no "e.g."), `false` for none, or (default)
   * the first of the hint's examples from the columns (`status:active`); none without columns. An options object
   * joins more of the examples (`{ examples: 2 }`: `status:active amount:12..988`), see `searchPlaceholder`.
   */
  placeholder?: string | false | PlaceholderOptions;
}
/** How the default placeholder is built from the hint's examples. */
export interface PlaceholderOptions {
  /** How many examples to join, in the hint's order (default 1). */
  examples?: number;
  /** The longest the joined text may grow (default 32); an example that would pass it is left out. The first is always taken. */
  maxLength?: number;
}
/** The default placeholder: the first `examples` of the hint's examples (see `searchExamples`) joined with a space, as a query that works as typed, while the text stays within `maxLength`. The first example is always taken, so there is a placeholder whenever there is an example. */
export function searchPlaceholder(examples: readonly string[], o: PlaceholderOptions = {}): string {
  const n = Math.max(1, Math.floor(o.examples ?? 1)), max = o.maxLength ?? 32;
  let out = '';
  for (const ex of examples.slice(0, n)) { const next = out ? `${out} ${ex}` : ex; if (out && next.length > max) break; out = next; }
  return out;
}

/** Does the grid offer the own-tab checkbox: when some link column follows the setting rather than fixing its own. */
export const offersOwnTab = (columns: readonly Column[]): boolean => columns.some((c) => c.type === 'link' && c.newTab === undefined && !c.hidden);
/** The "Open links in their own tab" checkbox, with a hidden 0 before it so an unchecked box still says so. */
export function renderTabsControl(query: Query, name?: string): string {
  const id = `${idPrefix(name)}tabs`, field = paramName('tabs', name);
  return `<p class="a11y-table__tabs"><input type="hidden" name="${field}" value="0"><input type="checkbox" id="${id}" name="${field}" value="1"${query.newTabs ? ' checked' : ''}> <label for="${id}">Open links in their own tab</label></p>`;
}

/** What the panel toggle shows (GRID-27): its label (default "Filters") and, for a host whose design draws panel toggles as icon buttons, an icon. */
export interface PanelToggleOptions {
  /** The toggle's accessible name and, without an icon, its text. */
  label?: string;
  /** SVG markup (anything starting with `<`), or the id of a symbol in a sprite on the page (`<use href="#{id}">`). With an icon the label is visually hidden and the marker is dropped. */
  icon?: string;
}
/** The toggle's content: the label as text after the marker, or the icon (hidden from assistive technology) with the label as its hidden name. */
function panelToggleContent(o: PanelToggleOptions): string {
  const label = esc(o.label ?? 'Filters');
  if (!o.icon) return label;
  const icon = o.icon.trimStart().startsWith('<') ? o.icon : `<svg><use href="#${esc(o.icon)}"></use></svg>`;
  return `<span class="a11y-table__panelicon" aria-hidden="true">${icon}</span><span class="visually-hidden">${label}</span>`;
}
/**
 * The filter panel's toggle (GRID-27): "Filters" (or `label`, as text or as the name of an `icon`) with `aria-expanded`
 * and `aria-controls` naming the head. At Level 0 a link to the URL with `panel` toggled; enhanced, the element makes it
 * a button with the same content.
 */
export function renderPanelToggle(query: Query, href: (patch: Partial<Query>) => string, name?: string, control: 'link' | 'button' = 'link', o: PanelToggleOptions = {}): string {
  const attrs = `class="a11y-table__paneltoggle${o.icon ? ' a11y-table__paneltoggle--icon' : ''}" aria-expanded="${query.panel !== false}" aria-controls="${idPrefix(name)}panel"`;
  const content = panelToggleContent(o);
  return control === 'link'
    ? `<a href="${esc(href({ panel: query.panel === false }))}" rel="nofollow" ${attrs}>${content}</a>`
    : `<button type="button" data-panel ${attrs}>${content}</button>`;
}
/**
 * The head as a collapsible filter panel beside the table (GRID-27): the toggle in its own bar, then the
 * `.a11y-table__head` with the id the toggle names, `hidden` while the URL says `panel=0`. Put `inner` (the filter
 * form) in it and set `panel` on the element (or `a11y-table--panel` on the wrapper) for the side-by-side layout.
 * `label` and `icon` are the toggle's (GRID-27).
 */
export function renderPanel(query: Query, inner: string, o: { href: (patch: Partial<Query>) => string; name?: string } & PanelToggleOptions): string {
  return `<p class="a11y-table__panelbar">${renderPanelToggle(query, o.href, o.name, 'link', o)}</p>\n<div class="a11y-table__head" id="${idPrefix(o.name)}panel"${query.panel === false ? ' hidden' : ''}>${inner}</div>`;
}

/** The filter: a GET form. Submitting it goes back to page 1; sort, size and expansion travel as hidden fields. */
/**
 * The first view as JSON for the element to hydrate from without a fetch (GRID-62a): `<script type="application/json"
 * data-view>` after the table, with the view's counts and facets and, with `rows`, its rows (already redacted, GRID-42):
 * needed for a grouped first view, for hidden columns and for whatever else the table's cells cannot carry. `count` is
 * the size of the whole table, as a `src` answer may carry it.
 */
export function renderViewBlock(view: View, o: { rows?: boolean; count?: number } = {}): string {
  const { rows, ...rest } = view;
  const body = { ...rest, ...(o.rows ? { rows } : {}), ...(o.count !== undefined ? { count: o.count } : {}) };
  return `<script type="application/json" data-view>${JSON.stringify(body).replace(/</g, '\\u003c')}</script>`;
}

export function renderFilterForm(query: Query, action: string, keep: URLSearchParams = new URLSearchParams(), o: FilterFormOptions = {}): string {
  const extra = [...keep.entries()].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  const facets = o.facets !== false;
  const tabs = o.columns && offersOwnTab(o.columns);
  const examples = o.columns ? searchExamples(o.columns, o.view?.facets, o.view?.rows) : null;
  const hint = o.hint === false ? '' : o.hint ?? (examples ? searchHintText(examples) : SEARCH_HINT);
  const placeholder = o.placeholder === false ? '' : typeof o.placeholder === 'string' ? o.placeholder : examples ? searchPlaceholder(examples, o.placeholder) : '';
  const controls = o.columns ? (tabs ? renderTabsControl(query, o.name) : '') + renderGroupControls(query, o.columns, 'link', o.href, o.name) + (facets ? renderFacetControls(query, o.columns, o.view?.facets, o.locale, o.name) : '') : '';
  const except = o.columns ? ['q', 'page', 'g', ...(facets ? ['f.*'] : []), ...(tabs ? ['tabs'] : [])] : ['q', 'page'];
  const id = idPrefix(o.name);
  const label = o.name ? ` aria-label="${esc(o.name)} filter"` : ''; // two named grids are two search landmarks, each named
  return `<form method="get" action="${esc(action)}" class="a11y-table__filter" role="search"${label}>${extra}${hidden(query, except, o.name, o.defaults)}<p class="a11y-table__search"><label for="${id}filter">Filter rows</label> <input type="search" id="${id}filter" name="${paramName('q', o.name)}" value="${esc(query.filter)}" autocomplete="off"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${hint ? ` aria-describedby="${id}filter-hint"` : ''}> <button type="submit">Filter</button></p>${hint ? `<p class="a11y-table__hint" id="${id}filter-hint">${esc(hint)}</p>` : ''}${controls}</form>`;
}

export interface PaginationOptions {
  /** The "Rows per page" options (0 for every row on one page), default 25, 50, 100, 250 and All; the current size is always among them. */
  pageSizes?: readonly number[];
}

export function renderPagination(view: View, query: Query, href: (patch: Partial<Query>) => string, action: string, keep: URLSearchParams = new URLSearchParams(), name?: string, defaults?: QueryDefaults, o: PaginationOptions = {}): string {
  const id = idPrefix(name);
  const prev = view.page > 1 ? `<a href="${esc(href({ page: view.page - 1 }))}" rel="prev nofollow" data-page="${view.page - 1}">Previous page</a>` : `<span aria-disabled="true">Previous page</span>`;
  const next = view.page < view.pageCount ? `<a href="${esc(href({ page: view.page + 1 }))}" rel="next nofollow" data-page="${view.page + 1}">Next page</a>` : `<span aria-disabled="true">Next page</span>`;
  const extra = [...keep.entries()].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  const options = pageSizeOptions(o.pageSizes, query.pageSize).map((s) => `<option value="${s === 0 ? 'all' : s}"${s === query.pageSize ? ' selected' : ''}>${s === 0 ? 'All' : num(s)}</option>`).join('');
  const size = `<form method="get" action="${esc(action)}" class="a11y-table__size">${extra}${hidden(query, ['size', 'page'], name, defaults)}<label for="${id}size">Rows per page</label> <select id="${id}size" name="${paramName('size', name)}">${options}</select> <button type="submit">Show</button></form>`;
  return `<nav class="a11y-table__pagination" aria-label="${name ? `${esc(name)} pagination` : 'Pagination'}">${prev} <span class="a11y-table__page">Page ${num(view.page)} of ${num(view.pageCount)}</span> ${next}</nav>${size}`;
}

export { DEFAULT_PAGE_SIZE };
