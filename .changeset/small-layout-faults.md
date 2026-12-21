---
"@markuptips/eureka-html": patch
"@markuptips/eureka-css": patch
"@markuptips/eureka": patch
---

Three small faults.

- **Crop follows the upload capability** (01 CON-04). A crop is saved as an upload, so Crop is now offered only where
  uploading is: `allowCrop`, `allowUploads` and the source's `upload` capability. On a read-only source the Crop form
  used to open and drop its result without a message.
- **A short, wide viewport no longer leaves the listing without height** (04 LAY-02a). At 640 by 400 CSS pixels (a
  1280 by 800 window at 200% zoom) the full-height frame left the listing body 6px tall. The default document now pins
  the frame to the viewport only when it is at least `45em` tall, or `50em` wide and `30em` tall; otherwise the page
  scrolls. A `.eureka-root--fill` or fullscreen root scrolls the instance whole in the same case. A host that bounds
  the root in its own page needs the same media query in its own CSS.
- **Closing the source panel from inside it keeps focus** (05 KEY-B6). Control+; with focus in the panel moved focus to
  the document body; it now goes to the panel's toggle.
