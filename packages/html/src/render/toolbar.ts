// Stage header (heading, choose mode, filter) and the listing toolbar (02 §5).
import { combineSourcePath, selectFiles, VIEW_MODES, type ViewMode, selectCan, filterExamples, selectFilterContext, folderPaths } from '@markuptips/eureka-core';
import { attr, classes, html, raw, type Raw } from '../html.js';
import type { Ctx } from '../model.js';
import { hidden, icon } from './icon.js';
import { kbdHint, keyshortcuts } from './kbd.js';

const MODE_LABEL: Record<ViewMode, string> = { table: 'layout.table', thumb: 'layout.thumb', grid: 'layout.grid', list: 'layout.list', masonry: 'layout.masonry' };
const MODE_TITLE: Record<ViewMode, string> = { table: 'layout.tabular', thumb: 'layout.thumbnail', grid: 'layout.grid', list: 'layout.list', masonry: 'layout.masonry' };
const MODE_ICON: Record<ViewMode, string> = { table: 'th-list', thumb: 'th-large', grid: 'square', list: 'list', masonry: 'masonry' };

export function stageHeader(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  const cd = state.listing.path;
  const multiple = state.view.chooseMode === 'multiple';
  const chooseRadios = level > 0 && state.config.allowChooseMultiple && state.config.allowChoose ? html`<fieldset class="eureka__choose-radio"><legend>${t('chooseItems')}</legend>
      <input type="radio" id="${ids.id('choose-single')}" name="${ids.id('choose-mode')}" value="single"${attr('checked', !multiple)}><label for="${ids.id('choose-single')}">${t('choose.single')}</label>
      <input type="radio" id="${ids.id('choose-multiple')}" name="${ids.id('choose-mode')}" value="multiple"${attr('checked', multiple)}><label for="${ids.id('choose-multiple')}">${t('choose.multiple')}</label>
      ${multiple && state.config.allowInvertSelection ? html`<input type="checkbox" id="${ids.id('invert')}" name="${ids.id('invert')}"${attr('checked', state.selection.inverted)}><label for="${ids.id('invert')}">${t('invert')}${hidden(' ' + t('selection'))}</label>` : ''}
    </fieldset>` : '';
  const filter = level > 0 ? html`<search><form class="eureka__search-bar" role="search" data-form="filter">
      <label for="${ids.id('filter')}">${t('filter')}${hidden(' ' + t('contents.ofby', { cd }))}:${kbdHint(ctx, 'focusFilter')}</label>
      <input type="search" id="${ids.id('filter')}" name="eureka__filter" list="${ids.id('datalist')}" autocomplete="off" value="${state.view.filter}"${attr('placeholder', placeholder(ctx))} aria-describedby="${ids.id('filter-help')}"${keyshortcuts(ctx, 'focusFilter')}>
      <datalist id="${ids.id('datalist')}">${selectFiles(state).filter((f) => !(state.config.hideCaptionFiles && f.captionFor)).map((f) => html`<option value="${f.filename}"></option>`)}</datalist>
    <span class="visually-hidden" id="${ids.id('filter-help')}">${filterDescription(ctx)}</span></form></search>` : '';
  return html`<header class="eureka__stage__filter-view">
    <div class="eureka__heading"><h2 id="${ids.id('heading')}">${hidden(t('media.browse') + ' ')}${t('media.contents')}</h2>${level > 0 ? html`<button type="button" class="eureka__help-button" id="${ids.id('shortcuts')}" data-action="shortcuts" aria-haspopup="dialog" title="${t('shortcuts')}">${hidden(t('shortcuts'))}${icon(ctx, 'keyboard')}</button>` : ''}</div>
    ${chooseRadios}
    ${filter}
  </header>`;
}

/**
 * The filter's placeholders (02 HTML-40a). Level 1+: first a hint made of up to three qualifier examples that can match
 * something in this listing (`type:image size:>1mb modified:>2026-10`), then each example on its own, then a sample value
 * from the listing; the element advances through them on `intervals.searchBarPlaceholder`. Level 0: the sample only,
 * since its filter is plain text (07 STATE-10a).
 */
export function filterPlaceholders(ctx: Ctx): string[] {
  const files = selectFiles(ctx.state);
  const f = files[Math.floor(files.length / 2)];
  const rec = f ? ctx.state.listing.records[f.path] : undefined;
  const sample = f ? rec?.dimensionsText || rec?.sizeText || f.filename : '';
  if (ctx.level === 0) return sample ? [sample] : [];
  const examples = filterExamples(ctx.state.listing.entries, selectFilterContext(ctx.state));
  const hint = examples.filter((e) => !e.startsWith('-')).slice(0, 3).join(' ');
  return [...(hint ? [hint] : []), ...examples, ...(sample ? [sample] : [])];
}
function placeholder(ctx: Ctx): string {
  const list = filterPlaceholders(ctx);
  if (!list.length) return '';
  return list[(ctx.placeholderIndex ?? 0) % list.length]!;
}
/** Visually-hidden description of the syntax for the filter input, naming only the qualifiers live for this listing. */
function filterDescription(ctx: Ctx): string {
  const { t, state } = ctx;
  const fctx = selectFilterContext({ ...state, view: { ...state.view, filter: 'x:y' } }); // force the context on
  const files = selectFiles(state);
  const parts = [t('filter.q.type'), t('filter.q.ext'), t('filter.q.is'), t('filter.q.size'), t('filter.q.modified')];
  if (fctx.created) parts.push(t('filter.q.created'));
  if (files.some((x) => x.dimensions)) parts.push(t('filter.q.pixels'));
  if (fctx.location) parts.push(t('filter.q.location'));
  if (files.some((x) => x.tracks?.length || x.captionFor)) parts.push(t('filter.q.captions')); // 11 MS-04c
  return t('filter.describe', { list: parts.join('; ') });
}

export function directorySelector(ctx: Ctx): Raw {
  const { state, t, ids } = ctx;
  const uid = state.config.uid;
  const current = combineSourcePath(String(state.listing.source ?? ''), state.listing.path);
  const groups = state.sources.all.map((src) => {
    const nodes = state.tree.bySource[String(src.id)] ?? [];
    const flat: string[] = [];
    const walk = (ns: typeof nodes) => { for (const n of ns) { flat.push(n.cd); if (n.children) walk(n.children); } };
    walk(nodes);
    return html`<optgroup label="${src.name}" data-source="${src.id}">
      <option value="${combineSourcePath(String(src.id), '/')}"${attr('selected', combineSourcePath(String(src.id), '/') === current)}>./</option>
      ${flat.sort().map((cd) => html`<option value="${combineSourcePath(String(src.id), cd)}"${attr('selected', combineSourcePath(String(src.id), cd) === current)}>${cd}</option>`)}
    </optgroup>`;
  });
  const selectEl = html`<select id="${ids.id('browsing')}" name="eureka__media-browser_${uid}__browsing" data-control="browsing">${groups}</select>`;
  const inner = html`<label for="${ids.id('browsing')}">${t('directory.browse')}:</label> ${selectEl} ${ctx.level === 0 ? html`<button type="submit" name="eureka__action" value="navigate">${t('directory.set')}</button>` : ''}`;
  return html`<div class="eureka__media-directory-selector">${ctx.level === 0 ? inner : html`<form action="#" data-form="browsing">${inner}</form>`}</div>`;
}

/**
 * Go to folder (02 HTML-11a, 03 NOJS-32b): a path field with a native <datalist> of the folders known so far. Level 0: part of
 * the root form, with its own "Go" submit; after an unknown path the server re-renders with the typed value, `autofocus` and the
 * notice as description. Level 1+: its own form, handled by the element, whose element-local text comes in as `ctx.goto`.
 */
export function gotoField(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  const sourceId = String(state.listing.source ?? '');
  const source = state.sources.all.find((s) => String(s.id) === sourceId)?.name ?? sourceId;
  const paths = folderPaths(state.tree.bySource[sourceId] ?? []);
  const cd = state.listing.path;
  const example = cd !== '/' ? cd : (paths.find((p) => p.includes('/')) ?? paths[0] ?? '/');
  const notFound = level === 0 ? ctx.gotoNotFound : undefined;
  const value = notFound ?? (level > 0 ? ctx.goto ?? '' : '');
  const describedBy = notFound !== undefined ? `${ids.id('goto-status')} ${ids.id('goto-help')}` : ids.id('goto-help');
  const inner = html`<label for="${ids.id('goto')}">${t('goto.label')}:${kbdHint(ctx, 'goToFolder')}</label>
      <input type="text" id="${ids.id('goto')}" name="eureka__goto" list="${ids.id('goto-list')}" value="${value}" autocomplete="off" spellcheck="false" autocapitalize="off" enterkeyhint="go" aria-describedby="${describedBy}"${attr('autofocus', notFound !== undefined)}${keyshortcuts(ctx, 'goToFolder')}>
      <datalist id="${ids.id('goto-list')}">${paths.map((p) => html`<option value="${p}"></option>`)}</datalist>
      <button type="submit"${level === 0 ? raw(' name="eureka__action" value="goto"') : ''}>${t('goto.submit')}</button>
      <span class="visually-hidden" id="${ids.id('goto-help')}">${t('goto.help', { source, example })}</span>`;
  return html`<div class="eureka__goto">${level === 0 ? inner : html`<form action="#" data-form="goto">${inner}</form>`}</div>`;
}

/**
 * Refresh (02 HTML-11b): re-fetches the current folder in place (07 STATE-22). Level 1+ only; at Level 0 a reload or the
 * directory selector's Set does it. While a refresh runs the button is aria-disabled (it stays focusable) and its icon turns.
 */
export function refreshButton(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  if (level === 0) return html``;
  const busy = !!state.listing.refreshing;
  return html`<div class="eureka__refresh-wrapper"><button type="button" id="${ids.id('refresh')}" class="${classes({ eureka__refresh: true, 'eureka__refresh--busy': busy })}" data-action="refresh" title="${t('refresh.label')}"${attr('aria-disabled', busy ? 'true' : null)}${keyshortcuts(ctx, 'refresh')}>${icon(ctx, 'refresh')}${hidden(t('refresh.name', { cd: state.listing.path }))}${kbdHint(ctx, 'refresh')}</button></div>`;
}

export function uploadControl(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  if (!selectCan(state).upload) return html``;
  const cd = state.listing.path;
  const uploading = state.pending.uploading;
  const accept = state.sources.all.find((s) => String(s.id) === String(state.listing.source))?.accept; // the source's file types, so the picker offers them (01 CON-04a)
  const input = html`<input type="file" id="${ids.id('upload')}" name="eureka__uploadFiles" multiple${attr('accept', accept?.length ? accept.join(',') : null)}${attr('disabled', uploading)}${keyshortcuts(ctx, 'upload')}>`;
  const label = html`<label for="${ids.id('upload')}">${uploading ? html`<span class="spinner">${icon(ctx, 'circle-o-notch')}</span>${t('upload.dragFilesUploading')}` : t('upload.files')}${hidden(' ' + t('grammar.to') + ' ' + cd)}${level === 0 ? ':' : ''}${uploading ? '' : kbdHint(ctx, 'upload')}</label>`;
  if (level === 0) return html`<div class="eureka__upload-form"><div>${label} ${input} <button type="submit" name="eureka__action" value="upload">${t('upload.files')}</button></div></div>`;
  return html`<div class="eureka__upload-form"><form enctype="multipart/form-data" method="post" data-form="upload">${input}${label}</form></div>`;
}

export function toolbar(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  if (level === 0) return html`<div class="eureka__tree-toggle eureka__toolbar">${directorySelector(ctx)}${gotoField(ctx)}${uploadControl(ctx)}</div>`;
  const open = state.view.panelOpen;
  const toggle = html`<div><button type="button" id="${ids.id('tree-toggle')}" class="eureka__panel-toggle" aria-controls="${ids.id('pathbrowser')}" aria-expanded="${String(open)}" data-action="toggle-panel"${keyshortcuts(ctx, 'toggleSourcePanel')}>${t('panel.toggle')}${kbdHint(ctx, 'toggleSourcePanel')}</button></div>`;
  const sort = html`<form class="eureka__sort-select" data-form="sort">
      <label for="${ids.id('sort-by')}">${t('sortBy')}:</label>
      <select id="${ids.id('sort-by')}" name="eureka__sort-by" data-control="sort-by">${(['filename', 'dimensions', 'fileSize', 'editedOn'] as const).map((k) => html`<option value="${k}"${attr('selected', state.view.sort.by === k)}>${t({ filename: 'name', dimensions: 'dimensions', fileSize: 'fileSize', editedOn: 'editedOn' }[k])}</option>`)}</select>
      <label for="${ids.id('sort-dir')}">${t('sort.direction')}:</label>
      <select id="${ids.id('sort-dir')}" name="eureka__sort-direction" data-control="sort-dir">${(['ascending', 'descending'] as const).map((d) => html`<option value="${d}"${attr('selected', state.view.sort.dir === d)}>${t(d === 'ascending' ? 'sort.ascending' : 'sort.descending')}</option>`)}</select>
    </form>`;
  const modes = VIEW_MODES.filter((m) => m !== 'masonry' || state.config.allowMasonry);
  const chooser = html`<form class="eureka__layout-chooser" data-form="view"><fieldset><legend class="visually-hidden">${t('layout.viewMode')}</legend><div class="eureka__icon-radio-btns">
      ${modes.map((m) => html`<div><input type="radio" id="${ids.id('view-' + m)}" name="eureka__view" value="${m}"${attr('checked', state.view.mode === m)}><label for="${ids.id('view-' + m)}" title="${t(MODE_TITLE[m])}">${icon(ctx, MODE_ICON[m])}${hidden(t(MODE_LABEL[m]))}</label></div>`)}
      ${state.config.allowFullscreen ? html`<div><input type="checkbox" id="${ids.id('fullscreen')}" name="eureka__fullscreen"${attr('checked', state.view.fullscreen)}><label for="${ids.id('fullscreen')}" class="${classes({ 'eureka__checked-active': state.view.fullscreen })}">${hidden(t('layout.fullscreenMode'))}${icon(ctx, state.view.fullscreen ? 'compress' : 'expand')}</label></div>` : ''}
    </div></fieldset></form>`;
  return html`<div class="eureka__tree-toggle eureka__toolbar" role="toolbar" aria-label="${t('toolbar.listingControls')}">
    ${toggle}
    ${open ? '' : directorySelector(ctx)}
    ${gotoField(ctx)}
    ${refreshButton(ctx)}
    ${sort}
    ${open ? '' : uploadControl(ctx)}
    ${chooser}
  </div>`;
}
