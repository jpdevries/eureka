# @markuptips/eureka-server

## 3.0.0-alpha.32

### Patch Changes

- Updated dependencies [[`fb3c5da`](https://github.com/markuptips/eureka/commit/fb3c5da273a492a5516895401620cc2235d3cbd9)]:
  - @markuptips/eureka-core@3.0.0-alpha.32
  - @markuptips/eureka-html@3.0.0-alpha.32
  - @markuptips/eureka-css@3.0.0-alpha.32
  - @markuptips/eureka@3.0.0-alpha.32

## 3.0.0-alpha.31

### Patch Changes

- Updated dependencies [[`6a68dc4`](https://github.com/markuptips/eureka/commit/6a68dc48d14fdd9cbf8d4735043ad7df1b5eddbd), [`cf39c8f`](https://github.com/markuptips/eureka/commit/cf39c8fc15ccd119235b7ae1e80c2d0dad63f267)]:
  - @markuptips/eureka-html@3.0.0-alpha.31
  - @markuptips/eureka@3.0.0-alpha.31
  - @markuptips/eureka-css@3.0.0-alpha.31
  - @markuptips/eureka-core@3.0.0-alpha.31

## 3.0.0-alpha.30

### Minor Changes

- [#246](https://github.com/markuptips/eureka/pull/246) [`30f5f24`](https://github.com/markuptips/eureka/commit/30f5f24c0089c383f2b9b5c855286badc7813281) Thanks [@jpdevries](https://github.com/jpdevries)! - `createAtprotoIndexSource({ blobs: true })`: an opt-in, guarded route for the pictures indexed records reference (11 MS-98).

  Off by default, and installing the source still fetches nothing but the index. With `blobs: true` (CLI:
  `--atproto-index-blobs`), a picture a record references is served at `{urlPrefix}/blobs/{did}/{cid}.{ext}`, its entry
  in `atproto.blobs` gains `url`, and the record's `absolutePreviewURL` becomes its first picture (with that picture's
  `alt` as the entry's `alt`). A picture is fetched from its repository's PDS when somebody asks for its URL.

  Because those addresses are chosen by whoever published a record, the route holds to all of this:

  - only a blob that a record in the current read of the index references opens; anything else is 404 with no outbound
    request;
  - `did:plc` repositories only, resolved through the PLC directory (`plcDirectory`); `did:web` is never resolved;
  - the PDS and every redirect from it must be `https` on the default port with a host name whose every address is on the
    public internet (no loopback, private, link-local or other internal range), and the connection goes to the address
    that was checked; at most three redirects;
  - JPEG, PNG, GIF, WebP and AVIF only, judged by the bytes and served under that type with `nosniff`; never SVG;
  - 10 MB a picture by default (`blobs: { maxBytes }`), four fetches at a time, 20 s a fetch, a failed picture not asked
    for again for a minute, 32 MB kept in memory.

  What the guards do not remove: the host pays for the bytes and serves them unresized, pictures strangers published are
  served from the host's origin, and every visitor's requests reach a PDS from the server's one address.

  Also: `MediaSource.open()` may return `headers`, response headers for that file which win over the handler's own. New
  exports for a driver that must fetch from an address it did not choose: `vet`, `guardedGet`, `isPublicAddress`,
  `imageTypeOf`, `BlockedError`.

### Patch Changes

- Updated dependencies [[`d1f3c75`](https://github.com/markuptips/eureka/commit/d1f3c7520ffa4f19afeefeb42ac921be029e598f), [`1ee9f6e`](https://github.com/markuptips/eureka/commit/1ee9f6e8555ebd9a75f9fa10ef76efdf111240ed)]:
  - @markuptips/eureka@3.0.0-alpha.30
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
  - @markuptips/eureka@3.0.0-alpha.29
  - @markuptips/eureka-css@3.0.0-alpha.29

## 3.0.0-alpha.28

### Patch Changes

- Updated dependencies [[`d181e80`](https://github.com/markuptips/eureka/commit/d181e809edbe4de0095da47f2396021f3522a9f1), [`d181e80`](https://github.com/markuptips/eureka/commit/d181e809edbe4de0095da47f2396021f3522a9f1)]:
  - @markuptips/eureka-core@3.0.0-alpha.28
  - @markuptips/eureka-html@3.0.0-alpha.28
  - @markuptips/eureka-css@3.0.0-alpha.28
  - @markuptips/eureka@3.0.0-alpha.28

## 3.0.0-alpha.27

### Patch Changes

- Updated dependencies [[`743f589`](https://github.com/markuptips/eureka/commit/743f58924655644b0082d509c24b6c8de91e2caf)]:
  - @markuptips/eureka-css@3.0.0-alpha.27
  - @markuptips/eureka@3.0.0-alpha.27
  - @markuptips/eureka-core@3.0.0-alpha.27
  - @markuptips/eureka-html@3.0.0-alpha.27

## 3.0.0-alpha.26

### Minor Changes

- [#238](https://github.com/markuptips/eureka/pull/238) [`2803580`](https://github.com/markuptips/eureka/commit/2803580e3eba0c4eae4a672d1504910229ac9871) Thanks [@jpdevries](https://github.com/jpdevries)! - `createAtprotoIndexSource`: one AT Protocol collection across many repositories, read-only (11 §4.3.1, MS-94..MS-97).

  The protocol has no network-wide listing, so the host names an index: the URL of an endpoint that answers
  `GET ?collection=&limit=&cursor=` with the body of `com.atproto.repo.listRecords` (`{ records: [{ uri, cid, value }],
cursor }`; a row may add `handle`, `createdAt` or `indexedAt`, and `did`), or a function for any other shape. The
  source lists `recent/`, the newest records of every repository (200 by default), and one folder per repository, named
  by its handle when the index gives one and by its DID otherwise. Entries are those of the single-repository source
  (`title`, `card`, the JSON as bytes and as a text thumbnail, the `atproto` object) plus `atproto.handle` and
  `atproto.blobs`, the record's blob references as data.

  The first read answers `recent/` as soon as enough records are in and the rest when the index is all read; after
  `cacheTtl` the index is served stale while it is read again. The source fetches nothing but the index: it resolves no
  DID and serves no blob, because those addresses come from whoever published a record.

  On the CLI: `--atproto-index <url> --atproto-index-collection <nsid>`, with `--atproto-index-name` and
  `--atproto-index-recent`.

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.26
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
  - @markuptips/eureka@3.0.0-alpha.25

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
  - @markuptips/eureka@3.0.0-alpha.24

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
  - @markuptips/eureka@3.0.0-alpha.23
  - @markuptips/eureka-css@3.0.0-alpha.23

## 3.0.0-alpha.22

### Minor Changes

- [#228](https://github.com/markuptips/eureka/pull/228) [`704cd3d`](https://github.com/markuptips/eureka/commit/704cd3d8954e48aed3c90c38d40086d20011da53) Thanks [@jpdevries](https://github.com/jpdevries)! - An AT Protocol repository as a read-only media source (spec 11 §4.3): `createAtprotoSource({ identifier })` takes a
  handle or DID, discovers the PDS from the DID document, and lists the repo's collections as folders of `{rkey}.json`
  records (served from `getRecord`, with text thumbnails and a `title` from the record's first human string) and its
  blobs under `blobs/` as `{cid}.{ext}`, with the MIME type, alt text and proportions the referencing records declare.
  Cursor-paged `listRecords`/`listBlobs`, cached five minutes; a `collections` allowlist; `directBlobs` to link blobs
  straight to the PDS. Every entry carries an `atproto` object with the `at://` URI or the blob's `mimeType` and `refs`.
  No key, no login. CLI `--atproto-repo <handle|did>`; demo `EUREKA_ATPROTO_REPO`. `.cook` (Cooklang) counts as a
  text-like file. Spec 07 STATE-51a proposes how a host hands `<eureka-browser>` its own `EurekaApi` object (not built).

### Patch Changes

- Updated dependencies [[`704cd3d`](https://github.com/markuptips/eureka/commit/704cd3d8954e48aed3c90c38d40086d20011da53)]:
  - @markuptips/eureka-core@3.0.0-alpha.22
  - @markuptips/eureka@3.0.0-alpha.22
  - @markuptips/eureka-html@3.0.0-alpha.22
  - @markuptips/eureka-css@3.0.0-alpha.22

## 3.0.0-alpha.21

### Minor Changes

- [#226](https://github.com/markuptips/eureka/pull/226) [`ac202a5`](https://github.com/markuptips/eureka/commit/ac202a5ce3b60e1c8a8f18041a190bfa874b9681) Thanks [@jpdevries](https://github.com/jpdevries)! - A YouTube channel as a read-only media source (spec 11 §4.2): `createYouTubeSource({ channelId, apiKey })` lists the
  channel's playlists as folders and its uploads at the root, every video a `.youtube` pseudo-file whose `absoluteURL`
  is the watch page, with `title`, `duration` and a `youtube` object (`videoId`, `captions`, `embeddable`, `embedUrl`)
  for a host that renders its own player. Thumbnails are proxied from `i.ytimg.com` through the preview route with 16:9
  renditions; the API key never reaches the page; one quota unit per 50 videos, listings cached fifteen minutes. CLI
  `--youtube-channel` with `YOUTUBE_API_KEY`. Any other kind of file a source pictures now shows that picture in the row
  (02 HTML-66d), and `.youtube` gets the video glyph. The `embed` media kind for playing hosted video in place is
  proposed in 02 HTML-66h, not built.

### Patch Changes

- Updated dependencies [[`ac202a5`](https://github.com/markuptips/eureka/commit/ac202a5ce3b60e1c8a8f18041a190bfa874b9681)]:
  - @markuptips/eureka-html@3.0.0-alpha.21
  - @markuptips/eureka-core@3.0.0-alpha.21
  - @markuptips/eureka-css@3.0.0-alpha.21
  - @markuptips/eureka@3.0.0-alpha.21

## 3.0.0-alpha.20

### Patch Changes

- [#223](https://github.com/jpdevries/eureka/pull/223) [`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735) Thanks [@jpdevries](https://github.com/jpdevries)! - First release published from CI with npm trusted publishing, so every package now carries a provenance attestation. The `eureka-server` bin entry is normalised to `dist/cli.js`.

- Updated dependencies [[`af4187b`](https://github.com/jpdevries/eureka/commit/af4187b5c40a6c90614353cdbe5fddfc92d69735)]:
  - @markuptips/eureka-core@3.0.0-alpha.20
  - @markuptips/eureka-html@3.0.0-alpha.20
  - @markuptips/eureka-css@3.0.0-alpha.20
  - @markuptips/eureka@3.0.0-alpha.20

## 3.0.0-alpha.19

### Patch Changes

- [#220](https://github.com/jpdevries/eureka/pull/220) [`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738) Thanks [@jpdevries](https://github.com/jpdevries)! - The packages are published under the `@markuptips` scope (`@markuptips/eureka`, `@markuptips/eureka-core`, `@markuptips/eureka-html`, `@markuptips/eureka-css`, `@markuptips/eureka-react`, `@markuptips/eureka-server`, `@markuptips/eureka-data-grid`), following the organisation's rename from mrktps. Nothing was published under `@mrktps`; imports, `package.json` dependencies and the install instructions change scope, nothing else.

- Updated dependencies [[`a361777`](https://github.com/jpdevries/eureka/commit/a361777dbfe0bf21862a9c6098cc173d22f14738)]:
  - @markuptips/eureka@3.0.0-alpha.19
  - @markuptips/eureka-core@3.0.0-alpha.19
  - @markuptips/eureka-html@3.0.0-alpha.19
  - @markuptips/eureka-css@3.0.0-alpha.19

## 3.0.0-alpha.18

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.18
  - @markuptips/eureka-core@3.0.0-alpha.18
  - @markuptips/eureka-html@3.0.0-alpha.18
  - @markuptips/eureka-css@3.0.0-alpha.18

## 3.0.0-alpha.17

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.17
  - @markuptips/eureka-core@3.0.0-alpha.17
  - @markuptips/eureka-html@3.0.0-alpha.17
  - @markuptips/eureka-css@3.0.0-alpha.17

## 3.0.0-alpha.16

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.16
  - @markuptips/eureka-core@3.0.0-alpha.16
  - @markuptips/eureka-html@3.0.0-alpha.16
  - @markuptips/eureka-css@3.0.0-alpha.16

## 3.0.0-alpha.15

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.15
  - @markuptips/eureka-core@3.0.0-alpha.15
  - @markuptips/eureka-html@3.0.0-alpha.15
  - @markuptips/eureka-css@3.0.0-alpha.15

## 3.0.0-alpha.14

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.14
  - @markuptips/eureka-core@3.0.0-alpha.14
  - @markuptips/eureka-html@3.0.0-alpha.14
  - @markuptips/eureka-css@3.0.0-alpha.14

## 3.0.0-alpha.13

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.13
  - @markuptips/eureka-core@3.0.0-alpha.13
  - @markuptips/eureka-html@3.0.0-alpha.13
  - @markuptips/eureka-css@3.0.0-alpha.13

## 3.0.0-alpha.12

### Patch Changes

- Updated dependencies [[`1900511`](https://github.com/jpdevries/eureka/commit/1900511a27032fed575371520eb274bf034f3ecc)]:
  - @markuptips/eureka@3.0.0-alpha.12
  - @markuptips/eureka-core@3.0.0-alpha.12
  - @markuptips/eureka-html@3.0.0-alpha.12
  - @markuptips/eureka-css@3.0.0-alpha.12

## 3.0.0-alpha.11

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.11
  - @markuptips/eureka-core@3.0.0-alpha.11
  - @markuptips/eureka-html@3.0.0-alpha.11
  - @markuptips/eureka-css@3.0.0-alpha.11

## 3.0.0-alpha.10

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.10
  - @markuptips/eureka-core@3.0.0-alpha.10
  - @markuptips/eureka-html@3.0.0-alpha.10
  - @markuptips/eureka-css@3.0.0-alpha.10

## 3.0.0-alpha.9

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.9
  - @markuptips/eureka-core@3.0.0-alpha.9
  - @markuptips/eureka-html@3.0.0-alpha.9
  - @markuptips/eureka-css@3.0.0-alpha.9

## 3.0.0-alpha.8

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.8
  - @markuptips/eureka-core@3.0.0-alpha.8
  - @markuptips/eureka-html@3.0.0-alpha.8
  - @markuptips/eureka-css@3.0.0-alpha.8

## 3.0.0-alpha.7

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.7
  - @markuptips/eureka-core@3.0.0-alpha.7
  - @markuptips/eureka-html@3.0.0-alpha.7
  - @markuptips/eureka-css@3.0.0-alpha.7

## 3.0.0-alpha.6

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.6
  - @markuptips/eureka-core@3.0.0-alpha.6
  - @markuptips/eureka-html@3.0.0-alpha.6
  - @markuptips/eureka-css@3.0.0-alpha.6

## 3.0.0-alpha.5

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.5
  - @markuptips/eureka-core@3.0.0-alpha.5
  - @markuptips/eureka-html@3.0.0-alpha.5
  - @markuptips/eureka-css@3.0.0-alpha.5

## 3.0.0-alpha.4

### Minor Changes

- [#178](https://github.com/jpdevries/eureka/pull/178) [`cbd6793`](https://github.com/jpdevries/eureka/commit/cbd679311a02c1f0162e28ee747205ac13eb801c) Thanks [@jpdevries](https://github.com/jpdevries)! - Uploads can be limited to file types: a source's `accept` list (`.csv`, `text/csv`, `image/*`) is listed with the
  source, written to the upload input so the picker offers only those, and enforced with 415 before anything of the
  request is stored. A Level 0 upload the server refuses now comes back as the page with the message in a focused alert
  at the same status instead of JSON (03 NOJS-35). Image dimensions no longer go through `image-size`'s ICNS, JPEG XL or
  HEIF parsers, which crafted bytes can keep looping (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq).

### Patch Changes

- [#177](https://github.com/jpdevries/eureka/pull/177) [`66a63b3`](https://github.com/jpdevries/eureka/commit/66a63b3f5732b80625fc53721346bc11bc75399f) Thanks [@jpdevries](https://github.com/jpdevries)! - `renderFragment` now returns the form (or the element) inside `<div class="eureka-root">`, the root the stylesheet lays
  out from, so a host page needs nothing on its `<body>`; `root: false` leaves the wrapper to the host and a string adds
  classes such as `eureka-root--fill`. `createDefaultRenderer` takes `elementScript` so a host that serves the bundle
  itself gets no second script tag, and no longer adds 2.0's `modal-section` body class.
- Updated dependencies [[`cbd6793`](https://github.com/jpdevries/eureka/commit/cbd679311a02c1f0162e28ee747205ac13eb801c)]:
  - @markuptips/eureka-html@3.0.0-alpha.4
  - @markuptips/eureka-core@3.0.0-alpha.4
  - @markuptips/eureka@3.0.0-alpha.4
  - @markuptips/eureka-css@3.0.0-alpha.4

## 3.0.0-alpha.3

### Minor Changes

- [#169](https://github.com/jpdevries/eureka/pull/169) [`1473270`](https://github.com/jpdevries/eureka/commit/1473270904db4721a3f94b281b9a7ed5dd37c455) Thanks [@jpdevries](https://github.com/jpdevries)! - Hosting the Level 0 page inside another app's layout. `renderFragment(ctx, options)` renders the Level 0 form alone,
  or inside `<eureka-browser>` with `enhance`, for a host's own `renderPage`; `createDefaultRenderer` is now that
  fragment inside `renderDocument`, and takes `mainId` (as `renderDocument` does) so a skip link can target `<main>`.
  The handler reads a `application/x-www-form-urlencoded` POST on the page route as it reads the multipart form, so a
  test client or a host form without files is recognised.

### Patch Changes

- Updated dependencies [[`1473270`](https://github.com/jpdevries/eureka/commit/1473270904db4721a3f94b281b9a7ed5dd37c455)]:
  - @markuptips/eureka-html@3.0.0-alpha.3
  - @markuptips/eureka@3.0.0-alpha.3
  - @markuptips/eureka-core@3.0.0-alpha.3
  - @markuptips/eureka-css@3.0.0-alpha.3

## 3.0.0-alpha.2

### Patch Changes

- Updated dependencies []:
  - @markuptips/eureka@3.0.0-alpha.2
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
  - @markuptips/eureka@3.0.0-alpha.1
