// Level 1: layout modes at wide and narrow widths (spec/04). Runs in the
// "enhanced" (desktop) and "enhanced-narrow" (phone) projects.
import { test, expect, openDirectory, rows, rowNamed, focusRow, setView, control, isVisuallyHidden, v3only, spaceSelect } from '../helpers.mjs';

test.beforeEach(async ({ page }) => { await openDirectory(page, 'assets/img'); });

test('LAY-20/23 table mode shows data columns only when wide', async ({ page }, testInfo) => {
  const narrow = testInfo.project.name.includes('narrow');
  const dims = rowNamed(page, 'schildpad.jpg').getByText('336x125');
  const header = page.getByRole('columnheader', { name: 'Dimensions' });
  if (narrow) { await expect(dims).toBeHidden(); expect(await isVisuallyHidden(header)).toBe(true); }
  else { await expect(dims).toBeVisible(); expect(await isVisuallyHidden(header)).toBe(false); }
});

test('LAY-30 thumb, grid and masonry hide everything but the media', async ({ page }) => {
  for (const mode of ['thumb', 'grid']) {
    await setView(page, mode);
    const row = rowNamed(page, 'schildpad.jpg');
    await expect(row.locator('img')).toBeVisible();
    await expect(row.getByText('336x125')).toBeHidden();
    expect(await isVisuallyHidden(page.getByRole('columnheader', { name: 'Name' }))).toBe(true);
  }
});

test('LAY-34 masonry packs items in columns without JavaScript', async ({ page }) => {
  v3only('masonry tiers');
  await setView(page, 'masonry');
  const tbody = page.locator('.eureka__table > tbody');
  const layout = await tbody.evaluate((el) => { const cs = getComputedStyle(el); return { display: cs.display, columnCount: cs.columnCount, columnWidth: cs.columnWidth, rows: cs.gridTemplateRows }; });
  const native = layout.display === 'masonry' || layout.rows === 'masonry';
  if (!native) expect(layout.columnWidth !== 'auto' || Number(layout.columnCount) > 1).toBe(true); // multi-column fallback
  // whole images: the first two items have different heights (different aspect ratios), none is cropped
  const boxes = await Promise.all(['schildpad.jpg', 'tall-tree.png'].map((n) => rowNamed(page, n).locator('img').boundingBox()));
  expect(Math.abs(boxes[0].height - boxes[1].height)).toBeGreaterThan(20);
  const fit = await rowNamed(page, 'tall-tree.png').locator('img').evaluate((img) => getComputedStyle(img).objectFit);
  expect(fit).not.toBe('cover');
});

// 04 LAY-34a: the masonry fallback is a multi-column box; with a fixed height it would add columns sideways, and inside an auto-layout table it is as wide as its tiles ask.
test('LAY-34a masonry scrolls down, never sideways, and keeps to the width of its frame', async ({ page }, testInfo) => {
  v3only('masonry tiers');
  const narrow = testInfo.project.name.includes('narrow');
  await openDirectory(page, 'assets/img/redwoods'); // 24 items: more than one screen of tiles
  await setView(page, 'masonry');
  if (narrow) await page.addStyleTag({ content: '.eureka__row:first-child .eureka__td-media > * { min-inline-size: 880px; }' }); // a tile with a wide minimum, as a host card can have
  const table = page.locator('.eureka__table');
  await expect.poll(() => table.evaluate((t) => t.tBodies[0].rows.length)).toBeGreaterThan(20);
  const box = await table.evaluate((t) => {
    const frame = t.closest('.eureka__table-wrapper').getBoundingClientRect(), own = t.getBoundingClientRect();
    const rights = [...t.tBodies[0].rows].slice(1).map((r) => r.getBoundingClientRect().right);
    return { tableWidth: own.width, frameWidth: frame.width, sideways: t.scrollWidth - t.clientWidth, bodySideways: t.tBodies[0].scrollWidth - t.tBodies[0].clientWidth, furthest: Math.max(...rights) - own.right, scrolls: t.scrollHeight > t.clientHeight + 1, overflowY: getComputedStyle(t).overflowY };
  });
  expect(box.tableWidth).toBeLessThanOrEqual(box.frameWidth + 1);
  expect(box.furthest, 'every tile but the wide one sits inside the table').toBeLessThanOrEqual(1);
  if (narrow) return; // below 40em the page scrolls, not the table
  expect(box.sideways).toBeLessThanOrEqual(1);
  expect(box.bodySideways).toBeLessThanOrEqual(1);
  expect(box).toMatchObject({ scrolls: true, overflowY: 'auto' });
  expect(await table.evaluate((t) => { t.scrollTop = t.scrollHeight; return t.scrollTop; })).toBeGreaterThan(0);
});

// 08 THEME-09: an icon's display is the stylesheet's, so a host reset that makes every svg a block does not break a label and its icon apart.
test('THEME-09 an icon declares its own display', async ({ page }, testInfo) => {
  v3only('v3 stylesheet');
  test.skip(testInfo.project.name.includes('narrow'), 'the header row is visually hidden below 40em');
  await setView(page, 'table');
  const icon = page.locator('.eureka__sort-button svg.icon').first();
  expect(await icon.evaluate((svg) => getComputedStyle(svg).display)).toBe('inline-block');
  const sameLine = await icon.evaluate((svg) => { const b = svg.closest('button').getBoundingClientRect(), i = svg.getBoundingClientRect(); return i.top >= b.top - 1 && i.bottom <= b.bottom + 1 && b.height < 2.5 * i.height; });
  expect(sameLine).toBe(true);
});

test('LAY-21 the actions row appears only on the focused row and spans the row', async ({ page }) => {
  await setView(page, 'table');
  const row = await focusRow(page, 'schildpad.jpg');
  const actions = control(row, 'Choose schildpad.jpg');
  await expect(actions).toBeVisible();
  const rowBox = await row.boundingBox();
  const btnBox = await actions.boundingBox();
  expect(btnBox.y).toBeGreaterThan(rowBox.y); // below the data cells, inside the row
  expect(btnBox.y + btnBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 1);
});

test('LAY-31 thumb mode lays rows out side by side when wide', async ({ page }, testInfo) => {
  await setView(page, 'thumb');
  // the first two items in sort order sit side by side in thumb mode at every width (two across when narrow); in v3 the first is the subfolder
  const items = page.getByRole('row').filter({ hasNot: page.getByRole('columnheader') });
  const a = await items.nth(0).boundingBox();
  const b = await items.nth(1).boundingBox();
  expect(Math.abs(a.y - b.y)).toBeLessThan(Math.max(a.height, b.height));
  expect(b.x).toBeGreaterThan(a.x);
});

test('LAY-12 the listing body scrolls independently when wide', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes('narrow'), 'narrow layout scrolls the page');
  test.setTimeout(120000);
  await page.getByLabel('Browse Directory').selectOption('0||large');
  await expect(rows(page).first()).toBeVisible({ timeout: 90000 });
  const scrollable = await page.evaluate(() => {
    const tb = document.querySelector('.eureka__table tbody');
    return tb && tb.scrollHeight > tb.clientHeight && getComputedStyle(tb).overflowY !== 'visible';
  });
  expect(scrollable).toBeTruthy();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 1)).toBeTruthy();
});

// 04 LAY-10a: a host bounds the root's block size and nothing else; the column that lets the listing scroll inside it is the stylesheet's.
test('LAY-10a the root lays itself out as a column, so a bounded root scrolls its listing', async ({ page }, testInfo) => {
  v3only('the root column is the v3 stylesheet\'s');
  test.skip(testInfo.project.name.includes('narrow'), 'narrow layout scrolls the root or the page whole');
  const root = await page.evaluate(() => {
    const el = document.querySelector('.eureka-root');
    const host = [...document.styleSheets].flatMap((sheet) => { try { return [...sheet.cssRules]; } catch { return []; } }).flatMap((r) => (r.cssRules ? [...r.cssRules] : [r])).filter((r) => r.selectorText === '.eureka-root' && !r.parentRule?.name).map((r) => r.style.display);
    const cs = getComputedStyle(el);
    return { display: cs.display, direction: cs.flexDirection, hostDisplay: host.filter(Boolean), fits: el.scrollHeight <= el.clientHeight + 1 };
  });
  expect(root.hostDisplay, 'the page under test must not set the root\'s display itself').toEqual([]);
  expect(root).toMatchObject({ display: 'flex', direction: 'column', fits: true });
});

// 04 LAY-12a: a listing body with nothing to scroll must not keep the wheel from the page (or the root) that does scroll.
test('LAY-12a the wheel over a listing that does not scroll moves the page', async ({ page }, testInfo) => {
  v3only('v2 has no listing body that scrolls on its own here');
  test.skip(testInfo.project.name.includes('narrow'), 'below 40em the listing body is never a scroll container');
  await page.addStyleTag({ content: 'html, body, main { block-size: auto !important; } .eureka-root { overflow: visible !important; flex: none !important; }' }); // a root that grows with its content
  const body = page.locator('.eureka__table tbody');
  await expect.poll(() => body.evaluate((tb) => tb.scrollHeight <= tb.clientHeight + 1 && document.documentElement.scrollHeight > innerHeight + 200)).toBe(true);
  const box = await rows(page).nth(2).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 400);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
});

// 04 LAY-15a: below 40em the choose bar sticks to the bottom while it can act, and arrowing never hides the focused row under it (WCAG 2.4.11).
// The listing is the 24 redwoods, several screens long at phone width; the 5,000-item folder makes every traced action snapshot a huge DOM.
const chooseButton = page => page.getByRole('button', { name: /^Choose(?! Items)/ }).last();
const barInView = page => chooseButton(page).evaluate((button) => { const b = button.parentElement.getBoundingClientRect(); return b.top >= 0 && b.bottom <= window.innerHeight + 0.5; });
/** The focused row is in the viewport and clear of the choose bar. */
const focusedRowClearsBar = page => chooseButton(page).evaluate((button) => {
  const row = document.activeElement?.closest('tr');
  if (!row) return false;
  const r = row.getBoundingClientRect(), b = button.parentElement.getBoundingClientRect();
  return r.top >= -0.5 && r.bottom <= Math.min(b.top, window.innerHeight) + 0.5;
});

test('LAY-15a on a phone the choose bar stays in reach of a long listing without covering the focused row', async ({ page }, testInfo) => {
  v3only('sticky choose bar below 40em (04 LAY-15a)');
  test.skip(!testInfo.project.name.includes('narrow'), 'the phone layout');
  await page.setViewportSize({ width: 375, height: 812 });
  await openDirectory(page, 'assets/img/redwoods');
  await expect(rows(page)).toHaveCount(24);
  const choose = chooseButton(page);
  // nothing chosen: the bar cannot act, so it stays in flow after the last row instead of covering rows
  await expect(choose).toBeDisabled();
  expect(await barInView(page)).toBe(false);
  await rows(page).first().focus();
  await spaceSelect(page);
  await expect(choose).toBeEnabled();
  await expect.poll(() => barInView(page)).toBe(true);
  for (let i = 1; i <= 12; i++) {
    await page.keyboard.press('ArrowDown');
    await expect(rows(page).nth(i)).toBeFocused();
    await expect.poll(() => focusedRowClearsBar(page)).toBe(true);
    expect(await barInView(page)).toBe(true);
  }
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0); // the page scrolled under a bar that stayed put
});

test('LAY-15a wide layout: the choose bar stays in the frame and never sticks', async ({ page }, testInfo) => {
  v3only('sticky choose bar below 40em only (04 LAY-15a)');
  test.skip(testInfo.project.name.includes('narrow'), 'the wide layout');
  await rows(page).first().focus();
  await spaceSelect(page);
  const choose = chooseButton(page);
  await expect(choose).toBeEnabled();
  expect(await choose.evaluate((button) => getComputedStyle(button.parentElement).position)).toBe('static');
  await expect(choose).toBeInViewport();
});

test('LAY-02a a wide viewport too short for the frame scrolls the page, and the listing keeps its rows', async ({ page }, testInfo) => {
  v3only('short viewports give up the fixed frame (04 LAY-02a)');
  test.skip(testInfo.project.name.includes('narrow'), 'the wide layout');
  const measure = () => page.evaluate(() => ({
    body: document.querySelector('.eureka__table > tbody').getBoundingClientRect().height,
    row: document.querySelector('.eureka__row').getBoundingClientRect().height,
    pageScrolls: document.documentElement.scrollHeight > window.innerHeight + 1
  }));
  // tall enough: the frame fills the viewport and the listing body scrolls (LAY-02)
  await page.setViewportSize({ width: 800, height: 480 });
  let m = await measure();
  expect(m.pageScrolls).toBe(false);
  expect(m.body).toBeGreaterThanOrEqual(120);
  // a 1280 by 800 window at 200% zoom: before LAY-02a the listing body was 6px tall here
  await page.setViewportSize({ width: 640, height: 400 });
  await expect.poll(async () => (await measure()).pageScrolls).toBe(true);
  m = await measure();
  expect(m.body).toBeGreaterThanOrEqual(m.row * 3);
  await rows(page).last().scrollIntoViewIfNeeded();
  await expect(rows(page).last()).toBeInViewport();
  // 640 wide needs more height than 800 wide: its toolbar wraps
  await page.setViewportSize({ width: 640, height: 720 });
  await expect.poll(async () => (await measure()).pageScrolls).toBe(false);
  expect((await measure()).body).toBeGreaterThanOrEqual(120);
});
