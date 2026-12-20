---
"@markuptips/eureka-core": minor
"@markuptips/eureka-html": minor
"@markuptips/eureka-css": minor
"@markuptips/eureka": minor
"@markuptips/eureka-react": minor
"@markuptips/eureka-server": minor
---

Host-defined cards (01 CON-12b, 02 HTML-66i): draw an entry with an element of your own in place of its picture.

The source says what kind of thing an entry is with a name, `card` (11 MS-04f): data, never markup. The host maps
names to custom elements it defines, `cards: { "exchange.recipe.recipe": "recipe-card" }`, in the configuration (it
is JSON) or as the element's `cards` property (React: the `cards` prop). In thumb, grid and masonry modes, at Level
1+, the tile then holds `<recipe-card class="eureka__card" data-card data-path>` around the picture it would have
shown. The picture is the fallback until the tag is defined; after that the element's children are the host's and a
redraw leaves them alone. The element is handed the entry as its `entry` property once the tag is defined, and again
when a refresh brings a different object (07 STATE-50b). The card has the picture's box (the entry's proportions,
4 / 5 when unknown) and is a size container, so nothing moves when it upgrades.

The row is unchanged: its description, focus, choosing and keys are those of any row, and a card adds no tab stop.
What a card can do is a host action, which reaches it with the new `cardFor(path)` method (07 STATE-52a). Table and
list keep the picture, as does Level 0.

The AT Protocol source sets `card` to the record's collection NSID, so a host draws a lexicon by naming it.
`normalizeCards`, `cardTagFor` and `CARD_MODES` are exported from the core. The demo's client-only page draws Bluesky
posts as cards that turn over.
