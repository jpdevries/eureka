// Performance budgets (spec/10-performance.md §4), measured with the `large` fixture (5,000 files) on Chromium with
// the CPU throttled 4×. Every test records its number as an annotation (`perf:PERF-2x`) and into results/perf.json,
// then asserts the budget. Timing budgets (PERF-20..24) are asserted only with PERF_ENFORCE=1 at the spec's 4× (`npm run
// perf:v3`): shared CI runners are about twice as slow as a developer machine and noisy, so there they are recorded, not
// judged. Size budgets (PERF-25..27) are deterministic and always asserted. Playwright's own locators walk the whole DOM on the page's main thread, so nothing here
// queries the page by role while a measurement runs: waits read the element's state or a cheap selector.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { test, expect, v3only } from '../helpers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..', '..', '..', '..');
const results = path.join(here, '..', '..', 'results', 'perf.json');
const THROTTLE = Number(process.env.PERF_THROTTLE ?? 4); // the spec's 4×; PERF_THROTTLE=1 for a development baseline
const ENFORCE = process.env.PERF_ENFORCE === '1' && THROTTLE === 4;
const SCROLL_SPEED = 2500; // px/s, a brisk continuous wheel or trackpad scroll
const LARGE = 5000;

// Budgets missed today, each with what is expected to bring it in. Where the budget is asserted, a listed test is an
// expected failure: it still measures and records, and the day it meets its budget Playwright reports it as passing
// unexpectedly, the cue to delete its line here. See docs/v3-modernization-plan.md "Performance measured".
const OVER_BUDGET = {
  'PERF-20': 'the main thread still receives all 5,000 records from the worker and sorts them itself (PERF-02)',
  'PERF-22': 'a sort runs on the main thread over all 5,000 items; the engine\'s order is unused (PERF-02)',
  'PERF-23': 'hydration parses and normalises the 5,000 embedded entries on the main thread',
  'PERF-24': 'a frame that adds a block (24 rows parsed and laid out) runs past 32 ms',
  'PERF-25': 'the element is 48 kB gzip; budget or side-loading undecided'
};
const SIZES = new Set(['PERF-25', 'PERF-26', 'PERF-27']);
function overBudget(id) { if (OVER_BUDGET[id] && (ENFORCE || SIZES.has(id))) test.fail(true, `over budget: ${OVER_BUDGET[id]}`); }
/** Asserts a timing budget when enforcing (see above). */
function within(value, max) { if (ENFORCE) expect(value).toBeLessThanOrEqual(max); }

/** Records one measurement in results/perf.json and the test's annotations. */
function record(id, value, extra = {}) {
  test.info().annotations.push({ type: `perf:${id}`, description: JSON.stringify({ value, ...extra }) });
  let all = {};
  try { all = JSON.parse(fs.readFileSync(results, 'utf8')); } catch {}
  all[id] = { value, ...extra, ...(typeof extra.budget === 'number' ? { within: value <= extra.budget } : {}), at: new Date().toISOString() };
  fs.mkdirSync(path.dirname(results), { recursive: true });
  fs.writeFileSync(results, JSON.stringify(all, null, 2) + '\n');
}

// Observers installed before any page script: long tasks and event timing, buffered into window.__perf.
const observe = () => {
  const p = (window.__perf = { longtasks: [], events: [], firstRender: null, defined: null });
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) p.longtasks.push({ start: e.startTime, duration: e.duration }); }).observe({ type: 'longtask', buffered: true }); } catch {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) p.events.push({ name: e.name, start: e.startTime, duration: e.duration, id: e.interactionId }); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); } catch {}
  document.addEventListener('eureka-statechange', () => { if (p.firstRender === null) p.firstRender = performance.now(); }, { capture: true });
  const define = customElements.define.bind(customElements);
  customElements.define = (name, ...rest) => { if (name === 'eureka-browser' && p.defined === null) p.defined = performance.now(); return define(name, ...rest); };
};

async function throttle(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  return cdp;
}

/** Resolves once the element's listing is `dir`, ready, with `count` entries, and its first rows are in the DOM (windowed or not). */
const listingReady = (page, dir, count) => page.waitForFunction(([dir, count]) => {
  const s = document.querySelector('eureka-browser')?.state;
  return s?.listing.status === 'ready' && s.listing.path === dir && s.listing.entries.length === count && !!document.querySelector(`tbody > tr[data-path^="${dir}/"]`);
}, [dir, count], { polling: 200, timeout: 60000 });
const settle = (page, ms = 600) => page.evaluate((ms) => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, ms)))), ms);

/** The worst interaction since `t0`: the longest event duration among events sharing an interactionId (INP's definition). */
const worstInteraction = (page, t0) => page.evaluate((t0) => {
  const by = new Map();
  for (const e of window.__perf.events) if (e.id > 0 && e.start >= t0) by.set(e.id, Math.max(by.get(e.id) ?? 0, e.duration));
  return { worst: Math.max(0, ...by.values()), interactions: by.size };
}, t0);

async function openLarge(page) {
  await page.addInitScript(observe);
  await page.goto('/');
  await page.locator('eureka-browser').evaluate((el) => { el.setAttribute('no-welcome', ''); el.setAttribute('no-storage', ''); });
  await page.waitForFunction(() => document.querySelector('eureka-browser')?.state?.listing.status === 'ready');
  await throttle(page);
  const t0 = await page.evaluate(() => performance.now());
  await page.getByLabel('Browse Directory').selectOption('0||large');
  await listingReady(page, 'large', LARGE);
  await settle(page);
  return t0;
}

test.beforeEach(() => { v3only('performance budgets'); test.setTimeout(180000); });

test('PERF-20 the longest main-thread task while loading 5,000 items is at most 50 ms', async ({ page }) => {
  overBudget('PERF-20');
  const t0 = await openLarge(page);
  const { longest, count, total } = await page.evaluate((t0) => {
    const ts = window.__perf.longtasks.filter((t) => t.start >= t0);
    return { longest: Math.round(Math.max(0, ...ts.map((t) => t.duration))), count: ts.length, total: Math.round(ts.reduce((a, t) => a + t.duration, 0)) };
  }, t0);
  record('PERF-20', longest, { unit: 'ms', budget: 50, longTasks: count, longTaskTotal: total, throttle: THROTTLE });
  within(longest, 50);
});

test('PERF-21 typing in the filter over 5,000 items paints within 200 ms', async ({ page }) => {
  overBudget('PERF-21');
  await openLarge(page);
  const filter = page.locator('input[name="eureka__filter"]');
  await filter.focus();
  await settle(page, 1000); // the side-loaded parser (PERF-29) arrives on focus
  const t0 = await page.evaluate(() => performance.now());
  await page.keyboard.type('item-12', { delay: 250 });
  await settle(page, 1000);
  const { worst, interactions } = await worstInteraction(page, t0);
  record('PERF-21', Math.round(worst), { unit: 'ms', budget: 200, interactions, throttle: THROTTLE });
  expect(interactions).toBeGreaterThan(0);
  within(worst, 200);
});

test('PERF-22 changing the sort column over 5,000 items paints within 200 ms', async ({ page }) => {
  overBudget('PERF-22');
  await openLarge(page);
  const button = page.locator('button.eureka__sort-button[data-sort-by="fileSize"]');
  const t0 = await page.evaluate(() => performance.now());
  await button.click();
  await page.waitForFunction(() => document.querySelector('eureka-browser')?.state?.view.sort.by === 'fileSize', null, { polling: 100 });
  await settle(page, 1000);
  const { worst, interactions } = await worstInteraction(page, t0);
  record('PERF-22', Math.round(worst), { unit: 'ms', budget: 200, interactions, throttle: THROTTLE });
  expect(interactions).toBeGreaterThan(0);
  within(worst, 200);
});

test('PERF-23 a warm load renders within 100 ms of the script running', async ({ page }) => {
  overBudget('PERF-23');
  // There is no IndexedDB listing cache yet (PERF-05), so "from cache" is the server-rendered page: its state is
  // embedded, the element renders from it without a request. Measured from the bundle having run (the element is
  // defined at the end of its module, which is a few milliseconds of evaluation) to the first eureka-statechange.
  // Before that the browser parses and lays out the 5,000-row Level 0 page, which is recorded as documentToScript.
  await page.addInitScript(observe);
  await page.goto('/?source=0&path=large');
  await page.waitForFunction(() => window.__perf?.firstRender !== null, null, { timeout: 60000 });
  await throttle(page);
  await page.reload();
  await page.waitForFunction(() => window.__perf?.firstRender !== null, null, { timeout: 60000 });
  const m = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const js = performance.getEntriesByType('resource').find((r) => r.name.endsWith('/eureka-browser.js'));
    const start = Math.max(js?.responseEnd ?? 0, nav.domInteractive);
    return { documentToScript: Math.round(window.__perf.defined - start), firstRender: Math.round(window.__perf.firstRender - window.__perf.defined), rows: document.querySelectorAll('tbody > tr[data-path^="large/"]').length };
  });
  record('PERF-23', m.firstRender, { unit: 'ms', budget: 100, documentToScript: m.documentToScript, rowsRendered: m.rows, throttle: THROTTLE });
  within(m.firstRender, 100);
});

test('PERF-24 scrolling 5,000 items in grid mode for 5 s drops no frame over 32 ms', async ({ page }) => {
  overBudget('PERF-24');
  await openLarge(page);
  await page.locator('label[for$="view-grid"]').click();
  await page.waitForFunction(() => document.querySelector('eureka-browser')?.state?.view.mode === 'grid', null, { polling: 100 });
  await settle(page, 1000);
  const m = await page.evaluate((speedPx) => new Promise((resolve) => {
    const row = document.querySelector('[data-path^="large/"]');
    let scroller = row.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    scroller ??= document.scrollingElement;
    const frames = []; const start = performance.now(); let last = start;
    const speed = Math.min(speedPx / 1000, (scroller.scrollHeight - scroller.clientHeight) / 5000);
    const tick = (now) => {
      frames.push(now - last); last = now;
      scroller.scrollTop = speed * (now - start);
      if (now - start < 5000) requestAnimationFrame(tick); else resolve({ frames, height: scroller.scrollHeight, scroller: scroller.className || scroller.tagName });
    };
    requestAnimationFrame((now) => { last = now; requestAnimationFrame(tick); });
  }), SCROLL_SPEED);
  const over = m.frames.filter((f) => f > 32).length;
  const worst = Math.round(Math.max(...m.frames));
  const sorted = [...m.frames].sort((a, b) => a - b);
  record('PERF-24', worst, { unit: 'ms', budget: 32, framesOver32: over, frames: m.frames.length, p95: Math.round(sorted[Math.floor(sorted.length * 0.95)]), scrollHeight: m.height, scroller: m.scroller, speed: SCROLL_SPEED, throttle: THROTTLE });
  if (ENFORCE) expect(over).toBe(0);
});

const gz = (f) => zlib.gzipSync(fs.readFileSync(path.join(root, f)), { level: 9 }).length;
const kb = (n) => Math.round(n / 102.4) / 10;

test('PERF-25 core, element and worker ship in at most 30 kB gzip; side-loaded chunks count apart', async () => {
  overBudget('PERF-25');
  const element = gz('packages/element/dist/eureka-browser.js');
  const worker = gz('packages/element/dist/eureka-worker.js');
  const filter = gz('packages/element/dist/eureka-filter.js');
  record('PERF-25', kb(element + worker), { unit: 'kB', budget: 30, element: kb(element), worker: kb(worker), sideLoaded: { filter: kb(filter) } });
  expect(element + worker).toBeLessThanOrEqual(30 * 1024);
});

test('PERF-26 the stylesheet ships in at most 12 kB gzip', async () => {
  const css = gz('packages/css/dist/eureka.css');
  record('PERF-26', kb(css), { unit: 'kB', budget: 12 });
  expect(css).toBeLessThanOrEqual(12 * 1024);
});

test('PERF-27 the icon sprite ships in at most 10 kB gzip', async () => {
  const sprite = gz('packages/css/assets/icons.svg');
  record('PERF-27', kb(sprite), { unit: 'kB', budget: 10 });
  expect(sprite).toBeLessThanOrEqual(10 * 1024);
});
