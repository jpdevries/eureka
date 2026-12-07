# @mrktps/data-grid (spike)

An accessible, progressively enhanced data grid: a server-rendered `<table>` that works without JavaScript, enhanced
in place by `<a11y-table>`. Sort, filter and pagination state come from a swappable engine: one written here in a
screen of code, one on `@tanstack/table-core` 9. The spike exists to decide between them; see [FINDINGS.md](FINDINGS.md).

This package is private and outside the Eureka release group. Nothing here is published.

## Run it

```bash
npm install            # at the repository root
cd packages/data-grid
npm run build          # tsc, then esbuild (dist/a11y-table.js plus the TanStack chunk)
npm start              # http://localhost:3177/
```

Pages: `/baseline/` (no script), `/table/` (table mode), `/grid/` (grid mode). Query knobs: `n` (rows, up to
50,000), `engine=vanilla|tanstack`, `source=client|server`, `size=25|50|100|250|all`, `cv=1` (content-visibility on
the rows), `step` (rows per PageUp/PageDown), `frame=1` (the frame layout). The query protocol itself is `sort`, `dir`, `q`, `page`, `size`.

## Tests

```bash
npm test               # vitest: the two engines agree on every query (parity), the protocol, the renderer
npm run e2e            # Playwright: axe in every mode, the no-JS links, table-mode tab order, the grid key map
npm run bench          # the numbers in FINDINGS.md, into results/bench.json
```

[MANUAL-TESTING.md](MANUAL-TESTING.md) is the screen reader checklist.

## Layout

| File | What |
|---|---|
| `src/types.ts` | `Column`, `Row`, `Query`, `View`, and `Engine`: the seam |
| `src/data.ts` | the generated dataset, the query-string protocol, cell formatting and parsing |
| `src/render.ts` | pure functions from data to markup, used by the server and the element alike |
| `src/engine-vanilla.ts` | collator sort, substring filter, page slice |
| `src/engine-tanstack.ts` | the same seam on table-core; the only file that imports it |
| `src/element.ts` | `<a11y-table>`: hydration, controls, the live region, grid mode |
| `demo/server.mjs` | the no-JS page, the bundle, and `/rows.json` for server-side pages |
| `test/` | Playwright suites and the benchmark |

## Using `<a11y-table>`

Wrap a table whose header cells carry `data-column`, `data-type` (`text`, `number`, `date`), `data-sortable` and
`data-editable`, whose body rows carry `data-id`, and whose number and date cells carry the raw value in
`data-value`. Optional: a `form.a11y-table__filter` with an `input[name=q]`, a `nav.a11y-table__pagination` and a
`form.a11y-table__size` as the server renders them; the element enhances what it finds and creates the live region.

```html
<a11y-table engine="vanilla" page-size="50" count="1000" interactive editable selectable multiselect>
  <table>…</table>
  <script type="application/json" data-rows>[…]</script>   <!-- or src="/rows.json" for server-side pages -->
</a11y-table>
<script type="module" src="a11y-table.js"></script>
```

`frame` turns on Eureka's "holy grail" layout: the element becomes a flex column, the `.a11y-table__head` (filter,
status) and `.a11y-table__foot` (pagination, page size) stay on screen, and the `.a11y-table__scroll` wrapper around the
table scrolls with the header row stuck to its top. The host gives the element a bounded block size. Without the
element, the same layout is `.a11y-table--frame` on a wrapper. The demo pages take `?frame=1`.

Events: `a11y-table-view` after each render, `a11y-table-change` after a cell edit, `a11y-table-select` when the
selection changes. Properties: `query`, `view`, `selected`, `engineName`, `ready`.
