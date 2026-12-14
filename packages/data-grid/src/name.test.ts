// A named grid keeps its query parameters and control ids apart from any other grid on the page, and the stylesheet
// touches nothing outside the grid.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COLUMNS, generateRows, idPrefix, isQueryParam, paramName, parseQuery, queryParams } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { linkTo, renderFacetControls, renderFilterForm, renderGroupControls, renderPagination } from './render.js';
import type { Query } from './types.js';

const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
const url = new URLSearchParams('customers.sort=amount&customers.dir=descending&customers.q=ada&customers.f.status=active&orders.sort=name&orders.page=3&theme=dark&q=unrelated');

describe('the query protocol with a name', () => {
  it('reads only its own parameters', () => {
    const q = parseQuery(url, COLUMNS, { name: 'customers' });
    expect(q.sort).toEqual({ id: 'amount', dir: 'descending' });
    expect(q.filter).toBe('ada');
    expect(q.filters).toEqual({ status: 'active' });
    expect(q.page).toBe(1);
    const o = parseQuery(url, COLUMNS, { name: 'orders' });
    expect(o.sort).toEqual({ id: 'name', dir: 'ascending' });
    expect(o.page).toBe(3);
    expect(o.filter).toBe('');
    // an unnamed grid still reads the bare keys and ignores the prefixed ones
    expect(parseQuery(url, COLUMNS).filter).toBe('unrelated');
    expect(parseQuery(url, COLUMNS).sort).toBeNull();
  });

  it('writes prefixed parameters and leaves every other parameter alone', () => {
    const q = parseQuery(url, COLUMNS, { name: 'customers' });
    const out = queryParams({ ...q, filter: 'grace', page: 2 }, url, 'customers');
    expect(out.get('customers.q')).toBe('grace');
    expect(out.get('customers.page')).toBe('2');
    expect(out.get('customers.f.status')).toBe('active');
    expect(out.get('orders.sort')).toBe('name');
    expect(out.get('orders.page')).toBe('3');
    expect(out.get('theme')).toBe('dark');
    expect(out.get('q')).toBe('unrelated');
    expect(isQueryParam('customers.f.status', 'customers')).toBe(true);
    expect(isQueryParam('orders.sort', 'customers')).toBe(false);
    expect(isQueryParam('customers.sort')).toBe(false);
    expect(paramName('g', 'orders')).toBe('orders.g');
    expect(idPrefix('orders')).toBe('orders-');
    expect(idPrefix()).toBe('a11y-table-');
  });

  it('links keep the other grid where it was', () => {
    const q = parseQuery(url, COLUMNS, { name: 'orders' });
    const keep = new URLSearchParams([...url].filter(([k]) => !isQueryParam(k, 'orders')));
    const href = linkTo('/two/', q, { sort: { id: 'amount', dir: 'ascending' }, page: 1 }, keep, 'orders');
    const p = new URL(href, 'http://x').searchParams;
    expect(p.get('orders.sort')).toBe('amount');
    expect(p.get('orders.page')).toBeNull();
    expect(p.get('customers.sort')).toBe('amount');
    expect(p.get('customers.q')).toBe('ada');
  });
});

describe('controls with a name', () => {
  const e = new VanillaEngine(); e.setData(generateRows(60), COLUMNS);
  const query = Q({ groupBy: ['country'], facets: true, sort: { id: 'amount', dir: 'ascending' } });
  const view = e.query(query);
  const href = () => '#';

  it('prefix their ids and field names, so two grids label their own controls', () => {
    const form = renderFilterForm(query, '/two/', undefined, { columns: COLUMNS, view, href, facets: true, name: 'orders' });
    const nav = renderPagination(view, query, href, '/two/', undefined, 'orders');
    expect(form).toContain('role="search" aria-label="orders filter"'); // landmarks stay unique with two grids
    expect(nav).toContain('aria-label="orders pagination"');
    expect(form).toContain('<label for="orders-filter">');
    expect(form).toContain('id="orders-filter" name="orders.q"');
    expect(form).toContain('id="orders-g1" name="orders.g"');
    expect(form).toContain('id="orders-f-status" name="orders.f.status"');
    expect(form).toContain('name="orders.f.amount.min"');
    expect(form).not.toMatch(/ name="(q|g|f\.[a-z.]+|size)"/);
    expect(form).toContain('type="hidden" name="orders.sort" value="amount"'); // the sort travels as a hidden field, prefixed
    expect(form).not.toContain('type="hidden" name="orders.g"'); // grouping is a live control of this form, not a hidden field
    expect(nav).toContain('<label for="orders-size">');
    expect(nav).toContain('id="orders-size" name="orders.size"');
    expect(renderGroupControls(query, COLUMNS, 'button', undefined, 'orders')).toContain('id="orders-g2"');
    expect(renderFacetControls(query, COLUMNS, view.facets, 'en-US', 'orders')).toContain('id="orders-f-country"');
  });

  it('keep the unprefixed ids and names without a name', () => {
    const form = renderFilterForm(query, '/', undefined, { columns: COLUMNS, view, href, facets: true });
    expect(form).toContain('id="a11y-table-filter" name="q"');
    expect(form).toContain('id="a11y-table-g1" name="g"');
    expect(form).toContain('id="a11y-table-f-status" name="f.status"');
  });
});

describe('the stylesheet', () => {
  const css = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'a11y-table.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''); // comments may mention anything
  const selectors = css.split('}').map((block) => block.split('{')[0]!.trim()).filter(Boolean);

  it('styles the grid only: no body, html or :root rules, no demo classes, no color-scheme', () => {
    const outside = selectors.filter((sel) => /(^|[\s,])(body|html|:root)(\b|$)/.test(sel) || sel.includes('.demo'));
    expect(outside).toEqual([]);
    expect(css).not.toContain('color-scheme');
    expect(css).not.toContain('prefers-color-scheme');
  });

  it('declares its tokens on the grid roots with host overrides winning', () => {
    expect(css).toContain(':where(a11y-table, .a11y-table, .a11y-table--frame, .a11y-table--panel)');
    for (const t of ['border', 'head', 'stripe', 'focus', 'selected']) expect(css).toContain(`--_a11y-${t}: var(--a11y-table-${t}, light-dark(`);
    expect(css).toContain('font-family: var(--a11y-table-font, inherit)');
    expect(css).not.toMatch(/var\(--a11y-table-(border|head|stripe|focus|selected)\)/); // rules read the private tokens
  });

  it('reads the layout tokens with their defaults and draws no padding or focus ring outside them', () => {
    for (const [t, dflt] of [['cell-padding-block', '.35rem'], ['cell-padding-inline', '.6rem'], ['radius', '0'], ['focus-width', '2px'], ['focus-offset', '2px'], ['line-height', '1.4']]) expect(css).toContain(`var(--a11y-table-${t}, ${dflt})`);
    const rules = css.replace(/:where\(a11y-table, \.a11y-table, \.a11y-table--frame\) \{[^}]*\}/, ''); // everything but the token block
    expect(css.match(/padding: var\(--_a11y-pad-b\) var\(--_a11y-pad-i\)/g)).toHaveLength(2); // the cells and the edit field
    expect(rules).not.toMatch(/calc\(\.\d+rem/); // the group indentation starts from the cell padding token
    expect(rules).not.toMatch(/outline(-offset)?: -?\d/); // so does every focus ring
    expect(rules).not.toMatch(/border: \d+px solid var\(--_a11y-focus\)/); // and the edit field's border
  });
});
