---
"@markuptips/eureka-server": minor
"@markuptips/eureka-html": patch
---

Hosting the Level 0 page inside another app's layout. `renderFragment(ctx, options)` renders the Level 0 form alone,
or inside `<eureka-browser>` with `enhance`, for a host's own `renderPage`; `createDefaultRenderer` is now that
fragment inside `renderDocument`, and takes `mainId` (as `renderDocument` does) so a skip link can target `<main>`.
The handler reads a `application/x-www-form-urlencoded` POST on the page route as it reads the multipart form, so a
test client or a host form without files is recognised.
