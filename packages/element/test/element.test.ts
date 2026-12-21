// @vitest-environment happy-dom
// The real element under happy-dom: inline engine, fetch answered from fixtures.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { define, type EurekaBrowser } from '../src/index.js';

const entries = [
  { directory: '/', path: 'a.svg', filename: 'a.svg', absoluteURL: '/s/a.svg', editedOn: 1700000000000, fileSize: 1234, dimensions: [10, 20] },
  { directory: '/', path: 'notes.txt', filename: 'notes.txt', absoluteURL: '/s/notes.txt', editedOn: 1700000100000, fileSize: 56, card: 'note', words: ['one', 'two'] }
];
const respond = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost');
    if (url.pathname === '/api/media/sources/') return respond([{ id: 0, name: 'fs' }]);
    if (url.pathname === '/api/media/sources/0' && !url.searchParams.has('path')) return respond([]);
    if (url.pathname === '/api/media/sources/0') return respond(entries);
    return new Response('not found', { status: 404 });
  }));
  define();
});
afterEach(() => { document.body.innerHTML = ''; });

const until = async (pred: () => boolean, ms = 3000) => { const t0 = Date.now(); while (!pred()) { if (Date.now() - t0 > ms) throw new Error('timed out'); await new Promise((r) => setTimeout(r, 10)); } };

function mount(wrapper: (el: Element) => Element = (el) => el): EurekaBrowser {
  const el = document.createElement('eureka-browser') as EurekaBrowser;
  el.setAttribute('api', '/api/'); el.setAttribute('worker', 'inline'); el.setAttribute('no-storage', ''); el.setAttribute('no-welcome', '');
  document.body.append(wrapper(el));
  return el;
}

describe('<eureka-browser>', () => {
  it('loads the listing and chooses the focused row on Enter', async () => {
    const el = mount();
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    const chosen: string[][] = [];
    el.addEventListener('eureka-choose', (e) => chosen.push((e as CustomEvent).detail.items.map((i: { path: string }) => i.path)));
    const row = el.querySelector<HTMLElement>('tr[data-path="a.svg"]')!;
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(chosen).toEqual([['a.svg']]);
  });

  it('marks the root while the keyboard is in use and clears it on pointer use (A11Y-55)', async () => {
    const el = mount();
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    expect(el.querySelector('.eureka')!.hasAttribute('data-keyboard')).toBe(false);
    const row = el.querySelector<HTMLElement>('tr[data-path="a.svg"]')!;
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(el.querySelector('.eureka')!.getAttribute('data-keyboard')).toBe('true');
    el.setView('grid'); // survives a re-render
    await new Promise((r) => setTimeout(r, 20));
    expect(el.querySelector('.eureka')!.getAttribute('data-keyboard')).toBe('true');
    el.querySelector('.eureka')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    expect(el.querySelector('.eureka')!.hasAttribute('data-keyboard')).toBe(false);
  });

  it('keeps its keyboard shortcuts when a host puts the whole browser inside a <dialog>', async () => {
    const el = mount((e) => { const d = document.createElement('dialog'); d.append(e); return d; });
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    const chosen: string[] = [];
    el.addEventListener('eureka-choose', (e) => chosen.push(...(e as CustomEvent).detail.items.map((i: { path: string }) => i.path)));
    const row = el.querySelector<HTMLElement>('tr[data-path="notes.txt"]')!;
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(chosen).toEqual(['notes.txt']);
    // the element's own dialogs still own their keys
    const rename = new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true });
    row.dispatchEvent(rename);
    await until(() => !!el.querySelector('dialog.eureka__modal'));
    const input = el.querySelector<HTMLInputElement>('dialog.eureka__modal input')!;
    const before = chosen.length;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(chosen.length).toBe(before);
  });

  it('goes to a typed folder, fetching cut-off branches, and keeps focus on an unknown path (02 HTML-11a, 05 KEY-B6a)', async () => {
    const original = globalThis.fetch;
    const asked: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost');
      asked.push(url.pathname + url.search);
      if (url.pathname === '/api/media/sources/') return respond([{ id: 0, name: 'fs' }]);
      if (url.pathname !== '/api/media/sources/0') return new Response('not found', { status: 404 });
      if (url.searchParams.has('path')) return respond(entries);
      const at = url.searchParams.get('tree');
      if (!at) return respond([{ name: 'assets', cd: 'assets', children: [{ name: 'img', cd: 'assets/img' }] }]); // img cut off (11 MS-43)
      if (at === 'assets/img') { await new Promise((r) => setTimeout(r, 40)); return respond([{ name: 'deep', cd: 'assets/img/deep', children: [] }]); } // slow enough to still be in flight on Enter
      return new Response('{"error":"not found"}', { status: 404 });
    }) as typeof fetch;
    try {
      const el = mount();
      await until(() => el.querySelectorAll('tr[data-path]').length === 2 && !!el.querySelector('#eureka__goto-list option'));
      const root = el.querySelector<HTMLElement>('.eureka')!;
      root.focus();
      root.dispatchEvent(new KeyboardEvent('keydown', { key: 'G', code: 'KeyG', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
      const field = () => el.querySelector<HTMLInputElement>('input[name="eureka__goto"]')!;
      expect(document.activeElement).toBe(field());
      // typing past the loaded depth fetches that branch; Enter while it is still in flight waits for it instead of missing
      field().value = 'assets/img/'; field().dispatchEvent(new Event('input', { bubbles: true }));
      field().value = '/assets/img/deep/'; field().dispatchEvent(new Event('input', { bubbles: true }));
      field().form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await until(() => el.state?.listing.path === 'assets/img/deep');
      expect(asked.filter((u) => u.includes('tree=assets%2Fimg')).length).toBe(1);
      expect(el.querySelector('#eureka__goto-list option[value="assets/img/deep"]')).not.toBeNull(); // and the completion list has it
      await new Promise((r) => setTimeout(r, 20));
      expect(document.activeElement).toBe(field());
      expect(field().value).toBe('assets/img/deep');
      // an unknown path: an info notification, the same folder, the typed text and focus kept; never an alert
      field().value = 'assets/nowhere'; field().dispatchEvent(new Event('input', { bubbles: true }));
      field().form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await until(() => !!el.querySelector('.eureka__notifications--info .eureka__notification'));
      expect(el.querySelector('.eureka__notifications--info')!.textContent).toContain('There is no folder assets/nowhere in fs.');
      expect(el.querySelector('.eureka__notifications--danger')!.children.length).toBe(0);
      expect(el.state?.listing.path).toBe('assets/img/deep');
      expect(document.activeElement).toBe(field());
      expect(field().value).toBe('assets/nowhere');
      expect(field().hasAttribute('aria-invalid')).toBe(false);
      // a second miss replaces the notice instead of stacking
      field().form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 30));
      expect(el.querySelectorAll('.eureka__notifications--info .eureka__notification').length).toBe(1);
      // navigating some other way clears the field, so it never shows a stale path
      await el.navigate(0, 'assets');
      await new Promise((r) => setTimeout(r, 20));
      expect(field().value).toBe('');
    } finally { globalThis.fetch = original; }
  });
});

describe('host actions (01 CON-12a, 07 STATE-50a, 05 KEY-A1a)', () => {
  it('dispatches a cancelable eureka-action on click and shortcut, then runs the action unless cancelled', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount();
    const runs: string[][] = [];
    const run = (entries: Array<{ path: string }>) => { runs.push(entries.map((e) => e.path)); };
    el.actions = [
      { id: 'copy-url', label: 'Copy URL', keys: ['Alt+Shift+C', 'Delete'], run },
      { id: 'tag', label: 'Tag', scope: 'bulk', run }
    ];
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/"Delete" collides with deleteItem/));
    const details: Array<{ id: string; scope: string; source: unknown; entries: Array<{ path: string }> }> = [];
    el.addEventListener('eureka-action', (e) => details.push((e as CustomEvent).detail));
    const button = el.querySelector<HTMLButtonElement>('tr[data-path="a.svg"] button[data-host-action="copy-url"]')!;
    expect(button.textContent).toContain('Copy URL');
    button.click();
    expect(details.at(-1)).toMatchObject({ id: 'copy-url', scope: 'row', source: 0 });
    expect(details.at(-1)!.entries.map((e) => e.path)).toEqual(['a.svg']);
    expect(runs).toEqual([['a.svg']]);

    const row = el.querySelector<HTMLElement>('tr[data-path="notes.txt"]')!;
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'C', code: 'KeyC', altKey: true, shiftKey: true, bubbles: true, cancelable: true }));
    expect(details.at(-1)!.entries.map((e) => e.path)).toEqual(['notes.txt']);
    expect(runs.at(-1)).toEqual(['notes.txt']);

    const cancel = (e: Event) => e.preventDefault();
    el.addEventListener('eureka-action', cancel);
    button.click();
    expect(details).toHaveLength(3);
    expect(runs).toHaveLength(2); // cancelled: the event went out, run did not
    el.removeEventListener('eureka-action', cancel);
    warn.mockRestore();
  });

  it('runs bulk actions from the choose bar with the chosen items, and re-renders when the property changes', async () => {
    const el = mount();
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    expect(el.querySelector('[data-host-action]')).toBeNull();
    el.actions = [{ id: 'tag', label: 'Tag', scope: 'bulk' }];
    el.store!.dispatch({ type: 'view/setChooseMode', mode: 'multiple' });
    el.store!.dispatch({ type: 'selection/toggle', path: 'a.svg', checked: true });
    el.store!.dispatch({ type: 'selection/toggle', path: 'notes.txt', checked: true });
    await until(() => !!el.querySelector('.eureka__choose-bar button[data-host-action="tag"]'));
    const details: Array<{ scope: string; entries: Array<{ path: string }> }> = [];
    el.addEventListener('eureka-action', (e) => details.push((e as CustomEvent).detail));
    el.querySelector<HTMLButtonElement>('.eureka__choose-bar button[data-host-action="tag"]')!.click();
    expect(details).toHaveLength(1);
    expect(details[0]!.scope).toBe('bulk');
    expect(details[0]!.entries.map((e) => e.path).sort()).toEqual(['a.svg', 'notes.txt']);
    el.actions = [];
    expect(el.querySelector('[data-host-action]')).toBeNull();
  });

  it('reads actions from the configuration when the property is not set', async () => {
    const el = document.createElement('eureka-browser') as EurekaBrowser;
    el.config = { actions: [{ id: 'reveal', label: 'Reveal', appliesTo: 'both' }] };
    el.setAttribute('api', '/api/'); el.setAttribute('worker', 'inline'); el.setAttribute('no-storage', ''); el.setAttribute('no-welcome', '');
    document.body.append(el);
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    expect(el.querySelectorAll('button[data-host-action="reveal"]').length).toBe(2);
  });
});

describe('host-defined cards (01 CON-12b, 02 HTML-66i, 07 STATE-50b, STATE-52a)', () => {
  it('puts the host\'s element in the tile, hands it the entry once the tag is defined, and leaves what it draws alone', async () => {
    const el = mount();
    el.cards = { note: 'note-card-a' };
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    expect(el.querySelector('.eureka__card')).toBeNull(); // table mode keeps the picture
    expect(el.cardFor('notes.txt')).toBeNull();
    el.setView('grid');
    await until(() => !!el.querySelector('note-card-a.eureka__card'));
    const card = el.cardFor('notes.txt') as HTMLElement & { entry?: { path: string; words?: string[] } };
    expect(card.dataset.card).toBe('note');
    expect(card.parentElement!.classList.contains('eureka__td-media')).toBe(true);
    expect(card.firstElementChild).not.toBeNull(); // the picture (here the file placeholder) is the fallback
    expect(el.cardFor('a.svg')).toBeNull(); // names no card
    expect(Object.prototype.hasOwnProperty.call(card, 'entry')).toBe(false); // nothing is set before the tag is defined

    const handed: Array<{ path: string; words?: string[] }> = [];
    class NoteCard extends HTMLElement {
      #entry: { path: string; words?: string[] } | undefined;
      get entry() { return this.#entry; }
      set entry(v) { this.#entry = v; if (v) handed.push(v); this.innerHTML = `<p class="words">${(v?.words ?? []).join(', ')}</p>`; this.setAttribute('face', 'front'); }
    }
    customElements.define('note-card-a', NoteCard);
    await until(() => handed.length === 1);
    expect(handed[0]).toMatchObject({ path: 'notes.txt', words: ['one', 'two'] }); // extra fields reach the card

    // a redraw (focus moves, the row's markup changes) keeps the card's node, its children and its own attribute
    const row = el.querySelector<HTMLElement>('tr[data-path="notes.txt"]')!;
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 30));
    expect(el.cardFor('notes.txt')).toBe(card);
    expect(card.querySelector('.words')!.textContent).toBe('one, two');
    expect(card.getAttribute('face')).toBe('front');
    expect(handed).toHaveLength(1); // the same entry object is not handed twice

    await el.refresh(); // a different object for the same path
    await until(() => handed.length === 2);
    expect(el.cardFor('notes.txt')).toBe(card);

    el.cards = {}; // no mapping: the picture comes back
    await until(() => !el.querySelector('.eureka__card'));
    expect(el.querySelector('tr[data-path="notes.txt"] .eureka__td-media')!.firstElementChild).not.toBeNull();
  });

  it('reads cards from the configuration, drops a bad pair with a warning, and the property wins', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const el = mount();
    el.config = { cards: { note: 'note-card-b', bad: 'div' }, mode: 'grid' };
    await until(() => !!el.querySelector('note-card-b.eureka__card'));
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/card "bad" needs the tag of a custom element/));
    el.cards = { note: 'note-card-c' };
    await until(() => !!el.querySelector('note-card-c.eureka__card'));
    expect(el.querySelector('note-card-b')).toBeNull(); // another tag applies: the element is replaced
    warn.mockRestore();
  });
});

describe('Escape belongs to the innermost layer (05 KEY-B5a)', () => {
  /** A host "dialog" that closes on any Escape it hears while bubbling, as most hand-written modals do. */
  const host = () => {
    const heard: KeyboardEvent[] = [];
    const wrap = document.createElement('div');
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') heard.push(e); });
    return { heard, wrap };
  };
  const escape = (target: Element) => { const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); target.dispatchEvent(e); return e; };
  const ready = async (h: ReturnType<typeof host>) => {
    const el = mount((e) => { h.wrap.append(e); return h.wrap; });
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    return el;
  };

  it('leaves an Escape nothing inside uses to the host: not cancelled, not stopped', async () => {
    const h = host(); const el = await ready(h);
    const row = el.querySelector<HTMLElement>('tr[data-path="a.svg"]')!;
    row.focus();
    const e = escape(row);
    expect(e.defaultPrevented).toBe(false);
    expect(h.heard).toHaveLength(1);
    expect(el.dismiss()).toBe(false);
  });

  it('keeps an Escape that clears the checked items', async () => {
    const h = host(); const el = await ready(h);
    el.store!.dispatch({ type: 'view/setChooseMode', mode: 'multiple' });
    el.store!.dispatch({ type: 'selection/toggle', path: 'a.svg', checked: true });
    const row = el.querySelector<HTMLElement>('tr[data-path="a.svg"]')!;
    row.focus();
    const e = escape(row);
    expect(e.defaultPrevented).toBe(true);
    expect(h.heard).toHaveLength(0);
    expect(el.state!.selection.checked).toEqual([]);
    escape(row); // nothing left to clear: the next one is the host's
    expect(h.heard).toHaveLength(1);
    el.store!.dispatch({ type: 'selection/toggle', path: 'a.svg', checked: true });
    expect(el.dismiss()).toBe(true); // the same step for a host that hears the key first
    expect(el.state!.selection.checked).toEqual([]);
    expect(el.dismiss()).toBe(false);
  });

  it('clears the filter on Escape while it has focus and holds text, then lets go', async () => {
    const h = host(); const el = await ready(h);
    const type = (text: string) => { const f = el.querySelector<HTMLInputElement>('input[name="eureka__filter"]')!; f.focus(); f.value = text; f.dispatchEvent(new Event('input', { bubbles: true })); return f; };
    type('notes');
    await until(() => el.querySelectorAll('tr[data-path]').length === 1);
    const e = escape(el.querySelector('input[name="eureka__filter"]')!);
    expect(e.defaultPrevented).toBe(true);
    expect(h.heard).toHaveLength(0);
    expect(el.state!.view.filter).toBe('');
    await until(() => el.querySelectorAll('tr[data-path]').length === 2);
    expect(el.querySelector<HTMLInputElement>('input[name="eureka__filter"]')!.value).toBe('');
    escape(el.querySelector('input[name="eureka__filter"]')!); // empty now
    expect(h.heard).toHaveLength(1);
    type('a.');
    expect(el.dismiss()).toBe(true);
    expect(el.state!.view.filter).toBe('');
  });

  it('keeps Escape inside its own dialog from the host, and dismiss() closes that dialog first', async () => {
    const h = host(); const el = await ready(h);
    el.store!.dispatch({ type: 'view/setChooseMode', mode: 'multiple' });
    el.store!.dispatch({ type: 'selection/toggle', path: 'a.svg', checked: true });
    const row = el.querySelector<HTMLElement>('tr[data-path="notes.txt"]')!;
    row.focus();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
    await until(() => !!el.querySelector('dialog.eureka__modal[open]'));
    const e = escape(el.querySelector('dialog.eureka__modal input')!);
    expect(h.heard).toHaveLength(0);
    expect(e.defaultPrevented).toBe(false); // closing stays the browser's own doing
    expect(el.dismiss()).toBe(true);
    await until(() => !el.querySelector('dialog.eureka__modal[open]') && el.state!.dialog === null);
    expect(el.state!.selection.checked).toEqual(['a.svg']); // one layer per call
    expect(el.dismiss()).toBe(true);
    expect(el.state!.selection.checked).toEqual([]);
  });
});

describe('the directory tree is one tab stop (05 KEY-B13, 02 HTML-32)', () => {
  const tree = [
    { name: 'assets', cd: 'assets', children: [{ name: 'img', cd: 'assets/img', children: [{ name: 'redwoods', cd: 'assets/img/redwoods', children: [] }] }, { name: 'docs', cd: 'assets/docs', children: [] }] },
    { name: 'lazy', cd: 'lazy' }, // not expanded by the server (11 MS-43)
    { name: 'none', cd: 'none' }, // nor this one, which turns out to hold no directories
    { name: 'uploads', cd: 'uploads', children: [] }
  ];
  const asked: string[] = [];
  let original: typeof fetch;
  const serve = () => {
    original = globalThis.fetch; asked.length = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input instanceof Request ? input.url : input), 'http://localhost');
      asked.push(url.pathname + url.search);
      if (url.pathname === '/api/media/sources/') return respond([{ id: 0, name: 'fs' }]);
      if (url.pathname !== '/api/media/sources/0') return new Response('not found', { status: 404 });
      if (url.searchParams.has('path')) return respond(entries);
      const at = url.searchParams.get('tree');
      if (!at) return respond(tree);
      if (at === 'lazy') return respond([{ name: 'deep', cd: 'lazy/deep', children: [] }]);
      if (at === 'none') return respond([]);
      return new Response('{"error":"not found"}', { status: 404 });
    }) as typeof fetch;
  };
  const item = (el: Element, cd: string) => el.querySelector<HTMLElement>(`.eureka__tree-link[data-cd="${cd}"]`)!;
  const stops = (el: Element) => Array.from(el.querySelectorAll<HTMLElement>('.eureka__tree [tabindex="0"]')).map((s) => s.dataset.cd);
  const focused = () => (document.activeElement as HTMLElement | null)?.dataset.cd;
  const settle = () => new Promise((r) => setTimeout(r, 30));
  /** Press a key on the focused element; a disclosure the key opened or closed reports it as a browser would. */
  const press = async (key: string, init: KeyboardEventInit = {}) => {
    const open = new Map(Array.from(document.querySelectorAll('details')).map((d) => [d, d.open]));
    const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    document.activeElement!.dispatchEvent(ev);
    for (const [d, was] of open) if (d.isConnected && d.open !== was) d.dispatchEvent(new Event('toggle'));
    await settle();
    return ev;
  };
  const start = async () => {
    const el = mount();
    await until(() => el.querySelectorAll('.eureka__tree-link').length === 8); // closed directories' children are in the markup, not shown
    return el;
  };

  it('has one tab stop, at the current directory, and no disclosure in the tab order', async () => {
    serve();
    try {
      const el = await start();
      expect(el.querySelector('.eureka__tree [role="tree"]')).not.toBeNull();
      expect(Array.from(el.querySelectorAll('.eureka__tree-link')).every((l) => l.getAttribute('role') === 'treeitem')).toBe(true);
      expect(stops(el)).toEqual(['/']);
      expect(Array.from(el.querySelectorAll('.eureka__tree summary')).every((s) => s.getAttribute('tabindex') === '-1')).toBe(true);
      await el.navigate(0, 'assets/img');
      await until(() => el.state?.listing.path === 'assets/img'); await settle();
      expect(stops(el)).toEqual(['assets/img']); // its ancestors opened, and the stop follows the directory
    } finally { globalThis.fetch = original; }
  });

  it('moves with the arrow keys, Home and End, opens and closes with Right and Left, and takes the tab stop along', async () => {
    serve();
    try {
      const el = await start();
      item(el, '/').focus();
      expect((await press('ArrowDown')).defaultPrevented).toBe(true);
      expect(focused()).toBe('assets');
      expect(stops(el)).toEqual(['assets']);
      await press('ArrowDown'); expect(focused()).toBe('lazy'); // assets is closed: its children are not shown
      await press('ArrowUp'); expect(focused()).toBe('assets');
      await press('ArrowRight'); // opens, and focus stays
      expect(focused()).toBe('assets');
      expect(el.state?.tree.open).toContain('assets');
      expect(item(el, 'assets').getAttribute('aria-expanded')).toBe('true');
      await press('ArrowRight'); expect(focused()).toBe('assets/img'); // then into the first subdirectory
      await press('ArrowRight'); expect(focused()).toBe('assets/img');
      await press('ArrowRight'); expect(focused()).toBe('assets/img/redwoods');
      await press('ArrowRight'); expect(focused()).toBe('assets/img/redwoods'); // nothing to open
      await press('ArrowLeft'); expect(focused()).toBe('assets/img'); // to the parent
      await press('ArrowLeft'); // closes, and focus stays
      expect(focused()).toBe('assets/img');
      expect(el.state?.tree.open).not.toContain('assets/img');
      await press('ArrowDown'); expect(focused()).toBe('assets/docs'); // redwoods is hidden again
      await press('End'); expect(focused()).toBe('uploads');
      await press('ArrowDown'); expect(focused()).toBe('uploads'); // no wrapping
      await press('Home'); expect(focused()).toBe('/');
      await press('ArrowLeft'); expect(focused()).toBe('/'); // the root stays open and has no parent
      expect(item(el, '/').previousElementSibling).toHaveProperty('open', true);
      expect(stops(el)).toEqual(['/']);
      // a key held with a modifier is not the tree's
      expect((await press('ArrowDown', { shiftKey: true })).defaultPrevented).toBe(false);
      expect(focused()).toBe('/');
    } finally { globalThis.fetch = original; }
  });

  it('opens a directory the server has not expanded by fetching that level', async () => {
    serve();
    try {
      const el = await start();
      item(el, 'lazy').focus();
      expect(item(el, 'lazy').getAttribute('aria-expanded')).toBe('false');
      await press('ArrowRight');
      await until(() => !!item(el, 'lazy/deep'));
      expect(asked.some((u) => u.includes('tree=lazy'))).toBe(true);
      expect(focused()).toBe('lazy');
      await press('ArrowRight'); expect(focused()).toBe('lazy/deep');
      // one that holds no directories becomes a leaf, and the focus stays on it through that redraw
      item(el, 'none').focus();
      await press('ArrowRight');
      await until(() => !item(el, 'none').hasAttribute('aria-expanded'));
      expect(item(el, 'none').previousElementSibling?.className).toBe('eureka__tree-leaf');
      expect(focused()).toBe('none');
      expect(stops(el)).toEqual(['none']);
    } finally { globalThis.fetch = original; }
  });

  it('Enter and Space go into the directory with focus kept, and a held key acts once', async () => {
    serve();
    try {
      const el = await start();
      item(el, 'uploads').focus();
      expect((await press('Enter')).defaultPrevented).toBe(true);
      await until(() => el.state?.listing.path === 'uploads'); await settle();
      expect(focused()).toBe('uploads');
      expect(item(el, 'uploads').getAttribute('aria-current')).toBe('page');
      expect(stops(el)).toEqual(['uploads']);
      item(el, 'assets').focus();
      const before = asked.length;
      await press(' ', { repeat: true });
      expect(asked.length).toBe(before);
      expect((await press(' ')).defaultPrevented).toBe(true);
      await until(() => el.state?.listing.path === 'assets');
    } finally { globalThis.fetch = original; }
  });

  it('a character moves to the next directory starting with it, and a bound character keeps its binding', async () => {
    serve();
    try {
      const el = await start();
      item(el, '/').focus();
      await press('u'); expect(focused()).toBe('uploads');
      await new Promise((r) => setTimeout(r, 520)); // a new run
      await press('l'); expect(focused()).toBe('lazy');
      await new Promise((r) => setTimeout(r, 520));
      await press('a'); await press('s'); expect(focused()).toBe('assets'); // typed together: "as"
      await new Promise((r) => setTimeout(r, 520));
      await press('z'); expect(focused()).toBe('assets'); // no match: nothing moves
      await press('?');
      await until(() => !!el.querySelector('dialog.eureka__shortcuts-modal'));
      expect(el.querySelector('dialog.eureka__shortcuts-modal')!.textContent).toContain('In the directory tree');
    } finally { globalThis.fetch = original; }
  });

  it('a click on a disclosure leaves focus on its tree item', async () => {
    serve();
    try {
      const el = await start();
      const toggle = item(el, 'assets').previousElementSibling as HTMLDetailsElement;
      const summary = toggle.querySelector('summary')!;
      summary.focus(); // as a click does
      toggle.open = true; toggle.dispatchEvent(new Event('toggle'));
      await settle();
      expect(focused()).toBe('assets');
      expect(stops(el)).toEqual(['assets']);
      expect(el.state?.tree.open).toContain('assets');
    } finally { globalThis.fetch = original; }
  });
});

describe('the host\'s own API client: the `api` property (07 STATE-51a)', () => {
  // What a static site reading another service passes: one read-only source, folders that do not nest, records with
  // no preview, every change refused, and no archive to offer.
  class Refused extends Error { constructor(message: string, readonly status: number) { super(message); } }
  function client(label: string, over: Record<string, unknown> = {}) {
    const calls: string[] = [];
    const none = { upload: false, createDirectory: false, rename: false, delete: false, move: false }; // READ_ONLY
    const record = (name: string) => ({ directory: 'app.example.note', path: `app.example.note/${name}.json`, filename: `${name}.json`, title: `${label} ${name}`, absoluteURL: `https://pds.example/${label}/${name}`, editedOn: 1700000000000, fileSize: 40, card: 'app.example.note', atproto: { did: 'did:plc:x', cid: `cid-${name}`, rkey: name } });
    const refuse = async () => { calls.push('mutation'); throw new Refused(`${label} is read-only`, 403); };
    const api = {
      listSources: async () => { calls.push('listSources'); return [{ id: 1, name: label, capabilities: none }]; },
      listTree: async () => { calls.push('listTree'); return [{ cd: 'blobs', name: 'blobs', children: [] }, { cd: 'app.example.note', name: 'app.example.note', children: [] }]; },
      listDirectory: async (_source: unknown, path: string) => {
        calls.push(`listDirectory ${path}`);
        if (path === '/' || path === '') return [{ directory: '/', path: 'blobs', foldername: 'blobs' }, { directory: '/', path: 'app.example.note', foldername: 'app.example.note' }];
        if (path === 'app.example.note') return [record('one'), record('two'), record('three')];
        if (path === 'blobs') return [{ directory: 'blobs', path: 'blobs/a.jpg', filename: 'a.jpg', absoluteURL: 'https://pds.example/blob/a', absolutePreviewURL: 'https://cdn.example/thumb/a', editedOn: 0, fileSize: 9, dimensions: [4, 3], alt: 'A' }];
        throw new Refused('No such folder', 404);
      },
      upload: refuse, createDirectory: refuse, rename: refuse, move: refuse, copy: refuse, remove: refuse, removeMany: refuse,
      zipRequest: () => { calls.push('zipRequest'); throw new Error('a static site cannot build an archive'); },
      ...over
    } as unknown as import('@markuptips/eureka-core').EurekaApi;
    return { api, calls };
  }
  function mountWith(api: unknown, attrs: Record<string, string> = {}): EurekaBrowser {
    const el = document.createElement('eureka-browser') as EurekaBrowser;
    for (const [k, v] of Object.entries({ 'no-storage': '', 'no-welcome': '', source: '1', path: 'app.example.note', ...attrs })) el.setAttribute(k, v);
    (el as unknown as { api: unknown }).api = api; // before it connects
    document.body.append(el);
    return el;
  }
  const fetched = () => (globalThis.fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.length;
  const rows = (el: Element) => [...el.querySelectorAll('tr[data-path]')].map((r) => r.getAttribute('data-path'));

  it('lists from the object, set before the element connects, and fetches nothing', async () => {
    const before = fetched();
    const { api, calls } = client('ann');
    const el = mountWith(api);
    await until(() => rows(el).length === 3);
    expect(rows(el)).toEqual(['app.example.note/one.json', 'app.example.note/three.json', 'app.example.note/two.json']);
    expect(calls).toEqual(expect.arrayContaining(['listSources', 'listTree', 'listDirectory app.example.note']));
    expect(fetched()).toBe(before); // nothing went to a REST endpoint: the engine ran inline against the object
    expect((el as unknown as { api: unknown }).api).toBe(api);
    expect(el.querySelector('tr[data-path="app.example.note/one.json"] img')).toBeNull(); // no preview and no server: the file icon
    expect(el.querySelector('tr[data-path="app.example.note/one.json"] .eureka__file-placeholder')).not.toBeNull();
    const chosen: unknown[] = [];
    el.addEventListener('eureka-choose', (e) => chosen.push(...(e as CustomEvent).detail.items));
    const row = el.querySelector<HTMLElement>('tr[data-path="app.example.note/two.json"]')!;
    row.focus(); row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(chosen).toMatchObject([{ path: 'app.example.note/two.json', title: 'ann two', atproto: { did: 'did:plc:x', cid: 'cid-two' } }]); // what the object returned, extra fields included
  });

  it('wins over the api attribute, and gives way to it when cleared', async () => {
    const before = fetched();
    const { api } = client('ann');
    const el = mountWith(api, { api: '/api/', source: '', path: '' });
    await until(() => rows(el).length === 2 && rows(el).includes('blobs'));
    expect(fetched()).toBe(before);
    (el as unknown as { api: unknown }).api = undefined; // the attribute answers again: the REST fixtures of this file
    await until(() => rows(el).includes('a.svg'));
    expect(fetched()).toBeGreaterThan(before);
    expect((el as unknown as { api: unknown }).api).toBe('/api/');
  });

  it('restarts with a new object when the property is set again', async () => {
    const ann = client('ann'), ben = client('ben');
    const el = mountWith(ann.api);
    await until(() => rows(el).length === 3);
    expect(el.textContent).toContain('ann one');
    (el as unknown as { api: unknown }).api = ben.api;
    await until(() => (el.textContent ?? '').includes('ben one'));
    expect(el.textContent).not.toContain('ann one');
    expect(ben.calls).toContain('listDirectory app.example.note');
    const asked = ben.calls.length;
    (el as unknown as { api: unknown }).api = ben.api; // the same object: nothing restarts
    await new Promise((r) => setTimeout(r, 30));
    expect(ben.calls.length).toBe(asked);
  });

  it('takes a string as the api attribute, for a framework that writes properties', async () => {
    const { api } = client('ann');
    const el = mountWith(api);
    await until(() => rows(el).length === 3);
    (el as unknown as { api: unknown }).api = '/api/';
    expect(el.getAttribute('api')).toBe('/api/');
    el.setAttribute('source', '0'); el.setAttribute('path', '/');
    await until(() => rows(el).includes('a.svg'));
    (el as unknown as { api: unknown }).api = null; // no object in force: the attribute goes
    expect(el.hasAttribute('api')).toBe(false);
  });

  it('offers no changes on a read-only source, and reports a failed listing in the object\'s words', async () => {
    const { api, calls } = client('ann');
    const el = mountWith(api, { path: 'app.example.nothing' });
    const errors: string[] = [];
    el.addEventListener('eureka-error', (e) => errors.push((e as CustomEvent).detail.message));
    await until(() => errors.length > 0);
    expect(errors[0]).toContain('No such folder');
    expect(el.querySelector('[data-action="upload"], [data-action="create-directory"], [data-action="rename"], [data-action="delete"]')).toBeNull();
    expect(calls).not.toContain('mutation');
  });

  it('asks the object for the bulk download, and says so when it has none to give', async () => {
    const { api, calls } = client('ann');
    const el = mountWith(api, {});
    el.config = { callbacks: { choose: () => {} } };
    await until(() => rows(el).length === 3);
    const pick = (el: EurekaBrowser) => {
      el.store!.dispatch({ type: 'view/setChooseMode', mode: 'multiple' });
      el.store!.dispatch({ type: 'selection/toggle', path: 'app.example.note/one.json', checked: true });
      el.store!.dispatch({ type: 'selection/toggle', path: 'app.example.note/three.json', checked: true });
    };
    const select = async (el: EurekaBrowser) => {
      pick(el);
      await until(() => !!el.querySelector('form[data-form="download-many"]'));
      return el.querySelector<HTMLFormElement>('form[data-form="download-many"]')!;
    };
    const form = await select(el);
    const errors: string[] = [];
    el.addEventListener('eureka-error', (e) => errors.push((e as CustomEvent).detail.message));
    const submit = new Event('submit', { bubbles: true, cancelable: true });
    form.dispatchEvent(submit);
    expect(calls).toContain('zipRequest');
    expect(submit.defaultPrevented).toBe(true); // nothing is posted anywhere
    expect(errors).toEqual(['Could not download the items: a static site cannot build an archive']);

    const zips: unknown[][] = [];
    const giving = client('ben', { zipRequest: (...a: unknown[]) => { zips.push(a); return { url: 'https://archive.example/zip', fields: [['repo', 'did:plc:x'], ['file', 'one.json'], ['file', 'three.json']] }; } });
    const other = mountWith(giving.api, {});
    other.config = { callbacks: { choose: () => {} } };
    await until(() => rows(other).length === 3);
    const form2 = await select(other);
    const submit2 = new Event('submit', { bubbles: true, cancelable: true });
    form2.addEventListener('submit', (e) => e.preventDefault()); // happy-dom would try to navigate
    form2.dispatchEvent(submit2);
    expect(zips).toEqual([[1, 'app.example.note', ['one.json', 'three.json']]]);
    expect(form2.getAttribute('action')).toBe('https://archive.example/zip');
    expect([...new FormData(form2)].map(([k, v]) => [k, v])).toEqual(expect.arrayContaining([['repo', 'did:plc:x'], ['file', 'one.json'], ['file', 'three.json']]));
    expect(form2.querySelector('input[name="zip_file[]"], input[name="cs"]')).toBeNull(); // the object's fields, not the REST ones

    const hidden = mountWith(client('cy').api, { 'no-download': '' });
    hidden.config = { callbacks: { choose: () => {} } };
    await until(() => rows(hidden).length === 3);
    pick(hidden);
    await until(() => !!hidden.querySelector('.eureka__choose-bar .eureka__primary')?.textContent?.includes('2'));
    expect(hidden.querySelector('form[data-form="download-many"]')).toBeNull(); // no-download: the object is never asked
  });
});

describe('the `api` property set before the element is defined (07 STATE-51a)', () => {
  it('lifts an object, and a string becomes the attribute', async () => {
    const late = document.createElement('eureka-late') as EurekaBrowser;
    const api = { listSources: async () => [{ id: 1, name: 'late' }], listTree: async () => [], listDirectory: async () => [{ directory: '/', path: 'x.txt', filename: 'x.txt', absoluteURL: '/x.txt', editedOn: 0, fileSize: 1 }] };
    (late as unknown as { api: unknown }).api = api;
    late.setAttribute('no-storage', ''); late.setAttribute('no-welcome', '');
    const text = document.createElement('eureka-late') as EurekaBrowser;
    (text as unknown as { api: unknown }).api = '/api/';
    text.setAttribute('no-storage', ''); text.setAttribute('no-welcome', ''); text.setAttribute('worker', 'inline');
    document.body.append(late, text);
    customElements.define('eureka-late', class extends (define() as typeof HTMLElement) {});
    customElements.upgrade?.(late); customElements.upgrade?.(text);
    await until(() => late.querySelectorAll('tr[data-path]').length === 1);
    expect((late as unknown as { api: unknown }).api).toBe(api);
    expect(Object.prototype.hasOwnProperty.call(late, 'api')).toBe(false);
    await until(() => text.querySelectorAll('tr[data-path]').length === 2);
    expect(text.getAttribute('api')).toBe('/api/');
  });
});
