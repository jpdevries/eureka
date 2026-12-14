# Eureka conformance suite

Playwright plus axe-core tests that drive an implementation through its
accessibility tree and assert the requirements in the numbered spec
documents. Each test title starts with the requirement ids it covers.

```bash
cd spec/conformance
npm install
npm run test:v2        # the Eureka 2.0 build in client/build (the baseline)
npm run report         # open the HTML report
```

`CONFORMANCE_TARGET` selects the implementation (`v2`, default; `v3` once
the element exists). The fixture server (`fixture-server.mjs`) is started
by Playwright and serves the page under test, the REST API over in-memory
fixtures, placeholder media, and `/nojs`, the Level 0 page.

## Projects

| Project | Tests | Browser |
|---|---|---|
| `level0` | `tests/level0/` against `/nojs` | Chromium, JavaScript disabled |
| `enhanced` | `tests/level1/`, `tests/level2/` | Chromium, 1280×720 |
| `enhanced-narrow` | `tests/level1/layout.spec.mjs` | Pixel 7 emulation (narrow layout) |
| `grid-level0` | `tests/grid/level0.spec.mjs` (spec 12) | Chromium, JavaScript disabled, against `GRID_URL` |
| `grid-enhanced` | `tests/grid/enhanced.spec.mjs`, `grid-mode.spec.mjs` | Chromium, against `GRID_URL` and `GRID_INTERACTIVE_URL` |
| `perf` | `tests/perf/` (v3 only) | Chromium, CPU throttled 4×: the spec 10 §4 budgets with the 5,000-item fixture, recorded in `results/perf.json`. Sizes are always asserted, timings only with `PERF_ENFORCE=1`; `npm run perf:v3` runs it alone, enforcing |

## The data grid

`npm run test:grid` (or `npm run conformance:grid` at the root) runs spec
12 against a page: `GRID_URL` names a page holding one grid (the Level 0
markup, with or without `<a11y-table>` around it) and
`GRID_INTERACTIVE_URL`, optionally, a page whose element has
`interactive`. Without them the suite starts the package's demo server
(`packages/data-grid/demo/server.mjs`, port `GRID_PORT`, default 3106; run
`npm run build` first) and uses its pages with every feature on.

```bash
GRID_URL=https://staging.example.com/admin/orders/ npm run test:grid
GRID_URL=https://staging.example.com/admin/orders/ GRID_INTERACTIVE_URL=https://staging.example.com/admin/orders/?grid=1 npm run test:grid
```

The tests read the page's header to learn the columns and assert only what
it declares, so they are data-agnostic: a requirement about a feature the
page lacks (facets, grouping, redaction, a cell type, editing, selection)
is skipped and says so in the report. The page needs at least one
sortable column, and its filter should match nothing for the string
`zz-nothing-matches-this`. Enhanced tests need the element on `GRID_URL`;
without it they are skipped. axe runs over the Level 0 page (with the
page's scripts blocked), the enhanced page, grid mode and the treegrid.

## How the baseline is handled

The suite must run green against the v2 build, so that the first v3
implementation is measured against the same bar. Three helpers keep that
honest without hiding anything:

- `v3only(reason)` skips a test for a requirement introduced in v3 (for
  example arrow-key row navigation). Skipped tests are listed in the
  report.
- `baselineDefect(reason)` marks a test as an **expected failure** on v2.
  The test still runs; if v2 ever passes it, the suite fails, so the list
  of documented defects stays accurate. For v3 these tests must pass.
- `overBudget(id)` in `tests/perf/budgets.spec.mjs` marks a performance
  budget that v3 misses today as an expected failure, with the reason.
  The number is still measured and recorded, and meeting the budget fails
  the suite until the line is removed.
- `axeCheck(page, label)` attaches axe results to every test that calls
  it. Violations fail the test for v3 and are only recorded for v2.

Two v2 naming defects are so pervasive that locating controls by role and
name is impossible on the baseline: every view-mode radio is named "View
Mode" and both choose-mode radios are named "Choose Items:" because
`aria-labelledby` points at the legend. For `v2` the helpers `viewRadio`
and `chooseModeRadio` fall back to value or id selectors; for `v3` they
use the accessible names the spec requires, and dedicated defect tests
assert those names.

## Adding tests

- Locate by role and accessible name (`getByRole`, `getByLabel`). The only
  attribute selectors allowed are form field names, which are part of the
  no-JS protocol, and the stable hooks listed in 02 §9 when a test is
  specifically about CSS layout.
- Use the keymap through `chord(action)` rather than typing key names, so
  v2 and v3 bindings both resolve from `data/keymap.json`.
- Every test gets fresh fixture data (`POST /__reset` runs before each).

## v3 results (2026-11-02)

`npm run conformance:v3` (after `npm run build`): 110 passed, 1 skipped
(LAY-12 in the narrow project, by design), 0 failures, about 1.1 minutes. The
newest tests cover the one-stop row toolbar (KEY-B2), the masonry fallback
(LAY-34), the grid role with its usage description (HTML-60), the
shortcuts reference (KEY-A5) and catalog loading with the fixture's
bracketed pseudo-locale `xx` (I18N-11, I18N-12).
`axeCheck` waits for running CSS animations and transitions to finish
before auditing, since the keyboard hints fade in on focus and axe
measures whatever colour is on screen at that instant. axe-core reports no
violations in any of the eight checked states (Level 0
light and dark, enhanced table light and dark, focused row, grid mode,
multiple choice with the panel open, rename dialog). The `v3` target runs
the fixture server with `--render v3`, which serves the server-rendered
form inside `<eureka-browser>` with the element bundle at `/`; the Level 0
project loads the same pages with JavaScript disabled. Run the v2 and v3
suites one after the other: both write to `results/`, and concurrent runs
delete each other's traces.

## Baseline results (Eureka 2.0, v0.0.129, 2026-11-01)

`npm run test:v2`: 78 passed, 18 expected failures (the documented v2
defects), 7 skipped (v3-only requirements), 0 failures. About 4.5 minutes
on a laptop; most of it is the two 5,000-row loads.

axe-core on the baseline, reported but not failing:

| State | Violations |
|---|---|
| Level 0 form | critical aria-required-children ×1, serious aria-prohibited-attr ×6, serious label-content-name-mismatch ×1, minor aria-allowed-role ×8, minor presentation-role-conflict ×6, moderate region ×4 |
| Enhanced table | critical aria-required-children ×1, serious label-content-name-mismatch ×1, minor aria-allowed-role ×2, moderate region ×23 |
| Focused row | critical aria-required-children ×2, serious label-content-name-mismatch ×1, minor aria-allowed-role ×3, minor presentation-role-conflict ×1, moderate region ×23 |
| Grid mode | critical aria-required-children ×1, serious label-content-name-mismatch ×1, minor aria-allowed-role ×2, moderate region ×17 |
| Multiple choice, panel open | critical aria-required-children ×1, serious color-contrast ×1, serious target-size ×7, serious aria-prohibited-attr ×1, serious label-content-name-mismatch ×1, minor aria-allowed-role ×8, moderate region ×31 |
| Rename dialog | serious aria-dialog-name ×1, minor aria-allowed-role ×1, minor presentation-role-conflict ×1 |

The recurring ones map to spec requirements already written: the
`role="grid"`/`rowgroup` structure (HTML-60), `role` on `<label>`,
`<select>` and `<summary>` (HTML-32, HTML-46), the "Choose … media item"
button whose visible text differs from its name (HTML-90), the unnamed
dialog (HTML-91), and 24px target sizes for the icon radios (KEY-C1).
`region` is axe's landmark rule firing on the demo page shell, not the
component.

Timing: the 5,000-item fixture takes about 8.5 s to render in v2 on this
machine. Long-task counting needs a `PerformanceObserver` registered
before the load, which the v3 harness will add; the baseline number is
wall-clock only.
