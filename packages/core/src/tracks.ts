// Caption sidecars (11 MS-04c, 02 HTML-66g): WebVTT files that share a video's stem become the video's text tracks.
// One pure function every driver runs over its listings, so the filesystem, S3, WebDAV and Drive sources pair alike,
// plus the naming the renderer and the display record need (labels in the viewer's locale, cross-origin tracks).
import { mediaKind } from './format.js';
import type { Entry, Track, TrackKind } from './types.js';

/** `{kind}` words a sidecar name may carry, and what they mean; `cc` and `sdh` are the common spellings of captions. */
const KIND_WORDS: Readonly<Record<string, TrackKind>> = { captions: 'captions', cc: 'captions', sdh: 'captions', subtitles: 'subtitles', descriptions: 'descriptions', chapters: 'chapters' };

const displayNames = new Map<string, Intl.DisplayNames | null>();
function names(locale: string): Intl.DisplayNames | null {
  let d = displayNames.get(locale);
  if (d === undefined) {
    try { d = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([locale, 'en'], { type: 'language', fallback: 'none' }) : null; } catch { d = null; }
    displayNames.set(locale, d);
  }
  return d;
}

/** The language a BCP 47 tag names, in `locale` ("English", "Flemish"), or undefined for a tag nothing can name. */
export function languageName(tag: string | undefined, locale: string): string | undefined {
  if (!tag) return undefined;
  try { return names(locale)?.of(tag) ?? undefined; } catch { return undefined; }
}

/** A `{lang}` segment: a well-formed tag with a two- or three-letter language that Intl can name, so `final` or `old` stay words. */
export function parseTrackLanguage(seg: string): string | null {
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{1,8})*$/i.test(seg)) return null;
  let tag: string;
  try { tag = Intl.getCanonicalLocales(seg)[0] ?? ''; } catch { return null; }
  if (!tag) return null;
  const d = names('en');
  if (d && !languageName(tag, 'en')) return null; // without Intl.DisplayNames the syntax check has to do
  return tag;
}

/** The qualifiers after a stem (`en`, `captions`, `en.captions`), or null when they are not a track's. */
function parseQualifiers(rest: string[]): { kind: TrackKind; srclang?: string } | null {
  if (rest.length === 0) return { kind: 'subtitles' };
  if (rest.length > 2) return null;
  const last = KIND_WORDS[rest[rest.length - 1]!.toLowerCase()];
  if (rest.length === 2) { if (!last) return null; const lang = parseTrackLanguage(rest[0]!); return lang ? { kind: last, srclang: lang } : null; }
  if (last) return { kind: last };
  const lang = parseTrackLanguage(rest[0]!);
  return lang ? { kind: 'subtitles', srclang: lang } : null;
}

const isVtt = (name: string) => /\.vtt$/i.test(name);
const stemOf = (name: string) => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(0, i) : name; };

/**
 * What a sidecar named `filename` says about itself when it belongs to a video whose stem is `videoStem`:
 * `clip.en.captions.vtt` for `clip` → `{ kind: 'captions', srclang: 'en' }`; null when it does not belong.
 */
export function sidecarTrackInfo(filename: string, videoStem: string): { kind: TrackKind; srclang?: string } | null {
  if (!isVtt(filename)) return null;
  const base = filename.slice(0, -4);
  if (base === videoStem) return { kind: 'subtitles' };
  if (!base.startsWith(videoStem + '.')) return null;
  return parseQualifiers(base.slice(videoStem.length + 1).split('.'));
}

/** The kind and language of a paired sidecar (an entry with `captionFor`), read again from its name. */
export function captionInfo(entry: Pick<Entry, 'filename' | 'captionFor'>): { kind: TrackKind; srclang?: string } | null {
  return entry.filename && entry.captionFor ? sidecarTrackInfo(entry.filename, stemOf(entry.captionFor)) : null;
}

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0); // code-point order, like listings (11 MS-02)

/**
 * Pair WebVTT sidecars with the videos of one listing (11 MS-04c): each video gains `tracks`, each paired sidecar
 * `captionFor`. Order and every other entry are kept; entries that change are copied, never mutated.
 */
export function pairCaptionTracks<T extends Entry>(entries: readonly T[]): T[] {
  const videos = new Map<string, string[]>(); // stem → video filenames
  for (const e of entries) if (e.filename && mediaKind(e.filename) === 'video') { const s = stemOf(e.filename); videos.set(s, [...(videos.get(s) ?? []), e.filename]); }
  if (!videos.size) return [...entries];
  const tracks = new Map<string, Track[]>(); // video filename → tracks
  const captionFor = new Map<string, string>(); // sidecar path → video filename
  const sidecars = entries.filter((e) => e.filename && isVtt(e.filename)).sort((a, b) => byName(a.filename!, b.filename!));
  for (const s of sidecars) {
    const segs = s.filename!.slice(0, -4).split('.');
    for (let drop = 0; drop <= 2 && drop < segs.length; drop++) { // the longest stem that pairs wins
      const stem = segs.slice(0, segs.length - drop).join('.');
      const vids = videos.get(stem); if (!vids) continue;
      const info = parseQualifiers(segs.slice(segs.length - drop)); if (!info) continue;
      const track: Track = { src: s.absoluteURL, kind: info.kind, ...(info.srclang ? { srclang: info.srclang } : {}) };
      for (const v of vids) tracks.set(v, [...(tracks.get(v) ?? []), track]);
      captionFor.set(s.path, [...vids].sort(byName)[0]!);
      break;
    }
  }
  if (!captionFor.size) return [...entries];
  return entries.map((e) => {
    if (!e.filename) return e;
    const t = tracks.get(e.filename);
    if (t) { const have = e.tracks ?? []; const srcs = new Set(have.map((x) => x.src)); return { ...e, tracks: [...have, ...t.filter((x) => !srcs.has(x.src))] }; }
    const v = captionFor.get(e.path);
    return v ? { ...e, captionFor: v } : e;
  });
}

/** Is this track URL absolute (a scheme or `//`)? Such a track is treated as cross-origin (02 HTML-66g, 11 MS-24a). */
export const isAbsoluteUrl = (url: string): boolean => /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(url);

type T = (id: string, values?: Record<string, unknown>) => string;

/** The label a `<track>` shows (02 HTML-66g): the API's, else the language in `locale` plus the kind, else the kind alone. */
export function trackLabel(track: Track, locale: string, t: T): string {
  if (track.label) return track.label;
  const kind = track.kind ?? 'subtitles';
  const language = languageName(track.srclang, locale);
  return language ? t('track.label', { language, kind }) : t('track.kind', { kind });
}

const isVideo = (e: Entry) => !!e.filename && mediaKind(e.filename) === 'video';

/**
 * The caption sidecars that travel with the video `video` (a filename) of a paired listing (11 MS-06b): the entries its
 * `tracks` point at. With `exclusive` (a move, a rename), a sidecar another video of the listing also uses stays behind
 * with that video. Order is the listing's.
 */
export function sidecarsOf<T extends Entry>(entries: readonly T[], video: string, { exclusive = false }: { exclusive?: boolean } = {}): T[] {
  const v = entries.find((e) => e.filename === video);
  if (!v || !isVideo(v) || !v.tracks?.length) return [];
  const srcs = new Set(v.tracks.map((t) => t.src));
  const shared = new Set(exclusive ? entries.filter((e) => e !== v && isVideo(e)).flatMap((e) => (e.tracks ?? []).map((t) => t.src)) : []);
  return entries.filter((e) => e.filename && isVtt(e.filename) && srcs.has(e.absoluteURL) && !shared.has(e.absoluteURL));
}

/** A sidecar's name after its video was renamed from `from` to `to` (`clip.en.vtt` → `talk.en.vtt`), or null when it does not follow (11 MS-06b). */
export function renamedSidecar(sidecar: string, from: string, to: string): string | null {
  if (mediaKind(to) !== 'video') return null;
  const oldStem = stemOf(from), newStem = stemOf(to);
  if (oldStem === newStem || !sidecar.startsWith(oldStem + '.')) return null;
  return newStem + sidecar.slice(oldStem.length);
}
