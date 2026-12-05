// Level 1: host-defined actions (01 CON-12a, 02 HTML-68a/HTML-90a, 05 KEY-A1a, 07 STATE-50a).
import { test, expect, openDirectory, focusRow, setView, chooseModeRadio, axeCheck, v3only } from '../helpers.mjs';

/** Register the actions on the element and record every eureka-action and every run. */
async function register(page) {
  await page.evaluate(() => {
    const el = document.querySelector('eureka-browser');
    window.__events = []; window.__runs = [];
    el.addEventListener('eureka-action', (e) => window.__events.push({ ...e.detail, entries: e.detail.entries.map((x) => x.path), cancelable: e.cancelable, bubbles: e.bubbles }));
    el.actions = [
      { id: 'copy-url', label: 'Copy URL', scope: 'both', keys: ['Alt+Shift+C', 'F2'], run: (entries) => window.__runs.push(entries.map((x) => x.path)) },
      { id: 'reveal', label: 'Reveal', appliesTo: 'folder' }
    ];
  });
}
const events = (page) => page.evaluate(() => window.__events);

test.beforeEach(async ({ page }) => {
  v3only('host-defined actions (#29)');
  page.on('console', (m) => { if (m.type() === 'warning') (page.__warnings ??= []).push(m.text()); });
  await openDirectory(page, 'assets/img');
  await register(page);
});

test('CON-12a,HTML-68a a registered action is a button in the row toolbar, named with the file', async ({ page }) => {
  const row = await focusRow(page, 'schildpad.jpg');
  const toolbar = row.getByRole('toolbar', { name: 'Actions for schildpad.jpg' });
  const button = toolbar.getByRole('button', { name: 'Copy URL schildpad.jpg' });
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('aria-keyshortcuts', 'Alt+Shift+C'); // F2 collided with rename and was dropped
  await expect(toolbar.getByRole('button', { name: /^Reveal/ })).toHaveCount(0); // folders only
  expect((page.__warnings ?? []).some((w) => /"F2" collides with renameItem/.test(w))).toBe(true);
  await axeCheck(page, 'row toolbar with a host action');
});

test('STATE-50a activating by keyboard in the roving toolbar dispatches eureka-action with the row entry', async ({ page }) => {
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('ArrowRight'); // into the toolbar (KEY-B2)
  await page.keyboard.press('End'); // the host action is the last control
  const button = row.getByRole('button', { name: 'Copy URL schildpad.jpg' });
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute('tabindex', '0');
  await page.keyboard.press('Enter');
  expect(await events(page)).toEqual([{ id: 'copy-url', scope: 'row', source: 0, entries: ['assets/img/schildpad.jpg'], cancelable: true, bubbles: true }]);
  expect(await page.evaluate(() => window.__runs)).toEqual([['assets/img/schildpad.jpg']]);
  await expect(button).toBeFocused(); // nothing moved
});

test('STATE-50a a click dispatches the event; a cancelled event skips run', async ({ page }) => {
  const row = await focusRow(page, 'schildpad.jpg');
  await row.getByRole('button', { name: 'Copy URL schildpad.jpg' }).click();
  expect((await events(page)).map((e) => e.entries)).toEqual([['assets/img/schildpad.jpg']]);
  await page.evaluate(() => document.querySelector('eureka-browser').addEventListener('eureka-action', (e) => e.preventDefault()));
  await row.getByRole('button', { name: 'Copy URL schildpad.jpg' }).click();
  expect(await events(page)).toHaveLength(2);
  expect(await page.evaluate(() => window.__runs)).toHaveLength(1);
});

test('KEY-A1a the row shortcut runs the action for the focused row and is listed in the shortcuts dialog', async ({ page }) => {
  await focusRow(page, 'notes.txt');
  await page.keyboard.press('Alt+Shift+C');
  expect((await events(page)).map((e) => [e.scope, e.entries])).toEqual([['row', ['assets/img/notes.txt']]]);
  await page.keyboard.press('?');
  const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' });
  const rowTable = dialog.getByRole('table', { name: 'With an item focused' });
  await expect(rowTable.getByRole('rowheader', { name: 'Copy URL' })).toBeVisible();
});

test('HTML-90a a bulk action in the choose bar acts on the chosen items', async ({ page }) => {
  await focusRow(page, 'schildpad.jpg');
  await chooseModeRadio(page, 'multiple').check();
  await page.getByRole('checkbox', { name: 'Choose schildpad.jpg' }).check();
  await page.getByRole('checkbox', { name: 'Choose notes.txt' }).check();
  const bulk = page.locator('.eureka__choose-bar').getByRole('button', { name: 'Copy URL 2 items' });
  await expect(bulk).toBeVisible();
  await bulk.focus();
  await page.keyboard.press('Space');
  const [e] = await events(page);
  expect(e.scope).toBe('bulk');
  expect(e.entries.sort()).toEqual(['assets/img/notes.txt', 'assets/img/schildpad.jpg']);
  await bulk.click();
  expect(await events(page)).toHaveLength(2);
});

test('HTML-68a the row menu in tile modes offers the action as a menu item', async ({ page }) => {
  await setView(page, 'grid');
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Actions for schildpad.jpg' });
  const item = menu.getByRole('menuitem', { name: 'Copy URL schildpad.jpg' });
  await expect(item).toBeVisible();
  await page.keyboard.press('End');
  await expect(item).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0); // the menu closes and focus returns to the row
  expect((await events(page)).map((e) => e.entries)).toEqual([['assets/img/schildpad.jpg']]);
});

test('HTML-68a folder actions appear on folder rows only', async ({ page }) => {
  const folder = page.locator('tr[data-kind="folder"]').first();
  await folder.focus();
  await expect(folder.getByRole('button', { name: /^Reveal / })).toBeVisible();
  await folder.getByRole('button', { name: /^Reveal / }).click();
  const [e] = await events(page);
  expect(e.id).toBe('reveal');
  expect(e.entries).toEqual([await folder.getAttribute('data-path')]);
});
