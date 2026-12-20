// Listing windowing (10 PERF-12a..e): only blocks of rows near the viewport are rendered, with spacer rows standing in for
// the rest at their measured height. The element asks for a plan before each render and reports the result after it; the
// windower reads layout only then (and on scroll), never while the markup is being built.
import type { ListingWindow } from '@markuptips/eureka-html';

/** Items per block before rounding up to whole lines; a block is about one screen of table rows. */
const BLOCK_ITEMS = 24;
/** A first guess at one line's height per mode, until a block has been measured. */
const LINE_GUESS: Record<string, number> = { table: 72, list: 48, thumb: 160, grid: 280 };

export interface PlanInput {
  /** What a measurement is valid for: mode, choose mode, folder. A change starts measuring again. */
  key: string;
  mode: string;
  /** The visible items, in order. */
  items: readonly unknown[];
  /** What the order depends on (the entries array, filter and sort); a change means the blocks hold other items. */
  list: readonly unknown[];
  /** Item indexes that must be rendered with their neighbouring blocks: the roving item, a row about to be focused. */
  pins: readonly number[];
}
export interface Anchor { path: string; top: number }
/** Where a drawn row sat, in the listing's content coordinates, when the view was last settled. */
interface Box { top: number; bottom: number }

export class ListingWindower {
  readonly #host: HTMLElement;
  #key = '';
  #items: readonly unknown[] | null = null;
  #list: readonly unknown[] | null = null;
  #mode = 'table';
  #cols = 1;
  #colsByMode = new Map<string, number>();
  #heights = new Map<number, number>();
  #pins: readonly number[] = [];
  #rendered: number[] = [];
  #spacers: readonly number[] = [];
  /** Drawn rows as last laid out, and the observer that notices them changing height afterwards (a picture loading). */
  #boxes = new WeakMap<Element, Box>();
  #observed = new Set<Element>();
  #resizes: ResizeObserver | null = null;
  readonly #onResize: (relaid: boolean) => void;
  active = false;

  /** `onResize` runs after drawn rows changed height, the view was held and the rows measured; true when the layout changed. */
  constructor(host: HTMLElement, onResize: (relaid: boolean) => void = () => {}) { this.#host = host; this.#onResize = onResize; }

  get #size(): number { return this.#cols * Math.ceil(BLOCK_ITEMS / this.#cols); }
  get #count(): number { return this.#items?.length ?? 0; }
  get #blocks(): number { return Math.ceil(this.#count / this.#size); }
  get #average(): number {
    if (this.#heights.size) { let sum = 0; for (const h of this.#heights.values()) sum += h; return sum / this.#heights.size; }
    return Math.ceil(this.#size / this.#cols) * (LINE_GUESS[this.#mode] ?? 72);
  }

  /** Turns windowing off (a short listing, masonry, `windowing: false`). */
  off(): void {
    this.active = false; this.#rendered = []; this.#items = null; this.#list = null; this.#key = '';
    this.#resizes?.disconnect(); this.#resizes = null; this.#observed.clear(); this.#boxes = new WeakMap();
  }

  /** Forget measured heights (the inline size changed): they are re-measured as blocks are drawn. */
  invalidate(): void { this.#heights.clear(); }

  /** True when the coming render shows the same list in the same layout, so keeping the view in place is right. */
  sameList(input: PlanInput): boolean { return this.active && input.key === this.#key && sameItems(input.list, this.#list); }

  /** The rows to render for this state and the current scroll position. */
  plan(input: PlanInput): ListingWindow {
    if (input.key !== this.#key) {
      if (this.#mode !== input.mode || !this.active) this.#cols = this.#colsByMode.get(input.mode) ?? 1;
      this.#key = input.key; this.#mode = input.mode; this.#heights.clear();
    } else if (!sameItems(input.list, this.#list)) this.#heights.clear(); // sorted, filtered or refreshed: blocks hold other items now
    this.#items = input.items;
    this.#list = input.list;
    this.#pins = input.pins;
    this.active = true;
    this.#rendered = this.#want();
    this.#spacers = this.#layout(this.#rendered).spacers;
    return { ranges: this.#layout(this.#rendered).ranges, spacers: this.#spacers };
  }

  /** After a render: would the current scroll position want other blocks than those just rendered? */
  stale(): boolean {
    if (!this.active) return false;
    const want = this.#want();
    if (want.length !== this.#rendered.length || want.some((b, i) => b !== this.#rendered[i])) return true;
    // the same blocks, but measuring changed what the spacers stand for
    const spacers = this.#layout(this.#rendered).spacers;
    return spacers.some((h, i) => Math.abs(h - (this.#spacers[i] ?? 0)) > 1);
  }

  /**
   * Before a render: a row in view and where it is, to put it back after (PERF-12d). The focused row when it can be seen,
   * so a row just revealed (End, a link) stays put while the blocks around it are measured; else the first row in view.
   */
  capture(): Anchor | null {
    const body = this.#body();
    if (!body) return null;
    this.#hold(body); // a row that changed height since the last frame and has not been answered yet
    const { top, bottom } = clientView(body);
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.parentElement === body && active.dataset.path) {
      const r = active.getBoundingClientRect();
      if (r.bottom > top && r.top < bottom) return { path: active.dataset.path, top: r.top };
    }
    for (const row of body.children) {
      if (!(row instanceof HTMLElement) || !row.dataset.path) continue;
      const r = row.getBoundingClientRect();
      if (r.bottom > top) return { path: row.dataset.path, top: r.top };
    }
    return null;
  }

  /** After a render: scroll by however far the anchor row moved, so the window moving never moves what is on screen. */
  restore(anchor: Anchor | null): void {
    const body = this.#body();
    if (!anchor || !body) return;
    const row = Array.from(body.children).find((r) => (r as HTMLElement).dataset?.path === anchor.path);
    if (!row) return;
    const delta = row.getBoundingClientRect().top - anchor.top;
    if (Math.abs(delta) < 0.5) return;
    const scroller = scrollerOf(body);
    if (scroller) scroller.scrollTop += delta; else window.scrollBy(0, delta);
  }

  /**
   * After a render: measure the drawn blocks (and in the tile modes the items per line). Returns true when the layout
   * changed under the plan, so the window should be planned again.
   */
  measure(): boolean {
    const body = this.#body();
    if (!this.active || !body) return false;
    const rows = new Map<number, HTMLElement>();
    const ordered: HTMLElement[] = [];
    for (const el of body.children) {
      const i = Number((el as HTMLElement).getAttribute('aria-rowindex')) - 2;
      if (i >= 0) { rows.set(i, el as HTMLElement); ordered.push(el as HTMLElement); }
    }
    if (!ordered.length) return false;
    this.#record(body, ordered);
    if (this.#mode === 'thumb' || this.#mode === 'grid') {
      const top = ordered[0]!.getBoundingClientRect().top;
      let cols = 0;
      for (const el of ordered) { if (Math.abs(el.getBoundingClientRect().top - top) > 2) break; cols++; }
      if (cols > 0 && cols !== this.#cols) { this.#cols = cols; this.#colsByMode.set(this.#mode, cols); this.#heights.clear(); return true; }
    }
    const gap = rowGap(body);
    const size = this.#size;
    for (const k of this.#rendered) {
      const first = rows.get(k * size);
      if (!first) continue;
      const top = first.getBoundingClientRect().top;
      const next = rows.get((k + 1) * size);
      let end: number;
      if (next) end = next.getBoundingClientRect().top;
      else {
        const lastIndex = Math.min((k + 1) * size, this.#count) - 1;
        const last = rows.get(lastIndex);
        const after = last?.nextElementSibling;
        if (after instanceof HTMLElement && after.classList.contains('eureka__spacer')) end = after.getBoundingClientRect().top;
        else { let bottom = top; for (let i = k * size; i <= lastIndex; i++) bottom = Math.max(bottom, rows.get(i)?.getBoundingClientRect().bottom ?? bottom); end = bottom + gap; }
      }
      if (end > top) this.#heights.set(k, end - top);
    }
    return false;
  }

  /**
   * Remember where each drawn row is, and watch it: a row that changes height later (a picture loading, a font) moves the
   * rows after it without a render, which the render-time anchor cannot see.
   */
  #record(body: HTMLElement, rows: readonly HTMLElement[]): void {
    const origin = (body.firstElementChild ?? body).getBoundingClientRect().top;
    this.#resizes ??= new ResizeObserver((entries) => this.#resized(entries));
    for (const el of this.#observed) if (!el.isConnected) { this.#resizes.unobserve(el); this.#observed.delete(el); }
    for (const el of rows) {
      const r = el.getBoundingClientRect();
      this.#boxes.set(el, { top: r.top - origin, bottom: r.bottom - origin });
      if (!this.#observed.has(el)) { this.#observed.add(el); this.#resizes.observe(el); }
    }
  }

  /** Drawn rows changed size: when one of them is a real change since the last layout, hold the view and let the host measure. */
  #resized(entries: ResizeObserverEntry[]): void {
    const body = this.#body();
    if (!this.active || !body) return;
    const changed = entries.some((e) => {
      const was = this.#boxes.get(e.target);
      const height = e.borderBoxSize?.[0]?.blockSize ?? e.target.getBoundingClientRect().height;
      return was !== undefined && Math.abs(height - (was.bottom - was.top)) > 0.5;
    });
    if (!changed) return;
    this.#hold(body);
    this.#onResize(this.measure()); // measuring records the new layout as the one on screen
  }

  /**
   * PERF-12d between renders: the first row that was in view keeps its place when rows above it changed height since they
   * were last laid out. Content coordinates do not change with scrolling, so how far that row moved in them is the change.
   */
  #hold(body: HTMLElement): void {
    const origin = (body.firstElementChild ?? body).getBoundingClientRect().top;
    const view = clientView(body).top - origin;
    for (const el of body.children) {
      const was = this.#boxes.get(el);
      if (!was || was.bottom <= view) continue;
      const delta = el.getBoundingClientRect().top - origin - was.top;
      if (Math.abs(delta) >= 0.5) {
        const scroller = scrollerOf(body);
        if (scroller) scroller.scrollTop += delta; else window.scrollBy(0, delta);
      }
      break;
    }
  }

  /** The blocks the window wants: those within a viewport of what is in view, and each pin's block and its neighbours. */
  #want(): number[] {
    const n = this.#blocks;
    if (!n) return [];
    const tops = this.#tops();
    const body = this.#body();
    const view = body ? this.#viewport(body) : { top: 0, bottom: window.innerHeight };
    // The DOM is laid out with the spacer sizes of the last render, and the heights may have been measured since: map the
    // view onto blocks through the rendered block start nearest it, so the estimate's drift elsewhere does not matter.
    const shift = body ? this.#calibrate(body, tops, view.top) : 0;
    const height = Math.max(view.bottom - view.top, 200);
    const from = view.top - height - shift, to = view.bottom + height - shift;
    const want = new Set<number>();
    for (let k = 0; k < n; k++) if (tops[k + 1]! > from && tops[k]! < to) want.add(k);
    const size = this.#size;
    for (const p of this.#pins) { const k = Math.floor(p / size); for (const b of [k - 1, k, k + 1]) if (b >= 0 && b < n) want.add(b); }
    if (!want.size) want.add(0);
    return [...want].sort((a, b) => a - b);
  }

  /** How far the drawn listing sits from `tops` near the view: a rendered block start's offset minus where `tops` puts it. */
  #calibrate(body: HTMLElement, tops: number[], viewTop: number): number {
    const size = this.#size;
    const origin = (body.firstElementChild ?? body).getBoundingClientRect().top;
    let best = 0, bestDistance = Infinity;
    for (const el of body.children) {
      const i = Number((el as HTMLElement).getAttribute('aria-rowindex')) - 2;
      if (i < 0 || i % size !== 0) continue;
      const k = i / size;
      if (tops[k] === undefined) continue;
      const at = el.getBoundingClientRect().top - origin;
      const distance = Math.abs(at - viewTop);
      if (distance < bestDistance) { bestDistance = distance; best = at - tops[k]!; }
    }
    return best;
  }

  /** Ranges and spacer sizes for a sorted list of blocks (02 HTML-60b). */
  #layout(blocks: number[]): ListingWindow {
    const size = this.#size;
    const tops = this.#tops();
    const n = this.#blocks;
    const gap = this.#gap();
    const ranges: Array<[number, number]> = [];
    const spacers: number[] = [];
    let previousEnd = 0; // block index after the last rendered group
    for (let i = 0; i < blocks.length;) {
      let j = i;
      while (j + 1 < blocks.length && blocks[j + 1] === blocks[j]! + 1) j++;
      const first = blocks[i]!, last = blocks[j]!;
      spacers.push(first > previousEnd ? Math.max(0, tops[first]! - tops[previousEnd]! - gap) : 0);
      ranges.push([first * size, Math.min((last + 1) * size, this.#count)]);
      previousEnd = last + 1;
      i = j + 1;
    }
    spacers.push(previousEnd < n ? tops[n]! - tops[previousEnd]! : 0);
    return { ranges, spacers };
  }

  /** Content offset of each block's top, from measured heights or the average; one more entry than blocks. */
  #tops(): number[] {
    const n = this.#blocks;
    const avg = this.#average;
    const tops = new Array<number>(n + 1);
    tops[0] = 0;
    for (let k = 0; k < n; k++) tops[k + 1] = tops[k]! + (this.#heights.get(k) ?? avg);
    return tops;
  }

  #gap(): number { const body = this.#body(); return body ? rowGap(body) : 0; }
  #body(): HTMLElement | null { return this.#host.querySelector<HTMLElement>('.eureka__table > tbody'); }

  /** What is in view, in the listing's content coordinates (0 is the top of its first row or spacer). */
  #viewport(body: HTMLElement): { top: number; bottom: number } {
    const { top, bottom } = clientView(body);
    const origin = (body.firstElementChild ?? body).getBoundingClientRect().top;
    return { top: top - origin, bottom: bottom - origin };
  }
}

/** What of the listing can be seen, in viewport coordinates: the window, cut by every clipping ancestor. */
function clientView(body: HTMLElement): { top: number; bottom: number } {
  let top = 0, bottom = window.innerHeight;
  for (let el: HTMLElement | null = body; el; el = el.parentElement) {
    if (el === document.body || el === document.documentElement) break;
    if (!/(auto|scroll|hidden|clip)/.test(getComputedStyle(el).overflowY)) continue;
    const r = el.getBoundingClientRect();
    top = Math.max(top, r.top); bottom = Math.min(bottom, r.top + el.clientHeight);
  }
  return { top, bottom: Math.max(top, bottom) };
}

/** The nearest ancestor that scrolls the listing, or null for the page. */
export function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let e: HTMLElement | null = el; e; e = e.parentElement) {
    if (e === document.body || e === document.documentElement) return null;
    if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) return e;
  }
  return null;
}

function sameItems(a: readonly unknown[] | null, b: readonly unknown[] | null): boolean {
  return !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
}

function rowGap(el: HTMLElement): number { const g = parseFloat(getComputedStyle(el).rowGap); return Number.isFinite(g) ? g : 0; }
