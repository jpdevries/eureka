---
"@markuptips/eureka-core": patch
"@markuptips/eureka-html": patch
"@markuptips/eureka-css": patch
"@markuptips/eureka": minor
"@markuptips/eureka-react": patch
"@markuptips/eureka-server": minor
---

Three fixes for a host that shows the browser in its own dialog, from another origin.

**Server: `allowOrigin` and `publicUrl`** (11 MS-09b, MS-09c; `--allow-origin` and `--public-url` on the CLI).
`allowOrigin` lists the origins whose pages may read the server (or `*`) and puts the CORS headers on every response,
the file bytes, thumbnails and previews included, and answers preflights. `publicUrl` is how browsers reach the server:
root-relative URLs in listings are answered absolute under it. Neither is on unless set.

**Stylesheet: the root lays itself out** (04 LAY-10a, LAY-12a). The rule that makes `.eureka-root` a column sat inside
the container query the root itself is the container of, so it never applied and every host had to repeat
`display: flex; flex-direction: column` or get a listing that did not scroll. It now applies at every width: bound the
root's block size and the listing scrolls inside it. The listing body no longer sets `overscroll-behavior: contain`,
which kept the wheel from the page or the root whenever the listing itself had nothing to scroll; scrolling past the
listing's end now chains to whatever scrolls next. The default document of `@markuptips/eureka-html` drops its own copy
of the root's `display: flex`.

**Element: Escape belongs to the innermost layer** (05 KEY-B5a, 07 STATE-52b). Escape inside one of the browser's own
dialogs no longer bubbles to a host dialog; Escape in the filter clears its text in every browser; and an Escape with
nothing to dismiss (no dialog, no menu, an empty filter, nothing checked) is no longer cancelled, so a native
`<dialog>` around the browser can be closed from the listing. New `dismiss()` does what Escape would do and returns
whether anything was dismissed, for dialog libraries that hear the key before the element can.
