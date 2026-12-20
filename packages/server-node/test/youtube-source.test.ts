import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createYouTubeSource, parseDuration, startServer, type YouTubeEntry } from '../src/index.js';
import { startFakeYouTube, type FakeYouTube } from './fake-youtube.js';

const specDir = path.resolve(__dirname, '../../../spec/schema');
const ajv = new Ajv2020({ allErrors: true, strict: false }); addFormats(ajv);
for (const f of await fs.readdir(specDir)) if (f.endsWith('.json')) ajv.addSchema(JSON.parse(await fs.readFile(path.join(specDir, f), 'utf8')));
const base = 'https://eureka.markup.tips/spec/3/schema/';
const validEntries = ajv.compile({ type: 'array', items: { $ref: base + 'entry.json' } });
const validTree = ajv.compile({ type: 'array', items: { $ref: base + 'tree-node.json' } });

describe('ISO 8601 durations', () => {
  it('reads hours, minutes, seconds and days; a live stream has none', () => {
    expect(parseDuration('PT1H2M3S')).toBe(3723); expect(parseDuration('PT45S')).toBe(45); expect(parseDuration('PT12M')).toBe(720);
    expect(parseDuration('P1DT2H')).toBe(93600); expect(parseDuration('P0D')).toBe(0); expect(parseDuration(undefined)).toBe(0); expect(parseDuration('nonsense')).toBe(0);
  });
});

describe('YouTube channel as a read-only media source over a fake Data API (11 MS-57..MS-59)', () => {
  let yt: FakeYouTube, origin: string, close: () => Promise<void>;
  const api = (p: string) => `${origin}/media${p}`;
  const j = async (r: Response) => ({ status: r.status, body: await r.json() });
  const names = (body: unknown) => (body as Array<{ filename?: string; foldername?: string }>).map((e) => e.filename ?? e.foldername);
  const find = (body: unknown, name: string) => (body as YouTubeEntry[]).find((e) => e.filename === name)!;

  beforeAll(async () => {
    yt = await startFakeYouTube();
    yt.addPlaylist({ id: 'PLrecipes', title: 'Recipes', publishedAt: '2024-05-01T00:00:00Z' });
    yt.addPlaylist({ id: 'PLfast', title: 'Weeknight / Fast', publishedAt: '2024-06-01T00:00:00Z' });
    yt.addPlaylist({ id: 'PLempty', title: 'Shorts', publishedAt: '2024-07-01T00:00:00Z' });
    // uploads, oldest added first (the fake lists newest first, as YouTube does)
    yt.addVideo({ id: 'vid00000001', title: 'Sourdough starter', publishedAt: '2024-01-10T12:00:00Z', duration: 'PT12M34S', caption: true, sizes: ['default', 'medium', 'high', 'standard', 'maxres'] }, ['PLrecipes']);
    yt.addVideo({ id: 'vid00000002', title: 'Pancakes', publishedAt: '2024-02-10T12:00:00Z', duration: 'PT5M', caption: false }, ['PLrecipes', 'PLfast']);
    yt.addVideo({ id: 'vid00000003', title: 'Pancakes', publishedAt: '2024-03-10T12:00:00Z', duration: 'PT4M59S', caption: false, embeddable: false }, ['PLfast']);
    yt.addVideo({ id: 'vid00000004', title: 'Knife skills: slice / dice', publishedAt: '2024-04-10T12:00:00Z', duration: 'PT1H2M3S', caption: true });
    yt.addVideo({ id: 'vid00000005', title: 'Members only', publishedAt: '2024-05-10T12:00:00Z', duration: 'PT1M', caption: false, gone: true }, ['PLrecipes']);
    yt.addVideo({ id: 'vid00000006', title: 'Live: Sunday bake', publishedAt: '2024-06-10T12:00:00Z', duration: 'P0D', caption: false, sizes: [] });
    const source = createYouTubeSource({ id: 0, name: 'yt', channelId: yt.channel.id, apiKey: yt.apiKey, apiBase: yt.apiBase });
    const started = await startServer({ sources: [source], port: 0, basePath: '/' });
    origin = `http://127.0.0.1:${started.port}`; close = started.close;
  });
  afterAll(async () => { await close(); await yt.close(); });

  it('lists playlists as folders and uploads as `.youtube` pseudo-files: watch URL, no bytes, title, duration, captions, 16:9 picture (MS-59)', async () => {
    const root = await j(await fetch(api('/sources/0?path=/')));
    expect(root.status).toBe(200); expect(validEntries(root.body), JSON.stringify(validEntries.errors)).toBe(true);
    // code-point order, folders and files together; the private video is not shown; duplicate titles get a suffix; `/` becomes ∕
    expect(names(root.body)).toEqual(['Knife skills: slice ∕ dice.youtube', 'Live: Sunday bake.youtube', 'Pancakes (2).youtube', 'Pancakes.youtube', 'Recipes', 'Shorts', 'Sourdough starter.youtube', 'Weeknight ∕ Fast']);
    const sour = find(root.body, 'Sourdough starter.youtube');
    expect(sour).toMatchObject({
      path: 'Sourdough starter.youtube', directory: '/', absoluteURL: 'https://www.youtube.com/watch?v=vid00000001', fileSize: 0,
      editedOn: Date.parse('2024-01-10T12:00:00Z'), createdOn: Date.parse('2024-01-10T12:00:00Z'), dimensions: [1280, 720],
      title: 'Sourdough starter', duration: 754,
      youtube: { videoId: 'vid00000001', channelId: yt.channel.id, channelTitle: 'Fake Channel', captions: true, embeddable: true, embedUrl: 'https://www.youtube-nocookie.com/embed/vid00000001' },
      absolutePreviewURL: '/sources/yt/__preview/Sourdough%20starter.youtube'
    });
    expect(sour.youtube.playlistId).toBeUndefined(); // listed at the root, through the uploads
    expect(sour.renditions).toEqual([
      { url: '/sources/yt/__preview/Sourdough%20starter.youtube?w=320&f=jpeg', width: 320, height: 180, type: 'image/jpeg' },
      { url: '/sources/yt/__preview/Sourdough%20starter.youtube?w=1280&f=jpeg', width: 1280, height: 720, type: 'image/jpeg' }
    ]);
    const pancakes = find(root.body, 'Pancakes.youtube'), pancakes2 = find(root.body, 'Pancakes (2).youtube');
    expect(pancakes.youtube.videoId).toBe('vid00000003'); expect(pancakes2.youtube.videoId).toBe('vid00000002'); // newest first is the listing order, so the newer one keeps the plain name
    expect(pancakes).toMatchObject({ dimensions: [320, 180], duration: 299, youtube: { embeddable: false } }); // no maxres: the medium picture is the largest 16:9 one
    expect((pancakes.renditions as Array<{ width: number }>).map((r) => r.width)).toEqual([320]); // `high` and `standard` letterbox and are never offered
    const live = find(root.body, 'Live: Sunday bake.youtube');
    expect(live.duration).toBe(0); expect(live.absolutePreviewURL).toBeUndefined(); expect(live.renditions).toBeUndefined(); expect(live.dimensions).toBeUndefined(); // nothing pictured: the icon then
    expect(find(root.body, 'Knife skills: slice ∕ dice.youtube').duration).toBe(3723);
    const recipes = (root.body as Array<Record<string, unknown>>).find((e) => e.foldername === 'Recipes')!;
    expect(recipes).toMatchObject({ path: 'Recipes', directory: 'Recipes', absoluteURL: '/sources/yt/Recipes', fileSize: 0, editedOn: Date.parse('2024-05-01T00:00:00Z') });
  });
  it('lists a playlist in its own order of names, with the playlist named on each entry; playlists hold no folders', async () => {
    const recipes = await j(await fetch(api('/sources/0?path=Recipes')));
    expect(recipes.status).toBe(200); expect(validEntries(recipes.body)).toBe(true);
    expect(names(recipes.body)).toEqual(['Pancakes.youtube', 'Sourdough starter.youtube']); // the private video falls away
    expect(find(recipes.body, 'Pancakes.youtube')).toMatchObject({ path: 'Recipes/Pancakes.youtube', directory: 'Recipes', youtube: { videoId: 'vid00000002', playlistId: 'PLrecipes' } });
    const fast = await j(await fetch(api('/sources/0?path=Weeknight%20%E2%88%95%20Fast')));
    expect(names(fast.body)).toEqual(['Pancakes (2).youtube', 'Pancakes.youtube']);
    expect(names((await j(await fetch(api('/sources/0?path=Shorts')))).body)).toEqual([]);
    expect((await j(await fetch(api('/sources/0?path=nope')))).status).toBe(404);
    expect((await j(await fetch(api('/sources/0?path=Recipes%2Fdeeper')))).status).toBe(404);
    expect((await j(await fetch(api('/sources/0?path=..')))).status).toBe(400);
    const tree = await j(await fetch(api('/sources/0')));
    expect(validTree(tree.body)).toBe(true);
    expect(tree.body).toEqual([{ name: 'Recipes', cd: 'Recipes', children: [] }, { name: 'Shorts', cd: 'Shorts', children: [] }, { name: 'Weeknight ∕ Fast', cd: 'Weeknight ∕ Fast', children: [] }]);
    expect((await j(await fetch(api('/sources/0?tree=Recipes')))).body).toEqual([]);
    expect((await j(await fetch(api('/sources/0?tree=nope')))).status).toBe(404);
  });
  it('spends one unit per 50 items and reuses video details across playlists; a listing within the TTL costs nothing (MS-58)', async () => {
    const cold = createYouTubeSource({ id: 1, name: 'cold', channelId: yt.channel.id, apiKey: yt.apiKey, apiBase: yt.apiBase });
    const before = yt.units;
    await cold.listDirectory('/');
    // channels.list 1 + playlists.list 1 + playlistItems.list 1 (six items, one page) + videos.list 1 (five live ids, one batch)
    expect(yt.units - before).toBe(4);
    await cold.listDirectory('/'); await cold.listTree();
    expect(yt.units - before).toBe(4); // cached
    await cold.listDirectory('Recipes');
    expect(yt.units - before).toBe(5); // playlistItems only: every video's details are already known
    const paged = createYouTubeSource({ id: 2, name: 'paged', channelId: yt.channel.id, apiKey: yt.apiKey, apiBase: yt.apiBase });
    yt.pageSize = 2; yt.requests.length = 0;
    try {
      const entries = await paged.listDirectory('/');
      expect(entries.filter((e) => e.filename)).toHaveLength(5);
      expect(yt.requests.filter((r) => r.includes('/playlistItems?') && r.includes('pageToken=')).length).toBe(2); // 6 items in pages of 2
      expect(yt.requests.filter((r) => r.includes('/videos?')).length).toBe(1); // ids batched, not one call per page
    } finally { yt.pageSize = 50; }
    const capped = createYouTubeSource({ id: 3, name: 'capped', channelId: yt.channel.id, apiKey: yt.apiKey, apiBase: yt.apiBase, maxVideos: 2 });
    expect((await capped.listDirectory('/')).filter((e) => e.filename).map((e) => e.filename)).toEqual(['Live: Sunday bake.youtube']); // the two newest uploads, of which the private one falls away
    const byHandle = createYouTubeSource({ id: 4, name: 'handle', channelId: '@FakeChannel', apiKey: yt.apiKey, apiBase: yt.apiBase, playlists: false });
    expect((await byHandle.listDirectory('/')).map((e) => e.filename ?? e.foldername)).not.toContain('Recipes'); // playlists left out
    expect(await byHandle.listTree()).toEqual([]);
    expect(yt.requests.some((r) => r.includes('forHandle=%40FakeChannel'))).toBe(true);
  });
  it('is read-only: every capability false, mutations refused up front without asking YouTube (MS-09)', async () => {
    const list = await j(await fetch(api('/sources/')));
    expect(list.body[0].capabilities).toEqual({ upload: false, createDirectory: false, rename: false, delete: false, move: false });
    yt.requests.length = 0;
    const fd = new FormData(); fd.append('eureka__uploadFiles', new File(['x'], 'x.txt'));
    expect((await j(await fetch(api('/sources/0?path=/'), { method: 'POST', body: fd }))).status).toBe(403);
    expect((await j(await fetch(api('/sources/0?path=newdir'), { method: 'PUT' }))).status).toBe(403);
    expect((await j(await fetch(api('/sources/0?path=Pancakes.youtube&name=x.youtube'), { method: 'PUT' }))).status).toBe(403);
    expect((await j(await fetch(api('/sources/0?path=Pancakes.youtube'), { method: 'DELETE' }))).status).toBe(403);
    expect(yt.requests).toEqual([]);
  });
  it('proxies the picture at the requested width from the thumbnail host, with renditions, ETag/304, WebP, and never the key (MS-57)', async () => {
    yt.thumbnailRequests.length = 0;
    const r = await fetch(`${origin}/sources/yt/__preview/Sourdough%20starter.youtube?w=440`);
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toBe('image/jpeg'); expect(r.headers.get('etag')).toBe('"yt-vid00000001-maxres-jpeg"');
    expect(await r.text()).toBe('jpeg maxresdefault of vid00000001'); // the smallest picture at least 440 wide is the 1280 one
    expect(yt.thumbnailRequests).toEqual([{ id: 'vid00000001', name: 'maxresdefault', format: 'jpeg', withKey: false }]);
    expect((await fetch(`${origin}/sources/yt/__preview/Sourdough%20starter.youtube?w=440`, { headers: { 'if-none-match': '"yt-vid00000001-maxres-jpeg"' } })).status).toBe(304);
    expect(await (await fetch(`${origin}/sources/yt/__preview/Sourdough%20starter.youtube?w=320`)).text()).toBe('jpeg mqdefault of vid00000001');
    expect(await (await fetch(`${origin}/sources/yt/__preview/Pancakes.youtube?w=1280`)).text()).toBe('jpeg mqdefault of vid00000003'); // nothing wider: the largest there is
    const webp = await fetch(`${origin}/sources/yt/__preview/Sourdough%20starter.youtube?w=320&f=webp`);
    expect(webp.headers.get('content-type')).toBe('image/webp'); expect(webp.headers.get('etag')).toBe('"yt-vid00000001-medium-webp"'); expect(await webp.text()).toBe('webp mqdefault of vid00000001');
    const noWebp = await fetch(`${origin}/sources/yt/__preview/Sourdough%20starter.youtube?w=1280&f=webp`);
    expect(noWebp.headers.get('content-type')).toBe('image/jpeg'); expect(await noWebp.text()).toBe('jpeg maxresdefault of vid00000001'); // no WebP at that size: the JPEG then
    expect((await fetch(`${origin}/sources/yt/__preview/Live%3A%20Sunday%20bake.youtube`)).status).toBe(404); // nothing pictured
    expect((await fetch(`${origin}/sources/yt/__preview/nope.youtube`)).status).toBe(404);
    expect((await fetch(`${origin}/sources/yt/__thumb/Pancakes.youtube`)).status).toBe(404); // no text thumbnail
  });
  it('serves a pseudo-file as an Internet shortcut (with Range) and zips the chosen videos as .url files', async () => {
    const r = await fetch(`${origin}/sources/yt/Recipes/Pancakes.youtube`);
    expect(r.status).toBe(200); expect(r.headers.get('content-type')).toContain('text/plain');
    expect(await r.text()).toBe('[InternetShortcut]\r\nURL=https://www.youtube.com/watch?v=vid00000002\r\n');
    const part = await fetch(`${origin}/sources/yt/Recipes/Pancakes.youtube`, { headers: { range: 'bytes=0-17' } });
    expect(part.status).toBe(206); expect(await part.text()).toBe('[InternetShortcut]');
    expect((await fetch(`${origin}/sources/yt/Recipes/Pancakes.youtube`, { headers: { range: 'bytes=999-' } })).status).toBe(416);
    expect((await fetch(`${origin}/sources/yt/Recipes`)).status).toBe(404);
    expect((await fetch(`${origin}/sources/yt/missing.youtube`)).status).toBe(404);
    const zf = new FormData(); zf.append('cd', '/'); zf.append('cs', '0'); zf.append('zip_file[]', 'Pancakes.youtube'); zf.append('zip_file[]', 'Recipes'); zf.append('zip_file[]', 'nope.youtube');
    const z = await fetch(api('/attachments/0'), { method: 'POST', body: zf });
    expect(z.status).toBe(200); const buf = Buffer.from(await z.arrayBuffer());
    expect(buf.subarray(0, 4).toString('hex')).toBe('504b0304'); expect(buf.includes(Buffer.from('Pancakes.url'))).toBe(true); expect(buf.includes(Buffer.from('watch?v=vid00000003'))).toBe(true);
  });
  it('maps a refused key to 403, an exhausted quota to 503 and an unknown channel to 404', async () => {
    const badKey = createYouTubeSource({ id: 9, name: 'bad', channelId: yt.channel.id, apiKey: 'nope', apiBase: yt.apiBase });
    await expect(badKey.listDirectory('/')).rejects.toMatchObject({ name: 'YouTubeError', status: 403, reason: 'keyInvalid' });
    const unknown = createYouTubeSource({ id: 9, name: 'unknown', channelId: 'UCnobody', apiKey: yt.apiKey, apiBase: yt.apiBase });
    await expect(unknown.listDirectory('/')).rejects.toMatchObject({ status: 404 });
    const quota = createYouTubeSource({ id: 9, name: 'quota', channelId: yt.channel.id, apiKey: yt.apiKey, apiBase: yt.apiBase });
    yt.quotaExceeded = true;
    try {
      await expect(quota.listDirectory('/')).rejects.toMatchObject({ name: 'YouTubeError', status: 503, reason: 'quotaExceeded' });
      expect((await j(await fetch(api('/sources/0?path=/')))).status).toBe(200); // the cached listing still answers
    } finally { yt.quotaExceeded = false; }
  });
});
