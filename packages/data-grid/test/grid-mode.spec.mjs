// Grid mode: the APG data grid key map on the enhanced table, editing, selection, and one tab stop.
import { test, expect, ready, focused, afterView, afterEvent, ENGINES } from './helpers.mjs';

const cell = (page) => page.evaluate(() => {
  const a = document.activeElement, td = a.closest('td, th');
  if (!td) return `${a.tagName.toLowerCase()}:${a.getAttribute('aria-label') ?? a.textContent}`;
  const rows = [...document.querySelectorAll('thead tr, tbody tr')];
  return `${td.tagName.toLowerCase()} r${rows.indexOf(td.parentElement)} c${td.cellIndex}${a !== td ? ' >' + a.tagName.toLowerCase() : ''}`;
});

for (const engine of ENGINES) {
  test.describe(`${engine} engine`, () => {
    test.beforeEach(async ({ page }) => { await page.goto(`/grid/?n=120&size=25&engine=${engine}`); await ready(page, engine); });

    test('is a grid with one tab stop and a key description', async ({ page }) => {
      const grid = page.getByRole('grid', { name: /Customers/ });
      await expect(grid).toBeVisible();
      await expect(grid).toHaveAttribute('aria-multiselectable', 'true');
      await expect(grid).toHaveAccessibleDescription(/arrow keys/);
      expect(await page.locator('[tabindex="0"]').count()).toBe(1);
      await page.getByLabel('Status').focus(); expect(await focused(page)).toMatch(/^select\[f\.status\]/); // the last form control before the grid
      await page.keyboard.press('Tab'); expect(await cell(page)).toBe('th r0 c0');
      await page.keyboard.press('Tab'); expect(await focused(page)).toBe('button:Previous page');
      await page.keyboard.press('Shift+Tab'); expect(await cell(page)).toBe('th r0 c0');
    });

    test('the focus ring and the cell padding follow the theming tokens', async ({ page }) => {
      if (engine !== 'vanilla') test.skip();
      const td = page.locator('tbody td').first();
      await td.focus();
      const ring = () => td.evaluate((el) => { const s = getComputedStyle(el); return `${s.outlineWidth} ${s.outlineOffset} ${s.padding}`; });
      expect(await ring()).toBe('2px -2px 5.6px 9.6px');
      await page.evaluate(() => { document.documentElement.style.cssText = '--a11y-table-focus-width: 4px; --a11y-table-cell-padding-block: 8px; --a11y-table-cell-padding-inline: 16px'; });
      expect(await ring()).toBe('4px -4px 8px 16px'); // a host value set on :root wins over the defaults
    });

    test('the full key map', async ({ page }) => {
      await page.locator('tbody td').first().focus();
      expect(await cell(page)).toBe('td r1 c0');
      await page.keyboard.press('ArrowRight'); expect(await cell(page)).toBe('td r1 c1');
      await page.keyboard.press('ArrowDown'); expect(await cell(page)).toBe('td r2 c1');
      await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe('td r2 c0');
      await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe('td r2 c0'); // edge
      await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); expect(await cell(page)).toBe('th r0 c0');
      await page.keyboard.press('ArrowUp'); expect(await cell(page)).toBe('th r0 c0'); // edge
      await page.keyboard.press('End'); expect(await cell(page)).toBe('th r0 c7');
      await page.keyboard.press('Home'); expect(await cell(page)).toBe('th r0 c0');
      await page.keyboard.press('PageDown'); expect(await cell(page)).toBe('td r10 c0');
      await page.keyboard.press('PageDown'); expect(await cell(page)).toBe('td r20 c0');
      await page.keyboard.press('PageDown'); expect(await cell(page)).toBe('td r25 c0'); // clamps to the last row
      await page.keyboard.press('PageUp'); expect(await cell(page)).toBe('td r15 c0');
      await page.keyboard.press('Control+End'); expect(await cell(page)).toBe('td r25 c7');
      await page.keyboard.press('Control+Home'); expect(await cell(page)).toBe('th r0 c0');
      expect(await page.locator('[tabindex="0"]').count()).toBe(1);
    });

    test('Enter on a header sorts; the cell stays the tab stop', async ({ page }) => {
      await page.locator('thead th').first().focus();
      await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
      await afterView(page, () => page.keyboard.press('Enter'));
      await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
      expect(await cell(page)).toBe('th r0 c4');
      await afterView(page, () => page.keyboard.press('Enter'));
      await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'descending');
      await expect(page.getByRole('status')).toHaveText('Sorted by Amount, descending. 120 rows. Page 1 of 5.');
    });

    test('editing: Enter and F2 edit, Enter commits, Escape cancels, typing starts an edit', async ({ page }) => {
      const td = page.locator('tbody tr:first-child td[data-column="city"]');
      const before = await td.textContent();
      await td.focus();
      await page.keyboard.press('F2');
      const box = page.getByRole('textbox', { name: 'City, editing' });
      await expect(box).toBeFocused();
      expect(await box.inputValue()).toBe(before);
      await page.keyboard.press('Escape');
      await expect(td).toBeFocused(); await expect(td).toHaveText(before);
      await page.keyboard.press('Enter');
      await expect(box).toBeFocused();
      const changed = await afterEvent(page, 'a11y-table-change', async () => { await box.fill('Reykjavík'); await page.keyboard.press('Enter'); });
      expect(changed).toMatchObject({ columnId: 'city', value: 'Reykjavík', previous: before });
      await expect(td).toBeFocused(); await expect(td).toHaveText('Reykjavík');
      // typing a character starts an edit with it
      await page.keyboard.press('ArrowRight'); await page.keyboard.type('X');
      const box2 = page.getByRole('textbox', { name: 'Country, editing' });
      await expect(box2).toBeFocused(); expect(await box2.inputValue()).toBe('X');
      await page.keyboard.press('Escape');
      // the edit survives a re-sort: the engine learned the new value
      await afterView(page, () => page.getByLabel('Filter rows').fill('reykjav'));
      await expect(page.locator('tbody tr')).toHaveCount(1);
      // a number keeps its type
      await page.getByLabel('Filter rows').fill('');
      const amount = page.locator('tbody tr:first-child td[data-column="amount"]');
      await amount.focus(); await page.keyboard.type('12345.5'); await page.keyboard.press('Enter');
      await expect(amount).toHaveText('12,345.5'); await expect(amount).toHaveAttribute('data-value', '12345.5');
    });

    test('selection: Space toggles rows, aria-selected and the select event follow', async ({ page }) => {
      const rows = page.locator('tbody tr');
      await page.locator('tbody td').first().focus();
      await page.keyboard.press('Space');
      await expect(rows.nth(0)).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
      await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'true');
      expect(await page.evaluate(() => document.querySelector('a11y-table').selected.length)).toBe(2);
      await page.keyboard.press('Space');
      await expect(rows.nth(1)).toHaveAttribute('aria-selected', 'false');
      // the selection survives a sort: it is by row id, and the rows are the same nodes
      const id = await rows.nth(0).getAttribute('data-id');
      await afterView(page, () => page.getByLabel('Rows per page').selectOption('all'));
      await afterView(page, () => page.getByRole('button', { name: 'Amount' }).click());
      await expect(page.locator(`tbody tr[data-id="${id}"]`)).toHaveAttribute('aria-selected', 'true');
    });

    test('after a filter removes the current row, the tab stop moves to a drawn cell', async ({ page }) => {
      await page.locator('tbody tr:nth-child(20) td').first().focus();
      await afterView(page, () => page.getByLabel('Filter rows').fill('london'));
      expect(await page.locator('[tabindex="0"]').count()).toBe(1);
      const n = await page.locator('tbody tr').count();
      expect(n).toBeGreaterThan(0);
      await page.getByLabel('Status').focus(); // the last control before the grid
      await page.keyboard.press('Tab');
      expect(await cell(page)).toMatch(/^(td|th) r\d+ c0$/);
    });
  });
}
