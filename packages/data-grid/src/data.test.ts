// The request a `src` endpoint gets for a query: every value of a repeated parameter, over the endpoint's own.
import { describe, it, expect } from 'vitest';
import { srcUrl } from './data.js';
import type { Query } from './types.js';

const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
const BASE = 'http://host.test/grid/';

describe('srcUrl', () => {
  it('keeps every value of a repeated parameter: two group levels, two expanded groups, two open details', () => {
    const url = srcUrl('/rows.json?n=300000', Q({ groupBy: ['country', 'city'], expanded: ['country:Brazil', 'country:Japan'], details: ['r1', 'r2'], facets: true }), BASE);
    const p = url.searchParams;
    expect(p.getAll('g')).toEqual(['country', 'city']);
    expect(p.getAll('x')).toEqual(['country:Brazil', 'country:Japan']);
    expect(p.getAll('d')).toEqual(['r1', 'r2']);
    expect(p.get('n')).toBe('300000'); // the endpoint's own parameter stays
    expect(p.get('facets')).toBe('1');
    expect(url.origin + url.pathname).toBe('http://host.test/rows.json');
  });

  it('replaces a parameter the endpoint already carries, instead of doubling it, and leaves the rest of its parameters alone', () => {
    const url = srcUrl('/rows.json?n=300000&g=country&sort=amount&dir=descending&q=old', Q({ groupBy: ['country', 'city'], sort: { id: 'amount', dir: 'ascending' }, page: 3 }), BASE);
    const p = url.searchParams;
    expect(p.getAll('g')).toEqual(['country', 'city']);
    expect(p.getAll('sort')).toEqual(['amount']); expect(p.get('dir')).toBe('ascending');
    expect(p.get('page')).toBe('3');
    expect(p.get('q')).toBe('old'); // not named by the query (its filter is empty), so the endpoint's own value stands, as before
    expect(p.get('n')).toBe('300000');
  });

  it('a query with nothing to say asks the endpoint as it is', () => {
    expect(srcUrl('/rows.json?n=2000', Q({}), BASE).search).toBe('?n=2000');
  });
});
