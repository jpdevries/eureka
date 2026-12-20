// The demo dataset (deterministic, any size) and the query-string protocol shared by the no-JS page and the element.
import type { Action, Cell, Column, Query, QueryDefaults, Row, Sort, SortDir } from './types.js';

export const COLUMNS: readonly Column[] = [
  { id: 'name', label: 'Name', type: 'text', sortable: true, editable: true },
  { id: 'email', label: 'Email', type: 'text', sortable: true, editable: true },
  { id: 'city', label: 'City', type: 'text', sortable: true, editable: true, groupable: true, aggregate: 'uniqueCount', facet: 'values' },
  { id: 'country', label: 'Country', type: 'text', sortable: true, editable: true, groupable: true, aggregate: 'uniqueCount', facet: 'values' },
  { id: 'amount', label: 'Amount', type: 'number', sortable: true, editable: true, aggregate: 'sum', facet: 'range' },
  { id: 'orders', label: 'Orders', type: 'number', sortable: true, editable: true, aggregate: 'sum', facet: 'range' },
  { id: 'joined', label: 'Joined', type: 'date', sortable: true, editable: true, aggregate: 'min', facet: 'range' },
  { id: 'status', label: 'Status', type: 'text', sortable: true, editable: true, groupable: true, aggregate: 'uniqueCount', facet: 'values' }
];

/** The demo's redacted column: an account number the server holds and never sends; the cells show the server's text. */
export const ACCOUNT_COLUMN: Column = { id: 'account', label: 'Account', type: 'redacted', sortable: false };
/**
 * Adds the demo's account numbers: the raw value only the server may hold (it carries SENTINEL so a leak is easy to
 * find in a test) and, in `display`, the text the server shows for it.
 */
export function withAccounts(rows: readonly Row[]): Row[] {
  return rows.map((r, i) => { const digits = String(4000_0000_0000_0000 + i * 7919); return { ...r, cells: { ...r.cells, account: `SENTINEL-${digits}` }, display: { ...r.display, account: `Ending ${digits.slice(-4)}` } }; });
}

/**
 * The demo's Japanese names: the kanji column shows its kana reading as ruby and sorts and groups by it (code-point
 * order means nothing for kanji), the reading itself is hidden but searchable, and the romanised form stands beside
 * them in its own language tag.
 */
export const JA_COLUMNS: readonly Column[] = [
  { id: 'name_ja', label: 'Name (Japanese)', type: 'text', sortable: true, editable: true, groupable: true, aggregate: 'count', lang: 'ja', sortBy: 'name_kana', ruby: 'name_kana' },
  { id: 'name_kana', label: 'Reading', type: 'text', sortable: true, lang: 'ja', hidden: true },
  { id: 'name_romaji', label: 'Romanised', type: 'text', sortable: true, lang: 'ja-Latn' }
];
const JA_SURNAMES: Array<[string, string, string]> = [['佐藤', 'さとう', 'Satō'], ['鈴木', 'すずき', 'Suzuki'], ['高橋', 'たかはし', 'Takahashi'], ['田中', 'たなか', 'Tanaka'], ['伊藤', 'いとう', 'Itō'], ['渡辺', 'わたなべ', 'Watanabe'], ['山本', 'やまもと', 'Yamamoto'], ['中村', 'なかむら', 'Nakamura'], ['小林', 'こばやし', 'Kobayashi'], ['加藤', 'かとう', 'Katō'], ['吉田', 'よしだ', 'Yoshida'], ['山田', 'やまだ', 'Yamada'], ['佐々木', 'ささき', 'Sasaki'], ['山口', 'やまぐち', 'Yamaguchi'], ['松本', 'まつもと', 'Matsumoto'], ['井上', 'いのうえ', 'Inoue'], ['木村', 'きむら', 'Kimura'], ['林', 'はやし', 'Hayashi'], ['斎藤', 'さいとう', 'Saitō'], ['清水', 'しみず', 'Shimizu']];
const JA_GIVEN: Array<[string, string, string]> = [['陽菜', 'ひな', 'Hina'], ['蓮', 'れん', 'Ren'], ['結衣', 'ゆい', 'Yui'], ['大翔', 'ひろと', 'Hiroto'], ['葵', 'あおい', 'Aoi'], ['悠真', 'ゆうま', 'Yūma'], ['凛', 'りん', 'Rin'], ['湊', 'みなと', 'Minato'], ['咲良', 'さくら', 'Sakura'], ['陸', 'りく', 'Riku'], ['美月', 'みつき', 'Mitsuki'], ['颯太', 'そうた', 'Sōta']];
/** Adds the three Japanese name columns to generated rows, deterministically. */
export function withJapanese(rows: readonly Row[]): Row[] {
  return rows.map((r, i) => {
    const s = JA_SURNAMES[i % JA_SURNAMES.length]!, g = JA_GIVEN[(i * 7) % JA_GIVEN.length]!;
    return { ...r, cells: { ...r.cells, name_ja: `${s[0]} ${g[0]}`, name_kana: `${s[1]} ${g[1]}`, name_romaji: `${s[2]} ${g[2]}` } };
  });
}

/**
 * The demo's typed cells: an order number that links to the order, the time of the last order in Los Angeles time,
 * and the actions a row offers, which depend on its status. `action` and `method` say where the action forms go.
 */
export const CELL_COLUMNS: readonly Column[] = [
  { id: 'order', label: 'Order', type: 'link', sortable: true, groupable: false },
  { id: 'when', label: 'Last order', type: 'datetime', sortable: true, aggregate: 'max', facet: 'range', timeZone: 'America/Los_Angeles' },
  { id: 'act', label: 'Actions', type: 'actions', sortable: false, context: 'order' }
];
/** The demo's actions by status: a label, a verb, and the shortcut, primary and dangerous flags (GRID-56c). */
const ACTIONS_BY_STATUS: Record<string, Array<[string, string, Partial<Action>]>> = {
  active: [['Pause', 'pause', { keys: ['Alt+Shift+P'], primary: true }]],
  paused: [['Resume', 'resume', { keys: ['Alt+Shift+P'], primary: true }], ['Close', 'close', { keys: ['Alt+Shift+X'], dangerous: true }]],
  closed: [['Reopen', 'reopen', { keys: ['Alt+Shift+O'], primary: true }]]
};
export function withCells(rows: readonly Row[], target: { action: string; method?: 'get' | 'post' } = { action: '/actions/', method: 'post' }): Row[] {
  const rnd = prng(7);
  return rows.map((r, i) => {
    const order = `EXC-${String(i + 1).padStart(4, '0')}`;
    const when = new Date(Date.UTC(2026, 0, 1) + Math.floor(rnd() * 300 * 86400000)).toISOString();
    const actions: Action[] = (ACTIONS_BY_STATUS[String(r.cells.status)] ?? []).map(([label, verb, more]) => ({ label, action: target.action, method: target.method ?? 'post', fields: { id: r.id, do: verb }, ...more }));
    return { ...r, cells: { ...r.cells, order, when, act: null }, links: { ...r.links, order: `/orders/${order.toLowerCase()}/` }, actions: { ...r.actions, act: actions } };
  });
}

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

/** A `redacted` column: display-only, whatever its other flags say. */
export const isRedacted = (column: Column | undefined): boolean => column?.type === 'redacted';
/** An `actions` column: forms, no value. */
export const isActions = (column: Column | undefined): boolean => column?.type === 'actions';
/**
 * The column as the grid treats it: a redacted column cannot be sorted, edited, grouped, aggregated or faceted; an
 * actions column has no value, so neither can it; a link column's text is not editable (its href would not follow); a
 * datetime column without a zone is in UTC; a hidden column has no cell to edit and no control to group by. Any
 * other column comes back as it is.
 */
export function normalizeColumn(column: Column): Column {
  if (isRedacted(column)) { const { aggregate: _a, facet: _f, ...rest } = column; return { ...rest, sortable: false, editable: false, groupable: false }; }
  let c = column;
  if (isActions(c)) { const { aggregate: _a, facet: _f, ...rest } = c; c = { ...rest, sortable: false, editable: false, groupable: false }; }
  else if (c.type === 'link' && c.editable) c = { ...c, editable: false };
  else if (c.type === 'datetime' && !c.timeZone) c = { ...c, timeZone: 'UTC' };
  if (c.hidden) { const { facet: _f, ...rest } = c; c = { ...rest, editable: false, groupable: false }; }
  if (c.format && !isTemporal(c)) { const { format: _fm, ...rest } = c; c = rest; } // only a date has a date format
  return c;
}
/** A temporal column: `date` or `datetime`. */
export const isTemporal = (column: Column): boolean => column.type === 'date' || column.type === 'datetime';
/** The column whose values order `column`: its `sortBy` column when that names one, else itself. */
export const sortKeyColumn = (column: Column, columns: readonly Column[]): Column => (column.sortBy && columns.find((c) => c.id === column.sortBy && !isRedacted(c))) || column;
/** The columns a group row carries alongside a grouping column: its sort key and its ruby reading, when they are other, unaggregated columns. */
export function companions(column: Column, columns: readonly Column[]): Column[] {
  const out: Column[] = [];
  for (const id of [column.sortBy, column.ruby]) {
    const c = id ? columns.find((x) => x.id === id && !isRedacted(x)) : undefined;
    if (c && c !== column && !c.aggregate && !out.includes(c)) out.push(c);
  }
  return out;
}
/** The locale a column's text collates in: its own `lang`, else the table's. */
export const collation = (column: Column, locale: string): string => column.lang ?? locale;
/** The language of one cell: the row's override for the column, else the column's. */
export const cellLang = (row: Pick<Row, 'lang'>, column: Column): string | undefined => row.lang?.[column.id] ?? column.lang;
/** The query with every reference to a redacted or actions column removed (neither has a value): its sort, its group level, its field filter. */
export function withoutRedacted(q: Query, columns: readonly Column[]): Query {
  const redacted = new Set(columns.filter((c) => isRedacted(c) || isActions(c)).map((c) => c.id));
  if (!redacted.size) return q;
  const sort = q.sort && redacted.has(q.sort.id) ? null : q.sort;
  const groupBy = q.groupBy.filter((id) => !redacted.has(id));
  const filters = Object.fromEntries(Object.entries(q.filters).filter(([id]) => !redacted.has(id)));
  return { ...q, sort, groupBy, filters };
}
/** Rows as they may leave the server: a redacted column's value removed from `cells`, its `display` text kept. The same array when nothing is redacted. */
export function redactRows(rows: readonly Row[], columns: readonly Column[]): Row[] {
  const ids = columns.filter(isRedacted).map((c) => c.id);
  if (!ids.length) return rows as Row[];
  return rows.map((r) => { const cells = { ...r.cells }; for (const id of ids) delete cells[id]; return { ...r, cells }; });
}

// ---- the search syntax --------------------------------------------------------------------------------------------
// `q` is words and phrases, every one of which must occur somewhere in the row, plus `column:value` terms that narrow
// one column (GitHub-issues style): `status:active amount:100..500 name:"ada l" -city:london`.
/** One `column:value` term of a search: the column it names, the value, and whether it is negated. */
export interface SearchField { column: Column; value: string; negate: boolean }
export interface Search { terms: string[]; fields: SearchField[] }

/** Splits on whitespace outside double quotes; quotes group and are removed. */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  let cur = '', quoted = false, any = false;
  for (const ch of text) {
    if (ch === '"') { quoted = !quoted; any = true; continue; }
    if (!quoted && /\s/.test(ch)) { if (cur || any) out.push(cur); cur = ''; any = false; continue; }
    cur += ch;
  }
  if (cur || any) out.push(cur);
  return out;
}
/** The column a search key names: its id or its label, case-insensitively; never a redacted or actions column (nothing to search), so such a key stays plain text. */
export function searchColumn(key: string, columns: readonly Column[]): Column | undefined {
  const k = key.toLowerCase();
  return columns.find((c) => !isRedacted(c) && !isActions(c) && (c.id.toLowerCase() === k || c.label.toLowerCase() === k));
}
const KEYED = /^(-?)([^\s:"]+):(.*)$/su;
/**
 * Reads `q`: `column:value` (or `-column:value`) narrows that column, where the key is a column id or label; anything
 * else is a term that must occur in the row. A key that names no searchable column is a plain term, so a URL or a
 * time keeps its colon. Quotes group words in a term or a value and are removed.
 */
export function parseSearch(text: string, columns: readonly Column[]): Search {
  const terms: string[] = [], fields: SearchField[] = [];
  for (const token of tokenize(text)) {
    const m = KEYED.exec(token);
    const column = m ? searchColumn(m[2]!, columns) : undefined;
    if (m && column) { if (m[3]) fields.push({ column, value: m[3], negate: m[1] === '-' }); }
    else if (token) terms.push(token.toLowerCase());
  }
  return { terms, fields };
}
/**
 * Does a cell satisfy a `column:value` term (before negation). A column with a `values` facet matches its value
 * exactly, case-insensitively; text and links by substring; a number exactly, or a `min..max` range; a date or
 * datetime by prefix of its day or, for a datetime, its wall-clock time in the column's zone (`joined:2020-05`,
 * `when:2026-03-01T23`), or a `min..max` range read as the range facet reads it.
 */
export function matchesSearchField(value: Cell | undefined, column: Column, text: string): boolean {
  if (value === null || value === undefined || value === '') return false;
  const v = String(value), t = text.toLowerCase();
  if (column.facet === 'values') return v.toLowerCase() === t;
  if (column.type === 'number') {
    if (text.includes('..')) return matchesRange(value, column, text);
    const n = Number(text.replace(/,/g, '')); return !Number.isNaN(n) && Number(value) === n;
  }
  if (column.type === 'date') return text.includes('..') ? matchesRange(value, column, text) : v.toLowerCase().startsWith(t);
  if (column.type === 'datetime') return text.includes('..') ? matchesRange(value, column, text) : toWallTime(value, column.timeZone).toLowerCase().startsWith(t);
  return v.toLowerCase().includes(t);
}
/** The text a row is searched in: its searchable cells joined, lowercased. */
export const haystackOf = (row: Row, searchable: readonly Column[]): string => searchable.map((c) => String(row.cells[c.id] ?? '')).join('\u0000').toLowerCase();
/** Does a row satisfy a search: every term occurs in its haystack, every `column:value` holds (or, negated, does not). */
export function matchesSearch(haystack: string, row: Row, search: Search): boolean {
  for (const term of search.terms) if (!haystack.includes(term)) return false;
  for (const f of search.fields) if (matchesSearchField(row.cells[f.column.id], f.column, f.value) === f.negate) return false;
  return true;
}
/** A `min..max` term on a number, date or datetime column, with the range facet's rules (either side may be empty). */
function matchesRange(value: Cell, column: Column, text: string): boolean {
  const [min, max] = parseRange(text);
  if (column.type === 'number') { const n = Number(value), lo = Number(min), hi = Number(max); return !(min && !Number.isNaN(lo) && n < lo) && !(max && !Number.isNaN(hi) && n > hi); }
  if (column.type === 'datetime') { const ms = new Date(String(value)).getTime(), lo = min ? toInstant(min, column.timeZone) : NaN, hi = max ? toInstant(max, column.timeZone, true) : NaN; return !(min && !Number.isNaN(lo) && ms < lo) && !(max && !Number.isNaN(hi) && ms > hi); }
  const v = String(value); return !(min && v < min) && !(max && v > max);
}

export const PAGE_SIZES = [25, 50, 100, 250, 0] as const;
export const DEFAULT_PAGE_SIZE = 50;
/**
 * The page-size select's options: the host's `sizes` (0 for every row on one page; the default list without), in
 * ascending order with "All" last, and always the current size, so the select says what is shown and the no-JS form
 * round-trips a size the list lacks.
 */
export function pageSizeOptions(sizes: readonly number[] | undefined, current: number): number[] {
  const set = new Set<number>();
  for (const s of sizes?.length ? sizes : PAGE_SIZES) if (Number.isInteger(s) && s >= 0) set.add(s);
  set.add(current);
  return [...set].sort((a, b) => (a === 0 ? 1 : b === 0 ? -1 : a - b));
}
/** A `page-sizes` attribute (`10,20,50,all`) as numbers; nothing for an attribute that names none. */
export function parsePageSizes(attr: string | null | undefined): number[] | undefined {
  if (!attr) return undefined;
  const out = attr.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean).map((s) => (s === 'all' ? 0 : /^\d+$/.test(s) ? Number(s) : NaN)).filter((n) => Number.isInteger(n) && n >= 0);
  return out.length ? out : undefined;
}

export const MAX_GROUP_DEPTH = 3;
/** Is this search param part of the query protocol (as opposed to a host's own knob)? */
const PARAM_KEYS = ['sort', 'dir', 'q', 'page', 'size', 'g', 'x', 'facets', 'tabs', 'd', 'panel'];
/**
 * Is `key` one of this grid's query parameters. A named grid (`<a11y-table name="orders">`) prefixes every parameter
 * with its name (`orders.sort`, `orders.f.status`), so two grids on one page keep separate state in one URL.
 */
export const isQueryParam = (key: string, name?: string): boolean => {
  if (name) return key.startsWith(`${name}.`) && isQueryParam(key.slice(name.length + 1));
  return PARAM_KEYS.includes(key) || key.startsWith('f.');
};
/** The parameter name for `key` in a grid called `name`: `orders.q`, or `q` for an unnamed grid. */
export const paramName = (key: string, name?: string): string => (name ? `${name}.${key}` : key);
/** The control id prefix for a grid called `name`: ids are `orders-filter`, `orders-size`, `orders-g1`, `orders-f-status`. */
export const idPrefix = (name?: string): string => (name ? `${name}-` : 'a11y-table-');
/**
 * The browsing-context name a link opens in: `_blank` for a column that wants a fresh tab every time, else the href
 * itself behind an underscore (`_/orders/exc-0012/`). The destination is the only identity that cannot drift: a row id
 * may name another row after the server's data changes, the href always names the same document, so a second click
 * returns to that document's tab and no other. The underscore keeps the name apart from a host's own window names;
 * browsers treat an underscored name that is not a keyword as a name like any other.
 */
export const linkTarget = (column: Column, href: string): string => (column.newTab === 'blank' ? '_blank' : `_${href}`);
/** Does a link column open its own tab: its own `newTab` when set, else the grid's setting. */
export const opensOwnTab = (column: Column, newTabs: boolean): boolean => (column.newTab === undefined ? newTabs : column.newTab !== false);
/** The params that belong to a grid called `name`, with the prefix removed, so the parser reads them as plain keys. */
const ownParams = (params: URLSearchParams, name?: string): URLSearchParams =>
  name ? new URLSearchParams([...params].filter(([k]) => isQueryParam(k, name)).map(([k, v]) => [k.slice(name.length + 1), v])) : params;

/** A group key: `country:France>status:active`; values are URI-encoded so `>` and `:` in data cannot split a key. */
export const groupKey = (parent: string | null, columnId: string, value: Cell): string =>
  `${parent ? parent + '>' : ''}${columnId}:${encodeURIComponent(String(value ?? ''))}`;
export const parseGroupKey = (key: string): Array<{ columnId: string; value: string }> =>
  key.split('>').map((seg) => { const i = seg.indexOf(':'); return { columnId: seg.slice(0, i), value: decodeURIComponent(seg.slice(i + 1)) }; });

/** The expanded set after toggling one group. With everything expanded, collapsing one needs the full key list. */
export function toggleExpanded(expanded: string[] | 'all', key: string, allKeys: readonly string[] = []): string[] | 'all' {
  if (expanded === 'all') return allKeys.filter((k) => k !== key);
  return expanded.includes(key) ? expanded.filter((k) => k !== key) : [...expanded, key];
}

/** The shown details after toggling one row's. */
export const toggleDetail = (details: readonly string[], id: string): string[] => (details.includes(id) ? details.filter((d) => d !== id) : [...details, id]);
/** The id of a row's detail row (`a11y-table-d-r12`, `orders-d-r12`): the row id with anything outside `[\w.-]` escaped, so it is one token for `aria-controls`. */
export const detailId = (rowId: string, name?: string): string => `${idPrefix(name)}d-${rowId.replace(/[^\w.-]/g, (c) => `_${c.codePointAt(0)!.toString(16)}_`)}`;

/** A range filter `min..max`; either side may be empty. */
export const parseRange = (text: string): [string, string] => { const i = text.indexOf('..'); return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + 2)]; };

/**
 * Read a query from URL search params: `?sort=name&dir=ascending&q=ada&page=2&size=50` (`size=all` for one page),
 * `g=country&g=status` to group, `x=<key>` for each expanded group (`x=*` for all), `f.status=active` and
 * `f.amount=10..500` (or `f.amount.min` / `f.amount.max`, as a form sends them) for column filters. Whether facets are
 * computed is the host's choice (`defaults.facets`), not the URL's; the remote source sends it as `facets=1`.
 */
export function parseQuery(params: URLSearchParams, columns: readonly Column[], defaults: Partial<Query> & { name?: string } = {}): Query {
  params = ownParams(params, defaults.name);
  columns = columns.map(normalizeColumn); // what a column may do, not what its flags say
  const sortId = params.get('sort');
  const dir = params.get('dir');
  const col = columns.find((c) => c.id === sortId && c.sortable && !isRedacted(c));
  const sort: Sort | null = col ? { id: col.id, dir: dir === 'descending' ? 'descending' : 'ascending' } : defaults.sort ?? null;
  const sizeParam = params.get('size');
  let pageSize = defaults.pageSize ?? DEFAULT_PAGE_SIZE;
  if (sizeParam === 'all' || sizeParam === '0') pageSize = 0;
  else if (sizeParam && /^\d+$/.test(sizeParam)) pageSize = Math.min(Math.max(Number(sizeParam), 1), 10000);
  const page = Math.max(1, Number(params.get('page')) || defaults.page || 1);
  const groupBy: string[] = [];
  for (const g of params.getAll('g')) if (g && columns.some((c) => c.id === g && !isRedacted(c) && !isActions(c)) && !groupBy.includes(g) && groupBy.length < MAX_GROUP_DEPTH) groupBy.push(g);
  const xs = params.getAll('x').filter(Boolean);
  const expanded: string[] | 'all' = xs.includes('*') ? 'all' : [...new Set(xs)];
  const filters: Record<string, string> = {};
  for (const c of columns) {
    if (!c.facet || isRedacted(c)) continue;
    let v = (params.get(`f.${c.id}`) ?? '').trim();
    if (c.facet === 'range') {
      const min = (params.get(`f.${c.id}.min`) ?? '').trim(), max = (params.get(`f.${c.id}.max`) ?? '').trim();
      if (params.has(`f.${c.id}.min`) || params.has(`f.${c.id}.max`)) v = min || max ? `${min}..${max}` : '';
      else if (v && !v.includes('..')) v = `${v}..${v}`;
    }
    if (v) filters[c.id] = v;
  }
  const tabs = params.getAll('tabs').at(-1); // a form sends a hidden 0 then the checkbox's 1: the last one counts
  const newTabs = tabs === '1' ? true : tabs === '0' ? false : defaults.newTabs ?? false;
  const details = [...new Set(params.getAll('d').filter(Boolean))];
  return { sort, filter: (params.get('q') ?? defaults.filter ?? '').trim(), filters: { ...defaults.filters, ...filters }, groupBy: groupBy.length ? groupBy : defaults.groupBy ?? [], expanded, facets: defaults.facets ?? false, page, pageSize, newTabs, details: details.length ? details : defaults.details ?? [], panel: params.get('panel') !== '0' };
}

/** Write a query to search params, leaving out defaults (the host's, for `tabs`) so the clean URL stays clean. Other params are kept. */
export function queryParams(q: Query, base: URLSearchParams = new URLSearchParams(), name?: string, defaults: QueryDefaults = {}): URLSearchParams {
  const p = new URLSearchParams(base);
  for (const k of [...p.keys()]) if (isQueryParam(k, name)) p.delete(k);
  const set = (k: string, v: string) => p.set(paramName(k, name), v), append = (k: string, v: string) => p.append(paramName(k, name), v);
  if (q.sort) { set('sort', q.sort.id); set('dir', q.sort.dir); }
  if (q.filter) set('q', q.filter);
  for (const [id, v] of Object.entries(q.filters)) if (v) set(`f.${id}`, v);
  for (const g of q.groupBy) append('g', g);
  if (q.groupBy.length) { if (q.expanded === 'all') set('x', '*'); else for (const x of q.expanded) append('x', x); }
  if (q.page > 1) set('page', String(q.page));
  if (q.pageSize !== DEFAULT_PAGE_SIZE) set('size', q.pageSize === 0 ? 'all' : String(q.pageSize));
  if (q.newTabs !== (defaults.newTabs ?? false)) set('tabs', q.newTabs ? '1' : '0');
  for (const d of q.details ?? []) append('d', d); // a hand-built query may lack it
  if (q.panel === false) set('panel', '0'); // open is the default and goes unsaid
  return p;
}

/**
 * The request for a query against a `src` endpoint: the query's parameters over the endpoint's own, a repeated one
 * (`g`, `x`, `d`) with every value, a parameter the endpoint carries itself (the demo's `n`) kept unless the query names it.
 */
export function srcUrl(src: string, q: Query, base: string | URL): URL {
  const url = new URL(src, base);
  const params = queryParams(q);
  for (const k of new Set(params.keys())) url.searchParams.delete(k); // `set` would keep one value of a repeated parameter
  for (const [k, v] of params) url.searchParams.append(k, v);
  if (q.facets) url.searchParams.set('facets', '1');
  return url;
}

export function nextDir(current: Sort | null, columnId: string): SortDir {
  return current?.id === columnId && current.dir === 'ascending' ? 'descending' : 'ascending';
}

// ---- time zones --------------------------------------------------------------------------------------------------
// Everything a datetime column needs from a zone, through Intl alone: the offset at an instant, a wall-clock time in
// the zone for an instant, and the instant for a wall-clock time (the only part that takes two passes, across a DST change).
const offsetFormats = new Map<string, Intl.DateTimeFormat>();
/** The zone's UTC offset in milliseconds at `ms`; 0 for an unknown zone. */
export function zoneOffset(zone: string, ms: number): number {
  let f = offsetFormats.get(zone);
  if (!f) { try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }); } catch { return 0; } offsetFormats.set(zone, f); }
  const name = f.formatToParts(ms).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT'; // "GMT-08:00", "GMT+05:30", "GMT"
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(name);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) * 60000 : 0;
}
/** Is the zone one Intl knows. */
export const isTimeZone = (zone: string): boolean => { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; } };
const WALL = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;
/**
 * The instant for `text` in milliseconds, or NaN. An ISO string with an offset or `Z` is itself; a wall-clock time
 * without one (`2026-03-01T23:30`, as a `datetime-local` input sends it, or `2026-03-01`) is read in `zone`; with
 * `endOfDay`, a date alone means the last millisecond of that day, so a range's upper bound includes the day.
 */
export function toInstant(text: string, zone = 'UTC', endOfDay = false): number {
  const t = text.trim();
  const w = WALL.exec(t);
  if (!w) return new Date(t).getTime();
  const dateOnly = w[4] === undefined;
  const wall = Date.UTC(Number(w[1]), Number(w[2]) - 1, Number(w[3]), Number(w[4] ?? 0), Number(w[5] ?? 0), Number(w[6] ?? 0), Number((w[7] ?? '0').padEnd(3, '0'))) + (dateOnly && endOfDay ? 86400000 - 1 : 0);
  const guess = wall - zoneOffset(zone, wall);
  const again = wall - zoneOffset(zone, guess);
  return again === guess ? guess : wall - zoneOffset(zone, again);
}
const wallFormats = new Map<string, Intl.DateTimeFormat>();
/** The wall-clock time of an instant in `zone` as `YYYY-MM-DDTHH:MM`, the value a `datetime-local` input takes; '' for nothing or an invalid value. */
export function toWallTime(value: Cell, zone = 'UTC'): string {
  if (value === null || value === undefined || value === '') return '';
  const ms = new Date(String(value)).getTime(); if (Number.isNaN(ms)) return '';
  let f = wallFormats.get(zone);
  if (!f) { try { f = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch { return ''; } wallFormats.set(zone, f); }
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

const numberFormats = new Map<string, Intl.NumberFormat>();
const dateFormats = new Map<string, Intl.DateTimeFormat>();
/** A formatter per locale, zone and options; one is built the first time a combination is seen, never per cell. */
function dateFormat(locale: string, zone: string, kind: 'date' | 'datetime', options: Intl.DateTimeFormatOptions, format: Intl.DateTimeFormatOptions | undefined): Intl.DateTimeFormat | null {
  const key = `${locale}|${zone}|${kind}|${format ? JSON.stringify(format) : ''}`; // a date and a datetime differ in their defaults, so the kind is part of the key
  let f = dateFormats.get(key);
  if (!f) { try { f = new Intl.DateTimeFormat(locale, { ...(format ?? options), timeZone: zone }); } catch { return null; } dateFormats.set(key, f); } // bad options: the value's own text
  return f;
}
/**
 * The display text of a cell. Numbers and dates are formatted for the locale, a datetime in its column's zone with
 * the zone's short name ("Mar 1, 2026, 11:30 PM PST"), or as the column's `format` says ("Mar 1, 2026" from
 * `{ dateStyle: 'medium' }`, GRID-51a); the raw value travels in `data-value`. A redacted column has no value to
 * format: its text is `row.display`. An actions column has no text.
 */
export function formatCell(column: Column, value: Cell, locale = 'en-US'): string {
  if (value === null || value === undefined || value === '' || isRedacted(column) || isActions(column)) return '';
  if (column.type === 'number' && typeof value === 'number') {
    let f = numberFormats.get(locale); if (!f) { f = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }); numberFormats.set(locale, f); }
    return f.format(value);
  }
  if (column.type === 'date') {
    const d = new Date(String(value)); if (Number.isNaN(d.getTime())) return String(value);
    return dateFormat(locale, 'UTC', 'date', { dateStyle: 'medium' }, column.format)?.format(d) ?? String(value);
  }
  if (column.type === 'datetime') {
    const d = new Date(String(value)); if (Number.isNaN(d.getTime())) return String(value);
    const zone = column.timeZone && isTimeZone(column.timeZone) ? column.timeZone : 'UTC';
    return dateFormat(locale, zone, 'datetime', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }, column.format)?.format(d) ?? String(value);
  }
  return String(value);
}
/** The full form of a cell's text: what `formatCell` gives without the column's `format` (the same text for every other column). */
export function formatCellFull(column: Column, value: Cell, locale = 'en-US'): string {
  if (!column.format) return formatCell(column, value, locale);
  const { format: _f, ...rest } = column;
  return formatCell(rest, value, locale);
}

/** Parse what a user typed into a cell back into the column's value type. A datetime typed without an offset is read in the column's zone. */
export function parseCell(column: Column, text: string): Cell {
  const t = text.trim();
  if (t === '') return null;
  if (column.type === 'number') { const n = Number(t.replace(/,/g, '')); return Number.isNaN(n) ? t : n; }
  if (column.type === 'date') { const d = new Date(t); return Number.isNaN(d.getTime()) ? t : d.toISOString().slice(0, 10); }
  if (column.type === 'datetime') { const ms = toInstant(t, column.timeZone ?? 'UTC'); return Number.isNaN(ms) ? t : new Date(ms).toISOString(); }
  return t;
}
