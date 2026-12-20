---
"@markuptips/eureka-data-grid": minor
---

The filter panel's toggle and layout (spec 12 GRID-27): `renderPanel` and `renderPanelToggle` take a `label` and an `icon` (SVG markup or a sprite symbol id), drawn as an icon button with the label as its visually hidden name, a 24px target and no marker; the element keeps the same content and classes when it turns the link into a button. In the panel layout the table now starts level with the toggle (the status region is drawn under the table, so no empty strip sits above it while nothing is announced), and the panel bar sits at the start of its area, so a toggle whose cell spans the column's height keeps its place when the panel collapses.
