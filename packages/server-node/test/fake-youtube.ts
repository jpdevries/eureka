// An in-memory YouTube Data API v3 (channels by id or handle, playlists, playlistItems, videos, all paged with
// nextPageToken and costing one unit a call) plus a thumbnail host standing in for i.ytimg.com (`/vi/{id}/{name}.jpg`
// and `/vi_webp/{id}/{name}.webp`). Every API call needs the key it was given; the thumbnail host refuses a key.
import http from 'node:http';

export interface FakeVideo { id: string; title: string; publishedAt: string; duration: string; caption: boolean; embeddable?: boolean; privacyStatus?: string; /** Which thumbnail sizes exist (`maxres` is often missing). */ sizes?: Array<'default' | 'medium' | 'high' | 'standard' | 'maxres'>; /** Hidden from videos.list, as a private or deleted video is. */ gone?: boolean }
export interface FakePlaylist { id: string; title: string; publishedAt: string; videoIds: string[] }
export interface FakeYouTube {
  origin: string; apiBase: string; apiKey: string;
  channel: { id: string; handle: string; title: string; uploads: string };
  videos: Map<string, FakeVideo>; playlists: Map<string, FakePlaylist>;
  requests: string[]; /** Quota units spent: one per list call. */ units: number; pageSize: number;
  thumbnailRequests: Array<{ id: string; name: string; format: string; withKey: boolean }>;
  /** Make every API call fail with quotaExceeded. */ quotaExceeded: boolean;
  addVideo(v: FakeVideo, playlists?: string[]): FakeVideo;
  addPlaylist(p: Omit<FakePlaylist, 'videoIds'> & { videoIds?: string[] }): FakePlaylist;
  close(): Promise<void>;
}

const SIZES = { default: [120, 90], medium: [320, 180], high: [480, 360], standard: [640, 480], maxres: [1280, 720] } as const;
const NAMES = { default: 'default', medium: 'mqdefault', high: 'hqdefault', standard: 'sddefault', maxres: 'maxresdefault' } as const;

export async function startFakeYouTube({ apiKey = 'key-1', channelId = 'UCfake000000000000000001', handle = '@fakechannel', title = 'Fake Channel' } = {}): Promise<FakeYouTube> {
  const videos = new Map<string, FakeVideo>();
  const playlists = new Map<string, FakePlaylist>();
  const uploads: FakePlaylist = { id: `UU${channelId.slice(2)}`, title: 'Uploads', publishedAt: '2020-01-01T00:00:00Z', videoIds: [] };
  const requests: string[] = [];
  const thumbnailRequests: FakeYouTube['thumbnailRequests'] = [];
  const state = { units: 0, pageSize: 50, quotaExceeded: false };
  let origin = '';

  const thumbs = (v: FakeVideo) => Object.fromEntries((v.sizes ?? ['default', 'medium', 'high']).map((k) => [k, { url: `${origin}/vi/${v.id}/${NAMES[k]}.jpg`, width: SIZES[k][0], height: SIZES[k][1] }]));
  const gerr = (res: http.ServerResponse, status: number, reason: string, message = reason) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { code: status, message, errors: [{ reason, message }] } })); };
  const paged = <T>(res: http.ServerResponse, all: T[], url: URL, cap = state.pageSize) => {
    const start = Number(url.searchParams.get('pageToken') ?? 0);
    const size = Math.min(cap, Number(url.searchParams.get('maxResults') ?? 5));
    const page = all.slice(start, start + size);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ items: page, pageInfo: { totalResults: all.length, resultsPerPage: size }, ...(start + size < all.length ? { nextPageToken: String(start + size) } : {}) }));
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    requests.push(`${req.method} ${url.pathname}${url.search}`);
    const th = /^\/(vi|vi_webp)\/([^/]+)\/([a-z]+)\.(jpg|webp)$/.exec(url.pathname);
    if (th) {
      const format = th[4] === 'webp' ? 'webp' : 'jpeg';
      thumbnailRequests.push({ id: th[2]!, name: th[3]!, format, withKey: url.searchParams.has('key') || req.headers.authorization !== undefined });
      const v = videos.get(th[2]!);
      const size = (Object.entries(NAMES) as Array<[keyof typeof NAMES, string]>).find(([, n]) => n === th[3])?.[0];
      if (!v || !size || !(v.sizes ?? ['default', 'medium', 'high']).includes(size) || (format === 'webp' && size === 'maxres')) { res.writeHead(404); return res.end(); } // no WebP of the largest size, as happens
      const img = Buffer.from(`${format} ${th[3]} of ${v.id}`);
      res.writeHead(200, { 'content-type': `image/${format}`, 'content-length': img.length }); return res.end(img);
    }
    if (!url.pathname.startsWith('/youtube/v3/')) return gerr(res, 404, 'notFound');
    if (url.searchParams.get('key') !== apiKey) return gerr(res, 400, 'keyInvalid', 'API key not valid. Please pass a valid API key.');
    state.units++;
    if (state.quotaExceeded) return gerr(res, 403, 'quotaExceeded', 'The request cannot be completed because you have exceeded your quota.');
    const resource = url.pathname.slice('/youtube/v3/'.length);
    if (resource === 'channels') {
      const id = url.searchParams.get('id'), forHandle = url.searchParams.get('forHandle');
      const ok = id === channelId || (forHandle && forHandle.toLowerCase() === handle.toLowerCase());
      return paged(res, ok ? [{ id: channelId, snippet: { title }, contentDetails: { relatedPlaylists: { uploads: uploads.id } } }] : [], url);
    }
    if (resource === 'playlists') {
      if (url.searchParams.get('channelId') !== channelId) return paged(res, [], url);
      return paged(res, [...playlists.values()].map((p) => ({ id: p.id, snippet: { title: p.title, publishedAt: p.publishedAt, channelId }, contentDetails: { itemCount: p.videoIds.length } })), url);
    }
    if (resource === 'playlistItems') {
      const pl = url.searchParams.get('playlistId') === uploads.id ? uploads : playlists.get(url.searchParams.get('playlistId') ?? '');
      if (!pl) return gerr(res, 404, 'playlistNotFound', 'The playlist identified with the request\'s playlistId parameter cannot be found.');
      return paged(res, pl.videoIds.map((id, i) => { const v = videos.get(id); return { snippet: { title: v?.gone ? 'Private video' : v?.title ?? id, publishedAt: pl.publishedAt, position: i, resourceId: { kind: 'youtube#video', videoId: id } }, contentDetails: { videoId: id, ...(v && !v.gone ? { videoPublishedAt: v.publishedAt } : {}) } }; }), url);
    }
    if (resource === 'videos') {
      const ids = (url.searchParams.get('id') ?? '').split(',').filter(Boolean);
      if (ids.length > 50) return gerr(res, 400, 'badRequest', 'No more than 50 ids');
      return paged(res, ids.flatMap((id) => { const v = videos.get(id); return v && !v.gone ? [{ id, snippet: { title: v.title, channelId, channelTitle: title, publishedAt: v.publishedAt, thumbnails: thumbs(v) }, contentDetails: { duration: v.duration, caption: v.caption ? 'true' : 'false' }, status: { embeddable: v.embeddable ?? true, privacyStatus: v.privacyStatus ?? 'public' } }] : []; }), url, 50); // videos.list answers every id at once
    }
    gerr(res, 404, 'notFound', `no route ${resource}`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return {
    origin, apiBase: `${origin}/youtube/v3`, apiKey, channel: { id: channelId, handle, title, uploads: uploads.id }, videos, playlists, requests, thumbnailRequests,
    get units() { return state.units; }, get pageSize() { return state.pageSize; }, set pageSize(v) { state.pageSize = v; }, get quotaExceeded() { return state.quotaExceeded; }, set quotaExceeded(v) { state.quotaExceeded = v; },
    addVideo(v, inPlaylists = []) { videos.set(v.id, v); uploads.videoIds.unshift(v.id); for (const p of inPlaylists) playlists.get(p)?.videoIds.push(v.id); return v; },
    addPlaylist(p) { const pl = { ...p, videoIds: p.videoIds ?? [] }; playlists.set(pl.id, pl); return pl; },
    close: () => new Promise<void>((r, j) => server.close((e) => (e ? j(e) : r())))
  };
}
