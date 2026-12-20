# Eureka demo site

**Live:** [markuptips.github.io/eureka](https://markuptips.github.io/eureka/), the static build described below
(client-only, no server). The full site with the server-rendered pages runs locally.

The pages behind the plan's "demo site": the reference server from
`@markuptips/eureka-server` serving generated sample media, with one page per
way of using Eureka 3.

```bash
npm install
npm run build          # packages (tsc, esbuild bundles) and the React demo bundle
npm run demo           # http://127.0.0.1:3100/
```

Or from this directory: `npm run build && npm start [-- --port 3100]`.

| Page | What it shows |
|---|---|
| `/` | Landing page: the three levels, install snippets |
| `/browser/` | Server-rendered Level 0 form wrapped in `<eureka-browser>` and enhanced by the bundle. Works with JavaScript disabled (`?path=photos` navigates; the form posts back). |
| `/client.html` | An empty `<eureka-browser api="/browser/">` that fetches everything itself |
| `/react.html` | `@markuptips/eureka-react`: `<EurekaBrowser>` with a side panel driven by `useEurekaState`, the element's methods, and prop changes that restart the instance |
| `/embed.html` | The editor pattern: the browser inside a host `<dialog>`, inserting what was chosen |

The REST API is at `/browser/media/` (two sources: `library`, the
generated media, and `uploads`, empty at first). Files are served under
`/sources/{name}/`.

## Sample media

`scripts/seed-media.mjs` writes `apps/demo/media/` (gitignored) on first
start: SVG "photos" in several aspect ratios, logos, a Markdown file, a
JSON file, a small PDF and a short WAV clip. It is deterministic. Use
`npm run seed -- --force` to regenerate after experimenting.

## Static demo (GitHub Pages)

`npm run build:static` (after `npm run build` at the repo root) writes
`dist-static/`, a version of the client-only page that needs no server, so
it can be hosted on GitHub Pages. `.github/workflows/pages.yml` builds and
publishes it on every push to `main`.

- At build time `scripts/build-static.mjs` seeds fresh sample media, runs
  `@markuptips/eureka-server` over it, and records every directory listing and
  every file it serves (`demo-data.json`, `files/`). The library is the
  real server's output: dimensions, previews and all.
- In the browser `static/sw.js`, a service worker, answers the Eureka API
  (`{base}api/media/`) and the media URLs (`{base}sources/`) from that
  snapshot. Upload, rename, delete, new folder and zip download work.
  Changes are kept in the visitor's Cache Storage until they press "Reset
  the library" or a build ships a different library.
- Sources: `library` (writable) and `gallery`, a read-only view of the
  photos that shows a browse-only source.
- `data-grid/`: the `<a11y-table>` demo pages from `@markuptips/eureka-data-grid`
  (table mode, grid mode, the frame layout, a redacted column, the TanStack
  engine), written by that package's `demo/build-static.mjs` with the rows
  inline, and linked from the navigation.

What it cannot show is the server-rendered page and the no-JavaScript form
protocol; those need `server.mjs`. Preview locally by serving the build
with any static server, for example
`python3 -m http.server 3105 --bind 127.0.0.1 --directory apps/demo/dist-static`
(the `pages-static` preview in `.claude/launch.json`). Serve `dist-static`
itself, never `apps/demo`: that folder also holds the gitignored `.env*`
files and service-account key, and a static server would list them.

## Files

- `server.mjs` the site: static pages, the handler, the page renderer for `/browser/`
- `build.mjs` esbuild for `src/react-demo.tsx` → `public/assets/js/react-demo.js` (gitignored), with the workspace packages aliased to their sources
- `public/` the pages and `assets/demo.css`
- `static/` the static demo's page and service worker; `scripts/build-static.mjs` builds it
