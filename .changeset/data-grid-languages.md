---
"@markuptips/eureka-data-grid": patch
---

Language-aware columns in `<a11y-table>`: a column's `data-lang` is written as `lang` on its cells (and a row may
override it per cell), `data-sort-by` names another column whose values order this one (a kana reading for kanji
names, in that column's own collation), `data-hidden` keeps a column parsed, searchable and sortable but never drawn,
and `data-ruby` shows another column's text as a `<ruby>` reading under the cell. Group rows order and label by the
reading too, and editing a ruby cell edits the base text alone. The demo's `?ja=1` adds Japanese names.
