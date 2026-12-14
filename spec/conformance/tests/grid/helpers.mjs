// Helpers for the data grid conformance suite (spec 12). The page under test is GRID_URL (and, for grid mode,
// GRID_INTERACTIVE_URL); without them the suite runs against the package's demo server, started by Playwright.
import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const DEMO = `http://localhost:${process.env.GRID_PORT ?? 3106}`;
export const GRID_URL = process.env.GRID_URL ?? `${DEMO}/table/?cells=1&redacted=1&ja=1&select=1&detail=1&layout=panel&n=120&size=25`;
export const GRID_INTERACTIVE_URL = process.env.GRID_INTERACTIVE_URL ?? (process.env.GRID_URL ? null : `${DEMO}/grid/?cells=1&redacted=1&ja=1&select=1&detail=1&layout=panel&n=120&size=25`);

export const test = base;
export { expect };

/** The grid under test: the element, or a wrapper with the grid class, holding the table. */
export const grid = (page) => page.locator('a11y-table, .a11y-table, .a11y-table--frame').first();
export const table = (page) => grid(page).locator('table').first();
/** The grid's name (its `name` attribute), which prefixes parameters and ids; undefined for an unnamed grid. */
export const gridName = (page) => grid(page).evaluate((el) => el.getAttribute('name') || undefined);
export const param = (key, name) => (name ? `${name}.${key}` : key);

/** What the header declares: one entry per column, from the `data-*` attributes (GRID-11, GRID-12). */
export async function columns(page) {
  return table(page).locator('thead th[data-column]').evaluateAll((ths) => ths.map((th) => ({
    id: th.dataset.column, type: th.dataset.type || 'text', label: th.textContent.trim(),
    sortable: th.hasAttribute('data-sortable'), editable: th.hasAttribute('data-editable'), groupable: th.hasAttribute('data-groupable'),
    aggregate: th.dataset.aggregate, facet: th.dataset.facet, lang: th.dataset.lang, sortBy: th.dataset.sortBy, ruby: th.dataset.ruby,
    hidden: th.hasAttribute('data-hidden'), timeZone: th.dataset.timeZone, context: th.dataset.context, ariaSort: th.getAttribute('aria-sort')
  })));
}
/** The columns as the grid may treat them (GRID-13, GRID-47, GRID-54, GRID-83). */
export const canSort = (c) => c.sortable && !['redacted', 'actions'].includes(c.type) && !c.hidden;
export const drawn = (c) => !(c.hidden && c.type !== 'redacted');
/** The filter panel's toggle (GRID-27), or null when the head is not a panel. */
export const panelToggle = async (page) => { const t = grid(page).locator('.a11y-table__paneltoggle'); return (await t.count()) ? t : null; };
/** The first row with a detail toggle (GRID-59), or null when the page has none. */
export const disclosable = async (page) => { const tr = table(page).locator('tbody tr:not([data-group]):has(.a11y-table__disclose)').first(); return (await tr.count()) ? tr : null; };
/** The selection column (GRID-58), from its header; null when the table has none. */
export const selection = (page) => table(page).locator('thead th[data-select]').evaluateAll((ths) => ths.length ? { name: ths[0].dataset.select, form: ths[0].dataset.selectForm, context: ths[0].dataset.selectContext } : null);

export const params = (page) => page.evaluate(() => Object.fromEntries(new URL(location.href).searchParams));
export const caption = (page) => table(page).locator('caption');
export const summary = async (page) => (await caption(page).locator('.a11y-table__summary').textContent()).trim();
/** The count sentence's numbers: [shown, total] or [total]. */
export const counts = async (page) => (await summary(page)).replace(/,/g, '').match(/\d+/g).map(Number);

/** Waits for the element to hydrate (GRID-60). */
export async function ready(page) {
  const el = page.locator('a11y-table[data-ready]').first();
  await el.waitFor();
  return el;
}
/** Runs `action` and resolves with the next `a11y-table-view` detail. */
export async function afterView(page, action) {
  await page.evaluate(() => { window.__nextView = new Promise((resolve) => document.querySelector('a11y-table').addEventListener('a11y-table-view', (e) => resolve(e.detail), { once: true })); });
  await action();
  return page.evaluate(() => window.__nextView);
}

/** axe over the page, failing on any violation. */
export async function axeCheck(page, label) {
  await page.evaluate(async () => { await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))); });
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  await base.info().attach(`axe-${label}.json`, { body: JSON.stringify(results.violations, null, 2), contentType: 'application/json' });
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`), `axe violations in state "${label}"`).toEqual([]);
}
