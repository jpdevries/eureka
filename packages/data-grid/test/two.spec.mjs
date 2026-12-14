// Two named grids on one page (`/two/`): every control has its own id and label, each grid's query parameters are its
// own, and acting on one leaves the other's URL state as it was, with and without script.
import { test, expect, violations } from './helpers.mjs';

/** Waits for the next rendered view of the named grid after `action` (the shared helper watches the first grid only). */
async function afterViewOf(page, name, action) {
  await page.evaluate((name) => { window.__nextView = new Promise((resolve) => document.querySelector(`a11y-table[name="${name}"]`).addEventListener('a11y-table-view', (e) => resolve(e.detail), { once: true })); }, name);
  await action();
  return page.evaluate(() => window.__nextView);
}

/** Ids that occur more than once in the document. */
const duplicateIds = (page) => page.evaluate(() => { const seen = new Map(); for (const el of document.querySelectorAll('[id]')) seen.set(el.id, (seen.get(el.id) ?? 0) + 1); return [...seen].filter(([, n]) => n > 1).map(([id]) => id); });
/** Labels whose `for` does not resolve to a control inside the same grid. */
const strayLabels = (page) => page.evaluate(() => [...document.querySelectorAll('a11y-table label[for]')].filter((l) => { const c = document.getElementById(l.htmlFor); return !c || c.closest('a11y-table') !== l.closest('a11y-table'); }).map((l) => l.htmlFor));
const params = (page) => page.evaluate(() => Object.fromEntries(new URL(location.href).searchParams));
const grid = (page, name) => page.locator(`a11y-table[name="${name}"]`);

test.describe('without script', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(javaScriptEnabled, 'the no-JS project'));

  test('ids are unique, labels resolve within their grid, and a sort link changes one grid only', async ({ page }) => {
    await page.goto('/two/?n=120&customers.q=ada&customers.sort=amount&customers.dir=descending');
    expect(await duplicateIds(page)).toEqual([]);
    expect(await strayLabels(page)).toEqual([]);
    await expect(grid(page, 'customers').locator('caption')).toContainText('rows match');
    await expect(grid(page, 'orders').locator('caption')).toContainText('(120 rows)');
    await grid(page, 'orders').getByRole('link', { name: 'Country' }).click();
    const p = await params(page);
    expect(p['orders.sort']).toBe('country');
    expect(p['customers.sort']).toBe('amount');
    expect(p['customers.q']).toBe('ada');
    await expect(grid(page, 'orders').locator('th[data-column="country"]')).toHaveAttribute('aria-sort', 'ascending');
    expect(await grid(page, 'customers').locator('th[aria-sort]').getAttribute('data-column')).toBe('amount');
    // the filter form of one grid submits its own fields only, keeping the other grid's state as hidden fields
    await grid(page, 'orders').getByLabel('Filter rows').fill('grace');
    await grid(page, 'orders').getByRole('button', { name: 'Filter' }).click();
    const after = await params(page);
    expect(after['orders.q']).toBe('grace');
    expect(after['orders.sort']).toBe('country');
    expect(after['customers.q']).toBe('ada');
    expect(after.q).toBeUndefined();
  });
});

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('each grid writes its own parameters and reads the other\'s latest state back', async ({ page }) => {
    await page.goto('/two/?n=120');
    await expect(page.locator('a11y-table[data-ready]')).toHaveCount(2);
    expect(await duplicateIds(page)).toEqual([]);
    expect(await strayLabels(page)).toEqual([]);
    await afterViewOf(page, 'customers', () => grid(page, 'customers').getByRole('button', { name: 'Amount' }).click());
    await afterViewOf(page, 'orders', () => grid(page, 'orders').getByLabel('Filter rows').fill('grace'));
    await afterViewOf(page, 'customers', () => grid(page, 'customers').getByLabel('Filter rows').fill('ada'));
    const p = await params(page);
    expect(p['customers.sort']).toBe('amount');
    expect(p['customers.q']).toBe('ada');
    expect(p['orders.q']).toBe('grace'); // written by the other grid after this one hydrated, and still there
    expect(p.q).toBeUndefined();
    await expect(grid(page, 'orders').locator('caption')).toContainText('match “grace”');
    await expect(grid(page, 'customers').locator('caption')).toContainText('match “ada”');
    // grouping one grid does not group the other
    await grid(page, 'orders').getByLabel('Group by').focus();
    await afterViewOf(page, 'orders', () => grid(page, 'orders').getByLabel('Group by').selectOption('status'));
    expect(await grid(page, 'orders').locator('tbody tr[data-group]').count()).toBeGreaterThan(0);
    expect(await grid(page, 'customers').locator('tbody tr[data-group]').count()).toBe(0);
    expect((await params(page))['orders.g']).toBe('status');
    await expect(grid(page, 'orders').locator('table')).toHaveAttribute('role', 'treegrid');
    await expect(grid(page, 'customers').locator('table')).not.toHaveAttribute('role', /./);
  });

  test('axe: two grids, one grouped', async ({ page }) => {
    await page.goto('/two/?n=120&orders.g=status&orders.x=%2A');
    await expect(page.locator('a11y-table[data-ready]')).toHaveCount(2);
    expect(await violations(page)).toEqual([]);
  });
});
