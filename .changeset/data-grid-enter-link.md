---
"@markuptips/eureka-data-grid": minor
---

Enter follows a lone link. In rows mode (`rows`), Enter on a data row without a primary action follows the row's link (its context column's, else the only link among its cells), with the link's `target`; a modified Enter is left to the browser, and the usage note says so (GRID-56d). In grid mode (`interactive`), Enter on a cell with one link follows it in one press instead of focusing it; Shift+Enter focuses it (GRID-72). The demo's `cells=links` pages show a link-only listing.
