import { describe, expect, it } from 'vitest';
import { BlockSource } from './blocks.js';
import { VanillaEngine } from './engine-vanilla.js';
import { COLUMNS, generateRows, parseQuery } from './data.js';
import { statusText } from './render.js';
import type { Query, View } from './types.js';

const q = (s = ''): Query => parseQuery(new URLSearchParams(s), COLUMNS, {});
function remote(n = 2000) {
  const e = new VanillaEngine(); e.setData(generateRows(n), COLUMNS);
  const calls: Query[] = [];
  let failing: (q: Query) => boolean = () => false;
  return { calls, fail(f: (q: Query) => boolean) { failing = f; }, async query(query: Query): Promise<View> { calls.push(query); if (failing(query)) throw new Error('down'); return e.query(query); } };
}

describe('BlockSource (GRID-69a)', () => {
  it('answers a sparse view as long as the result, with the block of the query’s page filled', async () => {
    const r = remote(1000); const s = new BlockSource(r);
    const v = await s.query(q('page=3'));
    expect(v.rows.length).toBe(1000); expect(v.visible).toBe(1000); expect(v.total).toBe(1000); expect(v.pageCount).toBe(1); expect(v.page).toBe(1); expect(v.start).toBe(0);
    expect(r.calls.map((c) => [c.page, c.pageSize])).toEqual([[1, 200]]);
    expect(v.rows[0]?.id).toBe('r1'); expect(v.rows[199]?.id).toBe('r200'); expect(v.rows[200]).toBeUndefined();
    expect(s.has(0)).toBe(true); expect(s.has(4)).toBe(true); expect(s.has(5)).toBe(false);
    expect(s.view).toBe(v);
  });

  it('fetches the window blocks a plan is missing, once each, fills the same view, and drops the far ones', async () => {
    const r = remote(); const s = new BlockSource(r);
    const v = await s.query(q());
    expect((await s.fetch([10, 11])).arrived).toBe(true); // rows 400 to 479: the third fetch block
    expect(r.calls.map((c) => c.page)).toEqual([1, 3]);
    expect(v.rows[400]?.id).toBe('r401'); expect(v.rows[599]?.id).toBe('r600'); expect(s.has(10)).toBe(true); expect(s.has(9)).toBe(false);
    expect(await s.fetch([10])).toEqual({ arrived: false, failed: null, error: null }); // nothing new
    expect(r.calls.length).toBe(2);
    expect(s.drop([10])).toEqual([]); // blocks within two fetch blocks of the plan stay
    const ids = s.drop([24]); // the plan is at rows 960+, in the fifth fetch block: the first goes, the third is within the margin
    expect(ids).toContain('r1'); expect(ids).not.toContain('r401'); expect(ids.length).toBe(200); expect(s.has(10)).toBe(true);
    expect(v.rows[0]).toBeUndefined(); expect(s.has(0)).toBe(false);
    expect((await s.fetch([0])).arrived).toBe(true); // and come back when asked
    expect(r.calls.length).toBe(3);
  });

  it('a sort starts over: the cache is dropped and the first block of the new order comes, with the facets', async () => {
    const r = remote(); const s = new BlockSource(r);
    const v1 = await s.query({ ...q(), facets: true });
    await s.fetch([10]);
    const v2 = await s.query({ ...q('sort=amount&dir=descending&page=1'), facets: true });
    expect(v2).not.toBe(v1);
    expect(r.calls.map((c) => [c.page, c.sort?.id ?? null, c.facets])).toEqual([[1, null, true], [3, null, false], [1, 'amount', true]]);
    expect(v2.rows[400]).toBeUndefined();
    expect(v2.rows[0]!.cells.amount).toBeGreaterThanOrEqual(v2.rows[1]!.cells.amount as number);
  });

  it('the same query again (refresh) fetches the block near the row in view first', async () => {
    const r = remote(); const s = new BlockSource(r);
    await s.query(q());
    const v = await s.query(q(), 450);
    expect(r.calls.map((c) => c.page)).toEqual([1, 3]);
    expect(v.rows[0]).toBeUndefined(); expect(v.rows[450]?.id).toBe('r451');
  });

  it('a failed block is named by its rows, not asked for again until retry, and an answer to a query that is gone is dropped', async () => {
    const r = remote(); const s = new BlockSource(r);
    await s.query(q());
    r.fail((c) => c.page === 3);
    const first = await s.fetch([10, 15]); // the third block fails, the fourth arrives
    expect(first.arrived).toBe(true); expect(first.failed).toEqual([401, 600]); expect(first.error).toBeInstanceOf(Error);
    expect(s.failed()).toEqual([401, 600]);
    expect(await s.fetch([10])).toMatchObject({ arrived: false, failed: [401, 600] }); // not asked again, still named
    expect((await s.fetch([20])).failed).toBeNull(); // a plan without the failed block has nothing to say
    expect(r.calls.length).toBe(4);
    s.retry(); r.fail(() => false);
    expect(await s.fetch([10])).toEqual({ arrived: true, failed: null, error: null });
    expect(s.failed()).toBeNull();
    const late = s.fetch([30]);
    const v = await s.query(q('sort=name'));
    expect((await late).arrived).toBe(false); // it arrived after the sort: not put in the new view
    expect(v.rows[1200]).toBeUndefined();
  });

  it('the markup’s first view seeds the cache at its page (GRID-62a): its rows are there, its block is still fetched whole around them', async () => {
    const r = remote(); const s = new BlockSource(r);
    const e = new VanillaEngine(); e.setData(generateRows(2000), COLUMNS);
    const page = e.query(q('page=3')); // rows 100 to 149 as the server drew them
    const v = s.seed(q('page=3'), page);
    expect(r.calls).toEqual([]);
    expect(v.rows.length).toBe(2000); expect(v.rows[100]?.id).toBe('r101'); expect(v.rows[149]?.id).toBe('r150'); expect(v.rows[99]).toBeUndefined();
    expect(s.has(1)).toBe(false); expect(s.has(2)).toBe('part'); expect(s.has(3)).toBe('part'); // rows 80 to 119 and 120 to 159: the page's rows in part
    expect((await s.fetch([2])).arrived).toBe(true);
    expect(r.calls.map((c) => c.page)).toEqual([1]);
    expect(s.has(2)).toBe(true); expect(s.has(3)).toBe(true); expect(v.rows[100]?.id).toBe('r101');
  });

  it('the status says the rows on screen in place of the page', () => {
    const view: View = { rows: [], total: 300000, visible: 300000, pageCount: 1, page: 1, start: 0 };
    expect(statusText(view, q(), COLUMNS, 300000, [4001, 4040])).toBe('300,000 rows. Rows 4,001 to 4,040 of 300,000.');
    expect(statusText({ ...view, pageCount: 6000, page: 2 }, q('page=2'), COLUMNS, 300000)).toBe('300,000 rows. Page 2 of 6,000.');
  });
});
