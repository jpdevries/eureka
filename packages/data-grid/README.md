# @mrktps/data-grid (spike)

An accessible, progressively enhanced data grid: a server-rendered `<table>` that works without JavaScript, enhanced
in place by `<a11y-table>`. Sort, filter, facets, grouping and pagination come from a swappable engine: one written
here, one on `@tanstack/table-core` 9. The spike exists to decide between them; see [FINDINGS.md](FINDINGS.md).
How Eureka could open a CSV in this grid, described by CSV on the Web metadata, is drafted in
[PROPOSAL-csvw-sheets.md](PROPOSAL-csvw-sheets.md).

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
the rows), `step` (rows per PageUp/PageDown), `frame=1` (the frame layout), `facets=0` (no facet controls, so the
engine computes no facets), `redacted=1` (an account column whose values stay on the server). The query protocol itself is `sort`, `dir`,
`q`, `page`, `size`, plus `g` (a group column, repeated for nested levels), `x` (an expanded group's key, repeated;
`x=*` for all) and `f.<column>` (a field filter: the exact value for a text facet, `min..max` for a range). A group key
is `country:France>status:active`, values URI-encoded.

## Tests

```bash
npm test               # vitest: the two engines agree on every query (parity, grouped too), facets, the protocol, the renderer, redaction
npm run e2e            # Playwright: axe in every mode, the no-JS links, table-mode tab order, the grid and treegrid key maps, the redaction sentinel
npm run bench          # the numbers in FINDINGS.md, into results/bench.json
```

[MANUAL-TESTING.md](MANUAL-TESTING.md) is the screen reader checklist.

## Layout

| File | What |
|---|---|
| `src/types.ts` | `Column`, `Row`, `Query`, `View`, and `Engine`: the seam |
| `src/data.ts` | the generated dataset, the query-string protocol, cell formatting and parsing |
| `src/render.ts` | pure functions from data to markup, used by the server and the element alike |
| `src/engine-vanilla.ts` | collator sort, substring and field filters, facets, grouping with aggregates, page slice |
| `src/engine-tanstack.ts` | the same seam on table-core; the only file that imports it |
| `src/element.ts` | `<a11y-table>`: hydration, controls, the live region, grid mode |
| `demo/server.mjs` | the no-JS page, the bundle, and `/rows.json` for server-side pages |
| `test/` | Playwright suites and the benchmark |

## Using `<a11y-table>`

Wrap a table whose header cells carry `data-column`, `data-type` (`text`, `number`, `date`, `redacted`), `data-sortable`,
`data-editable`, and for grouping and facets `data-groupable`, `data-aggregate` (`count`, `sum`, `min`, `max`,
`uniqueCount`) and `data-facet` (`values` or `range`); whose body rows carry `data-id`; and whose number and date
cells carry the raw value in `data-value`. Optional: a `form.a11y-table__filter` with an `input[name=q]` and the
`.a11y-table__groupby` and `.a11y-table__facets` fieldsets, a `nav.a11y-table__pagination` and a `form.a11y-table__size`
as the server renders them; the element enhances what it finds and creates the live region.

```html
<a11y-table engine="vanilla" page-size="50" count="1000" interactive editable selectable multiselect>
  <table>…</table>
  <script type="application/json" data-rows>[…]</script>   <!-- or src="/rows.json" for server-side pages -->
</a11y-table>
<script type="module" src="a11y-table.js"></script>
```

### Redacted columns

`<th data-column="account" data-type="redacted">` marks a display-only column: an account number, a national or tax
ID, anything the host must not send to the browser for this user. Masking is the host server's job; the grid's job is
to guarantee it cannot leak a value the server chose not to show. The contract:

- The cell's text is the server's display text (`<td data-column="account">Ending 4821</td>`) and the cell has no
  `data-value`. In rows JSON (inline or from `src`) the column has no key in `cells`; its text travels as
  `display.account` on the row, so pages the server never drew still show it. The demo's `/rows.json` and inline JSON
  go through `redactRows(rows, columns)` from `./data`, which removes the key and keeps `display`.
- Never in the data: if rows arrive with the key anyway, the element deletes it at hydration (and from every remote
  view) and warns once on the console. The element never stores it.
- Never searchable: both engines leave it out of the `q` haystack, so a filter can neither find a hidden value nor
  confirm a guess. The display text is not searchable either; it is not data.
- Never sortable, facetable, groupable, aggregated or editable, whatever the other `data-*` attributes say. `sort=`,
  `g=` and `f.account=` are ignored by `parseQuery`, by both engines and by the element; the header renders no sort
  link or button; no group-by or facet control offers it; group rows show an empty cell for it.
- Never in events or properties: `a11y-table-view`, `a11y-table-change` and `a11y-table-select` carry no value for
  it, nor do `view` and `selected`. The display text may appear there; it is already in the DOM.
- Accessible by its text: screen readers read the cell's display text, so send words ("Ending 4821", "Hidden"), not
  bullet characters: "••••" is read as "bullet bullet bullet bullet" or not at all. In grid mode the cell is focusable
  and navigable like any other, and Enter, F2 and typing do nothing on it, as on any non-editable cell.
- No client-side show/hide: anything the browser could reveal is not redacted. A server-backed "Reveal" action is a
  possible follow-up (FINDINGS §9), not part of the element.

The demo's `?redacted=1` adds such a column; `test/redacted.spec.mjs` and `src/redacted.test.ts` plant a sentinel in the
raw values and check it reaches nowhere.

`frame` turns on Eureka's "holy grail" layout: the element becomes a flex column, the `.a11y-table__head` (filter,
status) and `.a11y-table__foot` (pagination, page size) stay on screen, and the `.a11y-table__scroll` wrapper around the
table scrolls with the header row stuck to its top. The host gives the element a bounded block size. Without the
element, the same layout is `.a11y-table--frame` on a wrapper. The demo pages take `?frame=1`.

Grouping: group rows are `tr[data-group]` whose first cell holds the toggle (a link without script, a button with it,
`aria-expanded` on either) and the row count, whose grouping columns show their value and whose other columns show the
aggregate. Rows inside a group are indented by `data-depth`. In grid mode a grouped table is a `treegrid` and its rows
carry `aria-level`, `aria-setsize`, `aria-posinset` and `aria-expanded` (ARIA allows those on rows only there);
Right Arrow opens a group, Left Arrow closes it or climbs to it from a row inside, Space and Enter toggle. Facets are
computed by the engine against the rows passing every *other* filter, so a select keeps its alternatives after a pick,
and only when the query asks (`facets: true`, which the element sets when the form has a `.a11y-table__facets` fieldset).

Events: `a11y-table-view` after each render, `a11y-table-change` after a cell edit, `a11y-table-select` when the
selection changes. Properties: `query`, `view`, `selected`, `engineName`, `ready`.
