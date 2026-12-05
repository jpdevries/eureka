// @vitest-environment happy-dom
// The real element under happy-dom: inline engine, fetch answered from fixtures.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { define, type EurekaBrowser } from '../src/index.js';

const entries = [
  { directory: '/', path: 'a.svg', filename: 'a.svg', absoluteURL: '/s/a.svg', editedOn: 1700000000000, fileSize: 1234, dimensions: [10, 20] },
  { directory: '/', path: 'notes.txt', filename: 'notes.txt', absoluteURL: '/s/notes.txt', editedOn: 1700000100000, fileSize: 56 }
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
