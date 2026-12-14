// The TanStack engine: the same seam as the vanilla engine, with @tanstack/table-core 9 holding sort, filter,
// grouping, expansion and pagination state and producing the row models and facets. Only this file imports table-core.
import {
  constructTable, tableFeatures, createColumnHelper,
  rowSortingFeature, createSortedRowModel,
  columnFilteringFeature, globalFilteringFeature, createFilteredRowModel,
  columnFacetingFeature, createFacetedRowModel, createFacetedUniqueValues, createFacetedMinMaxValues,
  columnGroupingFeature, createGroupedRowModel,
  rowAggregationFeature, aggregationFn_sum, aggregationFn_count, aggregationFn_uniqueCount, constructAggregationFn,
  rowExpandingFeature, createExpandedRowModel,
  rowPaginationFeature, createPaginatedRowModel,
  type Row as TRow
} from '@tanstack/table-core';
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings';
import { collation, companions, groupKey, haystackOf, isRedacted, matchesSearch, normalizeColumn, parseGroupKey, parseSearch, sortKeyColumn, withoutRedacted, type Search } from './data.js';
import { clampPage, compareCells, isUnknown, matchesColumnFilter, sortFacetValues } from './engine-vanilla.js';
import type { Cell, Column, Engine, Facet, Query, Row, View } from './types.js';

type Data = Row;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = TRow<any, any>;

/** table-core's own id for a group: `country:France>status:active`, with `undefined` where the value is unknown. */
const toTableId = (key: string): string => parseGroupKey(key).map(({ columnId, value }) => `${columnId}:${value === '' ? 'undefined' : value}`).join('>');

export class TanStackEngine implements Engine {
  readonly name = 'tanstack';
  #locale: string;
  #rows: Row[] = [];
  #columns: readonly Column[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  #table: any = null;

  constructor(locale = 'en-US') { this.#locale = locale; }

  setData(rows: readonly Row[], columns: readonly Column[]): void {
    columns = columns.map(normalizeColumn);
    this.#rows = [...rows]; this.#columns = columns;
    const searchable = columns.filter((c) => !isRedacted(c)); // what the text filter reads, as the vanilla engine's haystack
    const byId = new Map(columns.map((c) => [c.id, c]));
    const locale = this.#locale;
    // One sort function per column, each the vanilla comparator, so the two engines order ties and unknowns alike.
    // On a group row `getValue` is the aggregate, so groups sort by it (table-core's grouped-sort convention).
    // A column may sort by another's values (a kana reading for kanji), in that column's own language; on a group row
    // the key column's value is the first leaf's (the `first` aggregation below), as in the vanilla engine.
    // Which column a row sorts on when the sorted column has a key: the key, except on a group row above the level
    // grouped on that column, which carries no key and orders by the column itself (its aggregate), as in the vanilla engine.
    const sortColumnFor = (r: AnyRow, c: Column, key: Column): Column => {
      if (key === c || !r.getIsGrouped()) return key;
      for (let x: AnyRow | undefined = r; x; x = x.getParentRow?.()) if (x.groupingColumnId === c.id) return key;
      return c;
    };
    const sortFns = Object.fromEntries(columns.map((c) => { const key = sortKeyColumn(c, columns); return [`by_${c.id}`, (a: AnyRow, b: AnyRow) => { const col = sortColumnFor(a, c, key); return compareCells((a.getValue(col.id) ?? null) as Cell, (b.getValue(col.id) ?? null) as Cell, col, collation(col, locale)); }]; }));
    const keyIds = new Set(columns.flatMap((c) => companions(c, columns)).map((k) => k.id));
    const first = constructAggregationFn({ aggregate: ({ rows: rs, getValue }: { rows: AnyRow[]; getValue: (r: AnyRow) => unknown }) => (rs.length ? getValue(rs[0]!) : undefined) } as never);
    // table-core's min/max/extent accept numbers and Date instances only; ISO date strings need a definition of our own
    const extreme = (kind: 'min' | 'max') => constructAggregationFn({ aggregate: ({ rows: rs, getValue, column }: { rows: AnyRow[]; getValue: (r: AnyRow) => unknown; column: { id: string } }) => {
      const c = byId.get(column.id)!; let best: Cell = null;
      for (const r of rs) { const v = (getValue(r) ?? null) as Cell; if (isUnknown(v)) continue; if (best === null || (kind === 'min' ? compareCells(v, best, c, locale) < 0 : compareCells(v, best, c, locale) > 0)) best = v; }
      return best ?? undefined;
    } } as never);
    const features = tableFeatures({
      coreReactivityFeature: storeReactivityBindings(),
      rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns,
      columnFilteringFeature, globalFilteringFeature, filteredRowModel: createFilteredRowModel(),
      filterFns: {
        // the search reads the whole row (terms anywhere, column:value fields), so one column carries it for every row
        substring: (row: AnyRow, _columnId: string, search: Search) => matchesSearch(haystackOf(row.original as Row, searchable), row.original as Row, search),
        column: (row: AnyRow, columnId: string, value: string) => matchesColumnFilter(row.getValue(columnId) ?? null, byId.get(columnId)!, value)
      },
      columnFacetingFeature, facetedRowModel: createFacetedRowModel(), facetedUniqueValues: createFacetedUniqueValues(), facetedMinMaxValues: createFacetedMinMaxValues(),
      columnGroupingFeature, groupedRowModel: createGroupedRowModel(),
      rowAggregationFeature, aggregationFns: { sum: aggregationFn_sum, count: aggregationFn_count, uniqueCount: aggregationFn_uniqueCount, min: extreme('min'), max: extreme('max'), first },
      rowExpandingFeature, expandedRowModel: createExpandedRowModel(),
      rowPaginationFeature, paginatedRowModel: createPaginatedRowModel()
    });
    const helper = createColumnHelper<typeof features, Data>();
    // a redacted column has no accessor worth the name: nothing reads its cell, and every feature is off for it
    const defs = helper.columns(columns.map((c) => helper.accessor(isRedacted(c) ? () => undefined : (r: Data) => { const v = r.cells[c.id]; return v === null || v === undefined || v === '' ? undefined : v; }, {
      id: c.id, header: c.label, sortFn: `by_${c.id}` as never, enableSorting: c.sortable, enableGlobalFilter: c === searchable[0],
      filterFn: 'column' as never, enableGrouping: !isRedacted(c), enableColumnFilter: !isRedacted(c),
      ...(c.aggregate ? { aggregationFn: c.aggregate as never } : keyIds.has(c.id) ? { aggregationFn: 'first' as never } : {}),
      // table-core applies a descending sort by negating the comparator, which would put unknown values first; its own
      // `sortUndefined` keeps them last in both directions, so the accessor turns null and '' into undefined
      sortUndefined: 'last'
    })));
    this.#table = constructTable({
      features, columns: defs, data: this.#rows, getRowId: (r: Data) => r.id,
      globalFilterFn: 'substring' as never,
      autoResetPageIndex: false, autoResetSorting: false, autoResetExpanded: false, enableSortingRemoval: false, paginateExpandedRows: true,
      initialState: { pagination: { pageIndex: 0, pageSize: Math.max(1, rows.length) } }
    } as never);
  }

  update(rowId: string, columnId: string, value: Cell): void {
    if (isRedacted(this.#columns.find((c) => c.id === columnId))) return; // never stored
    const row = this.#rows.find((r) => r.id === rowId);
    if (!row) return;
    row.cells[columnId] = value;
    this.#rows = [...this.#rows]; // table-core memoises its row models on the data array's identity
    this.#table.setOptions((o: Record<string, unknown>) => ({ ...o, data: this.#rows }));
  }

  #facets(): Record<string, Facet> {
    const out: Record<string, Facet> = {};
    for (const c of this.#columns) {
      if (!c.facet) continue;
      const column = this.#table.getColumn(c.id);
      if (c.facet === 'values') {
        const counts = new Map<string, number>();
        for (const [v, n] of column.getFacetedUniqueValues() as Map<unknown, number>) { const k = String(v ?? ''); counts.set(k, (counts.get(k) ?? 0) + n); }
        out[c.id] = { kind: 'values', values: sortFacetValues(counts, collation(c, this.#locale)) };
      } else if (c.type === 'number') {
        const mm = column.getFacetedMinMaxValues() as [number, number] | undefined;
        out[c.id] = { kind: 'range', min: mm?.[0] ?? null, max: mm?.[1] ?? null };
      } else {
        // table-core's min/max facet is numeric only; for ISO dates reduce its unique values instead
        let min: Cell = null, max: Cell = null;
        for (const v of (column.getFacetedUniqueValues() as Map<unknown, number>).keys()) {
          if (isUnknown(v as Cell)) continue;
          if (min === null || compareCells(v as Cell, min, c, this.#locale) < 0) min = v as Cell;
          if (max === null || compareCells(v as Cell, max, c, this.#locale) > 0) max = v as Cell;
        }
        out[c.id] = { kind: 'range', min, max };
      }
    }
    return out;
  }

  query(q: Query): View {
    const t = this.#table;
    if (!t) return { rows: [], total: 0, visible: 0, pageCount: 1, page: 1, start: 0 };
    q = withoutRedacted(q, this.#columns);
    t.setSorting(q.sort ? [{ id: q.sort.id, desc: q.sort.dir === 'descending' }] : []);
    const search = parseSearch(q.filter, this.#columns);
    t.setGlobalFilter(search.terms.length || search.fields.length ? search : undefined);
    t.setColumnFilters(Object.entries(q.filters).filter(([, v]) => v).map(([id, value]) => ({ id, value })));
    t.setGrouping(q.groupBy);
    t.setExpanded(q.expanded === 'all' ? true : Object.fromEntries(q.expanded.map((k) => [toTableId(k), true])));
    const total: number = t.getFilteredRowModel().rows.length;
    const facets = q.facets ? this.#facets() : undefined;
    if (!q.groupBy.length) {
      const { page, pageCount, start } = clampPage(total, q);
      t.setPagination({ pageIndex: page - 1, pageSize: q.pageSize > 0 ? q.pageSize : Math.max(1, total) });
      const rows = (t.getRowModel().rows as TRow<any, Data>[]).map((r) => r.original);
      return { rows, total, visible: total, pageCount, page, start, facets };
    }
    const flat = t.getExpandedRowModel().rows as AnyRow[];
    const visible = flat.length;
    const { page, pageCount, start } = clampPage(visible, q);
    t.setPagination({ pageIndex: page - 1, pageSize: q.pageSize > 0 ? q.pageSize : Math.max(1, visible) });
    // our keys and set positions for every visible row, walked once in order (a parent precedes its children)
    const keys = new Map<string, string>(), pos = new Map<string, number>(), groupKeys: string[] = [];
    const topCount = (t.getSortedRowModel().rows as AnyRow[]).length;
    const byTableId = new Map<string, AnyRow>();
    const info = new Map<AnyRow, { key: string | null; depth: number; setSize: number; posInSet: number }>();
    for (const r of flat) {
      const parent = r.parentId ? byTableId.get(r.parentId) : undefined;
      const parentKey = r.parentId ? keys.get(r.parentId) ?? null : null;
      const posKey = r.parentId ?? '';
      const posInSet = (pos.get(posKey) ?? 0) + 1; pos.set(posKey, posInSet);
      const setSize = parent ? parent.subRows.length : topCount;
      // `groupingValue` is the map key (a string, "undefined" for blanks); the value itself comes from `getValue`
      const key = r.groupingColumnId ? groupKey(parentKey, r.groupingColumnId, (r.getValue(r.groupingColumnId) ?? null) as Cell) : null;
      if (key) { keys.set(r.id, key); byTableId.set(r.id, r); groupKeys.push(key); }
      info.set(r, { key, depth: r.depth, setSize, posInSet });
    }
    const companionLevel = new Map<string, number>();
    q.groupBy.forEach((id, level) => { const gc = this.#columns.find((c) => c.id === id); if (gc) for (const k of companions(gc, this.#columns)) if (!companionLevel.has(k.id)) companionLevel.set(k.id, level); });
    const rows: Row[] = (t.getRowModel().rows as AnyRow[]).map((r) => {
      const i = info.get(r)!;
      const tree = { depth: i.depth, setSize: i.setSize, posInSet: i.posInSet };
      if (!i.key) return { ...(r.original as Row), tree };
      const cells: Record<string, Cell> = {};
      // what the vanilla engine puts on a group row: aggregates, each grouping column down to the row's level, and
      // those columns' companions (sort key, ruby reading) at the same levels
      for (const c of this.#columns) {
        const level = q.groupBy.indexOf(c.id), cl = companionLevel.get(c.id);
        if (level !== -1 ? level <= i.depth || c.aggregate : c.aggregate || (cl !== undefined && cl <= i.depth)) cells[c.id] = (r.getValue(c.id) ?? null) as Cell;
      }
      const value = (r.getValue(r.groupingColumnId as string) ?? null) as Cell;
      return { id: i.key, cells, group: { key: i.key, columnId: r.groupingColumnId as string, value: isUnknown(value) ? null : value, count: (r as unknown as { leafRows: AnyRow[] }).leafRows.length, expanded: r.getIsExpanded() }, tree };
    });
    return { rows, total, visible, pageCount, page, start, groupKeys, facets };
  }
}
