---
"@markuptips/eureka-core": minor
"@markuptips/eureka-html": minor
"@markuptips/eureka": minor
"@markuptips/eureka-react": minor
"@markuptips/eureka-server": minor
---

Three things a host with a source of its own asked for.

**A display name and a spoken text alternative.** An entry may carry `title` (02 HTML-67a): the name cell, the row's
description and every label that names the item ("Choose …", "Actions for …") say it in place of the filename, the
filter matches it and sorting by name orders by it, while the filename stays the identifier (ids, `data-path`, the
Level 0 form, the download name, Rename). The YouTube and AT Protocol sources already sent `title`, so their rows now
read as video titles and record text, not `Pancakes.youtube` and `3kabc.json`. An entry's `alt` is now carried by the
preview image of a text file, a PDF or any other pictured file (it was always empty), and a non-blank `alt` ends the
row's description (`item.descriptionAlt`, "{description}. {alt}"), so it is heard when moving row by row (02 HTML-64,
06 A11Y-03). `displayName(entry)` is exported from the core.

**Always open on a given folder.** `rememberLocation: false` (attribute `no-remember-location`, React
`noRememberLocation`) takes the location out of persistence: it is neither read nor written, so the instance opens at
`source`/`path` every time while the view mode, sort and open tree folders are still remembered (01 CON-11a).

**Thumbnails that do not go stale.** The handler adds a version to every listed `__thumb` URL
(`?v={size}-{time}`; the AT Protocol source uses the record's content id) and answers a versioned request with
`cache-control: private, max-age=31536000, immutable`; an unversioned one keeps `max-age=3600`. A redrawn thumbnail has
a new URL, and a custom source can version its own with any query (11 MS-04d). A source whose rendering is not final
for its URL returns `maxAge` (seconds) from `thumbnail()`, which the route uses in place of either default.
`versionThumbnails` is exported.
