---
"@markuptips/eureka-data-grid": patch
---

The grid has a specification: `spec/12-data-grid.md` states the HTML contract, the URL protocol, the JSON shapes
(`spec/schema/grid.json`), redaction, the cell types, the enhanced and grid-mode behaviour, languages and the theming
registry as requirements with ids, and `spec/conformance` gains a suite that runs against any URL (`GRID_URL`), so a
host that renders the grid from another back end can show it conforms. The README links both.
