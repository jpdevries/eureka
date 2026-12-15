// Spec 12, Level 1: the same page with the element enhancing it. Needs <a11y-table> around the Level 0 markup on
// GRID_URL; a page without the element skips the suite.
import { test, expect, GRID_URL, grid, table, columns, canSort, drawn, gridName, param, params, counts, ready, afterView, axeCheck, panelToggle } from './helpers.mjs';
const drawnText = (c) => drawn(c) && c.type === 'text';

test.beforeEach(async ({ page }) => {
  await page.goto(GRID_URL);
  test.skip((await page.locator('a11y-table').count()) === 0, 'the page has no <a11y-table>');
  await ready(page);
});

test('GRID-60,66 the element hydrates in place: the server rows stay, data-ready and ready, the view event and properties', async ({ page }) => {
  const el = page.locator('a11y-table').first();
  await expect(el).toHaveAttribute('data-ready', /./);
  const ids = await table(page).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => tr.dataset.id));
  expect(ids.length).toBeGreaterThan(0);
  const readyNow = await el.evaluate(async (e) => { await customElements.whenDefined('a11y-table'); let done = false; await Promise.race([e.ready.then(() => { done = true; }), new Promise((r) => setTimeout(r, 500))]); return done; });
  expect(readyNow).toBe(true);
  const props = await el.evaluate((e) => ({ query: typeof e.query, view: e.view && typeof e.view.total, selected: Array.isArray(e.selected), engineName: typeof e.engineName }));
  expect(props).toEqual({ query: 'object', view: 'number', selected: true, engineName: 'string' });
  const sortable = (await columns(page)).find(canSort);
  test.skip(!sortable, 'no sortable column on this page');
  const detail = await afterView(page, () => table(page).getByRole('button', { name: new RegExp(`^${sortable.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`) }).first().click());
  expect(detail).toMatchObject({ query: expect.any(Object), total: expect.any(Number), visible: expect.any(Number), page: expect.any(Number), pageCount: expect.any(Number), rows: expect.any(Number) });
  // the server's row nodes were reordered, not replaced
  const after = await table(page).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => tr.dataset.id));
  expect(after.filter((id) => ids.includes(id)).length).toBeGreaterThan(0);
});

test('GRID-63,64,65 sort links are buttons; a sort updates the URL, aria-sort and the caption, and is announced', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const sortable = cols.find(canSort);
  test.skip(!sortable, 'no sortable column on this page');
  for (const c of cols) expect(await table(page).locator(`thead th[data-column="${c.id}"] a`).count(), `${c.id}: no link survives`).toBe(0);
  const button = table(page).locator(`thead th[data-column="${sortable.id}"] button`);
  await expect(button).toHaveText(sortable.label);
  const status = grid(page).locator('.a11y-table__status[role="status"]');
  await expect(status).toHaveCount(1);
  const before = page.url();
  await afterView(page, () => button.click());
  expect(page.url()).not.toBe(before);
  const p = await params(page);
  expect(p[param('sort', name)]).toBe(sortable.id);
  await expect(table(page).locator(`thead th[data-column="${sortable.id}"]`)).toHaveAttribute('aria-sort', p[param('dir', name)]);
  await expect(status).toHaveText(new RegExp(`Sorted by ${sortable.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, ${p[param('dir', name)]}`));
  expect(await counts(page)).not.toEqual([]);
});

test('GRID-27 the filter panel, where the head is one: a button toggle hides the head in place, writes panel=0, announces, and the state is remembered', async ({ page }) => {
  const t = await panelToggle(page);
  test.skip(!t, 'no filter panel on this page');
  const name = await gridName(page);
  expect(await t.evaluate((el) => el.tagName)).toBe('BUTTON');
  const id = await t.getAttribute('aria-controls');
  const status = grid(page).locator('.a11y-table__status[role="status"]');
  expect(await status.evaluate((s) => s.closest('.a11y-table__head') === null)).toBe(true); // never inside the head that hides
  await t.click();
  await expect(page.locator(`#${id}`)).toBeHidden();
  await expect(t).toHaveAttribute('aria-expanded', 'false');
  expect((await params(page))[param('panel', name)]).toBe('0');
  await expect(status).toHaveText('Filters hidden.');
  await page.goto(GRID_URL); await ready(page);
  await expect(page.locator(`#${id}`)).toBeHidden(); // remembered
  await grid(page).locator('.a11y-table__paneltoggle').click();
  await expect(page.locator(`#${id}`)).toBeVisible();
  await expect(status).toHaveText('Filters shown.');
  expect((await params(page))[param('panel', name)]).toBeUndefined();
});

test('GRID-63,64,65 the filter applies as typed, the count sentence and the status follow, and a nonsense filter empties the table', async ({ page }) => {
  const name = await gridName(page);
  const input = grid(page).locator(`input[name="${param('q', name)}"]`);
  expect(await grid(page).locator('form.a11y-table__filter button[type="submit"]').count()).toBe(0); // keystrokes filter now
  const [total] = (await counts(page)).slice(-1);
  await afterView(page, () => input.fill('zz-nothing-matches-this'));
  expect(await counts(page)).toEqual([0, total]);
  expect(await table(page).locator('tbody tr').count()).toBe(0);
  await expect(grid(page).locator('[role="status"]')).toContainText('0 of');
  expect((await params(page))[param('q', name)]).toBe('zz-nothing-matches-this');
  await afterView(page, () => input.fill(''));
  expect((await counts(page)).slice(-1)).toEqual([total]);
  expect((await params(page))[param('q', name)]).toBeUndefined();
});

test('GRID-63,64 pagination buttons and the size select apply without a submit', async ({ page }) => {
  const name = await gridName(page);
  const nav = grid(page).getByRole('navigation', { name: name ? `${name} pagination` : 'Pagination' });
  expect(await nav.locator('a').count()).toBe(0);
  const next = nav.getByRole('button', { name: 'Next page' });
  const prev = nav.getByRole('button', { name: 'Previous page' });
  await expect(prev).toHaveAttribute('aria-disabled', 'true');
  const [, pages] = (await nav.textContent()).replace(/,/g, '').match(/Page (\d+) of (\d+)/).map(Number);
  if (pages > 1) {
    await expect(next).toHaveAttribute('aria-disabled', 'false');
    await afterView(page, () => next.click());
    expect((await params(page))[param('page', name)]).toBe('2');
    await expect(prev).toHaveAttribute('aria-disabled', 'false');
    await expect(nav).toContainText('Page 2 of');
    await expect(table(page)).toHaveAttribute('aria-rowcount', /^\d+$/);
    await expect(table(page).locator('tbody tr').first()).toHaveAttribute('aria-rowindex', /^\d+$/);
  }
  const size = grid(page).locator('form.a11y-table__size');
  expect(await size.locator('button[type="submit"]').count()).toBe(0);
  await afterView(page, () => size.locator('select').selectOption('all'));
  expect((await params(page))[param('size', name)]).toBe('all');
  await expect(nav).toContainText('Page 1 of 1');
  await expect(table(page)).not.toHaveAttribute('aria-rowcount', /./);
});

test('GRID-21,22,63,64 group-by and facet controls apply on change and the URL follows', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const groupable = cols.find((c) => c.groupable && !c.hidden && !['redacted', 'actions'].includes(c.type));
  const values = cols.find((c) => c.facet === 'values' && !c.hidden && c.type !== 'redacted');
  test.skip(!groupable && !values, 'no groupable or faceted column on this page');
  if (groupable) {
    await afterView(page, () => grid(page).locator(`select[name="${param('g', name)}"]`).first().selectOption(groupable.id));
    expect((await params(page))[param('g', name)]).toBe(groupable.id);
    const group = table(page).locator('tbody tr[data-group]').first();
    await expect(group).toHaveAttribute('data-expanded', 'false');
    const toggle = group.locator('button[data-toggle]');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await afterView(page, () => toggle.click());
    await expect(table(page).locator('tbody tr[data-group]').first().locator('button[data-toggle]')).toHaveAttribute('aria-expanded', 'true');
    await expect(grid(page).locator('[role="status"]')).toContainText(/expanded, [\d,]+ rows/);
    expect((await params(page))[param('x', name)]).toMatch(new RegExp(`^${groupable.id}:`));
    await afterView(page, () => grid(page).getByRole('button', { name: 'Collapse all' }).click());
    expect((await params(page))[param('x', name)]).toBeUndefined();
    await afterView(page, () => grid(page).locator(`select[name="${param('g', name)}"]`).first().selectOption(''));
    expect((await params(page))[param('g', name)]).toBeUndefined();
  }
  if (values) {
    const select = grid(page).locator(`select[name="${param(`f.${values.id}`, name)}"]`);
    const [value, text] = await select.locator('option').nth(1).evaluate((o) => [o.value, o.textContent]);
    const n = Number(/\(([\d,]+)\)$/.exec(text)[1].replace(/,/g, ''));
    await afterView(page, () => select.selectOption(value));
    expect((await params(page))[param(`f.${values.id}`, name)]).toBe(value);
    expect((await counts(page))[0]).toBe(n);
    await expect(grid(page).locator(`select[name="${param(`f.${values.id}`, name)}"]`)).toHaveValue(value); // the redrawn control keeps the choice
  }
});

test('GRID-47,48 a redacted column stays text through every redraw; the element holds no value for it', async ({ page }) => {
  const cols = await columns(page);
  const redacted = cols.filter((c) => c.type === 'redacted');
  test.skip(!redacted.length, 'no redacted column on this page');
  const sortable = cols.find(canSort);
  if (sortable) { await afterView(page, () => table(page).locator(`thead th[data-column="${sortable.id}"] button`).click()); await afterView(page, () => table(page).locator(`thead th[data-column="${sortable.id}"] button`).click()); }
  for (const c of redacted) {
    expect(await table(page).locator(`tbody td[data-column="${c.id}"][data-value]`).count()).toBe(0);
    expect(await table(page).locator(`thead th[data-column="${c.id}"] button`).count()).toBe(0);
    const held = await page.evaluate((id) => { const e = document.querySelector('a11y-table'); return e.view.rows.some((r) => r.cells && id in r.cells); }, c.id);
    expect(held).toBe(false);
  }
});

test('GRID-53,55,56 links and action forms survive a redraw; submitting dispatches a cancelable action event', async ({ page }) => {
  const cols = await columns(page);
  const links = cols.filter((c) => c.type === 'link'), actions = cols.filter((c) => c.type === 'actions');
  test.skip(!links.length && !actions.length, 'no link or actions column on this page');
  const sortable = cols.find(canSort);
  if (sortable) { await afterView(page, () => table(page).locator(`thead th[data-column="${sortable.id}"] button`).click()); await afterView(page, () => table(page).locator(`thead th[data-column="${sortable.id}"] button`).click()); }
  for (const c of links) await expect(table(page).locator(`tbody td[data-column="${c.id}"] a[href]`).first()).toBeVisible();
  const rowsMode = await page.locator('a11y-table').first().evaluate((el) => el.hasAttribute('rows') && !el.hasAttribute('interactive'));
  for (const c of actions) {
    const form = table(page).locator(`tbody td[data-column="${c.id}"] form.a11y-table__action`).first();
    if (rowsMode) await form.locator('xpath=ancestor::tr[1]').focus(); // rows mode draws the actions line while the row has focus or the pointer (GRID-56d)
    await expect(form).toBeVisible();
    await page.evaluate(() => { window.__actions = []; document.querySelector('a11y-table').addEventListener('a11y-table-action', (e) => { window.__actions.push(e.detail); e.preventDefault(); }); });
    const url = page.url();
    await form.getByRole('button').click();
    const events = await page.evaluate(() => window.__actions);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ rowId: expect.any(String), columnId: c.id, label: expect.any(String), action: expect.any(String), method: expect.stringMatching(/^(get|post)$/), fields: expect.any(Object) });
    expect(page.url()).toBe(url); // cancelled: no navigation
  }
});

test('GRID-56a,56b,56c row actions, where the page has them: a toolbar per row with one tab stop in table mode, a menu button, one popover menu that returns focus, shortcuts declared on the controls', async ({ page }) => {
  const cols = await columns(page);
  const actions = cols.filter((c) => c.type === 'actions');
  test.skip(!actions.length, 'no actions column on this page');
  const rows = await page.locator('a11y-table').first().evaluate((el) => el.hasAttribute('rows') && !el.hasAttribute('interactive')); // rows mode (GRID-56d) is a role="grid" too
  const grid = !rows && (await table(page).getAttribute('role')) !== null;
  const name = await gridName(page);
  const td = table(page).locator(`tbody td[data-column="${actions[0].id}"]`).filter({ has: page.locator('form.a11y-table__action') }).first();
  test.skip((await td.count()) === 0, 'no row with actions on this page');
  if (rows) await td.locator('xpath=ancestor::tr[1]').focus(); // rows mode: the actions line is drawn while the row has focus
  const bar = td.getByRole('toolbar');
  await expect(bar).toHaveAttribute('aria-label', /^Actions for /);
  const forms = bar.locator('form.a11y-table__action');
  expect(await forms.count()).toBeGreaterThan(0);
  const mb = bar.locator('button.a11y-table__menubutton');
  await expect(mb).toHaveAttribute('aria-haspopup', 'menu');
  await expect(mb).toHaveAttribute('aria-expanded', 'false');
  await expect(mb).toHaveAccessibleName(/^Actions for /);
  const controls = bar.locator('button, a[href]');
  const stops = await controls.evaluateAll((els) => els.filter((e) => e.tabIndex === 0).length);
  if (rows) expect(stops).toBeLessThanOrEqual(1); // rows mode: the current row's one roving control may be in its toolbar (GRID-56d)
  else expect(stops).toBe(grid ? 0 : 1); // one tab stop per toolbar in table mode; none in grid mode (GRID-71)
  for (const f of await forms.all()) {
    const keys = await f.getAttribute('data-keys');
    if (keys) { await expect(f.locator('button')).toHaveAttribute('aria-keyshortcuts', keys.trim().split(/\s+/).join(' ')); await expect(f.locator('button kbd')).toHaveAttribute('aria-hidden', 'true'); }
  }
  // the menu button opens one menu for the grid, Escape closes it and focus comes back to the button
  await td.hover();
  await mb.click();
  const menu = page.locator(`#${name ? `${name}-` : 'a11y-table-'}menu`);
  await expect(menu).toBeVisible();
  await expect(menu).toHaveAttribute('role', 'menu');
  await expect(menu).toHaveAttribute('popover', 'manual');
  await expect(menu).toHaveAttribute('aria-label', /^Actions for /);
  await expect(mb).toHaveAttribute('aria-expanded', 'true');
  const items = menu.getByRole('menuitem');
  expect(await items.count()).toBe(await forms.count());
  await expect(items.first()).toBeFocused();
  await expect(items.first()).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(mb).toBeFocused();
  await expect(mb).toHaveAttribute('aria-expanded', 'false');
  // a menu item runs the action through its form: the event fires, cancelled here
  await page.evaluate(() => { window.__menuActions = []; document.querySelector('a11y-table').addEventListener('a11y-table-action', (e) => { window.__menuActions.push(e.detail.label); e.preventDefault(); }); });
  await td.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await items.first().click();
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => window.__menuActions)).toHaveLength(1);
});

test('GRID-56d rows mode, where the element has `rows`: the table a grid with a usage note, the rows one tab stop with one roving control, Up and Down between rows, Right into the controls and Left back, Enter for the primary action', async ({ page }) => {
  const el = page.locator('a11y-table').first();
  test.skip(!(await el.evaluate((e) => e.hasAttribute('rows') && !e.hasAttribute('interactive'))), 'the element is not in rows mode');
  await expect(table(page)).toHaveAttribute('role', 'grid');
  const help = page.locator('#' + await table(page).getAttribute('aria-describedby'));
  await expect(help).toContainText(/up and down arrow keys/);
  const body = table(page).locator('tbody');
  const current = body.locator(':scope > tr[tabindex="0"]');
  await expect(current).toHaveCount(1);
  expect(await body.locator('[tabindex="0"]').count()).toBeLessThanOrEqual(2); // the row and at most one control in it
  await expect(current).toHaveAttribute('role', 'row');
  await expect(current).toHaveAttribute('aria-label', /./);
  expect(await body.locator(':scope > tr:not([tabindex="0"]):not(.a11y-table__spacer)').evaluateAll((trs) => trs.every((tr) => tr.tabIndex === -1))).toBe(true);
  await current.focus();
  const id = await current.getAttribute('data-id');
  await page.keyboard.press('ArrowDown');
  const second = await page.evaluate(() => document.activeElement.closest('tr')?.dataset.id);
  expect(second).not.toBe(id);
  await expect(body.locator(':scope > tr[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('ArrowRight');
  const inRow = await page.evaluate(() => { const a = document.activeElement; return a.tagName !== 'TR' && a.closest('tr')?.dataset.id; });
  if (inRow) {
    expect(inRow).toBe(second);
    await page.keyboard.press('ArrowLeft');
    expect(await page.evaluate(() => document.activeElement.tagName)).toBe('TR');
  }
  const primary = body.locator('tr[data-id] form.a11y-table__action[data-primary]').first();
  if (await primary.count()) {
    const tr = primary.locator('xpath=ancestor::tr[1]');
    await page.evaluate(() => { window.__rowActions = []; document.querySelector('a11y-table').addEventListener('a11y-table-action', (e) => { window.__rowActions.push(e.detail.rowId); e.preventDefault(); }); });
    await tr.focus();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => window.__rowActions)).toEqual([await tr.getAttribute('data-id')]);
  } else {
    // no primary action: Enter on a row with one link follows it (captured here)
    const linked = body.locator('tr[data-id]').filter({ has: page.locator('td:not(.a11y-table__actions) a[href]') }).first();
    if (await linked.count() && (await linked.locator('td:not(.a11y-table__actions) a[href]').count()) === 1) {
      await page.evaluate(() => { window.__followed = []; document.addEventListener('click', (e) => { const a = e.target.closest('a[href]'); if (a) { window.__followed.push(a.getAttribute('href')); e.preventDefault(); } }, true); });
      await linked.focus();
      await page.keyboard.press('Enter');
      expect(await page.evaluate(() => window.__followed)).toHaveLength(1);
      expect(await page.evaluate(() => document.activeElement.tagName)).toBe('TR');
    }
  }
});

test('GRID-96 where the element has `src`: a sort the source fails keeps the view, aria-sort and the URL, announces "Couldn\'t load the sorted view. Try again.", draws a Try again button, and the retry loads it', async ({ page }) => {
  const src = await grid(page).evaluate((el) => el.getAttribute('src'));
  test.skip(!src, 'rows are not fetched on this page');
  const cols = await columns(page);
  const name = await gridName(page);
  const sortable = cols.find(canSort);
  test.skip(!sortable, 'no sortable column on this page');
  const path = new URL(src, page.url()).pathname;
  let fail = true;
  await page.route((u) => u.pathname === path, (route) => (fail && route.request().url().includes(`${param('sort', name)}=`) ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.continue()));
  const th = table(page).locator(`thead th[data-column="${sortable.id}"]`);
  const button = th.locator('button');
  const status = grid(page).locator('.a11y-table__status[role="status"]');
  const before = page.url();
  const sortBefore = await th.getAttribute('aria-sort');
  const firstBefore = await table(page).locator('tbody tr').first().getAttribute('data-id');
  await button.click();
  await expect(status).toHaveText("Couldn't load the sorted view. Try again.");
  const error = grid(page).locator('.a11y-table__error');
  await expect(error).toBeVisible();
  const retry = error.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  expect(page.url()).toBe(before);
  expect(await th.getAttribute('aria-sort')).toBe(sortBefore);
  expect(await table(page).locator('tbody tr').first().getAttribute('data-id')).toBe(firstBefore);
  fail = false;
  await afterView(page, () => retry.click());
  await expect(error).toHaveCount(0);
  const p = await params(page);
  expect(p[param('sort', name)]).toBe(sortable.id);
  await expect(th).toHaveAttribute('aria-sort', p[param('dir', name)]);
  await expect(status).toHaveText(/^Sorted by /);
});

test('GRID-68 updateRow repaints a row in place and tells the engine; refresh runs the query again', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const text = cols.find((c) => c.type === 'text' && drawnText(c));
  test.skip(!text, 'no drawn text column on this page');
  const first = table(page).locator('tbody tr:not([data-group])').first();
  const id = await first.getAttribute('data-id');
  await first.evaluate((tr) => { tr.dataset.marker = 'same-node'; });
  const result = await page.evaluate(([id, col]) => { const el = document.querySelector('a11y-table'); return [el.updateRow(id, { cells: { [col]: 'Conformance Edited' } }), el.updateRow('no-such-row-zz', { cells: { [col]: 'x' } }), el.view.rows.find((r) => r.id === id).cells[col]]; }, [id, text.id]);
  expect(result).toEqual([true, false, 'Conformance Edited']);
  const node = table(page).locator(`tbody tr[data-id="${id}"]`);
  await expect(node).toHaveAttribute('data-marker', 'same-node');
  await expect(node.locator(`td[data-column="${text.id}"]`)).toHaveText('Conformance Edited');
  const input = grid(page).locator(`input[name="${param('q', name)}"]`);
  await afterView(page, () => input.fill('conformance edited'));
  expect(await table(page).locator('tbody tr').count()).toBeGreaterThanOrEqual(1); // found through the engine, unless the page fetches views from a server that does not know the change
  await afterView(page, () => input.fill(''));
  const detail = await afterView(page, () => page.evaluate(() => document.querySelector('a11y-table').refresh()));
  expect(detail).toMatchObject({ total: expect.any(Number) });
});

test('GRID-93 axe: the Level 0 markup (every script blocked), plain and grouped', async ({ page, context }) => {
  // axe itself needs script, so the Level 0 page is audited here with the page's own scripts blocked
  await context.route('**/*.{js,mjs}', (route) => route.abort());
  await page.goto(GRID_URL);
  expect(await page.locator('a11y-table[data-ready]').count()).toBe(0);
  await axeCheck(page, 'level0');
  const name = await gridName(page);
  const groupable = (await columns(page)).find((c) => c.groupable && !c.hidden && !['redacted', 'actions'].includes(c.type));
  if (groupable) {
    const url = new URL(page.url()); url.searchParams.append(param('g', name), groupable.id); url.searchParams.set(param('x', name), '*');
    await page.goto(url.toString());
    await axeCheck(page, 'level0-grouped');
  }
});

test('GRID-93 axe: the enhanced page, plain and grouped', async ({ page }) => {
  await axeCheck(page, 'enhanced');
  const name = await gridName(page);
  const groupable = (await columns(page)).find((c) => c.groupable && !c.hidden && !['redacted', 'actions'].includes(c.type));
  if (groupable) {
    await afterView(page, () => grid(page).locator(`select[name="${param('g', name)}"]`).first().selectOption(groupable.id));
    await afterView(page, () => grid(page).getByRole('button', { name: 'Expand all' }).click());
    await axeCheck(page, 'enhanced-grouped');
  }
});
