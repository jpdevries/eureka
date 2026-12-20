---
"@markuptips/eureka-data-grid": minor
---

`windowing="src"`: one continuous scroll over a `src` dataset (GRID-69a). The view the element draws stands for every
row of the query's result, the window plans its spacers over all of them (`aria-rowcount` and the caption count them
all), and the rows arrive in blocks of 200 through the same `page` and `size` parameters as the window plans them,
far blocks dropped again; a block that has not arrived keeps its spacer. The pagination buttons and the size select
go, and the status region and the page text say the rows on screen ("Rows 4,001 to 4,040 of 300,000") in place of
the page, the status again after a Page key, Home or End in the frame. A sort, filter, facet or grouping drops the
cache and starts at the top; `refresh()` refetches the block in view first. Grid mode moves to rows whose block is
not here yet (Control+End, Page Down, an Arrow) by fetching it first. A block the server fails shows the same
visible Try again as a failed view, naming the rows ("Couldn't load rows 401 to 600."). The no-JS page still pages,
and the scroll starts at the page in the URL. `statusText` takes the rows on screen; the demo serves up to 300,000
rows and gains `windowing=src` and `fail=p3`.
