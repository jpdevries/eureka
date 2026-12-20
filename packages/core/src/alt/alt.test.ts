import { describe, expect, it } from 'vitest';
import { ALT_SYSTEM_PROMPT, altCacheKey, altUserPrompt, chooseAltBackend, cleanupDraft, createAltQueue, createMemoryCache, defaultShouldGenerate, fillSystemPrompt, initialState, isNoiseFilename, normalizeAltSuggestions, reduce, resolveConfig, type AltAvailability, type AltTextBackend, type FileEntry } from '../index.js';

const img = (o: Partial<FileEntry> = {}): FileEntry => ({ filename: 'sea-stack.jpg', directory: 'photos', path: 'photos/sea-stack.jpg', absoluteURL: '/m/photos/sea-stack.jpg', editedOn: 1700000000000, fileSize: 1000, dimensions: [800, 600], ...o });
const tick = () => new Promise((r) => setTimeout(r, 0));
/** A job that resolves when told to, and notes whether its signal was aborted. */
function gate<T = string>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const p = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  const seen: { signal?: AbortSignal } = {};
  return { run: (signal: AbortSignal) => { seen.signal = signal; return p; }, resolve, reject, seen };
}

describe('normalizeAltSuggestions (01 CON-12d)', () => {
  it('is off, without a word, for nothing, false and null', () => {
    for (const v of [undefined, null, false]) expect(normalizeAltSuggestions(v)).toEqual({ options: null, warnings: [] });
  });
  it("is on with the defaults for 'on-device', as a string or as an object's backend", () => {
    expect(normalizeAltSuggestions('on-device')).toEqual({ options: { backend: 'on-device', concurrency: 1, maxLength: 125, maxImageSize: 768, minImageSize: 48 }, warnings: [] });
    expect(normalizeAltSuggestions({ backend: 'on-device', maxLength: 100 }).options).toMatchObject({ backend: 'on-device', maxLength: 100 });
    expect(normalizeAltSuggestions(' prompt-api ').options?.backend).toBe('prompt-api');
  });
  it('has no bare on: true, an empty value and an object without a backend stay off, and say why', () => {
    for (const v of [true, '', '  ', {}, { maxLength: 100 }, { backend: null }, 1, []]) {
      const { options, warnings } = normalizeAltSuggestions(v);
      expect(options).toBeNull();
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/must say where pictures are described: 'on-device'/);
    }
  });
  it('accepts a host function or backend object, and the built-in names', () => {
    const fn = async () => 'x';
    expect(normalizeAltSuggestions({ backend: fn }).options?.backend).toBe(fn);
    const obj = { id: 'mine', label: 'Mine', locality: 'remote', availability: async () => 'available', describe: async () => 'x' };
    expect(normalizeAltSuggestions({ backend: obj }).options?.backend).toBe(obj);
    expect(normalizeAltSuggestions({ backend: 'prompt-api' }).options?.backend).toBe('prompt-api');
  });
  it('turns off rather than fall back when the asked-for backend cannot be used', () => {
    const planned = normalizeAltSuggestions({ backend: 'transformers' });
    expect(planned.options).toBeNull();
    expect(planned.warnings[0]).toMatch(/not available yet/);
    expect(normalizeAltSuggestions({ backend: 'gpt' }).options).toBeNull();
    const unknown = normalizeAltSuggestions('A photo of the harbour');
    expect(unknown.options).toBeNull();
    expect(unknown.warnings[0]).toMatch(/unknown alt text backend "A photo of the harbour"/);
    expect(normalizeAltSuggestions('auto').options).toBeNull(); // the name this had before it said where
  });
  it('keeps good fields and warns about bad ones, never throwing', () => {
    const { options, warnings } = normalizeAltSuggestions({ backend: 'on-device', maxLength: 5, concurrency: 2, language: 'de', shouldGenerate: 'all', cache: {}, colour: 'blue' });
    expect(options).toMatchObject({ maxLength: 125, concurrency: 2, language: 'de' });
    expect(options?.shouldGenerate).toBeUndefined();
    expect(warnings).toHaveLength(4);
  });
  it('is part of the resolved config, off by default', () => {
    expect(resolveConfig({}).altSuggestions).toBe(false);
    expect(resolveConfig({ altSuggestions: 'on-device' }).altSuggestions).toBe('on-device');
    expect(resolveConfig({ altSuggestions: { backend: 'on-device', maxLength: 100 } }).altSuggestions).toEqual({ backend: 'on-device', maxLength: 100 });
  });
});

describe('defaultShouldGenerate', () => {
  it('drafts for images without alt; an empty alt is a person\'s "decorative" and is left alone', () => {
    expect(defaultShouldGenerate(img(), 48)).toBe(true);
    expect(defaultShouldGenerate(img({ alt: '' }), 48)).toBe(false);
    expect(defaultShouldGenerate(img({ alt: 'A sea stack' }), 48)).toBe(false);
  });
  it('skips files that are not images and pictures smaller than minImageSize', () => {
    expect(defaultShouldGenerate(img({ filename: 'notes.txt', path: 'notes.txt' }), 48)).toBe(false);
    expect(defaultShouldGenerate(img({ dimensions: [32, 16] }), 48)).toBe(false);
    expect(defaultShouldGenerate(img({ dimensions: undefined }), 48)).toBe(true);
  });
});

describe('prompt', () => {
  it('fills the length and names the language in English', () => {
    const s = fillSystemPrompt(ALT_SYSTEM_PROMPT, { maxLength: 100, language: 'de-AT' });
    expect(s).toContain('at most 100 characters in German');
    expect(s).not.toContain('"Text:"');
  });
  it('gives the filename and folder as possibly wrong context, but not camera names', () => {
    expect(altUserPrompt(img())).toContain('"sea-stack.jpg" in the folder "photos"');
    expect(altUserPrompt(img({ path: 'IMG_0042.JPG', filename: 'IMG_0042.JPG' }))).not.toContain('IMG_0042');
    expect(altUserPrompt(img(), 'Header of the tide pools article')).toContain('More context (may be wrong): Header of the tide pools article');
    for (const n of ['IMG_0042.jpg', 'DSC01234.JPG', 'PXL_20260101_123456.jpg', 'Screenshot 2026-12-07 at 10.12.44.png', '20261207_101244.jpg']) expect(isNoiseFilename(n), n).toBe(true);
    for (const n of ['sea-stack.jpg', 'team-photo.png', 'logo.svg']) expect(isNoiseFilename(n), n).toBe(false);
  });
});

describe('cleanupDraft (design §7)', () => {
  it('strips quotes, labels and "image of" openers', () => {
    expect(cleanupDraft('"Image of a red rose against a dark background."', 125)).toBe('A red rose against a dark background.');
    expect(cleanupDraft('Alt text: A photo showing a zebra on dry grass.', 125)).toBe('A zebra on dry grass.');
    expect(cleanupDraft('  A  <b>bar</b>  chart  ', 125)).toBe('A bar chart');
  });
  it('keeps a draft a little over the target and cuts a runaway one at a sentence end', () => {
    const long = 'A forest of tall redwoods. ' + 'Sunlight falls through the canopy onto ferns. '.repeat(8);
    const out = cleanupDraft(long, 60)!;
    expect(out.length).toBeLessThanOrEqual(120);
    expect(out.endsWith('.')).toBe(true);
  });
  it('treats empty output and refusals as no draft', () => {
    expect(cleanupDraft('  ""  ', 125)).toBeNull();
    expect(cleanupDraft("I'm sorry, I can't describe this image.", 125)).toBeNull();
  });
});

describe('cache (design §4.5)', () => {
  it('keys on the file version, backend, language and prompt', () => {
    const base = { source: 1, path: 'a.jpg', editedOn: 1, fileSize: 2, backend: 'prompt-api', language: 'en', prompt: 'p' };
    const k = altCacheKey(base);
    expect(altCacheKey({ ...base })).toBe(k);
    for (const change of [{ editedOn: 3 }, { fileSize: 9 }, { backend: 'custom' }, { language: 'de' }, { prompt: 'q' }]) expect(altCacheKey({ ...base, ...change })).not.toBe(k);
  });
  it('evicts the least recently used entry past its limit', () => {
    const c = createMemoryCache(2);
    c.set('a', '1'); c.set('b', '2'); c.get('a'); c.set('c', '3');
    expect([c.get('a'), c.get('b'), c.get('c')]).toEqual(['1', undefined, '3']);
    c.delete('a');
    expect(c.get('a')).toBeUndefined();
  });
});

describe('queue (design §4.4)', () => {
  it('runs one job at a time by default, manual before select before visible, newest visible first', async () => {
    const q = createAltQueue();
    const order: string[] = [];
    const first = gate();
    q.add('busy', 'visible', (s) => { order.push('busy'); return first.run(s); });
    for (const [k, p] of [['v1', 'visible'], ['s1', 'select'], ['v2', 'visible'], ['m1', 'manual']] as const) q.add(k, p, async () => { order.push(k); return k; });
    expect(q.running).toBe(1);
    first.resolve('done');
    await new Promise((r) => setTimeout(r, 10));
    expect(order).toEqual(['busy', 'm1', 's1', 'v2', 'v1']);
  });
  it('joins a second request for the same key and raises its priority', async () => {
    const q = createAltQueue();
    const g = gate();
    q.add('busy', 'manual', g.run);
    const order: string[] = [];
    let runs = 0;
    const a = q.add('x', 'visible', async () => { runs++; order.push('x'); return 'X'; });
    q.add('y', 'select', async () => { order.push('y'); return 'Y'; });
    const b = q.add('x', 'manual', async () => { runs++; return 'other'; });
    expect(b.promise).toBe(a.promise);
    g.resolve('');
    expect(await b.promise).toBe('X');
    await tick();
    expect(runs).toBe(1);
    expect(order).toEqual(['x', 'y']);
  });
  it('drops a queued job at once and rejects it as AbortError', async () => {
    const q = createAltQueue();
    const g = gate();
    q.add('busy', 'manual', g.run);
    let ran = false;
    const job = q.add('x', 'visible', async () => { ran = true; return ''; });
    job.cancel();
    await expect(job.promise).rejects.toMatchObject({ name: 'AbortError' });
    g.resolve('');
    await tick();
    expect(ran).toBe(false);
    expect(q.size).toBe(0);
  });
  it('aborts a running job through its signal but keeps the slot until it settles', async () => {
    const q = createAltQueue();
    const slow = gate();
    const job = q.add('slow', 'visible', slow.run);
    let nextStarted = false;
    q.add('next', 'manual', async () => { nextStarted = true; return ''; });
    job.cancel();
    expect(slow.seen.signal?.aborted).toBe(true);
    await tick();
    expect(nextStarted).toBe(false); // the device is still busy (Transformers.js stops only between tokens)
    slow.resolve('finished anyway');
    await expect(job.promise).rejects.toMatchObject({ name: 'AbortError' }); // an aborted job never yields a draft
    await tick();
    expect(nextStarted).toBe(true);
  });
  it('queues a fresh job for a key whose running job was cancelled', async () => {
    const q = createAltQueue();
    const slow = gate();
    q.add('x', 'manual', slow.run).cancel();
    const again = q.add('x', 'manual', async () => 'fresh');
    slow.resolve('stale');
    expect(await again.promise).toBe('fresh');
  });
  it('honours a higher concurrency and cancels everything on cancelAll', async () => {
    const q = createAltQueue({ concurrency: 2 });
    const gs = [gate(), gate(), gate()];
    const jobs = gs.map((g, i) => q.add(`k${i}`, 'visible', g.run));
    expect(q.running).toBe(2);
    q.cancelAll();
    await expect(jobs[2]!.promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(gs[0]!.seen.signal?.aborted && gs[1]!.seen.signal?.aborted).toBe(true);
    gs[0]!.resolve(''); gs[1]!.resolve('');
    await tick();
    expect(q.size).toBe(0);
  });
  it('passes a job\'s own failure through', async () => {
    const q = createAltQueue();
    await expect(q.add('x', 'manual', async () => { throw new Error('model crashed'); }).promise).rejects.toThrow('model crashed');
  });
});

describe('chooseAltBackend (design §6)', () => {
  const b = (id: string, a: AltAvailability | (() => never)): AltTextBackend => ({ id, label: id, locality: 'device', availability: async () => (typeof a === 'function' ? a() : a), describe: async () => '' });
  const o = { language: 'en', systemPrompt: '' };
  it('prefers a ready backend, then one that can be downloaded, else none', async () => {
    expect((await chooseAltBackend([b('a', 'downloadable'), b('b', 'available')], o))?.backend.id).toBe('b');
    expect(await chooseAltBackend([b('a', 'unavailable'), b('b', 'downloading')], o)).toMatchObject({ availability: 'downloading' });
    expect(await chooseAltBackend([b('a', 'unavailable')], o)).toBeNull();
  });
  it('counts a throwing or odd availability as unavailable', async () => {
    expect(await chooseAltBackend([b('a', () => { throw new Error('no'); }), b('b', 'readily' as AltAvailability)], o)).toBeNull();
  });
});

describe('items/altChanged (07 STATE-50d)', () => {
  it('sets the entry\'s alt in place, empty for decorative, and leaves other entries alone', () => {
    const config = resolveConfig({});
    let s = initialState({ config });
    s = reduce(s, { type: 'sources/loaded', sources: [{ id: 0, name: 'fs' }] });
    s = reduce(s, { type: 'listing/loaded', source: 0, path: '/', entries: [img({ path: 'a.jpg' }), img({ path: 'b.jpg' })] });
    const before = s.listing.entries[1];
    s = reduce(s, { type: 'items/altChanged', path: 'a.jpg', alt: 'A sea stack at low tide' });
    expect(s.listing.entries[0]!.alt).toBe('A sea stack at low tide');
    expect(s.listing.entries[1]).toBe(before);
    expect(reduce(s, { type: 'items/altChanged', path: 'a.jpg', alt: '' }).listing.entries[0]!.alt).toBe('');
    expect(reduce(s, { type: 'items/altChanged', path: 'gone.jpg', alt: 'x' })).toBe(s);
  });
});
