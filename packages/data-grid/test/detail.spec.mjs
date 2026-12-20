// Detail rows (GRID-59): a link toggle and the URL without script; a button, an event and the keyboard path through the detail with.
import { test, expect, ready, afterView, afterEvent, violations, status } from './helpers.mjs';

const detailRow = (page, id) => page.locator(`tr.a11y-table__detail[data-detail-of="${id}"]`);

test.describe('without script', () => {
  test('the toggle is a link to the URL with d toggled; the detail row follows its row and is named by aria-controls', async ({ page, javaScriptEnabled }) => {
    test.skip(javaScriptEnabled, 'the no-JS project');
    await page.goto('/baseline/?detail=1&cells=1&n=60&size=25');
    const toggle = page.getByRole('link', { name: 'Details for EXC-0001' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAttribute('aria-controls', 'a11y-table-d-r1');
    expect(await toggle.evaluate((a) => a.closest('td').dataset.column)).toBe('order');
    await expect(page.locator('tr.a11y-table__detail')).toHaveCount(0);
    await toggle.click();
    expect(new URL(page.url()).searchParams.getAll('d')).toEqual(['r1']);
    await expect(page.getByRole('link', { name: 'Details for EXC-0001' })).toHaveAttribute('aria-expanded', 'true');
    const detail = page.locator('#a11y-table-d-r1');
    await expect(detail).toHaveAttribute('data-detail-of', 'r1');
    expect(await detail.evaluate((tr) => tr.previousElementSibling.dataset.id)).toBe('r1');
    expect(await detail.locator('td').getAttribute('colspan')).toBe(String(await page.locator('thead th:not([hidden])').count()));
    await expect(detail.getByRole('link', { name: /@example\.com/ })).toBeVisible();
    // the shown detail survives a sort, and the toggle closes it
    await page.getByRole('link', { name: /^Amount/ }).click();
    expect(new URL(page.url()).searchParams.getAll('d')).toEqual(['r1']);
    await page.goto('/baseline/?detail=1&cells=1&n=60&size=25&d=r1&d=r2');
    await expect(page.locator('tr.a11y-table__detail')).toHaveCount(2);
    await page.getByRole('link', { name: 'Details for EXC-0001' }).click();
    expect(new URL(page.url()).searchParams.getAll('d')).toEqual(['r2']);
    await expect(page.locator('tr.a11y-table__detail')).toHaveCount(1);
  });
});

test.describe('enhanced', () => {
  test.beforeEach(async ({ javaScriptEnabled }) => { test.skip(!javaScriptEnabled, 'the enhanced project'); });

  test('table mode: the button toggles in place, announces, writes d, fires the event, and the detail follows its row through a filter', async ({ page }) => {
    await page.goto('/table/?detail=1&cells=1&n=60&size=25');
    await ready(page);
    const toggle = page.getByRole('button', { name: 'Details for EXC-0003' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const fired = await afterEvent(page, 'a11y-table-detail', () => toggle.click());
    expect(fired).toEqual({ rowId: 'r3', open: true });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(detailRow(page, 'r3')).toBeVisible();
    expect(await detailRow(page, 'r3').evaluate((tr) => tr.previousElementSibling.dataset.id)).toBe('r3');
    expect(new URL(page.url()).searchParams.getAll('d')).toEqual(['r3']);
    await expect(status(page)).toHaveText('Details for EXC-0003 shown.');
    expect(await page.evaluate(() => document.activeElement.textContent.trim())).toBe('Details for EXC-0003');
    await afterView(page, () => page.getByLabel('Filter rows').fill('EXC-0004'));
    await expect(detailRow(page, 'r3')).toHaveCount(0);
    await afterView(page, () => page.getByLabel('Filter rows').fill(''));
    await expect(detailRow(page, 'r3')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Details for EXC-0003' })).toHaveAttribute('aria-expanded', 'true');
    expect(await violations(page)).toEqual([]);
    await afterEvent(page, 'a11y-table-detail', () => page.getByRole('button', { name: 'Details for EXC-0003' }).click());
    await expect(detailRow(page, 'r3')).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has('d')).toBe(false);
    await expect(status(page)).toHaveText('Details for EXC-0003 hidden.');
    // updateRow replaces a shown detail in place
    await page.getByRole('button', { name: 'Details for EXC-0001' }).click();
    await page.evaluate(() => document.querySelector('a11y-table').updateRow('r1', { detail: '<em>fetched later</em>' }));
    await expect(detailRow(page, 'r1')).toHaveText('fetched later');
  });

  test('grid mode: Down Arrow moves into a shown detail and on, Up comes back, Enter reaches what is inside, Enter on the toggle closes it', async ({ page }) => {
    await page.goto('/grid/?detail=1&cells=1&n=60&size=25&d=r2');
    await ready(page);
    const where = () => page.evaluate(() => { const a = document.activeElement, td = a.closest('td, th'), tr = td.parentElement; return `${tr.dataset.detailOf ? 'detail:' + tr.dataset.detailOf : tr.dataset.id ?? 'head'} c${td.cellIndex}${a !== td ? ' >' + a.tagName.toLowerCase() : ''}`; });
    await expect(page.getByRole('grid')).toHaveAccessibleDescription(/Down Arrow moves into them/);
    await page.locator('tbody tr[data-id="r1"] td').nth(2).focus();
    expect(await where()).toBe('r1 c2');
    await page.keyboard.press('ArrowDown'); expect(await where()).toBe('r2 c2');
    await page.keyboard.press('ArrowDown'); expect(await where()).toBe('detail:r2 c0');
    expect(await page.locator('[tabindex="0"]').count()).toBe(1);
    await page.keyboard.press('Enter'); expect(await where()).toBe('detail:r2 c0 >a');
    await page.keyboard.press('Escape'); expect(await where()).toBe('detail:r2 c0');
    await page.keyboard.press('ArrowDown'); expect(await where()).toBe('r3 c2'); // on, in the remembered column
    await page.keyboard.press('ArrowUp'); expect(await where()).toBe('detail:r2 c0');
    await page.keyboard.press('ArrowUp'); expect(await where()).toBe('r2 c2');
    await page.keyboard.press('Home'); expect(await where()).toBe('r2 c0');
    await page.keyboard.press('Enter'); expect(await where()).toBe('r2 c0 >button'); // the toggle, first of the cell's controls
    await afterEvent(page, 'a11y-table-detail', () => page.keyboard.press('Enter'));
    expect(await where()).toBe('r2 c0'); // pressed: closed, focus back on the cell
    await expect(detailRow(page, 'r2')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Details for EXC-0002' })).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('ArrowDown'); expect(await where()).toBe('r3 c0'); // nothing to move into now
    expect(await violations(page)).toEqual([]);
  });

  test('windowed and grouped: the detail row is drawn with its row', async ({ page }) => {
    await page.goto('/grid/?detail=1&n=2000&size=all&windowing=1&frame=1&step=10&d=r5&d=r1900'); // page-step set: in the frame a page is otherwise the rows that fit (GRID-94a)
    await ready(page);
    await expect(detailRow(page, 'r5')).toBeVisible();
    await expect(detailRow(page, 'r1900')).toHaveCount(0); // not drawn yet
    await page.locator('tbody tr[data-id="r5"] td').first().focus();
    await page.keyboard.press('Control+End'); // r2000, drawn on demand
    for (let i = 0; i < 10; i++) await page.keyboard.press('PageUp'); // ten rows each: r1900, drawn with its detail row
    expect(await page.evaluate(() => document.activeElement.closest('tr').dataset.id)).toBe('r1900');
    await expect(detailRow(page, 'r1900')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => document.activeElement.closest('tr').dataset.detailOf)).toBe('r1900');
    expect(await page.locator('tr.a11y-table__spacer').count()).toBeGreaterThan(0);
    await page.goto('/grid/?detail=1&select=1&n=60&size=25&g=country&x=%2A&d=r1');
    await ready(page);
    const d = detailRow(page, 'r1');
    await expect(d).toBeVisible();
    expect(await d.getAttribute('data-depth')).toBe('1');
    expect(await d.locator('td').getAttribute('colspan')).toBe(String(await page.locator('thead th:not([hidden])').count()));
  });
});
