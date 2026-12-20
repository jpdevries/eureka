# 10. Performance

Status: draft. Captures the decisions from the v3 kickoff.

## 1. Two problems, two tools

Large folders hurt in two unrelated ways. Parsing a big listing, deriving
display strings for every item, and sorting or filtering are CPU work
that blocks the main thread in one long task. Scrolling thousands of rows
with images is layout and paint work. A worker fixes the first and cannot
touch the second; CSS containment and lazy media fix the second and do
nothing for the first. Eureka 1.x had workers; Eureka 2.0 had neither.

## 2. The worker

- **PERF-01** Implementations at Level 2 MUST run the following off the
  main thread when `Worker` is available: fetching and parsing API
  responses; normalising entries (03 §Entry) into display records
  (human readable size, the four locale date strings, dimensions text,
  icon name, search haystack); sorting; filtering.
- **PERF-02** The worker keeps the current directory's normalised records
  and answers sort and filter requests from memory, returning an ordered
  array of record ids. The main thread never iterates the full list for
  these operations.
- **PERF-03** The same module MUST run on the main thread when workers
  are unavailable or blocked (CSP, old engines), behind one interface,
  so there is exactly one implementation of the logic. Levels 0 and 1
  MUST NOT depend on the worker.
- **PERF-04** Message protocol (normative shape in
  `schema/worker-messages.json`, to be written): request
  `{id, type, ...}` where `type` is one of `listSources`, `listTree`,
  `listDirectory`, `sort`, `filter`, `upload`, `delete`, `rename`,
  `createDirectory`, `decodeThumbnail`, `crop`; response `{id, ok,
  result}` or `{id, ok: false, error}`. Every request carries the locale
  and the instance headers so the worker needs no shared state with the
  page.
- **PERF-05** Listings and the tree SHOULD be cached in IndexedDB by the
  worker, keyed by source and path, so the UI can render the last known
  state immediately on load and reconcile when the network answers.
  This replaces the v2 `localStorage` JSON blobs.
- **PERF-06** Thumbnail decoding for grid modes MAY use
  `createImageBitmap` in the worker; crop export MUST use
  `OffscreenCanvas` in the worker when available so the dialog does not
  freeze on large images.
- **PERF-07** A `SharedWorker` MAY be used so several instances on one
  page share the cache and connection; it is not required.

## 3. Rendering

- **PERF-10** Rows SHOULD use `content-visibility: auto` with an
  intrinsic size hint (04 LAY-50). Images are `loading="lazy"` and
  `decoding="async"`.
- **PERF-11** Sorting reorders existing row elements; it MUST NOT rebuild
  them. Filtering toggles `hidden` on rows (or detaches them) without
  rebuilding.
- **PERF-12** If the budgets below are not met with containment alone at
  5,000 items, the implementation MAY window the listing (render only
  rows near the viewport). Windowing MUST keep the roving tabindex and
  the "{n} items" count announced to assistive technology. Containment
  alone missed them by 7× to 50× (measured 2026-12-05), so the reference
  element windows, as PERF-12a..12e describe.
- **PERF-12a** At Level 1+, a listing with more items than `windowing`
  (01, default 300) is windowed in the table, list, thumb and grid
  modes. Level 0 is never windowed, and neither is masonry: its column
  fallback flows DOM order down each column, so a slice would reshuffle
  the columns as it moved. A masonry listing over the threshold renders
  every row as before.
- **PERF-12b** The visible items are cut into fixed blocks of B items,
  B a multiple of the items per drawn line (1 in table and list, the
  measured column count in thumb and grid), so a block always starts a
  line. The DOM holds whole blocks: those within one viewport above or
  below what is in view, plus the block of the roving item (the focused
  item, else the first; 02 HTML-63) and its neighbouring blocks, so the
  tab stop and every arrow-key neighbour are real rows. Each gap between
  rendered blocks is one spacer row, `<tr class="eureka__spacer"
  aria-hidden="true">`, whose block size is the measured height of the
  blocks it stands for, or the average measured block height until they
  have been drawn. Rendered rows drop `content-visibility: auto`
  (04 LAY-50), so what is measured is real.
- **PERF-12c** The table carries `aria-rowcount` (items plus the header
  row) and every row `aria-rowindex` (its position plus one for the
  header), so assistive technology reports the full listing. The
  caption's "{n} items" counts all items (02 HTML-60). Home and End, and
  a linked or newly focused item, render the target's block first and
  then focus it (05 KEY-B1).
- **PERF-12d** Moving the window never moves what is on screen: the
  element keeps the first visible row where it was, correcting the
  scroll position by any change in the height above it, whether the
  window moved or a drawn row changed height (a picture loading).
- **PERF-12e** Find in page only searches rendered rows; the filter
  (02 HTML-40) searches all of them. Hosts that need every row in the
  DOM set `windowing: false`.

## 4. Budgets

Measured in the conformance suite with the `large` fixture (5,000 files,
mixed types) on a throttled CPU (4× slowdown) in Chromium.

| Id | Metric | Budget |
|---|---|---|
| PERF-20 | Longest task on the main thread while loading a 5,000-item directory | ≤ 50 ms |
| PERF-21 | Interaction to next paint while typing in the filter | ≤ 200 ms |
| PERF-22 | Interaction to next paint on sort column change | ≤ 200 ms |
| PERF-23 | Time from script execution to first render from cache (warm load) | ≤ 100 ms |
| PERF-24 | Scroll frame time, grid mode, 5,000 items | no frame > 32 ms over a 5 s scroll |
| PERF-25 | Shipped size, gzip: core + element + worker | ≤ 30 kB |
| PERF-26 | Shipped size, gzip: stylesheet | ≤ 12 kB (v2: 7.8 kB). The shipped file carries no comments: they explain the source, which ships beside it (`src/`), and were a third of the bytes |
| PERF-29 | Side-loaded features: code a visitor may never use ships as its own chunk beside the element and loads on the interaction that needs it, never before. First: the filter query parser (`eureka-filter.js`, 07 STATE-10a) loads when the filter input gains focus, or at start when the filter already holds a qualifier; until then qualifiers read as plain text. Second: alt text suggestions (`eureka-alt.js`, 01 CON-12d), loaded when the browser is idle and only when `altSuggestions` is on, carrying its dialog's styles as a constructed stylesheet in the `eureka.components` layer so PERF-26 does not pay for them; the model itself is never fetched before the person asks for it (02 HTML-93). PERF-25 counts what loads before first interaction; chunks count separately | required |
| PERF-28 | Text thumbnails (02 HTML-66c): no client dependency, lazy (viewport-near only), at most 4 renders in flight, each result a few KB of SVG held as a blob, never a bitmap; the server caches by size and mtime and answers conditional requests with 304 | required |
| PERF-27 | Shipped size, gzip: icon sprite | ≤ 10 kB (v2: 7.9 kB) |

The suite's `perf` project (`conformance/tests/perf/budgets.spec.mjs`)
measures PERF-20..27 this way and records the numbers in
`results/perf.json`. INP (PERF-21, PERF-22) is the longest Event Timing
entry of one interaction. PERF-24 scrolls the listing's scroller at
2,500 px/s for 5 s and times every animation frame. Until there is a
listing cache (PERF-05), PERF-23's warm load is the server-rendered page,
whose state is embedded; the clock starts when the element bundle has
run (the element is defined at the end of its module) and stops at the
first `eureka-statechange`. The time the browser spends on the
server-rendered page before that is recorded beside it, not counted.
Timing budgets are asserted when the run asks for it (`PERF_ENFORCE=1`
at 4×, as `npm run perf:v3` does); shared CI runners are about twice as
slow as a developer machine and noisy, so the suite's default run records
the timings and asserts only the sizes.

The fixture server will grow a `?count=` option on the listing endpoint
to generate the `large` fixture on the fly.
