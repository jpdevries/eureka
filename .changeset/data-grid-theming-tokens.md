---
"@markuptips/eureka-data-grid": patch
---

More theming tokens, so matching a design system's table needs no selector overrides: `--a11y-table-cell-padding-block`
and `-inline` (the group indentation and the edit field follow), `--a11y-table-line-height`, `--a11y-table-radius` for
the grouping and facet boxes and the edit field, and `--a11y-table-focus-width` and `-offset` for the focus ring. The
stylesheet draws no padding or focus value outside the registry, which the README now lists with defaults.
