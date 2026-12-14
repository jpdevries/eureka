// The selection column (GRID-58): its header, its checkboxes, their names, and what the element passes when it draws rows.
import { describe, it, expect } from 'vitest';
import { CELL_COLUMNS, COLUMNS, generateRows, withCells } from './data.js';
import { renderRow, renderSelectCell, renderSelectHeader, renderTable } from './render.js';
import { VanillaEngine } from './engine-vanilla.js';
import type { Query, Selection } from './types.js';

const columns = [CELL_COLUMNS[0]!, ...COLUMNS];
const rows = withCells(generateRows(6));
const Q = (p: Partial<Query> = {}): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 0, newTabs: false, details: [], panel: true, ...p });
const select: Selection = { name: 'id', form: 'bulk', context: 'order' };

describe('the selection column', () => {
  it('renders a header without data-column and a labelled checkbox per row, named for the host form', () => {
    expect(renderSelectHeader(select)).toBe('<th scope="col" class="a11y-table__select" data-select="id" data-select-form="bulk" data-select-context="order"><span class="visually-hidden">Select</span></th>');
    expect(renderSelectHeader({ name: 'rows' })).toBe('<th scope="col" class="a11y-table__select" data-select="rows"><span class="visually-hidden">Select</span></th>');
    expect(renderSelectCell(rows[0]!, columns, select, false)).toBe('<td class="a11y-table__select"><label><input type="checkbox" name="id" value="r1" form="bulk"><span class="visually-hidden">Select EXC-0001</span></label></td>');
    expect(renderSelectCell(rows[1]!, columns, select, true)).toContain('value="r2" form="bulk" checked>');
    expect(renderSelectCell(rows[0]!, columns, { name: 'id' }, false)).toContain(`<span class="visually-hidden">Select ${rows[0]!.cells.order}</span>`); // no context: the first drawn column names the row
    expect(renderSelectCell({ id: 'x y', cells: {} }, [], { name: 'id' }, false)).toContain('value="x y"'); expect(renderSelectCell({ id: 'x y', cells: {} }, [], { name: 'id' }, false)).toContain('Select x y'); // nothing names it: the id does
  });
  it('is the first cell of every row; a group row gets an empty one; `selected` says which are checked', () => {
    const table = renderTable({ title: 'T', columns, view: { rows, total: 6, visible: 6, pageCount: 1, page: 1, start: 0 }, query: Q(), count: 6, href: () => '#', select: { ...select, selected: ['r3'] } });
    expect(table).toMatch(/<thead><tr><th scope="col" class="a11y-table__select"[^>]*>.*?<\/th><th scope="col" data-column="order"/);
    expect(table.match(/<tr data-id="r3"><td class="a11y-table__select"><label><input type="checkbox" name="id" value="r3" form="bulk" checked>/)).toBeTruthy();
    expect(table.match(/<tr data-id="r1"><td class="a11y-table__select"><label><input type="checkbox" name="id" value="r1" form="bulk">/)).toBeTruthy();
    expect((table.match(/type="checkbox"/g) ?? []).length).toBe(6);
    const engine = new VanillaEngine(); engine.setData(rows, columns);
    const grouped = engine.query(Q({ groupBy: ['status'] }));
    const g = { control: 'link' as const, query: Q({ groupBy: ['status'] }), groupKeys: grouped.groupKeys ?? [], href: () => '#' };
    const groupRow = renderRow(grouped.rows[0]!, columns, null, 'en-US', g, { select });
    expect(groupRow).toMatch(/^<tr data-id="status:[^"]+" data-group[^>]*><td class="a11y-table__select"><\/td><th scope="row"/);
    // a set the element holds wins over the renderer's list, so rows created later are drawn checked
    expect(renderRow(rows[4]!, columns, null, 'en-US', undefined, { select: { ...select, selected: [] }, selected: new Set(['r5']) })).toContain('value="r5" form="bulk" checked>');
    expect(renderRow(rows[4]!, columns, null, 'en-US', undefined, {})).not.toContain('a11y-table__select');
  });
});
