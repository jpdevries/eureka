# @markuptips/eureka-css

The stylesheet (`dist/eureka.css`) and icon sprite (`assets/icons.svg`).
Built by `node build.mjs`, which generates the token defaults block from
`spec/data/theme-tokens.json` and concatenates `src/*.css` in layer order.
The built file carries no comments (10 PERF-26); the commented source ships
in `src/`, which is where to read why a rule is there.

Layers: `eureka.base` (resets, focus, visually-hidden), `eureka.layout`
(frame, row grids, the five modes, masonry tiers), `eureka.components`
(controls, panels, dialogs, notifications), `eureka.theme` (tokens, dark
scheme, accessible themes, forced colors). Host CSS outside any layer wins.

With a layered reset (Tailwind's preflight, for one), order the layers so Eureka's come after the reset, before
either stylesheet loads: `@layer theme, base, eureka, components, utilities;`. Layers are ordered by first
appearance, and a reset in a later layer overrides what Eureka declares (08 THEME-09).

Layout is driven by container queries on `.eureka-root` (`container:
eureka / inline-size`) with one breakpoint at 40em (spec 04). The listing
is one table; modes reflow it through `grid-template-areas` keyed on
`[data-view]`, `[data-choose]` and `[data-level]` on the instance root.
Masonry is CSS only: native masonry where supported, otherwise a dense grid
with spans from `--eureka-aspect`.

Give `.eureka-root` a bounded block size (or add `eureka-root--fill`) to
make the listing body scroll inside the frame; without one the instance
grows with its content and the page scrolls.

A viewport can be wide and still too short for the frame (a laptop window
at 200% zoom). `eureka-root--fill` then scrolls the instance whole. If
you bound the root yourself, bound it only where the frame fits:

```css
@media (min-width: 40em) and (min-height: 45em), (min-width: 50em) and (min-height: 30em) {
  .my-page .eureka-root { block-size: 100dvh; }
}
```
