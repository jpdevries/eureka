---
"@markuptips/eureka-css": patch
---

Three layout fixes reported from a host that embeds the browser in a dialog (04 LAY-34a, 08 THEME-09).

- **Masonry in the wide frame no longer runs off sideways.** The listing body was a scroll container with a fixed
  height, and a multi-column box with a fixed height adds columns in the inline direction: 200 items ran ten frames
  wide. In masonry the table now scrolls and the body takes the height of its content.
- **Masonry below 40em keeps to the width of its frame.** The table sized itself to its content, so one tile with a
  wide minimum (a host card) doubled across two columns pushed the listing off the screen. The table is now
  `inline-size: 100%` with `table-layout: fixed`.
- **Icons declare `display: inline-block`.** A host reset that makes every `svg` a block (Tailwind's preflight) put
  a sort arrow on its own line under its label. A reset in a layer that comes after Eureka's still wins: order the
  layers so `eureka` follows the reset, for example `@layer theme, base, eureka, components, utilities;`.

Hosts that carried workarounds for these can remove them. Nothing else changes: the masonry rules lost a few
declarations that only repeated the shared tile rule.
