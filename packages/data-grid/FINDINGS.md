# Findings: an accessible, progressively enhanced data grid, with or without TanStack

Spike run 2026-12-06 on one machine (Apple Silicon, Chromium 156 headless through Playwright 1.64.1), round two
(grouping, aggregates, facets) on 2026-12-07. Branch `spike/data-grid`, package `packages/data-grid`, since
2026-12-13 published as `@markuptips/eureka-data-grid` (the user documentation is the [README](README.md)). Everything
below was measured here; nothing is a screen reader result (see [MANUAL-TESTING.md](MANUAL-TESTING.md)).
Sections 1 to 7 are round one as written; section 8 is the second round and revisits the verdict; section 9 adds
redacted columns (2026-12-12).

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
- **Round two reopened the question with grouping and facets, the features with real logic in them, and the
  verdict held** (section 8). Grouping with aggregates, nested levels, expansion, per-column filters and facets
  cost the vanilla engine 171 lines; the TanStack engine needed 100 lines of its own around four more features and
  5 kB more of library, and still had to bring its own min/max for dates. Both agree on 419 parity queries.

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
feature set with the mandatory store binding is 14.5 kB. (Round two sizes are in section 8.1.)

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
- A changeset, the Eureka demo wiring (a CSV preview pane; the shape is drafted in
  [PROPOSAL-csvw-sheets.md](PROPOSAL-csvw-sheets.md)), and the two screen reader passes.
- Group keys are `column:value>column:value` with the values URI-encoded; a row id could in principle collide with one.
  A prefix on group ids would close that.

## 8. Round two: grouping, aggregates, facets and field filters (2026-12-07)

Round one measured table-core on three features it barely took part in. The follow-up question was whether the
verdict survives the features with real logic in them: grouping with aggregates and nested levels, expansion,
per-column filters, and facets (distinct values with counts, or min and max, computed against the rows passing every
*other* filter). Both engines got them behind the same seam, the parity matrix grew from 69 to 419 queries, and the
benchmark gained a grouped block. Everything else in sections 1 to 7 is unchanged.

### 8.1 What was added

| Piece | Round one | Now | Added for |
|---|---|---|---|
| `src/types.ts` | 42 | 84 | `groupBy`, `expanded`, `filters` on the query; `visible`, `groupKeys`, `facets` on the view; `group` and `tree` on a row |
| `src/data.ts` | 90 | 147 | the `g`, `x` and `f.<column>` params, group keys, `toggleExpanded`, column metadata (`groupable`, `aggregate`, `facet`) |
| `src/engine-vanilla.ts` | 78 | 249 | field filters, facets (one pass per distinct exclusion), the group tree, aggregates, per-level sort, flattening, memos for each stage |
| `src/engine-tanstack.ts` | 61 | 161 | four more features, two custom aggregates (min/max over ISO dates), a custom column filter, translation of group ids and tree positions, date facets from unique values |
| `src/render.ts` | 79 | 209 | group rows, the tree attributes, the group-by and facet controls, status text |
| `src/element.ts` | 361 | 539 | group row nodes with a redraw signature, the treegrid role and keys, toggles that keep focus, controls redrawn around the focus |
| Bundle, element with vanilla engine | 5.3 kB | 7.5 kB gzip | |
| Bundle, TanStack chunk | 13.1 kB | 18.3 kB gzip | `columnGroupingFeature`, `rowAggregationFeature`, `rowExpandingFeature`, `columnFacetingFeature` and their row models |

So the feature set cost the vanilla engine 171 lines and the TanStack engine 100 lines plus 5.2 kB of library. The
difference between them, 71 lines, is the group tree, the aggregates and the flattening; that is what table-core
contributed in logic.

### 8.2 Where table-core helped and where it got in the way, again

**Helped.** The row-model chain (filter, group, sort, expand, paginate) is the right order and came for free, as did
the rule that a group row's `getValue` is its aggregate so the sort comparator needs no special case, the
"facets exclude their own column's filter" rule, and `expanded: true` for expand-all. Reading its grouped row model
settled two design points the vanilla engine then copied: group from the filtered rows in data order so ties fall
back to data order, and merge a nested sum from its children's sums.

**Got in the way.**

1. *Its aggregates and facets are typed for numbers and `Date` instances.* `aggregationFn_min`, `_max`, `_extent` and
   `getFacetedMinMaxValues` ignore ISO date strings, which is how dates travel through HTML and JSON. The engine
   registers its own `min` and `max` and reduces date facets from the unique-values map instead.
2. *`groupingValue` is the map key, not the value.* It is always a string, and `"undefined"` for a blank, so the
   group's value has to be read back through `getValue`. A blank group is therefore the id `country:undefined` on
   table-core's side and `country:` on ours; the engine translates expansion state both ways.
3. *Sorting clones group rows and recomputes merged sums in sorted order*, so a nested sum differs in its last digit
   between the comparison and the display (`2046.55` against `2046.5499999999997`). Harmless, but the parity suite
   has to round. The vanilla engine sums children once.
4. *Tree positions are not in the model.* `aria-setsize` and `aria-posinset` need a walk over the expanded rows
   with a parent lookup; table-core gives `depth` and `parentId` and nothing else. The vanilla engine has them from
   its own flattening.
5. *Four more features, four more state atoms, 5 kB more*, and the autoreset of expansion on a grouping change had
   to be turned off (`autoResetExpanded: false`) because the engine sets every state slice on every query.

The accessibility side, as in round one, was entirely ours: the treegrid role and its key map, the conditional ARIA
on rows (allowed only in a treegrid, which axe enforces), the toggle as a link without script and a button with
it, the live region sentences, keeping focus across a redraw of a group row or a control.

### 8.3 Benchmarks

Same method as section 4, same machine, `bench-results.json` replaced by this run. The paged set was rerun because
every query now computes facets (six columns over every row) whether or not the host shows them.

**Paged, round one against round two** (engine time; "to frame" where it moved):

| Rows | Engine | Hydrate | Keystroke `a` | Heap after hydrate |
|---|---|---|---|---|
| 10k | vanilla | 6.8 → 17 ms | 5.4 → 12 ms | 3.4 → 3.4 MB |
| 10k | tanstack | 16 → 33 ms | 21 → 29 ms | 8.2 → 12.3 MB |
| 50k | vanilla | 25 → 58 ms | 37 → 54 ms (to frame 39 → 56) | 11.4 → 11.1 MB |
| 50k | tanstack | 53 → 127 ms | 105 → 159 ms (to frame 106 → 161) | 35.2 → 54.3 MB |

Facets cost both engines about the same absolute time per query (a pass over the rows per facet column) and
table-core's faceting state another 19 MB at 50k. The sorts did not move. Facets are therefore opt-in on the
`Query` (`facets: true`): the page and the element ask for them only when facet controls are rendered, and the
demo's `facets=0` knob leaves them off. Measured that way at 50k rows the round-one shape comes back: vanilla
hydrates in 27 ms and a keystroke is 29 ms; TanStack hydrates in 57 ms, a keystroke is 111 ms, and its heap after
hydrate is 40 MB rather than 54.

**Grouped** (engine / to frame, ms; the default page of 50 rows, so the DOM never holds more than 50 group or
leaf rows):

| Rows | Engine | Group by Country | Expand all | Add Status level | Sort Amount, grouped | Pick a status facet | Keystroke, grouped | Range filter | Heap, grouped |
|---|---|---|---|---|---|---|---|---|---|
| 1k | vanilla | 1.0 / 19 | 0.1 / 31 | 1.7 / 34 | 2.2 / 33 | 1.3 / 32 | 2.0 / 33 | 2.2 / 33 | 2.2 MB |
| 1k | tanstack | 2.5 / 14 | 1.3 / 33 | 2.2 / 33 | 2.4 / 33 | 2.1 / 32 | 2.0 / 33 | 2.1 / 32 | 3.5 MB |
| 10k | vanilla | 4.6 / 33 | 0.5 / 32 | 8.2 / 33 | 13 / 33 | 5.9 / 33 | 11 / 33 | 11 / 33 | 5.0 MB |
| 10k | tanstack | 12 / 16 | 3.6 / 29 | 10 / 33 | 12 / 32 | 11 / 33 | 11 / 32 | 11 / 33 | 13.5 MB |
| 50k | vanilla | 20 / 25 | 3.2 / 32 | 32 / 35 | 46 / 66 | 21 / 33 | 44 / 45 | 35 / 40 | 17.4 MB |
| 50k | tanstack | 48 / 53 | 10 / 22 | 47 / 50 | 63 / 83 | 44 / 50 | 51 / 53 | 58 / 63 | 58.8 MB |

Reading it: at 1k rows nothing is measurable on either engine. At 10k the engines are close on most operations
(both inside a frame) and the vanilla engine is ahead on grouping itself (4.6 against 12 ms) and on expansion. At 50k
the vanilla engine is 1.5 to 3× faster on every operation but the keystroke, where both are around 50 ms because
the time is the facet recount, and holds under a third of the heap. The one operation that costs a user-visible
frame on either engine is sorting by an aggregate at 50k (46 and 63 ms): both re-aggregate every group to compare
them. Rendering is again never the cost: a redraw of 50 group rows is 1 to 2.5 ms.

### 8.4 Verdict after round two

**Build from scratch stands, and the reasons are now measured on the features that were supposed to favour the
library.** Grouping with aggregates, nested levels, expansion, field filters and facets were 171 lines in the vanilla
engine, with the same memo pattern as before, and the two engines agree on 419 queries. table-core supplied the
pipeline order and the aggregate-as-value convention, both of which fit in a comment, and otherwise added a second
set of ids to translate, two type gaps to work around, 5 kB and three times the heap. The accessibility work, which
is the point of the grid, was identical for both.

What would still reopen it: a spreadsheet editor needing cell ranges with fill and copy semantics, or column
resizing and reordering with persisted layouts, where table-core's remaining features are state machines that are
tedious rather than hard to write. Even then, the seam makes that a measured decision rather than a bet.

## 9. Redacted columns (2026-12-12)

A display-only column type, `data-type="redacted"`, for account numbers, national or tax IDs and anything else the
host must not send to the browser for a given user. Masking stays the host server's job; the grid guarantees it
cannot leak a value the server chose not to show. The contract is in the README ("Redacted columns"); this section
records the shape of the guarantee and what it cost.

**The guarantee is about absence, not appearance.** The server renders the cell's text ("Ending 4821") and the grid
never holds the value: the column has no key in a row's `cells` (its text travels as `row.display`), the element
deletes the key from rows that arrive with it anyway and warns once, both engines leave it out of the text filter's
haystack, and `parseQuery`, both engines and the element ignore `sort=`, `g=` and `f.<col>=` for it, whatever the
header's other `data-*` flags claim (`normalizeColumn` strips them). Nothing rolls it up on a group row, no control
offers it, events and properties carry no value for it, and in grid mode its cell is focusable but inert to Enter,
F2 and typing, exactly as a non-editable column already was. There is no client-side show/hide: anything the browser
could reveal is not redacted.

**The tests look for a sentinel, not for a mask.** The demo's `?redacted=1` plants `SENTINEL-4000…` in the raw
values; `src/redacted.test.ts` (10 cases, both engines) and `test/redacted.spec.mjs` (10 tests, no-JS, table and
grid mode, both engines, server-side pages, a host page that sends the value anyway) assert that the string is
absent from `document.documentElement.outerHTML`, the inline JSON, every `/rows.json` response, the element's `view`,
`selected` and `query`, and the payloads of every event fired by a sort, a filter, a selection and an attempted edit.
Written first, 9 of 10 failed in each suite; after the change all pass, as does axe in every mode and state. The
filter matching the sentinel 200 times before the change is the leak the type exists to close.

**Cost.** The guards are a few lines in each file; the element grew by the scrub step and its warning.

| Bundle (esbuild, minified, gzip) | Before | After |
|---|---|---|
| `a11y-table.js` (element, vanilla engine, grid mode) | 7,616 B | 7,930 B (+314) |
| shared chunk (data and render, loaded by both) | 3,517 B | 3,727 B (+210) |
| TanStack engine chunk | 18,290 B | 18,337 B (+47) |

So the vanilla path pays 524 bytes gzip for the type; the engines themselves were unchanged in behaviour for every
other column, and the 419 parity queries still agree.

**Follow-up: a server-backed Reveal.** Some hosts will want a "Show" action on a redacted cell that asks the server
for the value under the user's own authorisation (and audit). That belongs to the host, not the element: a button the
host renders in the cell, a request the host makes, text the host swaps in. If the element ever takes part, the right
shape is an event (`a11y-table-reveal` with the row and column ids) the host answers by setting the cell's text, so
the value still never passes through the element's data. Out of scope here.

## 10. Languages, sort keys, hidden columns and ruby (2026-12-14)

Prompted by Japanese names with transliteration. Four column settings (README "Languages and transliteration"):
`lang` per column with a per-cell override on the row, `sortBy` (another column orders this one, in that column's
collation), `hidden` (parsed, searched, sortable, never drawn) and `ruby` (another column as the `<rt>` reading).

**What it took in each engine.** Vanilla: the flat sort and the per-level group sort read the key column's cells
instead of the sorted column's; group rows carry the grouping column's companions (its key and its reading) down to
the level grouped on it; facet order and collation take the column's language. Fourteen lines. TanStack: the per-column
sort function compares the key column's `getValue`, a `first` aggregation gives group rows the key (table-core has no
"first leaf" aggregation of its own), and the group-row cells follow the same level rule. Sixteen lines. One rule
needed stating in both: a group row *above* the level grouped on the sorted column has no key value and orders by the
column itself, which for an aggregated column means its aggregate (sorting by Name while grouped by Country still
orders countries by their count), and for a plain column means a tie. The parity harness caught the two engines
disagreeing on exactly that before it was written down.

**The markup.** `<td lang>` per cell, `<ruby>` with the reading and an `<rt lang>` when the reading's language differs
from the cell's, `hidden` on the header cell of a hidden column and no body cell for it, `lang` and the reading on
group toggles. Editing a ruby cell edits the base text alone and repaints the cell from the row, so the reading and
the language survive the edit. A hidden column has no cell to hydrate from, so such tables must hand the element rows
as JSON; that is documented rather than worked around.

**Cost.** Element bundle 7,930 to 8,405 B gzip (+475 B); shared chunk 3,727 to 3,914 B; TanStack chunk 18,337 to
18,576 B. Fourteen vitest cases and six Playwright tests (no-JS, both engines in table mode, grid editing, axe over
the flat table and the treegrid). No screen-reader pass; MANUAL-TESTING §10 lists seven checks, the important one
being whether VoiceOver and NVDA switch voice on `lang="ja"` cells and read the ruby as part of the cell.
