// The vanilla engine: sort with a collator, filter by substring, slice a page. About a screen of code; the baseline the TanStack engine is measured against.
import type { Cell, Column, Engine, Query, Row, Sort, View } from './types.js';

const collators = new Map<string, Intl.Collator>();
function collator(locale: string): Intl.Collator {
  let c = collators.get(locale);
  if (!c) { c = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }); collators.set(locale, c); }
  return c;
}

/** A cell with nothing to compare: null, undefined or the empty string. Sorted last in either direction. */
export const isUnknown = (v: Cell | undefined): boolean => v === null || v === undefined || v === '';

export function compareCells(a: Cell, b: Cell, column: Column, locale: string): number {
  const an = isUnknown(a), bn = isUnknown(b);
  if (an || bn) return an && bn ? 0 : an ? 1 : -1; // unknown values last in either direction
  switch (column.type) {
    case 'number': return Number(a) - Number(b);
    case 'date': return new Date(String(a)).getTime() - new Date(String(b)).getTime();
    default: return collator(locale).compare(String(a), String(b));
  }
}

export function clampPage(total: number, q: Query): { page: number; pageCount: number; start: number; end: number } {
  if (q.pageSize <= 0) return { page: 1, pageCount: 1, start: 0, end: total };
  const pageCount = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(Math.max(1, q.page), pageCount);
  const start = (page - 1) * q.pageSize;
  return { page, pageCount, start, end: Math.min(total, start + q.pageSize) };
}

export class VanillaEngine implements Engine {
  readonly name = 'vanilla';
  #rows: Row[] = [];
  #columns: readonly Column[] = [];
  #locale: string;
  #haystacks = new Map<string, string>();
  #sortKey = '';
  #sorted: Row[] = [];
  #filterKey = '';
  #filtered: Row[] = [];

  constructor(locale = 'en-US') { this.#locale = locale; }

  setData(rows: readonly Row[], columns: readonly Column[]): void {
    this.#rows = [...rows]; this.#columns = columns; this.#haystacks.clear(); this.#sortKey = ''; this.#filterKey = '';
  }

  update(rowId: string, columnId: string, value: Cell): void {
    const row = this.#rows.find((r) => r.id === rowId);
    if (!row) return;
    row.cells[columnId] = value;
    this.#haystacks.delete(rowId); this.#sortKey = ''; this.#filterKey = '';
  }

  #haystack(row: Row): string {
    let h = this.#haystacks.get(row.id);
    if (h === undefined) { h = this.#columns.map((c) => String(row.cells[c.id] ?? '')).join('\u0000').toLowerCase(); this.#haystacks.set(row.id, h); }
    return h;
  }

  #sort(sort: Sort | null): Row[] {
    const key = sort ? `${sort.id}:${sort.dir}` : '';
    if (key === this.#sortKey && this.#sorted.length === this.#rows.length) return this.#sorted;
    const column = sort && this.#columns.find((c) => c.id === sort.id);
    let out = this.#rows;
    if (sort && column) {
      const sign = sort.dir === 'descending' ? -1 : 1;
      out = [...this.#rows].sort((a, b) => {
        const n = compareCells(a.cells[column.id] ?? null, b.cells[column.id] ?? null, column, this.#locale);
        return n === 0 ? 0 : isUnknown(a.cells[column.id]) || isUnknown(b.cells[column.id]) ? n : n * sign; // unknowns stay last; Array.prototype.sort keeps ties stable
      });
    }
    this.#sortKey = key; this.#sorted = out; this.#filterKey = '\u0001'; // a new order invalidates the filtered slice
    return out;
  }

  #filter(sorted: Row[], text: string): Row[] {
    const q = text.trim().toLowerCase();
    const key = `${this.#sortKey}|${q}`;
    if (key === this.#filterKey) return this.#filtered;
    const out = q ? sorted.filter((r) => this.#haystack(r).includes(q)) : sorted;
    this.#filterKey = key; this.#filtered = out;
    return out;
  }

  query(q: Query): View {
    const filtered = this.#filter(this.#sort(q.sort), q.filter);
    const { page, pageCount, start, end } = clampPage(filtered.length, q);
    return { rows: filtered.slice(start, end), total: filtered.length, pageCount, page, start };
  }
}
