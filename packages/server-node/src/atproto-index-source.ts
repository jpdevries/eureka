// A read-only media source over one AT Protocol collection across many repositories (spec 11 §4.3.1, MS-94..MS-97).
// The protocol has no network-wide listing, so the host supplies an index: a function, or the URL of an endpoint that
// answers in the shape of `com.atproto.repo.listRecords`. The source shapes what the index yields as folders: `recent/`,
// the newest records of every repository, and one folder per repository. By default it reads the index and nothing else:
// no DID is resolved, no PDS is asked, no blob is fetched, because those addresses come from whoever published a record.
// `blobs` turns on a guarded route that serves the pictures indexed records reference (MS-98).
import { Readable } from 'node:stream';
import { ZipFile } from 'yazl';
import { encodePathForURL, normalizePath, joinPath, basename, renderTextThumbnail } from '@markuptips/eureka-core';
import type { Entry, Source, TreeNode } from '@markuptips/eureka-core';
import { READ_ONLY } from '@markuptips/eureka-core';
import { DEFAULT_TREE_DEPTH, PathError, clampDepth, type MediaSource } from './fs-source.js';
import { AtprotoClient, blobRefs, isHandle, tidTime, type BlobRef, type DidDocument } from './atproto/client.js';
import { BlockedError, guardedGet, imageTypeOf, readCapped, type Lookup, type Transport } from './atproto/guarded.js';
import { extensionFor, titleOf, type AtprotoEntry } from './atproto-source.js';

/** One record as an index yields it: the `listRecords` row, plus what an index knows that a repository does not say. */
export interface AtprotoIndexRecord {
  /** `at://{did}/{collection}/{rkey}`. With a handle as the authority, `did` has to name the repository. */
  uri: string;
  cid: string;
  value: Record<string, unknown>;
  did?: string;
  /** The repository's handle, as the index vouches for it; it names the repository's folder. */
  handle?: string;
  /** When the record was made or indexed (ISO 8601 or ms); the record's own `createdAt`, then a TID key's time, otherwise. */
  createdAt?: string | number;
  indexedAt?: string | number;
}
export interface AtprotoIndexPage { records: AtprotoIndexRecord[]; cursor?: string }
/** Asked once per page, newest records first; the `cursor` of one answer is handed back for the next. */
export type AtprotoIndex = (request: { collection: string; limit: number; cursor?: string }) => Promise<AtprotoIndexPage>;

export interface AtprotoIndexSourceOptions {
  id: Source['id'];
  name: string;
  /** The lexicon to list, as an NSID (`app.bsky.feed.post`). One collection a source. */
  collection: string;
  /**
   * Where the records come from: a function, or the URL of an endpoint asked `GET {url}?collection=&limit=&cursor=`
   * that answers `{ records: [{ uri, cid, value }], cursor }`, the body of `com.atproto.repo.listRecords`.
   */
  index: AtprotoIndex | string;
  /** How many of the newest records `recent/` lists (default 200); 0 leaves the folder out. */
  recent?: number;
  /** The most records read from the index (default 5 000), newest first. */
  maxRecords?: number;
  /** Records asked for per page (default 100). */
  pageSize?: number;
  /** How long the index is reused, in ms (default 300 000, five minutes); after that it is served stale while it is read again. */
  cacheTtl?: number;
  /**
   * Serve the pictures that indexed records reference, at `{urlPrefix}/blobs/{did}/{cid}.{ext}` (11 MS-98). Off by
   * default: with it on, this server fetches from servers that strangers chose (each repository's PDS, as its DID
   * document names it), guarded as MS-98 says. The host pays for the bytes, and they are served from its own origin.
   */
  blobs?: boolean | AtprotoIndexBlobOptions;
  urlPrefix?: string;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

export interface AtprotoIndexBlobOptions {
  /** The largest picture served, in bytes (default 10 485 760, 10 MB). A larger one is refused, before it is fetched when the record declares its size. */
  maxBytes?: number;
  /** The PLC directory that says where a `did:plc` repository lives (default `https://plc.directory`). The one address in this route that the host chooses. */
  plcDirectory?: string;
  /** How long a repository's PDS is remembered, in ms (default 3 600 000, an hour). */
  identityTtl?: number;
  /** Pictures fetched at the same time (default 4); the rest wait their turn. */
  concurrency?: number;
  /** Bytes of fetched pictures kept in memory for the next request (default 33 554 432, 32 MB; 0 keeps none). */
  cacheBytes?: number;
  /** For the whole fetch of one picture, in ms (default 20 000). */
  timeoutMs?: number;
  /** How long a picture that could not be fetched is not asked for again, in ms (default 60 000). */
  retryAfter?: number;
  /** Name resolution and the connection, injectable for tests; see `atproto/guarded.ts`. */
  lookup?: Lookup;
  transport?: Transport;
}

const RECENT = 'recent';
const BLOBS = 'blobs';
/** What the route serves: raster pictures a browser draws. Never SVG, which is a document that can run script on the origin serving it. */
const SERVED = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif']);
/** A `did:plc` identifier: 24 base32 characters. The only DID method the route resolves (MS-98). */
const PLC = /^did:plc:[a-z2-7]{24}$/;
const BLOB_PATH = /^blobs\/(did:plc:[a-z2-7]{24})\/([A-Za-z0-9]{8,256})(?:\.[a-z0-9]{1,8})?$/;
const BLOB_HEADERS = { 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" }; // a content id names its bytes for good; the bytes are a stranger's, so they are never sniffed and never a document
const THUMB_BYTES = 8192;
const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]{1,512}$/;
const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/;
const CID = /^[A-Za-z0-9]{8,256}$/;
const AT_URI = /^at:\/\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)$/;

interface RecordNode { did: string; handle?: string; rkey: string; cid: string; uri: string; value: Record<string, unknown>; json: Buffer; time: number; blobs: BlobRef[] }
interface Built { nodes: RecordNode[]; repos: Map<string, { did: string; handle?: string; nodes: RecordNode[] }>; byPath: Map<string, RecordNode>; /** `{did}/{cid}` of every picture the route may serve (MS-98); empty with the route off. */ blobs: Set<string> }
interface Snapshot extends Built { at: number; complete: boolean }

const timeOfRow = (v: unknown): number => { const t = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) && t > 0 ? t : NaN; };

/** A row of the index as a record of `collection`, or null when it is not one: the index is read as data and never trusted for shape (MS-95). */
function indexRecord(row: unknown, collection: string): RecordNode | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as Partial<AtprotoIndexRecord>;
  const m = typeof r.uri === 'string' ? AT_URI.exec(r.uri) : null;
  if (!m || m[2] !== collection) return null;
  const did = DID.test(m[1]!) ? m[1]! : typeof r.did === 'string' && DID.test(r.did) ? r.did : null;
  const rkey = m[3]!;
  if (!did || !RKEY.test(rkey) || rkey === '.' || rkey === '..') return null;
  if (typeof r.cid !== 'string' || !CID.test(r.cid) || !r.value || typeof r.value !== 'object' || Array.isArray(r.value)) return null;
  const handle = typeof r.handle === 'string' && r.handle.length <= 253 && isHandle(r.handle) ? r.handle.toLowerCase() : undefined;
  const times = [timeOfRow(r.createdAt), timeOfRow(r.indexedAt), timeOfRow(r.value.createdAt), tidTime(rkey) ?? NaN];
  return {
    did, ...(handle ? { handle } : {}), rkey, cid: r.cid, uri: `at://${did}/${collection}/${rkey}`, value: r.value,
    json: Buffer.from(JSON.stringify(r.value, null, 2) + '\n'), time: times.find((t) => Number.isFinite(t)) ?? 0, blobs: blobRefs(r.value)
  };
}

export function createAtprotoIndexSource(opts: AtprotoIndexSourceOptions): MediaSource {
  if (!/^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9-]+)+$/.test(opts.collection)) throw new TypeError(`collection must be an NSID, got ${JSON.stringify(opts.collection)}`);
  const urlPrefix = (opts.urlPrefix ?? `/sources/${encodeURIComponent(opts.name)}`).replace(/\/+$/, '');
  const ttl = opts.cacheTtl ?? 300_000;
  const maxRecords = Math.max(1, opts.maxRecords ?? 5000);
  const pageSize = Math.max(1, opts.pageSize ?? 100);
  const recentCount = Math.max(0, opts.recent ?? 200);
  const fetchImpl = opts.fetch ?? globalThis.fetch;
  const log = opts.log ?? (() => {});
  const collection = opts.collection;
  const blobOpts: AtprotoIndexBlobOptions | null = opts.blobs === true ? {} : opts.blobs || null;
  const maxBlob = Math.max(1, blobOpts?.maxBytes ?? 10 * 1024 * 1024);
  /** May the route serve this reference? A picture type, within the size the record declares, in a repository whose DID the route resolves. */
  const servable = (did: string, b: BlobRef): boolean => !!blobOpts && PLC.test(did) && CID.test(b.cid) && SERVED.has(b.mimeType.split(';')[0]!.trim().toLowerCase()) && !(typeof b.size === 'number' && b.size > maxBlob);
  const blobPath = (did: string, b: BlobRef) => `${BLOBS}/${did}/${b.cid}${extensionFor(b.mimeType)}`;

  /** A URL index: one GET a page, answered in the `listRecords` shape; its failures map as MS-08 asks. */
  const ask: AtprotoIndex = typeof opts.index === 'function' ? opts.index : async (request) => {
    const url = new URL(opts.index as string);
    url.searchParams.set('collection', request.collection);
    url.searchParams.set('limit', String(request.limit));
    if (request.cursor) url.searchParams.set('cursor', request.cursor);
    let res: Response;
    try { res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) }); } catch { throw new PathError('the AT Protocol index did not answer', 502); }
    if (!res.ok) { await res.body?.cancel(); throw new PathError(`the AT Protocol index answered ${res.status}`, res.status === 429 ? 503 : 502); }
    try { return (await res.json()) as AtprotoIndexPage; } catch { throw new PathError('the AT Protocol index answered something that is not JSON', 502); }
  };

  let current: Snapshot | null = null;
  let loading: Promise<void> | null = null;
  /** Settles as soon as there is any snapshot to answer `recent/` from. */
  let first: Promise<void> | null = null;
  const thumbs = new Map<string, { svg: string; etag: string }>();

  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const urlFor = (rel: string) => `${urlPrefix}/${encodePathForURL(rel)}`;

  /** Records as folders: newest first, one folder per repository named by its handle, or by its DID when the index gave none or another repository holds that name. */
  function build(records: RecordNode[]): Built {
    const nodes = [...records].sort((a, b) => b.time - a.time || byName(a.uri, b.uri));
    const byDid = new Map<string, { did: string; handle?: string; nodes: RecordNode[] }>();
    for (const n of nodes) {
      const repo = byDid.get(n.did) ?? { did: n.did, nodes: [] as RecordNode[] };
      if (!repo.handle && n.handle) repo.handle = n.handle; // the newest record that names one
      repo.nodes.push(n); byDid.set(n.did, repo);
    }
    const repos = new Map<string, { did: string; handle?: string; nodes: RecordNode[] }>();
    for (const repo of [...byDid.values()].sort((a, b) => byName(a.did, b.did))) repos.set(repo.handle && !repos.has(repo.handle) ? repo.handle : repo.did, repo);
    const byPath = new Map<string, RecordNode>();
    for (const [name, repo] of repos) for (const n of repo.nodes) byPath.set(joinPath(name, `${n.rkey}.json`), n);
    const nameOf = new Map([...repos].map(([name, repo]) => [repo.did, name]));
    for (const n of nodes.slice(0, recentCount)) byPath.set(joinPath(RECENT, recentName(n, nameOf.get(n.did)!)), n);
    const blobs = new Set<string>();
    if (blobOpts) for (const n of nodes) for (const b of n.blobs) if (servable(n.did, b)) blobs.add(`${n.did}/${b.cid}`);
    return { nodes, repos, byPath, blobs };
  }
  /** In `recent/` two repositories can hold the same key, so a record is named by its key and its repository (MS-94). */
  const recentName = (n: RecordNode, repo: string) => `${n.rkey}.${repo}.json`;

  /**
   * Page through the index up to `maxRecords`. An index can take seconds a page, so the first read publishes twice: once
   * when `recent/` can be answered, again when everything is in (MS-96).
   */
  async function load(announce: () => void): Promise<void> {
    const seen = new Set<string>();
    const records: RecordNode[] = [];
    const cursors = new Set<string>();
    let cursor: string | undefined, staged = false;
    while (records.length < maxRecords) {
      let page: AtprotoIndexPage;
      try { page = await ask({ collection, limit: pageSize, ...(cursor ? { cursor } : {}) }); }
      catch (err) { if (err instanceof PathError) throw err; throw new PathError('the AT Protocol index failed', 502); } // a host's function: its message stays out of the answer (MS-08)
      const rows = Array.isArray(page?.records) ? page.records : [];
      for (const row of rows) {
        const n = indexRecord(row, collection);
        if (!n || seen.has(n.uri)) continue; // not a record of this collection, or a page that overlaps the last
        seen.add(n.uri); records.push(n);
        if (records.length >= maxRecords) break;
      }
      const next = typeof page?.cursor === 'string' && page.cursor ? page.cursor : undefined;
      const done = !next || !rows.length || cursors.has(next) || records.length >= maxRecords; // a cursor seen before would loop for good
      if (!done && !staged && !current && recentCount > 0 && records.length >= recentCount) { staged = true; current = { at: Date.now(), complete: false, ...build(records) }; announce(); }
      if (done) break;
      cursors.add(next!); cursor = next;
    }
    current = { at: Date.now(), complete: true, ...build(records) };
    log(`atproto index ${opts.name}: ${records.length} ${collection} records in ${current.repos.size} repositories`);
  }

  function refresh(): Promise<void> {
    if (!loading) {
      let announce = () => {};
      first = new Promise<void>((resolve) => { announce = resolve; });
      loading = load(announce).finally(() => { loading = null; });
      loading.then(announce, announce); // whoever waits on `first` then looks at `current`, or at the failure through `loading`
      loading.catch((err: unknown) => { log(`atproto index ${opts.name}: ${(err as Error)?.message ?? String(err)}`); });
    }
    return loading;
  }

  /** The snapshot to answer from. A stale one is served while it is read again; only the very first read makes anyone wait, `recent/` the least (MS-96). */
  async function snapshot(needComplete: boolean): Promise<Snapshot> {
    if (current && (current.complete || !needComplete)) {
      if (Date.now() - current.at >= ttl && current.complete) void refresh().catch(() => {});
      return current;
    }
    const whole = refresh();
    if (needComplete) await whole; else { await first; if (!current) await whole; }
    return current!;
  }

  function cleanPath(p: string): string {
    const rel = normalizePath(p);
    if (rel.split('/').some((seg) => seg === '..' || seg === '.')) throw new PathError('path escapes the source', 400);
    return rel;
  }
  /** A path as the API hands it over (decoded) or as the file route does (still encoded). */
  const lookup = <T>(map: Map<string, T>, p: string): { rel: string; hit: T | undefined } => {
    const rel = cleanPath(p);
    const hit = map.get(rel);
    if (hit !== undefined) return { rel, hit };
    let decoded: string; try { decoded = cleanPath(decodeURIComponent(p)); } catch { return { rel, hit: undefined }; }
    return { rel: decoded, hit: map.get(decoded) };
  };

  function recordEntry(dir: string, filename: string, n: RecordNode): AtprotoEntry {
    const rel = joinPath(dir, filename);
    const title = titleOf(n.value);
    const blobs = n.blobs.map((b) => (servable(n.did, b) ? { ...b, url: urlFor(blobPath(n.did, b)) } : b)); // with the route on, a picture says where this server serves it (MS-98)
    const picture = blobs.find((b) => b.url);
    return {
      directory: dir, path: rel, filename, absoluteURL: urlFor(rel),
      absolutePreviewURL: picture?.url ?? `${urlPrefix}/__thumb/${encodePathForURL(rel)}?v=${n.cid.slice(-16)}`, // the record's first picture, else its JSON as a text thumbnail; the content id is the version (11 MS-04d)
      editedOn: n.time, fileSize: n.json.length, ...(n.time ? { createdOn: n.time } : {}), ...(title ? { title } : {}), ...(picture?.alt ? { alt: picture.alt } : {}),
      card: collection, // 11 MS-04f
      atproto: { did: n.did, cid: n.cid, uri: n.uri, collection, rkey: n.rkey, ...(n.handle ? { handle: n.handle } : {}), ...(blobs.length ? { blobs } : {}) }
    };
  }
  const folderEntry = (name: string, time = 0, extra: object = {}): Entry => ({ directory: name, path: name, foldername: name, absoluteURL: urlFor(name), editedOn: time, fileSize: 0, ...extra });
  const sortEntries = (es: Entry[]) => es.sort((a, b) => byName(a.filename ?? a.foldername ?? '', b.filename ?? b.foldername ?? ''));

  async function listDirectory(dir: string): Promise<Entry[]> {
    const rel = cleanPath(dir);
    if (rel === RECENT && recentCount > 0) {
      const s = await snapshot(false);
      const nameOf = new Map([...s.repos].map(([name, repo]) => [repo.did, name]));
      return sortEntries(s.nodes.slice(0, recentCount).map((n) => recordEntry(RECENT, recentName(n, nameOf.get(n.did)!), n)));
    }
    const s = await snapshot(true);
    if (rel === '/') {
      const repos = [...s.repos].map(([name, repo]) => folderEntry(name, repo.nodes[0]?.time ?? 0, { atproto: { did: repo.did, ...(repo.handle ? { handle: repo.handle } : {}) } }));
      return sortEntries([...(recentCount > 0 ? [folderEntry(RECENT, s.nodes[0]?.time ?? 0)] : []), ...repos]);
    }
    const { rel: name, hit: repo } = lookup(s.repos, dir);
    if (!repo) throw new PathError(`no such directory: ${rel}`, 404);
    return sortEntries(repo.nodes.map((n) => recordEntry(name, `${n.rkey}.json`, n)));
  }

  async function listTree(cd = '/', depth = DEFAULT_TREE_DEPTH): Promise<TreeNode[]> {
    const rel = cleanPath(cd);
    if (clampDepth(depth) < 1) return [];
    const s = await snapshot(true);
    if (rel === '/') return [...(recentCount > 0 ? [RECENT] : []), ...[...s.repos.keys()].sort(byName)].map((name) => ({ name, cd: name, children: [] }));
    if (!(rel === RECENT && recentCount > 0) && !lookup(s.repos, cd).hit) throw new PathError(`no such directory: ${rel}`, 404);
    return [];
  }

  /** The indexed record at a path, or undefined: a record the index did not yield does not open (MS-97). */
  async function recordAt(p: string): Promise<{ rel: string; node: RecordNode } | undefined> {
    let probe: string; try { probe = cleanPath(p); } catch { return undefined; }
    if (probe === '/' || !probe.includes('/')) return undefined;
    const s = await snapshot(!(probe.startsWith(`${RECENT}/`) && recentCount > 0));
    let found: { rel: string; hit: RecordNode | undefined }; try { found = lookup(s.byPath, p); } catch { return undefined; }
    return found.hit ? { rel: found.rel, node: found.hit } : undefined;
  }

  // ---- the blob route (MS-98): off unless `blobs` is set ----
  const pdsCache = new Map<string, { origin: string; at: number }>();
  const fetching = new Map<string, Promise<{ data: Buffer; contentType: string } | null>>();
  const kept = new Map<string, { data: Buffer; contentType: string }>(); // recently served pictures, oldest first
  const failed = new Map<string, { until: number; error: PathError | null }>(); // what a fetch answered when it gave no picture, for a minute
  let keptBytes = 0, running = 0;
  const waiting: Array<() => void> = [];
  const refused = (why: string, status = 502): never => { throw new PathError(why, status); };

  /** The PDS a `did:plc` document names, from the PLC directory the host chose. Where it points is checked when it is asked (`guardedGet`), not here. */
  async function pdsOf(did: string): Promise<string> {
    const hit = pdsCache.get(did);
    if (hit && Date.now() - hit.at < (blobOpts?.identityTtl ?? 3_600_000)) return hit.origin;
    const directory = (blobOpts?.plcDirectory ?? 'https://plc.directory').replace(/\/+$/, '');
    let res: Response;
    try { res = await fetchImpl(`${directory}/${did}`, { headers: { accept: 'application/did+ld+json, application/json' }, signal: AbortSignal.timeout(10_000) }); } catch { return refused('the PLC directory did not answer'); }
    if (!res.ok) { await res.body?.cancel(); return refused(res.status === 404 || res.status === 410 ? 'no such repository' : 'the PLC directory did not answer', res.status === 404 || res.status === 410 ? 404 : res.status === 429 ? 503 : 502); }
    let doc: DidDocument; try { doc = (await res.json()) as DidDocument; } catch { return refused('the PLC directory did not answer'); }
    const origin = doc && doc.id === did ? AtprotoClient.pdsOf(doc) : null;
    if (!origin) return refused('the repository names no server', 404);
    pdsCache.set(did, { origin, at: Date.now() });
    if (pdsCache.size > 2000) pdsCache.delete(pdsCache.keys().next().value as string);
    return origin;
  }

  /** One picture from its repository's PDS, through the guard: every hop vetted, the size capped, the type read from the bytes. */
  async function fetchBlob(did: string, cid: string): Promise<{ data: Buffer; contentType: string } | null> {
    if (running >= Math.max(1, blobOpts?.concurrency ?? 4)) await new Promise<void>((go) => waiting.push(go)); // woken with the slot of the fetch that finished
    else running++;
    try {
      const origin = await pdsOf(did);
      const res = await guardedGet(`${origin}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(cid)}`, { ...(blobOpts?.lookup ? { lookup: blobOpts.lookup } : {}), ...(blobOpts?.transport ? { transport: blobOpts.transport } : {}), timeoutMs: blobOpts?.timeoutMs ?? 20_000 });
      if (res.status !== 200) { res.body.destroy(); if (res.status === 404 || res.status === 400) return null; return refused('the picture could not be fetched', res.status === 429 ? 503 : 502); }
      if (Number(res.headers['content-length']) > maxBlob) { res.body.destroy(); return refused('the picture is larger than this server serves'); }
      const data = await readCapped(res.body, maxBlob);
      if (!data) return refused('the picture is larger than this server serves');
      const contentType = imageTypeOf(data);
      if (!contentType) return refused('that is not a picture this server serves');
      return { data, contentType };
    } catch (err) {
      if (err instanceof PathError) throw err;
      log(`atproto index ${opts.name}: blob ${did}/${cid}: ${err instanceof BlockedError ? `refused, ${err.message}` : (err as Error)?.message ?? String(err)}`);
      return refused('the picture could not be fetched'); // whatever went wrong upstream stays out of the answer (MS-08)
    } finally { const next = waiting.shift(); if (next) next(); else running--; }
  }

  const remember = (key: string, error: PathError | null) => {
    failed.set(key, { until: Date.now() + (blobOpts?.retryAfter ?? 60_000), error });
    if (failed.size > 5000) failed.delete(failed.keys().next().value as string);
  };

  /** The picture at a `blobs/{did}/{cid}.{ext}` path: only one an indexed record references, so a request names nothing the index did not. */
  async function blobAt(p: string): Promise<{ data: Buffer; contentType: string } | null> {
    if (!blobOpts) return null;
    let rel: string; try { rel = decodeURIComponent(p); } catch { return null; }
    const m = BLOB_PATH.exec(rel);
    if (!m) return null;
    const key = `${m[1]}/${m[2]}`;
    let s = await snapshot(false);
    if (!s.blobs.has(key) && !s.complete) s = await snapshot(true);
    if (!s.blobs.has(key)) return null;
    const hit = kept.get(key);
    if (hit) { kept.delete(key); kept.set(key, hit); return hit; }
    const miss = failed.get(key); // a picture that would not come is not asked for again at once: a request here must not become a stream of requests there
    if (miss) { if (miss.until > Date.now()) { if (miss.error) throw miss.error; return null; } failed.delete(key); }
    let job = fetching.get(key);
    if (!job) { job = fetchBlob(m[1]!, m[2]!).finally(() => { fetching.delete(key); }); fetching.set(key, job); }
    let got: { data: Buffer; contentType: string } | null;
    try { got = await job; } catch (err) { if (err instanceof PathError) remember(key, err); throw err; }
    if (!got) remember(key, null);
    const room = Math.max(0, blobOpts.cacheBytes ?? 32 * 1024 * 1024);
    if (got && got.data.length <= room && !kept.has(key)) {
      kept.set(key, got); keptBytes += got.data.length;
      while (keptBytes > room) { const [oldest, v] = kept.entries().next().value as [string, { data: Buffer }]; kept.delete(oldest); keptBytes -= v.data.length; }
    }
    return got;
  }

  const readOnly = (): never => { throw new PathError(`${opts.name} is read-only`, 403); };
  const sliced = (buf: Buffer, contentType: string, range?: { start: number; end?: number }) => {
    if (!range) return { stream: Readable.from([buf]), size: buf.length, contentType };
    const start = range.start, end = Math.min(range.end ?? buf.length - 1, buf.length - 1);
    if (start >= buf.length) return { stream: Readable.from([]), size: buf.length, contentType, start, end: start - 1 };
    return { stream: Readable.from([buf.subarray(start, end + 1)]), size: buf.length, contentType, start, end };
  };

  return {
    id: opts.id, name: opts.name,
    capabilities: { ...READ_ONLY },
    listTree,
    listDirectory,
    upload: async () => readOnly(),
    createDirectory: async () => readOnly(),
    rename: async () => readOnly(),
    move: async () => readOnly(),
    copy: async () => readOnly(),
    remove: async () => readOnly(),
    removeMany: async () => readOnly(),
    async zip(dir, filenames) {
      const zip = new ZipFile();
      const used = new Set<string>();
      for (const name of filenames) {
        const found = await recordAt(joinPath(cleanPath(dir), name));
        if (!found) continue; // not indexed: left out of the archive
        const safe = basename(found.rel).replace(/[^A-Za-z0-9._~-]/g, '_'); // a DID's colons are no good in an archive
        if (used.has(safe)) continue;
        used.add(safe); zip.addBuffer(found.node.json, safe);
      }
      zip.end();
      return zip.outputStream as unknown as Readable;
    },
    async open(p, range) {
      if (/^blobs(\/|%2F)/i.test(p)) { // the blob route (MS-98); no folder is called `blobs`, a repository's name has a dot or a colon
        const blob = await blobAt(p);
        return blob ? { ...sliced(blob.data, blob.contentType, range), headers: BLOB_HEADERS } : null;
      }
      const found = await recordAt(p);
      return found ? sliced(found.node.json, 'application/json; charset=utf-8', range) : null;
    },
    async thumbnail(p) { // 02 HTML-66c: the record's JSON as a text thumbnail, cached by CID
      const found = await recordAt(p);
      if (!found) return null;
      const { node, rel } = found;
      const hit = thumbs.get(node.cid);
      if (hit) { thumbs.delete(node.cid); thumbs.set(node.cid, hit); return hit; }
      const entry = { svg: renderTextThumbnail(node.json.subarray(0, THUMB_BYTES).toString('utf8'), { filename: basename(rel) }), etag: `"t-${node.cid.slice(-16)}"` };
      thumbs.set(node.cid, entry); if (thumbs.size > 500) thumbs.delete(thumbs.keys().next().value as string);
      return entry;
    }
  };
}
