// Rows mode (GRID-56d), the `rows` attribute on the demo's `?rows=1` pages: the rows are one tab stop with a roving
// tabindex, as the media browser's listing; Right enters a row's controls; each row's actions sit on a line under it,
// drawn while the pointer or focus is on the row. Level 0 is a plain table.
import { test, expect, ready, violations, afterEvent } from './helpers.mjs';

const URL = '/table/?rows=1&cells=1&select=1&detail=1&n=60&size=25';
const where = (page) => page.evaluate(() => { const a = document.activeElement, tr = a.closest('tr'); return `${a.tagName.toLowerCase()}${a.className ? '.' + a.className.split(' ')[0] : ''}@${tr?.dataset.id ?? tr?.dataset.detailOf ?? ''}`; });
const row = (page, id) => page.locator(`tbody tr[data-id="${id}"]`);

test('without script: a plain table, every action visible, nothing focusable but the controls', async ({ page, javaScriptEnabled }) => {
  test.skip(javaScriptEnabled, 'the no-JS project');
  await page.goto('/baseline/?rows=1&cells=1&n=30');
  expect(await page.locator('table').getAttribute('role')).toBeNull();
  expect(await page.locator('tr[tabindex], td[tabindex]').count()).toBe(0);
  await expect(page.locator('tbody tr:first-child form.a11y-table__action button').first()).toBeVisible();
  expect((await page.locator('th[data-type="actions"]').boundingBox()).width).toBeGreaterThan(20); // the Actions header is an ordinary header
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('tbody tr')).display)).toBe('table-row');
});

test.describe('enhanced', () => {
  test.beforeEach(async ({ page, javaScriptEnabled }) => { test.skip(!javaScriptEnabled, 'the enhanced project'); await page.goto(URL); await ready(page); });

  test('the table is a grid with a usage note, one row is the tab stop and one control in it, and Tab costs two stops', async ({ page }) => {
    const table = page.locator('table');
    await expect(table).toHaveAttribute('role', 'grid');
    await expect(table).toHaveAttribute('aria-multiselectable', 'true');
    const help = page.locator('#' + await table.getAttribute('aria-describedby'));
    await expect(help).toHaveText(/^Use the up and down arrow keys to move between rows, .*Enter on a row runs its primary action\. On a row without a primary action, Enter follows its link\. Shift F10 opens a row's actions menu\. Space selects a row\./);
    expect(await page.locator('tbody tr[tabindex="0"]').evaluateAll((trs) => trs.map((tr) => tr.dataset.id))).toEqual(['r1']);
    expect(await page.locator('tbody tr[tabindex="-1"]').count()).toBe(24);
    expect(await page.locator('tbody [tabindex="0"]').count()).toBe(2); // the row and its roving control
    await expect(row(page, 'r1')).toHaveAttribute('aria-label', 'EXC-0001');
    await expect(row(page, 'r1')).toHaveAttribute('role', 'row');
    await expect(row(page, 'r1').locator('td').first()).toHaveAttribute('role', 'gridcell');
    await expect(page.locator('thead th').first()).toHaveAttribute('role', 'columnheader');
    await expect(row(page, 'r1')).toHaveAttribute('aria-selected', 'false');
    // Tab: the last sort button, the current row, its roving control, then out
    await page.getByRole('button', { name: 'Last order' }).focus();
    await page.keyboard.press('Tab');
    expect(await where(page)).toBe('tr@r1');
    await page.keyboard.press('Tab');
    expect(await where(page)).toBe('input@r1'); // the selection checkbox, first in the row
    await page.keyboard.press('Tab');
    expect(await where(page)).toBe('button@');
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    expect(await where(page)).toBe('input@r1');
    await page.keyboard.press('Shift+Tab');
    expect(await where(page)).toBe('tr@r1');
  });

  test('Up and Down move between rows, Home and End to the ends, Page keys by page-step; Right enters the controls, Right and Left move along them, Left on the first and Escape return to the row', async ({ page }) => {
    await row(page, 'r1').focus();
    await page.keyboard.press('ArrowDown');
    expect(await where(page)).toBe('tr@r2');
    expect(await page.locator('tbody tr[tabindex="0"]').evaluateAll((trs) => trs.map((tr) => tr.dataset.id))).toEqual(['r2']); // the stop moved
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toBe('input@r2');
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toBe('button.a11y-table__disclose@r2');
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toBe('a@r2'); // the order link
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toBe('button@r2'); // the first action
    await page.keyboard.press('End');
    expect(await where(page)).toBe('button.a11y-table__menubutton@r2');
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toBe('input@r2'); // wraps
    await page.keyboard.press('Home');
    expect(await where(page)).toBe('input@r2');
    await page.keyboard.press('ArrowLeft');
    expect(await where(page)).toBe('tr@r2'); // the first control's Left is the row
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    expect(await where(page)).toBe('tr@r2');
    // the row remembers its stop: Tab goes to the control last used
    await page.keyboard.press('Tab');
    expect(await where(page)).toBe('button.a11y-table__disclose@r2');
    await page.keyboard.press('ArrowDown'); // from a control: the next row
    expect(await where(page)).toBe('tr@r3');
    await page.keyboard.press('ArrowUp');
    expect(await where(page)).toBe('tr@r2');
    await page.keyboard.press('End');
    expect(await where(page)).toBe('tr@r25');
    await page.keyboard.press('Home');
    expect(await where(page)).toBe('tr@r1');
    await page.keyboard.press('PageDown');
    expect(await where(page)).toBe('tr@r11');
    await page.keyboard.press('PageUp');
    expect(await where(page)).toBe('tr@r1');
    await page.keyboard.press('ArrowUp');
    expect(await where(page)).toBe('tr@r1'); // the edge
  });

  test('on a row without a primary action, Enter follows its one link with its target; a modified Enter is left alone', async ({ page }) => {
    const capture = () => page.evaluate(() => { window.__followed = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { window.__followed.push([a.getAttribute('href'), a.getAttribute('target')]); e.preventDefault(); } }, true); });
    await page.goto('/table/?rows=1&cells=links&n=30&size=25');
    await expect(row(page, 'r1')).toHaveAttribute('tabindex', '0');
    expect(await page.locator('thead th[data-type="actions"]').count()).toBe(0);
    await expect(page.locator('.a11y-table__help--rows')).toContainText('Enter on a row follows its link.');
    await capture();
    await row(page, 'r1').focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__followed)).toEqual([['/orders/exc-0001/', null]]);
    expect(await where(page)).toBe('tr@r1'); // focus stays on the row
    await page.keyboard.press('Shift+Enter');
    expect(await page.evaluate(() => window.__followed.length)).toBe(1);
    // with the own-tab setting on, the link's target comes along
    await page.goto('/table/?rows=1&cells=links&newtabs=1&n=30&size=25');
    await expect(row(page, 'r1')).toHaveAttribute('tabindex', '0');
    await capture();
    await row(page, 'r2').focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__followed)).toEqual([['/orders/exc-0002/', '_/orders/exc-0002/']]);
    // with a primary action the link is not followed: the action runs (the test below), and the note says so
    await page.goto('/table/?rows=1&cells=1&n=30&size=25');
    await expect(page.locator('.a11y-table__help--rows')).toContainText('On a row without a primary action, Enter follows its link.');
  });

  test('Enter runs the primary action, Space selects, Shift+F10 opens the menu and returns focus to the row, a shortcut runs its action', async ({ page }) => {
    await page.evaluate(() => document.querySelector('a11y-table').addEventListener('a11y-table-action', (e) => e.preventDefault())); // the host handles the action: no navigation
    await row(page, 'r1').focus();
    const detail = await afterEvent(page, 'a11y-table-action', () => page.keyboard.press('Enter'));
    expect(detail).toMatchObject({ rowId: 'r1', primary: true });
    await page.keyboard.press(' ');
    await expect(row(page, 'r1')).toHaveAttribute('aria-selected', 'true');
    await expect(row(page, 'r1').locator('input[type="checkbox"]')).toBeChecked();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Shift+F10');
    const menu = page.locator('#a11y-table-menu');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await expect(row(page, 'r2').locator('td.a11y-table__actions')).toBeVisible(); // the actions line stays drawn while the menu is open, though focus is in the menu
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    expect(await where(page)).toBe('tr@r2');
    // opened from its menu button, the menu returns focus to the button, which the line keeps drawn for
    await page.keyboard.press('ArrowRight'); // into the controls, where End is the last of them
    await page.keyboard.press('End');
    expect(await where(page)).toBe('button.a11y-table__menubutton@r2');
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    expect(await where(page)).toBe('button.a11y-table__menubutton@r2');
    await page.keyboard.press('Escape');
    expect(await where(page)).toBe('tr@r2');
    const byKey = await afterEvent(page, 'a11y-table-action', () => page.keyboard.press('Alt+Shift+KeyP'));
    expect(byKey.rowId).toBe('r2');
    // a right click on a row the focus is not in focuses it, opens the menu, and Escape leaves focus on it
    await row(page, 'r5').locator('td[data-column="name"]').click({ button: 'right' });
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await where(page)).toBe('tr@r5');
  });

  test('the layout: the table a grid, each row a subgrid, the actions a line under the row drawn on hover and focus, the Actions header hidden; axe passes', async ({ page }) => {
    const styles = await page.evaluate(() => {
      const t = document.querySelector('table'), tr = t.tBodies[0].rows[0];
      return { table: getComputedStyle(t).display, cols: t.style.getPropertyValue('--_a11y-cols'), tr: getComputedStyle(tr).display, sub: getComputedStyle(tr).gridTemplateColumns.startsWith('subgrid'), actions: getComputedStyle(tr.querySelector('td.a11y-table__actions')).display, th: t.querySelector('th[data-type="actions"]').getBoundingClientRect().width, thText: t.querySelector('th[data-type="actions"]').textContent.trim() };
    });
    expect(styles).toEqual({ table: 'grid', cols: '11', tr: 'grid', sub: true, actions: 'none', th: 1, thText: 'Actions' });
    const acts = row(page, 'r3').locator('td.a11y-table__actions');
    await row(page, 'r3').locator('td[data-column="name"]').hover();
    await expect(acts).toBeVisible();
    await page.mouse.move(0, 0);
    await expect(acts).toBeHidden();
    await row(page, 'r3').focus();
    await expect(acts).toBeVisible();
    expect(await acts.evaluate((td) => td.getBoundingClientRect().left <= td.parentElement.getBoundingClientRect().left + 1 && td.getBoundingClientRect().top >= td.parentElement.querySelector('td[data-column="name"]').getBoundingClientRect().bottom - 1)).toBe(true); // under the row, from its start
    await page.keyboard.press('ArrowRight');
    await expect(acts).toBeVisible(); // focus inside keeps it
    expect(await violations(page)).toEqual([]);
  });

  test('group rows and detail rows are rows too: Enter toggles a group and focus stays on it, Down enters a shown detail', async ({ page }) => {
    await page.goto('/table/?rows=1&cells=1&detail=1&g=country&n=60&size=all&d=r1');
    await ready(page);
    const first = page.locator('tbody tr').first();
    await expect(first).toHaveAttribute('data-group', '');
    await expect(first).toHaveAttribute('tabindex', '0');
    await expect(first).toHaveAttribute('aria-label', /rows$/);
    await first.focus();
    const label = await first.getAttribute('aria-label');
    await page.keyboard.press('Enter');
    await expect(page.locator('tbody tr').first()).toHaveAttribute('data-expanded', 'true');
    await expect(page.locator('tbody tr').first()).toBeFocused();
    await page.keyboard.press('ArrowLeft'); // collapses
    await expect(page.locator('tbody tr').first()).toHaveAttribute('data-expanded', 'false');
    await expect(page.locator('tbody tr').first()).toBeFocused();
    expect(await page.locator('tbody tr').first().getAttribute('aria-label')).toBe(label);
    await page.keyboard.press('ArrowRight'); // expands again (a collapsed group's Right is expand, not its controls)
    await expect(page.locator('tbody tr').first()).toHaveAttribute('data-expanded', 'true');
    // the detail row of r1 sits under it and is a row of its own
    await page.goto('/table/?rows=1&cells=1&detail=1&n=60&size=25&d=r1');
    await ready(page);
    await row(page, 'r1').focus();
    await page.keyboard.press('ArrowDown');
    expect(await where(page)).toBe('tr.a11y-table__detail@r1');
    await expect(page.locator('tr[data-detail-of="r1"]')).toHaveAttribute('aria-label', 'Details for EXC-0001');
    await page.keyboard.press('ArrowRight');
    expect(await where(page)).toBe('a@r1'); // the detail's mailto link
    await page.keyboard.press('ArrowDown');
    expect(await where(page)).toBe('tr@r2');
  });

  test('grid mode wins while interactive is set, and rows mode returns when it is removed; the frame keeps the header row group stuck', async ({ page }) => {
    await page.evaluate(() => document.querySelector('a11y-table').setAttribute('interactive', ''));
    await expect(page.locator('tbody tr[tabindex]')).toHaveCount(0);
    expect(await page.locator('tbody tr[role="row"]').count()).toBe(0);
    expect(await page.locator('td[tabindex="0"], th[tabindex="0"]').count()).toBe(1); // the cell model
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('tbody tr')).display)).toBe('table-row');
    await page.evaluate(() => document.querySelector('a11y-table').removeAttribute('interactive'));
    await expect(page.locator('tbody tr[tabindex="0"]')).toHaveCount(1);
    expect(await page.locator('td[tabindex]').count()).toBe(0);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('tbody tr')).display)).toBe('grid');
    await page.goto('/table/?rows=1&cells=1&frame=1&n=600&size=250');
    await ready(page);
    expect(await page.evaluate(() => ({ thead: getComputedStyle(document.querySelector('thead')).position, th: getComputedStyle(document.querySelector('thead th')).position }))).toEqual({ thead: 'sticky', th: 'static' });
    const scroller = page.locator('.a11y-table__scroll');
    await scroller.evaluate((el) => { el.scrollTop = 2000; });
    expect(await page.evaluate(() => { const h = document.querySelector('thead').getBoundingClientRect(), s = document.querySelector('.a11y-table__scroll').getBoundingClientRect(); return Math.abs(h.top - s.top) < 2; })).toBe(true);
  });
});

// actions="focus" (GRID-56e): on a device whose pointer hovers and is fine (the desktop project), hovering a row draws
// nothing; the keyboard does, and the element marks the row data-focus="keyboard" so the line stays while focus moves
// within it. A move that cannot land (a host's CSS hiding the control) falls back to the row.
test.describe('actions for keyboard focus only', () => {
  const st = (page, id = 'r3') => page.evaluate((id) => {
    const tr = document.querySelector(`tbody tr[data-id="${id}"]`), a = document.activeElement;
    return { active: `${a.tagName.toLowerCase()}${a.getAttribute('role') ? `[${a.getAttribute('role')}]` : ''}@${a.closest('tr')?.dataset.id ?? ''}`, focus: tr.dataset.focus ?? null, menu: tr.dataset.menu ?? null, from: tr.dataset.menuFrom ?? null, line: getComputedStyle(tr.querySelector('td.a11y-table__actions')).display };
  }, id);
  test.beforeEach(async ({ page, javaScriptEnabled }) => { test.skip(!javaScriptEnabled, 'the enhanced project'); await page.goto('/table/?rows=1&cells=1&actions=focus&n=60&size=25'); await ready(page); });

  test('hover and a click draw nothing; the arrow keys draw the line and move through the actions; the menu button keeps it; the next row takes the mark; a right-clicked menu draws nothing', async ({ page }) => {
    expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(true);
    const tr = row(page, 'r3');
    await tr.locator('td[data-column="name"]').hover();
    expect(await st(page)).toMatchObject({ line: 'none', focus: null });
    await tr.locator('td[data-column="name"]').click();
    expect(await st(page)).toMatchObject({ active: 'tr[row]@r3', line: 'none', focus: null });
    await page.keyboard.press('ArrowRight');
    expect(await st(page)).toMatchObject({ active: 'a@r3', line: 'block', focus: 'keyboard' });
    await page.keyboard.press('ArrowRight');
    expect(await st(page)).toMatchObject({ active: 'button@r3', line: 'block', focus: 'keyboard' }); // into the line: Chromium would have dropped focus on the body had the line let go between the two
    await page.keyboard.press('End');
    await page.keyboard.press('Enter'); // the menu button
    expect(await st(page)).toMatchObject({ active: 'button[menuitem]@', line: 'block', menu: 'open', from: 'button' });
    await page.keyboard.press('Escape');
    expect(await st(page)).toMatchObject({ active: 'button@r3', line: 'block', focus: 'keyboard', menu: null, from: null });
    await page.keyboard.press('ArrowDown');
    expect(await st(page)).toMatchObject({ active: 'tr[row]@r4', line: 'none', focus: null });
    expect(await st(page, 'r4')).toMatchObject({ line: 'block', focus: 'keyboard' });
    await tr.locator('td[data-column="name"]').click({ button: 'right' });
    expect(await st(page)).toMatchObject({ active: 'button[menuitem]@', line: 'none', menu: 'open', from: 'pointer' });
    await page.keyboard.press('Escape');
    expect(await st(page)).toMatchObject({ active: 'tr[row]@r3', menu: null });
    expect(await violations(page)).toEqual([]);
  });

  test('a focus move the host\'s CSS keeps from landing falls back to the row, and focus that is dropped later comes back to it', async ({ page }) => {
    await row(page, 'r3').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await st(page)).toMatchObject({ active: 'button@r3', line: 'block' });
    await page.addStyleTag({ content: 'a11y-table tbody tr > td.a11y-table__actions { display: none !important }' }); // the line goes under a focused control: Chromium drops focus on the body
    await expect.poll(() => st(page).then((s) => s.active)).toBe('tr[row]@r3');
    await page.keyboard.press('ArrowRight'); // the link, drawn
    expect(await st(page)).toMatchObject({ active: 'a@r3' });
    await page.keyboard.press('ArrowRight'); // the next control is hidden: Right wraps to the row's drawn controls instead, and focus stays in the grid
    expect((await st(page)).active).toMatch(/@r3$/);
    await page.evaluate(() => { const b = document.querySelector('tbody tr[data-id="r3"] td.a11y-table__actions button'); b.style.setProperty('display', 'inline-block', 'important'); document.querySelector('tbody tr[data-id="r3"] td.a11y-table__actions').style.setProperty('display', 'block', 'important'); });
    await page.keyboard.press('ArrowRight');
    expect(await st(page)).toMatchObject({ active: 'button@r3' });
    await page.evaluate(() => { document.querySelector('tbody tr[data-id="r3"] td.a11y-table__actions').style.removeProperty('display'); }); // hidden again under the focused button
    await expect.poll(() => st(page).then((s) => s.active)).toBe('tr[row]@r3'); // never the body
  });
});

