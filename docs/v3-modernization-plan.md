# Eureka v3: Modernization Assessment and Plan

Status: direction agreed 2026-11-01 (element-first, same repo on branch `v3`,
PHP templates deferred, no JS masonry). Phase 1 (spec seed) is in progress
under `spec/`.
Branch: `main` is the default and carries v3 since 2026-11-28 (`v3`
was the working branch until then; `release-2.0` keeps v2, tagged
`v0.0.129`).
Date: 2026-11-01. Baseline: `release-2.0` at v0.0.129 (last commit August 2017).

## 1. What v2 actually is

Eureka 2.0 is a React 15 / Redux 3 component (`client/src`) plus an Express
reference server (`server.js`) that does two jobs: serve the REST API against
a filesystem media source, and server-render the component so the page works
with no JavaScript. The build is Create React App plus Grunt (Sass, SVG
sprite, Modernizr, Webpack UMD bundles) plus Bower. Node 6 is pinned.

Eureka 1.x (2015, TypeScript, pre-React) is also in git history and is where
the Web Worker pattern lived: three dedicated workers (`listsources`,
`listsource`, `listdirectory`) did the XHR and `JSON.parse` off the main
thread and posted parsed data back. 2.0 dropped them and never replaced them.

### 1.1 The design that must survive

These are the things you spent the time on. They are the real asset and they
are all framework-independent.

**HTML-first, one DOM for every mode.** The whole media listing is one
semantic `<table>`: `thead` with sortable `th`s carrying `aria-sort`, `tbody`
of focusable `tr`s, each row holding media, filename, a context-actions cell,
dimensions, file size and edited-on. All five layout modes (table, thumb,
grid, list, masonry) are the same DOM re-flowed by CSS. Rows are
`display: grid` with named `grid-template-areas`; the mode class on the root
(`eureka__view-mode__*`) swaps the areas and column tracks; thumb/grid/masonry
hide the non-media cells and let rows flow as flex items. Mobile collapses
each row to media / name / actions stacked. Server-side rendering adds a
radio column and reorders areas (`radio media name ...`). This is in
`client/src/scss/layout/_layout.scss` and is worth porting almost
line-for-line into modern CSS.

**The no-JavaScript protocol.** Without script the component is a single
`<form method="POST" enctype="multipart/form-data">` posted to `basePath`.
Field names are the contract: `eureka__uploadFiles` (multiple file input),
`eureka__chosen_item` (radio per row), `eureka__media-browser_{uid}__browsing`
(a `<select>` of `source||directory` pairs), `eureka__upload-dir`,
`eureka__mediaSourceId`. Browse, upload and choose work this way. Everything
else is enhancement.

**Accessibility text and structure.** Every control has visible or
visually-hidden text that names its object ("Choose schildpad.jpg", "upload
some files to /assets/img"). Rows get a generated description when the API
supplies no alt text ("displays at 336x125, weighs 37 KB, and was edited on
..."). Folder tree uses native `<details>/<summary>`. Live regions announce
fetch, empty and no-results states. Three accessible themes (default, black
on white, white on black) are pure CSS custom property overrides, and the
same overrides were wired to `-ms-high-contrast`.

**Keyboard map.** Twenty-odd shortcuts (sidebar toggle, view modes 1-5,
sources alt+0-9, sort by column, choose single/multiple, invert, deselect,
upload, new directory, rename, delete, filter). Listed in the README. This is
data, not code.

**Theming surface.** 25 CSS custom properties, 14 of them documented
(`--active`, `--border-*`, `--button-*`, `--color`, `--dangerous`,
`--light-bg`, `--link-color`, `--panel-border-color`, `--subtle`,
`--very-subtle`, `--very-subtle-icon-opacity`) plus undocumented ones
(`--notification-*`, `--tree-line-height`, `--media-cell-background`,
`--bg-color`, `--active-darker`, `--border-shadow-color`).

**REST API.** Documented on the wiki and implemented in `server.js`:

| Verb | Path | Purpose |
|---|---|---|
| GET | `media/sources/` | list media sources |
| GET | `media/sources/:id` | directory tree of a source |
| GET | `media/sources/:id?path=` | listing of one directory (files + folders) |
| POST | `media/sources/:id?path=` | upload files (multipart) |
| PUT | `media/sources/:id?path=` | create directory |
| PUT | `media/sources/:id?path=&name=` | rename file or directory |
| DELETE | `media/sources/:id?path=` | delete one item |
| DELETE | `media/sources/:id` (multipart `delete_file[]`, `cd`) | delete many |
| POST | `media/attachments/:id` (multipart `zip_file[]`, `cd`, `cs`) | zip download |

Item shape: `filename, directory, path, absoluteURL, absolutePreviewURL?,
dimensions?, fileSize, editedOn, alt?`. Folder shape: `name, cd, children?`.
Mutations return the refreshed directory listing.

**Feature matrix.** The README's support table (what works with no JS, what
needs script) is already a spec in prose. It transfers directly.

**Persistence.** `localStorage` under `storagePrefix` for current directory,
view mode, sort, open tree nodes, cached listing, so the UI paints instantly
on return before the network answers.

**i18n.** ~120 ICU messages in `client/i18n/locales/en.json`, Crowdin
project, locale loaded at runtime.

### 1.2 What does not transfer

The implementation. React 15 lifecycle methods, `react-addons-update`,
`react-tap-event-plugin`, Mousetrap bound globally per row, `document.*`
queries from inside components (tagged `#janky` in the source), Node `path`
in the browser, Grunt, Bower, CRA, Babel 6, Masonry-in-a-tbody, the polyfill
set, and the HTML5 `<menu type="context">` API (removed from browsers). None
of it is worth upgrading in place; the gap from React 15 to 19 is a rewrite
regardless. Tests are shallow snapshot tests and also do not transfer.

A few v2 behaviors are worth fixing in the rewrite rather than preserving:
`role="grid"` on a table that does not implement grid keyboard navigation,
`aria-live` on the `tbody` itself, duplicate `role` attributes, every row
binding Backspace/Enter globally on mount, `aria-hidden` instead of `inert`
behind modals, and `eval`-style `javascript:` hrefs in the demo.

## 2. Frameworks: what to support

**Recommendation: ship a framework-agnostic core and a vanilla custom element
as the one required target. Treat React as a thin adapter. Add Vue/Svelte
adapters only on demand, generated from the same contract.**

Reasons:

- The HTML-first design already is framework-agnostic. The server renders a
  form; script enhances it. A custom element (`<eureka-browser>`) is the
  modern equivalent of the v2 UMD bundle and hydrates that existing markup
  in place. Light DOM, not shadow DOM, so the global stylesheet, theming
  custom properties, forms and `#fragment` links keep working.
- React 19 supports custom elements fully (properties, events), as do Vue
  and Svelte. A typed React wrapper is ~100 lines and exists for
  ergonomics, not function.
- It keeps the bundle honest. v2 was 76 kB gzipped mostly because React and
  Redux were inside it. The core (state, API client, sort/filter/format,
  keyboard map) has no DOM dependency and is a few kB.
- It makes the spec enforceable: one conformance suite runs against every
  adapter because they all produce the same DOM.

Not recommended: React-first again. It re-couples the design to one
framework's lifecycle, which is exactly what aged v2 out.

Decision needed from you: agree with custom-element-first, or do you want
React to remain the primary published artifact for MODX / existing users?

## 3. Spec-driven development

Yes, this can be articulated as a framework-agnostic spec, and the spec
should be executable, not just prose. Proposed layout:

```
spec/
  README.md                 index, conformance levels, versioning
  01-concepts.md            source, directory, item, selection, view
  02-html-contract.md       the DOM: elements, classes, roles, ids, names
  03-no-js-protocol.md      form fields, POST semantics, server responses
  04-layout-modes.md        the five modes, grid areas, breakpoints, container queries
  05-keyboard.md            shortcut table + focus management rules
  06-accessibility.md       names, descriptions, live regions, themes, forced-colors
  07-state.md               state shape, events, transitions, persistence keys
  08-theming.md             custom property registry with defaults
  09-i18n.md                message ids, ICU, locale loading
  10-performance.md         worker contract, budgets (bundle, INP, first paint from cache)
  api/openapi.yaml          the REST API, formalized (OpenAPI 3.1)
  schema/*.json             item, folder, source, config, state, keymap, theme tokens
  fixtures/                 fakepi JSON, sample listings large and small, locales
  conformance/              Playwright + axe-core suite that drives ANY implementation by role/name
```

How it works in practice:

- **Prose specs use RFC 2119 language** (MUST / SHOULD / MAY) and each
  requirement has an id (`HTML-12`, `KEY-04`) that a conformance test
  references. The feature matrix from the README becomes the definition of
  conformance levels: Level 0 = no-JS form works; Level 1 = enhanced browse,
  choose, upload; Level 2 = full (crop, multi-select, zip, masonry).
- **Data files are the source of truth** where possible: the keymap, theme
  tokens, message catalog, API schemas and config options are JSON/YAML and
  are imported by the implementation and by the docs. No drift.
- **The conformance suite is the "driver".** It boots a reference server on
  the fixtures, loads a page that embeds an implementation, and asserts
  behavior through the accessibility tree (`getByRole('row', {name: ...})`),
  not CSS classes. Runs with JS disabled for Level 0, then enabled. axe-core
  runs on every state. Any adapter (vanilla element, React wrapper, a PHP
  render of the HTML layer) is conformant if it passes.
- **Server implementers get a contract too.** The OpenAPI document plus a
  Schemathesis-style API test lets a MODX/PHP or Python backend verify
  itself without touching the UI.

Suggested order: write `02-html-contract`, `03-no-js-protocol` and
`04-layout-modes` first, directly from v2's rendered output (we can run v2
and snapshot its DOM to seed them). Those three plus the OpenAPI file are
enough to start the core.

## 4. Preserving the layout system

Port the mechanism, upgrade the primitives.

| v2 | v3 |
|---|---|
| Sass + Bourbon/Neat mixins | Native CSS nesting, `@layer eureka.base, eureka.layout, eureka.theme` so host pages can override cleanly |
| Viewport media queries (`$mobile` at 40em) | Container queries on the component root. The same instance can be a sidebar panel or full screen. Keep a viewport fallback. |
| `@supports (display: grid)` guards and flex fallback | Grid everywhere; drop the fallback |
| `grid-template-areas` per mode class | Same, kept as the layout spec. Mode classes become `data-view="table|thumb|grid|list|masonry"` |
| Hidden context-row revealed on `:focus` | `:focus-within` and `:has()` only, no class juggling from JS |
| react-masonry-component in a `tbody` | Native masonry where supported (`@supports (grid-template-rows: masonry)` or `display: masonry`; the two syntaxes are still split across engines) with a CSS `columns` fallback. No JS layout. |
| `-ms-high-contrast` | `@media (forced-colors: active)` with system colors; the black-on-white / white-on-black themes stay as opt-in classes and also map to `prefers-color-scheme` via `light-dark()` |
| Hand-rolled transitions | `prefers-reduced-motion` respected; View Transitions for mode switches |
| Full table re-render on sort | `content-visibility: auto` on rows; sort reorders DOM nodes, does not rebuild them |

The five modes, their breakpoints and their grid areas get written down as
`spec/04-layout-modes.md` before the CSS is touched, so the CSS can be
checked against it visually (Playwright screenshots per mode per width).

## 5. Web Workers

Bring back the 1.x idea with today's APIs, and put more than the fetch
behind it.

One module worker (`type: "module"`), lazily started, with a small typed
message protocol. Responsibilities:

- **Fetch + parse + normalize listings.** The worker calls the REST API,
  parses JSON, and precomputes the derived fields v2 computed on the main
  thread in the reducer (`fileSizeHumanReadable`, four `toLocaleString`
  variants per item via `Intl`, dimensions string, icon by extension). For a
  directory with a few thousand items this is the expensive part today.
- **Sort and filter over a cached listing.** The worker keeps the current
  directory's items; sort and search-as-you-type send a tiny message and get
  back an ordered list of ids. The main thread never iterates the list.
- **Cache for instant first paint.** Listings and tree go to IndexedDB from
  the worker (replacing the `localStorage` JSON blobs), so the UI renders
  the last known state immediately and reconciles when the network answers.
- **Image work.** Thumbnail decode with `createImageBitmap` for grid modes;
  crop export with `OffscreenCanvas` so the crop modal never blocks.
- **Zip download client-side** as an optional enhancement over the server
  `attachments` endpoint.

Progressive enhancement rules: the same module runs on the main thread when
`Worker` is unavailable or blocked by CSP, behind one interface, so there is
exactly one code path for the logic. Nothing in Level 0 or Level 1
conformance may depend on the worker; it is a performance tier, measured
(INP under 200 ms while filtering a 5,000-item listing is a reasonable
budget to write into `spec/10-performance.md`).

Optional later: a `SharedWorker` so several browser instances on one page
share the cache and the API connection.

## 6. Proposed repository shape

Same repo, new branch (`v3`), pnpm workspace. `release-2.0` stays as-is for
the published `eureka-browser` package.

```
packages/
  spec/           the spec, schemas, fixtures and conformance suite (section 3)
  core/           TypeScript, no DOM: state + events, API client, worker + main-thread twin,
                  sort/filter/format, keymap, i18n runtime, persistence
  html/           pure render functions: state -> HTML string. Used by the server for the
                  no-JS layer and by the element for updates. Also emitted as static reference
                  templates for non-Node servers (PHP/MODX).
  element/        <eureka-browser> custom element: hydrates html/ output, wires core, light DOM
  css/            the stylesheet: layers, layout modes, themes, forced-colors
  react/          typed wrapper over element/ (later: vue/, svelte/ if asked for)
  server-node/    reference REST implementation + SSR demo (Hono or Express 5), the fakepi fixtures
apps/
  demo/           the eureka.markup.tips site, served by server-node
```

Toolchain: TypeScript, Vite for dev and library builds, Vitest for unit,
Playwright for conformance, Changesets for versioning, GitHub Actions
replacing Travis. Node 22+. Drop Bower, Grunt, Sass, Modernizr, polyfill.io.

Templating choice inside `html/`: plain tagged-template functions returning
strings, with a small DOM morph on the client for updates, keeps zero
dependencies and one renderer for server and client. Lit (with its SSR
package) is the fallback if hand-rolled templating gets painful. This can be
decided after the spec exists; the spec does not care.

## 7. Phases

1. **Spec seed.** Run v2 locally, snapshot the rendered DOM for each mode and
   for the no-JS form. Write the HTML contract, no-JS protocol, layout modes,
   keymap, theme token registry and OpenAPI from those snapshots and the
   README. Port fixtures. Stand up the conformance suite skeleton and make it
   pass against v2 as the baseline. Done when: the suite runs green on v2.
2. **Core + server.** `core/` state, API client, worker. `server-node/`
   implementing OpenAPI with API tests. Done when: API tests and core unit
   tests pass; no UI yet.
3. **HTML layer + CSS.** `html/` render functions producing the no-JS form;
   `css/` port of the layout system. Done when: Level 0 conformance passes
   on server-rendered output in all five modes at mobile and desktop widths.
4. **Element.** `<eureka-browser>` hydrating that output. Done when: Level 1
   then Level 2 conformance passes, axe clean, performance budget met with
   the 5,000-item fixture.
5. **Adapters and release.** React wrapper, demo site, migration notes for
   `eureka-browser` 0.0.x users, publish under a new major.

## 8. Decisions

Taken on 2026-11-01:

1. **Custom-element-first with a React adapter.** Agreed.
2. **Same repo, branch `v3`.** Taken by default.
3. **PHP/MODX reference templates** are deferred past 3.0. The HTML layer
   is still specified so they can be produced later.
4. **No JavaScript masonry.** Native masonry where supported, otherwise a
   dense CSS grid with row spans computed from the item's aspect ratio
   (the API supplies dimensions), see `spec/04-layout-modes.md` LAY-34.
5. **No Redux, and no React Context in its place.** State lives in the
   framework-free core as a plain store (state object, pure update
   functions, `EventTarget`). The React adapter reads it with
   `useSyncExternalStore`.
6. **Worker plus containment, not one or the other.** Modern React does
   not move work off the main thread; the worker handles parse, normalise,
   sort and filter, and CSS containment plus lazy media handles scroll
   cost. Windowing only if the 5,000-item budget is missed. See
   `spec/10-performance.md`.

### Phase 1 progress

- `spec/conformance/fixture-server.mjs`: zero-dependency REST fixture
  server, used to run the v2 build (`.claude/launch.json` → `v2-baseline`).
- `spec/fixtures/snapshots/`: v2 no-JS render for all five modes
  (identical except the mode class), v2 enhanced DOM for table, thumb,
  grid, list, focused row and multiple choice, plus reference screenshots
  at wide and narrow widths. Masonry crashes the v2 build (React
  invariant 149) and could not be captured.
- Written: `spec/README.md`, `02-html-contract.md`, `03-no-js-protocol.md`,
  `04-layout-modes.md`, `05-keyboard.md` + `data/keymap.json`,
  `08-theming.md` + `data/theme-tokens.json`, `10-performance.md`,
  `api/openapi.yaml`.
- `spec/conformance/`: Playwright + axe conformance suite, ~100 tests over
  three projects (Level 0 with JavaScript disabled, enhanced desktop,
  enhanced narrow). Runs green against the v2 build with known v2 defects
  recorded as expected failures (`spec/README.md`, "Known v2 baseline
  defects") and v3-only requirements skipped.
- All ten spec documents drafted, plus JSON schemas (source, tree node,
  entry, config, state and events, keymap, worker messages) with a
  validation script that checks data files, fixtures and the fixture
  server's live output. Phase 1 is complete.

### Phase 2 progress

- Root converted to an npm workspace (`packages/*`, `spec/conformance`);
  TypeScript 5.9, Vitest 3. The v2 root `package.json`/`yarn.lock` are kept
  as `legacy-v2-server.*` for reference.
- `packages/core`: types and config defaults, paths, formatting, sort and
  filter, the store with events and selectors, persistence, keymap, ICU
  i18n, REST client, worker engine with inline fallback. 37 unit tests.
  Spec data is synced into `src/data` by `scripts/sync-spec-data.mjs`.
- `packages/server-node`: filesystem, S3-compatible, Google Drive and WebDAV media sources and HTTP handler
  implementing the OpenAPI document and the Level 0 protocol with a
  pluggable `renderPage`; CLI. 11 contract tests validating responses
  against the spec schemas.
### Phase 3 progress

- `packages/html`: escaping template tag, render context from state,
  Level 0 form and enhanced DOM region by region (notifications, source
  panel, stage header, toolbar, listing with roving tabindex and sort
  buttons, path bar, choose bar, native dialogs), hydration script,
  document shell. 14 render tests.
- `packages/css`: cascade layers, generated token defaults, container-query
  frame with a graceful unbounded fallback, row grids for every mode and
  state, CSS-only masonry tiers, components, dark scheme, forced colors.
- Server `--render` serves the real Level 0 page with the stylesheet; the
  fixture server's `--render v3` does the same over fixture data, which is
  what `CONFORMANCE_TARGET=v3` drives. Level 0 conformance and the Level 0
  axe check pass on v3 with zero violations (after fixing two contrast
  tokens and the Cancel button's name that the check caught).
### Phase 4 progress

- `packages/element`: `<eureka-browser>`, a light-DOM custom element that
  enhances the server-rendered Level 0 form (hydrating from the embedded
  state) or renders from the API, re-renders the instance markup from state
  through a keyed DOM morph (focus, scroll, typed text and media playback
  survive), and wires every interaction: navigation (selector, tree, source),
  sorting, filtering, view and choose modes, selection, roving-tabindex rows
  with the full keymap, native dialogs (rename, create directory, confirm
  delete, crop by bounds), upload (control, drag and drop, paste), bulk
  delete and zip download, fullscreen, notifications, persistence, the
  host events and methods of 07 §7. Fetching, normalising, sorting and
  filtering run in the worker bundle; inline when unavailable. Configured
  by attributes, a JSON child or the `config` property. esbuild bundles:
  27.8 kB gzip element + 4.3 kB worker (PERF-25 budget is 30 kB for both;
  the English catalog is most of the overage, to be trimmed when catalogs
  move to files in the i18n phase). 9 unit tests (morph, config) under
  happy-dom.
- Fixture server `--render v3` now serves the enhanced page at `/`
  (Level 0 form inside the element plus the bundle, the progressive
  enhancement path) and the client-only demo at `/index.html`; the
  reference server gained `--enhance`.
- Conformance at `CONFORMANCE_TARGET=v3`: all three projects pass (104
  passed, 1 skipped by design), axe clean in all 8 checked states. The
  v2 baseline suite still passes. Things the suite caught in the element
  layer: the tree's navigate button nested inside `<summary>` (axe
  nested-interactive; the node is now a disclosure and a sibling button,
  HTML-32 updated), `aria-label` on a `div` drop area (now a button,
  HTML-34 updated), link colour 3.24:1 on white (token default moved to
  `#1f6aa5`), and three tests that had encoded v2 behaviour (raw string
  sort order, a leading slash, the welcome shown on every load).
- Spec amendments from building it: HTML-01 (root `tabindex="-1"` so
  shortcuts work after a click inside), KEY-B4 (focus stays on the control
  that changed the directory), STATE-40 (a default server location yields
  to the persisted one; a requested location wins).
- Performance with the 5,000-item fixture: Intl formatters are now cached
  (building 5,000 display records went from seconds to ~50 ms); row markup
  is memoised so a re-render serialises and parses only changed rows (the
  morph keeps the rest via placeholders, PERF-11); the visible list is
  cached per entries array. Loading `large` takes ~1 s wall-clock with no
  task ≥ 50 ms observed, and focus, filter and sort interactions on 5,000
  rows record no long tasks. Not yet done: windowing (PERF-12), the engine's
  sort/filter order is computed but the renderer still sorts via the cached
  selector, and PERF-20..24 are not yet measured by the suite itself.
  (Superseded: the suite now measures them, and "no task ≥ 50 ms" did not
  hold. Loading `large` is one task of about 550 ms even unthrottled; see
  "Performance measured" below.)
- Next: Phase 5, the React adapter and demo site; a pointer-driven crop
  marquee; the shortcuts reference (KEY-A5); message catalog files.

### Phase 5 progress

- `packages/react`: `@markuptips/eureka-react`, the typed React 19 wrapper.
  `<EurekaBrowser>` renders the element, maps its attributes from
  camelCased props, sets `config` as a property, binds the five events to
  handler props (always calling the latest handler), accepts a
  server-rendered Level 0 form as `markup` for hydration, forwards `ref`
  to the element, and registers the element on first mount through a
  dynamic import (nothing DOM-bound at module level, so it renders on the
  server). `useEurekaState(ref, selector?)` reads the store with
  `useSyncExternalStore` over `eureka-statechange` (decision 5: no
  Context). 7 tests under happy-dom, including one that runs the real
  element inside React over a mocked `fetch`.
- Two element fixes the adapter and the demo surfaced. React 19 writes a
  prop as a property when the element has one of that name, and
  `Element.prototype.prefix` is a read-only getter, so the `prefix`
  attribute became `storage-prefix`; a test now asserts no attribute name
  shadows a DOM property. And the element ignored every key press inside
  any `<dialog>`, which silenced the keyboard when a host puts the whole
  browser in a modal (the embed pattern); the guard is now scoped to the
  element's own dialogs, with a test.
- `apps/demo`: the demo site, served by `@markuptips/eureka-server` over sample
  media generated on first start (`scripts/seed-media.mjs`: SVG photos in
  six aspect ratios, logos, a Markdown, JSON, PDF and WAV file, two
  sources). Pages: a landing page, `/browser/` (server-rendered form
  enhanced by the bundle; works with JavaScript off, verified by GET
  `?path=` and the POST navigate and choose protocol), `/client.html`
  (the element alone), `/react.html` (`@markuptips/eureka-react` with a host panel on
  `useEurekaState`, the methods, and props that restart the instance) and
  `/embed.html` (the browser inside a host `<dialog>` inserting Markdown
  into an editor). `npm run demo`; `.claude/launch.json` has a `demo`
  entry. The `@markuptips/eureka-css` and `@markuptips/eureka` package exports now
  expose `package.json`, which the server's asset helpers resolve.
- Static demo (2026-11-28): `apps/demo/scripts/build-static.mjs` snapshots the
  server over freshly seeded media and `apps/demo/static/sw.js` answers the API
  in the browser, so the client-only page runs on GitHub Pages
  (https://markuptips.github.io/eureka/, published by `.github/workflows/pages.yml` on every
  push to `main`). It replaces eureka.markup.tips, which no longer resolves.
- `docs/migrating-from-v2.md`: migration notes for `eureka-browser` 0.0.x
  users (packages, mounting, options, shortcuts, markup, SSR, browser
  support).
- Verification: typecheck clean (the demo's TSX included), 80 unit tests,
  v3 conformance 104 passed / 1 skipped by design after the element
  changes, the demo pages exercised in the browser at desktop and phone
  widths.
- Review feedback after Phase 5, applied the same day: the row actions
  toolbar is now one tab stop with a roving tabindex, as KEY-B2 always
  said (every control had been a tab stop, so a focused row cost up to
  six Tabs; HTML-68 and KEY-B2 state it, a conformance test checks it).
  Masonry's fallback tier was not masonry: rows never carried the aspect
  variable and the row-span arithmetic was rejected, leaving a gapped
  grid. The fallback is now CSS multi-column layout, which packs whole
  images down each column (LAY-34 rewritten, test added); native masonry
  remains the first tier. The panel toggle button reads "Toggle Source
  Panel" while the panel region keeps "Media Source Panel" (HTML-10,
  HTML-30, a new `panel.toggle` message). Testing the toolbar showed the
  bigger surprise was the rows: since Phase 4 the listing has been one tab
  stop (HTML-63), so Tab leaves it after the current row, which reads as
  broken unless you know the arrow keys. Checked against the WAI-ARIA
  grid and toolbar patterns, the keyboard model is right but the
  semantics were missing: the Level 1+ listing is now `role="grid"` with
  a visually-hidden usage sentence as its description (screen readers
  enter focus mode on a grid, so the arrow keys reach the page), the
  toolbar gained Home/End, ArrowRight on a row enters its actions and
  ArrowLeft on the first action returns to the row (HTML-60, KEY-B1/B2,
  A11Y-10 amended; render and conformance tests extended).
- Shortcuts reference (KEY-A5), the first of the follow-ups: `?`
  (KEY-15) and a "Keyboard shortcuts" toolbar button open a dialog
  generated from the keymap the instance runs on, grouped by scope, with
  platform modifier names, bindings for disabled features left out, and
  the KEY-B2 toolbar movement appended; the welcome notification now ends
  with "Press ? for keyboard shortcuts." (HTML-95, conformance KEY-A5,
  render test.) The element bundle is 29.6 kB gzip with the new strings,
  so moving the message catalog out of the bundle (spec 09) is next for
  the PERF-25 budget.
- Message catalogs (spec 09): `spec/data/messages.en.json` is now the
  normative catalog (210 messages) and the sync script compiles it into
  core and copies every `messages.{lang}.json` to `packages/core/i18n/`,
  exported and served by the reference server at `/assets/i18n/`. The
  server renders the request locale from its catalog and embeds it in the
  page (`{p}catalog`) with `lang` on the element host, so the enhanced
  layer starts in that locale without a fetch; the element defaults
  `endpoints.i18n` to `{assets}i18n/`, reads an embedded catalog first,
  and otherwise fetches lazily with per-message English fallback. The
  fixture server generates a bracketed pseudo-locale (`xx`) for the two
  new conformance tests. No translations exist in the repository (v2's
  lived on Crowdin), so the pipeline is ready but ships English only. The
  `?` button moved beside the "Media Content" heading.
- Bundle budget, measured: the element is 92.6 kB minified / 29.6 kB gzip,
  of which the English catalog is 8.2 kB minified (about 2.5 kB gzip),
  the state store 8.1 kB, the renderers 28.5 kB, the element 21.4 kB and
  the inline engine 3.4 kB. Dropping the catalog from the bundle would not
  bring element + worker (4.3 kB) under the 30 kB of PERF-25, and the spec
  wants English compiled in (I18N-04, I18N-11), so the catalog stays.
  Decision needed on PERF-25: raise it to the measured 34 kB, or spend
  effort on the renderers (the largest share).
- Release prep: every `@markuptips/eureka*` package carries `publishConfig`
  (public, provenance), repository, homepage, bugs, keywords, engines,
  its LICENSE and README in `files`; `@markuptips/eureka-server` gained an
  exports map. Changesets is set up as one `fixed` group in alpha
  pre-release mode with the first changeset applied: all packages are
  `3.0.0-alpha.1` with `CHANGELOG.md` files. GitHub Actions: `ci.yml`
  (typecheck, unit tests, build, schemas, dry-run pack, v3 conformance in
  Chromium with results uploaded on failure) `release.yml` (the Changesets
  version PR on push) and `publish.yml` (publish to npm, started by hand,
  from a GitHub environment holding `NPM_TOKEN`).
  `docs/releasing.md` describes the flow. Not verified here: a CI run
  (nothing is pushed), the `NPM_TOKEN` secret, and whether the `@eureka`
  npm scope is available (the registry lists no packages in it, but
  npmjs.com could not be queried for an owner); if it is taken, the
  scope is a find-and-replace away.
- The shortcuts button became a keyboard icon labelled "Keyboard
  Shortcuts" (new `icon-keyboard` sprite symbol) and now rests knocked
  back, fading to full opacity on hover, focus and the first keyboard
  navigation (the element sets `data-keyboard` on the root, cleared on
  pointer use). The resting level is a token, `--hint-opacity`, set from
  measured contrast so the icon never drops under WCAG 1.4.11's 3:1:
  0.65 in the light scheme (3.27:1), 0.5 in the dark scheme (3.58:1);
  high-contrast themes and forced colors show it at full opacity
  (A11Y-55, element and conformance tests).
- Shortcut hints on controls (HTML-96), borrowed from Pantry Host's
  `<kbd>` pattern: Expand, Choose, Rename, Delete, the upload and
  new-directory controls, the filter and the panel toggle show their
  first chord as an `aria-hidden` `<kbd>` and expose every chord as
  `aria-keyshortcuts`; the name stays the verb. Platform-compact labels
  (⌥⇧U on a Mac). They rested at `--hint-text-opacity` (0.82 light, 0.65
  dark: text, so 4.5:1 rather than the icon's 3:1, measured as axe does,
  blended over the control; later folded into `--hint-opacity`, one level
  for icon and text, 0.65 light and 0.55 dark), fade in with keyboard
  use or visible focus (no hover reveal: it widened the control under
  the pointer), are not rendered until something in the
  instance has visible focus (`:has(:focus-visible)`, so a pointer tap
  does not count) or the instance has seen the keyboard, fading in and
  out of `display: none` via `@starting-style` and a discrete `display`
  transition where supported, and are hidden on narrow layouts. That
  `display: none` was later dropped: a hint appearing beside a clicked
  select widened its button, slid the select from under the pointer and
  closed its open list, so hints now always occupy their space and rest
  faintly visible at `--hint-opacity`, the same token and the same
  reveal rules (keyboard, hover, focus, the dialog) as the Keyboard
  Shortcuts button, with the dark value raised from 0.5 to 0.55 so the
  text keeps 4.5:1; the focus-visible gate is gone (HTML-96, A11Y-55).
  The welcome banner then put the user in charge: "You found it." became
  a ticked "Show keyboard hints." checkbox (`view.hints`, persisted with
  the view), and unticking it hides every `<kbd>` in every state through
  `data-hints="false"` on the root; the "Press ? for keyboard shortcuts."
  sentence left the banner with it (the help button and the hints say
  the same). Tree rows pack
  tighter (`--tree-line-height` 1.6, smaller chevrons) and grow to 44px
  targets under `(pointer: coarse)`; later the row, its disclosure and
  its link were given a shared `--tree-row-size` of `max(24px,
  --tree-line-height × 1em)` and the tree took Transmit's list rhythm
  (12px text, 16px icons, 7px icon-to-name) inside that 24px floor,
  since Transmit's own 20px pitch fails WCAG 2.5.8 (A11Y-40). Selects
  draw their own chevron caret (two gradient strokes in `currentColor`,
  `appearance: none`, inset 0.5em (0.75em overshot), mirrored under `:dir(rtl)`, the system
  caret again under forced colours), since the native caret hugs the edge
  and no padding moves it. A download binding was added
  (KEY-30, `Alt+Shift+D`, row scope, when downloads are allowed): it
  activates the row's Download link so the browser's download handling
  applies.
- Row context menu (HTML-71, KEY-29), handed over from a side session,
  for the thumb, grid and masonry modes (table and list keep their inline
  toolbar and the browser's own menu): one `popover="manual"`
  `role="menu"` per instance, rendered only while
  open for the row the element marks as its target, with the row's
  actions as menuitems (shared `rowActions()` list with the toolbar, same
  `data-action`/`data-path`, `aria-keyshortcuts` and hints). Opens on
  right-click at the pointer (clamped to the viewport) or on Shift+F10
  anchored to the row with CSS anchor positioning, fades through
  `@starting-style`; arrows wrap, Home/End, typeahead, Escape and Tab
  return focus to the row, outside pointer-down, resize and navigation
  close it; a dialog opened from the menu returns focus to the row. Spec
  HTML-71 (MUST at Level 1+), KEY-B9, A11Y-75; conformance test and an
  axe state. KEY-29 lost its `when`, so the shortcuts dialog lists it.
- Row ids and Expand targets: everything inside a row now appends to the
  row's id (`{rowId}__media`, `__expand`, …; the useId rule, HTML-64)
  instead of deriving a fresh id per kind, and Expand targets the row's
  id as a named browsing context, so expanding the same item again
  reuses its tab; the keyboard Expand opens the same name, and there is
  no `rel="noopener"` because a noopener context cannot be found again
  by name (HTML-68, KEY-B10). The conformance test opens the popup, then
  checks a second click and the shortcut add no page.
- Animated media (HTML-66b, KEY-31, A11Y-53, STATE-41): the API gains
  an optional `animated` flag that the filesystem source sets by sniffing
  SVG (SMIL elements or CSS animation declarations), GIF (more than one
  graphic control extension), APNG (`acTL`) and WebP (`ANIM`). Animated
  items are still until played: an SVG renders as a same-origin `<object>`
  whose SMIL and CSS animations the element pauses or unpauses to match
  `data-playing` (an injected `animation-play-state: paused` style plus
  `pauseAnimations()`), a raster animation shows a canvas snapshot of its
  current frame while paused. A play badge marks them; the row toolbar and
  context menu gain Play/Pause (`Alt+P`). The toolbar's "Animate
  previews" switch shipped first and was removed again at JP's request
  (STATE-41 withdrawn): playback is per item only. Nothing
  autoplays, which is how WCAG 2.2.2 is met without a timer, and the demo
  and fixture files gate their own animation on
  `@media (prefers-reduced-motion: no-preference)`: `bluff-trail.svg` is
  now a seamless 24 s day → dusk → night → dawn loop (sun and moon, stars,
  a night tint) whose reduced-motion render is the daytime scene. Not in
  this iteration: scrubbing, true first-frame extraction for GIF (the
  canvas holds whatever frame was current), controls in the crop preview.
- Text thumbnails (HTML-66c, PERF-28): one dependency-free text-to-SVG
  renderer in core (`renderTextThumbnail`, a regex tokenizer per language,
  themed through media queries inside the SVG, a `<title>`), run in three
  places. The reference server serves it at
  `/sources/{name}/__thumb/{path}` from the first 8 KB of text-like files,
  cached by size and mtime with an ETag and 304s, and sets
  `absolutePreviewURL` on text entries so Level 0 gets thumbnails too; the
  source now honours `Range` on files. With `thumbnails: "client"` the
  element renders missing previews in the worker from a Range request,
  only near the viewport, four at a time, never under reduced data,
  keeping SVG blobs rather than bitmaps, which is the path for sources
  without a server (an S3 adapter via STATE-51, still to be built). A
  bucket pipeline can also pre-render with the same module. The fixture
  server serves text contents with Range and the thumbnail route, and a
  `/__previews` switch lets the client-mode test drop the preview URLs.
  No canvas, no highlighter dependency anywhere.
- Media sources, spec 11: the backend contract behind the API written
  down (`spec/11-media-sources.md`, MS-01..MS-08 common, MS-10..12
  filesystem, MS-20..33 object storage, MS-40..44 proposed for cloud
  drives) and a second driver, `createS3Source`, over any S3-compatible
  store (AWS, R2, MinIO, B2, Spaces, Wasabi, Tigris, Supabase, GCS
  interop). Directories are key prefixes with zero-byte markers, rename
  is copy + delete, the tree is one key scan cached 30 s, `dimensions`
  and `animated` come from a 64 KB head read per image cached by ETag,
  objects proxy through `/sources/{name}/{path}` with `Range` unless a
  `publicBaseUrl` points at the bucket or its CDN. The signer is a
  40-line SigV4 over `node:crypto` with the S3 developer guide's examples
  as known-answer tests; the contract suite runs again over an in-memory
  S3 that re-derives each request's signature from what arrived. No AWS
  SDK. CLI: `--s3-bucket --s3-region --s3-endpoint --s3-prefix
  --s3-public-url --s3-name --s3-path-style --s3-no-probe` with `AWS_*`
  credentials; the demo adds a third source when `EUREKA_S3_BUCKET` is
  set. Google Drive, Dropbox and Box are designed (identity, auth,
  listing, trash, lazy tree) but not built; Dropbox would be the cheapest
  first. Found on the way: `Accept-Language: *` (what `fetch()` sends)
  crashed the page renderer in Intl; the handler now picks the first
  well-formed tag.
- Lazy tree (MS-43, built): `GET sources/{id}?depth=n` and
  `?tree={cd}&depth=n`; default depth 3 (`treeDepth` on the handler,
  `Config.treeDepth` / `tree-depth` on the element, `treeDepth` React
  prop), what MODX shipped. A node past the cut-off omits `children`; the
  panel renders it expandable (`eureka__tree-node--unloaded`) and the
  element fetches its level on open (`tree/branchLoaded`) and, after each
  navigation, the branch down to the current directory; the handler does
  the same before rendering Level 0 (`treeAlong`). The filesystem walk is
  cut at the depth; the S3 driver lists one prefix per folder instead of
  scanning every key, so its cost no longer grows with the bucket. Two
  conformance tests (navigation.spec.mjs) drive it against the fixture
  server, which learnt `tree=`/`depth=`. The collapsed-panel directory
  selector now lists loaded folders only.
- S3 driver verified live on Cloudflare R2 (the Pantry Host videos
  bucket, read-only token scoped to it) and AWS S3: one finding, Node's
  fetch negotiating gzip and dropping Content-Length, fixed by asking for
  identity encoding (MS-31a). The demo builds one S3 source per env file
  (`apps/demo/.env`, `.env.r2`, …), so the turtles bucket on AWS and the
  Pantry Host posters on R2 sit beside the two directories.
- Source capabilities (CON-04, HTML-34a, NOJS-19, MS-09): `Source` gains
  optional `capabilities` (`upload`, `createDirectory`, `rename`,
  `delete`), the store's `selectCan` is instance option AND current
  source, and every mutation control, menu entry, bulk form, shortcut
  hint and keyboard handler reads it, Level 0 included. The handler lists
  capabilities with the sources and refuses a declared-unavailable
  mutation with 403 before the driver runs; both drivers take
  `readOnly`/`capabilities`; the S3 driver flips to read-only by itself
  after a 403 from the bucket, and the element re-reads the source list
  after any 403 on a mutation so the controls follow. Prompted by the
  read-only R2 token: the demo's pantry source now shows no Delete.
- Google Drive driver (spec 11 §4, MS-40..44 and MS-50..55):
  `createGoogleDriveSource` over the Drive v3 REST API with two token
  providers and no Google library (service-account RS256 JWT via
  `node:crypto`, or a refresh token). The path model is a cached
  path ↔ id map; duplicate names get ` (2)`, a `/` in a name shows as
  `∕`, native documents list as `.gdoc`/`.gsheet`/… and export as PDF
  when opened, shortcuts show their target, rename is a metadata patch,
  delete is the trash, an upload over a same-named file replaces its
  bytes, dimensions come free from `imageMediaMetadata`. Read-only on
  declaration or after a 403. `test/fake-gdrive.ts` is an in-memory
  Drive whose token endpoint verifies the JWT signature against the
  test's public key; eight contract tests. CLI `--gdrive-folder` /
  `--gdrive-drive` with `GOOGLE_*` credentials; the demo takes a
  `.env.<name>` naming `EUREKA_GDRIVE_FOLDER`. Not yet run against a
  live Drive.
- Previews (MS-04a, MS-56): a `preview(p, { width, format, ifNoneMatch })`
  hook on `MediaSource` and a `/sources/{name}/__preview/{path}?w=&f=`
  route with ETag and 304. The Drive source serves Drive's own thumbnail
  through it (the signed link resized by `=s{n}`, never carrying the
  bearer token, refreshed once when expired) as JPEG at quality 80 via
  Google's `-rj-l80` flags (Drive's default PNG was four times the size;
  its WebP is lossless and heavier still, so no WebP rendition and no
  `<picture>`, though `?f=webp` and `?f=png` stay on the route), and lists
  JPEG renditions at 220/440/880 px so the row's existing `srcset`
  (HTML-66a) picks the size. Verified live on the NASA folder shared
  read-only with a service account: ten of fourteen files had Drive
  thumbnails within minutes, a 35 MB TIFF row is a 30 KB JPEG at 220 px,
  ETag/304 hold, a byte range on a 192 MB TIFF answers 206, a write
  answers 403. The four TIFFs over 60 MB had no Drive thumbnail or
  dimensions yet. Fixed on the way: the row's fallback `<img>` took the
  first rendition format's `srcset` instead of the last (HTML-66a), and
  wrapped a single format in `<picture>`. The filesystem and S3 sources
  still preview images as themselves; a resizer there is a separate
  decision.
- WebDAV driver (spec 11 §5, MS-60..65): `createWebDavSource` over
  RFC 4918 with fetch, for Nextcloud, ownCloud, Synology, Fastmail Files,
  Apache and the rest. `PROPFIND Depth: 1` is the listing and one tree
  level, `MOVE` with `Overwrite: F` is rename (412 → 409), `DELETE`
  removes a collection whole, `Range` is native; the multistatus parser
  strips namespace prefixes and reads the 200 propstat; dimensions and
  `animated` come from the 64 KB head probe shared with S3. On a
  Nextcloud files URL the preview route serves `index.php/core/preview`
  with JPEG renditions, so the second backend of MS-04a arrived with the
  driver. Basic auth (app password) or bearer; 401/403 on a write flips
  it read-only. `test/fake-webdav.ts` rotates the namespace prefix per
  response; seven contract tests. CLI `--webdav-url`, demo
  `EUREKA_WEBDAV_URL`. Not yet run against a live Nextcloud.
- Documents and videos preview-first (HTML-66d): a PDF row is the
  source's first-page preview as a lazy `<img>` with `srcset`, or the PDF
  icon and filename; the inline `<object>` viewer that v2 inherited is
  gone from rows (it downloaded the whole document per row and started a
  viewer plugin, with no lazy loading). A video row takes `poster` from
  the preview route and `preload="none"` when the source offers one,
  `metadata` otherwise. Drive and Nextcloud supply both PDF and video
  previews already; filesystem and S3 fall back to the icon. The only
  `<object>` left in a row is the animated SVG of HTML-66b. Renderer
  tests and a conformance test on the fixture's `spec.pdf`.
- Folders as items (HTML-62 rewritten, NOJS-32a, KEY-B7, `listFolders`
  default on, attribute `no-list-folders`, React `noListFolders`): the
  listing shows subfolders first, sorted by name in the sort direction
  and filtered with the files, as rows with `data-kind="folder"`, the
  folder icon in a tile that opens the folder (Level 0: a submit button
  named `eureka__open` carrying `{sourceId}||{path}`, honoured by the
  handler and the fixture; Level 1+: `data-action="navigate"`), a toolbar
  of Open, Rename and Delete subject to capabilities, Enter or
  double-click to open, no checkbox or radio, never in the chosen set;
  counts and captions still count files. Prompted by the turtles and
  pantry roots, which showed "appears to be empty" above a folder only
  reachable from the tree. `rows()` in the conformance helpers now counts
  file rows only; store, renderer, React and conformance tests cover both
  levels and the off switch.
- Item states (A11Y-56): the listing had no focused styling beyond the
  browser's keyboard outline, which never shows for pointer focus. Table
  and list now mark the focused row's leading edge; thumb, grid and
  masonry ring the media cell; forced-colors maps to Highlight;
  transitions respect reduced motion. Selection is shown by native
  controls (see below). The folder tile shows the folder name in the
  thumbnail modes, where the name column is hidden.
- Single-mode selection and the keyboard contract (STATE-11, KEY-24,
  KEY-B7, HTML-63, HTML-71a, A11Y-56): the grid stays one tab stop with
  arrows inside, and single mode gains an explicit selection: Space or a
  click selects the focused item (`selection.selected`,
  `selection/select`), Enter on a row selects and commits it, Choose
  commits the selected item or, with none, the focused one; the selection
  clears on navigation, on a listing that drops it and on switching to
  multiple mode. Every file row carries `aria-selected` and a native
  control that shows it: a 1.5 rem radio (`eureka__selected_item`) in
  single mode, the checkbox in multiple, both `tabindex="-1"` so the grid
  stays one tab stop while a click on the control still selects. A first
  cut drew custom check badges and tinted selected rows and tiles; that
  read as too much and was replaced by the browser's own controls with
  `accent-color`, on a translucent backing in the thumbnail modes. Focus
  keeps its ring (tiles) or leading edge (rows), with no fill.
  Thumb, grid and masonry hide the row toolbar, so each file tile gains a
  menu button (`.eureka__tile-menu`, shown on hover and focus, only the
  focused row's in the tab order) that opens the existing row menu: one
  stop for the tile, one for its menu. Prompted by a keyboard test on the
  server-rendered demo, which also had no choose callback and so no
  Choose bar and no visible result; the demo page now configures one and
  shows what was chosen. New `icon-ellipsis-h` in the sprite.
- Filter query syntax (STATE-10a, HTML-40a, CON-05, MS-04b), from a
  design JP settled with a side session: GitHub/Gmail-style qualifiers
  beside plain words, parsed in core (`filter-query.ts`: tokenizer with
  quotes and `-`, comparisons and `a..b` ranges, a predicate per
  qualifier, unknown or unavailable qualifiers degrade to text, a query
  with no live qualifier keeps the old substring path). Qualifiers:
  `type:`, `ext:`, `is:animated|folder|chosen`, `size:` in the size
  column's binary units, `modified:`/`created:` with ISO periods,
  `width:`/`height:`/`px:`/`min:4k|1080p|720p`/`orientation:`/`ratio:`
  from dimensions, and with a source's `capabilities.location` the
  opt-in `has:location`/`near:`/`within:`. New entry fields `createdOn`
  (filesystem birth time, Drive `createdTime`, WebDAV `creationdate`; S3
  has none) and `location` (only with the source option `location`, which
  makes Drive ask for `imageMediaMetadata.location` and the other drivers
  read the EXIF GPS block from the probe head with a dependency-free
  reader). The filter placeholder shows examples that can match the
  current listing (at rest a three-token hint such as `type:image
  size:>1mb modified:>2026-10`, then each example in turn when
  `intervals.searchBarPlaceholder` is set, which the demo sets to 42 s), the
  input is described by a hidden sentence naming the live qualifiers, and
  the shortcuts dialog gained a Filter syntax section. Level 0's filter
  is unchanged. Unit tests for the grammar; two conformance tests.
- Side-loaded filter parser (PERF-29): the query parser and predicates
  ship as `eureka-filter.js`, loaded when the filter input gains focus,
  when a qualifier is typed or pasted, or at start when the filter already
  holds one; until then qualifiers read as plain text. The chunk is built
  separately and cannot share module state with the element, so it only
  exports `compileFilter` and the element registers it in core's small
  compiler registry. The placeholder's examples, the registry and the
  filter context stay in the main bundle; `endpoints.filter` names the
  chunk's URL. Measured: the element went from 39.0 to 37.4 kB gzip and
  the chunk is 3.2 kB, fetched only by people who use the filter. PERF-25
  now counts what loads before first interaction.
- Branding (JP, via a side session): the Eureka wordmark takes a Victorian
  wood-type look from system fonts only, no webfont: `"Playbill",
  "Rockwell Extra Bold", "Rockwell", "Clarendon", "American Typewriter",
  serif`, heavy, mixed case (JP: no all caps) with light tracking, and the
  nav brand reads "Eureka" without the version; the companion text face for
  taglines and document headings is `"Hoefler Text", "Baskerville",
  "Georgia", "Times New Roman", serif`. Applied to the demo nav brand and
  prose headings through `--eureka-brand-font` / `--eureka-brand-text-font`
  tokens in the demo stylesheet, and to a new `docs/brand/wordmark.svg`
  at the top of the README. The component itself stays on `system-ui`: a
  media browser inside a CMS inherits the host's type. There is no spec
  site yet, so nothing to apply there.
- Server-rendered previews (spec 11 §6, MS-70..MS-75): an opt-in
  `thumbnails` handler option wraps every source so a file no source
  pictures (TIFF, HEIC, a 40 MB JPEG) is advertised with a preview URL
  and WebP + JPEG renditions at 220/440/880, rendered on the first
  request for that one file into a disk cache (one fetch of the original,
  every width and format from one decode, coalesced, two at a time,
  120 s bound, failures remembered a minute, strong ETags keyed by size
  and mtime). The server package stays decoder-free: `Thumbnailer` is a
  two-function interface and `createSharpThumbnailer()` wraps `sharp` as
  an optional peer. Drivers read dimensions from file heads with
  `readImageDimensions` (TIFF directories anywhere in the file, BigTIFF,
  JPEG after big APP segments, by ranged reads), which gives the four
  oversized NASA TIFFs their shape even before a rendition exists. CLI
  `--thumbnails sharp`, demo `EUREKA_THUMBNAILS=sharp`. JP's steer: the
  server pulls one original independently when its preview is asked for,
  never the whole drive.
- Outline selection in the thumbnail modes (A11Y-56, HTML-63): in single
  mode, thumb, grid and masonry no longer float the radio over the
  artwork at Level 1+; it is clipped out of view (still in the tree) and
  the selected tile carries a 3 px `--active` ring inside its edge, with
  the focus ring outside when both apply, Highlight outlines under forced
  colors. Multiple mode keeps its checkbox, Level 0 keeps the radio. JP's
  call after seeing the turtles grid. Found on the way: rows have
  `content-visibility: auto`, whose paint containment had been clipping
  the tile hover and focus rings all along, and forced colors drop box
  shadows entirely; tiles now carry 0.25 rem padding for the rings and
  forced colors use outlines.
- Reserved media space and undecodable originals (LAY-51, HTML-66e):
  media cells keep their shape before the picture arrives (width/height
  from `dimensions`, else a 4:3 box at the mode's height) under a quiet
  tone the element clears on load, and an image no browser decodes (TIFF)
  renders as a skeleton tile in the item's proportions instead of an
  `<img>` of the original, which Chrome downloaded whole and could not
  show (59 MB for one Cassini TIFF; Drive makes no thumbnail and no
  `imageMediaMetadata` above about 50 MB, a ceiling, not a delay, so the
  four largest NASA originals stay tiles until a driver reads the TIFF
  header for their dimensions).
  Fixture `assets/docs/scans/scan.tif`; renderer and conformance tests.
- Package names: the `@eureka` npm scope belongs to an existing npm user,
  so the packages are `@markuptips/eureka` (the element, what most people
  install) and `@markuptips/eureka-core`, `-html`, `-css`, `-react`,
  `-server`, under the markup.tips org, whose scope was free. The
  repository links point at `mrktps/eureka`, where the repository is
  moving; GitHub redirects the old address after the transfer.
- Not done: the first actual publish, the pointer-driven crop marquee, a
  host-supplied API client (STATE-51), the PERF-25 decision,
  live verification of the WebDAV driver against a real Nextcloud, and the
  React demo bundle is 100 kB gzip because it carries React itself. (Drive
  and R2 have since run live: the NASA folder and the pantry bucket. The
  PERF-20..24 measurements now exist, and windowing has landed, below.)

### Performance measured (2026-12-05)

`spec/conformance/tests/perf/budgets.spec.mjs` is a `perf` Playwright
project (`npm run perf:v3` in `spec/conformance`, and part of
`conformance:v3`, so CI runs it). It measures spec 10 §4 with the `large`
fixture on Chromium throttled 4× through the DevTools protocol, writes
`results/perf.json`, which CI keeps as the `perf-budgets` artifact. Sizes
are always asserted; timings only with `PERF_ENFORCE=1` (`npm run perf:v3`
sets it), because CI runners are about twice as slow as this machine and
noisy (the first CI run measured PERF-20 at 4,345 ms against 2,337 here).
Where asserted, the budgets missed today are expected failures with the
reason beside them, so a fix that meets one shows up as an unexpected
pass. `PERF_THROTTLE=1` records an unthrottled baseline without asserting. How it measures: long tasks and Event Timing
from observers installed before any page script, so INP is the longest
event of an interaction. Waits read the element's `state` rather than
Playwright role queries, because those walk 570,000 nodes on the page's
own main thread. Scrolling moves the listing's scroller at 2,500 px/s for
5 s, timing every animation frame.

| Budget | 4× (spec) | 1× | Limit |
|---|---|---|---|
| PERF-20 longest task loading 5,000 items | 2,337 ms (one task) | 549 ms | 50 ms |
| PERF-21 worst filter keystroke, to next paint | 712 ms | 200 ms | 200 ms |
| PERF-22 sort column change, to next paint | 1,496 ms | 368 ms | 200 ms |
| PERF-23 warm load, script running to first render | 2,713 ms (from the bundle's download; see below) | 716 ms | 100 ms |
| PERF-24 grid scroll, frames over 32 ms in 5 s | 11 of 14 (worst 1,000 ms) | 34 of 51 (worst 250 ms) | none |
| PERF-25 element + worker, gzip | 45.9 + 8.8 = 54.6 kB (filter chunk 3.2 kB apart) | | 30 kB |
| PERF-26 stylesheet, gzip | 11.7 kB | | 12 kB |
| PERF-27 icon sprite, gzip | 7.6 kB | | 10 kB |

Where the time goes, from the DevTools protocol's metrics and a CPU
profile, unthrottled:

- **The rows are heavy.** 5,000 rows are about 570,000 nodes, roughly 114
  a row: the row toolbar with every action, its icons, hidden text and
  hints, and the whitespace between them. Loading `large` spends 558 ms
  in script, mostly parsing the markup and inserting it (`insertBefore`
  178 ms, the morph 164 ms), all of it in one task.
- **Scrolling is style recalculation, not script.** In 2 s of grid
  scrolling, script ran for 10 ms and style recalculation for 1,671 ms.
  `content-visibility: auto` skips painting off-screen rows, but every
  row it reveals has a full subtree to style. There are 3,334 `<img>`
  and 833 `<video>` elements in the listing.
- **Sort and filter re-render every row.** 622 ms of main-thread work per
  sort, 71,000 nodes touched.
- **PERF-23 is measured on the server-rendered page.** There is no
  IndexedDB listing cache yet (PERF-05: the engine takes a `ListingCache`,
  but the worker never supplies one), so the warm load is the page whose
  state is embedded. Hydrating 5,000 server-rendered rows takes the same
  single long task as loading them.

What the numbers decide (recommendations, each awaiting a go-ahead):

1. **Windowing (PERF-12) is required.** The listing misses PERF-20, 22,
   23 and 24 by 7× to 50×, even before throttling, and the costs scale
   with the number of rows in the DOM, which only windowing removes.
   Containment is already on, and lighter rows alone would not close a
   50× gap. PERF-12's conditions still hold: the roving tabindex, the
   "{n} items" count, and `aria-rowcount`/`aria-rowindex` on the table and
   grid. Level 0 keeps every row. Lighter rows are worth doing as well:
   render the row toolbar for the focused or hovered row only.
2. **PERF-25: rebase the budget and side-load more.** The 30 kB was set
   before Drive, the filter grammar, move and copy, captions, host actions
   and refresh. The biggest pieces of the element bundle (minified, before
   gzip) are the element itself (42 kB), the store (12 kB), the English
   catalog (11.6 kB, still bundled as the fallback), the row renderer
   (11 kB), the toolbar (8.5 kB) and the dialogs (8.2 kB). Candidates to
   side-load like the filter (PERF-29): the dialogs (rename, move/copy,
   crop, shortcuts reference) and the inline engine, which only runs
   without a worker. Suggested budget: 40 kB for what loads before first
   interaction, once those chunks are out.
3. **#71 prefetch stays on hold.** The measured costs are main-thread
   rendering, not the network; prefetching a listing would only start
   that render sooner. Revisit after windowing, when a folder change is
   cheap enough for network time to matter.

### Windowing landed (2026-12-06)

Spec 10 PERF-12a..e, 02 HTML-60b, 01 `windowing` (default 300, attribute
`windowing`/`no-windowing`, React `windowing`/`noWindowing`). Above the
threshold, at Level 1+, in every mode but masonry, the element renders
whole blocks of 24 items (rounded up to whole lines in thumb and grid):
those within a viewport of the view, plus the roving item's block and its
neighbours, so the tab stop and every arrow-key neighbour are real rows.
Spacer rows stand in for the rest at their measured height (the average
until drawn). The table carries `aria-rowcount` and rows `aria-rowindex`;
the caption still counts every item. Home, End, a linked row and a renamed
row render their block before taking focus. When the window moves, the
element puts the focused row, or else the first row in view, back where it
was. Between renders it watches the drawn rows: when one above the view
changes height (a text file's picture loading in list mode grew rows by
61px each), it scrolls by how far the first row in view moved. Native
scroll anchoring is off on the windowed body, so the same move is never
corrected twice. Masonry is not windowed: its
column fallback flows DOM order down each column, so a slice would
reshuffle the columns. The work is in `packages/element/src/window.ts`.

| Budget | Before, 4× | Windowed, 4× | Windowed, 1× | Limit |
|---|---|---|---|---|
| PERF-20 longest task loading 5,000 items | 2,337 ms | 162 ms | none over 50 ms | 50 ms |
| PERF-21 worst filter keystroke | 712 ms | 200 ms (within) | 80 ms | 200 ms |
| PERF-22 sort column change | 1,496 ms | 264 ms | 96 ms | 200 ms |
| PERF-23 warm load, bundle run to first render | | 264 ms | 64 ms | 100 ms |
| PERF-24 worst grid frame, 5 s at 2,500 px/s | 1,000 ms | 200 ms (14 of 238 over 32 ms, p95 33 ms) | 50 ms | 32 ms |
| PERF-25 element + worker, gzip | 54.6 kB | 57.2 kB | | 30 kB |

PERF-23 now starts when the bundle has run rather than when it arrived.
Measured the old way it was 811 ms, of which 549 ms was the browser on
the 5,000-row server page before the script ran, which the element cannot
change. Unthrottled, loading `large` is 134 ms of main-thread work in all
(from 1,112) and 61,000 nodes (from 570,000). The real grid is about
630,000 px tall; the 150,000 px measured before windowing was
`content-visibility` placeholders.

What still misses at 4×, and what would bring it in:

- **PERF-20, PERF-22:** the main thread still receives all 5,000 records
  from the worker (structured clone, about 55 ms unthrottled) and sorts
  and filters them itself. PERF-02 says the worker answers with an order;
  the renderer should use it.
- **PERF-23:** hydration parses and normalises the 5,000 embedded entries
  on the main thread. Records could be built lazily for the rendered rows.
- **PERF-24:** a frame that adds a block parses and lays out 24 rows.
  Smaller blocks in the tile modes, or lighter rows (the row toolbar only
  for the focused or hovered row), would bring the worst frame down.

### Data grid joins the release (2026-12-13)

`packages/data-grid` is `@markuptips/eureka-data-grid`, the seventh public
package and a member of the fixed `3.0.0-alpha` version group. It began
as a spike (PR #160) comparing an engine written here with one on
`@tanstack/table-core` 9 behind a single `Engine` seam, with 429
parity cases proving the two agree on every query; the measurements and
the verdict are in `packages/data-grid/FINDINGS.md`. What ships:
`<a11y-table>`, which enhances a server-rendered `<table>` in place with
sorting, a text filter, per-column facets, grouping with aggregates,
pagination, a WAI-ARIA grid mode with keyboard editing and selection, a
treegrid for grouped rows, the "frame" layout, and display-only redacted
columns whose values never reach the browser. The server-side rendering
functions and the URL query protocol are the same code the element runs,
so every page works without JavaScript. The built-in engine is the
default; the TanStack engine loads as its own chunk only when
`engine="tanstack"` is asked for. The live demo site has a `data-grid/`
section built from the package's own demo pages. A proposal for opening
a CSV from the media browser in this grid, described by W3C CSV on the Web
metadata, is `packages/data-grid/PROPOSAL-csvw-sheets.md`.

### 3.0 preview formats (planned)

Spec 11 §6.1 (MS-76..MS-84), 02 HTML-66f and 07 STATE-10a now describe
the next round: HEIC/HEIF, JPEG XL, JPEG 2000 and multi-page TIFF through
the installed `sharp` (page count as `pages`); camera raw by extracting
the embedded JPEG rather than demosaicing, with composable adapters;
PSD/PSB and AI/EPS through ImageMagick and Ghostscript; animated WebP and
APNG detected in the probe; ffmpeg posters with `duration`, and a PDF
page-one adapter; office and ODF documents through LibreOffice headless
under their own budget, EPUB covers from the manifest; Markdown and
source colouring in the text thumbnail, SVG rasterised for untrusted
sources; media kinds `raw`, `design`, `document`, `link` for the filter;
and web links (`.url`, `.webloc`, `.desktop`) with server-fetched
favicons and an opt-in inert iframe preview. Order: MS-76, MS-77, MS-80
video, MS-84; each its own commit with fixtures and a demo check, on an
explicit go-ahead.

MS-76 landed first: HEIC/HEIF, JPEG XL and JPEG 2000 are image kinds the
row treats like TIFF (skeleton tiles until a rendition exists), `pages`
is a new entry field read from the TIFF directory chain and shown after
the dimensions, HEIF dimensions come from a parser of our own because
image-size reports the padded coded size (64×64 for a 48×32 photo) and
ignores the clean aperture, the filesystem driver probes heads like the
remote drivers, and the sharp adapter accepts only what its build
decodes (`sharpDecodes(sharp.format)`): the prebuilt binaries read AVIF
but not HEIC, JPEG XL or JPEG 2000, so those rows stay tiles with correct
dimensions until a host installs a fuller libvips. Fixtures under
`packages/server-node/test/fixtures` (a libheif HEIC, an OpenJPEG JP2, a
three-page TIFF) and a hand-built JPEG XL container in the test.

Then the ImageMagick adapter (MS-78) and `composeThumbnailers` (MS-77):
`--thumbnails sharp,magick` lets sharp render what its build decodes and
ImageMagick the rest, HEIC on this machine, each rendition set from one
decode (`CODER:file[0]` input, `-auto-orient`, clones with `-write`),
the coder list read from `-list format` so the adapter never promises
what the install cannot read. The pipeline keeps the original's
extension on its temporary file so adapters can pick by it.

Folder tiles stopped dimming on hover: the `--subtle` fill dropped the
name to 2:1 in the dark scheme; they keep the panel surface, turn the
border active and lift the icon to full opacity instead, and A11Y-57 now
states the principle (hover and focus never lower contrast) with a
conformance check that measures it.

### 3.0 queue: ideas carried over from the v2 issues

Triaged on 2026-12-05 from the issues opened in 2015–2017. Most were met by
the v3 spec and are closed with a pointer to the rule that covers them. These
are still worth doing; each issue stays open as its public tracker. None is
specified yet, and each needs a spec rule, a conformance test and an explicit
go-ahead before code.

- **Captions for video** ([#123](https://github.com/markuptips/eureka/issues/123)).
  An optional `tracks` field on an entry (`src`, `kind`, `srclang`,
  `label`), filled by drivers from WebVTT sidecars that share the video's
  stem (`clip.mp4` → `clip.en.vtt`), rendered as `<track>` children of
  the row's `<video>` (02 HTML-66, 66d). Specified and built as 02
  HTML-66g, 11 MS-04c/MS-24a and 01 CON-06: the sidecars are not
  hidden by default. They stay ordinary entries (chosen, downloaded,
  renamed, deleted like any file), because someone may want the `.vtt`
  itself. A paired one carries `captionFor` and its row says "Captions
  (English) for clip.mp4". Hosts that want a tidy view set
  `hideCaptionFiles`. `is:caption` and `has:captions` find them in the
  filter. Moving, copying and renaming a video carry its sidecars since
  #137 (11 MS-06b); deleting one does not, on purpose.
- **Move and copy** ([#137](https://github.com/markuptips/eureka/issues/137)).
  An API operation (copy, and move as copy plus delete where the store has
  no rename), a `move` capability (01 CON-04), and a "Move to…" dialog
  that picks a folder from the tree, so the feature never depends on a
  pointer. Dragging a row onto a tree folder is the Level 2 shortcut
  (Option to copy, as in Finder). **Landed:** the API is `PUT
  ?path=…&to=…[&copy=true]`, one source only (11 MS-06a): nothing is
  overwritten (409), a folder never goes into itself or a move to where
  it is (400). Every driver does it natively: filesystem rename and
  recursive copy, S3 CopyObject per key plus one DeleteObjects (keeping
  a marker-less folder it empties), WebDAV MOVE/COPY with `Overwrite: F`,
  Drive one parents patch and `files.copy` with folders rebuilt. The
  handler carries a video's caption sidecars on move, copy and rename
  (MS-06b), which closes the gap #123 left; deleting a video still
  leaves them, on purpose. UI (02 HTML-68, HTML-90b, HTML-91a): Move to…
  and Copy to… on rows, in the row menu and as bulk buttons, shortcuts
  `Alt+Shift+M` and `Alt+Shift+Y` (05 KEY-23a/b; C stays free for host
  actions), one dialog with a destination field (the Go to folder
  completion, fetching cut-off branches) and the loaded tree as a native
  radio group, invalid folders disabled with the reason in the label;
  focus after a move as after a delete (KEY-B3a), the result announced.
  Level 2 (HTML-91b): rows are draggable onto tree folders and folder
  rows, Option copies; the dialog is the accessible path, so drop
  targets carry no ARIA (`aria-dropeffect` is deprecated). Level 0 has
  none of it, as it has no rename or delete. Option `allowMove`
  (attribute `no-move`, React `noMove`).
- **Location in the URL** ([#101](https://github.com/markuptips/eureka/issues/101)).
  Opt-in for hosts that run the browser as a page rather than in a modal:
  the current source and path, and the focused item, in the query string
  through `history.replaceState`/`pushState`, read back at init with the
  precedence of 07 STATE-40, and Back moving between folders. Level 0
  already has linkable `?path=` URLs (03).
  **Landed** as 07 STATE-53 and the 01 `history` option (attribute
  `history`, React `history`), off by default. The URL uses the Level 0
  GET's own parameters, `?source=&path=`, so a link copied from the
  enhanced page opens the same folder without script; the focused item
  is the row id as the fragment, which a Level 0 page scrolls to
  natively. A new folder pushes once its listing arrives; the first
  location and focus moves replace, debounced 250 ms so holding an arrow
  key stays under the browsers' rate limit on history calls. A linked
  location wins over the persisted one, and its item becomes the focused
  row. Back and Forward navigate without pushing. Only one instance per
  page can own the URL; a second logs a warning.
- **Host-defined actions** ([#29](https://github.com/markuptips/eureka/issues/29)).
  An extension point for the row toolbar and the choose bar: the host
  registers `{id, label, icon, appliesTo}` and receives an
  `eureka-action` event with the entries, so integrations add things like
  "Insert as link" or "Optimise" without forking. Each action also gets a
  row-scoped shortcut slot and a menu entry, as 05 KEY-20..23 require.
  **Landed:** 01 CON-12a (the `actions` option and element property;
  Level 1+ only), 02 HTML-68a (row toolbar, row menu, path bar) and
  HTML-90a (choose bar), 05 KEY-A1a (shortcut slots, collisions with
  built-ins dropped with a warning, listed in the shortcuts dialog), 07
  STATE-50a (the cancelable `eureka-action` event, then the action's
  `run`). The React adapter takes `actions` and `onAction`; the element
  demo registers "Copy URL" (Alt+Shift+C).
- **Refresh when polling is off** ([#145](https://github.com/markuptips/eureka/issues/145)).
  Polling (01 `intervals.fetchDirectoryContents`) is off by default, so
  the only way to see a change made elsewhere is to navigate away and
  back. A Refresh control in the toolbar and a shortcut, calling the
  element's existing `refresh()`, announced through the status region.
  **Landed** as 02 HTML-11b, 05 KEY-07b/KEY-B6b (`Alt+Shift+R`; Control+R
  and F5 reload the page) and 07 STATE-22: an icon button after Go to
  folder, named "Refresh {cd}", that re-fetches the folder in place. The
  old `refresh()` navigated, which cleared the filter, focus and selection
  and swapped the rows for a spinner; now rows stay while it runs, the
  selection keeps whatever is still listed, a focused row that went away
  hands focus to the next one (KEY-B3), and a failure is a notification
  that leaves the rows. `intervals.fetchDirectoryContents`, specified in
  01 but never wired up in v3, now polls through the same refresh
  (skipped while a dialog is open or the tab is hidden). Level 0 has no
  button: a reload or the selector's Set re-requests the folder.
- **Go to a folder by path** ([#105](https://github.com/markuptips/eureka/issues/105)).
  Landed: 02 HTML-11a, 03 NOJS-32b, 05 KEY-07a/KEY-B6a. A "Go to folder"
  field in the toolbar (after the directory selector, panel open or
  closed) with a native `<datalist>` of the folders known so far; at
  Level 1 typing past a cut-off level fetches that branch (11 MS-43) and
  Enter walks the path, fetching as it goes, with focus left in the
  field. Level 0 keeps the one POST form: the field is `eureka__goto`
  and wins over the directory selector whichever button submitted. An
  unknown path is an info notification (Level 0: a status notice, the
  text kept, autofocus), never an error. The shortcut is `Alt+Shift+G`:
  Finder's Shift+Command+G is the browsers' Find Previous. Tab is not
  taken for completion, so the issue's terminal-style Tab completion is
  left out on purpose.
- **Choose bar in reach on phones** ([#110](https://github.com/markuptips/eureka/issues/110)).
  On a long listing at phone width the choose bar sat after the last row.
  **Landed** as 04 LAY-15a: below 40em the bar sticks to the bottom of the
  instance's scroll container while it can act (Choose enabled at Level
  1+, a radio checked at Level 0), and rows and their controls carry a
  `scroll-margin-block-end` of the bar's measured height, so arrowing
  never hides the focused row under it (WCAG 2.4.11). On the way it fixed two
  narrow-width faults in bounded roots: the instance no longer shrinks to a
  modal or `--fill` root and overflows it, and the demo's modal root
  scrolls (`overflow: auto`) instead of clipping the listing out of reach.
- **Prefetch the next listing** ([#71](https://github.com/markuptips/eureka/issues/71)).
  Optional and off by default: fetch a folder's listing into the cache
  when its row or tree node has had focus or hover for a moment, within
  10's request budget. Lowest priority of the list.
