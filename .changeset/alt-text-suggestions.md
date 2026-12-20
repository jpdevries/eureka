---
"@markuptips/eureka-core": minor
"@markuptips/eureka-html": minor
"@markuptips/eureka": minor
"@markuptips/eureka-react": minor
"@markuptips/eureka-server": minor
---

Alt text suggestions, phase 1 (spec 01 CON-12d, 02 HTML-68b and HTML-93, 06 A11Y-20a, 07 STATE-50d, 10 PERF-29). Off by
default. A model drafts alt text for a picture and a person edits it, saves it, marks the picture as decorative or
discards it. A draft is never saved on its own.

Turning it on says where pictures are described; there is no bare `true`:

- `altSuggestions: 'on-device'` (attribute `alt-suggestions="on-device"`, React `altSuggestions="on-device"`): the model
  built into the visitor's browser, so a picture never leaves it. Today that is Chrome's Prompt API, which `'prompt-api'`
  names directly. Where no built-in model can run, the feature is absent: no control, no dialog, no message.
- `altSuggestions: { backend, …options }`: `backend` is required and is one of those names, or your own function
  `(image, context, { signal }) => Promise<string>` or backend object. Eureka treats your function as remote and tells
  the person their picture is sent to it. Options: `maxLength`, `language`, `systemPrompt`, `concurrency`,
  `maxImageSize`, `minImageSize`, `cache`, `shouldGenerate`, `getContext`.
- `true`, an empty attribute or an object without `backend` leaves the feature off, with a console warning.

Saving is the host's: the dialog offers Save only with `callbacks.altAccept(entry, text, detail)` (React
`onAltAccept(detail)`), and Copy without it. Events `eureka-alt-status`, `-suggestion`, `-accept` (cancelable, with
`waitUntil`), `-reject` and `-error`, each with a matching callback. A saved value reaches the store as
`items/altChanged`.

The feature's code is its own file, `js/eureka-alt.js` (about 5.5 kB gzip), fetched when the browser is idle and only
when `altSuggestions` is on; the server package serves it at `/assets/js/eureka-alt.js`. The dialog's styles travel in
that file, so `eureka.css` is unchanged. The element's main script grows by about 3.9 kB gzip whether the feature is on
or not.

Not tested: a real draft from Chrome's built-in model in this build's checks (the tests use a stand-in backend), and a
screen reader.
