// Level 1 Refresh (spec/02 HTML-11b, 05 KEY-07b/KEY-B6b, 07 STATE-22): a change made elsewhere shows up without leaving the
// folder, and the refresh keeps the filter, focus and selection instead of navigating.
import { test, expect, openDirectory, rows, rowNamed, focusRow, chord, pngFile, axeCheck, dismissNotification, v3only, chooseModeRadio } from '../helpers.mjs';

const API = '/assets/components/eureka/media/sources/0';
const refreshButton = (page) => page.getByRole('toolbar', { name: 'Listing controls' }).getByRole('button', { name: /^Refresh/ });
const announcer = (page) => page.locator('[data-announcer]');

/** Changes the folder behind the browser's back, as another user or tab would. */
async function uploadElsewhere(page, name, cd = 'assets/img') {
  const file = pngFile(name);
  const res = await page.request.post(`${API}?path=${encodeURIComponent(cd)}`, { multipart: { eureka__uploadFiles: { name: file.name, mimeType: file.mimeType, buffer: file.buffer } } });
  expect(res.ok()).toBe(true);
}
async function deleteElsewhere(page, path) {
  const res = await page.request.delete(`${API}?path=${encodeURIComponent(path)}`);
  expect(res.ok()).toBe(true);
}

test.beforeEach(() => { v3only('Refresh (#145)'); });

test('HTML-11b the button shows a change made elsewhere, announces it and keeps focus', async ({ page }) => {
  await openDirectory(page, 'assets/img');
  await expect(rows(page)).toHaveCount(11);
  const button = refreshButton(page);
  await expect(button).toHaveAccessibleName('Refresh assets/img');
  await expect(button).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+R');
  await uploadElsewhere(page, 'from-elsewhere.png');
  await expect(rowNamed(page, 'from-elsewhere.png')).toHaveCount(0); // polling is off by default
  await page.locator('eureka-browser').evaluate((el) => el.addEventListener('eureka-navigate', () => { window.__navigated = (window.__navigated ?? 0) + 1; }));
  await button.focus();
  await button.press('Enter');
  await expect(rowNamed(page, 'from-elsewhere.png')).toBeVisible();
  await expect(rows(page)).toHaveCount(12);
  await expect(announcer(page)).toHaveText('Refreshed assets/img. 12 items');
  await expect(button).toBeFocused();
  await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  expect(await page.evaluate(() => window.__navigated ?? 0)).toBe(0); // in place, not a navigation (STATE-22)
  await axeCheck(page);
});

test('KEY-07b KEY-B6b the shortcut refreshes; the filter stays, and a focused row that went away hands focus to the next', async ({ page }) => {
  await openDirectory(page, 'assets/img');
  const filter = page.locator('input[name="eureka__filter"]');
  await filter.fill('.');
  const before = await rows(page).count();
  const order = await rows(page).evaluateAll((els) => els.map((r) => r.dataset.path));
  const victim = order[1];
  const victimRow = page.locator(`tbody > tr[data-path="${victim}"]`);
  await victimRow.scrollIntoViewIfNeeded();
  await victimRow.focus();
  await deleteElsewhere(page, victim);
  await page.keyboard.press(chord('refresh'));
  await expect(rows(page)).toHaveCount(before - 1);
  await expect(filter).toHaveValue('.');
  await expect(page.locator(`tbody > tr[data-path="${order[2]}"]`)).toBeFocused(); // the row that took its place (KEY-B3)
});

test('STATE-22 a refresh keeps the checked items that are still there', async ({ page }) => {
  await openDirectory(page, 'assets/img');
  await chooseModeRadio(page, 'multiple').check(); // the shortcut needs focus inside the instance; the radio does not
  const first = await focusRow(page, 'schildpad.jpg');
  await first.press(' ');
  await expect(first.getByRole('checkbox')).toBeChecked();
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await uploadElsewhere(page, 'another.png');
  await refreshButton(page).click();
  await expect(rowNamed(page, 'another.png')).toBeVisible();
  await expect(rowNamed(page, 'schildpad.jpg')).toHaveAttribute('aria-selected', 'true');
});

test('STATE-22 polling (intervals.fetchDirectoryContents) refreshes in place too', async ({ page }) => {
  await page.goto('/');
  await page.locator('eureka-browser').evaluate((el) => { el.config = { ...(el.config ?? {}), intervals: { fetchDirectoryContents: 1000 } }; });
  await dismissNotification(page);
  await page.getByLabel('Browse Directory').selectOption('0||assets/img');
  await expect(rows(page)).toHaveCount(11);
  await focusRow(page, 'schildpad.jpg');
  await uploadElsewhere(page, 'polled.png');
  await expect(rowNamed(page, 'polled.png')).toBeVisible({ timeout: 5000 });
  await expect(rowNamed(page, 'schildpad.jpg')).toBeFocused(); // a quiet refresh: focus stays and nothing is announced
  await expect(announcer(page)).not.toHaveText(/^Refreshed/);
});
