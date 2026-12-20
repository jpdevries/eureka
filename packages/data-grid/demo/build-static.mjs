#!/usr/bin/env node
// Writes the demo as static files for the GitHub Pages site: the same pages the demo server renders, with the rows
// inline and the bundle beside them, so everything but the no-JS baseline (which needs a server to re-render) works
// from a plain file host. Each page is a directory with an index.html, so the query-string links the table and the
// element build (`?sort=amount`, `?g=country`) resolve to the page itself.
//
//   node demo/build-static.mjs [--out dist-static]        (after `npm run build` in this package)
//
// apps/demo's static build calls `buildStatic()` and places the result at data-grid/ next to the Eureka demo.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { page, twoPage } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '..');

/** The pages: a directory name, the variant and the knobs baked into the HTML (attributes, not the URL). */
const PAGES = [
  ['table', 'table', '', 'Table mode'],
  ['grid', 'grid', '', 'Grid mode'],
  ['frame', 'grid', 'frame=1&size=250', 'Frame layout'],
  ['redacted', 'grid', 'redacted=1', 'A redacted column'],
  ['tanstack', 'table', 'engine=tanstack', 'The TanStack engine'],
  ['japanese', 'grid', 'ja=1', 'Japanese names'],
  ['cells', 'grid', 'cells=1', 'Link, date-time and action cells'],
  ['select', 'grid', 'select=1&cells=1', 'A selection column'],
  ['detail', 'grid', 'detail=1&cells=1', 'Detail rows'],
  ['panel', 'grid', 'layout=panel&cells=1&frame=1&size=250', 'Filters in a side panel']
];

export function buildStatic(out = path.join(pkg, 'dist-static')) {
  const dist = path.join(pkg, 'dist');
  if (!fs.existsSync(path.join(dist, 'a11y-table.js'))) throw new Error(`missing ${path.join(dist, 'a11y-table.js')}; run \`npm run build\` in packages/data-grid first`);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  // the bundle, its chunks and maps, and the stylesheet, at the root of the static demo
  for (const f of fs.readdirSync(dist)) if (/^(a11y-table\.(js|js\.map|css)|chunk-.*\.(js|js\.map))$/.test(f)) fs.copyFileSync(path.join(dist, f), path.join(out, f));
  fs.copyFileSync(path.join(here, 'demo.css'), path.join(out, 'demo.css'));
  const nav = (current) => PAGES.map(([dir, , , label]) => [label, `../${dir}/`, dir === current]);
  for (const [dir, variant, knobs, title] of PAGES) {
    const html = page({ pathname: '', params: new URLSearchParams(knobs), variant, assets: '../', nav: [['All demos', '../', false], ...nav(dir)], title });
    fs.mkdirSync(path.join(out, dir), { recursive: true });
    fs.writeFileSync(path.join(out, dir, 'index.html'), html);
  }
  fs.mkdirSync(path.join(out, 'action'), { recursive: true });
  fs.writeFileSync(path.join(out, 'action', 'index.html'), actionPage());
  fs.mkdirSync(path.join(out, 'two'), { recursive: true });
  fs.writeFileSync(path.join(out, 'two', 'index.html'), twoPage({ pathname: '', params: new URLSearchParams('n=120'), assets: '../' }));
  fs.writeFileSync(path.join(out, 'index.html'), landing());
  return out;
}

/** Where the static site's action forms go: a page that shows the query string a real host would have received as a POST. */
function actionPage() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Action received · a11y-table</title>
<link rel="stylesheet" href="../demo.css">
</head>
<body>
<main>
<h1>Action received</h1>
<p>On this static host the action forms use <code>GET</code>, so what a real host would receive as a <code>POST</code> body is in the query string:</p>
<dl id="fields"></dl>
<p><a href="../cells/">Back to the table</a></p>
<script>document.getElementById('fields').innerHTML = [...new URLSearchParams(location.search)].map(([k, v]) => '<dt>' + k.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) + '</dt><dd>' + v.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]) + '</dd>').join('');</script>
</main>
</body>
</html>
`;
}

function landing() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>a11y-table · the Eureka data grid</title>
<link rel="stylesheet" href="a11y-table.css">
<link rel="stylesheet" href="demo.css">
<style>main{max-width:48rem;margin:2rem auto;padding:0 1rem;line-height:1.5}li{margin-block:.5rem}</style>
</head>
<body>
<main>
<h1><code>&lt;a11y-table&gt;</code>: the Eureka data grid</h1>
<p>An accessible, progressively enhanced data grid from <a href="https://www.npmjs.com/package/@markuptips/eureka-data-grid"><code>@markuptips/eureka-data-grid</code></a>. A server renders a plain <code>&lt;table&gt;</code> with links and forms; the element enhances it in place. On this static host the pages below carry 1,000 generated rows inline; the no-JS baseline and the server-side paging mode need the package's demo server (<code>npm start</code> in <code>packages/data-grid</code>).</p>
<ul>
<li><a href="table/">Table mode</a>: sort, filter, facets, grouping and paging without a round trip, announced through a live region. Try <a href="table/?g=country&amp;g=status&amp;sort=amount&amp;dir=descending">grouped by country, then status, by amount total</a> or <a href="table/?f.status=active&amp;f.amount=100..5000">active customers with an amount from 100 to 5,000</a>.</li>
<li><a href="grid/">Grid mode</a>: a WAI-ARIA grid with one tab stop, arrow keys between cells, Enter or F2 to edit, Space to select. Grouped, it is a <a href="grid/?g=country&amp;g=status&amp;sort=amount&amp;dir=descending">treegrid</a>: Right Arrow opens a group, Left Arrow closes it or climbs to it.</li>
<li><a href="frame/">Frame layout</a>: the filter and the pagination stay on screen and the table scrolls between them, with 250 rows per page.</li>
<li><a href="redacted/">A redacted column</a>: the account number stays on the server; the cells show “Ending 1234” and nothing can sort, search, group, facet or edit it.</li>
<li><a href="japanese/">Japanese names</a>: kanji with the kana reading as ruby, <a href="japanese/?sort=name_ja">sorted by the reading</a> rather than by code point, searched by the hidden reading (try <a href="japanese/?q=やまだ">やまだ</a> or <a href="japanese/?q=yamada">yamada</a>), <a href="japanese/?g=name_ja&amp;sort=name_ja">grouped by name</a>, every cell in its own <code>lang</code>.</li>
<li><a href="cells/">Link, date-time and action cells</a>: an order number that links to its order, the last order shown in Los Angeles time as a <code>&lt;time&gt;</code> and filtered by a date-time range, and each row's actions as small forms that work without script. In grid mode, Enter on an actions cell reaches its buttons and the arrow keys move between them.</li>
<li><a href="select/">A selection column</a>: a checkbox in every row that belongs to the “Archive selected” form after the table, so a bulk action submits the chosen rows without script; enhanced, Space checks the row and a row selected then filtered out is still submitted.</li>
<li><a href="detail/">Detail rows</a>: a toggle in each row's first cell shows a few more fields and a short history under the row; in grid mode Down Arrow moves into them. Without script the toggle is a link and the URL names the shown rows.</li>
<li><a href="panel/">Filters in a side panel</a>: the head beside the table in the frame, collapsible with a toggle; the state travels in the URL without script and is remembered with it.</li>
<li><a href="two/">Two grids on one page</a>: each with a <code>name</code>, so control ids and query parameters stay apart in one URL.</li>
<li><a href="tanstack/">The TanStack engine</a>: the same page with <code>engine="tanstack"</code>, which loads <code>@tanstack/table-core</code> as its own chunk. The <a href="https://github.com/markuptips/eureka/blob/main/packages/data-grid/FINDINGS.md">findings</a> compare the two engines.</li>
</ul>
<p><a href="../">The Eureka media browser demo</a> · <a href="https://github.com/markuptips/eureka/tree/main/packages/data-grid#readme">Documentation</a> · <a href="https://github.com/markuptips/eureka">Source</a></p>
</main>
</body>
</html>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2);
  const out = buildStatic(argv.includes('--out') ? path.resolve(argv[argv.indexOf('--out') + 1]) : undefined);
  const n = fs.readdirSync(out).length;
  console.log(`static data-grid demo in ${path.relative(process.cwd(), out) || '.'}: ${PAGES.length} pages, ${n} entries`);
}
