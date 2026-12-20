---
"@markuptips/eureka-data-grid": minor
---

Detail rows (spec 12 GRID-59): a row with a `detail` (markup your server rendered) gets a toggle in its first data
cell that shows the detail in a row under it, spanning the table. Without script the toggle is a link and the URL
carries `d={row id}` per shown row; enhanced it is a button that redraws in place, announces, and dispatches
`a11y-table-detail`. In grid mode Down Arrow moves from a row into its shown details and on, Up comes back, Enter
reaches what is inside. `updateRow` takes `detail` too, so details can be fetched when opened.
