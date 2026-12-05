// Level 0 Go to folder (spec/03 NOJS-32b, 02 HTML-11a): the field is part of the one POST form and works without script.
import { test, expect, rows, v3only } from '../helpers.mjs';

const field = (page) => page.getByRole('combobox', { name: /^Go to folder/ });
const uploadDir = (page) => page.locator('input[name="eureka__upload-dir"]');

test.beforeEach(async ({ page }) => { v3only('Go to folder (#105)'); await page.goto('/nojs'); });

test('HTML-11a NOJS-32b the field sits in the root form with completion from the server tree and its own Go button', async ({ page }) => {
  const input = field(page);
  await expect(input).toHaveAttribute('name', 'eureka__goto');
  await expect(input).toHaveAttribute('type', 'text');
  expect(await input.evaluate((el) => el.form?.classList.contains('eureka'))).toBe(true); // forms do not nest: no GET form of its own
  const options = await page.locator('datalist#eureka__goto-list option').evaluateAll((els) => els.map((o) => o.value));
  expect(options).toEqual(expect.arrayContaining(['assets', 'assets/img', 'assets/img/redwoods', 'uploads']));
  await expect(input).toHaveAttribute('list', 'eureka__goto-list');
  await expect(page.getByRole('button', { name: 'Go', exact: true })).toHaveAttribute('value', 'goto');
  await expect(input).toHaveAccessibleDescription(/Type a folder path in filesystem, such as assets\/img/);
});

test('NOJS-32b Enter in the field goes there, slashes and space optional', async ({ page }) => {
  await field(page).fill(' /assets/img/redwoods/ ');
  await field(page).press('Enter'); // submits through the form's default button ("Set Directory"); the field still wins
  await expect(uploadDir(page)).toHaveValue('assets/img/redwoods');
  await expect(rows(page)).toHaveCount(24);
  await expect(page.locator('#eureka__goto-status')).toHaveCount(0);
});

test('NOJS-32b the Go button goes there', async ({ page }) => {
  await field(page).fill('assets/docs');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(uploadDir(page)).toHaveValue('assets/docs');
  await expect(page.getByLabel('Browse Directory')).toHaveValue('0||assets/docs');
});

test('NOJS-32b an unknown path re-renders the same folder with a notice, the text kept and focus back in the field', async ({ page }) => {
  await field(page).fill('assets/nowhere');
  const [response] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), field(page).press('Enter')]);
  expect(response.status()).toBe(200); // never an error page
  await expect(uploadDir(page)).toHaveValue('assets/img');
  const notice = page.getByRole('status').filter({ hasText: 'There is no folder assets/nowhere in filesystem.' });
  await expect(notice).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(field(page)).toHaveValue('assets/nowhere');
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAccessibleDescription(/^There is no folder assets\/nowhere in filesystem\./);
  await expect(field(page)).not.toHaveAttribute('aria-invalid', /.*/);
  // a file is not a folder either
  await field(page).fill('assets/img/schildpad.jpg');
  await field(page).press('Enter');
  await expect(page.getByRole('status').filter({ hasText: 'There is no folder assets/img/schildpad.jpg in filesystem.' })).toBeVisible();
});
