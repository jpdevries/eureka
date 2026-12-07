// Level 1 windowing (spec/10 PERF-12a..e, 02 HTML-60b, 05 KEY-B1): above `windowing` items only rows near the viewport are
// in the DOM, the listing still reports every item, and the keyboard reaches all of them.
import { test, expect, rows, rowNamed, setView, axeCheck, v3only } from '../helpers.mjs';

const table = (page) => page.locator('.eureka__table');
const domRows = (page) => page.locator('.eureka__table > tbody > tr[data-path]');
const activePath = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-path'));

async function openLarge(page) {
  await page.goto('/');
  await page.locator('eureka-browser').evaluate((el) => { el.setAttribute('no-welcome', ''); el.setAttribute('no-storage', ''); });
  await expect(rows(page).first()).toBeVisible();
  await page.getByLabel('Browse Directory').selectOption('0||large');
  await expect(rowNamed(page, 'item-0000.jpg')).toBeVisible({ timeout: 30000 });
}

test.beforeEach(() => { v3only('windowing (10 PERF-12)'); test.setTimeout(60000); });

/**
 * PERF-12d: jump to 40% of the scroller (the listing body, or the page when narrow), then scroll up 300px a step, and return
 * the worst move of the first row in view once the window has settled after each step.
 */
function drift(page, scroller) {
  return page.locator('.eureka__table > tbody').evaluate(async (tb, scroller) => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));
    const onPage = scroller === 'page';
    const get = () => (onPage ? window.scrollY : tb.scrollTop);
    const set = (v) => (onPage ? window.scrollTo(0, v) : (tb.scrollTop = v));
    set((onPage ? document.documentElement.scrollHeight : tb.scrollHeight) * 0.4); await frame(); await frame();
    const moves = [];
    for (let i = 0; i < 24; i++) {
      set(get() - 300);
      const viewTop = onPage ? 0 : tb.getBoundingClientRect().top;
      const row = [...tb.children].find((r) => r.dataset.path && r.getBoundingClientRect().bottom > viewTop);
      const path = row.dataset.path, top = row.getBoundingClientRect().top;
      await frame();
      const again = [...tb.children].find((r) => r.dataset.path === path);
      moves.push(again ? Math.abs(again.getBoundingClientRect().top - top) : Infinity);
    }
    return Math.max(...moves);
  }, scroller);
}

test('PERF-12a a 5,000-item listing keeps only rows near the viewport, and reports every item', async ({ page }) => {
  await openLarge(page);
  await expect(table(page)).toHaveAttribute('aria-rowcount', '5001');
  await expect(page.locator('.eureka__table caption')).toContainText('5,000 items');
  const n = await domRows(page).count();
  expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(400);
  await expect(rowNamed(page, 'item-0000.jpg')).toHaveAttribute('aria-rowindex', '2');
  const spacers = page.locator('.eureka__table > tbody > tr.eureka__spacer');
  expect(await spacers.count()).toBeGreaterThan(0);
  await expect(spacers.first()).toHaveAttribute('aria-hidden', 'true');
  await axeCheck(page, 'windowed listing');
});

test('PERF-12c Home and End reach the first and last items; the arrows cross block edges', async ({ page }) => {
  await openLarge(page);
  await rowNamed(page, 'item-0000.jpg').focus();
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowDown');
  expect(await activePath(page)).toBe('large/item-0030.jpg');
  await page.keyboard.press('End');
  await expect.poll(() => activePath(page)).toBe('large/item-4999.png');
  await expect(rowNamed(page, 'item-4999.png')).toBeInViewport();
  await page.keyboard.press('ArrowUp');
  expect(await activePath(page)).toBe('large/item-4998.jpg');
  await page.keyboard.press('Home');
  await expect.poll(() => activePath(page)).toBe('large/item-0000.jpg');
  await expect(rowNamed(page, 'item-0000.jpg')).toBeInViewport();
});

test('PERF-12b the focused row stays rendered and focused when scrolled away, and the arrows go on from it', async ({ page }) => {
  await openLarge(page);
  await rowNamed(page, 'item-0005.txt').focus();
  await page.locator('.eureka__table > tbody').evaluate((tb) => { tb.scrollTop = tb.scrollHeight / 2; });
  await expect.poll(() => page.locator('.eureka__table > tbody > tr[aria-rowindex]').evaluateAll((rs) => Math.max(...rs.map((r) => Number(r.getAttribute('aria-rowindex')))))).toBeGreaterThan(2000);
  await expect(rowNamed(page, 'item-0005.txt')).toBeAttached();
  await expect(rowNamed(page, 'item-0005.txt')).toHaveAttribute('tabindex', '0');
  expect(await activePath(page)).toBe('large/item-0005.txt'); // the window moved; focus never dropped to the page
  await page.keyboard.press('ArrowDown'); // and the keys still work from there, back near the top
  expect(await activePath(page)).toBe('large/item-0006.jpg');
});

for (const mode of ['table', 'list']) {
  test(`PERF-12d moving the window keeps what is on screen in place (${mode}, listing scroller)`, async ({ page }) => {
    await openLarge(page);
    if (mode !== 'table') await setView(page, mode);
    expect(await drift(page, 'tbody')).toBeLessThanOrEqual(2); // list rows grow as their pictures load (text files)
  });
}

test('PERF-12d a drawn row above the view changing height keeps what is on screen in place', async ({ page }) => {
  await openLarge(page);
  await setView(page, 'list');
  const moved = await page.locator('.eureka__table > tbody').evaluate(async (tb) => {
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))));
    tb.scrollTop = tb.scrollHeight * 0.4; await frame(); await frame();
    // the element keeps the view itself: the engine's scroll anchoring, which not every engine has, must not be what passes
    for (let el = tb; el; el = el.parentElement) el.style.overflowAnchor = 'none';
    const view = tb.getBoundingClientRect();
    const first = [...tb.children].find((r) => r.dataset.path && r.getBoundingClientRect().bottom > view.top);
    const above = first.previousElementSibling;
    const top = first.getBoundingClientRect().top;
    above.style.minBlockSize = `${above.getBoundingClientRect().height + 150}px`; // as a picture loading would
    await frame();
    return Math.abs(first.getBoundingClientRect().top - top);
  });
  expect(moved).toBeLessThanOrEqual(2);
});

test('PERF-12d scrolling to the bottom reaches the last item', async ({ page }) => {
  await openLarge(page);
  await page.locator('.eureka__table > tbody').evaluate((tb) => { tb.scrollTop = tb.scrollHeight; });
  await expect(rowNamed(page, 'item-4999.png')).toBeAttached();
  await page.locator('.eureka__table > tbody').evaluate((tb) => { tb.scrollTop = tb.scrollHeight; });
  await expect(rowNamed(page, 'item-4999.png')).toBeInViewport();
});

test('PERF-12b grid mode windows by whole lines and the arrows move by what is drawn', async ({ page }) => {
  await openLarge(page);
  await setView(page, 'grid');
  await expect(table(page)).toHaveAttribute('aria-rowcount', '5001');
  const perLine = await page.locator('.eureka__table > tbody').evaluate((tb) => {
    const rs = [...tb.children].filter((r) => r.dataset.path);
    const top = rs[0].getBoundingClientRect().top;
    return rs.filter((r) => Math.abs(r.getBoundingClientRect().top - top) < 2).length;
  });
  await rowNamed(page, 'item-0000.jpg').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  expect(await activePath(page)).toBe(`large/item-${String(12 * perLine).padStart(4, '0')}.${['jpg', 'png', 'gif', 'pdf', 'mp4', 'txt'][(12 * perLine) % 6]}`);
});

test('PERF-12a the threshold is the windowing option; masonry and short listings render every row', async ({ page }) => {
  const open = async (attrs) => {
    await page.goto('/');
    await page.locator('eureka-browser').evaluate((el, attrs) => { for (const a of ['no-welcome', 'no-storage', ...attrs]) el.setAttribute(...a.split('=').concat('').slice(0, 2)); }, attrs);
    await page.getByLabel('Browse Directory').selectOption('0||assets/img/redwoods');
    await expect(rows(page)).toHaveCount(24);
  };
  await open([]);
  await expect(table(page)).not.toHaveAttribute('aria-rowcount', /./); // 24 items: under the default 300
  await open(['windowing=10']);
  await expect(table(page)).toHaveAttribute('aria-rowcount', '25');
  await expect(rows(page)).toHaveCount(24); // one block holds them all
  await setView(page, 'masonry');
  await expect(table(page)).not.toHaveAttribute('aria-rowcount', /./); // masonry's column flow cannot be sliced (PERF-12a)
  await setView(page, 'table');
  await expect(table(page)).toHaveAttribute('aria-rowcount', '25');
  await open(['windowing=10', 'no-windowing']);
  await expect(table(page)).not.toHaveAttribute('aria-rowcount', /./);
});

test.describe('narrow: the page scrolls the listing', () => {
  test.use({ viewport: { width: 412, height: 839 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 });
  for (const mode of ['table', 'list']) {
    test(`PERF-12d moving the window keeps what is on screen in place (${mode}, page scroller)`, async ({ page }) => {
      await openLarge(page);
      if (mode !== 'table') await setView(page, mode);
      expect(await page.locator('.eureka__table > tbody').evaluate((tb) => getComputedStyle(tb).overflowY)).toBe('visible');
      expect(await drift(page, 'page')).toBeLessThanOrEqual(2);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(rowNamed(page, 'item-4999.png')).toBeAttached();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(rowNamed(page, 'item-4999.png')).toBeInViewport();
    });
  }
});
