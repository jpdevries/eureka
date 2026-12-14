// A redacted column is display-only: the raw value is the server's alone. These tests plant a sentinel in the raw
// values and check that no query, facet, aggregate, render or serialisation lets it out, in either engine.
import { describe, it, expect } from 'vitest';
import { COLUMNS, generateRows, normalizeColumn, parseQuery, redactRows } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { renderCell, renderFacetControls, renderGroupControls, renderHeaderCell, renderTable } from './render.js';
import type { Column, Engine, Query, Row, View } from './types.js';

const RAW = 'SENTINEL-9f3a';
// every flag set, on purpose: the type must win over all of them
const ACCOUNT: Column = { id: 'account', label: 'Account', type: 'redacted', sortable: true, editable: true, groupable: true, aggregate: 'uniqueCount', facet: 'values' };
const columns: Column[] = [...COLUMNS, ACCOUNT];
// the server's rows: the raw value in `cells`, the text it shows in `display`
const rows: Row[] = generateRows(200).map((r, i) => ({ ...r, cells: { ...r.cells, account: `${RAW}-${i + 1}` }, display: { account: `Ending ${String(i).padStart(4, '0')}` } }));
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
function make(): Engine[] { const v = new VanillaEngine(), t = new TanStackEngine(); v.setData(rows, columns); t.setData(rows, columns); return [v, t]; }
const shape = (v: View) => ({ ids: v.rows.map((r) => r.id), groups: v.rows.filter((r) => r.group).map((r) => r.group!.key), total: v.total, visible: v.visible, facets: v.facets && Object.keys(v.facets).sort() });
const engines = make().map((e) => [e.name, e] as const);

describe('a redacted column', () => {
  it.each(engines)('%s: the text filter never matches the raw value', (_, e) => {
    expect(e.query(Q({ filter: 'SENTINEL' })).total).toBe(0);
    expect(e.query(Q({ filter: `${RAW}-7`.toLowerCase() })).total).toBe(0);
    expect(e.query(Q({ filter: 'ending' })).total).toBe(0); // nor the display text: it is not data
    expect(e.query(Q({ filter: 'london' })).total).toBeGreaterThan(0); // the other columns still search
  });

  it.each(engines)('%s: sort, group-by and field filters on it are ignored', (_, e) => {
    const plain = shape(e.query(Q({ pageSize: 0 })));
    for (const dir of ['ascending', 'descending'] as const) expect(shape(e.query(Q({ sort: { id: 'account', dir }, pageSize: 0 })))).toEqual(plain);
    expect(shape(e.query(Q({ groupBy: ['account'], expanded: 'all', pageSize: 0 })))).toEqual(plain);
    expect(shape(e.query(Q({ groupBy: ['country', 'account'], expanded: 'all', pageSize: 0 })))).toEqual(shape(e.query(Q({ groupBy: ['country'], expanded: 'all', pageSize: 0 }))));
    expect(shape(e.query(Q({ filters: { account: `${RAW}-1` }, pageSize: 0 })))).toEqual(plain);
  });

  it.each(engines)('%s: facets and aggregates leave it out, and an update to it is refused', (_, e) => {
    const facets = e.query(Q({ facets: true })).facets!;
    expect(Object.keys(facets)).not.toContain('account');
    expect(JSON.stringify(facets)).not.toContain(RAW);
    const grouped = e.query(Q({ groupBy: ['country'], expanded: [], pageSize: 0 }));
    expect(grouped.rows.length).toBeGreaterThan(0);
    for (const r of grouped.rows) expect('account' in r.cells).toBe(false);
    expect(JSON.stringify(grouped.rows)).not.toContain(RAW);
    e.update('r1', 'account', 'changed');
    expect(e.query(Q({ filter: 'changed' })).total).toBe(0);
    expect(rows[0]!.cells.account).toBe(`${RAW}-1`);
  });

  it('the two engines agree', () => {
    const [v, t] = make();
    const queries = [
      Q({ sort: { id: 'account', dir: 'descending' } }),
      Q({ groupBy: ['account'], expanded: 'all' }),
      Q({ filters: { account: 'x' }, filter: 'sentinel', facets: true }),
      Q({ groupBy: ['status', 'account'], expanded: 'all', facets: true, pageSize: 0 })
    ];
    for (const q of queries) expect(shape(t!.query(q))).toEqual(shape(v!.query(q)));
  });

  it('the protocol drops sort=, g= and f.<col>= for it, whatever the column says', () => {
    expect(parseQuery(new URLSearchParams('sort=account&dir=descending&g=account&g=country&f.account=x&f.status=active'), columns)).toEqual(Q({ groupBy: ['country'], filters: { status: 'active' } }));
    expect(normalizeColumn(ACCOUNT)).toEqual({ id: 'account', label: 'Account', type: 'redacted', sortable: false, editable: false, groupable: false });
    expect(normalizeColumn(COLUMNS[0]!)).toBe(COLUMNS[0]);
  });

  it('renders the display text only: no sort control, no data-value, no control offers the column', () => {
    const q = Q({});
    const th = renderHeaderCell(ACCOUNT, q, () => '#');
    expect(th).toContain('data-type="redacted"');
    expect(th).toContain('>Account</th>');
    expect(th).not.toMatch(/<a |<button|data-sortable|data-editable|data-groupable|data-aggregate|data-facet/);
    expect(renderHeaderCell(ACCOUNT, Q({ sort: { id: 'account', dir: 'ascending' } }), () => '#', 'button')).not.toMatch(/aria-sort|<button/);
    expect(renderCell(rows[0]!, ACCOUNT)).toBe('<td data-column="account">Ending 0000</td>');
    expect(renderCell({ id: 'x', cells: { account: RAW } }, ACCOUNT)).toBe('<td data-column="account"></td>'); // no display text: nothing, never the value
    expect(renderGroupControls(q, columns)).not.toContain('account');
    expect(renderFacetControls(q, columns, undefined)).not.toContain('account');
    const [v] = make();
    const gq = Q({ groupBy: ['country'], expanded: 'all', pageSize: 0 });
    const html = renderTable({ title: 'Customers', columns, view: v!.query(gq), query: gq, count: rows.length, href: () => '#' });
    expect(html).not.toContain(RAW);
    expect(html).toContain('Ending 0000');
    expect(html).not.toMatch(/data-column="account"[^>]*data-value/);
  });

  it('serialised rows carry the display text and never the value', () => {
    const json = JSON.stringify(redactRows(rows, columns));
    expect(json).not.toContain(RAW);
    expect(json).toContain('"display":{"account":"Ending 0000"}');
    expect(JSON.stringify(redactRows(rows, COLUMNS))).toContain(RAW); // nothing redacted: a host's own columns are its business
    expect(redactRows(rows, COLUMNS)).toBe(rows);
  });
});
