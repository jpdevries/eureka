# Manual screen reader checklist

What to press and what should be announced, for VoiceOver (macOS, Safari) and NVDA (Windows, Firefox and Chrome).
Nothing below has been verified with a screen reader yet: the automated suite checks the DOM and the accessibility
tree in Chromium, and axe finds no violations, but announcements are the screen reader's own behaviour. Record what
you actually hear in the last column and file anything that differs.

Start the demo server (`npm run build && npm start` in `packages/data-grid`) and open the pages below. Each page has
the same table of 1,000 generated customers (name, email, city, country, amount, orders, joined, status), 50 per page.

Conventions: **VO** is the VoiceOver modifier (Control+Option, or Caps Lock). NVDA's browse mode is the default;
press NVDA+Space to toggle focus mode when noted.

## 1. Baseline, JavaScript off: `/baseline/`

Turn JavaScript off first (Safari: Develop menu; Firefox: `about:config`, `javascript.enabled`; Chrome: site
settings), or test the same page at `/table/` with the bundle blocked.

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 1.1 | Navigate to the table (VO+Command+T, or NVDA `T`) | "Customers (1,000 rows), table, 9 rows, 8 columns" or similar: the caption is the table's name | | |
| 1.2 | Move into the header row and across (VO+Right, or NVDA Control+Alt+Right) | Each header: its name and "column header", "link" for the sortable ones (Name, Email, City, Country, Amount, Orders, Joined, Status) | | |
| 1.3 | Activate the "Amount" link | A page load; the table's Amount header now reports "sorted ascending" when read (`aria-sort`) | | |
| 1.4 | Activate "Amount" again | "sorted descending" | | |
| 1.5 | Move down a column (VO+Down, or NVDA Control+Alt+Down) | Each cell with its column header read first ("Amount, 999.6"), because the headers are `<th scope="col">` | | |
| 1.6 | Find the "Filter rows" field, type `london`, activate "Filter" | A page load; the caption now reads "Customers (68 of 1,000 rows match “london”)" | | |
| 1.7 | Find the "Pagination" navigation, activate "Next page" | A page load; "Page 2 of 2"; the table reports rows numbered from 52 when reading row position (`aria-rowindex`), and "121 rows" total (`aria-rowcount`) rather than the 25 on the page | | |
| 1.8 | On the last page, read the inert "Next page" text | Not a link; reported as unavailable or dimmed (`aria-disabled`) | | |
| 1.9 | "Rows per page" combo box: choose "All", activate "Show" | A page load with every matching row; no row count attributes, since every row is present | | |

## 2. Table mode: `/table/`

JavaScript on. Everything happens in place and is announced through a polite live region.

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 2.1 | Tab from the top of the page | The demo links, then "Filter rows, search text field", then the eight sort buttons by name ("Name, button"), then "Previous page, dimmed button", "Next page, button", "Rows per page, pop-up button". No table cell is ever a tab stop. | | |
| 2.2 | Press the "Amount" button | After a moment: "Sorted by Amount, ascending. 1,000 rows. Page 1 of 20." Focus stays on the button; reading the header reports "sorted ascending". | | |
| 2.3 | Press "Amount" again | "Sorted by Amount, descending. 1,000 rows. Page 1 of 20." | | |
| 2.4 | Press "Name" | "Sorted by Name, ascending. …"; the Amount header no longer reports a sort | | |
| 2.5 | In "Filter rows", type `lon` | After each keystroke, the count: "Sorted by Name, ascending. 68 of 1,000 rows match “lon”. Page 1 of 2." (The announcement may lag a keystroke; it should not read every row.) | | |
| 2.6 | Add `xyz` | "0 of 1,000 rows match “lonxyz”." and the table has no body rows | | |
| 2.7 | Clear the field, press "Next page" | "1,000 rows. Page 2 of 20." Reading a cell's row position gives 52 onwards. | | |
| 2.8 | Read the table from the top (VO+Command+T or NVDA `T`) | Same as 1.1 with the current count; the table is still a plain table, not a grid, so the screen reader's own table commands work | | |
| 2.9 | Reload the page | The same sort, filter and page as before (they are in the URL) | | |

## 3. Grid mode: `/grid/`

JavaScript on. The table carries `role="grid"`: a screen reader hands the arrow keys to the page here (VoiceOver may
need VO+Shift+Down to interact with the grid; NVDA switches to focus mode on its own when a cell is focused).

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 3.1 | Tab from "Filter rows" | One stop: the grid, with the current cell (the "Name" column header at first) and the description "Use the arrow keys to move between cells, Home and End within a row, Control Home and Control End across the grid, Page Up and Page Down by rows. Press Enter or F2 to edit a cell and Escape to stop editing. Press Space to select a row." (`aria-describedby`) | | |
| 3.2 | Tab again | "Previous page, dimmed button": the grid was one stop | | |
| 3.3 | Shift+Tab back into the grid | The cell you left, not the first cell | | |
| 3.4 | Right arrow | The next column header ("Email, column header, sort button" or similar); each move announces the new cell with its column and row position | | |
| 3.5 | Down arrow | The first body row's cell in that column, e.g. "Email, ada.lovelace1@example.com, row 2" | | |
| 3.6 | Home, End | First and last cell of the row | | |
| 3.7 | Page Down, Page Up | Ten rows down, ten rows up, same column | | |
| 3.8 | Control+End, Control+Home | The last cell of the last row on the page; the first header cell | | |
| 3.9 | On a header cell, press Enter | "Sorted by Name, ascending. 1,000 rows. Page 1 of 20." from the live region; focus stays on the header, which now reports "sorted ascending" | | |
| 3.10 | On a body cell, press Space | "selected" (the row's `aria-selected`), and the row's background changes | | |
| 3.11 | Space again | "not selected" | | |
| 3.12 | Select two rows with Space on each | Both report selected: the grid is `aria-multiselectable` | | |
| 3.13 | On a body cell, press F2 | An edit field: "City, editing, edit text, São Paulo" with the text selected | | |
| 3.14 | Type a new value, press Enter | Back on the cell, which reads the new value | | |
| 3.15 | Press Enter on another cell, type, press Escape | Back on the cell with the old value | | |
| 3.16 | On a body cell, type a letter | Edit mode opens with just that letter in the field | | |
| 3.17 | While editing, press Tab | The edit is kept and focus leaves the grid to "Previous page" | | |
| 3.18 | Sort by Amount with an edited row visible, then sort by Name | The edited value is where the new order puts it: the edit reached the data, not only the cell | | |
| 3.19 | Filter so the current row disappears, then Tab out and back | Focus lands on a cell that exists; never on nothing | | |

## 4. Both engines

Repeat 2.2 to 2.7, 3.4 to 3.9 and 7.1 to 8.8 on `/table/?engine=tanstack` and `/grid/?engine=tanstack`. Nothing
should differ: the engine is behind the DOM.

## 5. Server-side pages

`/table/?source=server&n=2000`: the browser holds one page and asks the server for each sort, filter and page.
Repeat 2.2, 2.5 and 2.7. The announcements are the same; the row count attributes still describe the whole 2,000.

## 6. Content visibility

`/table/?n=10000&size=all&cv=1` puts 10,000 rows on one page with `content-visibility: auto` on the rows. Read down
the table and jump to the end (VO+End, NVDA Control+End). Every row should still be reachable and counted; if the
screen reader reports fewer rows than 10,000 or skips, note it: that would contradict what Chromium's accessibility
tree reports in the benchmark.

## 7. Grouping and facets without and with script: `/baseline/?g=country` and `/table/`

Group rows are rows of the same table: the first cell is a row header holding the toggle and the count, the grouped
column shows its value, the other columns show totals ("1 unique", "70,129.83"). Outside grid mode the table stays a
plain table, so the hierarchy is carried by the toggle's expanded state, the indentation and the count, not by row
levels (ARIA allows `aria-level` on rows only in a treegrid).

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 7.1 | `/baseline/?g=country`: read the first body row | "United States, collapsed, link, 139 rows", then the column totals: "2 unique", "United States", "70,129.83" … | | |
| 7.2 | Activate that link (JavaScript off) | The page reloads; the same row reads "expanded"; the next rows are the 139 customers, indented, with "United States" in the Country column | | |
| 7.3 | Activate "Collapse all" / "Expand all" | Every group closes / opens; the URL carries `x` | | |
| 7.4 | In the form, set "Group by" to Country and "then by" to Status, press Filter | Country rows, each opening onto Active / Paused / Closed rows, which open onto customers | | |
| 7.5 | Set "Status" to "closed (…)", press Filter | The caption says "N of 1,000 rows match the field filters"; the Status select still offers active and paused, with counts; the Country select's counts shrank | | |
| 7.6 | `/table/`: Tab to "Group by", choose Country | "Grouped by Country: 13 groups. 1,000 rows." from the live region; focus stays on the select; a "then by" select appears after it | | |
| 7.7 | Tab into the table to a group's button, press it | "United States expanded, 139 rows." then the button reads "expanded"; focus stays on the button | | |
| 7.8 | Press it again | "United States collapsed, 139 rows." | | |
| 7.9 | Choose "closed" in the Status select | The count announcement; the Status select keeps all its options; focus stays on the select | | |
| 7.10 | In "Amount from", type 40000 and press Enter | The count announcement; rows under open groups all have amounts of 40,000 or more; focus stays in the field | | |
| 7.11 | Press "Expand all", then read the table | Group rows and their customers in order; the Status column on a country row reads the number of distinct statuses ("3 unique"), on a status row the status itself | | |

## 8. The treegrid: `/grid/?g=country&g=status`

Grouped, grid mode is a `treegrid`: rows carry level, position in set and expanded state, and the arrow keys open and
close groups as in the APG treegrid pattern.

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 8.1 | Tab into the table | "Customers, tree grid" (VoiceOver: "table"), the key description now ending "…Left Arrow on a row inside a group moves to its group", focus on the Name header | | |
| 8.2 | Down Arrow to the first body row | "United States, collapsed, button, 139 rows, level 1, 1 of 13" (wording varies; the level and position should be there) | | |
| 8.3 | Right Arrow | The row reads "expanded"; focus stays on the same cell | | |
| 8.4 | Down Arrow | "active, collapsed, 44 rows, level 2, 1 of 3" | | |
| 8.5 | Left Arrow | Focus climbs to "United States", level 1 | | |
| 8.6 | Left Arrow again | "United States collapsed"; the status rows are gone | | |
| 8.7 | Space, then Down, then Enter | Space opens United States; Enter on "active" opens it; the next row is a customer at level 3, "1 of 44" | | |
| 8.8 | Down Arrow onto a customer, then Space | "selected"; group rows never report a selection state | | |
| 8.9 | Right Arrow along a group row, press F2 or type a letter | Nothing: aggregate cells do not edit | | |
| 8.10 | Change "Group by" to None | "grid" again, no levels, the key description without the group sentence | | |

## 9. A redacted column: `/baseline/?redacted=1`, `/table/?redacted=1`, `/grid/?redacted=1`

The Account column is display-only: the server shows "Ending 1234" and keeps the number. Words, not bullets, so the
cell reads as text.

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 9.1 | Read across the header row, then down the Account column, on each page | "Account, column header" with no link or button; each cell "Account, Ending 1234": the words, never a number longer than four digits and never "bullet" | | |
| 9.2 | `/grid/`: arrow onto an Account cell, press Enter, then F2, then type a letter | The cell is announced like any other; nothing opens and nothing changes, as on any cell that cannot be edited (8.9) | | |
| 9.3 | Type `SENTINEL` into "Filter rows" | "0 of 1,000 rows match “SENTINEL”": the column is not searched | | |

## 10. Languages and readings: `/baseline/?ja=1`, `/table/?ja=1`, `/grid/?ja=1`

Three Japanese name columns: the kanji (`lang="ja"`, its kana reading as ruby), the reading itself (hidden, searched,
the sort key), and the romanised form (`lang="ja-Latn"`). Each cell carries its language, so a screen reader with a
Japanese voice installed should switch to it.

| # | Do | Expect to hear | VoiceOver | NVDA |
|---|---|---|---|---|
| 10.1 | Read across the header row | Name, Name (Japanese), Romanised, Email… and no "Reading": the hidden column is not announced | | |
| 10.2 | Read down the Name (Japanese) column | Each name in a Japanese voice (VoiceOver: with a Japanese voice added in Settings; NVDA: "automatic language switching" on). The ruby reading is read as part of the cell, not spelled | | |
| 10.3 | Read a Romanised cell | The romanised name, in the voice for `ja-Latn` where one exists, else the page voice; no spelling out | | |
| 10.4 | Sort by Name (Japanese) and read the first five | Names in kana order (伊藤 before 井上, 佐々木 before 佐藤), not code-point order | | |
| 10.5 | Type やまだ or yamada into "Filter rows" | "N of 1,000 rows match": the hidden reading and the romanised form are both searched | | |
| 10.6 | `/grid/`: arrow onto a Name (Japanese) cell, press Enter | "Name (Japanese), editing, edit text" with the kanji only in the field, not the reading; Escape gives the cell back with its reading | | |
| 10.7 | Group by Name (Japanese) | Group rows named in Japanese, in kana order, each "N rows" | | |
