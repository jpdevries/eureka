// Level 1 Go to folder (spec/02 HTML-11a, 05 KEY-07a/KEY-B6a, 11 MS-43): completion from the loaded tree, branches fetched on
// demand, Enter navigates with focus left in the field, and an unknown path is a notification rather than an error.
import { test, expect, openDirectory, rows, focusRow, chord, sourcePanelToggle, dismissNotification, axeCheck, v3only } from '../helpers.mjs';

const field = (page) => page.getByRole('combobox', { name: /^Go to folder/ });
const listed = (page) => page.locator('datalist#eureka__goto-list option').evaluateAll((els) => els.map((o) => o.value));

test.beforeEach(() => { v3only('Go to folder (#105)'); });

test('KEY-07a KEY-B6a the shortcut focuses the field; Enter goes there and focus stays', async ({ page }) => {
  await openDirectory(page);
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press(chord('goToFolder'));
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+G');
  await page.keyboard.type('/assets/img/redwoods/');
  await page.keyboard.press('Enter');
  await expect(rows(page)).toHaveCount(24);
  await expect(field(page)).toBeFocused(); // KEY-B4: focus stays on the control that caused the change
  await expect(field(page)).toHaveValue('assets/img/redwoods');
  await expect(page.getByLabel('Browse Directory')).toHaveValue('0||assets/img/redwoods');
  // the Go button does the same
  await field(page).fill('assets/docs');
  await page.getByRole('button', { name: 'Go', exact: true }).click();
  await expect(page.getByLabel('Browse Directory')).toHaveValue('0||assets/docs');
});

test('HTML-11a the field is in the toolbar whether or not the source panel is open', async ({ page }) => {
  await openDirectory(page);
  const toolbar = page.getByRole('toolbar', { name: 'Listing controls' });
  await expect(toolbar.getByRole('combobox', { name: /^Go to folder/ })).toBeVisible();
  await sourcePanelToggle(page).click();
  await expect(toolbar.getByRole('combobox', { name: /^Go to folder/ })).toBeVisible();
});

test('HTML-11a MS-43 completion grows past the loaded depth as the user types', async ({ page }) => {
  const treeRequests = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.endsWith('/sources/0') && !u.searchParams.has('path')) treeRequests.push(u.search); });
  await page.goto('/index.html');
  await page.locator('eureka-browser').evaluate((el) => { el.setAttribute('no-storage', ''); el.setAttribute('tree-depth', '1'); });
  await dismissNotification(page);
  await expect.poll(() => listed(page)).toEqual(expect.arrayContaining(['assets', 'uploads']));
  expect((await listed(page)).every((p) => !p.includes('/'))).toBe(true); // only the first level is loaded
  await field(page).fill('assets/');
  await expect.poll(() => listed(page)).toEqual(expect.arrayContaining(['assets/docs', 'assets/img']));
  expect(treeRequests.some((q) => q.includes('tree=assets'))).toBe(true);
  // Enter walks the rest of the path, fetching each cut-off level on the way
  await field(page).fill('assets/docs/scans');
  await field(page).press('Enter');
  await expect(page.getByRole('row', { name: /^scan\.tif/ })).toHaveCount(1);
  await expect(field(page)).toBeFocused();
});

test('HTML-11a an unknown path is an info notification; the folder, the text and focus stay', async ({ page }) => {
  await openDirectory(page);
  await field(page).fill('assets/nowhere');
  await field(page).press('Enter');
  const notice = page.getByRole('status').filter({ hasText: 'There is no folder assets/nowhere in filesystem.' });
  await expect(notice).toBeVisible();
  await expect(page.getByRole('alert').locator('.eureka__notification')).toHaveCount(0);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('assets/nowhere');
  await expect(field(page)).not.toHaveAttribute('aria-invalid', /.*/);
  await expect(page.getByLabel('Browse Directory')).toHaveValue('0||assets/img');
  await expect(rows(page)).toHaveCount(11);
  await field(page).press('Enter'); // again: the notice is replaced, not stacked
  await expect(page.locator('.eureka__notification').filter({ hasText: 'There is no folder' })).toHaveCount(1);
  await axeCheck(page, 'goto-not-found');
});

test('KEY-A5 the shortcuts reference lists Go to folder', async ({ page }) => {
  await openDirectory(page);
  await page.getByRole('button', { name: 'Keyboard Shortcuts' }).click();
  const row = page.getByRole('dialog').getByRole('row', { name: /Go to a folder by its path/ });
  await expect(row).toHaveCount(1);
  await expect(row.locator('kbd').last()).toHaveText('G');
});

test('LAY-14 on a phone the label sits over a full-width field with Go beside it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await openDirectory(page);
  const input = await field(page).boundingBox();
  const label = await page.locator('label[for="eureka__goto"]').boundingBox();
  const go = await page.getByRole('button', { name: 'Go', exact: true }).boundingBox();
  expect(input.y).toBeGreaterThanOrEqual(label.y + label.height - 1);
  expect(Math.abs(go.y - input.y)).toBeLessThan(input.height); // same line
  const select = await page.getByLabel('Browse Directory').boundingBox(); // a full-width control (LAY-14)
  expect(Math.abs(input.x - select.x)).toBeLessThan(2);
  expect(Math.abs(go.x + go.width - (select.x + select.width))).toBeLessThan(2);
  await axeCheck(page, 'goto-narrow');
});
