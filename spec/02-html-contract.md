# 02. HTML contract

Status: draft, seeded from `fixtures/snapshots/v2-enhanced-*.html` and
`v2-nojs-*.html`. Where v3 deliberately departs from v2 the v2 behaviour
is noted so the baseline can be compared.

The contract is stated in terms of the accessibility tree (roles, names,
states) first and markup second. Conformance tests query by role and
name. Class names and ids are stable hooks for CSS and for hosts, and are
listed in section 9, but a test never depends on them.

## 1. Root and instance

- **HTML-01** An instance has one root element with class `eureka`. At
  Level 0 the root is the `<form>` described in 03. At Level 1+ the root
  is a `<div>` (the form is replaced because the enhanced layer uses many
  independent forms inside it) with `role="region"`, the accessible name
  "Media Browser", and `tabindex="-1"`: a click anywhere inside gives the
  root programmatic focus so instance-scoped shortcuts (05 KEY-A2) work
  without first tabbing to a control. The root is not in the tab order.
- **HTML-02** The root MUST carry the current view mode as
  `data-view="table|thumb|grid|list|masonry"` and the choose mode as
  `data-choose="single|multiple"`. v2 used the classes
  `eureka__view-mode__{mode}` and `eureka__choose-multiple`; v3 MUST also
  emit those classes for stylesheet compatibility until spec 4.0.
- **HTML-03** The root MUST carry `lang` when the component's language
  differs from the document's.
- **HTML-04** Every id inside an instance MUST be prefixed with the
  instance prefix `{p}` (default `eureka__`, configurable per instance) so
  several instances can share a page. v2 was inconsistent here (some ids
  were prefixed, some literal); v3 prefixes all of them.
- **HTML-05** Ids derived from filenames MUST use the `cssSafe` transform:
  lowercase ASCII letters and digits pass through, space becomes `-`,
  every other character becomes `__` followed by its 4-digit hex code
  point (`Wide Banner (final).jpg` → `wide-banner-__0028final__0029__002ejpg`).
  The no-JS form relies on these ids for `<label for>`.
- **HTML-06** Markup carries no `style` attribute, at any level. A
  Content Security Policy whose `style-src` has no `'unsafe-inline'`
  refuses the attribute, from the parser and from `setAttribute` alike,
  so a host with such a policy lost every per-element value: measured on
  one host, a windowed listing's scroll length was a sixth of the true
  one, because its spacers (HTML-60b) had no height. The values that
  differ per element travel as data attributes, and the element sets
  them through the CSSOM after each draw and before it measures
  anything, which such a policy allows:

  | Attribute | On | Sets |
  | --- | --- | --- |
  | `data-ratio="{w} / {h}"` | `.eureka__media-animated`, `.eureka__media-object` | `aspect-ratio` |
  | `data-ratio="{w} / {h}"` | `.eureka__media-skeleton`, `.eureka__card` | `--eureka-media-ratio` |
  | `data-depth="{n}"` | `.eureka__tree-node`, `.eureka__folder-picker__item` | `--depth` |
  | `data-block-size="{px}"` | `tr.eureka__spacer` | `block-size` |

  `data-ratio` is written only when both dimensions are known and above
  zero. A value that is not a ratio of two numbers, or a whole number,
  is ignored. On a host's card (HTML-66i) only `--eureka-media-ratio`
  is Eureka's; every other inline style on it is the host's and is left
  alone. Through 3.0.0-alpha.30 these were `style` attributes.
  Without script nothing sets them: a skeleton tile (HTML-66e) then has
  the default proportions, the one visible difference at Level 0. The
  reference server's default document still has a `<style>` element of
  its own, which the same policy refuses; a host with a policy serves
  its own page.

## 2. Region order

Regions appear in this DOM order. Visual order may differ by CSS but the
DOM order is the reading order and the tab order.

1. Notifications (live region)
2. Source panel (`aside`): source selector, directory tree, drop area, tree bar
3. Stage header: heading, choose-mode radios, filter
4. Toolbar: source panel toggle, directory selector, go to folder (HTML-11a), refresh (HTML-11b), sort controls, upload, view chooser
5. Listing (the table)
6. Path bar (status for the focused or selected items)
7. Choose bar: Cancel, bulk Download, bulk Delete, bulk Move to… and Copy to… (HTML-90b), host actions, Choose
8. Modals (dialogs), rendered last in the root

- **HTML-10** The source panel MUST be collapsible. When collapsed it is
  `hidden`, and a "Toggle Source Panel" toggle button in the toolbar
  carries `aria-expanded` and `aria-controls` pointing at it.
- **HTML-11** When the source panel is collapsed, the toolbar MUST show
  the directory selector (the same `<select>` as NOJS-12) so the directory
  can still be changed; when expanded the tree takes that role and the
  selector is omitted.
- **HTML-11a** Go to folder (issue #105). The toolbar holds, after the
  directory selector's place and whether or not the source panel is
  open, a `<div class="eureka__goto">` with a text input labelled "Go to
  folder" (visible label, `name="eureka__goto"`, `autocomplete="off"`,
  `spellcheck="false"`, `autocapitalize="off"`, `enterkeyhint="go"`),
  described (`aria-describedby`) by a visually-hidden sentence naming the
  current source and an example path, and a submit button "Go". The
  input takes a path within the current source (`assets/img/hawaii`);
  leading and trailing slashes, repeated slashes and surrounding space
  are ignored, an empty value or `/` is the root, and segments match
  folder names exactly. Completion is a native `<datalist>`
  (`{p}goto-list`, the input's `list`) of the source's folder paths
  known so far, sorted, at every level: at Level 0 the server's tree, at
  Level 1+ the loaded tree, which grows as the user types: when the text
  up to its last `/` names a folder whose children were cut off (11
  MS-43), that branch is fetched and its folders join the list. Tab is
  never taken for completion (it moves focus, 05 KEY-B6a); the
  datalist's own arrow keys pick a suggestion. At Level 0 the input and
  button belong to the root form (03 NOJS-32b); at Level 1+ they are a
  `<form data-form="goto">` and submitting it (Enter, or Go) walks the
  path through the tree, fetching cut-off branches on the way, and
  navigates there; focus stays in the input (KEY-B4), which keeps the
  normalised path so it can be extended. A path that names no folder is
  not an error: the instance shows an info notification "There is no
  folder {path} in {source}." (HTML-20 `role="status"`, never
  `role="alert"` or `aria-invalid`), stays where it was, and keeps focus
  and the typed text in the input so it can be corrected; a second miss
  replaces that notification rather than stacking another. Navigating any
  other way (tree, selector, folder item) empties the input, so it never
  shows a stale path. When the element enhances a Level 0 page that
  carries the NOJS-32b notice, it keeps the typed text, turns the notice
  into that notification and focuses the input. Binding: 05 KEY-07a; the
  label carries its hint (HTML-96).
- **HTML-11b** Refresh (issue #145). At Level 1+ the toolbar holds,
  right after Go to folder, `<button type="button" class="eureka__refresh"
  data-action="refresh">` with the `refresh` icon, a visible title
  "Refresh" and the accessible name "Refresh {cd}" (the visible word
  first, WCAG 2.5.3), carrying its hint (HTML-96). It re-fetches the
  current folder in place (07 STATE-22): the rows stay while it runs,
  the button gets `aria-disabled="true"` and its icon turns (still under
  `prefers-reduced-motion`), and when the listing arrives the status
  region announces "Refreshed {cd}. {n items}". It is rendered whether
  or not polling is on (01 `intervals.fetchDirectoryContents`), since a
  poll can be minutes apart; with polling off it is the only way to see a
  change made elsewhere without leaving the folder. After a listing
  failure it retries the folder. Level 0 has no Refresh: reloading the
  page, or the directory selector's "Set" with the current folder,
  re-requests it. Binding: 05 KEY-07b.

## 3. Notifications

- **HTML-20** Notifications render inside a container with
  `role="status"` (`aria-live="polite"`) for informational messages and
  `role="alert"` for errors. v2 used one `aria-live="assertive"` region
  for everything; v3 splits them.
- **HTML-21** A notification MUST contain its message text, MAY contain a
  "Learn more" link, and MUST contain a dismiss button named "Dismiss
  Notification". Sticky notifications stay until dismissed; others MAY
  auto-dismiss after a configured delay and MUST NOT auto-dismiss in under
  five seconds.

## 4. Source panel

- **HTML-30** The source panel is an `<aside>` (`role="complementary"`)
  with accessible name "Media Source Panel". Its toggle button in the
  toolbar reads "Toggle Source Panel" (HTML-10): a verb for the control, a
  noun for the region. (Until 3.0.0-alpha.1 both said "Media Source
  Panel".)
- **HTML-31** The source selector is a `<select>` labelled "Media Source"
  (visible text) whose options are the media sources (`name`, value `id`).
  A visually-hidden prefix "Choose a" completes the label.
- **HTML-32** The directory tree is a `<nav>` labelled "Directories"
  built from one node per directory, the root rendered as `./`. The
  root node is the `role="tree"` element, with the same label; a `<nav>`
  cannot take that role, so the tree sits inside it. A node is a row
  followed by its children list:
  - The **tree item** is the directory's name: `<span
    class="eureka__tree-link" role="treeitem">` with `data-cd`,
    `aria-level`, `aria-posinset` and `aria-setsize`, and `aria-expanded`
    when the directory has subdirectories or has not been expanded yet.
    Activating it navigates into the directory. The current directory's
    item carries `aria-current="page"` (v2: class `active` on a link).
    The tree is one tab stop (05 KEY-B13): one item has `tabindex="0"`,
    every other `tabindex="-1"`.
  - Before it, a `<details>` **disclosure** whose `<summary>` (folder
    icon) only expands or collapses. It is the pointer's control:
    `aria-hidden="true"`, its summary `tabindex="-1"`, because a tree
    may own nothing but its items and their groups, and the keyboard
    and assistive technology open and close a directory on the item
    (`aria-expanded`, ArrowRight and ArrowLeft). Directories without
    subdirectories render a static folder icon in its place.
  - The **children list** follows the row, `role="group"`, shown while
    the disclosure is open. The item names it with `aria-owns`, which
    makes the list the item's group although the two are siblings in
    the markup; the declared level, position and set size say the same
    to a browser that does not follow `aria-owns`.

  A directory the server has not expanded (no `children`, past
  `treeDepth`; 11 MS-43) renders the disclosure anyway, with class
  `eureka__tree-node--unloaded`, and opening it fetches that level. The
  directory selector shown while the panel is closed lists the loaded
  folders only. Through 3.0.0-alpha.29 the item was a `<button>` and the
  disclosure a second control beside it, every one of them a tab stop: a
  panel with 25 directories put up to 50 stops before the listing.
- **HTML-33** Open state of tree nodes MUST persist across renders and
  reloads (07, persistence).
- **HTML-34** The drop area, when drag and drop uploads are enabled, is a
  `<button>` whose accessible name is "Drag files here to be uploaded to
  {cd}. Paste images from the clipboard to upload"; activating it opens the
  file picker, and files dropped on it (or anywhere in the instance) or
  pasted while focus is inside the instance are uploaded to the current
  directory. When an upload is in progress its icon changes to a spinner
  and its name starts with "Uploading files…". v2 used a `div` with
  `tabindex="0"` and an `aria-label`, which is not a permitted
  combination.
- **HTML-34a** Every mutation control (upload control and link, drop
  area, create directory, Rename, Move to…, Copy to…, Delete, bulk
  delete, bulk move and copy, dragging rows onto folders, their menu
  entries and shortcut hints) is absent, not disabled, when the instance option or
  the current source's capability says no (01 CON-04). Choose, Download,
  Expand and navigation remain.
- **HTML-35** The tree bar contains icon buttons, each with visually-hidden
  text and `title`: "Create a new Directory in {cd}", "Create File in
  {cd}" (a link, only when the host supplies a createFile handler), and
  "Upload File to {cd}".

## 5. Stage header and toolbar

- **HTML-40** The stage begins with an `<h2>` whose accessible name is
  "Browse Media Content" (visible "Media Content", visually-hidden
  "Browse").
- **HTML-40a** The filter input's placeholder teaches the query syntax
  (07 STATE-10a). At rest it is a hint of up to three example tokens that
  can match something in the current listing, e.g. `type:image size:>1mb
  modified:>2026-10`; when `intervals.searchBarPlaceholder` is set the
  placeholder advances through each example on its own and a sample value
  from the listing. Examples appear only when they can match: `created:`
  with an entry that has `createdOn`, pixel tokens with dimensions,
  location tokens with `capabilities.location`. Level 0 shows the sample
  only, its filter being plain text. The parser itself is side-loaded on
  focus (10 PERF-29); the examples are not. The input
  is described (`aria-describedby`) by a visually-hidden sentence naming
  the live qualifiers, and the shortcuts dialog (HTML-95) has a "Filter
  syntax" section.
- **HTML-41** When multiple choice is allowed, a `<fieldset>` with
  `<legend>` "Choose Items" holds two radios labelled "Single" and
  "Multiple". v2 used `role="radiogroup"` on a div with a stray
  `<legend>`; v3 uses a real fieldset.
- **HTML-42** When multiple choice is active an "Invert" checkbox MAY
  follow the radios (visible in v2 when `allowInvertSelection`).
- **HTML-43** The filter is a `<form role="search">` (v3 MAY use
  `<search>`) containing an `<input type="text">` labelled "Filter" with
  visually-hidden suffix "contents of {cd} by filename, filesize,
  dimensions or even modification date", and a `<datalist>` of the current
  filenames. Its placeholder cycles through sample values from the
  listing. Submitting the form MUST NOT navigate.
- **HTML-44** The toolbar is a `role="toolbar"` labelled "Listing
  controls". v2 used `role="menubar"`, which implies menu keyboard
  semantics it never implemented; v3 corrects this.
- **HTML-45** Sort controls are two `<select>`s labelled "Sort by"
  (options Name, Dimensions, File Size, Edited On; values `filename`,
  `dimensions`, `fileSize`, `editedOn`) and "Sort Direction" (Ascending,
  Descending). They mirror the state of the column headers (HTML-61).
- **HTML-46** The upload form in the toolbar is a `<form
  enctype="multipart/form-data">` with a file input named
  `eureka__uploadFiles` labelled "Upload files to {cd}" (visible "Upload
  files", hidden suffix). Choosing files submits immediately; the control
  is disabled and relabelled "Uploading files…" while an upload runs.
- **HTML-47** The view chooser is a `<fieldset>` with `<legend>` "View
  Mode" containing radios named `eureka__view` with values `table`,
  `thumb`, `grid`, `masonry`, `list` and accessible names "Table Layout",
  "Thumbnail Layout", "Grid Layout", "Masonry Layout", "List Layout".
  Each label also carries a `title` with the mode description message.
  The masonry radio is present only when masonry is allowed.
- **HTML-48** A fullscreen toggle, when allowed and supported, is a
  checkbox labelled "Fullscreen Mode" after the view radios.

## 6. Listing

- **HTML-60** The listing is a `<table>` with class `eureka__table` and a
  visually-hidden `<caption>` "Contents of {cd}, {n} items". At Level 0 it
  is a plain table. At Level 1+ it carries `role="grid"` (so `tr` are rows
  and `td` gridcells), `aria-multiselectable="true"` in multiple-choose
  mode, and `aria-describedby` pointing at a visually-hidden sentence of
  usage instructions ("Use the up and down arrow keys to move between
  items, the right arrow key for an item's actions, and Enter to
  choose."; in the thumb, grid and masonry modes "Use the arrow keys to
  move between items, Shift+F10 for an item's actions, and Enter to
  choose.", 05 KEY-B1a). Rationale: the rows are one tab stop navigated with arrow
  keys (HTML-63, 05 KEY-B1/B2), which is the ARIA grid pattern; screen
  readers switch to focus mode on a grid so those keys reach the browser
  rather than the virtual cursor, and the description tells first-time
  keyboard users what to press. (An earlier draft forbade `role="grid"`
  because v2 set it without arrow-key navigation; v3 has the navigation.)
- **HTML-60b** A windowed listing (10 PERF-12a) adds `aria-rowcount` to
  the table and `aria-rowindex` to each row, and stands spacer rows
  (`<tr class="eureka__spacer" aria-hidden="true" data-block-size="{px}">`,
  no cells, sized by the element from that attribute, HTML-06) in for
  the blocks that are not rendered. Spacers carry no
  `data-path`, so nothing that walks the rows counts them.
- **HTML-61** `<thead>` has one row of `<th scope="col">`: Media, Name,
  Actions (visually hidden), Dimensions, File Size, Edited On. In multiple
  choice mode a leading "Choose" column (visually-hidden text) is added;
  at Level 0 a leading "Select" column is added. Sortable headers (Name,
  Dimensions, File Size, Edited On) contain a `<button>` that toggles the
  sort and carry `aria-sort="ascending|descending"` on the sorted column.
  v2 attached a click handler to the `<th>` itself, unreachable by
  keyboard; v3 requires the button.
- **HTML-62** `<tbody>` holds one `<tr>` per item: with `listFolders`
  (default) the subfolders first, sorted by name in the current sort
  direction, then the files in the current sort; filtering applies to
  both. A folder row has `data-kind="folder"`, an accessible name of the
  folder name plus "folder", the folder icon in the media cell inside a
  control that opens the folder (Level 0: a submit button named
  `eureka__open` whose value is `{sourceId}||{path}`, 03 NOJS-32a; Level
  1+: a button with `data-action="navigate"`), the name in the name cell,
  the modified date, and empty dimension and size cells. It takes part in
  the roving tabindex (HTML-63) and Enter opens it (05 KEY-20); its row
  toolbar offers Open, Rename, Move to…, Copy to… and Delete (subject to
  01 CON-04), never
  Choose, Download, Crop or Play; it has no checkbox or radio and is never
  in the chosen set. The listing's count and caption count files only.
  With `listFolders` off, folders appear only in the tree and the
  directory selector, as in v2.
- **HTML-63** Rows are focusable with a roving tabindex (the focused row also
  carries `eureka__focused-media-item`; every file row carries
  `aria-selected`, true for the single-mode selection or a checked item,
  and a native control that shows it, a radio `eureka__selected_item` in
  single mode or the checkbox in multiple, both `tabindex="-1"` so the
  grid stays one tab stop while a click on the control still selects; in
  single mode's thumbnail modes at Level 1+ the radio is visually hidden
  and the selected tile is ringed instead, 06 A11Y-56): the current row
  `tabindex="0"`, all others `tabindex="-1"`, Arrow Up/Down move between
  rows (in thumb, grid and masonry all four arrows move between the
  drawn tiles, 05 KEY-B1a). v2 gave every row `tabindex="0"`; v3 adopts roving tabindex so a
  5,000 row listing is one tab stop.
- **HTML-64** Each row's id is `{p}row__{cssSafe(filename)}`, a valid
  HTML id (the prefix defaults to `eureka__`, so it starts with a letter).
  Everything inside the row that needs an id appends to it rather than
  deriving a fresh one: `{rowId}__media`, `{rowId}__filename`,
  `{rowId}__check`, `{rowId}__expand`, `{rowId}__choose`, …, and the
  path bar's copies `{rowId}__pathbar-expand` and so on. Its
  accessible description (exposed via `aria-describedby` to a
  visually-hidden element, or via `aria-label` as v2 did) MUST follow the
  message `item.description`: "{filename} displays at {w}x{h}, weighs
  {size}, and was edited on {long date with time zone}", omitting the
  dimensions clause when unknown, and the date clause when the entry has
  no date (HTML-69): `item.descriptionNoDate` is "{filename} displays at
  {w}x{h} and weighs {size}", `item.descriptionNoDimensionsNoDate` is
  "{filename} weighs {size}". `{filename}` is the entry's display
  name (HTML-67a). When the entry carries a non-blank `alt` that is not
  just that name, the description ends with it, as `item.descriptionAlt`:
  "{description}. {alt}". A row is one stop in the grid and its name is
  what is spoken on arrival, so a text alternative that lived only on the
  picture inside the row would not be heard by someone moving row by row.
- **HTML-65** Cells, in order: Choose (multiple mode only; a checkbox
  labelled "Choose {filename}"), Select (Level 0 only; the radio of
  NOJS-14), Media, Name, Actions, Dimensions, File Size, Edited On. Cell
  classes are listed in section 9 because the layout CSS targets them.
- **HTML-66** Media cell: for image types (`jpg jpeg gif png svg bmp
  tiff webp avif`) an `<img>` whose `src` is `absolutePreviewURL` falling
  back to `absoluteURL`, `alt` from the item's `alt` field or empty when
  the row description already conveys the item, `loading="lazy"`,
  `decoding="async"`. For video an `<video controls>`, for audio an
  `<audio controls>`, for PDF an `<embed>` (v3 MAY use `<object>`), for
  anything else a type icon followed by the filename. Double-click or
  double-tap on the media cell chooses the item.
- **HTML-66a** When the entry carries `renditions` (API schema), the
  image MUST be rendered as a `<picture>`: one `<source>` per modern
  format offered (`image/avif`, `image/webp`) with a `srcset` of that
  format's renditions, and the `<img>` with a `srcset` of the fallback
  format plus a `sizes` attribute matching the current mode's item width
  (04: table thumbnails up to 40% of the instance, thumb 16cqi, grid
  25cqi, masonry 20cqi, list 10vh, narrow layouts 100cqi). Without
  `renditions` a plain `<img>` is used. v2 had neither; its server chose
  one size per request from the `Save-Data` header, which servers MAY
  still honour.
- **HTML-66b** Animated media (entries with `animated: true` in the API:
  SVG with SMIL or CSS animation, multi-frame GIF, APNG or WebP) is shown
  still until the user plays it, and the media cell carries a badge: at
  Level 1+ a `button.eureka__badge--animated` with `data-action="play"`,
  `tabindex="-1"` (a pointer affordance; keyboard users have the row's
  Play action and KEY-31, so rows gain no tab stop), `aria-pressed` for
  the playing state and the name "Play {filename}" or "Pause {filename}",
  showing a play or pause glyph; at Level 0 a `span` with the play glyph
  and the hidden text "Animated". A double-click on the badge does not
  choose the item. At Level 1+ an animated SVG renders as `<object
  type="image/svg+xml" class="eureka__media-object" aria-hidden="true"
  tabindex="-1" data-animated data-playing="true|false">` with the `<img>`
  as fallback content; the element pauses or unpauses the document's SMIL
  and CSS animations to match `data-playing` (same-origin only; a
  cross-origin file plays by its own `prefers-reduced-motion` rule). A
  raster animation renders as `<span class="eureka__media-animated"
  data-playing>` holding the `<img>` and, while paused, a `<canvas
  class="eureka__media-still">` the element paints with the current
  frame. Playback is per item (the row's Play/Pause action, HTML-68, and
  KEY-31); there is no listing-wide switch, so a folder never starts
  moving as a whole. Nothing autoplays, so a reduced-motion preference needs
  no special case here; files SHOULD still gate their own animation on
  `@media (prefers-reduced-motion: no-preference)` for every other
  context they are shown in. Level 0 renders the plain `<img>`.
- **HTML-66c** Text files (`.txt`, `.md`, `.json`, `.css`, `.js`, `.ts`,
  `.html`, `.xml`, `.yaml`, `.sh`, `.py` and the rest of the list in
  `@markuptips/eureka-core`'s `isTextLike`) preview as a rendered page of
  their first lines. The API supplies it: a text entry's
  `absolutePreviewURL`, when it differs from `absoluteURL`, is an image
  (the reference server renders an SVG at `/sources/{name}/__thumb/{path}`
  from the first 8 KB, cached by size and mtime, with an ETag). The media
  cell shows it as `<img class="eureka__media-text" alt="" loading="lazy"
  decoding="async" width="320" height="400">`; the row already names the
  file, so the image is decorative (WCAG 1.4.5 is satisfied by the file
  itself being one Expand away). When the entry carries `alt`, the image
  carries it instead of the empty string: a source that draws its own
  picture of a record (a card with a name and a list) says in `alt` what
  the picture shows. The same holds for the previews of HTML-66d. Without
  a preview the cell shows the type icon and the display name
  (`p.eureka__text-placeholder`). With
  `thumbnails: "client"` the element renders missing previews itself,
  in the worker, from a `Range` request for the file's first 8 KB,
  only once the row is near the viewport, at most four at a time, never
  under `prefers-reduced-data` or `saveData`, keeping the result as a
  small SVG blob rather than a bitmap; `thumbnails: "none"` shows icons
  only. The renderer is one module (`renderTextThumbnail`): the same SVG
  comes from the server, the worker, or a pipeline that writes
  thumbnails next to the files and points `absolutePreviewURL` at them,
  which is the shape for a bucket-backed source. Its colours follow
  `prefers-color-scheme` and forced colors from inside the SVG, and it
  carries a `<title>` ("Preview of {filename}") for direct viewing.
- **HTML-66d** Documents and videos never embed a viewer in a row. A
  PDF row is the source's first-page preview as a lazy `<img
  class="eureka__media-preview eureka__media-pdf">` (with `srcset` when
  renditions exist, 02 HTML-66a) when `absolutePreviewURL` differs from
  the file, else the PDF icon and filename in a
  `.eureka__file-placeholder`; no `<object>`. A video row carries
  `poster` from `absolutePreviewURL` and `preload="none"` when the source
  offers a preview, `preload="metadata"` otherwise, so a folder of videos
  costs one small image per row until Play; its text tracks are
  HTML-66g. Expand opens the file itself
  in its own browsing context, where the browser's viewer belongs. The
  only `<object>` left in a row is the animated SVG of HTML-66b. Any
  other kind of file the source pictures (`absolutePreviewURL` differing
  from the file, 11 MS-04a: a `.youtube` pseudo-file's thumbnail, 11
  MS-59) shows that picture the same way, as `img.eureka__media-preview`
  with `width` and `height` from `dimensions` and `srcset` from
  `renditions`, and the type icon with the filename otherwise. In table
  and list the stylesheet hides the filename inside a row's
  `.eureka__file-placeholder` (`display: none`, so it is not spoken
  twice either): the Name column beside it shows the name, and the
  placeholder keeps its icon. The thumbnail modes, which have no Name
  column, show it.
- **HTML-66e** An image no browser can decode (`tif`, `tiff`, `heic`,
  `heif`, `jxl`, `jp2`; the formats a browser shows are the ones
  `@markuptips/eureka-core`'s `browserDecodes` accepts) is never an `<img>` of the original. A row
  without `renditions` whose `absolutePreviewURL` is the file itself
  renders `p.eureka__media-skeleton` in the item's own proportions
  (`--eureka-media-ratio` from `dimensions`, set by the element from
  `data-ratio`, HTML-06; 4:3 when unknown or without script) holding the
  type icon and the filename (`.eureka__media-skeleton__name`, hidden in
  table and list, where the name column shows it). A 60 MB TIFF a cloud
  source will not thumbnail (Drive renders no preview above about 50 MB,
  11 MS-51) then costs the row nothing, where an `<img>` fetched the
  whole file and showed a blank; a source that does offer a preview
  shows it like any other image. The space a
  loading image takes is 04 LAY-51.
- **HTML-66f** Link rows (entries with `link`, 11 MS-84). The media cell
  holds `a.eureka__media-link` with `href` from `link.href`,
  `target="_blank"`, `rel="noopener noreferrer"` and the host as its
  visible text (`.eureka__media-link__host`), preceded by the favicon
  rendition as `img.eureka__media-favicon` when the entry has one, else
  the link glyph. Expand is the same link. With `inlinePreviews` on, at
  Level 1+ and only in thumb, grid and masonry, the element adds, once
  the tile is near the viewport, `<iframe class="eureka__media-embed"
  sandbox="" loading="lazy" referrerpolicy="no-referrer" tabindex="-1"
  aria-hidden="true" title="Preview of {host}">` behind the link; the
  empty `sandbox` runs no script, submits no form and shares no origin,
  and a page that refuses framing leaves the favicon showing. Table and
  list never embed. The accessible name of the row stays the filename;
  the link's own name is "{host}, opens in a new tab" (hidden text).
- **HTML-66g** Text tracks (entries with `tracks`, 11 MS-04c). Every
  `<video>` the renderer emits for the entry, the row's and the path
  bar's preview alike, holds one `<track>` per item after its `<source>`
  and before the fallback text, at every level (the no-script page plays
  captions too): `kind` (default `subtitles`), `src`, `srclang` when
  known, `default` only when the API says so, and `label`, which is the
  entry's `label` or else the language named in the instance locale by
  `Intl.DisplayNames` followed by the kind when it is not subtitles
  (`track.label`: "English (captions)"), or the kind alone without a
  language (`track.kind`: "Subtitles"), so English captions and English
  subtitles read apart in the track menu. When any track's `src` is an
  absolute URL (a scheme or `//`), it is treated as cross-origin and the
  `<video>` carries `crossorigin="anonymous"`, without which the browser
  refuses the track; a relative `src` (the proxy route) leaves the
  attribute off so a video from a source without CORS keeps playing
  (11 MS-24a). The decision reads the markup only, never the page's
  origin, so the server's markup and the element's agree. A caption
  sidecar (`captionFor`) is an ordinary file row: chosen, downloaded,
  renamed and deleted like any other, never hidden unless the host set
  `hideCaptionFiles` (01). Its description (HTML-64) adds what it is:
  `item.descriptionCaption`, "{description}. {caption}", where
  `{caption}` is `item.captionFor`, "Captions (English) for clip.mp4"
  (`item.captionForNoLanguage` without a language), the kind and
  language read from the sidecar's own name.
- **HTML-66h (proposed, not built) Embedded media.** A new media kind
  `embed` for a file that is a player page elsewhere rather than bytes
  here: a YouTube video (11 §4.2), a PeerTube video, a Vimeo one. The
  entry carries `embed: { provider, url, title?, duration?, poster?,
  captions? }` (schema `entry.json`, `embed`, marked proposed), where
  `url` is the player page meant for an `<iframe>` (for YouTube the
  `youtube-nocookie.com` page; for PeerTube `/videos/embed/{uuid}` on
  the instance), and `absoluteURL` stays the watch page Expand sends
  the user to. The row is the picture the source gives (HTML-66d above)
  under a Play control named "Play {filename}", exactly as an animated
  image is still until played (HTML-66b): no request leaves the page
  for the provider until the user activates Play. On activation the row
  replaces the picture with `<iframe class="eureka__media-embed"
  src="{embed.url}?autoplay=1" title="{title}" allow="autoplay;
  fullscreen; picture-in-picture" sandbox="allow-scripts
  allow-same-origin allow-presentation"
  referrerpolicy="strict-origin-when-cross-origin">`, sized by
  `dimensions` (16:9 when unknown), one playing at a time per instance
  as HTML-66b keeps one animation playing; Escape or Pause returns the
  picture and drops the frame. Table and list never embed (the row is
  too small; they offer Play as a link to the watch page). Level 0
  shows the picture as a link to the watch page: no script, no frame.
  `type:embed` finds them in the filter; `is:captioned` (from
  `embed.captions`) is open. The kind must not be YouTube-shaped, which
  is why the second driver is PeerTube: a federated instance where
  `url` is on the instance's own origin, the picture comes from
  `/lazy-static/previews/{uuid}.jpg`, the API
  (`/api/v1/video-channels/{handle}/videos`, paged with `start` and
  `count`, no key) is public, captions are listed at
  `/api/v1/videos/{id}/captions`, and the player takes the same
  `autoplay` parameter; a kind that fits both with no provider branch
  in the client is the acceptance test. Deliberately out: oEmbed
  discovery (a request to the provider per row), provider scripts (the
  YouTube IFrame API), and playing in table or list. Open questions:
  whether `embed.url` may be any origin or only the provider the
  source names (a source should name it, so the client can refuse the
  rest); whether a chosen `embed` item hands `eureka-choose` the watch
  URL or the embed URL (both, on the entry); and the keyboard model
  inside the frame, which the provider owns.
- **HTML-66i Cards.** In thumb, grid and masonry
  modes, at Level 1+, the media cell of an entry whose `card` the host
  mapped (01 CON-12b) holds the host's element around the picture the
  cell would have held:
  `<{tag} class="eureka__card" data-card="{card}" data-path="{path}"
  data-ratio="{w} / {h}">{the picture of HTML-66 to
  HTML-66e}</{tag}>` (no `data-ratio` when the entry has no
  `dimensions`; the element sets `--eureka-media-ratio` on the card from
  it, HTML-06).
  Table and list keep the picture alone: their rows are too small for
  a card.
  - The picture is the fallback. Until the tag is defined, and for good
    when the host's script never arrives, the picture fills the
    element's box (`.eureka__card:not(:defined)`) and the tile looks as
    it does without a card. Once defined, the picture is the element's
    to use (slotted as a face of the card, moved, or removed).
  - Eureka writes the tag, the four attributes above and the first
    children, once. After that the subtree and every other attribute
    are the host's: a redraw neither removes what the card added nor
    restores what it took out (07 STATE-50b). It keeps only its own in
    step: the class, `data-card`, `data-path` and the ratio. One
    consequence: a text file with no preview from the API keeps its
    icon inside a card, since the worker-drawn thumbnail of HTML-66c
    would arrive as a change to the children.
  - The box is the picture's. `.eureka__card` is `display: block`, as
    wide as the tile, with `aspect-ratio: var(--eureka-media-ratio)`
    from the entry's `dimensions` (4 / 5 when unknown) and
    `container-type: inline-size`, so nothing moves when the element
    upgrades, masonry and windowing (10 PERF-12b) measure what they
    measured before, and a card sizes its type from its own width with
    container units. A card keeps to its box.
  - The row is unchanged. Its id, its description (HTML-64, still
    ending with `alt`, which says in a sentence what the card shows)
    and its place in the roving tabindex (HTML-63) are those of any
    row; click, double-click, the context menu and the keys do what
    they do on a picture: a click on a card focuses its row (and
    selects it in single mode), a double-click chooses it. A card MUST
    NOT stop the propagation of those events.
  - A card adds no tab stop: nothing inside it is in the tab order.
    With forty cards on screen, one focusable control each is forty
    stops before the next region. What a card can do is a host action
    (HTML-68a), reached from the path bar's toolbar, the row menu and
    its shortcut. Nothing new is needed to know which card: a row
    action's `entries` are the row's entry, and its shortcut acts on
    the focused row (07 STATE-50a), so `run` has the path and finds the
    card with `cardFor(path)` (07 STATE-52a). A card MAY also answer a
    click on itself, provided the same is offered as an action, but
    SHOULD NOT: the click still focuses the row, and a double-click
    reaches the card as two clicks before it chooses, so a card that
    turns on a click turns twice and is chosen showing the face it
    started on.
  - The card's text is real text: selectable, found by find in page,
    translated by the browser, and read by a screen reader moving
    through the cell. Hiding the face that is turned away is the
    card's job, and it hides it from everyone (`visibility: hidden` or
    `hidden`), not only from sight. So is saying a thing once: the
    row's description already ends with `alt` and the fallback picture
    carries it too, so a card that draws the same words as text SHOULD
    remove the picture or empty its `alt` once it has drawn; Eureka
    does not put either back. Movement between faces is under
    `prefers-reduced-motion: no-preference` only.
  - The colours and fonts are the host's: the element is in the host's
    page and inherits its custom properties and Eureka's (08), through
    a shadow root too. It MUST hold its contrast in both colour schemes
    and draw with system colours under forced colors, as the text
    thumbnail it replaces does (HTML-66c).
  Deliberately out: markup in an entry (a record on an open network is
  written by anyone, so the entry stays data and the host escapes what
  it draws); a template language in the configuration; cards in table
  and list; a card for a folder; and a server-rendered card (see the
  open questions). Open questions, each built the plain way for now
  (all three tile modes, no wrapper at Level 0, double-click chooses): whether the map's value should also
  take `{ tag, modes }` so a host can keep thumb mode on pictures;
  whether the Level 0 page should wrap the picture in the tag when the
  server is given the same map, so a host that renders a card's light
  DOM on the server (an `h-recipe`, say) has it before any script; and
  whether double-click inside a card should keep selecting a word
  rather than choosing the item.
- **HTML-67** Name cell: the display name (HTML-67a) with a `<wbr>`
  after every 8 characters so long names wrap. When renaming inline it
  becomes editable; Enter commits, Escape cancels, empty names are
  rejected.
- **HTML-67a Display name.** An entry MAY carry `title` (entry schema):
  the name a person knows it by, where the filename or folder name is
  only a key (a video's title for `Pancakes.youtube`, 11 MS-59; a
  record's first line for `3kabc.json`, 11 MS-91). The display name is
  `title` when present and non-empty, else the filename or folder name.
  It is what the name cell shows, what the description (HTML-64) and
  every label that names the item say ("Choose {name}", "Actions for
  {name}", the hidden name inside each action, "Open {name}" on a
  folder), what the placeholder of an unpictured file shows, what the
  filter matches (together with the filename and the `alt`, 07 STATE-10)
  and what sorting by name orders by. The filename stays the identifier:
  ids (HTML-64), `data-path`, the values the Level 0 form submits (03
  NOJS-14), the `download` name, the selected-paths list, Rename and the
  `type:` and `ext:` qualifiers all use it, and `eureka-choose` reports
  the entry unchanged.
- **HTML-68** Actions cell: a `role="toolbar"` labelled "Actions for
  {filename}" containing, in order and each only when allowed: Expand
  (`data-action="expand"`; at Level 1+ with `quickPreview` on it opens
  the Quick Preview of HTML-97 and also carries `aria-haspopup="dialog"`
  and `data-path`; a link to `absoluteURL` with `target` set to the row's id, a named
  browsing context per item, so expanding the same item again reuses its
  tab instead of opening another; the name gets an `e` prefix in the
  unlikely case the id starts with `_`, which is reserved; no
  `rel="noopener"`, because a context opened with noopener is not
  familiar to the page and could not be found again by name), Play or
  Pause (button, animated items only, label by state; HTML-66b), Choose (button), Crop (button,
  raster images only), Rename (button), Move to… and Copy to… (buttons
  with `aria-haspopup="dialog"` opening HTML-91a, `data-action="move"`
  and `"copy"`), Delete (button, class
  `dangerous`), Download (link with `download` attribute). Each control's
  visible text is the verb and its accessible name is "{verb} {filename}".
  The toolbar is one tab stop (05 KEY-B2): at Level 1+ its first control
  has `tabindex="0"` and the others `tabindex="-1"`; ArrowLeft/ArrowRight
  move between them and move the tabindex along. (Until 3.0.0-alpha.1
  every control was a tab stop, which made tabbing through a listing
  slow.) The cell is `hidden` except for the focused row and rows containing
  focus (`:focus-within`), and in thumb/grid/masonry modes its contents
  are reachable via the path bar instead. v2 marked this group
  `role="listbox"` with `role="option"` children; v3 uses toolbar.
- **HTML-68a** Host actions (01 CON-12a, Level 1+): each row-scoped
  action whose `appliesTo` holds for the entry follows the built-in
  controls of the row's toolbar (file rows and, for `folder` or `both`,
  folder rows, HTML-62), in registration order, as `<button
  type="button" class="eureka__action eureka__host-action"
  data-action="host" data-host-action="{id}" data-path="{path}">`
  with id `{row id}__host-{id}`: the optional sprite icon, the label as
  visible text, a visually-hidden " {filename}" so the accessible name
  is "{label} {filename}", and the shortcut hint and
  `aria-keyshortcuts` of HTML-96 when the action has keys (05 KEY-A1a).
  They join the toolbar's roving tabindex (05 KEY-B2) like any other
  control, and appear wherever the built-in row actions do, in the same
  order and form: the row menu of HTML-71 (`role="menuitem"` buttons
  with the same data attributes) and the path bar's copy of the toolbar
  (HTML-81). Nothing marks them as foreign; the host chose the verb.
- **HTML-68b** Alt text (01 CON-12d, Level 1+): on image rows, while a
  suggestion backend can run in the browser, the toolbar holds `<button
  type="button" class="eureka__action eureka__alt-btn" data-action="alt"
  data-path="{path}" aria-haspopup="dialog">` after Rename, with id
  `{row id}__alt`. Its verb says what the dialog will do: "Review alt
  text" when a draft is ready, "Edit alt text" when the item has `alt`
  (an empty `alt` included), else "Suggest alt text"; a visually-hidden
  " {filename}" completes the accessible name, as in HTML-68. It
  appears in the row menu (HTML-71) like the other row actions. It
  never changes the row's `<img alt>`: only a saved value does.
- **HTML-69** Dimensions cell: "{w}x{h}" or empty. File Size cell: a
  human readable size (`filesize` semantics, e.g. "95.7 KB"). Edited On
  cell: a `<time datetime="{ISO}">` with the short locale date and a
  `title` holding the long form with time zone. An entry without a date
  (`editedOn` of `0`, empty, or a value that does not parse; 11 MS-03a)
  has an empty Edited On cell and no `<time>`, a file as much as a
  folder: formatting the value would show 1 January 1970, a date nobody
  gave. The Quick Preview's details (HTML-97a) leave the date out the
  same way.
- **HTML-70** Empty states replace the rows with a single row whose cell
  spans all columns and contains a `<p role="status">`:
  while fetching, "Hold tight while we fetch {cd}" with a spinner; with
  an active filter and no matches, "Uh oh. No results found for
  \"{filter}\"" followed by links "Try another search" (focuses the
  filter) and "clear the search filter"; otherwise "Directory \"{cd}\"
  appears to be empty." followed by a link "upload some files to {cd}"
  that opens the file picker. The `<tbody>` itself MUST NOT be a live
  region (v2 set `aria-live="polite"` on it, which announces every
  re-render).
- **HTML-71** Context menu (Level 1+, thumb, grid and masonry modes only:
  table and list show the row toolbar inline, HTML-68, and keep the
  browser's own menu): v2 rendered `<menu type="context">` per row; the
  API was removed from browsers and MUST NOT be rendered. v3 renders one `<div popover="manual" role="menu" id="{p}context-menu"
  class="eureka__context-menu">` per instance, after the dialogs, only
  while a row's menu is open, labelled "Actions for {filename}" and
  carrying `data-context-for="{path}"`. Its children are the row's
  actions (HTML-68, same order, same `allow*` gating) as
  `role="menuitem"` controls with `tabindex="-1"`: `<button>` for Choose,
  Crop, Rename, Move to…, Copy to… and Delete, `<a>` for Expand and Download, each with the
  same `data-action`, `data-path`, `aria-keyshortcuts` and `<kbd>` hint
  as the toolbar (shown at full opacity in the menu). It opens on
  `contextmenu` over a row, placed at the pointer like a native menu and
  kept inside the viewport (class `eureka__context-menu--placed`, inline
  `left`/`top`), and on KEY-29 from a focused row, anchored to the row
  with CSS anchor positioning (the row carries `anchor-name` via class
  `eureka__context-anchor`) or placed under the row's start where
  anchoring is unsupported. Being `popover="manual"` it
  has no light dismiss; the element closes it on pointer down outside,
  on Escape and Tab (returning focus to the row), after any item acts,
  on resize, and when the row leaves the listing. Level 0 has no menu.

## 7. Path bar

- **HTML-71a** In thumb, grid and masonry each file's media cell ends with
  a tile menu button (`.eureka__tile-menu`, `data-action="menu"`,
  `aria-haspopup="menu"`, named "Actions for {filename}") that opens the
  row menu of HTML-71. It is shown on hover, on focus within the row and
  on the focused row, and only the focused row's button is in the tab
  order (`tabindex="0"`, others `-1`), so a tile is one tab stop plus one
  for its menu. The menu it opens hangs from the button's bottom edge,
  end-aligned to it and kept inside the viewport, not from the row like a
  keyboard-opened menu. Table and list hide it: the row toolbar (HTML-65)
  is the extra stop there.
- **HTML-80** When a row is focused or items are selected, a path bar
  renders between the listing and the choose bar with `role="status"`,
  id `{p}selected_file_names`. For a single item it shows a type icon and
  a link to `absoluteURL` whose text is `{directory}/{filename}`. For
  several selected items it shows the common directory and a read-only
  `<textarea>` labelled "Copy list of selected files" containing the
  filenames comma-separated; above 12 items the textarea sits inside a
  `<details open>` with summary "Selected Paths".
- **HTML-81** On narrow layouts the path bar additionally contains a
  `<details>` with the media preview and a copy of the actions toolbar
  (HTML-68), since the row's own actions cell is hidden in the stacked
  layout for non-table modes.

## 8. Choose bar and modals

- **HTML-90** The choose bar is a `<div class="eureka__button-bar
  eureka__choose-bar">` containing, in order: Cancel (button, class
  `dangerous`, visible text "Cancel", accessible name beginning with it
  and including "Close Media Browser"); when two or more
  items are selected and bulk download is allowed, a form posting to the
  attachments endpoint with hidden `cd`, `cs` and `zip_file[]` inputs and
  a submit "Download {n} items" (with a host's own API client, the
  address and the hidden inputs are what its `zipRequest` returns, set
  when the form is submitted; 07 STATE-51a); when two or more are selected and delete
  is allowed, a form with hidden `cd`, `cs`, `delete_file[]` and a submit
  "Delete {n} items" (class `dangerous`); and Choose (button, class
  `eureka__primary`, id `{p}choose-button`, `aria-describedby` the path
  bar). Choose is disabled until an item is focused or selected. Its
  text is "Choose" plus a visually-hidden object ("media item" or the
  filename) or, with several selected, "Choose {n} items".
- **HTML-90a** Bulk host actions (01 CON-12a, Level 1+): each action
  with scope `bulk` or `both` that applies to at least one of the chosen
  items (07 STATE-11) is a `<button type="button"
  class="eureka__host-action" data-action="host"
  data-host-action="{id}">` in the choose bar after the bulk Delete form
  and before Choose, in registration order, showing the optional icon
  and the label, with a visually-hidden object: the filename for one
  item, "{n} items" for several. With no chosen item it applies to, the
  button is not rendered (unlike Choose, there is nothing to disable
  towards). The choose bar renders at Level 1+ when there are bulk host
  actions to show even if neither `callbacks.choose` nor
  `callbacks.close` is set (an exception to 01 CON-12).
- **HTML-90b** Bulk move and copy (issue #137, Level 1+): when two or
  more items are chosen and move is offered (01 CON-04 `move`,
  `allowMove`), the choose bar holds, after the bulk Delete form and
  before the host actions, a button "Move {n} items to…" and a button
  "Copy {n} items to…" (`data-action="move-many"` and `"copy-many"`,
  `aria-haspopup="dialog"`), each opening HTML-91a for the chosen items
  (07 STATE-11).
- **HTML-91** Modals (create directory, rename, crop, confirm delete,
  move and copy, shortcuts, the Quick Preview of HTML-97) are `<dialog>`
  elements opened with `showModal()`, with an `<h2>` title, a form, and
  Cancel plus a primary action button whose names include their object
  ("Create directory {name}", "Rename {old} to {new}"). While a dialog is
  open the rest of the instance is `inert`. v2 used a `div role="dialog"`
  plus `aria-hidden` on siblings and a scrim `div role="button"`; v3 uses
  the native dialog and Escape closes it.
- **HTML-91a** Move and copy (issue #137). Level 1+ only: Level 0 has no
  rename or delete either, and the form protocol (03) has no mutation of
  existing items. "Move to…" and "Copy to…" (row toolbar HTML-68, row
  menu HTML-71, KEY-23a/KEY-23b, bulk HTML-90b) open one dialog,
  `<dialog class="eureka__modal eureka__move-modal"
  data-dialog="move|copy">`, titled "Move {item} to…" or "Copy {item}
  to…", where `{item}` is the name, or "{n} items" for several. Its
  `<form data-form="move">` (with `data-copy` for copy) holds, in order:
  a text input labelled "Destination folder" (`name="eureka__move-to"`,
  `autocomplete="off"`, `spellcheck="false"`, `autocapitalize="off"`,
  `autofocus`) whose `<datalist>` (`{p}move-list`) is the Go to folder
  list of HTML-11a and grows the same way, fetching a cut-off branch as
  the typed path reaches it; it takes the same path forms, except that
  an empty field names no folder yet (`/` is the root). Then a
  `<fieldset class="eureka__folder-picker">` with the legend "Folders"
  and one radio (`name="eureka__move-folder"`, value the folder's path)
  per folder of the loaded tree, in tree order, the root first as `./`,
  each indented by its depth: picking from the tree is a native radio
  group, so arrow keys move through it and a screen reader hears "radio,
  3 of 12" without any custom widget. A radio's accessible name is the
  folder's path (`aria-label`, which ends with the visible name, WCAG
  2.5.3), so two folders with one name read apart. The two controls
  hold one value: checking a radio writes its path into the input, and
  the radio whose path is the input's normalised value is checked.
  Radios for folders that cannot receive the items are `disabled`: the
  current folder, and when a folder is among the items, that folder and
  every folder below it. Last, Cancel and the primary button, visible
  "Move" or "Copy", named "Move {item} to {folder}" (HTML-91), disabled
  while the field is empty or names the current folder or a folder
  inside a moved one; the input's label then says why in its live text,
  "{item} is already in {folder}" or "Cannot move {folder} into itself",
  with `aria-invalid`, as the rename dialog does. Submitting resolves
  the path as Go to folder does, walking the tree and fetching branches;
  a path that names no folder keeps the dialog open with "There is no
  folder {path} in {source}." in the label and focus in the input.
  Otherwise each item is one API call (11 MS-06a), in listing order; a
  sidecar whose video is among the items is left out of the calls, since
  it travels with the video (MS-04c). The dialog closes, the moved rows
  leave the listing (pessimistic, 07 STATE-21) and focus follows 05
  KEY-B3a. The outcome is an info notification: "Moved {item} to
  {folder}." or "Copied {item} to {folder}.", the count for several
  ("Moved 3 items to {folder}."), and ", with its captions" when a
  video's sidecars went too. A failure is a danger notification naming
  the item and the reason, "There is already an item named {name} in
  {folder}" for a 409; items done before it stay done, and the listing
  is reloaded so it shows what happened.
- **HTML-91b** Drag to move (Level 2, issue #137). With move offered,
  file and folder rows carry `draggable="true"`; dragging a row onto a
  folder of the tree (its HTML-32 button) or onto a folder row (HTML-62)
  moves it there, and holding Option (Alt) when dropping copies it, as
  in Finder; the drop effect (`move` or `copy`) follows the key while
  dragging. In multiple mode a checked row carries every chosen item
  with it; any other row carries itself. A folder that cannot receive
  the items (the current folder, a dragged folder or one below it)
  refuses the drop. The folder under the pointer carries the class
  `eureka__drop-target`. The drag holds one data type,
  `application/x-eureka-paths` (JSON `{ source, paths }`), never
  `Files`, so the upload drop area (HTML-34) ignores it and a drop
  anywhere else does nothing. The request, focus and announcement are
  those of HTML-91a. Dragging is a pointer shortcut only: Move to…, Copy
  to…, their shortcuts and the bulk buttons reach every result it does
  (WCAG 2.5.7), so the drop targets carry no ARIA of their own;
  `aria-grabbed` and `aria-dropeffect` are deprecated and are not used.
- **HTML-95** Shortcuts dialog (05 KEY-A5): `<dialog class="eureka__modal
  eureka__shortcuts-modal">` titled "Keyboard Shortcuts", an introductory
  sentence, then one `<table class="eureka__shortcuts">` per scope with a
  `<caption>` ("Anywhere in the browser", "With an item focused"), each
  row a `<th scope="row">` description and a cell of `<kbd>` keys joined
  by "+", several chords separated by commas, runs of more than four
  chords shown as "first to last". A single Close button. The dialog opens
  with focus on its title (`<h2 tabindex="-1" autofocus>`), so it starts at
  the top and the arrow and page keys scroll it; Tab reaches Close.
  (Through 3.0.0-alpha.1 Close had `autofocus`, and because it sits after
  the long tables the dialog opened scrolled to its end.) Opened by the
  `?` binding or the "Keyboard Shortcuts" button beside the "Media Content"
  heading (`.eureka__heading > button.eureka__help-button[aria-haspopup="dialog"]`:
  the `keyboard` sprite icon, a visually-hidden label and a `title`), Level
  1+ only. The button rests knocked back and fades in on keyboard use (06
  A11Y-55); the root carries `data-keyboard="true"` while the instance is
  being driven from the keyboard.
- **HTML-96** Shortcut hints (Level 1+): controls whose action has a
  keymap binding carry `aria-keyshortcuts` with every chord ("Enter",
  "Alt+Shift+U", "Alt+Space") and end with `<kbd class="eureka__kbd"
  aria-hidden="true">` showing the first chord compactly ("⌥⇧U" on a Mac,
  "Alt+Shift+U" elsewhere; "Del", "Esc", arrows as glyphs). The hint is
  hidden from assistive technology so the accessible name stays the verb
  plus its object; the binding is exposed through `aria-keyshortcuts` and
  the shortcuts dialog. Hinted controls: the row's Expand, Choose, Rename,
  Move to…, Copy to… and Delete; the upload control and the panel's upload and new-directory
  buttons; the filter and Go to folder (hint in their labels); the panel toggle. Hints
  always occupy their space and rest faintly visible at the lowest
  opacity that keeps 4.5:1 (06 A11Y-55), so nothing moves and nothing
  appears on a click (one that appeared under the pointer once widened
  the control, slid the select beside it away and closed its open list);
  they come to full opacity with keyboard use, on hover or visible focus
  of their control, and while the shortcuts dialog is open, like the
  Keyboard Shortcuts button, and are not shown on narrow layouts. The
  user decides whether they appear at all: the welcome notification
  (`data-notification="welcome"`, Level 1+) reads "Welcome to Eureka."
  followed by `label.eureka__hints-toggle` holding `<input type="checkbox"
  data-control="hints">`, ticked by default, with the text "Show keyboard
  hints.", then the Learn more link; unticking it sets
  `view.hints` false (persisted, 07 STATE-30), the instance root carries
  `data-hints="false"`, and every `<kbd>` hint is `display: none` in
  every state, the context menu included, until it is ticked again.
- **HTML-97 Quick Preview (Level 1+).** Expand shows the item large in
  a modal over the listing. Through 3.0.0-alpha.27 Expand only opened
  the file in a tab, which for a record shows JSON. With `quickPreview`
  on (01, the default), a plain activation of Expand (a click or Enter
  on the row's link, the path bar's copy or the row menu's item, Space
  on the link, or the shortcut of 05 KEY-21) opens
  `<dialog class="eureka__modal eureka__preview-modal"
  data-dialog="preview" data-path="{path}"
  aria-labelledby="{title id}">` with `showModal()`, after the
  `eureka-expand` event of 07 STATE-50c. In order it holds:
  1. A header: an `<h2>` with the entry's display name (HTML-67a) and a
     Close button ("Close", `data-action="dialog-cancel"`), which takes
     focus on open (05 KEY-B12).
  2. The body, `div.eureka__preview__body` (`role="group"`, labelled by
     the title, `tabindex="0"`): the dialog's only scroller, and a tab
     stop so that it scrolls from the keyboard. It holds Eureka's own
     view (HTML-97a) or the host's element (HTML-97b).
  3. A bar of controls, each only when allowed and each named with the
     item ("Choose {name}"): Choose (single mode, `allowChoose`; it
     selects and chooses the item, as Enter on the row does, and the
     dialog closes); Play or Pause for an animated item (HTML-66b);
     "Open in a new tab", a link with the `href` and `target` of the
     row's Expand link, so it reuses the item's tab (HTML-68); and
     Download (`allowDownload`).

  The Expand control stays a link: a click with a modifier key or with
  another button is left to the browser, so opening in a new tab,
  copying the address and the browser's own link menu keep working, and
  Level 0 and Level 1 share one piece of markup. The dialog fits the
  viewport with a margin and only its body scrolls. The page behind is
  dimmed by the backdrop, as for every modal; a pointer press on the
  backdrop closes the preview, which holds no input to lose. Closing
  removes the dialog from the document. When the previewed item leaves
  the listing (a refresh that no longer holds it) the preview closes.
  Folders have no Expand and no preview. Level 0 is unchanged: Expand
  is the plain link.
- **HTML-97a Eureka's own view.** For an entry with no host preview
  element the body holds `div.eureka__preview__media` with, by kind:
  - an image the browser decodes: an `<img>` of the file itself
    (`absoluteURL`, not the thumbnail), with `srcset` from `renditions`
    and a `sizes` that describes the dialog (HTML-66a), `width` and
    `height` from `dimensions`, scaled down to fit and never enlarged;
    `alt` follows HTML-66;
  - video and audio: the element of HTML-66 with `controls`, the poster
    and the text tracks (HTML-66d, HTML-66g); nothing plays on open;
  - an animated item: its still, which the bar's Play and Pause control
    starts and stops (HTML-66b);
  - anything else: what its row shows (the source's preview picture
    with the entry's `alt`, HTML-66c to HTML-66e, else the type icon and
    the display name).

  Below it, a `dl.eureka__preview__details` of what the table's columns
  show: the filename when the title is a display name (HTML-67a), the
  dimensions (and pages), the file size and the edited date, each only
  when known.
- **HTML-97b The host's preview element.** For an entry whose `card`
  is in `previews` (01 CON-12c) the body holds `<{tag}
  class="eureka__preview__content" data-card="{card}"
  data-path="{path}">{the view of HTML-97a}</{tag}>`, in every mode.
  - The view of HTML-97a is the fallback: it shows until the tag is
    defined, and for good when the host's script never arrives.
  - Eureka writes the tag, the three attributes and the first children
    once. After that the subtree and every other attribute are the
    host's, as for a card (HTML-66i): a redraw changes nothing in it.
    The element is handed its `entry` as a card is (07 STATE-50b) and
    MAY load more itself. One element stands for one entry: a preview
    of another item is a new element.
  - Unlike a card, it MAY hold focusable content: it sits in a modal,
    not in the grid. Its headings start at `<h3>`, under the dialog's
    title. Meeting WCAG inside it is the host's job.
  - It MUST NOT stop the propagation of Escape unless it used the key
    (05 KEY-B5a).
- **HTML-97c (proposed, not built) A second step.** Three additions
  are designed and deferred: a text-like file shown as text (its first
  64 KB in a `<pre>`, set as text and never parsed as HTML) in place of
  the picture of its first lines; Previous and Next controls with
  ArrowLeft and ArrowRight, over the files of the listing as filtered
  and sorted; and, in multiple mode, a checkbox in the bar kept in step
  with the row's. Considered and not adopted: a PDF viewer in the
  dialog (HTML-66d keeps the browser's viewer in its own tab), rendered
  Markdown or HTML (the client never parses a string from a source as
  HTML, 01 CON-12b), host actions in the bar (their `run` finds the
  tile's card, not the dialog's element), Rename, Move and Delete there
  (the state holds one dialog), and the preview in the page URL.
- **HTML-92** Create directory form: a text input labelled "Create a new
  Directory in {cd}". Rename form: a text input labelled "New name"
  prefilled with the current name. Crop form: see 06 for its controls;
  it is Level 2.
- **HTML-93** Alt text dialog (01 CON-12d): `<dialog class="eureka__modal
  eureka__alt-modal">` titled "Alt text for {name}" (HTML-67a). Two states:
  - **Before the model is on the device** (availability `downloadable`
    or `downloading`): what will be used ("Eureka can suggest alt text
    with {model}. It runs on this device, so the picture never leaves
    your browser."), the download size when known, a `<progress>` and a
    `role="status"` line while downloading, and a `data-action=
    "alt-download"` button. Nothing downloads before that button is
    pressed, and its click is the user activation the browser requires.
  - **Otherwise**: `<form data-form="alt" data-path>` holding the
    picture (`aria-hidden`, it is the subject, not content), the current
    alt text ("Current alt text: {alt}", "This picture has no alt text
    yet." or "This picture is marked as decorative."), for a remote
    backend a line naming who receives the picture, a `<textarea
    name="alt">` labelled "Alt text" and described by the hint "Written
    by a model as a suggestion. Check it against the picture before
    saving." and a character counter ("{n} of {max} characters", or
    "{n} characters; {max} or fewer reads best" past the target), a
    `role="status"` line ("Writing a suggestion…", "Suggestion ready.
    Check it against the picture.", "No suggestion: {reason}"), an
    `role="alert"` paragraph when saving failed, and the buttons Suggest
    again (`data-action="alt-suggest"`), Cancel, Mark as decorative
    (`data-action="alt-decorative"`, described by a hint that says when
    to use it) and Save alt text (`type="submit"`). Without
    `callbacks.altAccept` the last two are replaced by Copy alt text
    (`data-action="alt-copy"`) and a line saying the text cannot be
    stored here.
  The field holds, in order: what the person typed, the draft, the
  item's `alt`. A draft arriving after the person typed does not
  replace their text. Opening the dialog for an item without `alt`
  writes a draft at once when the model is ready; an item with `alt`
  gets one only on Suggest again. The textarea is `aria-busy="true"`
  while a draft is written and Save is disabled while it is written or
  saved. Closing the dialog stops its draft.

## 9. Stable hooks (classes and ids)

Informative mapping used by the stylesheet. Hosts MAY style these.

| Hook | Element |
|---|---|
| `.eureka-root` | the mount element supplied by the host |
| `.eureka` | instance root (HTML-01) |
| `.eureka__browse-content` | wrapper of source panel + stage |
| `.eureka__pathbrowser` `#{p}pathbrowser` | source panel |
| `.eureka__media-source-selector`, `.eureka__tree`, `.eureka__drop-area`, `.eureka__drop-area-zone`, `.eureka__tree-bar` | source panel parts |
| `.eureka__stage`, `.eureka__stage__filter-view` | stage, stage header |
| `.eureka__choose-radio`, `.eureka__search-bar`, `.eureka__tree-toggle`, `.eureka__media-directory-selector`, `.eureka__goto`, `.eureka__sort-select`, `.eureka__upload-form`, `.eureka__layout-chooser`, `.eureka__icon-radio-btns` | header and toolbar parts |
| `.eureka__table-wrapper`, `.eureka__table` | listing |
| `.eureka__th-media`, `.eureka__th-filename`, `.eureka__th-actions`, `.eureka__th-dimensions`, `.eureka__th-file-size`, `.eureka__th-edited-on`, `.eureka__choose` (th and td) | header cells |
| `.eureka__td-media`, `.eureka__td-filename`, `.eureka__context-row`, `.eureka__dimensions`, `.eureka__file-size`, `.eureka__edited-on` | row cells |
| `.eureka__media-skeleton`, `.eureka__media-skeleton__name` | an undecodable image's tile and its name (HTML-66e) |
| `.eureka__card` | the host's card element in a tile (HTML-66i) |
| `.eureka__preview-modal`, `.eureka__preview__body`, `.eureka__preview__media`, `.eureka__preview__details`, `.eureka__preview__content` | the Quick Preview, its scroller, Eureka's own view and the host's element (HTML-97) |
| `.eureka__pages` | the page count after the dimensions of a multi-page original (11 MS-76) |
| `.eureka__loaded` | an image that has painted; the element sets it (04 LAY-51) |
| `.eureka__media-link`, `.eureka__media-link__host`, `.eureka__media-favicon`, `.eureka__media-embed` | a web link's row: the link, its host, its favicon, its inline preview (HTML-66f, planned) |
| `.eureka__focused-media-item` | the focused row (v2 also toggled this by hand; v3 relies on `:focus-within`) |
| `.eureka__context-buttons`, `.eureka__button-bar` | action toolbars |
| `.eureka__pathbar`, `#{p}selected_file_names` | path bar |
| `.eureka__choose-bar`, `#{p}choose-button`, `.eureka__primary`, `.dangerous` | choose bar |
| `.eureka__modal`, `.eureka__modal-panel`, `.eureka__crop-modal`, `.eureka__move-modal`, `.eureka__folder-picker` | dialogs |
| `.eureka__drop-target` | the folder a dragged row would land in (HTML-91b) |
| `.eureka__notification-wrapper`, `.eureka__sticky-bar`, `.eureka__dangerous` | notifications |
| `.eureka__hints-toggle` | the welcome banner's "Show keyboard hints" checkbox label (HTML-96) |
| `.visually-hidden` | screen-reader-only text |
| `svg.icon.icon-{name}` | inline SVG icons via `<use href="{sprite}#icon-{name}">`, always `aria-hidden="true"` |
