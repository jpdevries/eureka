// Benchmarks (BENCH=1 npx playwright test --project=bench). Records into results/bench.json; asserts nothing.
// Sizes 1k, 10k, 50k for both engines with the default page of 50 rows: the HTML weight (rows travel as inline JSON),
// time to ready, the hydrate cost, a sort and a filter keystroke (engine time, and time to the next painted frame),
// and the JS heap. Then the content-visibility experiment: 10k and 50k rows on one page, with and without
// `content-visibility: auto` on the rows, including the row count in the browser's accessibility tree.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, ready, ENGINES } from './helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, '..', 'results', 'bench.json');
test.skip(!process.env.BENCH, 'BENCH=1 runs the benchmarks');
test.describe.configure({ mode: 'serial' });

function record(key, data) {
  let all = {};
  try { all = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch {}
  all[key] = { ...data, at: new Date().toISOString() };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(all, null, 2) + '\n');
  test.info().annotations.push({ type: `bench:${key}`, description: JSON.stringify(data) });
}
const r1 = (n) => Math.round(n * 10) / 10;

/** Clicks or types in the page and returns engine time (query+render measures) and the time to the next painted frame. */
const act = (page, fn) => page.evaluate(async (src) => {
  const before = performance.getEntriesByType('measure').length;
  const t0 = performance.now();
  // eslint-disable-next-line no-new-func
  await new Function('return (' + src + ')')()();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const frame = performance.now() - t0;
  const m = performance.getEntriesByType('measure').slice(before);
  const sum = (name) => m.filter((e) => e.name === name).reduce((a, e) => a + e.duration, 0);
  return { engineMs: Math.round(sum('a11y-table:query') * 10) / 10, renderMs: Math.round(sum('a11y-table:render') * 10) / 10, toFrameMs: Math.round(frame * 10) / 10 };
}, fn.toString());

async function heapMB(page, cdp) {
  await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
  const { metrics } = await cdp.send('Performance.getMetrics');
  return r1(metrics.find((m) => m.name === 'JSHeapUsedSize').value / 1048576);
}

async function readyNumbers(page, response) {
  const html = Number(response.headers()['content-length']) || (await response.body().catch(() => '')).length; // 50k rows is 29 MB, past the inspector cache
  const t = await page.evaluate(() => { const h = performance.getEntriesByName('a11y-table:hydrate')[0]; return { hydrateMs: h.duration, readyAtMs: h.startTime + h.duration, nodes: document.getElementsByTagName('*').length }; });
  return { htmlKB: Math.round(html / 1024), hydrateMs: r1(t.hydrateMs), readyAtMs: r1(t.readyAtMs), nodes: t.nodes };
}

// `facets=0` leaves the facet controls off the page, so the element asks for no facets: the round-one shape of the work.
for (const engine of ENGINES) {
  for (const [n, facets] of [[1000, 1], [10000, 1], [50000, 1], [50000, 0]]) {
    test(`${engine} ${n} rows, paged${facets ? '' : ', no facets'}`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      const response = await page.goto(`/table/?n=${n}&engine=${engine}${facets ? '' : '&facets=0'}`);
      await ready(page, engine);
      const base = await readyNumbers(page, response);
      const heapAfterHydrate = await heapMB(page, cdp);
      const sort1 = await act(page, () => document.querySelector('th button[data-sort="amount"]').click());
      const sort2 = await act(page, () => document.querySelector('th button[data-sort="amount"]').click());
      const sortName = await act(page, () => document.querySelector('th button[data-sort="name"]').click());
      const type = (ch) => `() => { const i = document.querySelector('input[name=q]'); i.value += ${JSON.stringify(ch)}; i.dispatchEvent(new Event('input', { bubbles: true })); }`;
      const key1 = await act(page, type('a'));
      const key2 = await act(page, type('d'));
      const key3 = await act(page, type('a'));
      const heapEnd = await heapMB(page, cdp);
      record(`${engine}/${n}/paged${facets ? '' : '-nofacets'}`, { ...base, heapAfterHydrateMB: heapAfterHydrate, heapEndMB: heapEnd, sortAmountAsc: sort1, sortAmountDesc: sort2, sortName, keystroke_a: key1, keystroke_ad: key2, keystroke_ada: key3 });
    });
  }
}

// Grouping and facets, both engines, the default page of 50 rows: group by one column, expand everything, add a second
// level, sort by an aggregate while grouped, pick a facet, type into the filter while grouped (groups and facets
// recompute), collapse, ungroup. Engine time is the query measure; the frame time includes drawing the group rows.
const change = (selector, value) => `() => { const s = document.querySelector(${JSON.stringify(selector)}); s.value = ${JSON.stringify(value)}; s.dispatchEvent(new Event('change', { bubbles: true })); }`;
const click = (selector) => `() => document.querySelector(${JSON.stringify(selector)}).click()`;
for (const engine of ENGINES) {
  for (const n of [1000, 10000, 50000]) {
    test(`${engine} ${n} rows, grouped`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      await page.goto(`/table/?n=${n}&engine=${engine}`);
      await ready(page, engine);
      const heapStart = await heapMB(page, cdp);
      const groupCountry = await act(page, change('select[name=g][data-level="0"]', 'country'));
      const expandAll = await act(page, click('button[data-expand="all"]'));
      const groupStatus = await act(page, change('select[name=g][data-level="1"]', 'status'));
      const expandAll2 = await act(page, click('button[data-expand="all"]'));
      const sortAmount = await act(page, click('th button[data-sort="amount"]'));
      const facetStatus = await act(page, change('select[name="f.status"]', 'closed'));
      const keystroke = await act(page, `() => { const i = document.querySelector('input[name=q]'); i.value += 'a'; i.dispatchEvent(new Event('input', { bubbles: true })); }`);
      const rangeAmount = await act(page, change('input[name="f.amount.min"]', '100'));
      const collapseAll = await act(page, click('button[data-expand="none"]'));
      const heapGrouped = await heapMB(page, cdp);
      const ungroup = await act(page, change('select[name=g][data-level="0"]', ''));
      const groups = await page.evaluate(() => document.querySelectorAll('tbody tr[data-group]').length);
      record(`${engine}/${n}/grouped`, { heapStartMB: heapStart, heapGroupedMB: heapGrouped, groupCountry, expandAll, groupStatus, expandAll2, sortAmountGrouped: sortAmount, facetStatus, keystrokeGrouped: keystroke, rangeAmount, collapseAll, ungroup, groupRowsAfterUngroup: groups });
    });
  }
}

// content-visibility: every row in the DOM, vanilla engine. cv=1 puts content-visibility on the <tr>s, cv=2 first
// makes the rows CSS grids so containment can apply (table rows cannot be size-contained).
const CV = { 0: 'off', 1: 'on', 2: 'on grid rows' };
for (const [n, variants] of [[10000, [0, 1, 2]], [50000, [0, 2]]]) {
  for (const cv of variants) {
    test(`vanilla ${n} rows on one page, content-visibility ${CV[cv]}`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      await cdp.send('Accessibility.enable');
      const response = await page.goto(`/table/?n=${n}&size=all&cv=${cv}`);
      await ready(page, 'vanilla');
      const base = await readyNumbers(page, response);
      const heapAfterHydrate = await heapMB(page, cdp);
      const sort1 = await act(page, () => document.querySelector('th button[data-sort="amount"]').click());
      const key1 = await act(page, `() => { const i = document.querySelector('input[name=q]'); i.value += 'a'; i.dispatchEvent(new Event('input', { bubbles: true })); }`);
      const clear = await act(page, `() => { const i = document.querySelector('input[name=q]'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }`);
      // scroll: 60 frames of 2,000 px, time between frames
      const scroll = await page.evaluate(() => new Promise((resolve) => {
        const deltas = []; let last = performance.now(); let i = 0;
        const step = () => { const now = performance.now(); deltas.push(now - last); last = now; window.scrollBy(0, 2000); if (++i < 60) requestAnimationFrame(step); else resolve(deltas.slice(1)); };
        requestAnimationFrame(step);
      }));
      const sorted = [...scroll].sort((a, b) => a - b);
      const frames = { maxMs: r1(sorted[sorted.length - 1]), p95Ms: r1(sorted[Math.floor(sorted.length * 0.95)]), medianMs: r1(sorted[Math.floor(sorted.length / 2)]), over32: sorted.filter((d) => d > 32).length, of: sorted.length };
      // the accessibility tree: does content-visibility hide rows from it?
      let axRows = null, axCells = null, axError = null;
      try {
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        axRows = nodes.filter((x) => x.role?.value === 'row').length;
        axCells = nodes.filter((x) => x.role?.value === 'cell' || x.role?.value === 'gridcell').length;
      } catch (e) { axError = String(e.message).slice(0, 120); }
      record(`vanilla/${n}/all-rows/cv-${cv}`, { axError, ...base, heapAfterHydrateMB: heapAfterHydrate, sortAmountAsc: sort1, keystroke_a: key1, clearFilter: clear, scrollFrames: frames, axRows, axCells, domRows: await page.locator('tbody tr').count() });
    });
  }
}
