// Level 1: the Quick Preview (02 HTML-97, 05 KEY-B10, KEY-B12, 06 A11Y-73, 07 STATE-50c, STATE-52c, 01 CON-12c).
// Expand opens a modal over the listing with the item large. The fixture's notes.txt names the card `fixture.note`,
// which the host here maps to a preview element; schildpad.jpg names `fixture.photo`, which it does not.
import { test, expect, openDirectory, focusRow, rowNamed, rows, setView, chooseModeRadio, axeCheck, chord, v3only } from '../helpers.mjs';

const preview = (page) => page.getByRole('dialog');
const closeButton = (page) => preview(page).getByRole('button', { name: 'Close' });
const focusedPath = (page) => page.evaluate(() => document.activeElement?.getAttribute('data-path') ?? null);

test.beforeEach(async ({ page }) => {
  v3only('the Quick Preview');
  await openDirectory(page, 'assets/img');
});

test('HTML-97 Expand opens a modal named by the item, from the link, the row menu and both shortcuts', async ({ page }) => {
  const row = await focusRow(page, 'hawaii-sunset.jpg');
  const expand = row.getByRole('link', { name: 'Expand hawaii-sunset.jpg' });
  await expect(expand).toHaveAttribute('aria-haspopup', 'dialog');
  await expect(expand).toHaveAttribute('data-action', 'expand');
  await expect(expand).toHaveAttribute('href', /hawaii-sunset\.jpg/); // still a link (HTML-68)
  // the link
  await expand.click();
  await expect(preview(page)).toHaveAccessibleName('hawaii-sunset.jpg');
  expect(await preview(page).evaluate((d) => d.matches(':modal'))).toBe(true);
  expect(await page.locator('.eureka__browse-content').evaluate((el) => el.inert)).toBe(true); // the listing is inert behind it (A11Y-73)
  await expect(closeButton(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(preview(page)).toHaveCount(0);
  await expect(row).toBeFocused(); // back on the item's row, not on the link that opened it
  // Space on the link, as on a button (KEY-B12)
  await expand.focus();
  await page.keyboard.press('Space');
  await expect(preview(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  // Alt+Space, then Space in single mode (KEY-21, KEY-21a)
  for (const key of [chord('expandItem'), 'Space']) {
    await page.keyboard.press(key);
    await expect(preview(page)).toHaveAccessibleName('hawaii-sunset.jpg');
    await page.keyboard.press('Escape');
    await expect(row).toBeFocused();
  }
  // the row menu's item, in a mode that has the menu (HTML-71)
  await setView(page, 'grid');
  const tile = await focusRow(page, 'hawaii-sunset.jpg');
  await page.keyboard.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Expand hawaii-sunset.jpg' }).click();
  await expect(preview(page)).toBeVisible();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await closeButton(page).click();
  await expect(preview(page)).toHaveCount(0);
  await expect(tile).toBeFocused();
});

test('HTML-97a the body shows the file itself with its details, and the bar offers Choose, the tab and Download', async ({ page }) => {
  await page.evaluate(() => { const el = document.querySelector('eureka-browser'); window.__chosen = []; el.addEventListener('eureka-choose', (e) => window.__chosen.push(e.detail.items.map((i) => i.path))); });
  const row = await focusRow(page, 'hawaii-sunset.jpg');
  await page.keyboard.press('Space');
  const dialog = preview(page);
  const img = dialog.locator('.eureka__preview__media img');
  await expect(img).toHaveAttribute('src', /hawaii-sunset\.jpg/);
  await expect(img).toHaveAttribute('width', '1920');
  await expect(dialog.locator('.eureka__preview__details')).toContainText('1920');
  await expect(dialog.locator('.eureka__preview__details')).toContainText('File Size');
  const body = dialog.getByRole('group', { name: 'hawaii-sunset.jpg' });
  await expect(body).toHaveAttribute('tabindex', '0'); // the scroller is a tab stop (A11Y-73)
  const tab = dialog.getByRole('link', { name: 'Open in a new tab hawaii-sunset.jpg' });
  await expect(tab).toHaveAttribute('target', await row.getAttribute('id')); // the row's named tab (HTML-68)
  await expect(tab).toHaveAttribute('href', /hawaii-sunset\.jpg/);
  await expect(dialog.getByRole('link', { name: 'Download hawaii-sunset.jpg' })).toHaveAttribute('download', 'hawaii-sunset.jpg');
  await axeCheck(page, 'quick-preview');
  // the dialog fits the viewport and only its body scrolls
  const fits = await dialog.evaluate((d) => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && d.scrollHeight <= d.clientHeight + 1; });
  expect(fits).toBe(true);
  // Choose selects and chooses, and the dialog closes
  await dialog.getByRole('button', { name: 'Choose hawaii-sunset.jpg' }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.__chosen)).toEqual([['assets/img/hawaii-sunset.jpg']]);
  await expect(row).toHaveAttribute('aria-selected', 'true');
});

test('HTML-97a a video keeps its controls, a file with no picture shows its icon and name, and nothing plays on open', async ({ page }) => {
  await focusRow(page, 'clip.mp4');
  await page.keyboard.press('Space');
  const video = preview(page).locator('video');
  await expect(video).toHaveAttribute('controls', '');
  expect(await video.evaluate((v) => v.paused)).toBe(true);
  await page.keyboard.press('Escape');
  await focusRow(page, 'archive.zip');
  await page.keyboard.press('Space');
  await expect(preview(page)).toHaveAccessibleName('archive.zip');
  await expect(preview(page).locator('.eureka__preview__media')).toContainText('archive.zip');
  await expect(preview(page).locator('.eureka__preview__media img')).toHaveCount(0);
});

test('KEY-B12 Space and Space again is open and shut, and a held key acts once', async ({ page }) => {
  const row = await focusRow(page, 'tall-tree.png');
  await page.keyboard.press('Space');
  await expect(closeButton(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(preview(page)).toHaveCount(0);
  await expect(row).toBeFocused();
  await expect(row).toHaveAttribute('aria-selected', 'true'); // opening the preview selected it (STATE-11)
  // held: the repeats land on Close and must not shut the preview; nor may the release
  await page.keyboard.down('Space');
  await expect(closeButton(page)).toBeFocused();
  for (let i = 0; i < 5; i++) await page.keyboard.down('Space'); // key repeat
  await page.keyboard.up('Space');
  await page.waitForTimeout(200);
  await expect(preview(page)).toBeVisible();
  // held on Close: it shuts on release, and the repeats that follow on the row do not reopen it
  await page.keyboard.down('Enter');
  await expect(preview(page)).toHaveCount(0);
  await expect(row).toBeFocused();
  await page.evaluate(() => { const el = document.querySelector('eureka-browser'); window.__chosen = 0; el.addEventListener('eureka-choose', () => window.__chosen++); });
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await page.waitForTimeout(200);
  await expect(preview(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__chosen)).toBe(0); // a held Enter does not go on to choose the item
});

test('KEY-B10 in multiple mode Space stays the checkbox and Alt+Space previews', async ({ page }) => {
  await chooseModeRadio(page, 'multiple').check();
  const row = await focusRow(page, 'tall-tree.png');
  await page.keyboard.press('Space');
  await expect(row.getByRole('checkbox')).toBeChecked();
  await expect(preview(page)).toHaveCount(0);
  await expect(row.getByRole('link', { name: 'Expand tall-tree.png' })).toHaveAttribute('aria-keyshortcuts', 'Alt+Space');
  await page.keyboard.press(chord('expandItem'));
  await expect(preview(page)).toBeVisible();
  await expect(preview(page).getByRole('button', { name: /^Choose/ })).toHaveCount(0); // choosing several is the choose bar's
  await page.keyboard.press('Escape');
  await expect(row).toBeFocused();
  await chooseModeRadio(page, 'single').check();
  await expect(rowNamed(page, 'tall-tree.png').getByRole('link', { name: 'Expand tall-tree.png' })).toHaveAttribute('aria-keyshortcuts', 'Alt+Space Space');
});

test('HTML-97 a click with a modifier key is the browser\'s, and a press on the backdrop closes', async ({ page }) => {
  const row = await focusRow(page, 'schildpad.jpg');
  const expand = row.getByRole('link', { name: 'Expand schildpad.jpg' });
  const [popup] = await Promise.all([page.context().waitForEvent('page'), expand.click({ modifiers: ['Shift'] })]);
  await popup.waitForLoadState();
  expect(popup.url()).toContain('schildpad.jpg');
  await popup.close();
  await expect(preview(page)).toHaveCount(0);
  await expand.click();
  await expect(preview(page)).toBeVisible();
  await page.mouse.click(4, 4); // the backdrop: outside the dialog's box
  await expect(preview(page)).toHaveCount(0);
  await expect(row).toBeFocused();
});

test('A11Y-73 focus returns to the item\'s row after a refresh redrew the rows, and the preview closes when its item is gone', async ({ page }) => {
  await focusRow(page, 'icon-16.png');
  await page.keyboard.press('Space');
  await expect(preview(page)).toBeVisible();
  await page.evaluate(() => document.querySelector('eureka-browser').refresh());
  await expect(preview(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(preview(page)).toHaveCount(0);
  await expect.poll(() => focusedPath(page)).toBe('assets/img/icon-16.png'); // focus moves with the redraw that lifts `inert`
  // the item leaves the listing while it is previewed
  await page.keyboard.press('Space');
  await expect(preview(page)).toBeVisible();
  await page.evaluate(() => { const el = document.querySelector('eureka-browser'); const s = el.state; el.store.dispatch({ type: 'listing/loaded', source: s.listing.source, path: s.listing.path, entries: s.listing.entries.filter((e) => e.filename !== 'icon-16.png') }); });
  await expect(preview(page)).toHaveCount(0);
  await expect.poll(() => focusedPath(page)).not.toBeNull(); // on a row, not lost to the page
});

test('CON-12c,HTML-97b a mapped entry\'s preview is the host\'s element, in table mode too, with the own view as its fallback', async ({ page }) => {
  await page.evaluate(() => { document.querySelector('eureka-browser').previews = { 'fixture.note': 'note-preview', 'bad name!': 'note-preview', 'fixture.other': 'div' }; });
  await focusRow(page, 'notes.txt');
  await page.keyboard.press('Space');
  const host = preview(page).locator('note-preview.eureka__preview__content');
  await expect(host).toHaveAttribute('data-card', 'fixture.note');
  await expect(host).toHaveAttribute('data-path', 'assets/img/notes.txt');
  await expect(host.locator('.eureka__preview__media')).toHaveCount(1); // the fallback while the tag is undefined
  await page.evaluate(() => {
    window.__handed = [];
    customElements.define('note-preview', class extends HTMLElement {
      set entry(v) { window.__handed.push(v.path); const a = document.createElement('a'); a.href = v.absoluteURL; a.textContent = `Read ${v.filename}`; this.replaceChildren(a); }
    });
  });
  await expect(host.getByRole('link', { name: 'Read notes.txt' })).toBeVisible(); // a preview may hold a link; a card may not
  expect(await page.evaluate(() => window.__handed)).toEqual(['assets/img/notes.txt']);
  await page.evaluate(() => document.querySelector('eureka-browser').refresh()); // a redraw leaves the host's subtree alone
  await expect(host.getByRole('link', { name: 'Read notes.txt' })).toBeVisible();
  await expect(host.locator('.eureka__preview__media')).toHaveCount(0);
  await page.keyboard.press('Escape');
  // an entry whose card is not mapped gets Eureka's own view
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Space');
  await expect(preview(page).locator('.eureka__preview__content')).toHaveCount(0);
  await expect(preview(page).locator('.eureka__preview__body > .eureka__preview__media img')).toHaveAttribute('src', /schildpad\.jpg/);
});

test('STATE-50c,STATE-52c eureka-expand can be cancelled, focusItem hands focus back, and dismiss() closes the preview first', async ({ page }) => {
  await page.evaluate(() => {
    const el = document.querySelector('eureka-browser');
    window.__expand = [];
    el.addEventListener('eureka-expand', (e) => { window.__expand.push({ source: e.detail.source, paths: e.detail.entries.map((x) => x.path) }); if (window.__cancel) e.preventDefault(); });
  });
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Space');
  await expect(preview(page)).toBeVisible();
  expect(await page.evaluate(() => window.__expand)).toEqual([{ source: 0, paths: ['assets/img/schildpad.jpg'] }]);
  expect(await page.evaluate(() => document.querySelector('eureka-browser').dismiss())).toBe(true);
  await expect(preview(page)).toHaveCount(0);
  await expect(row).toBeFocused();
  // cancelled: nothing opens and nothing else changes
  await page.evaluate(() => { window.__cancel = true; });
  await focusRow(page, 'tall-tree.png');
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  await expect(preview(page)).toHaveCount(0);
  await expect(rowNamed(page, 'tall-tree.png')).toHaveAttribute('aria-selected', 'false');
  expect((await page.evaluate(() => window.__expand)).length).toBe(2);
  // the host hands focus back by path
  await page.getByRole('heading', { name: 'Browse Media Content' }).click();
  expect(await page.evaluate(() => document.querySelector('eureka-browser').focusItem('assets/img/tall-tree.png'))).toBe(true);
  await expect(rowNamed(page, 'tall-tree.png')).toBeFocused();
  expect(await page.evaluate(() => document.querySelector('eureka-browser').focusItem('assets/img/nope.png'))).toBe(false);
});

test('A11Y-73 at 320 CSS px the preview needs no sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await setView(page, 'grid');
  await rows(page).nth(1).focus();
  await page.keyboard.press(chord('expandItem'));
  const dialog = preview(page);
  await expect(dialog).toBeVisible();
  const box = await dialog.evaluate((d) => { const r = d.getBoundingClientRect(); const b = d.querySelector('.eureka__preview__body'); return { left: r.left, right: r.right, sideways: b.scrollWidth - b.clientWidth, page: document.documentElement.scrollWidth - innerWidth }; });
  expect(box.left).toBeGreaterThanOrEqual(0);
  expect(box.right).toBeLessThanOrEqual(320);
  expect(box.sideways).toBeLessThanOrEqual(1);
});

test('KEY-A5 the shortcuts dialog lists the preview with the keys live in the current mode', async ({ page }) => {
  await page.getByRole('heading', { name: 'Browse Media Content' }).click();
  await page.keyboard.press('?');
  const rowFor = (name) => page.getByRole('dialog').getByRole('row', { name: new RegExp('^' + name) });
  await expect(rowFor('Preview the item')).toHaveCount(1);
  await expect(rowFor('Preview the item')).toContainText('Space');
  expect((await rowFor('Preview the item').locator('kbd').allTextContents()).filter((k) => k === 'Space').length).toBe(2); // Alt+Space and Space
  await expect(page.getByRole('dialog').getByText('Open the item in a new tab')).toHaveCount(0);
});
