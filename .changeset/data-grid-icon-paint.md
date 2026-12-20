---
"@markuptips/eureka-data-grid": patch
---

The panel toggle's icon keeps its own paint: the stylesheet fills an `<svg>` with the current colour only when it has no `fill` attribute, so a stroked outline icon with `fill="none"` is no longer filled solid (GRID-27). A `newTab: 'blank'` link column's links say "(opens in a new tab)" rather than "(opens in its own tab)", since each activation opens one (GRID-57).
