// The filter panel (GRID-27): the head beside the table with a toggle; a link and the URL without script, a button,
// an announcement and a remembered state with it.
import { test, expect, ready, violations, status } from './helpers.mjs';

const head = (page) => page.locator('#a11y-table-panel');
const toggle = (page) => page.locator('.a11y-table__paneltoggle');
const layout = (page) => page.evaluate(() => { const el = document.querySelector('a11y-table, .a11y-table--panel'); return { display: getComputedStyle(el).display, headHidden: document.getElementById('a11y-table-panel').hidden }; });

test('without script: the toggle is a link that writes panel=0, the head hides, and the state travels with the other links', async ({ page, javaScriptEnabled }) => {
  test.skip(javaScriptEnabled, 'the no-JS project');
  await page.goto('/baseline/?layout=panel&cells=1&n=60&size=25');
  expect(await page.locator('.a11y-table--panel').count()).toBe(1);
  expect((await layout(page)).display).toBe('grid');
  const t = page.getByRole('link', { name: 'Filters' });
  await expect(t).toHaveAttribute('aria-expanded', 'true');
  await expect(t).toHaveAttribute('aria-controls', 'a11y-table-panel');
  await expect(t).toHaveAttribute('rel', /nofollow/);
  await expect(head(page)).toBeVisible();
  await expect(head(page).getByRole('search')).toBeVisible(); // the filter form is the landmark; the panel adds none
  await t.click();
  expect(new URL(page.url()).searchParams.get('panel')).toBe('0');
  await expect(page.getByRole('link', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'false');
  await expect(head(page)).toBeHidden();
  await page.getByRole('link', { name: /^Amount/ }).click(); // a sort keeps it collapsed
  expect(new URL(page.url()).searchParams.get('panel')).toBe('0');
  await expect(head(page)).toBeHidden();
  await page.getByRole('link', { name: 'Filters' }).click();
  expect(new URL(page.url()).searchParams.has('panel')).toBe(false);
  await expect(head(page)).toBeVisible();
});

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('the toggle is a button that hides the head in place, writes the URL, announces, and the state is remembered for the session', async ({ page }) => {
    await page.goto('/table/?layout=panel&cells=1&n=60&size=25');
    await ready(page);
    const t = page.getByRole('button', { name: 'Filters' });
    await expect(t).toHaveAttribute('aria-expanded', 'true');
    expect(await status(page).evaluate((s) => s.parentElement.tagName.toLowerCase() + ' ' + s.nextElementSibling.className)).toBe('a11y-table a11y-table__scroll'); // the live region sits before the scroller, outside the head
    await t.click();
    await expect(head(page)).toBeHidden();
    await expect(t).toHaveAttribute('aria-expanded', 'false');
    expect(new URL(page.url()).searchParams.get('panel')).toBe('0');
    await expect(status(page)).toHaveText('Filters hidden.');
    await expect(t).toBeFocused();
    // a clean URL in the same session: the stored state collapses it after hydration, and the URL then says so
    await page.goto('/table/?layout=panel&cells=1&n=60&size=25');
    await ready(page);
    await expect(head(page)).toBeHidden();
    expect(new URL(page.url()).searchParams.get('panel')).toBe('0');
    await expect(page.getByRole('button', { name: 'Filters' })).toHaveAttribute('aria-expanded', 'false');
    await expect(status(page)).toHaveText(''); // nothing announced for a remembered state
    // the URL wins over the store when it speaks
    await page.goto('/table/?layout=panel&cells=1&n=60&size=25&panel=1');
    await ready(page);
    await expect(head(page)).toBeVisible();
    await page.getByRole('button', { name: 'Filters' }).click();
    await page.getByRole('button', { name: 'Filters' }).click();
    await expect(status(page)).toHaveText('Filters shown.');
    expect(new URL(page.url()).searchParams.has('panel')).toBe(false);
    await page.goto('/table/?layout=panel&cells=1&n=60&size=25');
    await ready(page);
    await expect(head(page)).toBeVisible(); // remembered open
    expect(await violations(page)).toEqual([]);
  });

  test('the table starts level with the toggle, the status sits under the table, and the toggle keeps its place when the panel collapses', async ({ page }) => {
    await page.goto('/table/?layout=panel&cells=1&n=60&size=25');
    await ready(page);
    const rect = (sel) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left }; });
    const bar = await rect('.a11y-table__panelbar'), scroll = await rect('.a11y-table__scroll'), st = await rect('.a11y-table__status'), foot = await rect('.a11y-table__foot');
    expect(Math.abs(scroll.top - bar.top)).toBeLessThanOrEqual(1); // no empty strip above the table
    expect(st.top).toBeGreaterThanOrEqual(scroll.bottom - 1); // the status under the table
    expect(foot.top).toBeGreaterThanOrEqual(st.bottom - 1); // then the foot
    // the toggle's row is made tall (as a host that lets it span the column's height does): the bar sits at the start of it, and the toggle stays put when activated
    await page.addStyleTag({ content: 'a11y-table[panel] { grid-template-rows: 12rem minmax(0, 1fr) auto auto !important; }' });
    const t = page.getByRole('button', { name: 'Filters' });
    const before = await t.evaluate((el) => el.getBoundingClientRect().top);
    expect(before - (await rect('a11y-table')).top).toBeLessThan(24); // at the top of the row, not centred in 12rem
    await t.click();
    await expect(head(page)).toBeHidden();
    expect(await t.evaluate((el) => el.getBoundingClientRect().top)).toBe(before);
    await t.click();
    await expect(head(page)).toBeVisible();
    expect(await t.evaluate((el) => el.getBoundingClientRect().top)).toBe(before);
  });

  test('an icon toggle keeps the label as its name, a 24px target and no marker, and stays one when it becomes a button', async ({ page }) => {
    await page.goto('/table/?layout=panel&cells=1&n=60&size=25&toggle=icon');
    await ready(page);
    const t = page.getByRole('button', { name: 'Filters' });
    await expect(t).toHaveClass(/a11y-table__paneltoggle--icon/);
    await expect(t).toHaveAttribute('aria-expanded', 'true');
    expect(await t.evaluate((el) => ({ w: el.getBoundingClientRect().width, h: el.getBoundingClientRect().height, marker: getComputedStyle(el, '::before').content, svg: !!el.querySelector('svg'), hidden: el.querySelector('.a11y-table__panelicon').getAttribute('aria-hidden') }))).toMatchObject({ marker: 'none', svg: true, hidden: 'true' });
    const box = await t.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(24); expect(box.height).toBeGreaterThanOrEqual(24);
    // the demo's icon is a stroked outline (fill="none"): its own paint stands, the stroke is the button's colour
    expect(await t.evaluate((el) => { const svg = el.querySelector('svg'); const s = getComputedStyle(svg); return { fill: s.fill, stroked: s.stroke === getComputedStyle(el).color }; })).toEqual({ fill: 'none', stroked: true });
    await t.click();
    await expect(head(page)).toBeHidden();
    await expect(t).toHaveAttribute('aria-expanded', 'false');
    expect(await violations(page)).toEqual([]);
  });

  test('panel="drawer": below the breakpoint the head is a modal drawer that starts closed, named Filters, the rest inert but the status region, closed by Escape, Close and the scrim with focus back on the toggle; the wide panel keeps its own state', async ({ page }) => {
    await page.goto('/table/?layout=drawer&cells=1&n=60&size=25');
    await ready(page);
    const t = page.getByRole('button', { name: 'Filters' });
    await expect(head(page)).toBeVisible(); // wide: the panel as before
    await expect(t).not.toHaveAttribute('aria-haspopup', /./);
    await page.setViewportSize({ width: 375, height: 812 });
    await expect(head(page)).toBeHidden(); // narrow: the drawer starts closed, and the URL does not say panel=0
    expect(new URL(page.url()).searchParams.has('panel')).toBe(false);
    await expect(t).toHaveAttribute('aria-expanded', 'false');
    await expect(t).toHaveAttribute('aria-haspopup', 'dialog');
    await t.click();
    const dialog = page.getByRole('dialog', { name: 'Filters' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
    await expect(t).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate(() => ({ scroll: document.querySelector('.a11y-table__scroll').hasAttribute('inert'), header: document.querySelector('.demo-header').hasAttribute('inert'), status: !!document.querySelector('.a11y-table__status').closest('[inert]'), position: getComputedStyle(document.getElementById('a11y-table-panel')).position }))).toEqual({ scroll: true, header: true, status: false, position: 'fixed' });
    expect(await violations(page)).toEqual([]);
    // a filter typed in the drawer applies, announced through the status region outside it
    await dialog.getByLabel('Filter rows').fill('zürich');
    await expect(status(page)).toContainText('rows match');
    await page.keyboard.press('Escape');
    await expect(head(page)).toBeHidden();
    await expect(t).toBeFocused();
    expect(await page.locator('[inert]').count()).toBe(0);
    await t.click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(head(page)).toBeHidden();
    await expect(t).toBeFocused();
    await t.click();
    await page.mouse.click(365, 400); // the scrim, beside the drawer
    await expect(head(page)).toBeHidden();
    await expect(t).toBeFocused();
    // wide again: the panel shows as its own state says; no dialog, nothing inert
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(head(page)).toBeVisible();
    await expect(head(page)).not.toHaveAttribute('role', /./);
    await expect(t).toHaveAttribute('aria-expanded', 'true');
    await expect(t).not.toHaveAttribute('aria-haspopup', /./);
    expect(await page.locator('[inert]').count()).toBe(0);
    // collapsed wide, the drawer still opens narrow, and the panel is still collapsed wide: the two states are separate
    await t.click();
    await expect(head(page)).toBeHidden();
    await page.setViewportSize({ width: 375, height: 812 });
    await t.click();
    await expect(dialog).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(head(page)).toBeHidden();
    expect(new URL(page.url()).searchParams.get('panel')).toBe('0');
  });

  test('in the frame the head scrolls on its own and the page does not; at a phone width the panel stacks', async ({ page }) => {
    await page.goto('/grid/?layout=panel&frame=1&cells=1&n=1000&size=250');
    await ready(page);
    expect((await layout(page)).display).toBe('grid');
    expect(await page.evaluate(() => { const h = document.getElementById('a11y-table-panel'); return { overflow: getComputedStyle(h).overflowY, pageScrolls: document.documentElement.scrollHeight > innerHeight + 1 }; })).toEqual({ overflow: 'auto', pageScrolls: false });
    await expect(page.locator('tbody tr')).toHaveCount(250);
    expect(await violations(page)).toEqual([]);
    await page.setViewportSize({ width: 360, height: 640 });
    expect((await layout(page)).display).toBe('block');
  });
});
