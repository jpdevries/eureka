---
"@mrktps/eureka-data-grid": minor
---

Links in their own tab. A `link` column's links can open in a tab of their own (`target="_orders-order-r12"`, unique to
the row and the column, so a second click reuses the tab), with "(opens in its own tab)" visually hidden in the link.
A column's `newTab` fixes it either way; a column without it follows the grid's own-tab setting, an "Open links in
their own tab" checkbox in the filter form carried through the URL as `tabs=1|0`, whose default the host sets
(`new-tabs` on the element, `defaults` on the render functions and `parseQuery`). Enhanced, toggling it repaints the
link cells in place.
