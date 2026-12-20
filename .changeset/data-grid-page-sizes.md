---
"@markuptips/eureka-data-grid": minor
---

data-grid: a `pageSizes` option on `renderPagination` (`{ pageSizes: [10, 20, 50, 0] }`, 0 for All) and a `page-sizes` attribute on the element (`10,20,50,all`) set the "Rows per page" options; the current size is always among them, so a URL size outside the list is still what the select says (GRID-23, GRID-67). A `placeholder` option on `renderFilterForm` sets the filter box's placeholder: by default the hint's first example from the grid's own columns, a literal query that works as typed; `false` leaves it out (GRID-36). `pageSizeOptions` and `parsePageSizes` are exported from the data module.
