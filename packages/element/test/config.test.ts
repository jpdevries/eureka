// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { ATTRIBUTES, buildConfig, configFromAttributes, mergeConfig } from '../src/config.js';

describe('element configuration', () => {
  it('maps attributes to config', () => {
    const el = document.createElement('eureka-browser');
    el.setAttribute('api', '/components/eureka/');
    el.setAttribute('source', '1');
    el.setAttribute('path', 'assets/img');
    el.setAttribute('mode', 'grid');
    el.setAttribute('tree-open', '');
    el.setAttribute('no-uploads', '');
    el.setAttribute('no-choose-multiple', '');
    const c = configFromAttributes(el);
    expect(c).toMatchObject({ endpoints: { api: '/components/eureka/' }, mediaSource: 1, currentDirectory: 'assets/img', mode: 'grid', treeHidden: false, allowUploads: false, allowChooseMultiple: false });
  });
  it('hide-caption-files hides paired caption sidecars; they show by default (01 CON-06)', () => {
    const el = document.createElement('eureka-browser');
    expect(buildConfig(el, undefined).hideCaptionFiles).toBe(false);
    el.setAttribute('hide-caption-files', '');
    expect(configFromAttributes(el).hideCaptionFiles).toBe(true);
    expect(ATTRIBUTES).toContain('hide-caption-files');
  });
  it('alt-suggestions carries its value, which names where pictures are described; off by default (01 CON-12d)', () => {
    const el = document.createElement('eureka-browser');
    expect(buildConfig(el, undefined).altSuggestions).toBe(false);
    el.setAttribute('alt-suggestions', 'on-device');
    expect(configFromAttributes(el).altSuggestions).toBe('on-device');
    el.setAttribute('alt-suggestions', ''); // no bare on: core leaves an empty value off, with a warning
    expect(configFromAttributes(el).altSuggestions).toBe('');
    expect(ATTRIBUTES).toContain('alt-suggestions');
  });
  it('no-quick-preview gives Expand its tab back; the preview is on by default (01 CON-12c)', () => {
    const el = document.createElement('eureka-browser');
    expect(buildConfig(el, undefined).quickPreview).toBe(true);
    el.setAttribute('no-quick-preview', '');
    expect(configFromAttributes(el).quickPreview).toBe(false);
    expect(ATTRIBUTES).toContain('no-quick-preview');
  });
  it('no-remember-location opens at source/path every time; the location is remembered by default (01 CON-11a)', () => {
    const el = document.createElement('eureka-browser');
    expect(buildConfig(el, undefined).rememberLocation).toBe(true);
    el.setAttribute('no-remember-location', '');
    expect(configFromAttributes(el).rememberLocation).toBe(false);
    expect(buildConfig(el, undefined).useLocalStorage).toBe(true); // view preferences still persist
    expect(ATTRIBUTES).toContain('no-remember-location');
  });
  it('history keeps the location in the URL; off by default (07 STATE-53)', () => {
    const el = document.createElement('eureka-browser');
    expect(buildConfig(el, undefined).history).toBe(false);
    el.setAttribute('history', '');
    expect(configFromAttributes(el).history).toBe(true);
    expect(ATTRIBUTES).toContain('history');
  });
  it('windowing renders only rows near the viewport above 300 items; a number or no-windowing changes that (10 PERF-12a)', () => {
    const el = document.createElement('eureka-browser');
    expect(buildConfig(el, undefined).windowing).toBe(300);
    el.setAttribute('windowing', '1000');
    expect(configFromAttributes(el).windowing).toBe(1000);
    el.setAttribute('windowing', 'lots');
    expect(configFromAttributes(el).windowing).toBeUndefined();
    el.setAttribute('no-windowing', '');
    expect(configFromAttributes(el).windowing).toBe(false);
    expect(ATTRIBUTES).toEqual(expect.arrayContaining(['windowing', 'no-windowing']));
  });
  it('merges json child, attributes and property in that order with nested groups', () => {
    const el = document.createElement('eureka-browser');
    el.innerHTML = '<script type="application/json" data-eureka-config>{"mode":"list","headers":{"X-A":"1"},"callbacks":{}}</script>';
    el.setAttribute('mode', 'thumb');
    const choose = () => {};
    const c = buildConfig(el, { headers: { 'X-B': '2' }, callbacks: { choose } });
    expect(c.mode).toBe('thumb');
    expect(c.headers).toEqual({ 'X-A': '1', 'X-B': '2' });
    expect(c.callbacks.choose).toBe(choose);
    expect(c.allowChoose).toBe(true); // defaults survive
  });
  it('mergeConfig lets a later part replace scalars and merge groups', () => {
    expect(mergeConfig({ mode: 'table', sort: { by: 'filename', dir: 'ascending' } }, { mode: 'grid', sort: { dir: 'descending' } })).toEqual({ mode: 'grid', sort: { by: 'filename', dir: 'descending' } });
  });
});

describe('attribute names', () => {
  it('never shadow a DOM property, so frameworks that prefer properties (React 19, Vue) keep writing attributes', () => {
    const el = document.createElement('eureka-browser');
    // `lang` is the one deliberate exception: HTMLElement.lang reflects the attribute, so setting the property is equivalent.
    const shadowed = [...ATTRIBUTES].filter((name) => name !== 'lang' && name in el);
    expect(shadowed).toEqual([]);
  });
});
