// The frame layout (`frame` attribute, `.a11y-table--frame` without the element): filter and status pinned at the top,
// pagination pinned at the bottom, the table scrolling between them with its header row stuck. Runs with and without
// script.
import { test, expect, ready, afterView, violations } from './helpers.mjs';

const inViewport = async (locator) => {
  const box = await locator.boundingBox();
  const vp = await locator.page().viewportSize();
  return !!box && box.y >= 0 && box.y + box.height <= vp.height && box.x >= 0;
};
const scroller = (page) => page.locator('.a11y-table__scroll');

test('pagination stays on screen while the table scrolls under a stuck header', async ({ page, javaScriptEnabled }) => {
  await page.goto(`/${javaScriptEnabled ? 'table' : 'baseline'}/?frame=1&n=1000&size=250`);
  if (javaScriptEnabled) await ready(page);
  await expect(page.locator('tbody tr')).toHaveCount(250);
  const nav = page.getByRole('navigation', { name: 'Pagination' });
  const filter = page.getByLabel('Filter rows');
  const nameHeader = page.locator('th[data-column="name"]');
  const lastRow = page.locator('tbody tr').last();
  expect(await inViewport(nav)).toBe(true);
  expect(await inViewport(filter)).toBe(true);
  expect(await inViewport(lastRow)).toBe(false); // 250 rows do not fit: the scroller is what scrolls
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBe(true); // the page itself does not
  const s = scroller(page);
  expect(await s.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  await s.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  expect(await inViewport(lastRow)).toBe(true);
  expect(await inViewport(nameHeader)).toBe(true); // stuck
  expect(await inViewport(nav)).toBe(true);
  expect(await inViewport(filter)).toBe(true);
  if (javaScriptEnabled) expect(await violations(page)).toEqual([]); // axe is script; the no-JS DOM is covered by axe.spec with the bundle blocked
});

test('hidden text inside the rows stays inside the scroller: the page does not grow a scrollbar of its own', async ({ page, javaScriptEnabled }) => {
  await page.goto(`/${javaScriptEnabled ? 'table' : 'baseline'}/?frame=1&cells=1&select=1&n=1000&size=250`); // action context and "Select {row}" text in every row
  if (javaScriptEnabled) await ready(page);
  await expect(page.locator('tbody tr')).toHaveCount(250);
  expect(await page.evaluate(() => [document.documentElement.scrollHeight <= window.innerHeight + 1, document.documentElement.scrollWidth <= window.innerWidth + 1])).toEqual([true, true]);
  expect(await scroller(page).evaluate((el) => getComputedStyle(el).position)).toBe('relative');
});

test('the frame releases below 48em wide or 34em tall (reflow), unless it says always', async ({ page, javaScriptEnabled }) => {
  const url = (frame) => `/${javaScriptEnabled ? 'table' : 'baseline'}/?frame=${frame}&n=1000&size=250`;
  const state = () => page.evaluate(() => { const el = document.querySelector('a11y-table, .a11y-table--frame'), s = el.querySelector('.a11y-table__scroll'); return { display: getComputedStyle(el).display, sticky: getComputedStyle(el.querySelector('thead th')).position, overflowX: getComputedStyle(s).overflowX, pageScrolls: document.documentElement.scrollHeight > window.innerHeight + 1, scrollerScrolls: s.scrollHeight > s.clientHeight + 1 }; });
  await page.goto(url(1));
  if (javaScriptEnabled) await ready(page);
  expect(await state()).toEqual({ display: 'flex', sticky: 'sticky', overflowX: 'auto', pageScrolls: false, scrollerScrolls: true });
  await page.setViewportSize({ width: 360, height: 640 }); // a phone, or 400% zoom of a desktop window
  expect(await state()).toEqual({ display: 'block', sticky: 'static', overflowX: 'auto', pageScrolls: true, scrollerScrolls: false });
  await page.setViewportSize({ width: 1280, height: 500 }); // wide but short
  expect((await state()).display).toBe('block');
  await page.setViewportSize({ width: 1280, height: 720 });
  expect((await state()).display).toBe('flex');
  await page.goto(url('always'));
  if (javaScriptEnabled) await ready(page);
  await page.setViewportSize({ width: 360, height: 640 });
  expect(await state()).toMatchObject({ display: 'flex', sticky: 'sticky', overflowX: 'auto', scrollerScrolls: true }); // kept (the demo's stacked facets may outgrow this viewport on their own)
});

test('with script: a new page starts at the top, and Control+End in grid mode scrolls the last row into view below the header', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  await page.goto('/grid/?frame=1&n=1000&size=250');
  await ready(page);
  const s = scroller(page);
  await page.locator('tbody td').first().focus();
  await page.keyboard.press('Control+End');
  const last = page.locator('tbody tr').last().locator('td').last();
  await expect(last).toBeFocused();
  expect(await inViewport(last)).toBe(true);
  expect(await inViewport(page.getByRole('navigation', { name: 'Pagination' }))).toBe(true);
  await page.keyboard.press('Control+Home');
  await page.keyboard.press('ArrowDown');
  // scrolled: the focused row must not be hidden under the stuck header
  const header = await page.locator('thead').boundingBox();
  const cell = await page.locator('tbody tr').first().locator('td').first().boundingBox();
  expect(cell.y).toBeGreaterThanOrEqual(header.y + header.height - 1);
  await s.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('Page 2 of 4', { exact: true })).toBeVisible();
  expect(await s.evaluate((el) => el.scrollTop)).toBe(0);
});

test('with script: a sort or a filter starts at the top of the frame, focus staying where the change was made; a group toggle keeps the place', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  await page.goto('/table/?frame=1&n=1000&size=250');
  await ready(page);
  const s = scroller(page);
  const down = () => s.evaluate((el) => { el.scrollTop = 3800; return el.scrollTop; });
  expect(await down()).toBeGreaterThan(1000);
  const joined = page.getByRole('button', { name: 'Joined' });
  await afterView(page, () => joined.click());
  expect(await s.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(joined).toBeFocused();
  await expect(page.locator('th[data-column="joined"]')).toHaveAttribute('aria-sort', 'ascending');
  await down();
  const box = page.getByLabel('Filter rows');
  await box.fill('a');
  await expect(page.locator('a11y-table')).toHaveAttribute('data-ready');
  await expect.poll(() => s.evaluate((el) => el.scrollTop)).toBe(0);
  await expect(box).toBeFocused();
  // a toggle keeps the place
  await box.fill('');
  await page.getByLabel('Group by').first().selectOption('country');
  await expect(page.locator('tbody tr[data-group]').first()).toBeVisible();
  await page.locator('tbody tr[data-group] button[data-toggle]').nth(5).scrollIntoViewIfNeeded();
  const before = await s.evaluate((el) => el.scrollTop);
  expect(before).toBeGreaterThan(0);
  await afterView(page, () => page.locator('tbody tr[data-group] button[data-toggle]').nth(5).click());
  expect(Math.abs((await s.evaluate((el) => el.scrollTop)) - before)).toBeLessThan(2);
});

// GRID-94a: while the frame's scroller scrolls the rows, the keys that page a page page it.
test('the keys page the scroller: Page Up, Page Down, Home and End from the filter and the pagination; a page of rows in grid mode and rows mode, the current row keeping its place', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'the keys are script');
  const s = scroller(page);
  const top = () => s.evaluate((el) => el.scrollTop);
  const pageHeight = () => s.evaluate((el) => el.clientHeight - el.querySelector('thead').offsetHeight);
  const bodyIndex = (locator) => locator.evaluate((el) => [...el.closest('tbody').querySelectorAll('tr[data-id]')].indexOf(el.closest('tr')));
  const y = async (locator) => (await locator.boundingBox()).y;

  // table mode: from the head and the foot the keys scroll the rows, as outside the frame they would scroll the page
  await page.goto('/table/?frame=1&n=1000&size=250');
  await ready(page);
  const ph = await pageHeight();
  await page.getByLabel('Filter rows').focus();
  await page.keyboard.press('PageDown');
  expect(await top()).toBe(ph); // one page: the scroller's height under the stuck header row
  await page.keyboard.press('Home'); // the field's own Home (its caret): the scroller stays
  expect(await top()).toBe(ph);
  await expect(page.getByLabel('Filter rows')).toBeFocused();
  await page.getByRole('navigation', { name: 'Pagination' }).getByRole('button').last().focus();
  await page.keyboard.press('End');
  expect(await s.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 1)).toBe(true);
  await page.keyboard.press('Home');
  expect(await top()).toBe(0);
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageDown');
  await page.keyboard.press('PageUp');
  expect(await top()).toBe(ph);
  await page.getByRole('button', { name: 'Name' }).focus(); // a control inside the scroller pages it the same way
  await page.keyboard.press('PageUp');
  expect(await top()).toBe(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(0); // the page never moved

  // grid mode: a Page key moves the current cell a page of rows and the rows scroll with it (a taller window: the head takes most of 720px)
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/grid/?frame=1&n=1000&size=250');
  await ready(page);
  const firstCell = page.locator('tbody tr').first().locator('td').first();
  await firstCell.click();
  await expect(firstCell).toBeFocused();
  const rowHeight = await page.locator('tbody tr').first().evaluate((el) => el.getBoundingClientRect().height);
  const step = Math.floor((await pageHeight()) / rowHeight);
  expect(step).toBeGreaterThanOrEqual(3);
  const y0 = await y(firstCell);
  await page.keyboard.press('PageDown');
  const current = page.locator('tbody td:focus');
  expect(await bodyIndex(current)).toBe(step);
  expect(Math.abs((await y(current)) - y0)).toBeLessThan(2); // the current row kept its place on screen: the rows under it are the next page
  expect(await top()).toBeGreaterThan(0);
  await page.keyboard.press('PageUp');
  await expect(firstCell).toBeFocused();
  expect(await top()).toBe(0);
  await page.locator('a11y-table').evaluate((el) => el.setAttribute('page-step', '3')); // set, the attribute wins
  await page.keyboard.press('PageDown');
  expect(await bodyIndex(current)).toBe(3);

  // rows mode: the same from a row, and from a control in it
  await page.goto('/table/?rows=1&cells=1&frame=1&n=1000&size=250');
  await ready(page);
  const firstRow = page.locator('tbody tr[data-id]').first();
  await firstRow.focus();
  const rowsPerPage = Math.floor((await pageHeight()) / await firstRow.evaluate((el) => el.getBoundingClientRect().height));
  const r0 = await y(firstRow);
  await page.keyboard.press('PageDown');
  const focusedRow = page.locator('tbody tr:focus');
  expect(await bodyIndex(focusedRow)).toBe(rowsPerPage);
  expect(Math.abs((await y(focusedRow)) - r0)).toBeLessThan(2);
  expect(await top()).toBeGreaterThan(0);
  await page.keyboard.press('ArrowRight'); // into the row's controls
  await expect(page.locator('tbody tr[data-id] :focus')).toHaveCount(1);
  await page.keyboard.press('PageDown'); // from a control too, as Up and Down Arrow
  expect(await bodyIndex(focusedRow)).toBeGreaterThan(rowsPerPage);
  await page.keyboard.press('PageUp');
  await page.keyboard.press('PageUp');
  await expect(firstRow).toBeFocused();
  expect(await top()).toBe(0);
  expect(await violations(page)).toEqual([]);
});
