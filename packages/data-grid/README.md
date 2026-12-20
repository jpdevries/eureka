# @markuptips/eureka-data-grid

`<a11y-table>`: an accessible, progressively enhanced data grid. A server renders a plain `<table>` with links and
forms that sort, filter, group and page on their own; the element enhances that table in place with the same
operations done in the browser, a live region that announces them, per-column facets, grouping with aggregates, a
WAI-ARIA grid mode with keyboard editing and selection, a treegrid for grouped rows, and display-only redacted columns
whose values never reach the browser. Part of [Eureka 3](https://github.com/markuptips/eureka#readme).

[Try it live](https://markuptips.github.io/eureka/data-grid/): table mode, grid mode, the frame layout, a redacted
column and the TanStack engine, over 1,000 generated rows.

## How it works

- **Level 0, no script.** The server renders the table from the current URL with the render functions in this
  package: sortable headers are links, the filter is a `<form method="get">`, groups toggle through links, pagination
  is a `<nav>` of links. The URL carries the whole state (the [query protocol](#the-query-protocol)), so every view is
  a link.
- **Table mode.** Wrap that markup in `<a11y-table>` and load the bundle. The element reads the columns from the
  header cells and the rows from an inline JSON block (or fetches pages from `src`), then takes over the links and
  forms: sorting, filtering, grouping and paging happen without a round trip, the URL is kept in step with
  `history.replaceState`, and a live region reports what changed. The table stays a native `<table>` with
  `aria-sort`, `aria-rowcount` and a `<caption>`.
- **Grid mode.** With `interactive`, the table becomes a `role="grid"` (a `treegrid` when grouped) following the
  WAI-ARIA Authoring Practices: one tab stop, arrow keys between cells, Enter or F2 to edit when `editable`, Space to
  select a row when `selectable`.

Everything the element does, the server can do too, through one `Engine` seam. The built-in engine is the default; an
engine on `@tanstack/table-core` 9 ships as a separately loaded chunk for hosts that want it (see [Engines](#engines)).

## Install

```bash
npm install @markuptips/eureka-data-grid
```

The browser needs two files, `a11y-table.js` (an ES module that defines the element, plus the chunks beside it) and
`a11y-table.css`. Serve them from the package, or copy `dist/` to your assets:

```js
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const bundle = require.resolve('@markuptips/eureka-data-grid/a11y-table.js');   // …/dist/a11y-table.js; serve dist/ as a folder
const css = require.resolve('@markuptips/eureka-data-grid/a11y-table.css');
```

Node 22 or later for the server side; any browser with ES modules and custom elements for the client.

### The stylesheet and theming

`a11y-table.css` styles the grid and nothing else: no `body`, `html` or `:root` rules, and no `color-scheme`. Its
colours follow the host page's colour scheme through `light-dark()`, so a light-only page gets a light grid whatever
the operating system prefers, and a page that declares `color-scheme: light dark` gets both. Its selectors key off
the grid's root: the `<a11y-table>` element, or on a page without the element a wrapper with class `a11y-table` (or
`a11y-table--frame`) around the head, table and foot.

Theming is custom properties, read from any ancestor, `:root` included. A host value always wins over the defaults;
the stylesheet declares no colour, padding or focus value outside this registry:

| Property | Default | Themes |
|---|---|---|
| `--a11y-table-border` | `light-dark(#c8c8c8, #555)` | Cell and control-box borders |
| `--a11y-table-head` | `light-dark(#f3f3f3, #2a2a2a)` | Header cells and group rows |
| `--a11y-table-stripe` | `light-dark(#fafafa, #1e1e1e)` | Every other body row |
| `--a11y-table-focus` | `light-dark(#0b57d0, #8ab4f8)` | The focus ring and the edit field's border |
| `--a11y-table-selected` | `light-dark(#e3ecfb, #2b3a55)` | A selected row in grid mode |
| `--a11y-table-danger` | `light-dark(#b3261e, #f2b8b5)` | A `dangerous` action's control (see [Row actions](#row-actions-toolbar-menu-shortcuts)) |
| `--a11y-table-bg` | `light-dark(#fff, #1b1b1b)` | The filter drawer's surface (see [Filters in a side panel](#filters-in-a-side-panel)) |
| `--a11y-table-font` | `inherit` | The grid's font family |
| `--a11y-table-line-height` | `1.4` | The grid's line height |
| `--a11y-table-cell-padding-block`, `--a11y-table-cell-padding-inline` | `.35rem`, `.6rem` | Cell padding; the group indentation and the edit field follow. Density is these two and the line height |
| `--a11y-table-radius` | `0` | Corner radius of the grouping and facet boxes and of the edit field (the table's own borders are collapsed, so it takes none) |
| `--a11y-table-focus-width`, `--a11y-table-focus-offset` | `2px`, `2px` | The focus ring on sort controls and, in grid mode, on cells (where the ring is drawn inside the cell, the offset is the negative width) |
| `--a11y-table-head-size` | `3rem` | In the frame layout, the scroll padding under the stuck header row until the element measures it |

A compact grid for a dense dashboard, for instance:

```css
.dashboard { --a11y-table-cell-padding-block: .15rem; --a11y-table-cell-padding-inline: .4rem; --a11y-table-line-height: 1.25; }
```

## Use

```html
<link rel="stylesheet" href="/assets/a11y-table.css">
<a11y-table page-size="50" count="1000">
  <div class="a11y-table__head"><!-- the filter form --></div>
  <div class="a11y-table__scroll"><table>…</table></div>
  <div class="a11y-table__foot"><!-- the pagination --></div>
  <script type="application/json" data-rows>[…]</script>   <!-- or src="/rows.json" for server-side pages -->
</a11y-table>
<script type="module" src="/assets/a11y-table.js"></script>
```

### Rendering the page on the server

The render functions are pure functions from data to markup and the engine runs in Node as it does in the browser,
so one module renders the no-JS page and answers the element's requests:

```js
import { VanillaEngine, parseQuery, linkTo, renderTable, renderFilterForm, renderPagination } from '@markuptips/eureka-data-grid';

const columns = [
  { id: 'name', label: 'Name', type: 'text', sortable: true, editable: true },
  { id: 'country', label: 'Country', type: 'text', sortable: true, groupable: true, aggregate: 'uniqueCount', facet: 'values' },
  { id: 'amount', label: 'Amount', type: 'number', sortable: true, aggregate: 'sum', facet: 'range' },
  { id: 'joined', label: 'Joined', type: 'date', sortable: true, facet: 'range' }
];
const rows = [{ id: 'r1', cells: { name: 'Ada', country: 'France', amount: 120.5, joined: '2024-03-01' } } /* … */];
const engine = new VanillaEngine('en-US');
engine.setData(rows, columns);

export function page(url) {                                   // a URL object for the request
  const query = parseQuery(url.searchParams, columns, { facets: true });
  const view = engine.query(query);
  const href = (patch) => linkTo(url.pathname, query, patch);
  const head = renderFilterForm(query, url.pathname, undefined, { columns, view, href, facets: true });
  const table = renderTable({ title: 'Customers', columns, view, query, count: rows.length, href });
  const foot = renderPagination(view, query, href, url.pathname);   // …, keep, name, defaults, { pageSizes: [10, 20, 50, 0] } for your own sizes
  return `<a11y-table page-size="${query.pageSize || 'all'}" count="${rows.length}">
<div class="a11y-table__head">${head}</div>
<div class="a11y-table__scroll">${table}</div>
<div class="a11y-table__foot">${foot}</div>
<script type="application/json" data-rows>${JSON.stringify(rows).replace(/</g, '\\u003c')}</script>
</a11y-table>`;
}
```

A `Column` is `{ id, label, type: 'text' | 'number' | 'date' | 'datetime' | 'link' | 'actions' | 'redacted', sortable,
editable?, groupable?, aggregate?: 'count' | 'sum' | 'min' | 'max' | 'uniqueCount', facet?: 'values' | 'range' }`; a
`Row` is `{ id, cells: Record<columnId, string | number | null> }`. Dates are ISO strings; numbers are numbers; see
[Cell types](#cell-types) for the rest. Every function takes a BCP
47 locale for collation and formatting (`Intl.Collator`, `Intl.NumberFormat`, `Intl.DateTimeFormat`), defaulting to
`en-US`; the element uses its `locale` attribute, else the document's `lang`.

### Filters in a side panel

A queue that fills the viewport wants the filters beside the table, so the rows get the height. `renderPanel` wraps
the head in a collapsible panel: a "Filters" toggle (with `aria-expanded` and `aria-controls`) and the
`.a11y-table__head` it names, `hidden` while the URL says `panel=0`. Set `panel` on the element (or
`a11y-table--panel` on the wrapper) and the stylesheet lays the head out in a start-side column, the toggle above it,
the table beside it from the top (the status region under the table, the foot under that), with the controls stacked
one per line; below 48em wide it stacks above the table. `renderPanel` and `renderPanelToggle` take a `label` (default
"Filters") and an `icon` (SVG markup, or a sprite symbol's id) for a design that draws panel toggles as icon buttons:
the icon is decorative, the label stays the accessible name, and the toggle is a 24px target without the marker. The
icon's own paint stands: an SVG without a `fill` attribute is filled with the current colour, a stroked outline icon
with `fill="none"` stays one.

```js
const head = renderPanel(query, renderFilterForm(query, url.pathname, undefined, { columns, view, href, facets: true }), { href });
return `<a11y-table panel page-size="${query.pageSize || 'all'}" count="${rows.length}">
${head}
<div class="a11y-table__scroll">${table}</div>
<div class="a11y-table__foot">${foot}</div>
…`;
```

Without script the toggle is a link and `panel=0` travels with every other link and form, so a collapsed panel
survives a sort or a page change. Enhanced, the toggle is a button that hides the head in place, announces "Filters
hidden." or "Filters shown.", writes the URL, and remembers the state for the session (per grid name, else per page
path): a clean URL opens the panel as the server rendered it and applies the remembered state after the first render,
so a hydrating host never sees a mismatch. The panel is no landmark of its own; the filter form inside it is the
`search` landmark. The live region moves before the table's scroller, so it is never inside the hidden head.

On a phone the stacked panel pushes the table off screen. `panel="drawer"` makes the head a modal drawer instead
while the viewport is below the frame's release point (48em wide or 34em tall): it starts closed on a narrow load
and whenever the viewport narrows, so the page never opens a modal on its own; the toggle (`aria-haspopup="dialog"`)
opens it as a `role="dialog"` named by a "Filters" heading the element adds beside a Close button, fixed to the start
edge over a scrim, with everything outside it inert except the grid's status region, so a filter typed in the drawer
is still announced; focus lands on Close, and Escape, Close or a click on the scrim closes it and returns focus to the
toggle. The drawer's state is its own: `panel` in the URL and the remembered state belong to the wide layout, which
shows again as it was when the viewport widens. It slides in (not under `prefers-reduced-motion`) and keeps a visible
edge in forced colours; the surface is `--a11y-table-bg`. Without script it stacks above the table as `panel` does.

### Server-side pages for large tables

For tables too large to send whole, leave out the inline JSON and set `src`. The element then asks the server for
each view, with the query protocol in the URL, and expects the engine's `View` as JSON:

```js
// GET /rows.json?sort=amount&dir=descending&q=ada&page=2&size=50&g=country&x=*&facets=1
const view = engine.query(parseQuery(url.searchParams, columns, { facets: url.searchParams.get('facets') === '1' }));
res.end(JSON.stringify({ ...view, count: rows.length }));
// { rows, total, visible, pageCount, page, start, groupKeys?, facets?, count }
```

`facets=1` is sent only when the page has facet controls, so a server that never renders them never computes them.

Hydrating asks the server for nothing it already drew: the first view is the markup's, and the first request goes
out on the first change. The element takes the rows it read from the table, the counts from `aria-rowcount` and the
first row's `aria-rowindex`, and leaves the facet controls with the counts the server rendered. Where the table
cannot carry the view, render it as JSON after the table with `renderViewBlock`:

```js
`${table}${renderViewBlock(view, { count: rows.length })}`                 // the counts and the facets
`${table}${renderViewBlock({ ...view, rows: redactRows(view.rows, columns) }, { rows: true })}`  // the rows too
```

The block without rows gives the facets and counts as the server computed them; with `rows: true` it carries the
rows as well, which a grouped first view needs (group rows cannot be read back from the table) and hidden columns
or `display` text behind cells may. A grouped first view with no rows in a block is fetched at hydration as before,
and `src-hydrate="fetch"` on the element fetches every first view (what every `src` page did through alpha.11), for a
host that wants rows changed between render and hydrate picked up at once. A row node the server drew records the
first row the server sends for it without a repaint, so the first fetched view repaints only rows that change after
that.

When the server answers an error (a 500, a network failure, a body that is not JSON), nothing fails silently: the
table keeps the view it shows, with `aria-sort`, the URL and the controls saying so; the status region announces
"Couldn't load the sorted view. Try again." (or "the filtered view", "the grouped view", "page 3"); and a visible
message with a "Try again" button (`.a11y-table__error`, after the status region, in the danger colour) runs the same
change again. The message leaves with the next view that loads. If the very first fetch fails, the server's rows stay,
the element is still ready, and the message says "Couldn't load the table."

A `datetime` column sorts on an epoch computed once per row and kept until the data changes, so a sort on 300,000
rows costs about what a text sort does.

## The HTML contract

The element reads its configuration from the table the server rendered; there is no JavaScript options object.

| Where | Attribute | Meaning |
|---|---|---|
| `<th>` | `data-column` | The column id, used in the query protocol and rows JSON |
| `<th>` | `data-type` | `text` (default), `number`, `date`, `datetime`, `link`, `actions` or `redacted` (see [Cell types](#cell-types)) |
| `<th>` | `data-sortable` | The header gets a sort control |
| `<th>` | `data-editable` | Cells can be edited in grid mode when the element has `editable` |
| `<th>` | `data-groupable` | Offered in the Group by selects |
| `<th>` | `data-aggregate` | `count`, `sum`, `min`, `max` or `uniqueCount`, shown on group rows |
| `<th>` | `data-facet` | `values` (a select of the column's values with counts) or `range` (from/to inputs) |
| `<th>` | `data-lang` | BCP 47 tag of the column's text, written as `lang` on every cell (see [Languages](#languages-and-transliteration)) |
| `<th>` | `data-sort-by` | Another column whose values order this one, in that column's collation |
| `<th>` | `data-ruby` | Another column shown as a ruby reading under this one's cells |
| `<th>` | `data-hidden` (with `hidden`) | Parsed, searched and sortable, never drawn: no body cells. Rows must arrive as JSON |
| `<th>` | `data-time-zone` | A `datetime` column's IANA zone; the server's renderer always writes one (UTC unless the column says otherwise) |
| `<th>` | `data-context` | An `actions` column: the column whose text names the row inside each action's accessible name |
| `<th>` | `data-new-tab` | A `link` column fixed to open a tab per destination (`true`), a fresh tab every time (`blank`) or never (`false`); absent, the column follows the grid's setting (see [Links in their own tab](#links-in-their-own-tab)) |
| `<th>` | `data-select` | The selection column's header, first in the row (no `data-column`): the checkboxes' name, with `data-select-form` (the host form's id) and `data-select-context` (the column that names the row); see [Selecting rows for a bulk action](#selecting-rows-for-a-bulk-action) |
| `<tr>` | `data-id` | The row's id |
| `.a11y-table__head` | `id="…panel"`, `hidden` | With a filter panel: the head the toggle names, hidden while collapsed; `p.a11y-table__panelbar` before it holds the `.a11y-table__paneltoggle` ("Filters", `aria-expanded`, `aria-controls`); see [Filters in a side panel](#filters-in-a-side-panel) |
| `<td>` | `.a11y-table__select` | A row's selection cell: `<input type="checkbox" name value="{row id}" form>` in a `<label>` whose hidden text is "Select {row}"; empty on a group row |
| `<td>` | `.a11y-table__disclose` | First in the first data cell of a row with a detail: the toggle (a link without script, a button with), `aria-expanded`, `aria-controls` naming the detail row, hidden name "Details for {row}"; see [Detail rows](#detail-rows) |
| `<tr>` | `.a11y-table__detail`, `data-detail-of` | The detail row under a row whose detail is shown: one `<td colspan>` holding the row's `detail` markup |
| `<table>` | `data-detail-context` | The column whose text names the row in each detail toggle's name |
| `<td>` | `data-value` | The raw value of a number, date or datetime cell; the text content is the formatted value, inside `<time datetime>` for the temporal types |
| `<td>` | `<a href>` | A `link` cell: the text is the value, the href is `row.links[columnId]` |
| `<td>` | `form.a11y-table__action` | An `actions` cell: one small form per action, hidden fields and a submit button |
| `<td>` | `lang` | A cell whose language differs from its column's; carried in rows JSON as `row.lang[columnId]` |

The header cells' text is the column label. Optional parts the element enhances when present: a
`form.a11y-table__filter` with `input[name=q]`, the `fieldset.a11y-table__groupby` and `fieldset.a11y-table__facets`,
the `nav.a11y-table__pagination` and `form.a11y-table__size`, all as the render functions produce them. The element
creates the live region itself.

### Attributes of `<a11y-table>`

| Attribute | Meaning |
|---|---|
| `name` | Prefixes the grid's query parameters (`orders.sort`, `orders.f.status`) and control ids (`orders-filter`), so two or more grids share one page and one URL. The server renders with the same name (see [Two grids on one page](#two-grids-on-one-page)) |
| `page-size` | Rows per page (`all` for every row); the default when the URL has no `size` |
| `page-sizes` | The "Rows per page" options (`10,20,50,all`), replacing the server's; the current size is always among them. `renderPagination`'s `pageSizes` option (`[10, 20, 50, 0]`) renders the same list for the no-JS form |
| `count` | The number of rows in the whole table, for the caption and `aria-rowcount` when rows are fetched |
| `src` | The URL that answers views as JSON (see above); without it the rows come from the inline JSON block |
| `src-hydrate` | `fetch`: with `src`, fetch the first view at hydration instead of taking it from the markup (see [Server-side pages](#server-side-pages-for-large-tables)) |
| `engine` | `vanilla` (default) or `tanstack` |
| `locale` | BCP 47 tag for collation and formatting; defaults to the document's `lang` |
| `time-zone` | IANA zone for a `datetime` column whose header carries no `data-time-zone` (hand-written headers); defaults to the browser's zone |
| `new-tabs` | The own-tab setting's default: present, links of `link` columns that follow the setting open their own tab unless the URL says `tabs=0`. The server renders with the same default |
| `interactive` | Grid mode: `role="grid"` and the key map below. Can be toggled at runtime |
| `editable` | In grid mode, Enter, F2 or typing edits a cell whose column is `data-editable` |
| `selectable`, `multiselect` | In grid mode, Space selects the focused row; `multiselect` allows several (`aria-multiselectable`). A [selection column](#selecting-rows-for-a-bulk-action) implies both |
| `page-step` | Rows moved by Page Up and Page Down in grid mode and rows mode. Unset: in the frame, the rows that fit one page of the scroller; else 10 |
| `actions` | `focus`: on a device with a mouse (`(hover: hover) and (pointer: fine)`), hovering a row shows neither its toolbar nor, in rows mode, its actions line; the keyboard does, and a right click opens the menu. A touch screen keeps the tap (see [Row actions](#row-actions-toolbar-menu-shortcuts)) |
| `menu-button` | `none`: no ⋯ button after a row's actions. The menu still opens from a right click, Shift+F10 and the Menu key, which the usage note in rows mode names. Can change at runtime (see [Row actions](#row-actions-toolbar-menu-shortcuts)) |
| `rows` | Rows mode: the rows are one tab stop, as the media browser's listing, with each row's actions on a line under it (see [Rows like the media browser's listing](#rows-like-the-media-browsers-listing)). Grid mode (`interactive`) takes precedence while set |
| `panel` | The filter panel layout: the head beside the table in a start-side column, collapsible with the toggle `renderPanel` renders (see [Filters in a side panel](#filters-in-a-side-panel)). `drawer`: below 48em wide or 34em tall the head is a modal drawer instead of stacking. Without the element, `.a11y-table--panel` on the wrapper. Combines with `frame` |
| `frame` | The frame layout: head and foot stay on screen, the table scrolls between them with a sticky header row. Give the element a bounded block size. Below 48em wide or 34em tall the frame releases (the page scrolls, the header row stops sticking, the table keeps its horizontal scroll), so a zoomed or narrow page reflows; `frame="always"` keeps it. Without the element, the same layout is `.a11y-table--frame` (and `.a11y-table--frame-always`) on a wrapper. While the frame scrolls the rows, Page Up, Page Down, Home and End from anywhere in the element (the filter, the pagination, a sort button, a row's link) scroll it as they would scroll the page; a text field keeps its own Home and End |
| `windowing` | Row windowing (see [Windowing](#windowing)): once a view has more rows than the threshold (the attribute's value, default 300), only blocks of rows near the viewport are in the DOM; `windowing="src"` with `src` is one continuous scroll over the whole result, fetched in blocks |

### Events and properties

| Event | `detail` |
|---|---|
| `a11y-table-view` | after each render: `{ query, total, visible, page, pageCount, rows, drawn }` (`rows` is the page's row count, `drawn` how many have nodes, fewer when windowed) |
| `a11y-table-change` | after a cell edit: `{ rowId, columnId, value, previous }`. The element updates its engine; persisting the change is the host's job |
| `a11y-table-select` | when the selection changes: `{ selected }`, the selected row ids |
| `a11y-table-detail` | when a row's detail is shown or hidden: `{ rowId, open }` |
| `a11y-table-action` | when an action form is submitted: `{ rowId, columnId, label, action, method, fields }`. Cancelable: `preventDefault()` keeps the form from submitting, for a host that sends the request itself |

All five bubble. Properties: `query` (the current `Query`), `view` (the last `View`), `selected` (row ids),
`engineName`, and `ready` (a promise that resolves once the element has hydrated).

Methods, for a host that changes rows outside the grid:

| Method | Does |
|---|---|
| `updateRow(id, { cells?, links?, actions?, display?, lang?, detail? })` | Replaces those parts of the row, tells the engine, and repaints the row's node in place with the same markup the server used (a shown detail row too). The row keeps its place until the next query. A redacted column's value is never taken, only its `display` text. Returns `false` for a row the grid does not have |
| `refresh()` | Runs the current query again and redraws: with `src`, a fresh fetch; with an engine, a re-sort and re-filter over the rows as they are now. Resolves when drawn |

`ready` exists only once the element has upgraded. A page that loads the bundle late, for instance after a framework
has hydrated, must wait for the definition first, or `await el.ready` resolves at once on an `undefined`:

```js
await customElements.whenDefined('a11y-table');
await document.querySelector('a11y-table').ready;
```

## The query protocol

The URL is the state, on the server and in the browser alike:

| Parameter | Meaning |
|---|---|
| `sort`, `dir` | Column id and `ascending` or `descending` |
| `q` | The search: words that must occur somewhere in the row and `column:value` terms that narrow one column (see [Search syntax](#search-syntax)) |
| `f.<column>` | A field filter: the exact value for a `values` facet, `min..max` for a `range` (either end may be blank; forms send `f.<column>.min` and `.max`) |
| `g` | A column to group by, repeated for nested levels (at most three) |
| `x` | An expanded group's key, repeated; `x=*` expands all. A key is `country:France>status:active`, values URI-encoded |
| `page`, `size` | The page number and rows per page (`all`) |
| `tabs` | `1` or `0`: links of `link` columns that follow the setting open their own tab, or not. Written only when it differs from the host's default; a form sends a hidden `0` and then the checkbox's `1`, and the last one counts |
| `d` | A row whose detail row is shown, repeated (see [Detail rows](#detail-rows)) |
| `panel` | `0` while the filter panel is collapsed (see [Filters in a side panel](#filters-in-a-side-panel)); open goes unsaid |

Anything else in the URL is kept as it is on every link and form. `parseQuery(params, columns, defaults)` and
`queryParams(query)` convert between a `URLSearchParams` and a `Query`.

### Two grids on one page

Give each grid a `name`. Every parameter above is then prefixed with it (`orders.sort`, `orders.q`,
`orders.f.status`), every control id too (`orders-filter`, `orders-size`, `orders-g1`, `orders-f-status`), and each
grid reads and writes only its own parameters while keeping the rest of the URL, the other grid's state included, as
it is at that moment. On the server, pass the name everywhere the query is parsed or rendered:

```js
const name = 'orders';
const query = parseQuery(url.searchParams, columns, { facets: true, name });
const keep = new URLSearchParams([...url.searchParams].filter(([k]) => !isQueryParam(k, name)));
const href = (patch) => linkTo(url.pathname, query, patch, keep, name);
renderFilterForm(query, url.pathname, keep, { columns, view, href, facets: true, name });
renderPagination(view, query, href, url.pathname, keep, name);
// … inside <a11y-table name="orders">
```

Without a name the parameters and ids are the bare ones, as in the rest of this document. The demo's `/two/` page
shows two named grids, one in table mode and one in grid mode.

## Search syntax

The filter box takes words, phrases and `column:value` terms, GitHub-issues style, and the same syntax works in the
URL's `q` and without script, since both engines share one parser:

| Term | Matches rows where |
|---|---|
| `ada` | "ada" occurs in any searchable cell, case-insensitively; several words must all occur, anywhere |
| `"ada lovelace"` | the phrase occurs; quotes group words in a term or in a value |
| `status:active` | the column (by id, or by a one-word label, case-insensitively) has that exact value, for a column with a `values` facet; text and link columns match by substring |
| `amount:100..500`, `amount:..100`, `orders:12` | a number is in the range (either end open) or equal |
| `joined:2024-05`, `when:2026-03-01T23` | a date, or a datetime's wall-clock time in the column's zone, starts with the text; `joined:2024-01-01..2024-06-30` is a range as the facet reads it |
| `-city:london` | the term does not hold |

A key that names no searchable column stays plain text (`http://x` searches for that), so nothing is eaten by
mistake; a redacted or actions column is never a key. The hint under the box (`.a11y-table__hint`, also the input's
description) says this in a sentence whose examples are built from the grid's own columns: a `values` facet's first
value, a number column's range, a date column's year. `renderFilterForm`'s `hint` option replaces the sentence
with your own or, as `false`, leaves it out; style the paragraph as the page needs. The box's `placeholder` is the
first of those examples, a literal query that works as typed (`status:active`, never "e.g. …"); the `placeholder`
option sets your own or, as `false`, leaves it out, and `{ examples: 2 }` joins the first two (`status:active
amount:12..988`, showing that terms combine) while the text stays within `maxLength` (default 32; the first example
is always taken). `searchPlaceholder(examples, options)` builds the same text from `searchExamples(columns, facets,
rows)` for a box you render yourself. The facet controls write their own
`f.<column>` parameters and combine with the search by AND.

## Grouping and facets

Group rows are `tr[data-group]` whose first cell holds the toggle (a link without script, a button with it,
`aria-expanded` on either) and the row count; grouping columns show their value and columns with an aggregate show it
over the group's rows. Rows inside a group are indented by `data-depth`. In grid mode a grouped table is a `treegrid`
whose rows carry `aria-level`, `aria-setsize`, `aria-posinset` and `aria-expanded` (ARIA allows those on rows only
there). Right Arrow opens a group, Left Arrow closes it or climbs to it from a row inside, Space and Enter toggle it.

Facets are counted against the rows that pass every *other* filter, so a select keeps its alternatives after a pick
and never offers a value that would return nothing. They are computed only when the page asks for them: the server
when it renders the fieldset, the element when it finds one.

## Languages and transliteration

A table can mix languages, and a screen reader only switches voice where the markup says so. Four column settings
cover it, shown with the demo's Japanese names (`?ja=1`):

```html
<th data-column="name_ja" data-type="text" data-sortable data-editable data-lang="ja" data-sort-by="name_kana" data-ruby="name_kana">Name (Japanese)</th>
<th data-column="name_kana" data-type="text" data-sortable data-lang="ja" data-hidden hidden>Reading</th>
<th data-column="name_romaji" data-type="text" data-sortable data-lang="ja-Latn">Romanised</th>
```

- **`lang` per column and per cell.** `data-lang` on the header puts `lang` on every cell of the column, so
  assistive technology reads 山田 in a Japanese voice and "Yamada" as romanised Japanese rather than as English. A row
  whose cell is in yet another language carries `lang: { name_ja: 'ko' }` in rows JSON, and the server writes it as
  `lang` on that cell; the element reads it back from either. Group labels and the group's value cell carry the
  column's language too. Collation and facet order follow the column's language, not the table's.
- **A sort key.** `Intl.Collator('ja')` orders kanji by code point, which means nothing to a reader, so a kanji
  column names its kana reading as `data-sort-by`. Sorting, and the order of groups when grouping, then go by the
  reading in the reading's collation, while the URL still says `sort=name_ja`. Any column may name any other.
- **Hidden columns.** `data-hidden` (with the `hidden` attribute, so the header cell is out of the layout and the
  accessibility tree) keeps a column in the data: the text filter searches it, so typing やまだ or "yamada" finds
  山田, and it can be a sort key or be sorted by name in the URL. No body cell is rendered and no group-by or facet
  control offers it. Because there is no cell to read a value from, a table with hidden columns must hand the element
  its rows as JSON, not through the DOM.
- **Ruby.** `data-ruby` shows another column's text as the reading: `<ruby>山田<rt>やまだ</rt></ruby>`. The `<rt>`
  gets its own `lang` when the reading's column differs from the cell's. In grid mode, editing such a cell edits the
  base text alone, the reading stays, and the cell is repainted with both after the edit.

Hosts choose the tags; the grid never guesses a language. For the CSV on the Web proposal these map to CSVW's
column `lang` and `suppressOutput`, with the sort key and ruby as Eureka properties (see
[PROPOSAL-csvw-sheets.md](PROPOSAL-csvw-sheets.md) §5).

## Cell types

Beyond text, numbers and dates, three column types cover what a queue, a ledger or an inbox needs (the demo's
`?cells=1` pages show all three). Each is drawn the same way by the server and by the element, so it survives every
sort, filter and page.

- **`datetime`**: an instant (ISO with offset, `2026-03-02T07:30:00Z`) shown in the column's zone with the zone's
  short name, so 23:30 in Los Angeles reads "Mar 1, 2026, 11:30 PM PST" and not the next day's date. The zone is
  the column's `timeZone` (IANA; written to the header as `data-time-zone`, UTC when unset), not the viewer's: a
  queue in one office shows one clock. The cell is `<time datetime="…">` with the machine value, sorting and
  `min`/`max` go by the instant, and a `range` facet gives `datetime-local` inputs read as wall-clock time in the
  zone (a date alone as the upper bound includes that day). An edit typed without an offset is read in the zone
  too. The conversion uses `Intl` alone (no library), across daylight-saving changes. `date` stays a calendar day
  with no time or zone.
  A column `format` (`Intl.DateTimeFormat` options, `{ dateStyle: 'medium' }`) shows the date alone where the time
  has no room; the full form stays in the cell as visually hidden text (a screen reader hears "Dec 12, 2026 (Dec 12,
  2026, 7:30 AM PST)"), as the `<time>`'s tooltip, and in place on the focused cell in grid mode. Sorting, search
  and edits still work on the instant (an edit opens with the full form), and the header carries it as
  `data-format` so the element formats new rows the same (the demo's `?cells=1&dates=short`).
- **`link`**: the cell's text is its value, in `cells`, and its href is `row.links[columnId]`; the cell is
  `<a href>text</a>`. It sorts, searches, groups and facets by the text; it is never editable, since the href would
  not follow. In grid mode Enter on the cell follows the link (Shift+Enter focuses it instead); in rows mode Enter on a row
  without a primary action follows its one link.
- **`actions`**: `row.actions[columnId]` lists `{ label, action, method?, fields?, keys?, primary?, dangerous? }`
  and the cell draws one small form per action (`<form method="post" action="…">` with hidden fields and a submit
  button), so a POST works without script. The button's accessible name is the label plus, visually hidden, the
  row's name from the `context` column ("Resolve EXC-0004"; the first drawn column by default). The column has no
  value: nothing sorts, searches, groups, facets or edits it. Enhanced, the forms become a toolbar with a menu,
  shortcuts and a primary action (see [Row actions](#row-actions-toolbar-menu-shortcuts)). In grid mode a cell with
  one action presses it on Enter; with several, Enter focuses the first and the arrow keys move between them (the
  menu button last), Escape returns to the cell; none of them is a tab stop. Submitting dispatches
  `a11y-table-action`; a host that would rather `fetch` than navigate calls `preventDefault()` on it and, once the
  server has answered, calls `updateRow()` or `refresh()`.

A host that renders the table by hand, without the rows JSON, gets all three back from the DOM: the element reads
the href, the instant in `data-value` and each form's fields when it builds its rows (the demo's `source=dom`).

### Links in their own tab

A `link` column can open its links in tabs of their own: `target="_/orders/exc-0012/"`, the href itself behind an
underscore. The destination is the one identity that cannot drift: a row id may name another row after the server's
data changes and a refetch, the href always names the same document, so a second click on an order returns to that
order's tab and never to another's. Browsers treat an underscored name that is not `_blank`, `_self`, `_parent` or
`_top` as an ordinary window name, and the underscore keeps it apart from a host's own. The link's text gains,
visually hidden, "(opens in its own tab)", so its name says what it does; a `'blank'` column's links say "(opens in a
new tab)" instead, since each activation opens one.

Who decides is layered:

- A column with `newTab: true` always opens a tab per destination; with `newTab: 'blank'` a fresh tab on every
  click (`target="_blank"`); with `newTab: false` never. The header carries it as `data-new-tab`.
- A column without it follows the grid's setting, which the user controls through an "Open links in their own tab"
  checkbox the filter form renders whenever such a column exists. The setting travels in the URL as `tabs=1` or
  `tabs=0`, so it works without script and survives every link and form.
- The host sets the default: `{ newTabs: true }` in `parseQuery`'s defaults and in the `defaults` passed to
  `renderFilterForm`, `renderPagination` and `linkTo` (so they write `tabs` only when it differs), and the
  `new-tabs` attribute on the element. The demo's `?newtabs=1` pages show it.

Enhanced, toggling the box repaints the link cells that follow the setting in place, and rows drawn later follow it
too. The hidden text never enters the data: the element reads a link cell's visible text back from the DOM.

### Editing a row in your own dialog

The grid brings no dialog; it brings the trigger, the data and the way back. An `actions` column with an Edit action
gives every row a form that reaches your edit page without script. With script, intercept it, open your own
`<dialog>` prefilled from the element's `view`, save to your server, and hand the saved row back:

```js
const grid = document.querySelector('a11y-table');
grid.addEventListener('a11y-table-action', async (e) => {
  if (e.detail.fields.do !== 'edit') return;
  e.preventDefault();                                   // the form does not submit
  const row = grid.view.rows.find((r) => r.id === e.detail.rowId);
  const button = e.target.querySelector('button');      // the action's button, to return focus to
  const saved = await editInDialog(row);                // your dialog; resolves with the server's answer, or null
  if (saved) grid.updateRow(row.id, { cells: saved.cells, links: saved.links });
  button.focus();
});
```

`updateRow` repaints the row where it is; if the edit changed a sorted or filtered column and the row should move,
call `refresh()` after it. A redacted column's value stays on the server either way: the dialog fetches it from
there if it needs it, and hands back only the `display` text.

### Selecting rows for a bulk action

Grid mode's selection (Space, `aria-selected`, the `a11y-table-select` event) lives in script. A bulk action that
must also work at Level 0 (choose rows, submit one form) uses the selection column instead: `renderTable` takes
`select`, and every data row starts with a checkbox that belongs to your form:

```js
renderTable({ ..., select: { name: 'id', form: 'bulk', context: 'order' } });
```

```html
<a11y-table>…<table>…<tr data-id="r12"><td class="a11y-table__select"><label><input type="checkbox" name="id" value="r12" form="bulk"><span class="visually-hidden">Select EXC-0012</span></label></td>…</tr>…</table>…</a11y-table>
<form id="bulk" method="post" action="/orders/archive"><button>Archive selected</button></form>
```

`name` is the checkboxes' name and each value is its row's id, so the form posts `id=r12&id=r40`. `form` is your
form's id when the table is not inside it. `context` names the column whose text names the row in the checkbox's
accessible name ("Select EXC-0012"; the first drawn column otherwise). `selected` lists the ids to render checked,
for a page shown again after a failed submission. The header is a `<th data-select>` with no `data-column`: it is
not a data column, and the group-by, facet and search controls never offer it.

Enhanced, the column and the element's selection are one thing: the checked boxes are the selection at hydration,
Space in grid mode checks or unchecks the box, a box changed by hand selects or deselects the row, and
`a11y-table-select` fires either way. The column implies `selectable` and `multiselect`. A row selected and then
filtered or paged out has no checkbox in the document, so the element adds it to your form's data on submission
(the `formdata` event); the selection the element reports and the one the form submits are always the same.
Without script, a selection does not survive a page change, since each page is a new GET.

### Detail rows

A queue often needs a few more fields per row, or a short history, without leaving the table. Give a row a `detail`,
markup your server rendered (escape your data as you would anywhere), and its first data cell starts with a toggle
that shows the detail in a row under it, spanning the table:

```js
rows.map((r) => ({ ...r, detail: `<dl><dt>Email</dt><dd>${esc(r.email)}</dd><dt>History</dt><dd>${esc(r.history)}</dd></dl>` }));
renderTable({ ..., detail: { context: 'order' } });   // the column that names the row: "Details for EXC-0012"
```

Without script the toggle is a link and the URL carries `d=r12` per shown row, so a shown detail survives a sort or
a page change and can be linked to. Enhanced, the toggle is a button that redraws in place without a new query,
announces "Details for EXC-0012 shown." and dispatches `a11y-table-detail` (`{ rowId, open }`). A detail that is
costly to render can be fetched when first opened: send the row with `detail: ''`, listen for the event, and hand
the markup back with `updateRow(id, { detail })`. Rows read from the table itself (no rows block, no `src`) know
only the details the page shows, so a page with details should carry the rows as JSON.

In grid mode the detail row is part of the keyboard path: Down Arrow on a row whose detail is shown moves into the
detail cell, Up Arrow returns to the row in the same column, Down goes on to the next row, and Enter focuses the
first link or button inside the detail (the arrow keys then move between several, Escape returns to the cell).

### Row actions: toolbar, menu, shortcuts

A row's actions work the way the media browser's do. Without script they are the small forms above, visible and
posting. Enhanced, each actions cell becomes a `role="toolbar"` named "Actions for EXC-0004" with a menu button
(`aria-haspopup="menu"`) after the actions. The toolbar is shown while the pointer or focus is on its row (and on the
grid's current row); it keeps its place otherwise, so Tab still reaches it and the column does not jump. In table
mode each toolbar is one tab stop and Left and Right move between its controls; in grid mode its controls are
reached from the cell as before.

```js
actions: {
  act: [
    { label: 'Resume', action: '/actions/', fields: { id, do: 'resume' }, keys: ['Alt+Shift+P'], primary: true },
    { label: 'Close',  action: '/actions/', fields: { id, do: 'close' },  keys: ['Alt+Shift+X'], dangerous: true }
  ]
}
```

- **`keys`**: chords (`Ctrl`, `Alt`, `Shift`, `Meta` and a key) that run the action while focus is in its row and not
  in a text field; the control shows the first as a hint ("⌥⇧P" on a Mac, "Alt+Shift+P" elsewhere) and declares
  them all in `aria-keyshortcuts`. A shortcut acts on the focused row only.
- **`primary`**: the row's main action. In grid mode Enter on a cell without a control that is not editable runs
  it; a double click on the row (away from its controls) runs it in either mode.
- **`dangerous`**: the control carries the class `dangerous` and the `--a11y-table-danger` colour, in the toolbar
  and in the menu.

The menu is one `popover="manual" role="menu"` per grid, filled from the row it opens on: a right click on the row,
Shift+F10 or the Menu key with focus in it, or the menu button. The first item takes focus, the arrow keys move,
Escape and Tab close it and return focus to where it came from, and an item runs its action through the same form,
so `a11y-table-action` fires as it would for a click. On the markup, an action's form carries `data-keys` and
`data-primary` and its button the class `dangerous`, which is also how rows read from the table get them back.
While the menu is open its row carries `data-menu="open"` and `data-menu-from` (`pointer`, `keyboard` or `button`).
The button repeats what the toolbar or actions line already shows, so a host that would rather not spend an arrow
stop and an announcement on it sets `menu-button="none"`; the right click and the keys keep the menu.

A host that treats the right click as the mouse's route to the actions can turn the hover trigger off with
`actions="focus"`: on a device whose pointer hovers and is fine, hovering a row shows neither its toolbar nor its
actions line, the faded toolbar takes no clicks, and a touch screen keeps the tap. The keyboard still shows them: in
rows mode the element marks the row `data-focus="keyboard"` while it or one of its controls has keyboard focus, and
the line is drawn for that mark, so it never hides under a focus move (a rule on `:focus` alone lets go between the
blur and the next focus, and Chromium then finds the next control hidden and drops focus on the body). Whatever the
host's stylesheet does, a focus move the element makes that cannot land falls back to the row (grid mode: the cell),
and focus dropped from a control that stopped being drawn comes back the same way, so a keyboard user is never
dropped out of the grid.

```html
<a11y-table rows actions="focus" page-size="25" count="120">…</a11y-table>
```

### Rows like the media browser's listing

A queue with two or three actions per row spends a column on them, and in table mode every row's toolbar is a tab
stop. The `rows` attribute gives the grid the media browser's listing instead (spec 12 GRID-56d; 02 HTML-60 and
HTML-63, 05 KEY-B1 and KEY-B2). The table becomes a `role="grid"` with a one-sentence usage note, every row is named
by its context column ("EXC-0004"), and the rows are one tab stop with a roving tabindex: Up and Down move between
rows, Home and End to the ends, Right Arrow enters the row's controls (its checkbox, detail toggle, links and
actions), Left and Right move along them, Left on the first and Escape return to the row, Up and Down from a control
go to the adjacent row, Enter runs the row's primary action (or follows the row's link where it has none), Space
selects it, and Shift+F10 opens its menu. Tab from
the row goes to its one roving control, then out: two stops however long the page is.

```html
<a11y-table rows page-size="25" count="120">…</a11y-table>
```

The stylesheet lays each row out as a grid whose columns are the table's (CSS subgrid) and whose last line is the
actions cell, spanning the row and drawn while the pointer or focus is on it; the Actions header is visually hidden
and the column is gone. `--a11y-table-rows-columns` sets the column tracks (the default is `repeat(n, auto)`). In a
browser without subgrid the table stays a table and the keys work the same. Level 0 is untouched: a plain table with
every action visible. Grid mode (`interactive`) keeps its cell model and takes precedence while set; rows mode
returns when it is removed. Group rows and detail rows are rows too: Enter toggles a group (Right expands, Left
collapses), and Down from a row with its details shown moves into them. The demo's `?rows=1` pages show it.

## Redacted columns

`<th data-column="account" data-type="redacted">` marks a display-only column: an account number, a national or tax
ID, anything the host must not send to the browser for this user. Masking is the host server's job; the grid's job is
to guarantee it cannot leak a value the server chose not to show. The contract:

- The cell's text is the server's display text (`<td data-column="account">Ending 4821</td>`) and the cell has no
  `data-value`. In rows JSON (inline or from `src`) the column has no key in `cells`; its text travels as
  `display.account` on the row, so pages the server never drew still show it. `redactRows(rows, columns)` from
  `@markuptips/eureka-data-grid/data` removes the key and keeps `display`.
- Never in the data: if rows arrive with the key anyway, the element deletes it at hydration (and from every remote
  view) and warns once on the console. The element never stores it.
- Never searchable: both engines leave it out of the `q` haystack, so a filter can neither find a hidden value nor
  confirm a guess. The display text is not searchable either; it is not data.
- Never sortable, facetable, groupable, aggregated or editable, whatever the other `data-*` attributes say. `sort=`,
  `g=` and `f.account=` are ignored by `parseQuery`, by both engines and by the element; the header renders no sort
  control; no group-by or facet control offers it; group rows show an empty cell for it.
- Never in events or properties: `a11y-table-view`, `a11y-table-change` and `a11y-table-select` carry no value for
  it, nor do `view` and `selected`.
- Accessible by its text: screen readers read the cell's display text, so send words ("Ending 4821", "Hidden"), not
  bullet characters, which are read as "bullet bullet bullet" or not at all. In grid mode the cell is focusable and
  navigable like any other, and Enter, F2 and typing do nothing on it, as on any non-editable cell.
- No client-side show/hide: anything the browser could reveal is not redacted. A server-backed "Reveal" action is a
  possible follow-up ([FINDINGS.md](FINDINGS.md) §9), not part of the element.

The tests plant a sentinel in the raw values and check that it reaches neither the DOM, the JSON, the search, the
facets nor the events.

## Keyboard

Table mode is ordinary document navigation: the controls are links, buttons, inputs and selects in reading order.
Grid mode (`interactive`) is one tab stop:

| Key | Does |
|---|---|
| Arrow keys | Move between cells |
| Home, End | First or last cell of the row; with Control, of the grid |
| Page Up, Page Down | Move a page of rows: `page-step` rows when set, else in the frame the rows that fit the scroller (the rows scroll with the focus, so the current row keeps its place on screen), else 10 |
| Enter, F2, or typing | Edit the cell (`editable` and a `data-editable` column); Enter in a cell with one button presses it, with one link follows it (Shift+Enter focuses it) |
| Escape | Leave the edit (cancelled) and return to the cell; Enter commits, Tab commits and leaves the grid |
| Space | Select or deselect the row (`selectable`, or a selection column, whose checkbox follows); on a group row, toggle it |
| Down Arrow on a row with its details shown | Into the detail cell; Up Arrow returns; Enter there reaches what is inside |
| Right Arrow, Left Arrow on a group row | Expand, collapse; Left Arrow on a row inside a group moves to its group |
| Enter on a cell with no control that is not editable | Run the row's primary action (see [Row actions](#row-actions-toolbar-menu-shortcuts)) |
| Shift+F10, Menu key | Open the row's actions menu (in table mode too, with focus in the row's toolbar) |
| An action's `keys`, such as Alt+Shift+P | Run that action for the focused row (in table mode too) |

A visually hidden help text, referenced by `aria-describedby`, says the same in words. Clicking a row with Shift,
Control or Command toggles its selection.

Rows mode (`rows`, table mode only) is two tab stops, the current row and one of its controls:

| Key | Does |
|---|---|
| Up Arrow, Down Arrow | Move between rows (from a control too); a shown detail row is a row of its own |
| Home, End | First or last row; on a control, the row's first or last control |
| Page Up, Page Down | Move a page of rows: `page-step` rows when set, else in the frame the rows that fit the scroller (the rows scroll with the focus, so the current row keeps its place on screen), else 10 |
| Right Arrow | Into the row's controls, then along them (wrapping); on a collapsed group row, expand it |
| Left Arrow | Back along the controls; on the first, back to the row; on an expanded group row, collapse it |
| Escape | From a control back to the row |
| Enter | Run the row's primary action, or follow the row's one link where it has none (a modified Enter is the browser's); on a group row, toggle it |
| Space | Select or deselect the row; on a group row, toggle it |
| Shift+F10, Menu key, an action's `keys` | As above; the menu returns focus to the row |

## Specification and conformance

[spec/12-data-grid.md](../../spec/12-data-grid.md) states the contract above as requirements with ids (`GRID-nn`):
the HTML, the URL protocol, the JSON shapes ([spec/schema/grid.json](../../spec/schema/grid.json)), redaction, the cell
types, the enhanced behaviour, grid mode, languages and the theming registry. A host that renders the table from
another back end, or from its own templates, conforms by producing that HTML and speaking that URL protocol; the
element then enhances it unchanged.

The conformance suite runs against any URL and reads the page's header to learn what to assert:

```bash
cd spec/conformance && npm install
GRID_URL=https://staging.example.com/admin/orders/ npm run test:grid
```

`GRID_INTERACTIVE_URL` adds a page in grid mode. Without either, the suite runs against this package's demo server.

## Accessibility

The table is a `<table>` with a `<caption>` that says what is shown ("1,000 rows", "12 of 1,000 rows match “ada”",
"Grouped by Country, then Status: 23 groups"), `<th scope="col">` headers with `aria-sort`, `aria-rowcount` for paged
tables, and a `role="status"` live region that announces the result of every sort, filter, page and group change and
of each toggle. Sort and toggle controls are real links or buttons; the facet inputs are native `<select>`,
`<input type="number">` and `<input type="date">`. Every state is a URL, so a screen-reader user can bookmark and
share a view. axe runs in the test suite over every mode and state; [MANUAL-TESTING.md](MANUAL-TESTING.md) is the
screen reader checklist.

## Windowing

Pagination is the first answer to a large table, and `src` mode the second. For a page that must hold every row,
say a frame the user scrolls as one list, the `windowing` attribute keeps the DOM small the way the media browser
does (spec 10 PERF-12): once a view has more rows than the threshold (the attribute's value, default 300), the rows
are cut into blocks of 40, and only the blocks within a viewport of what is on screen are in the DOM, plus the block
of the current cell and its neighbours so the tab stop and every arrow-key move land on real rows. Each gap is one
`<tr class="a11y-table__spacer" aria-hidden="true">` at the measured height of the blocks it stands for (the
average measured block until they have been drawn). The window follows the scroll of the frame's scroller or the
page, and moving it never moves what is on screen: the first visible row stays where it was.

What assistive technology sees does not shrink: the table carries `aria-rowcount` and every drawn row
`aria-rowindex`, the caption counts every row, and grid mode moves over rows that are not drawn: Control+End,
Page Down or an Arrow past the window draw the target's block first and then focus it, and in the frame Control+Home
(or a Page Up that lands on the header) scrolls back to the top so the first rows are under the stuck header. The
current cell's block stays drawn while the user scrolls away from it; the DOM then holds that block, a spacer for the
gap, the blocks in view and a last spacer, in that order, so the rows read in the result's order. Sorting, filtering and
grouping work as before (a group row and the rows inside it window alike). Find in page only searches drawn rows;
the filter searches all of them. The no-JS page is never windowed, so the server still renders the whole page of rows
and the element trims it at hydration. Pages with fewer rows than the threshold, and every paged view under it, are
untouched.

```html
<a11y-table windowing frame page-size="all">…</a11y-table>
<a11y-table windowing="1000">…</a11y-table>
```

The demo's "Windowed rows" links show 10k and 50k rows on one page. Rows drawn later are built with the same render
functions as the server's, so links, times, forms and ruby come out the same.

### One continuous scroll over a `src` dataset

With `src`, `windowing` on its own still pages: the DOM is small within a page, but the user reaches the next 50 rows
with Next page. `windowing="src"` makes the whole result one scroll instead. The element draws a view that stands for
every row of the query's result, so the window plans its spacers over all 300,000 of them and `aria-rowcount` and the
caption count them all, and fetches the rows in blocks of 200 through the same `page` and `size` parameters as the
window plans them: the blocks near the viewport and around the current cell, once each, far ones dropped again. A
block whose rows have not arrived keeps its spacer; no empty rows are drawn. The pagination buttons and the size
select go, the scroll being the page; the page text and the status region say the rows on screen instead ("Rows
4,001 to 4,040 of 300,000"), the status again when Page Up, Page Down, Home or End has scrolled the frame. The
no-JS page still pages. The markup's first view seeds the cache (as every `src` page hydrates from the markup): the
page the URL names sits at its place in the result, its rows keep their nodes, the scroll starts there, and the first
request is for the blocks around it, rows the server did not draw.

```html
<a11y-table src="/rows.json" count="300000" windowing="src" frame>…</a11y-table>
```

Sorting, filtering, facets and grouping drop the cache and start at the top of the new order; `refresh()` drops it
and fetches the block in view first. In grid mode Control+End, a Page key or an Arrow past the cache fetches the
block, draws it and then focuses the cell. A block the server fails to answer is not silent: the message names the
rows it stands for ("Couldn't load rows 401 to 600. Try again.") and Try again asks for them; the message leaves when
the window no longer wants that block or its rows come, and returns when the block is wanted again. The server
needs nothing new: the same endpoint answers `page=21&size=200`; `facets=1` travels with the first fetch of each
query alone. A browser lays out only so many pixels (about 16.7 million in Chromium, and the scroll reaches fewer on a
2× display), so past 4 million pixels of rows the window scales its spacers down together: the scroll still stands for
every row and lands on the right block, a wheel tick or a thumb drag just moves more rows. In that zone a block let
go above the rows on screen leaves a spacer shorter than its rows were, so the scroll offset steps back by that much
(a fraction of a pixel of the thumb) while the rows on screen stay put. One limit remains: Left Arrow from a row to a
group row outside the cache is not made.

The demo's "One continuous scroll over a server dataset" links show 300,000 rows this way, in the frame and on the
page, starting at page 50, and with a block that fails (`fail=p3`).

## Engines

The built-in engine (`VanillaEngine`) sorts with `Intl.Collator`, filters by substring and by field, counts facets,
groups with aggregates and slices pages, in about 170 lines, with no dependency. The TanStack engine
(`@markuptips/eureka-data-grid/engine-tanstack`) does the same through `@tanstack/table-core` 9 and is loaded as its own
chunk only when `engine="tanstack"` asks for it. The two are kept in parity by 429 test cases that run one query table
through both and compare the views. Measurements, with the reasoning for making the built-in engine the default, are
in [FINDINGS.md](FINDINGS.md).

Bundle sizes from `npm run build` (gzip): `a11y-table.js` 7.9 kB, the shared chunk 3.7 kB, the TanStack chunk
18.3 kB. A page using the default engine downloads the first two.

## Development

```bash
npm install            # at the repository root
cd packages/data-grid
npm run build          # tsc, then esbuild (dist/a11y-table.js, the chunks, the stylesheet)
npm start              # the demo server, http://localhost:3177/
npm test               # vitest: engine parity (grouped too), facets, the protocol, the renderer, redaction
npm run e2e            # Playwright: axe in every mode, the no-JS links, table-mode tab order, the grid and treegrid key maps, the redaction sentinel
npm run bench          # the numbers in FINDINGS.md, into results/bench.json
npm run build:static   # the demo as static files (dist-static/), what the live demo serves
```

Demo pages: `/baseline/` (no script), `/table/`, `/grid/`. Knobs: `n` (rows, up to 50,000), `engine`,
`source=server` (fetch pages from `/rows.json`), `size`, `frame=1`, `facets=0`, `redacted=1`, `step`, `cv=1|2`
(`content-visibility` on the rows, measured in FINDINGS §4.2).

| File | What |
|---|---|
| `src/types.ts` | `Column`, `Row`, `Query`, `View`, and `Engine`: the seam |
| `src/data.ts` | the query-string protocol, cell formatting and parsing, redaction helpers, the demo dataset |
| `src/render.ts` | pure functions from data to markup, used by the server and the element alike |
| `src/engine-vanilla.ts` | the built-in engine |
| `src/engine-tanstack.ts` | the same seam on table-core; the only file that imports it |
| `src/element.ts` | `<a11y-table>`: hydration, controls, the live region, grid mode |
| `demo/server.mjs`, `demo/build-static.mjs` | the demo server and its static build |
| `test/` | Playwright suites and the benchmark |

[FINDINGS.md](FINDINGS.md) records the spike this package came from: two engines behind one seam, measured on sort,
filter, grouping and facets at up to 50,000 rows. [PROPOSAL-csvw-sheets.md](PROPOSAL-csvw-sheets.md) drafts how the
Eureka media browser could open a CSV in this grid, described by W3C CSV on the Web metadata.

## License

BSD-3-Clause, like the rest of Eureka.
