# 07. State

Status: draft. Derived from the v2 Redux reducers
(`client/src/model/reducers.js`) and re-shaped for the framework-free
core. Normative shape in `schema/state.json`.

## 1. Store

- **STATE-01** An instance owns one store: an immutable state value, a
  `dispatch(event)` that applies a pure transition, and `subscribe(fn)`.
  No framework is involved; the element and any adapter read it (React
  via `useSyncExternalStore`, Vue via a shallowRef, …).
- **STATE-02** Transitions are synchronous and pure. Effects (API calls,
  persistence, worker messages, focus moves) run in effect handlers that
  react to state changes and dispatch follow-up events. This replaces
  redux-thunk action creators.
- **STATE-03** Every state change produces a new top-level object and new
  objects along the changed path only, so renderers can diff by identity.

## 2. Shape

```ts
interface State {
  config: Config;                                   // 01 §3, frozen after init
  sources: { all: Source[]; current: SourceId | null; status: Status };
  tree:    { bySource: Record<SourceId, TreeNode[]>; open: string[]; status: Status };
  listing: { source: SourceId | null; path: string; entries: Entry[]; status: Status; error?: string; receivedAt?: number; refreshing?: boolean };
  selection: { focused: string | null; selected: string | null; checked: string[]; inverted: boolean };
  view:    { mode: 'table'|'thumb'|'grid'|'list'|'masonry'; sort: { by: 'filename'|'dimensions'|'fileSize'|'editedOn'; dir: 'ascending'|'descending' };
             filter: string; panelOpen: boolean; chooseMode: 'single'|'multiple'; fullscreen: boolean;
             hints: boolean };
  pending: { uploading: boolean; deleting: string[]; renaming: string | null; moving: string[]; creating: boolean; cropping: boolean };
  dialog:  null | { kind: 'createDirectory'|'rename'|'crop'|'confirmDelete'|'move'|'copy'|'shortcuts'|'altText'|'preview'; target?: string; targets?: string[]; input?: string };
  notifications: Notification[];                    // { id, message, kind: 'info'|'danger', sticky, learnMore?, createdAt }
  locale:  { tag: string; catalogStatus: Status };
}
type Status = 'idle' | 'loading' | 'ready' | 'error';
```

`checked` and `focused` hold entry `path`s (CON-01). v2 stored whole
entry objects and compared them by identity, which broke after a refetch.

## 3. Derived data (selectors)

Computed, never stored:

- **STATE-10** `visibleEntries`: files of `listing.entries` (folders
  excluded, and caption sidecars when `hideCaptionFiles`, 01 CON-06),
  filtered by `view.filter` against the display record (filename,
  dimensions text, size text, the date strings), then sorted
  by `view.sort` (collation rules in 09 I18N-22; `dimensions` sorts by
  area; `editedOn` by time; unknown values sort last).
- **STATE-10a** The filter text is a query (Level 1+ only; the Level 0
  filter is a plain `<input>` the server may ignore, 03 NOJS-20). Grammar,
  the Lucene/Gmail/GitHub convention: whitespace separates tokens; quotes
  group a value with spaces (`name:"Wide Banner"`); `key:value` restricts
  one field; a value may start with `>`, `>=`, `<`, `<=` or `=`, or be a
  range `a..b`; a leading `-` negates the token; every token must match.
  A token whose qualifier is unknown, malformed, or unavailable for the
  current source is matched as plain text, never an error. A query with
  no live qualifier keeps the pre-existing behaviour: the whole string is
  one case-insensitive substring of the display record's haystack.
  Qualifiers: `type:image|video|audio|pdf|text|raw|design|document|link|
  other` (media kind; the last four are 11 MS-83, planned),
  `ext:jpg`; `is:animated|folder|chosen|caption` (states only, never formats);
  `has:captions` (a video with `tracks`, 11 MS-04c); `is:caption` is a
  sidecar paired with a video (`captionFor`): a relation the server
  found, not a format, so it sits under `is:`, while `ext:vtt` finds
  every WebVTT file paired or not and `type:` stays one media kind per
  file (a `.vtt` is `text`);
  `size:` with `b kb mb gb tb` in binary multiples, the size column's
  units; `modified:` and `created:` with ISO dates at year, month or day
  precision, where `>` means after the period, `<` before it, a bare date
  within it and `a..b` spans both, against `editedOn` and `createdOn`
  (an entry without `createdOn` never matches `created:`); from
  `dimensions`: `width:`, `height:`, `px:WxH` (both axes), `min:4k|1080p|
  720p|<n>` (long edge; other `k`/`p` suffixes are refused), `orientation:
  landscape|portrait|square` and `ratio:16:9|1.5` with a 2 % tolerance,
  where an entry without dimensions never matches; with
  `capabilities.location` (01 CON-05): `has:location`, `near:lat,lng,
  25km|mi` (haversine) and `within:south,west,north,east`, otherwise plain
  text. `is:chosen` reads the chosen set of STATE-11.
- **STATE-11** `chosenEntries`: in single mode, `[selected]` when an item
  is selected, else `[focused]` when set; in multiple mode, `checked` or,
  when `inverted`, every visible file not in `checked`. This is what
  `callbacks.choose` receives. `selection.selected` is set by opening the
  item's Quick Preview (02 HTML-97; Space on the focused row, 05
  KEY-21a) or by a click on a file row, and cleared by
  navigation, by a listing that no longer holds it, and by switching to
  multiple mode (with `quickPreview` off, Space on the focused row sets
  it and Space again clears it); Enter on a row selects and commits that row, Choose
  commits the selected item or, with none, the focused one.
- **STATE-12** `displayRecord(entry)`: the per-item strings (sizes, dates,
  icon, description) produced once per entry per locale, in the worker
  when available (10 PERF-01), memoised by `(path, editedOn, fileSize,
  locale)`.
- **STATE-13** `folders`: the folder entries of the listing merged into
  the tree under the current directory (v2 did this in the tree reducer).

## 4. Events

Event names are `area/verb`. Payloads in `schema/state.json#/$defs/events`.

| Event | Transition |
|---|---|
| `sources/loaded {sources}` | set `sources.all`; if `current` is null pick `config.mediaSource` or the first |
| `source/select {id}` | set `current`; reset listing to `/` of that source; clear selection and filter |
| `tree/loaded {source, nodes}` | replace `tree.bySource[source]`, preserving `open` |
| `tree/branchLoaded {source, cd, nodes}` | set `children` of the node at `cd` (fetched when a cut-off node opens or the current directory lies below the loaded depth, 11 MS-43); other branches untouched |
| `tree/toggle {path, open}` | add/remove in `tree.open` |
| `directory/navigate {source?, path}` | set `listing.source/path`, `status: loading`; clear selection, filter and `dialog`; keep sort and mode |
| `listing/loaded {source, path, entries}` | ignored unless it matches the current `listing` request; set entries, `status: ready` |
| `listing/failed {error}` | `status: error`, push a danger notification |
| `listing/refreshing` · `listing/refreshFailed` | set / clear `listing.refreshing`; entries, focus and selection stay (STATE-22) |
| `view/setMode {mode}` · `view/setSort {by?, dir?}` · `view/setFilter {text}` · `view/togglePanel {open?}` · `view/setChooseMode {mode}` · `view/setFullscreen {on}` | set the field; `setSort` keeps the other half (v2 lost `dir`, KEY-10 defect); switching to single clears `checked` and `inverted` |
| `selection/focus {path|null}` | set `focused` |
| `selection/select {path|null}` | set `selected` (single mode, STATE-11) |
| `selection/toggle {path, checked}` | add/remove in `checked` (multiple mode only) |
| `selection/invert {on?}` | toggle `inverted` |
| `selection/clear` | `checked = []`, `inverted = false` |
| `items/uploading {files}` · `items/uploaded {entries}` · `items/uploadFailed {error}` | pending flag; replace entries; notify |
| `items/deleting {paths}` · `items/deleted {paths, entries?}` | optimistic removal from entries and selection; refreshed entries when the server returns them |
| `items/renaming {path}` · `items/renamed {from, to, entries}` | replace entries; move `focused`/`checked` from `from` to `to` |
| `items/altChanged {path, alt}` | set that entry's `alt` (empty for decorative) after the host saved it (STATE-50d); the element then rebuilds its display record (`listing/records`), since the description and the filter carry the `alt` (02 HTML-64) |
| `items/moving {paths, to, copy}` · `items/moved {paths, to, copy, entries?}` · `items/moveFailed {paths, error, entries?}` | pessimistic (STATE-21): `moving` lists the paths until the server answers. `moved` replaces the entries with the server's listing when given, else drops moved paths; a move clears them from `focused`, `selected` and `checked`, and in the tree (when loaded) a moved folder's node, its loaded branch and its `open` state go under `to` with rewritten paths; a copied folder appears under `to` as an unloaded node (11 MS-43); the dialog closes. `moveFailed` clears `moving` for those paths and replaces the entries when the failure came with a fresh listing (02 HTML-91a) |
| `directory/created {path}` | insert folder into tree and listing |
| `dialog/open {kind, target?, targets?}` · `dialog/close` · `dialog/input {value}` | set `dialog`; `targets` names the items of a bulk move or copy (02 HTML-90b), `target` the one item of a row action; `input` is the text of the dialog's field |
| `notification/push {message, kind, sticky, learnMore?}` · `notification/dismiss {id}` | append / remove |
| `locale/changed {tag}` · `locale/catalogLoaded` | set locale; display records are recomputed |

- **STATE-20** Stale responses are dropped: a `listing/loaded` whose
  `(source, path)` differ from the current request is ignored. Every API
  request carries an `AbortController` cancelled by the next navigation.
- **STATE-21** Mutations are optimistic where the outcome is certain
  (delete removes the row immediately) and pessimistic where it is not
  (rename waits for the server's listing). A failed optimistic mutation
  restores the entry and raises an alert.
- **STATE-22** A refresh (02 HTML-11b, 05 KEY-B6b, `refresh()`, and
  each tick of `intervals.fetchDirectoryContents`) re-fetches the
  current folder without navigating: `listing/refreshing` sets
  `listing.refreshing` and keeps entries, status, filter, sort, focus,
  selection and dialog; no `eureka-navigate` fires. The answer arrives as
  `listing/loaded` (STATE-20 still applies), which clears `refreshing`
  and keeps `selected`, `checked` and `focused` only for paths still in
  the listing. A failed refresh (`listing/refreshFailed`) clears
  `refreshing` and raises the danger notification but keeps the rows, so
  a passing network fault does not empty the view. A refresh while one
  runs, or while the listing is still loading, does nothing; one after a
  failed load (status `error`) loads the folder again. A poll tick is
  also skipped while a dialog is open or the document is hidden.

## 5. Persistence

- **STATE-30** With `useLocalStorage`, these keys are written under
  `{p}`: `view` (`mode`, `sort`, `panelOpen`, `chooseMode`, `hints`), `location`
  (`source`, `path`; not with `rememberLocation: false`, 01 CON-11a),
  `tree.open`, and `welcomed`. Nothing else: not
  selection, not filter, not pending, not entries. v2 also cached the
  listing and tree in `localStorage`; v3 moves that cache to IndexedDB in
  the worker (10 PERF-05) and treats it as a cache, not state.
- **STATE-31** Persisted values are read once at init and validated
  against the schema; an invalid value is ignored, never thrown.
- **STATE-32** Instances with different `uid`s but the same
  `storagePrefix` share persisted view preferences by design (a host with
  two browsers wants one preference). Hosts that want isolation set
  distinct prefixes.

## 6. Hydration

- **STATE-40** When the server embeds `<script type="application/json"
  id="{p}state">` (03 NOJS-41) the store initialises `sources` and
  `tree` from it and skips those fetches. The embedded `listing` is used
  when its `location` is `"requested"` (the page answered a POST
  navigate or a `?path=` query), or when nothing is persisted, or when it
  matches the persisted location; otherwise the visitor's persisted
  location wins and is fetched, because a default server location must not
  override where they left off. The embedded `view` is informative only;
  view preferences come from configuration and persistence (CON-11).
  Without the script, the store initialises from persisted keys and fetches
  sources, tree and listing in that order, rendering the cached listing
  meanwhile.

## 7. Host integration

- **STATE-41** Withdrawn: the persisted `view` object holds mode, sort,
  panel and choose mode only. Animated media plays per item and is not
  persisted (02 HTML-66b); a stored `animate` key from earlier builds is
  ignored.
- **STATE-50** The custom element mirrors `callbacks` as DOM events:
  `eureka-choose` (`detail.items`), `eureka-close`, plus
  `eureka-navigate` (`detail.{source, path}`), `eureka-error`
  (`detail.{message, cause}`) and `eureka-statechange` (`detail.state`,
  throttled). Adapters map these to their idioms.
- **STATE-50a** Activating a host action (01 CON-12a), by click, by
  Enter or Space on its button or menu item, or by its shortcut (05
  KEY-A1a), dispatches `eureka-action` on the element: a bubbling,
  cancelable `CustomEvent` whose `detail` is `{ id, scope, source,
  entries }`, where `scope` is `'row'` or `'bulk'`, `source` the current
  source id (paths are source-relative, CON-01), and `entries` the
  entry objects as the API returned them: the row's entry for a row
  action, and for a bulk action the chosen items of STATE-11 the action
  applies to. After dispatch, unless a listener called
  `preventDefault()`, the action's `run(entries, detail)` is called; an
  exception it throws is reported like any failure (`eureka-error`, a
  danger notification). Host actions do not change state: no event of
  §4 is dispatched, the selection and focus stay where they were, and
  a row menu that offered the action closes and returns focus to the row
  (02 HTML-71). Feedback (a toast, a status message) is the host's.
- **STATE-50b Handing a card its entry.** For a
  card element (02 HTML-66i) the element sets the JavaScript property
  `entry` to the row's entry object as the API returned it, extra
  fields included (the object `eureka-choose` would hand over), once
  `customElements.whenDefined(tag)` has resolved, so the assignment
  reaches the class's setter and not an own property of an element not
  yet upgraded. It sets it again when a refresh, or saved alt text
  (STATE-50d), brings a different object for the same path, and at no
  other time. There is no attribute
  form and no event: the card is a child of the row, and its own
  `connectedCallback` and `disconnectedCallback` are the lifecycle. A
  One element has one entry for its whole life: `entry` is never set
  to the entry of another path, and a card whose row comes to stand
  for another path (the same filename in the next folder) is replaced
  by a new element. A windowed listing (10 PERF-12a) does not reuse
  cards either: a row that leaves the window takes its card out of the
  document (`disconnectedCallback`), and when it returns it has a new
  element with the picture inside, handed the entry afresh. So a card
  that was turned over comes back as it started unless the host keeps
  that by path (`data-path`, or `entry.path`). When the entry's `card`
  or the host's map changes so that another tag, or none, applies, the
  element is replaced. A card that throws is the host's failure: it is not caught,
  and the tile keeps whatever the card had drawn.
- **STATE-50c `eureka-expand`.** Before a Quick Preview opens, by any
  route of 02 HTML-97, the element dispatches `eureka-expand`: a
  bubbling, cancelable `CustomEvent` whose `detail` is `{ source,
  entries }`, with `entries` holding the one entry as the API returned
  it (the shape of `eureka-action`, STATE-50a). When a listener calls
  `preventDefault()` no preview opens and nothing else changes: the
  host shows its own. The detail carries no element, because the row
  may be redrawn before the host is done; the host hands focus back
  with `focusItem(path)` (STATE-52c). A click the browser handles
  itself (a modifier key, another button) dispatches nothing, and
  neither does Expand with `quickPreview` off. The preview is the
  `preview` kind of `dialog` (§2), with `target` the entry's path;
  opening it in single mode sets `selection.selected` (STATE-11).
- **STATE-50d** Alt text suggestions (01 CON-12d) report through
  events and the matching `callbacks`, never through state: drafts,
  availability and progress are the element's own, and only a saved
  value reaches the store (`items/altChanged`). Events, all bubbling:
  - `eureka-alt-status` (`callbacks.altStatus(detail)`), `detail`
    `{ backend, label, locality, availability, progress? }`, when the
    backend is known and when its availability changes; progress at
    most four times a second.
  - `eureka-alt-suggestion` (`callbacks.altSuggestion(entry, text,
    detail)`), `{ source, entry, text, backend, cached }`, when a draft
    is ready. Information only: nothing is saved.
  - `eureka-alt-accept` (`callbacks.altAccept(entry, text, detail)`),
    cancelable, `{ source, entry, text, decorative, edited,
    waitUntil(promise) }`, when the person presses Save or Mark as
    decorative (`text` is `''` then). Unless a listener cancelled it,
    `callbacks.altAccept` is called; the save is pessimistic (STATE-21):
    the dialog waits for its promise and every promise passed to
    `waitUntil`, then dispatches `items/altChanged` and the entry's new
    display record, closes and announces (06 A11Y-20a). A rejection
    keeps the dialog, the text and the entry as they were and shows the
    reason. The host persists the value through its own media source:
    the REST API has no write for `alt` yet.
  - `eureka-alt-reject` (`callbacks.altReject(entry, detail)`),
    `{ source, entry, text }`, when a ready draft is dismissed (the
    dialog closed without saving it, or Suggest again replaced it).
  - `eureka-alt-error` (`callbacks.altError(entry, detail)`),
    `{ source, entry, kind, message, cause }`, `kind` one of `cors`,
    `decode`, `unsupported`, `quota`, `backend`. Never for a job the
    instance cancelled itself.
- **STATE-51** The REST client is an interface with one method per
  operation (`listSources`, `listTree`, `listDirectory`, `upload`,
  `createDirectory`, `rename`, `move`, `copy`, `remove`, `removeMany`,
  `zipRequest`). A host may hand the element its own implementation
  (STATE-51a) to talk to a backend that is not the REST API. This
  replaces v2's "decorated actions".
- **STATE-51a Handing the element an API object.** `api` is a
  JavaScript property of the element, typed `EurekaApi`: the host's own
  client, for a page with no server of its own (a static site reading
  another service from the browser).
  - **Setting it.** Set before the element connects, before it is
    defined (the element lifts it on upgrade), or later; setting it on a
    running instance restarts it, as changing `base-path` does, and
    setting the same object again does nothing. Set, it wins over the
    `api` attribute (`endpoints.api`), which stays where it is and
    answers again when the object is cleared. An object cannot ride in
    markup, so there is no attribute form, and `config.api` is not read.
    Because the attribute of the same name is a string, the property
    also takes a string and writes it as the attribute: frameworks that
    set a property whenever the element has one of that name (React 19,
    Preact, Vue) keep working with `api="/base/"`. `null` or `undefined`
    clears the object when one is set and removes the attribute
    otherwise.
  - **The engine runs inline.** With an object set the element creates
    its engine with `workerUrl: null` and `apiFor: () => api`, whatever
    the `worker` attribute says, because an object cannot cross into a
    Worker. Sorting, filtering and display records then run on the main
    thread. A host that needs both a Worker and its own transport serves
    the REST API from a service worker instead, which the demo's GitHub
    Pages build does (`apps/demo/static/sw.js`).
  - **Every request goes through the object.** Listings, the tree and
    every mutation are its methods, and an error it throws is reported
    as a REST failure is, with its `message` in the notice and in
    `eureka-error`. The bulk download asks `zipRequest(source, cd, filenames)`
    when its form is submitted and posts the form to the `url` it
    returns with the `fields` it returns in place of the REST ones (02
    HTML-90). A client with no archive to give throws from `zipRequest`:
    nothing is posted, and the element shows "Could not download the
    items: {error}" and fires `eureka-error`. With `no-download` (or
    `allowDownloadMultiple: false`) the form is not rendered and
    `zipRequest` is never called.
  - **What the element fetches itself is what the entries say.**
    `EurekaApi` has no method for `absoluteURL`, `absolutePreviewURL` or
    `renditions`: those are URLs the object chose when it built the
    entries, and `<img>`, `<a>` and the Quick Preview fetch them as they
    stand. The element builds no `__thumb` URL of its own; a text file's
    preview is its `absolutePreviewURL` or nothing. An entry with no
    preview shows its file icon. `thumbnails: 'client'` (text thumbnails
    rendered by the engine, 02 HTML-66c) does nothing with an object
    set, since the inline engine carries no text renderer (10 PERF-03).
  - **Nothing else changes.** Capabilities come from the object's
    `listSources` as from any server (11 MS-09). `history` (STATE-53),
    persistence, host actions, cards and previews work as with REST.
    Level 0 still needs the REST endpoints (03), and `eureka-choose`
    payloads are whatever the object's `listDirectory` returned, extra
    fields included (11 MS-59, MS-93).
  The React wrapper takes the same object as its `api` prop and sets the
  property (a string stays the attribute).
- **STATE-52** The element exposes imperative methods mirroring the
  events hosts commonly need: `navigate(source, path)`, `setView(mode)`,
  `refresh()` (in place, STATE-22), `choose()`, `dismiss()` (STATE-52b),
  `focusItem(path)` (STATE-52c),
  and a read-only `state` getter.
- **STATE-52a** `cardFor(path)` returns the card
  element (02 HTML-66i) of the entry at `path` in the current listing,
  or `null` when the entry has no card, the mode shows none, or a
  windowed listing has not rendered its row. A host action's `run`
  uses it to reach the card its entries name (`detail.entries[n].path`,
  STATE-50a).
- **STATE-52b** `dismiss()` does what Escape would do at that moment
  (05 KEY-B5a) and returns whether anything was dismissed: the topmost
  dialog of the instance is closed (the Quick Preview is one), else the row menu, else the filter's
  text is cleared while the filter has focus, else the checked items are
  unchecked; one step a call, `false` when there was nothing. It is for
  a host dialog that hears Escape before the element does: the host
  calls it in its own Escape handler and keeps its dialog open on
  `true`.
- **STATE-52c** `focusItem(path)` moves focus to the row of the entry
  at `path` in the current listing, rendering it first in a windowed
  listing (10 PERF-12c), and returns whether it did: `false` for a path
  the listing does not show. It is for a host that showed something of
  its own for an item and is handing focus back.
- **STATE-53** Location in the URL (issue #101). With `history` on (01;
  the `history` attribute or option, off by default, Level 1+), the
  element keeps its place in the page's own URL, for hosts that run the
  browser as a page rather than in a modal:
  - **Format.** The query parameters of the Level 0 GET (03 NOJS-32b):
    `source={id}` and `path={path}` (left out at the root), so a link
    copied from the enhanced page opens the same folder without script.
    The focused item is the fragment `#{rowId}` (02 HTML-64), which a
    Level 0 page scrolls to natively. Other parameters and any other
    fragment the host uses are left alone; a fragment of the instance's
    row-id form is replaced or removed.
  - **Writing.** Moving to another folder or source pushes a history
    entry once its listing has arrived (status `ready` or `error`, so a
    folder that failed still has its entry); the first location and
    every focus change replace the current entry, the latter debounced
    (250 ms) so holding an arrow key does not hit the browser's limit on
    history calls. A refresh (STATE-22) writes nothing new.
  - **Reading.** At init a `source` or `path` in the URL wins over the
    persisted location and the configured default, like a requested
    location in STATE-40, and a row-id fragment makes that item the
    focused row once the listing arrives (scrolled into view, and focused
    when focus is not elsewhere on the page). Back and Forward
    (`popstate`) navigate to the entry's folder without pushing and
    restore its focused item. An unknown source falls back as
    `sources/loaded` does; an unknown path is the usual listing error.
  - **One per page.** The URL holds one location, so only the first
    connected instance with `history` on keeps it; another logs a
    console warning and behaves as with `history` off.
