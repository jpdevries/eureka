// Server-side pages hydrate from the server's markup (GRID-62a): no request until the first change, the counts from the
// table's own attributes, the facet counts the server drew kept, a view block where the table cannot carry the view, and
// `src-hydrate="fetch"` for the fetch at hydration as through alpha.11.
import { test, expect, ready, afterView } from './helpers.mjs';

const fetches = (page) => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('rows.json')).map((e) => new URL(e.name).search));
const view = (page) => page.evaluate(() => { const v = document.querySelector('a11y-table').view; return { total: v.total, visible: v.visible, pageCount: v.pageCount, page: v.page, start: v.start, rows: v.rows.length, groups: v.rows.filter((r) => r.group).length, facets: !!v.facets }; });
const sigs = (page) => page.locator('tbody tr[data-id][data-sig]').count();
/** Marks the first cell of every row node: a repaint replaces the cell's content and the mark goes. */
const mark = (page) => page.evaluate(() => { for (const tr of document.querySelectorAll('tbody tr[data-id]:not([data-group])')) { const i = document.createElement('i'); i.dataset.marker = ''; tr.cells[1].append(i); } });
const marked = (page) => page.locator('tbody tr[data-id] i[data-marker]').count();

test.describe('src mode hydrates from the markup', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('from the table alone: no request at load, the counts from aria-rowcount and aria-rowindex, the facet counts kept, one request on the first change and the rows it sends again not repainted', async ({ page }) => {
    await page.goto('/table/?source=server&n=2000&page=3');
    await ready(page, 'remote');
    expect(await fetches(page)).toEqual([]);
    expect(await view(page)).toEqual({ total: 2000, visible: 2000, pageCount: 40, page: 3, start: 100, rows: 50, groups: 0, facets: false });
    expect(await sigs(page)).toBe(0); // nothing recorded from rows read back from the table
    await expect(page.locator('table')).toHaveAttribute('aria-rowcount', '2001');
    await expect(page.locator('#a11y-table-f-country option').nth(1)).toHaveText(/^Australia \(\d+\)$/); // the counts the server drew
    await expect(page.getByText('Page 3 of 40', { exact: true })).toBeVisible();
    await mark(page);
    await afterView(page, () => page.getByRole('button', { name: 'Previous page' }).click());
    const f = await fetches(page);
    expect(f).toHaveLength(1); expect(f[0]).toContain('page=2'); expect(f[0]).toContain('facets=1');
    await expect(page.getByText('Page 2 of 40', { exact: true })).toBeVisible();
    await expect(page.locator('#a11y-table-f-country option').nth(1)).toHaveText(/^Australia \(\d+\)$/);
    expect(await sigs(page)).toBe(50); // the fetched rows are recorded
    await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click()); // page 3 again: the server's nodes, as it drew them
    expect(await fetches(page)).toHaveLength(2);
    expect(await marked(page)).toBe(50);
    expect(await sigs(page)).toBe(50); // the page's nodes record the rows the fetch sent, and keep the server's cells
  });

  test('a view block gives the counts and facets without a request; with its rows a grouped first view hydrates from it too', async ({ page }) => {
    await page.goto('/table/?source=server&n=2000&view=1');
    await ready(page, 'remote');
    expect(await fetches(page)).toEqual([]);
    expect(await view(page)).toEqual({ total: 2000, visible: 2000, pageCount: 40, page: 1, start: 0, rows: 50, groups: 0, facets: true });
    expect(await sigs(page)).toBe(0);
    await page.goto('/table/?source=server&n=2000&view=rows&g=country');
    await ready(page, 'remote');
    expect(await fetches(page)).toEqual([]);
    expect(await view(page)).toMatchObject({ total: 2000, visible: 13, pageCount: 1, page: 1, rows: 13, groups: 13, facets: true });
    await expect(page.locator('tbody tr.a11y-table__group')).toHaveCount(13);
    await afterView(page, () => page.getByRole('button', { name: /Australia/ }).click()); // a group opens: one request, the rows under it
    expect(await fetches(page)).toHaveLength(1);
    await expect(page.locator('tbody tr[data-id]:not([data-group])').first()).toBeVisible();
  });

  test('two group levels and two expanded groups reach the server whole: the rows stay grouped by country, then city, with no NaN aggregate', async ({ page }) => {
    await page.goto('/grid/?source=server&n=300000&frame=1&g=country&g=city');
    await ready(page, 'remote');
    const f = await fetches(page);
    expect(f).toHaveLength(1);
    expect(new URLSearchParams(f[0]).getAll('g')).toEqual(['country', 'city']); // through alpha.17 only `g=city` was asked
    await expect(page.locator('tbody tr.a11y-table__group')).toHaveCount(13); // the countries, collapsed; not the 16 cities
    expect(await page.locator('tbody').textContent()).not.toContain('NaN');
    await page.goto('/grid/?source=server&n=300000&frame=1&g=country&x=country%3ABrazil');
    await ready(page, 'remote');
    const one = (await view(page)).pageCount; // Brazil's rows alone
    await page.goto('/grid/?source=server&n=300000&frame=1&g=country&x=country%3ABrazil&x=country%3AJapan');
    await ready(page, 'remote');
    expect(new URLSearchParams((await fetches(page))[0]).getAll('x')).toEqual(['country:Brazil', 'country:Japan']);
    expect((await view(page)).pageCount).toBeGreaterThan(one); // Japan's rows are open too (its group row is pages after Brazil's)
    await expect(page.locator('tbody tr.a11y-table__group[aria-expanded="true"]').first()).toContainText('Brazil');
  });

  test('a grouped first view without the rows in a block is fetched, as is every first view with src-hydrate="fetch"', async ({ page }) => {
    await page.goto('/table/?source=server&n=2000&g=country');
    await ready(page, 'remote');
    expect(await fetches(page)).toHaveLength(1);
    await expect(page.locator('tbody tr.a11y-table__group')).toHaveCount(13);
    await page.goto('/table/?source=server&n=2000&hydrate=fetch');
    await ready(page, 'remote');
    expect(await fetches(page)).toHaveLength(1);
    expect(await sigs(page)).toBe(50);
  });
});
