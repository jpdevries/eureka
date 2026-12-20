---
"@markuptips/eureka-data-grid": minor
---

Row windowing. With the `windowing` attribute (a threshold, default 300), a view with more rows than that keeps only
blocks of rows near the viewport in the DOM, with an `aria-hidden` spacer row at the measured height of each gap, the
way the media browser windows its listing. `aria-rowcount`, `aria-rowindex` and the caption still count every row,
the window follows the frame's scroller or the page without moving what is on screen, and grid mode moves over rows
that are not drawn: Control+End, Page Down or an Arrow past the window draw the block first and then focus the cell.
The `a11y-table-view` event gains `drawn`.
