// A read-only media source over one AT Protocol collection across many repositories (spec 11 §4.3.1, MS-94..MS-97).
// The protocol has no network-wide listing, so the host supplies an index: a function, or the URL of an endpoint that
// answers in the shape of `com.atproto.repo.listRecords`. The source shapes what the index yields as folders: `recent/`,
// the newest records of every repository, and one folder per repository. It reads the index and nothing else: no DID is
// resolved, no PDS is asked, no blob is fetched, because those addresses come from whoever published a record.
import { Readable } from 'node:stream';
import { ZipFile } from 'yazl';
import { encodePathForURL, normalizePath, joinPath, basename, renderTextThumbnail } from '@markuptips/eureka-core';
import type { Entry, Source, TreeNode } from '@markuptips/eureka-core';
import { READ_ONLY } from '@markuptips/eureka-core';
import { DEFAULT_TREE_DEPTH, PathError, clampDepth, type MediaSource } from './fs-source.js';
import { blobRefs, isHandle, tidTime, type BlobRef } from './atproto/client.js';
import { titleOf, type AtprotoEntry } from './atproto-source.js';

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
  urlPrefix?: string;
  fetch?: typeof fetch;
  log?: (line: string) => void;
}

const RECENT = 'recent';
const THUMB_BYTES = 8192;
const DID = /^did:[a-z]+:[A-Za-z0-9._:%-]{1,512}$/;
const RKEY = /^[A-Za-z0-9._:~-]{1,512}$/;
const CID = /^[A-Za-z0-9]{8,256}$/;
const AT_URI = /^at:\/\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)$/;

interface RecordNode { did: string; handle?: string; rkey: string; cid: string; uri: string; value: Record<string, unknown>; json: Buffer; time: number; blobs: BlobRef[] }
interface Built { nodes: RecordNode[]; repos: Map<string, { did: string; handle?: string; nodes: RecordNode[] }>; byPath: Map<string, RecordNode> }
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
    return { nodes, repos, byPath };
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
    return {
      directory: dir, path: rel, filename, absoluteURL: urlFor(rel), absolutePreviewURL: `${urlPrefix}/__thumb/${encodePathForURL(rel)}?v=${n.cid.slice(-16)}`, // the content id is the version (11 MS-04d)
      editedOn: n.time, fileSize: n.json.length, ...(n.time ? { createdOn: n.time } : {}), ...(title ? { title } : {}),
      card: collection, // 11 MS-04f
      atproto: { did: n.did, cid: n.cid, uri: n.uri, collection, rkey: n.rkey, ...(n.handle ? { handle: n.handle } : {}), ...(n.blobs.length ? { blobs: n.blobs } : {}) }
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
