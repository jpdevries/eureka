---
"@markuptips/eureka-data-grid": patch
---

`@markuptips/eureka-data-grid` joins Eureka 3: `<a11y-table>`, an accessible,
progressively enhanced data grid. It enhances a server-rendered `<table>`
in place with sorting, a text filter, per-column facets, grouping with
aggregates, pagination, a WAI-ARIA grid mode with keyboard editing and
selection, a treegrid for grouped rows, a "frame" layout, and display-only
redacted columns whose values never reach the browser. The server-side
rendering functions and the URL query protocol are the same code the
element runs, so every page works without JavaScript. Two engines sit
behind one seam: the built-in one, and one on `@tanstack/table-core` 9
loaded only when `engine="tanstack"` is asked for.
