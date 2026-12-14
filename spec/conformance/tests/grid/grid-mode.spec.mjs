// Spec 12, grid mode: GRID_INTERACTIVE_URL holds an <a11y-table interactive>. Skipped when there is no such page.
import { test, expect, GRID_INTERACTIVE_URL, grid, table, columns, canSort, drawn, gridName, param, params, ready, afterView, axeCheck, selection, disclosable } from './helpers.mjs';

const cell = (page) => page.evaluate(() => {
  const a = document.activeElement, td = a.closest('td, th');
  if (!td) return `${a.tagName.toLowerCase()}`;
  const rows = [...td.closest('table').querySelectorAll('thead tr, tbody tr')];
  return `${td.tagName.toLowerCase()} r${rows.indexOf(td.parentElement)} c${td.cellIndex}${a !== td ? ' >' + a.tagName.toLowerCase() : ''}`;
});

test.beforeEach(async ({ page }) => {
  test.skip(!GRID_INTERACTIVE_URL, 'no GRID_INTERACTIVE_URL');
  await page.goto(GRID_INTERACTIVE_URL);
  test.skip((await page.locator('a11y-table[interactive]').count()) === 0, 'the page has no <a11y-table interactive>');
  await ready(page);
});

test('GRID-69 windowed rows: spacers, aria-rowcount and aria-rowindex, and Control+End reaches the last row', async ({ page }) => {
  const el = page.locator('a11y-table[interactive]').first();
  test.skip(!(await el.evaluate((e) => e.hasAttribute('windowing'))), 'the page does not window its rows');
  const spacers = table(page).locator('tbody tr.a11y-table__spacer');
  test.skip((await spacers.count()) === 0, 'the page has no more rows than the windowing threshold');
  await expect(spacers.first()).toHaveAttribute('aria-hidden', 'true');
  await expect(table(page)).toHaveAttribute('aria-rowcount', /^\d+$/);
  const rowcount = Number(await table(page).getAttribute('aria-rowcount'));
  const drawn = await table(page).locator('tbody tr[data-id]').count();
  expect(drawn).toBeLessThan(rowcount - 1);
  await expect(table(page).locator('tbody tr[data-id]').first()).toHaveAttribute('aria-rowindex', '2');
  await table(page).locator('tbody td').first().focus();
  await page.keyboard.press('Control+End');
  expect(await page.evaluate(() => document.activeElement.closest('tr')?.getAttribute('aria-rowindex'))).toBe(String(rowcount));
  expect(await table(page).locator('[tabindex="0"]').count()).toBe(1);
});

test('GRID-70,71,74 a grid with one tab stop, every control inside reached from its cell, and a key description', async ({ page }) => {
  const t = table(page);
  await expect(t).toHaveAttribute('role', /^(grid|treegrid)$/);
  await expect(t).toHaveAccessibleDescription(/arrow keys/i);
  expect(await t.locator('[tabindex="0"]').count()).toBe(1);
  expect(await t.locator(':is(a[href], button, input:not([type="hidden"]), select):not([tabindex="-1"])').count()).toBe(0);
  await t.locator('[tabindex="0"]').focus();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement.closest('table') !== null)).toBe(false); // Tab leaves the grid
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.activeElement.closest('table') !== null)).toBe(true);
});

test('GRID-72 the key map: arrows, Home, End, Control, Page keys, Enter on a control', async ({ page }) => {
  const cols = (await columns(page)).filter(drawn);
  const f = (await selection(page)) ? 1 : 0; // a selection column (GRID-58) sits before the data columns
  const last = cols.length - 1 + f;
  await table(page).locator('tbody td').first().focus();
  expect(await cell(page)).toBe('td r1 c0');
  await page.keyboard.press('ArrowRight'); expect(await cell(page)).toBe('td r1 c1');
  await page.keyboard.press('ArrowDown'); expect(await cell(page)).toBe('td r2 c1');
  await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe('td r2 c0');
  await page.keyboard.press('ArrowUp'); expect(await cell(page)).toBe('td r1 c0');
  await page.keyboard.press('End'); expect(await cell(page)).toBe(`td r1 c${last}`);
  await page.keyboard.press('Home'); expect(await cell(page)).toBe('td r1 c0');
  await page.keyboard.press('Control+Home'); expect(await cell(page)).toBe('th r0 c0');
  await page.keyboard.press('PageDown'); expect(await cell(page)).toMatch(/^td r\d+ c0$/);
  await page.keyboard.press('Control+End'); expect(await cell(page)).toMatch(new RegExp(`^td r\\d+ c${last}$`));
  const sortable = cols.find(canSort);
  if (sortable) {
    const col = cols.indexOf(sortable) + f;
    await page.keyboard.press('Control+Home');
    for (let i = 0; i < col; i++) await page.keyboard.press('ArrowRight');
    expect(await cell(page)).toBe(`th r0 c${col}`);
    const name = await gridName(page);
    await afterView(page, () => page.keyboard.press('Enter')); // Enter on a cell with one button presses it
    expect((await params(page))[param('sort', name)]).toBe(sortable.id);
    expect(await cell(page)).toBe(`th r0 c${col}`); // focus stays on the cell
  }
});

test('GRID-72,73 editing, where the page allows it: Enter edits, Escape cancels, Enter commits and the change event fires', async ({ page }) => {
  const el = page.locator('a11y-table[interactive]').first();
  const editable = (await columns(page)).filter(drawn).find((c) => c.editable && ['text', 'number'].includes(c.type));
  test.skip(!(await el.evaluate((e) => e.hasAttribute('editable'))) || !editable, 'no editable text or number column on this page');
  const td = table(page).locator(`tbody tr:not([data-group]) td[data-column="${editable.id}"]`).first();
  const before = (await td.textContent()).trim();
  await td.focus();
  await page.keyboard.press('Enter');
  const input = td.locator('input');
  await expect(input).toBeFocused();
  await expect(input).toHaveAccessibleName(new RegExp(`^${editable.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, editing`));
  await page.keyboard.type('x');
  await page.keyboard.press('Escape');
  await expect(td).toHaveText(before);
  await expect(td).toBeFocused();
  await page.evaluate(() => { window.__changes = []; document.querySelector('a11y-table').addEventListener('a11y-table-change', (e) => window.__changes.push(e.detail)); });
  await page.keyboard.press('F2'); // selects the current text, so typing replaces it
  await page.keyboard.type(editable.type === 'number' ? '42' : 'Conformance');
  await page.keyboard.press('Enter');
  await expect(td).toHaveText(editable.type === 'number' ? '42' : 'Conformance');
  await expect(td).toBeFocused();
  const changes = await page.evaluate(() => window.__changes);
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({ rowId: expect.any(String), columnId: editable.id, value: editable.type === 'number' ? 42 : 'Conformance', previous: before });
});

test('GRID-70,72 a treegrid while grouped: row attributes, Right and Left Arrow on group rows, Space toggles', async ({ page }) => {
  const groupable = (await columns(page)).find((c) => c.groupable && !c.hidden && !['redacted', 'actions'].includes(c.type));
  test.skip(!groupable, 'no groupable column on this page');
  const name = await gridName(page);
  await afterView(page, () => grid(page).locator(`select[name="${param('g', name)}"]`).first().selectOption(groupable.id));
  const t = table(page);
  await expect(t).toHaveAttribute('role', 'treegrid');
  const group = t.locator('tbody tr[data-group]').first();
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await expect(group).toHaveAttribute('aria-level', '1');
  await expect(group).toHaveAttribute('aria-posinset', '1');
  await expect(group).toHaveAttribute('aria-setsize', /^\d+$/);
  const f = (await selection(page)) ? 1 : 0; // the toggle cell is the first data cell, after a selection cell
  await group.locator('th[scope="row"]').first().focus();
  expect(await cell(page)).toBe(`th r1 c${f}`);
  await afterView(page, () => page.keyboard.press('ArrowRight'));
  await expect(t.locator('tbody tr[data-group]').first()).toHaveAttribute('aria-expanded', 'true');
  await expect(t.locator('tbody tr[data-depth="1"]').first()).toHaveAttribute('aria-level', '2');
  await page.keyboard.press('ArrowDown'); expect(await cell(page)).toBe(`td r2 c${f}`);
  await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe(`th r1 c${f}`); // up to the group
  await afterView(page, () => page.keyboard.press('ArrowLeft'));
  await expect(t.locator('tbody tr[data-group]').first()).toHaveAttribute('aria-expanded', 'false');
  await afterView(page, () => page.keyboard.press(' '));
  await expect(t.locator('tbody tr[data-group]').first()).toHaveAttribute('aria-expanded', 'true');
  await afterView(page, () => grid(page).locator(`select[name="${param('g', name)}"]`).first().selectOption(''));
  await expect(t).toHaveAttribute('role', 'grid');
  expect(await t.locator('tbody tr[aria-level]').count()).toBe(0);
});

test('GRID-72,58 selection, where the page allows it: Space selects, aria-selected, the select event and the selection checkbox follow', async ({ page }) => {
  const el = page.locator('a11y-table[interactive]').first();
  const sel = await selection(page);
  test.skip(!sel && !(await el.evaluate((e) => e.hasAttribute('selectable'))), 'the page does not allow selection');
  await page.evaluate(() => { window.__selects = []; document.querySelector('a11y-table').addEventListener('a11y-table-select', (e) => window.__selects.push(e.detail.selected)); });
  const row = table(page).locator('tbody tr:not([data-group])').first();
  await expect(row).toHaveAttribute('aria-selected', 'false');
  await row.locator('td').first().focus();
  await page.keyboard.press(' ');
  await expect(row).toHaveAttribute('aria-selected', 'true');
  const id = await row.getAttribute('data-id');
  expect(await page.evaluate(() => window.__selects)).toEqual([[id]]);
  expect(await el.evaluate((e) => e.selected)).toEqual([id]);
  if (sel) await expect(row.locator('td.a11y-table__select input[type="checkbox"]')).toBeChecked();
  await page.keyboard.press(' ');
  await expect(row).toHaveAttribute('aria-selected', 'false');
  if (sel) {
    const box = row.locator('td.a11y-table__select input[type="checkbox"]');
    await expect(box).not.toBeChecked();
    await expect(table(page)).toHaveAttribute('aria-multiselectable', 'true'); // the column implies multiselect
    await box.check(); // a box changed by hand selects the row
    await expect(row).toHaveAttribute('aria-selected', 'true');
    expect(await el.evaluate((e) => e.selected)).toEqual([id]);
    expect((await page.evaluate(() => window.__selects)).length).toBe(3);
  }
});

test('GRID-72 Enter on a cell with a link focuses it; with several controls, the arrow keys move between them and Escape returns', async ({ page }) => {
  const cols = await columns(page);
  const link = cols.find((c) => c.type === 'link'), actions = cols.find((c) => c.type === 'actions');
  test.skip(!link && !actions, 'no link or actions column on this page');
  if (link) {
    const td = table(page).locator(`tbody td[data-column="${link.id}"]`).filter({ has: page.locator('a[href]') }).first();
    if ((await td.locator('a[href], button').count()) === 1) {
      // one link: Enter follows it (captured here) and focus stays on the cell; Shift+Enter focuses it instead
      await page.evaluate(() => { window.__followed = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { window.__followed.push(a.getAttribute('href')); e.preventDefault(); } }, true); });
      await td.focus(); await page.keyboard.press('Enter');
      expect(await page.evaluate(() => window.__followed)).toHaveLength(1);
      expect(await cell(page)).not.toMatch(/>/);
      await page.keyboard.press('Shift+Enter');
    } else {
      await td.focus(); await page.keyboard.press('Enter');
      if (await td.locator('.a11y-table__disclose').count()) { expect(await cell(page)).toMatch(/ >button$/); await page.keyboard.press('ArrowRight'); } // the detail toggle comes first (GRID-59)
    }
    expect(await cell(page)).toMatch(/ >a$/);
    await page.keyboard.press('Escape');
    expect(await cell(page)).not.toMatch(/>/);
  }
  if (actions) {
    const two = table(page).locator(`tbody td[data-column="${actions.id}"]`).filter({ has: page.locator('form:nth-child(2)') }).first();
    test.skip((await two.count()) === 0, 'no actions cell with several controls on this page');
    await two.focus(); await page.keyboard.press('Enter');
    expect(await cell(page)).toMatch(/ >button$/);
    const first = await page.evaluate(() => document.activeElement.textContent);
    await page.keyboard.press('ArrowRight');
    expect(await page.evaluate(() => document.activeElement.textContent)).not.toBe(first);
    await page.keyboard.press('ArrowLeft');
    expect(await page.evaluate(() => document.activeElement.textContent)).toBe(first);
    await page.keyboard.press('Escape');
    expect(await cell(page)).not.toMatch(/>/);
  }
});

test('GRID-59 detail rows in grid mode, where a row has one: the toggle is a button that redraws in place, Down Arrow enters the detail and Up returns', async ({ page }) => {
  const tr = await disclosable(page);
  test.skip(!tr, 'no row with a detail on this page');
  const id = await tr.getAttribute('data-id');
  const toggle = tr.locator('button.a11y-table__disclose');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('tabindex', '-1');
  await page.evaluate(() => { window.__details = []; document.querySelector('a11y-table').addEventListener('a11y-table-detail', (e) => window.__details.push(e.detail)); });
  await afterView(page, () => toggle.click());
  const detail = table(page).locator(`tr.a11y-table__detail[data-detail-of="${id}"]`);
  await expect(detail).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => window.__details)).toEqual([{ rowId: id, open: true }]);
  await tr.locator('td, th').nth(1).focus();
  await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => document.activeElement.closest('tr').dataset.detailOf)).toBe(id);
  expect(await table(page).locator('[tabindex="0"]').count()).toBe(1);
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => [document.activeElement.closest('tr').dataset.id, document.activeElement.cellIndex])).toEqual([id, 1]);
  await axeCheck(page, 'detail-open');
  await afterView(page, () => toggle.click());
  await expect(detail).toHaveCount(0);
});

test('GRID-93 axe: grid mode, with a focused cell, and as a treegrid', async ({ page }) => {
  await table(page).locator('tbody td').first().focus();
  await axeCheck(page, 'grid');
  const groupable = (await columns(page)).find((c) => c.groupable && !c.hidden && !['redacted', 'actions'].includes(c.type));
  if (groupable) {
    const name = await gridName(page);
    await afterView(page, () => grid(page).locator(`select[name="${param('g', name)}"]`).first().selectOption(groupable.id));
    await afterView(page, () => grid(page).getByRole('button', { name: 'Expand all' }).click());
    await axeCheck(page, 'treegrid');
  }
});
