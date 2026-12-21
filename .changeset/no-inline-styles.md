---
"@markuptips/eureka-html": minor
"@markuptips/eureka": minor
---

Markup carries no `style` attribute, so a strict Content Security Policy has nothing to refuse (02 HTML-06).

A policy whose `style-src` has no `'unsafe-inline'` refuses inline `style` attributes. Eureka wrote six kinds, and
under such a policy all were lost: a windowed listing's spacers had no height, so its scrollbar showed a fraction of
the true length. The values now travel as data attributes (`data-ratio`, `data-depth`, `data-block-size`) and the
element sets them through the CSSOM after each draw, which the policy allows.

**Markup change.** A host that read `style="--eureka-media-ratio: …"` from the markup reads `data-ratio="W / H"`
instead; the custom property itself is still set on skeleton tiles and cards. `applyDataStyles(root)` is exported for
a host that draws Eureka's markup itself. Without script a skeleton tile has the default proportions.
