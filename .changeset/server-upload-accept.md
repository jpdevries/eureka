---
"@markuptips/eureka-server": minor
"@markuptips/eureka-html": patch
"@markuptips/eureka-core": patch
"@markuptips/eureka": patch
---

Uploads can be limited to file types: a source's `accept` list (`.csv`, `text/csv`, `image/*`) is listed with the
source, written to the upload input so the picker offers only those, and enforced with 415 before anything of the
request is stored. A Level 0 upload the server refuses now comes back as the page with the message in a focused alert
at the same status instead of JSON (03 NOJS-35). Image dimensions no longer go through `image-size`'s ICNS, JPEG XL or
HEIF parsers, which crafted bytes can keep looping (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq).
