// A column `format` (GRID-51a) on the demo's `?cells=1&dates=short` pages: the date-time column shows the date alone,
// the full form stays in the cell for a screen reader, a pointer and, in grid mode, the focused cell.
import { test, expect, ready, violations } from './helpers.mjs';

const FULL = /^\w{3} \d{1,2}, \d{4}, \d{1,2}:\d{2} [AP]M P[DS]T$/;
const SHORT = /^\w{3} \d{1,2}, \d{4}$/;
const cell = (page) => page.locator('tbody tr:first-child td[data-column="when"]');

test('without script: the header carries data-format, the cell the short text, the title and the hidden full form', async ({ page, javaScriptEnabled }) => {
  test.skip(javaScriptEnabled, 'the no-JS project');
  await page.goto('/baseline/?cells=1&dates=short&n=30');
  await expect(page.locator('th[data-column="when"]')).toHaveAttribute('data-format', '{"dateStyle":"medium"}');
  const time = cell(page).locator('time');
  const full = await time.getAttribute('title');
  expect(full).toMatch(FULL);
  expect(await time.evaluate((t) => t.firstChild.textContent)).toMatch(SHORT);
  const hidden = time.locator('.a11y-table__full');
  await expect(hidden).toHaveText(` (${full})`);
  await expect(hidden).not.toBeInViewport(); // visually hidden
  await expect(cell(page)).toHaveAccessibleName(`${await time.evaluate((t) => t.firstChild.textContent)} (${full})`); // what a screen reader reads: the short text, then the full form
  expect(await page.locator('tbody td[data-column="when"] .a11y-table__full').count()).toBe(await page.locator('tbody td[data-column="when"] time').count());
});

test('enhanced: the element formats new rows the same way, the full form opens with the cell in grid mode, and axe passes', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'the enhanced project');
  await page.goto('/grid/?cells=1&dates=short&n=60&size=25');
  await ready(page);
  const time = cell(page).locator('time');
  expect(await time.evaluate((t) => t.firstChild.textContent)).toMatch(SHORT);
  // a row the element draws (page 2) is formatted like the server's
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('status')).toContainText('Page 2');
  expect(await time.evaluate((t) => t.firstChild.textContent)).toMatch(SHORT);
  await expect(time).toHaveAttribute('title', FULL);
  // the focused cell shows the full form in place; it hides again when focus leaves
  const hidden = cell(page).locator('.a11y-table__full');
  await expect(hidden).not.toBeInViewport();
  await cell(page).focus();
  await expect(cell(page)).toBeFocused();
  await expect(hidden).toBeInViewport();
  expect(await hidden.evaluate((el) => getComputedStyle(el).position)).toBe('static');
  await page.keyboard.press('ArrowDown');
  await expect(hidden).not.toBeInViewport();
  // sorting still goes by the instant: the short texts come out in instant order
  await page.locator('th[data-column="when"] button').click();
  await expect(page.locator('th[data-column="when"]')).toHaveAttribute('aria-sort', /./);
  const values = await page.locator('tbody td[data-column="when"]').evaluateAll((tds) => tds.map((td) => td.dataset.value));
  const sorted = [...values].sort();
  expect(values.join() === sorted.join() || values.join() === sorted.reverse().join()).toBe(true);
  expect(await violations(page)).toEqual([]);
});
