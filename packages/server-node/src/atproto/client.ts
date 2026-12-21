// The AT Protocol over plain `fetch`, no client library: identity resolution (handle → DID → DID document → PDS) and
// the public, unauthenticated XRPC methods a read-only source needs (spec 11 §4.3). Nothing here signs or logs in.
import { promises as dns } from 'node:dns';

export interface AtprotoClientOptions {
  fetch?: typeof fetch;
  /** The PLC directory that serves `did:plc:` documents (default `https://plc.directory`). */
  plcDirectory?: string;
  /** DNS TXT lookup for handle resolution; injectable for tests. Default: `node:dns`. */
  resolveTxt?: (name: string) => Promise<string[][]>;
}

export class AtprotoError extends Error {
  constructor(message: string, public readonly status: number, public readonly error?: string) { super(message); this.name = 'AtprotoError'; }
}

export interface DidDocument { id: string; alsoKnownAs?: string[]; service?: Array<{ id: string; type: string; serviceEndpoint: string }> }
export interface RepoDescription { did: string; handle: string; collections: string[]; handleIsCorrect: boolean }
export interface RepoRecord { uri: string; cid: string; value: Record<string, unknown> }
export interface Page<T> { items: T[]; cursor?: string }

export const isDid = (s: string): boolean => s.startsWith('did:');
const HANDLE = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/i;
export const isHandle = (s: string): boolean => HANDLE.test(s);

/** Map an XRPC failure to the status the handler reports (11 MS-08): unknown things 404, throttling 503, upstream faults 502. */
function mapError(status: number, error: string | undefined, message: string): AtprotoError {
  if (status === 404 || error === 'RepoNotFound' || error === 'RecordNotFound' || error === 'BlobNotFound' || error === 'HandleNotFound') return new AtprotoError(message, 404, error);
  if (status === 429 || error === 'RateLimitExceeded' || error === 'RepoTakendown' || error === 'RepoSuspended' || error === 'RepoDeactivated') return new AtprotoError(message, 503, error);
  if (status === 401 || status === 403 || error === 'AuthRequired' || error === 'AuthMissing') return new AtprotoError(message, 403, error);
  if (status >= 500) return new AtprotoError(message, 502, error);
  return new AtprotoError(message, 400, error);
}

export class AtprotoClient {
  readonly fetch: typeof fetch;
  readonly plcDirectory: string;
  private readonly resolveTxt: (name: string) => Promise<string[][]>;

  constructor(opts: AtprotoClientOptions = {}) {
    this.fetch = opts.fetch ?? globalThis.fetch;
    this.plcDirectory = (opts.plcDirectory ?? 'https://plc.directory').replace(/\/+$/, '');
    this.resolveTxt = opts.resolveTxt ?? ((name) => dns.resolveTxt(name));
  }

  /** A handle's DID by the two methods the protocol defines: a `_atproto.{handle}` TXT record (`did=…`), then `https://{handle}/.well-known/atproto-did`. Null when neither answers. */
  async resolveHandle(handle: string): Promise<string | null> {
    const h = handle.replace(/^@/, '').toLowerCase();
    if (!isHandle(h)) return null;
    try {
      for (const rr of await this.resolveTxt(`_atproto.${h}`)) { const m = /^did=(did:[a-z]+:[A-Za-z0-9._:%-]+)$/.exec(rr.join('')); if (m) return m[1]!; }
    } catch { /* no DNS answer: try the well-known file */ }
    try {
      const res = await this.fetch(`https://${h}/.well-known/atproto-did`, { redirect: 'follow' });
      if (res.ok) { const did = (await res.text()).trim().split(/\r?\n/)[0]!.trim(); if (did.startsWith('did:')) return did; }
    } catch { /* unreachable host */ }
    return null;
  }

  /** The DID document: the PLC directory for `did:plc:`, `https://{host}/.well-known/did.json` for `did:web:`. Null when unknown. */
  async didDocument(did: string): Promise<DidDocument | null> {
    let url: string;
    if (did.startsWith('did:plc:')) { if (!/^did:plc:[a-z2-7]+$/.test(did)) throw new AtprotoError(`malformed DID: ${did}`, 400); url = `${this.plcDirectory}/${did}`; } // a DID is URL-safe as it stands; the directory wants it unescaped
    else if (did.startsWith('did:web:')) { const host = decodeURIComponent(did.slice('did:web:'.length)); if (!/^[A-Za-z0-9.:-]+$/.test(host) || host.includes(':') && !/^[^:]+:\d+$/.test(host)) throw new AtprotoError(`unsupported did:web: ${did}`, 400); url = `https://${host}/.well-known/did.json`; }
    else throw new AtprotoError(`unsupported DID method: ${did}`, 400);
    const res = await this.fetch(url, { headers: { accept: 'application/did+ld+json, application/json' } });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw mapError(res.status, undefined, `DID document for ${did}: ${res.status}`);
    return (await res.json()) as DidDocument;
  }

  /** The repo's PDS from its DID document (`#atproto_pds`), or null when the document names none. */
  static pdsOf(doc: DidDocument): string | null {
    const svc = doc.service?.find((s) => s.id === '#atproto_pds' || s.id.endsWith('#atproto_pds') || s.type === 'AtprotoPersonalDataServer');
    return svc ? svc.serviceEndpoint.replace(/\/+$/, '') : null;
  }
  /** The handle a DID document claims (`alsoKnownAs: at://handle`), unverified. */
  static handleOf(doc: DidDocument): string | undefined { return doc.alsoKnownAs?.find((a) => a.startsWith('at://'))?.slice('at://'.length); }

  /** A repo's PDS, bound for XRPC calls. */
  pds(origin: string): PdsClient { return new PdsClient(this, origin); }
}

/** XRPC against one PDS: the `com.atproto.repo.*` reads and the `com.atproto.sync.*` blob methods, all public. */
export class PdsClient {
  readonly origin: string;
  /** Requests made, for accounting and tests. */
  requests = 0;
  constructor(private readonly client: AtprotoClient, origin: string) { this.origin = origin.replace(/\/+$/, ''); }

  private url(nsid: string, params: Record<string, string | number | undefined>): string {
    const u = new URL(`${this.origin}/xrpc/${nsid}`);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) u.searchParams.set(k, String(v));
    return u.href;
  }
  /** One request, retried once after a short pause when the socket fails (a PDS behind a proxy drops connections under a burst); still failing, 502. */
  private async send(url: string, init: RequestInit): Promise<Response> {
    this.requests++;
    for (let attempt = 0; ; attempt++) {
      try { return await this.client.fetch(url, init); } catch (err) {
        if (attempt >= 1 || !(err instanceof TypeError)) throw new AtprotoError(`PDS unreachable: ${err instanceof Error ? err.message : String(err)}`, 502, 'Unreachable');
        await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  private async query<T>(nsid: string, params: Record<string, string | number | undefined>): Promise<T> {
    const res = await this.send(this.url(nsid, params), { headers: { accept: 'application/json' } });
    if (!res.ok) {
      let error: string | undefined, message = `${nsid}: ${res.status}`;
      try { const body = (await res.json()) as { error?: string; message?: string }; error = body.error; if (body.message) message = `${nsid}: ${body.message}`; } catch { /* no JSON body */ }
      throw mapError(res.status, error, message);
    }
    return (await res.json()) as T;
  }

  /** `com.atproto.identity.resolveHandle` on this PDS, for a handle it hosts (or any, when it resolves others). */
  async resolveHandle(handle: string): Promise<string | null> {
    try { return (await this.query<{ did: string }>('com.atproto.identity.resolveHandle', { handle: handle.replace(/^@/, '') })).did; } catch (err) { if (err instanceof AtprotoError && (err.status === 404 || err.status === 400)) return null; throw err; }
  }
  async describeRepo(repo: string): Promise<RepoDescription> {
    const d = await this.query<{ did: string; handle: string; collections: string[]; handleIsCorrect: boolean }>('com.atproto.repo.describeRepo', { repo });
    return { did: d.did, handle: d.handle, collections: d.collections ?? [], handleIsCorrect: d.handleIsCorrect };
  }
  /** One page of a collection, newest first (the PDS orders by rkey, descending); `limit` at most 100. */
  async listRecords(repo: string, collection: string, opts: { limit?: number; cursor?: string } = {}): Promise<Page<RepoRecord>> {
    const r = await this.query<{ records: RepoRecord[]; cursor?: string }>('com.atproto.repo.listRecords', { repo, collection, limit: Math.min(100, Math.max(1, opts.limit ?? 100)), cursor: opts.cursor });
    return { items: r.records ?? [], ...(r.cursor ? { cursor: r.cursor } : {}) };
  }
  async getRecord(repo: string, collection: string, rkey: string): Promise<RepoRecord | null> {
    try { return await this.query<RepoRecord>('com.atproto.repo.getRecord', { repo, collection, rkey }); } catch (err) { if (err instanceof AtprotoError && err.status === 404) return null; throw err; }
  }
  /** One page of the repo's blob CIDs; `limit` at most 1 000. */
  async listBlobs(did: string, opts: { limit?: number; cursor?: string } = {}): Promise<Page<string>> {
    const r = await this.query<{ cids: string[]; cursor?: string }>('com.atproto.sync.listBlobs', { did, limit: Math.min(1000, Math.max(1, opts.limit ?? 1000)), cursor: opts.cursor });
    return { items: r.cids ?? [], ...(r.cursor ? { cursor: r.cursor } : {}) };
  }
  /** The bytes of a blob, with `Range` forwarded (a PDS may answer 206 or ignore it); null when the blob is unknown. */
  async getBlob(did: string, cid: string, range?: { start: number; end?: number }): Promise<Response | null> {
    const res = await this.send(this.url('com.atproto.sync.getBlob', { did, cid }), { headers: range ? { range: `bytes=${range.start}-${range.end ?? ''}` } : {} });
    if (res.status === 404) { await res.body?.cancel(); return null; }
    if (!res.ok && res.status !== 206 && res.status !== 416) {
      let error: string | undefined; try { error = ((await res.json()) as { error?: string }).error; } catch { /* no body */ }
      throw mapError(res.status, error, `com.atproto.sync.getBlob: ${res.status}`);
    }
    return res;
  }
  /** Every item of a paged method up to `max`, following the cursor in sequence (the cursor chain allows nothing else). */
  async all<T>(page: (cursor?: string) => Promise<Page<T>>, max: number): Promise<T[]> {
    const out: T[] = [];
    let cursor: string | undefined;
    while (out.length < max) {
      const p = await page(cursor);
      out.push(...p.items);
      if (!p.cursor || p.items.length === 0) break;
      cursor = p.cursor;
    }
    return out.length > max ? out.slice(0, max) : out;
  }
}

const TID_CHARS = '234567abcdefghijklmnopqrstuvwxyz';
/** The time a TID record key encodes (13 base32-sortable characters: 53 bits of microseconds, 10 of clock id), in ms; undefined for any other key. */
export function tidTime(rkey: string): number | undefined {
  if (!/^[2-7a-z]{13}$/.test(rkey)) return undefined;
  let v = 0n;
  for (const c of rkey) v = v * 32n + BigInt(TID_CHARS.indexOf(c));
  const ms = Number((v >> 10n) / 1000n);
  return ms > 946684800000 && ms < 4102444800000 ? ms : undefined; // between 2000 and 2100: anything else is a key that merely looks like a TID
}

/** A blob reference found in a record, with what its parent object says about it (`alt`, `aspectRatio` on a Bluesky image or video). */
export interface BlobRef { cid: string; mimeType: string; size?: number; alt?: string; aspectRatio?: { width: number; height: number }; /** Where this server serves the blob, when it does (11 MS-98). */ url?: string }
/** Every blob a record value references: `{ $type: "blob", ref: { $link }, mimeType, size }` and the legacy `{ cid, mimeType }` form. */
export function blobRefs(value: unknown): BlobRef[] {
  const out: BlobRef[] = [];
  const visit = (node: unknown, parent: Record<string, unknown> | undefined): void => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const n of node) visit(n, parent); return; }
    const o = node as Record<string, unknown>;
    const link = (o.ref as { $link?: unknown } | undefined)?.$link;
    const cid = o.$type === 'blob' && typeof link === 'string' ? link : typeof o.cid === 'string' && typeof o.mimeType === 'string' && o.$type === undefined ? o.cid : undefined;
    if (cid) {
      const ref: BlobRef = { cid, mimeType: typeof o.mimeType === 'string' ? o.mimeType : 'application/octet-stream', ...(typeof o.size === 'number' ? { size: o.size } : {}) };
      const alt = parent?.alt, ar = parent?.aspectRatio as { width?: unknown; height?: unknown } | undefined;
      if (typeof alt === 'string' && alt.trim()) ref.alt = alt.trim();
      if (ar && typeof ar.width === 'number' && typeof ar.height === 'number' && ar.width > 0 && ar.height > 0) ref.aspectRatio = { width: ar.width, height: ar.height };
      out.push(ref);
      return;
    }
    for (const v of Object.values(o)) visit(v, o);
  };
  visit(value, undefined);
  return out;
}
