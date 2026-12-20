// One continuous scroll over a `src` dataset (`windowing="src"`, GRID-69a): the DOM holds only the blocks near the
// viewport, the rows arrive in blocks as the scroll reaches them, the status region says the rows on screen in place of
// the page, a sort starts over at the top, a block that fails to load is said so with Try again, and grid mode moves
// across blocks that are not here yet.
import { test, expect, ready, afterView, status, violations } from './helpers.mjs';

const state = (page) => page.evaluate(() => {
  const rows = [...document.querySelectorAll('tbody tr')];
  const spacers = rows.filter((r) => r.classList.contains('a11y-table__spacer'));
  const drawn = rows.filter((r) => r.dataset.id);
  return { drawn: drawn.length, spacers: spacers.length, first: Number(drawn[0]?.getAttribute('aria-rowindex')), firstId: drawn[0]?.dataset.id, last: Number(drawn[drawn.length - 1]?.getAttribute('aria-rowindex')), rowcount: document.querySelector('table').getAttribute('aria-rowcount') };
});
const cellPos = (page) => page.evaluate(() => { const a = document.activeElement, td = a.closest('td, th'); return td ? `${td.tagName.toLowerCase()} ${td.parentElement.getAttribute('aria-rowindex') ?? 'head'} c${td.cellIndex}` : a.tagName; });
/** The query parameters of every /rows.json request from now on. */
const requests = (page) => { const seen = []; page.on('request', (r) => { if (r.url().includes('/rows.json')) seen.push(new URL(r.url()).searchParams); }); return seen; };
const pageText = (page) => page.locator('.a11y-table__page');
const scroller = (page) => page.locator('.a11y-table__scroll');
/**
 * Scroll the frame to where view row `row` (0-based) is: through the drawn rows at their height and the spacers at
 * their scale, each standing for the rows between the drawn rows around it (past MAX_HEIGHT the spacers are scaled
 * down, so a row is not at row × height).
 */
const scrollToRow = (page, row) => scroller(page).evaluate((el, row) => {
  const count = Number(el.querySelector('table').getAttribute('aria-rowcount')) - 1;
  const rows = [...el.querySelector('tbody').rows], origin = rows[0].getBoundingClientRect().top;
  let prev = 0; // the index after the last drawn row
  for (let n = 0; n < rows.length; n++) {
    const tr = rows[n], r = tr.getBoundingClientRect();
    if (tr.dataset.id) { const i = Number(tr.dataset.index); if (i >= row) { el.scrollTop = r.top - origin; return; } prev = i + 1; continue; }
    if (!tr.classList.contains('a11y-table__spacer')) continue;
    const next = rows.slice(n + 1).find((t) => t.dataset.id), to = next ? Number(next.dataset.index) : count;
    if (row < to) { el.scrollTop = r.top - origin + ((row - prev) / (to - prev)) * r.height; return; }
  }
  el.scrollTop = el.scrollHeight;
}, row);
const error = (page) => page.locator('.a11y-table__error');

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('300,000 rows: the DOM holds the blocks near the viewport, the middle fetches its block, End reaches the last rows and Home the first', async ({ page }) => {
    const seen = requests(page);
    await page.goto('/table/?source=server&n=300000&windowing=src&frame=1');
    await ready(page);
    let s = await state(page);
    expect(s.rowcount).toBe('300001'); expect(s.first).toBe(2); expect(s.drawn).toBeLessThan(300); expect(s.spacers).toBe(1);
    expect(await scroller(page).evaluate((el) => el.scrollHeight)).toBeLessThan(4_100_000); // 300,000 rows at 34px are more than a browser lays out: the spacers are scaled down
    await expect(page.locator('caption')).toContainText('(300,000 rows)');
    await expect(pageText(page)).toHaveText(/^Rows 1 to \d\d? of 300,000$/);
    expect(seen).toEqual([]); // the markup's rows are the first view (GRID-62a): nothing is asked for until the scroll wants more
    await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0);
    await expect(page.getByLabel('Rows per page')).toHaveCount(0);
    // the middle of the dataset: one block fetched for it, the right rows drawn, spacers on both sides
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await expect(pageText(page)).toHaveText(/^Rows 1[2-7]\d,\d{3} to 1[2-7]\d,\d{3} of 300,000$/);
    s = await state(page);
    expect(s.spacers).toBe(2); expect(s.drawn).toBeLessThan(400); expect(s.first).toBeGreaterThan(100000);
    expect(s.firstId).toBe(`r${s.first - 1}`); // row i of the unsorted set is r{i+1}; aria-rowindex is i+2
    const mid = seen[seen.length - 1];
    expect(mid.get('size')).toBe('200'); expect(Number(mid.get('page'))).toBeGreaterThan(500); expect(mid.get('facets')).toBeNull();
    expect(seen.length).toBeLessThan(8); // blocks are fetched once, not per scroll frame
    // End from a sort button (the frame's own paging keys, GRID-94a): the last block comes and the status says so
    await page.getByRole('button', { name: 'Amount' }).focus();
    await page.keyboard.press('End');
    await expect(pageText(page)).toHaveText(/^Rows 299,9\d\d to 300,000 of 300,000$/);
    await expect(status(page)).toHaveText(/^Rows 299,9\d\d to 300,000 of 300,000\.$/);
    s = await state(page);
    expect(s.last).toBe(300001); expect(s.spacers).toBe(1);
    await page.keyboard.press('Home');
    await expect(pageText(page)).toHaveText(/^Rows 1 to \d\d? of 300,000$/);
    await expect(status(page)).toHaveText(/^Rows 1 to \d\d? of 300,000\.$/);
    expect(await violations(page)).toEqual([]);
  });

  test('a sort drops the cache and starts at the top of the new order; a filter counts what matches', async ({ page }) => {
    const seen = requests(page);
    await page.goto('/table/?source=server&n=300000&windowing=src&frame=1');
    await ready(page);
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await expect(pageText(page)).toHaveText(/^Rows 1[2-7]\d,\d{3} to/);
    seen.length = 0;
    await afterView(page, () => page.getByRole('button', { name: 'Amount' }).click());
    expect(seen[0].get('sort')).toBe('amount'); expect(seen[0].get('page')).toBeNull(); expect(seen[0].get('size')).toBe('200'); // page 1 is not written
    await expect(status(page)).toHaveText(/^Sorted by Amount, ascending\. 300,000 rows\. Rows 1 to \d\d? of 300,000\.$/);
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(0);
    const amounts = await page.locator('tbody tr[data-id] td[data-column="amount"]').evaluateAll((tds) => tds.slice(0, 20).map((td) => Number(td.dataset.value)));
    expect(amounts).toEqual([...amounts].sort((a, b) => a - b));
    expect((await state(page)).first).toBe(2);
    expect(page.url()).toContain('sort=amount');
    await afterView(page, () => page.getByLabel('Filter rows').fill('status:closed'));
    await expect(status(page)).toHaveText(/^Sorted by Amount, ascending\. [\d,]+ of 300,000 rows match “status:closed”\. Rows 1 to \d\d? of [\d,]+\.$/);
    const s = await state(page);
    expect(Number(s.rowcount)).toBeLessThan(300001); expect(Number(s.rowcount)).toBeGreaterThan(1000);
  });

  test('a block that fails to load is said so, with Try again, and loads on retry; the rows it stood for keep their spacer meanwhile', async ({ page }) => {
    let fail = true;
    await page.route('**/rows.json*', (route) => (fail && new URL(route.request().url()).searchParams.get('page') === '3' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"no"}' }) : route.continue()));
    await page.goto('/table/?source=server&n=300000&windowing=src&frame=1');
    await ready(page);
    await scrollToRow(page, 450); // block 3 of 200: rows 401 to 600
    await expect(status(page)).toHaveText("Couldn't load rows 401 to 600. Try again.");
    await expect(error(page)).toHaveText("Couldn't load rows 401 to 600. Try again");
    expect(await page.locator('tbody tr[data-id][aria-rowindex="452"]').count()).toBe(0); // no empty rows: the spacer stands
    expect(await page.locator('tbody tr.a11y-table__spacer').count()).toBeGreaterThan(0);
    // a retry that fails again keeps the message
    await error(page).getByRole('button', { name: 'Try again' }).click();
    await expect(error(page)).toHaveText("Couldn't load rows 401 to 600. Try again");
    fail = false;
    await error(page).getByRole('button', { name: 'Try again' }).click();
    await expect(error(page)).toHaveCount(0);
    await expect(page.locator('tbody tr[data-id][aria-rowindex="452"]')).toHaveCount(1);
    await expect(pageText(page)).toHaveText(/^Rows 4[45]\d to 4[4-9]\d of 300,000$/); // the rows on screen once the message is gone and the frame regained its height
    expect(await violations(page)).toEqual([]);
  });

  test("the demo's fail=p3 knob fails that block alone", async ({ page }) => {
    await page.goto('/table/?source=server&n=300000&windowing=src&frame=1&fail=p3');
    await ready(page);
    await scrollToRow(page, 450);
    await expect(status(page)).toHaveText("Couldn't load rows 401 to 600. Try again.");
    expect(await page.locator('tbody tr[data-id]').count()).toBe(0); // the spacer stands for the rows that could not load
    await scrollToRow(page, 1000); // other blocks still load; the message goes while the failed block is not wanted, and comes back when it is
    await expect(page.locator('tbody tr[data-id][aria-rowindex="1002"]')).toHaveCount(1);
    await expect(error(page)).toHaveCount(0);
    await scrollToRow(page, 450);
    await expect(error(page)).toHaveText("Couldn't load rows 401 to 600. Try again");
    expect(await page.locator('tbody tr[data-id]').count()).toBe(0);
  });

  test('grid mode: Control+End fetches the last block before focus lands, Page Down walks across blocks, End and Home from the cell', async ({ page }) => {
    await page.goto('/grid/?source=server&n=300000&windowing=src&frame=1&step=100');
    await ready(page);
    await page.locator('tbody td').first().focus();
    expect(await cellPos(page)).toBe('td 2 c0');
    await page.keyboard.press('Control+End');
    await expect.poll(() => cellPos(page)).toMatch(/^td 300001 c\d+$/);
    let s = await state(page);
    expect(s.last).toBe(300001); expect(s.drawn).toBeLessThan(400);
    await expect(pageText(page)).toHaveText(/^Rows 299,9\d\d to 300,000 of 300,000$/); // the last block is in view, in order (not under the first block's rows)
    await expect.poll(async () => (await state(page)).first).toBeGreaterThan(299000); // the first block, pinned for the cell before the move, is let go
    expect(await page.evaluate(() => { const rows = [...document.querySelectorAll('tbody tr')]; return rows.findIndex((r) => r.classList.contains('a11y-table__spacer')) < rows.findIndex((r) => r.dataset.id); })).toBe(true); // the gap's spacer is above the rows it leads to
    await page.keyboard.press('Control+Home');
    expect(await cellPos(page)).toBe('th head c0');
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBe(0); // the frame is back at its top, the first block under the header
    await expect(pageText(page)).toHaveText(/^Rows 1 to \d\d? of 300,000$/);
    await page.keyboard.press('ArrowDown');
    for (let i = 1; i <= 3; i++) { await page.keyboard.press('PageDown'); await expect.poll(() => cellPos(page)).toBe(`td ${2 + 100 * i} c0`); }
    s = await state(page);
    expect(s.first).toBeGreaterThan(2); // the blocks above fell out of the window
    expect(await scroller(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    for (let i = 0; i < 45; i++) await page.keyboard.press('ArrowDown');
    expect(await cellPos(page)).toBe('td 347 c0');
    expect(await page.locator('[tabindex="0"]').count()).toBe(1);
    expect(await violations(page)).toEqual([]);
  });

  test('End and Page Up from the scroller: the status says the same rows as the page text, and the text never blanks while a block loads', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 }); // a frame where one row more fits when the pagination line collapses
    await page.goto('/table/?source=server&n=300000&windowing=src&frame=1');
    await ready(page);
    await scroller(page).evaluate((el) => { window.__blank = 0; const p = document.querySelector('.a11y-table__page'); new MutationObserver(() => { if (!p.textContent) window.__blank++; }).observe(p, { childList: true, characterData: true, subtree: true }); el.focus(); });
    const same = async () => { const text = await pageText(page).textContent(); return { text, status: await status(page).textContent() }; };
    await page.keyboard.press('End');
    await expect(status(page)).toHaveText(/^Rows 299,9\d\d to 300,000 of 300,000\.$/);
    let s = await same(); expect(s.status).toBe(s.text + '.');
    for (let i = 0; i < 2; i++) {
      const was = s.status;
      await page.keyboard.press('PageUp');
      // the region is cleared and the new sentence written on the next frame: wait for the sentence, not for the old one to go
      await expect.poll(async () => { const now = await status(page).textContent(); return now && now !== was ? now : null; }).toMatch(/^Rows .+\.$/);
      s = await same(); expect(s.status).toBe(s.text + '.');
    }
    expect(await page.evaluate(() => window.__blank)).toBe(0);
    expect(await violations(page)).toEqual([]);
  });

  test('grid mode: every Page Down, and a short scroll that stays within the drawn blocks, says the rows on screen', async ({ page }) => {
    await page.goto('/grid/?source=server&n=300000&windowing=src&frame=1');
    await ready(page);
    await page.locator('tbody td').first().click();
    // the rows the page text names, and the focused row (0-based index; the text counts from 1)
    const said = () => page.evaluate(() => {
      const m = document.querySelector('.a11y-table__page')?.textContent?.match(/^Rows ([\d,]+) to ([\d,]+)/);
      const row = Number(document.activeElement?.closest('tr')?.dataset.index) + 1;
      return m ? { first: Number(m[1].replace(/,/g, '')), last: Number(m[2].replace(/,/g, '')), row } : null;
    });
    let last = 0;
    for (let i = 1; i <= 3; i++) {
      await page.keyboard.press('PageDown');
      // a second and third Page Down stay within the blocks the first one drew: the text must still follow (not stay behind)
      await expect.poll(async () => { const s = await said(); return s && s.first > last && s.first <= s.row && s.row <= s.last ? 'said' : JSON.stringify(s); }).toBe('said');
      last = (await said()).first;
    }
    const drawn = (await state(page)).drawn;
    await scroller(page).evaluate((el) => el.scrollBy(0, 300)); // a wheel's worth, still within the drawn blocks
    await expect.poll(async () => (await said()).first).toBeGreaterThan(last);
    expect((await state(page)).drawn).toBe(drawn); // nothing was drawn for it
  });

  test('with the filter panel open (taller rows), Control+End draws the last block alone and says the last rows; the scroll stays within what a browser lays out', async ({ page }) => {
    await page.goto('/grid/?source=server&n=300000&windowing=src&frame=1&layout=panel');
    await ready(page);
    expect(await scroller(page).evaluate((el) => el.scrollHeight)).toBeLessThan(4_100_000);
    await page.locator('tbody td').first().click();
    await page.keyboard.press('Control+End');
    await expect.poll(() => cellPos(page)).toMatch(/^td 300001 c\d+$/);
    await expect(pageText(page)).toHaveText(/^Rows 299,9\d\d to 300,000 of 300,000$/);
    await expect.poll(async () => (await state(page)).first).toBeGreaterThan(299000); // no stray block at the scroll's old ceiling, and no first block
    expect((await state(page)).spacers).toBe(1);
    await scroller(page).evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
    await expect(pageText(page)).toHaveText(/^Rows 1[2-7]\d,\d{3} to 1[2-7]\d,\d{3} of 300,000$/);
    await page.keyboard.press('Control+Home');
    await expect(pageText(page)).toHaveText(/^Rows 1 to \d\d? of 300,000$/);
    expect(await violations(page)).toEqual([]);
  });

  test('a page in the URL is where the scroll starts, and refresh() keeps the place', async ({ page }) => {
    const seen = requests(page);
    await page.goto('/table/?source=server&n=300000&windowing=src&frame=1&page=50');
    await ready(page);
    await expect(page.locator('tbody tr[data-id="r2451"]')).toHaveCount(1); // the server's rows seed the cache and keep their nodes (GRID-62a)
    expect(seen.map((p) => p.get('page'))).toContain('13'); // the rest of the block holding rows 2,451 to 2,500 is fetched around them
    await expect(pageText(page)).toHaveText(/^Rows 2,451 to 2,4\d\d of 300,000$/);
    await scroller(page).evaluate((el) => { el.scrollTop += 2000; });
    await expect(pageText(page)).toHaveText(/^Rows 2,5\d\d to 2,5\d\d of 300,000$/);
    const before = await pageText(page).textContent();
    seen.length = 0;
    await afterView(page, () => page.evaluate(() => document.querySelector('a11y-table').refresh()));
    expect(seen[0].get('page')).toBe('13'); // the block in view came first
    await expect(pageText(page)).toHaveText(before);
    expect(await state(page)).toMatchObject({ spacers: 2 });
  });
});
