---
"@markuptips/eureka-data-grid": patch
---

data-grid: the windowed scroll stays within what a browser lays out (GRID-69, GRID-69a). Past 4 million CSS pixels of rows the window scales every spacer down by the same factor, places the scroll among the rows through the drawn rows and the spacers between them, and keeps the scroll at the row it named across a draw while a spacer fills the view, so a result taller than the browser's limit (300,000 rows that wrap beside an open filter panel, or on a 2× display) no longer has its scroll cut short with Control+End drawing a stray block at the cut and the status naming it. A move of the current cell now tells the window at once that its pinned block moved, so the blocks kept for the old place are let go and the status says the rows on screen after Control+End, instead of staying at the first rows until a later scroll.
