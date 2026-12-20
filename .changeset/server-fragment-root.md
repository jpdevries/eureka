---
"@markuptips/eureka-server": patch
---

`renderFragment` now returns the form (or the element) inside `<div class="eureka-root">`, the root the stylesheet lays
out from, so a host page needs nothing on its `<body>`; `root: false` leaves the wrapper to the host and a string adds
classes such as `eureka-root--fill`. `createDefaultRenderer` takes `elementScript` so a host that serves the bundle
itself gets no second script tag, and no longer adds 2.0's `modal-section` body class.
