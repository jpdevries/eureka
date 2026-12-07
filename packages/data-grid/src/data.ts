// The demo dataset (deterministic, any size) and the query-string protocol shared by the no-JS page and the element.
import type { Cell, Column, Query, Row, Sort, SortDir } from './types.js';

export const COLUMNS: readonly Column[] = [
  { id: 'name', label: 'Name', type: 'text', sortable: true, editable: true },
  { id: 'email', label: 'Email', type: 'text', sortable: true, editable: true },
  { id: 'city', label: 'City', type: 'text', sortable: true, editable: true },
  { id: 'country', label: 'Country', type: 'text', sortable: true, editable: true },
  { id: 'amount', label: 'Amount', type: 'number', sortable: true, editable: true },
  { id: 'orders', label: 'Orders', type: 'number', sortable: true, editable: true },
  { id: 'joined', label: 'Joined', type: 'date', sortable: true, editable: true },
  { id: 'status', label: 'Status', type: 'text', sortable: true, editable: true }
];

const FIRST = ['Ada', 'Grace', 'Linus', 'Margaret', 'Alan', 'Barbara', 'Dennis', 'Radia', 'Ken', 'Hedy', 'Tim', 'Annie', 'Guido', 'Frances', 'Bjarne', 'Katherine', 'Niklaus', 'Sophie', 'Edsger', 'Mary'];
const LAST = ['Lovelace', 'Hopper', 'Torvalds', 'Hamilton', 'Turing', 'Liskov', 'Ritchie', 'Perlman', 'Thompson', 'Lamarr', 'Berners-Lee', 'Easley', 'van Rossum', 'Allen', 'Stroustrup', 'Johnson', 'Wirth', 'Wilson', 'Dijkstra', 'Jackson'];
const CITIES: Array<[string, string]> = [['London', 'United Kingdom'], ['New York', 'United States'], ['Helsinki', 'Finland'], ['Boston', 'United States'], ['Manchester', 'United Kingdom'], ['Amsterdam', 'Netherlands'], ['Zürich', 'Switzerland'], ['Tokyo', 'Japan'], ['São Paulo', 'Brazil'], ['Nairobi', 'Kenya'], ['Berlin', 'Germany'], ['Toronto', 'Canada'], ['Sydney', 'Australia'], ['Mumbai', 'India'], ['Paris', 'France'], ['Rotterdam', 'Netherlands']];
const STATUS = ['active', 'active', 'active', 'paused', 'closed'];

/** mulberry32: a small seeded PRNG so every size renders the same rows on the server and in the tests. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function generateRows(count: number, seed = 1): Row[] {
  const rnd = prng(seed);
  const rows: Row[] = new Array(count);
  const day = 86400000, from = Date.UTC(2015, 0, 1), span = Date.UTC(2026, 11, 1) - from;
  for (let i = 0; i < count; i++) {
    const first = FIRST[Math.floor(rnd() * FIRST.length)]!, last = LAST[Math.floor(rnd() * LAST.length)]!;
    const [city, country] = CITIES[Math.floor(rnd() * CITIES.length)]!;
    const joined = new Date(from + Math.floor((rnd() * span) / day) * day).toISOString().slice(0, 10);
    rows[i] = {
      id: `r${i + 1}`,
      cells: {
        name: `${first} ${last}`,
        email: `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '') + `${i + 1}@example.com`,
        city, country,
        amount: Math.round(rnd() * 100000) / 100,
        orders: Math.floor(rnd() * 60),
        joined,
        status: STATUS[Math.floor(rnd() * STATUS.length)]!
      }
    };
  }
  return rows;
}

export const PAGE_SIZES = [25, 50, 100, 250, 0] as const;
export const DEFAULT_PAGE_SIZE = 50;

/** Read a query from URL search params: `?sort=name&dir=ascending&q=ada&page=2&size=50` (`size=all` for one page). */
export function parseQuery(params: URLSearchParams, columns: readonly Column[], defaults: Partial<Query> = {}): Query {
  const sortId = params.get('sort');
  const dir = params.get('dir');
  const col = columns.find((c) => c.id === sortId && c.sortable);
  const sort: Sort | null = col ? { id: col.id, dir: dir === 'descending' ? 'descending' : 'ascending' } : defaults.sort ?? null;
  const sizeParam = params.get('size');
  let pageSize = defaults.pageSize ?? DEFAULT_PAGE_SIZE;
  if (sizeParam === 'all' || sizeParam === '0') pageSize = 0;
  else if (sizeParam && /^\d+$/.test(sizeParam)) pageSize = Math.min(Math.max(Number(sizeParam), 1), 10000);
  const page = Math.max(1, Number(params.get('page')) || defaults.page || 1);
  return { sort, filter: (params.get('q') ?? defaults.filter ?? '').trim(), page, pageSize };
}

/** Write a query to search params, leaving out defaults so the clean URL stays clean. Other params are kept. */
export function queryParams(q: Query, base: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const p = new URLSearchParams(base);
  for (const k of ['sort', 'dir', 'q', 'page', 'size']) p.delete(k);
  if (q.sort) { p.set('sort', q.sort.id); p.set('dir', q.sort.dir); }
  if (q.filter) p.set('q', q.filter);
  if (q.page > 1) p.set('page', String(q.page));
  if (q.pageSize !== DEFAULT_PAGE_SIZE) p.set('size', q.pageSize === 0 ? 'all' : String(q.pageSize));
  return p;
}

export function nextDir(current: Sort | null, columnId: string): SortDir {
  return current?.id === columnId && current.dir === 'ascending' ? 'descending' : 'ascending';
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();
/** The display text of a cell. Numbers and dates are formatted for the locale; the raw value travels in `data-value`. */
export function formatCell(column: Column, value: Cell, locale = 'en-US'): string {
  if (value === null || value === undefined || value === '') return '';
  if (column.type === 'number' && typeof value === 'number') {
    let f = numberFormats.get(locale); if (!f) { f = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }); numberFormats.set(locale, f); }
    return f.format(value);
  }
  if (column.type === 'date') {
    const d = new Date(String(value)); if (Number.isNaN(d.getTime())) return String(value);
    let f = dateFormats.get(locale); if (!f) { f = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }); dateFormats.set(locale, f); }
    return f.format(d);
  }
  return String(value);
}

/** Parse what a user typed into a cell back into the column's value type. */
export function parseCell(column: Column, text: string): Cell {
  const t = text.trim();
  if (t === '') return null;
  if (column.type === 'number') { const n = Number(t.replace(/,/g, '')); return Number.isNaN(n) ? t : n; }
  if (column.type === 'date') { const d = new Date(t); return Number.isNaN(d.getTime()) ? t : d.toISOString().slice(0, 10); }
  return t;
}
