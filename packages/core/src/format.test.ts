import { describe, it, expect } from 'vitest';
import { formatFileSize, formatDates, mediaKind, iconForExtension, buildDisplayRecord, hasDate, isCroppable } from './format.js';
import { sortEntries, filterEntries, visibleFiles } from './sort-filter.js';
import type { Entry } from './types.js';

const t0 = Date.UTC(2017, 3, 2, 14, 25);
const file = (filename: string, fileSize: number, dimensions?: [number, number], daysAgo = 0): Entry => ({
  filename, directory: 'assets/img', path: `assets/img/${filename}`, absoluteURL: `/s/${filename}`, editedOn: t0 - daysAgo * 86400000, dimensions, fileSize
});

describe('format', () => {
  it('formats sizes like v2', () => {
    expect(formatFileSize(37888, 'en-US', { round: 0 })).toBe('37\u00a0KB');
    expect(formatFileSize(98000, 'en-US')).toBe('95.7\u00a0KB');
    expect(formatFileSize(12000000, 'en-US')).toBe('11.44\u00a0MB');
    expect(formatFileSize(812, 'en-US')).toBe('812\u00a0B');
    expect(formatFileSize(1234567, 'de-DE')).toBe('1,18\u00a0MB');
  });
  it('formats dates in the requested time zone', () => {
    const d = formatDates(t0, 'en-US', 'UTC');
    expect(d.short).toBe('04/02/17');
    expect(d.long).toMatch(/^Sunday, April 02, 2017/);
    expect(d.iso).toBe('2017-04-02T14:25:00.000Z');
  });
  it('classifies media', () => {
    expect(mediaKind('a.JPG')).toBe('image');
    expect(mediaKind('clip.mp4')).toBe('video');
    expect(mediaKind('x.pdf')).toBe('pdf');
    expect(mediaKind('archive.zip')).toBe('other');
    expect(mediaKind('IMG_0001.HEIC')).toBe('image'); expect(mediaKind('art.jxl')).toBe('image'); expect(mediaKind('map.jp2')).toBe('image'); // measured and maybe rendered by the server (11 MS-76)
    expect(iconForExtension('.zip')).toBe('file-archive-o');
    expect(isCroppable('logo.svg')).toBe(false);
    expect(isCroppable('photo.png')).toBe(true);
  });
  it('builds the display record and description (HTML-64)', () => {
    const r = buildDisplayRecord(file('schildpad.jpg', 37888, [336, 125]), { locale: 'en-US', timeZone: 'UTC' });
    expect(r.description).toBe('schildpad.jpg displays at 336x125, weighs 37\u00a0KB, and was edited on Sunday, April 02, 2017 at Coordinated Universal Time');
    expect(r.haystack).toContain('336x125');
    expect(r.haystack).toContain('37\u00a0kb');
    const z = buildDisplayRecord(file('archive.zip', 12000000), { locale: 'en-US', timeZone: 'UTC' });
    expect(z.description).toMatch(/^archive\.zip weighs 11\u00a0MB, and was edited on/);
    expect(z.icon).toBe('file-archive-o');
    const paged = buildDisplayRecord({ ...file('scan.tif', 9100000, [4000, 3000]), pages: 3 }, { locale: 'en-US', timeZone: 'UTC' });
    expect(paged.pagesText).toBe('3 pages'); expect(paged.description).toMatch(/Coordinated Universal Time, 3 pages$/); expect(paged.haystack).toContain('3 pages');
    expect(buildDisplayRecord({ ...file('scan.tif', 9100000, [4000, 3000]), pages: 1 }, { locale: 'en-US', timeZone: 'UTC' }).pagesText).toBe('');
  });
  it('an entry without a date has no date text and no date clause (02 HTML-69, 11 MS-03a)', () => {
    for (const none of [0, '', 'not a date'] as const) {
      expect(hasDate(none)).toBe(false);
      const r = buildDisplayRecord({ ...file('notes.txt', 90), editedOn: none }, { locale: 'en-US', timeZone: 'UTC' });
      expect([r.dateShort, r.dateLong, r.dateVerbose]).toEqual(['', '', '']);
      expect(r.description).toBe('notes.txt weighs 90\u00a0B');
      expect(r.haystack).not.toContain('1970');
    }
    const pictured = buildDisplayRecord({ ...file('a.jpg', 37888, [336, 125]), editedOn: 0 }, { locale: 'en-US', timeZone: 'UTC' });
    expect(pictured.description).toBe('a.jpg displays at 336x125 and weighs 37\u00a0KB');
    expect(hasDate(t0)).toBe(true); expect(hasDate(new Date(t0).toISOString())).toBe(true);
    expect(buildDisplayRecord(file('notes.txt', 90), { locale: 'en-US', timeZone: 'UTC' }).dateShort).not.toBe('');
    // a translator from before these messages existed returns the id; the description falls back to English
    expect(buildDisplayRecord({ ...file('notes.txt', 90), editedOn: 0 }, { locale: 'en-US', t: (id) => id }).description).toBe('notes.txt weighs 90\u00a0B');
  });
});

describe('sort and filter', () => {
  const entries = [file('file10.png', 10, [10, 10]), file('File2.png', 2000, [20, 20], 5), file('notes.txt', 90), file('a.jpg', 500, [100, 5], 1)];
  it('sorts names numerically and case-insensitively', () => {
    expect(sortEntries(entries, { by: 'filename', dir: 'ascending' }, 'en').map((e) => e.filename)).toEqual(['a.jpg', 'File2.png', 'file10.png', 'notes.txt']);
  });
  it('sorts by size, date and area with unknowns last', () => {
    expect(sortEntries(entries, { by: 'fileSize', dir: 'ascending' }, 'en').map((e) => e.filename)).toEqual(['file10.png', 'notes.txt', 'a.jpg', 'File2.png']);
    expect(sortEntries(entries, { by: 'fileSize', dir: 'descending' }, 'en')[0]!.filename).toBe('File2.png');
    expect(sortEntries(entries, { by: 'editedOn', dir: 'descending' }, 'en')[0]!.filename).toBe('file10.png');
    const byArea = sortEntries(entries, { by: 'dimensions', dir: 'ascending' }, 'en').map((e) => e.filename);
    expect(byArea).toEqual(['file10.png', 'File2.png', 'a.jpg', 'notes.txt']);
    expect(sortEntries(entries, { by: 'dimensions', dir: 'descending' }, 'en').at(-1)!.filename).toBe('notes.txt');
  });
  it('filters on the record haystack, ignoring spaces in sizes', () => {
    const records = Object.fromEntries(entries.map((e) => [e.path, buildDisplayRecord(e, { locale: 'en-US', timeZone: 'UTC' })]));
    expect(filterEntries(entries, 'png', records).length).toBe(2);
    expect(filterEntries(entries, '100x5', records).map((e) => e.filename)).toEqual(['a.jpg']);
    expect(filterEntries(entries, '2kb', records).map((e) => e.filename)).toEqual(['File2.png']);
    expect(filterEntries(entries, '', records).length).toBe(4);
  });
  it('visibleFiles drops folders and applies filter then sort', () => {
    const withFolder: Entry[] = [...entries, { foldername: 'sub', directory: 'assets/img/sub', path: 'assets/img/sub', absoluteURL: '/s/sub', editedOn: t0, fileSize: 4096 }];
    const v = visibleFiles(withFolder, { filter: '.png', sort: { by: 'filename', dir: 'descending' } }, 'en');
    expect(v.map((e) => e.filename)).toEqual(['file10.png', 'File2.png']);
  });
});

describe('display name and text alternative (02 HTML-64, HTML-67a)', () => {
  const opts = { locale: 'en-US', timeZone: 'UTC' };
  const date = 'Sunday, April 02, 2017 at Coordinated Universal Time';
  it('describes an entry by its title, and ends with its alt', async () => {
    const { displayName } = await import('./format.js');
    const recipe: Entry = { ...file('3kabc.json', 2048), title: 'One Pan Mexican Quinoa', alt: 'By alice.example. 30 minutes, serves 4.' };
    expect(displayName(recipe)).toBe('One Pan Mexican Quinoa');
    expect(displayName(file('plain.txt', 1))).toBe('plain.txt');
    expect(displayName({ foldername: 'recent', title: 'Recent', directory: '/', path: 'recent', absoluteURL: '', editedOn: 0, fileSize: 0 })).toBe('Recent');
    const r = buildDisplayRecord(recipe, opts);
    expect(r.description).toBe(`One Pan Mexican Quinoa weighs 2\u00a0KB, and was edited on ${date}. By alice.example. 30 minutes, serves 4.`);
    // the filter finds it by its title, its filename and the words of its alt
    for (const q of ['mexican quinoa', '3kabc.json', 'serves 4']) expect(r.haystack).toContain(q);
  });
  it('adds nothing for a blank alt or one that only repeats the name, and an image keeps its dimensions clause', () => {
    const plain = buildDisplayRecord(file('schildpad.jpg', 37888, [336, 125]), opts).description;
    expect(buildDisplayRecord({ ...file('schildpad.jpg', 37888, [336, 125]), alt: '  ' }, opts).description).toBe(plain);
    expect(buildDisplayRecord({ ...file('schildpad.jpg', 37888, [336, 125]), alt: 'schildpad.jpg' }, opts).description).toBe(plain);
    expect(buildDisplayRecord({ ...file('schildpad.jpg', 37888, [336, 125]), alt: 'A turtle on a rock' }, opts).description).toBe(`${plain}. A turtle on a rock`);
  });
  it('sorts by the name shown and filters by it without a record', () => {
    const entries: Entry[] = [{ ...file('1.json', 1), title: 'Zucchini bread' }, { ...file('2.json', 1), title: 'Apple pie' }, file('3.json', 1)];
    expect(sortEntries(entries, { by: 'filename', dir: 'ascending' }, 'en').map((e) => e.filename)).toEqual(['3.json', '2.json', '1.json']);
    expect(filterEntries(entries, 'apple').map((e) => e.filename)).toEqual(['2.json']);
    expect(filterEntries(entries, '1.json').map((e) => e.filename)).toEqual(['1.json']);
  });
});
