// A read-only media source over a YouTube channel (spec 11 §4.2, MS-57..MS-59). Nothing here has bytes of its own:
// every video is a `.youtube` pseudo-file whose `absoluteURL` is its watch page, the way Drive lists a `.gdoc`
// (MS-52); playlists are folders and the channel's uploads sit at the root. Pictures come from i.ytimg.com through
// the preview route, so the page never talks to Google until the user opens a video. The API key stays here.
import { Readable } from 'node:stream';
import { ZipFile } from 'yazl';
import { encodePathForURL, normalizePath, joinPath, parentPath, basename } from '@markuptips/eureka-core';
import type { Entry, Source, TreeNode } from '@markuptips/eureka-core';
import { READ_ONLY } from '@markuptips/eureka-core';
import { DEFAULT_TREE_DEPTH, PathError, clampDepth, type MediaSource, type PreviewResult } from './fs-source.js';
import { sanitizeFilename } from './multipart.js';
import { YouTubeClient, type ThumbnailSet, type YouTubeChannel, type YouTubeClientOptions, type YouTubeVideo } from './youtube/client.js';

export interface YouTubeSourceOptions {
  id: Source['id'];
  name: string;
  /** The channel: its id (`UC…`) or its handle (`@name`). Resolved once, on the first request. */
  channelId: string;
  /** A YouTube Data API v3 key with the API enabled; it is sent to googleapis.com only, never to the client. */
  apiKey: string;
  urlPrefix?: string;
  /** How long listings are reused, in ms (default 900 000, fifteen minutes): a channel changes rarely and the quota is a daily budget (MS-58). */
  cacheTtl?: number;
  /** The most videos one directory lists (default 5 000); the rest of a longer playlist is not shown (MS-58). */
  maxVideos?: number;
  /** Leave out the channel's playlists: the root holds the uploads alone. */
  playlists?: boolean;
  /** The extension the pseudo-files carry (default `.youtube`). */
  extension?: string;
  fetch?: typeof fetch;
  apiBase?: string;
}

/** What a `.youtube` entry carries beyond the common fields (MS-59). */
export interface YouTubeEntryDetails {
  videoId: string;
  channelId: string;
  channelTitle: string;
  /** The playlist the entry was listed through; absent at the root. */
  playlistId?: string;
  /** The uploader provided captions (automatic ones do not count). */
  captions: boolean;
  /** The uploader allows playback outside youtube.com; a host that embeds checks it. */
  embeddable: boolean;
  /** The privacy-enhanced player page for an `<iframe>`, which sets no cookies until the viewer plays. */
  embedUrl: string;
}
export type YouTubeEntry = Entry & { filename: string; title: string; duration: number; youtube: YouTubeEntryDetails };

/** One listed video as the path model sees it. */
interface VideoNode { video: YouTubeVideo; displayName: string; playlistId?: string }
interface Folder { id: string; displayName: string; publishedAt: string }

const WATCH = 'https://www.youtube.com/watch?v=';
const EMBED = 'https://www.youtube-nocookie.com/embed/';
/** YouTube allows `/` in titles; the path model cannot. U+2215 DIVISION SLASH stands in, as for Drive (MS-50). */
const SLASH = '∕';
/** The 16:9 sizes, by their long edge; `high` and `standard` letterbox a 4:3 frame and are never offered. */
const WIDE: Array<keyof ThumbnailSet> = ['medium', 'maxres'];

export function createYouTubeSource(opts: YouTubeSourceOptions): MediaSource {
  const clientOpts: YouTubeClientOptions = { apiKey: opts.apiKey, ...(opts.fetch ? { fetch: opts.fetch } : {}), ...(opts.apiBase ? { apiBase: opts.apiBase } : {}) };
  const client = new YouTubeClient(clientOpts);
  const urlPrefix = (opts.urlPrefix ?? `/sources/${encodeURIComponent(opts.name)}`).replace(/\/+$/, '');
  const ttl = opts.cacheTtl ?? 900_000;
  const maxVideos = opts.maxVideos ?? 5000;
  const ext = opts.extension ?? '.youtube';
  const withPlaylists = opts.playlists ?? true;

  let channel: { at: number; value: YouTubeChannel } | undefined;
  let folders: { at: number; value: Folder[] } | undefined;
  const listings = new Map<string, { at: number; nodes: VideoNode[] }>(); // by directory path
  const details = new Map<string, { at: number; video: YouTubeVideo | null }>(); // by video id, shared across playlists; null remembers a private or deleted one (MS-58)
  const fresh = (at: number) => Date.now() - at < ttl;

  const urlFor = (rel: string) => `${urlPrefix}/${encodePathForURL(rel)}`;
  function cleanPath(p: string): string {
    const rel = normalizePath(decodeURIComponentSafe(p));
    if (rel.split('/').some((seg) => seg === '..' || seg === '.')) throw new PathError('path escapes the source', 400);
    return rel;
  }
  const displayOf = (title: string): string => sanitizeFilename(title.replace(/\//g, SLASH));
  const suffixed = (name: string, n: number): string => { const i = name.lastIndexOf('.'); return i > 0 ? `${name.slice(0, i)} (${n})${name.slice(i)}` : `${name} (${n})`; };
  /** Make display names unique and deterministic within one directory (MS-40): duplicates keep listing order and get ` (2)`, ` (3)`. */
  function dedupe<T extends { displayName: string }>(items: T[]): T[] {
    const seen = new Map<string, number>();
    for (const it of items) { const n = (seen.get(it.displayName) ?? 0) + 1; seen.set(it.displayName, n); if (n > 1) it.displayName = suffixed(it.displayName, n); }
    return items;
  }
  const byName = <T extends { displayName: string }>(a: T, b: T) => (a.displayName < b.displayName ? -1 : a.displayName > b.displayName ? 1 : 0);

  async function theChannel(): Promise<YouTubeChannel> {
    if (channel && fresh(channel.at)) return channel.value;
    const value = await client.channel(opts.channelId);
    if (!value) throw new PathError(`no such YouTube channel: ${opts.channelId}`, 404);
    channel = { at: Date.now(), value };
    return value;
  }
  async function theFolders(): Promise<Folder[]> {
    if (!withPlaylists) return [];
    if (folders && fresh(folders.at)) return folders.value;
    const ch = await theChannel();
    const value = dedupe((await client.playlists(ch.id)).map((p) => ({ id: p.id, displayName: displayOf(p.title), publishedAt: p.publishedAt }))).sort(byName);
    folders = { at: Date.now(), value };
    return value;
  }

  /** The videos of a playlist with their details: one unit per 50 items plus one per 50 ids not already known (MS-58). */
  async function videosOf(playlistId: string, inPlaylist: boolean): Promise<VideoNode[]> {
    const items = await client.playlistItems(playlistId, maxVideos);
    const missing = [...new Set(items.map((i) => i.videoId))].filter((id) => { const hit = details.get(id); return !hit || !fresh(hit.at); });
    for (let i = 0; i < missing.length; i += 200) { // four batches of 50 in flight
      const batches: string[][] = []; for (let j = i; j < Math.min(i + 200, missing.length); j += 50) batches.push(missing.slice(j, j + 50));
      const at = Date.now();
      for (const found of await Promise.all(batches.map((b) => client.videos(b)))) for (const v of found) details.set(v.id, { at, video: v });
      for (const id of missing.slice(i, i + 200)) if (!details.get(id) || details.get(id)!.at !== at) details.set(id, { at, video: null }); // asked and not answered: private or deleted
    }
    const nodes: VideoNode[] = [];
    for (const it of items) {
      const v = details.get(it.videoId)?.video; if (!v) continue; // private or deleted: no details, not shown
      nodes.push({ video: v, displayName: displayOf(v.title) + ext, ...(inPlaylist ? { playlistId } : {}) });
    }
    return dedupe(nodes).sort(byName);
  }

  async function nodesOf(dirRel: string): Promise<{ folders: Folder[]; videos: VideoNode[] }> {
    if (dirRel === '/') {
      const hit = listings.get('/');
      const fs = await theFolders();
      if (hit && fresh(hit.at)) return { folders: fs, videos: hit.nodes };
      const ch = await theChannel();
      const nodes = await videosOf(ch.uploadsPlaylistId, false);
      listings.set('/', { at: Date.now(), nodes });
      return { folders: fs, videos: nodes };
    }
    if (dirRel.includes('/')) throw new PathError(`no such directory: ${dirRel}`, 404); // playlists hold no folders
    const folder = (await theFolders()).find((f) => f.displayName === dirRel);
    if (!folder) throw new PathError(`no such directory: ${dirRel}`, 404);
    const hit = listings.get(dirRel);
    if (hit && fresh(hit.at)) return { folders: [], videos: hit.nodes };
    const nodes = await videosOf(folder.id, true);
    listings.set(dirRel, { at: Date.now(), nodes });
    return { folders: [], videos: nodes };
  }

  /** The 16:9 pictures YouTube has for a video, smallest first. */
  const wideThumbs = (v: YouTubeVideo) => WIDE.flatMap((k) => (v.thumbnails[k] ? [{ key: k, ...v.thumbnails[k]! }] : [])).sort((a, b) => a.width - b.width);

  function entryFor(node: VideoNode, dirRel: string): YouTubeEntry {
    const rel = joinPath(dirRel, node.displayName);
    const v = node.video;
    const published = Date.parse(v.publishedAt) || 0;
    const thumbs = wideThumbs(v);
    const largest = thumbs[thumbs.length - 1];
    const e: YouTubeEntry = {
      directory: dirRel, path: rel, filename: node.displayName, absoluteURL: `${WATCH}${encodeURIComponent(v.id)}`,
      editedOn: published, fileSize: 0, ...(published ? { createdOn: published } : {}),
      ...(largest ? { dimensions: [largest.width, largest.height] as [number, number] } : {}),
      title: v.title, duration: v.duration,
      youtube: { videoId: v.id, channelId: v.channelId, channelTitle: v.channelTitle, ...(node.playlistId ? { playlistId: node.playlistId } : {}), captions: v.captions, embeddable: v.embeddable, embedUrl: `${EMBED}${encodeURIComponent(v.id)}` }
    };
    if (thumbs.length) { // the picture through the preview route, at each width YouTube has (02 HTML-66a)
      e.absolutePreviewURL = `${urlPrefix}/__preview/${encodePathForURL(rel)}`;
      e.renditions = thumbs.map((t) => ({ url: `${urlPrefix}/__preview/${encodePathForURL(rel)}?w=${t.width}&f=jpeg`, width: t.width, height: t.height, type: 'image/jpeg' }));
    }
    return e;
  }
  const folderEntry = (f: Folder): Entry => { const t = Date.parse(f.publishedAt) || 0; return { directory: f.displayName, path: f.displayName, foldername: f.displayName, absoluteURL: urlFor(f.displayName), editedOn: t, fileSize: 0, ...(t ? { createdOn: t } : {}) }; };

  async function listDirectory(dir: string): Promise<Entry[]> {
    const rel = cleanPath(dir);
    const { folders: fs, videos } = await nodesOf(rel);
    return [...fs.map(folderEntry), ...videos.map((n) => entryFor(n, rel))].sort((a, b) => { const an = a.filename ?? a.foldername ?? '', bn = b.filename ?? b.foldername ?? ''; return an < bn ? -1 : an > bn ? 1 : 0; });
  }

  async function listTree(cd = '/', depth = DEFAULT_TREE_DEPTH): Promise<TreeNode[]> {
    const rel = cleanPath(cd);
    if (clampDepth(depth) < 1) return [];
    if (rel === '/') return (await theFolders()).map((f) => ({ name: f.displayName, cd: f.displayName, children: [] })); // a playlist holds no folders
    if (!(await theFolders()).some((f) => f.displayName === rel)) throw new PathError(`no such directory: ${rel}`, 404);
    return [];
  }

  async function resolveVideo(rel: string): Promise<VideoNode> {
    const dir = parentPath(rel), name = basename(rel);
    const { videos } = await nodesOf(dir);
    const node = videos.find((n) => n.displayName === name);
    if (!node) throw new PathError(`no such file: ${rel}`, 404);
    return node;
  }
  /** A `.url` Internet shortcut: what a video becomes on disk, for `open` and the zip (MS-84 names the format). */
  const shortcut = (v: YouTubeVideo) => Buffer.from(`[InternetShortcut]\r\nURL=${WATCH}${encodeURIComponent(v.id)}\r\n`);
  const readOnly = (): never => { throw new PathError(`${opts.name} is read-only`, 403); };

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
      const zip = new ZipFile();
      for (const n of filenames) {
        let node: VideoNode; try { node = await resolveVideo(joinPath(rel, sanitizeFilename(n))); } catch { continue; }
        const stem = basename(n).endsWith(ext) ? basename(n).slice(0, -ext.length) : basename(n);
        zip.addBuffer(shortcut(node.video), `${stem}.url`, { compress: false }); // a few dozen bytes: stored, so the URL reads in the archive
      }
      zip.end();
      return zip.outputStream as unknown as Readable;
    },
    async open(p, range) {
      let node: VideoNode; try { node = await resolveVideo(cleanPath(p)); } catch (err) { if (err instanceof PathError) return null; throw err; }
      const buf = shortcut(node.video);
      if (range) {
        const start = range.start, end = Math.min(range.end ?? buf.length - 1, buf.length - 1);
        if (start >= buf.length) return { stream: Readable.from([]), size: buf.length, contentType: 'text/plain; charset=utf-8', start, end: start - 1 };
        return { stream: Readable.from([buf.subarray(start, end + 1)]), size: buf.length, contentType: 'text/plain; charset=utf-8', start, end };
      }
      return { stream: Readable.from([buf]), size: buf.length, contentType: 'text/plain; charset=utf-8' };
    },
    async preview(p, { width, format = 'jpeg', ifNoneMatch }): Promise<PreviewResult | null> {
      let node: VideoNode; try { node = await resolveVideo(cleanPath(p)); } catch { return null; }
      const thumbs = wideThumbs(node.video);
      if (!thumbs.length) return null;
      const pick = thumbs.find((t) => t.width >= width) ?? thumbs[thumbs.length - 1]!; // the smallest picture at least as wide, else the largest
      const fmt = format === 'webp' ? 'webp' : 'jpeg'; // YouTube serves JPEG and WebP; PNG is not offered
      const etag = `"yt-${node.video.id}-${pick.key}-${fmt}"`; // a video's thumbnail is replaced with its id staying: a new upload, not a new picture
      if (ifNoneMatch && ifNoneMatch === etag) return { etag, notModified: true };
      const url = fmt === 'webp' ? pick.url.replace('/vi/', '/vi_webp/').replace(/\.jpg(\?|$)/, '.webp$1') : pick.url;
      let res = await client.thumbnail(url);
      if (!res && fmt === 'webp') res = await client.thumbnail(pick.url); // no WebP of this size: the JPEG then
      if (!res) return null;
      const len = res.headers.get('content-length');
      return { etag, stream: res.body ? Readable.fromWeb(res.body as import('node:stream/web').ReadableStream) : Readable.from([]), contentType: res.headers.get('content-type') ?? `image/${fmt}`, ...(len ? { size: Number(len) } : {}) };
    }
  };
  return source;
}

function decodeURIComponentSafe(s: string): string { try { return decodeURIComponent(s); } catch { return s; } }
