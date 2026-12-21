---
'@markuptips/eureka-core': patch
'@markuptips/eureka-html': patch
'@markuptips/eureka-css': patch
---

A file without a date shows no date, and a file without a preview shows its name once.

- An entry whose `editedOn` is `0`, empty or unparseable has an empty Edited On cell, no date in its description and none in the Quick Preview, a file as much as a folder; it used to read 1 January 1970 (02 HTML-69, 11 MS-03a). `hasDate()` in `@markuptips/eureka-core` is the test. Two new messages, `item.descriptionNoDate` and `item.descriptionNoDimensionsNoDate`, carry the description without the date clause; a translator that lacks them gets the English text.
- In table and list, a row's placeholder for a file with no preview keeps its icon and leaves the name to the Name column beside it; the thumbnail modes still show the name in the tile (02 HTML-66d).
