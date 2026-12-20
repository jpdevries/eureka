---
"@markuptips/eureka-data-grid": minor
---

Search syntax in the filter box, GitHub-issues style and shared by both engines, the URL's `q` and the no-JS page:
words must all occur somewhere in the row, quotes group a phrase, `column:value` narrows one column by id or label
(exact for a column with a values facet, substring for text, equal or `min..max` for numbers, a prefix or range for
dates and datetimes in the column's zone), and `-column:value` excludes. A key naming no searchable column stays
plain text; redacted and actions columns are never keys. A hint under the box describes the syntax to everyone.
