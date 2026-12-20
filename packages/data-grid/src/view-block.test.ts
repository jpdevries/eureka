// The view block (GRID-26a): the first view as JSON for the element to hydrate from without a fetch.
import { describe, it, expect } from 'vitest';
import { renderViewBlock } from './render.js';
import type { View } from './types.js';

const view: View = { rows: [{ id: 'r1', cells: { name: '<b>' } }], total: 3, visible: 3, pageCount: 1, page: 1, start: 0, facets: { country: { kind: 'values', values: [['FR', 2]] } } };

describe('renderViewBlock', () => {
  it('writes the counts and facets without the rows, and the rows and count when asked, with < escaped', () => {
    const block = renderViewBlock(view);
    expect(block.startsWith('<script type="application/json" data-view>')).toBe(true);
    expect(JSON.parse(block.slice(block.indexOf('>') + 1, -'</script>'.length))).toEqual({ total: 3, visible: 3, pageCount: 1, page: 1, start: 0, facets: view.facets });
    const full = renderViewBlock(view, { rows: true, count: 10 });
    expect(full).not.toContain('<b>');
    expect(JSON.parse(full.slice(full.indexOf('>') + 1, -'</script>'.length))).toEqual({ ...view, count: 10 });
  });
});
