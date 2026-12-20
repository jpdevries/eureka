// A failed `src` view is not silent (GRID-96): the table keeps what it shows, the status region says what could not
// be loaded, a visible message offers Try again, and the next view that loads clears it.
import { test, expect, ready, afterView, status } from './helpers.mjs';

const error = (page) => page.locator('.a11y-table__error');
const tryAgain = (page) => error(page).getByRole('button', { name: 'Try again' });

test('a sort the server fails: aria-sort, the URL and the order stay; announced; Try again loads it and focus returns to the header', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  let fail = true;
  await page.route('**/rows.json*', (route) => (fail && route.request().url().includes('sort=') ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"no"}' }) : route.continue()));
  await page.goto('/table/?source=server&n=300');
  await ready(page);
  const first = await page.locator('tbody tr').first().getAttribute('data-id');
  const url = page.url();
  const amount = page.getByRole('button', { name: 'Amount' });
  await amount.click();
  await expect(status(page)).toHaveText("Couldn't load the sorted view. Try again.");
  await expect(error(page)).toHaveText("Couldn't load the sorted view. Try again");
  await expect(tryAgain(page)).toBeVisible();
  expect(await page.locator('th[data-column="amount"]').getAttribute('aria-sort')).toBeNull();
  expect(page.url()).toBe(url);
  expect(await page.locator('tbody tr').first().getAttribute('data-id')).toBe(first);
  await expect(amount).toBeFocused();
  // a retry that fails again keeps the message, and the button keeps focus
  await tryAgain(page).click();
  await expect(tryAgain(page)).toBeFocused();
  await expect(error(page)).toHaveText("Couldn't load the sorted view. Try again");
  fail = false;
  await afterView(page, () => tryAgain(page).click());
  await expect(error(page)).toHaveCount(0);
  await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
  await expect(status(page)).toHaveText('Sorted by Amount, ascending. 300 rows. Page 1 of 6.');
  expect(page.url()).toContain('sort=amount');
  await expect(amount).toBeFocused();
});

test('a filter and a page the server fails name what they asked for, the size select goes back, and the next change that loads clears the message', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  let failOn = 'q=';
  await page.route('**/rows.json*', (route) => (failOn && route.request().url().includes(failOn) ? route.fulfill({ status: 503, body: 'down' }) : route.continue()));
  await page.goto('/table/?source=server&n=300');
  await ready(page);
  await page.getByLabel('Filter rows').fill('ada');
  await expect(status(page)).toHaveText("Couldn't load the filtered view. Try again.");
  expect(page.url()).not.toContain('q=');
  failOn = 'page=2';
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(status(page)).toHaveText("Couldn't load page 2. Try again.");
  await expect(page.getByText('Page 1 of 6', { exact: true })).toBeVisible();
  failOn = 'size=all';
  await page.getByLabel('Rows per page').selectOption('all');
  await expect(status(page)).toHaveText("Couldn't load the view. Try again.");
  await expect(page.getByLabel('Rows per page')).toHaveValue('50');
  failOn = '';
  await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click());
  await expect(error(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('300 rows. Page 2 of 6.');
});

test('the first fetch fails (src-hydrate="fetch"): the server rows stay, the element is ready, and Try again hydrates the view', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  let fail = true;
  await page.route('**/rows.json*', (route) => (fail ? route.abort('failed') : route.continue()));
  await page.goto('/table/?source=server&n=300&sort=amount&dir=descending&hydrate=fetch'); // without it the first view is the markup's and nothing is fetched (GRID-62a)
  await ready(page);
  await expect(page.locator('tbody tr')).toHaveCount(50);
  await expect(status(page)).toHaveText("Couldn't load the table. Try again.");
  await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'descending'); // the server's markup
  fail = false;
  await afterView(page, () => tryAgain(page).click());
  await expect(error(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('Sorted by Amount, descending. 300 rows. Page 1 of 6.');
});

test("the demo's fail knob: /rows.json answers 500 for the named parameter", async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  await page.goto('/table/?source=server&n=300&fail=sort');
  await ready(page);
  await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click()); // other views load
  await page.getByRole('button', { name: 'Amount' }).click();
  await expect(status(page)).toHaveText("Couldn't load the sorted view. Try again.");
  await expect(page.getByText('Page 2 of 6', { exact: true })).toBeVisible();
});
