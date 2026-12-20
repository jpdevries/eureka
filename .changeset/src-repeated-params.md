---
"@markuptips/eureka-data-grid": patch
---

data-grid: a `src` request carries every value of a repeated parameter. The request was built with `searchParams.set`, which keeps one value, so a second group level (`g=country&g=city`), a second expanded group or a second open detail row never reached the server: the rows came back grouped by the last level alone while the controls still said both, with "NaN unique" in the group rows, and all but the last expanded group collapsed on load. The request now replaces the parameters the query names, with every value, and leaves the endpoint's own alone.
