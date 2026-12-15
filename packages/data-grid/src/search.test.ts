// The search syntax: tokens, keys, per-type matching, negation, and what it never touches (a redacted value).
import { describe, it, expect } from 'vitest';
import { ACCOUNT_COLUMN, CELL_COLUMNS, COLUMNS, generateRows, haystackOf, matchesSearch, matchesSearchField, parseSearch, redactRows, searchColumn, tokenize, withAccounts, withCells } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { SEARCH_HINT, renderFilterForm, searchExamples, searchHintText, searchPlaceholder } from './render.js';
import type { Column, Query } from './types.js';

const columns: Column[] = [...CELL_COLUMNS, ...COLUMNS, ACCOUNT_COLUMN];
const col = (id: string) => columns.find((c) => c.id === id)!;
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 0, newTabs: false, details: [], panel: true, ...p } as Query);

describe('tokens and keys', () => {
  it('splits on whitespace outside quotes and drops the quotes', () => {
    expect(tokenize('  ada  lovelace ')).toEqual(['ada', 'lovelace']);
    expect(tokenize('name:"ada lovelace" "new york" x')).toEqual(['name:ada lovelace', 'new york', 'x']);
    expect(tokenize('""')).toEqual(['']); expect(tokenize('')).toEqual([]);
  });
  it('a key is a searchable column id or label, never a redacted or actions column', () => {
    expect(searchColumn('status', columns)?.id).toBe('status');
    expect(searchColumn('Last order', columns)?.id).toBe('when');
    expect(searchColumn('COUNTRY', columns)?.id).toBe('country');
    expect(searchColumn('account', columns)).toBeUndefined(); expect(searchColumn('actions', columns)).toBeUndefined(); expect(searchColumn('nope', columns)).toBeUndefined();
  });
  it('parses terms and fields; an unknown key, a URL and a time stay plain text', () => {
    const s = parseSearch('Ada status:active -city:"new york" amount:100..500 http://example.com 12:30 "Last order":2026 Joined:2019 account:4821 act:x nothing:', columns);
    expect(s.terms).toEqual(['ada', 'http://example.com', '12:30', 'last order:2026', 'account:4821', 'act:x', 'nothing:']); // a key with a space is text: use the id
    expect(s.fields.map((f) => [f.column.id, f.value, f.negate])).toEqual([['status', 'active', false], ['city', 'new york', true], ['amount', '100..500', false], ['joined', '2019', false]]);
    expect(parseSearch('', columns)).toEqual({ terms: [], fields: [] });
  });
});

describe('column:value by type', () => {
  it('values facet: exact; text: substring; number: equal or range; date and datetime: prefix or range', () => {
    expect(matchesSearchField('active', col('status'), 'ACTIVE')).toBe(true); expect(matchesSearchField('active', col('status'), 'act')).toBe(false);
    expect(matchesSearchField('Ada Lovelace', col('name'), 'love')).toBe(true); expect(matchesSearchField('EXC-0004', col('order'), 'exc-00')).toBe(true);
    expect(matchesSearchField(1234.5, col('amount'), '1,234.5')).toBe(true); expect(matchesSearchField(1234.5, col('amount'), '1234')).toBe(false);
    expect(matchesSearchField(150, col('amount'), '100..500')).toBe(true); expect(matchesSearchField(50, col('amount'), '100..')).toBe(false); expect(matchesSearchField(50, col('amount'), '..100')).toBe(true);
    expect(matchesSearchField('2024-05-06', col('joined'), '2024-05')).toBe(true); expect(matchesSearchField('2024-05-06', col('joined'), '2024-06')).toBe(false);
    expect(matchesSearchField('2024-05-06', col('joined'), '2024-01-01..2024-06-30')).toBe(true); expect(matchesSearchField('2024-05-06', col('joined'), '..2024-04')).toBe(false);
    const when = col('when'); // Los Angeles: 23:30 on 1 March
    expect(matchesSearchField('2026-03-02T07:30:00Z', when, '2026-03-01T23')).toBe(true); expect(matchesSearchField('2026-03-02T07:30:00Z', when, '2026-03-02')).toBe(false);
    expect(matchesSearchField('2026-03-02T07:30:00Z', when, '2026-03-01..2026-03-01')).toBe(true);
    expect(matchesSearchField(null, col('name'), 'x')).toBe(false); expect(matchesSearchField('', col('name'), '')).toBe(false);
  });
  it('matchesSearch: every term anywhere, every field as it says, negation', () => {
    const row = { id: 'r', cells: { name: 'Ada Lovelace', city: 'London', status: 'active', amount: 42 } };
    const h = haystackOf(row, [col('name'), col('city'), col('status'), col('amount')]);
    const ok = (q: string) => matchesSearch(h, row, parseSearch(q, columns));
    expect(ok('ada london')).toBe(true); expect(ok('ada paris')).toBe(false); expect(ok('"ada lovelace"')).toBe(true); expect(ok('"lovelace ada"')).toBe(false);
    expect(ok('status:active amount:..50')).toBe(true); expect(ok('-status:active')).toBe(false); expect(ok('-city:paris ada')).toBe(true);
  });
});

describe('through the engines', () => {
  const rows = redactRows(withAccounts(withCells(generateRows(120))), columns);
  const v = new VanillaEngine(), t = new TanStackEngine(); v.setData(rows, columns); t.setData(rows, columns);
  it('narrows like the facet, negates, and never matches a redacted value through its key or its text', () => {
    for (const e of [v, t]) {
      const active = e.query(Q({ filters: { status: 'active' } })).total;
      expect(e.query(Q({ filter: 'status:active' })).total).toBe(active);
      expect(e.query(Q({ filter: 'Status:ACTIVE' })).total).toBe(active);
      expect(e.query(Q({ filter: '-status:active' })).total).toBe(120 - active);
      expect(e.query(Q({ filter: 'status:active -status:active' })).total).toBe(0);
      expect(e.query(Q({ filter: 'account:SENTINEL' })).total).toBe(0); // the key is plain text; the haystack has no redacted value
      expect(e.query(Q({ filter: 'account:Ending' })).total).toBe(0); // nor the display text
      expect(e.query(Q({ filter: 'order:exc-0007' })).rows.map((r) => r.id)).toEqual(['r7']);
      const inRange = e.query(Q({ filter: 'amount:100..5000' })).rows;
      expect(inRange.length).toBeGreaterThan(0);
      for (const r of inRange) expect(Number(r.cells.amount) >= 100 && Number(r.cells.amount) <= 5000).toBe(true);
    }
  });
});

describe('the hint', () => {
  const view = { rows: [], total: 0, visible: 0, pageCount: 1, page: 1, start: 0 };
  it('describes the input and is rendered under it, prefixed for a named grid', () => {
    const form = renderFilterForm(Q({}), '/p', undefined, { name: 'orders' });
    expect(form).toContain('aria-describedby="orders-filter-hint"');
    expect(form).toContain(`<p class="a11y-table__hint" id="orders-filter-hint">${SEARCH_HINT}</p>`); // no columns: the demo's examples
    expect(SEARCH_HINT).toContain('column:value');
  });
  it('names the grid\'s own columns, from the facets when they are computed', () => {
    expect(searchExamples([col('name'), col('status'), col('amount'), col('joined')], { status: { kind: 'values', values: [['', 2], ['paused', 5], ['active', 9]] }, amount: { kind: 'range', min: 12.5, max: 987.1 }, joined: { kind: 'range', min: '2019-03-04', max: '2026-01-01' } })).toEqual(['status:paused', 'amount:12..988', 'joined:2019']);
    expect(searchExamples(columns)).toEqual([`when:${new Date().getUTCFullYear()}`]); // no facet data and no rows: no values example, no number example, this year; the first columns of each kind
    const shown = [{ id: 'a', cells: { amount: 15.5 } }, { id: 'b', cells: { amount: 29.2 } }, { id: 'g', group: { key: 'k', columnId: 'city', value: 'x', count: 2, expanded: true }, cells: { amount: 44.7 } }];
    expect(searchExamples([col('amount')], undefined, shown)).toEqual(['amount:15..30']); // the page's own extremes, never a group row's aggregate
    expect(searchExamples([col('amount')], undefined, [{ id: 'a', cells: { amount: 15 } }])).toEqual(['amount:15']);
    expect(searchExamples([col('amount')], { amount: { kind: 'range', min: 15, max: 30 } }, shown)).toEqual(['amount:15..30']); // the facet, across every page, wins over the page
    expect(searchExamples([col('city')], { city: { kind: 'values', values: [['New York', 3]] } })).toEqual(['city:"New York"']);
    expect(searchExamples([col('name'), col('order')])).toEqual(['name:word']); // text only
    expect(searchExamples([col('account'), col('act')])).toEqual([]); // nothing searchable by key
    const ld: Column = { id: 'when', label: 'When', type: 'datetime', sortable: true, facet: 'range', timeZone: 'America/Los_Angeles' };
    expect(searchExamples([ld], { when: { kind: 'range', min: '2026-01-01T03:00:00Z', max: '2026-06-01T00:00:00Z' } })).toEqual(['when:2025']); // the year in the column's zone
    expect(searchHintText([])).toBe('Words match anywhere; column:value narrows a column; quotes group words; -column:value excludes.');
  });
  it('is built from the columns the form renders, can be replaced, and can be left out', () => {
    const own = renderFilterForm(Q({}), '/p', undefined, { columns: [col('name'), col('status'), col('amount')], view: { ...view, facets: { status: { kind: 'values', values: [['active', 1]] } } }, href: () => '#' });
    expect(own).toContain('narrows a column (status:active); quotes'); // no range facet and no rows: no number example
    const rows = renderFilterForm(Q({}), '/p', undefined, { columns: [col('name'), col('amount')], view: { ...view, rows: [{ id: 'a', cells: { amount: 20 } }, { id: 'b', cells: { amount: 25 } }] }, href: () => '#' });
    expect(rows).toContain('narrows a column (amount:20..25); quotes');
    expect(own).not.toContain('joined:');
    const mine = renderFilterForm(Q({}), '/p', undefined, { columns: [col('name')], view, href: () => '#', hint: 'Try name:ada' });
    expect(mine).toContain('<p class="a11y-table__hint" id="a11y-table-filter-hint">Try name:ada</p>');
    const none = renderFilterForm(Q({}), '/p', undefined, { columns: [col('name')], view, href: () => '#', hint: false });
    expect(none).not.toContain('a11y-table__hint'); expect(none).not.toContain('aria-describedby');
  });
  it('the placeholder is the first example, a literal query; it can be set or left out; none without columns', () => {
    const facets = { status: { kind: 'values' as const, values: [['active', 1]] as Array<[string, number]> } };
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [col('name'), col('status')], view: { ...view, facets }, href: () => '#' })).toContain('autocomplete="off" placeholder="status:active" aria-describedby=');
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [col('name'), col('status')], view: { ...view, facets }, href: () => '#', hint: false })).toContain('autocomplete="off" placeholder="status:active">'); // independent of the hint
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [col('city')], view: { ...view, facets: { city: { kind: 'values', values: [['New York', 3]] } } }, href: () => '#' })).toContain('placeholder="city:&quot;New York&quot;"');
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [col('name')], view, href: () => '#', placeholder: 'name:ada' })).toContain('placeholder="name:ada"');
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [col('name')], view, href: () => '#', placeholder: false })).not.toContain('placeholder=');
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [col('account')], view, href: () => '#' })).not.toContain('placeholder='); // no example, no placeholder
    expect(renderFilterForm(Q({}), '/p', undefined, { name: 'orders' })).not.toContain('placeholder='); // no columns: the demo's examples name columns this grid may lack
  });
  it('a placeholder of several examples: joined in the hint\'s order while they fit, the first always', () => {
    const ex = ['status:paused', 'amount:12..988', 'joined:2019'];
    expect(searchPlaceholder(ex)).toBe('status:paused');
    expect(searchPlaceholder(ex, { examples: 2 })).toBe('status:paused amount:12..988');
    expect(searchPlaceholder(ex, { examples: 3 })).toBe('status:paused amount:12..988'); // 40 characters with the third: over the default 32
    expect(searchPlaceholder(ex, { examples: 3, maxLength: 60 })).toBe('status:paused amount:12..988 joined:2019');
    expect(searchPlaceholder(ex, { examples: 2, maxLength: 24 })).toBe('status:paused'); // the second would pass 24
    expect(searchPlaceholder(['city:"New York"'], { examples: 2, maxLength: 4 })).toBe('city:"New York"'); // the first is always taken
    expect(searchPlaceholder([], { examples: 2 })).toBe('');
    const facets = { status: { kind: 'values' as const, values: [['active', 1]] as Array<[string, number]> }, amount: { kind: 'range' as const, min: 12.5, max: 987.1 } };
    const form = (placeholder: Parameters<typeof renderFilterForm>[3]['placeholder']) => renderFilterForm(Q({}), '/p', undefined, { columns: [col('name'), col('status'), col('amount')], view: { ...view, facets }, href: () => '#', placeholder });
    expect(form({ examples: 2 })).toContain('placeholder="status:active amount:12..988"');
    expect(form({ examples: 2, maxLength: 20 })).toContain('placeholder="status:active"');
    expect(form({})).toContain('placeholder="status:active"'); // an empty object: the default
    expect(renderFilterForm(Q({}), '/p', undefined, { name: 'orders', placeholder: { examples: 2 } })).not.toContain('placeholder='); // still none without columns
  });
});
