---
"@markuptips/eureka-data-grid": minor
---

A column `format` for `date` and `datetime` columns (spec 12 GRID-51a): `Intl.DateTimeFormat` options for the visible text (`{ dateStyle: 'medium' }` shows "Dec 12, 2026" where a dense queue has no room for the time), written to the header as `data-format` so the element formats new rows the same way and in the column's zone. The full form stays with the cell: visually hidden after the short text, as the `<time>`'s `title`, and shown in place on the focused cell in grid mode. Sorting, search, facets and edits keep working on the instant; an edit opens with the full form. Formatters are cached per locale, zone and format.
