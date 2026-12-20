// Row windowing (spec 12 GRID-69, after the media browser's 10 PERF-12): when a view has more rows than the threshold,
// only blocks of rows near the viewport are in the DOM, and one spacer row stands in for each gap at the measured
// height of the blocks it replaces. The element asks for a plan before it draws and measures after; the windower reads
// layout only then and on scroll, never while rows are being built.

/** Rows per block: about one screen of table rows. */
export const BLOCK_ROWS = 40;
/** A first guess at one row's height until a block has been measured. */
const ROW_GUESS = 34;
/**
 * The most the rows' scroll height may come to, in CSS pixels. A browser lays out only so much (Chromium about 16.7
 * million pixels, and what the scroll can reach is less again on a 2× or 3× display); past this the spacers are scaled
 * down together so the scroll still stands for every row, a pixel of spacer standing for more than a pixel of rows.
 */
const MAX_HEIGHT = 4_000_000;

export interface WindowPlan {
  /** Row index ranges [from, to) to draw, in order. */
  ranges: Array<[number, number]>;
  /** The spacer before each range, and one after the last; 0 means none. */
  spacers: number[];
  /** Blocks the window wants that have no rows yet (a `src` dataset's blocks still to fetch, GRID-69a): their spacers stand until they arrive. */
  missing: number[];
}
/** A row in view and where it is on screen, or, while a spacer fills the view, the (fractional) row the scroll position names. */
export type Anchor = { id: string; top: number } | { row: number } | { end: true };

export class RowWindow {
  readonly #tbody: HTMLTableSectionElement;
  #count = 0;
  #heights = new Map<number, number>();
  #rendered: number[] = [];
  /** What the last plan wanted: the rendered blocks and the missing ones. */
  #planned: number[] = [];
  #spacers: number[] = [];
  #pins: number[] = [];
  active = false;

  constructor(tbody: HTMLTableSectionElement) { this.#tbody = tbody; }

  get #blocks(): number { return Math.ceil(this.#count / BLOCK_ROWS); }
  get #average(): number {
    if (this.#heights.size) { let sum = 0; for (const h of this.#heights.values()) sum += h; return sum / this.#heights.size; }
    return BLOCK_ROWS * ROW_GUESS;
  }

  off(): void { this.active = false; this.#count = 0; this.#rendered = []; this.#planned = []; this.#spacers = []; this.#heights.clear(); }
  /** The inline size changed, or the rows are other rows: measured heights no longer hold. */
  invalidate(): void { this.#heights.clear(); }
  /** The current cell moved: the blocks `stale()` holds pinned are these now, not the last plan's. */
  repin(pins: readonly number[]): void { this.#pins = [...pins]; }

  /**
   * The blocks to draw for `count` rows: those within a viewport of what is in view, plus each pin's block and its
   * neighbours, so the current cell and its arrow-key neighbours are real rows. A block `loaded` says has no rows yet
   * is planned but not drawn: it is listed as missing and its spacer stands at the estimated height until it arrives;
   * one it says has rows in part is drawn as far as they go and listed as missing too.
   */
  plan(count: number, pins: readonly number[], loaded: (block: number) => boolean | 'part' = () => true): WindowPlan {
    if (count !== this.#count) this.#heights.clear();
    this.#count = count; this.#pins = [...pins]; this.active = true;
    this.#planned = this.#want();
    this.#rendered = this.#planned.filter((b) => loaded(b));
    const out = this.#layout(this.#rendered);
    this.#spacers = out.spacers;
    return { ...out, missing: this.#planned.filter((b) => loaded(b) !== true) };
  }

  /** After a draw: would the scroll position now want other blocks, or have measurements moved the spacers? */
  stale(): boolean {
    if (!this.active) return false;
    const want = this.#want();
    if (want.length !== this.#planned.length || want.some((b, i) => b !== this.#planned[i])) return true;
    return this.#layout(this.#rendered).spacers.some((h, i) => Math.abs(h - (this.#spacers[i] ?? 0)) > 1);
  }

  /** The drawn rows that can be seen right now, as 0-based view indices [first, last]; null while none is on screen (a gap's spacer fills the view). */
  visible(): [number, number] | null {
    let { top, bottom } = this.#clientView();
    const head = this.#tbody.parentElement instanceof HTMLTableElement ? this.#tbody.parentElement.tHead : null;
    const stuck = head && [head, head.rows[0]?.cells[0]].find((el) => el && getComputedStyle(el).position === 'sticky'); // the row group or its cells stick (GRID-94)
    if (stuck) top = Math.max(top, stuck.getBoundingClientRect().bottom); // rows under the stuck header row are not on screen
    let first = -1, last = -1;
    for (const tr of this.#tbody.rows) {
      if (!tr.dataset.id) continue;
      const r = tr.getBoundingClientRect();
      if (r.bottom <= top + 1 || r.top >= bottom - 1) { if (first >= 0) break; continue; } // a sliver at an edge does not count
      const i = Number(tr.dataset.index);
      if (first < 0) first = i;
      last = i;
    }
    return first < 0 ? null : [first, last];
  }

  /**
   * Before a draw of the same rows: the first row in view and where it is, so the draw can put it back (nothing on
   * screen moves); while a spacer fills the view, the row the scroll position names, so the draw (which may let drawn
   * blocks go, or scale the spacers again) keeps the scroll at that row.
   */
  capture(): Anchor | null {
    const { top, bottom } = this.#clientView();
    const active = document.activeElement;
    if (active instanceof Element) { const tr = active.closest('tr'); if (tr?.parentElement === this.#tbody && tr.dataset.id) { const r = tr.getBoundingClientRect(); if (r.bottom > top && r.top < bottom) return { id: tr.dataset.id, top: r.top }; } }
    for (const tr of this.#tbody.rows) { if (!tr.dataset.id) continue; const r = tr.getBoundingClientRect(); if (r.bottom > top && r.top < bottom) return { id: tr.dataset.id, top: r.top }; }
    if (!this.#blocks) return null;
    const s = this.scroller();
    const [at, size, total] = s ? [s.scrollTop, s.clientHeight, s.scrollHeight] : [window.scrollY, window.innerHeight, document.documentElement.scrollHeight];
    if (at + size >= total - 1) return { end: true }; // scrolled to the end (End, the thumb at the bottom): the end it stays, the last rows on screen
    const tops = this.#tops();
    return { row: this.#rowAt(this.#rowSpace(this.#viewport().top, tops), tops) };
  }
  restore(anchor: Anchor | null): void {
    if (!anchor) return;
    let delta: number;
    if ('end' in anchor) {
      const s = this.scroller();
      if (s) s.scrollTop = s.scrollHeight; else window.scrollTo(0, document.documentElement.scrollHeight);
      return;
    } else if ('row' in anchor) {
      const tops = this.#tops();
      delta = this.#domY(this.#rowY(anchor.row, tops), tops) - Math.max(0, this.#viewport().top); // above the rows' origin (the header on screen) the first row stays where it is
    } else {
      const tr = [...this.#tbody.rows].find((r) => r.dataset.id === anchor.id);
      if (!tr) return;
      delta = tr.getBoundingClientRect().top - anchor.top;
    }
    if (!(Math.abs(delta) >= 0.5)) return;
    const s = this.scroller();
    if (s) s.scrollTop += delta; else window.scrollBy(0, delta);
  }

  /** After a draw: the height of each drawn block, from its first row to the next block's first row or the spacer after it. */
  measure(): void {
    if (!this.active) return;
    const first = new Map<number, HTMLTableRowElement>();
    for (const tr of this.#tbody.rows) { const i = Number(tr.dataset.index); if (tr.dataset.id && i % BLOCK_ROWS === 0) first.set(i / BLOCK_ROWS, tr); }
    for (const k of this.#rendered) {
      const tr = first.get(k); if (!tr) continue;
      const top = tr.getBoundingClientRect().top;
      const next = first.get(k + 1);
      // the block's last node and its row count: its rows, and any detail row under one of them (GRID-59), which has no data-id but belongs to the block
      let last: Element = tr, n = 1;
      for (let ns = last.nextElementSibling as HTMLElement | null; ns; ns = last.nextElementSibling as HTMLElement | null) {
        if (ns.dataset.detailOf) { last = ns; continue; }
        if (!ns.dataset.id || n >= BLOCK_ROWS || ns === next) break;
        last = ns; n++;
      }
      if (n < Math.min(BLOCK_ROWS, this.#count - k * BLOCK_ROWS)) continue; // drawn in part (a seeded page, GRID-69a): its height says nothing about a block
      let end: number;
      if (next) end = next.getBoundingClientRect().top;
      else { const after = last.nextElementSibling; end = after instanceof HTMLElement && after.classList.contains('a11y-table__spacer') ? after.getBoundingClientRect().top : last.getBoundingClientRect().bottom; }
      if (end > top) this.#heights.set(k, end - top);
    }
  }

  /** The nearest ancestor that scrolls the rows (the frame's scroller), or null for the page. */
  scroller(): HTMLElement | null {
    for (let e: HTMLElement | null = this.#tbody; e; e = e.parentElement) {
      if (e === document.body || e === document.documentElement) return null;
      if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) return e;
    }
    return null;
  }

  #want(): number[] {
    const n = this.#blocks;
    if (!n) return [];
    const tops = this.#tops();
    const { top, bottom } = this.#viewport();
    const height = Math.max(bottom - top, 200);
    const from = this.#rowSpace(top, tops) - height, to = this.#rowSpace(bottom, tops) + height;
    const want = new Set<number>();
    for (let k = 0; k < n; k++) if (tops[k + 1]! > from && tops[k]! < to) want.add(k);
    for (const p of this.#pins) { const k = Math.floor(p / BLOCK_ROWS); for (const b of [k - 1, k, k + 1]) if (b >= 0 && b < n) want.add(b); }
    if (!want.size) want.add(0);
    return [...want].sort((a, b) => a - b);
  }

  /** The row-space top of row `i` (a fraction of a row between two), `tops` laying the blocks out: its block's top plus its share of the block. */
  #rowY(i: number, tops: number[]): number {
    const n = this.#blocks, count = this.#count;
    if (i >= count) return tops[n]!;
    const k = Math.max(0, Math.min(n - 1, Math.floor(i / BLOCK_ROWS))), rows = Math.min(BLOCK_ROWS, count - k * BLOCK_ROWS);
    return tops[k]! + ((i - k * BLOCK_ROWS) / rows) * (tops[k + 1]! - tops[k]!);
  }
  /** The (fractional) row at row-space `p`: the inverse of `#rowY`. */
  #rowAt(p: number, tops: number[]): number {
    const n = this.#blocks, count = this.#count;
    if (!(p > 0)) return 0;
    if (p >= tops[n]!) return count;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tops[mid]! <= p) lo = mid; else hi = mid - 1; }
    const rows = Math.min(BLOCK_ROWS, count - lo * BLOCK_ROWS), h = tops[lo + 1]! - tops[lo]!;
    return lo * BLOCK_ROWS + (h > 0 ? ((p - tops[lo]!) / h) * rows : 0);
  }
  /**
   * The drawn rows and the spacers between them, in DOM order, each as where it is on the scroll (from the rows'
   * origin) and in row space (the space `tops` lays the blocks out in, every row at its measured or average height):
   * a drawn row's pixels are row space; the pixels between two drawn rows (a spacer, at the scale of the moment) stand
   * for the rows between them. `#rowSpace` and `#domY` map a point between the two spaces through these, in
   * proportion within each piece; nothing drawn, the whole scroll stands for all the rows.
   */
  #pieces(tops: number[]): { dom: [number, number]; row: [number, number] }[] | null {
    const origin = this.#origin(), n = this.#blocks;
    const pieces: { dom: [number, number]; row: [number, number] }[] = [];
    let domEnd = 0, rowEnd = 0, placed = false, unplaced = false; // where the last drawn row ended, in both spaces
    for (const tr of this.#tbody.rows) {
      if (!tr.dataset.id) continue;
      const i = Number(tr.dataset.index); if (!Number.isFinite(i)) { unplaced = true; continue; } // the markup's rows before the first windowed draw
      placed = true;
      const r = tr.getBoundingClientRect(); const t = r.top - origin, b = r.bottom - origin, y0 = this.#rowY(i, tops), y1 = this.#rowY(i + 1, tops);
      if (t > domEnd) pieces.push({ dom: [domEnd, t], row: [rowEnd, y0] }); // the gap before this row
      pieces.push({ dom: [t, b], row: [y0, y1] });
      domEnd = b; rowEnd = y1;
    }
    if (unplaced && !placed) return null; // the markup's rows alone: they are where they are drawn
    const end = this.#tbody.getBoundingClientRect().bottom - origin;
    pieces.push({ dom: [domEnd, Math.max(end, domEnd)], row: [rowEnd, tops[n]!] }); // the spacer after the last drawn row, or nothing
    return pieces;
  }
  /** Where a point of the scroll sits among the rows: `y`, from the rows' origin, as a position in row space. */
  #rowSpace(y: number, tops: number[]): number {
    const pieces = this.#pieces(tops);
    if (!pieces) return y;
    for (const { dom: [d0, d1], row: [r0, r1] } of pieces) if (y < d1 || d1 === pieces[pieces.length - 1]!.dom[1]) return d1 > d0 ? r0 + ((y - d0) / (d1 - d0)) * (r1 - r0) : r0;
    return tops[this.#blocks]!;
  }
  /** Where row-space `p` is on the scroll, from the rows' origin: the inverse of `#rowSpace`. */
  #domY(p: number, tops: number[]): number {
    const pieces = this.#pieces(tops);
    if (!pieces) return p;
    for (const { dom: [d0, d1], row: [r0, r1] } of pieces) if (p < r1 || d1 === pieces[pieces.length - 1]!.dom[1]) return r1 > r0 ? d0 + ((p - r0) / (r1 - r0)) * (d1 - d0) : d0;
    return pieces[pieces.length - 1]!.dom[1];
  }

  /** The scale of the spacers: 1 while the rows fit the scroll a browser lays out, less when they would not. */
  #scale(tops: number[]): number { const total = tops[tops.length - 1] ?? 0; return total > MAX_HEIGHT ? MAX_HEIGHT / total : 1; }

  #layout(blocks: number[]): Omit<WindowPlan, 'missing'> {
    const tops = this.#tops(), n = this.#blocks, scale = this.#scale(tops);
    const ranges: Array<[number, number]> = [], spacers: number[] = [];
    let previousEnd = 0;
    for (let i = 0; i < blocks.length;) {
      let j = i;
      while (j + 1 < blocks.length && blocks[j + 1] === blocks[j]! + 1) j++;
      const first = blocks[i]!, last = blocks[j]!;
      spacers.push(first > previousEnd ? Math.max(0, tops[first]! - tops[previousEnd]!) * scale : 0);
      ranges.push([first * BLOCK_ROWS, Math.min((last + 1) * BLOCK_ROWS, this.#count)]);
      previousEnd = last + 1;
      i = j + 1;
    }
    spacers.push(previousEnd < n ? (tops[n]! - tops[previousEnd]!) * scale : 0);
    return { ranges, spacers };
  }

  #tops(): number[] {
    const n = this.#blocks, avg = this.#average;
    const tops = new Array<number>(n + 1); tops[0] = 0;
    for (let k = 0; k < n; k++) tops[k + 1] = tops[k]! + (this.#heights.get(k) ?? avg);
    return tops;
  }

  #origin(): number { return (this.#tbody.firstElementChild ?? this.#tbody).getBoundingClientRect().top; }
  #viewport(): { top: number; bottom: number } { const { top, bottom } = this.#clientView(); const o = this.#origin(); return { top: top - o, bottom: bottom - o }; }
  /** What of the rows can be seen, in viewport coordinates: the window, cut by every clipping ancestor. */
  #clientView(): { top: number; bottom: number } {
    let top = 0, bottom = window.innerHeight;
    for (let el: HTMLElement | null = this.#tbody; el; el = el.parentElement) {
      if (el === document.body || el === document.documentElement) break;
      if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(el).overflowY)) continue;
      const r = el.getBoundingClientRect();
      top = Math.max(top, r.top); bottom = Math.min(bottom, r.top + el.clientHeight);
    }
    return { top, bottom: Math.max(top, bottom) };
  }
}
