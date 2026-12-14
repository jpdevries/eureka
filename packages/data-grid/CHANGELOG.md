# @mrktps/eureka-data-grid

## 3.0.0-alpha.2

### Patch Changes

- [#163](https://github.com/jpdevries/eureka/pull/163) [`d54d69d`](https://github.com/jpdevries/eureka/commit/d54d69dedcce4c93176aa501ccd05af4d5f51157) Thanks [@jpdevries](https://github.com/jpdevries)! - `@mrktps/eureka-data-grid` joins Eureka 3: `<a11y-table>`, an accessible,
  progressively enhanced data grid. It enhances a server-rendered `<table>`
  in place with sorting, a text filter, per-column facets, grouping with
  aggregates, pagination, a WAI-ARIA grid mode with keyboard editing and
  selection, a treegrid for grouped rows, a "frame" layout, and display-only
  redacted columns whose values never reach the browser. The server-side
  rendering functions and the URL query protocol are the same code the
  element runs, so every page works without JavaScript. Two engines sit
  behind one seam: the built-in one, and one on `@tanstack/table-core` 9
  loaded only when `engine="tanstack"` is asked for.

- [#165](https://github.com/jpdevries/eureka/pull/165) [`5f2860e`](https://github.com/jpdevries/eureka/commit/5f2860e4fa450bece0eb8a87e7b55dda17551ae7) Thanks [@jpdevries](https://github.com/jpdevries)! - Language-aware columns in `<a11y-table>`: a column's `data-lang` is written as `lang` on its cells (and a row may
  override it per cell), `data-sort-by` names another column whose values order this one (a kana reading for kanji
  names, in that column's own collation), `data-hidden` keeps a column parsed, searchable and sortable but never drawn,
  and `data-ruby` shows another column's text as a `<ruby>` reading under the cell. Group rows order and label by the
  reading too, and editing a ruby cell edits the base text alone. The demo's `?ja=1` adds Japanese names.
