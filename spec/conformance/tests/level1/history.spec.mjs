// Level 1 location in the URL (spec/07 STATE-53, 01 `history`): the folder is in the page's query string in the Level 0
// GET's own format, the focused item is the fragment, Back walks folders, and a link opens where it points.
import { test, expect, rows, rowNamed, focusRow, dismissNotification, v3only } from '../helpers.mjs';

const browseSelect = (page) => page.getByLabel('Browse Directory');
const params = (page) => { const u = new URL(page.url()); return { source: u.searchParams.get('source'), path: u.searchParams.get('path'), hash: decodeURIComponent(u.hash.slice(1)) }; };

/** Loads `url` and turns `history` on, which restarts the element so it reads the URL as at init. */
async function openWithHistory(page, url = '/', { storage = false } = {}) {
  await page.goto(url);
  await page.locator('eureka-browser').evaluate((el, storage) => { if (!storage) el.setAttribute('no-storage', ''); el.setAttribute('no-welcome', ''); el.setAttribute('history', ''); }, storage);
  await expect(rows(page).first()).toBeVisible();
}

test.beforeEach(() => { v3only('location in the URL (#101)'); });

test('STATE-53 moving to a folder pushes ?source=&path=; Back and Forward walk the folders', async ({ page }) => {
  await openWithHistory(page);
  await browseSelect(page).selectOption('0||assets/img');
  await expect(rows(page)).toHaveCount(11);
  await expect.poll(() => params(page)).toMatchObject({ source: '0', path: 'assets/img' });
  await browseSelect(page).selectOption('0||assets/img/redwoods');
  await expect(rows(page)).toHaveCount(24);
  await expect.poll(() => params(page)).toMatchObject({ source: '0', path: 'assets/img/redwoods' });
  await page.goBack();
  await expect(rows(page)).toHaveCount(11);
  await expect(browseSelect(page)).toHaveValue('0||assets/img');
  expect(params(page)).toMatchObject({ path: 'assets/img' });
  await page.goForward();
  await expect(rows(page)).toHaveCount(24);
  await expect(browseSelect(page)).toHaveValue('0||assets/img/redwoods');
});

test('STATE-53 the focused item is the fragment, replaced rather than pushed', async ({ page }) => {
  await openWithHistory(page);
  await browseSelect(page).selectOption('0||assets/img');
  await expect.poll(() => params(page).path).toBe('assets/img');
  const length = await page.evaluate(() => history.length);
  const row = await focusRow(page, 'schildpad.jpg');
  const id = await row.getAttribute('id');
  await expect.poll(() => params(page).hash).toBe(id);
  await page.keyboard.press('ArrowDown');
  const next = await page.evaluate(() => document.activeElement?.id);
  await expect.poll(() => params(page).hash).toBe(next);
  expect(await page.evaluate(() => history.length)).toBe(length); // focus moves never add entries
});

test('STATE-53 a link opens its folder with its item focused, over the persisted location', async ({ page }) => {
  await openWithHistory(page, '/', { storage: true });
  await browseSelect(page).selectOption('0||assets/img');
  const row = await focusRow(page, 'schildpad.jpg');
  const id = await row.getAttribute('id');
  await expect.poll(() => params(page).hash).toBe(id);
  const link = page.url();
  // elsewhere first, so a remembered location would point away from the link
  await browseSelect(page).selectOption('0||uploads');
  await expect.poll(() => params(page).path).toBe('uploads');
  expect(await page.evaluate(() => Object.keys(localStorage).some((k) => localStorage.getItem(k)?.includes('uploads')))).toBe(true); // remembered
  await openWithHistory(page, link, { storage: true });
  await expect(browseSelect(page)).toHaveValue('0||assets/img');
  await expect(rowNamed(page, 'schildpad.jpg')).toBeFocused();
});

test('STATE-53 the same link works without script (03 NOJS-32b)', async ({ page }) => {
  await openWithHistory(page);
  await browseSelect(page).selectOption('0||assets/img/redwoods');
  await expect.poll(() => params(page).path).toBe('assets/img/redwoods');
  const { search } = new URL(page.url());
  await page.goto(`/nojs${search}`);
  await expect(page.locator('tbody > tr[data-path^="assets/img/redwoods/"]')).toHaveCount(24);
});

test('STATE-53 with history off the URL never changes', async ({ page }) => {
  await page.goto('/');
  await dismissNotification(page);
  const before = page.url();
  await browseSelect(page).selectOption('0||assets/img');
  await expect(rows(page)).toHaveCount(11);
  await focusRow(page, 'schildpad.jpg');
  await page.waitForTimeout(400);
  expect(page.url()).toBe(before);
});
