// Row windowing (`windowing` attribute): once a view has more rows than the threshold, only blocks near the viewport
// are in the DOM and spacers stand in for the rest; assistive technology still sees every row through aria-rowcount
// and aria-rowindex, the caption counts them all, and grid mode moves over rows that are not drawn yet.
import { test, expect, ready, afterView, violations } from './helpers.mjs';

const state = (page) => page.evaluate(() => {
  const rows = [...document.querySelectorAll('tbody tr')];
  const spacers = rows.filter((r) => r.classList.contains('a11y-table__spacer'));
  const drawn = rows.filter((r) => r.dataset.id);
  return { drawn: drawn.length, spacers: spacers.length, spacerHeights: spacers.map((s) => Math.round(s.getBoundingClientRect().height)), first: Number(drawn[0]?.getAttribute('aria-rowindex')), last: Number(drawn[drawn.length - 1]?.getAttribute('aria-rowindex')), rowcount: document.querySelector('table').getAttribute('aria-rowcount') };
});
const settle = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 50)))));
const cellPos = (page) => page.evaluate(() => { const a = document.activeElement, td = a.closest('td, th'); return td ? `${td.tagName.toLowerCase()} ${td.parentElement.getAttribute('aria-rowindex') ?? 'head'} c${td.cellIndex}` : a.tagName; });

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('the page scrolls: blocks follow the viewport, spacers fill the gaps, the counts say 5,000', async ({ page }) => {
    await page.goto('/table/?n=5000&size=all&windowing=1');
    await ready(page);
    let s = await state(page);
    expect(s.drawn).toBeLessThan(200); expect(s.drawn).toBeGreaterThan(0);
    expect(s.first).toBe(2); expect(s.rowcount).toBe('5001');
    expect(s.spacers).toBe(1); expect(s.spacerHeights[0]).toBeGreaterThan(10000);
    await expect(page.locator('caption')).toContainText('(5,000 rows)');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2)); await settle(page);
    s = await state(page);
    expect(s.spacers).toBe(2); expect(s.first).toBeGreaterThan(1000); expect(s.last).toBeLessThan(4000);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await settle(page);
    s = await state(page);
    expect(s.last).toBe(5001); expect(s.spacers).toBe(1);
    expect(await page.locator('tbody tr[data-id]').first().getAttribute('aria-rowindex')).not.toBe('2');
    // fewer rows than the threshold: nothing is windowed
    await afterView(page, () => page.getByLabel('Filter rows').fill('status:closed city:london'));
    s = await state(page);
    expect(s.spacers).toBe(0); expect(s.rowcount).toBeNull();
    await afterView(page, () => page.getByLabel('Filter rows').fill(''));
    expect((await state(page)).spacers).toBeGreaterThan(0);
  });

  test('in the frame, grid mode moves over rows that are not drawn: Control+End, Page Down, Arrow Down past the window', async ({ page }) => {
    await page.goto('/grid/?n=5000&size=all&windowing=1&frame=1&step=100');
    await ready(page);
    await page.locator('tbody td').first().focus();
    expect(await cellPos(page)).toBe('td 2 c0');
    await page.keyboard.press('Control+End');
    expect(await cellPos(page)).toMatch(/^td 5001 c\d+$/); // the last block was drawn on the way
    let s = await state(page);
    expect(s.last).toBe(5001); expect(s.drawn).toBeLessThan(400);
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('ArrowDown');
    for (let i = 0; i < 3; i++) await page.keyboard.press('PageDown'); // 300 rows down, beyond the first blocks
    expect(await cellPos(page)).toBe('td 302 c0');
    s = await state(page);
    expect(s.first).toBeGreaterThan(2); // the blocks above fell out of the window as it moved
    const scroller = page.locator('.a11y-table__scroll');
    expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0); // the frame's scroller followed the focus
    for (let i = 0; i < 45; i++) await page.keyboard.press('ArrowDown'); // walks across a block boundary row by row
    expect(await cellPos(page)).toBe('td 347 c0');
    expect(await page.locator('[tabindex="0"]').count()).toBe(1);
    expect(await violations(page)).toEqual([]);
  });

  test('grouped and expanded: group rows and their children window alike, and Left Arrow finds a parent that is not drawn', async ({ page }) => {
    await page.goto('/grid/?n=5000&size=all&windowing=1&frame=1&g=country&x=%2A');
    await ready(page);
    await expect(page.locator('table')).toHaveAttribute('role', 'treegrid');
    const s = await state(page);
    expect(s.spacers).toBeGreaterThan(0);
    await page.locator('tbody td').first().focus();
    await page.keyboard.press('Control+End');
    expect(await cellPos(page)).toMatch(/^td \d+ c\d+$/);
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowLeft'); // to the group of the last row, which may have been far above the window
    const focused = await page.evaluate(() => document.activeElement.closest('tr'));
    expect(await page.evaluate(() => document.activeElement.closest('tr').hasAttribute('data-group'))).toBe(true);
    expect(focused).not.toBeNull();
  });
});
