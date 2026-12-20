---
"@markuptips/eureka-data-grid": patch
---

Stylesheet fixes (spec 12 GRID-94, GRID-95): a selection cell's label is at least 24px square, so the target is the
label and not the bare checkbox; the frame's scroller is positioned, so the visually hidden text in the rows (action
context, "Select {row}") no longer makes the page grow a scrollbar behind the frame; and the frame releases below 48em
wide or 34em tall (reflow, 1.4.10) unless it says `frame="always"`.
