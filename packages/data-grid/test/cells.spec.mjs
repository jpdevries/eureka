// Typed cells on the demo's `?cells=1` pages: a link column, a datetime column in Los Angeles time and an actions column
// of small forms. Without script the forms post and the links follow; enhanced, the cells survive every redraw, the
// grid stays one tab stop, Enter reaches the controls and the arrow keys move between them.
import { test, expect, ready, afterView, violations, ENGINES } from './helpers.mjs';

const whenValues = (page) => page.locator('tbody td[data-column="when"]').evaluateAll((tds) => tds.map((td) => td.dataset.value));
/** The wall-clock month of an instant in Los Angeles. */
const laMonth = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit' }).format(new Date(iso));
const focusedName = (page) => page.evaluate(() => { const a = document.activeElement.cloneNode(true); a.querySelectorAll('kbd, [aria-hidden="true"]').forEach((k) => k.remove()); return `${a.tagName.toLowerCase()}:${a.textContent.trim()}`; }); // the shortcut hint and the menu glyph are not part of the name

test.describe('without script', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(javaScriptEnabled, 'the no-JS project'));

  test('the header declares the types, the cells carry links, <time> and forms, and a form posts', async ({ page }) => {
    await page.goto('/baseline/?cells=1&n=60');
    await expect(page.locator('th[data-column="order"]')).toHaveAttribute('data-type', 'link');
    await expect(page.locator('th[data-column="when"]')).toHaveAttribute('data-time-zone', 'America/Los_Angeles');
    await expect(page.locator('th[data-column="act"]')).toHaveAttribute('data-context', 'order');
    expect(await page.locator('th[data-column="act"] a').count()).toBe(0); // nothing to sort
    const first = page.locator('tbody tr').first();
    await expect(first.locator('td[data-column="order"] a')).toHaveAttribute('href', /^\/orders\/exc-\d{4}\/$/);
    await expect(first.locator('td[data-column="joined"] time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}$/);
    await expect(first.locator('td[data-column="when"] time')).toHaveText(/ P[SD]T$/);
    const forms = first.locator('td[data-column="act"] form');
    expect(await forms.count()).toBeGreaterThan(0);
    const button = forms.first().getByRole('button');
    await expect(button).toHaveAccessibleName(/^(Pause|Resume|Reopen) EXC-\d{4}$/); // the row's order number names the action
    const verb = await forms.first().locator('input[name="do"]').inputValue();
    await button.click();
    await expect(page.getByRole('heading', { name: 'Action received' })).toBeVisible();
    await expect(page.locator('dd').nth(1)).toHaveText(verb);
    await page.getByRole('link', { name: 'Back to the table' }).click();
    await expect(page.locator('th[data-column="order"]')).toBeVisible();
  });

  test('a datetime range in the URL is read in the column zone; the link column sorts by its text', async ({ page }) => {
    await page.goto('/baseline/?cells=1&n=120&size=all&f.when=2026-03-01T00:00..2026-03-31T23:59');
    await expect(page.locator('caption')).toContainText('rows match the field filters');
    const values = await whenValues(page);
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) expect(laMonth(v)).toBe('2026-03');
    await expect(page.locator('#a11y-table-f-when-min')).toHaveAttribute('type', 'datetime-local');
    await expect(page.locator('#a11y-table-f-when-min')).toHaveValue('2026-03-01T00:00');
    await page.goto('/baseline/?cells=1&n=120&size=all&sort=order&dir=descending');
    await expect(page.locator('tbody tr').first().locator('td[data-column="order"] a')).toHaveText('EXC-0120');
  });
});

test.describe('enhanced', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  for (const engine of ENGINES) {
    test(`${engine}: rows drawn after a sort keep their links, times and forms; a datetime range filters in the zone`, async ({ page }) => {
      await page.goto(`/grid/?cells=1&n=60&size=10&engine=${engine}`);
      await ready(page, engine);
      await afterView(page, () => page.getByRole('button', { name: /^Order( |$)/ }).click());
      await afterView(page, () => page.getByRole('button', { name: /^Order( |$)/ }).click()); // descending: rows the server never drew
      const first = page.locator('tbody tr').first();
      await expect(first.locator('td[data-column="order"] a')).toHaveAttribute('href', '/orders/exc-0060/');
      await expect(first.locator('td[data-column="when"] time')).toHaveText(/ P[SD]T$/);
      expect(await first.locator('td[data-column="act"] form input[name="id"]').first().inputValue()).toBe('r60');
      await afterView(page, () => page.locator('#a11y-table-f-when-min').fill('2026-03-01T00:00'));
      await afterView(page, () => page.locator('#a11y-table-f-when-max').fill('2026-03-31T23:59'));
      await expect(page.getByRole('status')).toContainText('rows match the field filters');
      const values = await whenValues(page);
      expect(values.length).toBeGreaterThan(0);
      for (const v of values) expect(laMonth(v)).toBe('2026-03');
      expect((await page.evaluate(() => location.search))).toContain('f.when=2026-03-01T00%3A00..2026-03-31T23%3A59');
    });
  }

  test('grid mode: one tab stop, Enter reaches the controls, the arrow keys move between them, a single button fires the action event', async ({ page }) => {
    await page.goto('/grid/?cells=1&n=60&size=all&g=status&x=%2A'); // grouped by status, so each group's rows share a set of actions
    await ready(page, 'vanilla');
    expect(await page.locator('[tabindex="0"]').count()).toBe(1);
    expect(await page.locator('tbody :is(a, button):not([tabindex="-1"])').count()).toBe(0); // links and action buttons are reached from their cell
    const two = page.locator('td.a11y-table__actions').filter({ has: page.locator('form:nth-child(2)') }).first(); // a paused row: Resume and Close
    await two.focus();
    await page.keyboard.press('Enter'); expect(await focusedName(page)).toMatch(/^button:Resume EXC-\d{4}$/);
    await page.keyboard.press('ArrowRight'); expect(await focusedName(page)).toMatch(/^button:Close EXC-\d{4}$/);
    await page.keyboard.press('ArrowRight'); expect(await focusedName(page)).toMatch(/^button:Actions for EXC-\d{4}$/); // the menu button comes last (GRID-56a)
    await page.keyboard.press('ArrowRight'); expect(await focusedName(page)).toMatch(/^button:Actions for/); // no further control: stays
    await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); expect(await focusedName(page)).toMatch(/^button:Resume/);
    await page.keyboard.press('Escape'); expect(await page.evaluate(() => document.activeElement.tagName)).toBe('TD');
    const link = page.locator('td[data-column="order"]').first();
    // a cell with one link: Enter follows it (captured here) and focus stays on the cell; Shift+Enter focuses the link instead
    await page.evaluate(() => { window.__followed = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { window.__followed.push(a.getAttribute('href')); e.preventDefault(); } }, true); });
    await link.focus(); await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__followed)).toEqual(['/orders/exc-0001/']);
    expect(await page.evaluate(() => document.activeElement.tagName)).toBe('TD');
    await page.keyboard.press('Shift+Enter'); expect(await focusedName(page)).toMatch(/^a:EXC-\d{4}$/);
    expect(await page.evaluate(() => window.__followed.length)).toBe(1);
    await page.keyboard.press('Escape');
    // a cell with one button: Enter presses it; the host handles the event and keeps the page
    await page.evaluate(() => { window.__actions = []; document.querySelector('a11y-table').addEventListener('a11y-table-action', (e) => { window.__actions.push(e.detail); e.preventDefault(); }); });
    const one = page.locator('td.a11y-table__actions').filter({ hasNot: page.locator('form:nth-child(2)') }).first();
    const id = await one.locator('input[name="id"]').inputValue();
    await one.focus(); await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__actions)).toEqual([{ rowId: id, columnId: 'act', label: expect.stringMatching(/^(Pause|Reopen)$/), action: '/actions/', method: 'post', fields: { id, do: expect.stringMatching(/^(pause|reopen)$/) }, keys: [expect.stringMatching(/^Alt\+Shift\+[PO]$/)], primary: true }]);
    expect(await page.evaluate(() => location.pathname)).toBe('/grid/');
    expect(await page.evaluate(() => document.activeElement.closest('td') !== null)).toBe(true);
  });

  test('rows read from the table itself keep their links, forms and instants', async ({ page }) => {
    await page.goto('/table/?cells=1&source=dom&n=30&size=all');
    await ready(page, 'vanilla');
    expect(await page.locator('script[data-rows]').count()).toBe(0);
    await afterView(page, () => page.getByRole('button', { name: /^Order( |$)/ }).click());
    await afterView(page, () => page.getByRole('button', { name: /^Order( |$)/ }).click());
    const first = page.locator('tbody tr').first();
    await expect(first.locator('td[data-column="order"] a')).toHaveAttribute('href', '/orders/exc-0030/');
    await expect(first.locator('td[data-column="when"] time')).toHaveAttribute('datetime', /Z$/);
    const row = await page.evaluate(() => { const r = document.querySelector('a11y-table').view.rows[0]; return { order: r.cells.order, href: r.links.order, when: r.cells.when, actions: r.actions.act.map((a) => [a.label, a.method, a.fields]) }; });
    expect(row.order).toBe('EXC-0030'); expect(row.href).toBe('/orders/exc-0030/'); expect(row.when).toMatch(/Z$/);
    expect(row.actions.length).toBeGreaterThan(0);
    expect(row.actions[0][1]).toBe('post'); expect(row.actions[0][2]).toEqual({ id: 'r30', do: expect.any(String) });
    expect(row.actions[0][0]).not.toContain('EXC'); // the label alone, without the row context the button also reads out
  });

  test('axe: the typed cells in grid mode', async ({ page }) => {
    await page.goto('/grid/?cells=1&n=60&size=10&g=status&x=%2A');
    await ready(page, 'vanilla');
    expect(await violations(page)).toEqual([]);
  });
});

test('axe: the typed cells on the no-JS page', async ({ page, javaScriptEnabled }) => {
  test.skip(!javaScriptEnabled, 'axe needs script; the baseline page has none of its own');
  await page.goto('/baseline/?cells=1&n=60&size=10');
  expect(await violations(page)).toEqual([]);
});

test.describe('a host edits a row in its own dialog', () => {
  test.beforeEach(({ javaScriptEnabled }) => test.skip(!javaScriptEnabled, 'needs script'));

  test('updateRow repaints the row in place, tells the engine, and refresh() moves it', async ({ page }) => {
    await page.goto('/grid/?cells=1&redacted=1&n=60&size=10&sort=name&dir=ascending');
    await ready(page, 'vanilla');
    const first = page.locator('tbody tr').first();
    const id = await first.getAttribute('data-id');
    await first.evaluate((tr) => { tr.dataset.marker = 'same-node'; });
    await first.locator('td[data-column="name"]').focus();
    // the Edit button is intercepted; the host's dialog saves and hands the values back
    const result = await page.evaluate((id) => {
      const el = document.querySelector('a11y-table');
      return {
        ok: el.updateRow(id, { cells: { name: 'Zz Edited', when: '2026-12-25T20:00:00Z', status: 'closed', account: 'SENTINEL-LEAK' }, links: { order: '/orders/edited/' }, display: { account: 'Ending 9999' }, actions: { act: [{ label: 'Reopen', action: '/actions/', method: 'post', fields: { id, do: 'reopen' } }] } }),
        missing: el.updateRow('no-such-row', { cells: { name: 'x' } }),
        row: el.view.rows.find((r) => r.id === id)
      };
    }, id);
    expect(result.ok).toBe(true); expect(result.missing).toBe(false);
    expect(result.row.cells.name).toBe('Zz Edited'); expect(result.row.cells.account).toBeUndefined(); expect(result.row.display.account).toBe('Ending 9999');
    const tr = page.locator('tbody tr').first();
    await expect(tr).toHaveAttribute('data-marker', 'same-node'); // repainted, not replaced, and still first until the next query
    await expect(tr.locator('td[data-column="name"]')).toHaveText('Zz Edited');
    await expect(tr.locator('td[data-column="when"] time')).toHaveText('Dec 25, 2026, 12:00 PM PST');
    await expect(tr.locator('td[data-column="when"]')).toHaveAttribute('data-value', '2026-12-25T20:00:00Z');
    await expect(tr.locator('td[data-column="order"] a')).toHaveAttribute('href', '/orders/edited/');
    await expect(tr.locator('td[data-column="account"]')).toHaveText('Ending 9999');
    expect(await page.content()).not.toContain('SENTINEL-LEAK');
    const button = tr.locator('td[data-column="act"] form button'); // the action's own button, not the menu button after it
    await expect(button).toHaveCount(1);
    await expect(button).toHaveAccessibleName(/^Reopen EXC-\d{4}$/);
    await expect(button).toHaveAttribute('tabindex', '-1'); // grid mode: still one tab stop
    expect(await page.evaluate(() => document.activeElement.dataset.column)).toBe('name'); // focus stayed on the cell
    await afterView(page, () => page.getByLabel('Filter rows').fill('zz edited')); // the engine knows the new value
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await afterView(page, () => page.getByLabel('Filter rows').fill(''));
    await afterView(page, () => page.evaluate(() => document.querySelector('a11y-table').refresh())); // sorted by name, the row now belongs on the last page
    expect(await page.locator('tbody tr').first().getAttribute('data-id')).not.toBe(id);
    await afterView(page, () => page.getByRole('button', { name: 'Name' }).click()); // descending: first again
    expect(await page.locator('tbody tr').first().getAttribute('data-id')).toBe(id);
    await expect(page.locator('tbody tr').first().locator('td[data-column="name"]')).toHaveText('Zz Edited');
  });

  test('with src, refresh() fetches the view again and the server\'s row replaces the local change', async ({ page }) => {
    await page.goto('/table/?cells=1&source=server&n=60&size=10');
    await ready(page);
    const first = page.locator('tbody tr').first();
    const id = await first.getAttribute('data-id');
    const before = await first.locator('td[data-column="name"]').textContent();
    expect(await page.evaluate((id) => document.querySelector('a11y-table').updateRow(id, { cells: { name: 'Local Only' } }), id)).toBe(true);
    await expect(first.locator('td[data-column="name"]')).toHaveText('Local Only');
    const fetched = page.waitForResponse((r) => r.url().includes('/rows.json'));
    await afterView(page, () => page.evaluate(() => document.querySelector('a11y-table').refresh()));
    await fetched;
    await expect(page.locator('tbody tr').first().locator('td[data-column="name"]')).toHaveText(before);
  });
});

test.describe('links in their own tab', () => {
  const targets = (page) => page.locator('tbody td[data-column="order"] a').evaluateAll((as) => as.map((a) => a.getAttribute('target')));

  test('no script: the checkbox carries the setting through the URL, default off or on, and the links say what they do', async ({ page, javaScriptEnabled }) => {
    test.skip(javaScriptEnabled, 'the no-JS project');
    await page.goto('/baseline/?cells=1&n=30&size=10');
    expect(await targets(page)).toEqual(new Array(10).fill(null));
    const box = page.getByLabel('Open links in their own tab');
    await expect(box).not.toBeChecked();
    await box.check();
    await page.getByRole('button', { name: 'Filter' }).click();
    expect(new URL(page.url()).searchParams.getAll('tabs')).toEqual(['0', '1']); // the hidden 0, then the box
    const t = await targets(page);
    expect(t).toHaveLength(10);
    expect(new Set(t).size).toBe(10); // one tab per destination
    for (const x of t) expect(x).toMatch(/^_\/orders\/exc-\d{4}\/$/); // the href itself, so a refetch that renumbers rows cannot mix tabs up
    await expect(page.locator('tbody td[data-column="order"] a').first()).toHaveAccessibleName(/^EXC-\d{4} \(opens in its own tab\)$/);
    await expect(page.getByLabel('Open links in their own tab')).toBeChecked();
    await page.getByRole('link', { name: 'Next page' }).click(); // the setting travels with the other links
    expect(new URL(page.url()).searchParams.get('tabs')).toBe('1');
    expect((await targets(page))[0]).toMatch(/^_\/orders\//);
    // default on: the clean URL opens tabs; unchecking sends tabs=0
    await page.goto('/baseline/?cells=1&n=30&size=10&newtabs=1');
    await expect(page.getByLabel('Open links in their own tab')).toBeChecked();
    expect((await targets(page))[0]).toMatch(/^_\/orders\//);
    await page.getByLabel('Open links in their own tab').uncheck();
    await page.getByRole('button', { name: 'Filter' }).click();
    expect(new URL(page.url()).searchParams.getAll('tabs')).toEqual(['0']);
    expect(await targets(page)).toEqual(new Array(10).fill(null));
  });

  test('enhanced: toggling the box repaints the links in place and new rows follow; the grid stays one tab stop', async ({ page, javaScriptEnabled }) => {
    test.skip(!javaScriptEnabled, 'needs script');
    await page.goto('/grid/?cells=1&n=30&size=10');
    await ready(page, 'vanilla');
    const first = page.locator('tbody tr').first();
    await first.evaluate((tr) => { tr.dataset.marker = 'same-node'; });
    await first.locator('td[data-column="order"]').focus();
    await afterView(page, () => page.getByLabel('Open links in their own tab').check());
    expect(new URL(page.url()).searchParams.get('tabs')).toBe('1');
    await expect(page.locator('tbody tr').first()).toHaveAttribute('data-marker', 'same-node');
    const t = await targets(page);
    expect(new Set(t).size).toBe(10);
    await expect(page.locator('tbody td[data-column="order"] a').first()).toHaveAccessibleName(/\(opens in its own tab\)$/);
    expect(await page.locator('tbody a:not([tabindex="-1"])').count()).toBe(0);
    expect(await page.locator('table [tabindex="0"]').count()).toBe(1); // the current cell is still the one tab stop
    await afterView(page, () => page.getByRole('button', { name: 'Next page' }).click()); // rows the server never drew
    expect((await targets(page)).every((x) => /^_\/orders\/exc-\d{4}\/$/.test(x))).toBe(true);
    await afterView(page, () => page.getByLabel('Open links in their own tab').uncheck());
    expect(new URL(page.url()).searchParams.has('tabs')).toBe(false);
    expect(await targets(page)).toEqual(new Array(10).fill(null));
    expect(await page.evaluate(() => document.querySelector('a11y-table').view.rows[0].cells.order)).toMatch(/^EXC-\d{4}$/); // the hidden text never enters the data
    // the element's default: with new-tabs the clean URL opens tabs, and the box reflects it
    await page.goto('/grid/?cells=1&n=30&size=10&newtabs=1');
    await ready(page, 'vanilla');
    await expect(page.getByLabel('Open links in their own tab')).toBeChecked();
    expect((await targets(page))[0]).toMatch(/^_\/orders\//);
    await afterView(page, () => page.getByLabel('Open links in their own tab').uncheck());
    expect(new URL(page.url()).searchParams.get('tabs')).toBe('0');
    expect(await targets(page)).toEqual(new Array(10).fill(null));
  });
});
