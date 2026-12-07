# Findings: an accessible, progressively enhanced data grid, with or without TanStack

Spike run 2026-12-06 on one machine (Apple Silicon, Chromium 156 headless through Playwright 1.64.1). Branch
`spike/data-grid`, package `packages/data-grid`. Everything below was measured here; nothing is a screen reader result
(see [MANUAL-TESTING.md](MANUAL-TESTING.md)).

## The short version

- **The HTML-first design works, and it is the same design as Eureka's.** A server-rendered `<table>` with sort links,
  a GET filter form and pagination links does everything without script; `<a11y-table>` enhances that DOM in place and
  keeps the server's `<tr>` nodes as the row nodes for the life of the page. The 36 Playwright tests, including axe
  (WCAG 2.2 AA plus best practice) in every mode and state, pass; both modes work; the key map is complete.
- **TanStack table-core gave nothing the spike needed and cost on every axis measured.** Behind one `Engine` seam,
  the vanilla engine is 78 lines, the TanStack engine 61 lines plus 14 kB gzip of library, a second store, and a
  pipeline that re-sorts on every filter keystroke. At 50,000 rows it hydrates in 53 ms against 25, holds 35 MB of
  heap against 11, and a keystroke costs 105 ms against 37. Its accessibility contribution is zero by design.
- **`content-visibility: auto` on table rows does nothing**, because table rows cannot be size-contained. On rows laid
  out as CSS grids it cuts time to ready at 50k rows from 10.1 s to 2.3 s, and a sort's frame from 4.4 s to 1.5 s, but
  Chromium's accessibility tree then exposes the cells of only about 3,500 rows: the rows stay, their cells go. That
  is a real accessibility cost, and it applies to Eureka's grid-layout rows too.
- **Recommendation: build from scratch, which is mostly done.** Keep the seam so the question can be reopened if the
  grid ever needs grouping, column resizing or cell ranges; those are where table-core's remaining 15 kB would start
  to earn its place. Neither lekoala's `data-grid-component` nor AG Grid Community fits a no-JS-first, native-table
  design.

## 1. What was built

| Piece | Lines | Notes |
|---|---|---|
| `src/render.ts` | 79 | Pure functions: table, header cells, rows, filter form, pagination. The server and the element use the same ones. |
| `src/data.ts` | 90 | The query protocol (`sort`, `dir`, `q`, `page`, `size`), cell formatting and parsing, the generated dataset. |
| `src/engine-vanilla.ts` | 78 | Collator sort with unknown values last, substring filter over a memoised haystack, page slice. |
| `src/engine-tanstack.ts` | 61 | The same seam on table-core 9: features, sort functions, a global filter, pagination. |
| `src/element.ts` | 361 | Hydration, control enhancement, the live region, rendering, grid mode (156 of those lines). |
| `demo/server.mjs` | 110 | The no-JS page, the bundle, `/rows.json` for server-side pages. No dependencies. |

Bundle (esbuild, minified, gzip): element with the vanilla engine and grid mode **5.3 kB**; the TanStack engine
chunk **13.1 kB** more, loaded only when `engine="tanstack"`. The whole of table-core 9.3.1 is 29 kB gzip; the spike's
feature set with the mandatory store binding is 14.5 kB.

Tests: 69 vitest cases (the two engines agree on every column, direction, filter, page and size, on unknown values
and after edits; the protocol round-trips; the renderer) and 36 Playwright cases (axe on the baseline and on the
table and grid pages with the bundle blocked, and on both modes after sorting, filtering, selecting and while
editing; the no-JS links and forms; the table-mode tab order; aria-sort, the live region, in-place paging with
`aria-rowcount`/`aria-rowindex`, URL state and the server-side page mode; the full grid key map, Enter on a header,
editing, selection, and the tab stop after a filter). All pass on both engines.

## 2. Where table-core helped and where it got in the way

**Helped.** The pipeline is correct and well tested: sorting, a global filter, pagination with `getPageCount`, manual
modes with `rowCount` for server-side data, and memoisation on data identity. `cellSelectionFeature`,
`columnSizingFeature`, `columnResizingFeature`, `columnOrderingFeature`, `columnPinningFeature`,
`rowGroupingFeature`, `rowAggregationFeature` and faceting exist for the features the spike ruled out. Version 9 ships
an experimental worker plugin (`@tanstack/table-core/experimental-worker-plugin`), which is interesting for Eureka's
PERF-01 model but was not tried. It also ships agent skills inside the package, which is how its v9 API was read
after the documentation site returned 404 for every page tried.

**Got in the way.**

1. *ARIA and the DOM: nothing.* Its own guidance says "the renderer owns markup, styles, semantics, and interaction
   accessibility". A grep of the dist finds no `aria-`, no key handling, no DOM. Every requirement in the brief's
   two modes (aria-sort, the live region, the roving tab stop, the key map, edit mode, selection) is in `element.ts`
   either way. The accessibility code written by hand is the same 361 lines in both configurations.
2. *DOM ownership.* table-core wants to own the data model: a stable `data` array, stable column defs, and a
   reactivity binding (`storeReactivityBindings`, which pulls in `@tanstack/store`; without it `constructTable`
   throws). The element already has a model, the DOM it hydrated from. The engine therefore keeps a shadow array and
   replaces it on every edit so the memo notices. Eureka would have two stores.
3. *Pipeline order.* Its stages run core → filter → sort → paginate, so every filter keystroke re-sorts the filtered
   set. The vanilla engine sorts once and filters the sorted array, so a keystroke that narrows a result is nearly
   free (`ad` after `a`: 9 ms against 59 ms at 50k rows).
4. *Direction by negation.* A descending sort negates the comparator, which flips "unknown values last" into "unknown
   values first". The fix is `sortUndefined: 'last'` plus an accessor that maps `null` and `''` to `undefined`. The
   parity suite found it; it also found the equivalent bug in the vanilla engine, which is the suite's real value.
5. *Typing.* The v9 generics are deep (`Row<TFeatures, TData>`, `createColumnHelper<typeof features, Data>()`), and
   the column option is `sortFn`, not v8's `sortingFn`; the wrong name typechecks as `never` only once cast. The
   engine has four `as never` casts and two `any`s to compile under `strict`.
6. *Hydration and SSR.* Nothing in table-core knows about server-rendered rows. The element reads rows from the DOM
   or from inline JSON and hands table-core an array; table-core then produces row models whose `original` is that
   array's object. The DOM is reconciled by row id from the model, exactly as with the vanilla engine. table-core
   added nothing here, and took nothing away.

## 3. Accessibility code: written vs free

Free: the native table's semantics (caption as the accessible name, `<th scope="col">` read before each cell), the
browser's form controls, and Chromium keeping `row` roles on `display: grid` table rows (measured: 10,001 rows in the
tree in that mode).

Written, and needed in both engines:

| Concern | Where | Lines |
|---|---|---|
| `aria-sort`, sort buttons replacing links, one sorted column | render.ts, element.ts | ~20 |
| `aria-rowcount` / `aria-rowindex` when a page of more is shown | render.ts, element.ts | ~10 |
| The polite live region and its sentence ("Sorted by Amount, descending. 68 of 1,000 rows match “lon”. Page 2 of 2.") | render.ts, element.ts | ~15 |
| Pagination buttons with `aria-disabled`, the page-size select | element.ts | ~20 |
| Grid mode: `role="grid"`, `aria-multiselectable`, `aria-describedby` key help, roving `tabindex`, the key map, edit mode with a labelled input, `aria-selected` | element.ts | 156 |
| The no-JS protocol: GET forms, links, hidden fields that keep the sort while filtering | render.ts, data.ts | ~40 |

table-core's share of that table is zero. lekoala's component and AG Grid both ship their own versions of the
grid-mode rows, which is the one place a library could have saved work.

## 4. Benchmarks

`BENCH=1 npx playwright test --project=bench`, results in `results/bench.json` (this run is kept as [bench-results.json](bench-results.json)). One run each; a second run of the
paged set agreed within a few milliseconds. "to frame" is the time from the action to the second animation frame
after it, so about 32 ms means "two 60 Hz frames, nothing more"; the engine column is the `a11y-table:query`
measure, the render column the DOM reconciliation.

### 4.1 Paged (50 rows in the DOM, every row in the engine)

| Rows | Engine | HTML | Ready at | Hydrate | Heap after hydrate | Sort Amount (engine / render / to frame) | Sort Name | Keystroke `a` | Keystroke `ad` |
|---|---|---|---|---|---|---|---|---|---|
| 1k | vanilla | 214 kB | 43 ms | 2.4 ms | 1.7 MB | 0.8 / 2.8 / 10 ms | 2.1 ms | 0.8 ms | 0.3 ms |
| 1k | tanstack | 214 kB | 40 ms | 7.7 ms | 2.3 MB | 2.1 / 2.6 / 11 ms | 2.1 ms | 2.4 ms | 2.1 ms |
| 10k | vanilla | 1.9 MB | 67 ms | 6.8 ms | 3.4 MB | 5.1 / 2.7 / 12 ms | 14 ms | 5.4 ms | 1.8 ms |
| 10k | tanstack | 1.9 MB | 57 ms | 16 ms | 8.2 MB | 12 / 2.7 / 25 ms | 19 ms | 21 ms | 15 ms |
| 50k | vanilla | 9.7 MB | 178 ms | 25 ms | 11.4 MB | 30 / 3.3 / 38 ms | 78 ms | 37 ms | 9.4 ms |
| 50k | tanstack | 9.7 MB | 142 ms | 53 ms | 35.2 MB | 61 / 3.0 / 74 ms | 92 ms | 105 ms | 59 ms |

Reading it: with pagination, rendering is never the cost (the DOM holds 511 nodes whatever the size); the engine is.
The vanilla engine is 2 to 3× faster on every operation and holds a third of the heap at 50k. Both are within a
frame or two up to 10k rows. At 50k the TanStack keystroke is past 100 ms, which is where a user notices typing lag.
"Ready at" is dominated by the inline JSON (9.7 MB of HTML at 50k): past about 10k rows the answer is
`source=server`, where the browser holds one page and the server answers the query, which the element supports
and the tests cover.

### 4.2 Every row in the DOM: the content-visibility experiment (vanilla engine)

| Rows | Rows are | content-visibility | Ready at | Sort: render / to frame | Scroll frame median / p95 | Rows in AX tree | Cells in AX tree |
|---|---|---|---|---|---|---|---|
| 10k | `<tr>` | off | 733 ms | 188 / 845 ms | 52 / 67 ms | 10,001 | 80,000 |
| 10k | `<tr>` | **on** | 756 ms | 179 / 870 ms | 63 / 68 ms | 10,001 | 80,000 |
| 10k | CSS grid | on | **276 ms** | 66 / **205 ms** | 38 / 44 ms | 10,001 | **28,440** |
| 50k | `<tr>` | off | 10.1 s | 1.1 s / 4.4 s | 315 / 418 ms | 50,001 | 400,000 |
| 50k | CSS grid | on | **2.3 s** | 462 ms / **1.5 s** | 278 / 344 ms | 50,001 | **28,440** |

Three findings:

1. **On real table rows the property is inert.** `content-visibility: auto` implies `contain: size layout style`, and
   size containment does not apply to internal table elements, so Chromium ignores it on `<tr>`. The brief's
   experiment as stated is a null result.
2. **On grid rows it is worth a lot of layout time**, 2.7× on ready and 4× on a sort's frame at 10k, 4.4× and 2.9× at
   50k. Scrolling is still over 32 ms a frame at 10k in both cases, because the scroll step here (2,000 px a frame)
   reveals a few hundred rows a frame; a user's scroll reveals fewer.
3. **It is not free for the accessibility tree.** Chromium keeps every `row` (so `aria-rowcount` style counts and
   row-by-row navigation hold) but exposes the cells of only about 3,555 rows (28,440 ÷ 8), the same number at 10k
   and at 50k, which looks like a fixed budget of rows near the viewport rather than a proportion. A screen reader
   reading cell by cell past that point would find empty rows until the browser decides they are relevant. This is
   the "confirm it doesn't affect the accessibility tree" check from the brief, and the answer is that it does.
   Whether VoiceOver or NVDA make the rows relevant as they move through them is for the manual checklist
   (section 6 there). It also applies to Eureka, whose rows are CSS grids with `content-visibility: auto` (04 LAY-50,
   10 PERF-10): the row's `aria-label` carries the item description, so row navigation is unaffected, but cell
   navigation inside off-screen rows would hit the same gap. Worth a conformance check there.

Pagination remains the right default, as the brief assumed: with 50 rows in the DOM every number in 4.1 is a
rounding error next to 4.2, and the accessibility tree is complete.

## 5. Compared with existing grids

| | This spike | lekoala `data-grid-component` 3.12 | AG Grid Community 36.3 |
|---|---|---|---|
| Works without script | Yes: the server page is the design | No: it renders from `src` or from a `<table>` it takes over; the README calls it "designed for server side paginated content" | No |
| Enhances an existing `<table>` | Yes, in place, keeping the nodes | Yes: "the supplied table provides the structure, the initial dataset", `colgroup` and attributes preserved | No: divs with ARIA roles, by its own accessibility page |
| Native table semantics in table mode | Yes, no `role` added | A `<table>` inside the element | `role="grid"` and `rowgroup`/`row`/`gridcell` on divs, always |
| Grid mode | APG, opt-in, 156 lines | Not documented beyond "focus, ARIA and sizing" for sort labels and `aria-disabled` on Load more; keyboard cell navigation not mentioned in the README | Full grid keyboard model, `aria-rowindex`/`aria-colindex`/`aria-sort`/`aria-selected` throughout |
| Large data | Pagination; server mode past ~10k | Pagination and a "Load more" appender; server data source | Row and column virtualisation by default, at most 500 rendered rows; its docs say screen readers "assume all elements of the grid are loaded" and advise pagination, or `suppressRowVirtualisation` at a memory cost |
| Size | 5.3 kB gzip (element), 13 kB more for TanStack | 137.6 kB minified JS, 185 kB standalone, 47 kB CSS (minified, not gzip) | Not stated on its pages; large |
| Editing, selection | Yes | Inline editing, checkbox selection, row actions | Editing in Community; range selection Enterprise |
| Licence | BSD-3 (Eureka) | MIT | MIT for Community, EULA for Enterprise |

lekoala's component is the nearest relative: a custom element that takes over an authored table, with server-side
paging and inline editing, and it has a migration guide from TanStack. It is 25× the size, has its own table, and
the README says nothing about a grid keyboard model. AG Grid is the opposite design, a div grid with excellent ARIA
that cannot be a no-JS table and whose virtualisation its own docs tell you to turn off for screen readers.

## 6. Recommendation

**Build from scratch, on the seam this spike defined, and keep the TanStack engine file as the yardstick.**

- The vanilla engine does what the brief asked in 78 lines, faster, in a third of the memory, with no second store
  and no dependency to track. It has no multi-column sort, no grouping and no column state, which the brief ruled out.
- Adopt table-core only if the grid grows into a spreadsheet editor needing three or more of: cell ranges, column
  resizing or reordering, grouping and aggregation, faceted filters. Even then its contribution stops at state; the
  accessibility layer is ours whatever the engine.
- For Eureka itself the answer was already no (the virtual-core spike) and is no again here: table-core duplicates
  `sort-filter.ts`, runs on the main thread where PERF-02 wants a worker order, and would add a store beside
  Eureka's own.
- Two things to carry into Eureka regardless: the accessibility-tree cost of `content-visibility: auto` on grid rows
  (4.2, finding 3) deserves a conformance check, and the parity-test pattern (two implementations of one seam, one
  table of queries) found a real bug in an afternoon.

## 7. Follow-ups if this becomes a package

- Server-side mode through the engine seam (a `RemoteEngine`) rather than beside it, so one code path renders.
- `aria-colindex` and column hiding; a row header column; `aria-rowcount` on the no-JS "all rows" page is correctly
  absent, but a `<tfoot>` summary would help there.
- The grid's PageUp/PageDown could move pages when at the edge of the DOM page; APG leaves the number of rows to the
  author, and the current ten rows within the page is the safe reading.
- Column widths for the grid-row layout come from a hard-coded `grid-template-columns`; Eureka measures them.
- A changeset, the Eureka demo wiring (a CSV preview pane), and the two screen reader passes.
