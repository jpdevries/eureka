// Move and copy over the filesystem driver through the API (11 MS-06a), and caption sidecars travelling with their
// video on move, copy and rename (MS-06b).
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createFilesystemSource, startServer, transferItem, renameItem } from '../src/index.js';

let root: string, origin: string, close: () => Promise<void>;
const api = (p: string) => `${origin}/media${p}`;
const j = async (r: Response) => ({ status: r.status, body: await r.json() });
const put = (q: string) => fetch(api(`/sources/0?${q}`), { method: 'PUT' });
const exists = (p: string) => fs.access(path.join(root, p)).then(() => true, () => false);
const names = (body: Array<{ filename?: string; foldername?: string }>) => body.map((e) => e.filename ?? e.foldername);

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'eureka-move-'));
  for (const d of ['a/b/c', 'uploads', 'video', 'other']) await fs.mkdir(path.join(root, d), { recursive: true });
  await fs.writeFile(path.join(root, 'a/one.txt'), 'one');
  await fs.writeFile(path.join(root, 'a/b/two.txt'), 'two');
  await fs.writeFile(path.join(root, 'a/b/c/three.txt'), 'three');
  await fs.writeFile(path.join(root, 'uploads/one.txt'), 'taken');
  for (const f of ['clip.mp4', 'clip.en.vtt', 'clip.nl.captions.vtt', 'notes.vtt']) await fs.writeFile(path.join(root, 'video', f), f);
  const sources = [createFilesystemSource({ id: 0, name: 'fs', root }), createFilesystemSource({ id: 1, name: 'ro', root, capabilities: { move: false } })];
  const started = await startServer({ sources, port: 0 });
  origin = `http://127.0.0.1:${started.port}`; close = started.close;
});
afterEach(async () => { await close(); await fs.rm(root, { recursive: true, force: true }); });

describe('move and copy (11 MS-06a)', () => {
  it('moves a file and returns the listing of the directory it left', async () => {
    const r = await j(await put('path=a%2Fone.txt&to=other'));
    expect(r.status).toBe(200);
    expect(names(r.body)).toEqual(['b']);
    expect(await exists('other/one.txt')).toBe(true);
    expect(await exists('a/one.txt')).toBe(false);
  });
  it('moves a folder with everything in it, and copies one recursively, leaving the original', async () => {
    expect((await put('path=a%2Fb&to=other')).status).toBe(200);
    expect(await exists('other/b/c/three.txt')).toBe(true);
    expect(await exists('a/b')).toBe(false);
    const copied = await j(await put('path=other%2Fb&to=%2F&copy=true'));
    expect(copied.status).toBe(200);
    expect(names(copied.body)).toEqual(['b']); // the listing of other, unchanged
    expect(await fs.readFile(path.join(root, 'b/c/three.txt'), 'utf8')).toBe('three');
    expect(await exists('other/b/two.txt')).toBe(true);
  });
  it('refuses a name the destination holds with 409 and overwrites nothing', async () => {
    const r = await j(await put('path=a%2Fone.txt&to=uploads'));
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/one\.txt already exists/);
    expect(await fs.readFile(path.join(root, 'uploads/one.txt'), 'utf8')).toBe('taken');
    expect(await exists('a/one.txt')).toBe(true);
    expect((await put('path=a%2Fone.txt&to=a&copy=true')).status).toBe(409); // a copy into its own folder: the name is taken
  });
  it('refuses a folder into itself or below itself, a move to where it is, and the root, with 400', async () => {
    expect((await put('path=a&to=a')).status).toBe(400);
    expect((await put('path=a&to=a%2Fb%2Fc')).status).toBe(400);
    expect((await put('path=a&to=a%2Fb&copy=true')).status).toBe(400);
    expect((await put('path=a%2Fone.txt&to=a')).status).toBe(400);
    expect((await put('path=%2F&to=other')).status).toBe(400);
    expect((await put('path=a%2Fone.txt&to=other&name=x.txt')).status).toBe(400); // name and to together
    expect((await put('path=..%2Fescape&to=other')).status).toBe(400); // MS-01
    expect(await exists('a/b/c/three.txt')).toBe(true);
  });
  it('answers 404 for a missing item or a destination that is not a folder', async () => {
    expect((await put('path=a%2Fnope.txt&to=other')).status).toBe(404);
    expect((await put('path=a%2Fone.txt&to=missing')).status).toBe(404);
    expect((await put('path=a%2Fone.txt&to=a%2Fb%2Ftwo.txt')).status).toBe(404);
  });
  it('lists the move capability and refuses with 403 where it is off (01 CON-04, 11 MS-09)', async () => {
    const sources = await j(await fetch(api('/sources/')));
    expect(sources.body[1].capabilities).toEqual({ move: false });
    const r = await fetch(api('/sources/1?path=a%2Fone.txt&to=other'), { method: 'PUT' });
    expect(r.status).toBe(403);
    expect(await exists('a/one.txt')).toBe(true);
  });
});

describe('caption sidecars travel with their video (11 MS-06b)', () => {
  it('moving a video takes its paired sidecars and leaves unpaired WebVTT behind', async () => {
    const r = await j(await put('path=video%2Fclip.mp4&to=other'));
    expect(r.status).toBe(200);
    expect(names(r.body)).toEqual(['notes.vtt']);
    const there = await j(await fetch(api('/sources/0?path=other')));
    expect(names(there.body)).toEqual(['clip.en.vtt', 'clip.mp4', 'clip.nl.captions.vtt']);
    expect(there.body.find((e: { filename?: string }) => e.filename === 'clip.mp4').tracks).toHaveLength(2);
  });
  it('copying a video copies its sidecars and keeps the originals paired', async () => {
    const r = await j(await put('path=video%2Fclip.mp4&to=other&copy=true'));
    expect(r.status).toBe(200);
    expect(names(r.body)).toEqual(['clip.en.vtt', 'clip.mp4', 'clip.nl.captions.vtt', 'notes.vtt']);
    expect(await exists('other/clip.nl.captions.vtt')).toBe(true);
  });
  it('a clash with any sidecar name refuses the whole move before anything moves', async () => {
    await fs.writeFile(path.join(root, 'other/clip.en.vtt'), 'mine');
    expect((await put('path=video%2Fclip.mp4&to=other')).status).toBe(409);
    expect(await exists('video/clip.mp4')).toBe(true);
    expect(await exists('other/clip.mp4')).toBe(false);
  });
  it('on a move, a sidecar another video still uses stays with that video', async () => {
    await fs.writeFile(path.join(root, 'video/clip.webm'), 'webm');
    const source = createFilesystemSource({ id: 0, name: 'fs', root });
    const left = await transferItem(source, 'video/clip.webm', 'other');
    expect(names(left)).toEqual(['clip.en.vtt', 'clip.mp4', 'clip.nl.captions.vtt', 'notes.vtt']);
    expect(await exists('other/clip.webm')).toBe(true);
    expect(await exists('other/clip.en.vtt')).toBe(false);
  });
  it('renaming a video renames the sidecars paired with it to the new stem', async () => {
    const r = await j(await put('path=video%2Fclip.mp4&name=talk.mp4'));
    expect(r.status).toBe(200);
    expect(names(r.body)).toEqual(['notes.vtt', 'talk.en.vtt', 'talk.mp4', 'talk.nl.captions.vtt']);
    expect(r.body.find((e: { filename?: string }) => e.filename === 'talk.mp4').tracks).toHaveLength(2);
    const source = createFilesystemSource({ id: 0, name: 'fs', root });
    await fs.writeFile(path.join(root, 'video/movie.en.vtt'), 'taken');
    await expect(renameItem(source, 'video/talk.mp4', 'movie.mp4')).rejects.toMatchObject({ status: 409 });
    expect(await exists('video/talk.mp4')).toBe(true);
    const plain = await renameItem(source, 'video/talk.mp4', 'talk.txt'); // no longer a video: the sidecars stay as they are
    expect(names(plain)).toContain('talk.en.vtt');
  });
});
