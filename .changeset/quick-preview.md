---
"@markuptips/eureka-core": minor
"@markuptips/eureka-html": minor
"@markuptips/eureka-css": minor
"@markuptips/eureka": minor
"@markuptips/eureka-react": minor
---

Quick Preview (02 HTML-97): Expand opens a modal over the listing with the item large, in place of a browser tab.

Through alpha.27 Expand opened the file in a tab, which for a record (a recipe, a post) shows JSON. Now, at Level 1+,
a plain activation of Expand opens a native modal `<dialog>` named by the item. Eureka draws the dialog: the title,
Close, Choose (single mode), Play or Pause for an animated item, "Open in a new tab" and Download. The body is:

- the host's element, for an entry whose `card` is in the new `previews` map (01 CON-12c): `previews: {
  "exchange.recipe.recipe": "recipe-preview" }` in the configuration, or the element's `previews` property (React:
  the `previews` prop). It works in every mode, table and list included, is handed `entry` as a card is, and unlike a
  card may hold links and buttons. Eureka's own view is its fallback until the tag is defined;
- Eureka's own view otherwise (HTML-97a): the picture from the file itself, the video or audio with controls, or the
  source's preview picture, and below it the details the table's columns show.

Keys (05 KEY-B10, KEY-B12): Space on a row opens the preview in single mode, where it used to select without
choosing; opening the preview selects the item, so marking one and committing with Choose still works. Multiple mode
keeps Space for the checkbox. Alt+Space opens the preview in both modes. Focus starts on Close, so Space again shuts
it; Escape and a press on the backdrop do too, and focus returns to the item's row, looked up by path. A held key
acts once: key repeats of Space and Enter are ignored on rows and in the preview.

For hosts: `eureka-expand` (07 STATE-50c), a cancelable event with `detail { source, entries }`, fires before a
preview opens; cancel it to show a dialog of your own and hand focus back with the new `focusItem(path)` method
(STATE-52c). `dismiss()` closes the preview first. The Expand control stays a link, now with `data-action="expand"`
in the contract, `data-path` and `aria-haspopup="dialog"`: a click with a modifier key still opens the tab.
`quickPreview: false` (attribute `no-quick-preview`, React `noQuickPreview`) gives the earlier behaviour back,
Space included. Level 0 is unchanged.

Changed in passing: the shortcuts dialog shows one row per action with the chords live in the current choose mode,
and `shortcut.expandItem` now reads "Preview the item" (`shortcut.expandItem.tab` keeps the old text for
`quickPreview: false`). Catalogues in other languages need both strings and `openInNewTab`.

Not done here, and written into the spec as proposed (HTML-97c): text files shown as text, Previous and Next inside
the preview, and a checkbox there in multiple mode. Not tested: a screen reader, and Alt+Space on Windows, where it
is also the window's system menu.
