---
"@markuptips/eureka-data-grid": patch
---

data-grid: with `windowing="src"` the status region and the page text name the same rows after End, Home, Page Up or Page Down (GRID-69a, GRID-94a). While the rows in view were on their way the page text went blank for a frame, which collapsed the pagination line and let one more row fit in the frame; the draw that followed measured the rows on screen against that taller frame and announced them, then wrote the text, the line came back and the text alone was corrected by a row. The text now keeps its last sentence until the rows in view are drawn, and the announcement is made on the frame after the draw from the same look at the screen as the text.
