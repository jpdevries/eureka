---
"@markuptips/eureka-data-grid": minor
---

Three cell types. `datetime` is an instant shown in the column's IANA `timeZone` with the zone's short name, as
`<time datetime>`, sorted by the instant, with a `datetime-local` range facet and edits read as wall-clock time in
the zone (through `Intl` alone, across daylight-saving changes). `link` draws the cell's text as a link to
`row.links[column]` and sorts and searches by the text. `actions` draws `row.actions[column]` as small forms that
POST without script, named for the row ("Resolve EXC-0004"); in grid mode Enter reaches the buttons, the arrow keys
move between them, and submitting dispatches a cancelable `a11y-table-action` event. `date` cells are now `<time>`
elements too. The element reads all three back from a hand-rendered table, and the demo gains `?cells=1` pages and a
`source=dom` knob.
