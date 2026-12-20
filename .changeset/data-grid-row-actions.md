---
"@markuptips/eureka-data-grid": minor
---

Row actions as the media browser does them (spec 12 GRID-56a..c). Enhanced, an actions cell's forms sit in a
`role="toolbar"` named "Actions for {row}" with one tab stop per row (Left and Right move it) that is shown on the
row the pointer or focus is on; a menu button after them, a right click, Shift+F10 or the Menu key open one
`popover="manual" role="menu"` for the row, which closes on Escape or Tab with focus back on the row and after an
item acts. `Action` gains `keys` (chords such as `Alt+Shift+P`, run while focus is in the row, shown as a hint and
declared with `aria-keyshortcuts`), `primary` (Enter on the row in grid mode and a double click run it) and
`dangerous` (the class `dangerous`, the `--a11y-table-danger` colour). Level 0 is unchanged: the forms are visible and
post. In grid mode Enter on an actions cell with one action still presses it; the menu button is reached with the
arrows.
