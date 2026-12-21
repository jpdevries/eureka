# @markuptips/eureka-css

## 3.0.0-alpha.32

### Patch Changes

- [#252](https://github.com/markuptips/eureka/pull/252) [`fb3c5da`](https://github.com/markuptips/eureka/commit/fb3c5da273a492a5516895401620cc2235d3cbd9) Thanks [@jpdevries](https://github.com/jpdevries)! - A file without a date shows no date, and a file without a preview shows its name once.

  - An entry whose `editedOn` is `0`, empty or unparseable has an empty Edited On cell, no date in its description and none in the Quick Preview, a file as much as a folder; it used to read 1 January 1970 (02 HTML-69, 11 MS-03a). `hasDate()` in `@markuptips/eureka-core` is the test. Two new messages, `item.descriptionNoDate` and `item.descriptionNoDimensionsNoDate`, carry the description without the date clause; a translator that lacks them gets the English text.
  - In table and list, a row's placeholder for a file with no preview keeps its icon and leaves the name to the Name column beside it; the thumbnail modes still show the name in the tile (02 HTML-66d).

## 3.0.0-alpha.31

### Patch Changes

- [#249](https://github.com/markuptips/eureka/pull/249) [`cf39c8f`](https://github.com/markuptips/eureka/commit/cf39c8fc15ccd119235b7ae1e80c2d0dad63f267) Thanks [@jpdevries](https://github.com/jpdevries)! - Three small faults.

  - **Crop follows the upload capability** (01 CON-04). A crop is saved as an upload, so Crop is now offered only where
    uploading is: `allowCrop`, `allowUploads` and the source's `upload` capability. On a read-only source the Crop form
    used to open and drop its result without a message.
  - **A short, wide viewport no longer leaves the listing without height** (04 LAY-02a). At 640 by 400 CSS pixels (a
    1280 by 800 window at 200% zoom) the full-height frame left the listing body 6px tall. The default document now pins
    the frame to the viewport only when it is at least `45em` tall, or `50em` wide and `30em` tall; otherwise the page
    scrolls. A `.eureka-root--fill` or fullscreen root scrolls the instance whole in the same case. A host that bounds
    the root in its own page needs the same media query in its own CSS.
  - **Closing the source panel from inside it keeps focus** (05 KEY-B6). Control+; with focus in the panel moved focus to
    the document body; it now goes to the panel's toggle.

## 3.0.0-alpha.30

### Minor Changes

- [#245](https://github.com/markuptips/eureka/pull/245) [`1ee9f6e`](https://github.com/markuptips/eureka/commit/1ee9f6e8555ebd9a75f9fa10ef76efdf111240ed) Thanks [@jpdevries](https://github.com/jpdevries)! - The directory tree is one tab stop, moved through with the arrow keys (05 KEY-B13, 02 HTML-32).

  Through alpha.29 every directory in the source panel was two tab stops, its disclosure and its name, so a panel with
  25 directories put up to 50 stops before the listing. The tree now follows the WAI-ARIA tree view pattern:

  - Tab enters the tree at the current directory, or at the item the keyboard was last on, and one more Tab leaves it.
  - ArrowDown and ArrowUp move between the directories that are shown; Home and End go to the first and last.
  - ArrowRight opens a directory, then moves to its first subdirectory. ArrowLeft closes it, then moves to its parent.
  - Enter or Space goes into the directory, with focus kept on it.
  - Typing a character moves to the next directory whose name starts with it.
  - The shortcuts reference lists these keys under "In the directory tree".

  **Markup changed.** The root node is `role="tree"`. A directory's name is `<span class="eureka__tree-link"
role="treeitem">` (it was a `<button>` with the same class), with `aria-level`, `aria-posinset`, `aria-setsize`,
  `aria-expanded` and, for the current directory, `aria-current="page"` as before. Its children list is `role="group"`.
  The `<details>` disclosure stays for the pointer, hidden from assistive technology and out of the tab order; a click on
  it leaves focus on the directory's item. A host selector written as `button.eureka__tree-link` no longer matches:
  select by the class.

## 3.0.0-alpha.29

## 3.0.0-alpha.28

### Minor Changes

- [#242](https://github.com/markuptips/eureka/pull/242) [`d181e80`](https://github.com/markuptips/eureka/commit/d181e809edbe4de0095da47f2396021f3522a9f1) Thanks [@jpdevries](https://github.com/jpdevries)! - Quick Preview (02 HTML-97): Expand opens a modal over the listing with the item large, in place of a browser tab.

  Through alpha.27 Expand opened the file in a tab, which for a record (a recipe, a post) shows JSON. Now, at Level 1+,
  a plain activation of Expand opens a native modal `<dialog>` named by the item. Eureka draws the dialog: the title,
  Close, Choose (single mode), Play or Pause for an animated item, "Open in a new tab" and Download. The body is:

  - the host's element, for an entry whose `card` is in the new `previews` map (01 CON-12c): `previews: {
"exchange.recipe.recipe": "recipe-preview" }` in the configuration, or the element's `previews` property (React:
    the `previews` prop). It works in every mode, table and list included, is handed `entry` as a card is, and unlike a
    card may hold links and buttons. Eureka's own view is its fallback until the tag is defined;
  - Eureka's own view otherwise (HTML-97a): the picture from the file itself, the video or audio with controls, or the
    source's preview picture, and below it the details the table's columns show.

  Keys (05 KEY-B10, KEY-B12): Space on a row opens the preview in single mode, where it used to select without
  choosing; opening the preview selects the item, so marking one and committing with Choose still works. Multiple mode
  keeps Space for the checkbox. Alt+Space opens the preview in both modes. Focus starts on Close, so Space again shuts
  it; Escape and a press on the backdrop do too, and focus returns to the item's row, looked up by path. A held key
  acts once: key repeats of Space and Enter are ignored on rows and in the preview.

  For hosts: `eureka-expand` (07 STATE-50c), a cancelable event with `detail { source, entries }`, fires before a
  preview opens; cancel it to show a dialog of your own and hand focus back with the new `focusItem(path)` method
  (STATE-52c). `dismiss()` closes the preview first. The Expand control stays a link, now with `data-action="expand"`
  in the contract, `data-path` and `aria-haspopup="dialog"`: a click with a modifier key still opens the tab.
  `quickPreview: false` (attribute `no-quick-preview`, React `noQuickPreview`) gives the earlier behaviour back,
  Space included. Level 0 is unchanged.

  Changed in passing: the shortcuts dialog shows one row per action with the chords live in the current choose mode,
  and `shortcut.expandItem` now reads "Preview the item" (`shortcut.expandItem.tab` keeps the old text for
  `quickPreview: false`). Catalogues in other languages need both strings and `openInNewTab`.

  Not done here, and written into the spec as proposed (HTML-97c): text files shown as text, Previous and Next inside
  the preview, and a checkbox there in multiple mode. Not tested: a screen reader, and Alt+Space on Windows, where it
  is also the window's system menu.

### Patch Changes

- [#242](https://github.com/markuptips/eureka/pull/242) [`d181e80`](https://github.com/markuptips/eureka/commit/d181e809edbe4de0095da47f2396021f3522a9f1) Thanks [@jpdevries](https://github.com/jpdevries)! - The shipped stylesheet carries no comments (10 PERF-26): `dist/eureka.css` goes from 12.3 kB to 7.9 kB gzip with
  the same rules, byte for byte once comments and blank lines are set aside. The commented source still ships in
  `src/`. The budget had 4 bytes left; this is the room the Quick Preview's styles needed.

## 3.0.0-alpha.27

### Patch Changes

- [#240](https://github.com/markuptips/eureka/pull/240) [`743f589`](https://github.com/markuptips/eureka/commit/743f58924655644b0082d509c24b6c8de91e2caf) Thanks [@jpdevries](https://github.com/jpdevries)! - Three layout fixes reported from a host that embeds the browser in a dialog (04 LAY-34a, 08 THEME-09).

  - **Masonry in the wide frame no longer runs off sideways.** The listing body was a scroll container with a fixed
    height, and a multi-column box with a fixed height adds columns in the inline direction: 200 items ran ten frames
    wide. In masonry the table now scrolls and the body takes the height of its content.
  - **Masonry below 40em keeps to the width of its frame.** The table sized itself to its content, so one tile with a
    wide minimum (a host card) doubled across two columns pushed the listing off the screen. The table is now
    `inline-size: 100%` with `table-layout: fixed`.
  - **Icons declare `display: inline-block`.** A host reset that makes every `svg` a block (Tailwind's preflight) put
    a sort arrow on its own line under its label. A reset in a layer that comes after Eureka's still wins: order the
    layers so `eureka` follows the reset, for example `@layer theme, base, eureka, components, utilities;`.

  Hosts that carried workarounds for these can remove them. Nothing else changes: the masonry rules lost a few
  declarations that only repeated the shared tile rule.

## 3.0.0-alpha.26

## 3.0.0-alpha.25

### Patch Changes

- [#236](https://github.com/markuptips/eureka/pull/236) [`422521a`](https://github.com/markuptips/eureka/commit/422521a80178e5c4fe0f3fb3c97aefe30130bae8) Thanks [@jpdevries](https://github.com/jpdevries)! - Three fixes for a host that shows the browser in its own dialog, from another origin.

  **Server: `allowOrigin` and `publicUrl`** (11 MS-09b, MS-09c; `--allow-origin` and `--public-url` on the CLI).
  `allowOrigin` lists the origins whose pages may read the server (or `*`) and puts the CORS headers on every response,
  the file bytes, thumbnails and previews included, and answers preflights. `publicUrl` is how browsers reach the server:
  root-relative URLs in listings are answered absolute under it. Neither is on unless set.

  **Stylesheet: the root lays itself out** (04 LAY-10a, LAY-12a). The rule that makes `.eureka-root` a column sat inside
  the container query the root itself is the container of, so it never applied and every host had to repeat
  `display: flex; flex-direction: column` or get a listing that did not scroll. It now applies at every width: bound the
  root's block size and the listing scrolls inside it. The listing body no longer sets `overscroll-behavior: contain`,
  which kept the wheel from the page or the root whenever the listing itself had nothing to scroll; scrolling past the
  listing's end now chains to whatever scrolls next. The default document of `@markuptips/eureka-html` drops its own copy
  of the root's `display: flex`.

  **Element: Escape belongs to the innermost layer** (05 KEY-B5a, 07 STATE-52b). Escape inside one of the browser's own
  dialogs no longer bubbles to a host dialog; Escape in the filter clears its text in every browser; and an Escape with
  nothing to dismiss (no dialog, no menu, an empty filter, nothing checked) is no longer cancelled, so a native
  `<dialog>` around the browser can be closed from the listing. New `dismiss()` does what Escape would do and returns
  whether anything was dismissed, for dialog libraries that hear the key before the element can.

## 3.0.0-alpha.24

### Minor Changes

- [#234](https://github.com/markuptips/eureka/pull/234) [`6fccd62`](https://github.com/markuptips/eureka/commit/6fccd62a81be963b43ed1b77c19a697aaef6c8b1) Thanks [@jpdevries](https://github.com/jpdevries)! - Host-defined cards (01 CON-12b, 02 HTML-66i): draw an entry with an element of your own in place of its picture.

  The source says what kind of thing an entry is with a name, `card` (11 MS-04f): data, never markup. The host maps
  names to custom elements it defines, `cards: { "exchange.recipe.recipe": "recipe-card" }`, in the configuration (it
  is JSON) or as the element's `cards` property (React: the `cards` prop). In thumb, grid and masonry modes, at Level
  1+, the tile then holds `<recipe-card class="eureka__card" data-card data-path>` around the picture it would have
  shown. The picture is the fallback until the tag is defined; after that the element's children are the host's and a
  redraw leaves them alone. The element is handed the entry as its `entry` property once the tag is defined, and again
  when a refresh brings a different object (07 STATE-50b). The card has the picture's box (the entry's proportions,
  4 / 5 when unknown) and is a size container, so nothing moves when it upgrades.

  The row is unchanged: its description, focus, choosing and keys are those of any row, and a card adds no tab stop.
  What a card can do is a host action, which reaches it with the new `cardFor(path)` method (07 STATE-52a). Table and
  list keep the picture, as does Level 0.

  The AT Protocol source sets `card` to the record's collection NSID, so a host draws a lexicon by naming it.
  `normalizeCards`, `cardTagFor` and `CARD_MODES` are exported from the core. The demo's client-only page draws Bluesky
  posts as cards that turn over.

## 3.0.0-alpha.23

## 3.0.0-alpha.22

## 3.0.0-alpha.21

### Patch Changes

- [#226](https://github.com/markuptips/eureka/pull/226) [`ac202a5`](https://github.com/markuptips/eureka/commit/ac202a5ce3b60e1c8a8f18041a190bfa874b9681) Thanks [@jpdevries](https://github.com/jpdevries)! - A YouTube channel as a read-only media source (spec 11 §4.2): `createYouTubeSource({ channelId, apiKey })` lists the
  channel's playlists as folders and its uploads at the root, every video a `.youtube` pseudo-file whose `absoluteURL`
  is the watch page, with `title`, `duration` and a `youtube` object (`videoId`, `captions`, `embeddable`, `embedUrl`)
  for a host that renders its own player. Thumbnails are proxied from `i.ytimg.com` through the preview route with 16:9
  renditions; the API key never reaches the page; one quota unit per 50 videos, listings cached fifteen minutes. CLI
  `--youtube-channel` with `YOUTUBE_API_KEY`. Any other kind of file a source pictures now shows that picture in the row
  (02 HTML-66d), and `.youtube` gets the video glyph. The `embed` media kind for playing hosted video in place is
  proposed in 02 HTML-66h, not built.

## 3.0.0-alpha.20

### Patch Changes

- [#223](https://github.com/jpdevries/eureka/pull/223) [`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735) Thanks [@jpdevries](https://github.com/jpdevries)! - First release published from CI with npm trusted publishing, so every package now carries a provenance attestation. The `eureka-server` bin entry is normalised to `dist/cli.js`.

## 3.0.0-alpha.19

### Patch Changes

- [#220](https://github.com/jpdevries/eureka/pull/220) [`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738) Thanks [@jpdevries](https://github.com/jpdevries)! - The packages are published under the `@markuptips` scope (`@markuptips/eureka`, `@markuptips/eureka-core`, `@markuptips/eureka-html`, `@markuptips/eureka-css`, `@markuptips/eureka-react`, `@markuptips/eureka-server`, `@markuptips/eureka-data-grid`), following the organisation's rename from mrktps. Nothing was published under `@mrktps`; imports, `package.json` dependencies and the install instructions change scope, nothing else.

## 3.0.0-alpha.18

## 3.0.0-alpha.17

## 3.0.0-alpha.16

## 3.0.0-alpha.15

## 3.0.0-alpha.14

## 3.0.0-alpha.13

## 3.0.0-alpha.12

## 3.0.0-alpha.11

## 3.0.0-alpha.10

## 3.0.0-alpha.9

## 3.0.0-alpha.8

## 3.0.0-alpha.7

## 3.0.0-alpha.6

## 3.0.0-alpha.5

## 3.0.0-alpha.4

## 3.0.0-alpha.3

## 3.0.0-alpha.2

## 3.0.0-alpha.1

### Patch Changes

- First published alpha of Eureka 3: the framework-free core, the HTML
  renderers, the stylesheet, the `<eureka-browser>` element, the React
  wrapper and the reference Node server, as specified in `spec/` and
  verified by the conformance suite (Level 0, enhanced and narrow projects,
  axe clean). Highlights since the 2.0 line: one spec and one conformance
  suite for every implementation, native dialogs and masonry without
  JavaScript layout, a worker for parsing, sorting and filtering (5,000
  items in about a second), keyboard navigation as a WAI-ARIA grid with a
  built-in shortcuts reference, message catalogs as files, and a React 19
  adapter. See `docs/migrating-from-v2.md`.
