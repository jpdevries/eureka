// Shared types: what a grid is made of, what the host asks the engine, what the engine answers.

export type ColumnType = 'text' | 'number' | 'date';
export interface Column {
  id: string;
  label: string;
  type: ColumnType;
  sortable: boolean;
  /** Grid mode may edit this column's cells. */
  editable?: boolean;
}
export type Cell = string | number | null;
export interface Row { id: string; cells: Record<string, Cell> }

export type SortDir = 'ascending' | 'descending';
export interface Sort { id: string; dir: SortDir }

/** What the host asks for. `page` is 1-based; `pageSize` 0 means every row on one page. */
export interface Query { sort: Sort | null; filter: string; page: number; pageSize: number }

/** What an engine answers: the rows to draw and where they sit in the whole sorted, filtered set. */
export interface View {
  rows: Row[];
  /** Rows after filtering, across every page. */
  total: number;
  pageCount: number;
  /** The page actually shown (clamped). */
  page: number;
  /** 0-based position of `rows[0]` in the filtered, sorted set. */
  start: number;
}

/**
 * The seam the spike measures across. Both engines are synchronous and
 * keep whatever memo they like; the host treats them as a pure function
 * of (data, query).
 */
export interface Engine {
  readonly name: string;
  setData(rows: readonly Row[], columns: readonly Column[]): void;
  query(q: Query): View;
  /** One cell changed in place (grid-mode edit). */
  update(rowId: string, columnId: string, value: Cell): void;
}
