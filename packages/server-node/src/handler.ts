// HTTP handler implementing api/openapi.yaml over one or more media sources,
// plus the Level 0 form protocol (03) through a pluggable page renderer and
// static file serving. Framework-free: plug it into node:http or any adapter
// that exposes IncomingMessage/ServerResponse.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeGotoPath, normalizePath, parentPath, sourceAllows, splitSourcePath, type Entry, type MutationKind, type Source, type TreeNode } from '@markuptips/eureka-core';
import { PathError, acceptsFile, clampDepth, DEFAULT_TREE_DEPTH, type MediaSource } from './fs-source.js';
import { withThumbnails, type ThumbnailOptions } from './thumbs/thumbnailer.js';
import { first, parseForm, parseMultipart, readBody } from './multipart.js';
import { renameItem, transferItem } from './transfer.js';

export interface PageContext {
  /** Request-derived state for the renderer (hydration-ready, 03 NOJS-41). */
  sources: Source[];
  source: MediaSource;
  path: string;
  entries: Entry[];
  tree: TreeNode[];
  lang: string;
  basePath: string;
  /** Set after a no-JS upload, for a notice. */
  uploaded?: string[];
  /** A no-JS action the server refused (03 NOJS-35): the message, for an alert the page focuses; the response carries the error's status. */
  error?: string;
  /** True when the location came from the request (POST navigate, ?path=), not the default (07 STATE-40). */
  locationRequested?: boolean;
  /** A no-JS Go to folder that named no folder: the typed text, for the notice (03 NOJS-32b). */
  gotoNotFound?: string;
}
export interface ChooseContext { source: MediaSource; path: string; filename: string; entry: Entry | undefined; lang: string }

export interface HandlerOptions {
  sources: MediaSource[];
  /** URL prefix of the API and of the Level 0 form action (default "/"). */
  basePath?: string;
  /** Path under basePath for the API (v2: "media"). */
  mediaPath?: string;
  /** Render the page for GET {basePath} and after a no-JS navigate/upload. Without it those routes are not served. */
  renderPage?: (ctx: PageContext) => Promise<string> | string;
  /** Handle a no-JS choose (03 NOJS-31). Default: a plain confirmation page. */
  onChoose?: (ctx: ChooseContext, req: IncomingMessage, res: ServerResponse) => Promise<void> | void;
  /** Directory served for everything else (the page's assets). */
  staticDir?: string;
  /** Individual files served at fixed URL paths, e.g. { '/assets/css/eureka.css': '/abs/path/eureka.css' }. */
  assetFiles?: Record<string, string>;
  maxUploadBytes?: number;
  /** Levels of the folder tree returned by default and used when rendering the page (default 3; 11 MS-43). */
  treeDepth?: number;
  /** Extra headers on API responses (CORS for a separate front end, for example). */
  responseHeaders?: Record<string, string>;
  /**
   * Origins whose pages may read this server from elsewhere: a list (or a comma-separated string), or `*` for any
   * (11 MS-09b). Every response then carries the CORS headers, the file bytes included, and preflights are answered.
   * Unset: no CORS headers, as before.
   */
  allowOrigin?: string | string[];
  /**
   * How browsers reach this server (`https://media.example.com`, with a path when a proxy adds one): root-relative
   * URLs in API answers become absolute under it, so a page on another origin can load them (11 MS-09c).
   */
  publicUrl?: string;
  log?: (line: string) => void;
  /** Render previews for files no source can picture, through an adapter such as `createSharpThumbnailer()` (11 MS-70). Off unless set. */
  thumbnails?: ThumbnailOptions;
}

export type NodeHandler = (req: IncomingMessage, res: ServerResponse) => Promise<boolean>;

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.map': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

/**
 * Text-thumbnail URLs carry a version (11 MS-04d), so a redrawn thumbnail has a new URL and the old one can be cached for good.
 * The version is the entry's size and time, which is what the reference drivers key their thumbnails by; a source that
 * knows better (a content id) puts its own query on the URL and is left alone. Anything that is not a list of entries
 * passes through untouched.
 */
export function versionThumbnails<T>(body: T): T {
  if (!Array.isArray(body)) return body;
  return body.map((e: unknown) => {
    const u = (e as Partial<Entry> | null)?.absolutePreviewURL;
    if (typeof u !== 'string' || !u.includes('/__thumb/') || u.includes('?')) return e;
    const entry = e as Entry;
    const time = typeof entry.editedOn === 'number' ? entry.editedOn : Date.parse(entry.editedOn);
    return { ...entry, absolutePreviewURL: `${u}?v=${Math.max(0, Math.round(entry.fileSize) || 0).toString(36)}-${Math.max(0, Number.isFinite(time) ? Math.round(time) : 0).toString(36)}` };
  }) as T;
}

/**
 * Root-relative URLs of a list of entries made absolute under `base` (11 MS-09c): the file, its preview, its renditions
 * and its text tracks. URLs that already name a host (a CDN, `publicBaseUrl`) are left alone, as is anything that is not a list of entries.
 */
export function absoluteUrls<T>(body: T, base: string): T {
  if (!Array.isArray(body)) return body;
  const abs = <U>(u: U): U | string => (typeof u === 'string' && u.startsWith('/') && !u.startsWith('//') ? base + u : u);
  return body.map((e: unknown) => {
    const entry = e as Partial<Entry> | null;
    if (!entry || typeof entry !== 'object' || typeof entry.absoluteURL !== 'string') return e;
    return {
      ...entry, absoluteURL: abs(entry.absoluteURL),
      ...(entry.absolutePreviewURL !== undefined ? { absolutePreviewURL: abs(entry.absolutePreviewURL) } : {}),
      ...(Array.isArray(entry.renditions) ? { renditions: entry.renditions.map((r) => ({ ...r, url: abs(r.url) })) } : {}),
      ...(Array.isArray(entry.tracks) ? { tracks: entry.tracks.map((t) => ({ ...t, src: abs(t.src) })) } : {})
    };
  }) as T;
}

/** The origins of `allowOrigin` as a set, trailing slashes dropped; null when the option is unset (11 MS-09b). */
function allowedOrigins(input: string | string[] | undefined): Set<string> | null {
  if (input === undefined) return null;
  return new Set((Array.isArray(input) ? input : input.split(',')).map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean));
}

export function createEurekaHandler(opts: HandlerOptions): NodeHandler {
  const basePath = '/' + (opts.basePath ?? '/').replace(/^\/+|\/+$/g, '');
  const apiRoot = (basePath === '/' ? '' : basePath) + '/' + (opts.mediaPath ?? 'media').replace(/^\/+|\/+$/g, '');
  const treeDepth = clampDepth(opts.treeDepth ?? DEFAULT_TREE_DEPTH);
  const maxUpload = opts.maxUploadBytes ?? 256 * 1024 * 1024;
  const log = opts.log ?? (() => {});
  const origins = allowedOrigins(opts.allowOrigin);
  const publicUrl = opts.publicUrl === undefined ? null : opts.publicUrl.trim().replace(/\/+$/, '');
  if (publicUrl !== null && !/^https?:\/\/[^/]/i.test(publicUrl)) throw new TypeError(`publicUrl must be an http(s) URL, got ${JSON.stringify(opts.publicUrl)}`);
  const sources = opts.thumbnails ? opts.sources.map((s) => withThumbnails(s, { log, ...opts.thumbnails! })) : opts.sources; // 11 MS-70
  const bySourceId = (id: string) => sources.find((s) => String(s.id) === id);
  const sourceList = (): Source[] => sources.map((s) => ({ id: s.id, name: s.name, ...(s.capabilities ? { capabilities: s.capabilities } : {}), ...(s.accept?.length ? { accept: s.accept } : {}) }));
  /** The source declared it does not allow this (11 MS-09): refuse before the driver is asked. */
  const allow = (source: MediaSource, kind: MutationKind) => { if (!sourceAllows(source, kind)) throw new PathError(`the ${source.name} source does not allow ${kind}`, 403); };
  /** Every upload passes the source's `accept` list, or none is stored (415 names the first that does not). */
  const accepted = (source: MediaSource, files: Array<{ filename: string; contentType?: string }>) => { const bad = files.find((f) => !acceptsFile(source, f.filename, f.contentType)); if (bad) throw new PathError(`${bad.filename} is not a file type the ${source.name} source accepts (${source.accept!.join(', ')})`, 415); };

  const json = (res: ServerResponse, body: unknown, status = 200) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...opts.responseHeaders }); res.end(JSON.stringify(publicUrl === null ? versionThumbnails(body) : absoluteUrls(versionThumbnails(body), publicUrl))); };
  const html = (res: ServerResponse, body: string, status = 200) => { res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(body); };
  const fail = (res: ServerResponse, err: unknown) => {
    const e = err as { status?: number; message?: string };
    const status = typeof e?.status === 'number' ? e.status : 500;
    if (status >= 500) log(`error: ${e?.message ?? String(err)}`);
    json(res, { error: status >= 500 ? 'internal error' : (e?.message ?? 'error') }, status);
  };

  async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const rest = url.pathname.slice(apiRoot.length + 1).replace(/\/$/, '');
    const [kind, idRaw] = rest.split('/');
    const method = req.method ?? 'GET';
    if (kind === 'sources' && !idRaw) { if (method !== 'GET') return json(res, { error: 'method not allowed' }, 405); return json(res, sourceList()); }
    const source = bySourceId(decodeURIComponent(idRaw ?? ''));
    if (!source) return json(res, { error: 'no such source' }, 404);
    const pathParam = url.searchParams.get('path') ?? url.searchParams.get('dir');
    try {
      if (kind === 'sources') {
        if (method === 'GET') {
          if (pathParam !== null) return json(res, await source.listDirectory(pathParam));
          const depthRaw = url.searchParams.get('depth');
          return json(res, await source.listTree(url.searchParams.get('tree') ?? '/', depthRaw === null ? treeDepth : clampDepth(Number(depthRaw))));
        }
        if (method === 'PUT') {
          if (pathParam === null) return json(res, { error: 'Missing required parameter `path`' }, 400);
          const name = url.searchParams.get('name');
          const to = url.searchParams.get('to');
          if (name && to !== null) return json(res, { error: 'Use either `name` (rename) or `to` (move, copy), not both' }, 400);
          if (to !== null) { allow(source, 'move'); return json(res, await transferItem(source, pathParam, to, { copy: /^(1|true)$/i.test(url.searchParams.get('copy') ?? '') })); } // 11 MS-06a
          if (name) { allow(source, 'rename'); return json(res, await renameItem(source, pathParam, name)); } // a video's sidecars follow (MS-06b)
          allow(source, 'createDirectory');
          await source.createDirectory(pathParam);
          return json(res, await source.listDirectory(normalizePath(pathParam).split('/').slice(0, -1).join('/') || '/'));
        }
        if (method === 'POST') {
          if (pathParam === null) return json(res, { error: 'Missing required parameter `path`' }, 400);
          allow(source, 'upload');
          const { files } = parseMultipart(await readBody(req, maxUpload), req.headers['content-type']);
          const toStore = files.filter((f) => f.field === 'eureka__uploadFiles' || files.length === 1);
          accepted(source, toStore);
          return json(res, await source.upload(pathParam, toStore));
        }
        if (method === 'DELETE') {
          allow(source, 'delete');
          if (pathParam !== null) { await source.remove(pathParam); return json(res, await source.listDirectory(normalizePath(pathParam).split('/').slice(0, -1).join('/') || '/')); }
          const { fields } = parseMultipart(await readBody(req, 1024 * 1024), req.headers['content-type']);
          const cd = first(fields.cd); if (cd === undefined) return json(res, { error: 'Missing `cd` or `path`' }, 400);
          return json(res, await source.removeMany(cd, fields['delete_file[]'] ?? []));
        }
        return json(res, { error: 'method not allowed' }, 405);
      }
      if (kind === 'attachments' && method === 'POST') {
        const { fields } = parseMultipart(await readBody(req, 1024 * 1024), req.headers['content-type']);
        const cd = first(fields.cd) ?? '/';
        const stream = await source.zip(cd, fields['zip_file[]'] ?? []);
        res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="eureka-${encodeURIComponent(String(source.id))}.zip"`, ...opts.responseHeaders });
        stream.pipe(res);
        return;
      }
      return json(res, { error: 'not found' }, 404);
    } catch (err) { return fail(res, err); }
  }

  async function page(req: IncomingMessage, res: ServerResponse, url: URL, state: { sourceId?: string; path: string; uploaded?: string[]; requested?: boolean; gotoNotFound?: string; error?: { message: string; status: number } }): Promise<void> {
    const source = (state.sourceId !== undefined ? bySourceId(state.sourceId) : undefined) ?? opts.sources[0];
    if (!source || !opts.renderPage) return json(res, { error: 'not found' }, 404);
    const lang = requestLanguage(url.searchParams.get('ln'), req.headers['accept-language']);
    try {
      const [listed, tree] = await Promise.all([source.listDirectory(state.path), treeAlong(source, normalizePath(state.path), treeDepth)]);
      const entries = versionThumbnails(listed);
      const body = await opts.renderPage({ sources: sourceList(), source, path: normalizePath(state.path), entries, tree, lang, basePath, locationRequested: state.requested ?? false, ...(state.uploaded ? { uploaded: state.uploaded } : {}), ...(state.gotoNotFound !== undefined ? { gotoNotFound: state.gotoNotFound } : {}), ...(state.error ? { error: state.error.message } : {}) });
      return html(res, body, state.error?.status ?? 200);
    } catch (err) { if (err instanceof PathError && err.status === 404) return page(req, res, url, { sourceId: state.sourceId, path: '/', requested: false }); return fail(res, err); }
  }

  /** The Level 0 POST (03 NOJS-30..33). The form itself posts multipart; a urlencoded body (a test client, a host's own form) is read the same way, minus files. */
  async function formPost(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const { fields, files } = parseForm(await readBody(req, maxUpload), req.headers['content-type']);
    const sourceId = first(fields.eureka__mediaSourceId);
    const uploadDir = normalizePath(first(fields['eureka__upload-dir']) ?? '/');
    const source = (sourceId !== undefined ? bySourceId(sourceId) : undefined) ?? opts.sources[0];
    if (!source) return json(res, { error: 'no sources' }, 500);
    let uploaded: string[] | undefined;
    const uploads = files.filter((f) => f.field === 'eureka__uploadFiles');
    if (uploads.length) {
      // a refusal here is a page, not JSON: the person without script sees the message where they were (03 NOJS-35)
      try { allow(source, 'upload'); accepted(source, uploads); await source.upload(uploadDir, uploads); }
      catch (err) { if (err instanceof PathError && err.status < 500) return page(req, res, url, { sourceId: String(source.id), path: uploadDir, requested: true, error: { message: err.message, status: err.status } }); throw err; }
      uploaded = uploads.map((f) => f.filename);
    }
    const chosen = first(fields.eureka__chosen_item);
    if (chosen) {
      const entries = versionThumbnails(await source.listDirectory(uploadDir));
      const entry = entries.find((e) => e.filename === chosen);
      const ctx: ChooseContext = { source, path: uploadDir, filename: chosen, entry, lang: url.searchParams.get('ln') ?? 'en' };
      if (opts.onChoose) return opts.onChoose(ctx, req, res);
      return html(res, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Eureka!</title></head><body><h1>Eureka!</h1><p>You chose <code>${escapeHtml(entry?.path ?? chosen)}</code> of the ${escapeHtml(source.name)} media source.</p>${entry ? `<p><a href="${escapeHtml(entry.absoluteURL)}">${escapeHtml(entry.absoluteURL)}</a></p>` : ''}</body></html>`);
    }
    const open = first(fields.eureka__open); // a folder item's button (03 NOJS-32a) wins over the directory selector
    const goto = first(fields.eureka__goto);
    if (!open && !uploaded && goto?.trim()) { // Go to folder (03 NOJS-32b) wins over the selector, whichever button submitted
      const target = normalizeGotoPath(goto);
      const found = await isFolder(source, target);
      return page(req, res, url, { sourceId: String(source.id), path: found ? target : uploadDir, requested: true, ...(found ? {} : { gotoNotFound: goto }) });
    }
    const browsing = open ?? Object.entries(fields).find(([k]) => /^eureka__media-browser_.*__browsing$/.test(k))?.[1]?.[0];
    const target = browsing ? splitSourcePath(browsing) : { sourceId: String(source.id), path: uploadDir };
    return page(req, res, url, { sourceId: target.sourceId, path: target.path, requested: true, ...(uploaded ? { uploaded } : {}) });
  }

  /** The root, or a folder its parent's tree level lists (any driver can answer that; an S3 prefix lists empty either way). */
  async function isFolder(source: MediaSource, target: string): Promise<boolean> {
    if (target === '/') return true;
    if (target.split('/').some((seg) => seg === '.' || seg === '..')) return false;
    try { return (await source.listTree(parentPath(target), 1)).some((n) => normalizePath(n.cd) === target); } catch (err) { if (err instanceof PathError && err.status < 500) return false; throw err; }
  }

  async function serveStatic(res: ServerResponse, url: URL): Promise<boolean> {
    if (!opts.staticDir) return false;
    const root = path.resolve(opts.staticDir);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const abs = path.resolve(root, rel);
    if (abs !== root && !abs.startsWith(root + path.sep)) return false;
    let st; try { st = await fs.stat(abs); } catch { return false; }
    if (!st.isFile()) return false;
    res.writeHead(200, { 'content-type': MIME[path.extname(abs).toLowerCase()] ?? 'application/octet-stream', 'content-length': st.size });
    createReadStream(abs).pipe(res);
    return true;
  }

  return async function handle(req, res) {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    if (origins) { // a page on another origin (11 MS-09b): set before any route writes its head, so the bytes carry them too
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      if (origins.has('*')) res.setHeader('access-control-allow-origin', '*');
      else { res.setHeader('vary', 'Origin'); if (origin && origins.has(origin)) res.setHeader('access-control-allow-origin', origin); }
      res.setHeader('access-control-expose-headers', 'Accept-Ranges, Content-Length, Content-Range, ETag');
      const ours = url.pathname === apiRoot || url.pathname.startsWith(apiRoot + '/') || sources.some((s) => url.pathname.startsWith(`/sources/${encodeURIComponent(s.name)}/`)) || !!opts.assetFiles?.[url.pathname];
      if (ours && req.method === 'OPTIONS' && req.headers['access-control-request-method']) { // a preflight
        const asked = req.headers['access-control-request-headers'];
        res.writeHead(204, { 'access-control-allow-methods': 'GET, HEAD, PUT, POST, DELETE', 'access-control-allow-headers': typeof asked === 'string' && asked ? asked : 'Content-Type', 'access-control-max-age': '600' });
        res.end(); return true;
      }
    }
    try {
      if (url.pathname === apiRoot || url.pathname.startsWith(apiRoot + '/')) { await api(req, res, url); return true; }
      // files of each source, at their urlPrefix
      for (const s of sources) {
        const prefix = `/sources/${encodeURIComponent(s.name)}/`;
        if (url.pathname.startsWith(prefix + '__thumb/')) { // text thumbnails (02 HTML-66c)
          const thumb = s.thumbnail ? await s.thumbnail(url.pathname.slice((prefix + '__thumb/').length)) : null;
          if (!thumb) { json(res, { error: 'not found' }, 404); return true; }
          if (req.headers['if-none-match'] === thumb.etag) { res.writeHead(304, { etag: thumb.etag }); res.end(); return true; }
          // a URL that carries a version names one rendering for good; an unversioned one is revalidated within the hour;
          // a source that says how long this rendering holds is believed over both (11 MS-04d)
          const held = typeof thumb.maxAge === 'number' && Number.isFinite(thumb.maxAge) ? `private, max-age=${Math.max(0, Math.floor(thumb.maxAge))}` : url.searchParams.has('v') ? 'private, max-age=31536000, immutable' : 'private, max-age=3600';
          res.writeHead(200, { 'content-type': 'image/svg+xml', 'content-length': Buffer.byteLength(thumb.svg), etag: thumb.etag, 'cache-control': held, 'x-content-type-options': 'nosniff' });
          res.end(thumb.svg); return true;
        }
        if (url.pathname.startsWith(prefix + '__preview/')) { // rendered previews from the backend (11 MS-04a)
          const width = Math.min(1600, Math.max(64, Number(url.searchParams.get('w')) || 320));
          const ifNoneMatch = typeof req.headers['if-none-match'] === 'string' ? req.headers['if-none-match'] : undefined;
          const f = url.searchParams.get('f'); const format = f === 'webp' || f === 'png' ? f : 'jpeg';
          const pv = s.preview ? await s.preview(url.pathname.slice((prefix + '__preview/').length), { width, format, ...(ifNoneMatch ? { ifNoneMatch } : {}) }) : null;
          if (!pv) { json(res, { error: 'not found' }, 404); return true; }
          if (pv.notModified) { res.writeHead(304, { etag: pv.etag }); res.end(); return true; }
          res.writeHead(200, { 'content-type': pv.contentType, ...(pv.size !== undefined ? { 'content-length': pv.size } : {}), etag: pv.etag, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' });
          pv.stream.pipe(res); return true;
        }
        if (url.pathname.startsWith(prefix)) {
          const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
          const range = m && (m[1] || m[2]) ? { start: m[1] ? Number(m[1]) : 0, ...(m[2] ? { end: Number(m[2]) } : {}) } : undefined;
          const file = await s.open(url.pathname.slice(prefix.length), range);
          if (!file) { json(res, { error: 'not found' }, 404); return true; }
          if (range && file.start !== undefined && file.end !== undefined) {
            if (file.end < file.start) { res.writeHead(416, { 'content-range': `bytes */${file.size}` }); res.end(); return true; }
            res.writeHead(206, { 'content-type': file.contentType, 'content-length': file.end - file.start + 1, 'content-range': `bytes ${file.start}-${file.end}/${file.size}`, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=60', ...file.headers });
          } else res.writeHead(200, { 'content-type': file.contentType, 'content-length': file.size, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=60', ...file.headers }); // a driver's own headers for this file win (11 MS-98)
          file.stream.pipe(res); return true;
        }
      }
      const asset = opts.assetFiles?.[url.pathname];
      if (asset) {
        let st; try { st = await fs.stat(asset); } catch { st = null; }
        if (st?.isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(asset).toLowerCase()] ?? 'application/octet-stream', 'content-length': st.size, 'cache-control': 'public, max-age=300' }); createReadStream(asset).pipe(res); return true; }
      }
      if (url.pathname === basePath || url.pathname === basePath + '/') {
        if (req.method === 'POST') { await formPost(req, res, url); return true; }
        if (opts.renderPage) { await page(req, res, url, { sourceId: url.searchParams.get('source') ?? undefined, path: url.searchParams.get('path') ?? '/', requested: url.searchParams.has('path') || url.searchParams.has('source') }); return true; }
      }
      return await serveStatic(res, url);
    } catch (err) { fail(res, err); return true; }
  };
}

export function escapeHtml(s: string): string { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!); }

/** `?ln=` or the first well-formed tag of Accept-Language (weights and `*` dropped), else `en`; a bad tag never reaches Intl (09 I18N-10). */
export function requestLanguage(ln: string | null, acceptLanguage: string | undefined): string {
  const candidates = [ln ?? '', ...(acceptLanguage ?? '').split(',').map((part) => part.split(';')[0]!.trim())].filter((t) => t && t !== '*');
  for (const tag of candidates) { try { const [canonical] = Intl.getCanonicalLocales(tag); if (canonical) return canonical; } catch { /* malformed tag */ } }
  return 'en';
}

/**
 * The tree for a page at `cd`: the root `depth` levels deep, then every unloaded node along `cd` expanded
 * `depth` more levels, so the branch to the current directory is always present (11 MS-43).
 */
export async function treeAlong(source: MediaSource, cd: string, depth: number): Promise<TreeNode[]> {
  const root = await source.listTree('/', depth);
  if (cd === '/') return root;
  const segs = cd.split('/');
  let nodes = root;
  for (let i = 0; i < segs.length; i++) {
    const at = segs.slice(0, i + 1).join('/');
    const node = nodes.find((n) => normalizePath(n.cd) === at);
    if (!node) break;
    if (!node.children) { try { node.children = await source.listTree(at, depth); } catch { break; } }
    nodes = node.children;
  }
  return root;
}
