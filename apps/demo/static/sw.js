// Eureka static demo: a service worker that answers the Eureka REST API (spec/api/openapi.yaml) in the browser, so the
// client-only element runs on a static host such as GitHub Pages. The starting library is a build-time snapshot of
// @markuptips/eureka-server over the generated sample media (scripts/build-static.mjs writes demo-data.json and files/).
// Changes (upload, rename, delete, new folder) persist in this browser's Cache Storage until Reset or a new build.
// Classic script, no dependencies: module service workers are not yet everywhere.
const VERSION = '__VERSION__'; // replaced at build time; a new build starts from a fresh library
const SCOPE = new URL(self.registration.scope).pathname; // '/eureka/' on GitHub Pages, '/' locally
const API = `${SCOPE}api/media/`;
const MEDIA = `${SCOPE}sources/`;
const CACHE = `eureka-demo-${VERSION}`;
const STATE_KEY = `${SCOPE}__demo/state.json`;
const BLOB_KEY = (id) => `${SCOPE}__demo/blob/${id}`;
const MIME = { svg: 'image/svg+xml', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', heic: 'image/heic', heif: 'image/heif', jxl: 'image/jxl', jp2: 'image/jp2', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', pdf: 'application/pdf', txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', json: 'application/json', zip: 'application/zip' };

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('eureka-demo-') && k !== CACHE) await caches.delete(k); // an older build's library
  await self.clients.claim();
})()));
self.addEventListener('message', (e) => {
  if (e.data?.type === 'reset') e.waitUntil(serial(async () => { await caches.delete(CACHE); loaded = null; }).then(() => e.source?.postMessage({ type: 'reset-done' })));
  if (e.data?.type === 'claim') e.waitUntil(self.clients.claim()); // a hard reload bypasses the worker; the page asks to be taken back
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(API)) e.respondWith(api(e.request, url).catch(failure));
  else if (url.pathname.startsWith(MEDIA)) e.respondWith(media(e.request, url).catch(failure));
});

// ---- state ------------------------------------------------------------------------------------------------------------
// { sources: Source[], dirs: { [sourceId]: { [path]: Entry[] } }, files: { [url]: { static?: string, blob?: string, type } } }
// Entry URLs are stored relative to the scope ("sources/library/photos/x.svg") and made root-relative when served.
let loaded = null;
const state = () => (loaded ??= (async () => {
  const hit = await (await caches.open(CACHE)).match(STATE_KEY);
  if (hit) return hit.json();
  const res = await fetch(`${SCOPE}demo-data.json?v=${encodeURIComponent(VERSION)}`);
  if (!res.ok) throw httpError(500, 'the demo library is missing; run the static build');
  return res.json();
})());
const save = async (s) => (await caches.open(CACHE)).put(STATE_KEY, new Response(JSON.stringify(s), { headers: { 'content-type': 'application/json' } }));
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn)); // one change at a time, as a filesystem would

// ---- helpers ----------------------------------------------------------------------------------------------------------
function httpError(status, message) { return Object.assign(new Error(message), { status }); }
function failure(err) { return json({ error: String(err?.message ?? err) }, err?.status ?? 500); }
function json(body, status = 200) { return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); }
const norm = (p) => { const s = String(p ?? '/').replace(/\\/g, '/').split('/').filter((x) => x && x !== '.').join('/'); if (s.split('/').includes('..')) throw httpError(400, 'invalid path'); return s || '/'; };
const parentOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '/');
const join = (dir, name) => (dir === '/' ? name : `${dir}/${name}`);
const ext = (name) => (/\.([^.]+)$/.exec(name)?.[1] ?? '').toLowerCase();
const nameOf = (e) => e.filename ?? e.foldername;
const decode = (u) => { try { return decodeURIComponent(u); } catch { return u; } };
const sourceOf = (s, id) => { const src = s.sources.find((x) => String(x.id) === String(id)); if (!src) throw httpError(404, 'no such source'); return src; };
const urlFor = (src, p) => `sources/${encodeURIComponent(src.name)}/${p.split('/').map(encodeURIComponent).join('/')}`;
const served = (entries) => entries.map((e) => ({ ...e, absoluteURL: SCOPE + e.absoluteURL, ...(e.absolutePreviewURL ? { absolutePreviewURL: SCOPE + e.absolutePreviewURL } : {}) }));
const listing = (s, sid, p) => { const l = s.dirs[sid]?.[p]; if (!l) throw httpError(404, `no such directory ${p}`); return l; };
function validName(name) {
  const n = String(name ?? '').trim();
  if (!n || n === '.' || n === '..' || /[\\/\0]/.test(n)) throw httpError(400, `invalid name "${n}"`);
  return n;
}
function tree(s, sid, at, depth) {
  return (s.dirs[sid]?.[at] ?? []).filter((e) => e.foldername).sort((a, b) => a.foldername.localeCompare(b.foldername))
    .map((e) => (depth > 1 ? { name: e.foldername, cd: e.path, children: tree(s, sid, e.path, depth - 1) } : { name: e.foldername, cd: e.path }));
}
/** Forget a file's bytes (its uploaded blob, if any). */
async function dropFile(s, key) {
  const f = s.files[key];
  if (f?.blob) await (await caches.open(CACHE)).delete(BLOB_KEY(f.blob));
  delete s.files[key];
}
async function removeEntry(s, src, p) {
  const parent = parentOf(p);
  const list = listing(s, src.id, parent);
  const e = list.find((x) => x.path === p);
  if (!e) throw httpError(404, `no such item ${p}`);
  s.dirs[src.id][parent] = list.filter((x) => x !== e);
  const dirs = e.foldername ? Object.keys(s.dirs[src.id]).filter((k) => k === p || k.startsWith(`${p}/`)) : [];
  for (const k of dirs) { for (const x of s.dirs[src.id][k]) if (x.filename) await dropFile(s, decode(x.absoluteURL)); delete s.dirs[src.id][k]; }
  if (e.filename) { await dropFile(s, decode(e.absoluteURL)); if (e.absolutePreviewURL && e.absolutePreviewURL !== e.absoluteURL) await dropFile(s, decode(e.absolutePreviewURL)); }
}
/** Move an entry's URLs (and the bytes behind them) from one path to another. */
function moveUrls(s, src, e, to) {
  const rekey = (u) => { const k = decode(u); const n = decode(urlFor(src, to)); if (s.files[k]) { s.files[n] = s.files[k]; delete s.files[k]; } };
  if (e.filename) {
    const preview = e.absolutePreviewURL && e.absolutePreviewURL !== e.absoluteURL ? e.absolutePreviewURL : null;
    rekey(e.absoluteURL);
    e.absoluteURL = urlFor(src, to);
    if (preview) { const k = decode(preview); const n = `${decode(preview).slice(0, decode(preview).length - e.path.length)}${to}`; if (s.files[k]) { s.files[n] = s.files[k]; delete s.files[k]; } e.absolutePreviewURL = n.split('/').map(encodeURIComponent).join('/'); }
    else e.absolutePreviewURL = e.absoluteURL;
  } else e.absoluteURL = urlFor(src, to);
  e.path = to;
}
async function dimensionsOf(file) {
  try {
    if (/svg/.test(file.type) || ext(file.name) === 'svg') {
      const text = (await file.slice(0, 4096).text());
      const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
      const num = (a) => { const m = new RegExp(`\\b${a}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, 'i').exec(tag); return m ? Math.round(Number(m[1])) : null; };
      const w = num('width'); const h = num('height');
      if (w && h) return [w, h];
      const vb = /\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
      return vb ? [Math.round(Number(vb[1])), Math.round(Number(vb[2]))] : undefined;
    }
    if (!/^image\//.test(file.type)) return undefined;
    const bmp = await createImageBitmap(file);
    const dims = [bmp.width, bmp.height]; bmp.close();
    return dims;
  } catch { return undefined; } // a format this browser cannot decode: no dimensions, as a server without a probe would report
}

// ---- the API ----------------------------------------------------------------------------------------------------------
async function api(request, url) {
  const [kind, rawId] = url.pathname.slice(API.length).replace(/\/$/, '').split('/');
  const method = request.method;
  if (kind === 'sources' && !rawId) { if (method !== 'GET') throw httpError(405, 'method not allowed'); return json((await state()).sources); }
  const s = await state();
  const src = sourceOf(s, decode(rawId ?? ''));
  const pathParam = url.searchParams.get('path') ?? url.searchParams.get('dir');
  if (kind === 'attachments' && method === 'POST') return zipResponse(s, src, await request.formData());
  if (kind !== 'sources') throw httpError(404, 'not found');
  if (method === 'GET') {
    if (pathParam !== null) return json(served(listing(s, src.id, norm(pathParam))));
    const at = norm(url.searchParams.get('tree') ?? '/');
    if (at !== '/' && !s.dirs[src.id]?.[at]) throw httpError(404, `no such directory ${at}`);
    const d = Number(url.searchParams.get('depth'));
    return json(tree(s, src.id, at, Number.isFinite(d) && d >= 1 ? Math.min(Math.floor(d), 64) : 3));
  }
  const can = src.capabilities ?? {};
  const allow = (what) => { if (can[what] === false) throw httpError(403, `the ${src.name} source does not allow this change`); };
  const body = method === 'POST' || (method === 'DELETE' && pathParam === null) ? await request.formData() : null;
  return serial(async () => {
    const s = await state(); // after any change queued ahead of this one
    let out;
    if (method === 'PUT') {
      if (pathParam === null) throw httpError(400, 'Missing required parameter `path`');
      const p = norm(pathParam); const parent = parentOf(p); const list = listing(s, src.id, parent);
      const name = url.searchParams.get('name');
      if (name !== null) { // rename
        allow('rename');
        const n = validName(name); const e = list.find((x) => x.path === p);
        if (!e) throw httpError(404, `no such item ${p}`);
        if (n !== nameOf(e) && list.some((x) => nameOf(x) === n)) throw httpError(409, `"${n}" already exists`);
        const to = join(parent, n);
        if (e.filename) { e.filename = n; moveUrls(s, src, e, to); }
        else {
          for (const k of Object.keys(s.dirs[src.id]).filter((k) => k === p || k.startsWith(`${p}/`))) {
            const nk = to + k.slice(p.length);
            for (const x of s.dirs[src.id][k]) { moveUrls(s, src, x, to + x.path.slice(p.length)); x.directory = x.foldername ? x.path : nk; }
            s.dirs[src.id][nk] = s.dirs[src.id][k]; delete s.dirs[src.id][k];
          }
          e.foldername = n; e.absoluteURL = urlFor(src, to); e.path = e.directory = to;
        }
        e.editedOn = Date.now();
      } else { // create a directory
        allow('createDirectory');
        const n = validName(p.split('/').pop());
        if (list.some((x) => nameOf(x) === n)) throw httpError(409, `"${n}" already exists`);
        const now = Date.now();
        list.push({ directory: p, path: p, absoluteURL: urlFor(src, p), editedOn: now, fileSize: 0, createdOn: now, foldername: n });
        s.dirs[src.id][p] = [];
      }
      out = list;
    } else if (method === 'POST') { // upload
      if (pathParam === null) throw httpError(400, 'Missing required parameter `path`');
      allow('upload');
      const d = norm(pathParam); const list = listing(s, src.id, d);
      const all = [...body.entries()].filter(([, v]) => v instanceof File && v.name);
      const files = all.filter(([k]) => k === 'eureka__uploadFiles' || all.length === 1).map(([, v]) => v);
      const cache = await caches.open(CACHE);
      for (const f of files) {
        const n = validName(f.name); const p = join(d, n);
        const old = list.find((x) => nameOf(x) === n);
        if (old?.foldername) throw httpError(409, `"${n}" is a folder`);
        if (old) { await dropFile(s, decode(old.absoluteURL)); list.splice(list.indexOf(old), 1); }
        const id = crypto.randomUUID(); const type = f.type || MIME[ext(n)] || 'application/octet-stream';
        await cache.put(BLOB_KEY(id), new Response(f, { headers: { 'content-type': type } }));
        const u = urlFor(src, p); s.files[decode(u)] = { blob: id, type };
        const dims = await dimensionsOf(f); const now = Date.now();
        list.push({ directory: d, path: p, absoluteURL: u, editedOn: now, fileSize: f.size, createdOn: now, filename: n, ...(dims ? { dimensions: dims } : {}), absolutePreviewURL: u });
      }
      out = list;
    } else if (method === 'DELETE') {
      allow('delete');
      if (pathParam !== null) { const p = norm(pathParam); await removeEntry(s, src, p); out = listing(s, src.id, parentOf(p)); }
      else {
        const cd = norm(body.get('cd')); const names = body.getAll('delete_file[]').map(String);
        for (const n of names) await removeEntry(s, src, join(cd, n));
        out = listing(s, src.id, cd);
      }
    } else throw httpError(405, 'method not allowed');
    await save(s);
    return json(served(out));
  });
}

// ---- media ------------------------------------------------------------------------------------------------------------
async function bytesOf(f) {
  if (f.blob) { const hit = await (await caches.open(CACHE)).match(BLOB_KEY(f.blob)); if (!hit) throw httpError(404, 'gone'); return hit.blob(); }
  const res = await fetch(SCOPE + f.static.split('/').map(encodeURIComponent).join('/'));
  if (!res.ok) throw httpError(res.status, 'not found');
  return res.blob();
}
async function media(request, url) {
  const s = await state();
  const f = s.files[decode(url.pathname.slice(SCOPE.length))];
  if (!f) return new Response('Not found', { status: 404 });
  const blob = await bytesOf(f);
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (range && (range[1] || range[2])) { // the worker reads the head of text files (02 HTML-66c)
    const size = blob.size;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(size - 1, Number(range[2])) : size - 1;
    if (start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    return new Response(blob.slice(start, end + 1), { status: 206, headers: { 'content-type': f.type, 'content-range': `bytes ${start}-${end}/${size}`, 'accept-ranges': 'bytes' } });
  }
  return new Response(blob, { headers: { 'content-type': f.type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache' } });
}

// ---- zip (stored, no compression), for "Download selected" (02 HTML-90) ------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function zipResponse(s, src, form) {
  const cd = norm(form.get('cd'));
  const want = new Set(form.getAll('zip_file[]').map(String));
  const files = listing(s, src.id, cd).filter((e) => e.filename && want.has(e.filename));
  const enc = new TextEncoder(); const parts = []; const central = []; let offset = 0;
  const d = new Date(); const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1); const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const e of files) {
    const f = s.files[decode(e.absoluteURL)]; if (!f) continue;
    const data = new Uint8Array(await (await bytesOf(f)).arrayBuffer()); const name = enc.encode(e.filename); const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, time, 2], [12, date, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2], [28, 0, 2]].forEach(([o, v, n]) => (n === 4 ? local.setUint32(o, v, true) : local.setUint16(o, v, true)));
    const dir = new DataView(new ArrayBuffer(46));
    [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, time, 2], [14, date, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, name.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]].forEach(([o, v, n]) => (n === 4 ? dir.setUint32(o, v, true) : dir.setUint16(o, v, true)));
    parts.push(local, name, data); central.push(dir, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]].forEach(([o, v, n]) => (n === 4 ? end.setUint32(o, v, true) : end.setUint16(o, v, true)));
  return new Response(new Blob([...parts, ...central, end]), { headers: { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="eureka-${encodeURIComponent(src.name)}.zip"` } });
}
