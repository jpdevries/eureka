import { describe, it, expect } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { Readable } from 'node:stream';
import { createAtprotoIndexSource, startServer, PathError, type AtprotoEntry, type AtprotoIndex, type AtprotoIndexRecord, type Lookup, type Transport } from '../src/index.js';

const specDir = path.resolve(__dirname, '../../../spec/schema');
const ajv = new Ajv2020({ allErrors: true, strict: false }); addFormats(ajv);
for (const f of await fs.readdir(specDir)) if (f.endsWith('.json')) ajv.addSchema(JSON.parse(await fs.readFile(path.join(specDir, f), 'utf8')));
const base = 'https://eureka.markup.tips/spec/3/schema/';
const validEntries = ajv.compile({ type: 'array', items: { $ref: base + 'entry.json' } });
const validTree = ajv.compile({ type: 'array', items: { $ref: base + 'tree-node.json' } });

const NSID = 'exchange.recipe.recipe';
const ALICE = 'did:plc:alice000000000000000000', BOB = 'did:plc:bob00000000000000000000', CAROL = 'did:web:carol.example';
const cid = (n: number) => `bafyreib${String(n).padStart(12, '0')}`;
const day = (d: number) => Date.parse(`2026-11-${String(d).padStart(2, '0')}T12:00:00Z`);
/** One row as an index yields it; `n` makes the content id and the day. */
const row = (did: string, rkey: string, n: number, extra: Partial<AtprotoIndexRecord> & { name?: string } = {}): AtprotoIndexRecord => {
  const { name, ...rest } = extra;
  return { uri: `at://${did}/${NSID}/${rkey}`, cid: cid(n), value: { $type: NSID, name: name ?? `Recipe ${n}`, createdAt: new Date(day(n)).toISOString() }, ...rest };
};
/** An index over fixed rows, paged `size` at a time with the offset as its cursor; it counts what it is asked. */
function pagedIndex(rows: unknown[], size = 2) {
  const asked: Array<{ collection: string; limit: number; cursor?: string }> = [];
  const index: AtprotoIndex = async (request) => {
    asked.push(request);
    const at = Number(request.cursor ?? 0);
    const next = at + size;
    return { records: rows.slice(at, next) as AtprotoIndexRecord[], ...(next < rows.length ? { cursor: String(next) } : {}) };
  };
  return { index, asked };
}
const names = (es: Array<{ filename?: string; foldername?: string }>) => es.map((e) => e.filename ?? e.foldername);

describe('one AT Protocol collection across repositories, from an index (11 MS-94..MS-97)', () => {
  const rows = [
    row(BOB, '3lbbbbbbbbbb2', 9, { handle: 'bob.example', name: 'Bread' }),
    row(ALICE, '3laaaaaaaaaa2', 8, { handle: 'Alice.Example', name: 'Soup' }),
    row(CAROL, 'self', 7, { name: 'Carol’s only' }),
    row(ALICE, 'self', 6, { handle: 'alice.example', name: 'Alice’s first' }),
    row(BOB, '3lbbbbbbbbbb1', 5, { handle: 'bob.example', name: 'Stew' })
  ];

  it('lists recent and one folder per repository, named by handle or DID', async () => {
    const { index, asked } = pagedIndex(rows);
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index, recent: 3 });
    const root = await source.listDirectory('/');
    expect(validEntries(root), JSON.stringify(validEntries.errors)).toBe(true);
    expect(names(root)).toEqual(['alice.example', 'bob.example', CAROL, 'recent']);
    expect(root.find((e) => e.foldername === 'alice.example')).toMatchObject({ editedOn: day(8), atproto: { did: ALICE, handle: 'alice.example' } });
    expect(root.find((e) => e.foldername === CAROL)).toMatchObject({ atproto: { did: CAROL } });
    const tree = await source.listTree('/', 3);
    expect(validTree(tree)).toBe(true);
    expect(tree.map((n) => n.cd)).toEqual(['recent', 'alice.example', 'bob.example', CAROL]);
    expect(await source.listTree('bob.example', 3)).toEqual([]);
    expect(asked.map((a) => a.cursor)).toEqual([undefined, '2', '4']); // read once, in sequence
    expect(asked[0]).toMatchObject({ collection: NSID, limit: 100 });
    expect(source.capabilities).toMatchObject({ upload: false, delete: false, rename: false, move: false, createDirectory: false });
  });

  it('lists a repository by record key and recent by key and repository, with what a host needs on the entry', async () => {
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex(rows).index, recent: 3 });
    const alice = await source.listDirectory('alice.example') as AtprotoEntry[];
    expect(validEntries(alice), JSON.stringify(validEntries.errors)).toBe(true);
    expect(names(alice)).toEqual(['3laaaaaaaaaa2.json', 'self.json']);
    expect(alice[0]).toMatchObject({
      directory: 'alice.example', path: 'alice.example/3laaaaaaaaaa2.json', title: 'Soup', card: NSID, editedOn: day(8), createdOn: day(8),
      absoluteURL: '/sources/feed/alice.example/3laaaaaaaaaa2.json',
      atproto: { did: ALICE, cid: cid(8), uri: `at://${ALICE}/${NSID}/3laaaaaaaaaa2`, collection: NSID, rkey: '3laaaaaaaaaa2', handle: 'alice.example' }
    });
    expect(alice[0]!.absolutePreviewURL).toBe(`/sources/feed/__thumb/alice.example/3laaaaaaaaaa2.json?v=${cid(8).slice(-16)}`);
    const recent = await source.listDirectory('recent') as AtprotoEntry[];
    expect(validEntries(recent), JSON.stringify(validEntries.errors)).toBe(true);
    expect(recent.map((e) => e.title).sort()).toEqual(['Bread', 'Carol’s only', 'Soup']); // the three newest, every repository
    expect(names(recent)).toEqual(['3laaaaaaaaaa2.alice.example.json', '3lbbbbbbbbbb2.bob.example.json', `self.${CAROL}.json`]); // two repositories may both hold `self`
    expect(new Set(recent.map((e) => e.path)).size).toBe(3);
    expect(recent.every((e) => e.directory === 'recent')).toBe(true);
    await expect(source.listDirectory('nobody.example')).rejects.toMatchObject({ status: 404 });
    await expect(source.listDirectory('alice.example/deeper')).rejects.toMatchObject({ status: 404 });
    await expect(source.listDirectory('../etc')).rejects.toMatchObject({ status: 400 });
  });

  it('reads the index as data: rows that are not records of the collection are dropped, and so is a repeat', async () => {
    const bad = [
      null, 'text', { uri: `at://${ALICE}/other.collection.thing/x`, cid: cid(1), value: {} }, // another collection
      { uri: `at://alice.example/${NSID}/x`, cid: cid(1), value: {} }, // a handle as the authority and no did
      { uri: `at://${ALICE}/${NSID}/..`, cid: cid(1), value: {} }, { uri: `at://${ALICE}/${NSID}/a b`, cid: cid(1), value: {} }, // not record keys
      { uri: `at://${ALICE}/${NSID}/x`, cid: '../../etc', value: {} }, { uri: `at://${ALICE}/${NSID}/x`, cid: cid(1), value: [] }, // not a content id, not an object
      { uri: `at://did:plc:<script>/${NSID}/x`, cid: cid(1), value: {} }
    ];
    const good = [row(ALICE, 'one', 3, { handle: 'not a handle' }), { ...row(ALICE, 'two', 2), uri: `at://alice.example/${NSID}/two`, did: ALICE }, row(ALICE, 'one', 3)];
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex([...bad, ...good], 50).index });
    expect(names(await source.listDirectory('/'))).toEqual([ALICE, 'recent']); // the bad handle is not a folder name
    const repo = await source.listDirectory(ALICE) as AtprotoEntry[];
    expect(names(repo)).toEqual(['one.json', 'two.json']);
    expect(repo[1]!.atproto.uri).toBe(`at://${ALICE}/${NSID}/two`); // the address is rebuilt from the DID
    expect(() => createAtprotoIndexSource({ id: 0, name: 'x', collection: 'not an nsid', index: pagedIndex([]).index })).toThrow(/NSID/);
  });

  it('takes the time from the index, then the record, then a TID key, and lists the blobs a record names without serving them', async () => {
    const img = { $type: 'blob', ref: { $link: 'bafkreiphoto' }, mimeType: 'image/jpeg', size: 9 };
    const source = createAtprotoIndexSource({
      id: 0, name: 'feed', collection: NSID, index: pagedIndex([
        { uri: `at://${ALICE}/${NSID}/a`, cid: cid(1), value: { name: 'A', createdAt: '2020-01-01T00:00:00Z' }, indexedAt: '2026-11-03T00:00:00Z' },
        { uri: `at://${ALICE}/${NSID}/b`, cid: cid(2), value: { name: 'B', createdAt: '2026-11-02T00:00:00Z', photo: { alt: 'A loaf', image: img, aspectRatio: { width: 4, height: 3 } } } },
        { uri: `at://${ALICE}/${NSID}/c`, cid: cid(3), value: { name: 'C' } }
      ], 50).index
    });
    const repo = await source.listDirectory(ALICE) as AtprotoEntry[];
    expect(repo.map((e) => e.editedOn)).toEqual([Date.parse('2026-11-03T00:00:00Z'), Date.parse('2026-11-02T00:00:00Z'), 0]);
    expect(repo[2]!.createdOn).toBeUndefined();
    expect(repo[1]!.atproto.blobs).toEqual([{ cid: 'bafkreiphoto', mimeType: 'image/jpeg', size: 9, alt: 'A loaf', aspectRatio: { width: 4, height: 3 } }]);
    expect(repo[0]!.atproto.blobs).toBeUndefined();
    expect(await source.open(`${ALICE}/bafkreiphoto.jpg`)).toBeNull(); // no blob route: the source reads the index and nothing else
  });

  it('stops at maxRecords, at an empty page, and at a cursor it has seen', async () => {
    const many = Array.from({ length: 9 }, (_, i) => row(ALICE, `k${i}`, 20 - i));
    const capped = pagedIndex(many, 2);
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: capped.index, maxRecords: 5, pageSize: 2 });
    expect(await source.listDirectory(ALICE)).toHaveLength(5);
    expect(capped.asked).toHaveLength(3);
    expect(capped.asked[0]!.limit).toBe(2);
    let calls = 0;
    const looping = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: async () => { calls++; return { records: [row(ALICE, `k${calls}`, calls)], cursor: 'same' }; } });
    expect(await looping.listDirectory(ALICE)).toHaveLength(2);
    expect(calls).toBe(2);
    const empty = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: async () => ({ records: [], cursor: 'more' }) });
    expect(names(await empty.listDirectory('/'))).toEqual(['recent']);
    expect(await empty.listDirectory('recent')).toEqual([]);
    const noRecent = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex(rows).index, recent: 0 });
    expect(names(await noRecent.listDirectory('/'))).not.toContain('recent');
    await expect(noRecent.listDirectory('recent')).rejects.toMatchObject({ status: 404 });
  });

  it('answers recent as soon as it can on the first read, and the rest when the index is all in', async () => {
    const pages: Array<() => void> = [];
    const gate = () => new Promise<void>((resolve) => { pages.push(resolve); });
    const all = Array.from({ length: 6 }, (_, i) => row(i % 2 ? ALICE : BOB, `k${i}`, 20 - i));
    const index: AtprotoIndex = async ({ cursor }) => { const at = Number(cursor ?? 0); if (at > 0) await gate(); return { records: all.slice(at, at + 2), ...(at + 2 < all.length ? { cursor: String(at + 2) } : {}) }; };
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index, recent: 2 });
    const recent = await source.listDirectory('recent'); // the first page is enough
    expect(recent).toHaveLength(2);
    let rootDone = false;
    const root = source.listDirectory('/').then((r) => { rootDone = true; return r; });
    await new Promise((r) => setTimeout(r, 20));
    expect(rootDone).toBe(false); // a repository's folder needs everything
    while (!rootDone) { pages.shift()?.(); await new Promise((r) => setTimeout(r, 5)); }
    expect(names(await root)).toEqual([ALICE, BOB, 'recent']);
    expect(await source.listDirectory(BOB)).toHaveLength(3);
  });

  it('serves a stale index while it reads it again, and keeps it when the index then fails', async () => {
    let version = 1, fail = false, calls = 0;
    const index: AtprotoIndex = async () => { calls++; if (fail) throw new Error('secret upstream detail'); return { records: [row(ALICE, 'k', version, { name: `v${version}` })] }; };
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index, cacheTtl: 30 });
    const title = async () => ((await source.listDirectory(ALICE))[0] as AtprotoEntry).title;
    expect(await title()).toBe('v1');
    expect(await title()).toBe('v1');
    expect(calls).toBe(1); // within the TTL nothing is asked
    await new Promise((r) => setTimeout(r, 40));
    version = 2;
    expect(await title()).toBe('v1'); // stale, answered at once
    await new Promise((r) => setTimeout(r, 20));
    expect(await title()).toBe('v2');
    await new Promise((r) => setTimeout(r, 40));
    fail = true;
    expect(await title()).toBe('v2');
    await new Promise((r) => setTimeout(r, 20));
    expect(await title()).toBe('v2'); // the failed read changed nothing
  });

  it('fails the first read as 502 without the index’s own words', async () => {
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: async () => { throw new Error('secret upstream detail'); } });
    const err = await source.listDirectory('/').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PathError);
    expect(err).toMatchObject({ status: 502 });
    expect(String((err as Error).message)).not.toContain('secret');
    await expect(source.listDirectory('recent')).rejects.toMatchObject({ status: 502 });
    for (const op of [() => source.upload('/', []), () => source.createDirectory('x'), () => source.rename('a', 'b'), () => source.remove('a'), () => source.removeMany('/', ['a'])]) await expect(op()).rejects.toMatchObject({ status: 403 });
  });

  it('asks a URL index like listRecords and serves the records through the handler', async () => {
    const requests: string[] = [];
    const fetchIndex = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      requests.push(url.search);
      if (url.searchParams.get('fail')) return new Response('nope', { status: 429 });
      const at = Number(url.searchParams.get('cursor') ?? 0);
      return new Response(JSON.stringify({ records: rows.slice(at, at + 3), ...(at + 3 < rows.length ? { cursor: String(at + 3) } : {}) }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: 'https://index.example/xrpc/records?app=1', fetch: fetchIndex, recent: 3 });
    const srv = await startServer({ sources: [source], port: 0 });
    try {
      const origin = `http://127.0.0.1:${srv.port}`;
      const recent = await (await fetch(`${origin}/media/sources/0?path=recent`)).json() as AtprotoEntry[];
      expect(recent).toHaveLength(3);
      expect(requests).toEqual([`?app=1&collection=${NSID}&limit=100`, `?app=1&collection=${NSID}&limit=100&cursor=3`]);
      const carol = recent.find((e) => e.atproto.did === CAROL)!;
      expect(carol.path).toBe(`recent/self.${CAROL}.json`);
      const file = await fetch(origin + carol.absoluteURL); // a DID in the path, as the handler hands it over
      expect(file.status).toBe(200);
      expect(file.headers.get('content-type')).toBe('application/json; charset=utf-8');
      expect(await file.json()).toMatchObject({ name: 'Carol’s only' });
      const ranged = await fetch(origin + carol.absoluteURL, { headers: { range: 'bytes=0-0' } });
      expect(ranged.status).toBe(206); expect(await ranged.text()).toBe('{');
      const thumb = await fetch(origin + carol.absolutePreviewURL!);
      expect(thumb.status).toBe(200);
      expect(thumb.headers.get('cache-control')).toBe('private, max-age=31536000, immutable'); // versioned by content id (MS-04d)
      expect(await thumb.text()).toContain('<svg');
      const inRepo = await (await fetch(`${origin}/media/sources/0?path=${encodeURIComponent(CAROL)}`)).json() as AtprotoEntry[];
      expect(inRepo.map((e) => e.path)).toEqual([`${CAROL}/self.json`]);
      expect((await fetch(origin + inRepo[0]!.absoluteURL)).status).toBe(200);
      expect((await fetch(`${origin}/sources/feed/${encodeURIComponent(CAROL)}/missing.json`)).status).toBe(404); // not indexed: it does not open
      expect((await fetch(`${origin}/sources/feed/recent/self.nobody.example.json`)).status).toBe(404);
      const del = await fetch(`${origin}/media/sources/0?path=${encodeURIComponent(`${CAROL}/self.json`)}`, { method: 'DELETE' });
      expect(del.status).toBe(403);
    } finally { await srv.close(); }
    const failing = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: 'https://index.example/records?fail=1', fetch: fetchIndex });
    await expect(failing.listDirectory('/')).rejects.toMatchObject({ status: 503, message: 'the AT Protocol index answered 429' });
  });

  it('zips the named records of a folder, with names an archive can hold', async () => {
    const source = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex(rows).index, recent: 3 });
    const stream = await source.zip('recent', [`self.${CAROL}.json`, 'missing.json']);
    const chunks: Buffer[] = [];
    for await (const c of stream) chunks.push(c as Buffer);
    const bytes = Buffer.concat(chunks).toString('latin1');
    expect(bytes).toContain('self.did_web_carol.example.json');
    expect(bytes).not.toContain('missing.json');
  });
});

describe('the blob route: pictures of indexed records, guarded and opt-in (11 MS-98)', () => {
  const ANN = `did:plc:${'a'.repeat(24)}`, BEN = `did:plc:${'b'.repeat(24)}`, WEB = 'did:web:carol.example';
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 7)]);
  const blob = (link: string, mimeType: string, size = 64) => ({ $type: 'blob', ref: { $link: link }, mimeType, size });
  const rows = [
    { uri: `at://${ANN}/${NSID}/soup`, cid: cid(1), handle: 'ann.example', value: { name: 'Soup', createdAt: '2026-11-03T00:00:00Z', photo: { alt: 'A bowl of soup', image: blob('bafkreisoup0', 'image/jpeg'), aspectRatio: { width: 4, height: 3 } }, drawing: blob('bafkreidraw0', 'image/svg+xml') } },
    { uri: `at://${ANN}/${NSID}/feast`, cid: cid(2), handle: 'ann.example', value: { name: 'Feast', createdAt: '2026-11-02T00:00:00Z', photo: blob('bafkreihuge0', 'image/png', 99_000_000), clip: blob('bafkreiclip0', 'video/mp4') } },
    { uri: `at://${BEN}/${NSID}/bread`, cid: cid(3), value: { name: 'Bread', createdAt: '2026-11-01T00:00:00Z', photo: blob('bafkreibread', 'image/webp') } },
    { uri: `at://${WEB}/${NSID}/self`, cid: cid(4), value: { name: 'Carol', photo: blob('bafkreicarol', 'image/jpeg') } },
    { uri: `at://${ANN}/${NSID}/plain`, cid: cid(5), handle: 'ann.example', value: { name: 'Plain' } }
  ];
  const lookup: Lookup = async (host) => {
    const a = ({ 'pds.ann.example': ['203.0.114.10'], 'cdn.example': ['104.16.0.1'], 'inside.example': ['10.0.0.5'] } as Record<string, string[]>)[host];
    if (!a) throw new Error('ENOTFOUND');
    return a.map((address) => ({ address, family: 4 }));
  };
  /** A PLC directory, a PDS and its storage, all in tables; everything asked is recorded. */
  function world(answers: Record<string, { status: number; headers?: Record<string, string>; body?: Buffer | string }> = {}, pds: Record<string, string> = { [ANN]: 'https://pds.ann.example', [BEN]: 'https://inside.example' }) {
    const directory: string[] = [], asked: Array<{ url: string; address: string }> = [];
    const fetchDirectory = (async (input: RequestInfo | URL) => {
      const did = decodeURIComponent(new URL(String(input)).pathname.slice(1));
      directory.push(did);
      return pds[did] ? new Response(JSON.stringify({ id: did, service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: pds[did] }] }), { status: 200 }) : new Response('{}', { status: 404 });
    }) as typeof fetch;
    const transport: Transport = async (url, address) => {
      asked.push({ url: url.href, address: address.address });
      const a = answers[url.href] ?? { status: 404 };
      return { status: a.status, headers: a.headers ?? {}, body: Readable.from([Buffer.isBuffer(a.body) ? a.body : Buffer.from(a.body ?? '')]) };
    };
    return { directory, asked, fetch: fetchDirectory, blobs: { lookup, transport } };
  }
  const getBlob = (origin: string, did: string, link: string) => `${origin}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${link}`;
  const soupAt = getBlob('https://pds.ann.example', ANN, 'bafkreisoup0');
  const source = (w: ReturnType<typeof world>, blobs: object | boolean = {}) => createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex(rows, 50).index, fetch: w.fetch, blobs: blobs === false ? false : { ...w.blobs, ...(blobs as object) } });
  const bytes = async (opened: Awaited<ReturnType<ReturnType<typeof source>['open']>>) => { const chunks: Buffer[] = []; for await (const c of opened!.stream) chunks.push(c as Buffer); return Buffer.concat(chunks); };

  it('is off by default: the references stay data, nothing is served and nothing is fetched', async () => {
    const w = world({ [soupAt]: { status: 200, body: JPEG } });
    const off = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex(rows, 50).index, fetch: w.fetch });
    const soup = (await off.listDirectory('ann.example') as AtprotoEntry[]).find((e) => e.filename === 'soup.json')!;
    expect(soup.atproto.blobs!.every((b) => b.url === undefined)).toBe(true);
    expect(soup.absolutePreviewURL).toMatch(/\/__thumb\//);
    expect(await off.open(`blobs/${ANN}/bafkreisoup0.jpg`)).toBeNull();
    expect(w.directory).toEqual([]); expect(w.asked).toEqual([]);
  });

  it('with the route on, a picture says where it is served and is the record\'s preview; everything else stays data', async () => {
    const w = world();
    const s = source(w);
    const ann = await s.listDirectory('ann.example') as AtprotoEntry[];
    expect(validEntries(ann), JSON.stringify(validEntries.errors)).toBe(true);
    const by = Object.fromEntries(ann.map((e) => [e.filename, e]));
    const url = `/sources/feed/blobs/${encodeURIComponent(ANN)}/bafkreisoup0.jpg`; // a URL path, so the DID's colons are encoded
    expect(by['soup.json']!.atproto.blobs).toEqual([
      { cid: 'bafkreisoup0', mimeType: 'image/jpeg', size: 64, alt: 'A bowl of soup', aspectRatio: { width: 4, height: 3 }, url },
      { cid: 'bafkreidraw0', mimeType: 'image/svg+xml', size: 64 } // SVG is a document, never served
    ]);
    expect(by['soup.json']!.absolutePreviewURL).toBe(url);
    expect(by['soup.json']!.alt).toBe('A bowl of soup');
    expect(by['feast.json']!.atproto.blobs!.map((b) => b.url)).toEqual([undefined, undefined]); // over the cap by its own account, and a video
    expect(by['feast.json']!.absolutePreviewURL).toMatch(/\/__thumb\//);
    expect(by['plain.json']!.absolutePreviewURL).toMatch(/\/__thumb\//);
    const carol = await s.listDirectory(WEB) as AtprotoEntry[];
    expect(carol[0]!.atproto.blobs![0]!.url).toBeUndefined(); // did:web is never resolved
    expect(w.directory).toEqual([]); expect(w.asked).toEqual([]); // listing fetches nothing
  });

  it('serves a picture from the repository\'s own server, through the guard, as what its bytes say it is', async () => {
    const w = world({
      [soupAt]: { status: 307, headers: { location: 'https://cdn.example/signed/soup?sig=1' } },
      'https://cdn.example/signed/soup?sig=1': { status: 200, headers: { 'content-type': 'application/octet-stream', 'content-length': String(JPEG.length) }, body: JPEG }
    });
    const s = source(w);
    const opened = await s.open(`blobs/${ANN}/bafkreisoup0.jpg`);
    expect(opened).toMatchObject({ contentType: 'image/jpeg', size: JPEG.length, headers: { 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=31536000, immutable', 'content-security-policy': "default-src 'none'; sandbox" } });
    expect((await bytes(opened)).equals(JPEG)).toBe(true);
    expect(w.directory).toEqual([ANN]);
    expect(w.asked).toEqual([{ url: soupAt, address: '203.0.114.10' }, { url: 'https://cdn.example/signed/soup?sig=1', address: '104.16.0.1' }]);
    // again: from memory, with neither the directory nor the PDS asked; and as the handler hands the path over
    expect((await bytes(await s.open(`blobs/${encodeURIComponent(ANN)}/bafkreisoup0.jpg`))).equals(JPEG)).toBe(true);
    expect((await bytes(await s.open(`blobs/${ANN}/bafkreisoup0`, { start: 0, end: 1 }))).equals(JPEG.subarray(0, 2))).toBe(true);
    expect(w.directory).toHaveLength(1); expect(w.asked).toHaveLength(2);
  });

  it('serves only what an indexed record references, and asks no one about anything else', async () => {
    const w = world({ [soupAt]: { status: 200, body: JPEG } });
    const s = source(w);
    for (const p of [
      `blobs/${ANN}/bafkreiother.jpg`, // a content id no record names
      `blobs/${BEN}/bafkreisoup0.jpg`, // a real content id under another repository
      `blobs/${ANN}/bafkreidraw0.svg`, `blobs/${ANN}/bafkreiclip0.mp4`, `blobs/${ANN}/bafkreihuge0.png`, // named, but not served
      `blobs/${WEB}/bafkreicarol.jpg`, `blobs/did:plc:short/bafkreisoup0.jpg`, `blobs/${ANN}`, `blobs/${ANN}/../x`, 'blobs/%zz', `blobs/${ANN}/bafkreisoup0.jpg/extra`
    ]) expect(await s.open(p), p).toBeNull();
    expect(w.directory).toEqual([]); expect(w.asked).toEqual([]);
  });

  it('refuses a repository whose server is not on the public internet, without asking it', async () => {
    const w = world({ [getBlob('https://inside.example', BEN, 'bafkreibread')]: { status: 200, body: JPEG } });
    const lines: string[] = [];
    const s = createAtprotoIndexSource({ id: 0, name: 'feed', collection: NSID, index: pagedIndex(rows, 50).index, fetch: w.fetch, blobs: w.blobs, log: (l) => lines.push(l) });
    await expect(s.open(`blobs/${BEN}/bafkreibread.webp`)).rejects.toMatchObject({ status: 502, message: 'the picture could not be fetched' }); // and not why: that goes to the log
    expect(w.asked).toEqual([]);
    expect(lines.some((l) => l.includes('refused') && l.includes('not public'))).toBe(true);
    for (const endpoint of ['http://pds.ann.example', 'https://pds.ann.example:8443', 'https://10.0.0.5', 'https://localhost']) {
      const other = world({}, { [ANN]: endpoint });
      await expect(source(other).open(`blobs/${ANN}/bafkreisoup0.jpg`), endpoint).rejects.toMatchObject({ status: 502 });
      expect(other.asked).toEqual([]);
    }
    const redirected = world({ [soupAt]: { status: 302, headers: { location: 'https://inside.example/secret' } } });
    await expect(source(redirected).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502 });
    expect(redirected.asked.map((a) => a.url)).toEqual([soupAt]);
  });

  it('refuses what is not a picture, and what is too large, whatever anyone declared', async () => {
    const html = world({ [soupAt]: { status: 200, headers: { 'content-type': 'image/jpeg' }, body: '<!doctype html><script>alert(1)</script>' } });
    await expect(source(html).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502, message: 'that is not a picture this server serves' });
    const svg = world({ [soupAt]: { status: 200, body: '<svg xmlns="http://www.w3.org/2000/svg"/>' } });
    await expect(source(svg).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502 });
    const declared = world({ [soupAt]: { status: 200, headers: { 'content-length': '5000' }, body: JPEG } });
    await expect(source(declared, { maxBytes: 4096 }).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502, message: 'the picture is larger than this server serves' });
    const lying = world({ [soupAt]: { status: 200, headers: { 'content-length': '10' }, body: Buffer.concat([JPEG, Buffer.alloc(8192)]) } });
    await expect(source(lying, { maxBytes: 4096 }).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502, message: 'the picture is larger than this server serves' });
    const small = source(world(), { maxBytes: 32 }); // the record says 64 bytes: over the cap, so it is not offered at all
    expect(((await small.listDirectory('ann.example')) as AtprotoEntry[]).find((e) => e.filename === 'soup.json')!.atproto.blobs![0]!.url).toBeUndefined();
  });

  it('maps what the repository\'s server and the directory answer', async () => {
    expect(await source(world({ [soupAt]: { status: 404 } })).open(`blobs/${ANN}/bafkreisoup0.jpg`)).toBeNull();
    await expect(source(world({ [soupAt]: { status: 429 } })).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 503 });
    await expect(source(world({ [soupAt]: { status: 500, body: 'stack trace' } })).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502, message: 'the picture could not be fetched' });
    await expect(source(world({}, {})).open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 404, message: 'no such repository' });
  });

  it('does not ask again at once for a picture that would not come, and fetches one picture once for many requests', async () => {
    const down = world({ [soupAt]: { status: 500 } });
    const s = source(down);
    for (let i = 0; i < 3; i++) await expect(s.open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502 });
    expect(down.asked).toHaveLength(1); expect(down.directory).toHaveLength(1);
    const again = source(world({ [soupAt]: { status: 500 } }), { retryAfter: 0 });
    await expect(again.open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502 });
    await expect(again.open(`blobs/${ANN}/bafkreisoup0.jpg`)).rejects.toMatchObject({ status: 502 });
    const up = world({ [soupAt]: { status: 200, body: JPEG } });
    const many = source(up, { cacheBytes: 0 });
    const all = await Promise.all([1, 2, 3, 4, 5].map(() => many.open(`blobs/${ANN}/bafkreisoup0.jpg`)));
    expect(all.every((o) => o?.size === JPEG.length)).toBe(true);
    expect(up.asked).toHaveLength(1); // five requests at once, one fetch
    await many.open(`blobs/${ANN}/bafkreisoup0.jpg`);
    expect(up.asked).toHaveLength(2); // nothing kept in memory, so the next request fetches again
  });

  it('through the handler: the picture, its headers, and 404 for what is not indexed', async () => {
    const w = world({ [soupAt]: { status: 200, body: JPEG } });
    const srv = await startServer({ sources: [source(w)], port: 0 });
    try {
      const origin = `http://127.0.0.1:${srv.port}`;
      const listed = await (await fetch(`${origin}/media/sources/0?path=ann.example`)).json() as AtprotoEntry[];
      const soup = listed.find((e) => e.filename === 'soup.json')!;
      const res = await fetch(origin + soup.absolutePreviewURL!);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/jpeg');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
      expect(res.headers.get('content-security-policy')).toBe("default-src 'none'; sandbox");
      expect(Buffer.from(await res.arrayBuffer()).equals(JPEG)).toBe(true);
      expect((await fetch(`${origin}/sources/feed/blobs/${ANN}/bafkreiother.jpg`)).status).toBe(404);
      expect((await fetch(`${origin}/sources/feed/blobs/${BEN}/bafkreibread.webp`)).status).toBe(502);
      const record = await fetch(origin + soup.absoluteURL); // a record keeps the handler's own headers
      expect(record.headers.get('cache-control')).toBe('private, max-age=60');
    } finally { await srv.close(); }
  });
});
