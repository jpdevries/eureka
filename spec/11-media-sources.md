# 11. Media sources

Status: draft. The contract a storage backend satisfies to appear as a
media source (01 §1), the four drivers the reference server ships
(filesystem, S3-compatible storage, Google Drive, WebDAV), and the
considerations for the ones it does not yet.

The REST API (`api/openapi.yaml`) and the Level 0 protocol (03) say what
the client sees. This document says what a backend must do to produce it,
so that a browser pointed at a directory, a bucket or a cloud drive
behaves the same way. In MODX terms these are media sources; in the
reference server they are implementations of `MediaSource`
(`packages/server-node/src/fs-source.ts`).

## 1. The common contract

A source is named (`Source`: `id`, `name`) and owns a tree of
directories and files addressed by source-relative paths (01 CON-01..03).
Everything below holds for every driver.

- **MS-01** A source MUST confine every operation to its root. A path
  that normalises to contain a `.` or `..` segment, or that would leave
  the root, is refused with status 400 before anything is read. Keys,
  ids or filesystem paths outside the root are never reachable through a
  source, whatever the request encodes.
- **MS-02** `listDirectory(dir)` returns the folders and files directly
  inside `dir` as `Entry` objects (schema `entry.json`), sorted by
  `filename`/`foldername` in code-point order; names beginning with `.`
  are hidden by default. A `dir` that does not exist is status 404; the
  root always exists.
- **MS-03** Every file entry carries `fileSize`, `editedOn` and an
  `absoluteURL` the client can fetch without credentials: either a public
  URL the backend hands out, or the server's own proxy route
  `/sources/{name}/{path}`, which MUST honour `Range` (206/416) because
  text thumbnails and media players read heads and seek (02 HTML-66c).
  Provider tokens never reach the client.
- **MS-03a** A source that has no date for an entry sets `editedOn` to
  `0`. `0`, an empty string and a value that does not parse all mean
  "no date": the client shows nothing for it (02 HTML-69), leaves it
  out of the description (02 HTML-64), and a `modified:` filter never
  matches it. Sorting by date places such entries together at the
  early end.
- **MS-04** A file entry SHOULD carry `dimensions` and `animated` (02
  HTML-66b) when the backend can know them for the cost of the listing or
  a bounded read; a driver documents what that read costs and lets the
  host turn it off. A large original the source has no preview for
  SHOULD still report `dimensions`, read from the file head (MS-74), so
  the row reserves a box of the right shape (04 LAY-51) instead of an
  `<img>` the browser cannot decode (02 HTML-66e). Text-like files (`isTextLike`) SHOULD set
  `absolutePreviewURL` to the thumbnail route `/sources/{name}/__thumb/{path}`
  unless the host supplies a preview URL (02 HTML-66c).
- **MS-04a** A backend that can picture a file (a thumbnail service, a
  drive's own renderer) SHOULD serve that picture at
  `/sources/{name}/__preview/{path}?w={width}` through `preview(p,
  { width, ifNoneMatch })` with a strong ETag and 304s, point
  `absolutePreviewURL` at it, and offer the same picture at a few widths
  in `renditions` so the row renders `srcset` (02 HTML-66a). This is how
  a 200 MB TIFF becomes a 30 KB row: the browser never sees the
  original until Expand. Text files keep their SVG thumbnail (MS-04).
- **MS-04b** `createdOn` comes from the backend where it has one: the
  filesystem's birth time, Drive's `createdTime`, WebDAV's `creationdate`
  (requested in the PROPFIND). S3-compatible storage keeps no creation
  time, so its entries carry none and a `created:` filter never matches
  them: not a bug. `location` (01 CON-05) is read only when the source
  option `location` is set: Drive asks for `imageMediaMetadata.location`,
  the filesystem, S3 and WebDAV parse the EXIF GPS block of JPEG and TIFF
  heads inside the 64 KB probe with a dependency-free reader; the source
  then lists `capabilities.location`.
- **MS-04c Caption sidecars.** A WebVTT file that shares a video's stem
  in the same directory is that video's text track, and every driver
  pairs them in the same place: the shared `pairCaptionTracks(entries)`
  of `@markuptips/eureka-core`, run over each listing a driver returns
  (`listDirectory` and the listings mutations return), so the
  filesystem, S3-compatible, WebDAV and Drive sources agree without
  reading a byte. Naming (case-insensitive extension, the rest as
  written): `{stem}.vtt`, `{stem}.{lang}.vtt`, `{stem}.{kind}.vtt` or
  `{stem}.{lang}.{kind}.vtt` beside `{stem}.{ext}` for any video
  extension (`mp4`, `webm`, `mov`, `m4v`, `ogv`). `{lang}` is a BCP 47
  tag whose language subtag has two or three letters and that
  `Intl.DisplayNames` can name (`en`, `nl-BE`, `pt-BR`), so `clip.old.vtt`
  or `clip.final.vtt` stays an ordinary file; `{kind}` is `captions`
  (aliases `cc`, `sdh`), `subtitles`, `descriptions` or `chapters`.
  `clip.en.captions.vtt` for `clip.mp4` therefore yields
  `{ src, kind: "captions", srclang: "en" }`, and `clip.vtt` yields
  `{ src, kind: "subtitles" }`. With dotted stems the longest stem wins
  (`talk.en.vtt` pairs with `talk.en.mp4` when both `talk.mp4` and
  `talk.en.mp4` exist). The video entry gains `tracks` (API schema), in
  code-point order of the sidecar names, after any tracks the backend
  already supplied (deduplicated by `src`); `src` is the sidecar's own
  `absoluteURL`, so a track is fetched like any file. The pairing never
  sets `label` (the client names the language in the viewer's locale,
  02 HTML-66g) or `default` (no track is switched on for the user; a
  backend that knows better MAY set it). The sidecar itself stays in the
  listing as an ordinary file that can be chosen, downloaded, renamed and
  deleted, and gains `captionFor`, the filename of the video it belongs
  to (the first in code-point order when `clip.mp4` and `clip.webm`
  share a stem; both get the track). A `.vtt` that matches no video, or
  whose qualifiers do not parse, is listed unchanged. Hiding paired
  sidecars is a host choice on the client (01 `hideCaptionFiles`), not a
  driver's. Moving, copying and renaming a video carry its sidecars
  (MS-06b). Deleting a video does not, on purpose: deleting a file
  someone may want is not done on their behalf, so its sidecars stay
  and list unpaired (or pair with whatever takes the stem next). Remote
  tracks need CORS: see MS-24a.
- **MS-04d Thumbnail versions.** The thumbnail route answers
  `cache-control: private, max-age=3600` with an ETag, so a rendering
  that changes (the file was edited, or a source redraws its cards) is
  otherwise shown stale for up to an hour. A `__thumb` URL therefore
  SHOULD carry a version in its query, and the route answers a request
  that has a `v` parameter with `private, max-age=31536000, immutable`:
  the URL names one rendering for good, and a new rendering has a new
  URL. The reference handler adds the version itself to every listed
  entry whose `absolutePreviewURL` is a `__thumb` URL without a query:
  `?v={fileSize}-{editedOn}`, both in base 36, which are what the
  drivers key their thumbnails by. A source that knows better puts its
  own query on the URL and is left alone (the AT Protocol source uses
  the record's content id, MS-91, since an edited record can keep its
  size and time); a custom source whose thumbnail depends on anything
  else (a template version) does the same. The path alone still
  resolves, so nothing that strips the query breaks. A source whose
  rendering is not final for its URL (it drew a card without a photo it
  could not fetch, and will try again) says so: `thumbnail()` MAY return
  `maxAge`, in seconds, with the picture, and the route then answers
  `private, max-age={maxAge}` and never `immutable`, whether or not the
  URL carries a version.
- **MS-04e Display name and text alternative.** A source whose
  filenames are keys rather than names SHOULD give each entry a `title`
  (02 HTML-67a), and a source that draws its own picture of an entry
  SHOULD say what it shows in `alt` (02 HTML-66c): the client shows and
  speaks the first in place of the filename and ends the row's
  description with the second. Neither changes `path`, `filename` or
  what a mutation is addressed by.
- **MS-04f Card name.** An entry MAY carry `card`,
  a name matching `^[A-Za-z][A-Za-z0-9.-]*$` for the kind of thing it
  is, which a host maps to an element of its own (01 CON-12b). The
  name is the source's to choose and SHOULD be one that already exists
  for the kind: the AT Protocol source sets it to the record's
  collection, an NSID (`exchange.recipe.recipe`,
  `app.bsky.feed.post`; MS-91), so a host draws a lexicon by naming
  it. The card's data is the entry itself: whatever else the source
  put on it (`atproto`, the record's own fields) reaches the card
  untouched (MS-93), and a source that names a card SHOULD still give
  the entry a picture and an `alt`, which is what a client without the
  card, a tile in table mode and Level 0 show. A card that needs a
  file the listing does not name (a record's photo) asks the source's
  own file route for it: the route hands `open()` whatever path
  follows the source's prefix, listed or not, and answers with the
  headers of any file, so the source decides what such a path means
  and the browser fetches nothing from a third party.
- **MS-05** `listTree(cd, depth)` returns the subfolders of `cd` (default
  the root) `depth` levels deep (`tree-node.json`); the handler's
  `treeDepth` (default 3) applies when the request names none. A node at
  the cut-off omits `children`; a node with no subfolders has
  `children: []`. A driver whose backend cannot enumerate folders cheaply
  MAY cache levels for a short, documented time and MUST drop that cache
  after its own mutations. `cd` that does not exist is 404.
- **MS-06** Mutations: `upload(dir, files)` writes each file under its
  sanitised basename and returns the fresh listing of `dir`;
  `createDirectory(dir)` is idempotent; `rename(path, name)` keeps the
  item in its directory, refuses an occupied target with 409 and returns
  the parent's listing; `remove(path)` deletes a file or a folder with
  everything in it and refuses the root with 400; `removeMany(dir, names)`
  deletes what exists, ignores what does not, and returns the listing.
- **MS-06a Move and copy** (issue #137). `move(path, to)` and
  `copy(path, to)` put the file or folder at `path` into the existing
  folder `to` of the same source under its own name, a folder with
  everything in it, and return the listing of the directory `path` was
  in (the API's response, so the client refreshes what it shows; after
  a copy it is unchanged). One source only in 3.0: moving between
  sources is a streamed copy across two backends and is left for later.
  Refused before anything is touched: the root as `path` (400); `to`
  equal to `path` or below it, a folder into itself (400); for a move,
  `to` equal to the item's own directory, where it already is (400); a
  `path` that does not exist or a `to` that is not a folder (404); and a
  name `to` already holds (409), for a copy into the item's own directory
  too: nothing is ever overwritten or renamed to make room. Each driver
  uses its backend's own operation: the filesystem renames (copy then
  remove across devices) and copies recursively; S3 copies every key
  under the prefix (`CopyObject`) and, for a move, deletes the old keys
  in one `DeleteObjects`, as its rename does (MS-25: n + 1 requests, not
  atomic), first writing the marker of the folder the item leaves when
  that folder existed only through its keys, so moving its last item
  does not make it vanish; WebDAV sends `MOVE` or `COPY` with `Overwrite: F` and
  `Depth: infinity` (MS-62); Drive moves with one metadata patch
  (`addParents`/`removeParents`: the ids, and so shared links, survive)
  and copies files with `files.copy`, a folder by creating it anew and
  copying what is inside, since Drive copies no folders (MS-54). A
  driver that can do neither declares `move: false` (MS-09), as does a
  read-only one. The API is `PUT ?path=…&to=…`, plus `copy=true` for a
  copy (`api/openapi.yaml`).
- **MS-06b Sidecars travel** (MS-04c). The handler, not each driver,
  keeps a video and its caption sidecars together, from the paired
  listing of the video's directory: moving or copying a video also moves
  or copies every sidecar whose `src` is among its `tracks`, except,
  when moving, a sidecar that also pairs with another video staying
  behind (`clip.mp4` and `clip.webm` sharing `clip.en.vtt`), which stays
  with it; renaming a video renames the sidecars paired with it alone to
  the new stem (`clip.en.vtt` becomes `talk.en.vtt` when `clip.mp4`
  becomes `talk.mp4`), when the new name is still a video's. Every
  target name is checked first, so a clash refuses the whole operation
  with 409 before anything moves. Moving a sidecar on its own is an
  ordinary move.
- **MS-07** `zip(dir, names)` streams a zip of the named files (folders
  and missing names skipped) without buffering whole files in memory.
- **MS-09** A source carries `capabilities` (01 CON-04, `move` for
  MS-06a) when it cannot offer every mutation: declared by the host (`readOnly: true`, or the
  fields one by one) or learnt. A driver whose backend refuses a write
  with 403 MUST set every capability to `false` from then on, so the next
  source list, and with it the controls, reflect what the credentials can
  do; the handler refuses a declared-unavailable mutation with 403 and a
  message naming the source and the action, without asking the backend.
- **MS-09a** A source MAY carry `accept`, the file types it takes on
  upload as an `accept` attribute lists them (`.csv`, `text/csv`,
  `image/*`). Clients write it to the upload input; the handler refuses
  an upload with a file outside it with 415 before storing any of that
  request, matching by extension, by the declared type, or by the type
  the extension is known for.
- **MS-09b A page on another origin.** The handler's `allowOrigin`
  (the CLI's `--allow-origin`) lists the origins whose pages may read
  the server from elsewhere, or `*` for any. With it set, every response
  the handler writes carries the CORS headers, not only the API's JSON:
  the file bytes (ranges included), text thumbnails, rendered previews,
  bundled assets and errors, because a host page fetches a chosen file
  to copy it and draws thumbnails into a canvas. A listed origin is
  echoed in `Access-Control-Allow-Origin` with `Vary: Origin`, also on
  answers to origins not listed, so a shared cache never hands one
  origin's answer to another; `*` is sent as itself.
  `Access-Control-Expose-Headers` names `Accept-Ranges`,
  `Content-Length`, `Content-Range` and `ETag`. A preflight to one of
  the handler's own routes is answered 204 with the API's methods, the
  headers it asked for and a ten-minute `Access-Control-Max-Age`.
  Unset, no CORS header is sent. The option adds no sign-in: it says
  which pages a browser lets read the answers, not who may ask, and a
  listed origin may also write wherever the source allows writing
  (MS-09).
- **MS-09c Public URL.** The handler's `publicUrl` (the CLI's
  `--public-url`) is how browsers reach the server: an http(s) URL,
  with a path when a proxy adds one. With it set, every root-relative
  URL in a listing (`absoluteURL`, `absolutePreviewURL`, each rendition's
  `url`, each track's `src`) is answered absolute under it, so a page on
  another origin does not resolve them against itself. URLs that already
  name a host (a CDN, MS-24) are left alone, the thumbnail version of
  MS-04d stays on, and the server-rendered page keeps its relative URLs.
  Anything else as `publicUrl` is refused when the handler is made.
- **MS-08** Backend failures surface as errors with an HTTP `status`
  (400s for the client's mistakes, 502 for a provider that misbehaved,
  403 for refused credentials) and a message that does not include the
  provider's response body; the handler turns them into `{ error }` JSON.

## 2. Filesystem (`createFilesystemSource`)

- **MS-10** The root is a directory; paths resolve with `path.resolve`
  and are checked against the root after resolution (symlinks inside the
  root are followed, which the host accepts by placing them). The tree is
  a `readdir` walk cut at `depth`.
- **MS-11** `editedOn` is the mtime in ms; `dimensions` comes from the
  image header (`image-size`); `animated` from the first 4 MB (SVG SMIL or
  CSS animation, more than one GIF graphic control extension, APNG `acTL`,
  WebP `ANIM`).
- **MS-12** Text thumbnails render from the first 8 KB and are cached by
  path, size and mtime with a strong ETag.

## 3. S3-compatible object storage (`createS3Source`)

The second driver speaks the S3 protocol and nothing provider-specific,
so one implementation serves AWS S3, Cloudflare R2, MinIO, Backblaze B2,
DigitalOcean Spaces, Wasabi, Tigris, Garage, Ceph RGW, Supabase Storage,
Hetzner Object Storage and Google Cloud Storage in interoperability mode.
Object stores have no directories; the driver imposes the convention the
AWS console and every S3 file manager use.

- **MS-20 Folder model.** A directory is a key prefix ending in `/`. A
  folder that holds no objects exists only as a zero-byte marker object
  whose key is the prefix itself (`photos/2026/`), which
  `createDirectory` writes and listings never show as a file. The source
  MAY be confined to a prefix of the bucket (`prefix` option); paths are
  relative to it and keys outside it are unreachable (MS-01).
- **MS-21 Listing.** `listDirectory` is one ListObjectsV2 request per
  1 000 keys with `prefix` = the directory and `delimiter` = `/`: common
  prefixes are the folders, contents are the files, the marker is
  skipped. A directory other than the root that yields neither is 404.
- **MS-22 Tree.** `listTree(cd, depth)` is one delimiter listing per
  folder, breadth first, four in flight, `depth` levels down; never a
  scan of every key. Levels are cached by `cd` and `depth` (`treeTtl`,
  default 30 s) and the cache is dropped by every mutation. Cost: one
  request per folder within reach of `depth` (plus continuation pages
  past 1 000 entries), independent of how many objects the bucket holds,
  which is what makes a million-object bucket browsable.
- **MS-23 Probing.** ListObjects reports neither dimensions nor
  animation, so by default the driver reads the first 64 KB of each
  image once (`GetObject` with `Range`), caches the result by key and
  ETag, four reads in flight at a time, and never fails a listing over a
  probe. `probe: false` turns this off for hosts that pre-compute or do
  not care; `animated` is then absent and the client treats the item as
  still.
- **MS-24 URLs.** With `publicBaseUrl` set (a public bucket, a CDN in
  front of it), `absoluteURL` is `{publicBaseUrl}/{key}` and the server
  moves no bytes. Otherwise `absoluteURL` is the proxy route and `open`
  forwards `Range` to `GetObject`, returning the provider's
  `Content-Range` so the handler answers 206 or 416 exactly as for a
  file. Presigned URLs are deliberately not used for `absoluteURL`: they
  expire inside a persisted listing and leak the signing identity's
  scope.
- **MS-24a CORS for text tracks.** A `<track>` is fetched in CORS mode,
  so a caption sidecar (MS-04c) served from another origin, which is
  what `publicBaseUrl` makes of every file, loads only when the client
  marks the `<video>` `crossorigin` (02 HTML-66g) and the bucket or CDN
  answers with `Access-Control-Allow-Origin` for the page's origin. The
  video itself is then fetched in CORS mode too, so the rule has to
  cover both: `GET` and `HEAD` from the page origin, with `Range`
  allowed as a request header and `Content-Range`, `Content-Length` and
  `Accept-Ranges` exposed. On R2 and AWS that is one CORS rule on the
  bucket; without it the video still plays and the browser drops the
  track. The proxy route needs nothing: it is same-origin.
- **MS-25 Mutations.** Upload is `PutObject` with the multipart part's
  content type (or one from the extension). Rename is `CopyObject` then
  `DeleteObject`; renaming a folder copies every key under the old
  prefix to the new one and then deletes the old keys in one
  `DeleteObjects`, so a folder of n objects costs n + 1 requests and is
  not atomic: a failure midway leaves both prefixes, which the next
  listing shows rather than hides. Delete of a folder is a key scan plus
  `DeleteObjects` in batches of 1 000. Conflicts are checked with
  `HeadObject` (file) or a prefixed listing (folder) before copying.
- **MS-26 Thumbnails.** Text thumbnails read the first 8 KB with `Range`
  and are cached by key, ETag and size; the thumbnail ETag derives from
  the object's ETag so a replaced object invalidates it.
- **MS-27 Credentials.** The driver takes an access key pair and an
  optional session token; the CLI reads `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`, `AWS_REGION` and
  `AWS_ENDPOINT_URL_S3`. It does not read `~/.aws`, instance metadata or
  SSO; a host wanting those resolves them and passes the pair (rotating
  by constructing a new source). The pair needs `s3:ListBucket` on the
  bucket and `s3:GetObject`, `PutObject`, `DeleteObject` on the prefix;
  a read-only key makes a read-only source: declare it with `readOnly`
  so the controls never appear, or let the first 403 flip the
  capabilities (MS-09). The demo's env files take `EUREKA_S3_READ_ONLY=1`.

### 3.1 Transport and signing

- **MS-30** Requests are signed with Signature Version 4 (header
  authorization, `x-amz-content-sha256` of the buffered body, no chunked
  signing) by a signer of about forty lines over `node:crypto`; the
  known-answer tests reproduce the GET Object and GET Bucket examples of
  the S3 developer guide. No AWS SDK is involved anywhere in the
  packages.
- **MS-31** Keys are RFC 3986 encoded (`!'()*` included) once, in the
  path and in `x-amz-copy-source`; query strings are built the same way
  rather than with `URLSearchParams`, whose `+` for space S3 reads
  differently from what was signed.
- **MS-31a** Requests ask for `Accept-Encoding: identity`. A runtime's
  fetch otherwise negotiates gzip, inflates the body and drops
  `Content-Length`, so an object's size reads as 0 and a `Range` answer
  is no longer the stored bytes; seen on R2 with a JSON object.
- **MS-32** Addressing is virtual-hosted (`{bucket}.s3.{region}.amazonaws.com`)
  for AWS and path-style (`{endpoint}/{bucket}/{key}`) whenever an
  `endpoint` is given, because R2, MinIO and most compatibles expect it;
  `forcePathStyle` overrides either way.
- **MS-33** The fake S3 used by the tests (`test/fake-s3.ts`) re-derives
  the signature of every request from what it received, so an encoding
  difference between the signed canonical request and the bytes on the
  wire fails the suite instead of surfacing as a 403 from a real bucket.

### 3.2 Provider notes (informative)

Verified live: AWS S3 (region discovered from the redirect, probing,
Range, text thumbnails) and Cloudflare R2 (`pantry-host-videos`: tree,
58 root objects and 28 posters with probed dimensions, Range on video,
thumbnails, 404s, and a read-only token refusing `PutObject` with 403 as
MS-27 says). The other rows come from each provider's documentation.

| Provider | `endpoint` | `region` | Notes |
|---|---|---|---|
| AWS S3 (verified) | (none) | the bucket's, or blank: corrected from the redirect | virtual-hosted; `publicBaseUrl` for a public bucket or CloudFront |
| Cloudflare R2 (verified) | `https://{account}.r2.cloudflarestorage.com` | `auto` | no egress fees; `publicBaseUrl` = the `r2.dev` or custom domain; token scoped per bucket, Object Read only for a browse-only source |
| MinIO | `http://host:9000` | any | self-hosted; the local development target |
| Backblaze B2 | `https://s3.{region}.backblazeb2.com` | e.g. `us-west-004` | folder markers are supported |
| DigitalOcean Spaces | `https://{region}.digitaloceanspaces.com` | e.g. `nyc3` | CDN endpoint as `publicBaseUrl` |
| Wasabi | `https://s3.{region}.wasabisys.com` | e.g. `us-east-1` | |
| Tigris | `https://fly.storage.tigris.dev` | `auto` | |
| Supabase Storage | `https://{project}.supabase.co/storage/v1/s3` | `{project region}` | S3 access keys from the dashboard |
| Google Cloud Storage | `https://storage.googleapis.com` | `auto` | HMAC keys, XML API interoperability; `DeleteObjects` is not supported there, so folder deletes fall back to one request per key (follow-up) |

Azure Blob Storage is not S3-compatible and needs a driver of its own.

## 4. Google Drive (`createGoogleDriveSource`)

Drive is the first cloud drive driver. It addresses files by opaque id,
allows several items with one name in a folder, has documents with no
bytes of their own, and hands out expiring download links, so most of
the work is holding the path model together (MS-40..MS-44 below are the
general cloud-drive rules; MS-50..MS-55 are Drive's).

- **MS-40** A drive driver keeps its own path ↔ id map, populated by the
  listings it performs and dropped by its own mutations, and never
  exposes provider ids in `Entry.path`. Two items with the same display
  name in one folder are disambiguated deterministically: sorted by
  creation time then id, the second gets ` (2)` before its extension,
  the third ` (3)`, so the path model stays total and stable between
  listings.
- **MS-41** `absoluteURL` is always the proxy route (MS-03): every drive
  hands out expiring, credentialed download links. `open` forwards
  `Range`.
- **MS-42** Delete uses the provider's trash where one exists rather than
  permanent deletion (Drive: `trashed: true`); `permanentDelete: true`
  opts out. The API's `DELETE` remains `remove`.
- **MS-43** (built) the depth-limited tree, §1 MS-05.
- **MS-44** The driver takes `getToken(): Promise<string>` and never sees
  a refresh token or key file; the host builds the provider. The
  reference server ships two without a client library: a service
  account (RS256 JWT bearer grant signed with `node:crypto`, optional
  `subject` for domain-wide delegation) and a user's refresh token.
  Tokens are cached until a minute before they expire; a refused grant
  is a 403.
- **MS-50 Names.** A `/` in a Drive name shows as U+2215 DIVISION SLASH
  in paths and filenames; a rename containing `/` is refused (400). An
  upload with such a name is stored with the slash replaced.
- **MS-51 Listing.** One `files.list` per 1 000 children with
  `'{id}' in parents and trashed = false` (and the folder MIME type for
  the tree), `supportsAllDrives`, following `nextPageToken`. `fileSize`
  is `size`, `editedOn` is `modifiedTime`, `dimensions` is
  `imageMediaMetadata` (free; Drive computes neither it nor a thumbnail
  for images above about 50 MB, so such originals list without
  `dimensions` and render as the skeleton tile of 02 HTML-66e at 4:3
  unless a driver reads the header itself), `animated` is a 64 KB head probe of
  GIF/SVG/PNG/WebP only, cached by id and checksum. Listings are cached
  `cacheTtl` (30 s) and dropped by mutations.
- **MS-52 Native documents.** Docs, Sheets, Slides, Drawings, Forms, Jams,
  Sites and Apps Script files have no bytes. They list with `fileSize: 0`
  and the extension Drive for desktop uses (`.gdoc`, `.gsheet`,
  `.gslides`, `.gdraw`, `.gform`, `.gjam`, `.gsite`, `.gscript`), which
  never reaches Drive on rename. `open` exports them (PDF; PNG for a
  drawing; JSON for a script) whole, without `Range`, within Google's
  10 MB export limit. They have no text thumbnail.
- **MS-53 Shortcuts.** A shortcut lists as its target: a folder shortcut
  is a folder, a file shortcut shows the target's size, dimensions and
  bytes. Rename and delete act on the shortcut itself. A dangling
  shortcut is not shown.
- **MS-54 Mutations.** Upload is a multipart create into the folder; an
  upload whose name matches an existing ordinary file replaces that
  file's bytes (one id, no duplicate), as a filesystem would. Create
  directory is idempotent. Rename is a metadata patch and refuses an
  occupied name with 409. Delete trashes (MS-42). Move is a patch of
  the parents, copy is `files.copy` (folders rebuilt, MS-06a). Shortcuts and native
  documents are never overwritten by an upload.
- **MS-56 Previews.** Drive renders a thumbnail for most images (TIFF,
  PSD and RAW included), videos, PDFs and its own documents, exposed as
  `hasThumbnail`, a short-lived signed `thumbnailLink` sized by its
  `=s{n}` suffix, and `thumbnailVersion`. The source serves it through
  the preview route (MS-04a) at 64–1600 px as JPEG (quality 80, Google's
  `-rj-l80` flags; Drive's default PNG is four times the size) or WebP
  (`?f=webp`) or PNG (`?f=png`), with `"p-{version}-{width}-{format}"`
  as the ETag, and lists JPEG renditions at 220, 440 and 880 px, never
  wider than the picture itself, for the row's `srcset` (02 HTML-66a).
  WebP is not offered as a rendition: Google renders it lossless, about
  four times the JPEG, so a `<picture>` would cost more than it saves. The link is on another host, so the bearer
  token is never sent with it; an expired link (403) is replaced once
  from fresh metadata. Files Drive has not pictured preview as
  themselves.
- **MS-55 Scope.** The root is `rootFolderId` (default `root`, the
  account's My Drive) or a shared drive (`driveId`, `corpora=drive`).
  A `drive.readonly` scope or a refused write turns the source read-only
  (MS-09); `readOnly: true` declares it up front. A service account sees
  only what is shared with it, which is the recommended way to expose
  one folder: share the folder with the service account's address.

### 4.1 Dropbox and Box (not yet built)

The same contract fits them; what differs is identity, authentication
and what a listing gives for free.

| | Dropbox | Box |
|---|---|---|
| Addressing | paths (`path_display`, case-insensitive `path_lower`) | ids; names unique per folder, case-insensitive |
| Path → item | direct | resolve by walking folder items, cache ids by path (MS-40) |
| Auth | OAuth 2.0 app with refresh token | OAuth 2.0, or JWT server authentication for an app user |
| Listing | `files/list_folder` + `/continue`, `include_media_info` for photo dimensions | `GET /folders/{id}/items` with `offset`/`marker`, `fields` |
| Dimensions | free for photos (`media_info`) | not in the listing: representations API or a probe (MS-23) |
| Bytes | `files/download`, `Range` honoured | `GET /files/{id}/content` (302 to an expiring URL), `Range` honoured |
| Rename | `files/move_v2` | `PUT /files/{id} { name }` |
| Delete | `files/delete_v2` (recoverable 30–180 days) | `DELETE /files/{id}` (trash) |
| Folder delete | one call | `DELETE /folders/{id}?recursive=true` |
| Rate limits | per-app, `Retry-After` | ~1 000 req/min per user, `Retry-After` |

Dropbox is the cheaper of the two (path-based, free dimensions, Range on
download); Box is Drive's model with unique names. Neither is scheduled.

### 4.2 YouTube channel (`createYouTubeSource`)

A read-only catalogue rather than a drive: nothing in it has bytes of
its own, as a Drive-native document has none (MS-52). The host that
wants it is a picker for videos hosted elsewhere (a recipe's video, a
channel's how-tos), where the choice is a URL and a title and the host
renders the player itself. The driver speaks the YouTube Data API v3
over `fetch` with an API key, no client library; the key is sent to
`googleapis.com` only and never reaches the page.

- **MS-57 Model.** `createYouTubeSource({ channelId, apiKey })` takes a
  channel id (`UC…`) or a handle (`@name`, resolved through
  `channels.list?forHandle=`). The root lists the channel's uploads
  (its `relatedPlaylists.uploads` playlist) and its public playlists as
  folders, one level deep: a playlist holds videos and no folders, so
  the tree is the playlists with `children: []` and `listTree` of a
  playlist is `[]`. Every video is a pseudo-file named
  `{title}.youtube` (`extension` changes it): the title sanitised as a
  filename, `/` shown as U+2215 as in Drive (MS-50), duplicates within
  a directory suffixed ` (2)`, ` (3)` in listing order (MS-40). Private
  and deleted videos appear in a playlist's items without details and
  are not listed. `absoluteURL` is the watch page
  (`https://www.youtube.com/watch?v={id}`), `fileSize` is 0,
  `editedOn` and `createdOn` are the publish time. Every capability is
  `false` (MS-09) and the handler refuses mutations before the driver
  is asked; `open` serves the video as an Internet shortcut
  (`[InternetShortcut]` `URL=`, the format of MS-84) and `zip` writes
  one `{title}.url` per chosen video, stored uncompressed. Pictures:
  `absolutePreviewURL` points at the preview route and `preview(p, {
  width, format })` proxies the thumbnail from `i.ytimg.com`, choosing
  the smallest of the 16:9 sizes YouTube publishes for the video
  (`medium` 320×180, `maxres` 1280×720 when it exists) that is at least
  `width` wide, else the largest; `high` and `standard` letterbox a 4:3
  frame and are never offered. `renditions` lists those same sizes
  with `width`, `height` and `type: image/jpeg`, and `dimensions` is
  the largest of them, so the row reserves a 16:9 box (04 LAY-51).
  `f=webp` fetches the `vi_webp` variant and falls back to the JPEG
  when YouTube has none at that size; the ETag is
  `"yt-{videoId}-{size}-{format}"`, since a video's picture changes
  only when the video is replaced. A video YouTube has not pictured (a
  live stream that has not started) lists without a preview and shows
  the icon; `.youtube` maps to the video glyph.
- **MS-58 Quota, paging and cache.** Every `list` call costs one unit of
  the project's daily quota (10 000 by default) whatever the page size,
  so the driver always asks for 50. A cold root listing costs
  `channels.list` (1) + `playlists.list` (1 per 50 playlists) +
  `playlistItems.list` (1 per 50 videos) + `videos.list` (1 per 50
  video ids): a channel of 2 000 uploads is about 82 units, a playlist of
  30 videos 2 units. Pages follow `nextPageToken` in sequence (the token
  chain allows nothing else) up to `maxVideos` (default 5 000) per
  directory, after which the rest of a longer playlist is not shown;
  the `videos.list` batches of 50 go four at a time. Video details are
  cached by id across directories, and a miss (a private or deleted id)
  is cached too, so listing a playlist whose videos the root already
  listed costs its `playlistItems` pages alone. Listings, the playlist
  set and the channel are reused for `cacheTtl` (default fifteen
  minutes; the Drive driver's thirty seconds would spend the day's
  quota on a busy picker, and a channel changes rarely); with no
  mutations there is nothing to invalidate but time. Within the TTL a
  listing costs nothing, and an exhausted quota (`quotaExceeded`,
  `rateLimitExceeded`, 429) surfaces as 503, so the client says the
  source is unavailable rather than that the credentials are refused;
  `keyInvalid` and 401/403 are 403, an unknown channel 404 (MS-08).
  Thumbnails come from `i.ytimg.com` without the key and cost no quota.
- **MS-59 What the entry carries.** Beyond the common fields, every
  `.youtube` entry has `title` (the video's title as YouTube has it,
  before any filename sanitising), `duration` in seconds from the ISO
  8601 `contentDetails.duration` (0 for a live stream with no end; the
  field MS-80 names for posters), and a `youtube` object: `videoId`,
  `channelId`, `channelTitle`, `playlistId` when listed through a
  playlist, `captions` (the uploader provided caption tracks; automatic
  ones do not count), `embeddable` (the uploader allows playback off
  youtube.com, which a host that embeds checks) and `embedUrl`, the
  privacy-enhanced player page
  (`https://www.youtube-nocookie.com/embed/{id}`) for a host's own
  `<iframe>`, which sets no cookies until the viewer plays. The entry
  schema allows additional properties, so the fields travel through the
  API, the worker and `eureka-choose` unchanged; a host reads them from
  the chosen items. Nothing in the row reads them yet: the row shows the
  picture and the name, Expand opens the watch page in its own browsing
  context, and a player appears only where a host puts one. A row that
  plays the video in place after an explicit activation is the `embed`
  media kind proposed in 02 (HTML-66h), not built.

### 4.3 AT Protocol repository (`createAtprotoSource`)

One repository on the AT Protocol network (a Bluesky account, or any
account on any PDS) as a read-only source. The repo's own structure is
the folder model: a collection is a folder of records, and the blobs
the records carry sit under `blobs/`. Everything the driver reads is
public, so there is no key, no login and nothing to leak; the driver
speaks XRPC over `fetch`, no client library. The host that wants it is
a picker over somebody's posts and pictures, where the choice is a
record (its JSON, its `at://` URI) or a blob (an image, a video).

Against the checklist of §4.1: addressing is by `at://{did}/{collection}/{rkey}`
and by blob CID; path → item is direct (the path *is* the key); auth
is none; listing is `com.atproto.repo.listRecords` per collection and
`com.atproto.sync.listBlobs` for the blobs, both cursor-paged;
dimensions come free from the records that reference a blob
(`aspectRatio`), as Dropbox's `media_info` does; bytes are
`com.atproto.sync.getBlob`, `Range` forwarded; rate limits are the PDS's
(the reference implementation allows about 3 000 requests per five
minutes per IP, answered 429).

- **MS-90 Model and identity.** `createAtprotoSource({ identifier })`
  takes a handle (`alice.bsky.social`, with or without `@`) or a DID
  (`did:plc:…`, `did:web:…`). A handle is resolved the two ways the
  protocol defines, a `_atproto.{handle}` DNS TXT record then
  `https://{handle}/.well-known/atproto-did`; with `pds` given, the PDS's
  own `com.atproto.identity.resolveHandle` is asked instead. The DID
  document (`plc.directory` for `did:plc`, `/.well-known/did.json` for
  `did:web`) names the PDS (`#atproto_pds`), unless `pds` says so.
  `describeRepo` then lists the collections. All of that happens once,
  on the first request, and is reused for `cacheTtl`. The root lists
  one folder per collection, named by its NSID (`app.bsky.feed.post`),
  plus `blobs` (`blobs: false` leaves it out); `collections` is an
  allowlist of NSIDs or `prefix.*` patterns so a host shows only the
  lexicons it understands (`["app.bsky.feed.post", "app.bsky.actor.*"]`).
  The tree is those folders with `children: []`; nothing nests, a path
  with two slashes is 404, an unknown collection is 404. Every
  capability is `false` (MS-09) and the handler refuses mutations before
  the driver is asked; the driver throws 403 anyway.
- **MS-91 Entries.** A record lists as `{rkey}.json` in its collection:
  a record key is `[A-Za-z0-9._:~-]`, so it is its own filename and no
  renaming or deduplication is needed (unlike Drive, MS-40). The path
  is the key and stays stable; the *display* is `title`, the first line
  of the first human-readable string the record carries (`displayName`,
  `name`, `title`, `text`, `description`, in that order, cut at 120
  characters), absent when there is none (a like, a follow). `card` is
  the collection's NSID (MS-04f); a blob has none. `fileSize`
  is the length of the record's JSON (two-space indented, trailing
  newline), which is what `absoluteURL` serves and the zip writes;
  `editedOn`/`createdOn` are the record's `createdAt`, else the time a
  TID key encodes, else 0. `absolutePreviewURL` is the text-thumbnail
  route (`__thumb`, 02 HTML-66c), which renders the JSON. A blob lists as
  `blobs/{cid}.{ext}`, the extension from the MIME type the referencing
  record declares (`image/jpeg` → `.jpg`, `video/mp4` → `.mp4`; `.bin`
  when no listed record references it), `fileSize` from the reference's
  `size`, `dimensions` from the parent object's `aspectRatio` when the
  lexicon has one (Bluesky images and video; a ratio in lowest terms is
  fine, the row only reserves proportions, 04 LAY-51), `alt` from its
  `alt`, and times from the newest record that references it. By default
  `absoluteURL` is `{urlPrefix}/blobs/{cid}.{ext}` and the handler
  streams `getBlob` with `Range` forwarded (a PDS that ignores `Range`
  gets its whole blob sent as 200, which browsers accept); with
  `directBlobs: true` entries link straight to the PDS's `getBlob` URL
  and the server never proxies bytes, as `publicBaseUrl` does for S3.
  Previews of images are the blobs themselves; the `thumbnails` adapter
  (§6) renders them like any other file.
- **MS-92 Paging and cache.** `listRecords` is paged 100 at a time
  (the method's maximum), newest first as the PDS orders them, following
  the cursor in sequence up to `maxRecords` (default 5 000) per
  collection; `listBlobs` 1 000 at a time up to `maxBlobs` (default
  5 000). A collection's listing is cached `cacheTtl` (default five
  minutes: a feed changes by the minute, but a picker refreshes its
  listing on every navigation and a PDS answers 429 when pressed); the
  blob index, which joins `listBlobs` with every blob reference in the
  listed collections, is cached as long and reuses the collections'
  cached listings, so listing `blobs/` after the collections costs the
  `listBlobs` pages alone. A record past `maxRecords` is not listed but
  still opens: `open` asks `getRecord` for a key the listing lacks. With
  no mutations there is nothing to invalidate but time. Errors map as
  MS-08 asks: `RepoNotFound`, `RecordNotFound`, `BlobNotFound` and an
  unresolvable handle are 404; 429 and a taken-down, suspended or
  deactivated repo are 503; 5xx is 502; within the TTL a cached listing
  is served whatever the PDS says.
- **MS-93 What the entry carries.** Every entry has an `atproto`
  object: `did` and `cid` always; on a record `uri` (its `at://` URI),
  `collection` and `rkey`; on a blob `mimeType` (as declared by the
  record, `application/octet-stream` for an unreferenced one) and
  `refs`, the `at://` URIs of the listed records that reference it. The
  URI is there because it is the stable name a host stores and resolves
  later, which the path is not once the host shows a different
  allowlist; a host that embeds a post or fetches a blob by CID has what
  it needs without parsing the path. As with YouTube (MS-59) the fields
  travel through the API, the worker and `eureka-choose` unchanged.
  Nothing in the row reads them.

### 4.3.1 AT Protocol index (`createAtprotoIndexSource`)

One collection across many repositories as a read-only source: every
recipe, every post of a lexicon, whoever published it, with the newest
first. The protocol has no network-wide listing (a PDS lists its own
repositories and a relay streams events), so somebody has to have been
listening; the host names that index and the driver shapes what it
yields as folders. It is a separate driver from §4.3 because nothing
but the entries is shared: there is no repository to describe and, as
installed, no PDS to ask and no blob to serve. A host that wants the
pictures of indexed records turns on the route of MS-98.

- **MS-94 Model.** `createAtprotoIndexSource({ collection, index })`
  takes one NSID and an index. The root lists `recent`, the newest
  `recent` records (default 200) of every repository, and one folder per
  repository, named by its handle when the index gives one and by its
  DID otherwise (also when another repository already holds that
  handle); `recent: 0` leaves the first out. In a repository's folder a
  record is `{rkey}.json`, as in §4.3. In `recent` it is
  `{rkey}.{repository}.json`, because two repositories may hold the same
  key (`self`) and a listing's filenames are unique; the same record
  therefore has two paths, and a host that stores a choice stores its
  `at://` URI (MS-97). The tree is those folders with `children: []`;
  nothing nests. One source lists one collection: a host that wants two
  lexicons mounts two sources. Every capability is `false` (MS-09).
- **MS-95 The index.** `index` is a function, asked
  `{ collection, limit, cursor }` and answering
  `{ records, cursor }`, or the URL of an endpoint asked
  `GET {url}?collection=&limit=&cursor=` (parameters added to any the
  URL already has) with the same body. The body is the output of
  `com.atproto.repo.listRecords`, which is the protocol's own shape for
  "records of a collection": each row has `uri`, `cid` and `value`. A row
  MAY add what an index knows and a repository does not say: `handle`,
  `createdAt` or `indexedAt` (ISO 8601 or milliseconds), and `did` when
  the URI's authority is a handle. An index that answers in another
  shape is adapted with a function. The driver reads the index as data
  it does not trust for shape: a row is kept only when its URI is
  `at://{did}/{collection}/{rkey}` for the configured collection, the
  DID, the key and the content id are well formed and `value` is an
  object; a `handle` that is not a handle is ignored; anything else is
  dropped silently, as is a record already seen (pages may overlap). The
  entry's URI is rebuilt from the DID. What the index vouches for, the
  driver does not check: that the record exists, that the handle belongs
  to the DID. A host that names an index trusts it for both.
- **MS-96 Paging and cache.** The index is read newest first, `pageSize`
  rows a request (default 100), following the cursor up to `maxRecords`
  (default 5 000), and stops at a page with no cursor or no rows or a
  cursor it has seen before. An index can take seconds a page, so the
  first read publishes twice: `recent` answers as soon as `recent`
  records are in, while the root, the tree and the repositories' folders
  wait for the whole read; a host that opens on `recent` (01 CON-11a)
  shows its first listing after the first pages. The whole read is
  reused for `cacheTtl` (default five minutes); after that it is served
  as it is while it is read again, so only the first read makes anyone
  wait, and a read that fails leaves the last one in place. A failed
  first read is 502, 503 when the index answered 429, and the message
  never carries the index's own words (MS-08).
- **MS-97 Entries, and what is deliberately absent.** A record's entry
  is the one of MS-91: `title`, `card` (the NSID), the JSON as bytes and
  as a text thumbnail versioned by content id, times from the index's
  `createdAt`, then `indexedAt`, then the record's `createdAt`, then a
  TID key. Its `atproto` object carries `did`, `cid`, `uri`,
  `collection` and `rkey` as in MS-93, plus `handle` when the index gave
  one and `blobs`, the blob references the record makes (`cid`,
  `mimeType`, `size`, and `alt` and `aspectRatio` where the parent
  object has them), as data. A repository's folder entry carries
  `atproto.did` and `handle`. As installed, the driver fetches nothing
  but the index: it resolves no DID, asks no PDS and serves no blob, and
  a record the index did not yield does not open. In §4.3 the host names
  the one repository the server talks to; here the DIDs come from
  whoever published a record, and resolving one (`did:web` above all) or
  fetching a blob from the PDS its document names would have the server
  request an address a stranger chose. A host that wants a record's
  picture builds it from `blobs` against a service it trusts, draws it
  in a card (01 CON-12b), or turns on the route of MS-98.
- **MS-98 Pictures of indexed records (opt-in).** With `blobs: true`
  (or an object of the limits below) the source serves the pictures
  that indexed records reference, at
  `{urlPrefix}/blobs/{did}/{cid}.{ext}`, by fetching each from its
  repository's PDS. Without the option the driver MUST NOT make any of
  these requests, and installing the source never starts one: a blob is
  fetched when somebody asks for its URL and at no other time. With the
  route on, a reference the route will serve gains `url` in
  `atproto.blobs`, and a record's `absolutePreviewURL` is its first such
  picture (with that picture's `alt` as the entry's `alt`); a record
  with none keeps its text thumbnail. Because the addresses involved are
  chosen by whoever published a record, every one of these holds:
  1. *Only what the index named.* A URL opens only when a record in the
     current read of the index, in that repository, references that
     content id. Anything else is 404 and causes no outbound request, so
     a visitor cannot make the server fetch something of their choosing.
  2. *`did:plc` only.* The repository's server is read from its DID
     document in the PLC directory, the one address in the route that
     the host chooses (`plcDirectory`, default `https://plc.directory`).
     `did:web` is never resolved: resolving it means requesting a host
     name the publisher wrote. A blob of a `did:web` repository stays
     data. The document must be for the DID asked about; the PDS is
     remembered for `identityTtl` (default one hour).
  3. *Public https hosts only, at every hop.* The PDS endpoint, and
     every redirect from it (`getBlob` commonly answers 307 to a signed
     storage URL), must be `https` on the default port, without
     credentials, with a host name rather than an address literal, and
     every address that name resolves to must be on the public internet:
     not loopback, private, link-local (where cloud metadata services
     live), carrier-grade NAT, unique-local, multicast, documentation or
     reserved, in IPv4 or in any IPv6 form that carries an IPv4 address.
     The connection is made to the address that was checked, so a name
     cannot resolve one way for the check and another for the request.
     At most three redirects are followed, by hand, each one checked the
     same way. A hop that fails is refused before it is requested.
  4. *Pictures only, judged by their bytes.* A reference is offered only
     when its record declares JPEG, PNG, GIF, WebP or AVIF, and a
     response is served only when its first bytes are one of those,
     under that type, whatever the record or the PDS said. SVG is never
     served: it is a document that can run script on the origin serving
     it. Responses carry `X-Content-Type-Options: nosniff` and
     `Content-Security-Policy: default-src 'none'; sandbox`.
  5. *A size cap.* `maxBytes` (default 10 MB) bounds a picture. A
     reference whose record declares more is not offered; a response
     that declares more is refused unread; one that turns out longer is
     dropped at the cap.
  6. *Bounded work.* At most `concurrency` pictures are fetched at a
     time (default 4), one fetch serves every request for the same
     picture, a fetch has `timeoutMs` in all (default 20 s), a picture
     that could not be fetched is not asked for again for `retryAfter`
     (default one minute), and at most `cacheBytes` of pictures are kept
     in memory (default 32 MB).

  A picture is served `Cache-Control: private, max-age=31536000,
  immutable`, since a content id names its bytes, and honours `Range`.
  Failures are 502 (503 when the PDS answered 429, 404 when the PDS or
  the directory has no such blob or repository), and the message never
  says what was refused or why (MS-08); that goes to the log. Not
  checked: that the bytes hash to the content id.

  The guards do not remove what the route costs, which is why it is
  off until asked for (informative). The host pays for the bytes, and
  the grid's preview is the whole picture: the server does not resize
  it (§6 renders previews of files, and a record's file is its JSON).
  Pictures that strangers published are served from the
  host's own origin, so what they show is the host's to moderate. And
  every visitor's requests reach a PDS from one address: a PDS that
  limits requests by address (about 3 000 in five minutes on the large
  hosted ones) limits the whole site at once.

## 5. WebDAV (`createWebDavSource`)

One driver for every server that speaks RFC 4918: Nextcloud and ownCloud,
Synology and QNAP, Fastmail Files, Apache `mod_dav`, nginx, SabreDAV,
Box's and Dropbox's legacy WebDAV bridges. The protocol already has
folders, so there is no model to impose; the work is tolerance.

- **MS-60 Addressing.** The source is confined to one collection URL;
  paths are relative to it and hrefs outside it in a multistatus are
  dropped (MS-01). Collections are requested with a trailing slash, as
  servers expect. Dotfiles are hidden.
- **MS-61 Listing and tree.** `PROPFIND` with `Depth: 1` asking for
  `resourcetype`, `getcontentlength`, `getlastmodified`, `getetag`,
  `getcontenttype` and `displayname` is the listing of a directory and
  one level of the tree; a `Depth: 0` request is a stat. The parser
  ignores namespace prefixes (`D:`, `d:`, a default namespace) and reads
  the `200` propstat. No server gives image dimensions, so the 64 KB
  head probe of MS-23 applies, cached by ETag. Tree levels are cached
  `treeTtl` (30 s) and dropped by mutations.
- **MS-62 Mutations.** Upload is `PUT` into an existing collection (404
  before any byte when it is missing); create directory is `MKCOL`, with
  the server's 405 for "exists" accepted (MS-06); rename is `MOVE` with
  `Overwrite: F`, so a 412 is the 409 conflict; move and copy into
  another collection are `MOVE` and `COPY` the same way (MS-06a);
  delete is `DELETE`,
  which removes a collection and everything in it in one request.
- **MS-63 Auth.** Basic auth (a username and, on Nextcloud and friends,
  an app password rather than the account password) or a bearer token.
  A 401 or 403 on a mutation turns the source read-only (MS-09).
- **MS-64 Errors.** 405/409/412/423 map to 409, 507 stays 507 (quota),
  401/403 to 403, other 4xx to 400, 5xx to 502; the server's response
  body is reduced to one line of text in the message.
- **MS-65 Previews.** On a Nextcloud files URL
  (`/remote.php/dav/files/{user}/…`, detected, or `nextcloudPreviews`
  set) images, videos, PDFs, TIFF, PSD and HEIC preview through
  `index.php/core/preview` via the preview route (MS-04a), with JPEG
  renditions at 220/440/880 px; the ETag derives from the file's
  `getetag`. Other servers preview images as themselves.

## 6. Previews the server renders (`thumbnails`)

A source that cannot picture a file hands the row the original (MS-04a),
which for a TIFF, a HEIC or a 40 MB JPEG means a blank or a very slow
cell (02 HTML-66e, 04 LAY-51). The reference server can render those
pictures itself through an adapter the host installs. Off unless set.

- **MS-70 Opt-in adapter.** `createEurekaHandler({ thumbnails: {
  thumbnailer, ... } })` wraps every source with `withThumbnails`. A
  `Thumbnailer` is two functions: `accepts(filename)` says which files it
  can decode, and `render(file, jobs)` returns every requested `{ width,
  format }` rendition from one decode of the original on disk, `width`
  bounding the long edge and never enlarging. The server package carries
  no decoder of its own: Node has none, a pure-JS one would not survive a
  183 MB TIFF, and a native one is the host's choice (MS-75).
- **MS-71 Advertised, not rendered, at listing time.** A listing marks a
  file for server rendering only when the adapter accepts it, the file is
  not animated (02 HTML-66b), no source preview exists
  (`absolutePreviewURL` is the file), and its size sits within
  `minSourceBytes`..`maxSourceBytes` (default 0..512 MB). Such an entry
  gets `absolutePreviewURL` on the preview route and `renditions` at the
  configured widths (default 220, 440, 880 on the long edge) in each
  configured format, modern first (default WebP then JPEG, the last being
  the `<img>` fallback of 02 HTML-66a), widths never wider than the
  picture when `dimensions` are known. Listing costs nothing: no original
  is read for a file nobody looks at.
- **MS-72 One original, once, on first request.** The preview route
  (`__preview/{path}?w=&f=`) first asks the source for its own picture
  (MS-04a). Failing that, for a file the adapter accepts, it snaps `w` up
  to the nearest configured width, keys the renditions by source, path,
  size and `editedOn`, and serves from the cache directory (default
  `{tmpdir}/eureka-thumbnails`) when present. Otherwise it streams the
  original from the source to a temporary file, renders every width in
  every format from that one decode, writes them atomically, deletes the
  temporary file and serves the one asked for. Requests for the same
  original coalesce; at most `concurrency` (default 2) originals are
  decoded at once; fetching and decoding one original is bounded by
  `timeoutMs` (default 120 s); a failure is remembered for a minute so a
  broken file is not retried per row. The ETag is strong and derived from
  the key, width and format; `If-None-Match` answers 304. A changed file
  (new size or `editedOn`) gets a new key, so stale renditions are never
  served; the cache is not pruned by the server.
- **MS-73 What stays as it was.** Text files keep their SVG thumbnail
  (MS-04), animated media its original (02 HTML-66b), sources that
  picture files themselves (Drive, Nextcloud) their own renderings, and
  Level 0 markup is unchanged: the row simply receives an entry with a
  preview URL and renditions, as from any source (02 HTML-66a).
- **MS-74 Dimensions from the file head.** Every driver that probes image
  heads (S3, WebDAV, and Drive for files it has not measured, which is
  every image above about 50 MB, MS-51) reads width and height with
  `readImageDimensions`: formats whose size sits in the first bytes
  decode from the 64 KB probe; a TIFF whose directory lies past it costs
  one ranged read at the directory's offset (classic and BigTIFF, both
  byte orders); a JPEG whose frame header follows large APP segments is
  walked segment by segment, fetching more by range as needed, never more
  than 4 MB. A file with no `dimensions` after that is one the reader
  does not know, and the row falls back to a 4:3 box (04 LAY-51).
- **MS-75 Reference adapter.** `createSharpThumbnailer()` wraps `sharp`
  (libvips), an optional peer dependency the host installs; the function
  rejects with a plain message when it is missing. It accepts what the
  installed build decodes, read from `sharp.format` at start: the prebuilt
  binaries read TIFF, JPEG, PNG, WebP and AVIF, while HEIC/HEIF (HEVC),
  JPEG 2000 and JPEG XL need a libvips built with libde265, OpenJPEG or
  libjxl, and until the host installs one, or composes the ImageMagick
  adapter behind it (MS-78), such files list with their header dimensions
  as skeleton tiles (02 HTML-66e), never as a rendition that fails. It applies EXIF orientation, takes the first page of a
  multi-page file, and encodes at quality 80 by default. SVG and GIF are left out: a raster rendition
  would lose their animation, and the browser shows them well as they
  are. The CLI switches it on with `--thumbnails sharp` and takes
  `--thumbnail-cache DIR`, `--thumbnail-max-mb N` and
  `--thumbnail-min-kb N`; the demo reads `EUREKA_THUMBNAILS=sharp` with
  `EUREKA_THUMBNAIL_CACHE` and `EUREKA_THUMBNAIL_MIN_KB`.

### 6.1 More formats, more adapters (3.0)

MS-76, the composition of MS-77 and the ImageMagick adapter of MS-78 are
implemented; the rest is planned.

The adapter of MS-70 was shaped for one decoder. What follows widens it
to every picture a media library holds, in tiers of cost, and keeps the
two invariants: a listing never reads an original (MS-71), and an
original is read once (MS-72).

- **MS-76 Tier one, the decoder already installed.** `sharp` reads
  HEIC/HEIF, AVIF, JPEG XL, JPEG 2000 and multi-page TIFF when its libvips
  is built for them (MS-75), so these need no new adapter, only the rest
  of the contract: `browserDecodes`
  stays false for HEIC/HEIF, JPEG XL (Safari alone decodes it), JPEG 2000
  and TIFF, so a row without renditions is a skeleton tile (02 HTML-66e)
  and never an `<img>` of the original; AVIF stays true, every current
  browser decodes it. `readImageDimensions` learns their heads: ISO BMFF
  for HEIC and AVIF (the primary item's `ispe`, cropped by `clap` and
  turned by `irot`, since the coded size is padded: a 48×32 photo encodes
  as 64×64, which is all image-size reports), the JPEG XL codestream
  signature and `jxlc` box, the JP2 `ihdr` box. A multi-page file's page
  count is read from the TIFF directory chain (at most 64 links, each a
  ranged read) and carried as `pages`, a new optional entry field the row
  shows after the dimensions (`small.eureka__pages`, "3 pages") and in
  its description; the rendition is page one. The filesystem driver now
  probes heads the way the remote ones do, so every driver measures the
  same way. Fixtures: one of each, small, with a page count on the TIFF.
- **MS-77 Embedded previews: camera raw.** CR2, CR3, NEF, ARW, DNG, RAF
  and ORF are never demosaiced: every one carries a camera-made JPEG
  preview, and that is the picture. `createRawThumbnailer()` extracts it
  with `exiftool -b -PreviewImage` (fallback `-JpgFromRaw`, then
  `dcraw -e`), whichever the host has, and hands the JPEG to the next
  adapter for sizing. Adapters compose (implemented): `composeThumbnailers(a,
  b)` accepts what either accepts and renders with the first that does,
  judged by the extension, which the pipeline keeps on the temporary
  original; planned: an adapter MAY return a decoded intermediate for the
  next to size, so the raw adapter needs no encoder of its own. Dimensions come from the
  raw head where it is a TIFF (DNG, CR2, NEF, ARW, ORF: the largest
  image directory, since IFD0 is often the thumbnail), from the JPEG at
  byte 84 for RAF, and from the embedded preview for CR3. Media kind
  `raw` (MS-83).
- **MS-78 ImageMagick behind sharp.** `createMagickThumbnailer()` spawns
  `magick` (ImageMagick 7) or `convert` (6) for the formats the installed
  sharp cannot decode, HEIC first: it reads `-list format` once and
  accepts only coders marked readable, names the input `CODER:file[0]`
  so a file is never sniffed as another coder, applies `-auto-orient`,
  and writes every rendition from one decode (clones with `-write`).
  Composed behind sharp (`composeThumbnailers(sharp, magick)`, the CLI's
  `--thumbnails sharp,magick`, the demo's `EUREKA_THUMBNAILS`) it only
  sees what sharp declined. Planned on the same adapter: PSD and PSB
  through `[0]`, the flattened composite, and AI and EPS through
  Ghostscript, which treats them as PDF, so the PDF path of MS-80 applies
  and this adapter is only the renderer behind it; PSD dimensions are
  bytes 14..22 of the header; media kind `design` (MS-83).
- **MS-79 Animated WebP and APNG.** These are already animated media in
  the contract (02 HTML-66b); what was missing is detection. The probe
  sets `animated` from the WebP `VP8X` animation flag and from an APNG
  `acTL` chunk before the first `IDAT`, both within the 64 KB head. An
  animated file is never server-rendered (MS-71): a still rendition would
  lose the animation, and the row's paused `<canvas>` already costs no
  more than one frame.
- **MS-80 Posters for video and pages for documents.** Two adapters that
  render a frame rather than a file. `createFfmpegThumbnailer({ at })`
  takes one frame at `at` (a time in seconds or a fraction of the
  duration, default `0.1`) with `ffmpeg`, sizes it through the next
  adapter, and reads `duration` with `ffprobe`, a new optional entry
  field in seconds the row shows as `m:ss` in its description; the row
  already takes `poster` from `absolutePreviewURL` (02 HTML-66d). Video
  dimensions come from the head: the `tkhd` box of MP4 and MOV (one
  ranged read of the tail when `moov` is last), the EBML `PixelWidth`
  of WebM and MKV. `createPdfThumbnailer()` renders page one with
  `pdftoppm` (or libvips with poppler) and reads the page count from the
  `/Count` of the page tree, so a PDF row from a source with no preview
  of its own gets the same first-page image Drive and Nextcloud give
  (02 HTML-66d); the AI and EPS of MS-78 arrive here as PDF.
- **MS-81 Documents through a converter.** `createOfficeThumbnailer()`
  converts DOCX, XLSX, PPTX, ODT, ODS, ODP, RTF, Pages, Numbers and
  Keynote to PDF with LibreOffice headless, then renders page one through
  MS-80. Conversion is slow and memory-hungry, so it sits behind the same
  opt-in with its own budget: `documents: { maxSourceBytes, concurrency
  (default 1), timeoutMs (default 60 s) }`, a converter failure is
  remembered for an hour, and the PDF is cached beside the renditions so
  a width the client has not asked for yet costs no second conversion.
  EPUB skips the converter: the cover is the item the OPF manifest marks
  `cover-image`, read from the zip and sized through the next adapter.
  Media kind `document` (MS-83).
- **MS-82 Text and SVG, refined.** The text thumbnail (02 HTML-66c) MAY
  render Markdown as its headings and paragraphs and MAY colour source
  by token class; both come from the same `renderTextThumbnail` and stay
  one small SVG, the colours taken from the SVG's own scheme rules. SVG
  MAY be rasterised through the adapter when a source is marked
  `untrusted` (a shared bucket, an upload folder): `rasterizeSvg:
  'untrusted' | 'always' | 'never'` (default `untrusted`), after which a
  row shows a raster rendition and never the document, so an SVG from a
  stranger paints but runs nothing; an animated one keeps its badge, and
  Play loads the live `<object>` of 02 HTML-66b on demand, same-origin
  only.
- **MS-83 Media kinds grow.** `MediaKind` gains `raw`, `design`,
  `document` and `link`, so the filter's `type:` (07 STATE-10a) finds
  them and `other` is left to what nothing names: `raw` is the camera
  formats of MS-77; `design` is PSD, PSB, AI, EPS, Sketch, XD, Figma
  (`.fig`), InDesign and the Affinity suite; `document` is the office,
  ODF, Apple and EPUB formats of MS-81 (PDF keeps its own kind); `link`
  is MS-84. `filterExamples` offers each kind present in the listing.
  The icon sprite gains a glyph per kind.
- **MS-84 Web links.** A link is a file that names a URL: `.url` (an
  `[InternetShortcut]` section with `URL=`), `.webloc` (a plist with a
  `URL` key) and `.desktop` (`Type=Link`, `URL=`), or an entry a source
  exposes as one. The server parses the first 8 KB on first listing,
  caches by size and `editedOn`, and carries `link: { href, host }` on
  the entry; the client never parses or fetches the file. `href` is
  `http(s)` only: anything else lists as a plain file. Pictures, each
  opt-in under `thumbnails.links`: `favicons: true` has the server fetch
  the site's icon once per origin (the page's `<link rel="icon">` from
  its first 64 KB, else `/favicon.ico`), cached like a rendition for a
  day (a miss for a day too), sized to the configured widths on a
  padded tile, and served as `absolutePreviewURL` with `renditions`, so
  the row needs nothing new; without it, or on a miss, the row shows the
  link glyph. `inlinePreviews: true` lets Level 1+ tile views embed the
  page itself (02 HTML-66f). Privacy stance: the server fetches a
  third-party origin only for favicons, only when told to, with no
  cookies and no referrer, and the client fetches one only for an inline
  preview, only when told to, since that reveals the viewer's address to
  the site; neither is on by default. Expand opens `href` in a new
  browsing context with `rel="noopener noreferrer"`.

Deferred unless asked for: a ZIP's entry listing in the details; poster
renders for glTF, GLB, OBJ and STL; font specimens for TTF, OTF and WOFF
through `opentype.js` (cheap, and useful for a design library).

Order for 3.0: MS-76, MS-77, MS-80 video, MS-84, each its own commit
with spec, fixtures and a demo check; the rest follow.

## 7. Open items

- The tree's polling interval (`intervals.updateSourceTree`) re-fetches
  the root levels only; branches opened by hand are not refreshed.
- A browser/Worker build of the SigV4 signer (WebCrypto instead of
  `node:crypto`) so a host-supplied API client (07 STATE-51) can talk to
  a bucket directly with scoped, short-lived STS credentials; the
  `thumbnails: "client"` path already covers previews in that setup.
- Live verification of §5 against a Nextcloud or Synology instance, and of
  §3.2 against MinIO (R2 and AWS done). §4 was run
  against a real folder (service account, read-only share): listing,
  tree, previews, ranges, 403. Drive never pictures images above about
  50 MB (four NASA TIFFs, checked against the API three hours after
  upload): they get header dimensions (MS-74) and, with the adapter on,
  server renditions (§6).
- Drive change notifications (`changes.list`) to refresh listings; today
  the 30 s cache and mutations are the only refresh.
- Google Cloud Storage lacks `DeleteObjects`: fall back per key when the
  provider answers 400/501.
- The `embed` media kind (02 HTML-66h, proposed): a row for hosted video
  that plays in place after activation, with a PeerTube driver beside
  the YouTube one (§4.2) to prove the kind is not YouTube-shaped. Until
  then a hosted video is a `.youtube` pseudo-file whose picture is the
  row and whose player is the host's.
