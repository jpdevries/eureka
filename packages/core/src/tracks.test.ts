import { describe, it, expect } from 'vitest';
import { pairCaptionTracks, sidecarTrackInfo, parseTrackLanguage, trackLabel, isAbsoluteUrl, captionInfo, languageName } from './tracks.js';
import { buildDisplayRecord } from './format.js';
import { createTranslator } from './i18n.js';
import { compileFilter } from './filter-query.js';
import { filterExamples } from './filter-examples.js';
import { createStore, initialState, selectVisibleFiles } from './store.js';
import { resolveConfig, type Entry } from './types.js';

const f = (filename: string, dir = 'video'): Entry => ({ filename, directory: dir, path: `${dir}/${filename}`, absoluteURL: `/sources/fs/${dir}/${filename}`, editedOn: 0, fileSize: 10 });
const byName = (entries: Entry[], n: string) => entries.find((e) => e.filename === n)!;

describe('caption sidecar names (11 MS-04c)', () => {
  it('reads kind and language from the qualifiers after the stem', () => {
    expect(sidecarTrackInfo('clip.vtt', 'clip')).toEqual({ kind: 'subtitles' });
    expect(sidecarTrackInfo('clip.en.vtt', 'clip')).toEqual({ kind: 'subtitles', srclang: 'en' });
    expect(sidecarTrackInfo('clip.captions.vtt', 'clip')).toEqual({ kind: 'captions' });
    expect(sidecarTrackInfo('clip.en.captions.vtt', 'clip')).toEqual({ kind: 'captions', srclang: 'en' });
    expect(sidecarTrackInfo('clip.en.cc.vtt', 'clip')).toEqual({ kind: 'captions', srclang: 'en' });
    expect(sidecarTrackInfo('clip.EN.SDH.VTT', 'clip')).toEqual({ kind: 'captions', srclang: 'en' });
    expect(sidecarTrackInfo('clip.nl-be.descriptions.vtt', 'clip')).toEqual({ kind: 'descriptions', srclang: 'nl-BE' });
    expect(sidecarTrackInfo('clip.chapters.vtt', 'clip')).toEqual({ kind: 'chapters' });
  });
  it('refuses names that are not a track of this video', () => {
    expect(sidecarTrackInfo('clip.srt', 'clip')).toBeNull(); // <track> plays WebVTT only
    expect(sidecarTrackInfo('clipper.vtt', 'clip')).toBeNull();
    expect(sidecarTrackInfo('clip.final.vtt', 'clip')).toBeNull(); // syntactically a language subtag, but Intl names nothing
    expect(sidecarTrackInfo('clip.old.vtt', 'clip')).toBeNull();
    expect(sidecarTrackInfo('clip.v2.vtt', 'clip')).toBeNull();
    expect(sidecarTrackInfo('clip.en.nl.vtt', 'clip')).toBeNull(); // two languages
    expect(sidecarTrackInfo('clip.captions.en.vtt', 'clip')).toBeNull(); // kind comes last
    expect(sidecarTrackInfo('clip.a.en.captions.vtt', 'clip')).toBeNull(); // at most two qualifiers
  });
  it('accepts BCP 47 tags Intl can name and canonicalises them', () => {
    expect(parseTrackLanguage('pt-br')).toBe('pt-BR');
    expect(parseTrackLanguage('zh-Hant')).toBe('zh-Hant');
    expect(parseTrackLanguage('ja')).toBe('ja');
    expect(parseTrackLanguage('english')).toBeNull();
    expect(parseTrackLanguage('e')).toBeNull();
  });
});

describe('pairCaptionTracks (11 MS-04c)', () => {
  const listing = [f('clip.en.captions.vtt'), f('clip.mp4'), f('clip.nl.vtt'), f('clip.vtt'), f('lonely.vtt'), f('notes.txt'), f('other.webm'), f('other.final.vtt')];
  const paired = pairCaptionTracks(listing);
  it('gives the video its tracks in code-point order of the sidecars, src from their absoluteURL', () => {
    expect(byName(paired, 'clip.mp4').tracks).toEqual([
      { src: '/sources/fs/video/clip.en.captions.vtt', kind: 'captions', srclang: 'en' },
      { src: '/sources/fs/video/clip.nl.vtt', kind: 'subtitles', srclang: 'nl' },
      { src: '/sources/fs/video/clip.vtt', kind: 'subtitles' }
    ]);
    expect(byName(paired, 'other.webm').tracks).toBeUndefined();
  });
  it('keeps every sidecar as an entry, marked with the video it belongs to', () => {
    expect(paired.map((e) => e.filename)).toEqual(listing.map((e) => e.filename)); // nothing removed, order kept
    expect(byName(paired, 'clip.en.captions.vtt').captionFor).toBe('clip.mp4');
    expect(byName(paired, 'clip.vtt').captionFor).toBe('clip.mp4');
    expect(byName(paired, 'lonely.vtt').captionFor).toBeUndefined();
    expect(byName(paired, 'other.final.vtt').captionFor).toBeUndefined();
    expect(byName(paired, 'notes.txt')).toBe(byName(listing, 'notes.txt')); // untouched entries are the same objects
  });
  it('never mutates its input and sets neither label nor default', () => {
    expect(byName(listing, 'clip.mp4').tracks).toBeUndefined();
    expect(byName(listing, 'clip.vtt').captionFor).toBeUndefined();
    for (const t of byName(paired, 'clip.mp4').tracks!) { expect(t.label).toBeUndefined(); expect(t.default).toBeUndefined(); }
  });
  it('pairs with the longest stem, gives every video of a stem the track, and names the first', () => {
    const out = pairCaptionTracks([f('talk.mp4'), f('talk.en.mp4'), f('talk.en.vtt'), f('talk.webm'), f('talk.de.vtt')]);
    expect(byName(out, 'talk.en.vtt').captionFor).toBe('talk.en.mp4');
    expect(byName(out, 'talk.en.mp4').tracks).toEqual([{ src: '/sources/fs/video/talk.en.vtt', kind: 'subtitles' }]);
    expect(byName(out, 'talk.de.vtt').captionFor).toBe('talk.mp4');
    expect(byName(out, 'talk.mp4').tracks).toEqual([{ src: '/sources/fs/video/talk.de.vtt', kind: 'subtitles', srclang: 'de' }]);
    expect(byName(out, 'talk.webm').tracks).toEqual(byName(out, 'talk.mp4').tracks);
  });
  it('keeps tracks the backend supplied, without duplicating them', () => {
    const video = { ...f('clip.mp4'), tracks: [{ src: '/sources/fs/video/clip.en.vtt', kind: 'captions' as const, label: 'From the CMS' }] };
    const out = pairCaptionTracks([video, f('clip.en.vtt'), f('clip.fr.vtt')]);
    expect(byName(out, 'clip.mp4').tracks).toEqual([{ src: '/sources/fs/video/clip.en.vtt', kind: 'captions', label: 'From the CMS' }, { src: '/sources/fs/video/clip.fr.vtt', kind: 'subtitles', srclang: 'fr' }]);
  });
  it('leaves a listing without videos alone, folders included', () => {
    const folder: Entry = { foldername: 'clip', directory: 'clip', path: 'clip', absoluteURL: '/x', editedOn: 0, fileSize: 0 };
    expect(pairCaptionTracks([folder, f('clip.vtt')])).toEqual([folder, f('clip.vtt')]);
  });
});

describe('track labels and the sidecar description (02 HTML-66g)', () => {
  const t = createTranslator('en');
  it('names the language in the instance locale, the kind when not subtitles, the kind alone without a language', () => {
    expect(trackLabel({ src: 'a', kind: 'captions', srclang: 'en' }, 'en', t)).toBe('English (captions)');
    expect(trackLabel({ src: 'a', srclang: 'nl' }, 'en', t)).toBe('Dutch');
    expect(trackLabel({ src: 'a', srclang: 'en' }, 'nl', createTranslator('nl'))).toBe('Engels');
    expect(trackLabel({ src: 'a', kind: 'descriptions', srclang: 'en' }, 'en', t)).toBe('English (audio descriptions)');
    expect(trackLabel({ src: 'a' }, 'en', t)).toBe('Subtitles');
    expect(trackLabel({ src: 'a', kind: 'captions' }, 'en', t)).toBe('Captions');
    expect(trackLabel({ src: 'a', srclang: 'en', label: 'Director' }, 'en', t)).toBe('Director');
    expect(languageName('xx-nope', 'en')).toBeUndefined();
  });
  it('treats absolute URLs as cross-origin and relative ones as the proxy route', () => {
    expect(isAbsoluteUrl('https://cdn.example.com/clip.en.vtt')).toBe(true);
    expect(isAbsoluteUrl('//cdn.example.com/clip.en.vtt')).toBe(true);
    expect(isAbsoluteUrl('/sources/fs/clip.en.vtt')).toBe(false);
    expect(isAbsoluteUrl('clip.en.vtt')).toBe(false);
  });
  it('describes a paired sidecar as the captions of its video, with the catalog and with the English fallback', () => {
    const [sidecar] = pairCaptionTracks([f('clip.en.captions.vtt'), f('clip.mp4')]).filter((e) => e.captionFor);
    expect(captionInfo(sidecar!)).toEqual({ kind: 'captions', srclang: 'en' });
    for (const opts of [{ locale: 'en', t }, { locale: 'en' }]) {
      const rec = buildDisplayRecord(sidecar!, { ...opts, timeZone: 'UTC' });
      expect(rec.description).toMatch(/^clip\.en\.captions\.vtt weighs 10\sB\. Captions \(English\) for clip\.mp4$/); // the fixture has no date (02 HTML-69)
      expect(rec.haystack).toContain('captions (english) for clip.mp4');
      expect(rec.kind).toBe('text'); // a .vtt is text (type:text), and previews as a text thumbnail
    }
    const plain = pairCaptionTracks([f('clip.vtt'), f('clip.mp4')]).find((e) => e.captionFor)!;
    expect(buildDisplayRecord(plain, { locale: 'en', t }).description).toMatch(/\. Subtitles for clip\.mp4$/);
    expect(buildDisplayRecord(f('lonely.vtt'), { locale: 'en', t }).description).not.toMatch(/for /);
  });
});

describe('filter and hide option (07 STATE-10, STATE-10a; 01 CON-06)', () => {
  const entries = pairCaptionTracks([f('clip.en.vtt'), f('clip.mp4'), f('lonely.vtt'), f('photo.jpg')]);
  const names = (q: string) => entries.filter((e) => compileFilter(q).test(e)).map((e) => e.filename);
  it('is:caption finds paired sidecars, has:captions the videos that have them', () => {
    expect(compileFilter('is:caption').structured).toBe(true);
    expect(names('is:caption')).toEqual(['clip.en.vtt']);
    expect(names('-is:caption')).toEqual(['clip.mp4', 'lonely.vtt', 'photo.jpg']);
    expect(names('has:captions')).toEqual(['clip.mp4']);
    expect(names('ext:vtt')).toEqual(['clip.en.vtt', 'lonely.vtt']); // the format, paired or not
    expect(names('type:video')).toEqual(['clip.mp4']);
  });
  it('offers the qualifiers as examples only when the listing has something they match', () => {
    expect(filterExamples(entries)).toEqual(expect.arrayContaining(['has:captions', 'is:caption']));
    expect(filterExamples([f('lonely.vtt')])).not.toContain('is:caption');
  });
  it('hides paired sidecars, never lonely ones, only when the host asks', () => {
    const load = (hide: boolean) => {
      const store = createStore(initialState({ config: resolveConfig({ hideCaptionFiles: hide }), locale: 'en' }));
      store.dispatch({ type: 'directory/navigate', source: 0, path: 'video' });
      store.dispatch({ type: 'listing/loaded', source: 0, path: 'video', entries, records: {} });
      return selectVisibleFiles(store.getState()).map((e) => e.filename);
    };
    expect(load(false)).toEqual(['clip.en.vtt', 'clip.mp4', 'lonely.vtt', 'photo.jpg']);
    expect(load(true)).toEqual(['clip.mp4', 'lonely.vtt', 'photo.jpg']);
  });
});
