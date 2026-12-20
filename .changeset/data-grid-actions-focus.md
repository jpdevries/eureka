---
"@markuptips/eureka-data-grid": minor
---

data-grid: `actions="focus"` turns the hover trigger for row actions off on a device with a fine pointer that hovers (the keyboard and a right click still reach them; a touch screen keeps the tap), the row carries `data-focus="keyboard"` in rows mode and `data-menu-from` while its menu is open, and a focus move that cannot land falls back to the row, cell or toolbar instead of the body (GRID-56e)
