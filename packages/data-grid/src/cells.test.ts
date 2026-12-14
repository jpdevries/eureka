// Typed cells: a datetime in its column's zone, a link whose text is the value, and actions as forms. The render
// functions, the parser and both engines treat them alike.
import { describe, it, expect } from 'vitest';
import { CELL_COLUMNS, COLUMNS, formatCell, formatCellFull, generateRows, isTimeZone, normalizeColumn, parseCell, toInstant, toWallTime, withCells, zoneOffset } from './data.js';
import { VanillaEngine, matchesColumnFilter } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { renderCell, renderFacetControls, renderHeaderCell, renderRow, rowContext } from './render.js';
import type { Column, Query, Row } from './types.js';

const LA = 'America/Los_Angeles';
const when: Column = { id: 'when', label: 'When', type: 'datetime', sortable: true, facet: 'range', timeZone: LA };
const order: Column = { id: 'order', label: 'Order', type: 'link', sortable: true, editable: true };
const act: Column = { id: 'act', label: 'Actions', type: 'actions', sortable: true, editable: true, groupable: true, aggregate: 'count', facet: 'values', context: 'order' };
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 0, newTabs: false, details: [], panel: true, ...p });
const row: Row = { id: 'r1', cells: { order: 'EXC-0004', when: '2026-03-02T07:30:00.000Z', act: null, name: 'Ada' }, links: { order: '/orders/exc-0004/' }, actions: { act: [{ label: 'Resolve', action: '/act', method: 'post', fields: { id: 'r1', do: 'resolve' } }, { label: 'Open', action: '/orders/exc-0004/', method: 'get' }] } };

describe('time zones through Intl', () => {
  it('offsets, wall-clock times and instants, across a DST change', () => {
    expect(zoneOffset(LA, Date.UTC(2026, 0, 15))).toBe(-8 * 3600000);
    expect(zoneOffset(LA, Date.UTC(2026, 6, 15))).toBe(-7 * 3600000);
    expect(zoneOffset('Asia/Kolkata', Date.UTC(2026, 0, 15))).toBe(5.5 * 3600000);
    expect(zoneOffset('UTC', 0)).toBe(0);
    expect(zoneOffset('Not/AZone', 0)).toBe(0); expect(isTimeZone('Not/AZone')).toBe(false); expect(isTimeZone(LA)).toBe(true);
    expect(new Date(toInstant('2026-03-01T23:30', LA)).toISOString()).toBe('2026-03-02T07:30:00.000Z'); // PST
    expect(new Date(toInstant('2026-07-01T23:30', LA)).toISOString()).toBe('2026-07-02T06:30:00.000Z'); // PDT
    expect(new Date(toInstant('2026-03-08T03:30', LA)).toISOString()).toBe('2026-03-08T10:30:00.000Z'); // the hour after the spring-forward gap
    expect(new Date(toInstant('2026-03-01', LA)).toISOString()).toBe('2026-03-01T08:00:00.000Z'); // a day starts at midnight in the zone
    expect(new Date(toInstant('2026-03-01', LA, true)).toISOString()).toBe('2026-03-02T07:59:59.999Z'); // and, as an upper bound, includes the day
    expect(new Date(toInstant('2026-03-01T10:00:00+02:00', LA)).toISOString()).toBe('2026-03-01T08:00:00.000Z'); // an offset wins over the zone
    expect(Number.isNaN(toInstant('soon', LA))).toBe(true);
    expect(toWallTime('2026-03-02T07:30:00.000Z', LA)).toBe('2026-03-01T23:30');
    expect(toWallTime('2026-03-02T07:30:00.000Z', 'Asia/Tokyo')).toBe('2026-03-02T16:30');
    expect(toWallTime(null, LA)).toBe(''); expect(toWallTime('nope', LA)).toBe('');
  });
});

describe('a datetime column', () => {
  it('formats in its zone with the zone name, defaults to UTC, and survives a bad zone', () => {
    expect(formatCell(when, '2026-03-02T07:30:00.000Z')).toBe('Mar 1, 2026, 11:30 PM PST');
    expect(formatCell(when, '2026-07-02T06:30:00.000Z')).toBe('Jul 1, 2026, 11:30 PM PDT');
    expect(formatCell({ ...when, timeZone: 'Asia/Tokyo' }, '2026-03-02T07:30:00.000Z', 'ja-JP')).toBe('2026年3月2日 16:30 JST');
    expect(normalizeColumn({ ...when, timeZone: undefined }).timeZone).toBe('UTC');
    expect(formatCell(normalizeColumn({ ...when, timeZone: undefined }), '2026-03-02T07:30:00.000Z')).toBe('Mar 2, 2026, 7:30 AM UTC');
    expect(formatCell({ ...when, timeZone: 'Not/AZone' }, '2026-03-02T07:30:00.000Z')).toBe('Mar 2, 2026, 7:30 AM UTC');
    expect(formatCell(when, 'garbage')).toBe('garbage'); expect(formatCell(when, null)).toBe('');
  });
  it('shows a column `format` as the visible text and keeps the full form in the cell (GRID-51a)', () => {
    const short: Column = { ...when, format: { dateStyle: 'medium' } };
    const v = '2026-03-02T07:30:00.000Z';
    expect(formatCell(short, v)).toBe('Mar 1, 2026'); // the zone's day, not the viewer's
    expect(formatCellFull(short, v)).toBe('Mar 1, 2026, 11:30 PM PST');
    expect(formatCellFull(when, v)).toBe(formatCell(when, v));
    expect(formatCell({ ...short, format: { weekday: 'long' } }, v, 'fr-FR')).toBe('dimanche');
    expect(formatCell({ ...short, format: { dateStyle: 'nope' } as Intl.DateTimeFormatOptions }, v)).toBe(v); // bad options: the value's own text
    expect(formatCell({ id: 'd', label: 'D', type: 'date', sortable: true, format: { month: 'short', year: 'numeric' } }, '2026-03-02')).toBe('Mar 2026');
    expect(normalizeColumn({ ...order, format: { dateStyle: 'short' } }).format).toBeUndefined(); // only a date has a date format
    const th = renderHeaderCell(short, { filters: {}, groupBy: [], expanded: [], page: 1, pageSize: 25, details: [], newTabs: false, panel: true } as Query, () => '#');
    expect(th).toContain(' data-format="{&quot;dateStyle&quot;:&quot;medium&quot;}"');
    expect(th).toContain(' data-time-zone="America/Los_Angeles"');
    const row: Row = { id: 'r1', cells: { when: v } };
    expect(renderCell(row, short)).toBe(`<td data-column="when" data-value="${v}"><time datetime="${v}" title="Mar 1, 2026, 11:30 PM PST">Mar 1, 2026<span class="visually-hidden a11y-table__full"> (Mar 1, 2026, 11:30 PM PST)</span></time></td>`);
    expect(renderCell(row, when)).toBe(`<td data-column="when" data-value="${v}"><time datetime="${v}">Mar 1, 2026, 11:30 PM PST</time></td>`); // no format: as before
    expect(renderCell(row, { ...short, format: { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' } })).not.toContain('a11y-table__full'); // a format that says the same adds nothing
  });
  it('parses an edit as wall-clock time in the zone, or as the instant it names', () => {
    expect(parseCell(when, '2026-03-01T23:30')).toBe('2026-03-02T07:30:00.000Z');
    expect(parseCell(when, '2026-03-01 23:30:15')).toBe('2026-03-02T07:30:15.000Z');
    expect(parseCell(when, '2026-03-02T07:30:00Z')).toBe('2026-03-02T07:30:00.000Z');
    expect(parseCell(when, 'soon')).toBe('soon'); expect(parseCell(when, '')).toBeNull();
  });
  it('is drawn as a <time> with the machine value, and its range inputs are datetime-local in the zone', () => {
    expect(renderCell(row, when)).toBe('<td data-column="when" data-value="2026-03-02T07:30:00.000Z"><time datetime="2026-03-02T07:30:00.000Z">Mar 1, 2026, 11:30 PM PST</time></td>');
    expect(renderCell(row, COLUMNS.find((c) => c.id === 'joined')!)).toBe('<td data-column="joined"></td>');
    expect(renderCell({ id: 'x', cells: { joined: '2020-05-06' } }, COLUMNS.find((c) => c.id === 'joined')!)).toBe('<td data-column="joined" data-value="2020-05-06"><time datetime="2020-05-06">May 6, 2020</time></td>');
    expect(renderHeaderCell(when, Q({}), () => '#')).toContain('data-type="datetime" data-sortable data-facet="range" data-time-zone="America/Los_Angeles"');
    expect(renderHeaderCell(normalizeColumn({ ...when, timeZone: undefined }), Q({}), () => '#')).toContain('data-time-zone="UTC"');
    const controls = renderFacetControls(Q({ filters: { when: '2026-03-01T00:00..' } }), [when], { when: { kind: 'range', min: '2026-03-02T07:30:00.000Z', max: '2026-12-25T00:00:00.000Z' } });
    expect(controls).toContain('<input type="datetime-local" id="a11y-table-f-when-min" name="f.when.min" value="2026-03-01T00:00" placeholder="2026-03-01T23:30">');
    expect(controls).toContain('<input type="datetime-local" id="a11y-table-f-when-max" name="f.when.max" value="" placeholder="2026-12-24T16:00">');
  });
  it('range filters read wall-clock bounds in the zone and full instants alike, with a date alone including its day', () => {
    const v = '2026-03-02T07:30:00.000Z'; // 23:30 on 1 March in Los Angeles
    expect(matchesColumnFilter(v, when, '2026-03-01T23:00..2026-03-01T23:59')).toBe(true);
    expect(matchesColumnFilter(v, when, '2026-03-02T00:00..')).toBe(false); // midnight LA is after it
    expect(matchesColumnFilter(v, when, '2026-03-02T00:00:00Z..')).toBe(true); // midnight UTC is before it
    expect(matchesColumnFilter(v, when, '..2026-03-01')).toBe(true); // through the end of 1 March
    expect(matchesColumnFilter(v, when, '2026-03-02..')).toBe(false);
    expect(matchesColumnFilter(v, when, 'soon..later')).toBe(true); // unreadable bounds do not exclude
    expect(matchesColumnFilter(null, when, '2026-01-01..')).toBe(false);
  });
});

describe('link and actions columns', () => {
  it('normalise: a link is not editable, an actions column has no value to sort, group, facet or roll up', () => {
    expect(normalizeColumn(order)).toEqual({ ...order, editable: false });
    expect(normalizeColumn(act)).toEqual({ id: 'act', label: 'Actions', type: 'actions', sortable: false, editable: false, groupable: false, context: 'order' });
    expect(normalizeColumn(COLUMNS[0]!)).toBe(COLUMNS[0]); // an ordinary column is the same object
  });
  it('draw the link around the text and the actions as forms named for the row', () => {
    expect(renderCell(row, order)).toBe('<td data-column="order"><a href="/orders/exc-0004/">EXC-0004</a></td>');
    expect(renderCell({ id: 'x', cells: { order: 'plain' } }, order)).toBe('<td data-column="order">plain</td>'); // no href, no link
    expect(renderCell(row, act, 'en-US', [order, when, act])).toBe('<td data-column="act" class="a11y-table__actions"><form method="post" action="/act" class="a11y-table__action"><input type="hidden" name="id" value="r1"><input type="hidden" name="do" value="resolve"><button type="submit">Resolve<span class="visually-hidden"> EXC-0004</span></button></form> <form method="get" action="/orders/exc-0004/" class="a11y-table__action"><button type="submit">Open<span class="visually-hidden"> EXC-0004</span></button></form></td>');
    expect(renderCell({ id: 'x', cells: {} }, act)).toBe('<td data-column="act" class="a11y-table__actions"></td>');
    expect(renderCell(row, act)).toContain('<button type="submit">Resolve</button>'); // no other column to name the row by: the label alone
    expect(renderHeaderCell(act, Q({ sort: { id: 'act', dir: 'ascending' } }), () => '#')).toBe('<th scope="col" data-column="act" data-type="actions" data-context="order">Actions</th>'); // no sort control, no aria-sort
    expect(rowContext(row, { ...act, context: undefined }, [order, when, act])).toBe('EXC-0004'); // the first drawn column names the row by default
    expect(rowContext(row, { ...act, context: 'when' }, [order, when, act])).toBe('Mar 1, 2026, 11:30 PM PST');
    expect(renderRow(row, [order, when, act], null)).toContain('<tr data-id="r1"><td data-column="order">');
  });
  it('both engines sort and search a link by its text, keep the actions column inert, and filter a datetime range', () => {
    const rows = withCells(generateRows(80));
    const columns = [...CELL_COLUMNS, ...COLUMNS];
    const v = new VanillaEngine(), t = new TanStackEngine(); v.setData(rows, columns); t.setData(rows, columns);
    for (const e of [v, t]) {
      const sorted = e.query(Q({ sort: { id: 'order', dir: 'descending' } }));
      expect(sorted.rows[0]!.cells.order).toBe('EXC-0080'); expect(sorted.rows[0]!.links?.order).toBe('/orders/exc-0080/'); // the row keeps its hrefs and actions through the engine
      expect(sorted.rows[0]!.actions?.act!.length).toBeGreaterThan(0);
      expect(e.query(Q({ filter: 'exc-0007' })).rows.map((r) => r.id)).toEqual(['r7']);
      expect(e.query(Q({ sort: { id: 'act', dir: 'ascending' }, groupBy: ['act'], filters: { act: 'x' } })).rows.map((r) => r.id)).toEqual(rows.map((r) => r.id)); // the actions column is not sortable, groupable or filterable
      const inMarch = e.query(Q({ filters: { when: '2026-03-01T00:00..2026-03-31T23:59' }, facets: true }));
      expect(inMarch.total).toBeGreaterThan(0);
      for (const r of inMarch.rows) expect(toWallTime(r.cells.when, LA).startsWith('2026-03')).toBe(true);
      expect(inMarch.facets?.when).toMatchObject({ kind: 'range' });
    }
    expect(JSON.stringify(v.query(Q({ sort: { id: 'when', dir: 'ascending' }, filters: { when: '..2026-02-15' } })).rows.map((r) => r.id))).toBe(JSON.stringify(t.query(Q({ sort: { id: 'when', dir: 'ascending' }, filters: { when: '..2026-02-15' } })).rows.map((r) => r.id)));
  });
});
