// Table mode: a native table, sort buttons with aria-sort, a live region, normal tab order, in-place paging, the URL.
import { test, expect, ready, focused, afterView, status, firstCell, ENGINES } from './helpers.mjs';

for (const engine of ENGINES) {
  test.describe(`${engine} engine`, () => {
    test.beforeEach(async ({ page }) => { await page.goto(`/table/?n=300&engine=${engine}`); await ready(page, engine); });

    test('stays a native table and only the controls are in the tab order', async ({ page }) => {
      expect(await page.locator('table').getAttribute('role')).toBeNull();
      expect(await page.getByRole('grid').count()).toBe(0);
      await expect(page.getByRole('table', { name: /Customers/ })).toBeVisible();
      // the form's controls come first (the date inputs take one Tab per segment), then the sort buttons, then the pagination
      const order = [];
      await page.getByLabel('Filter rows').focus();
      for (let i = 0; i < 40 && !order.includes('select[size]:2550100250All'); i++) { const f = await focused(page); if (f !== order.at(-1)) order.push(f); await page.keyboard.press('Tab'); }
      expect(order).toEqual([
        'input[q]:', 'select[g]:NoneCityCountryStatus', 'select[f.city]:Any cityAmsterdam (17)Be', 'select[f.country]:Any countryAustralia (22', 'input[f.amount.min]:', 'input[f.amount.max]:',
        'input[f.orders.min]:', 'input[f.orders.max]:', 'input[f.joined.min]:', 'input[f.joined.max]:', 'select[f.status]:Any statusactive (185)cl',
        'button:Name', 'button:Email', 'button:City', 'button:Country', 'button:Amount', 'button:Orders', 'button:Joined', 'button:Status',
        'button:Previous page', 'button:Next page', 'select[size]:2550100250All'
      ]);
      expect(await page.locator('td[tabindex], tr[tabindex]').count()).toBe(0);
    });

    test('sort buttons toggle aria-sort, reorder the rows and announce', async ({ page }) => {
      const amount = page.getByRole('button', { name: 'Amount' });
      await afterView(page, () => amount.click());
      await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
      await expect(status(page)).toHaveText('Sorted by Amount, ascending. 300 rows. Page 1 of 6.');
      const a = Number(await firstCell(page, 'amount').getAttribute('data-value'));
      await afterView(page, () => amount.click());
      await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'descending');
      const b = Number(await firstCell(page, 'amount').getAttribute('data-value'));
      expect(b).toBeGreaterThan(a);
      await expect(amount).toBeFocused(); // the button is still the same node
      await afterView(page, () => page.getByRole('button', { name: 'Name' }).click());
      expect(await page.locator('th[aria-sort]').count()).toBe(1);
      await expect(page).toHaveURL(/sort=name&dir=ascending/);
    });

    test('rows are the server\'s nodes, reordered rather than rebuilt', async ({ page }) => {
      await afterView(page, () => page.getByLabel('Rows per page').selectOption('all')); // so the row stays on the page after sorting
      const before = await page.locator('tbody tr').first().getAttribute('data-id');
      await page.evaluate(() => { document.querySelector('tbody tr').dataset.marker = 'kept'; });
      await afterView(page, () => page.getByRole('button', { name: 'Name' }).click());
      await afterView(page, () => page.getByRole('button', { name: 'Name' }).click());
      await expect(page.locator(`tbody tr[data-id="${before}"]`)).toHaveAttribute('data-marker', 'kept');
    });

    test('filtering per keystroke updates the caption, the count and the live region', async ({ page }) => {
      const box = page.getByLabel('Filter rows');
      await box.focus();
      await afterView(page, () => page.keyboard.type('lon'));
      await expect(page.locator('caption')).toContainText('rows match “lon”');
      await expect(status(page)).toContainText(/\d+ of 300 rows match “lon”/);
      for (const row of await page.locator('tbody tr').all()) await expect(row).toContainText(/lon/i);
      await afterView(page, () => page.keyboard.type('xyz'));
      await expect(page.locator('tbody tr')).toHaveCount(0);
      await expect(status(page)).toHaveText('0 of 300 rows match “lonxyz”.');
      await expect(page).toHaveURL(/q=lonxyz/);
    });

    test('paging in place keeps aria-rowcount and aria-rowindex true to the whole set', async ({ page }) => {
      await expect(page.locator('table')).toHaveAttribute('aria-rowcount', '301');
      await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click());
      await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-rowindex', '52');
      await expect(page.getByText('Page 2 of 6', { exact: true })).toBeVisible();
      await expect(status(page)).toHaveText('300 rows. Page 2 of 6.');
      await afterView(page, () => page.getByLabel('Rows per page').selectOption('all'));
      await expect(page.locator('tbody tr')).toHaveCount(300);
      expect(await page.locator('table').getAttribute('aria-rowcount')).toBeNull();
      await expect(page.getByRole('button', { name: 'Next page' })).toHaveAttribute('aria-disabled', 'true');
    });

    test('a reload lands on the same state, and so does the no-JS page', async ({ page, context }) => {
      await afterView(page, () => page.getByRole('button', { name: 'City' }).click());
      await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click());
      const url = page.url();
      await page.reload(); await ready(page, engine);
      await expect(page.locator('th[data-column="city"]')).toHaveAttribute('aria-sort', 'ascending');
      await expect(page.getByText('Page 2 of 6', { exact: true })).toBeVisible();
      const nojs = await (await context.browser().newContext({ javaScriptEnabled: false })).newPage();
      await nojs.goto(url);
      await expect(nojs.locator('th[data-column="city"]')).toHaveAttribute('aria-sort', 'ascending');
      await expect(nojs.getByText('Page 2 of 6', { exact: true })).toBeVisible();
    });
  });
}

test('server-side pages: the browser holds one page, the server sorts and filters, the indices still count the whole set', async ({ page }) => {
  await page.goto('/table/?n=2000&source=server');
  await ready(page, 'remote');
  await expect(page.locator('table')).toHaveAttribute('aria-rowcount', '2001');
  await afterView(page, () => page.getByRole('button', { name: 'Amount' }).click());
  await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
  const first = Number(await firstCell(page, 'amount').getAttribute('data-value'));
  expect(first).toBeLessThan(5);
  await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click());
  await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-rowindex', '52');
  await expect(page.locator('tbody tr')).toHaveCount(50);
  await afterView(page, () => page.getByLabel('Filter rows').fill('zürich'));
  await expect(status(page)).toContainText(/\d+ of 2,000 rows match/);
});

test('page-sizes on the element: its own options replace the server\'s, the current size among them, and they apply', async ({ page }) => {
  await page.goto('/table/?n=120&sizes=10,20,all&size=30');
  await ready(page);
  const select = page.getByLabel('Rows per page');
  expect(await select.locator('option').allTextContents()).toEqual(['10', '20', '30', 'All']);
  await expect(select).toHaveValue('30');
  await afterView(page, () => select.selectOption('20'));
  await expect(page.locator('tbody tr')).toHaveCount(20);
  await expect(page).toHaveURL(/size=20/);
  await expect(page.getByLabel('Filter rows')).toHaveAttribute('placeholder', /^city:/);
});
