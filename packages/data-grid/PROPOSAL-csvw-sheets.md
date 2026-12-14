# Proposal: spreadsheet views in Eureka, configured with CSV on the Web

Status: draft for discussion (2026-12-08). Nothing here is implemented or in the spec. Requirement ids below are
provisional (`SHEET-`); §11 says which numbered spec documents each would land in.

## 1. Summary

A CSV or TSV in a folder can be opened in Eureka with the `<a11y-table>` grid from this package, in view (table)
mode or, when allowed, edit (grid) mode, with typed columns, sorting, grouping, aggregates and facets. What describes
the file is not a format of our own: it is a W3C **CSV on the Web** (CSVW) metadata document, found where CSVW says
to look (a `country.csv-metadata.json` sidecar, else `csv-metadata.json` in the folder), using CSVW's vocabulary for
dialect, column names, datatypes, the primary key and hidden columns. Eureka adds only what CSVW has no word for
(mode, page size, which columns group or facet) as CSVW common properties under one namespace. Rows travel as CSVW's
own JSON shape with RFC 7111 row fragments as ids; edits are RFC 6902 JSON Patch with HTTP conditional requests; the
pages and the raw file point at the metadata with the standard `describedby` link relation. The grid's HTML uses
`<time>`, `<data>`, `scope="row"` and `lang` where they change what a user or user agent can do, and nothing
decorative.

## 2. What Eureka has today, and what this builds on

- **No config file and no per-folder metadata.** The server is configured by CLI flags, environment variables and
  `createEurekaHandler` options; the client by attributes, a JSON child and the `config` property, validated by
  `spec/schema/config.json`. Nothing is persisted per folder or file.
- **One sidecar convention: captions** (11 MS-04c, MS-06b). A `.vtt` sharing a video's stem is paired by name in
  `pairCaptionTracks()` over every listing, without reading a byte; the handler moves, copies and renames sidecars
  with their video; `hideCaptionFiles` hides them. CSVW's per-file metadata location is a sidecar of exactly this kind.
- **Unknown options are ignored** (01 CON-10) and **an offer is the instance option AND the source capability**
  (01 CON-04). Both rules carry over.
- **The server already reads the head of text files during listing** for text thumbnails (02 HTML-66c, 11 MS-04,
  MS-12), cached by path, size and modified time, and serves files with strong ETags (11 MS-12, MS-23).
- **Nothing writes file contents.** The REST API has list, upload, create, rename, move, copy and delete
  (`spec/api/openapi.yaml`); errors are `{ error: string }`. The write is the real gap for edit mode.
- **Documents never embed a viewer in a row** (02 HTML-66d); Expand opens the file in its own browsing context.
  Modals are native `<dialog class="eureka__modal">` (02 HTML-91). Date cells are already `<time datetime>` (HTML-69).
- **The grid** (`packages/data-grid`) takes its columns from header data attributes, its rows from a JSON child or a
  `src` that speaks the query protocol (`sort dir q page size g x f.<col> facets`), works without JavaScript from the
  same server-rendered table, already uses `rel="prev"` / `rel="next"` on its pagination links, and fires
  `a11y-table-change` with `{ rowId, columnId, value, previous }` on an edit. `Engine.update()` is in-memory.

## 3. The standards used, and why each one

| Need | Standard | What it gives us |
|---|---|---|
| Describe a CSV: delimiter, header, encoding, column names and types, the key column, hidden columns | **CSVW** Metadata Vocabulary for Tabular Data (W3C Rec. 2015), media type `application/csvm+json` | A vocabulary other tools already write and read (data portals, pandas, R, Frictionless converters), with `dialect`, `tableSchema.columns[]` (`name`, `titles`, `datatype`, `suppressOutput`), `primaryKey`, `lang` |
| Where to find it | CSVW §5 *Locating Metadata* | Two default locations we would otherwise have invented: `{file}-metadata.json` beside the file and `csv-metadata.json` in its directory, tried in that order, first found wins; plus a `Link: rel="describedby"` header on the CSV itself |
| Our own settings inside it | CSVW *common properties* (any absolute-IRI key, JSON-LD) | Presentation and grid flags live in the same document without forking the format |
| Row and cell identity | **RFC 7111** URI fragment identifiers for `text/csv` | `#row=12` and `#cell=12,3` are standard, stable, addressable ids for a row and a cell of a file, usable in URLs, links and patches |
| Rows in JSON | CSVW *CSV2JSON* minimal mode | An array of objects keyed by column `name`, typed by `datatype`, with `@id` from `aboutUrl`; the shape a conforming converter emits |
| Edits | **RFC 6902** JSON Patch over **RFC 5789** PATCH, preconditions from **RFC 9110** (`If-Match`, 412) | `test` + `replace` carries previous and new values natively; `If-Match` on the file's existing strong ETag is the conflict check; `Accept-Patch` advertises it |
| Links between the page, the file and its metadata | **RFC 8288** link relations: `describedby`, `alternate`, `prev`, `next`, `first`, `last`, `up` | Discoverable by any client, and the grid already uses `prev`/`next` |
| Cell semantics in HTML | HTML `<time datetime>`, `<data value>`, `<th scope="row">`, `lang` | Machine-readable values beside formatted text, a row header, and the right voice in a screen reader |

What we looked at and did not take: schema.org `Dataset` microdata on the sheet page (no effect on anyone using a
media browser; a host can add it); a JSON paging envelope standard (there is none in use here; JSON:API would be a
whole-API decision); RFC 9457 problem details (the API's errors are `{ error }` and the new routes match it; moving
the whole API is a separate change); Frictionless Table Schema (close to CSVW and with a `constraints.unique`, but
CSVW is the W3C Recommendation and defines discovery and the JSON output, which Frictionless does not).

## 4. Discovery

- **SHEET-01 Locations.** For a file whose media kind is `text` and whose kind is `csv` (`.csv`, `.tsv`), the server
  looks for CSVW metadata in CSVW's default locations, in order, and uses the first found: `{name}-metadata.json` in the
  same directory (the sidecar), then `csv-metadata.json` in the same directory whose `tables[]` has a `url` matching
  the file name. A folder-level document that does not list the file does not describe it, as CSVW says; there is no
  glob matching in the metadata file. Metadata is not inherited from parent directories.
- **SHEET-02 Without driver work.** The handler, not each driver, resolves metadata after `listDirectory(dir)`, the
  way `pairCaptionTracks` runs for every driver. It reads the document through the source's existing file read, so the
  filesystem, S3-compatible, WebDAV and Drive sources need no new method.
- **SHEET-03 Caching and limits.** A document larger than 256 kB is refused. Parsed documents are cached by
  `path:size:editedOn` (the text-thumbnail LRU's key) so a hot folder costs one stat per listing; sources with listing
  caches keep the parsed document for their `treeTtl` / `cacheTtl`. A document that fails to parse, or whose
  `@context` is not CSVW's, is logged once per cache key and treated as absent.
- **SHEET-04 The sidecar is a sidecar.** `{name}-metadata.json` is paired with its CSV by name in the same shared
  step as captions: the metadata entry gains `metadataFor: "{name}"` (schema `entry.json`), `sidecarsOf()` moves,
  copies and renames it with the file (MS-06b), and the instance option `hideSidecarFiles` (a generalisation of
  `hideCaptionFiles`, which stays as an alias) leaves both kinds of sidecar out of the listing. `csv-metadata.json`
  belongs to the folder: it is an ordinary entry, not paired, not moved with anything.
- **SHEET-05 Advertised, both ways.** The raw file at `/sources/{name}/{path}` carries `Link:
  <{metadata-url}>; rel="describedby"; type="application/csvm+json"` when metadata was found, which is CSVW's first
  location and makes any CSVW-aware client work against Eureka with no knowledge of it. The sheet page (§7) carries
  `<link rel="describedby" type="application/csvm+json">` and `<link rel="alternate" type="text/csv">` to the raw
  file.
- **SHEET-06 What a listing carries.** Each described entry gains `sheet: { mode: 'view' | 'edit' }` (the resolved
  mode after §6, schema `entry.json`), enough for the row's control and for the filter atoms `has:sheet` and
  `is:editable-sheet` (07 STATE-10a). The document itself is served by the sheet route.
- **SHEET-07 Instance config can carry the same documents.** `sheets: { "<source>/<path-glob>": <CSVW Table> }` in the
  instance config (schema `config.json`) applies when no file metadata is found, so a host that controls its data can
  configure sheets in code with nothing in the tree. This is where folder-wide and glob rules live, not in the files.

## 5. The metadata document

A CSVW Table (sidecar) or TableGroup (folder file). Everything CSVW defines keeps CSVW's meaning; the grid consumes
the subset below and ignores the rest without complaint (CSVW's own rule for unknown properties, and CON-10).

### 5.1 From CSVW

| CSVW | Grid |
|---|---|
| `dialect.header`, `headerRowCount`, `skipRows` | Whether and where the header is; without one, columns are named by `titles` or `_col.N` |
| `dialect.delimiter`, `quoteChar`, `doubleQuote`, `lineTerminators`, `encoding`, `trim` | The parser (§9). Defaults are CSVW's: comma, `"`, CRLF or LF, UTF-8 |
| `tableSchema.columns[].name` | The column id in the query protocol (`sort=`, `f.<name>`), the JSON key, `data-column` |
| `tableSchema.columns[].titles` | The header label; a language map picks the instance locale (09 I18N) |
| `tableSchema.columns[].datatype` | `string`, `anyAtomicType` and unknown bases → `text`; `integer`, `long`, `int`, `short`, `byte`, their unsigned forms, `decimal`, `double`, `float`, `number` → `number`; `date`, `dateTime`, `datetime`, `dateTimeStamp` → `date`. `datatype.format` with `decimalChar` and `groupChar` is honoured for numbers; a date `format` pattern other than ISO is parsed as text in the first version, with a warning |
| `tableSchema.columns[].suppressOutput` | The grid's `hidden` column: parsed, searched and sortable, never drawn |
| *(no CSVW property)* | `data-type="redacted"` cannot come from `datatype`: CSVW types the value, not who may see it. It is Eureka's `redacted` flag on the column (§5.2), which wins over the `datatype` mapping above |
| `tableSchema.columns[].lang` and table `lang` | The grid's column `lang`: `lang` on every cell, collation and facet order in that language; the table's `lang` is the element's `locale`. CSVW has no per-cell language, so a mixed-language column stays one language in a sheet |
| `tableSchema.columns[].null`, `default`, `required` | Blank handling: `null` strings become unknown values; `required` columns refuse an empty edit |
| `tableSchema.primaryKey` | The row's identity for edits and the row header (`<th scope="row">`). One column in the first version; a composite key opens the file in view mode with a notice. Never editable |
| `tableSchema.aboutUrl` | The row's `@id` in JSON. Default when absent: `#row={_sourceRow}`, the RFC 7111 fragment of the physical row |
| `url` | Which file a table in a folder document describes |
| `notes`, `dc:title`, `dc:description` | `dc:title` is the page and dialog title when present, else the file name |

A document with no `tableSchema` is valid: every column is then text named by its header, and the file still opens in
view mode. A CSV with no metadata at all is not a sheet; it keeps today's behaviour (text thumbnail, Expand to the
raw file).

### 5.2 Eureka's common properties

CSVW allows any property whose key is an absolute IRI (its `@context` may only add `@base` and `@language`, so a
short prefix cannot be declared; the key is spelled out). One IRI, `https://eureka.mrktps.dev/ns#grid`, on the table
group, the table and on a column, each with the keys that make sense there. Later values win in the order group,
table, column.

On the table (or group, as defaults for its tables):

| Key | Type | Default | Meaning |
|---|---|---|---|
| `mode` | `"view"` \| `"edit"` | `"view"` | `view` is table mode; `edit` is grid mode with editing on. Subject to §6 |
| `pageSize` | integer ≥ 0 | instance default (50) | `0` means all rows; the server MAY cap it (§7) |
| `frame` | boolean | `false` | The holy-grail layout (sticky header, floating filter and pagination) |
| `facets` | boolean | `false` | Compute and show field filters. Off by default: facets cost ~20 % per query on the vanilla engine at 50k rows and double hydrate on the TanStack one (FINDINGS 8.3) |
| `sort` | `{ column, dir }` | none | Initial sort when the URL has none |
| `groupBy` | string[] (≤ 3) | `[]` | Initial grouping; columns MUST be `groupable` |
| `autosave` | boolean | `false` | Send each change as it happens instead of on Save (§8) |

On a column:

| Key | Type | Default | Meaning (maps to `Column` in `src/types.ts`) |
|---|---|---|---|
| `sortable` | boolean | `true` | Sort control |
| `editable` | boolean | `true` in edit mode, `false` in view mode | May be changed; the primary key never is |
| `groupable` | boolean | `false` | Offered in the Group by selects |
| `aggregate` | `"count"` \| `"sum"` \| `"min"` \| `"max"` \| `"uniqueCount"` | none | Shown on group rows |
| `facet` | `"values"` \| `"range"` | none | A select of values, or a min/max pair, in Filter by field |
| `sortBy` | column `name` | none | Another column whose values order this one (`data-sort-by`, README "Languages and transliteration"): a kana reading for kanji names. CSVW's `lang` on the key column sets the collation |
| `ruby` | column `name` | none | Another column shown as the ruby reading under this one's cells (`data-ruby`). A hidden (`suppressOutput`) reading column is the usual pairing |
| `redacted` | boolean \| `{ "ending": n }` | `false` | Display-only (`data-type="redacted"`, README "Redacted columns"): the server never puts the value in the cells or the rows JSON, renders "Hidden" (or "Ending NNNN" with the last `n` characters when `{ "ending": n }`) as the cell's text and `display` entry, and ignores sort, grouping and field filters on it. The column is never editable, searchable or faceted, whatever the other keys say. Redaction is not a permission: the value is still in the file, so a user who may read the file can fetch it; the flag is for views that must not carry it, and it cannot be the primary key |

Validation is lenient: `sum` on a text column is dropped with a warning; `range` on text becomes `values`.

What is **not** configurable, on purpose: the engine (Eureka ships the vanilla engine; FINDINGS §6, 8.4), where rows
are processed (the server decides by size, §7), the element's internal attributes (`count`, `page-step`), selection
and multiselect (they come with edit mode), and anything that grants permission.

## 6. Permission

- **SHEET-10 An offer, not a grant.** `mode: "edit"` asks for editing. Editing is offered only when all three hold:
  the metadata asks for it; the instance option `allowEditSheets` (default `false`, schema `config.json`, element
  attribute `allow-edit-sheets`) is `true`; and the source capability `write` (new in CON-04 and `source.json`; a
  field left out means allowed) is not `false`. A source constructed `readOnly: true` declares `write: false`. When
  any fails the file opens in view mode and the status region says why, in one sentence, so an author who wrote
  `mode: "edit"` is not left guessing.
- **SHEET-11 The server enforces.** A sheet write is refused with 403 before touching the backend when
  `allowEditSheets` is off or the capability is `false` (mirroring 11 MS-09), and with 403 when the file's metadata
  does not ask for edit mode: the metadata is the permission boundary, so a hand-built request cannot edit a file its
  author did not open for editing.
- **SHEET-12 Which files.** `.csv` and `.tsv` in the first version. `.xlsx`, `.ods` and `.numbers` wait on a parser
  (a new dependency, a decision on its own) and on MS-81/MS-83's `document` kind; CSVW does not describe them.
  Google Sheets (`.gsheet`) MAY be served read-only through the Drive CSV export under the same route, later.

## 7. The sheet route

- **SHEET-20 Route.** `GET {basePath}/media/sources/{source}/__sheet/{path}` serves a described spreadsheet, 404
  when the file has no metadata. The segment follows the `__thumb` and `__preview` conventions (11 MS-04).
- **SHEET-21 Representations by `Accept`.** `text/html` is a complete server-rendered page: the no-JS table,
  filter form and pagination from this package's `renderTable`, `renderFilterForm` and `renderPagination`, in
  Eureka's page shell, wrapped in `<a11y-table>` and enhanced by the bundle. `application/json` is the view the
  element's remote source consumes: `{ rows, total, visible, pageCount, page, start, groupKeys?, facets?, table }`,
  where `rows` are CSVW minimal-mode objects (keys are column `name`s, values typed, `@id` the RFC 7111 fragment)
  and `table` is the resolved CSVW Table with Eureka's properties after §6 removed what permission removed.
  `application/csvm+json` returns the metadata document as found. Both the HTML and the JSON accept the query
  protocol (`sort dir q page size g x f.<col> facets`), so the no-JS links (03 NOJS) and the enhanced element share
  one code path: the server-side mode this package already has.
- **SHEET-22 Link headers.** Every representation carries `Link` headers: `describedby` to the metadata,
  `alternate` (`type="text/csv"`) to the raw file, `up` to the folder's Level 0 URL, and `first`, `prev`, `next`,
  `last` for the current query, the same relations the HTML pagination links already use.
- **SHEET-23 Where rows are processed.** Files up to a threshold (default 2 MB or 20 000 rows; handler options
  `sheetClientMaxBytes`, `sheetClientMaxRows`) are embedded as the element's JSON child, so sorting, filtering and
  grouping happen in the browser; the 50k-row measurements (FINDINGS 4.1, 8.3) are the ceiling. Larger files set
  `src` to the route and page server-side, where the vanilla engine runs over a parsed cache keyed `path:size:editedOn`
  and dropped on any mutation of the path. `pageSize: 0` on a large file is served as the configured maximum, and the
  status text says so.
- **SHEET-24 ETag.** The JSON and HTML representations carry the raw file's strong ETag, so `If-Match` on a patch
  (§8) and `If-None-Match` on a refresh work against one value.

## 8. Writing

- **SHEET-30 One operation.** `PATCH {basePath}/media/sources/{source}/__sheet/{path}` with
  `Content-Type: application/json-patch+json` (RFC 6902) and `If-Match: "{etag}"` (RFC 9110). The route advertises
  `Accept-Patch: application/json-patch+json` (RFC 5789). New operation `patchSheet` in `openapi.yaml`.
- **SHEET-31 The document a patch addresses.** The whole file as CSVW minimal-mode JSON, in source order, ignoring
  any query: an array whose index `i` is data row `i` (0-based). A cell is the JSON Pointer `/{i}/{name}` (`~1`
  escaping for a `/` in a column name). The element's `{ rowId, columnId, value, previous }` becomes
  `[{ "op": "test", "path": "/{i}/{name}", "value": previous }, { "op": "replace", "path": …, "value": value }]`
  with `i` derived from the row's `#row=` fragment. `remove` and `add` on cells are refused (a CSV cell always
  exists; clearing is `replace` with `null`); row-level `add`/`remove`/`move` are out of the first version.
- **SHEET-32 Preconditions.** A missing `If-Match` is 428; a stale one is 412 with the current ETag in the
  response. A failed `test` is 409 and the body names the failing operation's index and the current value, so the
  client can show "Someone else changed this cell" without a merge. Either way nothing is written and the client's
  unsaved changes stay in the grid for the user to reapply after a refresh. There is no merge in the first version.
- **SHEET-33 Whole-file rewrite.** CSV has no row-level write. The server applies the patch to its parsed copy,
  serialises the whole file with the original dialect (delimiter, quote, line terminator, header, BOM) quoting only
  fields that need it, keeps the source text of untouched cells so a save does not reformat the file, and writes
  atomically (temp file and rename on the filesystem; one PUT on S3 and WebDAV; an update on Drive). It answers 204
  with the new `ETag`. A write to a file over `sheetWriteMaxBytes` (default 16 MB) is 413.
- **SHEET-34 Save, not autosave.** The grid collects changes; a Save control in the page header (and the dialog
  footer) sends one patch, with the pending count in the status region. `autosave: true` sends each change as its own
  patch.

## 9. Parsing

- A CSV reader of our own driven by the CSVW `dialect` (RFC 4180 plus CSVW's options: quoted fields, doubled
  quotes, embedded newlines and delimiters, CRLF or LF, `skipRows`, `trim`), streaming over the source's read path.
  About eighty lines; no dependency. The `csv` rule in `thumbs/text.ts` is a highlighter and stays.
- Columns without a `datatype` are sniffed from the first 64 kB, the same read the text thumbnail makes: the
  strictest of `number` (with the dialect's decimal and group characters), ISO `date`, else `text`. The sniffed types
  are reported back in the JSON `table` so a client sees the resolved schema, not the file's.
- Numbers keep their source text alongside the parsed value for round-tripping (SHEET-33).

## 10. HTML: where a semantic element changes something

The grid already renders `<th scope="col">`, `aria-sort`, a `<caption>` with the count, `rel="prev"`/`rel="next"`,
`rel="nofollow"` on state-changing links, native `<input type="number">` and `type="date"` for ranges, and
`data-value` on non-text cells. This proposal changes or adds only where there is a measurable effect:

- **`<data value>` and `<time datetime>` cells** replace the `data-value` attribute for numbers and dates (dates
  as Eureka's HTML-69 already does, with the long form in `title`). The value: the element can hydrate rows from the
  server-rendered table itself when the table is complete (`pageSize: 0` or a file below the page size), instead of
  carrying the same rows twice as a JSON child; and copy, find-in-page and reader modes see the raw value as well as
  the formatted one. Measured on the demo's 1 000-row "all" page (`/table/?n=1000&size=all`), the JSON child is 194 kB
  of a 606 kB page before compression, 32 %, and every byte of it is already in the table above it.
- **`<th scope="row">` on the primary-key cell.** A screen reader then names the row by its key as the user moves
  across cells, which is the single largest reading improvement for a wide table. Follows from `primaryKey` for free.
- **`lang`** on the table from CSVW `lang` and on a cell from the column's `lang`, so a mixed-language file is read
  in the right voice (06 A11Y, 09 I18N).
- **`<link rel="describedby">` and `rel="alternate"`** in the page head (SHEET-05), and `rel="up"` on the
  "Back to folder" link.
- **`<tfoot>` with the aggregates** of the current filter for columns that have one (FINDINGS §7 already wants it
  for the no-JS all-rows page), each cell a `<data>`.
- **`<datalist>`** on a text column's filter input listing that column's facet values when `facets` is on, so the
  no-JS form offers completions without a select. Small; included because it costs one element.

Not adopted: schema.org microdata on the page (§3), `<meter>`/`<progress>` for numbers (decorative without a known
range), and any use of class names as a vocabulary beyond the existing BEM classes.

## 11. Spec changes this would need

| Document | Change |
|---|---|
| `spec/01-concepts.md` | CON-04: capability `write`. §3 options: `allowEditSheets`, `sheetPresentation`, `hideSidecarFiles` (alias `hideCaptionFiles`), `sheets`. New CON-13 "Described spreadsheets" pointing at CSVW |
| `spec/02-html-contract.md` | HTML-66d: the sheet control as a described spreadsheet's Expand (§12). HTML-91: `DialogKind` `'sheet'`. New HTML-67: the sheet page's regions, head links and cell elements (§10) |
| `spec/03-no-js-protocol.md` | The sheet page's form and links are this package's query protocol, cross-referenced |
| `spec/07-state.md` | STATE-10a: `has:sheet`, `is:editable-sheet`. The sheet dialog's open state |
| `spec/11-media-sources.md` | MS-04d metadata sidecars beside MS-04c; MS-06b extended to them; new MS-85 discovery, caching and the `describedby` header; MS-86 the sheet route and parsed cache; MS-87 the patch. MS-09 gains `write` |
| `spec/schema/entry.json` | `metadataFor`, `sheet: { mode }` |
| `spec/schema/source.json` | `capabilities.write` |
| `spec/schema/config.json` | `allowEditSheets`, `sheetPresentation`, `hideSidecarFiles`, `sheets` |
| `spec/schema/sheet-grid.json` | New, normative: the value of `https://eureka.mrktps.dev/ns#grid` at group, table and column level (§5.2). The CSVW document itself is validated against the W3C's vocabulary, not a copy |
| `spec/api/openapi.yaml` | `getSheet` (GET: `text/html`, `application/json`, `application/csvm+json`) and `patchSheet` (PATCH, `application/json-patch+json`, `If-Match`) under `/media/sources/{source}/__sheet/{path}`; `Link` headers on the raw file route |
| `spec/conformance/` | Discovery order (SHEET-01), permission matrix (SHEET-10, 11), 412/409/428 (SHEET-32), byte-identical round-trip of an untouched file (SHEET-33), the `describedby` header (SHEET-05) |

## 12. Client: page first, dialog as enhancement

- **SHEET-40 The row control.** A row whose entry has `sheet` shows "Open sheet" (view) or "Edit sheet" (edit)
  where Expand sits today, as a link to the HTML route with `target` the row's id (02 HTML-68 pattern). This honours
  HTML-66d, which keeps viewers out of rows and sends documents to their own browsing context, and gives Level 0 the
  whole feature.
- **SHEET-41 The dialog.** In Level 2 the instance MAY open the sheet in `<dialog class="eureka__modal
  eureka__modal--sheet">` (new `DialogKind` `'sheet'`) that loads the JSON representation into an `<a11y-table
  frame>`, when `sheetPresentation: "dialog"` (default `"page"`). It isolates with `inert` like every other dialog,
  returns focus to the row's control on close, and unsaved edits block close with the `confirmDelete` pattern. A
  dialog suits a quick look at a small file and not a long edit of a large one, hence the default.
- **SHEET-42 Keyboard and accessibility.** Nothing new: the sheet is this package's element, whose table mode,
  grid mode and treegrid are in MANUAL-TESTING §1–8. Eureka's shortcuts (05 KEY) are suspended while the dialog is
  open, as for other dialogs.

## 13. Example

`reports/country.csv-metadata.json` (a sidecar, so it moves with the file):

```json
{
  "@context": "http://www.w3.org/ns/csvw",
  "url": "country.csv",
  "dc:title": "Countries",
  "dialect": { "header": true, "delimiter": "," },
  "tableSchema": {
    "primaryKey": "iso",
    "columns": [
      { "name": "iso", "titles": "ISO", "datatype": "string" },
      { "name": "name", "titles": { "en": "Country", "fr": "Pays" }, "datatype": "string" },
      { "name": "region", "titles": "Region", "datatype": "string",
        "https://eureka.mrktps.dev/ns#grid": { "groupable": true, "facet": "values", "aggregate": "uniqueCount" } },
      { "name": "population", "titles": "Population", "datatype": "integer",
        "https://eureka.mrktps.dev/ns#grid": { "aggregate": "sum", "facet": "range" } },
      { "name": "joined", "titles": "Joined", "datatype": "date",
        "https://eureka.mrktps.dev/ns#grid": { "facet": "range" } },
      { "name": "internal_id", "datatype": "string", "suppressOutput": true },
      { "name": "notes", "titles": "Notes", "datatype": "string",
        "https://eureka.mrktps.dev/ns#grid": { "sortable": false } },
      { "name": "iban", "titles": "Account", "datatype": "string",
        "https://eureka.mrktps.dev/ns#grid": { "redacted": { "ending": 4 } } }
    ]
  },
  "https://eureka.mrktps.dev/ns#grid": {
    "mode": "edit", "pageSize": 50, "facets": true, "frame": true,
    "sort": { "column": "name", "dir": "ascending" }
  }
}
```

With `allowEditSheets: true` on the instance and a filesystem source that is not read-only, `country.csv` opens in
grid mode: ISO is the row header and locked, `internal_id` is parsed but not shown, Account shows "Ending 1234" and
nothing more, every other column is editable, Region groups and facets, Population sums on group rows, and Save
sends one JSON Patch with `If-Match`. Any CSVW
tool pointed at the raw file finds the same document through the `describedby` header. A `reports/csv-metadata.json`
TableGroup could describe several files at once with group-level defaults, at the cost of not travelling with them.

## 14. Open questions

1. Should the UI write metadata (an "Open as sheet" action on a bare CSV that creates a minimal sidecar), or stay
   hand-authored? Hand-authored first; the action is the same write with a different path once SHEET-30 exists.
2. CSVW date `format` patterns (`dd/MM/yyyy` and friends) are common in the wild. Supporting them is a small
   parser; whether the first version does, or treats such columns as text with a notice, is a scope call.
3. Does a shown `csv-metadata.json` or `*-metadata.json` entry want its own icon or an "Edit metadata" action when
   sidecars are not hidden? Probably an icon only.
4. Whether the parsed-file cache should also feed the CSV text thumbnail (HTML-66c), so a described sheet's
   thumbnail shows typed columns. Cosmetic; later.
