---
"@markuptips/eureka-data-grid": minor
---

Two methods for a host that changes rows outside the grid, such as in its own edit dialog: `updateRow(id, { cells,
links, actions, display, lang })` replaces those parts of a row, tells the engine and repaints the row's node in place
(a redacted value is never taken), and `refresh()` runs the current query again, re-fetching with `src`. The README
shows the dialog recipe.
