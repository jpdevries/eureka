---
"@markuptips/eureka-server": minor
---

`createAtprotoIndexSource`: one AT Protocol collection across many repositories, read-only (11 §4.3.1, MS-94..MS-97).

The protocol has no network-wide listing, so the host names an index: the URL of an endpoint that answers
`GET ?collection=&limit=&cursor=` with the body of `com.atproto.repo.listRecords` (`{ records: [{ uri, cid, value }],
cursor }`; a row may add `handle`, `createdAt` or `indexedAt`, and `did`), or a function for any other shape. The
source lists `recent/`, the newest records of every repository (200 by default), and one folder per repository, named
by its handle when the index gives one and by its DID otherwise. Entries are those of the single-repository source
(`title`, `card`, the JSON as bytes and as a text thumbnail, the `atproto` object) plus `atproto.handle` and
`atproto.blobs`, the record's blob references as data.

The first read answers `recent/` as soon as enough records are in and the rest when the index is all read; after
`cacheTtl` the index is served stale while it is read again. The source fetches nothing but the index: it resolves no
DID and serves no blob, because those addresses come from whoever published a record.

On the CLI: `--atproto-index <url> --atproto-index-collection <nsid>`, with `--atproto-index-name` and
`--atproto-index-recent`.
