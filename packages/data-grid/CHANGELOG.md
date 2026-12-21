# @markuptips/eureka-data-grid

## 3.0.0-alpha.32

## 3.0.0-alpha.31

## 3.0.0-alpha.30

## 3.0.0-alpha.29

## 3.0.0-alpha.28

## 3.0.0-alpha.27

## 3.0.0-alpha.26

## 3.0.0-alpha.25

## 3.0.0-alpha.24

## 3.0.0-alpha.23

## 3.0.0-alpha.22

## 3.0.0-alpha.21

## 3.0.0-alpha.20

### Patch Changes

- [#223](https://github.com/jpdevries/eureka/pull/223) [`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735) Thanks [@jpdevries](https://github.com/jpdevries)! - First release published from CI with npm trusted publishing, so every package now carries a provenance attestation. The `eureka-server` bin entry is normalised to `dist/cli.js`.

## 3.0.0-alpha.19

### Patch Changes

- [#220](https://github.com/jpdevries/eureka/pull/220) [`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738) Thanks [@jpdevries](https://github.com/jpdevries)! - The packages are published under the `@markuptips` scope (`@markuptips/eureka`, `@markuptips/eureka-core`, `@markuptips/eureka-html`, `@markuptips/eureka-css`, `@markuptips/eureka-react`, `@markuptips/eureka-server`, `@markuptips/eureka-data-grid`), following the organisation's rename from mrktps. Nothing was published under `@mrktps`; imports, `package.json` dependencies and the install instructions change scope, nothing else.

## 3.0.0-alpha.18

### Patch Changes

- [#217](https://github.com/jpdevries/eureka/pull/217) [`ef48dad`](https://github.com/jpdevries/eureka/commit/ef48dad2df196896d4fb21ee3b22b519945b03de) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: a `src` request carries every value of a repeated parameter. The request was built with `searchParams.set`, which keeps one value, so a second group level (`g=country&g=city`), a second expanded group or a second open detail row never reached the server: the rows came back grouped by the last level alone while the controls still said both, with "NaN unique" in the group rows, and all but the last expanded group collapsed on load. The request now replaces the parameters the query names, with every value, and leaves the endpoint's own alone.

## 3.0.0-alpha.17

### Patch Changes

- [#215](https://github.com/jpdevries/eureka/pull/215) [`1a481f3`](https://github.com/jpdevries/eureka/commit/1a481f3616e23e493efaf4e2cafc61c975ad5ea3) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: with `windowing="src"` the status region and the page text name the same rows after End, Home, Page Up or Page Down (GRID-69a, GRID-94a). While the rows in view were on their way the page text went blank for a frame, which collapsed the pagination line and let one more row fit in the frame; the draw that followed measured the rows on screen against that taller frame and announced them, then wrote the text, the line came back and the text alone was corrected by a row. The text now keeps its last sentence until the rows in view are drawn, and the announcement is made on the frame after the draw from the same look at the screen as the text.

## 3.0.0-alpha.16

### Patch Changes

- [#213](https://github.com/jpdevries/eureka/pull/213) [`1ec6751`](https://github.com/jpdevries/eureka/commit/1ec6751aaff4d54e651a3f426f979f80439ab7be) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: with `windowing="src"` the page text ("Rows 9 to 20 of 300,000") follows every scroll (GRID-69a). A scroll that stayed within the drawn blocks, such as a second Page Down in grid mode or a wheel tick, drew nothing and so left the text at the rows of the last draw; the text is now refreshed from the rows on screen whenever the window looks and finds nothing to draw.

## 3.0.0-alpha.15

### Patch Changes

- [#211](https://github.com/jpdevries/eureka/pull/211) [`c033409`](https://github.com/jpdevries/eureka/commit/c03340973562b3fa9c54e710b411b1c3f03e5338) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: the windowed scroll stays within what a browser lays out (GRID-69, GRID-69a). Past 4 million CSS pixels of rows the window scales every spacer down by the same factor, places the scroll among the rows through the drawn rows and the spacers between them, and keeps the scroll at the row it named across a draw while a spacer fills the view, so a result taller than the browser's limit (300,000 rows that wrap beside an open filter panel, or on a 2× display) no longer has its scroll cut short with Control+End drawing a stray block at the cut and the status naming it. A move of the current cell now tells the window at once that its pinned block moved, so the blocks kept for the old place are let go and the status says the rows on screen after Control+End, instead of staying at the first rows until a later scroll.

## 3.0.0-alpha.14

### Patch Changes

- [#209](https://github.com/jpdevries/eureka/pull/209) [`52455a2`](https://github.com/jpdevries/eureka/commit/52455a29c486ca11d0811257b59e5445ed5e409b) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: with `windowing`, when the current cell's block and the blocks in view were apart (a cell clicked, then the frame scrolled away from it), every gap's spacer was drawn above every row, so the two ranges met with the gap above both: the rows at the top of the frame were the wrong ones, a screen reader read row 81 and then row 482, and with `windowing="src"` the window stuck after Control+End with the status left at the first rows. Each spacer now sits right before the range it leads to (GRID-69). In the frame, Control+Home and a Page Up that lands on the header row now also scroll the frame to its top, so the first rows are under the stuck header instead of the last ones (GRID-94a).

## 3.0.0-alpha.13

### Minor Changes

- [#205](https://github.com/jpdevries/eureka/pull/205) [`db0629f`](https://github.com/jpdevries/eureka/commit/db0629f79d110332aed9751fcfe769830c581191) Thanks [@jpdevries](https://github.com/jpdevries)! - `windowing="src"`: one continuous scroll over a `src` dataset (GRID-69a). The view the element draws stands for every
  row of the query's result, the window plans its spacers over all of them (`aria-rowcount` and the caption count them
  all), and the rows arrive in blocks of 200 through the same `page` and `size` parameters as the window plans them,
  far blocks dropped again; a block that has not arrived keeps its spacer. The pagination buttons and the size select
  go, and the status region and the page text say the rows on screen ("Rows 4,001 to 4,040 of 300,000") in place of
  the page, the status again after a Page key, Home or End in the frame. A sort, filter, facet or grouping drops the
  cache and starts at the top; `refresh()` refetches the block in view first. Grid mode moves to rows whose block is
  not here yet (Control+End, Page Down, an Arrow) by fetching it first. A block the server fails shows the same
  visible Try again as a failed view, naming the rows ("Couldn't load rows 401 to 600."). The no-JS page still pages,
  and the scroll starts at the page in the URL. `statusText` takes the rows on screen; the demo serves up to 300,000
  rows and gains `windowing=src` and `fail=p3`.

## 3.0.0-alpha.12

### Minor Changes

- [#204](https://github.com/jpdevries/eureka/pull/204) [`987f4f5`](https://github.com/jpdevries/eureka/commit/987f4f5f9fd7b2c9377d12052e843a89f9c2e499) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: `panel="drawer"` makes the filter panel a modal drawer below the frame's release point (a dialog named Filters with a Close button, the rest of the page inert but for the status region, closed by Escape, Close or the scrim with focus back on the toggle, starting closed on a narrow load; GRID-27a), and `src` pages hydrate from the server's markup with no request until the first change (the counts from `aria-rowcount`, the facet counts the server drew kept; `renderViewBlock` for a `data-view` block where the table cannot carry the view, `src-hydrate="fetch"` for the fetch as before; GRID-26a, GRID-62a). New theme token `--a11y-table-bg`.

- [#203](https://github.com/jpdevries/eureka/pull/203) [`1900511`](https://github.com/jpdevries/eureka/commit/1900511a27032fed575371520eb274bf034f3ecc) Thanks [@jpdevries](https://github.com/jpdevries)! - Page Up, Page Down, Home and End page a listing that scrolls on its own instead of the page. data-grid: in the frame the four keys scroll the table from anywhere in the element (the filter, the pagination, a sort button, a row's link), and in grid mode and rows mode a Page key moves the current row by the rows that fit one page of the scroller, the rows scrolling with the focus (`page-step` still wins when set; GRID-94a). element: Page Down and Page Up on a row move a page of items (KEY-25a, KEY-26a, KEY-B1b) and from the rest of the instance the four keys page the listing body in the wide frame; the shortcuts reference lists the two bindings (their labels and key names in core's catalog, html's chord labels)

## 3.0.0-alpha.11

### Minor Changes

- [#201](https://github.com/jpdevries/eureka/pull/201) [`6f4b9ad`](https://github.com/jpdevries/eureka/commit/6f4b9ad2532e028dba7058c1cc74896a8a2bb7d6) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: `menu-button="none"` on the element leaves the ⋯ menu button out of every actions cell; the row actions menu still opens from a right click, Shift+F10 and the Menu key (GRID-56a, GRID-67)

## 3.0.0-alpha.10

### Minor Changes

- [#198](https://github.com/jpdevries/eureka/pull/198) [`af0af95`](https://github.com/jpdevries/eureka/commit/af0af95d07dfd61b2a1def8dc2063295e95a1541) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: `actions="focus"` turns the hover trigger for row actions off on a device with a fine pointer that hovers (the keyboard and a right click still reach them; a touch screen keeps the tap), the row carries `data-focus="keyboard"` in rows mode and `data-menu-from` while its menu is open, and a focus move that cannot land falls back to the row, cell or toolbar instead of the body (GRID-56e)

- [#199](https://github.com/jpdevries/eureka/pull/199) [`adede89`](https://github.com/jpdevries/eureka/commit/adede8920e810f1b3498af9046f207833ca5e5a0) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: `renderFilterForm`'s `placeholder` takes `{ examples, maxLength }` to join more of the hint's examples (`status:active amount:12..988`), and `searchPlaceholder` builds the same text for a host's own box (GRID-36)

## 3.0.0-alpha.9

### Minor Changes

- [#195](https://github.com/jpdevries/eureka/pull/195) [`39d8fd4`](https://github.com/jpdevries/eureka/commit/39d8fd43cca5b369410bff376b8b516785cf9a9c) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: a failed `src` view is no longer silent (GRID-96). When the source answers an error, the table keeps the view it shows (`aria-sort`, the URL and the controls go back to it), the status region announces "Couldn't load the sorted view. Try again." and a visible message with a Try again button is drawn after it; a failed first fetch says "Couldn't load the table." and leaves the server's rows in place. In the frame, a change of sort, filter, grouping, page or page size scrolls the table back to the top, keeping focus where the change was made (GRID-94). The vanilla engine sorts a `date` or `datetime` column on epochs computed once per row and memoised, not a `Date` parsed per comparison, so a datetime sort at 300k rows costs about what a text sort does; `sortRows` and `temporalEpoch` are exported from the engine module. The demo's `fail` knob (`?source=server&fail=sort`, `fail=1`) makes `/rows.json` answer 500.

- [#196](https://github.com/jpdevries/eureka/pull/196) [`083dc30`](https://github.com/jpdevries/eureka/commit/083dc305e9c494dee3fa35d9ea2e97a931b473bc) Thanks [@jpdevries](https://github.com/jpdevries)! - data-grid: a `pageSizes` option on `renderPagination` (`{ pageSizes: [10, 20, 50, 0] }`, 0 for All) and a `page-sizes` attribute on the element (`10,20,50,all`) set the "Rows per page" options; the current size is always among them, so a URL size outside the list is still what the select says (GRID-23, GRID-67). A `placeholder` option on `renderFilterForm` sets the filter box's placeholder: by default the hint's first example from the grid's own columns, a literal query that works as typed; `false` leaves it out (GRID-36). `pageSizeOptions` and `parsePageSizes` are exported from the data module.

## 3.0.0-alpha.8

### Minor Changes

- [#193](https://github.com/jpdevries/eureka/pull/193) [`a3245ea`](https://github.com/jpdevries/eureka/commit/a3245ea3582e49218d65fa9f1cf83fda912fb052) Thanks [@jpdevries](https://github.com/jpdevries)! - Enter follows a lone link. In rows mode (`rows`), Enter on a data row without a primary action follows the row's link (its context column's, else the only link among its cells), with the link's `target`; a modified Enter is left to the browser, and the usage note says so (GRID-56d). In grid mode (`interactive`), Enter on a cell with one link follows it in one press instead of focusing it; Shift+Enter focuses it (GRID-72). The demo's `cells=links` pages show a link-only listing.

### Patch Changes

- [#192](https://github.com/jpdevries/eureka/pull/192) [`efc639f`](https://github.com/jpdevries/eureka/commit/efc639fc5253539f58ecdef8cd3415ee7874ea62) Thanks [@jpdevries](https://github.com/jpdevries)! - The panel toggle's icon keeps its own paint: the stylesheet fills an `<svg>` with the current colour only when it has no `fill` attribute, so a stroked outline icon with `fill="none"` is no longer filled solid (GRID-27). A `newTab: 'blank'` link column's links say "(opens in a new tab)" rather than "(opens in its own tab)", since each activation opens one (GRID-57).

## 3.0.0-alpha.7

### Minor Changes

- [#188](https://github.com/jpdevries/eureka/pull/188) [`caf3470`](https://github.com/jpdevries/eureka/commit/caf34702e7a0419dd3e7be6823580a72d3d63383) Thanks [@jpdevries](https://github.com/jpdevries)! - A column `format` for `date` and `datetime` columns (spec 12 GRID-51a): `Intl.DateTimeFormat` options for the visible text (`{ dateStyle: 'medium' }` shows "Dec 12, 2026" where a dense queue has no room for the time), written to the header as `data-format` so the element formats new rows the same way and in the column's zone. The full form stays with the cell: visually hidden after the short text, as the `<time>`'s `title`, and shown in place on the focused cell in grid mode. Sorting, search, facets and edits keep working on the instant; an edit opens with the full form. Formatters are cached per locale, zone and format.

- [#189](https://github.com/jpdevries/eureka/pull/189) [`4374333`](https://github.com/jpdevries/eureka/commit/4374333ca344a4bf67af054f184a8ec39143269e) Thanks [@jpdevries](https://github.com/jpdevries)! - The filter panel's toggle and layout (spec 12 GRID-27): `renderPanel` and `renderPanelToggle` take a `label` and an `icon` (SVG markup or a sprite symbol id), drawn as an icon button with the label as its visually hidden name, a 24px target and no marker; the element keeps the same content and classes when it turns the link into a button. In the panel layout the table now starts level with the toggle (the status region is drawn under the table, so no empty strip sits above it while nothing is announced), and the panel bar sits at the start of its area, so a toggle whose cell spans the column's height keeps its place when the panel collapses.

- [#191](https://github.com/jpdevries/eureka/pull/191) [`8f0fb2e`](https://github.com/jpdevries/eureka/commit/8f0fb2e03b0313a26bdc649936677c4851867fb8) Thanks [@jpdevries](https://github.com/jpdevries)! - Rows mode (spec 12 GRID-56d), the `rows` attribute: the rows work as the media browser's listing. The table is a `role="grid"` with a one-sentence usage note, every row is named by its context column, and the rows are one tab stop with a roving tabindex: Up and Down between rows, Home and End, Page Up and Page Down, Right Arrow into a row's controls (checkbox, detail toggle, links, actions, menu button) and along them, Left on the first and Escape back to the row, Up and Down from a control to the adjacent row, Enter for the primary action, Space to select, Shift+F10 for the menu. Tab from the row reaches its one roving control, then leaves. In the stylesheet (under `@supports` subgrid) each row is a grid whose last line is the actions cell, spanning the row and drawn while the pointer or focus is on it; the Actions header is visually hidden and the column is gone; `--a11y-table-rows-columns` sets the tracks. Grid mode (`interactive`) keeps its cell model and takes precedence; Level 0 is untouched.

## 3.0.0-alpha.6

### Minor Changes

- [#186](https://github.com/jpdevries/eureka/pull/186) [`8f985cf`](https://github.com/jpdevries/eureka/commit/8f985cf75c76536778d5954d3861b3eedc911c28) Thanks [@jpdevries](https://github.com/jpdevries)! - Filters in a side panel (spec 12 GRID-27): `renderPanel` wraps the head in a collapsible panel beside the table (`panel`
  on the element, `.a11y-table--panel` on a wrapper), with a "Filters" toggle carrying `aria-expanded` and
  `aria-controls`. Without script the toggle is a link and the URL carries `panel=0` while collapsed; enhanced it hides
  the head in place, announces, and remembers the state for the session. The live region then sits before the table's
  scroller, outside the head.

- [#187](https://github.com/jpdevries/eureka/pull/187) [`70a0759`](https://github.com/jpdevries/eureka/commit/70a0759fe139af6919587e41e1677e4f749277b7) Thanks [@jpdevries](https://github.com/jpdevries)! - Row actions as the media browser does them (spec 12 GRID-56a..c). Enhanced, an actions cell's forms sit in a
  `role="toolbar"` named "Actions for {row}" with one tab stop per row (Left and Right move it) that is shown on the
  row the pointer or focus is on; a menu button after them, a right click, Shift+F10 or the Menu key open one
  `popover="manual" role="menu"` for the row, which closes on Escape or Tab with focus back on the row and after an
  item acts. `Action` gains `keys` (chords such as `Alt+Shift+P`, run while focus is in the row, shown as a hint and
  declared with `aria-keyshortcuts`), `primary` (Enter on the row in grid mode and a double click run it) and
  `dangerous` (the class `dangerous`, the `--a11y-table-danger` colour). Level 0 is unchanged: the forms are visible and
  post. In grid mode Enter on an actions cell with one action still presses it; the menu button is reached with the
  arrows.

### Patch Changes

- [#184](https://github.com/jpdevries/eureka/pull/184) [`6a0fee6`](https://github.com/jpdevries/eureka/commit/6a0fee6982f47337e7465e578a4fb6bb56938d69) Thanks [@jpdevries](https://github.com/jpdevries)! - Stylesheet fixes (spec 12 GRID-94, GRID-95): a selection cell's label is at least 24px square, so the target is the
  label and not the bare checkbox; the frame's scroller is positioned, so the visually hidden text in the rows (action
  context, "Select {row}") no longer makes the page grow a scrollbar behind the frame; and the frame releases below 48em
  wide or 34em tall (reflow, 1.4.10) unless it says `frame="always"`.

## 3.0.0-alpha.5

### Minor Changes

- [#183](https://github.com/jpdevries/eureka/pull/183) [`97fe5ed`](https://github.com/jpdevries/eureka/commit/97fe5edc77666041deb5228950b0cd28a2e9001f) Thanks [@jpdevries](https://github.com/jpdevries)! - Detail rows (spec 12 GRID-59): a row with a `detail` (markup your server rendered) gets a toggle in its first data
  cell that shows the detail in a row under it, spanning the table. Without script the toggle is a link and the URL
  carries `d={row id}` per shown row; enhanced it is a button that redraws in place, announces, and dispatches
  `a11y-table-detail`. In grid mode Down Arrow moves from a row into its shown details and on, Up comes back, Enter
  reaches what is inside. `updateRow` takes `detail` too, so details can be fetched when opened.

- [#181](https://github.com/jpdevries/eureka/pull/181) [`6719466`](https://github.com/jpdevries/eureka/commit/671946698a8468de54cf3b8fc9ee162a39c9aab7) Thanks [@jpdevries](https://github.com/jpdevries)! - A selection column (spec 12 GRID-58): `renderTable({ select: { name, form?, context?, selected? } })` puts a
  checkbox first in every data row, named for your form and valued with the row's id, so a bulk action submits the
  chosen rows at Level 0. Enhanced, the element reads the checked boxes as its selection, keeps the selection and the
  boxes one thing (Space in grid mode checks the box, a box changed by hand selects the row), implies `selectable` and
  `multiselect`, and adds a selected row that was filtered or paged out to your form's data on submission.

### Patch Changes

- [#180](https://github.com/jpdevries/eureka/pull/180) [`2391c7a`](https://github.com/jpdevries/eureka/commit/2391c7aa643a7aeb64576a1675f946dd6d767acf) Thanks [@jpdevries](https://github.com/jpdevries)! - The search hint's number example is a range the grid actually has: the column's range facet when computed, else the
  extremes among the rows on the page; without either there is no number example, instead of a stock `100..500` that
  may match nothing.

## 3.0.0-alpha.4

### Patch Changes

- [#176](https://github.com/jpdevries/eureka/pull/176) [`b080fb0`](https://github.com/jpdevries/eureka/commit/b080fb063649409d864fd1383394e31c7f9ea68d) Thanks [@jpdevries](https://github.com/jpdevries)! - The search hint's examples come from the grid's own columns (a values facet's first value, a number column's range, a
  date column's year) instead of the demo's, so a screen reader never hears columns the grid lacks; `renderFilterForm`
  takes `hint` to replace the sentence or leave it out.

## 3.0.0-alpha.3

### Minor Changes

- [#170](https://github.com/jpdevries/eureka/pull/170) [`9666344`](https://github.com/jpdevries/eureka/commit/966634471c3191ada90ebb1bf6ef9dbb6c14dcf4) Thanks [@jpdevries](https://github.com/jpdevries)! - Three cell types. `datetime` is an instant shown in the column's IANA `timeZone` with the zone's short name, as
  `<time datetime>`, sorted by the instant, with a `datetime-local` range facet and edits read as wall-clock time in
  the zone (through `Intl` alone, across daylight-saving changes). `link` draws the cell's text as a link to
  `row.links[column]` and sorts and searches by the text. `actions` draws `row.actions[column]` as small forms that
  POST without script, named for the row ("Resolve EXC-0004"); in grid mode Enter reaches the buttons, the arrow keys
  move between them, and submitting dispatches a cancelable `a11y-table-action` event. `date` cells are now `<time>`
  elements too. The element reads all three back from a hand-rendered table, and the demo gains `?cells=1` pages and a
  `source=dom` knob.

- [#173](https://github.com/jpdevries/eureka/pull/173) [`cc2f55a`](https://github.com/jpdevries/eureka/commit/cc2f55afb40b3e5f926906caa8b2230a22a7d78a) Thanks [@jpdevries](https://github.com/jpdevries)! - Links in their own tab. A `link` column's links can open in a tab of their own (`target="_/orders/exc-0012/"`: the href
  itself, so a second click on the same document returns to its tab whatever the server has renumbered since; or
  `_blank` for a column that wants a fresh tab every time), with "(opens in its own tab)" visually hidden in the link.
  A column's `newTab` (`true | 'blank' | false`) fixes it either way; a column without it follows the grid's own-tab setting, an "Open links in
  their own tab" checkbox in the filter form carried through the URL as `tabs=1|0`, whose default the host sets
  (`new-tabs` on the element, `defaults` on the render functions and `parseQuery`). Enhanced, toggling it repaints the
  link cells in place.

- [#174](https://github.com/jpdevries/eureka/pull/174) [`dc09edd`](https://github.com/jpdevries/eureka/commit/dc09edddaa45b740bdffc3be242e655583f5c63b) Thanks [@jpdevries](https://github.com/jpdevries)! - Search syntax in the filter box, GitHub-issues style and shared by both engines, the URL's `q` and the no-JS page:
  words must all occur somewhere in the row, quotes group a phrase, `column:value` narrows one column by id or label
  (exact for a column with a values facet, substring for text, equal or `min..max` for numbers, a prefix or range for
  dates and datetimes in the column's zone), and `-column:value` excludes. A key naming no searchable column stays
  plain text; redacted and actions columns are never keys. A hint under the box describes the syntax to everyone.

- [#172](https://github.com/jpdevries/eureka/pull/172) [`6334d2a`](https://github.com/jpdevries/eureka/commit/6334d2aa9205f102220730068b8e7348d7777960) Thanks [@jpdevries](https://github.com/jpdevries)! - Two methods for a host that changes rows outside the grid, such as in its own edit dialog: `updateRow(id, { cells,
links, actions, display, lang })` replaces those parts of a row, tells the engine and repaints the row's node in place
  (a redacted value is never taken), and `refresh()` runs the current query again, re-fetching with `src`. The README
  shows the dialog recipe.

- [#175](https://github.com/jpdevries/eureka/pull/175) [`dd910e5`](https://github.com/jpdevries/eureka/commit/dd910e54eeab60298e56770a09868b8cbe2a120a) Thanks [@jpdevries](https://github.com/jpdevries)! - Row windowing. With the `windowing` attribute (a threshold, default 300), a view with more rows than that keeps only
  blocks of rows near the viewport in the DOM, with an `aria-hidden` spacer row at the measured height of each gap, the
  way the media browser windows its listing. `aria-rowcount`, `aria-rowindex` and the caption still count every row,
  the window follows the frame's scroller or the page without moving what is on screen, and grid mode moves over rows
  that are not drawn: Control+End, Page Down or an Arrow past the window draw the block first and then focus the cell.
  The `a11y-table-view` event gains `drawn`.

### Patch Changes

- [#166](https://github.com/jpdevries/eureka/pull/166) [`98a2e5d`](https://github.com/jpdevries/eureka/commit/98a2e5d42ffae3ed3d48236590e325ff20aa9fe8) Thanks [@jpdevries](https://github.com/jpdevries)! - Three fixes for hosts embedding `<a11y-table>` in their own pages. The stylesheet now styles the grid only: no
  `body`, `:root` or demo rules, no `color-scheme` opt-in; its tokens live on the grid's root, follow the host's
  colour scheme through `light-dark()`, and a host's own `--a11y-table-*` values win. A `name` attribute prefixes the
  grid's query parameters and control ids, so two grids share one page and one URL with their own labels and state,
  and each keeps the other's latest parameters when it writes the URL. The README says to await
  `customElements.whenDefined('a11y-table')` before `el.ready` when the bundle loads late.

- [#171](https://github.com/jpdevries/eureka/pull/171) [`295b378`](https://github.com/jpdevries/eureka/commit/295b37875cb84ce0e17b06eabe91a87439ba2933) Thanks [@jpdevries](https://github.com/jpdevries)! - The grid has a specification: `spec/12-data-grid.md` states the HTML contract, the URL protocol, the JSON shapes
  (`spec/schema/grid.json`), redaction, the cell types, the enhanced and grid-mode behaviour, languages and the theming
  registry as requirements with ids, and `spec/conformance` gains a suite that runs against any URL (`GRID_URL`), so a
  host that renders the grid from another back end can show it conforms. The README links both.

- [#168](https://github.com/jpdevries/eureka/pull/168) [`70e03b6`](https://github.com/jpdevries/eureka/commit/70e03b6ddd5516e852f53b6bbbf5a826555efd3b) Thanks [@jpdevries](https://github.com/jpdevries)! - More theming tokens, so matching a design system's table needs no selector overrides: `--a11y-table-cell-padding-block`
  and `-inline` (the group indentation and the edit field follow), `--a11y-table-line-height`, `--a11y-table-radius` for
  the grouping and facet boxes and the edit field, and `--a11y-table-focus-width` and `-offset` for the focus ring. The
  stylesheet draws no padding or focus value outside the registry, which the README now lists with defaults.

## 3.0.0-alpha.2

### Patch Changes

- [#163](https://github.com/jpdevries/eureka/pull/163) [`d54d69d`](https://github.com/jpdevries/eureka/commit/d54d69dedcce4c93176aa501ccd05af4d5f51157) Thanks [@jpdevries](https://github.com/jpdevries)! - `@markuptips/eureka-data-grid` joins Eureka 3: `<a11y-table>`, an accessible,
  progressively enhanced data grid. It enhances a server-rendered `<table>`
  in place with sorting, a text filter, per-column facets, grouping with
  aggregates, pagination, a WAI-ARIA grid mode with keyboard editing and
  selection, a treegrid for grouped rows, a "frame" layout, and display-only
  redacted columns whose values never reach the browser. The server-side
  rendering functions and the URL query protocol are the same code the
  element runs, so every page works without JavaScript. Two engines sit
  behind one seam: the built-in one, and one on `@tanstack/table-core` 9
  loaded only when `engine="tanstack"` is asked for.

- [#165](https://github.com/jpdevries/eureka/pull/165) [`5f2860e`](https://github.com/jpdevries/eureka/commit/5f2860e4fa450bece0eb8a87e7b55dda17551ae7) Thanks [@jpdevries](https://github.com/jpdevries)! - Language-aware columns in `<a11y-table>`: a column's `data-lang` is written as `lang` on its cells (and a row may
  override it per cell), `data-sort-by` names another column whose values order this one (a kana reading for kanji
  names, in that column's own collation), `data-hidden` keeps a column parsed, searchable and sortable but never drawn,
  and `data-ruby` shows another column's text as a `<ruby>` reading under the cell. Group rows order and label by the
  reading too, and editing a ruby cell edits the base text alone. The demo's `?ja=1` adds Japanese names.
