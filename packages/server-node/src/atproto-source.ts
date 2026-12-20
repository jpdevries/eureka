// A read-only media source over one AT Protocol repository (spec 11 §4.3, MS-90..MS-93): a Bluesky account, or any
// repo on any PDS. Its collections are folders of `{rkey}.json` records and its blobs sit under `blobs/`, named by
// CID with the extension their records give them. Everything is public and unauthenticated; the driver never logs in.
import path from 'node:path';
import { Readable } from 'node:stream';
import { ZipFile } from 'yazl';
import { encodePathForURL, normalizePath, joinPath, basename, renderTextThumbnail } from '@markuptips/eureka-core';
import type { Entry, Source, TreeNode } from '@markuptips/eureka-core';
import { READ_ONLY } from '@markuptips/eureka-core';
import { DEFAULT_TREE_DEPTH, MIME, PathError, clampDepth, type MediaSource } from './fs-source.js';
import { sanitizeFilename } from './multipart.js';
import { AtprotoClient, AtprotoError, PdsClient, blobRefs, isDid, tidTime, type AtprotoClientOptions, type BlobRef, type RepoRecord } from './atproto/client.js';

export interface AtprotoSourceOptions {
  id: Source['id'];
  name: string;
  /** The repository: a handle (`alice.bsky.social`) or a DID (`did:plc:…`, `did:web:…`). Resolved once, on the first request. */
  identifier: string;
  /** The repo's PDS (`https://pds.example`); discovered from the DID document when left out. */
  pds?: string;
  /** The collections to list, as NSIDs (`app.bsky.feed.post`) or prefixes (`app.bsky.*`); every collection the repo has when left out. */
  collections?: string[];
  /** List the repo's blobs under `blobs/` (default true). */
  blobs?: boolean;
  /** Link blobs straight to the PDS (`com.atproto.sync.getBlob`) so the server never proxies their bytes; default false, served through the handler. */
  directBlobs?: boolean;
  urlPrefix?: string;
  /** How long listings and the blob index are reused, in ms (default 300 000, five minutes). */
  cacheTtl?: number;
  /** The most records one collection lists (default 5 000); older ones are not shown but still open by key. */
  maxRecords?: number;
  /** The most blobs listed (default 5 000). */
  maxBlobs?: number;
  plcDirectory?: string;
  fetch?: typeof fetch;
  /** DNS TXT lookup for handle resolution; injectable for tests. */
  resolveTxt?: AtprotoClientOptions['resolveTxt'];
}

/** What an entry of this source carries beyond the common fields (MS-93). A record has `uri`; a blob has `mimeType` and `refs`. */
export interface AtprotoDetails {
  did: string;
  cid: string;
  /** The record's `at://` URI. */
  uri?: string;
  collection?: string;
  rkey?: string;
  /** The MIME type the referencing record declares for a blob. */
  mimeType?: string;
  /** The `at://` URIs of the records that reference a blob; empty when none of the listed records does. */
  refs?: string[];
  /** From an index (MS-97): the repository's handle as the index gave it. */
  handle?: string;
  /** From an index (MS-97): the blobs a record references, as data; the index source serves none of them. */
  blobs?: BlobRef[];
}
export type AtprotoEntry = Entry & { filename: string; title?: string; atproto: AtprotoDetails };

const BLOBS = 'blobs';
const THUMB_BYTES = 8192;
/** The extension a blob gets from its declared type; the first extension in the MIME table otherwise, `.bin` for the unknown. */
const PREFERRED_EXT: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp', 'image/avif': '.avif', 'image/heic': '.heic', 'image/svg+xml': '.svg', 'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'application/pdf': '.pdf', 'text/plain': '.txt', 'application/json': '.json', 'text/vtt': '.vtt' };
const EXT_BY_MIME = new Map<string, string>();
for (const [ext, mime] of Object.entries(MIME)) if (!EXT_BY_MIME.has(mime)) EXT_BY_MIME.set(mime, ext);
export function extensionFor(mimeType: string | undefined): string {
  const m = (mimeType ?? '').split(';')[0]!.trim().toLowerCase();
  return PREFERRED_EXT[m] ?? EXT_BY_MIME.get(m) ?? '.bin';
}
/** A label for a record, from the first human-readable string a lexicon tends to carry; undefined when it has none (MS-91). */
export function titleOf(value: Record<string, unknown>): string | undefined {
  for (const k of ['displayName', 'name', 'title', 'text', 'description']) {
    const v = value[k];
    if (typeof v === 'string' && v.trim()) { const line = v.trim().split(/\r?\n/)[0]!.trim(); return line.length > 120 ? `${line.slice(0, 119)}…` : line; }
  }
  return undefined;
}

interface RecordNode { rkey: string; cid: string; uri: string; value: Record<string, unknown>; json: Buffer; time: number }
interface BlobNode { cid: string; ref?: BlobRef; refs: string[]; time: number }

export function createAtprotoSource(opts: AtprotoSourceOptions): MediaSource {
  const client = new AtprotoClient({ ...(opts.fetch ? { fetch: opts.fetch } : {}), ...(opts.plcDirectory ? { plcDirectory: opts.plcDirectory } : {}), ...(opts.resolveTxt ? { resolveTxt: opts.resolveTxt } : {}) });
  const urlPrefix = (opts.urlPrefix ?? `/sources/${encodeURIComponent(opts.name)}`).replace(/\/+$/, '');
  const ttl = opts.cacheTtl ?? 300_000;
  const maxRecords = opts.maxRecords ?? 5000;
  const maxBlobs = opts.maxBlobs ?? 5000;
  const withBlobs = opts.blobs ?? true;
  const fresh = (at: number) => Date.now() - at < ttl;

  /** Resolved once: the repo's DID, its PDS and the collections it has. */
  let repo: { at: number; did: string; handle?: string; pds: PdsClient; collections: string[] } | undefined;
  const records = new Map<string, { at: number; nodes: RecordNode[] }>(); // by collection
  let blobIndex: { at: number; nodes: BlobNode[] } | undefined;
  const thumbs = new Map<string, { svg: string; etag: string }>();

  const urlFor = (rel: string) => `${urlPrefix}/${encodePathForURL(rel)}`;
  function cleanPath(p: string): string {
    const rel = normalizePath(decodeURIComponentSafe(p));
    if (rel.split('/').some((seg) => seg === '..' || seg === '.')) throw new PathError('path escapes the source', 400);
    return rel;
  }
  const allowed = (nsid: string): boolean => !opts.collections || opts.collections.some((c) => (c.endsWith('*') ? nsid.startsWith(c.slice(0, -1)) : nsid === c));
  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const toPathError = (err: unknown): never => { if (err instanceof AtprotoError) throw new PathError(err.message, err.status); throw err; };

  /** Handle or DID → DID document → PDS, then `describeRepo` for the collections (MS-90). */
  async function theRepo() {
    if (repo && fresh(repo.at)) return repo;
    try {
      const id = opts.identifier.replace(/^@/, '').replace(/^at:\/\//, '').trim();
      let did: string | null = null, pds: PdsClient | null = null;
      if (isDid(id)) did = id;
      else if (opts.pds) { pds = client.pds(opts.pds); did = await pds.resolveHandle(id); }
      else did = await client.resolveHandle(id);
      if (!did) throw new PathError(`no such AT Protocol handle: ${id}`, 404);
      if (!pds) {
        if (opts.pds) pds = client.pds(opts.pds);
        else {
          const doc = await client.didDocument(did);
          const origin = doc && AtprotoClient.pdsOf(doc);
          if (!origin) throw new PathError(`no PDS in the DID document of ${did}`, 404);
          pds = client.pds(origin);
        }
      }
      const desc = await pds.describeRepo(did);
      const collections = desc.collections.filter(allowed).sort(byName);
      repo = { at: Date.now(), did: desc.did, ...(desc.handle ? { handle: desc.handle } : {}), pds, collections };
      return repo;
    } catch (err) { return toPathError(err); }
  }

  const timeOf = (r: RepoRecord, rkey: string): number => { const c = r.value.createdAt; const t = typeof c === 'string' ? Date.parse(c) : NaN; return Number.isFinite(t) ? t : tidTime(rkey) ?? 0; };
  const nodeOf = (r: RepoRecord): RecordNode => { const rkey = r.uri.slice(r.uri.lastIndexOf('/') + 1); return { rkey, cid: r.cid, uri: r.uri, value: r.value, json: Buffer.from(JSON.stringify(r.value, null, 2) + '\n'), time: timeOf(r, rkey) }; };

  /** A collection's records, newest first as the PDS lists them, paged 100 at a time up to `maxRecords`, cached `cacheTtl` (MS-92). */
  async function recordsOf(collection: string): Promise<RecordNode[]> {
    const hit = records.get(collection);
    if (hit && fresh(hit.at)) return hit.nodes;
    const { did, pds } = await theRepo();
    try {
      const items = await pds.all((cursor) => pds.listRecords(did, collection, { limit: 100, ...(cursor ? { cursor } : {}) }), maxRecords);
      const nodes = items.map(nodeOf);
      records.set(collection, { at: Date.now(), nodes });
      return nodes;
    } catch (err) { return toPathError(err); }
  }

  /** The repo's blobs joined with every reference the listed records make to them (MS-92): one `listBlobs` page per 1 000 plus the collections' listings, four collections at a time. */
  async function theBlobs(): Promise<BlobNode[]> {
    if (blobIndex && fresh(blobIndex.at)) return blobIndex.nodes;
    const { did, pds, collections } = await theRepo();
    try {
      const cids = await pds.all((cursor) => pds.listBlobs(did, { limit: 1000, ...(cursor ? { cursor } : {}) }), maxBlobs);
      const refs = new Map<string, { ref: BlobRef; uris: string[]; time: number }>();
      const listed: RecordNode[][] = [];
      for (let i = 0; i < collections.length; i += 4) listed.push(...await Promise.all(collections.slice(i, i + 4).map(recordsOf))); // four cursor chains in flight, as the S3 tree does
      for (const nodes of listed) for (const n of nodes) for (const ref of blobRefs(n.value)) {
        const known = refs.get(ref.cid);
        if (known) { known.uris.push(n.uri); if (!known.ref.alt && ref.alt) known.ref.alt = ref.alt; if (!known.ref.aspectRatio && ref.aspectRatio) known.ref.aspectRatio = ref.aspectRatio; if (n.time > known.time) known.time = n.time; }
        else refs.set(ref.cid, { ref, uris: [n.uri], time: n.time });
      }
      const nodes = cids.map((cid): BlobNode => { const r = refs.get(cid); return r ? { cid, ref: r.ref, refs: r.uris, time: r.time } : { cid, refs: [], time: 0 }; });
      blobIndex = { at: Date.now(), nodes };
      return nodes;
    } catch (err) { return toPathError(err); }
  }

  const blobName = (b: BlobNode) => `${b.cid}${extensionFor(b.ref?.mimeType)}`;
  const blobUrl = (did: string, pds: PdsClient, b: BlobNode) => (opts.directBlobs ? `${pds.origin}/xrpc/com.atproto.sync.getBlob?did=${encodeURIComponent(did)}&cid=${encodeURIComponent(b.cid)}` : urlFor(joinPath(BLOBS, blobName(b))));

  function recordEntry(collection: string, n: RecordNode, did: string): AtprotoEntry {
    const filename = `${n.rkey}.json`;
    const rel = joinPath(collection, filename);
    const title = titleOf(n.value);
    return {
      directory: collection, path: rel, filename, absoluteURL: urlFor(rel), absolutePreviewURL: `${urlPrefix}/__thumb/${encodePathForURL(rel)}?v=${n.cid.slice(-16)}`, // the record's content id is its version (11 MS-04d)
      editedOn: n.time, fileSize: n.json.length, ...(n.time ? { createdOn: n.time } : {}), ...(title ? { title } : {}),
      card: collection, // 11 MS-04f: a host draws a lexicon by naming it
      atproto: { did, cid: n.cid, uri: n.uri, collection, rkey: n.rkey }
    };
  }
  function blobEntry(b: BlobNode, did: string, pds: PdsClient): AtprotoEntry {
    const filename = blobName(b);
    const rel = joinPath(BLOBS, filename);
    const url = blobUrl(did, pds, b);
    const ar = b.ref?.aspectRatio;
    return {
      directory: BLOBS, path: rel, filename, absoluteURL: url, absolutePreviewURL: url,
      editedOn: b.time, fileSize: b.ref?.size ?? 0, ...(b.time ? { createdOn: b.time } : {}),
      ...(ar ? { dimensions: [ar.width, ar.height] as [number, number] } : {}), ...(b.ref?.alt ? { alt: b.ref.alt } : {}),
      atproto: { did, cid: b.cid, mimeType: b.ref?.mimeType ?? 'application/octet-stream', refs: b.refs }
    };
  }
  const folderEntry = (name: string): Entry => ({ directory: name, path: name, foldername: name, absoluteURL: urlFor(name), editedOn: 0, fileSize: 0 });
  const sortEntries = (es: Entry[]) => es.sort((a, b) => byName(a.filename ?? a.foldername ?? '', b.filename ?? b.foldername ?? ''));

  async function listDirectory(dir: string): Promise<Entry[]> {
    const rel = cleanPath(dir);
    const r = await theRepo();
    if (rel === '/') return sortEntries([...r.collections, ...(withBlobs ? [BLOBS] : [])].map(folderEntry));
    if (rel.includes('/')) throw new PathError(`no such directory: ${rel}`, 404); // collections and blobs hold no folders
    if (rel === BLOBS && withBlobs) return sortEntries((await theBlobs()).map((b) => blobEntry(b, r.did, r.pds)));
    if (!r.collections.includes(rel)) throw new PathError(`no such directory: ${rel}`, 404);
    return sortEntries((await recordsOf(rel)).map((n) => recordEntry(rel, n, r.did)));
  }

  async function listTree(cd = '/', depth = DEFAULT_TREE_DEPTH): Promise<TreeNode[]> {
    const rel = cleanPath(cd);
    const r = await theRepo();
    if (clampDepth(depth) < 1) return [];
    const folders = [...r.collections, ...(withBlobs ? [BLOBS] : [])].sort(byName);
    if (rel === '/') return folders.map((name) => ({ name, cd: name, children: [] }));
    if (!folders.includes(rel)) throw new PathError(`no such directory: ${rel}`, 404);
    return [];
  }

  /** The record at `{collection}/{rkey}.json`: from the listing when it has it, else `getRecord` (a record past `maxRecords` still opens). */
  async function resolveRecord(rel: string): Promise<{ node: RecordNode; collection: string }> {
    const collection = rel.slice(0, rel.indexOf('/')), name = basename(rel);
    const r = await theRepo();
    if (!collection || rel.indexOf('/') !== rel.lastIndexOf('/') || !name.endsWith('.json') || !r.collections.includes(collection)) throw new PathError(`no such file: ${rel}`, 404);
    const rkey = name.slice(0, -'.json'.length);
    const cached = records.get(collection);
    const hit = cached && fresh(cached.at) ? cached.nodes.find((n) => n.rkey === rkey) : undefined;
    if (hit) return { node: hit, collection };
    try {
      const rec = await r.pds.getRecord(r.did, collection, rkey);
      if (!rec) throw new PathError(`no such file: ${rel}`, 404);
      return { node: nodeOf(rec), collection };
    } catch (err) { return toPathError(err); }
  }
  const cidOf = (name: string) => { const i = name.indexOf('.'); return i > 0 ? name.slice(0, i) : name; };
  const isBlobPath = (rel: string) => rel.startsWith(`${BLOBS}/`) && !rel.slice(BLOBS.length + 1).includes('/') && withBlobs;
  const readOnly = (): never => { throw new PathError(`${opts.name} is read-only`, 403); };
  const sliced = (buf: Buffer, contentType: string, range?: { start: number; end?: number }) => {
    if (!range) return { stream: Readable.from([buf]), size: buf.length, contentType };
    const start = range.start, end = Math.min(range.end ?? buf.length - 1, buf.length - 1);
    if (start >= buf.length) return { stream: Readable.from([]), size: buf.length, contentType, start, end: start - 1 };
    return { stream: Readable.from([buf.subarray(start, end + 1)]), size: buf.length, contentType, start, end };
  };

  const source: MediaSource = {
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
      const rel = cleanPath(dir);
      const r = await theRepo();
      const zip = new ZipFile();
      for (const n of filenames) {
        const p = joinPath(rel, sanitizeFilename(n));
        if (isBlobPath(p)) {
          const res = await r.pds.getBlob(r.did, cidOf(basename(p))).catch(() => null);
          if (res?.body) zip.addReadStream(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), basename(p));
          continue;
        }
        try { const { node } = await resolveRecord(p); zip.addBuffer(node.json, basename(p)); } catch { /* not there: left out of the archive */ }
      }
      zip.end();
      return zip.outputStream as unknown as Readable;
    },
    async open(p, range) {
      let rel: string; try { rel = cleanPath(p); } catch { return null; }
      if (rel === '/' || !rel.includes('/')) return null;
      if (isBlobPath(rel)) {
        const r = await theRepo();
        let res: Response | null; try { res = await r.pds.getBlob(r.did, cidOf(basename(rel)), range); } catch (err) { return toPathError(err); }
        if (!res) return null;
        const declared = MIME[path.extname(rel).toLowerCase()];
        const contentType = declared ?? res.headers.get('content-type') ?? 'application/octet-stream';
        const toStream = () => (res.body ? Readable.fromWeb(res.body as import('node:stream/web').ReadableStream) : Readable.from([]));
        const total = Number(/\/(\d+)$/.exec(res.headers.get('content-range') ?? '')?.[1] ?? res.headers.get('content-length') ?? 0);
        if (range && res.status === 206) { const m = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(res.headers.get('content-range') ?? ''); if (m) return { stream: toStream(), size: Number(m[3]), contentType, start: Number(m[1]), end: Number(m[2]) }; }
        if (range && res.status === 416) { await res.body?.cancel(); return { stream: Readable.from([]), size: total, contentType, start: range.start, end: range.start - 1 }; }
        return { stream: toStream(), size: total, contentType }; // the PDS ignored the range: the whole blob, which the handler sends as 200
      }
      let node: RecordNode; try { ({ node } = await resolveRecord(rel)); } catch (err) { if (err instanceof PathError && err.status === 404) return null; throw err; }
      return sliced(node.json, 'application/json; charset=utf-8', range);
    },
    async thumbnail(p) { // 02 HTML-66c: the record's JSON as a text thumbnail, cached by CID
      let rel: string; try { rel = cleanPath(p); } catch { return null; }
      if (rel === '/' || !rel.includes('/') || isBlobPath(rel)) return null;
      let node: RecordNode; try { ({ node } = await resolveRecord(rel)); } catch (err) { if (err instanceof PathError && err.status === 404) return null; throw err; }
      const hit = thumbs.get(node.cid);
      if (hit) { thumbs.delete(node.cid); thumbs.set(node.cid, hit); return hit; }
      const entry = { svg: renderTextThumbnail(node.json.subarray(0, THUMB_BYTES).toString('utf8'), { filename: basename(rel) }), etag: `"t-${node.cid.slice(-16)}"` };
      thumbs.set(node.cid, entry); if (thumbs.size > 500) thumbs.delete(thumbs.keys().next().value as string);
      return entry;
    }
  };
  return source;
}

function decodeURIComponentSafe(s: string): string { try { return decodeURIComponent(s); } catch { return s; } }
