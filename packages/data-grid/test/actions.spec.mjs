// Row actions as the media browser does them (GRID-56a..c): a toolbar per row with one tab stop, a menu on right click,
// Shift+F10 and a menu button, shortcuts scoped to the focused row, a primary action on Enter and double click.
import { test, expect, ready, violations } from './helpers.mjs';

/** The focused control as tag:name, without the shortcut hint and the menu button's glyph. */
const focused = (page) => page.evaluate(() => { const a = document.activeElement.cloneNode(true); a.querySelectorAll('kbd, [aria-hidden="true"]').forEach((n) => n.remove()); return `${a.tagName.toLowerCase()}:${a.textContent.trim()}`; });

const listen = (page) => page.evaluate(() => { window.__actions = []; document.querySelector('a11y-table').addEventListener('a11y-table-action', (e) => { window.__actions.push([e.detail.rowId, e.detail.label]); e.preventDefault(); }); });
const fired = (page) => page.evaluate(() => window.__actions);
const pausedRow = (page) => page.locator('tbody tr').filter({ has: page.locator('form[data-keys="Alt+Shift+X"]') }).first(); // Resume and Close
const menu = (page) => page.locator('.a11y-table__menu');
/** Lets the toolbar's fade finish, so axe measures a settled page. */
const settled = (page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {}))));

test('without script: plain forms, no toolbar, no menu, and the flags on the markup', async ({ page, javaScriptEnabled }) => {
  test.skip(javaScriptEnabled, 'the no-JS project');
  await page.goto('/baseline/?cells=1&n=40&size=25');
  expect(await page.locator('[role="toolbar"], [role="menu"], .a11y-table__menubutton, kbd').count()).toBe(0);
  const tr = pausedRow(page);
  await expect(tr.locator('form.a11y-table__action').first()).toHaveAttribute('data-keys', 'Alt+Shift+P');
  await expect(tr.locator('form.a11y-table__action').first()).toHaveAttribute('data-primary', '');
  await expect(tr.locator('form.a11y-table__action').nth(1).locator('button')).toHaveClass('dangerous');
  await expect(tr.locator('form.a11y-table__action button').first()).toBeVisible(); // Level 0: the forms are simply there
});

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('menu-button="none": no ⋯ button in the toolbar or on the actions line; right click, Shift+F10 and the Menu key keep the menu; it comes and goes at runtime', async ({ page }) => {
    await page.goto('/table/?cells=1&menu=none&n=40&size=25');
    await ready(page);
    const tr = pausedRow(page);
    const bar = tr.getByRole('toolbar');
    await expect(bar.locator('button')).toHaveCount(2); // Resume, Close
    await expect(page.locator('.a11y-table__menubutton')).toHaveCount(0);
    await bar.locator('button').first().focus();
    await page.keyboard.press('ArrowRight'); expect(await focused(page)).toMatch(/^button:Close /);
    await page.keyboard.press('ArrowRight'); expect(await focused(page)).toMatch(/^button:Resume /); // wraps over two
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByRole('menuitem')).toHaveCount(2);
    await expect(tr).toHaveAttribute('data-menu-from', 'keyboard');
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden();
    expect(await focused(page)).toMatch(/^button:Resume /);
    await tr.locator('td[data-column="city"]').click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.querySelector('a11y-table').removeAttribute('menu-button'));
    await expect(bar.locator('button')).toHaveCount(3);
    await expect(bar.locator('button').last()).toHaveAttribute('aria-haspopup', 'menu');
    await page.evaluate(() => document.querySelector('a11y-table').setAttribute('menu-button', 'none'));
    await expect(bar.locator('button')).toHaveCount(2);
    // rows mode: the line has the forms alone, and the usage note still names Shift+F10
    await page.goto('/table/?rows=1&cells=1&menu=none&n=40&size=25');
    await ready(page);
    await expect(page.locator('.a11y-table__menubutton')).toHaveCount(0);
    await expect(page.locator('#' + await page.locator('table').getAttribute('aria-describedby'))).toHaveText(/Shift F10 opens a row's actions menu\./);
    await page.locator('tbody tr[data-id="r1"]').focus();
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.activeElement.dataset.id)).toBe('r1');
    expect(await violations(page)).toEqual([]);
  });

  test('actions="focus": the toolbar is not shown on hover and takes no clicks while faded; focus shows it (GRID-56e)', async ({ page }) => {
    await page.goto('/table/?cells=1&actions=focus&n=40&size=25');
    await ready(page);
    const tr = pausedRow(page);
    const bar = tr.getByRole('toolbar');
    const style = () => bar.evaluate((b) => { const s = getComputedStyle(b); return `${s.opacity} ${s.pointerEvents}`; });
    expect(await style()).toBe('0 none');
    await tr.locator('td[data-column="city"]').hover();
    await page.waitForTimeout(200);
    expect(await style()).toBe('0 none');
    await bar.locator('button').first().focus();
    await expect.poll(style).toBe('1 auto');
    await page.keyboard.press('ArrowRight'); expect(await focused(page)).toMatch(/^button:Close /);
    await page.keyboard.press('Tab');
    await expect.poll(style).toBe('0 none');
  });

  test('table mode: a toolbar per row named for it, one tab stop that the arrows move, shown on hover and focus, with the hint and aria-keyshortcuts', async ({ page }) => {
    await page.goto('/table/?cells=1&n=40&size=25');
    await ready(page);
    const tr = pausedRow(page);
    const bar = tr.getByRole('toolbar');
    const id = await tr.getAttribute('data-id');
    const order = await tr.locator('td[data-column="order"] a').textContent();
    await expect(bar).toHaveAttribute('aria-label', `Actions for ${order}`);
    const buttons = bar.locator('button');
    await expect(buttons).toHaveCount(3); // Resume, Close, the menu button
    await expect(buttons.nth(0)).toHaveAttribute('tabindex', '0');
    await expect(buttons.nth(1)).toHaveAttribute('tabindex', '-1');
    await expect(buttons.nth(2)).toHaveAttribute('tabindex', '-1');
    await expect(buttons.nth(2)).toHaveAttribute('aria-haspopup', 'menu');
    await expect(buttons.nth(2)).toHaveAccessibleName(`Actions for ${order}`);
    await expect(buttons.nth(0)).toHaveAccessibleName(`Resume ${order}`); // the hint is not part of the name
    await expect(buttons.nth(0)).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+P');
    await expect(buttons.nth(0).locator('kbd')).toHaveAttribute('aria-hidden', 'true');
    expect(await buttons.nth(0).locator('kbd').textContent()).toMatch(/^(⌥⇧P|Alt\+Shift\+P)$/);
    await expect(buttons.nth(1)).toHaveClass('dangerous');
    expect(await bar.evaluate((b) => getComputedStyle(b).opacity)).toBe('0');
    await tr.locator('td[data-column="city"]').hover();
    await expect.poll(() => bar.evaluate((b) => getComputedStyle(b).opacity)).toBe('1');
    await page.mouse.move(0, 0);
    await expect.poll(() => bar.evaluate((b) => getComputedStyle(b).opacity)).toBe('0');
    await buttons.nth(0).focus();
    await expect.poll(() => bar.evaluate((b) => getComputedStyle(b).opacity)).toBe('1');
    await page.keyboard.press('ArrowRight'); expect(await focused(page)).toMatch(/^button:Close /);
    await page.keyboard.press('ArrowRight'); expect(await focused(page)).toMatch(/^button:Actions for /);
    await page.keyboard.press('ArrowRight'); expect(await focused(page)).toMatch(/^button:Resume /); // wraps
    await page.keyboard.press('End'); expect(await focused(page)).toMatch(/^button:Actions for /);
    await page.keyboard.press('Home'); expect(await focused(page)).toMatch(/^button:Resume /);
    await page.keyboard.press('ArrowLeft'); expect(await focused(page)).toMatch(/^button:Actions for /);
    await expect(buttons.nth(2)).toHaveAttribute('tabindex', '0'); // the tab stop followed
    await expect(buttons.nth(0)).toHaveAttribute('tabindex', '-1');
    // Tab leaves the toolbar: the row's other controls are behind it, so the next stop is in a later row
    await page.keyboard.press('Tab');
    expect(await page.evaluate((id) => { const tr = document.activeElement.closest('tbody tr'); return tr !== null && tr.dataset.id !== id; }, id)).toBe(true);
    await page.keyboard.press('Shift+Tab');
    expect(await focused(page)).toMatch(/^button:Actions for /); // back to the toolbar's tab stop, the one that had focus
    // the shortcut runs the focused row's action, not another row's, and not from the filter field
    await listen(page);
    await buttons.nth(0).focus();
    await page.keyboard.press('Alt+Shift+KeyX');
    expect(await fired(page)).toEqual([[id, 'Close']]);
    await page.getByLabel('Filter rows').focus();
    await page.keyboard.press('Alt+Shift+KeyX');
    expect(await fired(page)).toEqual([[id, 'Close']]);
    await settled(page);
    expect(await violations(page)).toEqual([]);
  });

  test('the menu: right click, Shift+F10 and the menu button open one popover menu for the row; keys move, Escape returns, an item acts and closes', async ({ page }) => {
    await page.goto('/table/?cells=1&n=40&size=25');
    await ready(page);
    await listen(page);
    const tr = pausedRow(page);
    const id = await tr.getAttribute('data-id');
    const order = await tr.locator('td[data-column="order"] a').textContent();
    await tr.locator('td[data-column="city"]').click({ button: 'right' });
    const m = menu(page);
    await expect(m).toBeVisible();
    await expect(m).toHaveAttribute('role', 'menu');
    await expect(m).toHaveAttribute('popover', 'manual');
    await expect(m).toHaveAttribute('aria-label', `Actions for ${order}`);
    await expect(m).toHaveId('a11y-table-menu');
    const items = m.getByRole('menuitem');
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toHaveAccessibleName('Resume');
    await expect(items.nth(0)).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+P');
    await expect(items.nth(1)).toHaveClass(/dangerous/);
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press('ArrowDown'); await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowDown'); await expect(items.nth(0)).toBeFocused(); // wraps
    await page.keyboard.press('End'); await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press('r'); await expect(items.nth(0)).toBeFocused(); // by letter
    await page.keyboard.press('Escape');
    await expect(m).toBeHidden();
    expect(await focused(page)).toMatch(/^button:Resume /); // back to the row's tab stop
    expect(await page.locator('.a11y-table__menu').count()).toBe(1); // one for the grid
    // Shift+F10 from the row
    await page.keyboard.press('Shift+F10');
    await expect(m).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(m).toBeHidden();
    expect(await focused(page)).toMatch(/^button:Resume /);
    // the menu button, for pointer and touch
    const mb = tr.locator('.a11y-table__menubutton');
    await tr.locator('td[data-column="city"]').hover();
    await mb.click();
    await expect(m).toBeVisible();
    await expect(mb).toHaveAttribute('aria-expanded', 'true');
    await items.nth(1).click();
    await expect(m).toBeHidden();
    await expect(mb).toHaveAttribute('aria-expanded', 'false');
    expect(await fired(page)).toEqual([[id, 'Close']]);
    expect(await focused(page)).toMatch(/^button:Actions for /); // the opener
    // a click outside closes
    await mb.click();
    await expect(m).toBeVisible();
    await page.locator('h1').click();
    await expect(m).toBeHidden();
    await settled(page);
    expect(await violations(page)).toEqual([]);
  });

  test('grid mode: Enter on a plain cell runs the primary action, a double click does too, Enter on an actions cell with one action presses it, the menu returns focus to the cell', async ({ page }) => {
    await page.goto('/grid/?cells=1&n=40&size=25');
    await ready(page);
    await listen(page);
    const tr = pausedRow(page);
    const id = await tr.getAttribute('data-id');
    await tr.locator('td[data-column="when"]').focus(); // not editable: Enter is free for the primary action (the grid page is editable)
    await page.keyboard.press('Enter');
    expect(await fired(page)).toEqual([[id, 'Resume']]);
    await tr.locator('td[data-column="city"]').focus();
    await page.keyboard.press('Enter'); // an editable cell: Enter edits, as before
    expect(await page.evaluate(() => document.activeElement.tagName)).toBe('INPUT');
    await page.keyboard.press('Escape');
    await tr.locator('td[data-column="when"]').dblclick(); // not editable either
    expect(await fired(page)).toEqual([[id, 'Resume'], [id, 'Resume']]);
    expect(await page.evaluate(() => document.querySelector('.a11y-table__help').textContent)).toContain('Enter on a row runs its primary action');
    // one action and the menu button: Enter presses the action, ArrowRight reaches the menu button
    const one = page.locator('tbody tr').filter({ hasNot: page.locator('form:nth-child(2)') }).first();
    const oneId = await one.getAttribute('data-id');
    await one.locator('td.a11y-table__actions').focus();
    await page.keyboard.press('Enter');
    expect((await fired(page)).at(-1)).toEqual([oneId, expect.stringMatching(/^(Pause|Reopen)$/)]);
    await page.keyboard.press('Enter'); // the cell has focus again? no: Enter on a single button pressed it and focus stayed on the cell
    await page.keyboard.press('Escape');
    expect(await page.locator('tbody :is(a, button):not([tabindex="-1"])').count()).toBe(0); // still one tab stop
    // the menu from the current cell, back to it
    await tr.locator('td[data-column="city"]').focus();
    await page.keyboard.press('Shift+F10');
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() => [document.activeElement.tagName, document.activeElement.dataset.column])).toEqual(['TD', 'city']);
    // the shortcut from the current cell
    await page.keyboard.press('Alt+Shift+KeyX');
    expect((await fired(page)).at(-1)).toEqual([id, 'Close']);
    await settled(page);
    expect(await violations(page)).toEqual([]);
  });
});
