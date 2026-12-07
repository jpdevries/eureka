// Zero axe violations in the no-JS baseline, table mode and grid mode (both engines), including while editing a cell.
// axe itself is script, so the no-JS pages are checked with the element's bundle blocked: the DOM is then exactly what
// a browser without JavaScript shows.
import { test, expect, violations, ready, ENGINES } from './helpers.mjs';

test('baseline page has no violations', async ({ page }) => {
  await page.goto('/baseline/?n=200&sort=amount&dir=descending&q=lon&page=2&size=25');
  expect(await violations(page)).toEqual([]);
});

for (const variant of ['table', 'grid']) {
  test(`${variant} page has no violations without script`, async ({ page }) => {
    await page.route('**/a11y-table.js', (route) => route.abort());
    await page.goto(`/${variant}/?n=200`);
    expect(await page.locator('a11y-table[data-ready]').count()).toBe(0);
    expect(await violations(page)).toEqual([]);
  });
}

for (const engine of ENGINES) {
  test(`table mode, ${engine} engine, has no violations after sorting and filtering`, async ({ page }) => {
    await page.goto(`/table/?n=200&engine=${engine}`);
    await ready(page, engine);
    await page.getByRole('button', { name: 'Amount' }).click();
    await page.getByLabel('Filter rows').fill('lon');
    await expect(page.getByRole('status')).toContainText('match');
    expect(await violations(page)).toEqual([]);
  });

  test(`grid mode, ${engine} engine, has no violations, also while editing and with a selection`, async ({ page }) => {
    await page.goto(`/grid/?n=200&engine=${engine}`);
    await ready(page, engine);
    expect(await violations(page)).toEqual([]);
    await page.locator('tbody td').first().focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('F2');
    await expect(page.getByRole('textbox', { name: 'Name, editing' })).toBeFocused();
    expect(await violations(page)).toEqual([]);
  });
}
