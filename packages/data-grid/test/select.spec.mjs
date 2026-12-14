// The selection column (GRID-58): checkboxes a host form submits at Level 0; enhanced, one selection with the element's.
import { test, expect, ready, afterView, afterEvent, violations } from './helpers.mjs';

const boxes = (page) => page.locator('tbody td.a11y-table__select input[type="checkbox"]');

test('the checkbox sits in a label at least 24px square, so the target is not the bare box', async ({ page, javaScriptEnabled }) => {
  await page.goto(`/${javaScriptEnabled ? 'table' : 'baseline'}/?select=1&cells=1&n=30&size=10`);
  if (javaScriptEnabled) await ready(page);
  const box = await page.locator('td.a11y-table__select label').first().boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(24); expect(box.height).toBeGreaterThanOrEqual(24);
});

test.describe('without script', () => {
  test('every row has a labelled checkbox of the host form; the form submits the checked ids', async ({ page, javaScriptEnabled }) => {
    test.skip(javaScriptEnabled, 'the no-JS project');
    await page.goto('/baseline/?select=1&cells=1&n=60&size=25');
    await expect(page.locator('thead th[data-select="id"]')).toHaveText('Select');
    await expect(boxes(page)).toHaveCount(25);
    const first = page.getByRole('checkbox', { name: 'Select EXC-0001' });
    await expect(first).toHaveAttribute('form', 'demo-bulk');
    await expect(first).toHaveAttribute('value', 'r1');
    expect(await page.locator('tbody tr').first().locator('td').first().evaluate((td) => td.className)).toBe('a11y-table__select');
    await first.check();
    await page.getByRole('checkbox', { name: 'Select EXC-0004' }).check();
    await page.getByRole('button', { name: 'Archive selected' }).click();
    await expect(page.getByRole('heading', { name: 'Action received' })).toBeVisible();
    expect(await page.locator('dd').allTextContents()).toEqual(['r1', 'r4']);
  });
});

test.describe('enhanced', () => {
  test.beforeEach(async ({ javaScriptEnabled }) => { test.skip(!javaScriptEnabled, 'the enhanced project'); });

  test('table mode: a checked box selects the row, a selected row filtered out is still submitted, and a checked page is read at hydration', async ({ page }) => {
    await page.goto('/table/?select=1&cells=1&n=60&size=25');
    await ready(page);
    const selected = await afterEvent(page, 'a11y-table-select', () => page.getByRole('checkbox', { name: 'Select EXC-0002' }).check());
    expect(selected).toEqual({ selected: ['r2'] });
    expect(await page.evaluate(() => document.querySelector('a11y-table').selected)).toEqual(['r2']);
    // filter the row out: its node leaves the document, the selection keeps it
    await afterView(page, () => page.getByLabel('Filter rows').fill('EXC-0005'));
    await expect(boxes(page)).toHaveCount(1);
    expect(await page.evaluate(() => document.querySelector('a11y-table').selected)).toEqual(['r2']);
    await page.getByRole('checkbox', { name: 'Select EXC-0005' }).check();
    let posted = null;
    await page.route('**/bulk/', async (route) => { posted = route.request().postData(); await route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>ok</title>ok' }); });
    await page.getByRole('button', { name: 'Archive selected' }).click();
    await expect.poll(() => posted).not.toBeNull();
    expect([...new URLSearchParams(posted).getAll('id')].sort()).toEqual(['r2', 'r5']);
    // a page the server rendered with boxes checked (a re-rendered page after a failed submission) starts selected
    await page.unroute('**/bulk/');
    await page.route('**/table/?select=1&cells=1&n=60&size=25&checked=1', async (route) => { const res = await route.fetch(); const html = (await res.text()).replace('value="r3" form="demo-bulk"', 'value="r3" form="demo-bulk" checked'); await route.fulfill({ response: res, body: html }); });
    await page.goto('/table/?select=1&cells=1&n=60&size=25&checked=1');
    const el = await ready(page);
    expect(await el.evaluate((e) => e.selected)).toEqual(['r3']);
    await el.evaluate((e) => e.setAttribute('interactive', ''));
    await expect(page.locator('tbody tr[data-id="r3"]')).toHaveAttribute('aria-selected', 'true');
  });

  test('grid mode: Space checks the box, the box toggles the row, the column implies multiselect, and group toggles sit after it', async ({ page }) => {
    await page.goto('/table/?select=1&cells=1&n=60&size=25');
    const el = await ready(page);
    await el.evaluate((e) => e.setAttribute('interactive', ''));
    const grid = page.getByRole('grid', { name: /Customers/ });
    await expect(grid).toHaveAttribute('aria-multiselectable', 'true'); // from the column alone: the page sets neither selectable nor multiselect
    await expect(grid).toHaveAccessibleDescription(/Space to select/);
    const row = page.locator('tbody tr').first();
    const box = row.locator('input[type="checkbox"]');
    await expect(row).toHaveAttribute('aria-selected', 'false');
    await row.locator('td').nth(1).focus();
    await page.keyboard.press('Space');
    await expect(row).toHaveAttribute('aria-selected', 'true');
    await expect(box).toBeChecked();
    // Enter on the selection cell focuses the box; Space on the box is the box's own toggle, and the row follows
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement.type)).toBe('checkbox');
    await page.keyboard.press('Space');
    await expect(box).not.toBeChecked();
    await expect(row).toHaveAttribute('aria-selected', 'false');
    expect(await el.evaluate((e) => e.selected)).toEqual([]);
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.activeElement.cellIndex)).toBe(0);
    // a second row selected keeps the first: checkboxes are many
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
    expect(await el.evaluate((e) => e.selected.length)).toBe(2);
    expect(await violations(page)).toEqual([]);
    // grouped: the group toggle is in the cell after the selection cell, and Right Arrow there expands
    await afterView(page, () => page.getByLabel('Group by').selectOption('country'));
    const group = page.locator('tbody tr[data-group]').first();
    expect(await group.locator('td, th').first().evaluate((td) => td.className)).toBe('a11y-table__select');
    await group.locator('th').first().focus();
    await afterView(page, () => page.keyboard.press('ArrowRight'));
    await expect(group).toHaveAttribute('data-expanded', 'true');
    const leaf = page.locator('tbody tr[data-depth="1"]').first();
    await leaf.locator('td').nth(1).focus();
    await page.keyboard.press('ArrowLeft'); // Left Arrow on the first data cell inside a group climbs to the group
    expect(await page.evaluate(() => document.activeElement.closest('tr').hasAttribute('data-group'))).toBe(true);
  });
});
