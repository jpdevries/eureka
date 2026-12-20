---
"@markuptips/eureka-data-grid": minor
---

Links in their own tab. A `link` column's links can open in a tab of their own (`target="_/orders/exc-0012/"`: the href
itself, so a second click on the same document returns to its tab whatever the server has renumbered since; or
`_blank` for a column that wants a fresh tab every time), with "(opens in its own tab)" visually hidden in the link.
A column's `newTab` (`true | 'blank' | false`) fixes it either way; a column without it follows the grid's own-tab setting, an "Open links in
their own tab" checkbox in the filter form carried through the URL as `tabs=1|0`, whose default the host sets
(`new-tabs` on the element, `defaults` on the render functions and `parseQuery`). Enhanced, toggling it repaints the
link cells in place.
