---
"@markuptips/eureka-data-grid": patch
---

data-grid: with `windowing="src"` the page text ("Rows 9 to 20 of 300,000") follows every scroll (GRID-69a). A scroll that stayed within the drawn blocks, such as a second Page Down in grid mode or a wheel tick, drew nothing and so left the text at the rows of the last draw; the text is now refreshed from the rows on screen whenever the window looks and finds nothing to draw.
