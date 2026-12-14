// Links in their own tab: a per-row target under the grid's own-tab setting or the column's own, the checkbox that
// carries the setting through the URL with a configurable default, and what the link says about itself.
import { describe, it, expect } from 'vitest';
import { COLUMNS, generateRows, linkTarget, opensOwnTab, parseQuery, queryParams } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { OWN_TAB_TEXT, cellContent, linkTo, offersOwnTab, renderCell, renderFilterForm, renderHeaderCell, renderPagination, renderTable } from './render.js';
import type { Column, Query, Row } from './types.js';

const order: Column = { id: 'order', label: 'Order', type: 'link', sortable: true };
const always: Column = { ...order, id: 'invoice', label: 'Invoice', newTab: true };
const fresh: Column = { ...order, id: 'receipt', label: 'Receipt', newTab: 'blank' };
const never: Column = { ...order, id: 'customer', label: 'Customer', newTab: false };
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
const row: Row = { id: 'r12', cells: { order: 'EXC-0012', invoice: 'INV-9', customer: 'Ada', receipt: 'R-1' }, links: { order: '/orders/12/', invoice: '/invoices/9/', customer: '/customers/ada/', receipt: '/receipts/1/?print=1&copy=2' } };

describe('the own-tab setting in the URL', () => {
  it('reads tabs=1 and tabs=0 (the last one wins, as a form sends them), else the host default', () => {
    expect(parseQuery(new URLSearchParams('tabs=1'), COLUMNS).newTabs).toBe(true);
    expect(parseQuery(new URLSearchParams('tabs=0&tabs=1'), COLUMNS).newTabs).toBe(true);
    expect(parseQuery(new URLSearchParams('tabs=0'), COLUMNS, { newTabs: true }).newTabs).toBe(false);
    expect(parseQuery(new URLSearchParams(''), COLUMNS).newTabs).toBe(false);
    expect(parseQuery(new URLSearchParams(''), COLUMNS, { newTabs: true }).newTabs).toBe(true);
    expect(parseQuery(new URLSearchParams('orders.tabs=1'), COLUMNS, { name: 'orders' }).newTabs).toBe(true);
  });
  it('writes tabs only when it differs from the default, prefixed for a named grid', () => {
    expect(queryParams(Q({ newTabs: true })).get('tabs')).toBe('1');
    expect(queryParams(Q({ newTabs: false })).has('tabs')).toBe(false);
    expect(queryParams(Q({ newTabs: true }), undefined, undefined, { newTabs: true }).has('tabs')).toBe(false);
    expect(queryParams(Q({ newTabs: false }), undefined, undefined, { newTabs: true }).get('tabs')).toBe('0');
    expect(queryParams(Q({ newTabs: true }), undefined, 'orders').get('orders.tabs')).toBe('1');
    expect(linkTo('/p', Q({ newTabs: false }), { page: 2 }, undefined, undefined, { newTabs: true })).toBe('/p?page=2&tabs=0');
  });
});

describe('link targets', () => {
  it('name the destination itself, underscored, so a row that changes identity between fetches cannot steal a tab; or _blank', () => {
    expect(linkTarget(order, '/orders/12/')).toBe('_/orders/12/');
    expect(linkTarget(always, 'https://example.com/invoices/9/?print=1')).toBe('_https://example.com/invoices/9/?print=1');
    expect(linkTarget(fresh, '/receipts/1/')).toBe('_blank');
    expect(opensOwnTab(order, false)).toBe(false); expect(opensOwnTab(order, true)).toBe(true);
    expect(opensOwnTab(always, false)).toBe(true); expect(opensOwnTab(never, true)).toBe(false); expect(opensOwnTab(fresh, false)).toBe(true); // the column's own setting wins
  });
  it('a link that opens its own tab carries the target and says so; the column setting is in the header', () => {
    expect(cellContent(row, order)).toBe('<a href="/orders/12/">EXC-0012</a>');
    expect(cellContent(row, order, 'en-US', [], { newTabs: true, name: 'orders' })).toBe(`<a href="/orders/12/" target="_/orders/12/">EXC-0012<span class="visually-hidden">${OWN_TAB_TEXT}</span></a>`);
    expect(renderCell(row, always)).toContain('target="_/invoices/9/"');
    expect(renderCell(row, fresh)).toContain('href="/receipts/1/?print=1&amp;copy=2" target="_blank"');
    expect(renderCell(row, fresh)).toContain('<span class="visually-hidden"> (opens in a new tab)</span>'); // a fresh tab each time, and the link says so
    expect(renderCell(row, always)).toContain('<span class="visually-hidden"> (opens in its own tab)</span>');
    expect(renderCell(row, never, 'en-US', [], { newTabs: true })).not.toContain('target=');
    expect(renderHeaderCell(always, Q({}), () => '#')).toContain('data-type="link" data-sortable data-new-tab="true"');
    expect(renderHeaderCell(fresh, Q({}), () => '#')).toContain('data-new-tab="blank"');
    expect(renderHeaderCell(never, Q({}), () => '#')).toContain('data-new-tab="false"');
    expect(renderHeaderCell(order, Q({}), () => '#')).not.toContain('data-new-tab');
  });
  it('renderTable passes the setting and the grid name to every row', () => {
    const e = new VanillaEngine(); const rows = generateRows(3).map((r, i) => ({ ...r, cells: { ...r.cells, order: `O${i}` }, links: { order: `/o/${i}/` } }));
    const columns = [order, ...COLUMNS]; e.setData(rows, columns);
    const html = renderTable({ title: 'T', columns, view: e.query(Q({ newTabs: true })), query: Q({ newTabs: true }), count: 3, href: () => '#', name: 'orders' });
    expect(html.match(/target="_\/o\/\d\/"/g)).toHaveLength(3);
    expect(renderTable({ title: 'T', columns, view: e.query(Q({})), query: Q({}), count: 3, href: () => '#' })).not.toContain('target=');
  });
});

describe('the checkbox', () => {
  const view = { rows: [], total: 0, visible: 0, pageCount: 1, page: 1, start: 0 };
  it('is offered when a link column follows the setting, with a hidden 0 so unchecking is sent, and reflects the state', () => {
    expect(offersOwnTab([order])).toBe(true); expect(offersOwnTab([always, never])).toBe(false); expect(offersOwnTab(COLUMNS)).toBe(false);
    const form = renderFilterForm(Q({ newTabs: true }), '/p', undefined, { columns: [order, ...COLUMNS], view, href: () => '#', name: 'orders' });
    expect(form).toContain('<p class="a11y-table__tabs"><input type="hidden" name="orders.tabs" value="0"><input type="checkbox" id="orders-tabs" name="orders.tabs" value="1" checked> <label for="orders-tabs">Open links in their own tab</label></p>');
    expect(form).not.toContain('type="hidden" name="orders.tabs" value="1"'); // the checkbox carries it, not a hidden field
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [order], view, href: () => '#' })).toContain('value="1"> <label');
    expect(renderFilterForm(Q({}), '/p', undefined, { columns: [always], view, href: () => '#' })).not.toContain('a11y-table__tabs');
  });
  it('the other forms carry the setting as a hidden field only when it differs from the default', () => {
    const nav = renderPagination(view, Q({ newTabs: true }), () => '#', '/p');
    expect(nav).toContain('<input type="hidden" name="tabs" value="1">');
    expect(renderPagination(view, Q({ newTabs: true }), () => '#', '/p', undefined, undefined, { newTabs: true })).not.toContain('name="tabs"');
    expect(renderPagination(view, Q({ newTabs: false }), () => '#', '/p', undefined, undefined, { newTabs: true })).toContain('<input type="hidden" name="tabs" value="0">');
  });
});
