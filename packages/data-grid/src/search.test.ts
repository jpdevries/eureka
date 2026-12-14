// The search syntax: tokens, keys, per-type matching, negation, and what it never touches (a redacted value).
import { describe, it, expect } from 'vitest';
import { ACCOUNT_COLUMN, CELL_COLUMNS, COLUMNS, generateRows, haystackOf, matchesSearch, matchesSearchField, parseSearch, redactRows, searchColumn, tokenize, withAccounts, withCells } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { SEARCH_HINT, renderFilterForm } from './render.js';
import type { Column, Query } from './types.js';

const columns: Column[] = [...CELL_COLUMNS, ...COLUMNS, ACCOUNT_COLUMN];
const col = (id: string) => columns.find((c) => c.id === id)!;
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 0, ...p } as Query);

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
  it('describes the input and is rendered under it, prefixed for a named grid', () => {
    const form = renderFilterForm(Q({}), '/p', undefined, { name: 'orders' });
    expect(form).toContain('aria-describedby="orders-filter-hint"');
    expect(form).toContain(`<p class="a11y-table__hint" id="orders-filter-hint">${SEARCH_HINT}</p>`);
    expect(SEARCH_HINT).toContain('column:value');
  });
});
