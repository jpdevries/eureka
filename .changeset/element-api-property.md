---
"@markuptips/eureka": minor
"@markuptips/eureka-react": minor
"@markuptips/eureka-core": minor
---

The element's `api` property: hand `<eureka-browser>` your own API client (07 STATE-51a).

`el.api = myClient`, an object with the methods of `EurekaApi` (`listSources`, `listTree`, `listDirectory`, the
mutations, `zipRequest`), for a page with no server of its own. Set it before the element connects, before it is
defined, or later (a running instance restarts). It wins over the `api` attribute, and the engine then runs on the main
thread whatever `worker` says, since an object cannot cross into a Worker.

- Every listing and change goes through the object; an error it throws is shown as a REST failure is.
- The bulk download asks `zipRequest()` when its form is submitted and posts to the `url` it returns with the `fields`
  it returns. If it throws, nothing is posted and the element shows "Could not download the items: {error}" (new message
  `download.failed`) and fires `eureka-error`. With `no-download` it is never asked.
- The element fetches nothing else itself: previews are the `absolutePreviewURL` the entries carry, and an entry
  without one shows its file icon. `thumbnails="client"` does nothing with an object set.
- The property also takes a string and writes it as the `api` attribute, so frameworks that set a property whenever
  the element has one of that name keep working with `api="/base/"`.

React: `<EurekaBrowser api={myClient}>` sets the property; a string stays the attribute.
