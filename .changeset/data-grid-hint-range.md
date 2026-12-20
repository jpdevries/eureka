---
"@markuptips/eureka-data-grid": patch
---

The search hint's number example is a range the grid actually has: the column's range facet when computed, else the
extremes among the rows on the page; without either there is no number example, instead of a stock `100..500` that
may match nothing.
