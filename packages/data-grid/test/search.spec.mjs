// The search syntax on the page: the same `q` narrows the no-JS table and the enhanced one, and the hint describes the box.
import { test, expect, ready, afterView } from './helpers.mjs';

const column = (page, id) => page.locator(`tbody tr:not([data-group]) td[data-column="${id}"]`).evaluateAll((tds) => tds.map((td) => td.textContent.trim()));

test('without script: column:value, a phrase, a range and an exclusion in the URL', async ({ page, javaScriptEnabled }) => {
  test.skip(javaScriptEnabled, 'the no-JS project');
  await page.goto('/baseline/?cells=1&n=200&size=all&q=' + encodeURIComponent('status:paused -country:"united states" amount:..5000 exc'));
  await expect(page.locator('caption')).toContainText('rows match “status:paused -country:"united states" amount:..5000 exc”');
  const statuses = await column(page, 'status'), countries = await column(page, 'country'), amounts = await column(page, 'amount');
  expect(statuses.length).toBeGreaterThan(0);
  expect(new Set(statuses)).toEqual(new Set(['paused']));
  expect(countries).not.toContain('United States');
  for (const a of amounts) expect(Number(a.replace(/,/g, ''))).toBeLessThanOrEqual(5000);
  const input = page.getByLabel('Filter rows');
  await expect(input).toHaveAccessibleDescription(/column:value/);
  await expect(page.locator('.a11y-table__hint')).toBeVisible();
});

test('enhanced: typing the syntax narrows as you type, on both engines', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  for (const engine of ['vanilla', 'tanstack']) {
    await page.goto(`/table/?cells=1&n=200&size=all&engine=${engine}`);
    await ready(page, engine);
    const detail = await afterView(page, () => page.getByLabel('Filter rows').fill('status:active city:london'));
    expect(detail.total).toBeGreaterThan(0);
    expect(new Set(await column(page, 'status'))).toEqual(new Set(['active']));
    expect(new Set(await column(page, 'city'))).toEqual(new Set(['London']));
    await expect(page.getByRole('status')).toContainText('rows match “status:active city:london”');
    const fewer = await afterView(page, () => page.getByLabel('Filter rows').fill('status:active city:london -orders:0..10'));
    expect(fewer.total).toBeLessThanOrEqual(detail.total);
    for (const o of await column(page, 'orders')) expect(Number(o)).toBeGreaterThan(10);
  }
});
