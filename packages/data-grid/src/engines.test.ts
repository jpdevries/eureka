import { describe, it, expect } from 'vitest';
import { COLUMNS, generateRows, parseQuery, queryParams } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { renderTable, statusText } from './render.js';
import type { Engine, Query, Row } from './types.js';

const rows = generateRows(500);
// a few rows with unknown values, which both engines must keep last in either direction
const withNulls: Row[] = [...rows, { id: 'n1', cells: { ...rows[0]!.cells, name: 'Zoe Null', amount: null, joined: null } }, { id: 'n2', cells: { ...rows[1]!.cells, name: '', amount: null, orders: null } }];

function make(): Engine[] {
  const v = new VanillaEngine(), t = new TanStackEngine();
  v.setData(withNulls, COLUMNS); t.setData(withNulls, COLUMNS);
  return [v, t];
}
const ids = (e: Engine, q: Query) => { const v = e.query(q); return { ids: v.rows.map((r) => r.id), total: v.total, pageCount: v.pageCount, page: v.page, start: v.start }; };
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', page: 1, pageSize: 50, ...p });

describe('the two engines agree', () => {
  const [v, t] = make();
  const queries: Query[] = [];
  for (const c of COLUMNS) for (const dir of ['ascending', 'descending'] as const) queries.push(Q({ sort: { id: c.id, dir } }));
  for (const filter of ['', 'ada', 'LONDON', 'xyz-nothing', '2019-0']) for (const page of [1, 2, 99]) for (const pageSize of [25, 50, 0]) queries.push(Q({ sort: { id: 'amount', dir: 'descending' }, filter, page, pageSize }));
  queries.push(Q({ filter: 'liskov', pageSize: 10, page: 2 }));
  it.each(queries.map((q) => [JSON.stringify(q), q] as const))('%s', (_, q) => {
    expect(ids(t!, q)).toEqual(ids(v!, q));
  });
  it('a filtered page never exceeds the page size and reports its offset', () => {
    const view = v!.query(Q({ filter: 'a', page: 3, pageSize: 25 }));
    expect(view.rows.length).toBeLessThanOrEqual(25); expect(view.start).toBe(50); expect(view.page).toBe(3);
  });
});

describe('unknown values', () => {
  it.each(make().map((e) => [e.name, e] as const))('%s keeps them last in both directions', (_, e) => {
    for (const dir of ['ascending', 'descending'] as const) {
      const view = e.query(Q({ sort: { id: 'amount', dir }, pageSize: 0 }));
      expect(view.rows.slice(-2).map((r) => r.id).sort()).toEqual(['n1', 'n2']);
      const amounts = view.rows.slice(0, -2).map((r) => r.cells.amount as number);
      const sorted = [...amounts].sort((a, b) => (dir === 'ascending' ? a - b : b - a));
      expect(amounts).toEqual(sorted);
    }
  });
});

describe('editing a cell', () => {
  it.each(make().map((e) => [e.name, e] as const))('%s re-sorts and re-filters after update()', (_, e) => {
    e.update('r10', 'name', 'Aaaa First');
    expect(e.query(Q({ sort: { id: 'name', dir: 'ascending' } })).rows[0]!.id).toBe('r10');
    expect(e.query(Q({ filter: 'aaaa first' })).total).toBe(1);
    e.update('r10', 'amount', 999999);
    expect(e.query(Q({ sort: { id: 'amount', dir: 'descending' } })).rows[0]!.id).toBe('r10');
  });
});

describe('the query protocol', () => {
  it('round-trips through search params and drops defaults', () => {
    const q = Q({ sort: { id: 'city', dir: 'descending' }, filter: 'ber', page: 3, pageSize: 25 });
    const p = queryParams(q, new URLSearchParams('n=1000'));
    expect(p.toString()).toBe('n=1000&sort=city&dir=descending&q=ber&page=3&size=25');
    expect(parseQuery(p, COLUMNS)).toEqual(q);
    expect(queryParams(Q({})).toString()).toBe('');
    expect(parseQuery(new URLSearchParams('sort=nope&dir=up&size=all&page=-4'), COLUMNS)).toEqual(Q({ pageSize: 0 }));
  });
});

describe('rendering', () => {
  const [v] = make();
  it('announces the position in the whole set only when a page of more is shown', () => {
    const q = Q({ page: 2, pageSize: 50 });
    const view = v!.query(q);
    const html = renderTable({ title: 'Customers', columns: COLUMNS, view, query: q, count: withNulls.length, href: () => '#' });
    expect(html).toContain(`aria-rowcount="${withNulls.length + 1}"`);
    expect(html).toContain('aria-rowindex="52"'); // first row of page 2: index 50, plus the header row, 1-based
    const all = v!.query(Q({ pageSize: 0 }));
    expect(renderTable({ title: 'Customers', columns: COLUMNS, view: all, query: Q({ pageSize: 0 }), count: withNulls.length, href: () => '#' })).not.toContain('aria-rowcount');
    expect(statusText(view, Q({ sort: { id: 'name', dir: 'ascending' }, page: 2 }), COLUMNS, 502)).toBe('Sorted by Name, ascending. 502 rows. Page 2 of 11.');
  });
});
