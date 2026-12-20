// The vanilla engine: sort with a collator, filter by substring and per column, facet, group with aggregates, slice a
// page. The baseline the TanStack engine is measured against; the comparator and aggregate functions are shared with it
// so the two engines order ties and unknowns alike.
import { collation, companions, groupKey, haystackOf, isRedacted, matchesSearch, normalizeColumn, parseRange, parseSearch, sortKeyColumn, toInstant, withoutRedacted } from './data.js';
import type { Aggregate, Cell, Column, Engine, Facet, Query, Row, Sort, TreeInfo, View } from './types.js';

const collators = new Map<string, Intl.Collator>();
export function collator(locale: string): Intl.Collator {
  let c = collators.get(locale);
  if (!c) { c = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }); collators.set(locale, c); }
  return c;
}

/** A cell with nothing to compare: null, undefined or the empty string. Sorted last in either direction. */
export const isUnknown = (v: Cell | undefined): boolean => v === null || v === undefined || v === '';

export function compareCells(a: Cell | undefined, b: Cell | undefined, column: Column, locale: string): number {
  const an = isUnknown(a), bn = isUnknown(b);
  if (an || bn) return an && bn ? 0 : an ? 1 : -1; // unknown values last in either direction
  switch (column.type) {
    case 'number': return Number(a) - Number(b);
    case 'date': case 'datetime': return new Date(String(a)).getTime() - new Date(String(b)).getTime();
    default: return collator(locale).compare(String(a), String(b));
  }
}

/** The sort comparator for one column and direction: unknowns stay last, the sort is stable for ties. */
export function sortComparator(column: Column, sort: Sort, locale: string): (a: Cell | undefined, b: Cell | undefined) => number {
  const sign = sort.dir === 'descending' ? -1 : 1;
  return (a, b) => { const n = compareCells(a, b, column, locale); return n === 0 ? 0 : isUnknown(a) || isUnknown(b) ? n : n * sign; };
}

/** A temporal cell as an epoch, NaN for nothing or a value no `Date` reads. */
export const temporalEpoch = (v: Cell | undefined): number => (isUnknown(v) ? NaN : new Date(String(v)).getTime());
/**
 * The rows in one column's order, as a new array. A date or datetime column sorts on epochs computed once per row
 * (`epoch`, which the engine memoises), never a `Date` parsed per comparison; the rest go through the comparator.
 * Unknown values, and dates nothing reads, stay last in either direction; ties keep their order.
 */
export function sortRows(rows: readonly Row[], column: Column, sort: Sort, locale: string, epoch: (row: Row) => number = (r) => temporalEpoch(r.cells[column.id])): Row[] {
  if (column.type === 'date' || column.type === 'datetime') {
    const sign = sort.dir === 'descending' ? -1 : 1;
    const keyed = rows.map((r) => [epoch(r), r] as const);
    keyed.sort(([a], [b]) => { const an = Number.isNaN(a), bn = Number.isNaN(b); return an || bn ? (an && bn ? 0 : an ? 1 : -1) : (a - b) * sign; });
    return keyed.map(([, r]) => r);
  }
  const cmp = sortComparator(column, sort, locale);
  return [...rows].sort((a, b) => cmp(a.cells[column.id], b.cells[column.id]));
}

/** Does a cell pass a column filter: the exact value for a `values` facet, `min..max` for a `range` facet. */
export function matchesColumnFilter(value: Cell | undefined, column: Column, filter: string): boolean {
  if (column.facet !== 'range') return String(value ?? '') === filter;
  if (isUnknown(value)) return false;
  const [min, max] = parseRange(filter);
  if (column.type === 'number') {
    const n = Number(value), lo = Number(min), hi = Number(max);
    return !(min && !Number.isNaN(lo) && n < lo) && !(max && !Number.isNaN(hi) && n > hi);
  }
  if (column.type === 'datetime') {
    // the bounds are wall-clock times in the column's zone (what a datetime-local input sends) or full ISO instants
    const ms = new Date(String(value)).getTime(), lo = min ? toInstant(min, column.timeZone) : NaN, hi = max ? toInstant(max, column.timeZone, true) : NaN;
    return !(min && !Number.isNaN(lo) && ms < lo) && !(max && !Number.isNaN(hi) && ms > hi);
  }
  const v = String(value); // ISO dates compare as text
  return !(min && v < min) && !(max && v > max);
}

/** One aggregate over leaf rows. `sum` ignores non-numbers; `min`/`max` ignore unknowns and answer null when nothing is left. */
export function aggregate(kind: Aggregate, rows: readonly Row[], column: Column, locale: string): Cell {
  switch (kind) {
    case 'count': return rows.length;
    case 'uniqueCount': { const s = new Set<Cell>(); for (const r of rows) s.add(isUnknown(r.cells[column.id]) ? null : r.cells[column.id]!); return s.size; }
    case 'sum': { let n = 0; for (const r of rows) { const v = r.cells[column.id]; if (typeof v === 'number') n += v; } return n; }
    case 'min': case 'max': {
      let best: Cell = null;
      for (const r of rows) { const v = r.cells[column.id] ?? null; if (isUnknown(v)) continue; if (best === null || (kind === 'min' ? compareCells(v, best, column, locale) < 0 : compareCells(v, best, column, locale) > 0)) best = v; }
      return best;
    }
  }
}

/** Facet values sorted by the collator, blanks (the empty string) first. */
export function sortFacetValues(counts: Map<string, number>, locale: string): Array<[string, number]> {
  return [...counts.entries()].sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : collator(locale).compare(a[0], b[0])));
}

export function clampPage(total: number, q: Query): { page: number; pageCount: number; start: number; end: number } {
  if (q.pageSize <= 0) return { page: 1, pageCount: 1, start: 0, end: total };
  const pageCount = Math.max(1, Math.ceil(total / q.pageSize));
  const page = Math.min(Math.max(1, q.page), pageCount);
  const start = (page - 1) * q.pageSize;
  return { page, pageCount, start, end: Math.min(total, start + q.pageSize) };
}

interface Group { key: string; columnId: string; value: Cell; depth: number; leaves: Row[]; children: Group[] | null; cells: Record<string, Cell> }

export class VanillaEngine implements Engine {
  readonly name = 'vanilla';
  #rows: Row[] = [];
  #columns: readonly Column[] = [];
  /** The columns the text filter reads: every one but the redacted. */
  #searchable: readonly Column[] = [];
  #locale: string;
  #haystacks = new Map<string, string>();
  #sortKey = '';
  #sorted: Row[] = [];
  #filterKey = '';
  #filtered: Row[] = [];
  #coreFilterKey = '';
  #coreFiltered: Row[] = [];
  #groupKey = '';
  #groups: Group[] = [];
  #flatKey = '';
  #flat: { rows: Row[]; keys: string[] } = { rows: [], keys: [] };
  #facetKey = '';
  #facets: Record<string, Facet> = {};
  /** Each temporal column's epochs by row, computed on the first sort and kept until the data changes. */
  #epochs = new Map<string, WeakMap<Row, number>>();

  constructor(locale = 'en-US') { this.#locale = locale; }

  setData(rows: readonly Row[], columns: readonly Column[]): void {
    this.#rows = [...rows]; this.#columns = columns.map(normalizeColumn); this.#searchable = this.#columns.filter((c) => !isRedacted(c));
    this.#haystacks.clear(); this.#epochs.clear(); this.#invalidate();
  }

  update(rowId: string, columnId: string, value: Cell): void {
    if (isRedacted(this.#column(columnId))) return; // never stored
    const row = this.#rows.find((r) => r.id === rowId);
    if (!row) return;
    row.cells[columnId] = value;
    this.#haystacks.delete(rowId); this.#epochs.get(columnId)?.delete(row); this.#invalidate();
  }

  /** The memoised epoch of a temporal column's cell, for `sortRows`. */
  #epochOf(column: Column): (row: Row) => number {
    let m = this.#epochs.get(column.id);
    if (!m) { m = new WeakMap(); this.#epochs.set(column.id, m); }
    const memo = m;
    return (r) => { let t = memo.get(r); if (t === undefined) { t = temporalEpoch(r.cells[column.id]); memo.set(r, t); } return t; };
  }

  #invalidate(): void { this.#sortKey = this.#filterKey = this.#coreFilterKey = this.#groupKey = this.#flatKey = this.#facetKey = '\u0000'; }

  #haystack(row: Row): string {
    let h = this.#haystacks.get(row.id);
    if (h === undefined) { h = haystackOf(row, this.#searchable); this.#haystacks.set(row.id, h); }
    return h;
  }

  #column(id: string): Column | undefined { return this.#columns.find((c) => c.id === id); }

  // ---- filtering ---------------------------------------------------------------
  /** The predicate for the text filter plus every column filter except `exclude` (a facet leaves its own column out). */
  #predicate(q: Query, exclude?: string): ((r: Row) => boolean) | null {
    const search = parseSearch(q.filter, this.#columns);
    const searching = search.terms.length > 0 || search.fields.length > 0;
    const active = Object.entries(q.filters).filter(([id, v]) => v && id !== exclude && this.#column(id)).map(([id, v]) => [this.#column(id)!, v] as const);
    if (!searching && !active.length) return null;
    return (r) => {
      if (searching && !matchesSearch(this.#haystack(r), r, search)) return false;
      for (const [c, v] of active) if (!matchesColumnFilter(r.cells[c.id], c, v)) return false;
      return true;
    };
  }
  static #filterSig(q: Query): string { return `${q.filter.trim().toLowerCase()}|${JSON.stringify(q.filters)}`; }

  /** Rows passing the filters, in data order (what grouping starts from: ties then fall back to data order, as table-core does). */
  #coreFiltered_(q: Query): Row[] {
    const key = VanillaEngine.#filterSig(q);
    if (key === this.#coreFilterKey) return this.#coreFiltered;
    const pred = this.#predicate(q);
    this.#coreFilterKey = key; this.#coreFiltered = pred ? this.#rows.filter(pred) : this.#rows;
    return this.#coreFiltered;
  }

  // ---- the flat path: sort once, filter per keystroke ---------------------------
  #sort(sort: Sort | null): Row[] {
    const key = sort ? `${sort.id}:${sort.dir}` : '';
    if (key === this.#sortKey) return this.#sorted;
    const column = sort && this.#column(sort.id);
    let out = this.#rows;
    if (sort && column) {
      // a column may sort by another's values (a kana reading for kanji), in that column's own language
      const key = sortKeyColumn(column, this.#columns);
      out = sortRows(this.#rows, key, sort, collation(key, this.#locale), this.#epochOf(key));
    }
    this.#sortKey = key; this.#sorted = out; this.#filterKey = '\u0001'; // a new order invalidates the filtered slice
    return out;
  }

  #filter(sorted: Row[], q: Query): Row[] {
    const key = `${this.#sortKey}|${VanillaEngine.#filterSig(q)}`;
    if (key === this.#filterKey) return this.#filtered;
    const pred = this.#predicate(q);
    this.#filterKey = key; this.#filtered = pred ? sorted.filter(pred) : sorted;
    return this.#filtered;
  }

  // ---- facets ------------------------------------------------------------------
  #facets_(q: Query): Record<string, Facet> {
    const key = VanillaEngine.#filterSig(q);
    if (key === this.#facetKey) return this.#facets;
    const out: Record<string, Facet> = {};
    const bases = new Map<string, Row[]>(); // rows passing every filter but one column's, shared by columns that are not filtered
    for (const c of this.#columns) {
      if (!c.facet) continue;
      const exclude = q.filters[c.id] ? c.id : undefined;
      const baseKey = exclude ?? '';
      let base = bases.get(baseKey);
      if (!base) { const pred = this.#predicate(q, exclude); base = pred ? this.#rows.filter(pred) : this.#rows; bases.set(baseKey, base); }
      if (c.facet === 'values') {
        const counts = new Map<string, number>();
        for (const r of base) { const v = String(r.cells[c.id] ?? ''); counts.set(v, (counts.get(v) ?? 0) + 1); }
        out[c.id] = { kind: 'values', values: sortFacetValues(counts, collation(c, this.#locale)) };
      } else {
        out[c.id] = { kind: 'range', min: aggregate('min', base, c, collation(c, this.#locale)), max: aggregate('max', base, c, collation(c, this.#locale)) };
      }
    }
    this.#facetKey = key; this.#facets = out;
    return out;
  }

  // ---- grouping ----------------------------------------------------------------
  #group(rows: Row[], q: Query): Group[] {
    const key = `${this.#coreFilterKey}|${q.groupBy.join(',')}|${q.sort ? `${q.sort.id}:${q.sort.dir}` : ''}`;
    if (key === this.#groupKey) return this.#groups;
    const groupBy = q.groupBy.map((id) => this.#column(id)).filter((c): c is Column => !!c);
    const sortCol = q.sort && this.#column(q.sort.id);
    const keyCol = sortCol ? sortKeyColumn(sortCol, this.#columns) : null;
    const cmp = keyCol && q.sort ? sortComparator(keyCol, q.sort, collation(keyCol, this.#locale)) : null;
    // group rows above the level grouped on the sorted column have no key value; they order by the column itself (its aggregate)
    const ownCmp = sortCol && q.sort ? sortComparator(sortCol, q.sort, collation(sortCol, this.#locale)) : null;
    const sortLevel = sortCol ? q.groupBy.indexOf(sortCol.id) : -1;
    const aggregates = this.#columns.filter((c) => c.aggregate);
    const build = (leaves: Row[], depth: number, parent: string | null): Group[] => {
      const column = groupBy[depth]!;
      const buckets = new Map<string, Row[]>();
      for (const r of leaves) { const k = String(r.cells[column.id] ?? ''); const b = buckets.get(k); if (b) b.push(r); else buckets.set(k, [r]); }
      const groups: Group[] = [];
      for (const bucket of buckets.values()) {
        const value = bucket[0]!.cells[column.id] ?? null;
        const k = groupKey(parent, column.id, value);
        const cells: Record<string, Cell> = {};
        const last = depth + 1 >= groupBy.length;
        const children = last ? null : build(bucket, depth + 1, k);
        // a sum over a nested group adds up its children's sums (table-core's merge step), so the two engines round alike
        for (const c of aggregates) cells[c.id] = children && c.aggregate === 'sum' ? children.reduce((n, g) => n + (g.cells[c.id] as number), 0) : aggregate(c.aggregate!, bucket, c, this.#locale);
        for (let d = 0; d <= depth; d++) {
          const gc = groupBy[d]!;
          const v = bucket[0]!.cells[gc.id]; cells[gc.id] = isUnknown(v) ? null : v!; // the group's own key, and its ancestors'
          for (const kc of companions(gc, this.#columns)) { const kv = bucket[0]!.cells[kc.id]; cells[kc.id] = isUnknown(kv) ? null : kv!; } // its sort key and ruby reading, so groups order and read like their rows
        }
        // the leaves of a last-level group in the sort's order (on a precomputed epoch for a temporal column, as the flat path)
        const leaves = last && keyCol && q.sort ? sortRows(bucket, keyCol, q.sort, collation(keyCol, this.#locale), this.#epochOf(keyCol)) : bucket;
        groups.push({ key: k, columnId: column.id, value: isUnknown(value) ? null : value, depth, leaves, children, cells });
      }
      if (cmp) {
        const byKey = sortLevel !== -1 && sortLevel <= depth;
        groups.sort(byKey ? (a, b) => cmp(a.cells[keyCol!.id], b.cells[keyCol!.id]) : (a, b) => ownCmp!(a.cells[sortCol!.id], b.cells[sortCol!.id]));
      }
      return groups;
    };
    this.#groupKey = key; this.#groups = groupBy.length ? build(rows, 0, null) : [];
    return this.#groups;
  }

  /** Group rows, with the children of expanded groups after each: what the table could show, across pages. */
  #flatten(groups: Group[], q: Query): { rows: Row[]; keys: string[] } {
    const key = `${this.#groupKey}|${q.expanded === 'all' ? '*' : q.expanded.join('\u0000')}`;
    if (key === this.#flatKey) return this.#flat;
    const rows: Row[] = [], keys: string[] = [];
    const open = q.expanded === 'all' ? null : new Set(q.expanded);
    const walk = (gs: Group[]) => {
      gs.forEach((g, i) => {
        const expanded = open ? open.has(g.key) : true;
        const tree: TreeInfo = { depth: g.depth, setSize: gs.length, posInSet: i + 1 };
        rows.push({ id: g.key, cells: g.cells, group: { key: g.key, columnId: g.columnId, value: g.value, count: g.leaves.length, expanded }, tree });
        keys.push(g.key);
        if (!expanded) return;
        if (g.children) walk(g.children);
        else g.leaves.forEach((r, j) => rows.push({ ...r, tree: { depth: g.depth + 1, setSize: g.leaves.length, posInSet: j + 1 } }));
      });
    };
    walk(groups);
    this.#flatKey = key; this.#flat = { rows, keys };
    return this.#flat;
  }

  query(q: Query): View {
    q = withoutRedacted(q, this.#columns);
    const facets = q.facets ? this.#facets_(q) : undefined;
    if (q.groupBy.length) {
      const leaves = this.#coreFiltered_(q);
      const { rows, keys } = this.#flatten(this.#group(leaves, q), q);
      const { page, pageCount, start, end } = clampPage(rows.length, q);
      return { rows: rows.slice(start, end), total: leaves.length, visible: rows.length, pageCount, page, start, groupKeys: keys, facets };
    }
    const filtered = this.#filter(this.#sort(q.sort), q);
    const { page, pageCount, start, end } = clampPage(filtered.length, q);
    return { rows: filtered.slice(start, end), total: filtered.length, visible: filtered.length, pageCount, page, start, facets };
  }
}
