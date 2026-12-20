---
"@markuptips/eureka-data-grid": patch
---

The search hint's examples come from the grid's own columns (a values facet's first value, a number column's range, a
date column's year) instead of the demo's, so a screen reader never hears columns the grid lacks; `renderFilterForm`
takes `hint` to replace the sentence or leave it out.
