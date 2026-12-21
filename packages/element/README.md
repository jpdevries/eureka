# @markuptips/eureka

`<eureka-browser>`: the Eureka media browser as a framework-free custom
element in light DOM. It is the reference implementation of the spec at
Levels 1 and 2, built on [`@markuptips/eureka-core`](../core) (state, API client,
worker engine) and [`@markuptips/eureka-html`](../html) (markup from state).

[Try it live](https://markuptips.github.io/eureka/): the element against an
in-browser stand-in for the API.

## How it works

- **Enhances the server's form.** Wrap the Level 0 `<form>` that
  `@markuptips/eureka-html` or the reference server rendered in `<eureka-browser>`
  and load the bundle. On connect the element reads the embedded state
  (`<script type="application/json" id="{p}state">`), builds the store and
  replaces the form with the enhanced markup. Without JavaScript the form
  keeps working (spec 03).
- **Or renders from the API.** An empty `<eureka-browser api="/">` fetches
  sources, tree and listing itself (07 STATE-40).
- **Renders from state.** Every change re-renders the instance markup
  through a keyed DOM morph, so the focused row, scroll position, typed
  filter text and playing media survive updates. Dialogs are native
  `<dialog>`s opened with `showModal()`.
- **Works off the main thread.** Fetching, normalising, sorting and
  filtering run in the worker bundle (`eureka-worker.js`, found next to the
  element bundle) and inline when workers are unavailable (10 PERF-03).

## Use

```html
<link rel="stylesheet" href="/assets/css/eureka.css">
<div class="eureka-root">
  <eureka-browser api="/assets/components/eureka/" assets="/assets/"></eureka-browser>
</div>
<script type="module" src="/assets/js/eureka-browser.js"></script>
```

Attributes (all optional): `api` (base URL of the REST API, `media/` is
appended), `assets` (base of the stylesheet's icon sprite), `lang`,
`source`, `path`, `mode`, `storage-prefix` (storage and id prefix), `uid`,
`worker` (`inline` to force the main-thread engine, or a worker URL),
`i18n` (base URL for message catalogs, default `{assets}i18n/`; a
server-rendered page may embed its catalog instead, see spec 09), `tree-open`, and the switches
`no-storage`, `no-remember-location` (always open at `source`/`path`; the
view mode and sort are still remembered), `no-uploads`, `no-dnd`, `no-rename`, `no-delete`, `no-move`,
`no-download`, `no-quick-preview` (Expand opens a tab, not the Quick Preview), `no-crop`, `no-masonry`, `no-fullscreen`, `no-welcome`,
`no-choose`, `no-choose-multiple`, `confirm-delete`, `always-welcome`,
`no-windowing`, and `history`. `windowing` takes a number: above that many
items (default 300) the listing renders only the rows near the viewport,
with spacer rows for the rest, while the caption, `aria-rowcount` and the
keyboard still cover every item (spec 10 PERF-12a..e). Find in page then
only searches the rendered rows; the filter searches them all.

`history` is for a page that is the browser rather than a modal. It
keeps the folder in the page's URL as `?source=&path=`, which is the
no-JS page's own format, so the same link works without script. The
focused item goes in the fragment. Back and Forward walk between
folders (spec 07 STATE-53). Only one instance per page can do this.

Anything else, including functions, goes through the `config` property
(the `PartialConfig` of `@markuptips/eureka-core`) or a
`<script type="application/json" data-eureka-config>` child:

```js
const el = document.querySelector('eureka-browser');
el.config = { callbacks: { choose: (items) => insert(items), close: () => modal.close() } };
```

Press `?` anywhere in the browser (outside text fields), or use the
"Keyboard Shortcuts" button (the keyboard icon) beside the heading, for the shortcuts reference; it is
generated from `spec/data/keymap.json` plus any `config.keymap` overrides.

Events (07 STATE-50): `eureka-choose` (`detail.items`), `eureka-close`,
`eureka-navigate` (`detail.{source, path}`), `eureka-error`
(`detail.{message, cause}`), `eureka-statechange` (`detail.state`, once
per render). Methods (STATE-52): `navigate(source, path)`,
`setView(mode)`, `refresh()` (re-fetches the current folder in place,
keeping filter, focus and selection; STATE-22), `choose()`, `dismiss()`,
`focusItem(path)`;
`state` and `store` getters.

Inside a dialog of your own: give `.eureka-root` a bounded block size
and nothing else; the stylesheet lays it out and the listing scrolls
inside it (04 LAY-10a). Escape goes to the innermost layer first (05
KEY-B5a): the browser's own dialog, its row menu, a filter holding text,
then the checked items; an Escape none of them uses is left for your
dialog to close on. That works as is with a native `<dialog>` and with
any dialog that hears keys as they bubble. A dialog library that listens
in the capture phase on the document hears the key before the element
can, so ask the element there:

```js
// e.g. Radix: <Dialog.Content onEscapeKeyDown={(event) => { if (el.dismiss()) event.preventDefault(); }}>
```

Host actions (01 CON-12a): register your own verbs on the rows and the
choose bar. Each is a real button in the row toolbar and the row menu,
optionally with a row shortcut that is listed in the shortcuts reference;
activating one dispatches a cancelable `eureka-action`
(`detail.{id, scope, source, entries}`), then calls `run` unless a
listener called `preventDefault()`. Level 1+ only; translate the label
yourself.

```js
el.actions = [{
  id: 'copy-url', label: 'Copy URL', scope: 'both', keys: ['Alt+Shift+C'],
  appliesTo: 'file', // or 'folder', 'both', or (entry) => boolean
  run: (entries) => navigator.clipboard.writeText(entries.map((e) => e.absoluteURL).join('\n'))
}];
```

Host cards (01 CON-12b, 02 HTML-66i): draw an entry with an element of
your own in thumb, grid and masonry modes. The source names the kind
(`entry.card`, data only); you map the name to a custom element you
define. Eureka puts it in the tile around the picture, which stays as
the fallback until the tag is defined, sets its `entry` property, and
leaves its children alone. The card must add no tab stop: what it can
do is a host action, which reaches it with `cardFor(path)`.

```js
customElements.define('recipe-card', class extends HTMLElement {
  set entry(entry) { /* draw from entry with textContent, never innerHTML */ }
  flip() { /* turn over */ }
});
el.cards = { 'exchange.recipe.recipe': 'recipe-card' }; // or "cards" in the JSON configuration
el.actions = [{ id: 'turn-over', label: 'Turn over', keys: ['Alt+Shift+O'],
  appliesTo: (entry) => entry.card === 'exchange.recipe.recipe',
  run: (entries) => entries.forEach((e) => el.cardFor(e.path)?.flip()) }];
```

Quick Preview (02 HTML-97): Expand opens a modal over the listing with
the item large. Space on a row opens it in single mode, Alt+Space in
both; Space again, Escape or Close shuts it, and focus returns to the
row. Eureka draws the dialog, its title and its buttons. For entries
whose `card` you map in `previews`, the body is your element, in every
mode; it gets `entry` as a card does and, unlike a card, may hold links
and buttons. Everything else gets Eureka's own large view.

```js
customElements.define('recipe-preview', class extends HTMLElement {
  set entry(entry) { /* the whole recipe; fetch more if you need it */ }
});
el.previews = { 'exchange.recipe.recipe': 'recipe-preview' }; // or "previews" in the JSON configuration

// Prefer a dialog of your own? Cancel the preview and hand focus back when you are done.
el.addEventListener('eureka-expand', (event) => {
  event.preventDefault();
  const [entry] = event.detail.entries;
  showMyDialog(entry, { onClose: () => el.focusItem(entry.path) });
});
```

`quickPreview: false` (or the `no-quick-preview` attribute) gives back
the earlier behaviour: Expand opens the file in a tab.

### Your own API client

A page with no server of its own (a static site reading another service
from the browser) hands the element an object in place of a URL (spec 07
STATE-51a):

```js
import { ApiError, READ_ONLY } from '@markuptips/eureka-core';

const el = document.querySelector('eureka-browser');
el.api = {
  listSources: async () => [{ id: 1, name: 'Notes', capabilities: { ...READ_ONLY } }],
  listTree: async (source, { cd, depth } = {}) => [],
  listDirectory: async (source, path) => entriesFor(path), // absoluteURL and absolutePreviewURL are yours to choose
  upload: refuse, createDirectory: refuse, rename: refuse, move: refuse, copy: refuse, remove: refuse, removeMany: refuse,
  zipRequest: () => { throw new Error('no archive here'); }
};
function refuse() { throw new ApiError('Notes is read-only', 403, location.href); }
```

`api` is a property (an object cannot ride in an attribute), typed
`EurekaApi`. Set it before the element connects or later; setting it on a
running instance restarts it. It wins over the `api` attribute. With it
the engine runs on the main thread, whatever `worker` says. Every listing
and change goes through the object. The bulk download posts to whatever
`zipRequest` returns (`{ url, fields }`); if it throws, nothing is posted
and the element shows the error, and with `no-download` it is never
asked. The element fetches nothing else on its own: previews are the
`absolutePreviewURL` your entries carry, and an entry without one shows
its file icon. `thumbnails="client"` does nothing here.

### Alt text suggestions

Opt-in (01 CON-12d), and the value you turn it on with says where
pictures are described: `altSuggestions: 'on-device'` (or the attribute
`alt-suggestions="on-device"`) uses the model built into the visitor's
browser, and a picture never leaves it. There is no bare `true`.

Image rows get a "Suggest alt text" action. It opens a
dialog where a model drafts alt text and a person reviews it, edits it,
marks the picture as decorative, or discards it (02 HTML-93). **A draft is
never saved on its own**: only Save changes anything. Saving is your job,
because the REST API has no write for `alt` yet. Save appears only when you
pass `callbacks.altAccept`; without it, the dialog offers Copy.

```js
el.config = {
  altSuggestions: 'on-device', // or { backend: 'on-device', maxLength, language, systemPrompt, shouldGenerate, getContext, cache, … }
  callbacks: {
    // return a promise: the dialog waits, and shows the error if it rejects
    altAccept: (entry, text, { decorative }) => myCms.setAlt(entry.path, text)
  }
};
```

**Backends:**

- **`'on-device'` / `'prompt-api'`**: Chrome's built-in Gemini Nano
  through the Prompt API. It runs on the device and needs desktop Chrome 148+
  on supported hardware.
  - Output languages: `en es de fr ja`.
  - The first use asks before Chrome downloads the model.
  - A cross-origin iframe needs `allow="language-model"`.
  - Where it can't run, the feature isn't shown at all.
- **Your own function** `async (image: Blob, context, { signal }) => string`,
  for a server-side or hosted model. Eureka treats it as remote and tells the
  person who receives the picture.
- **A backend object** (`{ id, label, locality, availability(), prepare?(),
  describe(image, context, { signal }) }`) for full control.

A Transformers.js + WebGPU backend (LFM2.5-VL-450M, about 548 MB) is planned.
See `docs/alt-text-suggestions.md` and `spikes/alt-text/FINDINGS.md`.

| Backend | Where the picture goes | Model download |
|---|---|---|
| `prompt-api` | Stays in the browser | Chrome downloads Gemini Nano once per profile, from Google |
| your function or object | Wherever your code sends it | – |

**Events** (07 STATE-50d), each mirrored by a callback:

- `eureka-alt-status`: availability and download progress.
- `eureka-alt-suggestion`: a draft is ready, not saved.
- `eureka-alt-accept`: cancelable; `detail.waitUntil(promise)` holds the
  dialog until your save finishes.
- `eureka-alt-reject`: a draft was dismissed.
- `eureka-alt-error`: `kind` is `cors`, `decode`, `unsupported`, `quota` or
  `backend`.

**Media from another origin** must allow CORS, so the picture can be read.

**Bundle:** the code is a separate chunk, `dist/eureka-alt.js` (about 5 kB
gzip). It loads when the browser is idle, and only when `altSuggestions` is on.
The dialog's styles ship in that chunk too, not in `eureka.css`: it adds them
to the page as a constructed stylesheet in the `eureka.components` layer, so
your theme and overrides apply to the dialog as they do everywhere else.

### Content Security Policy

The markup carries no `style` attribute (spec 02 HTML-06), so a policy with
`style-src 'self'` and no `'unsafe-inline'` has nothing to refuse. Values that
differ per element (media proportions, tree depth, the windowing spacers'
height) travel as `data-ratio`, `data-depth` and `data-block-size`, and the
element sets them through the CSSOM after each draw. If you draw Eureka's
markup yourself, call `applyDataStyles(root)` after inserting it.

Tested: the listing in every view mode, the source tree and a windowed
folder, with a policy that refuses style attributes. Not tested under a
policy: the `altSuggestions` dialog (it adds a stylesheet of its own) and
the worker's own directives.

## Files

- `src/element.ts` the element: lifecycle, hydration, rendering, DOM
  events, keyboard (05), drag and drop and paste, fullscreen, the async
  flows through the engine
- `src/morph.ts` the keyed DOM morph
- `src/config.ts` attribute, JSON and property configuration
- `src/define.ts` the browser entry that registers the element
- `src/alt.ts` alt text suggestions in the element: loads the chunk,
  keeps the dialog's view; `src/alt-entry.ts` the chunk (backends, image
  preparation, queue, cache)
- `build.mjs` esbuild bundles → `dist/eureka-browser.js`,
  `dist/eureka-worker.js`, and the side-loaded `dist/eureka-filter.js` and
  `dist/eureka-alt.js` (ES modules, minified, with source maps)
- `demo/index.html` a client-only demo page; the fixture server
  (`spec/conformance/fixture-server.mjs --render v3`) serves it at
  `/index.html` and the server-rendered, enhanced page at `/`

## Status

Passes the whole conformance suite at `CONFORMANCE_TARGET=v3` (Level 0,
enhanced, enhanced-narrow) with axe clean in every checked state. Known
gaps, tracked in the plan: the crop dialog crops by numeric bounds only
(no pointer-driven marquee yet); the engine's sort/filter results are
not yet used by the renderer, which still sorts on the main thread; the
listing is windowed above 300 items in every mode but masonry, whose
column flow cannot be sliced, so a long masonry listing still renders
every row (10 PERF-12a).
