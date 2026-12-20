// The slice of the YouTube Data API v3 a read-only media source needs (11 MS-57..MS-59), over fetch with an API key.
// Every list call below costs one quota unit whatever its page size, so the client always asks for 50 at a time.
// Thumbnails live on i.ytimg.com and cost no quota; the key never goes there.

export interface YouTubeThumbnail { url: string; width: number; height: number }
/** The sizes YouTube publishes: `default` 120×90, `medium` 320×180, `high` 480×360, `standard` 640×480, `maxres` 1280×720. Only `medium` and `maxres` are 16:9; the others letterbox. */
export type ThumbnailSet = Partial<Record<'default' | 'medium' | 'high' | 'standard' | 'maxres', YouTubeThumbnail>>;

export interface YouTubeChannel { id: string; title: string; uploadsPlaylistId: string }
export interface YouTubePlaylist { id: string; title: string; publishedAt: string; itemCount: number }
export interface YouTubePlaylistItem { videoId: string; title: string; /** When the video was added to the playlist. */ addedAt: string; position: number }
export interface YouTubeVideo {
  id: string; title: string; channelId: string; channelTitle: string; publishedAt: string;
  /** Seconds, from the ISO 8601 `contentDetails.duration` (PT1H2M3S); 0 for a live stream with no end. */
  duration: number;
  /** `contentDetails.caption`: the uploader provided captions (automatic ones do not count). */
  captions: boolean;
  /** `status.embeddable`: the uploader allows playback outside youtube.com. */
  embeddable: boolean;
  privacyStatus: 'public' | 'unlisted' | 'private' | string;
  thumbnails: ThumbnailSet;
}

export interface YouTubeClientOptions {
  apiKey: string;
  /** API base, injected for tests (default `https://www.googleapis.com/youtube/v3`). */
  apiBase?: string;
  fetch?: typeof fetch;
}

export class YouTubeError extends Error {
  constructor(message: string, public readonly status: number, public readonly reason?: string) { super(message); this.name = 'YouTubeError'; }
}

const PAGE = '50';

/** `PT1H2M3S` → seconds. Days appear for very long uploads (`P1DT2H`). */
export function parseDuration(iso: string | undefined): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? '');
  if (!m) return 0;
  return (Number(m[1] ?? 0) * 86400) + (Number(m[2] ?? 0) * 3600) + (Number(m[3] ?? 0) * 60) + Number(m[4] ?? 0);
}

export class YouTubeClient {
  private readonly api: string;
  private readonly f: typeof fetch;
  /** List calls made, each one quota unit; tests and hosts read it to see what a listing cost. */
  units = 0;
  constructor(private readonly opts: YouTubeClientOptions) {
    this.api = (opts.apiBase ?? 'https://www.googleapis.com/youtube/v3').replace(/\/$/, '');
    this.f = opts.fetch ?? fetch;
  }

  private async list<T>(resource: string, params: Record<string, string>): Promise<{ items: T[]; nextPageToken?: string }> {
    const url = `${this.api}/${resource}?${new URLSearchParams({ ...params, key: this.opts.apiKey })}`;
    this.units++;
    const res = await this.f(url, { headers: { accept: 'application/json', 'accept-encoding': 'identity' } });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      let reason: string | undefined, message = '';
      try { const j = JSON.parse(text) as { error?: { message?: string; errors?: Array<{ reason?: string }>; status?: string } }; reason = j.error?.errors?.[0]?.reason ?? j.error?.status; message = j.error?.message ?? ''; } catch { /* not JSON */ }
      // the quota is a per-day budget, not a credential problem: 503 tells the client to come back, 403 stays for a refused key
      const status = res.status === 404 ? 404
        : reason === 'quotaExceeded' || reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded' || res.status === 429 ? 503
        : res.status === 401 || res.status === 403 || reason === 'keyInvalid' ? 403
        : res.status >= 500 ? 502 : res.status === 400 ? 400 : 502;
      throw new YouTubeError(`YouTube ${resource}: ${res.status} ${reason ?? ''} ${message}`.trim(), status, reason);
    }
    return (await res.json()) as { items: T[]; nextPageToken?: string };
  }

  /** Every page of a list, in order, up to `max` items; one unit per page of 50. */
  private async pages<T>(resource: string, params: Record<string, string>, max: number): Promise<T[]> {
    const out: T[] = [];
    let pageToken: string | undefined;
    do {
      const page = await this.list<T>(resource, { ...params, maxResults: PAGE, ...(pageToken ? { pageToken } : {}) });
      out.push(...page.items);
      pageToken = page.nextPageToken;
    } while (pageToken && out.length < max);
    return out.slice(0, max);
  }

  /** The channel by id (`UC…`) or by handle (`@name`): its title and the playlist that holds every upload. */
  async channel(idOrHandle: string): Promise<YouTubeChannel | null> {
    type C = { id: string; snippet?: { title?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } } };
    const params: Record<string, string> = idOrHandle.startsWith('@') ? { forHandle: idOrHandle } : { id: idOrHandle };
    const { items } = await this.list<C>('channels', { part: 'snippet,contentDetails', ...params });
    const c = items?.[0];
    if (!c?.contentDetails?.relatedPlaylists?.uploads) return null;
    return { id: c.id, title: c.snippet?.title ?? c.id, uploadsPlaylistId: c.contentDetails.relatedPlaylists.uploads };
  }

  /** The channel's public playlists, every page. */
  async playlists(channelId: string, max = 1000): Promise<YouTubePlaylist[]> {
    type P = { id: string; snippet?: { title?: string; publishedAt?: string }; contentDetails?: { itemCount?: number } };
    const items = await this.pages<P>('playlists', { part: 'snippet,contentDetails', channelId }, max);
    return items.map((p) => ({ id: p.id, title: p.snippet?.title ?? p.id, publishedAt: p.snippet?.publishedAt ?? '', itemCount: p.contentDetails?.itemCount ?? 0 }));
  }

  /** The videos of a playlist in playlist order, every page up to `max`; deleted and private videos still appear here and fall away in `videos()`. */
  async playlistItems(playlistId: string, max: number): Promise<YouTubePlaylistItem[]> {
    type I = { snippet?: { title?: string; publishedAt?: string; position?: number; resourceId?: { videoId?: string } }; contentDetails?: { videoId?: string } };
    const items = await this.pages<I>('playlistItems', { part: 'snippet,contentDetails', playlistId }, max);
    return items.flatMap((i) => { const videoId = i.contentDetails?.videoId ?? i.snippet?.resourceId?.videoId; return videoId ? [{ videoId, title: i.snippet?.title ?? '', addedAt: i.snippet?.publishedAt ?? '', position: i.snippet?.position ?? 0 }] : []; });
  }

  /** Details of up to 50 videos in one unit: duration, captions, embeddability, the thumbnail set. A private or deleted id returns nothing. */
  async videos(ids: string[]): Promise<YouTubeVideo[]> {
    if (!ids.length) return [];
    type V = { id: string; snippet?: { title?: string; channelId?: string; channelTitle?: string; publishedAt?: string; thumbnails?: ThumbnailSet }; contentDetails?: { duration?: string; caption?: string }; status?: { embeddable?: boolean; privacyStatus?: string } };
    const out: YouTubeVideo[] = [];
    for (let i = 0; i < ids.length; i += 50) {
      const { items } = await this.list<V>('videos', { part: 'snippet,contentDetails,status', id: ids.slice(i, i + 50).join(',') });
      for (const v of items ?? []) out.push({
        id: v.id, title: v.snippet?.title ?? v.id, channelId: v.snippet?.channelId ?? '', channelTitle: v.snippet?.channelTitle ?? '', publishedAt: v.snippet?.publishedAt ?? '',
        duration: parseDuration(v.contentDetails?.duration), captions: v.contentDetails?.caption === 'true', embeddable: v.status?.embeddable !== false, privacyStatus: v.status?.privacyStatus ?? 'public',
        thumbnails: v.snippet?.thumbnails ?? {}
      });
    }
    return out;
  }

  /** A thumbnail by its URL (i.ytimg.com, no key, no quota); null when YouTube has no picture at that size. */
  async thumbnail(url: string): Promise<Response | null> {
    const res = await this.f(url, { headers: { 'accept-encoding': 'identity' } });
    if (res.status === 404 || res.status === 403 || res.status === 410) { await res.body?.cancel(); return null; }
    if (!res.ok) { await res.body?.cancel(); throw new YouTubeError(`YouTube thumbnail: ${res.status}`, 502); }
    return res;
  }
}
