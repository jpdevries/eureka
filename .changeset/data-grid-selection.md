---
"@markuptips/eureka-data-grid": minor
---

A selection column (spec 12 GRID-58): `renderTable({ select: { name, form?, context?, selected? } })` puts a
checkbox first in every data row, named for your form and valued with the row's id, so a bulk action submits the
chosen rows at Level 0. Enhanced, the element reads the checked boxes as its selection, keeps the selection and the
boxes one thing (Space in grid mode checks the box, a box changed by hand selects the row), implies `selectable` and
`multiselect`, and adds a selected row that was filtered or paged out to your form's data on submission.
