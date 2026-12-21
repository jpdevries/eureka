# @markuptips/eureka-server

Reference implementation of the Eureka REST API (`spec/api/openapi.yaml`)
over directories on disk, an S3-compatible bucket, a Google Drive
folder or a WebDAV collection (spec 11, media sources), plus the Level 0 form protocol (`spec/03`) with a pluggable page
renderer. Plain `node:http`; no framework, no cloud SDK.

```bash
eureka-server --root ./media --name filesystem --port 3000 --base-path / --static ./public
# with server-rendered previews for TIFF and large JPEGs (needs `npm install sharp`; spec 11 §6)
eureka-server --root ./media --thumbnails sharp --thumbnail-cache ./.thumbnails --thumbnail-min-kb 512
# and HEIC through ImageMagick (`magick` on PATH) for the formats the prebuilt sharp cannot decode
eureka-server --root ./media --thumbnails sharp,magick --thumbnail-cache ./.thumbnails
```

For a page on another origin (a front end on its own host), name the
origins that may read the server and say how browsers reach it (spec 11
MS-09b, MS-09c):

```bash
eureka-server --root ./media --allow-origin https://app.example.com --public-url https://media.example.com
```

`--allow-origin` takes a comma-separated list, or `*`, and puts the CORS
headers on every response, the file bytes included; `--public-url` makes
the URLs in listings absolute. `createEurekaHandler` and `startServer`
take the same as `allowOrigin` and `publicUrl`. Neither is a sign-in.

An S3-compatible bucket (AWS S3, Cloudflare R2, MinIO, Backblaze B2,
DigitalOcean Spaces, Wasabi, Tigris, …) as a source, alone or beside
directories, with the credentials in the usual AWS variables:

```bash
AWS_ACCESS_KEY_ID=… AWS_SECRET_ACCESS_KEY=… \
eureka-server --s3-bucket media --s3-region auto \
  --s3-endpoint https://ACCOUNT.r2.cloudflarestorage.com \
  --s3-prefix library --s3-public-url https://cdn.example.com --render --enhance
```

`--s3-endpoint` (or `AWS_ENDPOINT_URL_S3`) is what makes it talk to a
non-AWS provider; path-style addressing is the default there (`--s3-path-style`
forces it for AWS). `--s3-prefix` confines the source to a "folder" of the
bucket. `--s3-public-url` makes entries link to a public bucket or CDN so the
server never proxies bytes; without it the server streams objects at
`/sources/{name}/{path}`, honouring `Range`. `--s3-no-probe` skips the 64 KB
head read per image that provides `dimensions` and `animated`. `--s3-name`
names the source (default: the bucket).

Programmatic:

```ts
import { createFilesystemSource, startServer } from '@markuptips/eureka-server';

await startServer({
  sources: [createFilesystemSource({ id: 0, name: 'filesystem', root: './media' })],
  basePath: '/assets/components/eureka/',
  renderPage: async (ctx) => renderEurekaForm(ctx), // the HTML layer, Phase 3
  staticDir: './public',
  port: 3001
});
```

- `createFilesystemSource` implements `MediaSource`: tree, listing with image
  dimensions, upload, create, rename, delete, zip, and file serving. Paths
  are confined to the root; dotfiles are hidden; URLs are percent-encoded.
- `createS3Source({ bucket, region, endpoint, prefix, credentials, publicBaseUrl, probe })`
  implements the same interface over ListObjectsV2 / Get / Put / Copy /
  Delete with a built-in Signature Version 4 signer (`S3Client`, ~150 lines,
  `node:crypto` and `fetch`). Directories are key prefixes; an empty folder
  is a zero-byte `{path}/` marker object; rename is copy + delete; the folder
  tree comes from one key scan, cached for `treeTtl` (30 s) and dropped on
  every mutation; `dimensions` and `animated` come from the first 64 KB of
  each image, once per ETag. See `spec/11-media-sources.md` for the model
  and what it costs.
- `createGoogleDriveSource({ getToken, rootFolderId | driveId, readOnly, permanentDelete })`
  browses a Drive folder or shared drive through the Drive v3 REST API with
  `createServiceAccountToken` (RS256 JWT, `node:crypto`) or
  `createRefreshTokenProvider`; no Google client library. Drive's ids and
  duplicate names become a path model (later duplicates get ` (2)`, a `/`
  in a name shows as `∕`), Docs/Sheets/Slides appear as `.gdoc`/`.gsheet`/
  `.gslides` and export as PDF when opened, shortcuts show their target,
  rename is a metadata patch, delete goes to the trash, uploads over a
  same-named file replace its bytes. CLI: `--gdrive-folder <id|root>` or
  `--gdrive-drive <id>`, `--gdrive-name`, `--gdrive-read-only`, credentials
  from `GOOGLE_APPLICATION_CREDENTIALS` (service-account JSON),
  `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_PRIVATE_KEY`, or `GOOGLE_CLIENT_ID`
  + `GOOGLE_CLIENT_SECRET` + `GOOGLE_REFRESH_TOKEN`. Drive's own thumbnails
  (TIFF, video, PDF, documents) are served at
  `/sources/{name}/__preview/{path}?w=` with renditions at 220/440/880 px
  for `srcset`, so rows never load the original. Tested against
  `test/fake-gdrive.ts`, which verifies the JWT's signature.
- `createWebDavSource({ url, username, password | token, readOnly, probe, nextcloudPreviews })`
  browses any WebDAV collection (Nextcloud, ownCloud, Synology, Fastmail
  Files, Apache mod_dav, …): `PROPFIND Depth: 1` is the listing and one
  tree level, `MOVE` is rename, `DELETE` removes a folder whole, `Range`
  is native; the multistatus parser ignores namespace prefixes. On a
  Nextcloud files URL, thumbnails come from its preview endpoint through
  the preview route. CLI: `--webdav-url`, `--webdav-name`,
  `--webdav-read-only`, credentials from `WEBDAV_USERNAME` +
  `WEBDAV_PASSWORD` (an app password) or `WEBDAV_TOKEN`. Tested against
  `test/fake-webdav.ts`.
- `createYouTubeSource({ channelId, apiKey })` lists a YouTube channel read-only through the Data API v3 (spec 11
  §4.2): its playlists as folders, its uploads at the root, each video a `.youtube` pseudo-file whose `absoluteURL` is
  the watch page, with `title`, `duration` and a `youtube` object (`videoId`, `captions`, `embeddable`, `embedUrl`)
  for a host that renders its own player. Thumbnails come from `i.ytimg.com` through the preview route with 16:9
  renditions for `srcset`; the key stays on the server. One quota unit per 50 videos, listings cached fifteen
  minutes. CLI: `--youtube-channel <UC…|@handle>` with `YOUTUBE_API_KEY`, `--youtube-name`, `--youtube-no-playlists`.
  Tested against `test/fake-youtube.ts`.
- `createAtprotoIndexSource({ collection, index })` lists one AT Protocol collection across repositories (spec 11
  §4.3.1): `recent/` with the newest records of everybody, and one folder per repository, named by handle or DID. The
  protocol has no network-wide listing, so you name the index: the URL of an endpoint that answers
  `GET ?collection=&limit=&cursor=` with the body of `com.atproto.repo.listRecords` (`{ records: [{ uri, cid, value }],
  cursor }`, rows may add `handle` and `createdAt`), or a function for any other shape:
  `index: async ({ collection, limit, cursor }) => ({ records, cursor })`. On the CLI:
  `--atproto-index <url> --atproto-index-collection <nsid>` (`--atproto-index-name`, `--atproto-index-recent`). It
  reads the index and nothing else: no DID is resolved and no blob is served, since those addresses come from whoever
  published a record; entries carry the record's blob references as data (`atproto.blobs`).
  `blobs: true` (`--atproto-index-blobs`) turns on a guarded route for the pictures those records reference (MS-98):
  each is served at `{urlPrefix}/blobs/{did}/{cid}.{ext}`, its reference gains `url`, and a record's preview becomes
  its first picture. The server then fetches from servers that strangers chose, so the route is off until you ask for
  it and holds to this: only a blob an indexed record names; `did:plc` only, through the PLC directory (never
  `did:web`); `https` hosts whose every address is public, checked at each redirect and connected to as checked; JPEG,
  PNG, GIF, WebP or AVIF by their bytes (never SVG); 10 MB a picture (`blobs: { maxBytes }`). What the guards do not
  remove: you pay for the bytes and serve them unresized, pictures strangers published come from your origin, and
  every visitor's requests reach a PDS from your one address, so its rate limit is the whole site's.
- `createAtprotoSource({ identifier })` lists one AT Protocol repository (a Bluesky account, or any account on any
  PDS) read-only and without a key (spec 11 §4.3): its collections as folders of `{rkey}.json` records, its blobs under
  `blobs/` as `{cid}.{ext}` with the type, alt text and proportions their records declare. `identifier` is a handle or a
  DID; the PDS is discovered from the DID document unless `pds` is given; `collections` allowlists NSIDs or `prefix.*`.
  Every entry carries an `atproto` object (`did`, `cid`, the record's `uri`, a blob's `mimeType` and `refs`). Listings
  page through the cursor and are cached five minutes. The fake PDS the tests run against is `test/fake-pds.ts`.
- All four sources take `accept: ['.csv', 'text/csv']` (extensions, types or families such as `image/*`) to take
  only those files on upload (11 MS-09a): it is listed with the source, written to the upload input's `accept` so
  the picker offers them, and enforced with 415 before anything of that request is stored. A Level 0 upload the
  server refuses comes back as the page with the message in a focused alert at the same status, not as JSON
  (03 NOJS-35).
- Image dimensions never go through `image-size`'s ICNS, JPEG XL or HEIF parsers, which crafted bytes can keep
  looping (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq): HEIF and AVIF have their own parser, the other two get no
  dimensions.
- All four sources take `readOnly: true` (or `capabilities: { delete: false, … }`),
  listed with the source so clients drop the controls (spec 01 CON-04);
  the handler answers 403 to anything a source does not allow. The S3
  source also turns read-only by itself after the bucket's first 403.
- `createEurekaHandler` is a `(req, res) => Promise<boolean>` you can mount
  in any Node server. It owns `{basePath}/media/...`, `/sources/{name}/...`,
  and, when `renderPage` is given, `GET`/`POST {basePath}`. Trees are
  returned `treeDepth` levels at a time (default 3; `?depth=` and
  `?tree={cd}` fetch more, spec 11 MS-43) and the rendered page always
  carries the branch to the current directory.
- Errors are JSON `{ error }` with 4xx/5xx status codes.
- `createDefaultRenderer({ enhance })` renders the Level 0 page in the
  request locale (`?ln=` or `Accept-Language`) from the catalogs in
  `@markuptips/eureka-core/i18n`, embeds a non-English catalog for the element and
  sets `lang` on the element host (spec 09 I18N-12). `cssAssets()`,
  `elementAssets()` and `i18nAssets()` give the asset paths to serve
  (`/assets/css/eureka.css`, `/assets/js/eureka-browser.js`,
  `/assets/i18n/{lang}.json`); the CLI's `--render` and `--enhance` use them.

## Inside your own page

`createDefaultRenderer` gives a whole document. A host with a layout of its own (a header, navigation, a skip
link) renders the Level 0 form as a fragment from its own `renderPage` and puts it where it belongs:

```ts
import { createEurekaHandler, createFilesystemSource, renderFragment } from '@markuptips/eureka-server';

const handle = createEurekaHandler({
  sources: [createFilesystemSource({ id: 0, name: 'filesystem', root: './media' })],
  basePath: '/admin/media/',
  renderPage: (ctx) => myLayout({
    title: 'Media',
    stylesheets: ['/static/eureka/css/eureka.css'],      // cssAssets(): the stylesheet and the icon sprite
    scripts: ['/static/eureka/js/eureka-browser.js'],   // elementAssets(), when enhancing
    main: renderFragment(ctx, { enhance: true, assetsBasePath: '/static/eureka/' })
  })
});
```

`renderFragment(ctx, options)` returns `<div class="eureka-root">` around the `<form>` of spec 03 (NOJS-01), or
with `enhance` around the form inside `<eureka-browser>` with its `api`, `assets` and `lang` attributes set (add
more through `elementAttributes`). The root is what the stylesheet lays out from (its font, box sizing, container and
colours), so the fragment needs nothing on the host's `<body>`; `root: 'eureka-root--fill'` adds the class that gives
the wide frame a bounded height to scroll inside, and `root: false` leaves the wrapper to the host. `assetsBasePath`
is where the icon sprite is served (default `/assets/`); `catalog` overrides where translations come from. The host
adds the stylesheet and, when enhancing, the element bundle. To keep the default document but give its `<main>` an
id for a skip link, pass `mainId` to `createDefaultRenderer`; when the host serves the bundle itself and names it in
`scripts`, pass `elementScript: false` (or the same path) so no second tag is added. The default document no longer
puts 2.0's `modal-section` class on `<body>`; the 3.0 stylesheet never read it.

The Level 0 form posts `multipart/form-data`, since it carries uploads. The handler also reads an
`application/x-www-form-urlencoded` body on that route (a test client, or a host's own form without files), so a
navigate or choose posted either way is recognised.

`test/server.test.ts` is the contract test: it validates every response
against the spec schemas and exercises the no-JS protocol.
`test/s3-source.test.ts` runs the same contract over `test/fake-s3.ts`, an
in-memory S3 that re-derives every request's SigV4 signature from what it
received, plus the signer's known-answer tests from the S3 developer guide.
