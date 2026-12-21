---
"@markuptips/eureka-server": minor
---

`createAtprotoIndexSource({ blobs: true })`: an opt-in, guarded route for the pictures indexed records reference (11 MS-98).

Off by default, and installing the source still fetches nothing but the index. With `blobs: true` (CLI:
`--atproto-index-blobs`), a picture a record references is served at `{urlPrefix}/blobs/{did}/{cid}.{ext}`, its entry
in `atproto.blobs` gains `url`, and the record's `absolutePreviewURL` becomes its first picture (with that picture's
`alt` as the entry's `alt`). A picture is fetched from its repository's PDS when somebody asks for its URL.

Because those addresses are chosen by whoever published a record, the route holds to all of this:

- only a blob that a record in the current read of the index references opens; anything else is 404 with no outbound
  request;
- `did:plc` repositories only, resolved through the PLC directory (`plcDirectory`); `did:web` is never resolved;
- the PDS and every redirect from it must be `https` on the default port with a host name whose every address is on the
  public internet (no loopback, private, link-local or other internal range), and the connection goes to the address
  that was checked; at most three redirects;
- JPEG, PNG, GIF, WebP and AVIF only, judged by the bytes and served under that type with `nosniff`; never SVG;
- 10 MB a picture by default (`blobs: { maxBytes }`), four fetches at a time, 20 s a fetch, a failed picture not asked
  for again for a minute, 32 MB kept in memory.

What the guards do not remove: the host pays for the bytes and serves them unresized, pictures strangers published are
served from the host's origin, and every visitor's requests reach a PDS from the server's one address.

Also: `MediaSource.open()` may return `headers`, response headers for that file which win over the handler's own. New
exports for a driver that must fetch from an address it did not choose: `vet`, `guardedGet`, `isPublicAddress`,
`imageTypeOf`, `BlockedError`.
