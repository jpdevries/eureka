---
"@markuptips/eureka-data-grid": minor
---

Filters in a side panel (spec 12 GRID-27): `renderPanel` wraps the head in a collapsible panel beside the table (`panel`
on the element, `.a11y-table--panel` on a wrapper), with a "Filters" toggle carrying `aria-expanded` and
`aria-controls`. Without script the toggle is a link and the URL carries `panel=0` while collapsed; enhanced it hides
the head in place, announces, and remembers the state for the session. The live region then sits before the table's
scroller, outside the head.
