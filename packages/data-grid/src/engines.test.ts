import { describe, it, expect } from 'vitest';
import { COLUMNS, generateRows, groupKey, parseQuery, queryParams, toggleExpanded } from './data.js';
import { VanillaEngine, sortComparator, sortRows, temporalEpoch } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { renderTable, statusText } from './render.js';
import type { Engine, Query, Row, View } from './types.js';

const rows = generateRows(500);
// a few rows with unknown values, which both engines must keep last in either direction
const withNulls: Row[] = [...rows, { id: 'n1', cells: { ...rows[0]!.cells, name: 'Zoe Null', amount: null, joined: null } }, { id: 'n2', cells: { ...rows[1]!.cells, name: '', amount: null, orders: null } }];

function make(): Engine[] {
  const v = new VanillaEngine(), t = new TanStackEngine();
  v.setData(withNulls, COLUMNS); t.setData(withNulls, COLUMNS);
  return [v, t];
}
const ids = (e: Engine, q: Query) => { const v = e.query(q); return { ids: v.rows.map((r) => r.id), total: v.total, visible: v.visible, pageCount: v.pageCount, page: v.page, start: v.start }; };
/** Everything a view says, with group rows' aggregates and every row's tree position. */
// sums of nested groups differ in the last digit between the engines (table-core adds child sums in sorted order after cloning), so numbers are rounded
const round = (cells: Row['cells']) => Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v]));
const shape = (v: View) => ({ rows: v.rows.map((r) => ({ id: r.id, group: r.group ?? null, tree: r.tree ?? null, cells: r.group ? round(r.cells) : undefined })), total: v.total, visible: v.visible, pageCount: v.pageCount, page: v.page, start: v.start, groupKeys: v.groupKeys ?? null, facets: v.facets });
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });

describe('the two engines agree', () => {
  const [v, t] = make();
  const queries: Query[] = [];
  for (const c of COLUMNS) for (const dir of ['ascending', 'descending'] as const) queries.push(Q({ sort: { id: c.id, dir } }));
  for (const filter of ['', 'ada', 'LONDON', 'xyz-nothing', '2019-0', 'ada lovelace', 'status:active', 'country:"united kingdom" ada', 'amount:100..5000 -status:closed', 'joined:2019', 'orders:12', 'City:london', 'nothing:here', 'http://x']) for (const page of [1, 2, 99]) for (const pageSize of [25, 50, 0]) queries.push(Q({ sort: { id: 'amount', dir: 'descending' }, filter, page, pageSize }));
  queries.push(Q({ filter: 'liskov', pageSize: 10, page: 2 }));
  it.each(queries.map((q) => [JSON.stringify(q), q] as const))('%s', (_, q) => {
    expect(ids(t!, q)).toEqual(ids(v!, q));
  });
  const grouped: Query[] = [];
  const UK = groupKey(null, 'country', 'United Kingdom'), UK_ACTIVE = groupKey(UK, 'status', 'active'), BLANK_NAME = groupKey(null, 'name', '');
  const sorts = [null, { id: 'amount', dir: 'descending' }, { id: 'country', dir: 'ascending' }, { id: 'status', dir: 'descending' }, { id: 'name', dir: 'ascending' }, { id: 'joined', dir: 'ascending' }, { id: 'city', dir: 'descending' }] as const;
  for (const groupBy of [['country'], ['status'], ['country', 'status'], ['city', 'status', 'country'], ['name']])
    for (const expanded of [[], 'all', [UK], [UK, UK_ACTIVE], [BLANK_NAME]] as const)
      for (const sort of sorts)
        grouped.push(Q({ groupBy, expanded: expanded === 'all' ? 'all' : [...expanded], sort: sort ? { ...sort } : null, pageSize: 0 }));
  for (const filters of [{}, { status: 'active' }, { amount: '100..5000' }, { joined: '2020-01-01..' }, { joined: '..2016-06-30', country: 'Finland' }, { city: 'London', status: 'closed' }, { orders: '..3' }])
    for (const filter of ['', 'lon'])
      for (const groupBy of [[], ['country'], ['country', 'status']])
        for (const page of [1, 2]) for (const pageSize of [25, 0])
          grouped.push(Q({ filters, filter, groupBy, expanded: 'all', facets: true, page, pageSize, sort: { id: 'amount', dir: 'descending' } }));
  it.each(grouped.map((q) => [JSON.stringify(q), q] as const))('grouped %s', (_, q) => {
    expect(shape(t!.query(q))).toEqual(shape(v!.query(q)));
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

describe('a temporal sort on precomputed epochs', () => {
  const joined = COLUMNS.find((c) => c.id === 'joined')!;
  const when = { id: 'when', label: 'When', type: 'datetime' as const, sortable: true, timeZone: 'UTC' };
  const dated: Row[] = [...withNulls, { id: 'bad', cells: { ...rows[2]!.cells, name: 'Bad Date', joined: 'not a date' } }];
  it('orders date and datetime columns as the comparator does, unknown and unreadable values last either way', () => {
    for (const dir of ['ascending', 'descending'] as const) {
      const cmp = sortComparator(joined, { id: 'joined', dir }, 'en-US');
      const expected = [...dated].filter((r) => !Number.isNaN(temporalEpoch(r.cells.joined))).sort((a, b) => cmp(a.cells.joined, b.cells.joined)).map((r) => r.id);
      const got = sortRows(dated, joined, { id: 'joined', dir }, 'en-US').map((r) => r.id);
      expect(got.slice(0, expected.length)).toEqual(expected);
      expect(got.slice(expected.length).sort()).toEqual(['bad', 'n1'].sort()); // the null and the unreadable date, last
    }
    const instants: Row[] = [{ id: 'a', cells: { when: '2026-03-01T10:00:00Z' } }, { id: 'b', cells: { when: '2026-02-28T23:59:00-05:00' } }, { id: 'c', cells: { when: null } }, { id: 'd', cells: { when: '2026-03-01T10:00:00+01:00' } }];
    // b is 04:59Z, d 09:00Z, a 10:00Z: offsets count, the null stays last
    expect(sortRows(instants, when, { id: 'when', dir: 'ascending' }, 'en-US').map((r) => r.id)).toEqual(['b', 'd', 'a', 'c']);
    expect(sortRows(instants, when, { id: 'when', dir: 'descending' }, 'en-US').map((r) => r.id)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('is stable: equal instants keep their order', () => {
    const same: Row[] = ['a', 'b', 'c'].map((id) => ({ id, cells: { when: '2026-01-01T00:00:00Z' } }));
    expect(sortRows(same, when, { id: 'when', dir: 'descending' }, 'en-US').map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
  it('the engine sorts, and sorts inside groups, through it, and an edit refreshes the row\'s epoch', () => {
    const e = new VanillaEngine(); e.setData(withNulls, COLUMNS);
    const cmp = sortComparator(joined, { id: 'joined', dir: 'descending' }, 'en-US');
    const expected = [...withNulls].sort((a, b) => cmp(a.cells.joined, b.cells.joined)).map((r) => r.id);
    expect(e.query(Q({ sort: { id: 'joined', dir: 'descending' }, pageSize: 0 })).rows.map((r) => r.id)).toEqual(expected);
    const asc = sortComparator(joined, { id: 'joined', dir: 'ascending' }, 'en-US');
    const grouped = e.query(Q({ sort: { id: 'joined', dir: 'ascending' }, groupBy: ['country'], expanded: 'all', pageSize: 0 })).rows.filter((r) => !r.group);
    const byCountry = new Map<string, Row[]>();
    for (const r of grouped) { const k = String(r.cells.country); byCountry.set(k, [...(byCountry.get(k) ?? []), r]); }
    expect(byCountry.size).toBeGreaterThan(3);
    for (const leaves of byCountry.values()) expect(leaves.map((r) => r.id)).toEqual([...leaves].sort((a, b) => asc(a.cells.joined, b.cells.joined)).map((r) => r.id)); // each group's leaves in the sort's order
    const first = expected.at(-3)!; // a known row, moved to the newest date
    e.update(first, 'joined', '2099-12-31');
    expect(e.query(Q({ sort: { id: 'joined', dir: 'descending' }, pageSize: 0 })).rows[0]!.id).toBe(first);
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

describe('grouping', () => {
  it.each(make().map((e) => [e.name, e] as const))('%s: group rows carry the count, aggregates and tree position; leaves follow their expanded group', (_, e) => {
    const q = Q({ groupBy: ['country', 'status'], expanded: [groupKey(null, 'country', 'Finland')], sort: { id: 'amount', dir: 'descending' }, pageSize: 0 });
    const view = e.query(q);
    const groups = view.rows.filter((r) => r.group);
    const top = groups.filter((r) => r.tree!.depth === 0);
    expect(top.map((r) => r.group!.value)).toContain('Finland');
    expect(top.every((r, i) => r.tree!.posInSet === i + 1 && r.tree!.setSize === top.length)).toBe(true);
    const fi = top.find((r) => r.group!.value === 'Finland')!;
    expect(fi.group!.expanded).toBe(true);
    expect(fi.cells.country).toBe('Finland');
    expect(fi.cells.amount).toBeCloseTo(withNulls.filter((r) => r.cells.country === 'Finland').reduce((a, r) => a + (typeof r.cells.amount === 'number' ? r.cells.amount : 0), 0));
    expect(fi.cells.status).toBe(new Set(withNulls.filter((r) => r.cells.country === 'Finland').map((r) => r.cells.status)).size);
    expect(fi.cells.joined).toBe([...withNulls.filter((r) => r.cells.country === 'Finland').map((r) => r.cells.joined)].sort()[0]);
    // top-level groups sorted by the amount aggregate, descending
    const sums = top.map((r) => r.cells.amount as number);
    expect(sums).toEqual([...sums].sort((a, b) => b - a));
    // only Finland is open: its status groups follow it, their leaves are closed
    const i = view.rows.indexOf(fi);
    const next = view.rows[i + 1]!;
    expect(next.group?.columnId).toBe('status'); expect(next.tree!.depth).toBe(1); expect(next.group!.expanded).toBe(false);
    expect(view.rows.filter((r) => !r.group)).toHaveLength(0);
    expect(view.visible).toBe(view.rows.length);
    // open the first status group: its leaves come in amount order with level 3 positions
    const q2 = { ...q, expanded: [...q.expanded as string[], next.group!.key] };
    const leaves = e.query(q2).rows.filter((r) => !r.group);
    expect(leaves.length).toBe(next.group!.count);
    expect(leaves.every((r, j) => r.tree!.depth === 2 && r.tree!.posInSet === j + 1 && r.tree!.setSize === leaves.length)).toBe(true);
    const amounts = leaves.map((r) => r.cells.amount as number);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
  });
});

describe('facets', () => {
  it.each(make().map((e) => [e.name, e] as const))('%s: a facet counts the rows passing every other filter, not its own', (_, e) => {
    expect(e.query(Q({})).facets).toBeUndefined(); // off unless asked
    const all = e.query(Q({ facets: true })).facets!;
    expect(all.status).toEqual({ kind: 'values', values: [['active', expect.any(Number)], ['closed', expect.any(Number)], ['paused', expect.any(Number)]] });
    expect(all.amount.kind).toBe('range'); expect(all.joined.kind).toBe('range');
    const some = e.query(Q({ filters: { status: 'closed', country: 'Japan' }, facets: true })).facets!;
    expect(some.status.kind === 'values' && some.status.values.map(([v]) => v)).toEqual(['active', 'closed', 'paused']); // its own filter is not applied
    const statusCount = (f: typeof some, v: string) => f.status.kind === 'values' ? f.status.values.find(([x]) => x === v)![1] : 0;
    expect(statusCount(some, 'closed')).toBe(withNulls.filter((r) => r.cells.country === 'Japan' && r.cells.status === 'closed').length);
    expect(some.country.kind === 'values' && some.country.values.every(([v]) => v === '' || withNulls.some((r) => r.cells.country === v && r.cells.status === 'closed'))).toBe(true);
    const japanClosed = withNulls.filter((r) => r.cells.country === 'Japan' && r.cells.status === 'closed');
    expect(some.amount).toEqual({ kind: 'range', min: Math.min(...japanClosed.map((r) => r.cells.amount as number)), max: Math.max(...japanClosed.map((r) => r.cells.amount as number)) });
    expect(some.joined).toEqual({ kind: 'range', min: [...japanClosed.map((r) => r.cells.joined as string)].sort()[0], max: [...japanClosed.map((r) => r.cells.joined as string)].sort().at(-1) });
  });
  it.each(make().map((e) => [e.name, e] as const))('%s: range filters are inclusive and drop unknowns; text filters are exact', (_, e) => {
    const view = e.query(Q({ filters: { amount: '500..600' }, pageSize: 0 }));
    expect(view.rows.length).toBeGreaterThan(0);
    expect(view.rows.every((r) => typeof r.cells.amount === 'number' && r.cells.amount >= 500 && r.cells.amount <= 600)).toBe(true);
    expect(e.query(Q({ filters: { joined: '..2015-01-31' }, pageSize: 0 })).rows.every((r) => String(r.cells.joined) <= '2015-01-31')).toBe(true);
    expect(e.query(Q({ filters: { city: 'Lon' } })).total).toBe(0);
    expect(e.query(Q({ filters: { city: 'London' } })).total).toBe(withNulls.filter((r) => r.cells.city === 'London').length);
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
  it('carries grouping, expansion and column filters', () => {
    const uk = groupKey(null, 'country', 'United Kingdom');
    const q = Q({ groupBy: ['country', 'status'], expanded: [uk, groupKey(uk, 'status', 'active')], filters: { status: 'active', amount: '10..500', joined: '2020-01-01..' } });
    const p = queryParams(q);
    expect(p.getAll('g')).toEqual(['country', 'status']);
    expect(p.getAll('x')).toEqual(['country:United%20Kingdom', 'country:United%20Kingdom>status:active']);
    expect(p.get('f.amount')).toBe('10..500');
    expect(parseQuery(p, COLUMNS)).toEqual(q);
    expect(parseQuery(new URLSearchParams('g=country&x=*&f.amount.min=10&f.amount.max=&f.city=Zürich&g=nope&g=country'), COLUMNS)).toEqual(Q({ groupBy: ['country'], expanded: 'all', filters: { amount: '10..', city: 'Zürich' } }));
    expect(queryParams(Q({ expanded: 'all' })).toString()).toBe(''); // expansion means nothing without grouping
    expect(toggleExpanded('all', 'b', ['a', 'b', 'c'])).toEqual(['a', 'c']);
    expect(toggleExpanded(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleExpanded(['a', 'b'], 'b')).toEqual(['a']);
    expect(groupKey(null, 'city', 'São Paulo')).toBe('city:S%C3%A3o%20Paulo');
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
