// Detail rows (GRID-59): the `d` parameter, the toggle in the first data cell, the detail row under an open row.
import { describe, it, expect } from 'vitest';
import { CELL_COLUMNS, COLUMNS, detailId, generateRows, parseQuery, queryParams, toggleDetail, withCells } from './data.js';
import { renderDisclose, renderDetailRow, renderRow, renderTable } from './render.js';
import type { Query, Row } from './types.js';

const columns = [CELL_COLUMNS[0]!, ...COLUMNS];
const rows: Row[] = withCells(generateRows(4)).map((r, i) => (i === 3 ? r : { ...r, detail: `<p>About <b>${r.id}</b></p>` })); // r4 has no detail
const Q = (p: Partial<Query> = {}): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
const view = { rows, total: 4, visible: 4, pageCount: 1, page: 1, start: 0 };

describe('the d parameter', () => {
  it('reads and writes the shown details, toggles one, and names the detail row', () => {
    expect(parseQuery(new URLSearchParams('d=r1&d=r3&d=&d=r1'), columns).details).toEqual(['r1', 'r3']);
    expect(parseQuery(new URLSearchParams(''), columns).details).toEqual([]);
    expect(queryParams(Q({ details: ['r1', 'r3'] })).getAll('d')).toEqual(['r1', 'r3']);
    expect(queryParams(Q()).has('d')).toBe(false);
    expect(queryParams(Q({ details: ['r1'] }), undefined, 'orders').toString()).toBe('orders.d=r1');
    expect(toggleDetail(['r1'], 'r2')).toEqual(['r1', 'r2']); expect(toggleDetail(['r1', 'r2'], 'r1')).toEqual(['r2']);
    expect(detailId('r12')).toBe('a11y-table-d-r12'); expect(detailId('r12', 'orders')).toBe('orders-d-r12'); expect(detailId('a b/c')).toBe('a11y-table-d-a_20_b_2f_c');
  });
});

describe('the toggle and the detail row', () => {
  it('puts a link or button toggle first in the first data cell of a row with a detail, named after the row', () => {
    const o = { disclose: { control: 'link' as const, query: Q({ details: ['r2'] }), href: (p: Partial<Query>) => `/p?${queryParams(Q(p))}`, span: 9, context: 'order' } };
    expect(renderDisclose(rows[0]!, columns, 'en-US', o)).toBe('<a href="/p?d=r2&amp;d=r1" rel="nofollow" class="a11y-table__disclose" aria-expanded="false" aria-controls="a11y-table-d-r1"><span class="visually-hidden">Details for EXC-0001</span></a>');
    expect(renderDisclose(rows[1]!, columns, 'en-US', { ...o, disclose: { ...o.disclose, control: 'button' } })).toBe('<button type="button" data-detail="r2" class="a11y-table__disclose" aria-expanded="true" aria-controls="a11y-table-d-r2"><span class="visually-hidden">Details for EXC-0002</span></button>');
    expect(renderDisclose(rows[3]!, columns, 'en-US', o)).toBe(''); // no detail
    expect(renderDisclose(rows[0]!, columns, 'en-US', {})).toBe(''); // no disclosure wanted
    expect(renderDisclose(rows[0]!, columns, 'en-US', { ...o, disclose: { ...o.disclose, context: undefined } })).toContain('Details for EXC-0001'); // the first drawn column names it
    const tr = renderRow(rows[0]!, columns, null, 'en-US', undefined, o);
    expect(tr).toMatch(/^<tr data-id="r1"><td data-column="order"><a href="[^"]+" rel="nofollow" class="a11y-table__disclose"[^>]*>.*?<\/a><a href="\/orders\/exc-0001\/">EXC-0001<\/a><\/td>/);
    expect(renderRow(rows[3]!, columns, null, 'en-US', undefined, o)).not.toContain('a11y-table__disclose');
    expect(renderDetailRow(rows[1]!, { ...o, name: 'orders' })).toBe('<tr class="a11y-table__detail" id="orders-d-r2" data-detail-of="r2"><td colspan="9"><p>About <b>r2</b></p></td></tr>');
  });
  it('renderTable writes the detail row right after an open row, spanning the drawn and selection columns, and the context on the table', () => {
    const html = renderTable({ title: 'T', columns, view, query: Q({ details: ['r2', 'r4'] }), count: 4, href: () => '#', select: { name: 'id' }, detail: { context: 'order' } });
    expect(html).toContain('<table class="a11y-table__table" data-detail-context="order">');
    expect(html).toMatch(/<tr data-id="r2">.*?<\/tr>\n<tr class="a11y-table__detail" id="a11y-table-d-r2" data-detail-of="r2"><td colspan="10"><p>About <b>r2<\/b><\/p><\/td><\/tr>\n<tr data-id="r3">/s);
    expect((html.match(/a11y-table__detail"/g) ?? []).length).toBe(1); // r4 has no detail: nothing for its d
    expect((html.match(/a11y-table__disclose/g) ?? []).length).toBe(3);
    expect(html).toContain('aria-expanded="true" aria-controls="a11y-table-d-r2"');
    const plain = renderTable({ title: 'T', columns, view: { ...view, rows: rows.map(({ detail: _d, ...r }) => r) }, query: Q(), count: 4, href: () => '#' });
    expect(plain).not.toContain('a11y-table__disclose'); expect(plain).not.toContain('data-detail-context');
  });
});
