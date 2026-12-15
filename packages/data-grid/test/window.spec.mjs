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

  test('two ranges apart (the current cell\'s block and the blocks in view): each gap\'s spacer sits before the range it leads to, and the rows read in order', async ({ page }) => {
    await page.goto('/grid/?n=10000&size=all&windowing=1&frame=1');
    await ready(page);
    await page.locator('tbody td').first().click();
    expect(await cellPos(page)).toBe('td 2 c0');
    const scroller = page.locator('.a11y-table__scroll');
    const height = await page.locator('tbody tr[data-id]').first().evaluate((tr) => tr.getBoundingClientRect().height);
    // the order of tbody: a drawn row's index, S for a spacer
    const order = () => page.evaluate(() => [...document.querySelectorAll('tbody tr')].map((tr) => tr.classList.contains('a11y-table__spacer') ? 'S' : Number(tr.getAttribute('aria-rowindex'))));
    // the row at the top of the frame, under the stuck header
    const atTop = () => page.evaluate(() => {
      const s = document.querySelector('.a11y-table__scroll'), head = s.getBoundingClientRect().top + s.querySelector('thead').offsetHeight;
      return Number([...s.querySelectorAll('tbody tr[data-id]')].find((tr) => tr.getBoundingClientRect().bottom > head)?.getAttribute('aria-rowindex'));
    });
    await scroller.evaluate((el, top) => { el.scrollTop = top; }, 500 * height); // wheel away from the current cell, whose block stays drawn
    await expect.poll(async () => (await order()).filter((x) => x === 'S').length).toBe(2); // the gap between the two ranges, and the rest
    let o = await order();
    expect(o[0]).toBe(2); // block 0 has no gap before it
    for (let i = 1; i < o.length; i++) {
      if (o[i] === 'S' || o[i - 1] === 'S') continue;
      expect(o[i]).toBe(o[i - 1] + 1); // rows next to each other are consecutive: a spacer stands between any two that are not
    }
    expect(o.filter((x) => x !== 'S')).toEqual([...o.filter((x) => x !== 'S')].sort((a, b) => a - b)); // and the order is the result's
    expect(o.indexOf('S')).toBeGreaterThan(40); // the first spacer is after block 0's rows, not above them
    expect(await atTop()).toBeGreaterThan(480); expect(await atTop()).toBeLessThan(530);
    await scroller.evaluate((el, top) => { el.scrollTop = top; }, 460 * height); // back up a little: the rows at the top are the ones that belong there
    await expect.poll(atTop).toBeGreaterThan(440);
    expect(await atTop()).toBeLessThan(490);
    o = await order(); expect(o[0]).toBe(2); expect(o.indexOf('S')).toBeGreaterThan(40);
    expect(await cellPos(page)).toBe('td 2 c0'); // the current cell stayed
    expect(await violations(page)).toEqual([]);
  });

  test('Control+Home, and a Page Up that lands on the header, scroll the frame to the top so the first rows are under the stuck header', async ({ page }) => {
    await page.goto('/grid/?n=5000&size=all&windowing=1&frame=1&step=100');
    await ready(page);
    const scroller = page.locator('.a11y-table__scroll');
    const top = () => scroller.evaluate((el) => el.scrollTop);
    await page.locator('tbody td').first().focus();
    await page.keyboard.press('Control+End');
    expect(await cellPos(page)).toMatch(/^td 5001 c\d+$/);
    expect(await top()).toBeGreaterThan(1000);
    await page.keyboard.press('Control+Home');
    expect(await cellPos(page)).toBe('th head c0');
    expect(await top()).toBe(0); // not left at the end under a focused header
    await expect.poll(async () => (await state(page)).first).toBe(2);
    await page.keyboard.press('ArrowDown');
    for (let i = 0; i < 2; i++) await page.keyboard.press('PageDown');
    expect(await cellPos(page)).toBe('td 202 c0');
    expect(await top()).toBeGreaterThan(0);
    for (let i = 0; i < 2; i++) await page.keyboard.press('PageUp');
    expect(await cellPos(page)).toBe('td 2 c0');
    await page.keyboard.press('PageUp'); // past the first row: the header, and the frame at its top
    expect(await cellPos(page)).toBe('th head c0');
    expect(await top()).toBe(0);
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
