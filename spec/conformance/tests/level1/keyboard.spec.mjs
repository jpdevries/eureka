// Level 1: shortcuts from data/keymap.json and focus management (spec/05).
import { test, expect, openDirectory, rows, rowNamed, focusRow, setView, sourcePanelToggle, sourceSelect, directoryTree, viewRadio, chooseModeRadio, filterBox, chord, dialogMessage, axeCheck, v3only, baselineDefect } from '../helpers.mjs';

test.beforeEach(async ({ page }) => {
  await openDirectory(page, 'assets/img');
  await page.getByRole('heading', { name: 'Browse Media Content' }).click(); // put focus inside the instance
});

test('KEY-01 toggles the source panel', async ({ page }) => {
  await page.keyboard.press(chord('toggleSourcePanel'));
  await expect(sourcePanelToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press(chord('toggleSourcePanel'));
  await expect(sourcePanelToggle(page)).toHaveAttribute('aria-expanded', 'false');
});

test('KEY-B6 closing the source panel from inside it moves focus to the toggle', async ({ page }) => {
  v3only('focus leaves a panel that is being hidden (05 KEY-B6)');
  await page.keyboard.press(chord('toggleSourcePanel'));
  await expect(sourcePanelToggle(page)).toHaveAttribute('aria-expanded', 'true');
  await directoryTree(page).getByRole('treeitem').first().focus();
  await page.keyboard.press(chord('toggleSourcePanel'));
  await expect(sourcePanelToggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(sourcePanelToggle(page)).toBeFocused(); // not the body: the next Tab continues from the toolbar
  // focus outside the panel stays where it is
  await rows(page).first().focus();
  await page.keyboard.press(chord('toggleSourcePanel'));
  await page.keyboard.press(chord('toggleSourcePanel'));
  await expect(rows(page).first()).toBeFocused();
});

test('KEY-02 switches view modes', async ({ page }) => {
  await page.keyboard.press(chord('setView', 1));
  await expect(viewRadio(page, 'thumb')).toBeChecked();
  await page.keyboard.press(chord('setView', 3));
  await expect(viewRadio(page, 'list')).toBeChecked();
  await page.keyboard.press(chord('setView', 0));
  await expect(viewRadio(page, 'table')).toBeChecked();
});

test('KEY-07 focuses the filter', async ({ page }) => {
  baselineDefect('v2 binds ctrl+f, which Chromium claims for find-in-page; the browser steals focus back (one reason v3 moves the binding)');
  await page.keyboard.press(chord('focusFilter'));
  await expect(filterBox(page)).toBeFocused();
});

test('KEY-08,09 set the sort direction', async ({ page }) => {
  await page.keyboard.press(chord('sortDescending'));
  await expect(page.getByLabel('Sort Direction')).toHaveValue('descending');
  await page.keyboard.press(chord('sortAscending'));
  await expect(page.getByLabel('Sort Direction')).toHaveValue('ascending');
});

test('KEY-10 sorts by column', async ({ page }) => {
  await page.keyboard.press(chord('sortBy', 2)); // fileSize
  await expect(page.getByLabel('Sort by')).toHaveValue('fileSize');
});

test('KEY-10 sorting by shortcut keeps the direction and announces it', async ({ page }) => {
  baselineDefect('v2 replaces the sort object with {by} only, dropping the direction so aria-sort disappears');
  await page.keyboard.press(chord('sortBy', 2));
  await expect(page.getByRole('columnheader', { name: 'File Size' })).toHaveAttribute('aria-sort', /ascending|descending/);
});

test('KEY-11,12 switch choose mode', async ({ page }) => {
  await page.keyboard.press(chord('chooseMultiple'));
  await expect(chooseModeRadio(page, 'multiple')).toBeChecked();
  await page.keyboard.press(chord('chooseSingle'));
  await expect(chooseModeRadio(page, 'single')).toBeChecked();
});

test('KEY-20 Enter on a focused row chooses it', async ({ page }) => {
  await focusRow(page, 'schildpad.jpg');
  const msg = await dialogMessage(page, () => page.keyboard.press(chord('chooseItem')));
  expect(msg).toContain('schildpad.jpg');
});

test('KEY-B2 a row toolbar is one tab stop; arrows move inside it', async ({ page }) => {
  v3only('roving tabindex inside the actions toolbar');
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Tab');
  const toolbar = row.getByRole('toolbar', { name: 'Actions for schildpad.jpg' });
  await expect(toolbar.getByRole('link', { name: 'Expand schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(toolbar.getByRole('button', { name: 'Choose schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(toolbar.getByRole('link', { name: 'Download schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(toolbar.getByRole('link', { name: 'Expand schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('ArrowLeft'); // from the first control back to the row, as between grid cells
  await expect(row).toBeFocused();
  await page.keyboard.press('ArrowRight'); // and from the row into its actions
  await expect(toolbar.getByRole('link', { name: 'Expand schildpad.jpg' })).toBeFocused();
  await expect(page.getByRole('grid')).toHaveAttribute('aria-describedby', /listing-help$/);
  await page.keyboard.press('End');
  await page.keyboard.press('Tab'); // leaves the toolbar in one step (the next stop may be a later row's media controls)
  const focused = page.locator(':focus');
  await expect(focused).not.toHaveAttribute('data-action', /.+/);
  expect(await focused.evaluate((el) => !!el.closest('tr[data-path="assets/img/schildpad.jpg"]'))).toBe(false);
});

test('KEY-A5 ? and the help button open the shortcuts reference generated from the keymap', async ({ page }) => {
  v3only('shortcuts reference');
  // A11Y-55: the hint rests knocked back (never below 3:1) and comes to full opacity on keyboard use
  const hint = page.getByRole('button', { name: 'Keyboard Shortcuts' });
  const resting = Number(await hint.evaluate((el) => getComputedStyle(el).opacity));
  expect(resting).toBeLessThan(1);
  expect(resting).toBeGreaterThanOrEqual(0.5);
  await expect(page.locator('.eureka')).not.toHaveAttribute('data-keyboard', 'true');
  // HTML-96: with no focus inside the instance and no keyboard use yet, the <kbd> hints rest faint (at least the 4.5:1 floor, 0.55) and keep their space, so revealing them shifts nothing
  const panelKbd = page.getByRole('button', { name: 'Toggle Source Panel' }).locator('kbd');
  await page.evaluate(() => document.activeElement?.blur());
  const kbdResting = Number(await panelKbd.evaluate((el) => getComputedStyle(el).opacity));
  expect(kbdResting).toBeLessThan(1);
  expect(kbdResting).toBeGreaterThanOrEqual(0.55);
  const restingWidth = await panelKbd.evaluate((el) => el.getBoundingClientRect().width);
  expect(restingWidth).toBeGreaterThan(0);
  await page.getByRole('heading', { name: 'Browse Media Content' }).click(); // focus back inside the instance (KEY-A2)
  await page.keyboard.press(chord('showShortcuts'));
  const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' });
  await expect(dialog).toBeVisible();
  // HTML-95: it opens on its title, scrolled to the top, not on the Close button after the long tables
  await expect(dialog.getByRole('heading', { name: 'Keyboard Shortcuts' })).toBeFocused();
  expect(await dialog.locator('.eureka__modal-panel').evaluate((el) => el.scrollTop)).toBe(0);
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
  await expect(page.locator('.eureka')).toHaveAttribute('data-keyboard', 'true');
  await expect(hint).toHaveCSS('opacity', '1');
  expect(await panelKbd.evaluate((el) => el.getBoundingClientRect().width)).toBe(restingWidth); // same box, only the opacity moved
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // HTML-96: the Choose action carries its shortcut as aria-keyshortcuts and an inline <kbd> hint, now at full opacity
  const row = await focusRow(page, 'schildpad.jpg');
  const choose = row.getByRole('button', { name: 'Choose schildpad.jpg' });
  await expect(choose).toHaveAttribute('aria-keyshortcuts', 'Enter');
  await expect(choose.locator('kbd')).toHaveText('Enter');
  await expect(choose.locator('kbd')).toHaveCSS('opacity', '1');
  await page.keyboard.press(chord('showShortcuts'));
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('row', { name: /Rename the item/ })).toContainText('F2');
  await expect(dialog.getByRole('row', { name: /Filter the listing/ })).toContainText(/(Alt|Option)\+Shift\+S/); // modifier names follow the platform
  await expect(dialog.getByRole('heading', { name: 'Keyboard Shortcuts' })).toBeFocused(); // HTML-95: opens at the top
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const help = page.getByRole('button', { name: 'Keyboard Shortcuts' });
  await help.click();
  await expect(page.getByRole('dialog', { name: 'Keyboard Shortcuts' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Keyboard Shortcuts' }).getByRole('button', { name: 'Close' }).click();
  await expect(help).toBeFocused(); // KEY-B5: focus returns to the opener
  // not in text fields (KEY-A3)
  await filterBox(page).focus();
  await page.keyboard.type('?');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(filterBox(page)).toHaveValue('?');
});

test('KEY-29 Shift+F10 opens the row menu as a popover; arrows, typeahead, Enter and Escape work', async ({ page }) => {
  v3only('popover context menu');
  // table mode has the inline toolbar: the binding does nothing there (HTML-71)
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press(chord('openContextMenu'));
  await expect(page.getByRole('menu')).toHaveCount(0);
  await setView(page, 'grid');
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press(chord('openContextMenu'));
  const menu = page.getByRole('menu', { name: 'Actions for schildpad.jpg' });
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('popover', 'manual');
  await expect(menu.getByRole('menuitem')).toHaveText([/^Expand/, /^Choose/, /^Crop/, /^Rename/, /^Move to…/, /^Copy to…/, /^Delete/, /^Download/]);
  await expect(menu.getByRole('menuitem', { name: 'Expand schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Choose schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp'); // wraps
  await expect(menu.getByRole('menuitem', { name: 'Download schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('r'); // typeahead
  await expect(menu.getByRole('menuitem', { name: 'Rename schildpad.jpg' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(row).toBeFocused();
  // Enter on an item acts and closes the menu; a dialog it opens returns focus to the row (KEY-B5)
  await page.keyboard.press(chord('openContextMenu'));
  await page.keyboard.press('r');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText(/schildpad\.jpg/);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  // right-click opens it too, at the pointer
  await page.evaluate(() => addEventListener('contextmenu', (e) => { window.__cm = [e.clientX, e.clientY]; }, true));
  await row.click({ button: 'right', position: { x: 240, y: 12 } });
  const pointerMenu = page.getByRole('menu', { name: 'Actions for schildpad.jpg' });
  await expect(pointerMenu).toBeVisible();
  const [cx, cy] = await page.evaluate(() => window.__cm);
  const mbox = await pointerMenu.boundingBox();
  expect(Math.abs(mbox.x - cx)).toBeLessThan(4); // at the pointer (clamping only applies near the viewport edges)
  expect(Math.abs(mbox.y - cy)).toBeLessThan(4);
  await page.mouse.click(5, 5); // pointer down outside closes
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('HTML-68,KEY-B10 with quickPreview off, Expand opens the item in a named tab per row, and a second Expand reuses it', async ({ page }) => {
  v3only('named browsing context per row');
  await page.locator('eureka-browser').evaluate((el) => el.setAttribute('no-quick-preview', ''));
  await expect(rowNamed(page, 'schildpad.jpg')).toBeVisible();
  const row = await focusRow(page, 'schildpad.jpg');
  await expect(row.getByRole('link', { name: 'Expand schildpad.jpg' })).not.toHaveAttribute('aria-haspopup', /./);
  const expand = row.getByRole('link', { name: 'Expand schildpad.jpg' });
  await expect(expand).toHaveAttribute('target', await row.getAttribute('id'));
  const [popup] = await Promise.all([page.waitForEvent('popup'), expand.click()]);
  await popup.waitForLoadState();
  expect(popup.url()).toContain('schildpad.jpg');
  const pages = page.context().pages().length;
  await focusRow(page, 'schildpad.jpg');
  await expand.click();
  await page.waitForTimeout(500);
  expect(page.context().pages().length).toBe(pages); // same named context: no second tab
  // the keyboard binding targets the same name
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press(chord('expandItem'));
  await page.waitForTimeout(500);
  expect(page.context().pages().length).toBe(pages);
  await popup.close();
});

test('KEY-30 the download shortcut downloads the focused item', async ({ page }) => {
  v3only('download binding');
  await focusRow(page, 'schildpad.jpg');
  const download = page.waitForEvent('download');
  await page.keyboard.press(chord('downloadItem'));
  expect((await download).suggestedFilename()).toBe('schildpad.jpg');
});

test('KEY-23 rename shortcut opens the rename dialog for the focused row', async ({ page }) => {
  await focusRow(page, 'notes.txt');
  await page.keyboard.press(chord('renameItem'));
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(/notes\.txt/);
});

test('KEY-25..28 arrow keys move between rows with a roving tabindex', async ({ page }) => {
  v3only('arrow-key row navigation');
  await rows(page).first().focus();
  await page.keyboard.press(chord('nextRow'));
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press(chord('lastRow'));
  await expect(rows(page).last()).toBeFocused();
  await expect(page.locator('tr[tabindex="0"]')).toHaveCount(1);
});

for (const mode of ['thumb', 'grid', 'masonry']) {
  test(`KEY-B1a in ${mode} all four arrows move between drawn tiles, and Space checks several`, async ({ page }) => {
    v3only('two-dimensional tile navigation');
    await openDirectory(page, 'assets/img/redwoods');
    await page.getByRole('heading', { name: 'Browse Media Content' }).click();
    await chooseModeRadio(page, 'multiple').check({ force: true });
    await setView(page, mode);
    const focused = () => page.locator('tbody tr[data-path]:focus');
    // in the tbody's content box, since moving focus scrolls the listing (or the tbody itself) between measurements
    const box = () => focused().evaluate((r) => {
      const b = r.getBoundingClientRect(); const p = r.parentElement; const o = p.getBoundingClientRect();
      const y = p.scrollTop - o.top; const x = p.scrollLeft - o.left;
      return { top: b.top + y, bottom: b.bottom + y, left: b.left + x, right: b.right + x, path: r.dataset.path };
    });
    await rows(page).first().focus();
    const start = await box();
    await page.keyboard.press(' ');
    await page.keyboard.press(chord('itemRight'));
    const right = await box();
    expect(right.path).not.toBe(start.path);
    expect(right.left).toBeGreaterThanOrEqual(start.right - 1); // beside it
    expect(right.top).toBeLessThan(start.bottom); // at the same height
    expect(right.bottom).toBeGreaterThan(start.top);
    await page.keyboard.press(' ');
    await page.keyboard.press(chord('nextRow'));
    const below = await box();
    expect(below.top).toBeGreaterThanOrEqual(right.bottom - 1); // under it, in the same column
    expect(below.left).toBeLessThan(right.right);
    expect(below.right).toBeGreaterThan(right.left);
    await page.keyboard.press(' ');
    await page.keyboard.press(chord('previousRow'));
    await expect(focused()).toHaveAttribute('data-path', right.path);
    await page.keyboard.press(chord('itemLeft'));
    await expect(focused()).toHaveAttribute('data-path', start.path);
    await page.keyboard.press(chord('itemLeft')); // the edge: nowhere to go
    await expect(focused()).toHaveAttribute('data-path', start.path);
    await expect(page.locator('tbody tr[aria-selected="true"]')).toHaveCount(3);
    await expect(page.locator('tbody tr[tabindex="0"]')).toHaveCount(1);
  });
}

test('KEY-B1a ArrowRight still enters the row toolbar in table mode', async ({ page }) => {
  v3only('two-dimensional tile navigation');
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('ArrowRight');
  await expect(row.locator('[data-row-actions] :is(a, button)').first()).toBeFocused();
});

test('HTML-63 the listing is a single tab stop', async ({ page }) => {
  baselineDefect('v2 gives every row tabindex="0"');
  await expect(page.locator('tbody tr[tabindex="0"]')).toHaveCount(1);
});

test('KEY-B13 the directory tree is one tab stop, at the current directory', async ({ page }) => {
  v3only('the tree as one tab stop (05 KEY-B13)');
  await sourcePanelToggle(page).click();
  const tree = directoryTree(page);
  const item = (name) => tree.getByRole('treeitem', { name, exact: true });
  await expect(item('img')).toHaveAttribute('aria-current', 'page');
  // one element of the tree is in the tab order, whatever the number of directories
  expect(await tree.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((e) => e.tabIndex >= 0 && e.checkVisibility()).map((e) => e.textContent.trim()))).toEqual(['img']);
  await sourceSelect(page).focus();
  await page.keyboard.press('Tab');
  await expect(item('img')).toBeFocused();
  await page.keyboard.press('Tab'); // and one Tab leaves it
  expect(await page.evaluate(() => !!document.activeElement.closest('.eureka__tree'))).toBe(false);
  await page.keyboard.press('Shift+Tab');
  await expect(item('img')).toBeFocused();
  // the tab stop is where the keyboard was last, while that item is shown
  await page.keyboard.press('ArrowUp');
  await expect(item('assets')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(item('assets')).toBeFocused();
  await axeCheck(page, 'tree');
});

test('KEY-B13 arrow keys, Home, End and typing move through the tree; Right and Left open and close; Enter goes in', async ({ page }) => {
  v3only('the tree as one tab stop (05 KEY-B13)');
  await sourcePanelToggle(page).click();
  const tree = directoryTree(page);
  const item = (name) => tree.getByRole('treeitem', { name, exact: true });
  await item('img').focus();
  await expect(item('img')).toHaveAttribute('aria-expanded', 'true'); // going into a directory opens it
  await page.keyboard.press('ArrowRight'); // open: into the first subdirectory
  await expect(item('redwoods')).toBeFocused();
  await page.keyboard.press('ArrowLeft'); // closed: to the parent
  await expect(item('img')).toBeFocused();
  await page.keyboard.press('ArrowLeft'); // open: closes, focus stays
  await expect(item('img')).toHaveAttribute('aria-expanded', 'false');
  await expect(item('img')).toBeFocused();
  await expect(item('redwoods')).toBeHidden();
  await page.keyboard.press('ArrowDown'); // the next item shown is no longer redwoods
  await expect(item('docs')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight'); // closed: opens, focus stays
  await expect(item('img')).toHaveAttribute('aria-expanded', 'true');
  await expect(item('img')).toBeFocused();
  await expect(item('redwoods')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(item('assets')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(item('./')).toBeFocused();
  await page.keyboard.press('ArrowUp'); // no wrapping
  await expect(item('./')).toBeFocused();
  await page.keyboard.press('ArrowLeft'); // the root stays open
  await expect(item('./')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('End');
  await expect(tree.getByRole('treeitem').last()).toBeFocused();
  await page.keyboard.press('Home');
  await expect(item('./')).toBeFocused();
  await page.keyboard.press('u'); // type-ahead
  await expect(item('uploads')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(item('uploads')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('caption')).toHaveText(/^Contents of uploads/);
  await expect(item('uploads')).toBeFocused(); // 05 KEY-B4
  await expect(tree.locator('[tabindex="0"]')).toHaveCount(1);
});

test('KEY-B13 focus stays on a directory that is opened for the first time and holds no subdirectories', async ({ page }) => {
  v3only('the tree as one tab stop (05 KEY-B13)');
  await sourcePanelToggle(page).click();
  const redwoods = directoryTree(page).getByRole('treeitem', { name: 'redwoods', exact: true });
  await expect(redwoods).toHaveAttribute('aria-expanded', 'false'); // past the depth the server sent (11 MS-43): it may hold directories
  await redwoods.focus();
  await page.keyboard.press('ArrowRight'); // fetches that level, which is empty: the item becomes a leaf
  await expect(redwoods).not.toHaveAttribute('aria-expanded');
  await expect(redwoods).toBeFocused();
  await page.keyboard.press('ArrowUp'); // and the keys still work from it
  await expect(directoryTree(page).getByRole('treeitem', { name: 'img', exact: true })).toBeFocused();
});

test('KEY-B13 a click on a disclosure closes or opens the directory and leaves focus on its tree item', async ({ page }) => {
  v3only('the tree as one tab stop (05 KEY-B13)');
  await sourcePanelToggle(page).click();
  const tree = directoryTree(page);
  const img = tree.getByRole('treeitem', { name: 'img', exact: true });
  const disclosure = tree.locator('.eureka__tree-node[data-cd="assets/img"] > .eureka__tree-row summary');
  await expect(img).toHaveAttribute('aria-expanded', 'true');
  await disclosure.click();
  await expect(img).toHaveAttribute('aria-expanded', 'false');
  await expect(img).toBeFocused();
  await disclosure.click();
  await expect(img).toHaveAttribute('aria-expanded', 'true');
  await expect(img).toBeFocused();
  await expect(tree.locator('[tabindex="0"]')).toHaveText('img');
});

test('KEY-B2 Tab from a focused row enters its actions toolbar', async ({ page }) => {
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Tab');
  const row = rowNamed(page, 'schildpad.jpg');
  await expect(row.locator(':focus')).toHaveCount(1);
});

test('KEY-A2 shortcuts do not fire while typing in the filter', async ({ page }) => {
  await filterBox(page).focus();
  await page.keyboard.type('n');
  await expect(page.getByLabel('Sort by')).toHaveValue('filename');
  await expect(filterBox(page)).toHaveValue('n');
});

test('KEY-B1b Page Down and Page Up move a page of items and scroll the listing with them; from the filter the keys page the listing body', async ({ page }) => {
  v3only('paging keys (KEY-25a, KEY-26a)');
  test.setTimeout(60000);
  await page.locator('eureka-browser').evaluate((el) => { el.setAttribute('no-welcome', ''); el.setAttribute('no-storage', ''); });
  await page.getByLabel('Browse Directory').selectOption('0||large');
  await expect(rowNamed(page, 'item-0000.jpg')).toBeVisible({ timeout: 30000 });
  const body = page.locator('.eureka__table > tbody');
  const top = () => body.evaluate((el) => el.scrollTop);
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true); // the listing body scrolls, not the page
  const first = await focusRow(page, 'item-0000.jpg');
  const before = (await first.boundingBox()).y;
  const perPage = await body.evaluate((el) => { const r = el.querySelectorAll('tr[data-path]'); return Math.floor(el.clientHeight / (r[1].getBoundingClientRect().top - r[0].getBoundingClientRect().top)); });
  await page.keyboard.press(chord('pageDown'));
  const focused = page.locator('tr[data-path]:focus');
  await expect(focused).not.toHaveAttribute('data-path', 'large/item-0000.jpg');
  expect(Number((await focused.getAttribute('data-path')).match(/item-(\d+)/)[1])).toBe(perPage); // one page of rows on
  expect(Math.abs((await focused.boundingBox()).y - before)).toBeLessThan(2); // and the focused row kept its place: the listing scrolled with it
  expect(await top()).toBeGreaterThan(0);
  await page.keyboard.press(chord('pageUp'));
  await expect(rowNamed(page, 'item-0000.jpg')).toBeFocused();
  expect(await top()).toBe(0);
  // from the rest of the instance the keys page the body itself, focus staying put; a text field keeps its own Home
  await page.keyboard.press(chord('focusFilter'));
  await page.keyboard.press('PageDown');
  expect(await top()).toBeGreaterThan(0);
  await expect(filterBox(page)).toBeFocused();
  const paged = await top();
  await page.keyboard.press('Home');
  expect(await top()).toBe(paged);
  await page.getByRole('heading', { name: 'Browse Media Content' }).click();
  await page.keyboard.press('Home');
  expect(await top()).toBe(0);
  await page.keyboard.press('End');
  expect(await top()).toBeGreaterThan(paged);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

// 05 KEY-B5a: Escape belongs to the innermost layer. A host dialog around the browser closes on an Escape nothing inside
// used and stays open on one something did. The "host" here is a listener that hears keys as they bubble to the document.
test('KEY-B5a an Escape the browser uses never reaches the host, and one it does not use does', async ({ page }) => {
  v3only('v2 binds its keys on the document');
  await page.evaluate(() => { window.__host = []; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__host.push(e.defaultPrevented); }); });
  const heard = () => page.evaluate(() => window.__host.splice(0));
  // nothing to dismiss: the key is the host's, not cancelled (a native <dialog> around the browser closes on it)
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Escape');
  expect(await heard()).toEqual([false]);
  // the browser's own dialog closes, and only it
  await page.keyboard.press(chord('showShortcuts'));
  const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(await heard()).toEqual([]);
  // the filter holding text is cleared, in every engine; empty, it lets the key go
  const filter = filterBox(page);
  await filter.fill('schild');
  await expect(rows(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(filter).toHaveValue('');
  await expect(filter).toBeFocused();
  await expect(rowNamed(page, 'notes.txt')).toBeVisible();
  expect(await heard()).toEqual([]);
  await page.keyboard.press('Escape');
  expect(await heard()).toEqual([false]);
  // checked items are cleared; with none left the key is the host's again
  await chooseModeRadio(page, 'multiple').check();
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Space');
  await expect(row.getByRole('checkbox')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(row.getByRole('checkbox')).not.toBeChecked();
  expect(await heard()).toEqual([]);
  await page.keyboard.press('Escape');
  expect(await heard()).toEqual([false]);
});

test('KEY-B5a dismiss() does what Escape would and reports it, for a host that hears the key first', async ({ page }) => {
  v3only('a v3 method');
  const dismiss = () => page.evaluate(() => document.querySelector('eureka-browser').dismiss());
  expect(await dismiss()).toBe(false);
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press(chord('showShortcuts'));
  const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts' });
  await expect(dialog).toBeVisible();
  expect(await dismiss()).toBe(true);
  await expect(dialog).toHaveCount(0);
  await expect(rowNamed(page, 'schildpad.jpg')).toBeFocused(); // focus goes back to what opened it (KEY-B5)
  await setView(page, 'grid');
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menu')).toBeVisible();
  expect(await dismiss()).toBe(true);
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(rowNamed(page, 'schildpad.jpg')).toBeFocused();
  expect(await dismiss()).toBe(false);
});
