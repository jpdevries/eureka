// Pure functions from data to markup. The server renders the whole no-JS page with them; the element renders rows and
// header cells with the same functions, so there is one definition of the table's HTML.
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, formatCell, nextDir, queryParams } from './data.js';
import type { Column, Query, Row, View } from './types.js';

export function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
const nf = new Intl.NumberFormat('en-US');
export const num = (n: number): string => nf.format(n);

/** A link to the same page with part of the query changed. Params outside the query protocol are kept. */
export function linkTo(path: string, query: Query, patch: Partial<Query>, keep: URLSearchParams = new URLSearchParams()): string {
  const p = queryParams({ ...query, ...patch }, keep);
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
}

export function countText(view: View, query: Query, count: number): string {
  return query.filter ? `${num(view.total)} of ${num(count)} rows match “${query.filter}”` : `${num(count)} rows`;
}

/** What the live region says after a change (table mode) and what the caption summary shows. */
export function statusText(view: View, query: Query, columns: readonly Column[], count: number): string {
  const parts: string[] = [];
  if (query.sort) { const c = columns.find((x) => x.id === query.sort!.id); if (c) parts.push(`Sorted by ${c.label}, ${query.sort.dir}.`); }
  parts.push(countText(view, query, count) + '.');
  if (view.pageCount > 1) parts.push(`Page ${num(view.page)} of ${num(view.pageCount)}.`);
  return parts.join(' ');
}

export function renderHeaderCell(column: Column, query: Query, href: (patch: Partial<Query>) => string, control: 'link' | 'button' = 'link'): string {
  const sorted = query.sort?.id === column.id;
  const ariaSort = sorted ? ` aria-sort="${query.sort!.dir}"` : '';
  let content = esc(column.label);
  if (column.sortable) {
    const dir = nextDir(query.sort, column.id);
    content = control === 'link'
      ? `<a href="${esc(href({ sort: { id: column.id, dir }, page: 1 }))}" rel="nofollow">${esc(column.label)}</a>`
      : `<button type="button" data-sort="${esc(column.id)}">${esc(column.label)}</button>`;
  }
  return `<th scope="col" data-column="${esc(column.id)}" data-type="${column.type}"${column.sortable ? ' data-sortable' : ''}${column.editable ? ' data-editable' : ''}${ariaSort}>${content}</th>`;
}

export function renderCell(row: Row, column: Column, locale = 'en-US'): string {
  const v = row.cells[column.id] ?? null;
  const raw = column.type !== 'text' && v !== null ? ` data-value="${esc(v)}"` : '';
  return `<td data-column="${esc(column.id)}"${raw}>${esc(formatCell(column, v, locale))}</td>`;
}

/** `index` is the row's 0-based position in the whole filtered, sorted set; pass it when the table shows one page of more. */
export function renderRow(row: Row, columns: readonly Column[], index: number | null, locale = 'en-US'): string {
  const ai = index === null ? '' : ` aria-rowindex="${index + 2}"`;
  return `<tr data-id="${esc(row.id)}"${ai}>${columns.map((c) => renderCell(row, c, locale)).join('')}</tr>`;
}

export function renderTable(o: TableOptions): string {
  const paged = o.view.total > o.view.rows.length;
  const rowcount = paged ? ` aria-rowcount="${o.view.total + 1}"` : '';
  const head = `<thead><tr>${o.columns.map((c) => renderHeaderCell(c, o.query, o.href)).join('')}</tr></thead>`;
  const body = `<tbody>${o.view.rows.map((r, i) => renderRow(r, o.columns, paged ? o.view.start + i : null, o.locale)).join('\n')}</tbody>`;
  const cls = ['a11y-table__table', o.tableClass].filter(Boolean).join(' ');
  return `<table class="${cls}"${rowcount}><caption>${esc(o.title)} <span class="a11y-table__summary">(${esc(countText(o.view, o.query, o.count))})</span></caption>${head}${body}</table>`;
}

function hidden(query: Query, except: string[]): string {
  const p = queryParams(query);
  for (const k of except) p.delete(k);
  return [...p.entries()].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
}

/** The filter: a GET form. Submitting it goes back to page 1; sort and size travel as hidden fields. */
export function renderFilterForm(query: Query, action: string, keep: URLSearchParams = new URLSearchParams()): string {
  const extra = [...keep.entries()].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  return `<form method="get" action="${esc(action)}" class="a11y-table__filter" role="search">${extra}${hidden(query, ['q', 'page'])}<label for="a11y-table-filter">Filter rows</label> <input type="search" id="a11y-table-filter" name="q" value="${esc(query.filter)}" autocomplete="off"> <button type="submit">Filter</button></form>`;
}

export function renderPagination(view: View, query: Query, href: (patch: Partial<Query>) => string, action: string, keep: URLSearchParams = new URLSearchParams()): string {
  const prev = view.page > 1 ? `<a href="${esc(href({ page: view.page - 1 }))}" rel="prev nofollow" data-page="${view.page - 1}">Previous page</a>` : `<span aria-disabled="true">Previous page</span>`;
  const next = view.page < view.pageCount ? `<a href="${esc(href({ page: view.page + 1 }))}" rel="next nofollow" data-page="${view.page + 1}">Next page</a>` : `<span aria-disabled="true">Next page</span>`;
  const extra = [...keep.entries()].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
  const options = PAGE_SIZES.map((s) => `<option value="${s === 0 ? 'all' : s}"${s === query.pageSize ? ' selected' : ''}>${s === 0 ? 'All' : s}</option>`).join('');
  const size = `<form method="get" action="${esc(action)}" class="a11y-table__size">${extra}${hidden(query, ['size', 'page'])}<label for="a11y-table-size">Rows per page</label> <select id="a11y-table-size" name="size">${options}</select> <button type="submit">Show</button></form>`;
  return `<nav class="a11y-table__pagination" aria-label="Pagination">${prev} <span class="a11y-table__page">Page ${num(view.page)} of ${num(view.pageCount)}</span> ${next}</nav>${size}`;
}

export { DEFAULT_PAGE_SIZE };
