// Language-aware columns: a column's `lang` on its cells, a `sortBy` key column (a kana reading for kanji names), hidden
// columns that are searched but never drawn, and ruby readings. Both engines must agree, and the markup must carry what
// screen readers and editors need.
import { describe, it, expect } from 'vitest';
import { COLUMNS, JA_COLUMNS, generateRows, parseQuery, redactRows, withJapanese } from './data.js';
import { VanillaEngine } from './engine-vanilla.js';
import { TanStackEngine } from './engine-tanstack.js';
import { cellContent, renderCell, renderFacetControls, renderGroupControls, renderHeaderCell, renderRow, renderTable } from './render.js';
import type { Column, Engine, Query, Row, View } from './types.js';

const columns: Column[] = [COLUMNS[0]!, ...JA_COLUMNS, ...COLUMNS.slice(1)];
const rows: Row[] = withJapanese(generateRows(240));
// one Korean name in the Japanese column: the row's own language wins over the column's
rows[3] = { ...rows[3]!, cells: { ...rows[3]!.cells, name_ja: 'Kim Min-jun', name_kana: 'きむ みんじゅん', name_romaji: 'Kim Min-jun' }, lang: { name_ja: 'ko' } };
const Q = (p: Partial<Query>): Query => ({ sort: null, filter: '', filters: {}, groupBy: [], expanded: [], facets: false, page: 1, pageSize: 50, newTabs: false, details: [], panel: true, ...p });
function make(): Engine[] { const v = new VanillaEngine(), t = new TanStackEngine(); v.setData(rows, columns); t.setData(rows, columns); return [v, t]; }
const engines = make().map((e) => [e.name, e] as const);
const ja = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const sorted = (xs: string[], dir = 1) => xs.every((x, i) => i === 0 || ja.compare(xs[i - 1]!, x) * dir <= 0);
const readings = (v: View) => v.rows.filter((r) => !r.group).map((r) => String(r.cells.name_kana));
// sums over nested groups differ in the last bits between the engines (table-core merges child sums), so round them
const round = (cells: Row['cells']) => Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v]));
const shape = (v: View) => ({ ids: v.rows.map((r) => r.id), groups: v.rows.filter((r) => r.group).map((r) => [r.group!.key, round(r.cells)]), total: v.total, visible: v.visible });

describe('a column that sorts by another', () => {
  it.each(engines)('%s: sorting the kanji column orders rows by their reading, in Japanese collation, both ways', (_, e) => {
    const asc = e.query(Q({ sort: { id: 'name_ja', dir: 'ascending' }, pageSize: 0 }));
    expect(sorted(readings(asc))).toBe(true);
    // and not by code point: 井上 (U+4E95) comes before 伊藤 (U+4F0A) by code point, after it by reading (いのうえ > いとう)
    const names = asc.rows.map((r) => String(r.cells.name_ja));
    expect(names.findIndex((n) => n.startsWith('伊藤'))).toBeLessThan(names.findIndex((n) => n.startsWith('井上')));
    expect(sorted(readings(e.query(Q({ sort: { id: 'name_ja', dir: 'descending' }, pageSize: 0 }))), -1)).toBe(true);
    // the same order as sorting the reading itself
    expect(asc.rows.map((r) => r.id)).toEqual(e.query(Q({ sort: { id: 'name_kana', dir: 'ascending' }, pageSize: 0 })).rows.map((r) => r.id));
  });

  it.each(engines)('%s: grouping by the kanji column orders the groups by reading and carries the reading on the group row', (_, e) => {
    const v = e.query(Q({ groupBy: ['name_ja'], sort: { id: 'name_ja', dir: 'ascending' }, pageSize: 0 }));
    const groups = v.rows.filter((r) => r.group);
    expect(groups.length).toBeGreaterThan(20);
    expect(groups.every((g) => typeof g.cells.name_kana === 'string')).toBe(true);
    expect(sorted(groups.map((g) => String(g.cells.name_kana)))).toBe(true);
    // under another grouping, the kanji level still orders by reading
    const nested = e.query(Q({ groupBy: ['country', 'name_ja'], sort: { id: 'name_ja', dir: 'ascending' }, expanded: 'all', pageSize: 0 }));
    const firstCountry = nested.rows[0]!.group!.key;
    const inner = nested.rows.filter((r) => r.group && r.group.key.startsWith(firstCountry + '>'));
    expect(inner.length).toBeGreaterThan(1);
    expect(sorted(inner.map((g) => String(g.cells.name_kana)))).toBe(true);
    expect('name_kana' in nested.rows[0]!.cells).toBe(false); // the country row carries no reading
  });

  it('the two engines agree, flat and grouped', () => {
    const [v, t] = make();
    for (const q of [
      Q({ sort: { id: 'name_ja', dir: 'ascending' }, pageSize: 0 }),
      Q({ sort: { id: 'name_ja', dir: 'descending' }, filter: 'さ', pageSize: 0 }),
      Q({ sort: { id: 'name_romaji', dir: 'ascending' }, pageSize: 0 }),
      Q({ groupBy: ['name_ja'], sort: { id: 'name_ja', dir: 'ascending' }, expanded: 'all', pageSize: 0 }),
      Q({ groupBy: ['country', 'name_ja'], sort: { id: 'name_ja', dir: 'descending' }, expanded: 'all', pageSize: 0 }),
      Q({ groupBy: ['name_ja'], sort: { id: 'amount', dir: 'descending' }, expanded: [], pageSize: 0 })
    ]) expect(shape(t!.query(q))).toEqual(shape(v!.query(q)));
  });
});

describe('a hidden column', () => {
  it.each(engines)('%s: is searched by the text filter, as is the romanised column', (_, e) => {
    const byReading = e.query(Q({ filter: 'やまだ' }));
    expect(byReading.total).toBeGreaterThan(0);
    expect(byReading.rows.every((r) => String(r.cells.name_kana).includes('やまだ'))).toBe(true);
    expect(e.query(Q({ filter: 'yamada' })).total).toBe(byReading.total); // the romanised form, case-insensitively
  });

  it('is offered by no group-by or facet control, draws one hidden header and no cells', () => {
    const q = Q({}), href = () => '#';
    const flagged = columns.map((c) => (c.id === 'name_kana' ? { ...c, groupable: true, facet: 'values' as const } : c));
    expect(renderGroupControls(q, flagged)).not.toContain('value="name_kana"');
    expect(renderFacetControls(q, flagged, undefined)).not.toContain('f.name_kana');
    const th = renderHeaderCell(JA_COLUMNS[1]!, q, href);
    expect(th).toContain(' data-hidden hidden');
    expect(th).toContain('>Reading</th>');
    expect(th).not.toContain('<a ');
    const e = new VanillaEngine(); e.setData(rows, columns);
    const html = renderTable({ title: 'People', columns, view: e.query(Q({ pageSize: 5 })), query: Q({ pageSize: 5 }), count: rows.length, href });
    expect((html.match(/data-column="name_kana"/g) ?? []).length).toBe(1);
  });

  it('can still be sorted by name in the protocol', () => {
    expect(parseQuery(new URLSearchParams('sort=name_kana&dir=descending'), columns).sort).toEqual({ id: 'name_kana', dir: 'descending' });
  });
});

describe('lang and ruby in the markup', () => {
  const q = Q({}), href = () => '#';

  it('the header carries the language, the sort key and the ruby column', () => {
    const th = renderHeaderCell(JA_COLUMNS[0]!, q, href);
    expect(th).toContain('data-lang="ja"');
    expect(th).toContain('data-sort-by="name_kana"');
    expect(th).toContain('data-ruby="name_kana"');
    expect(th).toContain('<a ');
    expect(renderHeaderCell(JA_COLUMNS[2]!, q, href)).toContain('data-lang="ja-Latn"');
  });

  it('cells carry lang and the reading as ruby; a hidden column has no cell', () => {
    const row = rows[0]!;
    expect(renderCell(row, JA_COLUMNS[0]!, 'en-US', columns)).toBe('<td data-column="name_ja" lang="ja"><ruby>佐藤 陽菜<rt>さとう ひな</rt></ruby></td>');
    expect(renderCell(row, JA_COLUMNS[1]!, 'en-US', columns)).toBe('');
    expect(renderCell(row, JA_COLUMNS[2]!, 'en-US', columns)).toBe('<td data-column="name_romaji" lang="ja-Latn">Satō Hina</td>');
    expect(renderCell(row, COLUMNS[0]!, 'en-US', columns)).toBe(`<td data-column="name">${row.cells.name}</td>`); // no lang, no ruby
    const tr = renderRow(row, columns, null);
    expect(tr).not.toContain('data-column="name_kana"');
    expect((tr.match(/<td /g) ?? []).length).toBe(columns.length - 1);
  });

  it("a row's own language wins, and the reading gets its own lang when it differs", () => {
    const td = renderCell(rows[3]!, JA_COLUMNS[0]!, 'en-US', columns);
    expect(td).toContain(' lang="ko">');
    expect(td).toContain('<rt lang="ja">きむ みんじゅん</rt>');
    expect(cellContent(rows[3]!, JA_COLUMNS[0]!, 'en-US', columns)).toBe('<ruby>Kim Min-jun<rt lang="ja">きむ みんじゅん</rt></ruby>');
  });

  it('a group row labels the group with its reading and the language', () => {
    const e = new VanillaEngine(); e.setData(rows, columns);
    const query = Q({ groupBy: ['name_ja'], sort: { id: 'name_ja', dir: 'ascending' }, pageSize: 0 });
    const view = e.query(query);
    const html = renderRow(view.rows[0]!, columns, null, 'en-US', { control: 'link', query, groupKeys: view.groupKeys ?? [], href });
    expect(html).toMatch(/<a [^>]*lang="ja"><ruby>[^<]+<rt>[^<]+<\/rt><\/ruby><\/a>/);
    expect(html).not.toContain('data-column="name_kana"');
  });

  it('the per-cell language survives redaction and the engines', () => {
    expect(redactRows(rows, columns)[3]!.lang).toEqual({ name_ja: 'ko' });
    for (const [, e] of engines) expect(e.query(Q({ filter: 'min-jun' })).rows[0]!.lang).toEqual({ name_ja: 'ko' });
  });
});
