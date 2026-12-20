// The listing table (02 §6) with its header and empty states.
import { selectVisibleFiles, selectVisibleItems, isFile, type FileEntry, type FolderEntry, type SortBy, selectCan } from '@markuptips/eureka-core';
import { attr, classes, html, raw, type Raw } from '../html.js';
import type { Ctx } from '../model.js';
import { hidden, icon } from './icon.js';
import { row, folderRow } from './row.js';

const TILE_MODES = new Set(['thumb', 'grid', 'masonry']); // laid out in two dimensions: every arrow key moves (05 KEY-B1a)

const COLUMNS: Array<{ key: string; sort?: SortBy; label: string; cls: string }> = [
  { key: 'media', label: 'media', cls: 'eureka__th-media' },
  { key: 'name', sort: 'filename', label: 'name', cls: 'eureka__th-filename' },
  { key: 'actions', label: 'actions', cls: 'eureka__th-actions visually-hidden' },
  { key: 'dimensions', sort: 'dimensions', label: 'dimensions', cls: 'eureka__th-dimensions' },
  { key: 'fileSize', sort: 'fileSize', label: 'fileSize', cls: 'eureka__th-file-size' },
  { key: 'editedOn', sort: 'editedOn', label: 'editedOn', cls: 'eureka__th-edited-on' }
];

function header(ctx: Ctx): Raw {
  const { state, t, level } = ctx;
  const multiple = level > 0 && state.view.chooseMode === 'multiple';
  const cells = COLUMNS.filter((c) => !(level === 0 && c.key === 'actions')).map((c) => {
    const sorted = c.sort && state.view.sort.by === c.sort;
    const content = c.sort && level > 0
      ? html`<button type="button" class="eureka__sort-button" data-sort-by="${c.sort}" aria-pressed="${String(!!sorted)}">${t(c.label)} ${icon(ctx, sorted ? (state.view.sort.dir === 'ascending' ? 'sort-asc' : 'sort-desc') : 'sort')}${hidden(sorted ? ` (${t(state.view.sort.dir === 'ascending' ? 'sort.ascending' : 'sort.descending')})` : '')}</button>`
      : html`${t(c.label)}`;
    return html`<th scope="col" class="${c.cls}"${attr('aria-sort', sorted ? state.view.sort.dir : null)}>${content}</th>`;
  });
  return html`<thead><tr>${multiple ? html`<th scope="col" class="eureka__choose">${hidden(t('choose'))}</th>` : ''}${!multiple ? html`<th scope="col" class="eureka__select">${hidden(t('select'))}</th>` : ''}${cells}</tr></thead>`;
}

function emptyState(ctx: Ctx, colSpan: number): Raw {
  const { state, t, ids } = ctx;
  const cd = state.listing.path;
  let body: Raw;
  if (state.listing.status === 'loading') body = html`<span class="spinner">${icon(ctx, 'circle-o-notch')}</span><br>${t('contents.fetchingContents', { cd })}`;
  else if (state.listing.status === 'error') body = html`${state.listing.error ?? 'Error'}`;
  else if (state.view.filter) body = html`${t('search.noResults', { filter: state.view.filter })}. <a href="#${ids.id('filter')}" data-action="focus-filter">${t('search.tryAnother')}</a> ${t('grammar.or')} <a href="#${ids.id('filter')}" data-action="clear-filter">${t('search.clearFilter')}</a>.`;
  else body = html`${t('directory.appearsToBeEmpty', { cd })}${ctx.level > 0 && selectCan(state).upload ? html`<br>${t('perhapsYouWouldLikeTo')} <a href="#${ids.id('upload')}" data-action="upload">${t('upload.someFiles')}${hidden(' ' + t('grammar.to') + ' ' + cd)}</a>?` : ''}`;
  return html`<tr class="eureka__empty-row"><td colspan="${colSpan}" class="comfortable"><p class="alert-info eureka__notice" role="status">${body}</p></td></tr>`;
}

/** A row, or a keep-placeholder when its markup is unchanged since the previous render (Ctx.rowMemo). */
function memoRow(ctx: Ctx, f: FileEntry, i: number): Raw {
  const memo = ctx.rowMemo;
  if (!memo) return row(ctx, f, i);
  const markup = row(ctx, f, i).value;
  memo.next.set(f.path, markup);
  if (memo.previous.get(f.path) === markup) return html`<tr id="${ctx.ids.item('row', f.filename)}" data-eureka-keep></tr>`;
  return raw(markup);
}

/** A spacer row standing in for blocks that are not rendered (02 HTML-60b); keyed by its position so the morph keeps it. */
function spacer(ctx: Ctx, k: number, size: number | undefined): Raw {
  if (!size || size <= 0) return html``;
  return html`<tr class="eureka__spacer" id="${ctx.ids.id(`spacer-${k}`)}" aria-hidden="true" style="block-size: ${Math.round(size)}px"></tr>`;
}

/** The rows: every item, or with a window (10 PERF-12b) only its ranges, each preceded by a spacer, and one spacer after. */
function bodyRows(ctx: Ctx, items: ReturnType<typeof selectVisibleItems>): Raw[] {
  const one = (it: (typeof items)[number], i: number): Raw => (isFile(it) ? memoRow(ctx, it, i) : folderRow(ctx, it as FolderEntry, i));
  const win = ctx.level > 0 ? ctx.window : undefined;
  if (!win) return items.map(one);
  const out: Raw[] = [];
  win.ranges.forEach(([start, end], k) => {
    out.push(spacer(ctx, k, win.spacers[k]));
    for (let i = Math.max(0, start); i < Math.min(end, items.length); i++) out.push(one(items[i]!, i));
  });
  out.push(spacer(ctx, win.ranges.length, win.spacers[win.ranges.length]));
  return out;
}

export function listing(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  const files = selectVisibleFiles(state);
  const items = selectVisibleItems(state); // folders first when listFolders (02 HTML-62)
  const multiple = level > 0 && state.view.chooseMode === 'multiple';
  const colSpan = COLUMNS.length - (level === 0 ? 1 : 0) + 1; // one selection column: the radio in single mode, the checkbox in multiple
  // Level 1+: the rows are a keyboard widget (arrow keys, one tab stop), which ARIA calls a grid (02 HTML-60). Screen readers
  // switch to focus mode on a grid, so the arrow keys reach the browser instead of the virtual cursor.
  const grid = level > 0 ? raw(` role="grid" aria-describedby="${ids.id('listing-help')}"${multiple ? ' aria-multiselectable="true"' : ''}`) : '';
  const help = level > 0 ? html`<p class="visually-hidden" id="${ids.id('listing-help')}">${t(TILE_MODES.has(state.view.mode) ? 'listing.instructionsTiles' : 'listing.instructions')}</p>` : '';
  const windowed = level > 0 && !!ctx.window && items.length > 0;
  return html`${help}<table class="eureka__table" id="${ids.id('table')}" data-count="${files.length}"${grid}${windowed ? attr('aria-rowcount', items.length + 1) : ''}>
    <caption class="visually-hidden" id="${ids.id('caption')}">${t('listing.caption', { cd: state.listing.path })}, ${t('listing.count', { n: files.length })}</caption>
    ${header(ctx)}
    <tbody class="${classes({ empty: items.length === 0, eureka__windowed: windowed })}">${items.length ? bodyRows(ctx, items) : emptyState(ctx, colSpan)}</tbody>
  </table>`;
}
