// Shared types: what a grid is made of, what the host asks the engine, what the engine answers.

/**
 * `date` is a calendar day (ISO `YYYY-MM-DD`); `datetime` an instant (ISO with offset), shown in the column's time zone.
 * `link`: the cell's text is its value and `row.links[columnId]` its href. `actions`: no value; `row.actions[columnId]`
 * lists small forms. `redacted`: display-only. The cell shows the server's text; the value never reaches the browser.
 */
export type ColumnType = 'text' | 'number' | 'date' | 'datetime' | 'link' | 'actions' | 'redacted';
/** How a column rolls up on a group row. `count` and `uniqueCount` count leaf rows; the rest read the leaf values. */
export type Aggregate = 'count' | 'sum' | 'min' | 'max' | 'uniqueCount';
export interface Column {
  id: string;
  label: string;
  type: ColumnType;
  sortable: boolean;
  /** Grid mode may edit this column's cells. */
  editable?: boolean;
  /** The column may be a group key. */
  groupable?: boolean;
  /** What a group row shows in this column. */
  aggregate?: Aggregate;
  /** Facet kind: distinct values with counts (a select), or the min and max (a range). */
  facet?: 'values' | 'range';
  /** BCP 47 tag of the column's text: written as `lang` on its cells and used for collation and facet order. */
  lang?: string;
  /** Another column whose values order this one (a kana reading for kanji names, a sort key for a code); grouping on this column orders groups the same way. */
  sortBy?: string;
  /** Parsed, searched and sortable, never drawn: no body cells and a `hidden` header. Rows must arrive as JSON. */
  hidden?: boolean;
  /** Another column shown as ruby text under this one's cells (`<ruby>山田<rt>やまだ</rt></ruby>`). */
  ruby?: string;
  /** A `datetime` column's IANA time zone (`America/Los_Angeles`); cells are shown, filtered and edited in it. Default UTC. */
  timeZone?: string;
  /**
   * A `date` or `datetime` column's visible text as `Intl.DateTimeFormat` options (`{ dateStyle: 'medium' }` gives
   * "Dec 12, 2026" in a dense queue). The zone stays the column's. The full form, the text without `format`, stays
   * with the cell: visually hidden after the short text, as the `<time>`'s `title`, and shown on the focused cell in
   * grid mode. Written to the header as `data-format` (JSON).
   */
  format?: Intl.DateTimeFormatOptions;
  /** An `actions` column: the column whose text names the row inside each action's accessible name ("Resolve EXC-0004"). Default: the first drawn column. */
  context?: string;
  /**
   * A `link` column: whether its links open in their own tab. `true`: a tab per destination (`target="_{href}"`, so a
   * second click on the same order returns to its tab, whatever row it is in by then); `'blank'`: a fresh tab every
   * time (`_blank`); `false`: never. Unset, the column follows the grid's own-tab setting (the "Open links in their
   * own tab" checkbox, `Query.newTabs`), which opens a tab per destination.
   */
  newTab?: boolean | 'blank';
}
export type Cell = string | number | null;
/**
 * The selection column (GRID-58): a checkbox in every data row, first in the row, so rows can be chosen and submitted
 * with a host's form at Level 0; enhanced, the element keeps its selection and the checkboxes the same thing.
 */
export interface Selection {
  /** The checkboxes' `name`; each one's value is its row's id. */
  name: string;
  /** The id of the host's form the checkboxes belong to (`form="…"`), when the table is not inside it. */
  form?: string;
  /** The column whose text names the row in each checkbox's accessible name ("Select EXC-0004"). Default: the first drawn column. */
  context?: string;
  /** The row ids rendered checked (a page re-rendered after a failed submission). */
  selected?: readonly string[];
}
/** One action in an `actions` cell: a small form. `action` is its URL; `fields` travel as hidden inputs. POST works without script. */
export interface Action {
  label: string;
  action: string;
  method?: 'get' | 'post';
  fields?: Record<string, string>;
  /** Keyboard shortcuts that run the action while focus is in its row, as chords ("Alt+Shift+P"; GRID-56c). */
  keys?: string[];
  /** The row's primary action: Enter on the row in grid mode and a double click run it (GRID-56c). */
  primary?: boolean;
  /** A destructive action: its control carries the class `dangerous` and the danger colour. */
  dangerous?: boolean;
}

/** A group row's identity: the group key path, the column grouped on and its value. */
export interface GroupInfo { key: string; columnId: string; value: Cell; count: number; expanded: boolean }
/** Where a row sits in the group tree: depth 0 is top level; set size and position are within its parent. */
export interface TreeInfo { depth: number; setSize: number; posInSet: number }
export interface Row {
  id: string;
  cells: Record<string, Cell>;
  /** Display text for columns whose value is not in `cells`: a `redacted` column's server-rendered text, e.g. "Ending 4821". */
  display?: Record<string, string>;
  /** Per-cell language where a row differs from its column's `lang` (a mixed-language column). */
  lang?: Record<string, string>;
  /** The href of each `link` column's cell; the cell's text is in `cells`. */
  links?: Record<string, string>;
  /** The forms of each `actions` column's cell. */
  actions?: Record<string, Action[]>;
  /**
   * The row's detail (GRID-59): markup your server rendered (escape your data), shown in a disclosure row under the
   * row while its id is in `Query.details`. A row with a detail gets a toggle in its first data cell.
   */
  detail?: string;
  /** Present on a group row; its cells are the aggregates (and the group value in the grouping column). */
  group?: GroupInfo;
  /** Present on every row when the view is grouped. */
  tree?: TreeInfo;
}

export type SortDir = 'ascending' | 'descending';
export interface Sort { id: string; dir: SortDir }

/**
 * What the host asks for. `page` is 1-based; `pageSize` 0 means every row on one page. `filters` are per-column:
 * the exact value for a `values` facet, `min..max` (either side may be empty) for a `range` facet. `expanded`
 * lists group keys, or is `'all'`.
 */
export interface Query {
  sort: Sort | null;
  filter: string;
  filters: Record<string, string>;
  groupBy: string[];
  expanded: string[] | 'all';
  /** Compute the facets. A host that shows no facet controls leaves this off and saves a pass per faceted column. */
  facets: boolean;
  page: number;
  pageSize: number;
  /** Links of `link` columns without their own `newTab` open in their own tab. The URL carries it as `tabs=1` or `tabs=0` when it differs from the host's default. */
  newTabs: boolean;
  /** The rows whose detail row is shown (`d` repeated, GRID-59). */
  details: string[];
  /** The filter panel is open (GRID-27); the URL carries `panel=0` while it is collapsed. */
  panel: boolean;
}
/** The host's defaults for what the URL does not say. */
export interface QueryDefaults { newTabs?: boolean }

export type Facet = { kind: 'values'; values: Array<[value: string, count: number]> } | { kind: 'range'; min: Cell; max: Cell };

/** What an engine answers: the rows to draw and where they sit in the whole sorted, filtered (and grouped) set. */
export interface View {
  rows: Row[];
  /** Leaf rows after filtering, across every page. */
  total: number;
  /** Rows the table could show across every page: leaves, or group rows plus the leaves of expanded groups. */
  visible: number;
  pageCount: number;
  /** The page actually shown (clamped). */
  page: number;
  /** 0-based position of `rows[0]` among the visible rows. */
  start: number;
  /** Every group key in order, across pages, when grouped. */
  groupKeys?: string[];
  /** Per faceted column: the distinct values and counts, or the min and max, among rows passing every other filter. */
  facets?: Record<string, Facet>;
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
