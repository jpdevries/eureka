---
"@markuptips/eureka-server": minor
"@markuptips/eureka-core": patch
---

An AT Protocol repository as a read-only media source (spec 11 §4.3): `createAtprotoSource({ identifier })` takes a
handle or DID, discovers the PDS from the DID document, and lists the repo's collections as folders of `{rkey}.json`
records (served from `getRecord`, with text thumbnails and a `title` from the record's first human string) and its
blobs under `blobs/` as `{cid}.{ext}`, with the MIME type, alt text and proportions the referencing records declare.
Cursor-paged `listRecords`/`listBlobs`, cached five minutes; a `collections` allowlist; `directBlobs` to link blobs
straight to the PDS. Every entry carries an `atproto` object with the `at://` URI or the blob's `mimeType` and `refs`.
No key, no login. CLI `--atproto-repo <handle|did>`; demo `EUREKA_ATPROTO_REPO`. `.cook` (Cooklang) counts as a
text-like file. Spec 07 STATE-51a proposes how a host hands `<eureka-browser>` its own `EurekaApi` object (not built).
