// Grouping and facets: the no-JS links and form, the enhanced table's toggles and controls, the treegrid key map, axe.
import { test, expect, ready, afterView, violations, ENGINES } from './helpers.mjs';

const cell = (page) => page.evaluate(() => {
  const a = document.activeElement, td = a.closest('td, th');
  if (!td) return `${a.tagName.toLowerCase()}:${(a.textContent || '').trim()}`;
  const rows = [...document.querySelectorAll('thead tr, tbody tr')];
  return `${td.tagName.toLowerCase()} r${rows.indexOf(td.parentElement)} c${td.cellIndex}${a !== td ? ' >' + a.tagName.toLowerCase() : ''}`;
});
const groupRows = (page) => page.locator('tbody tr[data-group]');

test.describe('without script', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(javaScriptEnabled, 'the no-JS project'));

  test('group rows carry level, state and counts; the toggle link opens a group and the leaves follow it', async ({ page }) => {
    await page.goto('/baseline/?n=300&g=country&sort=amount&dir=descending');
    const groups = groupRows(page);
    const n = await groups.count();
    expect(n).toBeGreaterThan(5);
    await expect(groups.first()).toHaveAttribute('data-depth', '0');
    await expect(groups.first().getByRole('link')).toHaveAttribute('aria-expanded', 'false');
    expect(await page.locator('tr[aria-level], tr[aria-expanded]').count()).toBe(0); // ARIA allows those only in a treegrid
    expect(await page.locator('tbody tr:not([data-group])').count()).toBe(0);
    await expect(page.locator('caption')).toContainText('300 rows');
    // the groups are sorted by the amount total, descending
    const sums = (await groups.locator('td[data-column="amount"]').allAttributes?.('data-value')) ?? await Promise.all((await groups.locator('td[data-column="amount"]').all()).map((l) => l.getAttribute('data-value')));
    expect(sums.map(Number)).toEqual([...sums.map(Number)].sort((a, b) => b - a));
    const link = groups.first().getByRole('link');
    const label = await link.textContent();
    await link.click();
    await expect(page).toHaveURL(/x=country%3A/);
    const open = groupRows(page).first();
    await expect(open.getByRole('link')).toHaveAttribute('aria-expanded', 'true');
    const leaf = page.locator('tbody tr:not([data-group])').first();
    await expect(leaf).toHaveAttribute('data-depth', '1');
    await expect(leaf.locator('td[data-column="country"]')).toHaveText(label.trim());
    // the rows inside follow the sort too
    const amounts = await Promise.all((await page.locator('tbody tr:not([data-group]) td[data-column="amount"]').all()).map((l) => l.getAttribute('data-value')));
    expect(amounts.map(Number)).toEqual([...amounts.map(Number)].sort((a, b) => b - a));
    await page.getByRole('link', { name: 'Collapse all' }).click();
    await expect(page).not.toHaveURL(/x=/);
    expect(await page.locator('tbody tr:not([data-group])').count()).toBe(0);
    await page.getByRole('link', { name: 'Expand all' }).click();
    await expect(page).toHaveURL(/x=(%2A|\*)/);
    expect(await page.locator('tbody tr:not([data-group])').count()).toBeGreaterThan(0);
  });

  test('the form groups, by two levels, and the facets filter by field without applying their own filter to themselves', async ({ page }) => {
    await page.goto('/baseline/?n=300');
    await page.getByLabel('Group by').selectOption('country');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(/g=country/);
    await page.getByLabel('then by').first().selectOption('status');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(/g=country&g=status/);
    await groupRows(page).first().getByRole('link').click();
    const second = page.locator('tbody tr[data-group][data-depth="1"]').first();
    await expect(second.locator('td[data-column="status"]')).toHaveText(/^(active|paused|closed)$/);
    // a facet
    await page.getByLabel('Status').selectOption('closed');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(/f\.status=closed/);
    await expect(page.locator('caption')).toContainText('of 300 rows match the field filters');
    const options = await page.getByLabel('Status').locator('option').allTextContents();
    expect(options.map((o) => o.replace(/ \(\d+\)$/, ''))).toEqual(['Any status', 'active', 'closed', 'paused']); // its own filter is not applied to its facet
    const countryOptions = await page.getByLabel('Country').locator('option').allTextContents();
    expect(countryOptions.length).toBeGreaterThan(2);
    await page.getByLabel('Amount from').fill('30000');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(/f\.amount\.min=30000/);
    await page.getByRole('link', { name: 'Expand all' }).click();
    for (const l of await page.locator('tbody tr:not([data-group])').all()) {
      await expect(l.locator('td[data-column="status"]')).toHaveText('closed');
      expect(Number(await l.locator('td[data-column="amount"]').getAttribute('data-value'))).toBeGreaterThanOrEqual(30000);
    }
  });
});

for (const engine of ENGINES) {
  test.describe(`${engine} engine`, () => {
    test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));
    test('table mode: the group-by select groups in place, toggles announce and keep focus, facets narrow and recount', async ({ page }) => {
      await page.goto(`/table/?n=300&engine=${engine}`);
      await ready(page, engine);
      await page.getByLabel('Group by').focus();
      await afterView(page, () => page.getByLabel('Group by').selectOption('country'));
      await expect(page).toHaveURL(/g=country/);
      await expect(page.getByRole('status')).toHaveText(/^Grouped by Country: \d+ groups\. 300 rows\.( Page 1 of \d+\.)?$/);
      await expect(page.getByLabel('Group by')).toBeFocused(); // the controls were redrawn around the focus
      await expect(page.getByLabel('then by')).toHaveCount(1);
      const first = groupRows(page).first();
      const btn = first.getByRole('button');
      await expect(btn).toHaveAttribute('aria-expanded', 'false');
      const label = (await btn.textContent()).trim();
      await afterView(page, () => btn.click());
      await expect(groupRows(page).first().getByRole('button')).toHaveAttribute('aria-expanded', 'true');
      expect(await page.locator('tr[aria-level], tr[aria-expanded]').count()).toBe(0); // a table, not a treegrid
      await expect(page.getByRole('status')).toHaveText(new RegExp(`^${label} expanded, \\d+ rows\\.$`));
      await expect(groupRows(page).first().getByRole('button')).toBeFocused();
      await expect(page.locator('tbody tr:not([data-group])').first()).toHaveAttribute('data-depth', '1');
      await expect(page).toHaveURL(/x=country%3A/);
      await afterView(page, () => page.getByRole('button', { name: 'Collapse all' }).click());
      expect(await page.locator('tbody tr:not([data-group])').count()).toBe(0);
      // facets: pick a status, the rows and the other facets' counts follow, the status facet keeps every option
      const before = await page.getByLabel('Country').locator('option').allTextContents();
      await page.getByLabel('Status').focus();
      await afterView(page, () => page.getByLabel('Status').selectOption('closed'));
      await expect(page).toHaveURL(/f\.status=closed/);
      await expect(page.locator('caption')).toContainText('of 300 rows match the field filters');
      const after = await page.getByLabel('Country').locator('option').allTextContents();
      expect(after).not.toEqual(before);
      expect((await page.getByLabel('Status').locator('option').allTextContents()).length).toBe(4);
      await expect(page.getByLabel('Status')).toBeFocused();
      await afterView(page, () => page.getByRole('button', { name: 'Expand all' }).click());
      for (const l of await page.locator('tbody tr:not([data-group])').all()) await expect(l.locator('td[data-column="status"]')).toHaveText('closed');
      // a range: typing a bound applies on change
      const min = page.getByLabel('Amount from');
      await min.fill('40000');
      await afterView(page, () => min.press('Enter'));
      await expect(page).toHaveURL(/f\.amount=40000\.\./);
      for (const l of await page.locator('tbody tr:not([data-group]) td[data-column="amount"]').all()) expect(Number(await l.getAttribute('data-value'))).toBeGreaterThanOrEqual(40000);
      await expect(page.getByLabel('Amount from')).toBeFocused();
      // back to a flat table
      await afterView(page, () => page.getByLabel('Group by').selectOption(''));
      expect(await groupRows(page).count()).toBe(0);
      await expect(page).not.toHaveURL(/g=/);
    });

    test('grid mode: a treegrid whose arrow keys open, close and climb groups, with one tab stop and no editing of group rows', async ({ page }) => {
      await page.goto(`/grid/?n=300&engine=${engine}&g=country&g=status&size=all`);
      await ready(page, engine);
      const grid = page.getByRole('treegrid', { name: /Customers/ });
      await expect(grid).toBeVisible();
      await expect(grid).toHaveAccessibleDescription(/Right Arrow expands/);
      expect(await page.locator('[tabindex="0"]').count()).toBe(1);
      await page.locator('tbody tr').first().locator('th').focus();
      expect(await cell(page)).toBe('th r1 c0');
      await afterView(page, () => page.keyboard.press('ArrowRight')); // opens
      await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-expanded', 'true');
      expect(await cell(page)).toBe('th r1 c0'); // focus stays on the cell
      await page.keyboard.press('ArrowRight'); expect(await cell(page)).toBe('td r1 c1'); // open already: moves
      await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe('th r1 c0');
      await page.keyboard.press('ArrowDown'); expect(await cell(page)).toBe('th r2 c0'); // the first status group
      await expect(page.locator('tbody tr').nth(1)).toHaveAttribute('aria-level', '2');
      await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe('th r1 c0'); // climbs to the parent
      await afterView(page, () => page.keyboard.press('ArrowLeft')); // closes
      await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-expanded', 'false');
      await expect(page.locator('tbody tr').nth(1)).toHaveAttribute('aria-level', '1');
      await afterView(page, () => page.keyboard.press(' ')); // Space toggles too
      await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('ArrowDown');
      await afterView(page, () => page.keyboard.press('Enter')); // Enter presses the toggle button
      await expect(page.locator('tbody tr').nth(1)).toHaveAttribute('aria-expanded', 'true');
      const leaf = page.locator('tbody tr:not([data-group])').first();
      await expect(leaf).toHaveAttribute('aria-level', '3');
      await expect(leaf).toHaveAttribute('data-depth', '2');
      await leaf.locator('td').first().focus();
      const leafIndex = Number((await cell(page)).match(/r(\d+)/)[1]);
      await page.keyboard.press('ArrowLeft'); expect(await cell(page)).toBe(`th r${leafIndex - 1} c0`); // from the first leaf to its group, the row above
      // a group row is not editable: typing does nothing, F2 does nothing
      await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); // c2 of the open group row (an aggregate cell)
      await page.keyboard.type('x'); await page.keyboard.press('F2');
      expect(await page.locator('td.a11y-table__editing').count()).toBe(0);
      expect(await page.locator('[tabindex="0"]').count()).toBe(1);
      // Space on a leaf selects, on a group it toggles (above)
      await page.keyboard.press('ArrowDown'); expect(await cell(page)).toBe(`td r${leafIndex} c2`);
      await page.keyboard.press(' ');
      await expect(leaf).toHaveAttribute('aria-selected', 'true');
      expect(await page.locator('tr[data-group][aria-selected]').count()).toBe(0);
    });

    test('axe: grouped table and treegrid, expanded, have no violations', async ({ page }) => {
      await page.goto(`/table/?n=120&engine=${engine}&g=country&g=status&x=%2A&f.status=active`);
      await ready(page, engine);
      expect(await violations(page)).toEqual([]);
      await page.goto(`/grid/?n=120&engine=${engine}&g=country&x=%2A`);
      await ready(page, engine);
      await page.locator('tbody tr').first().locator('th').focus();
      await page.keyboard.press('ArrowDown');
      expect(await violations(page)).toEqual([]);
    });
  });
}

test('axe: the no-JS grouped page has no violations', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'axe needs script; the bundle is blocked instead');
  await page.route('**/a11y-table.js', (r) => r.abort());
  await page.goto('/baseline/?n=120&g=country&g=status&x=%2A&f.status=active&f.amount=100..5000');
  expect(await page.locator('a11y-table[data-ready]').count()).toBe(0);
  expect(await violations(page)).toEqual([]);
});
