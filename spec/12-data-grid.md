# 12. Data grid

Status: draft, seeded from `@markuptips/eureka-data-grid` 3.0.0-alpha.2 and the
`<a11y-table>` reference implementation. The grid is a component of its own:
a host may use it with or without the media browser, and the media browser
plans to use it for the table layout and for sheets beside media files
(`packages/data-grid/PROPOSAL-csvw-sheets.md`).

The contract is stated in terms of the HTML a server renders and the URL
that names every state, then of the behaviour an enhancing script adds on
top of that HTML. A host that renders the table from another back end, or
from its own templates, conforms by producing this HTML and speaking this
URL protocol; the enhancing script then works on it unchanged. The
conformance suite (`conformance/tests/grid/`) is pointed at a page and
asserts these requirements against it, with JavaScript disabled and
enabled.

Requirement ids are `GRID-nn`. Ranges: 01–09 levels, 10–29 the HTML
contract, 30–39 the URL protocol, 40–44 rows and views as JSON, 45–49
redaction, 50–59 cell types, the selection column and detail rows, 60–69 the enhanced behaviour, 70–79 grid
mode, 80–84 languages, 90–94 theming.

## 1. Levels

- **GRID-01** Level 0 is the server-rendered page: a `<table>` with sort
  links, a filter form, pagination links and a page-size form, every
  state a URL (§3). It MUST work with no CSS and no script.
- **GRID-02** Level 1 is Level 0 enhanced in place by the element
  (`<a11y-table>` around the Level 0 markup): the same DOM, with the links
  and forms taking effect without a round trip and the URL kept current
  (§6). A Level 1 page MUST be a conforming Level 0 page first.
- **GRID-03** Grid mode is Level 1 with the `interactive` attribute: the
  WAI-ARIA grid (or treegrid) pattern on the same table, one tab stop,
  optional editing and selection (§7).
- **GRID-04** A page MAY hold several grids. Each one that shares the URL
  with another MUST have a name (GRID-33), so their parameters and control
  ids are distinct.

## 2. The HTML contract

The reference markup is what `renderTable`, `renderFilterForm` and
`renderPagination` in `@markuptips/eureka-data-grid/render` produce. Where a
requirement names a class, the class is a hook for CSS and for the element;
the conformance suite locates controls by role and name except for the
attributes listed here, which are the contract.

### The table

- **GRID-10** The grid is a `<table>` with a `<caption>`. The caption
  carries the table's title and, in a `.a11y-table__summary` span, a count
  sentence: "{n} rows", or "{m} of {n} rows match “{q}”" (and "the field
  filters", or "and the field filters") when filtered, so the number of
  rows shown is readable from the caption at every level.
- **GRID-11** Every column has a `<th scope="col">` in the one header row
  with `data-column="{id}"` and `data-type` in `text | number | date |
  datetime | link | actions | redacted` (`text` MAY be omitted on the
  type but MUST NOT be omitted on the attribute). The header's text
  content, outside any control, is the column's label. The selection
  column's header (GRID-58) is not a column: it carries `data-select`
  and no `data-column`.
- **GRID-12** A header cell declares what the column can do through
  boolean `data-*` attributes: `data-sortable`, `data-editable`,
  `data-groupable`; and through valued ones: `data-aggregate` (`count |
  sum | min | max | uniqueCount`), `data-facet` (`values | range`),
  `data-lang` (BCP 47), `data-sort-by` and `data-ruby` (another column's
  id), `data-time-zone` (an IANA zone, `datetime` columns), `data-context`
  (a column id, `actions` columns). A `data-hidden` column also carries
  the `hidden` attribute and renders no body cells (GRID-83).
- **GRID-13** A sortable column's header holds its sort control: at Level
  0 an `<a href rel="nofollow">` to the URL that sorts by it (ascending,
  or descending when it is already sorted ascending), with the label as
  the link text. The header of the sorted column carries
  `aria-sort="ascending|descending"`; no other header carries `aria-sort`.
  A column that cannot be sorted (not sortable, `redacted`, `actions`,
  hidden) has no sort control.
- **GRID-14** Every body row is a `<tr data-id="{row id}">`; every body
  cell is a `<td data-column="{id}">` in header order, one per drawn
  column, after the selection cell when the table has one (GRID-58).
  Row ids are unique within the table.
- **GRID-15** A `number`, `date` or `datetime` cell carries the machine
  value in `data-value` (a number; `YYYY-MM-DD`; an ISO instant) and the
  formatted value as its text. A `date` or `datetime` cell's text is
  inside `<time datetime="{the same value}">`. A `text` or `link` cell
  carries no `data-value`; its text is its value.
- **GRID-16** When the table shows one page of a larger set, or holds
  only a window of its rows (GRID-69), it carries `aria-rowcount` (the
  rows across every page, plus one for the header) and every row
  `aria-rowindex` (its 1-based position in that set, plus one). A table
  that holds every row carries neither.
- **GRID-17** A grouped table's group rows are `<tr data-id="{group
  key}" data-group data-expanded="true|false" data-depth="{0..}">` with
  the class `a11y-table__group`. Their first drawn data cell (after an
  empty selection cell, GRID-58) is a `<th scope="row">` holding the toggle control (a link at Level 0, with
  `aria-expanded`; a button when enhanced) whose text is the group's
  value (or "(blank)"), followed by a `.a11y-table__count` with "{n}
  rows". The grouping columns show their value down to the row's own
  level; other columns show their aggregate, or nothing. Rows inside a
  group carry `data-depth` for their level. Nesting is at most three
  levels.
- **GRID-18** A redacted column's cells (GRID-45) and an actions column's
  cells (GRID-55) follow their own rules; every other `data-*` attribute
  on a cell is reserved.

### The controls

- **GRID-20** The filter is a `<form method="get" class="a11y-table__filter"
  role="search">` whose action is the page. When a `link` column follows
  the grid's own-tab setting (GRID-57), the form holds, before the other
  controls, `<p class="a11y-table__tabs">` with a hidden input named
  `tabs` of value `0` followed by a checkbox of the same name and value
  `1`, id `…tabs`, labelled "Open links in their own tab", checked when
  the setting is on. It holds a labelled
  `<input type="search">` named `q` (prefixed, GRID-33) with the current
  filter as its value, a submit button, and as hidden inputs every other
  parameter of the current state except `page` (and except the group and
  field parameters when the form carries those controls itself), so a
  submission keeps the sort, the page size and the expansion and goes
  back to page 1. With a name, the form's accessible name is "{name}
  filter"; without, the search landmark may be unnamed.
- **GRID-21** When any column is groupable, the filter form carries a
  `<fieldset class="a11y-table__groupby">` with one labelled `<select
  name="g">` per level in use plus one more (at most three), each
  offering "None" or "No further grouping" and the groupable columns not
  already used at another level. When grouped it also offers "Expand all"
  and "Collapse all" (links at Level 0).
- **GRID-22** When any column has a facet, the filter form carries a
  `<fieldset class="a11y-table__facets">` with, per faceted column, a
  labelled control: for `values`, a `<select name="f.{id}">` whose options
  are the column's distinct values with their counts among the rows
  passing every other filter ("(blank)" for the empty value, and the
  current value with "(0)" when no row has it); for `range`, two labelled
  inputs `f.{id}.min` and `f.{id}.max` of type `number` (number columns),
  `date` (date columns) or `datetime-local` (datetime columns, in the
  column's zone, GRID-52), with the facet's extremes as placeholders.
- **GRID-23** Pagination is a `<nav class="a11y-table__pagination">` with
  the accessible name "Pagination" (or "{name} pagination"), holding
  "Previous page" and "Next page" (links with `rel="prev"`/`rel="next"`
  at Level 0; `<span aria-disabled="true">` when there is no such page)
  around "Page {p} of {n}", followed by a `<form method="get"
  class="a11y-table__size">` with a labelled `<select name="size">`
  offering 25, 50, 100, 250 and "All" (or the host's `pageSizes`, 0 for
  "All"), always including the current size so the select says what is
  shown, a submit button, and the rest of the state as hidden inputs
  except `page`.
- **GRID-24** Every control's `id` is prefixed `a11y-table-` (or
  `{name}-`): `…filter`, `…size`, `…g1`, `…g2`, `…g3`, `…f-{column}`,
  `…f-{column}-min` and `…-max`. Labels reference controls by these ids
  and MUST resolve to a control inside the same grid.
- **GRID-25** Every link of the protocol (sort, toggle, pagination,
  expand all, collapse all) carries `rel="nofollow"`, since each is one
  of many views of the same resource.

### The rows block

- **GRID-26** A Level 1 page MAY carry the table's rows as JSON in
  `<script type="application/json" data-rows>` inside the element,
  shaped as GRID-40, so the element has every row and not only the page
  drawn. Without it the element reads the rows from the table (GRID-61)
  and knows only those; a page whose table does not hold every row
  SHOULD carry the block or set `src` (GRID-62).
- **GRID-26a** With `src`, a page MAY carry the first view as JSON in
  `<script type="application/json" data-view>` inside the element: a view
  (GRID-41) whose `rows` MAY be left out (the table's rows then stand for
  them) and which MAY add `count`. The element hydrates from it without a
  request (GRID-62a). The rows, when present, MUST already be redacted
  (GRID-42). `renderViewBlock(view, { rows?, count? })` renders it.

- **GRID-27** The head MAY be a filter panel beside the table (`panel` on
  the element, `.a11y-table--panel` on the wrapper): the `.a11y-table__head`
  then carries `id="{prefix}panel"` and is preceded by `<p
  class="a11y-table__panelbar">` holding the toggle,
  `class="a11y-table__paneltoggle"`, text "Filters" (or the renderer's
  `label`), with `aria-expanded` and `aria-controls` naming the head: at
  Level 0 an `<a href rel="nofollow">` to the URL with `panel` toggled
  (GRID-30), enhanced a `<button type="button" data-panel>` with the same
  content and classes. With an `icon` (SVG markup, or the id of a symbol
  in a sprite on the page, drawn as `<svg><use href="#{id}">`) the toggle
  adds the class `a11y-table__paneltoggle--icon`, draws the icon in a
  `<span class="a11y-table__panelicon" aria-hidden="true">` and the label
  as visually hidden text, drops the marker, is at least 24 by 24 CSS
  pixels, and shows the open state by a filled background (an outline
  under forced colours). The icon's own paint stands: an `<svg>` with no
  `fill` attribute is filled with the current colour, one that says
  `fill="none"` and strokes its paths stays an outline. While collapsed the head is `hidden`. The panel adds no landmark of its own: the filter form inside
  it is the search landmark (GRID-20). Enhanced, the toggle hides or shows
  the head in place, writes `panel` to the URL, announces "Filters
  hidden." or "Filters shown.", and remembers the state for the session in
  `sessionStorage` (per grid name, else per page path); the remembered
  state is applied after the first render, and only when the URL does not
  say, so a hydrating host sees the server's markup first. With a panel
  the live region (GRID-65) sits before the table's scroller rather than
  after the form, so it is never inside the hidden head. In the layout
  the toggle's row is the table's first row (the scroller spans it, so no
  empty strip sits above the table while nothing is announced), the
  status region is drawn under the table and the foot under that, and the
  panel bar sits at the start of its area, so a toggle whose cell spans
  the column's height keeps its place when the panel collapses. Below
  48em wide the panel stacks above the table (GRID-94).
- **GRID-27a** With `panel="drawer"`, enhanced, while the viewport is
  below the frame's release point (48em wide or 34em tall, GRID-94) the
  head is a modal drawer instead of stacking: the element sets
  `data-drawer` on itself (`closed` or `open`), the toggle carries
  `aria-haspopup="dialog"`, and the drawer starts closed on a narrow load
  and whenever the viewport narrows, whatever `panel` says, so the page
  never opens a modal on its own. Open, the head is `role="dialog"`
  `aria-modal="true"`, named by a heading the element adds in a
  `.a11y-table__drawerbar` at its start (`.a11y-table__drawertitle`, the
  toggle's label) beside a Close button (`.a11y-table__drawerclose`); it is
  fixed to the start edge over a scrim (`.a11y-table__scrim`, a sibling
  before the head); everything outside the head is `inert` except the
  status region (GRID-65), so announcements still reach a screen reader
  (WCAG 4.1.3), and the scrim; focus moves to Close when it opens.
  Escape, Close or a click on the scrim closes it and returns focus to
  the toggle (2.4.3); `aria-expanded` on the toggle shows the drawer's
  state while it is one. The drawer's state is never written to the URL
  or remembered: `panel` is the wide layout's, and when the viewport
  widens the drawer closes and the panel shows as `panel` says. The
  drawer slides in (not under `prefers-reduced-motion: reduce`) and keeps
  a visible edge under forced colours. Without script, and at Level 0,
  the panel stacks above the table as `panel` does.

## 3. The URL protocol

- **GRID-30** The state of a grid is its page's query string, read by the
  server and by the element alike: `sort` and `dir` (`ascending |
  descending`); `q` (the search, GRID-36); `f.{column}` (the exact value for a `values` facet,
  `{min}..{max}` for a range, either side possibly empty; a form sends
  `f.{column}.min` and `.max` instead, and a server MUST read both forms);
  `g` repeated per grouping level in order; `x` repeated per expanded
  group key, or `x=*` for all; `page` (1-based); `size` (a number, or
  `all`); `tabs` (`1` or `0`, the own-tab setting, GRID-57; the last
  value counts, since the form sends a `0` then the checkbox's `1`); `d`
  repeated per row whose detail row is shown (GRID-59); `panel` (`0`
  while the filter panel is collapsed, GRID-27).
- **GRID-31** A parameter that names an unknown column, a column that
  cannot do the thing (sort a non-sortable, group a redacted or actions
  column, filter a column without a facet), an unknown direction or an
  invalid number is ignored, never an error. A page beyond the last is
  clamped to the last.
- **GRID-32** Written URLs omit defaults: no `sort` when unsorted, no
  `page` for page 1, no `size` for the default page size, no `x` when
  nothing is expanded, no `tabs` when the setting equals the host's
  default, no `panel` while the panel is open. Parameters outside the protocol are kept as they
  are, so a host's own parameters survive every link and form.
- **GRID-33** A named grid (`<a11y-table name="orders">`, or the same
  name given to the render functions) prefixes every parameter with
  `{name}.` (`orders.sort`, `orders.f.status`) and reads only those; its
  control ids are prefixed `{name}-`. Two named grids on one page keep
  separate state in one URL, and a link or form of one leaves the
  other's parameters as they are.
- **GRID-34** A group key is `{column}:{value}` per level joined with
  `>`, the values percent-encoded (`country:France>status:active`), so
  `>` and `:` in data cannot split a key. A blank value is the empty
  string.
- **GRID-36** `q` is read as search terms: whitespace-separated, double
  quotes grouping words and removed. A term `column:value`, or
  `-column:value` to exclude, whose key is a searchable column's id or
  label (case-insensitively; never a redacted or actions column) narrows
  that column: exact, case-insensitive for a column with a `values`
  facet; substring for text and links; equal or a `min..max` range for
  numbers; a prefix of the day, or of the wall-clock time in the column's
  zone, or a `min..max` range read as the range facet reads it, for
  dates and datetimes. Any other term must occur, case-insensitively, in
  the row's searchable cells joined. A key that names no searchable column
  is plain text. The filter input SHOULD be described (`aria-describedby`)
  by a hint stating the syntax, `.a11y-table__hint`, whose examples name
  only columns the grid has. Its `placeholder`, when it has one, is a
  literal query that works as typed (no "e.g."): by default the hint's
  first example; the host's `placeholder` option sets or removes it, or
  joins more of the examples (`{ examples: 2, maxLength: 32 }`: in the
  hint's order while the text fits, the first always).
- **GRID-35** A `range` filter on a `datetime` column reads each bound as
  an ISO instant when it carries an offset, else as wall-clock time in the
  column's zone (`2026-03-01T23:30`); a date alone as the upper bound
  means the end of that day in the zone (GRID-52).

## 4. Rows and views as JSON

Normative shapes are in [`schema/grid.json`](schema/grid.json)
(`$defs`: `column`, `row`, `action`, `query`, `view`), validated by
`conformance/validate-schemas.mjs`.

- **GRID-40** A row is `{ id, cells, display?, lang?, links?, actions?,
  detail?, group?, tree? }`: `cells` maps column ids to a string, a number or
  `null` (an ISO date or instant for the temporal types); `display` the
  text of a redacted column's cell; `lang` a cell's language where it
  differs from its column's; `links` a `link` column's href; `actions`
  an `actions` column's forms; `detail` the row's detail as markup
  (GRID-59); `group` and `tree` are present on group
  rows and in grouped views (schema).
- **GRID-41** A view is `{ rows, total, visible, pageCount, page, start,
  groupKeys?, facets? }` (schema). A server answering the element's `src`
  requests MUST return one, read from the same URL protocol (GRID-30)
  plus `facets=1` when facets are wanted, and MAY add `count` for the
  size of the whole table.
- **GRID-42** Rows sent to the browser MUST already be redacted
  (GRID-46); the element drops a redacted value that arrives anyway.

## 5. Redaction

- **GRID-45** A `redacted` column's cells show the server's display text
  and carry no `data-value`. The cell has no value in the browser: not in
  `data-value`, not in the rows block, not in a view.
- **GRID-46** In JSON the column has no key in `cells`; its text travels
  as `display[column]`.
- **GRID-47** A redacted column is never sortable, searchable,
  groupable, aggregated, faceted or editable, whatever other attributes
  its header carries: the header renders no sort control; `sort`, `g` and
  `f.{column}` naming it are ignored (GRID-31); no group-by or facet
  control offers it; the text filter never matches its value or its
  display text; group rows show an empty cell for it.
- **GRID-48** The element never stores a redacted value: one that arrives
  in the rows block or in a view is deleted before anything reads it,
  with one console warning. No event or property of the element carries
  it.
- **GRID-49** There is no client-side reveal. Display text SHOULD be
  words ("Ending 4821", "Hidden"), not symbol characters.

## 6. Cell types, the selection column and detail rows

- **GRID-50** `date` is a calendar day, `YYYY-MM-DD`, formatted for the
  locale with no time and no zone, compared as a day.
- **GRID-51** `datetime` is an instant (ISO 8601 with an offset or `Z`).
  It is shown in the column's zone, named in the header's
  `data-time-zone` (the server's renderer MUST write one, UTC when the
  column names none; the element's `time-zone` attribute, else the
  browser's zone, fills a hand-written header without one), with the
  zone's short name in the text ("Mar 1, 2026, 11:30 PM PST"), and
  sorted, aggregated (`min`, `max`) and compared by the instant.
- **GRID-51a** A `date` or `datetime` column MAY carry `format`:
  `Intl.DateTimeFormat` options for the visible text (`{ dateStyle:
  'medium' }` gives "Dec 12, 2026" where a dense queue has no room for
  the time), written to the header as `data-format` (JSON) so the element
  formats the rows it draws the same way; the zone stays the column's, so
  an evening in Los Angeles is not the next day's date elsewhere. The
  full form, the text without `format`, stays with the cell: visually
  hidden after the short text, in parentheses (`<span
  class="visually-hidden a11y-table__full"> ({full})</span>`), so a
  screen reader hears "Dec 12, 2026 (Dec 12, 2026, 7:30 AM PST)"; as the
  `<time>`'s `title`, for a pointer; and shown in place on the focused
  cell in grid mode, so a sighted keyboard user reaches it too. A
  `format` whose text equals the full form adds nothing. `data-value`
  keeps the instant: sorting, search, facets and range filters work on it
  as before, group aggregates use the same `format`, and an edit (GRID-73)
  opens with the full form so the time is not lost. Formatters are cached
  per locale, zone and `format`; options the engine rejects fall back to
  the value's own text.
- **GRID-52** A `datetime` range facet's inputs are `datetime-local`,
  whose values are wall-clock times in the column's zone, read as GRID-35.
  An edit typed without an offset is read in the column's zone.
- **GRID-53** `link`: the cell's text is its value (sorted, searched,
  grouped and faceted as text) and the cell content is `<a href="{row.links[column]}">{text}</a>`;
  without an href, the text alone. A link column is never editable.
- **GRID-57** A `link` column's links open in their own tab when the
  column's `newTab` is `true` or `'blank'`, or when it is unset and the
  grid's own-tab setting is on (the `tabs` parameter, defaulting to the
  host's choice: the element's `new-tabs` attribute, the renderer's
  `defaults`). Such a link carries `target="_{href}"`, the href itself
  behind an underscore (`_/orders/exc-0012/`): the destination is the
  identity, never a row's id or position, so a second activation returns
  to that document's tab whatever has been refetched since, and the
  underscore keeps the name apart from a host's own window names. A
  column with `newTab` `'blank'` uses `_blank` instead, a fresh tab on
  every activation. Its text ends with " (opens in its own tab)",
  visually hidden; with `'blank'`, " (opens in a new tab)", since that
  is what happens. A column with `newTab` false never opens its own tab.
  The header carries a set `newTab` as `data-new-tab`
  (`true | blank | false`). Enhanced, a change of the setting repaints
  the link cells that follow it in place.
- **GRID-54** `actions`: the column has no value and is never sortable,
  searchable, groupable, faceted, aggregated or editable. Its header has
  no sort control and MAY carry `data-context` naming the column whose
  text names the row.
- **GRID-55** An actions cell carries the class `a11y-table__actions`
  and, per action, `<form method="post|get" action="{url}"
  class="a11y-table__action">` holding one `<input type="hidden">` per
  field and a `<button type="submit">` whose accessible name is the
  action's label followed by the row's name from the context column (or
  the first drawn column), the latter visually hidden: "Resolve
  EXC-0004". A POST action MUST work at Level 0. The form carries what
  the element needs to enhance it: `data-keys="{chords}"` (the action's
  shortcuts, space-separated, GRID-56c), `data-primary` on the row's
  primary action, and the class `dangerous` on the button of a
  destructive one (coloured with `--a11y-table-danger`).
- **GRID-56** When the element enhances an actions cell, submitting a
  form dispatches a cancelable `a11y-table-action` event (`{ rowId,
  columnId, label, action, method, fields, keys?, primary?, dangerous?
  }`); the form submits unless the host cancels the event. A shortcut,
  a menu item and the primary action run an action the same way, through
  its form.
- **GRID-56a** Enhanced, an actions cell's forms sit in a `<div
  class="a11y-table__toolbar" role="toolbar" aria-label="Actions for
  {row}">` (the row named as in GRID-55), followed by a menu button
  `<button type="button" class="a11y-table__menubutton"
  aria-haspopup="menu" aria-expanded>` named "Actions for {row}" through
  visually hidden text, unless the element has `menu-button="none"`
  (the menu then opens from the context menu and the keys alone,
  GRID-56b; the attribute MAY change at runtime). In table mode the toolbar is one tab stop
  (roving `tabindex`: Right and Left Arrow move between its controls and
  wrap, Home and End go to the ends); in grid mode every control is
  `tabindex="-1"` and reached from the cell (GRID-71, GRID-72). The
  toolbar is shown (opacity) while the pointer or focus is on its row and
  on the grid's current row, and stays in the layout otherwise, so Tab
  still reaches it and nothing is obscured (WCAG 1.4.13: no timer, it
  stays while the pointer or focus is on the row; hover is never the only
  route). Rows the element draws get the same toolbar. With
  `actions="focus"` (GRID-56e) hovering shows nothing on a device whose
  pointer hovers and is fine.
- **GRID-56b** The element holds one `<div class="a11y-table__menu"
  id="{prefix}menu" popover="manual" role="menu">` with `aria-label`
  "Actions for {row}", filled from the row it opens on with one `<button
  type="button" role="menuitem" tabindex="-1">` per action (its label,
  `aria-keyshortcuts` and hint, the class `dangerous`). It opens on
  `contextmenu` over a data row with actions (at the pointer; in grid
  mode the cell under the pointer becomes current), on Shift+F10 or the
  Menu key while focus is in such a row (under the row's start), and on
  the menu button (hanging from its end edge, `aria-expanded="true"`
  while open); it is kept inside the viewport. The first item takes
  focus; Down and Up Arrow move and wrap, Home and End go to the ends, a
  printable key moves to the next item starting with it, Escape and Tab
  close it and return focus (to the cell in grid mode, to the toolbar's
  tab stop in table mode, to the menu button when it opened the menu),
  an item closes it, returns focus and then runs its action, and a
  pointer down outside, a resize or the row leaving the table closes it.
  Nothing opens from a text field. Without popover support the menu is
  not offered; the toolbar still is. While it is open the row carries
  `data-menu="open"` and `data-menu-from`: `pointer` (the context menu),
  `keyboard` (Shift+F10, the Menu key) or `button`.
- **GRID-56c** An action's `keys` are chords ("Alt+Shift+P": `Ctrl`,
  `Alt`, `Shift`, `Meta` and a key; letters and digits match by physical
  key). While focus is in a data row and not in a text field, a chord
  runs that row's action and nothing else's (05 KEY-A3); the action's
  controls carry `aria-keyshortcuts` with every chord and a `<kbd
  class="a11y-table__kbd" aria-hidden="true">` hint with the first
  ("⌥⇧P" on a Mac, "Alt+Shift+P" elsewhere; the name stays the verb). The
  row's `primary` action runs on Enter on one of its cells in grid mode
  when the cell has no control and is not editable (GRID-72), and on a
  double click on the row away from its controls and from an editable
  cell. At Level 0 none of this exists: the forms are visible and
  post.
- **GRID-56d** With `rows` (and without `interactive`, which keeps its cell
  model, GRID-70), the rows work as the media browser's listing (02
  HTML-60, HTML-63, HTML-64; 05 KEY-B1, KEY-B2). The table carries
  `role="grid"` (`aria-multiselectable` with several selectable rows) and
  `aria-describedby` naming a visually hidden one-sentence usage note
  ("Use the up and down arrow keys to move between rows, Home and End for
  the first and last, the right arrow key for a row's controls and
  actions, and Escape to return to the row.", with sentences for the
  primary action, the menu, selection, groups and details where the table
  has them). Every body row is `role="row"` with `role="gridcell"` (or
  `rowheader`) cells and the header's cells `role="columnheader"`, since
  the layout below changes their `display` and WebKit drops the implicit
  table roles with it; every body row carries `aria-label`, its name: the
  context column's text (the actions column's `context`, else the
  selection's, else the detail's, else the first drawn column; "EXC-0004"),
  a group row's label and count, "Details for {row}" for a detail row;
  data rows carry `aria-selected` when selectable. The rows are one tab
  stop with a roving `tabindex`: the current row `0`, every other row and
  every control inside the body `-1` except one control in the current
  row (the one last used, else the first), so the listing costs two stops
  however many rows and actions it has. On a row: Down and Up Arrow move
  to the adjacent row (the detail row under a row whose detail is shown
  is a row of its own), Home and End to the first and last, Page Down and
  Page Up by a page (GRID-94a; from a control in the row too); Right Arrow enters the row's controls (its
  checkbox, detail toggle, links, action buttons and menu button, in
  order; on a collapsed group row it expands the group instead, and Left
  Arrow collapses an expanded one); Enter runs the row's primary action
  (GRID-56c), or on a data row without one follows the row's link (its
  context column's, else the only link among its cells, the actions cell
  apart) with the link's `target`, a modified Enter left to the browser,
  or toggles a group row; Space selects a data row (GRID-58) or
  toggles a group row; Shift+F10, the Menu key and the action shortcuts
  work as in GRID-56b and GRID-56c, and the menu returns focus to the row
  or the control it opened from. On a control: Right and Left Arrow move
  along the row's controls (Right wraps; Left on the first returns to the
  row), Home and End to the first and last, Down and Up Arrow to the
  adjacent row, Escape to the row. Focus landing in a row by any means
  (a click, Shift+Tab) makes it current. After a change removes the
  current row, the first row takes the stop. In the stylesheet, under
  `@supports (grid-template-columns: subgrid)`, the enhanced table is a
  grid of `--a11y-table-rows-columns` (default `repeat(n, auto)`, `n` the
  drawn columns without the actions column, set by the element as
  `--_a11y-cols`), each row group and row a subgrid, every actions cell
  the row's last line spanning it, drawn only while the pointer or focus
  is on the row or its menu is open (persistent while they are, never on
  a timer: WCAG 1.4.13), the Actions header visually hidden, and in the frame the
  header row group stuck as one. At Level 0 nothing changes: a plain
  table with every action visible, as GRID-55 says.
- **GRID-56e** With `actions="focus"`, under `@media (hover: hover) and
  (pointer: fine)` hovering a row shows neither its toolbar nor, in rows
  mode, its actions line, and the faded toolbar takes no pointer events,
  so nothing invisible can be pressed; a touch screen keeps the hover
  trigger, since a tap is how it reaches them. The toolbar is shown while
  focus is in it and on the grid's current row; the actions line is drawn
  while the row holds keyboard focus, while a control in it has focus, and
  while a menu the keyboard or the menu button opened is open (a
  right-clicked one is the pointer's route and draws nothing). The element
  marks a body row `data-focus="keyboard"` in rows mode while it or one of
  its controls has keyboard focus (focus that arrives `:focus-visible`, or
  a key pressed in the row), and drops the mark when focus leaves the row;
  a move within the row keeps it, since a rule on `:focus` alone lets go
  between the blur and the next focus, and Chromium then finds the next
  control hidden and drops focus on the body. In either mode a focus move
  the element makes within a row (the arrow keys, Home and End, Enter into
  a cell's control, the menu's return) that does not land because the
  host's stylesheet keeps the control from being focusable falls back to
  the row in rows mode, the current cell in grid mode or the toolbar's
  first drawn control in table mode, and focus that leaves a control for
  nowhere because the control stopped being drawn comes back the same way,
  so a keyboard user is never dropped out of the grid (2.1.1, 2.4.3). A
  click elsewhere or the window losing focus leaves a drawn control and is
  left alone.
- **GRID-58** A table MAY have a selection column, first in every row,
  so rows can be chosen and submitted with a host's form at Level 0. Its
  header is `<th scope="col" class="a11y-table__select"
  data-select="{name}">` with no `data-column`, carrying
  `data-select-form="{form id}"` and `data-select-context="{column id}"`
  when those are set, and the visually hidden text "Select". Every data
  row starts with `<td class="a11y-table__select">` holding a `<label>`
  around `<input type="checkbox" name="{name}" value="{row id}">` (with
  `form="{form id}"` when set, `checked` when the row is rendered
  selected) and the visually hidden text "Select {row}", the row named by
  the context column's text, else the first drawn column's, else its id.
  A group row's selection cell is empty. The selection column is never
  sorted, searched, grouped or faceted. Enhanced, the checked boxes are
  the element's selection at hydration; the selection and the boxes stay
  one thing (Space and a modified click check or uncheck the box, a box
  changed by hand selects or deselects the row, `a11y-table-select` fires
  either way); the column implies `selectable` and `multiselect`
  (GRID-67, GRID-70); and on the host form's `formdata` the element adds
  every selected row id whose checkbox is not in the document, so a row
  selected and then filtered or paged out is still submitted. Without
  script a selection does not outlive the page.
- **GRID-59** A row MAY carry a `detail`: markup the server rendered,
  shown in a detail row under the row while the row's id is among the
  `d` parameters (GRID-30). Such a row's first drawn data cell starts
  with the toggle, `class="a11y-table__disclose"`, carrying
  `aria-expanded` and `aria-controls="{detail row id}"` and the visually
  hidden name "Details for {row}" (the row named by the renderer's
  `detail.context` column, written on the table as
  `data-detail-context`, else the first drawn column, else its id): at
  Level 0 an `<a href rel="nofollow">` to the URL with the row's `d`
  toggled, enhanced a `<button type="button" data-detail="{row id}">`.
  The detail row is `<tr class="a11y-table__detail" id="{prefix}d-{row
  id}" data-detail-of="{row id}">` (the id with characters outside
  `[\w.-]` escaped; `data-depth` as its row's) right after its row,
  holding one `<td colspan>` across every drawn column and the selection
  column, whose content is the detail markup. Group rows have no detail.
  Enhanced, a toggle redraws the same view in place (no new query), keeps
  focus on the toggle (on the current cell in grid mode), announces
  "Details for {row} shown." or "hidden.", writes `d` to the URL and
  dispatches `a11y-table-detail` (`{ rowId, open }`); `updateRow`
  accepts `detail`, so a detail may be fetched when first opened. In grid
  mode the detail cell is reached with Down Arrow from its row (Up from
  the row below), Up Arrow returns to the row in the same column, Down
  goes on to the next row, Home, End and the Page keys act as from the
  row, and Enter focuses the first control inside it. Windowed, a detail
  row is drawn with its row and measured as part of its block.

## 7. The enhanced behaviour

- **GRID-60** The element enhances the Level 0 markup it contains and
  nothing else: the server's rows stay the row nodes (sorting reorders
  them, filtering and paging detach and reattach them); only rows the
  server never sent are created, with the same markup. When it has
  hydrated it sets `data-ready="{engine name}"` on itself and resolves
  its `ready` promise; `ready` exists only once the element is defined.
- **GRID-61** Without a rows block or `src`, the element reads its rows
  from the table: the `data-value`, the text (the base of a `<ruby>`
  without its reading), the cell's `lang`, a link's href, an actions
  cell's forms (label without the hidden context, action, method, hidden
  fields) and a redacted cell's text as `display`.
- **GRID-62** With `src`, the element fetches a view (GRID-41) for every
  change from that URL with the protocol parameters (and `facets=1` when
  it shows facet controls) and holds one page at a time. A parameter the
  query names replaces the URL's own, with every value of a repeated one
  (`g`, `x`, `d`); the URL's other parameters stay (through alpha.17 one
  value of each reached the server, so a second group level regrouped the
  rows by itself and a second expanded group collapsed on load).
- **GRID-62a** With `src`, hydrating asks the server for nothing it
  already drew: the first view is the markup's. From a view block
  (GRID-26a) the element takes the counts, the facets and, when the block
  holds them, the rows; without one it takes the rows it read from the
  table (GRID-61), the counts from `aria-rowcount` and the first row's
  `aria-rowindex`, and leaves the facet controls with the counts the
  server drew. The first request is made on the first change of query.
  A view the markup cannot carry (a grouped view whose rows are not in a
  block: the group rows are not readable from the table) is fetched at
  hydration as before, as is every first view when the element says
  `src-hydrate="fetch"`. A row node without a recorded row (the server's
  own markup for the row) records the first row the server sends for it
  and is not repainted, so the first fetched view repaints only rows that
  changed after that; through 3.0.0-alpha.11 every `src` page fetched
  its first view and redrew.
- **GRID-63** Sort links become `<button type="button">`s with the same
  text; group toggles become buttons with `aria-expanded`; the filter
  applies on every keystroke and on submit; the group-by selects, the
  facet controls and the page-size select apply on change (their submit
  buttons are removed); pagination links become buttons that carry
  `aria-disabled="true"` at the ends. No control navigates.
- **GRID-64** After every change the element writes the state to the URL
  with `history.replaceState` (GRID-32; prefixed for a named grid, every
  other parameter kept as it currently is), updates the caption's count
  sentence, `aria-sort`, `aria-rowcount` and `aria-rowindex`, and redraws
  the group-by and facet controls (keeping focus and the caret where they
  were).
- **GRID-65** The element creates one `role="status"` live region
  (`.a11y-table__status`, right after the filter form; before the table's
  scroller with a filter panel, GRID-27) and announces the
  result of every change: the sort ("Sorted by Amount, descending."), the
  grouping ("Grouped by Country, then Status: 23 groups."), the count
  sentence and the page ("Page 2 of 20."); a toggle announces "{group}
  expanded, {n} rows." or "collapsed".
- **GRID-66** The element dispatches, bubbling: `a11y-table-view` after
  every render (`{ query, total, visible, page, pageCount, rows, drawn }`),
  `a11y-table-change` after an edit (`{ rowId, columnId, value, previous
  }`), `a11y-table-select` when the selection changes (`{ selected }`),
  `a11y-table-detail` when a detail is shown or hidden (`{ rowId, open }`,
  GRID-59) and `a11y-table-action` (GRID-56). It exposes `query`, `view`,
  `selected`, `engineName` and `ready`.
- **GRID-68** Methods: `updateRow(id, { cells?, links?, actions?, display?,
  lang?, detail? })` replaces those parts of a row the grid has, tells the engine,
  and repaints the row's node in place with the contract markup (never
  taking a redacted column's value, only its display text), returning
  `false` for an unknown row; the row keeps its place until the next
  query. `refresh()` runs the current query again and redraws: with
  `src` a fresh fetch, in which a row the server sends with changed data
  is repainted in its existing node.
- **GRID-67** Attributes: `name` (GRID-33), `page-size`, `count`, `src`,
  `src-hydrate` (`fetch`, GRID-62a), `engine`, `locale` (default: the
  document's `lang`), `time-zone`, `interactive`, `editable`,
  `selectable`, `multiselect` (both implied by a selection column,
  GRID-58), `page-step`, `frame`, `panel` (GRID-27; `drawer`, GRID-27a),
  `new-tabs` (GRID-57), `windowing` (GRID-69; `windowing="src"`,
  GRID-69a), `page-sizes` (`10,20,50,all`:
  the element's own "Rows per page" options, replacing the server's; the
  current size is always among them), `actions` (`focus`, GRID-56e),
  `menu-button` (`none`, GRID-56a). `interactive` and `menu-button` MAY
  change at runtime.
- **GRID-69** With `windowing` (a threshold, default 300), a view with
  more rows than the threshold is windowed after the media browser's
  10 PERF-12b..d: the rows are cut into fixed blocks, the DOM holds the
  blocks within one viewport of what is in view plus the current cell's
  block and its neighbours, and each gap is one
  `<tr class="a11y-table__spacer" aria-hidden="true">` whose block size
  is the measured height of the blocks it stands for (the average
  measured block until they are drawn). The table carries
  `aria-rowcount` and each drawn row `aria-rowindex` (GRID-16), the
  caption counts every row, and the window follows the scroll of the
  rows' scroller (the frame's, else the page's) without moving what is on
  screen. In grid mode a move to a row that is not drawn (Control+End,
  Page Down, an Arrow past the window) draws its block first and then
  focuses it, so the tab stop is always a real cell. The drawn ranges and
  the spacers are in the result's order: each gap's spacer sits right
  before the range it leads to, so when the current cell's block and the
  blocks in view are apart `tbody` reads rows, spacer, rows, spacer, and
  the rows at the top of the frame are the ones the scroll position
  names (through 3.0.0-alpha.13 every spacer was drawn above every row,
  so the two ranges met with the gap above both, rows showed in the wrong
  place and with `windowing="src"` the window stuck after Control+End). A
  view with no more rows than the threshold, and the Level 0 page, are
  never windowed; the element trims a server-rendered page at hydration.
- **GRID-69a** With `windowing="src"` and `src` (and no rows block), the
  element shows the query's whole result as one continuous scroll instead
  of a page of it: the view it draws stands for every visible row (the
  window of GRID-69 plans its spacers over all of them, whatever their
  number, and `aria-rowcount` and the caption count them all), and the
  rows arrive in blocks of 200 (five window blocks) through the protocol
  of GRID-62 (`page` and `size` naming the block; `facets=1` with the
  first fetch alone) as the window plans them: the blocks within a
  viewport of what is on screen and around the current cell, each asked
  for once, blocks farther than two fetches away dropped again. A planned
  block whose rows have not arrived keeps its spacer; no empty row is ever
  drawn. The markup's first view (GRID-62a) seeds the cache: the page the
  server drew (`page` in the URL) sits at its place in the result, its
  rows keep their nodes, the scroll starts at its first row, and the first
  request is for the blocks the window plans around it, rows the server
  did not draw; with `src-hydrate="fetch"`, or a first view the markup
  cannot carry, the block holding that page is fetched instead. A change of sort, filter, facet, grouping or
  expansion drops the cache and starts at the top in the new order (GRID-94);
  a page or size changes nothing, and the element removes the pagination
  buttons and the size select, the scroll being the page (the Level 0
  page still pages). `refresh()` drops the cache and fetches the block in
  view first. The status region (GRID-65) says the rows on screen in place
  of the page ("300,000 rows. Rows 4,001 to 4,040 of 300,000."), and says
  them again when Page Up, Page Down, Home or End has scrolled the frame
  (GRID-94a) once the rows are drawn, from the same look at the screen as
  the page text (through alpha.16 the two could differ by a row after
  End: the text went blank while the block loaded, and the frame's edge
  moved with the pagination line); the pagination's page text shows the
  same sentence, keeps its last one until the rows in view are drawn, and
  follows the scroll, also a scroll that stays within the drawn blocks
  and draws nothing, such as a second Page Down in grid mode (through
  alpha.15 it stayed behind then).
  In grid mode a move to a row whose
  block has not arrived (Control+End, a Page key, an Arrow past the cache)
  fetches the block, draws it and then focuses the cell; the tab stop
  stays where it was meanwhile. A block the server fails is not silent
  (GRID-96): the message after the status region names the rows it stands
  for ("Couldn't load rows 401 to 600. Try again.") and its button asks for
  them again; the message leaves when the window no longer wants that
  block or its rows arrive, and comes back when the block is wanted again.
  The rows' scroll height is kept within what a browser lays out (about
  16.7 million pixels in Chromium, less again for what the scroll can
  reach on a 2× display): past 4 million CSS pixels the window scales
  every spacer down by the same factor, so the scroll still stands for
  every row, a pixel of spacer for more than a pixel of rows (a wheel
  tick or a thumb drag moves more rows), while the drawn rows keep their
  height; the window places the scroll among the rows through the drawn
  rows and the spacers between them, so the blocks it draws are the ones
  at the scroll position whatever the scale, and a draw while a spacer
  fills the view keeps the scroll at the row it named (at the end, the
  end), though the drawn blocks it lets go or takes on change the scroll
  height (through 3.0.0-alpha.14 the
  spacers were never scaled, so a result taller than the browser's
  limit, say 300,000 rows that wrap beside an open filter panel, had its
  scroll cut short: Control+End drew a stray block at the cut and the
  status named it). A move of the current cell tells the window at once
  that the block it pinned for the cell moved with it, so the blocks
  kept for the old place are let go and the status says the rows on
  screen (through alpha.14 they stayed until a later scroll). Left Arrow
  to a group row outside the cache is not made.

## 8. Grid mode

- **GRID-70** With `interactive`, the table carries `role="grid"`, or
  `role="treegrid"` while grouped, and `aria-multiselectable="true"` with
  `multiselect`. Group rows then carry `aria-expanded`, and every row in a
  grouped view `aria-level`, `aria-setsize` and `aria-posinset`; outside
  a treegrid none of these row attributes is present.
- **GRID-71** The grid is one tab stop: exactly one cell has
  `tabindex="0"`, every other cell and every control inside the table
  (sort buttons, toggles, links, action buttons) `tabindex="-1"`. Tab
  leaves the grid; Shift+Tab returns to the current cell.
- **GRID-72** Keys on a cell: the arrow keys move between cells; Home and
  End to the first and last cell of the row, with Control of the grid;
  Page Up and Page Down move a page of rows (GRID-94a: `page-step` rows
  when set, else the rows that fit the frame's scroller, else 10); on a group
  row's toggle cell (its first data cell) Right Arrow expands a collapsed
  group and Left Arrow collapses an expanded one, and on the first data
  cell of a row inside a group, or its selection cell, Left Arrow moves
  to its group; Space toggles a group row or, with `selectable` or a
  selection column, selects or deselects a data row (`aria-selected`,
  and its checkbox, GRID-58); Down Arrow on a row whose detail is shown
  moves into the detail cell and Up Arrow from it returns (GRID-59); Enter
  on a cell with one button presses it, on a cell with one link follows
  it (Shift+Enter focuses it instead), on a cell with several controls
  focuses the first (the menu button, GRID-56a, is not counted: Enter on
  a cell with one action presses it), and inside a
  cell with several controls Right and Left Arrow move between them and
  Escape returns to the cell; Enter on a data row's cell without a
  control that is not editable runs the row's primary action
  (GRID-56c).
- **GRID-73** With `editable`, on a cell of a `data-editable` column
  Enter, F2 or a printable key starts an edit in an `<input>` replacing
  the cell's content (labelled "{column}, editing"; typing starts with
  that character); Enter commits and focuses the cell, Escape cancels and
  restores the content, Tab commits and leaves the grid, blur commits. A
  commit that changes the value updates `data-value`, repaints the cell
  from the row (a ruby reading survives), updates the engine, and
  dispatches `a11y-table-change`. Redacted, link, actions and hidden
  columns are never editable.
- **GRID-74** A visually hidden paragraph describing the keys is
  referenced by the table's `aria-describedby`. Clicking a cell moves the
  current cell there; Shift-, Control- or Command-click toggles the row's
  selection.
- **GRID-75** After a change removes the current cell, the tab stop moves
  to a drawn cell (clamped to the rows and columns shown).

## 9. Languages

- **GRID-80** A column's `data-lang` is written as `lang` on every cell
  of the column, on group labels and on the group's value cell, and
  chooses the collation for sorting and for facet order. A row's
  `lang[column]` overrides it on that cell and is written as the cell's
  `lang`.
- **GRID-81** `data-sort-by` names another column whose values order this
  one (in that column's collation); grouping on this column orders the
  groups the same way; the URL still names this column.
- **GRID-82** `data-ruby` names another column shown as the reading:
  `<ruby>{text}<rt>{reading}</rt></ruby>`, the `<rt>` carrying its own
  `lang` when the reading's column differs from the cell's. Editing edits
  the base text alone.
- **GRID-83** A `data-hidden` column (with `hidden` on the header) draws
  no body cells and no group-by or facet control, but is searched by the
  text filter and may sort or be a sort key. A table with hidden columns
  MUST hand the element its rows as JSON.

## 10. Theming

- **GRID-90** The stylesheet styles the grid only: no rule targets
  `html`, `body` or `:root`, and it declares no `color-scheme`. Its
  colours follow the host's colour scheme through `light-dark()`.
- **GRID-91** It reads every token below on the grid's root
  (`a11y-table`, `.a11y-table`, `.a11y-table--frame`) with the listed
  default as the `var()` fallback, and declares no colour, padding or
  focus value for the grid's surfaces outside this registry. A host value
  on any ancestor wins.

| Token | Default |
|---|---|
| `--a11y-table-border` | `light-dark(#c8c8c8, #555)` |
| `--a11y-table-head` | `light-dark(#f3f3f3, #2a2a2a)` |
| `--a11y-table-stripe` | `light-dark(#fafafa, #1e1e1e)` |
| `--a11y-table-focus` | `light-dark(#0b57d0, #8ab4f8)` |
| `--a11y-table-selected` | `light-dark(#e3ecfb, #2b3a55)` |
| `--a11y-table-danger` | `light-dark(#b3261e, #f2b8b5)` |
| `--a11y-table-bg` | `light-dark(#fff, #1b1b1b)` |
| `--a11y-table-font` | `inherit` |
| `--a11y-table-line-height` | `1.4` |
| `--a11y-table-cell-padding-block` | `.35rem` |
| `--a11y-table-cell-padding-inline` | `.6rem` |
| `--a11y-table-radius` | `0` |
| `--a11y-table-focus-width` | `2px` |
| `--a11y-table-focus-offset` | `2px` |
| `--a11y-table-head-size` | `3rem` |

- **GRID-92** Under `@media (forced-colors: active)` a selected row keeps
  a visible outline in `Highlight`.
- **GRID-93** Default colour pairs MUST meet WCAG 2.2 AA contrast; the
  conformance suite checks every state with axe.
- **GRID-94** The frame layout (`frame`, `.a11y-table--frame`; GRID-67)
  keeps the head and the foot on screen and scrolls the table between
  them with its header row stuck, inside a block size the host bounds.
  Its parts (`.a11y-table__head`, `.a11y-table__scroll`,
  `.a11y-table__foot`) are positioned, so visually hidden text inside
  them adds to the part's overflow and never to the page's. Below 48em wide or 34em tall (reflow, WCAG 1.4.10) the frame
  releases: the grid is a block, the page scrolls, the header row no
  longer sticks and only the table keeps its horizontal scroll; windowing
  then follows the page, and a filter panel (GRID-27) stacks above the
  table. `frame="always"` (`.a11y-table--frame-always`) keeps the frame at
  every size. In the frame, a change of sort, filter, grouping, page or
  page size scrolls the table back to its top (the user lands at the start
  of the new order, not in the middle of it), while a toggle (a group, a
  detail, the panel) keeps the place; focus stays where the change was
  made, on the header's button under the stuck header row.
- **GRID-94a** While the frame's scroller is what scrolls the rows (not
  below the reflow sizes, where the page does), the element pages it with
  the keys that page a page. Page Up and Page Down from anywhere in the
  element (the head's filter, the foot's pagination, a header's sort
  button, a row's link) scroll it by one page, its height under the stuck
  header row, and Home and End to its start and end; a text field's or a
  select's own use of Home and End, a select's or a textarea's of the Page
  keys, the actions menu (GRID-56a), the open drawer (GRID-27a) and a part
  that scrolls on its own (the panel's head, GRID-27) keep the browser's
  handling. In grid mode and rows
  mode a Page key moves the current cell or row by the rows that fit one
  page (`page-step` rows when the attribute is set) and scrolls the rows
  the distance the focus moved, so the current row keeps its place on
  screen and the rows under it are the next page (the ARIA grid pattern's
  Page Down); in rows mode it does so from a row's control too, as Up and
  Down Arrow do, and Home, End and Control+Home/End move as before, but
  for this: in the frame Control+Home, and a Page Up that lands on the
  header row, also scroll the frame to its top, so the first rows are
  under the header (the header is stuck to the frame's top, so focusing
  it alone would leave the last rows on screen; through 3.0.0-alpha.13 it
  did).
  Outside the frame the page scrolls and the browser pages it; a Page key
  then moves `page-step` rows (default 10) and the browser brings the
  focused cell or row into view, as before. Through 3.0.0-alpha.10 the
  Page keys moved ten rows at every size and the browser's paging, which
  in the frame reached only a focused control inside the scroller, was
  all there was from the head and the foot.
- **GRID-95** A selection cell's `<label>` (GRID-58) is at least 24 by 24
  CSS pixels, centred in the cell, so the target is the label and not the
  bare checkbox (WCAG 2.5.8 without the spacing exception). So is a
  row's detail toggle (GRID-59), without growing the row.
- **GRID-96** When `src` answers an error (a status outside 2xx, a
  network failure, a body that is not JSON), nothing fails silently
  (WCAG 4.1.3): the table keeps the view it shows, and the query,
  `aria-sort`, the URL, the size select and the group-by and facet
  controls go back to that view; the status region (GRID-65) announces
  "Couldn't load the sorted view. Try again." ("the filtered view", "the
  grouped view", "page 3", else "the view"; "the table" when a first view
  fetched at hydration (GRID-62a) fails, in which case the server's rows
  stay and the element is still ready); and a visible `<p class="a11y-table__error">` is drawn
  after the status region with the sentence and a "Try again" button that
  runs the same change again. The message leaves with the next view that
  loads; if its button had focus, focus goes back to where it was when
  the failure was drawn (the header's button, the filter box, the current
  cell).

## 11. Conformance

`conformance/tests/grid/` runs against any page: `GRID_URL` names a page
holding one grid (Level 0 markup, with or without the element), and
`GRID_INTERACTIVE_URL` optionally a page whose element has `interactive`.
Without them the suite starts the package's demo server and runs against
its pages. The suite reads the header to learn the columns and asserts
only what the header declares, so it is data-agnostic; it needs at least
one sortable column, and exercises facets, grouping, redaction and the
cell types only where the page has them. See
[conformance/README.md](conformance/README.md#the-data-grid).
