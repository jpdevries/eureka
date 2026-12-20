---
"@markuptips/eureka-data-grid": patch
---

data-grid: with `windowing`, when the current cell's block and the blocks in view were apart (a cell clicked, then the frame scrolled away from it), every gap's spacer was drawn above every row, so the two ranges met with the gap above both: the rows at the top of the frame were the wrong ones, a screen reader read row 81 and then row 482, and with `windowing="src"` the window stuck after Control+End with the status left at the first rows. Each spacer now sits right before the range it leads to (GRID-69). In the frame, Control+Home and a Page Up that lands on the header row now also scroll the frame to its top, so the first rows are under the stuck header instead of the last ones (GRID-94a).
