import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createFilesystemSource, createEurekaHandler, createDefaultRenderer, renderFragment, startServer, type PageContext } from '../src/index.js';
import { requestLanguage } from '../src/handler.js';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const specDir = path.resolve(__dirname, '../../../spec/schema');
const ajv = new Ajv2020({ allErrors: true, strict: false }); addFormats(ajv);
for (const f of await fs.readdir(specDir)) if (f.endsWith('.json')) ajv.addSchema(JSON.parse(await fs.readFile(path.join(specDir, f), 'utf8')));
const base = 'https://eureka.markup.tips/spec/3/schema/';
const validEntries = ajv.compile({ type: 'array', items: { $ref: base + 'entry.json' } });
const validTree = ajv.compile({ type: 'array', items: { $ref: base + 'tree-node.json' } });
const validSources = ajv.compile({ type: 'array', items: { $ref: base + 'source.json' } });

let root: string, origin: string, close: () => Promise<void>, rendered: PageContext[] = [];
const api = (p: string) => `${origin}/assets/components/eureka/media${p}`;
const j = async (r: Response) => ({ status: r.status, body: await r.json() });

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'eureka-src-'));
  await fs.mkdir(path.join(root, 'assets/img/redwoods'), { recursive: true });
  await fs.mkdir(path.join(root, 'uploads'), { recursive: true });
  await fs.mkdir(path.join(root, '.hidden'), { recursive: true });
  await fs.writeFile(path.join(root, 'assets/img/pixel.png'), PNG);
  await fs.writeFile(path.join(root, 'assets/img/Wide Banner (final).png'), PNG);
  await fs.writeFile(path.join(root, 'assets/img/notes.txt'), 'hello');
  await fs.writeFile(path.join(root, 'readme.txt'), 'root file');
  const sources = [createFilesystemSource({ id: 0, name: 'filesystem', root }), createFilesystemSource({ id: 'cloud', name: 'cloud', root: path.join(root, 'uploads') })];
  const started = await startServer({ sources, port: 0, basePath: '/assets/components/eureka/', renderPage: async (ctx) => { rendered.push(ctx); return `<!doctype html><title>stub</title><p id="cd">${ctx.path}</p><p id="n">${ctx.entries.length}</p>`; } });
  origin = `http://127.0.0.1:${started.port}`; close = started.close;
});
afterAll(async () => { await close(); await fs.rm(root, { recursive: true, force: true }); });

describe('REST API (api/openapi.yaml)', () => {
  it('lists sources', async () => {
    const { status, body } = await j(await fetch(api('/sources/')));
    expect(status).toBe(200); expect(validSources(body)).toBe(true);
    expect(body).toEqual([{ id: 0, name: 'filesystem' }, { id: 'cloud', name: 'cloud' }]);
  });
  it('returns the tree without path and the listing with path, hiding dotfiles', async () => {
    const tree = await j(await fetch(api('/sources/0')));
    expect(validTree(tree.body)).toBe(true);
    // three levels by default; a node at the cut-off omits children, a childless node within reach has [] (11 MS-43)
    expect(tree.body).toEqual([{ name: 'assets', cd: 'assets', children: [{ name: 'img', cd: 'assets/img', children: [{ name: 'redwoods', cd: 'assets/img/redwoods' }] }] }, { name: 'uploads', cd: 'uploads', children: [] }]);
    expect((await j(await fetch(api('/sources/0?depth=1')))).body).toEqual([{ name: 'assets', cd: 'assets' }, { name: 'uploads', cd: 'uploads' }]);
    const branch = await j(await fetch(api('/sources/0?tree=assets')));
    expect(validTree(branch.body)).toBe(true);
    expect(branch.body).toEqual([{ name: 'img', cd: 'assets/img', children: [{ name: 'redwoods', cd: 'assets/img/redwoods', children: [] }] }]);
    expect((await j(await fetch(api('/sources/0?tree=assets%2Fimg&depth=1')))).body).toEqual([{ name: 'redwoods', cd: 'assets/img/redwoods' }]);
    expect((await j(await fetch(api('/sources/0?tree=nope')))).status).toBe(404);
    expect((await j(await fetch(api('/sources/0?tree=..%2F..')))).status).toBe(400);
    const listing = await j(await fetch(api('/sources/0?path=assets%2Fimg')));
    expect(listing.status).toBe(200); expect(validEntries(listing.body), JSON.stringify(validEntries.errors)).toBe(true);
    const names = (listing.body as Array<{ filename?: string; foldername?: string }>).map((e) => e.filename ?? e.foldername);
    expect(names).toEqual(['Wide Banner (final).png', 'notes.txt', 'pixel.png', 'redwoods']);
    const pixel = (listing.body as Array<{ filename?: string; dimensions?: number[]; absoluteURL: string; fileSize: number; directory: string; path: string }>).find((e) => e.filename === 'pixel.png')!;
    expect(pixel).toMatchObject({ dimensions: [1, 1], fileSize: PNG.length, directory: 'assets/img', path: 'assets/img/pixel.png', absoluteURL: '/sources/filesystem/assets/img/pixel.png' });
    const wide = (listing.body as Array<{ filename?: string; absoluteURL: string }>).find((e) => e.filename?.startsWith('Wide'))!;
    expect(wide.absoluteURL).toBe('/sources/filesystem/assets/img/Wide%20Banner%20(final).png');
    const rootListing = await j(await fetch(api('/sources/0?path=/')));
    expect((rootListing.body as Array<{ foldername?: string }>).some((e) => e.foldername === '.hidden')).toBe(false);
  });
  it('serves files at absoluteURL and refuses traversal', async () => {
    const r = await fetch(`${origin}/sources/filesystem/assets/img/pixel.png`);
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await r.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await fetch(`${origin}/sources/filesystem/..%2F..%2Fetc%2Fpasswd`)).status).toBe(404);
    const t = await j(await fetch(api('/sources/0?path=..%2F..')));
    expect(t.status).toBe(400); expect(t.body).toHaveProperty('error');
    expect((await j(await fetch(api('/sources/0?path=nope')))).status).toBe(404);
    expect((await j(await fetch(api('/sources/zzz')))).status).toBe(404);
  });
  it('uploads multipart files and returns the refreshed listing', async () => {
    const fd = new FormData();
    fd.append('eureka__uploadFiles', new File([PNG], 'new one.png', { type: 'image/png' }));
    fd.append('eureka__uploadFiles', new File(['x'], '../evil.txt'));
    const { status, body } = await j(await fetch(api('/sources/0?path=uploads'), { method: 'POST', body: fd }));
    expect(status).toBe(200); expect(validEntries(body)).toBe(true);
    expect((body as Array<{ filename?: string }>).map((e) => e.filename)).toEqual(['evil.txt', 'new one.png']);
    expect(await fs.readFile(path.join(root, 'uploads/evil.txt'), 'utf8')).toBe('x');
    await expect(fs.access(path.join(root, 'evil.txt'))).rejects.toThrow();
  });
  it('creates, renames and deletes', async () => {
    const created = await j(await fetch(api('/sources/0?path=uploads%2Fnewdir'), { method: 'PUT' }));
    expect(created.status).toBe(200); expect((created.body as Array<{ foldername?: string }>).some((e) => e.foldername === 'newdir')).toBe(true);
    const renamed = await j(await fetch(api('/sources/0?path=uploads%2Fnewdir&name=renamed'), { method: 'PUT' }));
    expect((renamed.body as Array<{ foldername?: string }>).map((e) => e.foldername).filter(Boolean)).toEqual(['renamed']);
    const conflict = await j(await fetch(api('/sources/0?path=uploads%2Frenamed&name=evil.txt'), { method: 'PUT' }));
    expect(conflict.status).toBe(409);
    const removed = await j(await fetch(api('/sources/0?path=uploads%2Frenamed'), { method: 'DELETE' }));
    expect(removed.status).toBe(200); expect((removed.body as Array<{ foldername?: string }>).some((e) => e.foldername === 'renamed')).toBe(false);
    const fd = new FormData(); fd.append('cd', 'uploads'); fd.append('cs', '0'); fd.append('delete_file[]', 'evil.txt'); fd.append('delete_file[]', 'missing.txt');
    const bulk = await j(await fetch(api('/sources/0'), { method: 'DELETE', body: fd }));
    expect(bulk.status).toBe(200); expect((bulk.body as Array<{ filename?: string }>).map((e) => e.filename)).toEqual(['new one.png']);
    expect((await j(await fetch(api('/sources/0?path=/'), { method: 'DELETE' }))).status).toBe(400);
  });
  it('zips a selection', async () => {
    const fd = new FormData(); fd.append('cd', 'assets/img'); fd.append('cs', '0'); fd.append('zip_file[]', 'pixel.png'); fd.append('zip_file[]', 'notes.txt');
    const r = await fetch(api('/attachments/0'), { method: 'POST', body: fd });
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('application/zip');
    expect(r.headers.get('content-disposition')).toContain('eureka-0.zip');
    const buf = Buffer.from(await r.arrayBuffer());
    expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(buf.includes(Buffer.from('notes.txt'))).toBe(true);
  });
  it('rejects bad requests with 4xx and an error body', async () => {
    expect((await j(await fetch(api('/sources/0'), { method: 'POST', body: new FormData() }))).status).toBe(400);
    expect((await j(await fetch(api('/sources/0'), { method: 'PUT' }))).status).toBe(400);
    expect((await j(await fetch(api('/sources/'), { method: 'POST' }))).status).toBe(405);
  });
});

describe('Level 0 protocol (03)', () => {
  it('renders the page with the requested directory and language', async () => {
    rendered = [];
    const r = await fetch(`${origin}/assets/components/eureka/?path=assets%2Fimg&ln=nl`);
    expect(r.status).toBe(200); expect(await r.text()).toContain('<p id="cd">assets/img</p>');
    expect(rendered[0]).toMatchObject({ path: 'assets/img', lang: 'nl', basePath: '/assets/components/eureka' });
    expect(rendered[0]!.entries.length).toBe(4); expect(rendered[0]!.tree.length).toBe(2);
  });
  it('navigates on POST with the browsing select value (NOJS-32)', async () => {
    const fd = new FormData(); fd.append('eureka__mediaSourceId', '0'); fd.append('eureka__upload-dir', 'assets/img'); fd.append('eureka__media-browser_0__browsing', '0||assets/img/redwoods');
    const r = await fetch(`${origin}/assets/components/eureka/`, { method: 'POST', body: fd });
    expect(await r.text()).toContain('<p id="cd">assets/img/redwoods</p>');
  });
  it('reads a urlencoded POST the same way, so a test client or a host form without files works', async () => {
    const body = new URLSearchParams({ eureka__mediaSourceId: '0', 'eureka__upload-dir': 'assets/img', 'eureka__media-browser_0__browsing': '0||assets/img/redwoods' });
    const r = await fetch(`${origin}/assets/components/eureka/`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    expect(await r.text()).toContain('<p id="cd">assets/img/redwoods</p>');
  });
  it('goes to a typed folder, whichever button submitted, and keeps the folder on an unknown path (NOJS-32b)', async () => {
    const post = async (goto: string, extra: Record<string, string> = {}) => {
      rendered = [];
      const fd = new FormData(); fd.append('eureka__mediaSourceId', '0'); fd.append('eureka__upload-dir', 'assets/img'); fd.append('eureka__media-browser_0__browsing', '0||assets/img'); fd.append('eureka__goto', goto);
      for (const [k, v] of Object.entries(extra)) fd.append(k, v);
      const r = await fetch(`${origin}/assets/components/eureka/`, { method: 'POST', body: fd });
      expect(r.status).toBe(200);
      return rendered[0]!;
    };
    expect(await post(' /assets/img/redwoods/ ', { eureka__action: 'navigate' })).toMatchObject({ path: 'assets/img/redwoods', locationRequested: true }); // Enter submits through "Set Directory"
    expect((await post('uploads', { eureka__action: 'goto' })).gotoNotFound).toBeUndefined();
    expect((await post('/')).path).toBe('/');
    const missing = await post('assets/nowhere', { eureka__action: 'goto' });
    expect(missing).toMatchObject({ path: 'assets/img', gotoNotFound: 'assets/nowhere' }); // not an error: the same folder, with a notice
    expect((await post('assets/img/pixel.png')).gotoNotFound).toBe('assets/img/pixel.png'); // a file is not a folder
    expect((await post('../..')).gotoNotFound).toBe('../..');
    expect((await post('   ')).path).toBe('assets/img'); // blank: the directory selector decides, as before
    expect((await post('uploads', { eureka__open: '0||assets' })).path).toBe('assets'); // a folder item's button wins (NOJS-32a)
  });
  it('uploads then re-renders (NOJS-30) and chooses (NOJS-31)', async () => {
    rendered = [];
    const fd = new FormData(); fd.append('eureka__mediaSourceId', '0'); fd.append('eureka__upload-dir', 'uploads'); fd.append('eureka__media-browser_0__browsing', '0||uploads');
    fd.append('eureka__uploadFiles', new File([PNG], 'form-upload.png', { type: 'image/png' }));
    const r = await fetch(`${origin}/assets/components/eureka/`, { method: 'POST', body: fd });
    expect(r.status).toBe(200); expect(rendered[0]!.uploaded).toEqual(['form-upload.png']);
    const choose = new FormData(); choose.append('eureka__mediaSourceId', '0'); choose.append('eureka__upload-dir', 'uploads'); choose.append('eureka__chosen_item', 'form-upload.png');
    const c = await fetch(`${origin}/assets/components/eureka/`, { method: 'POST', body: choose });
    const text = await c.text();
    expect(text).toContain('Eureka!'); expect(text).toContain('uploads/form-upload.png');
  });
});

describe('upload accept (01 CON-04a) and page-route errors (03 NOJS-35)', () => {
  let acceptOrigin: string, acceptClose: () => Promise<void>; const acceptRendered: PageContext[] = [];
  beforeAll(async () => {
    const started = await startServer({ sources: [createFilesystemSource({ id: 'sheets', name: 'sheets', root: path.join(root, 'uploads'), accept: ['.csv', 'text/csv'] })], port: 0, basePath: '/', renderPage: async (ctx) => { acceptRendered.push(ctx); return `<!doctype html><title>stub</title><p id="err">${ctx.error ?? ''}</p>`; } });
    acceptOrigin = `http://127.0.0.1:${started.port}`; acceptClose = started.close;
  });
  afterAll(async () => { await acceptClose(); });
  it('lists the source with its accept list', async () => {
    const { body } = await j(await fetch(`${acceptOrigin}/media/sources/`));
    expect(validSources(body)).toBe(true);
    expect((body as Array<{ accept?: string[] }>)[0]!.accept).toEqual(['.csv', 'text/csv']);
  });
  it('the API refuses a file outside the list with 415 and stores nothing of that request', async () => {
    const fd = new FormData();
    fd.append('eureka__uploadFiles', new File(['a,b'], 'ok.csv', { type: 'text/csv' }));
    fd.append('eureka__uploadFiles', new File([PNG], 'nope.png', { type: 'image/png' }));
    const { status, body } = await j(await fetch(`${acceptOrigin}/media/sources/sheets?path=/`, { method: 'POST', body: fd }));
    expect(status).toBe(415); expect((body as { error: string }).error).toContain('nope.png is not a file type the sheets source accepts (.csv, text/csv)');
    await expect(fs.access(path.join(root, 'uploads/ok.csv'))).rejects.toThrow();
    const good = new FormData(); good.append('eureka__uploadFiles', new File(['a,b'], 'ok.csv', { type: 'text/csv' }));
    expect((await j(await fetch(`${acceptOrigin}/media/sources/sheets?path=/`, { method: 'POST', body: good }))).status).toBe(200);
    const byExt = new FormData(); byExt.append('eureka__uploadFiles', new File(['x'], 'plain.csv')); // no declared type: the extension decides
    expect((await j(await fetch(`${acceptOrigin}/media/sources/sheets?path=/`, { method: 'POST', body: byExt }))).status).toBe(200);
  });
  it('the Level 0 form gets the page back with the message in an alert, at the same status, not JSON', async () => {
    acceptRendered.length = 0;
    const fd = new FormData(); fd.append('eureka__mediaSourceId', 'sheets'); fd.append('eureka__upload-dir', '/'); fd.append('eureka__uploadFiles', new File([PNG], 'photo.png', { type: 'image/png' }));
    const r = await fetch(`${acceptOrigin}/`, { method: 'POST', body: fd });
    expect(r.status).toBe(415); expect(r.headers.get('content-type')).toContain('text/html');
    expect(await r.text()).toContain('<p id="err">photo.png is not a file type the sheets source accepts (.csv, text/csv)</p>');
    expect(acceptRendered[0]).toMatchObject({ error: expect.stringContaining('photo.png'), path: '/', locationRequested: true });
  });
});

describe('rendering inside a host page', () => {
  it('renderFragment is the Level 0 form alone, or the form inside <eureka-browser>; the default renderer wraps it in a document with an optional main id', async () => {
    rendered = [];
    await fetch(`${origin}/assets/components/eureka/?path=assets%2Fimg`);
    const ctx = rendered[0]!;
    const form = renderFragment(ctx);
    expect(form.startsWith('<div class="eureka-root"><form')).toBe(true); expect(form.endsWith('</div>')).toBe(true); // the stylesheet lays out from this root
    expect(form).not.toContain('<html'); expect(form).toContain('enctype="multipart/form-data"');
    expect(form).toContain('action="/assets/components/eureka/"');
    expect(renderFragment(ctx, { root: false }).startsWith('<form')).toBe(true);
    expect(renderFragment(ctx, { root: 'eureka-root--fill' }).startsWith('<div class="eureka-root eureka-root--fill">')).toBe(true);
    const enhanced = renderFragment(ctx, { enhance: true, elementAttributes: { 'data-host': 'x' }, assetsBasePath: '/static/eureka/' });
    expect(enhanced).toMatch(/^<div class="eureka-root"><eureka-browser api="\/assets\/components\/eureka\/" assets="\/static\/eureka\/" lang="en" data-host="x"><form/);
    expect(enhanced).toContain('/static/eureka/img/icons.svg#'); // the sprite follows the assets base
    const doc = createDefaultRenderer({ mainId: 'content', enhance: true })(ctx);
    expect(doc).toMatch(/^<!doctype html>/); expect(doc).toContain('<main id="content">'); expect(doc).toContain('<eureka-browser api=');
    expect(doc.match(/class="eureka-root"/g)).toHaveLength(1); // the document's root, not a second one from the fragment
    expect(doc).not.toContain('modal-section'); // a 2.0 body class the 3.0 stylesheet never reads
    expect(doc).toContain('<script type="module" src="/assets/js/eureka-browser.js"></script>');
    const own = createDefaultRenderer({ enhance: true, scripts: ['/static/eureka/js/eureka-browser.js'], elementScript: false })(ctx);
    expect(own.match(/eureka-browser\.js/g)).toHaveLength(1); // the host's bundle alone, no 404 twin
    expect(createDefaultRenderer({ enhance: true, scripts: ['/x/eureka-browser.js'], elementScript: '/x/eureka-browser.js' })(ctx).match(/eureka-browser\.js/g)).toHaveLength(1); // the same path named twice is still one tag
    expect(createDefaultRenderer()(ctx)).toContain('<main>');
  });
});

describe('handler as a plain function', () => {
  it('returns false for paths it does not own', async () => {
    const handle = createEurekaHandler({ sources: [createFilesystemSource({ id: 0, name: 'x', root })] });
    const res = { headersSent: false, writeHead() { return this; }, end() {} } as never;
    expect(await handle({ url: '/somewhere/else', method: 'GET', headers: {} } as never, res)).toBe(false);
  });
});

describe('text thumbnails (02 HTML-66c)', async () => {
  const { it, expect } = await import('vitest');
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const { createFilesystemSource, startServer } = await import('../src/index.js');
  it('serves an SVG preview with an ETag, answers 304, and honours Range on the file', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'eureka-thumb-'));
    await fs.writeFile(path.join(root, 'notes.txt'), 'hello world\nconst a = 1;\n');
    await fs.writeFile(path.join(root, 'blob.bin'), Buffer.from([0, 1, 2, 3]));
    const srv = await startServer({ sources: [createFilesystemSource({ id: 0, name: 'fs', root })], port: 0 });
    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const listing = await (await fetch(`${base}/media/sources/0?path=/`)).json();
      const notes = listing.find((e) => e.filename === 'notes.txt');
      expect(notes.absolutePreviewURL).toMatch(/^\/sources\/fs\/__thumb\/notes\.txt\?v=[0-9a-z]+-[0-9a-z]+$/); // the URL carries a version (11 MS-04d)
      const thumb = await fetch(base + notes.absolutePreviewURL);
      expect(thumb.status).toBe(200);
      expect(thumb.headers.get('cache-control')).toBe('private, max-age=31536000, immutable'); // a versioned URL names one rendering for good
      expect((await fetch(`${base}/sources/fs/__thumb/notes.txt`)).headers.get('cache-control')).toBe('private, max-age=3600'); // an unversioned one is revalidated within the hour
      expect(thumb.headers.get('content-type')).toBe('image/svg+xml');
      const etag = thumb.headers.get('etag');
      expect(etag).toMatch(/^"t-/);
      expect(await thumb.text()).toContain('<title>Preview of notes.txt</title>');
      expect((await fetch(base + notes.absolutePreviewURL, { headers: { 'if-none-match': etag } })).status).toBe(304);
      expect((await fetch(`${base}/sources/fs/__thumb/blob.bin`)).status).toBe(404);
      // a changed file lists with a new thumbnail URL, so no cached rendering of the old text is shown (MS-04d)
      await fs.writeFile(path.join(root, 'notes.txt'), 'hello world\nline two\nand a third\n');
      const relisted = (await (await fetch(`${base}/media/sources/0?path=/`)).json()).find((e) => e.filename === 'notes.txt');
      expect(relisted.absolutePreviewURL).not.toBe(notes.absolutePreviewURL);
      expect(await (await fetch(base + relisted.absolutePreviewURL)).text()).toContain('and a third');
      await fs.writeFile(path.join(root, 'notes.txt'), 'hello world\nconst a = 1;\n');
      const ranged = await fetch(`${base}/sources/fs/notes.txt`, { headers: { range: 'bytes=0-4' } });
      expect(ranged.status).toBe(206);
      expect(ranged.headers.get('content-range')).toBe('bytes 0-4/25');
      expect(await ranged.text()).toBe('hello');
    } finally { await srv.close(); await fs.rm(root, { recursive: true, force: true }); }
  });
});

describe('source capabilities (01 CON-04, 11 MS-09)', () => {
  it('a read-only filesystem source lists its capabilities and refuses writes with 403, including the no-JS upload', async () => {
    const ro = createFilesystemSource({ id: 'ro', name: 'ro', root, readOnly: true });
    const started = await startServer({ sources: [ro], port: 0, basePath: '/', renderPage: async (ctx) => `<p>${ctx.sources.map((s) => JSON.stringify(s.capabilities ?? null)).join('|')}</p>` });
    const o = `http://127.0.0.1:${started.port}`;
    try {
      expect((await j(await fetch(`${o}/media/sources/`))).body[0].capabilities).toEqual({ upload: false, createDirectory: false, rename: false, delete: false, move: false });
      expect((await j(await fetch(`${o}/media/sources/ro?path=uploads%2Fx`, { method: 'PUT' }))).status).toBe(403);
      expect((await j(await fetch(`${o}/media/sources/ro?path=readme.txt&name=x.txt`, { method: 'PUT' }))).status).toBe(403);
      expect((await j(await fetch(`${o}/media/sources/ro?path=readme.txt`, { method: 'DELETE' }))).status).toBe(403);
      const fd = new FormData(); fd.append('eureka__uploadFiles', new File(['x'], 'x.txt'));
      expect((await j(await fetch(`${o}/media/sources/ro?path=uploads`, { method: 'POST', body: fd }))).status).toBe(403);
      const form = new FormData(); form.append('eureka__mediaSourceId', 'ro'); form.append('eureka__uploadDirectory', 'uploads'); form.append('eureka__uploadFiles', new File(['x'], 'x.txt'));
      expect((await fetch(`${o}/`, { method: 'POST', body: form })).status).toBe(403);
      await expect(fs.access(path.join(root, 'uploads/x.txt'))).rejects.toThrow();
      expect(await (await fetch(`${o}/`)).text()).toContain('"upload":false'); // the page renderer sees the capabilities too
    } finally { await started.close(); }
  });
});

describe('page tree (11 MS-43)', () => {
  it('expands the branch to the current directory past the default depth', async () => {
    rendered.length = 0;
    const r = await fetch(`${origin}/assets/components/eureka/?path=assets%2Fimg%2Fredwoods`);
    expect(r.status).toBe(200);
    const ctx = rendered.at(-1)!;
    expect(ctx.path).toBe('assets/img/redwoods');
    const redwoods = ctx.tree.find((n) => n.cd === 'assets')!.children!.find((n) => n.cd === 'assets/img')!.children!.find((n) => n.cd === 'assets/img/redwoods')!;
    expect(redwoods.children).toEqual([]); // loaded because it is the current directory; the API alone would have omitted it
    expect(ctx.tree.find((n) => n.cd === 'uploads')!.children).toEqual([]);
  });
});

describe('request language (09 I18N-10)', () => {
  it('ignores wildcard and malformed Accept-Language tags instead of passing them to Intl', () => {
    expect(requestLanguage(null, '*')).toBe('en');                       // what fetch() sends by default
    expect(requestLanguage(null, 'fr-CH;q=0.9, en;q=0.8')).toBe('fr-CH');
    expect(requestLanguage(null, '*, de')).toBe('de');
    expect(requestLanguage('not a tag!', 'nl')).toBe('nl');
    expect(requestLanguage('pt-BR', undefined)).toBe('pt-BR');
    expect(requestLanguage(null, undefined)).toBe('en');
  });
});

describe('caption sidecars over the filesystem (11 MS-04c)', () => {
  const fixtures = path.resolve(__dirname, 'fixtures/video');
  it('pairs WebVTT files with the video sharing their stem and keeps them as ordinary, choosable entries', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'eureka-captions-'));
    try {
      for (const f of await fs.readdir(fixtures)) await fs.copyFile(path.join(fixtures, f), path.join(dir, f));
      const source = createFilesystemSource({ id: 0, name: 'fs', root: dir });
      const entries = await source.listDirectory('/');
      expect(validEntries(entries), JSON.stringify(validEntries.errors)).toBe(true);
      expect(entries.map((e) => e.filename)).toEqual(['clip.en.captions.vtt', 'clip.mp4', 'clip.nl.vtt', 'transcript.vtt']);
      expect(entries.find((e) => e.filename === 'clip.mp4')!.tracks).toEqual([
        { src: '/sources/fs/clip.en.captions.vtt', kind: 'captions', srclang: 'en' },
        { src: '/sources/fs/clip.nl.vtt', kind: 'subtitles', srclang: 'nl' }
      ]);
      expect(entries.find((e) => e.filename === 'clip.en.captions.vtt')).toMatchObject({ captionFor: 'clip.mp4', absolutePreviewURL: '/sources/fs/__thumb/clip.en.captions.vtt' }); // WebVTT is text (HTML-66c)
      expect(entries.find((e) => e.filename === 'transcript.vtt')!.captionFor).toBeUndefined();
      // the listings mutations return are paired too, and a rename that breaks the stem unpairs (renames do not carry sidecars yet)
      const renamed = await source.rename('clip.nl.vtt', 'other.nl.vtt');
      expect(renamed.find((e) => e.filename === 'other.nl.vtt')!.captionFor).toBeUndefined();
      expect(renamed.find((e) => e.filename === 'clip.mp4')!.tracks).toHaveLength(1);
      const served = await source.open('clip.en.captions.vtt');
      expect(served).not.toBeNull(); served!.stream.destroy();
    } finally { await fs.rm(dir, { recursive: true, force: true }); }
  });
});

describe('thumbnail URL versions (11 MS-04d)', async () => {
  const { versionThumbnails } = await import('../src/index.js');
  const entry = (over: Record<string, unknown> = {}) => ({ filename: 'a.txt', directory: '/', path: 'a.txt', absoluteURL: '/sources/x/a.txt', absolutePreviewURL: '/sources/x/__thumb/a.txt', editedOn: 1700000000000, fileSize: 1234, ...over });
  it('adds the size and time to a text-thumbnail URL, and a different one when either changes', () => {
    const [a] = versionThumbnails([entry()]);
    expect(a!.absolutePreviewURL).toBe(`/sources/x/__thumb/a.txt?v=${(1234).toString(36)}-${(1700000000000).toString(36)}`);
    expect(versionThumbnails([entry({ fileSize: 1235 })])[0]!.absolutePreviewURL).not.toBe(a!.absolutePreviewURL);
    expect(versionThumbnails([entry({ editedOn: 1700000000001 })])[0]!.absolutePreviewURL).not.toBe(a!.absolutePreviewURL);
    expect(versionThumbnails([entry({ editedOn: '2023-11-14T22:13:20.000Z' })])[0]!.absolutePreviewURL).toBe(a!.absolutePreviewURL); // an ISO time is the same instant
  });
  it("leaves a source's own version, other previews and anything that is not a listing alone", () => {
    const own = entry({ absolutePreviewURL: '/sources/x/__thumb/a.txt?v=cid123' });
    const picture = entry({ filename: 'a.png', absolutePreviewURL: '/sources/x/__preview/a.png?w=320' });
    const itself = entry({ filename: 'b.png', absolutePreviewURL: '/sources/x/b.png' });
    const folder = { foldername: 'docs', directory: '/', path: 'docs', absoluteURL: '', editedOn: 0, fileSize: 0 };
    expect(versionThumbnails([own, picture, itself, folder])).toEqual([own, picture, itself, folder]);
    const tree = [{ cd: 'docs', name: 'docs', children: [] }];
    expect(versionThumbnails(tree)).toEqual(tree);
    expect(versionThumbnails({ error: 'not found' })).toEqual({ error: 'not found' });
  });
});

describe('a thumbnail that is not final for its URL (11 MS-04d)', async () => {
  const { createEurekaHandler } = await import('../src/index.js');
  const http = await import('node:http');
  it('is cached only as long as the source says, versioned URL or not', async () => {
    let degraded = true;
    const source = {
      id: 0, name: 'cards', capabilities: {},
      listTree: async () => [], listDirectory: async () => [],
      thumbnail: async () => (degraded ? { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', etag: '"c-1-n"', maxAge: 60 } : { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', etag: '"c-1-p"' })
    } as unknown as Parameters<typeof createEurekaHandler>[0]['sources'][number];
    const handler = createEurekaHandler({ sources: [source] });
    const server = http.createServer(async (req, res) => { if (!(await handler(req, res))) { res.writeHead(404); res.end(); } });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
      expect((await fetch(`${base}/sources/cards/__thumb/a.json?v=1-abc`)).headers.get('cache-control')).toBe('private, max-age=60');
      expect((await fetch(`${base}/sources/cards/__thumb/a.json`)).headers.get('cache-control')).toBe('private, max-age=60');
      degraded = false; // the photo arrived: the same URL now names a final rendering
      expect((await fetch(`${base}/sources/cards/__thumb/a.json?v=1-abc`)).headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
    } finally { server.close(); }
  });
});

describe('a page on another origin (11 MS-09b, MS-09c)', async () => {
  const { it, expect } = await import('vitest');
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');
  const { createFilesystemSource, createEurekaHandler, startServer, absoluteUrls } = await import('../src/index.js');
  const media = async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'eureka-cors-'));
    await fs.writeFile(path.join(root, 'notes.txt'), 'hello world\n');
    return root;
  };
  it('answers a listed origin on the API, the file bytes and the thumbnail, and nobody else', async () => {
    const srv = await startServer({ sources: [createFilesystemSource({ id: 0, name: 'fs', root: await media() })], port: 0, allowOrigin: 'https://app.example/, https://other.example' });
    try {
      const base = `http://127.0.0.1:${srv.port}`;
      for (const url of [`${base}/media/sources/0?path=/`, `${base}/sources/fs/notes.txt`, `${base}/sources/fs/__thumb/notes.txt`, `${base}/sources/fs/missing.txt`]) {
        const ok = await fetch(url, { headers: { origin: 'https://other.example' } });
        expect(ok.headers.get('access-control-allow-origin'), url).toBe('https://other.example');
        expect(ok.headers.get('vary'), url).toBe('Origin');
        expect(ok.headers.get('access-control-expose-headers'), url).toContain('Content-Range');
        const no = await fetch(url, { headers: { origin: 'https://evil.example' } });
        expect(no.headers.get('access-control-allow-origin'), url).toBeNull();
        expect(no.headers.get('vary'), url).toBe('Origin'); // a cache must not hand one origin's answer to another
      }
      const ranged = await fetch(`${base}/sources/fs/notes.txt`, { headers: { origin: 'https://app.example', range: 'bytes=0-4' } });
      expect(ranged.status).toBe(206);
      expect(ranged.headers.get('access-control-allow-origin')).toBe('https://app.example');
      expect(await ranged.text()).toBe('hello');
    } finally { await srv.close(); }
  });
  it('answers a preflight, and only for its own routes', async () => {
    const srv = await startServer({ sources: [createFilesystemSource({ id: 0, name: 'fs', root: await media() })], port: 0, allowOrigin: ['https://app.example'] });
    try {
      const base = `http://127.0.0.1:${srv.port}`;
      const pre = await fetch(`${base}/media/sources/0?path=/a`, { method: 'OPTIONS', headers: { origin: 'https://app.example', 'access-control-request-method': 'PUT', 'access-control-request-headers': 'content-type, x-thing' } });
      expect(pre.status).toBe(204);
      expect(pre.headers.get('access-control-allow-origin')).toBe('https://app.example');
      expect(pre.headers.get('access-control-allow-methods')).toContain('PUT');
      expect(pre.headers.get('access-control-allow-headers')).toBe('content-type, x-thing');
      expect((await fetch(`${base}/elsewhere`, { method: 'OPTIONS', headers: { origin: 'https://app.example', 'access-control-request-method': 'GET' } })).status).toBe(404);
    } finally { await srv.close(); }
  });
  it('answers any origin with *, and sends no CORS header when the option is unset', async () => {
    const root = await media();
    const any = await startServer({ sources: [createFilesystemSource({ id: 0, name: 'fs', root })], port: 0, allowOrigin: '*' });
    const none = await startServer({ sources: [createFilesystemSource({ id: 0, name: 'fs', root })], port: 0 });
    try {
      const star = await fetch(`http://127.0.0.1:${any.port}/sources/fs/notes.txt`, { headers: { origin: 'https://anyone.example' } });
      expect(star.headers.get('access-control-allow-origin')).toBe('*');
      expect(star.headers.get('vary')).toBeNull();
      const plain = await fetch(`http://127.0.0.1:${none.port}/sources/fs/notes.txt`, { headers: { origin: 'https://anyone.example' } });
      expect(plain.headers.get('access-control-allow-origin')).toBeNull();
      expect(plain.headers.get('vary')).toBeNull();
    } finally { await any.close(); await none.close(); }
  });
  it('makes root-relative URLs absolute under publicUrl, and fetches them back', async () => {
    const srv = await startServer({ sources: [createFilesystemSource({ id: 0, name: 'fs', root: await media() })], port: 0, publicUrl: 'https://media.example.com/proxy/' });
    try {
      const listing = await (await fetch(`http://127.0.0.1:${srv.port}/media/sources/0?path=/`)).json();
      const notes = listing.find((e) => e.filename === 'notes.txt');
      expect(notes.absoluteURL).toBe('https://media.example.com/proxy/sources/fs/notes.txt');
      expect(notes.absolutePreviewURL).toMatch(/^https:\/\/media\.example\.com\/proxy\/sources\/fs\/__thumb\/notes\.txt\?v=/); // still versioned (MS-04d)
    } finally { await srv.close(); }
  });
  it('leaves URLs that name a host alone, and reaches renditions and tracks', () => {
    const out = absoluteUrls([{ directory: '/', path: 'a.mp4', filename: 'a.mp4', absoluteURL: 'https://cdn.example/a.mp4', absolutePreviewURL: '//cdn.example/a.jpg', editedOn: 0, fileSize: 1, renditions: [{ url: '/sources/fs/__preview/a.mp4?w=320', width: 320 }], tracks: [{ src: '/sources/fs/a.en.vtt' }] }], 'https://m.example');
    expect(out[0]).toMatchObject({ absoluteURL: 'https://cdn.example/a.mp4', absolutePreviewURL: '//cdn.example/a.jpg', renditions: [{ url: 'https://m.example/sources/fs/__preview/a.mp4?w=320', width: 320 }], tracks: [{ src: 'https://m.example/sources/fs/a.en.vtt' }] });
    expect(absoluteUrls({ error: 'x' }, 'https://m.example')).toEqual({ error: 'x' });
  });
  it('refuses a publicUrl that is not an http(s) URL', async () => {
    expect(() => createEurekaHandler({ sources: [], publicUrl: '/media' })).toThrow(/publicUrl/);
  });
});
