// The baseline works with JavaScript off: sort links, the filter form, the pagination links and the page-size form.
import { test, expect } from './helpers.mjs';

test.beforeEach(({ javaScriptEnabled }) => test.skip(javaScriptEnabled, 'the no-JS project'));

test('sort links sort and mark the column', async ({ page }) => {
  await page.goto('/baseline/?n=300');
  await page.getByRole('link', { name: 'Amount' }).click();
  await expect(page).toHaveURL(/sort=amount&dir=ascending/);
  await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
  const first = Number((await page.locator('tbody tr:first-child td[data-column="amount"]').getAttribute('data-value')));
  const second = Number((await page.locator('tbody tr:nth-child(2) td[data-column="amount"]').getAttribute('data-value')));
  expect(first).toBeLessThanOrEqual(second);
  await page.getByRole('link', { name: 'Amount' }).click();
  await expect(page).toHaveURL(/dir=descending/);
  await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'descending');
  expect(await page.locator('th[aria-sort]').count()).toBe(1);
});

test('the filter form narrows the rows and keeps the sort', async ({ page }) => {
  await page.goto('/baseline/?n=300&sort=name&dir=descending');
  await page.getByLabel('Filter rows').fill('london');
  await page.getByRole('button', { name: 'Filter' }).click();
  await expect(page).toHaveURL(/sort=name&dir=descending&q=london/);
  await expect(page.locator('caption')).toContainText('of 300 rows match “london”');
  for (const row of await page.locator('tbody tr').all()) await expect(row).toContainText('London');
});

test('pagination links page through the set and announce the position', async ({ page }) => {
  await page.goto('/baseline/?n=120&size=25');
  await expect(page.getByText('Page 1 of 5')).toBeVisible();
  await expect(page.locator('table')).toHaveAttribute('aria-rowcount', '121');
  await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-rowindex', '2');
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText('Page 2 of 5')).toBeVisible();
  await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-rowindex', '27');
  await expect(page.locator('tbody tr')).toHaveCount(25);
  await page.getByRole('link', { name: 'Previous page' }).click();
  await expect(page.getByText('Page 1 of 5')).toBeVisible();
  // the first page has no previous link, only inert text
  expect(await page.getByRole('link', { name: 'Previous page' }).count()).toBe(0);
});

test('the page-size form shows everything on one page', async ({ page }) => {
  await page.goto('/baseline/?n=120&size=25&page=3');
  await page.getByLabel('Rows per page').selectOption('all');
  await page.getByRole('button', { name: 'Show' }).click();
  await expect(page).toHaveURL(/size=all/);
  await expect(page.locator('tbody tr')).toHaveCount(120);
  expect(await page.locator('table').getAttribute('aria-rowcount')).toBeNull();
});
