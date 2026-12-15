#!/usr/bin/env node
// The demo and fixture server: renders the no-JS page from the dataset with the shared render functions, serves the
// bundle, and answers /rows.json for the server-side pagination mode. No dependencies. `page()` and `index()` are
// exported for build-static.mjs, which writes the same pages as files for the GitHub Pages site.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ACCOUNT_COLUMN, CELL_COLUMNS, COLUMNS, JA_COLUMNS, generateRows, isQueryParam, parseQuery, queryParams, redactRows, withAccounts, withCells, withJapanese } from '../dist/data.js';
import { renderFilterForm, renderPagination, renderPanel, renderTable, renderViewBlock, linkTo, esc } from '../dist/render.js';
import { VanillaEngine } from '../dist/engine-vanilla.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const PORT = Number(arg('port', process.env.PORT ?? 3177));
const DEFAULT_ROWS = Number(arg('rows', 1000));
const MAX_ROWS = 300000; // the continuous scroll (windowing=src) is for datasets this size

const datasets = new Map();
/**
 * The rows and a server-side engine over them; with `redacted`, the account column whose values stay here; with `ja`,
 * the Japanese name columns (kanji with a kana reading as ruby, the hidden reading it sorts by, the romanised form);
 * with `cells`, the typed cells (an order link, a Los Angeles date-time, the row's actions), whose forms go to
 * `cells.action` by `cells.method`.
 */
export function dataset(n, redacted, ja = false, cells = null, detail = false) {
  const key = `${n}:${redacted ? 'redacted' : ''}:${ja ? 'ja' : ''}:${cells ? cells.method + ' ' + cells.action + (cells.short ? ' short' : '') + (cells.linksOnly ? ' links' : '') : ''}:${detail ? 'detail' : ''}`;
  let d = datasets.get(key);
  if (!d) {
    let columns = ja ? [COLUMNS[0], ...JA_COLUMNS, ...COLUMNS.slice(1)] : [...COLUMNS];
    // with `dates=short` the date-time column shows the date alone and keeps the full form in the cell (GRID-51a)
    if (cells) columns = [CELL_COLUMNS[0], ...columns, ...CELL_COLUMNS.slice(1).filter((c) => !(cells.linksOnly && c.type === 'actions')).map((c) => (c.type === 'datetime' && cells.short ? { ...c, format: { dateStyle: 'medium' } } : c))];
    if (redacted) columns = [...columns, ACCOUNT_COLUMN];
    let rows = generateRows(n);
    if (ja) rows = withJapanese(rows);
    if (cells) rows = withCells(rows, cells);
    if (redacted) rows = withAccounts(rows);
    if (detail) rows = withDetails(rows);
    const engine = new VanillaEngine(); engine.setData(rows, columns);
    d = { rows, columns, engine }; datasets.set(key, d);
  }
  return d;
}
/** The detail rows knob (`detail=1`): every row carries a detail, a few more fields and a short history as markup, shown under the row on demand. */
const withDetails = (rows) => rows.map((r) => ({ ...r, detail: `<dl class="demo-detail"><dt>Email</dt><dd><a href="mailto:${esc(r.cells.email)}">${esc(r.cells.email)}</a></dd><dt>Based in</dt><dd>${esc(r.cells.city)}, ${esc(r.cells.country)}</dd><dt>Orders</dt><dd>${esc(r.cells.orders)} orders, ${esc(r.cells.amount)} in total</dd><dt>History</dt><dd>Joined ${esc(r.cells.joined)}; status ${esc(r.cells.status)}.</dd></dl>` }));
const hasDetails = (params) => params.get('detail') === '1';
const sizeOf = (params) => Math.min(MAX_ROWS, Math.max(1, Number(params.get('n')) || DEFAULT_ROWS));
const isRedacted = (params) => params.get('redacted') === '1';
const isJapanese = (params) => params.get('ja') === '1';
/** The typed cells knob. On the server the action forms POST to /actions/; on the static site they GET a page that shows what arrived. */
const cellsOf = (params, assets = '/') => (['1', 'links'].includes(params.get('cells')) ? { ...(assets === '/' ? { action: '/actions/', method: 'post' } : { action: '../action/', method: 'get' }), ...(params.get('dates') === 'short' ? { short: true } : {}), ...(params.get('cells') === 'links' ? { linksOnly: true } : {}) } : null); // `cells=links`: the link and date-time columns without the actions column, a link-only listing

/**
 * The selection column knob: a checkbox per row, named `id`, belonging to the "Archive selected" form after the table,
 * each named after the order (with `cells`) or the customer. On the server the form POSTs to /bulk/; on the static
 * site it GETs the page that shows what arrived.
 */
const selectOf = (params, cells) => (params.get('select') === '1' ? { name: 'id', form: 'demo-bulk', context: cells ? 'order' : 'name' } : null);
const bulkForm = (assets = '/') => `<form id="demo-bulk" class="demo-bulk" method="${assets === '/' ? 'post' : 'get'}" action="${assets === '/' ? '/bulk/' : '../action/'}"><button type="submit">Archive selected</button> <small>The checked rows' ids travel with this form, with or without script.</small></form>`;
/** Params outside the query protocol that every link and form keeps: the demo's own knobs. */
const KNOBS = ['n', 'engine', 'source', 'cv', 'step', 'frame', 'facets', 'redacted', 'ja', 'cells', 'newtabs', 'windowing', 'select', 'detail', 'layout', 'dates', 'toggle', 'rows', 'fail', 'sizes', 'actions', 'ph', 'menu', 'view', 'hydrate'];
/** `sizes=10,20,all`: the host's own "Rows per page" options, for the form and the element alike. */
const sizesOf = (params) => params.get('sizes') ? params.get('sizes').split(',').map((s) => (s.trim() === 'all' ? 0 : Number(s))).filter((n) => Number.isInteger(n) && n >= 0) : undefined;
function keepParams(params) { const k = new URLSearchParams(); for (const key of KNOBS) if (params.has(key)) k.set(key, params.get(key)); return k; }

const INTRO = {
  baseline: 'A server-rendered table. Sort through the column links, filter with the form, page with the links. Nothing here needs script.',
  table: 'The same page, enhanced in place: sorting, filtering and paging without a round trip, announced through a live region. Still a native table.',
  grid: 'The same page, enhanced as a WAI-ARIA data grid: one tab stop, arrow keys between cells, Enter or F2 to edit, Space to select a row, Escape to leave edit mode.'
};
const SERVER_NAV = ['baseline', 'table', 'grid'];

/**
 * One demo page. `pathname` is what the no-JS links and forms point at ('' means the page itself, for static files);
 * `assets` is where the bundle and stylesheet live ('/' on the server, '../' in the static site); `nav` lists the
 * pages to link in the header as `[label, href]` pairs, defaulting to the server's three variants.
 */
export function page({ pathname, params, variant, assets = '/', nav, title: customTitle }) {
  const n = sizeOf(params);
  const redacted = isRedacted(params);
  const ja = isJapanese(params);
  const cells = cellsOf(params, assets);
  const detail = hasDetails(params);
  const { rows, columns, engine } = dataset(n, redacted, ja, cells, detail);
  const facets = params.get('facets') !== '0';
  const defaults = { newTabs: params.get('newtabs') === '1' }; // the host's default for the own-tab setting
  const query = parseQuery(params, columns, { facets, ...defaults });
  const view = engine.query(query);
  const keep = keepParams(params);
  const href = (patch) => linkTo(pathname, query, patch, keep, undefined, defaults);
  const engineName = params.get('engine') === 'tanstack' ? 'tanstack' : 'vanilla';
  // client: the rows travel as JSON; server: the element fetches each view; dom: the element reads the rows from the table itself
  const source = params.get('source') === 'server' && assets === '/' ? 'server' : params.get('source') === 'dom' ? 'dom' : 'client';
  const cv = params.get('cv') === '2' ? 2 : params.get('cv') === '1' ? 1 : 0;
  const select = selectOf(params, cells);
  const table = renderTable({ title: 'Customers', columns, view, query, count: n, href, tableClass: cv === 2 ? 'a11y-table--cv2' : cv === 1 ? 'a11y-table--cv' : '', ...(select ? { select } : {}), ...(detail ? { detail: { context: cells ? 'order' : 'name' } } : {}) });
  const frame = params.get('frame') === '1' || params.get('frame') === 'always'; // `always`: the frame keeps hold at narrow and short viewports
  // head, scroller, foot: in the flow layout they are plain blocks; with `frame` they are the fixed, scrolling and fixed parts
  const panel = params.get('layout') === 'panel' || params.get('layout') === 'drawer'; // the filters beside the table, in a panel that collapses; `drawer`: a modal drawer on a narrow viewport (GRID-27a)
  // `toggle=icon`: the panel toggle as an icon button, the way a design system with icon toggles would render it (GRID-27)
  const toggleOpts = params.get('toggle') === 'icon' ? { label: 'Filters', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4-2v-4L3 5z"/></svg>' } : {};
  const pageSizes = sizesOf(params);
  const filterForm = renderFilterForm(query, pathname, keep, { columns, view, href, facets, defaults, placeholder: params.get('ph') ? { examples: Number(params.get('ph')) } : undefined }); // ph=2: a placeholder of two examples
  const inner = `${panel ? renderPanel(query, filterForm, { href, ...toggleOpts }) : `<div class="a11y-table__head">${filterForm}</div>`}\n<div class="a11y-table__scroll">${table}</div>\n<div class="a11y-table__foot">${renderPagination(view, query, href, pathname, keep, undefined, defaults, { pageSizes })}${select ? bulkForm(assets) : ''}</div>`;
  let body, title;
  if (variant === 'baseline') {
    title = 'Baseline: the no-JS table';
    body = `<div class="${frame ? `a11y-table--frame${params.get('frame') === 'always' ? ' a11y-table--frame-always' : ''}` : 'a11y-table'}${panel ? ' a11y-table--panel' : ''}">\n${inner}\n</div>`;
  } else {
    title = variant === 'grid' ? 'Grid mode' : 'Table mode';
    const attrs = [`engine="${engineName}"`, `page-size="${query.pageSize === 0 ? 'all' : query.pageSize}"`, `count="${n}"`];
    if (pageSizes) attrs.push(`page-sizes="${esc(params.get('sizes'))}"`);
    // `fail=sort` (or `page`, `q`, any query parameter): /rows.json answers 500 whenever that parameter is in the request; `fail=1` always, so the first fetch fails (GRID-96)
    if (source === 'server') attrs.push(`src="/rows.json?n=${n}${redacted ? '&redacted=1' : ''}${ja ? '&ja=1' : ''}${cells ? `&cells=${cells.linksOnly ? 'links' : '1'}` : ''}${detail ? '&detail=1' : ''}${params.get('fail') ? `&fail=${esc(params.get('fail'))}` : ''}"`);
    if (variant === 'grid') attrs.push('interactive', 'editable', 'selectable', 'multiselect');
    if (frame) attrs.push(params.get('frame') === 'always' ? 'frame="always"' : 'frame');
    if (params.get('rows') === '1') attrs.push('rows'); // the rows one tab stop, the actions under the row (GRID-56d)
    if (params.get('actions') === 'focus') attrs.push('actions="focus"'); // hovering shows no actions on a fine pointer (GRID-56e)
    if (params.get('menu') === 'none') attrs.push('menu-button="none"'); // no ⋯ button: the menu on right click and the keys alone
    if (panel) attrs.push(params.get('layout') === 'drawer' ? 'panel="drawer"' : 'panel');
    if (defaults.newTabs) attrs.push('new-tabs');
    if (params.has('windowing')) attrs.push(params.get('windowing') === '1' ? 'windowing' : `windowing="${esc(params.get('windowing'))}"`);
    if (params.has('step')) attrs.push(`page-step="${esc(params.get('step'))}"`);
    if (source === 'server' && params.get('hydrate') === 'fetch') attrs.push('src-hydrate="fetch"'); // the first view fetched at hydration, as through alpha.11
    // the rows as the browser may have them: a redacted column's value stays on the server, its display text travels
    const json = source === 'client' ? `\n<script type="application/json" data-rows>${JSON.stringify(redactRows(rows, columns)).replace(/</g, '\\u003c')}</script>` : '';
    // `view=1`: the first view's counts and facets in a block so hydrating fetches nothing (GRID-62a); `view=rows`: its rows too (a grouped first view needs them)
    const viewBlock = source === 'server' && params.get('view') ? `\n${renderViewBlock({ ...view, rows: redactRows(view.rows, columns) }, { rows: params.get('view') === 'rows', count: n })}` : '';
    body = `<a11y-table ${attrs.join(' ')}>\n${inner}${json}${viewBlock}\n</a11y-table>\n<script type="module" src="${assets}a11y-table.js"></script>`;
  }
  const links = nav ?? SERVER_NAV.map((v) => { const q = keep.toString(); return [v, `/${v}/${q ? '?' + q : ''}`, v === variant]; });
  const navHtml = links.map(([label, h, current]) => current ? `<a href="${esc(h)}" aria-current="page">${esc(label)}</a>` : `<a href="${esc(h)}">${esc(label)}</a>`).join(' · ');
  const knobs = `engine: ${engineName} · source: ${source} · rows: ${n}${frame ? ' · frame' : ''}${redacted ? ' · redacted account column' : ''}${ja ? ' · Japanese names' : ''}${cells ? ` · link${cells.linksOnly ? ' and' : ','} date-time${cells.short ? ' (date alone)' : ''}${cells.linksOnly ? ' cells' : ' and action cells'}` : ''}${defaults.newTabs ? ' · links open in their own tab by default' : ''}${params.get('windowing') === 'src' ? ' · continuous scroll over the server dataset' : params.has('windowing') ? ' · windowed rows' : ''}${select ? ' · selection column' : ''}${detail ? ' · detail rows' : ''}${panel ? ' · filter panel' : ''}${params.get('rows') === '1' ? ' · rows mode' : ''}${params.get('actions') === 'focus' ? ' · actions for focus only' : ''}${params.get('menu') === 'none' ? ' · no menu button' : ''}${facets ? '' : ' · no facets'}${cv === 2 ? ' · content-visibility on grid rows' : cv === 1 ? ' · content-visibility' : ''}`;
  const heading = customTitle ?? title;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(heading)} · a11y-table</title>
<link rel="stylesheet" href="${assets}a11y-table.css">
<link rel="stylesheet" href="${assets}demo.css">
</head>
<body${frame ? ' class="demo--frame"' : ''}>
<header class="demo-header"><nav aria-label="Demos">${navHtml}</nav> <small>${knobs}</small></header>
<main>
<h1>${esc(heading)}</h1>
<p class="demo-intro">${INTRO[variant]}</p>
${body}
</main>
</body>
</html>`;
}

/** Two named grids on one page: separate control ids, separate query parameters, one URL. */
export function twoPage({ pathname, params, assets = '/' }) {
  const n = sizeOf(params);
  const blocks = [['customers', 'Customers', 'table', 'country'], ['orders', 'Orders', 'grid', 'status']].map(([name, title, variant, groupHint]) => {
    const { rows, columns, engine } = dataset(n, false, false);
    const query = parseQuery(params, columns, { facets: true, name });
    const view = engine.query(query);
    const keep = new URLSearchParams([...params].filter(([k]) => !isQueryParam(k, name)));
    const href = (patch) => linkTo(pathname, query, patch, keep, name);
    const table = renderTable({ title, columns, view, query, count: n, href, name });
    const inner = `<div class="a11y-table__head">${renderFilterForm(query, pathname, keep, { columns, view, href, facets: true, name })}</div>\n<div class="a11y-table__scroll">${table}</div>\n<div class="a11y-table__foot">${renderPagination(view, query, href, pathname, keep, name)}</div>`;
    const attrs = [`name="${name}"`, `page-size="${query.pageSize === 0 ? 'all' : query.pageSize}"`, `count="${n}"`];
    if (variant === 'grid') attrs.push('interactive', 'editable', 'selectable');
    const json = `<script type="application/json" data-rows>${JSON.stringify(rows).replace(/</g, '\\u003c')}</script>`;
    return `<section aria-labelledby="${name}-heading"><h2 id="${name}-heading">${title} <small>(name="${name}", ${variant} mode; try grouping by ${groupHint})</small></h2>\n<a11y-table ${attrs.join(' ')}>\n${inner}\n${json}\n</a11y-table></section>`;
  });
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Two grids · a11y-table</title>
<link rel="stylesheet" href="${assets}a11y-table.css">
<link rel="stylesheet" href="${assets}demo.css">
</head>
<body>
<header class="demo-header"><nav aria-label="Demos"><a href="${assets === '/' ? '/' : '../'}">All demos</a></nav> <small>two named grids · rows: ${n} each</small></header>
<main class="demo-two">
<h1>Two grids on one page</h1>
<p class="demo-intro">Each grid has a <code>name</code>, so its control ids and its query parameters (<code>customers.sort</code>, <code>orders.q</code>) are its own. Sorting or filtering one leaves the other's state in the URL untouched, with and without script.</p>
${blocks.join('\n')}
<script type="module" src="${assets}a11y-table.js"></script>
</main>
</body>
</html>`;
}

export function index() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>a11y-table demo</title><link rel="stylesheet" href="/a11y-table.css"><link rel="stylesheet" href="/demo.css"></head><body><main>
<h1>a11y-table demo</h1>
<ul>
<li><a href="/baseline/">Baseline</a>: the no-JS table</li>
<li><a href="/table/">Table mode</a> (<a href="/table/?engine=tanstack">TanStack engine</a>, <a href="/table/?source=server">server-side pages</a>)</li>
<li><a href="/grid/">Grid mode</a> (<a href="/grid/?engine=tanstack">TanStack engine</a>)</li>
<li>Frame layout (header and pagination always on screen, the table scrolls between them): <a href="/baseline/?frame=1&size=250">baseline</a>, <a href="/table/?frame=1&size=250">table</a>, <a href="/grid/?frame=1&size=250">grid</a></li>
<li>Grouped by country, then status, sorted by the amount total: <a href="/baseline/?g=country&g=status&sort=amount&dir=descending">baseline</a>, <a href="/table/?g=country&g=status&sort=amount&dir=descending">table</a>, <a href="/grid/?g=country&g=status&sort=amount&dir=descending">grid (a treegrid)</a>; with the TanStack engine: <a href="/table/?g=country&g=status&sort=amount&dir=descending&engine=tanstack">table</a>, <a href="/grid/?g=country&g=status&sort=amount&dir=descending&engine=tanstack">grid</a></li>
<li>A redacted column (the account number stays on the server; the cells show "Ending 1234" and nothing can sort, search, group or edit it): <a href="/baseline/?redacted=1">baseline</a>, <a href="/table/?redacted=1">table</a>, <a href="/grid/?redacted=1">grid</a>, <a href="/table/?redacted=1&source=server">server-side pages</a></li>
<li>Server-side pages hydrate from the server's markup, with no request until the first change: <a href="/table/?source=server&n=2000">from the table alone</a>, <a href="/table/?source=server&n=2000&view=1">with a view block</a> (the counts and facets as JSON), <a href="/table/?source=server&n=2000&view=rows&g=country">grouped, with the rows in the block</a>, <a href="/table/?source=server&n=2000&hydrate=fetch">fetched at hydration</a> (<code>src-hydrate="fetch"</code>, as through alpha.11)</li>
<li>Japanese names (kanji with the kana reading as ruby, sorted and searched by the reading, the romanised form in its own language): <a href="/baseline/?ja=1">baseline</a>, <a href="/table/?ja=1&sort=name_ja">table, sorted by reading</a>, <a href="/grid/?ja=1&g=name_ja&sort=name_ja">grid, grouped by name</a>, <a href="/table/?ja=1&engine=tanstack&sort=name_ja">TanStack engine</a></li>
<li>Link, date-time and action cells (an order number that links, the last order in Los Angeles time, the row's actions as small forms that POST without script; enhanced, a toolbar per row shown on hover and focus, a menu on right click, Shift+F10 or the ⋯ button, Alt+Shift+P for the primary action and Alt+Shift+X to close): <a href="/baseline/?cells=1">baseline</a>, <a href="/table/?cells=1">table</a>, <a href="/grid/?cells=1">grid</a>, <a href="/grid/?cells=1&source=dom&n=200&size=all">grid, rows read from the table itself</a>, <a href="/table/?cells=1&source=server">server-side pages</a>, <a href="/table/?cells=1&newtabs=1">links open in their own tab by default</a> (the checkbox above the table turns it off; each order keeps its own tab), <a href="/table/?cells=1&dates=short">the last order as a date alone</a> (the full date-time stays in the cell: hidden text, the tooltip, and the focused cell in <a href="/grid/?cells=1&dates=short">grid mode</a>)</li>
<li>A selection column (a checkbox in every row that belongs to the “Archive selected” form after the table, so a bulk action works without script; enhanced, the element's selection and the checkboxes are one thing, and a row selected then filtered out is still submitted): <a href="/baseline/?select=1&cells=1">baseline</a>, <a href="/table/?select=1&cells=1">table</a>, <a href="/grid/?select=1&cells=1">grid</a> (Space checks the row), <a href="/grid/?select=1&cells=1&g=country">grid, grouped</a></li>
<li>Detail rows (a toggle in each row's first cell shows a few more fields and a short history under it; without script the toggle is a link and the URL carries <code>d=</code> per shown row): <a href="/baseline/?detail=1&cells=1&d=r2">baseline</a>, <a href="/table/?detail=1&cells=1">table</a>, <a href="/grid/?detail=1&cells=1&d=r1">grid</a> (Down Arrow moves into the details), <a href="/grid/?detail=1&cells=1&select=1&g=country&x=%2A">grid, grouped, with the selection column</a>, <a href="/grid/?detail=1&n=10000&size=all&windowing=1&frame=1&d=r3">windowed</a></li>
<li>Rows like the media browser's listing (the rows are one tab stop: Up and Down move between them, Right Arrow enters a row's controls and actions, Enter runs its primary action, Shift+F10 opens its menu; each row's actions sit on a line under it, drawn while the pointer or focus is on the row, and the Actions column is gone): <a href="/table/?rows=1&cells=1">table</a>, <a href="/table/?rows=1&cells=1&select=1&detail=1">with the selection column and detail rows</a>, <a href="/table/?rows=1&cells=1&g=country">grouped</a>, <a href="/table/?rows=1&cells=1&frame=1&size=250">in the frame</a>, <a href="/baseline/?rows=1&cells=1">baseline</a> (a plain table, every action visible)</li>
<li>Actions for keyboard focus only (<code>actions="focus"</code>: on a device with a mouse, hovering a row shows neither its toolbar nor its actions line; the keyboard does, and a right click opens the menu; a touch screen keeps the tap): <a href="/table/?rows=1&cells=1&actions=focus">rows mode</a>, <a href="/table/?cells=1&actions=focus">table</a>, <a href="/grid/?cells=1&actions=focus">grid</a>. Without the ⋯ button (<code>menu-button="none"</code>: the menu stays on right click, Shift+F10 and the Menu key): <a href="/table/?rows=1&cells=1&menu=none">rows mode</a>, <a href="/table/?cells=1&menu=none">table</a></li>
<li>A link-only listing in rows mode (the link and date-time columns, no actions: Enter on a row follows its order link, respecting its target; in grid mode one Enter follows a cell's lone link and Shift+Enter focuses it): <a href="/table/?rows=1&cells=links">table, rows mode</a>, <a href="/table/?rows=1&cells=links&newtabs=1">with links in their own tab</a>, <a href="/grid/?cells=links">grid</a>.</li>
<li>The host's own "Rows per page" options (<code>pageSizes</code> on <code>renderPagination</code> and <code>page-sizes</code> on the element; a size the list lacks is added so the select says what is shown): <a href="/baseline/?sizes=10,20,all&size=10">baseline</a>, <a href="/table/?sizes=10,20,all&size=10">table</a>, <a href="/table/?sizes=10,20,all&size=30">a URL size outside the list</a>. The filter box's placeholder is the hint's first example, a query that works as typed; <a href="/table/?ph=2">two examples</a> (<code>placeholder: { examples: 2 }</code>) show that terms combine.</li>
<li>Filters in a side panel (the head beside the table, with a toggle that collapses it; without script the toggle is a link and the URL carries <code>panel=0</code>; enhanced, the state is remembered for the session): <a href="/baseline/?layout=panel&cells=1&size=25">baseline</a>, <a href="/table/?layout=panel&cells=1&size=25">table</a>, <a href="/grid/?layout=panel&frame=1&cells=1&size=250">grid, in the frame</a>, <a href="/grid/?layout=panel&cells=1&size=25&panel=0">collapsed</a>, <a href="/table/?layout=panel&cells=1&size=25&toggle=icon">an icon toggle</a> (the label stays its name)</li>
<li>The filter panel as a modal drawer below 48em wide or 34em tall (<code>panel="drawer"</code>: the head becomes a dialog named Filters with a Close button, the rest of the page inert but for the status region, closed on Escape, Close or the scrim, focus back on the toggle; without script it stacks above the table): <a href="/table/?layout=drawer&cells=1&size=25">table</a>, <a href="/grid/?layout=drawer&frame=1&cells=1&size=250">grid, in the frame</a></li>
<li><a href="/two/">Two named grids on one page</a>: separate ids and query parameters, one URL</li>
<li>Field filters from the facets: <a href="/table/?f.status=active&f.amount=100..5000">active, amount 100 to 5,000</a></li>
<li>Sizes: <a href="/table/?n=1000">1k</a>, <a href="/table/?n=10000">10k</a>, <a href="/table/?n=50000">50k</a>; all rows on one page: <a href="/table/?n=10000&size=all">10k</a>, <a href="/table/?n=10000&size=all&cv=1">10k with content-visibility</a>, <a href="/table/?n=10000&size=all&cv=2">10k with content-visibility on grid rows</a></li>
<li>Windowed rows (only the rows near the viewport are in the DOM, spacers stand in for the rest; the grid still moves over every row): <a href="/table/?n=10000&size=all&windowing=1">10k, the page scrolls</a>, <a href="/grid/?n=10000&size=all&windowing=1&frame=1">10k in the frame, grid mode</a>, <a href="/grid/?n=50000&size=all&windowing=1&frame=1&g=country&x=%2A">50k grouped and expanded</a></li>
<li>One continuous scroll over a server dataset (<code>windowing="src"</code>: the rows arrive in blocks as the scroll reaches them, the status says the rows on screen, nothing pages; without script the page still pages): <a href="/table/?source=server&n=300000&windowing=src&frame=1">300k in the frame</a>, <a href="/grid/?source=server&n=300000&windowing=src&frame=1">300k in the frame, grid mode</a>, <a href="/table/?source=server&n=300000&windowing=src">300k, the page scrolls</a>, <a href="/table/?source=server&n=300000&windowing=src&frame=1&page=50">starting at page 50</a>, <a href="/table/?source=server&n=300000&windowing=src&frame=1&fail=p3">rows 401 to 600 fail to load</a></li>
</ul></main></body></html>`;
}

const types = { '.js': 'text/javascript', '.map': 'application/json', '.css': 'text/css' };
function serveFile(res, file) {
  if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  fs.createReadStream(file).pipe(res);
}

export function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${PORT}`);
    const p = url.pathname;
    try {
      if (p === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(index()); return; }
      if (p === '/baseline/' || p === '/table/' || p === '/grid/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        res.end(page({ pathname: p, params: url.searchParams, variant: p.slice(1, -1) }));
        return;
      }
      if (p === '/two/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(twoPage({ pathname: p, params: url.searchParams })); return; }
      if ((p === '/actions/' || p === '/bulk/') && req.method === 'POST') {
        // what a host's action or bulk endpoint would do: here, show what arrived and link back
        let body = ''; req.setEncoding('utf8'); req.on('data', (c) => { body += c; });
        req.on('end', () => {
          const fields = [...new URLSearchParams(body)].map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Action received · a11y-table</title><link rel="stylesheet" href="/demo.css"></head><body><main><h1>Action received</h1><p>The demo server got this POST; a real host would act on it and redirect.</p><dl>${fields}</dl><p><a href="${esc(req.headers.referer || '/')}">Back to the table</a></p></main></body></html>`);
        });
        return;
      }
      if (p === '/rows.json') {
        // `fail=p3`: the block at page 3 alone fails, so a continuous scroll (GRID-69a) shows its Try again for those rows
        const fail = url.searchParams.get('fail');
        if (fail === '1' || (fail && url.searchParams.has(fail)) || (fail && /^p\d+$/.test(fail) && url.searchParams.get('page') === fail.slice(1))) { res.writeHead(500, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end('{"error":"the demo was asked to fail this view"}'); return; }
        const n = sizeOf(url.searchParams);
        const { columns, engine } = dataset(n, isRedacted(url.searchParams), isJapanese(url.searchParams), cellsOf(url.searchParams), hasDetails(url.searchParams));
        const view = engine.query(parseQuery(url.searchParams, columns, { facets: url.searchParams.get('facets') === '1' }));
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ ...view, rows: redactRows(view.rows, columns), count: n }));
        return;
      }
      if (p === '/a11y-table.css') return serveFile(res, path.join(here, '..', 'src', 'a11y-table.css'));
      if (p === '/demo.css') return serveFile(res, path.join(here, 'demo.css'));
      if (p.endsWith('.js') || p.endsWith('.map')) return serveFile(res, path.join(here, '..', 'dist', path.basename(p)));
      res.writeHead(404); res.end('not found');
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain' }); res.end(String(e?.stack ?? e));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createServer().listen(PORT, () => console.log(`a11y-table demo on http://localhost:${PORT}/ (${DEFAULT_ROWS} rows by default)`));
}
export { queryParams };
