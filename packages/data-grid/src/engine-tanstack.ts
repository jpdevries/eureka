// The TanStack engine: the same seam as the vanilla engine, with @tanstack/table-core 9 holding sort, filter and
// pagination state and producing the row models. Only this file imports table-core.
import {
  constructTable, tableFeatures, createColumnHelper,
  rowSortingFeature, createSortedRowModel,
  columnFilteringFeature, globalFilteringFeature, createFilteredRowModel,
  rowPaginationFeature, createPaginatedRowModel,
  type Row as TRow
} from '@tanstack/table-core';
import { storeReactivityBindings } from '@tanstack/table-core/store-reactivity-bindings';
import { clampPage, compareCells } from './engine-vanilla.js';
import type { Cell, Column, Engine, Query, Row, View } from './types.js';

type Data = Row;

export class TanStackEngine implements Engine {
  readonly name = 'tanstack';
  #locale: string;
  #rows: Row[] = [];
  #columns: readonly Column[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  #table: any = null;

  constructor(locale = 'en-US') { this.#locale = locale; }

  setData(rows: readonly Row[], columns: readonly Column[]): void {
    this.#rows = [...rows]; this.#columns = columns;
    const byId = new Map(columns.map((c) => [c.id, c]));
    // One sort function per column type, each the vanilla comparator, so the two engines order ties and unknowns alike.
    const sortFns = Object.fromEntries(columns.map((c) => [`by_${c.id}`, (a: TRow<any, any>, b: TRow<any, any>, id: string) =>
      compareCells(a.original.cells[id] ?? null, b.original.cells[id] ?? null, byId.get(id)!, this.#locale)]));
    const features = tableFeatures({
      coreReactivityFeature: storeReactivityBindings(),
      rowSortingFeature, sortedRowModel: createSortedRowModel(), sortFns,
      columnFilteringFeature, globalFilteringFeature, filteredRowModel: createFilteredRowModel(),
      filterFns: { substring: (row: TRow<any, any>, columnId: string, value: string) => String(row.getValue(columnId) ?? '').toLowerCase().includes(value) },
      rowPaginationFeature, paginatedRowModel: createPaginatedRowModel()
    });
    const helper = createColumnHelper<typeof features, Data>();
    const defs = helper.columns(columns.map((c) => helper.accessor((r: Data) => { const v = r.cells[c.id]; return v === null || v === undefined || v === '' ? undefined : v; }, {
      id: c.id, header: c.label, sortFn: `by_${c.id}` as never, enableSorting: c.sortable, enableGlobalFilter: true,
      // table-core applies a descending sort by negating the comparator, which would put unknown values first; its own
      // `sortUndefined` keeps them last in both directions, so the accessor turns null and '' into undefined
      sortUndefined: 'last'
    })));
    this.#table = constructTable({
      features, columns: defs, data: this.#rows, getRowId: (r: Data) => r.id,
      globalFilterFn: 'substring' as never,
      autoResetPageIndex: false, autoResetSorting: false, enableSortingRemoval: false,
      initialState: { pagination: { pageIndex: 0, pageSize: Math.max(1, rows.length) } }
    } as never);
  }

  update(rowId: string, columnId: string, value: Cell): void {
    const row = this.#rows.find((r) => r.id === rowId);
    if (!row) return;
    row.cells[columnId] = value;
    this.#rows = [...this.#rows]; // table-core memoises its row models on the data array's identity
    this.#table.setOptions((o: Record<string, unknown>) => ({ ...o, data: this.#rows }));
  }

  query(q: Query): View {
    const t = this.#table;
    if (!t) return { rows: [], total: 0, pageCount: 1, page: 1, start: 0 };
    t.setSorting(q.sort ? [{ id: q.sort.id, desc: q.sort.dir === 'descending' }] : []);
    t.setGlobalFilter(q.filter.trim().toLowerCase() || undefined);
    const total: number = t.getFilteredRowModel().rows.length;
    const { page, pageCount, start } = clampPage(total, q);
    t.setPagination({ pageIndex: page - 1, pageSize: q.pageSize > 0 ? q.pageSize : Math.max(1, total) });
    const rows = (t.getRowModel().rows as TRow<any, Data>[]).map((r) => r.original);
    return { rows, total, pageCount, page, start };
  }
}
