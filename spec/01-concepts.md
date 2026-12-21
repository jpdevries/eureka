# 01. Concepts

Status: draft. Vocabulary used by every other document, and the
configuration surface of an instance.

## 1. Vocabulary

- **Host.** The page or application that embeds Eureka and consumes its
  result. The host supplies configuration, a REST API (`api/openapi.yaml`)
  and, for Level 0, a server that renders and accepts the form (03).
- **Instance.** One mounted media browser. A page may hold several; each
  has a `uid` and an id prefix `{p}` (02 HTML-04) and its own state and
  persistence namespace.
- **Media source.** A named root the host exposes through the API
  (`Source`: `id`, `name`, optional `capabilities`). Ids appear in URLs
  and in no-JS form values and MUST NOT contain `|` or `/`.
- **Directory.** A path inside a source, relative to the source root, `/`
  separated, with no leading slash; the root is `/`. The **current
  directory** (`cd`) is the one being listed.
- **Entry.** One item of a listing: a **file** (has `filename`) or a
  **folder** (has `foldername`). Files are listing rows that can be
  chosen; folders feed the tree and the directory selector and, with
  `listFolders` (the default), also appear as items at the top of the
  listing that open on activation and are never chosen (02 HTML-62).
- **Listing.** The entries of the current directory as returned by the API
  plus derived display fields (07 §3). **Visible entries** are the listing
  after filter and sort.
- **Tree.** The nested folders of the current source (`TreeNode`: `name`,
  `cd`, `children?`), shown in the source panel. Nodes remember whether
  they are open.
- **Focused item.** The file whose row has keyboard focus or was focused
  last. It drives the path bar, the actions toolbar and the Choose button
  in single mode.
- **Chosen items.** In single mode, the **selected** file (Space or a
  click) or, with none selected, the focused one. In multiple mode, the
  set of checked files; with the selection **inverted**, every visible
  file except the checked ones.
- **Choose.** The act of handing items to the host: the `choose` callback
  (Level 1+) or the form POST with `eureka__chosen_item` (Level 0). Eureka
  does not navigate away or close itself; the host decides.
- **View.** Presentation state: layout mode, sort, filter, source panel
  open, choose mode, fullscreen. Persisted per instance (07 §5).
- **Level.** Conformance level 0, 1 or 2 (README).

## 2. Identifiers and paths

- **CON-01** Entry identity is `path` (source-relative). Two entries with
  the same `path` in one source are the same item. Clients key rows,
  selection and caches by `(sourceId, path)`.
- **CON-02** Paths are compared byte-wise after normalisation: collapse
  repeated `/`, strip a trailing `/`, map the empty string to `/`.
  Clients never resolve `..`; servers MUST reject paths that escape the
  source root.
- **CON-03** Filenames are displayed as sent. Any transformation for ids
  uses the `cssSafe` algorithm (02 HTML-05); any transformation for URLs
  uses `encodeURIComponent` per segment.

## 3. Configuration

The instance configuration is the union of the v2 React props and
`initialConfigState`. Names are kept for continuity. Normative shape and
defaults live in `schema/config.json`; the table is the human index.

| Option | Default | Meaning |
|---|---|---|
| `basePath` | `"/"` | Prefix for API requests and the Level 0 form action |
| `uid` | `"0"` | Instance id, used in field names and id prefixes |
| `storagePrefix` | `"eureka__"` | Prefix `{p}` for ids and persistence keys |
| `lang` | document language | BCP 47 tag; see 09 |
| `mediaSource` | first source | Initial source id |
| `currentDirectory` | `"/"` | Initial directory |
| `mode` | `"table"` | Initial layout mode |
| `sort` | `{by:"filename",dir:"ascending"}` | Initial sort |
| `treeHidden` | `true` | Source panel initially collapsed |
| `listFolders` | `true` | Subfolders as items at the top of the listing (02 HTML-62); off, folders live only in the tree |
| `hideCaptionFiles` | `false` | Leave caption sidecars paired with a video (11 MS-04c) out of the listing; they still play as the video's tracks (CON-06) |
| `treeDepth` | `3` | Levels of the folder tree fetched at once; deeper folders load when opened (11 MS-43) |
| `useLocalStorage` | `true` | Persist view preferences and remember location |
| `rememberLocation` | `true` | Remember where the visitor left off. `false`: always open at `mediaSource`/`currentDirectory`, while view preferences still persist (CON-11a) |
| `windowing` | `300` | Above this many items, render only the rows near the viewport (10 PERF-12a..e); `false` renders every row |
| `history` | `false` | Keep the location in the page URL, so it can be linked, reloaded and walked with Back (07 STATE-53); one instance per page |
| `allowChoose` | `true` | Offer Choose |
| `allowChooseMultiple` | `true` | Offer the Single/Multiple switch |
| `allowInvertSelection` | `true` | Offer Invert in multiple mode |
| `allowUploads` | `true` | Offer upload controls |
| `doDragNDrop` | `true` | Drop area and drop-on-listing (Level 2) |
| `allowRename` | `true` | Rename action and dialog |
| `allowDelete` | `true` | Delete action and bulk delete |
| `allowMove` | `true` | Move to… and Copy to… on rows, in the row menu and as bulk actions, and dragging rows onto folders (CON-04, 02 HTML-91a); Level 1+ only |
| `confirmBeforeDelete` | `false` | Confirm dialog before deleting |
| `allowDownload` | `true` | Download action on rows |
| `quickPreview` | `true` | Expand opens the Quick Preview, a modal over the listing (02 HTML-97); `false` (element attribute `no-quick-preview`): Expand opens the file in the row's tab, as it did through 3.0.0-alpha.27. Level 1+ only |
| `allowDownloadMultiple` | `true` | Bulk zip download |
| `allowCrop` | `true` | Crop action for raster images (Level 2), where the result can be uploaded (CON-04) |
| `allowMasonry` | `true` | Offer the masonry mode |
| `allowFullscreen` | `true` | Offer the fullscreen toggle |
| `enlargeFocusedRows` | `false` | Larger thumbnail on the focused table row |
| `emphasisFocusedMediaItem` | `true` | Bold filename on the focused row |
| `welcome` / `alwaysWelcome` | `true` / `false` | Welcome notification once / every load |
| `learnMore` | project URL | Link in the welcome notification |
| `headers` | `{}` | Extra request headers for every API call |
| `endpoints.i18n` | `{assetsBasePath}js/i18n/locales/` | Where locale catalogs are fetched from |
| `assetsBasePath`, `iconSVG` | `"./assets/"`, `img/icons.svg` | Icon sprite location |
| `intervals.fetchDirectoryContents` | `false` | Poll the listing every n ms (`false` off), refreshing it in place (07 STATE-22); at least 1000 |
| `intervals.updateSourceTree` | `false` | Poll the tree every n ms |
| `intervals.searchBarPlaceholder` | `false` | Rotate the filter placeholder every n ms |
| `callbacks.choose(items)` | required for Choose | Receives one entry (single) or an array (multiple) |
| `callbacks.close()` | optional | Cancel button |
| `handlers.createFile(sourceId, cd)` | optional | Returns `{href, target, onClick?}` for a "Create File" affordance |
| `actions` | `[]` | Host-defined actions on rows and the choose bar (CON-12a); Level 1+ only |
| `cards` | `{}` | Host-defined cards: a map from an entry's `card` name to the tag of a custom element the host defines (CON-12b); Level 1+ only |
| `altSuggestions` | `false` | Alt text suggestions (CON-12d): `'on-device'`, or an options object with a `backend`, turns them on; Level 1+ only |
| `api` | REST client | Optional adapter replacing the REST calls (07 §7); supersedes v2 "decorated actions" |

- **CON-04** A source MAY declare `capabilities` (`upload`,
  `createDirectory`, `rename`, `delete`, `move`; a field left out means
  allowed; schema `source.json`; `move` covers moving and copying items
  within the source, 11 MS-06a). What the instance offers for the current source
  is the instance option AND the source capability: `allowDelete: true`
  with a source whose `delete` is `false` shows no Delete control, bulk
  delete, context menu entry or shortcut, in Level 0 as in Level 2. The
  server refuses a declared-unavailable mutation with 403 before touching
  the backend (11 MS-09), and a client that receives 403 for a mutation
  re-reads the source list so capabilities a backend discovered late
  take effect without a reload.
  Crop saves its result as an upload to the current folder, so it is
  offered only where uploading is: `allowCrop` AND `allowUploads` AND
  the source's `upload` capability. Through 3.0.0-alpha.30 it was gated
  by `allowCrop` alone, and on a read-only source the Crop form opened
  and its result was dropped without a message.
- **CON-05** Location is opt-in. A source exposes `location` on entries
  (`{ lat, lng, alt? }`, decimal degrees, nothing else) only when the host
  set `location: true` on it, and then lists `capabilities.location`.
  Off, drivers neither request the field (Drive
  `imageMediaMetadata.location`) nor parse EXIF GPS from image heads, so
  nothing is read, stored or sent. Level 0 never renders location; the
  client uses it for the `near:`, `within:` and `has:location` filter
  qualifiers (07 STATE-10a). `createdOn` is an optional creation time of
  the same shape as `editedOn`, present where the backend has one.
- **CON-06** A WebVTT file paired with a video (11 MS-04c) is a file
  like any other: it lists, can be chosen, downloaded, renamed and
  deleted, and its row says what it is (02 HTML-66g), because someone
  may want the `.vtt` itself. A host that wants a tidy view sets
  `hideCaptionFiles: true` (element attribute `hide-caption-files`):
  entries with `captionFor` then drop out of the visible items (07
  STATE-10), the count and the chosen set, at every level, while the
  video keeps its `tracks`. A `.vtt` paired with nothing is never hidden.
- **CON-10** Unknown options MUST be ignored, not rejected, so hosts can
  share one configuration object across spec versions.
- **CON-11** When `useLocalStorage` is on, persisted view state wins over
  `mode`, `sort`, `treeHidden`, `currentDirectory` and `mediaSource`
  defaults, but an option the host passes explicitly wins over persisted
  state (v2 README rule, kept).
- **CON-11a** `rememberLocation: false` (element attribute
  `no-remember-location`) takes the location out of persistence: the
  `location` key (07 STATE-30) is neither read nor written, so the
  instance opens at `mediaSource` and `currentDirectory` every time
  (or at the server's embedded listing, 07 STATE-40, or the URL's, 07
  STATE-53), while `view`, `tree.open` and `welcomed` persist as usual.
  It is for a host whose browser has a front page (a "Recent" folder)
  and still wants the visitor's view mode and sort remembered, which
  `useLocalStorage: false` would drop. A location another instance
  stored under the same prefix is left as it is.
- **CON-12** `callbacks.choose` absent means the choose bar is not
  rendered at Level 1+ (v2 behaviour). At Level 0 the server always
  renders Choose because the POST is the callback.
- **CON-12a** Host-defined actions (Level 1+ only). The host extends the
  row actions and the choose bar without forking by registering
  `actions`, an array of `{ id, label, icon?, appliesTo?, scope?, keys?,
  run? }`, through the configuration (any source, CON-10 merge rules;
  a JSON configuration can carry every field but `run` and a predicate
  `appliesTo`) or the element's `actions` property, which wins over the
  configuration and takes effect on the next render without restarting
  the instance. `id` matches `^[a-z][a-z0-9-]*$` and is unique; `label`
  is the visible verb, which the host translates (Eureka never looks it
  up in a catalogue); `icon` names a sprite symbol (`#icon-{icon}`,
  decorative); `appliesTo` is `'file'` (default), `'folder'`, `'both'`,
  or a predicate over the entry; `scope` is `'row'` (default, the row
  toolbar and menu, 02 HTML-68a), `'bulk'` (the choose bar, 02
  HTML-90a) or `'both'`; `keys` are chords for a row-scoped shortcut
  (05 KEY-A1a); `run(entries, detail)` is the action's default handler,
  called after the `eureka-action` event unless a listener cancels it
  (07 STATE-50a). An action with an invalid or duplicate `id` or an
  empty `label` is dropped with a console warning, as is an unknown
  `appliesTo` or `scope` value, never thrown. Level 0 renders no host
  action: activating one needs script on the host page anyway, and a
  form post would need a server-side registry this spec does not
  define (03).
- **CON-12b Host-defined cards (Level 1+ only).**
  A tile shows a picture of its entry (02 HTML-66). A picture cannot be
  turned over, cannot take the page's fonts and colours, and its words
  can be neither selected nor read except through `alt`. A card is the
  host's own element in the picture's place. Three parties, one job
  each:
  - The source says what kind of thing an entry is: `card`, a name
    (11 MS-04f). It is data. No entry carries markup, and the client
    never parses a string from an entry as HTML.
  - The host says how that kind is drawn: `cards`, a map from a card
    name to the tag of a custom element the host defines, through the
    configuration (it is JSON, so every configuration source of CON-10
    can carry it) or the element's `cards` property, which wins and
    takes effect on the next render without restarting the instance
    (as `actions` does, CON-12a). A name that does not match
    `^[A-Za-z][A-Za-z0-9.-]*$` or a tag that is not a custom element
    name in ASCII (`^[a-z][a-z0-9._]*-[a-z0-9._-]*$`, and none of the
    hyphenated names HTML reserves) is dropped with a console warning,
    never thrown.
  - Eureka puts the element in the tile, hands it the entry and
    otherwise leaves it alone (02 HTML-66i, 07 STATE-50b).
  An entry whose `card` is absent or not in the map shows its picture,
  so a source may name cards freely and a host adopts them one at a
  time. What a card lets the user do (turn it over, open its author) is
  offered as host actions (CON-12a), which already have a place in the
  toolbar, the row menu and the keymap. Level 0 renders no card: no
  custom element upgrades without script, and the picture is what the
  card falls back to anyway.
- **CON-12c Host-defined previews (Level 1+ only).** Expand shows an
  item large, in the Quick Preview (02 HTML-97). For a record (a recipe,
  a post) the file's bytes are JSON, and a picture of it cannot be read
  or selected. `previews` is a second map beside `cards`, from a card
  name (11 MS-04f) to the tag of a custom element the host defines,
  which becomes the body of that entry's preview (02 HTML-97b). It is
  set through the configuration or the element's `previews` property,
  which wins and takes effect the next time a preview is drawn. Names
  and tags are validated as in CON-12b, and a bad pair is dropped with
  a console warning, never thrown. An entry whose `card` is absent or
  not in the map gets Eureka's own view (02 HTML-97a).
  - It is a map of its own because a preview needs no tile: table and
    list draw no card, and a host may preview a kind it draws no card
    for.
  - It names an element of its own because the two have opposite
    rules. A card keeps to a fixed box and holds nothing focusable; a
    preview body grows with its content, scrolls, and may hold links
    and buttons. The same tag MAY appear in both maps; in the dialog it
    carries the class `eureka__preview__content`, not `eureka__card`.
- **CON-12d** Alt text suggestions (Level 1+ only, off by default).
  With `altSuggestions` set, the instance offers to draft alternative
  text for images: a model writes a draft, a person reviews it, and
  only the person's Save changes anything (02 HTML-93, 07 STATE-50d).
  Drafts are never saved, shown as an item's `alt`, or announced as
  fact on their own.
  - The value says where pictures are described, and there is no bare
    "on": `true`, an empty attribute and an object without `backend`
    leave the feature off with a console warning, so nobody turns it
    on without choosing where a picture goes. `'on-device'` (the
    attribute `alt-suggestions="on-device"`) is whichever built-in
    model runs in the visitor's browser, and a picture never leaves
    it; `'prompt-api'` names the one built-in backend there is so far,
    the browser's own model. An object is `{ backend, …options }`.
  - `backend` is one of those names or the host's own: a function
    `(image: Blob, context, { signal }) => Promise<string>` or an
    object implementing `availability()`, `describe()` and optionally
    `prepare()`. A function is treated as remote: the dialog tells the
    person the picture is sent to it. The host's own backend can only
    come through the configuration property, never JSON or the
    attribute.
  - The other fields: `concurrency` (1), `maxLength` (125, a target the
    prompt and the dialog's counter use, not a hard cut), `language`
    (the instance locale), `systemPrompt`, `maxImageSize` (768, the
    long edge a picture is scaled to before inference), `minImageSize`
    (48), `cache` (`get`/`set`, default in memory),
    `shouldGenerate(entry)` and `getContext(entry)`. A JSON
    configuration can carry every field but the functions.
  - An invalid field is dropped with a console warning; an unknown or
    unavailable `backend` turns the feature off with a warning rather
    than falling back to another backend, so a host never sends
    pictures somewhere it did not choose. When no backend can run in
    the visitor's browser the feature is absent: no control, no
    dialog, no message.
  - Saving needs the host: Save is offered only with
    `callbacks.altAccept`; without it the dialog offers Copy. The
    feature's code ships as its own chunk (10 PERF-29).
