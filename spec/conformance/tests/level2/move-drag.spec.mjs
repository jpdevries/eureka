// Level 2: dragging a row onto a folder moves it, Option (Alt) copies it (02 HTML-91b, issue #137).
import { test, expect, openDirectory, rowNamed, v3only } from '../helpers.mjs';

// Tall enough that no drag needs a scroll: a scroll between pointer down and the first move would start the drag elsewhere.
test.beforeEach(async ({ page }) => { v3only('drag to move (02 HTML-91b)'); await page.setViewportSize({ width: 1280, height: 1600 }); await openDirectory(page, 'assets/img'); });

const API = '/assets/components/eureka/media/sources';
const listed = async (request, dir) => (await (await request.get(`${API}/0?path=${encodeURIComponent(dir)}`)).json()).map((e) => e.filename ?? e.foldername);
const treeFolder = (page, name) => page.getByRole('navigation', { name: 'Directories' }).getByRole('button', { name, exact: true });

/** Record whether any element took the drop-target highlight during the next drag (02 HTML-91b). */
const watchHighlight = (page) => page.evaluate(() => { window.__highlighted = []; new MutationObserver((ms) => { for (const m of ms) if (m.target.classList?.contains('eureka__drop-target')) window.__highlighted.push(m.target.dataset.cd ?? m.target.dataset.path); }).observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class'] }); });
const highlighted = (page) => page.evaluate(() => [...new Set(window.__highlighted)]);

/** Drag `row` (from its name cell: a drag never starts on a form control) onto `target` with real pointer events, optionally holding Option (Alt). */
async function drag(page, row, target, { alt = false } = {}) {
  if (alt) await page.keyboard.down('Alt');
  try { await row.locator('.eureka__td-filename').dragTo(target); } finally { if (alt) await page.keyboard.up('Alt'); }
}

test('HTML-91b rows are draggable; dropping one on a tree folder moves it there', async ({ page, request }) => {
  await page.getByRole('button', { name: 'Toggle Source Panel' }).click();
  const row = rowNamed(page, 'notes.txt');
  await expect(row).toHaveAttribute('draggable', 'true');
  const req = page.waitForRequest((r) => r.method() === 'PUT' && /path=assets%2Fimg%2Fnotes\.txt&to=uploads$/.test(r.url()));
  await watchHighlight(page);
  await drag(page, row, treeFolder(page, 'uploads'));
  await req;
  expect(await highlighted(page)).toEqual(['uploads']);
  await expect(rowNamed(page, 'notes.txt')).toHaveCount(0);
  await expect(page.getByRole('status').getByText('Moved notes.txt to uploads.')).toBeVisible();
  expect(await listed(request, 'uploads')).toEqual(['notes.txt']);
});

test('HTML-91b holding Option (Alt) at the drop copies; a folder row is a target too', async ({ page, request }) => {
  const req = page.waitForRequest((r) => r.method() === 'PUT' && /path=assets%2Fimg%2Farchive\.zip&to=assets%2Fimg%2Fredwoods&copy=true/.test(r.url()));
  await drag(page, rowNamed(page, 'archive.zip'), page.locator('tr[data-kind="folder"]').first(), { alt: true });
  await req;
  await expect(rowNamed(page, 'archive.zip')).toHaveCount(1);
  await expect(page.getByRole('status').getByText('Copied archive.zip to assets/img/redwoods.')).toBeVisible();
  expect(await listed(request, 'assets/img/redwoods')).toContain('archive.zip');
});

test('HTML-91b the current folder refuses the drop, and a row drag never uploads', async ({ page }) => {
  await page.getByRole('button', { name: 'Toggle Source Panel' }).click();
  let mutated = false;
  page.on('request', (r) => { if (r.method() !== 'GET') mutated = true; });
  await watchHighlight(page);
  await drag(page, rowNamed(page, 'notes.txt'), treeFolder(page, 'img'));
  await drag(page, rowNamed(page, 'notes.txt'), page.locator('.eureka__drop-area'));
  expect(await highlighted(page)).toEqual([]);
  await expect(rowNamed(page, 'notes.txt')).toHaveCount(1);
  expect(mutated).toBe(false);
});
