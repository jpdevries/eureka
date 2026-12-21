// Level 1: the listing, sorting and filtering (spec/02 §6, §5).
import { test, expect, openDirectory, rows, rowNamed, listing, filterBox, v3only, baselineDefect, TARGET, focusRow, setView } from '../helpers.mjs';

test.beforeEach(async ({ page }) => { await openDirectory(page, 'assets/img'); });

test('HTML-60 the listing is a table with the data columns', async ({ page }) => {
  await expect(listing(page)).toHaveCount(1);
  for (const name of ['Media', 'Name', 'Actions', 'Dimensions', 'File Size', 'Edited On']) {
    await expect(page.getByRole('columnheader', { name })).toHaveCount(1);
  }
});

test('HTML-60 the enhanced listing is a grid that explains its keys', async ({ page }) => {
  v3only('role="grid" with usage instructions; v2 set the role without the arrow-key navigation it implies');
  const grid = page.getByRole('grid');
  await expect(grid).toHaveCount(1);
  await expect(grid).toHaveAccessibleDescription(/arrow keys to move between items/);
  await expect(grid.getByRole('row').first()).toBeVisible();
});

test('HTML-62 one row per file; the subfolder is an item in v3 and absent in v2', async ({ page }) => {
  await expect(rows(page)).toHaveCount(11); // assets/img has 11 files and 1 folder
  if (TARGET === 'v2') await expect(page.getByRole('row', { name: /^redwoods/ })).toHaveCount(0);
  else { const folder = page.getByRole('row', { name: /^redwoods, folder/ }); await expect(folder).toHaveCount(1); await expect(folder).toHaveAttribute('data-kind', 'folder'); }
});

test('HTML-69 MS-03a a file without a date has an empty Edited On cell and no date in its description', async ({ page }) => {
  v3only('v2 formatted every value as a date, so no date read as 1 January 1970');
  // the fixture's files all have dates: the listing is rewritten on its way to the page, as a source without one would send it
  const undate = (v) => { if (Array.isArray(v)) v.forEach(undate); else if (v && typeof v === 'object') { if (v.filename === 'archive.zip') v.editedOn = 0; Object.values(v).forEach(undate); } };
  await page.context().route((url) => /\/sources\/[^/]+$/.test(url.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    undate(body);
    await route.fulfill({ response, json: body });
  });
  await page.getByRole('toolbar', { name: 'Listing controls' }).getByRole('button', { name: /^Refresh/ }).click();
  await expect(page.getByRole('row', { name: /^archive\.zip weighs 11 MB$/ })).toHaveCount(1);
  const cell = page.locator('tr[data-path="assets/img/archive.zip"] .eureka__edited-on');
  await expect(cell).toHaveText(''); await expect(cell.locator('time')).toHaveCount(0);
  await expect(page.getByText('1970')).toHaveCount(0); await expect(page.locator('[title*="1970"], [aria-label*="1970"]')).toHaveCount(0);
  await expect(page.locator('tr[data-path="assets/img/schildpad.jpg"] .eureka__edited-on time')).toHaveCount(1); // a dated file keeps its date
});

test('HTML-66d a file without a preview shows its name once: in the Name column in table and list, in its tile elsewhere', async ({ page }) => {
  v3only('v2 repeated the name beside the Name column');
  const row = page.locator('tr[data-path="assets/img/archive.zip"]');
  const inTile = row.locator('.eureka__td-media .eureka__file-placeholder > span');
  for (const mode of ['table', 'list']) {
    await setView(page, mode);
    await expect(inTile).toBeHidden(); await expect(row.locator('.eureka__td-filename')).toBeVisible(); await expect(row.locator('.eureka__td-filename')).toHaveText('archive.zip');
    await expect(row.locator('.eureka__file-placeholder svg')).toBeVisible(); // the icon stays
  }
  for (const mode of ['thumb', 'grid']) { await setView(page, mode); await expect(inTile).toBeVisible(); await expect(inTile).toHaveText('archive.zip'); }
});

test('HTML-64 rows expose the generated description', async ({ page }) => {
  await expect(page.getByRole('row', { name: /^schildpad\.jpg displays at 336x125, weighs 37 KB, and was edited on \w+, April 0?1, 2017/ })).toHaveCount(1);
  await expect(page.getByRole('row', { name: /^archive\.zip weighs 11 MB, and was edited on/ })).toHaveCount(1);
});

test('HTML-65,69 cells carry dimensions, human size and short date', async ({ page }) => {
  const row = rowNamed(page, 'schildpad.jpg');
  await expect(row).toContainText('336x125');
  await expect(row).toContainText(/37(\.\d+)?[ \u00a0]KB/); // v3 separates the unit with a non-breaking space (I18N-21)
  await expect(row).toContainText(/04\/0?1\/17|2017/);
});

test('HTML-66 media cells render images lazily and other types by icon', async ({ page }) => {
  const img = rowNamed(page, 'schildpad.jpg').locator('img');
  await expect(img).toHaveAttribute('src', /schildpad\.jpg/);
  await expect(rowNamed(page, 'archive.zip').locator('img')).toHaveCount(0);
  await expect(rowNamed(page, 'archive.zip')).toContainText('archive.zip');
});

test('HTML-66b animated media is still until played; Alt+P plays and pauses it, per item', async ({ page }) => {
  v3only('animated media');
  await openDirectory(page, 'assets'); // logo.svg is the fixture's animated SVG; animation.gif (assets/img) its animated raster
  const row = rowNamed(page, 'logo.svg');
  const badge = row.locator('button.eureka__badge--animated');
  await expect(badge).toHaveAccessibleName('Play logo.svg');
  await expect(badge).toHaveAttribute('aria-pressed', 'false');
  const object = row.locator('object.eureka__media-object');
  await expect(object).toHaveAttribute('data-playing', 'false');
  const paused = () => object.evaluate((o) => { const d = o.contentDocument?.documentElement; return d ? { smil: d.animationsPaused(), css: !!o.contentDocument.getElementById('eureka-pause') } : null; });
  await expect.poll(paused).toEqual({ smil: true, css: true });
  await row.focus();
  await page.keyboard.press('Alt+P');
  await expect(object).toHaveAttribute('data-playing', 'true');
  await expect.poll(paused).toEqual({ smil: false, css: false });
  await expect(row.getByRole('button', { name: 'Pause logo.svg' })).toHaveCount(2); // the toolbar action and the badge
  await expect(badge).toHaveAttribute('aria-pressed', 'true');
  await expect(badge).toHaveAccessibleName('Pause logo.svg');
  await page.keyboard.press('Alt+P');
  await expect(object).toHaveAttribute('data-playing', 'false');
  await expect.poll(paused).toEqual({ smil: true, css: true });
  await expect(page.getByRole('checkbox', { name: 'Animate previews' })).toHaveCount(0); // no listing-wide switch (STATE-41 withdrawn)
  await openDirectory(page, 'assets/img'); // the raster animation plays the same way
  const gif = rowNamed(page, 'animation.gif');
  await expect(gif.locator('.eureka__media-animated')).toHaveAttribute('data-playing', 'false');
  await focusRow(page, 'animation.gif');
  await page.keyboard.press('Alt+P');
  await expect(gif.locator('.eureka__media-animated')).toHaveAttribute('data-playing', 'true');
});

test('HTML-66b with reduced motion the animated SVG itself holds its CSS animation; the still is the default either way', async ({ page }) => {
  v3only('animated media');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openDirectory(page, 'assets');
  const object = rowNamed(page, 'logo.svg').locator('object.eureka__media-object');
  await expect(object).toHaveAttribute('data-playing', 'false');
  await focusRow(page, 'logo.svg');
  await page.keyboard.press('Alt+P');
  await expect(object).toHaveAttribute('data-playing', 'true');
  // the file's own @media (prefers-reduced-motion: no-preference) gate keeps the CSS spinner static even while "playing"
  const running = await object.evaluate((o) => { const el = o.contentDocument.querySelector('.spin'); return el ? getComputedStyle(el).animationName : null; });
  expect(running).toBe('none');
});

test('HTML-66c text files preview as server-rendered SVG thumbnails', async ({ page }) => {
  v3only('text thumbnails');
  const img = rowNamed(page, 'notes.txt').locator('img.eureka__media-text');
  await expect(img).toHaveAttribute('src', /\/sources\/filesystem\/__thumb\/assets\/img\/notes\.txt$/);
  await expect(img).toHaveAttribute('alt', '');
  const res = await page.request.get(await img.getAttribute('src'));
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/svg+xml');
  const svg = await res.text();
  expect(svg).toContain('<title>Preview of notes.txt</title>');
  expect(svg).toContain('Shot list for the redwoods series.');
  expect(svg).toContain('<tspan class="link">https://example.test/notes</tspan>');
  expect(svg).toContain('@media (prefers-color-scheme: dark)');
});

test('HTML-66c with thumbnails="client" the worker renders previews the API does not supply', async ({ page }) => {
  v3only('worker-rendered text thumbnails');
  await page.request.post('/__previews', { data: { text: false } });
  try {
    await page.goto('/index.html');
    await page.locator('eureka-browser').evaluate((el) => { el.setAttribute('thumbnails', 'client'); });
    const row = rowNamed(page, 'notes.txt');
    await expect(row.locator('.eureka__text-placeholder[data-text-path]').or(row.locator('img.eureka__media-text'))).toHaveCount(1);
    await row.scrollIntoViewIfNeeded();
    const img = row.locator('img.eureka__media-text');
    await expect(img).toHaveAttribute('src', /^blob:/, { timeout: 10000 });
    const svg = await img.evaluate(async (el) => (await fetch(el.src)).text());
    expect(svg).toContain('<title>Preview of notes.txt</title>');
    expect(svg).toContain('Shot list');
  } finally {
    await page.request.post('/__previews', { data: { text: true } });
  }
});

test('HTML-66 images are lazy and decode asynchronously', async ({ page }) => {
  v3only('loading=lazy and decoding=async on thumbnails');
  const img = rowNamed(page, 'schildpad.jpg').locator('img');
  await expect(img).toHaveAttribute('loading', 'lazy');
  await expect(img).toHaveAttribute('decoding', 'async');
});

test('HTML-61 the sorted column announces its direction', async ({ page }) => {
  await expect(page.getByRole('columnheader', { name: 'Name' })).toHaveAttribute('aria-sort', 'ascending');
  await expect(page.getByRole('columnheader', { name: 'File Size' })).not.toHaveAttribute('aria-sort', /./);
});

test('HTML-61 sortable headers are buttons', async ({ page }) => {
  v3only('v2 sorts on th click with no keyboard path');
  await expect(page.getByRole('columnheader', { name: 'Name' }).getByRole('button')).toHaveCount(1);
});

test('HTML-45 sort controls reorder the rows and move aria-sort', async ({ page }) => {
  await page.getByLabel('Sort by').selectOption('fileSize');
  await expect(rows(page).first()).toHaveAccessibleName(/^notes\.txt/);
  await expect(page.getByRole('columnheader', { name: 'File Size' })).toHaveAttribute('aria-sort', 'ascending');
  await page.getByLabel('Sort Direction').selectOption('descending');
  await expect(rows(page).first()).toHaveAccessibleName(/^archive\.zip/);
  await expect(page.getByRole('columnheader', { name: 'File Size' })).toHaveAttribute('aria-sort', 'descending');
});

test('HTML-45 sorting by name is alphabetical and reversible', async ({ page }) => {
  const names = async () => (await rows(page).allInnerTexts()).map(t => t.trim().split('\n')[0]);
  await page.getByLabel('Sort by').selectOption('filename');
  await page.getByLabel('Sort Direction').selectOption('ascending');
  // v2 compared raw strings (uppercase first); v3 uses Intl.Collator (I18N-22), so "animation" sorts before "Wide Banner"
  await expect(rows(page).first()).toHaveAccessibleName(TARGET === 'v2' ? /^Wide Banner/ : /^animation\.gif/);
  await page.getByLabel('Sort Direction').selectOption('descending');
  await expect(rows(page).first()).toHaveAccessibleName(TARGET === 'v2' ? /^theme\.mp3/ : /^Wide Banner/);
});

test('HTML-43 the filter narrows rows across name, dimensions, size and date', async ({ page }) => {
  const box = filterBox(page);
  await expect(box).toHaveAttribute('list', /./);
  await box.fill('png');
  await expect(rows(page)).toHaveCount(2);
  await box.fill('1920x1080');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toHaveAccessibleName(/^hawaii-sunset/);
  await box.fill('MB');
  await expect(rows(page)).toHaveCount(4); // 1.18 MB, 8.01 MB, 2.96 MB, 11.44 MB
  await box.fill('');
  await expect(rows(page)).toHaveCount(11);
});

test('HTML-70 no results state offers to retry or clear', async ({ page }) => {
  await filterBox(page).fill('zzz-nothing');
  await expect(page.getByText(/No results found for "zzz-nothing"/)).toBeVisible();
  await page.getByRole('link', { name: 'clear the search filter' }).click();
  await expect(rows(page)).toHaveCount(11);
  await expect(filterBox(page)).toHaveValue('');
});

test('HTML-70 empty directory state offers to upload', async ({ page }) => {
  await page.getByLabel('Browse Directory').selectOption('0||uploads');
  await expect(page.getByText(/Directory "uploads" appears to be empty/)).toBeVisible();
  await expect(page.getByRole('link', { name: /upload some files/ })).toBeVisible();
});

test('HTML-70 empty and no-result messages are status regions', async ({ page }) => {
  baselineDefect('v2 renders the notice as <p aria-live="assertive"> without a status role');
  await filterBox(page).fill('zzz-nothing');
  await expect(page.getByRole('status').filter({ hasText: /No results found/ })).toBeVisible();
});

test('HTML-70 tbody is not a live region', async ({ page }) => {
  baselineDefect('v2 puts aria-live="polite" on the tbody');
  await expect(page.locator('tbody[aria-live]')).toHaveCount(0);
});

test('HTML-71 no obsolete context menu elements', async ({ page }) => {
  baselineDefect('v2 renders <menu type="context"> per row');
  await expect(page.locator('menu[type="context"]')).toHaveCount(0);
});

test('HTML-66d a PDF row shows an icon or a preview image, never an inline viewer', async ({ page }) => {
  v3only('preview-first documents (HTML-66d)');
  await openDirectory(page, 'assets/docs');
  const row = rowNamed(page, 'spec.pdf');
  await expect(row).toBeVisible();
  await expect(row.locator('object, embed, iframe')).toHaveCount(0);
  await expect(row.locator('.eureka__pdf-placeholder')).toHaveCount(1); // the fixture offers no preview for it
  await expect(page.locator('object[type="application/pdf"]')).toHaveCount(0);
});

test('HTML-66e an image the browser cannot decode is a skeleton tile, never an <img> of the original', async ({ page }) => {
  v3only('undecodable originals (HTML-66e)');
  await openDirectory(page, 'assets/docs/scans');
  const row = rowNamed(page, 'scan.tif');
  await expect(row).toBeVisible();
  await expect(row.locator('img')).toHaveCount(0);
  const tile = row.locator('.eureka__media-skeleton');
  await expect(tile).toHaveCount(1);
  expect(await tile.evaluate((el) => getComputedStyle(el).aspectRatio)).toBe('4000 / 3000');
});

test('MS-76 HEIC, JPEG XL and JPEG 2000 originals are skeleton tiles too, and a multi-page TIFF shows its page count', async ({ page }) => {
  v3only('more undecodable originals (11 MS-76)');
  await openDirectory(page, 'assets/docs/scans');
  for (const name of ['photo.heic', 'art.jxl', 'map.jp2']) {
    const row = rowNamed(page, name);
    await expect(row).toBeVisible();
    await expect(row.locator('img')).toHaveCount(0);
    await expect(row.locator('.eureka__media-skeleton')).toHaveCount(1);
  }
  await expect(rowNamed(page, 'scan.tif').locator('.eureka__dimensions')).toContainText('3 pages');
  await expect(rowNamed(page, 'photo.heic').locator('.eureka__dimensions')).not.toContainText('page');
});

test('LAY-51 media cells reserve their space before images load', async ({ page }) => {
  v3only('reserved media space (LAY-51)');
  await openDirectory(page, 'assets/img');
  const unsized = await page.locator('.eureka__td-media img').evaluateAll((imgs) => imgs
    .filter((img) => !(img.hasAttribute('width') && img.hasAttribute('height')) && getComputedStyle(img).aspectRatio === 'auto')
    .map((img) => img.getAttribute('src')));
  expect(unsized).toEqual([]);
});

test('STATE-10a the filter understands qualifiers, negation and comparisons; unknown ones are plain text', async ({ page }) => {
  v3only('filter query syntax (07 STATE-10a)');
  const all = await rows(page).count();
  const images = await page.locator('tbody tr[data-kind="image"]').count();
  expect(images).toBeGreaterThan(0); expect(images).toBeLessThan(all);
  await filterBox(page).fill('type:image');
  await expect(rows(page)).toHaveCount(images);
  await filterBox(page).fill('-type:image');
  await expect(rows(page)).toHaveCount(all - images);
  await filterBox(page).fill('type:image size:>100kb');
  const big = await rows(page).count(); expect(big).toBeGreaterThan(0); expect(big).toBeLessThan(images);
  await filterBox(page).fill('width:>500 orientation:portrait');
  await expect(rowNamed(page, 'tall-tree.png')).toHaveCount(1);
  await filterBox(page).fill('bogus:thing');
  await expect(page.locator('tbody tr[data-path]')).toHaveCount(0); // an unknown qualifier is searched as text, and nothing is called that
  await expect(page.locator('.eureka__empty-row')).toContainText('bogus:thing');
  await filterBox(page).fill('is:animated');
  await expect(rows(page)).toHaveCount(await page.locator('tbody tr[data-path] .eureka__badge--animated').count() || 0);
  await filterBox(page).fill('');
  await expect(rows(page)).toHaveCount(all);
});

test('HTML-40a the filter teaches its syntax: an example placeholder, a hidden description and a Filter syntax section', async ({ page }) => {
  v3only('filter query syntax (07 STATE-10a)');
  const box = filterBox(page);
  const describedBy = await box.getAttribute('aria-describedby');
  expect(describedBy).toBeTruthy();
  const help = page.locator('#' + describedBy);
  await expect(help).toContainText('type:'); await expect(help).toContainText('size:'); await expect(help).not.toContainText('near:'); // no location capability on the fixture
  await page.locator('eureka-browser').evaluate((el) => { el.config = { ...(el.config ?? {}), intervals: { searchBarPlaceholder: 50 } }; });
  await page.waitForTimeout(400);
  const seen = new Set(); for (let i = 0; i < 12; i++) { seen.add(await filterBox(page).getAttribute('placeholder')); await page.waitForTimeout(60); }
  expect([...seen].some((p) => /^(type|size|modified|width|ext):/.test(p ?? ''))).toBe(true);
  await page.getByRole('button', { name: 'Keyboard Shortcuts' }).click(); // the ? key is inert while the filter box has focus
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Filter syntax' })).toBeVisible();
  await expect(dialog.locator('.eureka__filter-syntax')).toContainText('size:');
});
