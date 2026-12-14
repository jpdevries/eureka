// The filter panel (GRID-27): the `panel` parameter, the toggle, the head that hides.
import { describe, it, expect } from 'vitest';
import { COLUMNS, parseQuery, queryParams } from './data.js';
import { renderPanel, renderPanelToggle } from './render.js';
import type { Query } from './types.js';

const Q = (p: Partial<Query> = {}): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
const href = (p: Partial<Query>) => { const s = queryParams(Q(p)).toString(); return s ? `/p?${s}` : '/p'; };

describe('the panel parameter', () => {
  it('is open unless the URL says panel=0, and only a collapsed panel is written', () => {
    expect(parseQuery(new URLSearchParams(''), COLUMNS).panel).toBe(true);
    expect(parseQuery(new URLSearchParams('panel=1'), COLUMNS).panel).toBe(true);
    expect(parseQuery(new URLSearchParams('panel=0'), COLUMNS).panel).toBe(false);
    expect(parseQuery(new URLSearchParams('orders.panel=0'), COLUMNS, { name: 'orders' }).panel).toBe(false);
    expect(queryParams(Q()).has('panel')).toBe(false);
    expect(queryParams(Q({ panel: false })).get('panel')).toBe('0');
    expect(queryParams(Q({ panel: false }), undefined, 'orders').get('orders.panel')).toBe('0');
  });
});

describe('the toggle and the head', () => {
  it('renders a link toggle naming the head, and the head hidden while collapsed', () => {
    expect(renderPanelToggle(Q(), href)).toBe('<a href="/p?panel=0" rel="nofollow" class="a11y-table__paneltoggle" aria-expanded="true" aria-controls="a11y-table-panel">Filters</a>');
    expect(renderPanelToggle(Q({ panel: false }), href)).toBe('<a href="/p" rel="nofollow" class="a11y-table__paneltoggle" aria-expanded="false" aria-controls="a11y-table-panel">Filters</a>');
    expect(renderPanelToggle(Q(), href, 'orders', 'button')).toBe('<button type="button" data-panel class="a11y-table__paneltoggle" aria-expanded="true" aria-controls="orders-panel">Filters</button>');
    expect(renderPanel(Q(), '<form></form>', { href })).toBe('<p class="a11y-table__panelbar"><a href="/p?panel=0" rel="nofollow" class="a11y-table__paneltoggle" aria-expanded="true" aria-controls="a11y-table-panel">Filters</a></p>\n<div class="a11y-table__head" id="a11y-table-panel"><form></form></div>');
    expect(renderPanel(Q({ panel: false }), '<form></form>', { href, name: 'orders' })).toContain('<div class="a11y-table__head" id="orders-panel" hidden><form></form></div>');
  });
});
