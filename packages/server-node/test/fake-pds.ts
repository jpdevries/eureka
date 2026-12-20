// An in-memory AT Protocol PDS: `describeRepo`, `listRecords` (newest first, `limit` ≤ 100, `cursor`), `getRecord`,
// `listBlobs` (`limit` ≤ 1 000, `cursor`), `getBlob` (optionally honouring `Range`), `identity.resolveHandle`, plus a
// PLC directory at `/plc/{did}` and the repo's handle host (`/.well-known/atproto-did`) so discovery can be tested.
import http from 'node:http';

export interface FakeBlob { cid: string; mimeType: string; bytes: Buffer }
export interface FakePds {
  origin: string; plcDirectory: string; did: string; handle: string;
  records: Map<string, Map<string, { cid: string; value: Record<string, unknown> }>>; // collection → rkey → record
  blobs: Map<string, FakeBlob>;
  requests: string[];
  /** Count of XRPC calls by method name. */
  calls(nsid: string): number;
  /** Answer every XRPC call with 429 RateLimitExceeded. */ rateLimited: boolean;
  /** Honour `Range` on getBlob with 206 (default true); off, the whole blob is sent as 200. */ ranges: boolean;
  addRecord(collection: string, rkey: string, value: Record<string, unknown>): { uri: string; cid: string };
  addBlob(b: FakeBlob): FakeBlob;
  close(): Promise<void>;
}

export async function startFakePds({ did = 'did:plc:fake22222222222222222222', handle = 'alice.test' } = {}): Promise<FakePds> {
  const records: FakePds['records'] = new Map();
  const blobs = new Map<string, FakeBlob>();
  const requests: string[] = [];
  const state = { rateLimited: false, ranges: true };
  let origin = '';
  let cidSeq = 0;

  const json = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => { const buf = Buffer.from(JSON.stringify(body)); res.writeHead(status, { 'content-type': 'application/json', 'content-length': buf.length, ...headers }); res.end(buf); };
  const xerr = (res: http.ServerResponse, status: number, error: string, message = error) => json(res, status, { error, message });
  const isRepo = (repo: string | null) => repo === did || repo === handle;

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    requests.push(`${req.method} ${url.pathname}${url.search}`);
    if (url.pathname === `/plc/${did}`) return json(res, 200, { '@context': ['https://www.w3.org/ns/did/v1'], id: did, alsoKnownAs: [`at://${handle}`], service: [{ id: '#atproto_pds', type: 'AtprotoPersonalDataServer', serviceEndpoint: origin }] });
    if (url.pathname.startsWith('/plc/')) return json(res, 404, { message: 'DID not registered' });
    if (url.pathname === '/.well-known/atproto-did') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(`${did}\n`); }
    if (!url.pathname.startsWith('/xrpc/')) { res.writeHead(404); return res.end(); }
    const nsid = url.pathname.slice('/xrpc/'.length);
    if (state.rateLimited) return xerr(res, 429, 'RateLimitExceeded', 'Rate Limit Exceeded');
    const q = (k: string) => url.searchParams.get(k);
    if (nsid === 'com.atproto.identity.resolveHandle') return q('handle') === handle ? json(res, 200, { did }) : xerr(res, 400, 'InvalidRequest', 'Unable to resolve handle');
    if (nsid === 'com.atproto.repo.describeRepo') {
      if (!isRepo(q('repo'))) return xerr(res, 400, 'RepoNotFound', `Could not find repo: ${q('repo')}`);
      return json(res, 200, { handle, did, didDoc: { id: did }, collections: [...records.keys()].filter((c) => records.get(c)!.size > 0).sort(), handleIsCorrect: true });
    }
    if (nsid === 'com.atproto.repo.listRecords') {
      if (!isRepo(q('repo'))) return xerr(res, 400, 'RepoNotFound', `Could not find repo: ${q('repo')}`);
      const limit = Number(q('limit') ?? 50);
      if (!(limit >= 1 && limit <= 100)) return xerr(res, 400, 'InvalidRequest', 'limit must be between 1 and 100');
      const all = [...(records.get(q('collection') ?? '')?.entries() ?? [])].sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0)); // newest (largest rkey) first
      const cursor = q('cursor');
      const from = cursor ? all.findIndex(([rk]) => rk === cursor) + 1 : 0;
      const page = all.slice(from, from + limit);
      return json(res, 200, { records: page.map(([rkey, r]) => ({ uri: `at://${did}/${q('collection')}/${rkey}`, cid: r.cid, value: r.value })), ...(from + limit < all.length ? { cursor: page[page.length - 1]![0] } : {}) });
    }
    if (nsid === 'com.atproto.repo.getRecord') {
      if (!isRepo(q('repo'))) return xerr(res, 400, 'RepoNotFound', `Could not find repo: ${q('repo')}`);
      const r = records.get(q('collection') ?? '')?.get(q('rkey') ?? '');
      return r ? json(res, 200, { uri: `at://${did}/${q('collection')}/${q('rkey')}`, cid: r.cid, value: r.value }) : xerr(res, 400, 'RecordNotFound', `Could not locate record: at://${did}/${q('collection')}/${q('rkey')}`);
    }
    if (nsid === 'com.atproto.sync.listBlobs') {
      if (q('did') !== did) return xerr(res, 400, 'RepoNotFound', `Could not find repo: ${q('did')}`);
      const limit = Number(q('limit') ?? 500);
      if (!(limit >= 1 && limit <= 1000)) return xerr(res, 400, 'InvalidRequest', 'limit must be between 1 and 1000');
      const all = [...blobs.keys()].sort();
      const cursor = q('cursor');
      const from = cursor ? all.indexOf(cursor) + 1 : 0;
      const page = all.slice(from, from + limit);
      return json(res, 200, { cids: page, ...(from + limit < all.length ? { cursor: page[page.length - 1] } : {}) });
    }
    if (nsid === 'com.atproto.sync.getBlob') {
      if (q('did') !== did) return xerr(res, 400, 'RepoNotFound', `Could not find repo: ${q('did')}`);
      const b = blobs.get(q('cid') ?? '');
      if (!b) return xerr(res, 404, 'BlobNotFound', 'Blob not found');
      const m = state.ranges ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '') : null;
      if (m && (m[1] || m[2])) {
        const start = m[1] ? Number(m[1]) : Math.max(0, b.bytes.length - Number(m[2]));
        const end = m[1] && m[2] ? Math.min(Number(m[2]), b.bytes.length - 1) : b.bytes.length - 1;
        if (start >= b.bytes.length) { res.writeHead(416, { 'content-range': `bytes */${b.bytes.length}` }); return res.end(); }
        res.writeHead(206, { 'content-type': b.mimeType, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${b.bytes.length}`, 'accept-ranges': 'bytes' });
        return res.end(b.bytes.subarray(start, end + 1));
      }
      res.writeHead(200, { 'content-type': b.mimeType, 'content-length': b.bytes.length });
      return res.end(b.bytes);
    }
    xerr(res, 501, 'MethodNotImplemented', `no route ${nsid}`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return {
    origin, plcDirectory: `${origin}/plc`, did, handle, records, blobs, requests,
    calls: (nsid) => requests.filter((r) => r.includes(`/xrpc/${nsid}?`) || r.endsWith(`/xrpc/${nsid}`)).length,
    get rateLimited() { return state.rateLimited; }, set rateLimited(v) { state.rateLimited = v; },
    get ranges() { return state.ranges; }, set ranges(v) { state.ranges = v; },
    addRecord(collection, rkey, value) {
      if (!records.has(collection)) records.set(collection, new Map());
      const cid = `bafyrei${(++cidSeq).toString(36).padStart(52, 'q')}`;
      records.get(collection)!.set(rkey, { cid, value });
      return { uri: `at://${did}/${collection}/${rkey}`, cid };
    },
    addBlob(b) { blobs.set(b.cid, b); return b; },
    close: () => new Promise<void>((r, j) => server.close((e) => (e ? j(e) : r())))
  };
}

/** A `{ $type: "blob" }` reference as records carry them. */
export const blobRef = (cid: string, mimeType: string, size: number) => ({ $type: 'blob', ref: { $link: cid }, mimeType, size });
