// Default page renderer: the Level 0 form inside a document shell, with the
// stylesheet and icon sprite served by the handler (assetFiles).
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { escapeHtml, renderDocument, renderLevel0 } from '@markuptips/eureka-html';
import { catalogCandidates, type Catalog } from '@markuptips/eureka-core';
import type { PageContext } from './handler.js';

export interface FragmentOptions {
  /** Wrap the form in <eureka-browser> so the element bundle enhances it (Level 1+). */
  enhance?: boolean;
  /** Attributes for the <eureka-browser> host when enhancing, e.g. { api: '/' }. */
  elementAttributes?: Record<string, string>;
  /** Catalog for a request locale (09 I18N-12). Default: the files in @markuptips/eureka-core/i18n; English needs none. */
  catalog?: (lang: string) => Catalog | undefined;
  /** Where the icon sprite and other assets are served (default "/assets/"). */
  assetsBasePath?: string;
  /**
   * Wrap the fragment in `<div class="eureka-root">` (default true): the stylesheet keys its font, box sizing, container
   * and colours off that root, so without it the listing does not lay out. `false` when the host provides the root
   * itself, as the default document does. A string adds classes to it (`eureka-root--fill` gives the frame a bounded
   * height to scroll inside).
   */
  root?: boolean | string;
}

export interface DefaultRendererOptions extends FragmentOptions {
  /** URL of the stylesheet as seen by the browser (default "/assets/css/eureka.css"). */
  stylesheetHref?: string;
  /** Module scripts to include (the element bundle for Level 1+). */
  scripts?: string[];
  title?: string;
  bodyClass?: string;
  /** An id for the document's <main>, so a host's skip link can target it. */
  mainId?: string;
  /** The element bundle's URL, added to `scripts` when enhancing (default "/assets/js/eureka-browser.js"); `false` when `scripts` already names it. */
  elementScript?: string | false;
}

/**
 * The Level 0 form for a request, as a fragment: the `<form>` (03 NOJS-01) or, with `enhance`, the form inside
 * `<eureka-browser>`. A host with a page of its own (a header, navigation, a skip link) renders this into it from its
 * `renderPage` and adds the stylesheet and, when enhancing, the element bundle itself. The default renderer is this
 * fragment inside `renderDocument`.
 */
export function renderFragment(ctx: PageContext, o: FragmentOptions = {}): string {
  const basePath = ctx.basePath.endsWith('/') ? ctx.basePath : ctx.basePath + '/';
  const assets = o.assetsBasePath ?? '/assets/';
  const catalog = (o.catalog ?? loadCatalog)(ctx.lang);
  const form = renderLevel0({ sources: ctx.sources, source: { id: ctx.source.id, name: ctx.source.name }, path: ctx.path, entries: ctx.entries, tree: ctx.tree, lang: ctx.lang, basePath, locationRequested: ctx.locationRequested ?? false, ...(ctx.uploaded ? { uploaded: ctx.uploaded } : {}), ...(ctx.gotoNotFound !== undefined ? { gotoNotFound: ctx.gotoNotFound } : {}), ...(ctx.error ? { error: ctx.error } : {}), ...(catalog ? { catalog } : {}), config: { assetsBasePath: assets } });
  const attrs = Object.entries({ api: basePath, assets, lang: ctx.lang, ...(o.elementAttributes ?? {}) }).map(([k, v]) => ` ${k}="${escapeHtml(v)}"`).join('');
  const inner = o.enhance ? `<eureka-browser${attrs}>${form}</eureka-browser>` : form;
  if (o.root === false) return inner;
  return `<div class="eureka-root${typeof o.root === 'string' && o.root ? ' ' + escapeHtml(o.root) : ''}">${inner}</div>`;
}

export function createDefaultRenderer(o: DefaultRendererOptions = {}) {
  return (ctx: PageContext): string => renderDocument({
    lang: ctx.lang,
    title: o.title ?? 'Eureka Media Browser',
    stylesheets: [o.stylesheetHref ?? '/assets/css/eureka.css'],
    scripts: [...(o.scripts ?? []), ...(o.enhance && o.elementScript !== false && !(o.scripts ?? []).includes(o.elementScript ?? '/assets/js/eureka-browser.js') ? [o.elementScript ?? '/assets/js/eureka-browser.js'] : [])],
    ...(o.bodyClass ? { bodyClass: o.bodyClass } : {}),
    ...(o.mainId ? { mainId: o.mainId } : {}),
    body: renderFragment(ctx, { ...o, root: false }) // the document's own #root.eureka-root is the root
  });
}

const catalogCache = new Map<string, Catalog | undefined>();
/** Directory of the catalog files shipped with @markuptips/eureka-core (`i18n/{lang}.json`). */
export function i18nDir(): string {
  const require = createRequire(import.meta.url);
  return path.join(path.dirname(require.resolve('@markuptips/eureka-core/package.json')), 'i18n');
}
/** The catalog for a locale from @markuptips/eureka-core/i18n (full tag, then language; 09 I18N-10), or undefined for English and unknown locales. Cached. */
export function loadCatalog(lang: string): Catalog | undefined {
  if (lang.toLowerCase().startsWith('en')) return undefined;
  if (catalogCache.has(lang)) return catalogCache.get(lang);
  let found: Catalog | undefined;
  for (const tag of catalogCandidates(lang)) {
    const file = path.join(i18nDir(), `${tag}.json`);
    try { found = JSON.parse(fs.readFileSync(file, 'utf8')) as Catalog; break; } catch { /* next candidate */ }
  }
  catalogCache.set(lang, found);
  return found;
}
/** Paths of the catalog files, served at /assets/i18n/{lang}.json (the element's default `i18n` endpoint). */
export function i18nAssets(): Record<string, string> {
  const dir = i18nDir();
  let files: string[] = []; try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')); } catch { /* no catalogs */ }
  return Object.fromEntries(files.map((f) => [`/assets/i18n/${f}`, path.join(dir, f)]));
}

/** Paths of the built stylesheet and icon sprite from @markuptips/eureka-css, resolved from this package. */
export function cssAssets(): Record<string, string> {
  const require = createRequire(import.meta.url);
  const pkg = path.dirname(require.resolve('@markuptips/eureka-css/package.json'));
  return { '/assets/css/eureka.css': path.join(pkg, 'dist', 'eureka.css'), '/assets/img/icons.svg': path.join(pkg, 'assets', 'icons.svg') };
}

/** Paths of the element and worker bundles from @markuptips/eureka (built with `npm run build`). */
export function elementAssets(): Record<string, string> {
  const require = createRequire(import.meta.url);
  const dist = path.join(path.dirname(require.resolve('@markuptips/eureka/package.json')), 'dist');
  return Object.fromEntries(['eureka-browser.js', 'eureka-browser.js.map', 'eureka-worker.js', 'eureka-worker.js.map', 'eureka-filter.js', 'eureka-filter.js.map', 'eureka-alt.js', 'eureka-alt.js.map'].map((f) => [`/assets/js/${f}`, path.join(dist, f)]));
}
