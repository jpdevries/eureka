---
"@markuptips/eureka-data-grid": minor
---

data-grid: a failed `src` view is no longer silent (GRID-96). When the source answers an error, the table keeps the view it shows (`aria-sort`, the URL and the controls go back to it), the status region announces "Couldn't load the sorted view. Try again." and a visible message with a Try again button is drawn after it; a failed first fetch says "Couldn't load the table." and leaves the server's rows in place. In the frame, a change of sort, filter, grouping, page or page size scrolls the table back to the top, keeping focus where the change was made (GRID-94). The vanilla engine sorts a `date` or `datetime` column on epochs computed once per row and memoised, not a `Date` parsed per comparison, so a datetime sort at 300k rows costs about what a text sort does; `sortRows` and `temporalEpoch` are exported from the engine module. The demo's `fail` knob (`?source=server&fail=sort`, `fail=1`) makes `/rows.json` answer 500.
