# @markuptips/eureka

## 3.0.0-alpha.32

### Patch Changes

- Updated dependencies [[`fb3c5da`](https://github.com/markuptips/eureka/commit/fb3c5da273a492a5516895401620cc2235d3cbd9)]:
  - @markuptips/eureka-core@3.0.0-alpha.32
  - @markuptips/eureka-html@3.0.0-alpha.32
  - @markuptips/eureka-css@3.0.0-alpha.32

## 3.0.0-alpha.31

### Minor Changes

- [#250](https://github.com/markuptips/eureka/pull/250) [`6a68dc4`](https://github.com/markuptips/eureka/commit/6a68dc48d14fdd9cbf8d4735043ad7df1b5eddbd) Thanks [@jpdevries](https://github.com/jpdevries)! - Markup carries no `style` attribute, so a strict Content Security Policy has nothing to refuse (02 HTML-06).

  A policy whose `style-src` has no `'unsafe-inline'` refuses inline `style` attributes. Eureka wrote six kinds, and
  under such a policy all were lost: a windowed listing's spacers had no height, so its scrollbar showed a fraction of
  the true length. The values now travel as data attributes (`data-ratio`, `data-depth`, `data-block-size`) and the
  element sets them through the CSSOM after each draw, which the policy allows.

  **Markup change.** A host that read `style="--eureka-media-ratio: …"` from the markup reads `data-ratio="W / H"`
  instead; the custom property itself is still set on skeleton tiles and cards. `applyDataStyles(root)` is exported for
  a host that draws Eureka's markup itself. Without script a skeleton tile has the default proportions.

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

- Updated dependencies [[`6a68dc4`](https://github.com/markuptips/eureka/commit/6a68dc48d14fdd9cbf8d4735043ad7df1b5eddbd), [`cf39c8f`](https://github.com/markuptips/eureka/commit/cf39c8fc15ccd119235b7ae1e80c2d0dad63f267)]:
  - @markuptips/eureka-html@3.0.0-alpha.31
  - @markuptips/eureka-css@3.0.0-alpha.31
  - @markuptips/eureka-core@3.0.0-alpha.31

## 3.0.0-alpha.30

### Minor Changes

- [#247](https://github.com/markuptips/eureka/pull/247) [`d1f3c75`](https://github.com/markuptips/eureka/commit/d1f3c7520ffa4f19afeefeb42ac921be029e598f) Thanks [@jpdevries](https://github.com/jpdevries)! - The element's `api` property: hand `<eureka-browser>` your own API client (07 STATE-51a).

  `el.api = myClient`, an object with the methods of `EurekaApi` (`listSources`, `listTree`, `listDirectory`, the
  mutations, `zipRequest`), for a page with no server of its own. Set it before the element connects, before it is
  defined, or later (a running instance restarts). It wins over the `api` attribute, and the engine then runs on the main
  thread whatever `worker` says, since an object cannot cross into a Worker.

  - Every listing and change goes through the object; an error it throws is shown as a REST failure is.
  - The bulk download asks `zipRequest()` when its form is submitted and posts to the `url` it returns with the `fields`
    it returns. If it throws, nothing is posted and the element shows "Could not download the items: {error}" (new message
    `download.failed`) and fires `eureka-error`. With `no-download` it is never asked.
  - The element fetches nothing else itself: previews are the `absolutePreviewURL` the entries carry, and an entry
    without one shows its file icon. `thumbnails="client"` does nothing with an object set.
  - The property also takes a string and writes it as the `api` attribute, so frameworks that set a property whenever
    the element has one of that name keep working with `api="/base/"`.

  React: `<EurekaBrowser api={myClient}>` sets the property; a string stays the attribute.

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

### Patch Changes

- Updated dependencies [[`d1f3c75`](https://github.com/markuptips/eureka/commit/d1f3c7520ffa4f19afeefeb42ac921be029e598f), [`1ee9f6e`](https://github.com/markuptips/eureka/commit/1ee9f6e8555ebd9a75f9fa10ef76efdf111240ed)]:
  - @markuptips/eureka-core@3.0.0-alpha.30
  - @markuptips/eureka-html@3.0.0-alpha.30
  - @markuptips/eureka-css@3.0.0-alpha.30

## 3.0.0-alpha.29

### Minor Changes

- [#161](https://github.com/markuptips/eureka/pull/161) [`5710d9b`](https://github.com/markuptips/eureka/commit/5710d9bd77a8901d246cb9b3f90099999534bf66) Thanks [@jpdevries](https://github.com/jpdevries)! - Alt text suggestions, phase 1 (spec 01 CON-12d, 02 HTML-68b and HTML-93, 06 A11Y-20a, 07 STATE-50d, 10 PERF-29). Off by
  default. A model drafts alt text for a picture and a person edits it, saves it, marks the picture as decorative or
  discards it. A draft is never saved on its own.

  Turning it on says where pictures are described; there is no bare `true`:

  - `altSuggestions: 'on-device'` (attribute `alt-suggestions="on-device"`, React `altSuggestions="on-device"`): the model
    built into the visitor's browser, so a picture never leaves it. Today that is Chrome's Prompt API, which `'prompt-api'`
    names directly. Where no built-in model can run, the feature is absent: no control, no dialog, no message.
  - `altSuggestions: { backend, …options }`: `backend` is required and is one of those names, or your own function
    `(image, context, { signal }) => Promise<string>` or backend object. Eureka treats your function as remote and tells
    the person their picture is sent to it. Options: `maxLength`, `language`, `systemPrompt`, `concurrency`,
    `maxImageSize`, `minImageSize`, `cache`, `shouldGenerate`, `getContext`.
  - `true`, an empty attribute or an object without `backend` leaves the feature off, with a console warning.

  Saving is the host's: the dialog offers Save only with `callbacks.altAccept(entry, text, detail)` (React
  `onAltAccept(detail)`), and Copy without it. Events `eureka-alt-status`, `-suggestion`, `-accept` (cancelable, with
  `waitUntil`), `-reject` and `-error`, each with a matching callback. A saved value reaches the store as
  `items/altChanged`.

  The feature's code is its own file, `js/eureka-alt.js` (about 5.5 kB gzip), fetched when the browser is idle and only
  when `altSuggestions` is on; the server package serves it at `/assets/js/eureka-alt.js`. The dialog's styles travel in
  that file, so `eureka.css` is unchanged. The element's main script grows by about 3.9 kB gzip whether the feature is on
  or not.

  Not tested: a real draft from Chrome's built-in model in this build's checks (the tests use a stand-in backend), and a
  screen reader.

### Patch Changes

- Updated dependencies [[`5710d9b`](https://github.com/markuptips/eureka/commit/5710d9bd77a8901d246cb9b3f90099999534bf66)]:
  - @markuptips/eureka-core@3.0.0-alpha.29
  - @markuptips/eureka-html@3.0.0-alpha.29
  - @markuptips/eureka-css@3.0.0-alpha.29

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

- Updated dependencies [[`d181e80`](https://github.com/markuptips/eureka/commit/d181e809edbe4de0095da47f2396021f3522a9f1), [`d181e80`](https://github.com/markuptips/eureka/commit/d181e809edbe4de0095da47f2396021f3522a9f1)]:
  - @markuptips/eureka-core@3.0.0-alpha.28
  - @markuptips/eureka-html@3.0.0-alpha.28
  - @markuptips/eureka-css@3.0.0-alpha.28

## 3.0.0-alpha.27

### Patch Changes

- Updated dependencies [[`743f589`](https://github.com/markuptips/eureka/commit/743f58924655644b0082d509c24b6c8de91e2caf)]:
  - @markuptips/eureka-css@3.0.0-alpha.27
  - @markuptips/eureka-core@3.0.0-alpha.27
  - @markuptips/eureka-html@3.0.0-alpha.27

## 3.0.0-alpha.26

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.26
  - @markuptips/eureka-html@3.0.0-alpha.26
  - @markuptips/eureka-css@3.0.0-alpha.26

## 3.0.0-alpha.25

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`422521a`](https://github.com/markuptips/eureka/commit/422521a80178e5c4fe0f3fb3c97aefe30130bae8)]:
  - @markuptips/eureka-core@3.0.0-alpha.25
  - @markuptips/eureka-html@3.0.0-alpha.25
  - @markuptips/eureka-css@3.0.0-alpha.25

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

### Patch Changes

- Updated dependencies [[`6fccd62`](https://github.com/markuptips/eureka/commit/6fccd62a81be963b43ed1b77c19a697aaef6c8b1)]:
  - @markuptips/eureka-core@3.0.0-alpha.24
  - @markuptips/eureka-html@3.0.0-alpha.24
  - @markuptips/eureka-css@3.0.0-alpha.24

## 3.0.0-alpha.23

### Minor Changes

- [#232](https://github.com/markuptips/eureka/pull/232) [`acd1561`](https://github.com/markuptips/eureka/commit/acd1561d5727f1f6937282c5eeb37bedbfc2eae2) Thanks [@jpdevries](https://github.com/jpdevries)! - Three things a host with a source of its own asked for.

  **A display name and a spoken text alternative.** An entry may carry `title` (02 HTML-67a): the name cell, the row's
  description and every label that names the item ("Choose …", "Actions for …") say it in place of the filename, the
  filter matches it and sorting by name orders by it, while the filename stays the identifier (ids, `data-path`, the
  Level 0 form, the download name, Rename). The YouTube and AT Protocol sources already sent `title`, so their rows now
  read as video titles and record text, not `Pancakes.youtube` and `3kabc.json`. An entry's `alt` is now carried by the
  preview image of a text file, a PDF or any other pictured file (it was always empty), and a non-blank `alt` ends the
  row's description (`item.descriptionAlt`, "{description}. {alt}"), so it is heard when moving row by row (02 HTML-64,
  06 A11Y-03). `displayName(entry)` is exported from the core.

  **Always open on a given folder.** `rememberLocation: false` (attribute `no-remember-location`, React
  `noRememberLocation`) takes the location out of persistence: it is neither read nor written, so the instance opens at
  `source`/`path` every time while the view mode, sort and open tree folders are still remembered (01 CON-11a).

  **Thumbnails that do not go stale.** The handler adds a version to every listed `__thumb` URL
  (`?v={size}-{time}`; the AT Protocol source uses the record's content id) and answers a versioned request with
  `cache-control: private, max-age=31536000, immutable`; an unversioned one keeps `max-age=3600`. A redrawn thumbnail has
  a new URL, and a custom source can version its own with any query (11 MS-04d). A source whose rendering is not final
  for its URL returns `maxAge` (seconds) from `thumbnail()`, which the route uses in place of either default.
  `versionThumbnails` is exported.

### Patch Changes

- Updated dependencies [[`acd1561`](https://github.com/markuptips/eureka/commit/acd1561d5727f1f6937282c5eeb37bedbfc2eae2)]:
  - @markuptips/eureka-core@3.0.0-alpha.23
  - @markuptips/eureka-html@3.0.0-alpha.23
  - @markuptips/eureka-css@3.0.0-alpha.23

## 3.0.0-alpha.22

### Patch Changes

- Updated dependencies [[`704cd3d`](https://github.com/markuptips/eureka/commit/704cd3d8954e48aed3c90c38d40086d20011da53)]:
  - @markuptips/eureka-core@3.0.0-alpha.22
  - @markuptips/eureka-html@3.0.0-alpha.22
  - @markuptips/eureka-css@3.0.0-alpha.22

## 3.0.0-alpha.21

### Patch Changes

- Updated dependencies [[`ac202a5`](https://github.com/markuptips/eureka/commit/ac202a5ce3b60e1c8a8f18041a190bfa874b9681)]:
  - @markuptips/eureka-html@3.0.0-alpha.21
  - @markuptips/eureka-core@3.0.0-alpha.21
  - @markuptips/eureka-css@3.0.0-alpha.21

## 3.0.0-alpha.20

### Patch Changes

- [#223](https://github.com/jpdevries/eureka/pull/223) [`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735) Thanks [@jpdevries](https://github.com/jpdevries)! - First release published from CI with npm trusted publishing, so every package now carries a provenance attestation. The `eureka-server` bin entry is normalised to `dist/cli.js`.

- Updated dependencies [[`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735)]:
  - @markuptips/eureka-core@3.0.0-alpha.20
  - @markuptips/eureka-html@3.0.0-alpha.20
  - @markuptips/eureka-css@3.0.0-alpha.20

## 3.0.0-alpha.19

### Patch Changes

- [#220](https://github.com/jpdevries/eureka/pull/220) [`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738) Thanks [@jpdevries](https://github.com/jpdevries)! - The packages are published under the `@markuptips` scope (`@markuptips/eureka`, `@markuptips/eureka-core`, `@markuptips/eureka-html`, `@markuptips/eureka-css`, `@markuptips/eureka-react`, `@markuptips/eureka-server`, `@markuptips/eureka-data-grid`), following the organisation's rename from mrktps. Nothing was published under `@mrktps`; imports, `package.json` dependencies and the install instructions change scope, nothing else.

- Updated dependencies [[`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738)]:
  - @markuptips/eureka-core@3.0.0-alpha.19
  - @markuptips/eureka-html@3.0.0-alpha.19
  - @markuptips/eureka-css@3.0.0-alpha.19

## 3.0.0-alpha.18

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.18
  - @markuptips/eureka-html@3.0.0-alpha.18
  - @markuptips/eureka-css@3.0.0-alpha.18

## 3.0.0-alpha.17

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.17
  - @markuptips/eureka-html@3.0.0-alpha.17
  - @markuptips/eureka-css@3.0.0-alpha.17

## 3.0.0-alpha.16

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.16
  - @markuptips/eureka-html@3.0.0-alpha.16
  - @markuptips/eureka-css@3.0.0-alpha.16

## 3.0.0-alpha.15

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.15
  - @markuptips/eureka-html@3.0.0-alpha.15
  - @markuptips/eureka-css@3.0.0-alpha.15

## 3.0.0-alpha.14

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.14
  - @markuptips/eureka-html@3.0.0-alpha.14
  - @markuptips/eureka-css@3.0.0-alpha.14

## 3.0.0-alpha.13

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.13
  - @markuptips/eureka-html@3.0.0-alpha.13
  - @markuptips/eureka-css@3.0.0-alpha.13

## 3.0.0-alpha.12

### Minor Changes

- [#203](https://github.com/jpdevries/eureka/pull/203) [`1900511`](https://github.com/jpdevries/eureka/commit/1900511a27032fed575371520eb274bf034f3ecc) Thanks [@jpdevries](https://github.com/jpdevries)! - Page Up, Page Down, Home and End page a listing that scrolls on its own instead of the page. data-grid: in the frame the four keys scroll the table from anywhere in the element (the filter, the pagination, a sort button, a row's link), and in grid mode and rows mode a Page key moves the current row by the rows that fit one page of the scroller, the rows scrolling with the focus (`page-step` still wins when set; GRID-94a). element: Page Down and Page Up on a row move a page of items (KEY-25a, KEY-26a, KEY-B1b) and from the rest of the instance the four keys page the listing body in the wide frame; the shortcuts reference lists the two bindings (their labels and key names in core's catalog, html's chord labels)

### Patch Changes

- Updated dependencies [[`1900511`](https://github.com/jpdevries/eureka/commit/1900511a27032fed575371520eb274bf034f3ecc)]:
  - @markuptips/eureka-core@3.0.0-alpha.12
  - @markuptips/eureka-html@3.0.0-alpha.12
  - @markuptips/eureka-css@3.0.0-alpha.12

## 3.0.0-alpha.11

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.11
  - @markuptips/eureka-html@3.0.0-alpha.11
  - @markuptips/eureka-css@3.0.0-alpha.11

## 3.0.0-alpha.10

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.10
  - @markuptips/eureka-html@3.0.0-alpha.10
  - @markuptips/eureka-css@3.0.0-alpha.10

## 3.0.0-alpha.9

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.9
  - @markuptips/eureka-html@3.0.0-alpha.9
  - @markuptips/eureka-css@3.0.0-alpha.9

## 3.0.0-alpha.8

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.8
  - @markuptips/eureka-html@3.0.0-alpha.8
  - @markuptips/eureka-css@3.0.0-alpha.8

## 3.0.0-alpha.7

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.7
  - @markuptips/eureka-html@3.0.0-alpha.7
  - @markuptips/eureka-css@3.0.0-alpha.7

## 3.0.0-alpha.6

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.6
  - @markuptips/eureka-html@3.0.0-alpha.6
  - @markuptips/eureka-css@3.0.0-alpha.6

## 3.0.0-alpha.5

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.5
  - @markuptips/eureka-html@3.0.0-alpha.5
  - @markuptips/eureka-css@3.0.0-alpha.5

## 3.0.0-alpha.4

### Patch Changes

- [#178](https://github.com/jpdevries/eureka/pull/178) [`cbd6793`](https://github.com/jpdevries/eureka/commit/cbd679311a02c1f0162e28ee747205ac13eb801c) Thanks [@jpdevries](https://github.com/jpdevries)! - Uploads can be limited to file types: a source's `accept` list (`.csv`, `text/csv`, `image/*`) is listed with the
  source, written to the upload input so the picker offers only those, and enforced with 415 before anything of the
  request is stored. A Level 0 upload the server refuses now comes back as the page with the message in a focused alert
  at the same status instead of JSON (03 NOJS-35). Image dimensions no longer go through `image-size`'s ICNS, JPEG XL or
  HEIF parsers, which crafted bytes can keep looping (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq).
- Updated dependencies [[`cbd6793`](https://github.com/jpdevries/eureka/commit/cbd679311a02c1f0162e28ee747205ac13eb801c)]:
  - @markuptips/eureka-html@3.0.0-alpha.4
  - @markuptips/eureka-core@3.0.0-alpha.4
  - @markuptips/eureka-css@3.0.0-alpha.4

## 3.0.0-alpha.3

### Patch Changes

- Updated dependencies [[`1473270`](https://github.com/jpdevries/eureka/commit/1473270904db4721a3f94b281b9a7ed5dd37c455)]:
  - @markuptips/eureka-html@3.0.0-alpha.3
  - @markuptips/eureka-core@3.0.0-alpha.3
  - @markuptips/eureka-css@3.0.0-alpha.3

## 3.0.0-alpha.2

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.2
  - @markuptips/eureka-html@3.0.0-alpha.2
  - @markuptips/eureka-css@3.0.0-alpha.2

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
- Updated dependencies []:
  - @markuptips/eureka-core@3.0.0-alpha.1
  - @markuptips/eureka-css@3.0.0-alpha.1
  - @markuptips/eureka-html@3.0.0-alpha.1
