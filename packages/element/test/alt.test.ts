// @vitest-environment happy-dom
// Alt text suggestions in the real element (01 CON-12d, 02 HTML-68b/HTML-93, 07 STATE-50d), with a mock backend.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AltAvailability, AltTextBackend, PartialConfig } from '@markuptips/eureka-core';
import { define, type EurekaBrowser } from '../src/index.js';

const entries = [
  { directory: '/', path: 'sea-stack.jpg', filename: 'sea-stack.jpg', absoluteURL: '/s/sea-stack.jpg', editedOn: 1700000000000, fileSize: 1234, dimensions: [800, 600] },
  { directory: '/', path: 'dunes.jpg', filename: 'dunes.jpg', absoluteURL: '/s/dunes.jpg', editedOn: 1700000000000, fileSize: 999, dimensions: [800, 600], alt: 'Sand dunes under a clear sky' },
  { directory: '/', path: '3kabc.png', filename: '3kabc.png', title: 'Harbour at dusk', card: 'demo.photo', absoluteURL: '/s/3kabc.png', editedOn: 1700000000000, fileSize: 500, dimensions: [800, 600] },
  { directory: '/', path: 'notes.txt', filename: 'notes.txt', absoluteURL: '/s/notes.txt', editedOn: 1700000100000, fileSize: 56 }
];
const respond = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost');
    if (url.pathname === '/api/media/sources/') return respond([{ id: 0, name: 'fs' }]);
    if (url.pathname === '/api/media/sources/0' && !url.searchParams.has('path')) return respond([]);
    if (url.pathname === '/api/media/sources/0') return respond(entries);
    if (url.pathname.startsWith('/s/')) return new Response(new Blob(['jpeg'], { type: 'image/jpeg' }), { status: 200 });
    return new Response('not found', { status: 404 });
  }));
  // happy-dom has no image decoding: a stand-in bitmap is enough for a backend that never looks at the pixels
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 800, height: 600, close() {} })));
  define();
});
afterEach(() => { document.body.innerHTML = ''; });

const until = async (pred: () => boolean, ms = 3000) => { const t0 = Date.now(); while (!pred()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };
const chunk = new URL('../src/alt-entry.ts', import.meta.url).pathname; // happy-dom's import.meta.url is http://localhost:3000/…; vitest resolves the root-relative path

/** A backend that answers on command, records what it was asked, and can start out needing a download. */
function mockBackend(o: { availability?: AltAvailability; answer?: string } = {}) {
  const calls: Array<{ path: string; prompt: string }> = [];
  let availability: AltAvailability = o.availability ?? 'available';
  let prepared = 0;
  const backend: AltTextBackend = {
    id: 'mock', label: 'Mock model', locality: 'device',
    availability: async () => availability,
    prepare: async ({ onProgress }) => { prepared++; onProgress(0.5); availability = 'available'; },
    describe: async (_image, ctx, { signal }) => {
      calls.push({ path: ctx.entry.path, prompt: ctx.prompt });
      await new Promise((r) => setTimeout(r, 5));
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      return o.answer ?? `"Image of ${ctx.filename.replace(/\.\w+$/, '').replace(/-/g, ' ')} at low tide."`;
    }
  };
  return { backend, calls, prepared: () => prepared };
}

function mount(config: PartialConfig): EurekaBrowser {
  const el = document.createElement('eureka-browser') as EurekaBrowser;
  el.setAttribute('api', '/api/'); el.setAttribute('worker', 'inline'); el.setAttribute('no-storage', ''); el.setAttribute('no-welcome', '');
  el.config = { endpoints: { alt: chunk }, ...config };
  document.body.append(el);
  return el;
}
const action = (el: Element, path: string) => el.querySelector<HTMLButtonElement>(`tr[data-path="${path}"] [data-action="alt"]`);
const dialog = (el: Element) => el.querySelector<HTMLDialogElement>('dialog.eureka__alt-modal');
const field = (el: Element) => dialog(el)?.querySelector<HTMLTextAreaElement>('textarea[name="alt"]') ?? null;
const statusText = (el: Element) => dialog(el)?.querySelector('[role="status"]')?.textContent?.trim() ?? '';
async function ready(el: EurekaBrowser, path = 'sea-stack.jpg') {
  await until(() => el.querySelectorAll('tr[data-path]').length === entries.length);
  el.store!.dispatch({ type: 'selection/focus', path }); // the row toolbar renders on the focused row (02 HTML-68)
  await until(() => !!action(el, path));
}

describe('alt text suggestions', () => {
  it('stays out of the page when off: no action, and the chunk is never asked for', async () => {
    // A chunk address that cannot load: asking for it is reported as eureka-alt-error, so silence means nobody asked.
    const asked: string[] = [];
    const note = (e: Event) => asked.push((e as CustomEvent).detail.kind);
    document.addEventListener('eureka-alt-error', note);
    const nowhere = { endpoints: { alt: '/nowhere/eureka-alt.js' } };
    const el = mount(nowhere);
    await until(() => el.querySelectorAll('tr[data-path]').length === entries.length);
    el.store!.dispatch({ type: 'selection/focus', path: 'sea-stack.jpg' });
    await new Promise((r) => setTimeout(r, 400)); // past the idle wait that starts the load when the feature is on
    expect(action(el, 'sea-stack.jpg')).toBeNull();
    expect(asked).toEqual([]);
    mount({ ...nowhere, altSuggestions: 'on-device' }); // the same address with the feature on is asked for, and fails
    await until(() => asked.length > 0);
    expect(asked).toEqual(['unsupported']);
    document.removeEventListener('eureka-alt-error', note);
  });

  it('has no bare on: true stays off and says where to look (01 CON-12d)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount({ altSuggestions: true as never, callbacks: { altAccept: async () => {} } });
    await until(() => el.querySelectorAll('tr[data-path]').length === entries.length);
    el.store!.dispatch({ type: 'selection/focus', path: 'sea-stack.jpg' });
    await until(() => warn.mock.calls.some((c) => /must say where pictures are described/.test(String(c[0]))));
    expect(action(el, 'sea-stack.jpg')).toBeNull();
    warn.mockRestore();
  });

  it('hides itself when no backend can run here, and says so through eureka-alt-status', async () => {
    const { backend } = mockBackend({ availability: 'unavailable' });
    const statuses: string[] = [];
    document.addEventListener('eureka-alt-status', (e) => statuses.push((e as CustomEvent).detail.availability));
    const el = mount({ altSuggestions: { backend } });
    await until(() => statuses.includes('unavailable'));
    el.store!.dispatch({ type: 'selection/focus', path: 'sea-stack.jpg' });
    await new Promise((r) => setTimeout(r, 30));
    expect(action(el, 'sea-stack.jpg')).toBeNull();
  });

  it('offers the action on images only, named for what it will do', async () => {
    const { backend } = mockBackend();
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } });
    await ready(el);
    expect(action(el, 'sea-stack.jpg')!.textContent).toContain('Suggest alt text');
    expect(action(el, 'sea-stack.jpg')!.getAttribute('aria-haspopup')).toBe('dialog');
    el.store!.dispatch({ type: 'selection/focus', path: 'dunes.jpg' });
    await until(() => !!action(el, 'dunes.jpg'));
    expect(action(el, 'dunes.jpg')!.textContent).toContain('Edit alt text');
    el.store!.dispatch({ type: 'selection/focus', path: 'notes.txt' });
    await new Promise((r) => setTimeout(r, 30));
    expect(el.querySelector('tr[data-path="notes.txt"] [data-action="alt"]')).toBeNull();
  });

  it('brings the dialog styles with the chunk, once per document, in the components layer (10 PERF-26)', async () => {
    const { backend } = mockBackend();
    await ready(mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } }));
    await ready(mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } }));
    expect(document.adoptedStyleSheets.length).toBe(1); // every element on the page shares it
    const { ALT_CSS } = await import(chunk);
    expect(ALT_CSS.startsWith('@layer eureka.components{')).toBe(true); // happy-dom drops @layer rules, so the source is checked
    expect(ALT_CSS).toContain('.eureka__alt-preview');
  });

  it('writes a draft when opened, cleans it, and saves only when the person presses Save', async () => {
    const { backend, calls } = mockBackend();
    const saved: Array<{ text: string; decorative: boolean; edited: boolean }> = [];
    const suggestions: string[] = [];
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async (_e, text, d) => { saved.push({ text, decorative: d.decorative, edited: d.edited }); } } });
    el.addEventListener('eureka-alt-suggestion', (e) => suggestions.push((e as CustomEvent).detail.text));
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => field(el)?.value === 'Sea stack at low tide.');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.prompt).toContain('"sea-stack.jpg"');
    expect(suggestions).toEqual(['Sea stack at low tide.']);
    expect(statusText(el)).toMatch(/Suggestion ready/);
    expect(el.store!.state?.listing.entries.find((e) => e.path === 'sea-stack.jpg')?.alt).toBeUndefined(); // a draft is never saved on its own
    expect(saved).toEqual([]);
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => !dialog(el));
    expect(saved).toEqual([{ text: 'Sea stack at low tide.', decorative: false, edited: false }]);
    expect(el.state!.listing.entries.find((e) => e.path === 'sea-stack.jpg')?.alt).toBe('Sea stack at low tide.');
    expect(el.querySelector('tr[data-path="sea-stack.jpg"] img')!.getAttribute('alt')).toBe('Sea stack at low tide.');
    expect(el.querySelector('[data-announcer]')!.textContent).toBe('Saved alt text for sea-stack.jpg');
  });

  it('speaks and filters by the new alt text at once (02 HTML-64, 07 STATE-10)', async () => {
    const { backend } = mockBackend();
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } });
    await ready(el);
    const record = () => el.state!.listing.records['sea-stack.jpg']!;
    expect(record().description).not.toContain('low tide');
    action(el, 'sea-stack.jpg')!.click();
    await until(() => field(el)?.value === 'Sea stack at low tide.');
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => !dialog(el));
    expect(record().description).toMatch(/Sea stack at low tide\.$/);
    expect(record().haystack).toContain('low tide');
  });

  it('names the item by its title, not its filename (02 HTML-67a)', async () => {
    const { backend } = mockBackend({ answer: 'Boats moored in a harbour.' });
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } });
    await ready(el, '3kabc.png');
    expect(action(el, '3kabc.png')!.textContent).toContain('Harbour at dusk');
    action(el, '3kabc.png')!.click();
    await until(() => !!field(el)?.value);
    expect(dialog(el)!.querySelector('h2')!.textContent).toContain('Harbour at dusk');
    expect(dialog(el)!.querySelector('button[type="submit"]')!.textContent).toContain('Harbour at dusk');
    expect(dialog(el)!.textContent).not.toContain('3kabc');
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => !dialog(el));
    expect(el.querySelector('[data-announcer]')!.textContent).toBe('Saved alt text for Harbour at dusk');
  });

  it('keeps what the person typed, and reports an edited save', async () => {
    const { backend } = mockBackend();
    const saved: Array<{ text: string; edited: boolean }> = [];
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async (_e, text, d) => { saved.push({ text, edited: d.edited }); } } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!field(el)?.value);
    const f = field(el)!;
    f.value = 'A basalt sea stack off the Oregon coast';
    f.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 20));
    expect(field(el)!.value).toBe('A basalt sea stack off the Oregon coast');
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => saved.length === 1);
    expect(saved[0]).toEqual({ text: 'A basalt sea stack off the Oregon coast', edited: true });
  });

  it('marks as decorative with empty alt, a choice the person makes', async () => {
    const { backend } = mockBackend();
    const saved: Array<{ text: string; decorative: boolean }> = [];
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async (_e, text, d) => { saved.push({ text, decorative: d.decorative }); } } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!dialog(el)?.querySelector('[data-action="alt-decorative"]'));
    dialog(el)!.querySelector<HTMLButtonElement>('[data-action="alt-decorative"]')!.click();
    await until(() => !dialog(el));
    expect(saved).toEqual([{ text: '', decorative: true }]);
    expect(el.state!.listing.entries.find((e) => e.path === 'sea-stack.jpg')?.alt).toBe('');
    expect(el.querySelector('[data-announcer]')!.textContent).toBe('Marked sea-stack.jpg as decorative');
  });

  it('hands a host card the entry with its new alt text, and keeps the card out of the dialog (07 STATE-50b, STATE-50d)', async () => {
    if (!customElements.get('alt-test-card')) customElements.define('alt-test-card', class extends HTMLElement { entry?: { alt?: string }; });
    const { backend } = mockBackend({ answer: 'Boats moored in a harbour.' });
    const el = mount({ altSuggestions: { backend }, cards: { 'demo.photo': 'alt-test-card' }, callbacks: { altAccept: async () => {} } });
    await ready(el, '3kabc.png');
    el.store!.dispatch({ type: 'view/setMode', mode: 'grid' });
    await until(() => !!el.cardFor('3kabc.png'));
    const card = el.cardFor('3kabc.png') as HTMLElement & { entry?: { alt?: string } };
    expect(card.entry).toBeDefined();
    expect(card.entry!.alt).toBeUndefined();
    action(el, '3kabc.png')!.click();
    await until(() => field(el)?.value === 'Boats moored in a harbour.');
    expect(dialog(el)!.querySelector('alt-test-card')).toBeNull(); // the dialog shows the picture itself
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => !dialog(el));
    expect(el.cardFor('3kabc.png')).toBe(card);
    expect(card.entry!.alt).toBe('Boats moored in a harbour.');
  });

  it('keeps the dialog and the text when saving fails', async () => {
    const { backend } = mockBackend();
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => { throw new Error('The CMS is offline'); } } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!field(el)?.value);
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => !!dialog(el)?.querySelector('[role="alert"]'));
    expect(dialog(el)!.querySelector('[role="alert"]')!.textContent).toContain('The CMS is offline');
    expect(field(el)!.value).toBe('Sea stack at low tide.');
    expect(el.state!.listing.entries.find((e) => e.path === 'sea-stack.jpg')?.alt).toBeUndefined();
  });

  it('lets a listener hold the save with waitUntil, or take it over with preventDefault', async () => {
    const { backend } = mockBackend();
    const altAccept = vi.fn(async () => {});
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept } });
    let release!: () => void;
    el.addEventListener('eureka-alt-accept', (e) => { const ev = e as CustomEvent; ev.preventDefault(); ev.detail.waitUntil(new Promise<void>((r) => { release = r; })); });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!field(el)?.value);
    dialog(el)!.querySelector('form')!.requestSubmit();
    await until(() => !!release);
    await new Promise((r) => setTimeout(r, 20));
    expect(dialog(el)).not.toBeNull(); // still saving
    expect(dialog(el)!.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    release();
    await until(() => !dialog(el));
    expect(altAccept).not.toHaveBeenCalled();
  });

  it('offers Copy instead of Save when the host cannot store alt text', async () => {
    const { backend } = mockBackend();
    const el = mount({ altSuggestions: { backend } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!field(el)?.value);
    const d = dialog(el)!;
    expect(d.querySelector('button[type="submit"]')).toBeNull();
    expect(d.querySelector('[data-action="alt-decorative"]')).toBeNull();
    expect(d.querySelector('[data-action="alt-copy"]')).not.toBeNull();
    expect(d.textContent).toContain('cannot store alt text');
  });

  it('asks before downloading, and downloads on the click (design §4.2)', async () => {
    const { backend, calls, prepared } = mockBackend({ availability: 'downloadable' });
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!dialog(el)?.querySelector('[data-action="alt-download"]'));
    expect(dialog(el)!.textContent).toContain('never leaves your browser');
    expect(calls).toHaveLength(0);
    expect(prepared()).toBe(0);
    dialog(el)!.querySelector<HTMLButtonElement>('[data-action="alt-download"]')!.click();
    await until(() => field(el)?.value === 'Sea stack at low tide.');
    expect(prepared()).toBe(1);
  });

  it('suggests again on request, telling the host the old draft was rejected', async () => {
    let n = 0;
    const { backend } = mockBackend();
    const describe = backend.describe;
    backend.describe = async (...a) => { n++; return n === 1 ? describe(...a) : 'Waves around a rock pillar.'; };
    const rejected: string[] = [];
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {}, altReject: (_e, d) => { rejected.push(d.text); } } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => field(el)?.value === 'Sea stack at low tide.');
    dialog(el)!.querySelector<HTMLButtonElement>('[data-action="alt-suggest"]')!.click();
    await until(() => field(el)?.value === 'Waves around a rock pillar.');
    expect(rejected).toEqual(['Sea stack at low tide.']);
  });

  it('reuses a cached draft when the dialog opens again for the same file', async () => {
    const { backend, calls } = mockBackend();
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } });
    await ready(el);
    action(el, 'sea-stack.jpg')!.click();
    await until(() => !!field(el)?.value);
    dialog(el)!.querySelector<HTMLButtonElement>('[data-action="dialog-cancel"]')!.click();
    await until(() => !dialog(el));
    el.store!.dispatch({ type: 'selection/focus', path: 'sea-stack.jpg' });
    await until(() => !!action(el, 'sea-stack.jpg'));
    expect(action(el, 'sea-stack.jpg')!.textContent).toContain('Review alt text');
    action(el, 'sea-stack.jpg')!.click();
    await until(() => field(el)?.value === 'Sea stack at low tide.');
    expect(calls).toHaveLength(1);
  });

  it('does not write a draft on its own for an item that already has alt text', async () => {
    const { backend, calls } = mockBackend();
    const el = mount({ altSuggestions: { backend }, callbacks: { altAccept: async () => {} } });
    await ready(el, 'dunes.jpg');
    action(el, 'dunes.jpg')!.click();
    await until(() => !!field(el));
    await new Promise((r) => setTimeout(r, 30));
    expect(field(el)!.value).toBe('Sand dunes under a clear sky');
    expect(dialog(el)!.textContent).toContain('Current alt text: Sand dunes under a clear sky');
    expect(calls).toHaveLength(0);
  });
});
