// A redacted column: the raw value is the server's alone. The demo's `?redacted=1` adds an account column whose raw
// values carry a sentinel; it must appear nowhere the browser can see (the DOM, the inline JSON, /rows.json, the
// element's properties, the event payloads), whatever the user does, with and without script.
import { test, expect, ready, afterView, violations, ENGINES } from './helpers.mjs';

/** The raw values are `SENTINEL-4000…`; the tests type `SENTINEL` (no dash) into filters, so an echo of the query is not a leak. */
const RAW = 'SENTINEL-';
const leaks = (page) => page.evaluate((s) => document.documentElement.outerHTML.includes(s), RAW);
const inlineRows = (page) => page.evaluate(() => [...document.querySelectorAll('script[data-rows]')].map((s) => s.textContent).join(''));
/** Records the detail of every a11y-table event from now on. */
const record = (page) => page.evaluate(() => { window.__events = []; for (const n of ['a11y-table-view', 'a11y-table-change', 'a11y-table-select']) document.addEventListener(n, (e) => window.__events.push([n, e.detail])); });
const recorded = (page) => page.evaluate(() => JSON.stringify(window.__events));
/** Everything the element exposes as properties. */
const exposed = (page) => page.evaluate(() => { const el = document.querySelector('a11y-table'); return JSON.stringify({ view: el.view, selected: el.selected, query: el.query }); });
const accountCells = (page) => page.locator('tbody tr:not([data-group]) td[data-column="account"]');

test.describe('without script', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(javaScriptEnabled, 'the no-JS project'));

  test('the page shows the display text only, offers no sort, and ignores sort, group and field filters on the column', async ({ page }) => {
    await page.goto('/baseline/?redacted=1&n=120&sort=account&dir=descending&g=account&x=%2A&f.account=x');
    expect(await leaks(page)).toBe(false);
    const th = page.locator('th[data-column="account"]');
    await expect(th).toHaveAttribute('data-type', 'redacted');
    await expect(th).toHaveText('Account');
    expect(await th.locator('a, button').count()).toBe(0);
    expect(await page.locator('th[aria-sort]').count()).toBe(0);
    expect(await page.locator('tbody tr[data-group]').count()).toBe(0);
    await expect(page.locator('caption')).toContainText('(120 rows)'); // the field filter was ignored
    await expect(accountCells(page)).toHaveCount(50);
    await expect(accountCells(page).first()).toHaveText(/^Ending \d{4}$/);
    expect(await page.locator('td[data-column="account"][data-value]').count()).toBe(0);
    // no facet or group-by control offers it
    expect(await page.locator('[name="f.account"], [name="f.account.min"], [name="f.account.max"]').count()).toBe(0);
    expect(await page.locator('select[name="g"] option[value="account"]').count()).toBe(0);
    // sorting and grouping by another column keep the display text in place
    await page.getByRole('link', { name: 'Amount' }).click();
    await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
    await expect(accountCells(page).first()).toHaveText(/^Ending \d{4}$/);
    await page.getByLabel('Group by').selectOption('country');
    await page.getByRole('button', { name: 'Filter' }).click();
    await page.getByRole('link', { name: 'Expand all' }).click();
    await expect(page.locator('tbody tr[data-group] td[data-column="account"]').first()).toHaveText('');
    await expect(accountCells(page).first()).toHaveText(/^Ending \d{4}$/);
    expect(await leaks(page)).toBe(false);
  });

  test('the text filter can neither find nor confirm a raw value', async ({ page }) => {
    await page.goto('/baseline/?redacted=1&n=120');
    await page.getByLabel('Filter rows').fill('SENTINEL');
    await page.getByRole('button', { name: 'Filter' }).click();
    await expect(page).toHaveURL(/q=SENTINEL/);
    await expect(page.locator('caption')).toContainText('0 of 120 rows match');
    await expect(page.locator('tbody tr')).toHaveCount(0);
    expect(await leaks(page)).toBe(false);
  });

  test('/rows.json never carries the raw value and ignores the column in its protocol', async ({ request }) => {
    const get = async (qs) => { const res = await request.get(`/rows.json?redacted=1&n=120&${qs}`); const text = await res.text(); expect(text).not.toContain(RAW); return JSON.parse(text); };
    const plain = await get('');
    expect(plain.rows[0].display.account).toMatch(/^Ending \d{4}$/);
    expect('account' in plain.rows[0].cells).toBe(false);
    expect((await get('q=SENTINEL')).total).toBe(0);
    expect((await get('sort=account&dir=descending')).rows.map((r) => r.id)).toEqual(plain.rows.map((r) => r.id));
    expect((await get('g=account&x=%2A')).rows.every((r) => !r.group)).toBe(true);
    expect((await get('f.account=x')).total).toBe(120);
    expect((await get('facets=1')).facets.account).toBeUndefined();
    const grouped = await get('g=country&x=%2A&size=all');
    expect(grouped.rows.some((r) => r.group)).toBe(true);
    expect(grouped.rows.filter((r) => !r.group).every((r) => /^Ending \d{4}$/.test(r.display.account))).toBe(true);
  });
});

for (const engine of ENGINES) {
  test.describe(`${engine} engine`, () => {
    test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

    test('table mode: nothing the browser holds, shows, searches or emits carries the raw value', async ({ page }) => {
      await page.goto(`/table/?redacted=1&n=120&engine=${engine}`);
      await ready(page, engine);
      await record(page);
      expect(await inlineRows(page)).not.toContain(RAW);
      expect(await inlineRows(page)).toContain('"display":{"account":"Ending ');
      expect(await leaks(page)).toBe(false);
      expect(await page.locator('th[data-column="account"] button, th[data-column="account"] a').count()).toBe(0);
      expect(await page.locator('select[name="g"] option[value="account"], [name^="f.account"]').count()).toBe(0);
      await afterView(page, () => page.getByRole('button', { name: 'Amount' }).click());
      await expect(page.locator('th[data-column="amount"]')).toHaveAttribute('aria-sort', 'ascending');
      await expect(accountCells(page).first()).toHaveText(/^Ending \d{4}$/);
      await afterView(page, () => page.getByLabel('Filter rows').fill('SENTINEL'));
      await expect(page.getByRole('status')).toContainText('0 of 120 rows match');
      await expect(page.locator('tbody tr')).toHaveCount(0);
      await afterView(page, () => page.getByLabel('Filter rows').fill(''));
      await afterView(page, () => page.getByLabel('Rows per page').selectOption('all'));
      await expect(accountCells(page)).toHaveCount(120); // rows the server never drew are rendered from the JSON: display text, no value
      for (const text of await accountCells(page).allTextContents()) expect(text).toMatch(/^Ending \d{4}$/);
      expect(await page.locator('td[data-column="account"][data-value]').count()).toBe(0);
      await page.getByLabel('Group by').focus();
      await afterView(page, () => page.getByLabel('Group by').selectOption('country'));
      await afterView(page, () => page.getByRole('button', { name: 'Expand all' }).click());
      await expect(page.locator('tbody tr[data-group] td[data-column="account"]').first()).toHaveText('');
      expect(await page.evaluate(() => { const el = document.querySelector('a11y-table'); return el.view.rows.some((r) => 'account' in r.cells); })).toBe(false);
      expect(await exposed(page)).not.toContain(RAW);
      expect(await recorded(page)).not.toContain(RAW);
      expect(await leaks(page)).toBe(false);
      expect(await violations(page)).toEqual([]);
    });

    test('grid mode: the cell is reachable but never editable, and selection and edits emit nothing of it', async ({ page }) => {
      await page.goto(`/grid/?redacted=1&n=120&engine=${engine}`);
      await ready(page, engine);
      await record(page);
      const td = page.locator('tbody tr:first-child td[data-column="account"]');
      const text = (await td.textContent()).trim();
      expect(text).toMatch(/^Ending \d{4}$/);
      await page.locator('tbody td').first().focus();
      await page.keyboard.press('End');
      await expect(td).toBeFocused(); // reachable, like any other cell
      await page.keyboard.press('Enter'); await page.keyboard.press('F2'); await page.keyboard.type('x');
      expect(await page.locator('td.a11y-table__editing').count()).toBe(0); // not editable, like any other non-editable cell
      await expect(td).toHaveText(text); await expect(td).toBeFocused();
      await page.keyboard.press(' ');
      await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-selected', 'true');
      await page.keyboard.press('Home'); await page.keyboard.type('Zed'); await page.keyboard.press('Enter'); // an edit elsewhere in the row
      await expect(page.locator('tbody tr:first-child td[data-column="name"]')).toHaveText('Zed');
      await afterView(page, () => page.getByRole('button', { name: 'Amount' }).click());
      const events = await recorded(page);
      expect(events).toContain('a11y-table-select'); expect(events).toContain('a11y-table-change'); expect(events).toContain('a11y-table-view');
      expect(events).not.toContain(RAW);
      expect(await exposed(page)).not.toContain(RAW);
      expect(await leaks(page)).toBe(false);
      expect(await violations(page)).toEqual([]);
    });
  });
}

test('server-side pages: no response carries the raw value, and rows fetched later still show the display text', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  const bodies = [];
  page.on('response', (res) => { if (res.url().includes('/rows.json')) bodies.push(res.text()); });
  await page.goto('/table/?redacted=1&source=server&n=300');
  await ready(page, 'remote');
  await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click());
  await expect(page.locator('tbody tr').first()).toHaveAttribute('aria-rowindex', '52');
  await expect(accountCells(page).first()).toHaveText(/^Ending \d{4}$/);
  expect(await page.locator('td[data-column="account"][data-value]').count()).toBe(0);
  await afterView(page, () => page.getByLabel('Filter rows').fill('SENTINEL'));
  await expect(page.getByRole('status')).toContainText('0 of 300 rows match');
  const texts = await Promise.all(bodies);
  expect(texts.length).toBeGreaterThan(1);
  for (const t of texts) expect(t).not.toContain(RAW);
  expect(await exposed(page)).not.toContain(RAW);
  expect(await leaks(page)).toBe(false);
});

test('rows that arrive with the value anyway are dropped at hydration, with one warning', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'needs script');
  // a host page that puts the value in the JSON and every flag on the header: the type must still win
  const rows = [1, 2, 3].map((i) => ({ id: `r${i}`, cells: { name: `Row ${i}`, account: `${RAW}000${i}` }, display: { account: `Ending 000${i}` } }));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Leak</title></head><body><main><h1>Leak</h1>
<a11y-table engine="vanilla" count="3" interactive editable selectable>
<form method="get" action="/leak/" class="a11y-table__filter" role="search"><p class="a11y-table__search"><label for="a11y-table-filter">Filter rows</label> <input type="search" id="a11y-table-filter" name="q" value="" autocomplete="off"> <button type="submit">Filter</button></p></form>
<table><caption>Leak</caption><thead><tr><th scope="col" data-column="name" data-type="text" data-sortable data-editable><a href="?sort=name&dir=ascending">Name</a></th><th scope="col" data-column="account" data-type="redacted" data-sortable data-editable data-groupable data-facet="values" data-aggregate="count"><a href="?sort=account&dir=ascending">Account</a></th></tr></thead>
<tbody>${rows.map((r) => `<tr data-id="${r.id}"><td data-column="name">${r.cells.name}</td><td data-column="account">${r.display.account}</td></tr>`).join('')}</tbody></table>
<script type="application/json" data-rows>${JSON.stringify(rows)}</script></a11y-table>
<script type="module" src="/a11y-table.js"></script></main></body></html>`;
  await page.route('**/leak/', (route) => route.fulfill({ body: html, contentType: 'text/html' }));
  const warnings = [];
  page.on('console', (m) => { if (m.type() === 'warning') warnings.push(m.text()); });
  await page.goto('/leak/');
  await ready(page, 'vanilla');
  await record(page);
  expect(warnings.filter((w) => /redacted/.test(w))).toHaveLength(1);
  expect(await exposed(page)).not.toContain(RAW); // the host's own markup still holds what it sent; the grid's state does not
  expect(await page.locator('th[data-column="account"] button, th[data-column="account"] a').count()).toBe(0);
  await afterView(page, () => page.getByLabel('Filter rows').fill('SENTINEL'));
  await expect(page.locator('tbody tr')).toHaveCount(0);
  await afterView(page, () => page.getByLabel('Filter rows').fill(''));
  await afterView(page, () => page.getByRole('button', { name: 'Name' }).click()); // a sort redraws nothing of it: the nodes keep the display text
  await expect(page.locator('tbody tr:first-child td[data-column="account"]')).toHaveText(/^Ending 000\d$/);
  const td = page.locator('tbody tr:first-child td[data-column="account"]');
  await td.focus(); await page.keyboard.press('F2'); await page.keyboard.type('x');
  expect(await page.locator('td.a11y-table__editing').count()).toBe(0);
  expect(await recorded(page)).not.toContain(RAW);
  expect(warnings.filter((w) => /redacted/.test(w))).toHaveLength(1);
});

test('axe: the no-JS page with a redacted column has no violations', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'axe needs script; the bundle is blocked instead');
  await page.route('**/a11y-table.js', (r) => r.abort());
  await page.goto('/baseline/?redacted=1&n=120&g=country&x=%2A&sort=amount&dir=descending');
  expect(await page.locator('a11y-table[data-ready]').count()).toBe(0);
  expect(await violations(page)).toEqual([]);
});
