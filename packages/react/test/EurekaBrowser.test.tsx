// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';
import { EurekaBrowser, attributesFromProps, type EurekaBrowserElement } from '../src/index.js';

declare global { var IS_REACT_ACT_ENVIRONMENT: boolean | undefined; }

let root: Root | null = null;
let host: HTMLElement;
beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(async () => { if (root) await act(async () => { root!.unmount(); }); root = null; host?.remove(); });

async function mount(ui: React.ReactElement) {
  host = document.createElement('div'); document.body.append(host);
  root = createRoot(host);
  await act(async () => { root!.render(ui); });
  return host.firstElementChild as EurekaBrowserElement;
}

describe('attributesFromProps', () => {
  it('maps camelCase props to the element attributes, booleans as presence', () => {
    expect(attributesFromProps({ api: '/x/', source: 1, path: 'a/b', mode: 'grid', basePath: '/root', treeOpen: true, noUploads: true, noCrop: false, learnMore: 'https://e.x' }))
      .toEqual({ api: '/x/', source: '1', path: 'a/b', mode: 'grid', 'base-path': '/root', 'tree-open': '', 'no-uploads': '', 'learn-more': 'https://e.x' });
  });
});

describe('<EurekaBrowser>', () => {
  it('renders the element with attributes, sets config as a property and exposes the element through ref', async () => {
    const ref = createRef<EurekaBrowserElement>();
    const config = { headers: { 'X-Test': '1' } };
    const el = await mount(<EurekaBrowser ref={ref} define={false} api="/api/" source={2} mode="list" noWelcome config={config} id="b1" className="demo" />);
    expect(el.tagName.toLowerCase()).toBe('eureka-browser');
    expect(el.getAttribute('api')).toBe('/api/');
    expect(el.getAttribute('source')).toBe('2');
    expect(el.getAttribute('mode')).toBe('list');
    expect(el.hasAttribute('no-welcome')).toBe(true);
    expect(el.hasAttribute('no-uploads')).toBe(false);
    expect(el.id).toBe('b1');
    expect(el.className).toBe('demo');
    expect((el as unknown as { config: unknown }).config).toBe(config);
    expect(ref.current).toBe(el);
  });

  it('sets an api object as the element property and a string as the attribute (07 STATE-51a)', async () => {
    const client = { listSources: async () => [] } as unknown as import('@markuptips/eureka-core').EurekaApi;
    const el = await mount(<EurekaBrowser define={false} api={client} noWelcome />) as EurekaBrowserElement & { api?: unknown };
    expect(el.api).toBe(client);
    expect(el.hasAttribute('api')).toBe(false);
    await act(async () => { root!.render(<EurekaBrowser define={false} api="/api/" noWelcome />); });
    // React writes a property where the element has one of that name and an attribute otherwise; the element takes either (a string property becomes the attribute)
    expect(el.getAttribute('api') ?? el.api).toBe('/api/');
    expect(el.api).not.toBe(client);
  });

  it('renders server markup through dangerouslySetInnerHTML and children otherwise', async () => {
    const el = await mount(<EurekaBrowser define={false} markup="<form class='eureka'><p>level 0</p></form>" />);
    expect(el.querySelector('form.eureka p')?.textContent).toBe('level 0');
    await act(async () => { root!.unmount(); }); host.remove();
    const el2 = await mount(<EurekaBrowser define={false}><p>loading</p></EurekaBrowser>);
    expect(el2.textContent).toBe('loading');
  });

  it('maps the element events to handler props, reading the latest handler', async () => {
    const onChoose = vi.fn(); const onNavigate = vi.fn(); const onError = vi.fn(); const onClose = vi.fn(); const onStateChange = vi.fn();
    const el = await mount(<EurekaBrowser define={false} onChoose={onChoose} onNavigate={onNavigate} onError={onError} onClose={onClose} onStateChange={onStateChange} />);
    const items = [{ path: 'a.jpg', filename: 'a.jpg', directory: '/', absoluteURL: '/a.jpg' }];
    el.dispatchEvent(new CustomEvent('eureka-choose', { detail: { items }, bubbles: true }));
    el.dispatchEvent(new CustomEvent('eureka-navigate', { detail: { source: 0, path: 'img' }, bubbles: true }));
    el.dispatchEvent(new CustomEvent('eureka-error', { detail: { message: 'nope' }, bubbles: true }));
    el.dispatchEvent(new CustomEvent('eureka-close', { bubbles: true }));
    el.dispatchEvent(new CustomEvent('eureka-statechange', { detail: { state: { view: { mode: 'grid' } } }, bubbles: true }));
    expect(onChoose).toHaveBeenCalledWith(items, expect.any(CustomEvent));
    expect(onNavigate).toHaveBeenCalledWith({ source: 0, path: 'img' }, expect.any(CustomEvent));
    expect(onError).toHaveBeenCalledWith({ message: 'nope' }, expect.any(CustomEvent));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onStateChange).toHaveBeenCalledWith({ view: { mode: 'grid' } }, expect.any(CustomEvent));

    // a re-render with a new handler swaps what is called without re-binding
    const later = vi.fn();
    await act(async () => { root!.render(<EurekaBrowser define={false} onChoose={later} />); });
    el.dispatchEvent(new CustomEvent('eureka-choose', { detail: { items }, bubbles: true }));
    expect(later).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledTimes(1);
  });

  it('sets actions as an element property and maps eureka-action to onAction (01 CON-12a, 07 STATE-50a)', async () => {
    const onAction = vi.fn();
    const actions = [{ id: 'copy-url', label: 'Copy URL' }];
    const el = await mount(<EurekaBrowser define={false} actions={actions} onAction={onAction} />);
    expect((el as unknown as { actions: unknown }).actions).toBe(actions);
    const detail = { id: 'copy-url', scope: 'row', source: 0, entries: [{ path: 'a.jpg', filename: 'a.jpg', directory: '/', absoluteURL: '/a.jpg' }] };
    el.dispatchEvent(new CustomEvent('eureka-action', { detail, bubbles: true, cancelable: true }));
    expect(onAction).toHaveBeenCalledWith(detail, expect.any(CustomEvent));
    const next = [{ id: 'tag', label: 'Tag', scope: 'bulk' as const }];
    await act(async () => { root!.render(<EurekaBrowser define={false} actions={next} onAction={onAction} />); });
    expect((el as unknown as { actions: unknown }).actions).toBe(next);
  });

  it('turns alt text suggestions on with altSuggestions="on-device", makes onAltAccept the save, and maps the alt events (01 CON-12d, 07 STATE-50d)', async () => {
    const saved: string[] = [];
    let first = (d: { text: string }) => { saved.push(`first:${d.text}`); };
    const onAltSuggestion = vi.fn();
    const config = { headers: { 'X-Test': '1' } };
    const el = await mount(<EurekaBrowser define={false} altSuggestions="on-device" config={config} onAltAccept={(d) => first(d)} onAltSuggestion={onAltSuggestion} />);
    expect(el.getAttribute('alt-suggestions')).toBe('on-device');
    const set = (el as unknown as { config: { headers: unknown; callbacks: { altAccept: (e: unknown, t: string, d: unknown) => unknown } } }).config;
    expect(set.headers).toEqual({ 'X-Test': '1' });
    await set.callbacks.altAccept({}, 'A sea stack', { text: 'A sea stack' });
    first = (d) => { saved.push(`second:${d.text}`); }; // a new handler is used without a new config (no restart)
    await act(async () => { root!.render(<EurekaBrowser define={false} altSuggestions="on-device" config={config} onAltAccept={(d) => first(d)} onAltSuggestion={onAltSuggestion} />); });
    expect((el as unknown as { config: unknown }).config).toBe(set);
    await set.callbacks.altAccept({}, 'Dunes', { text: 'Dunes' });
    expect(saved).toEqual(['first:A sea stack', 'second:Dunes']);
    const detail = { source: 0, entry: { path: 'a.jpg' }, text: 'x', backend: 'mock', cached: false };
    el.dispatchEvent(new CustomEvent('eureka-alt-suggestion', { detail, bubbles: true }));
    expect(onAltSuggestion).toHaveBeenCalledWith(detail, expect.any(CustomEvent));
    await act(async () => { root!.render(<EurekaBrowser define={false} altSuggestions="on-device" config={config} />); });
    expect((el as unknown as { config: unknown }).config).toBe(config); // no onAltAccept: the host's config as given, so no Save
  });
});
