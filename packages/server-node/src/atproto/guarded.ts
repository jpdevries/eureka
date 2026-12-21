// Fetching from an address a stranger chose (spec 11 MS-98): the PDS a DID document names, and wherever that server
// redirects to. Each hop must be https on the default port, with a host name that resolves to public addresses only,
// and the connection is made to the very address that was checked, so a name cannot answer one thing to the check and
// another to the request. No library: `node:dns` and `node:https`.
import dns from 'node:dns';
import https from 'node:https';
import { isIP } from 'node:net';
import type { Readable } from 'node:stream';

export interface Address { address: string; family: number }
/** Every address a host name has. Injectable for tests. */
export type Lookup = (hostname: string) => Promise<Address[]>;
export interface GuardedResponse { status: number; headers: Record<string, string | undefined>; body: Readable }
/** One GET of `url`, connected to `address` and to nothing else. Injectable for tests. */
export type Transport = (url: URL, address: Address, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<GuardedResponse>;

/** A request the guard refused before making it. */
export class BlockedError extends Error {
  constructor(message: string) { super(message); this.name = 'BlockedError'; }
}

const v4 = (ip: string): number[] | null => { const p = ip.split('.').map(Number); return p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? p : null; };

/** The 16-bit groups of an IPv6 address, or null: `::` expanded, a dotted IPv4 tail folded in, a zone id refused. */
function v6(ip: string): number[] | null {
  if (ip.includes('%')) return null;
  let s = ip;
  const dot = s.lastIndexOf(':');
  if (s.includes('.')) { const t = v4(s.slice(dot + 1)); if (!t) return null; s = `${s.slice(0, dot + 1)}${((t[0]! << 8) | t[1]!).toString(16)}:${((t[2]! << 8) | t[3]!).toString(16)}`; }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [], tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail].map((g) => (/^[0-9a-f]{1,4}$/i.test(g) ? parseInt(g, 16) : NaN));
  return groups.length === 8 && groups.every((g) => !Number.isNaN(g)) ? groups : null;
}

function publicV4(p: number[]): boolean {
  const [a, b, c] = p as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false; // this network, private, loopback, multicast and reserved (with broadcast)
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local, where cloud metadata services live
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 168) return false; // private
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // protocol assignments, documentation
  if (a === 192 && b === 88 && c === 99) return false; // 6to4 relay
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // documentation
  if (a === 203 && b === 0 && c === 113) return false; // documentation
  return true;
}

/**
 * True for an address on the public internet. Everything a server can reach that the public cannot is false: loopback,
 * private, link-local, carrier-grade NAT, unique-local, multicast, documentation and reserved ranges, and every IPv6
 * form that carries an IPv4 address (mapped, NAT64, 6to4, Teredo). Unparseable is false.
 */
export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) { const p = v4(ip); return !!p && publicV4(p); }
  if (kind !== 6) return false;
  const g = v6(ip);
  if (!g) return false;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return publicV4([g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255]); // ::ffff:a.b.c.d
  if ((g[0]! & 0xe000) !== 0x2000) return false; // only global unicast, 2000::/3: not ::, ::1, fc00::/7, fe80::/10, ff00::/8, 64:ff9b::/96
  if (g[0] === 0x2001 && g[1]! < 0x0200) return false; // 2001::/23, protocol assignments (Teredo is 2001::/32)
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2002) return false; // 6to4
  return true;
}

const systemLookup: Lookup = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true });

/** `node:https`, with the name resolution replaced by the address already checked. A new connection each time: no pooled socket to some other address is reused. */
const pinnedTransport: Transport = (url, address, init) => new Promise((resolve, reject) => {
  const lookup = ((_host: string, options: unknown, cb: (...a: unknown[]) => void) => {
    if (options && typeof options === 'object' && (options as { all?: boolean }).all) cb(null, [{ address: address.address, family: address.family }]);
    else cb(null, address.address, address.family);
  }) as never;
  const req = https.request(url, { method: 'GET', headers: init.headers, agent: false, signal: init.signal, lookup }, (res) => {
    const headers: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(res.headers)) headers[k] = Array.isArray(v) ? v[0] : v;
    resolve({ status: res.statusCode ?? 0, headers, body: res });
  });
  req.on('error', reject);
  req.end();
});

/**
 * Is this a URL the server may request although a stranger chose it? https, the default port, no credentials, a host
 * name (never an address literal), and every address the name has is public. Answers the address to connect to.
 */
export async function vet(raw: string | URL, lookup: Lookup = systemLookup): Promise<{ url: URL; address: Address }> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new BlockedError('not a URL'); }
  if (url.protocol !== 'https:') throw new BlockedError('not https');
  if (url.port !== '' && url.port !== '443') throw new BlockedError('not the default port');
  if (url.username || url.password) throw new BlockedError('carries credentials');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) || !host.includes('.') || host.endsWith('.')) throw new BlockedError('not a public host name');
  let addresses: Address[];
  try { addresses = await lookup(host); } catch { throw new BlockedError('the host name does not resolve'); }
  if (!addresses.length || !addresses.every((a) => isPublicAddress(a.address))) throw new BlockedError('the host name resolves to an address that is not public');
  return { url, address: addresses[0]! };
}

export interface GuardedGetOptions {
  lookup?: Lookup;
  transport?: Transport;
  /** Redirects followed, each one vetted like the first URL (default 3). */
  maxRedirects?: number;
  /** For the whole exchange, body included (default 20 s). */
  timeoutMs?: number;
  headers?: Record<string, string>;
}

/** GET a URL a stranger chose, following redirects by hand so that every hop is vetted and pinned. Throws `BlockedError` for a hop it refuses. */
export async function guardedGet(raw: string | URL, opts: GuardedGetOptions = {}): Promise<GuardedResponse & { url: URL }> {
  const transport = opts.transport ?? pinnedTransport;
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 20_000);
  let next: string | URL = raw;
  for (let hop = 0; ; hop++) {
    const { url, address } = await vet(next, opts.lookup);
    const res = await transport(url, address, { headers: opts.headers ?? {}, signal });
    if (![301, 302, 303, 307, 308].includes(res.status)) return { ...res, url };
    res.body.resume(); // a redirect's body is of no use
    const to = res.headers.location;
    if (!to) throw new BlockedError('a redirect without a location');
    if (hop >= (opts.maxRedirects ?? 3)) throw new BlockedError('too many redirects');
    try { next = new URL(to, url); } catch { throw new BlockedError('a redirect to something that is not a URL'); }
  }
}

/** Read a body up to `max` bytes; null when it is longer (the rest is not read). */
export async function readCapped(body: Readable, max: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body) {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    size += b.length;
    if (size > max) { body.destroy(); return null; }
    chunks.push(b);
  }
  return Buffer.concat(chunks, size);
}

/**
 * The raster image type the bytes themselves declare, or null. What a PDS or a record says the type is does not count:
 * these bytes are served from the host's own origin, so only what is certainly a picture goes out. SVG is never one.
 */
export function imageTypeOf(b: Buffer): 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp' | 'image/avif' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  const ascii = (from: number, to: number) => b.subarray(from, to).toString('latin1');
  if (b.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'image/gif';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (b.length >= 12 && ascii(4, 8) === 'ftyp' && (ascii(8, 12) === 'avif' || ascii(8, 12) === 'avis')) return 'image/avif';
  return null;
}
