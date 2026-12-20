---
"@markuptips/eureka-data-grid": patch
---

Three fixes for hosts embedding `<a11y-table>` in their own pages. The stylesheet now styles the grid only: no
`body`, `:root` or demo rules, no `color-scheme` opt-in; its tokens live on the grid's root, follow the host's
colour scheme through `light-dark()`, and a host's own `--a11y-table-*` values win. A `name` attribute prefixes the
grid's query parameters and control ids, so two grids share one page and one URL with their own labels and state,
and each keeps the other's latest parameters when it writes the URL. The README says to await
`customElements.whenDefined('a11y-table')` before `el.ready` when the bundle loads late.
