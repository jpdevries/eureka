---
"@markuptips/eureka-data-grid": minor
---

data-grid: `panel="drawer"` makes the filter panel a modal drawer below the frame's release point (a dialog named Filters with a Close button, the rest of the page inert but for the status region, closed by Escape, Close or the scrim with focus back on the toggle, starting closed on a narrow load; GRID-27a), and `src` pages hydrate from the server's markup with no request until the first change (the counts from `aria-rowcount`, the facet counts the server drew kept; `renderViewBlock` for a `data-view` block where the table cannot carry the view, `src-hydrate="fetch"` for the fetch as before; GRID-26a, GRID-62a). New theme token `--a11y-table-bg`.
