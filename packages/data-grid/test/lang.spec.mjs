// Language-aware columns in the demo's `?ja=1` dataset: cells in their own `lang`, a kanji column that sorts by its
// hidden kana reading and shows it as ruby, the reading searched but never drawn, with and without script.
import { test, expect, ready, afterView, afterEvent, violations, ENGINES } from './helpers.mjs';

const ja = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const sorted = (xs, dir = 1) => xs.every((x, i) => i === 0 || ja.compare(xs[i - 1], x) * dir <= 0);
const readings = (page) => page.locator('tbody tr:not([data-group]) td[data-column="name_ja"] rt').allTextContents();
const nameCell = (page) => page.locator('tbody tr:not([data-group])').first().locator('td[data-column="name_ja"]');

test.describe('without script', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(javaScriptEnabled, 'the no-JS project'));

  test('cells carry lang and ruby, the reading column is hidden, and the sort link and filter use the reading', async ({ page }) => {
    await page.goto('/baseline/?ja=1&n=120');
    await expect(nameCell(page)).toHaveAttribute('lang', 'ja');
    await expect(nameCell(page).locator('ruby rt')).toHaveText(/\S/);
    await expect(page.locator('tbody tr').first().locator('td[data-column="name_romaji"]')).toHaveAttribute('lang', 'ja-Latn');
    const hidden = page.locator('th[data-column="name_kana"]');
    expect(await hidden.count()).toBe(1);
    await expect(hidden).toBeHidden();
    expect(await page.locator('td[data-column="name_kana"]').count()).toBe(0);
    expect(await page.locator('select[name="g"] option[value="name_kana"]').count()).toBe(0);
    await page.getByRole('link', { name: 'Name (Japanese)' }).click();
    await expect(page).toHaveURL(/sort=name_ja/);
    await expect(page.locator('th[data-column="name_ja"]')).toHaveAttribute('aria-sort', 'ascending');
    const r = await readings(page);
    expect(r.length).toBe(50);
    expect(sorted(r)).toBe(true);
    await page.getByLabel('Filter rows').fill('やまだ');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page.locator('caption')).toContainText('rows match');
    const found = await readings(page);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((x) => x.includes('やまだ'))).toBe(true);
  });

  test('grouped by the kanji column, group labels carry the reading and the language', async ({ page }) => {
    await page.goto('/baseline/?ja=1&n=120&g=name_ja&sort=name_ja');
    const toggles = page.locator('tbody tr[data-group] a[aria-expanded]');
    expect(await toggles.count()).toBeGreaterThan(10);
    await expect(toggles.first()).toHaveAttribute('lang', 'ja');
    const r = await toggles.locator('rt').allTextContents();
    expect(r.length).toBe(await toggles.count());
    expect(sorted(r)).toBe(true);
  });
});

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  for (const engine of ENGINES) {
    test(`${engine}: sorting, searching and grouping go by the reading in table mode`, async ({ page }) => {
      await page.goto(`/table/?ja=1&n=120&engine=${engine}`);
      await ready(page, engine);
      await expect(nameCell(page)).toHaveAttribute('lang', 'ja');
      await afterView(page, () => page.getByRole('button', { name: 'Name (Japanese)' }).click());
      expect(sorted(await readings(page))).toBe(true);
      await afterView(page, () => page.getByLabel('Filter rows').fill('yamada'));
      const found = await readings(page);
      expect(found.length).toBeGreaterThan(0);
      expect(found.every((x) => x.includes('やまだ'))).toBe(true);
      await afterView(page, () => page.getByLabel('Filter rows').fill(''));
      await page.getByLabel('Group by').focus();
      await afterView(page, () => page.getByLabel('Group by').selectOption('name_ja'));
      const toggles = page.locator('tbody tr[data-group] button[data-toggle]');
      expect(await toggles.count()).toBeGreaterThan(10);
      await expect(toggles.first()).toHaveAttribute('lang', 'ja');
      expect(sorted(await toggles.locator('rt').allTextContents())).toBe(true);
      expect(await page.locator('td[data-column="name_kana"]').count()).toBe(0);
    });
  }

  test('grid mode: editing a ruby cell edits the base text; cancel keeps the reading, commit repaints it', async ({ page }) => {
    await page.goto('/grid/?ja=1&n=120');
    await ready(page);
    const cell = nameCell(page);
    const before = await cell.locator('rt').textContent();
    await cell.focus();
    await page.keyboard.press('Enter');
    const input = cell.locator('input');
    const base = await input.inputValue();
    expect(base).toMatch(/\S/);
    expect(base).not.toMatch(/[ぁ-ん]/); // the reading is not part of the value
    await page.keyboard.press('Escape');
    await expect(cell.locator('rt')).toHaveText(before);
    await expect(cell).toHaveAttribute('lang', 'ja');
    const detail = await afterEvent(page, 'a11y-table-change', async () => {
      await page.keyboard.press('Enter');
      await page.keyboard.type('山田 太郎');
      await page.keyboard.press('Enter');
    });
    expect(detail).toMatchObject({ columnId: 'name_ja', value: '山田 太郎', previous: base });
    await expect(cell.locator('ruby')).toContainText('山田 太郎');
    await expect(cell.locator('rt')).toHaveText(before); // the reading column was not edited
    await expect(cell).toHaveAttribute('lang', 'ja');
  });

  test('axe: the Japanese pages, flat and as a treegrid', async ({ page }) => {
    for (const url of ['/table/?ja=1&n=120&sort=name_ja', '/grid/?ja=1&n=120&g=name_ja&sort=name_ja&x=%2A']) {
      await page.goto(url);
      await ready(page);
      expect(await violations(page)).toEqual([]);
    }
  });
});
