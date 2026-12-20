import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createAtprotoSource, startServer, blobRefs, tidTime, extensionFor, titleOf, type AtprotoEntry } from '../src/index.js';
import { startFakePds, blobRef, type FakePds } from './fake-pds.js';

const specDir = path.resolve(__dirname, '../../../spec/schema');
const ajv = new Ajv2020({ allErrors: true, strict: false }); addFormats(ajv);
for (const f of await fs.readdir(specDir)) if (f.endsWith('.json')) ajv.addSchema(JSON.parse(await fs.readFile(path.join(specDir, f), 'utf8')));
const base = 'https://eureka.markup.tips/spec/3/schema/';
const validEntries = ajv.compile({ type: 'array', items: { $ref: base + 'entry.json' } });
const validTree = ajv.compile({ type: 'array', items: { $ref: base + 'tree-node.json' } });

/** A TID for a time: 13 base32-sortable characters of (microseconds << 10 | clock id). */
const TID_CHARS = '234567abcdefghijklmnopqrstuvwxyz';
function tid(ms: number, clock = 0): string { let v = (BigInt(ms) * 1000n << 10n) | BigInt(clock); let s = ''; for (let i = 0; i < 13; i++) { s = TID_CHARS[Number(v & 31n)] + s; v >>= 5n; } return s; }

describe('AT Protocol helpers', () => {
  it('reads the time out of a TID and nothing out of other keys', () => {
    expect(tidTime(tid(Date.parse('2024-03-10T12:00:00Z'), 7))).toBe(Date.parse('2024-03-10T12:00:00Z'));
    expect(tidTime('self')).toBeUndefined(); expect(tidTime('2222222222222')).toBeUndefined(); expect(tidTime(tid(Date.parse('1999-01-01T00:00:00Z')))).toBeUndefined(); // 13 characters, but no time a repo could have
  });
  it('finds blob references with the alt text and aspect ratio of their parent, in both shapes', () => {
    const refs = blobRefs({ text: 'hi', embed: { $type: 'app.bsky.embed.images', images: [{ alt: ' A turtle ', image: blobRef('bafkimg', 'image/png', 3), aspectRatio: { width: 4, height: 3 } }, { alt: '', image: blobRef('bafkimg2', 'image/jpeg', 9) }] }, avatar: { cid: 'bafklegacy', mimeType: 'image/jpeg' } });
    expect(refs).toEqual([{ cid: 'bafkimg', mimeType: 'image/png', size: 3, alt: 'A turtle', aspectRatio: { width: 4, height: 3 } }, { cid: 'bafkimg2', mimeType: 'image/jpeg', size: 9 }, { cid: 'bafklegacy', mimeType: 'image/jpeg' }]);
    expect(blobRefs({ ref: { $link: 'x' } })).toEqual([]); // no $type: a link, not a blob
  });
  it('names a blob by its declared type and titles a record by its first human string', () => {
    expect(extensionFor('image/jpeg')).toBe('.jpg'); expect(extensionFor('video/mp4')).toBe('.mp4'); expect(extensionFor('image/bmp')).toBe('.bmp'); expect(extensionFor('application/x-thing')).toBe('.bin'); expect(extensionFor(undefined)).toBe('.bin');
    expect(titleOf({ text: 'First line\nsecond' })).toBe('First line'); expect(titleOf({ displayName: 'Alice', description: 'x' })).toBe('Alice'); expect(titleOf({ subject: { uri: 'at://x' } })).toBeUndefined();
    expect(titleOf({ text: 'x'.repeat(200) })).toHaveLength(120);
  });
});

describe('an AT Protocol repository as a read-only media source over a fake PDS (11 MS-90..MS-93)', () => {
  let pds: FakePds, origin: string, close: () => Promise<void>;
  const api = (p: string) => `${origin}/media${p}`;
  const j = async (r: Response) => ({ status: r.status, body: await r.json() });
  const names = (body: unknown) => (body as Array<{ filename?: string; foldername?: string }>).map((e) => e.filename ?? e.foldername);
  const find = (body: unknown, name: string) => (body as AtprotoEntry[]).find((e) => e.filename === name)!;
  const POST = 'app.bsky.feed.post', PROFILE = 'app.bsky.actor.profile', LIKE = 'app.bsky.feed.like';
  const CID = { avatar: 'bafkreiavatar000000000000000000000000000000000000000000', png: 'bafkreipng00000000000000000000000000000000000000000000000', mp4: 'bafkreimp400000000000000000000000000000000000000000000000', orphan: 'bafkreiorphan0000000000000000000000000000000000000000000' };
  const T1 = Date.parse('2024-01-10T12:00:00Z'), T2 = Date.parse('2024-02-10T12:00:00Z'), T3 = Date.parse('2024-03-10T12:00:00Z');
  const RK = { first: tid(T1), video: tid(T2), untimed: tid(T3) };
  let firstUri: string, profileUri: string;

  beforeAll(async () => {
    pds = await startFakePds();
    profileUri = pds.addRecord(PROFILE, 'self', { $type: PROFILE, displayName: 'Alice', description: 'Turtles, mostly.', avatar: blobRef(CID.avatar, 'image/jpeg', 6), createdAt: '2023-12-01T00:00:00Z' }).uri;
    firstUri = pds.addRecord(POST, RK.first, { $type: POST, text: 'First post\nwith a picture', createdAt: new Date(T1).toISOString(), embed: { $type: 'app.bsky.embed.images', images: [{ alt: 'A turtle on a log', image: blobRef(CID.png, 'image/png', 3), aspectRatio: { width: 4, height: 3 } }] } }).uri;
    pds.addRecord(POST, RK.video, { $type: POST, text: 'Video / slash', createdAt: new Date(T2).toISOString(), embed: { $type: 'app.bsky.embed.video', video: blobRef(CID.mp4, 'video/mp4', 6), aspectRatio: { width: 16, height: 9 } } });
    pds.addRecord(POST, RK.untimed, { $type: POST, text: 'No createdAt here' }); // the time comes from the TID then
    for (let i = 0; i < 250; i++) pds.addRecord(POST, tid(Date.parse('2024-04-01T00:00:00Z') + i * 60_000), { $type: POST, text: `Post ${i}`, createdAt: new Date(Date.parse('2024-04-01T00:00:00Z') + i * 60_000).toISOString() });
    pds.addRecord(LIKE, tid(T3 + 1), { $type: LIKE, subject: { uri: firstUri, cid: 'bafy' }, createdAt: new Date(T3 + 1).toISOString() });
    pds.addBlob({ cid: CID.avatar, mimeType: 'image/jpeg', bytes: Buffer.from('avatar') });
    pds.addBlob({ cid: CID.png, mimeType: 'image/png', bytes: Buffer.from('png') });
    pds.addBlob({ cid: CID.mp4, mimeType: 'video/mp4', bytes: Buffer.from('video!') });
    pds.addBlob({ cid: CID.orphan, mimeType: 'application/octet-stream', bytes: Buffer.from('orphan') });
    // the handle host, for well-known resolution: https://alice.test/.well-known/atproto-did answered by the fake
    const viaWellKnown: typeof fetch = (input, init) => { const u = String(input instanceof Request ? input.url : input); return fetch(u.startsWith('https://alice.test/') ? `${pds.origin}/${u.slice('https://alice.test/'.length)}` : u, init); };
    const sources = [
      createAtprotoSource({ id: 0, name: 'at', identifier: pds.did, plcDirectory: pds.plcDirectory }), // DID → PLC directory → PDS
      createAtprotoSource({ id: 1, name: 'posts', identifier: `@${pds.handle}`, pds: pds.origin, collections: [POST, 'app.bsky.actor.*'], blobs: false, maxRecords: 120 }), // handle resolved by the PDS; allowlist; capped
      createAtprotoSource({ id: 2, name: 'direct', identifier: pds.handle, plcDirectory: pds.plcDirectory, fetch: viaWellKnown, resolveTxt: async () => [], directBlobs: true, collections: [PROFILE] }) // handle → well-known → DID → PLC → PDS; blobs linked to the PDS
    ];
    const started = await startServer({ sources, port: 0, basePath: '/' });
    origin = `http://127.0.0.1:${started.port}`; close = started.close;
  });
  afterAll(async () => { await close(); await pds.close(); });

  it('lists the repo\'s collections and `blobs/` as folders, one level deep, honouring the allowlist (MS-90)', async () => {
    const root = await j(await fetch(api('/sources/0?path=/')));
    expect(root.status).toBe(200); expect(validEntries(root.body), JSON.stringify(validEntries.errors)).toBe(true);
    expect(names(root.body)).toEqual([PROFILE, LIKE, POST, 'blobs']);
    expect((root.body as Entry[])[0]).toMatchObject({ foldername: PROFILE, path: PROFILE, directory: PROFILE, absoluteURL: `/sources/at/${PROFILE}`, fileSize: 0 });
    const tree = await j(await fetch(api('/sources/0')));
    expect(tree.status).toBe(200); expect(validTree(tree.body), JSON.stringify(validTree.errors)).toBe(true);
    expect(tree.body).toEqual([PROFILE, LIKE, POST, 'blobs'].map((name) => ({ name, cd: name, children: [] })));
    expect((await j(await fetch(api(`/sources/0?tree=${POST}`)))).body).toEqual([]);
    expect((await fetch(api('/sources/0?tree=nope'))).status).toBe(404);
    expect((await fetch(api(`/sources/0?path=${POST}/deeper`))).status).toBe(404);
    expect((await fetch(api('/sources/0?path=com.example.unknown'))).status).toBe(404);
    expect(names((await j(await fetch(api('/sources/1?path=/')))).body)).toEqual([PROFILE, POST]); // the allowlist, exact and by prefix; no blobs folder
    expect(pds.calls('com.atproto.repo.describeRepo')).toBe(2); // once per source; the PLC directory answered the DID document
    expect(pds.requests.filter((r) => r.startsWith(`GET /plc/`)).length).toBe(1);
    expect(pds.calls('com.atproto.identity.resolveHandle')).toBe(1); // source 1 asked its PDS for the handle
  });

  it('lists records as `{rkey}.json` with a title, the at:// URI, times from createdAt or the TID, and a text thumbnail (MS-91)', async () => {
    const profile = await j(await fetch(api(`/sources/0?path=${PROFILE}`)));
    expect(profile.status).toBe(200); expect(validEntries(profile.body), JSON.stringify(validEntries.errors)).toBe(true);
    const self = find(profile.body, 'self.json');
    const json = JSON.stringify(pds.records.get(PROFILE)!.get('self')!.value, null, 2) + '\n';
    expect(self).toMatchObject({
      path: `${PROFILE}/self.json`, directory: PROFILE, filename: 'self.json', absoluteURL: `/sources/at/${PROFILE}/self.json`, absolutePreviewURL: `/sources/at/__thumb/${PROFILE}/self.json?v=${(self as { atproto: { cid: string } }).atproto.cid.slice(-16)}`, // versioned by the record's cid (MS-04d)
      editedOn: Date.parse('2023-12-01T00:00:00Z'), createdOn: Date.parse('2023-12-01T00:00:00Z'), fileSize: Buffer.byteLength(json), title: 'Alice',
      card: PROFILE, // 11 MS-04f: a record names its collection, so a host can draw the lexicon as a card
      atproto: { did: pds.did, uri: profileUri, collection: PROFILE, rkey: 'self' }
    });
    expect(self.atproto.cid).toMatch(/^bafyrei/);
    const posts = await j(await fetch(api(`/sources/0?path=${POST}`)));
    expect(names(posts.body)).toEqual([...names(posts.body)].sort()); // code-point order, like every other source
    const first = find(posts.body, `${RK.first}.json`);
    expect(first).toMatchObject({ title: 'First post', editedOn: T1, atproto: { uri: firstUri, rkey: RK.first } });
    expect(find(posts.body, `${RK.untimed}.json`).editedOn).toBe(T3); // no createdAt: the TID's time
    expect(find((await j(await fetch(api(`/sources/0?path=${LIKE}`)))).body, `${tid(T3 + 1)}.json`).title).toBeUndefined(); // a like has no human string
    // the bytes: the record's JSON, with Range; the thumbnail route renders it as text (02 HTML-66c)
    const r = await fetch(`${origin}/sources/at/${PROFILE}/self.json`);
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toContain('application/json'); expect(await r.text()).toBe(json);
    const part = await fetch(`${origin}/sources/at/${PROFILE}/self.json`, { headers: { range: 'bytes=0-0' } });
    expect(part.status).toBe(206); expect(await part.text()).toBe('{');
    expect((await fetch(`${origin}/sources/at/${PROFILE}/self.json`, { headers: { range: 'bytes=99999-' } })).status).toBe(416);
    const th = await fetch(`${origin}/sources/at/__thumb/${PROFILE}/self.json`);
    expect(th.status).toBe(200); expect(th.headers.get('content-type')).toContain('image/svg+xml'); expect(await th.text()).toContain('displayName');
    expect((await fetch(`${origin}/sources/at/${PROFILE}/nope.json`)).status).toBe(404);
    expect((await fetch(`${origin}/sources/at/${PROFILE}`)).status).toBe(404);
  });

  it('pages listRecords 100 at a time up to maxRecords, caches the listing, and opens a record past the cap through getRecord (MS-92)', async () => {
    const before = pds.calls('com.atproto.repo.listRecords');
    const posts = await j(await fetch(api(`/sources/0?path=${POST}`)));
    expect((posts.body as unknown[]).length).toBe(253);
    expect(pds.calls('com.atproto.repo.listRecords') - before).toBe(0); // the earlier test listed it: cached
    expect(pds.requests.filter((r) => r.includes('com.atproto.repo.listRecords') && r.includes(`collection=${POST}`) && !r.includes('cursor=')).length).toBe(1); // one chain of three pages so far
    expect(pds.requests.filter((r) => r.includes('com.atproto.repo.listRecords') && r.includes(`collection=${POST}`)).length).toBe(3);
    const capped = await j(await fetch(api(`/sources/1?path=${POST}`)));
    expect((capped.body as unknown[]).length).toBe(120); // maxRecords: the newest 120
    expect(names(capped.body)).not.toContain(`${RK.first}.json`); // the oldest post fell past the cap
    const gets = pds.calls('com.atproto.repo.getRecord');
    const direct = await fetch(`${origin}/sources/posts/${POST}/${RK.first}.json`); // but still opens
    expect(direct.status).toBe(200); expect((await direct.json()).text).toBe('First post\nwith a picture');
    expect(pds.calls('com.atproto.repo.getRecord') - gets).toBe(1);
    expect(pds.requests.filter((r) => r.includes('com.atproto.repo.listRecords') && r.includes(`collection=${POST}`)).length).toBe(5); // three pages for the full listing, two for the capped one
  });

  it('lists blobs as `blobs/{cid}.{ext}` with the type, alt and proportions their records give them, serving the bytes with Range (MS-91, MS-92)', async () => {
    const before = pds.calls('com.atproto.sync.listBlobs'), lists = pds.calls('com.atproto.repo.listRecords');
    const blobs = await j(await fetch(api('/sources/0?path=blobs')));
    expect(blobs.status).toBe(200); expect(validEntries(blobs.body), JSON.stringify(validEntries.errors)).toBe(true);
    expect(names(blobs.body)).toEqual([`${CID.avatar}.jpg`, `${CID.mp4}.mp4`, `${CID.orphan}.bin`, `${CID.png}.png`]);
    expect(find(blobs.body, `${CID.png}.png`)).toMatchObject({
      path: `blobs/${CID.png}.png`, directory: 'blobs', absoluteURL: `/sources/at/blobs/${CID.png}.png`, absolutePreviewURL: `/sources/at/blobs/${CID.png}.png`,
      fileSize: 3, dimensions: [4, 3], alt: 'A turtle on a log', editedOn: T1, createdOn: T1, atproto: { did: pds.did, cid: CID.png, mimeType: 'image/png', refs: [firstUri] }
    });
    expect(find(blobs.body, `${CID.avatar}.jpg`)).not.toHaveProperty('card'); // a blob is a file, not a record
    expect(find(blobs.body, `${CID.avatar}.jpg`)).toMatchObject({ fileSize: 6, editedOn: Date.parse('2023-12-01T00:00:00Z'), atproto: { mimeType: 'image/jpeg', refs: [profileUri] } });
    expect(find(blobs.body, `${CID.avatar}.jpg`).dimensions).toBeUndefined();
    expect(find(blobs.body, `${CID.mp4}.mp4`)).toMatchObject({ dimensions: [16, 9], atproto: { mimeType: 'video/mp4' } });
    expect(find(blobs.body, `${CID.orphan}.bin`)).toMatchObject({ fileSize: 0, editedOn: 0, atproto: { mimeType: 'application/octet-stream', refs: [] } }); // no record names it
    expect(pds.calls('com.atproto.sync.listBlobs') - before).toBe(1);
    expect(pds.calls('com.atproto.repo.listRecords') - lists).toBe(0); // the index reused the cached collections
    await fetch(api('/sources/0?path=blobs'));
    expect(pds.calls('com.atproto.sync.listBlobs') - before).toBe(1); // the index is cached too
    // bytes through the handler, Range forwarded to the PDS
    const r = await fetch(`${origin}/sources/at/blobs/${CID.png}.png`);
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('image/png'); expect(await r.text()).toBe('png');
    const part = await fetch(`${origin}/sources/at/blobs/${CID.mp4}.mp4`, { headers: { range: 'bytes=0-4' } });
    expect(part.status).toBe(206); expect(part.headers.get('content-range')).toBe('bytes 0-4/6'); expect(await part.text()).toBe('video');
    expect((await fetch(`${origin}/sources/at/blobs/${CID.mp4}.mp4`, { headers: { range: 'bytes=99-' } })).status).toBe(416);
    pds.ranges = false; // a PDS that ignores Range: the whole blob as 200, which browsers accept
    const whole = await fetch(`${origin}/sources/at/blobs/${CID.mp4}.mp4`, { headers: { range: 'bytes=0-4' } });
    expect(whole.status).toBe(200); expect(await whole.text()).toBe('video!');
    pds.ranges = true;
    expect((await fetch(`${origin}/sources/at/blobs/bafkreinothing.bin`)).status).toBe(404);
    expect((await fetch(`${origin}/sources/at/__thumb/blobs/${CID.png}.png`)).status).toBe(404); // no text thumbnail of a blob
  });

  it('links blobs straight to the PDS with `directBlobs`, after resolving the handle through its well-known file (MS-90)', async () => {
    const blobs = await j(await fetch(api('/sources/2?path=blobs')));
    expect(blobs.status).toBe(200);
    const avatar = find(blobs.body, `${CID.avatar}.jpg`);
    expect(avatar.absoluteURL).toBe(`${pds.origin}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(pds.did)}&cid=${CID.avatar}`);
    expect(avatar.atproto.refs).toEqual([profileUri]); // only the allowed collection was indexed
    expect(find(blobs.body, `${CID.png}.bin`).atproto.refs).toEqual([]); // the post that names it is not listed by this source, so neither its type nor its reference is known
    expect(pds.requests.filter((r) => r.startsWith('GET /.well-known/atproto-did')).length).toBe(1);
    expect(names((await j(await fetch(api('/sources/2?path=/')))).body)).toEqual([PROFILE, 'blobs']);
  });

  it('refuses every mutation with 403 without asking the PDS (MS-09)', async () => {
    const before = pds.requests.length;
    const fd = new FormData(); fd.append('eureka__uploadFiles', new File(['x'], 'x.txt'));
    expect((await j(await fetch(api(`/sources/0?path=${POST}`), { method: 'POST', body: fd }))).status).toBe(403);
    expect((await j(await fetch(api('/sources/0?path=newdir'), { method: 'PUT' }))).status).toBe(403);
    expect((await j(await fetch(api(`/sources/0?path=${PROFILE}/self.json&name=me.json`), { method: 'PUT' }))).status).toBe(403);
    expect((await j(await fetch(api(`/sources/0?path=${PROFILE}/self.json`), { method: 'DELETE' }))).status).toBe(403);
    expect(pds.requests.length).toBe(before);
    const sources = await j(await fetch(api('/sources')));
    expect((sources.body as Array<{ name: string; capabilities?: Record<string, boolean> }>).find((s) => s.name === 'at')!.capabilities).toEqual({ upload: false, createDirectory: false, rename: false, delete: false, move: false });
  });

  it('zips chosen records and blobs', async () => {
    const zf = new FormData(); zf.append('cd', 'blobs'); zf.append('cs', '0'); zf.append('zip_file[]', `${CID.png}.png`); zf.append('zip_file[]', 'bafkreinothing.bin');
    const z = await fetch(api('/attachments/0'), { method: 'POST', body: zf });
    expect(z.status).toBe(200); const buf = Buffer.from(await z.arrayBuffer());
    expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304'); expect(buf.includes(Buffer.from(`${CID.png}.png`))).toBe(true); expect(buf.includes(Buffer.from('bafkreinothing'))).toBe(false);
    const rf = new FormData(); rf.append('cd', PROFILE); rf.append('cs', '0'); rf.append('zip_file[]', 'self.json');
    const rz = await fetch(api('/attachments/0'), { method: 'POST', body: rf });
    expect(rz.status).toBe(200); expect(Buffer.from(await rz.arrayBuffer()).includes(Buffer.from('self.json'))).toBe(true);
  });

  it('maps an unknown repo or handle to 404 and throttling to 503, answering from the cache meanwhile (MS-08, MS-92)', async () => {
    const nobody = createAtprotoSource({ id: 9, name: 'nobody', identifier: 'did:plc:nobody2222222222222222222', plcDirectory: pds.plcDirectory });
    await expect(nobody.listDirectory('/')).rejects.toMatchObject({ name: 'PathError', status: 404 });
    const noHandle = createAtprotoSource({ id: 9, name: 'nohandle', identifier: 'bob.test', pds: pds.origin });
    await expect(noHandle.listDirectory('/')).rejects.toMatchObject({ name: 'PathError', status: 404 });
    pds.rateLimited = true;
    try {
      const cold = createAtprotoSource({ id: 9, name: 'cold', identifier: pds.did, pds: pds.origin });
      await expect(cold.listDirectory('/')).rejects.toMatchObject({ name: 'PathError', status: 503 });
      expect((await fetch(api(`/sources/0?path=${PROFILE}`))).status).toBe(200); // within the TTL the listing is served without the PDS
    } finally { pds.rateLimited = false; }
  });
});

type Entry = { filename?: string; foldername?: string; path: string; directory: string; absoluteURL: string; fileSize: number };
