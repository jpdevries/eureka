// One continuous scroll over a `src` dataset (spec 12 GRID-69a): the view the element draws stands for every row of
// the query's result, and the rows arrive in blocks through the same `page`/`size` protocol as the window plans them.
// The element's `RowWindow` sees `visible` rows and plans spacers over all of them; a window block whose rows have not
// arrived keeps its spacer; blocks far from the viewport are dropped again.
import { BLOCK_ROWS } from './window.js';
import type { Query, Row, View } from './types.js';

/** What the cache fetches from: the remote source, answering a view for a query. */
export interface Remote { query(q: Query): Promise<View> }
/** Rows per fetch: five window blocks, so one fetch covers a few screens and a planned block is always whole. */
export const FETCH_ROWS = BLOCK_ROWS * 5;

export class BlockSource {
  #key = '';
  #query: Query | null = null;
  #view: View | null = null;
  /** Fetch blocks whose rows are in the view. */
  #loaded = new Set<number>();
  #inflight = new Map<number, Promise<boolean>>();
  #failed = new Set<number>();
  /** The last failure, for the console. */
  #error: unknown = null;
  /** Bumped by every reset, so an answer to a query that is gone is dropped. */
  #epoch = 0;

  /** `scrub` runs over every block that arrives (the element drops redacted values there); `rows` is the fetch size, a multiple of `BLOCK_ROWS`. */
  constructor(private readonly remote: Remote, private readonly scrub: (rows: Row[]) => Row[] = (rows) => rows, readonly rows: number = FETCH_ROWS) {
    if (rows % BLOCK_ROWS !== 0 || rows <= 0) throw new Error(`a11y-table: the fetch size must be a multiple of ${BLOCK_ROWS}`);
  }

  /** The query without its page: what the cache is keyed on. A sort, a filter, a grouping or a toggle starts over; a page or size does not. */
  static keyOf(q: Query): string { return JSON.stringify([q.sort, q.filter, q.filters, q.groupBy, q.expanded]); }

  /** The sparse view: as long as the result, with rows only where a block has arrived. */
  get view(): View | null { return this.#view; }
  /** The fetch block that holds a view row. */
  blockOf(row: number): number { return Math.floor(row / this.rows); }
  /**
   * Whether window block `k` (`BLOCK_ROWS` rows) has its rows: `true` when whole (blocks arrive whole, so its first and
   * last rows say), `'part'` when a seeded page (GRID-62a) starts or ends inside it (drawn as far as it goes, still
   * fetched whole), `false` when none.
   */
  has = (k: number): boolean | 'part' => {
    const v = this.#view; if (!v) return false;
    const from = k * BLOCK_ROWS, to = Math.min(v.rows.length, from + BLOCK_ROWS);
    if (to <= from) return false;
    if (v.rows[from] !== undefined && v.rows[to - 1] !== undefined) return true;
    for (let i = from; i < to; i++) if (v.rows[i] !== undefined) return 'part';
    return false;
  };

  /**
   * The view for a query. A new key drops the cache and fetches the block holding the query's page (so the rows the
   * server drew are among them); the same key again (`refresh()`) drops the cache and fetches the block holding `near`,
   * the row in view, the element asking for the rest as it plans them. Facets travel with this fetch alone.
   */
  async query(q: Query, near = 0): Promise<View> {
    const key = BlockSource.keyOf(q);
    const row = key === this.#key && this.#view ? near : q.pageSize > 0 ? (q.page - 1) * q.pageSize : 0;
    this.#reset(key, q);
    const b = this.blockOf(Math.max(0, row));
    const v = await this.remote.query({ ...q, page: b + 1, pageSize: this.rows });
    const view = this.#sparse(v); this.#view = view;
    this.#put(v);
    return view;
  }
  /** The markup's first view seeds the cache (GRID-62a): its rows at their place in the result; the blocks around them, whole, come as the window plans them. */
  seed(q: Query, v: View): View {
    this.#reset(BlockSource.keyOf(q), q);
    const view = this.#sparse(v); this.#view = view;
    this.#put(v, false);
    return view;
  }
  /** A view as long as the result, with the counts, the group keys and the facets of a view the server answered. */
  #sparse(v: View): View { return { rows: new Array<Row>(v.visible), total: v.total, visible: v.visible, pageCount: 1, page: 1, start: 0, ...(v.groupKeys ? { groupKeys: v.groupKeys } : {}), ...(v.facets ? { facets: v.facets } : {}) }; }

  /**
   * Fetch the window blocks a plan is missing, once each however often it asks (a block in flight is not asked for
   * again, a failed one not until `retry()`). Resolves with whether any rows arrived and, when a block asked for has
   * failed (now or before), the rows it stands for, 1-based and inclusive, and the error, for the message (GRID-96).
   */
  fetch(blocks: readonly number[]): Promise<{ arrived: boolean; failed: [number, number] | null; error: unknown }> {
    const fetches = new Set<number>();
    for (const k of blocks) fetches.add(this.blockOf(k * BLOCK_ROWS));
    const epoch = this.#epoch;
    return Promise.all([...fetches].filter((b) => !this.#failed.has(b)).map((b) => this.#load(b, epoch))).then((got) => ({ arrived: got.some(Boolean), failed: epoch === this.#epoch ? this.#rows([...fetches].filter((b) => this.#failed.has(b))) : null, error: this.#error }));
  }
  #load(b: number, epoch: number): Promise<boolean> {
    if (this.#loaded.has(b) || !this.#query) return Promise.resolve(false);
    let p = this.#inflight.get(b);
    if (p) return p;
    p = this.remote.query({ ...this.#query, page: b + 1, pageSize: this.rows, facets: false }).then((v) => {
      if (epoch !== this.#epoch) return false;
      this.#inflight.delete(b); this.#put(v);
      return true;
    }, (e: unknown) => {
      if (epoch !== this.#epoch) return false;
      this.#inflight.delete(b); this.#failed.add(b); this.#error = e;
      return false;
    });
    this.#inflight.set(b, p);
    return p;
  }

  /** The rows of the failed blocks, 1-based and inclusive, for the message; null while none has failed. */
  failed(): [number, number] | null { return this.#rows([...this.#failed]); }
  /** Forget the failures: the next plan asks for those blocks again. */
  retry(): void { this.#failed.clear(); this.#error = null; }
  /** The rows of some fetch blocks, from the first's first to the last's last. */
  #rows(blocks: number[]): [number, number] | null {
    if (!blocks.length) return null;
    const bs = blocks.sort((a, b) => a - b);
    return [bs[0]! * this.rows + 1, Math.min(this.#view?.visible ?? Infinity, (bs[bs.length - 1]! + 1) * this.rows)];
  }

  /** Drop the loaded blocks farther than `margin` fetch blocks from the planned window blocks; returns the ids of the rows that left. */
  drop(planned: readonly number[], margin = 2): string[] {
    const keep = new Set<number>();
    for (const k of planned) { const b = this.blockOf(k * BLOCK_ROWS); for (let i = b - margin; i <= b + margin; i++) keep.add(i); }
    const view = this.#view, ids: string[] = [];
    if (!view) return ids;
    for (const b of [...this.#loaded]) {
      if (keep.has(b)) continue;
      const from = b * this.rows, to = Math.min(view.rows.length, from + this.rows);
      for (let i = from; i < to; i++) { const r = view.rows[i]; if (r) { ids.push(r.id); delete view.rows[i]; } }
      this.#loaded.delete(b);
    }
    return ids;
  }

  #reset(key: string, q: Query): void {
    this.#key = key; this.#query = q; this.#view = null;
    this.#loaded.clear(); this.#inflight.clear(); this.#failed.clear();
    this.#epoch++;
  }
  /** A block's rows into the view at the server's `start`; a count that moved resizes the view (the window re-plans over it). A `whole` block is marked loaded; a seeded page is not (its block is still fetched around it). */
  #put(v: View, whole = true): void {
    const view = this.#view!;
    if (v.visible !== view.visible) { view.visible = v.visible; view.total = v.total; view.rows.length = v.visible; }
    const rows = this.scrub(v.rows);
    for (let i = 0; i < rows.length; i++) if (v.start + i < view.rows.length) view.rows[v.start + i] = rows[i]!;
    if (rows.length && whole) { const b = this.blockOf(v.start); this.#loaded.add(b); this.#failed.delete(b); }
  }
}
