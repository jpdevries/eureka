# 04. Layout modes

Status: draft, ported from Eureka 2.0 `client/src/scss/layout/_layout.scss`
and the reference screenshots in `fixtures/snapshots/img/`.

The listing is one `<table>` (02 §6). The five modes are the same DOM
restyled. Nothing in this document changes markup; a mode switch is an
attribute change on the root (`data-view`) and nothing else.

## 1. Breakpoint and container

- **LAY-01** There is one breakpoint, at an inline size of **40em**
  (640px at 16px). Below it the component is "narrow"; at or above it,
  "wide". v2 measured the viewport (`max-width: 40em` /
  `min-width: 40.0625em`). v3 MUST measure the instance root with a
  container query (`container: eureka / inline-size` on the mount
  element) so an instance in a sidebar lays out as narrow while the
  viewport is wide. A viewport media query fallback MAY be kept for
  engines without container queries.
- **LAY-02** Wide: the instance fills its container's block size and does
  not scroll the page; the listing body (`tbody`) is the scroll
  container. Narrow: the page scrolls and the listing is not independently
  scrollable.
- **LAY-02a** The wide frame's fixed parts (header, toolbar, column
  headings, path bar, choose bar) take 220px to 570px of block size in
  the reference build, depending on how the toolbar wraps and whether
  the panel is open, so a viewport can be wide and still
  too short for it: a 1280 by 800 window at 200% zoom is 640 by 400 CSS
  pixels, where the listing body was left 6px tall (WCAG 1.4.10). The
  frame is therefore pinned to the viewport only when the viewport is at
  least `45em` tall, or at least `50em` wide and `30em` tall (media
  query `em`, 16px); the listing body then measures 150px or more. Below
  that:
  - the default document (`renderDocument` in the HTML package, the page
    the reference server sends) does not bound the root: the instance
    takes its content's height and the page scrolls, as in narrow;
  - a root that fills the viewport by the stylesheet's own rule
    (`.eureka-root--fill`, `:fullscreen`) keeps its block size and
    scrolls the instance whole (`flex-shrink: 0` on the root's child, as
    LAY-15a does below 40em).

  The instance stays in the wide layout (LAY-01 is a width query): the
  panel sits beside the stage and the columns of LAY-20 show. A host
  that bounds the root itself SHOULD do the same in its own page, with
  the same media query. Not built: the choose bar does not stick in
  this state (LAY-15a's rules are for the narrow layout), so it sits
  after the last row.

## 2. Frame

Wide (`≥ 40em`):

- **LAY-10** Root is a column flexbox. Order: notifications, browse
  content (flex 1), path bar, choose bar. Padding `.5rem`.
- **LAY-10a** The mount element (`.eureka-root`) is a column flexbox
  whenever the instance or its custom element is its child, at every
  width, and the stylesheet sets that itself. A host bounds the root's
  block size (a height, a flex item with `min-block-size: 0`, the
  `eureka-root--fill` class) and need not lay it out: the instance then
  shrinks to the root and the listing body scrolls (LAY-12). The rule
  cannot live inside the container query of LAY-01, because a query
  never styles its own container; before 3.0.0-alpha.25 it did, never
  applied, and every host had to repeat `display: flex` on the root or
  be left with a listing as tall as its rows inside a root that was not.
- **LAY-11** Browse content is a row flexbox: source panel fixed
  `14rem` wide (`flex: 0 0 14rem`, margin-inline-end `.5rem`), stage
  `flex: 1 1 100%` as a column: stage header (auto height), toolbar, table
  wrapper (flex 1, min-height 0).
- **LAY-12** Inside the table wrapper the table is a column flexbox:
  `thead` is a block of fixed height, `tbody` is `display: block`,
  `overflow-y: auto`, `flex: 1 1 0`. The header therefore stays visible
  while rows scroll. v2 added `padding-right: 16px` to the header when
  the body scrolled; v3 uses `scrollbar-gutter: stable` on both.
- **LAY-12a** The listing body MUST NOT set `overscroll-behavior`. It
  is a scroll container whether or not it has anything to scroll (a
  short listing; a root that grows with its content, where the page
  scrolls), and a scroll container that contains its overscroll keeps
  the wheel and the swipe even then, so the pointer over the listing
  could not scroll the page or a host's bounded root. Scrolling past the
  listing's end therefore chains to whatever scrolls next, as it does
  for any scrolling box; a host that wants its page held still behind a
  modal does that on the modal.
- **LAY-13** The source panel is a column flexbox: source selector, tree
  (flex 1, scrolls), drop area (square-ish, grows), tree bar (icon row).

Narrow (`< 40em`):

- **LAY-14** Everything stacks in DOM order at full width. The source
  panel, when open, precedes the stage. Form controls in the toolbar
  stack as label-over-control at full width; the view chooser is a
  single row of icon radios.
- **LAY-15** Notifications become a sticky bar at the top of the instance
  (`position: sticky; top: 0`).
- **LAY-15a** The choose bar (02 §2 item 7) sticks to the bottom of the
  instance's scroll container (`position: sticky; bottom: 0`) while it can
  act: at Level 1+ while its Choose button is enabled (something is
  chosen, which is also the only time the bulk Download and Delete
  buttons exist), at Level 0 while an item's radio is checked. Otherwise
  it stays in flow after the path bar, as before. A stuck bar covers rows,
  so it earns that room only when choosing is one tap away; with nothing
  chosen the only live control is Cancel, which a phone user rarely needs
  mid-listing and still reaches at the end. Sticking never adds height,
  so the switch moves nothing else.
  - Below 40em it is always opaque (`--bg-color`), with `.5rem` of block
    padding and a `--border-color` rule on its top edge (a real border,
    so forced colors keep it), stuck or not, so rows never show through
    it and starting to stick changes nothing but its offset.
  - Focus Not Obscured (WCAG 2.4.11): below 40em every row and every
    control in a row (Level 0 focuses the radios) has a
    `scroll-margin-block-end` of the bar's block size plus `1rem`, so a
    focus move or `scrollIntoView({ block: 'nearest' })` (arrow
    navigation) stops with the focused row clear of the bar. The `1rem`
    also covers the root's own padding when the root is the scroll
    container (a sticky box is inset by its scroll container's padding;
    scroll margins are not). The margin applies whether or not the bar
    sticks: gating it on the bar's state needs a `:has()` on the instance
    with every row as its subject, which restyles every row on each
    insertion (a 5,000-row load went from 15 s to over 90 s), and a
    margin with nothing to clear only stops a row a little higher. The
    element measures the bar into `--eureka-choose-bar-block-size` on the
    host (`0px` when it renders no bar) and, after a keyboard move,
    reveals the row again once the render that follows has laid out (its
    actions row, LAY-21, or the bar starting to stick, can move it);
    without script (Level 0) the stylesheet reserves room for two
    wrapped lines of buttons.
  - The bar sticks to its nearest scrolling ancestor: the viewport when
    the page scrolls (LAY-02), or the root when `.eureka-root--fill` or a
    host bounds it. Below 40em the instance never shrinks to a bounded
    root (`flex-shrink: 0` on the root's child): it keeps its stacked
    height and the root scrolls it whole, so the bar's sticky range is
    the whole listing. A host that bounds the root's block size (a
    modal, a fixed panel) MUST let it scroll below 40em
    (`overflow: auto`): `overflow: hidden` there clips the stacked
    listing out of reach. A host whose root grows with the page MUST NOT
    give it `hidden` or `auto` (use `clip` if it must clip), because
    either makes the root the scroll container, and the bar (and
    LAY-15's) would stick to a box that never scrolls.
  - Wide layout is unchanged: the listing body scrolls (LAY-12) and the
    bar is always in view (LAY-10).

## 3. Rows as grids

Every `<tr>` in `thead` and `tbody` is `display: grid` with named areas.
Cells map to areas by class (02 §9): `choose`, `radio` (Level 0 select
column), `media`, `name`, `actions`, `dimensions`, `file-size`,
`edited-on`. A cell with no area in the current template is
`display: none`.

### Table and list modes, wide

| State | `grid-template-columns` | `thead` areas | `tbody` areas |
|---|---|---|---|
| single choice | `40% 24% 12% 12% 12%` | `media name dimensions file-size edited-on` | same, then `actions ×5` |
| multiple choice | `2rem auto 24% 12% 12% 12%` | `choose media name dimensions file-size edited-on` | same, then `actions ×6` |
| Level 0 | `2rem 40% 24% auto auto auto` | `radio media name dimensions file-size edited-on` (radio header visually hidden) | same |

- **LAY-20** The table above is normative for `table` and `list`. Text
  aligns right in all cells except media (left). In `list` mode the first
  cell gets `.5rem` inline padding and rows get `.5rem` block margin.
- **LAY-21** The actions row (`actions` area) spans the full row width,
  sits last (`order: 10`), and is shown only for the row that has focus
  within (02 HTML-68). In `table` mode it has `.5rem` top margin.
- **LAY-22** `table` mode thumbnails are capped at `max-height: 20vh`;
  with `enlargeFocusedRows` the focused row's thumbnail may grow to
  `30vh`. `list` mode thumbnails are capped at `10vh` in both dimensions.

### Table and list modes, narrow

- **LAY-23** `thead` is visually hidden. Each row stacks:
  `table`: `media` / `name` / `actions`; `list`: `name` / `actions`
  (media hidden). Multiple choice prepends a `choose` row. Dimensions,
  file size and edited-on cells are hidden. Media is centred.

### Thumb, grid and masonry modes

- **LAY-30** `thead` is hidden. In each row only the `media` cell (and
  the `choose` cell in multiple mode) is displayed; the actions cell is
  hidden in all states and its controls are reached through the path
  bar (02 HTML-81).
- **LAY-31** `tbody` becomes a wrapping row flexbox, content centred.
  Each row is a flex item with `.5rem` end and bottom margin.

| Mode | Wide item basis | Narrow item basis |
|---|---|---|
| thumb | `16vw` | `42vw` (two across) |
| grid | `25vw` | `100%` (one across) |
| masonry | `max-width: 20%` per column, no margin, `.25rem` inline padding | as grid |

- **LAY-32** v3 SHOULD express these bases in container units (`cqi`)
  rather than `vw` so they follow the instance width.
- **LAY-33** Media in thumb/grid/masonry uses `object-fit: contain` and
  fills its item width.

### Masonry without script

- **LAY-34** Masonry MUST NOT require JavaScript layout. Two tiers,
  selected by `@supports`:
  1. Native masonry where the engine supports either
     `grid-template-rows: masonry` or `display: masonry`
     (`repeat(auto-fill, minmax(<item>, 1fr))` tracks). Items keep DOM
     order and are placed in the shortest track, so visual order follows
     sort order.
  2. Otherwise CSS multi-column layout: `tbody` is `display: block` with
     `columns: <item>` (two columns below the 40em container breakpoint),
     each row `display: block; break-inside: avoid`. Items keep their
     aspect ratio and pack down each column, then the next; DOM order
     (and therefore sort order and arrow-key order) runs down a column
     rather than across. Media is never cropped to fit.
  An earlier draft specified a dense grid with row spans computed from
  the item's aspect ratio; it needed per-row style data, cropped media to
  the guessed height, and depended on `round()` arithmetic that engines
  rejected. v2's Masonry.js (shortest-column placement) did not guarantee
  order either.
- **LAY-34a** In masonry the table is the scroll container and holds
  the width of its wrapper; the listing body takes the height of its
  content (`flex: none; overflow: visible`). Two reasons, one for each
  frame. In the wide frame the body is otherwise a scroll container with
  a definite height (LAY-12), and a multi-column box with a definite
  height fills it and then adds columns in the inline direction: 200
  items ran ten frames wide and could be reached only by scrolling
  sideways. Below the breakpoint the table is `display: table` and as
  wide as its content asks, so one tile with a wide minimum (a host
  card, 02 HTML-66i) doubled across two columns pushed the listing off
  the screen; `inline-size: 100%` with `table-layout: fixed` keeps the
  table to its wrapper, and a tile that is too wide overflows its own
  column, not the page. The rules apply to both tiers, so the scroll
  container does not depend on which the engine takes. Nothing may
  assume the body is what scrolls: paging keys and scroll anchoring look
  up the nearest scroll container from a row (05 KEY-B1b).
- **LAY-40** Focused rows, the actions toolbar and the search input
  show a 1px outline in `--active`. `tr:target` outlines the media with
  `#32AB9A` 3px (used by in-page links to an item).
- **LAY-41** Reduced motion: all transitions (notifications, mode
  changes, crop controls) MUST be disabled under
  `prefers-reduced-motion: reduce`. Mode switches MAY use a view
  transition when motion is allowed.
- **LAY-42** Fullscreen: `.eureka-root:fullscreen` is `100vw × 100vh`,
  scrolls, and uses `--bg-color`.

## 5. Long listings

- **LAY-50** Rows SHOULD set `content-visibility: auto` with
  `contain-intrinsic-block-size` equal to the row's typical height for
  the current mode, so off-screen rows cost no layout or paint. Images
  are `loading="lazy"` and `decoding="async"` (02 HTML-66). See 10 for
  budgets. A windowed listing (10 PERF-12b) renders only rows near the
  viewport and turns containment off on them, so their heights can be
  measured; a spacer row (02 HTML-60b) spans the whole line in the thumb
  and grid modes.
- **LAY-51** Media cells reserve their space before the picture arrives,
  so loading never shifts the listing. An `<img>` carries `width` and
  `height` from the entry's `dimensions` (02 HTML-66), which gives the
  browser the aspect ratio; one without them gets `aspect-ratio: auto 4 /
  3` and the mode's media height (20vh in table, 10vh in list, the tile
  width elsewhere), so the box exists at once and takes the natural ratio
  once known. Until the image paints the box shows a quiet tone
  (`--media-skeleton-background`, by default 7% of the text colour), which
  the element clears by marking the image `.eureka__loaded`; Level 0 keeps
  the tone, so a transparent image sits on it there. An image no browser
  decodes keeps its proportions the same way (02 HTML-66e). Sources SHOULD
  report `dimensions` even when they have no preview yet (11 MS-04) so the
  reserved box is the right shape.

## 6. Reference images

Captured from the v2 baseline at 800×600 (wide) and 375×812 (narrow),
scaled 0.6: `fixtures/snapshots/img/v2-{desktop,mobile}-{table,thumb,grid,list}.jpg`,
plus `*-table-row-focused.jpg` (actions row visible) and
`v2-desktop-table-choose-multiple.jpg`. Masonry could not be captured
because the v2 build crashes on entering it (README, known defects); the
README screenshot in the v2 repository is the only reference.
