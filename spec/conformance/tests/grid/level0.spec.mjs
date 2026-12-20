// Spec 12, Level 0: the server-rendered grid with JavaScript disabled. Everything here is read from the page's own
// header, so it holds for any data; a requirement about a feature the page lacks is skipped and says so.
import { test, expect, GRID_URL, grid, table, columns, canSort, drawn, gridName, param, params, caption, counts, selection, disclosable, panelToggle } from './helpers.mjs';

test.beforeEach(async ({ page }) => { await page.goto(GRID_URL); });

test('GRID-10,11,14 a table with a caption and a count sentence, typed headers, rows with ids and one cell per drawn column', async ({ page }) => {
  await expect(table(page)).toBeVisible();
  await expect(caption(page)).toBeVisible();
  expect(await counts(page)).not.toEqual([]);
  const cols = await columns(page);
  expect(cols.length).toBeGreaterThan(0);
  for (const c of cols) { expect(c.id).toMatch(/^[^.\s]+$/); expect(['text', 'number', 'date', 'datetime', 'link', 'actions', 'redacted']).toContain(c.type); expect(c.label).not.toBe(''); }
  expect(await table(page).locator('thead tr').count()).toBe(1);
  await expect(table(page).locator('thead th').first()).toHaveAttribute('scope', 'col');
  const ids = await table(page).locator('tbody tr').evaluateAll((trs) => trs.map((tr) => tr.dataset.id));
  expect(ids.length).toBeGreaterThan(0);
  expect(new Set(ids).size).toBe(ids.length);
  for (const id of ids) expect(id).toBeTruthy();
  const first = table(page).locator('tbody tr:not([data-group])').first();
  expect(await first.locator('td[data-column]').evaluateAll((tds) => tds.map((td) => td.dataset.column))).toEqual(cols.filter(drawn).map((c) => c.id));
  expect(await table(page).locator('thead th:not([data-column]):not([data-select])').count(), 'every header is a column or the selection column').toBe(0);
});

test('GRID-27 the filter panel, where the head is one: a link toggle named Filters, the URL carries panel=0, the head hides, the search landmark is inside it', async ({ page }) => {
  const t = await panelToggle(page);
  test.skip(!t, 'no filter panel on this page');
  const name = await gridName(page);
  expect(await t.evaluate((el) => el.tagName)).toBe('A');
  await expect(t).toHaveAttribute('rel', /nofollow/);
  await expect(t).toHaveAttribute('aria-expanded', 'true');
  await expect(t).toHaveAccessibleName('Filters');
  const id = await t.getAttribute('aria-controls');
  expect(id).toBe(`${name ? `${name}-` : 'a11y-table-'}panel`);
  const head = page.locator(`#${id}`);
  await expect(head).toHaveClass(/a11y-table__head/);
  await expect(head.getByRole('search')).toBeVisible();
  expect(await grid(page).getByRole('complementary').count()).toBe(0); // no landmark of its own
  await t.click();
  expect(new URL(page.url()).searchParams.get(param('panel', name))).toBe('0');
  await expect(page.locator(`#${id}`)).toBeHidden();
  await expect(grid(page).locator('.a11y-table__paneltoggle')).toHaveAttribute('aria-expanded', 'false');
  await grid(page).locator('.a11y-table__paneltoggle').click();
  expect(new URL(page.url()).searchParams.has(param('panel', name))).toBe(false);
  await expect(page.locator(`#${id}`)).toBeVisible();
});

test('GRID-59 detail rows, where a row has one: a link toggle named for the row, the URL carries d, the detail row follows the row and spans the table', async ({ page }) => {
  const tr = await disclosable(page);
  test.skip(!tr, 'no row with a detail on this page');
  const id = await tr.getAttribute('data-id');
  const name = await gridName(page);
  const toggle = tr.locator('.a11y-table__disclose');
  expect(await toggle.evaluate((el) => el.tagName)).toBe('A');
  await expect(toggle).toHaveAttribute('rel', /nofollow/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await toggle.evaluate((el) => el.closest('td').dataset.column)).toBe((await columns(page)).filter(drawn)[0].id);
  await expect(toggle).toHaveAccessibleName(/^Details for \S/);
  const controls = await toggle.getAttribute('aria-controls');
  expect(await toggle.evaluate((el) => el.closest('td').firstElementChild === el), 'the toggle comes first in the cell').toBe(true);
  await toggle.click();
  expect(new URL(page.url()).searchParams.getAll(param('d', name))).toEqual([id]);
  const row = table(page).locator(`tr.a11y-table__detail[data-detail-of="${id}"]`);
  await expect(row).toHaveAttribute('id', controls);
  expect(await row.evaluate((tr) => tr.previousElementSibling.dataset.id)).toBe(id);
  expect(await row.locator('td').getAttribute('colspan')).toBe(String(await table(page).locator('thead th:not([hidden])').count()));
  await expect(table(page).locator(`tr[data-id="${id}"] .a11y-table__disclose`)).toHaveAttribute('aria-expanded', 'true');
  await table(page).locator(`tr[data-id="${id}"] .a11y-table__disclose`).click();
  expect(new URL(page.url()).searchParams.getAll(param('d', name))).toEqual([]);
  await expect(table(page).locator(`tr.a11y-table__detail[data-detail-of="${id}"]`)).toHaveCount(0);
});

test('GRID-58 the selection column, where the table has one: first, a labelled checkbox per data row valued with the row id, empty on group rows', async ({ page }) => {
  const sel = await selection(page);
  test.skip(!sel, 'no selection column on this page');
  expect(sel.name).toBeTruthy();
  const th = table(page).locator('thead th').first();
  await expect(th).toHaveAttribute('data-select', sel.name);
  await expect(th).toHaveClass(/a11y-table__select/);
  const rows = table(page).locator('tbody tr:not([data-group])');
  const n = await rows.count();
  for (let i = 0; i < Math.min(n, 5); i++) {
    const tr = rows.nth(i);
    const id = await tr.getAttribute('data-id');
    const td = tr.locator('td').first();
    await expect(td).toHaveClass(/a11y-table__select/);
    const box = td.locator('label input[type="checkbox"]');
    await expect(box).toHaveAttribute('name', sel.name);
    await expect(box).toHaveAttribute('value', id);
    if (sel.form) { await expect(box).toHaveAttribute('form', sel.form); expect(await page.locator(`form#${sel.form}`).count(), 'the host form exists').toBe(1); }
    expect(await box.evaluate((b) => b.labels[0]?.textContent.trim() ?? '')).toMatch(/^Select \S/);
  }
  for (const tr of await table(page).locator('tbody tr[data-group]').all()) await expect(tr.locator('td').first()).toBeEmpty();
});

test('GRID-13,25,30,32 a sortable header links to the sorted URL with rel=nofollow; following it sorts and marks the header', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  for (const c of cols) {
    const link = table(page).locator(`thead th[data-column="${c.id}"] a`);
    expect(await link.count(), `${c.id}: a sort control only on a sortable column`).toBe(canSort(c) ? 1 : 0);
  }
  const sortable = cols.find(canSort);
  test.skip(!sortable, 'no sortable column on this page');
  const link = table(page).locator(`thead th[data-column="${sortable.id}"] a`);
  await expect(link).toHaveAttribute('rel', /nofollow/);
  await expect(link).toHaveText(sortable.label);
  const before = await params(page);
  await link.click();
  const p = await params(page);
  expect(p[param('sort', name)]).toBe(sortable.id);
  expect(['ascending', 'descending']).toContain(p[param('dir', name)]);
  expect(p[param('page', name)]).toBeUndefined(); // page 1 is a default and is not written
  for (const [k, v] of Object.entries(before)) if (!/^(sort|dir|page)$/.test(name ? k.replace(`${name}.`, '') : k)) expect(p[k], `${k} is kept`).toBe(v);
  const sorted = await columns(page);
  expect(sorted.filter((c) => c.ariaSort).map((c) => [c.id, c.ariaSort])).toEqual([[sortable.id, p[param('dir', name)]]]);
  await table(page).locator(`thead th[data-column="${sortable.id}"] a`).click(); // the other direction
  expect((await params(page))[param('dir', name)]).not.toBe(p[param('dir', name)]);
});

test('GRID-15 number, date and datetime cells carry the machine value; temporal cells are <time> elements', async ({ page }) => {
  const cols = await columns(page);
  const typed = cols.filter((c) => ['number', 'date', 'datetime'].includes(c.type));
  test.skip(!typed.length, 'no number, date or datetime column on this page');
  for (const c of typed) {
    const cells = table(page).locator(`tbody tr:not([data-group]) td[data-column="${c.id}"]`);
    const n = await cells.count();
    for (let i = 0; i < Math.min(n, 10); i++) {
      const td = cells.nth(i);
      const value = await td.getAttribute('data-value');
      if (value === null) { await expect(td).toHaveText(''); continue; } // an unknown value: nothing
      if (c.type === 'number') expect(Number(value)).not.toBeNaN();
      if (c.type === 'date') expect(value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      if (c.type === 'datetime') { expect(new Date(value).getTime()).not.toBeNaN(); expect(value).toMatch(/(Z|[+-]\d{2}:?\d{2})$/); }
      if (c.type !== 'number') await expect(td.locator('time')).toHaveAttribute('datetime', value);
    }
  }
  for (const c of cols.filter((x) => x.type === 'text' || x.type === 'link')) expect(await table(page).locator(`tbody td[data-column="${c.id}"][data-value]`).count(), `${c.id}: no data-value on a text cell`).toBe(0);
});

test('GRID-20,24,30 the filter is a GET search form; a filter nothing matches shows 0 of n and keeps the sort', async ({ page }) => {
  const name = await gridName(page);
  const form = grid(page).locator('form.a11y-table__filter');
  await expect(form).toHaveAttribute('method', /get/i);
  await expect(form).toHaveAttribute('role', 'search');
  const input = form.locator(`input[name="${param('q', name)}"]`);
  await expect(input).toHaveAttribute('type', 'search');
  await expect(input).toHaveAttribute('id', `${name ? `${name}-` : 'a11y-table-'}filter`);
  expect(await page.locator(`label[for="${await input.getAttribute('id')}"]`).count()).toBe(1);
  const sortable = (await columns(page)).find(canSort);
  if (sortable) await table(page).locator(`thead th[data-column="${sortable.id}"] a`).click();
  const [total] = (await counts(page)).slice(-1);
  await input.fill('zz-nothing-matches-this');
  await form.getByRole('button').first().click();
  const p = await params(page);
  expect(p[param('q', name)]).toBe('zz-nothing-matches-this');
  if (sortable) expect(p[param('sort', name)]).toBe(sortable.id); // the sort travels as a hidden field
  expect(await counts(page)).toEqual([0, total]);
  expect(await table(page).locator('tbody tr').count()).toBe(0);
});

test('GRID-23,24 pagination names its pages and the size form offers the sizes', async ({ page }) => {
  const name = await gridName(page);
  const nav = grid(page).getByRole('navigation', { name: name ? `${name} pagination` : 'Pagination' });
  await expect(nav).toBeVisible();
  await expect(nav).toContainText(/Page [\d,]+ of [\d,]+/);
  const [, pages] = (await nav.textContent()).replace(/,/g, '').match(/Page (\d+) of (\d+)/).map(Number);
  const size = grid(page).locator('form.a11y-table__size');
  await expect(size).toHaveAttribute('method', /get/i);
  const select = size.locator(`select[name="${param('size', name)}"]`);
  expect(await select.locator('option').evaluateAll((os) => os.map((o) => o.value))).toEqual(['25', '50', '100', '250', 'all']);
  if (pages > 1) {
    const next = nav.getByRole('link', { name: 'Next page' });
    await expect(next).toHaveAttribute('rel', /next/);
    await expect(nav.locator('[aria-disabled="true"]', { hasText: 'Previous page' })).toHaveCount(1);
    await next.click();
    expect((await params(page))[param('page', name)]).toBe('2');
    await expect(nav.getByRole('link', { name: 'Previous page' })).toHaveAttribute('rel', /prev/);
  }
  await select.selectOption('all');
  await size.getByRole('button').click();
  const p = await params(page);
  expect(p[param('size', name)]).toBe('all');
  expect(p[param('page', name)]).toBeUndefined();
  await expect(grid(page).getByRole('navigation', { name: name ? `${name} pagination` : 'Pagination' })).toContainText('Page 1 of 1');
});

test('GRID-21,22,30,34 group-by and facet controls, when the header declares them, drive the URL', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const groupable = cols.filter((c) => c.groupable && !c.hidden && !['redacted', 'actions'].includes(c.type));
  const faceted = cols.filter((c) => c.facet && !c.hidden && !['redacted', 'actions'].includes(c.type));
  test.skip(!groupable.length && !faceted.length, 'no groupable or faceted column on this page');
  const form = grid(page).locator('form.a11y-table__filter');
  if (groupable.length) {
    const g1 = form.locator(`select[name="${param('g', name)}"]`).first();
    await expect(g1).toHaveAttribute('id', `${name ? `${name}-` : 'a11y-table-'}g1`);
    expect(await g1.locator('option').evaluateAll((os) => os.map((o) => o.value))).toEqual(['', ...groupable.map((c) => c.id)]);
    await g1.selectOption(groupable[0].id);
    await form.getByRole('button').first().click();
    expect((await params(page))[param('g', name)]).toBe(groupable[0].id);
    const groups = table(page).locator('tbody tr[data-group]');
    expect(await groups.count()).toBeGreaterThan(0);
    await expect(groups.first()).toHaveAttribute('data-expanded', 'false');
    await expect(groups.first()).toHaveAttribute('data-depth', '0');
    const toggle = groups.first().locator('th[scope="row"] a');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(groups.first().locator('.a11y-table__count')).toHaveText(/[\d,]+ rows/);
    await toggle.click();
    const x = (await params(page))[param('x', name)];
    expect(x).toMatch(new RegExp(`^${groupable[0].id}:`)); // the key names the column and the value
    await expect(table(page).locator('tbody tr[data-group]').first()).toHaveAttribute('data-expanded', 'true');
    expect(await table(page).locator('tbody tr[data-depth="1"]').count()).toBeGreaterThan(0);
    await page.goto(GRID_URL);
  }
  for (const c of faceted) {
    const id = `${name ? `${name}-` : 'a11y-table-'}f-${c.id}`;
    if (c.facet === 'values') {
      const select = form.locator(`select[name="${param(`f.${c.id}`, name)}"]`);
      await expect(select).toHaveAttribute('id', id);
      expect(await page.locator(`label[for="${id}"]`).count()).toBe(1);
      const options = await select.locator('option').evaluateAll((os) => os.map((o) => [o.value, o.textContent]));
      expect(options[0][0]).toBe('');
      for (const [, text] of options.slice(1)) expect(text).toMatch(/\([\d,]+\)$/); // every value with its count
    } else {
      const type = { number: 'number', date: 'date', datetime: 'datetime-local' }[c.type];
      await expect(form.locator(`input[name="${param(`f.${c.id}.min`, name)}"]`)).toHaveAttribute('type', type);
      await expect(form.locator(`input[name="${param(`f.${c.id}.max`, name)}"]`)).toHaveAttribute('type', type);
      expect(await page.locator(`label[for="${id}-min"]`).count()).toBe(1);
    }
  }
  const values = faceted.find((c) => c.facet === 'values');
  if (values) {
    const select = form.locator(`select[name="${param(`f.${values.id}`, name)}"]`);
    const [value, text] = await select.locator('option').nth(1).evaluate((o) => [o.value, o.textContent]);
    const n = Number(/\(([\d,]+)\)$/.exec(text)[1].replace(/,/g, ''));
    await select.selectOption(value);
    await form.getByRole('button').first().click();
    expect((await params(page))[param(`f.${values.id}`, name)]).toBe(value);
    expect((await counts(page))[0]).toBe(n); // the count the option promised
  }
});

test('GRID-36 column:value in the search narrows a column, -column:value excludes, and the input is described by a hint', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const input = grid(page).locator(`input[name="${param('q', name)}"]`);
  const hint = page.locator(`#${await input.getAttribute('aria-describedby')}`);
  await expect(hint).toContainText('column:value');
  const values = cols.find((c) => c.facet === 'values' && !c.hidden && c.type !== 'redacted');
  test.skip(!values, 'no column with a values facet on this page');
  const [total] = (await counts(page)).slice(-1);
  const [value, text] = await grid(page).locator(`select[name="${param(`f.${values.id}`, name)}"] option`).nth(1).evaluate((o) => [o.value, o.textContent]);
  const n = Number(/\(([\d,]+)\)$/.exec(text)[1].replace(/,/g, ''));
  const search = async (q) => { const url = new URL(page.url()); url.searchParams.set(param('q', name), q); await page.goto(url.toString()); return (await counts(page))[0]; };
  expect(await search(`${values.id}:"${value}"`)).toBe(n); // the same rows the facet counts
  expect(await search(`-${values.id}:"${value}"`)).toBe(total - n);
  if (!/\s/.test(values.label)) expect(await search(`${values.label}:"${value}"`)).toBe(n); // a one-word label is a key too
  expect(await search(`zz-no-such-column:"${value}"`)).toBe(0); // an unknown key is plain text
});

test('GRID-45,46,47 a redacted column shows text only, has no sort control, and ignores sort, group and filter parameters', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const redacted = cols.filter((c) => c.type === 'redacted');
  test.skip(!redacted.length, 'no redacted column on this page');
  for (const c of redacted) {
    expect(await table(page).locator(`thead th[data-column="${c.id}"] :is(a, button)`).count()).toBe(0);
    expect(await table(page).locator(`tbody td[data-column="${c.id}"][data-value]`).count()).toBe(0);
    const json = await grid(page).locator('script[type="application/json"][data-rows]').textContent().catch(() => null);
    if (json) for (const row of JSON.parse(json)) expect(row.cells).not.toHaveProperty(c.id);
    const g1 = grid(page).locator(`select[name="${param('g', name)}"]`).first();
    if (await g1.count()) expect(await g1.locator(`option[value="${c.id}"]`).count()).toBe(0);
    expect(await grid(page).locator(`[name="${param(`f.${c.id}`, name)}"]`).count()).toBe(0);
  }
  const c = redacted[0];
  const plain = await counts(page);
  const url = new URL(page.url());
  url.searchParams.set(param('sort', name), c.id); url.searchParams.set(param('dir', name), 'descending'); url.searchParams.append(param('g', name), c.id); url.searchParams.set(param(`f.${c.id}`, name), 'x');
  await page.goto(url.toString());
  expect(await counts(page)).toEqual(plain);
  expect((await columns(page)).filter((x) => x.ariaSort)).toEqual([]);
  expect(await table(page).locator('tbody tr[data-group]').count()).toBe(0);
});

test('GRID-53,55 link cells link, action cells are forms named for the row, and a POST action works', async ({ page }) => {
  const cols = await columns(page);
  const links = cols.filter((c) => c.type === 'link'), actions = cols.filter((c) => c.type === 'actions');
  test.skip(!links.length && !actions.length, 'no link or actions column on this page');
  for (const c of links) {
    const a = table(page).locator(`tbody td[data-column="${c.id}"] a[href]`).first();
    await expect(a).toBeVisible();
    expect((await a.textContent()).trim()).not.toBe('');
  }
  for (const c of actions) {
    expect(await table(page).locator(`thead th[data-column="${c.id}"] :is(a, button)`).count()).toBe(0);
    const td = table(page).locator(`tbody td[data-column="${c.id}"]`).filter({ has: page.locator('form') }).first();
    await expect(td).toHaveClass(/a11y-table__actions/);
    const form = td.locator('form.a11y-table__action').first();
    await expect(form).toHaveAttribute('action', /./);
    const button = form.getByRole('button');
    const label = (await button.evaluate((b) => [...b.childNodes].filter((n) => !(n.nodeType === 1 && n.classList.contains('visually-hidden'))).map((n) => n.textContent).join(''))).trim();
    await expect(button).toHaveAccessibleName(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)); // the label first (WCAG 2.5.3), then the row's name
    if ((await form.getAttribute('method'))?.toLowerCase() === 'post') {
      const response = page.waitForResponse((r) => r.request().method() === 'POST');
      await button.click();
      expect((await response).status()).toBeLessThan(400);
    }
  }
});

test('GRID-20,57 the own-tab checkbox gives every row its own underscored target and the link says so', async ({ page }) => {
  const cols = await columns(page);
  const name = await gridName(page);
  const following = cols.filter((c) => c.type === 'link' && !c.hidden);
  const box = grid(page).locator(`input[type="checkbox"][name="${param('tabs', name)}"]`);
  test.skip(!following.length || !(await box.count()), 'no link column following the own-tab setting on this page');
  await expect(box).toHaveAttribute('id', `${name ? `${name}-` : 'a11y-table-'}tabs`);
  await expect(page.locator(`label[for="${await box.getAttribute('id')}"]`)).toHaveText('Open links in their own tab');
  if (!(await box.isChecked())) { await box.check(); await grid(page).locator('form.a11y-table__filter').getByRole('button').first().click(); }
  expect(new URL(page.url()).searchParams.getAll(param('tabs', name)).at(-1)).toBe('1');
  for (const c of following) {
    const links = table(page).locator(`tbody tr:not([data-group]) td[data-column="${c.id}"] a[href]:not(.a11y-table__disclose)`); // a detail toggle (GRID-59) is not the column's link
    const pairs = await links.evaluateAll((as) => as.map((a) => [a.getAttribute('href'), a.getAttribute('target')]));
    expect(pairs.length).toBeGreaterThan(0);
    for (const [href, t] of pairs) expect(t === '_blank' || t === `_${href}`, `${t} names ${href} or is _blank`).toBe(true); // the destination is the identity, never a row's position
    await expect(links.first()).toHaveAccessibleName(/\(opens in its own tab\)$/);
  }
  await grid(page).locator(`input[type="checkbox"][name="${param('tabs', name)}"]`).uncheck();
  await grid(page).locator('form.a11y-table__filter').getByRole('button').first().click();
  expect(new URL(page.url()).searchParams.getAll(param('tabs', name)).at(-1)).toBe('0');
  for (const c of following) expect(await table(page).locator(`tbody td[data-column="${c.id}"] a[target]`).count()).toBe(0);
});

test('GRID-80,82 column languages are on every cell; ruby readings carry their own language', async ({ page }) => {
  const cols = await columns(page);
  const langs = cols.filter((c) => c.lang && drawn(c));
  test.skip(!langs.length, 'no column with a language on this page');
  for (const c of langs) {
    const tds = table(page).locator(`tbody tr:not([data-group]) td[data-column="${c.id}"]`);
    const n = await tds.count();
    for (let i = 0; i < Math.min(n, 5); i++) await expect(tds.nth(i)).toHaveAttribute('lang', /./);
    if (c.ruby) {
      const rt = tds.first().locator('ruby rt');
      await expect(rt).toHaveCount(1);
      const reading = cols.find((x) => x.id === c.ruby);
      if (reading?.lang && reading.lang !== c.lang) await expect(rt).toHaveAttribute('lang', reading.lang);
    }
  }
});
