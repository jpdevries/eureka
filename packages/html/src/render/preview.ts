// The Quick Preview (02 HTML-97): Expand's modal over the listing, with the item large. Eureka draws the dialog and
// its controls; the body is the host's element for an entry whose `card` the host mapped (HTML-97b, 01 CON-12c) and
// Eureka's own view otherwise (HTML-97a). Level 1+ only: without script Expand is the plain link.
import { displayName, previewTagFor, selectRecord, type FileEntry } from '@markuptips/eureka-core';
import { attr, html, raw, type Raw } from '../html.js';
import type { Ctx } from '../model.js';
import { hidden } from './icon.js';
import { isPlaying, media, rowTargetName } from './row.js';

/** The dialog is at most 72rem wide and never wider than the viewport: the rendition to fetch is chosen for that (HTML-66a). */
const PREVIEW_SIZES = '(min-width: 76rem) 70rem, 94vw';

/** Eureka's own view (HTML-97a): the item large, then the details the table's columns show. */
function ownView(ctx: Ctx, item: FileEntry): Raw {
  const { t, state } = ctx;
  const rec = selectRecord(state, item.path);
  const [w, h] = item.dimensions ?? [];
  const shown = displayName(item);
  const date = new Date(item.editedOn);
  const details: Array<[string, Raw | string]> = [];
  if (shown !== item.filename) details.push([t('name'), item.filename]); // the title is the display name; the filename stays the identifier (HTML-67a)
  if (rec?.dimensionsText) details.push([t('dimensions'), rec.pagesText ? `${rec.dimensionsText}, ${rec.pagesText}` : rec.dimensionsText]);
  if (rec?.sizeText) details.push([t('fileSize'), rec.sizeText]);
  if (rec?.dateLong && Number.isFinite(date.getTime())) details.push([t('editedOn'), html`<time datetime="${date.toISOString()}">${rec.dateLong}</time>`]);
  return html`<div class="eureka__preview__media">${media(ctx, item, { sizes: PREVIEW_SIZES, original: true, ...(w && h ? { width: w, height: h } : {}) })}</div>${details.length
    ? html`<dl class="eureka__preview__details">${details.map(([k, v]) => html`<div><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>` : ''}`;
}

/**
 * The host's preview element around Eureka's own view (HTML-97b). `tag` comes from the validated map (ASCII custom
 * element names only), so it is safe as a tag; everything from the entry is escaped as an attribute. The view inside
 * is the fallback until the tag is defined; after that the subtree is the host's, and the morph leaves it alone.
 */
function hostView(tag: string, item: FileEntry, view: Raw): Raw {
  return raw(`<${tag} class="eureka__preview__content"${attr('data-card', item.card ?? '').value}${attr('data-path', item.path).value}>${view.value}</${tag}>`);
}

export function previewDialog(ctx: Ctx, item: FileEntry, id: string, titleId: string): Raw {
  const { t, state, state: { config } } = ctx;
  const shown = displayName(item);
  const tag = previewTagFor(ctx.previews, item);
  const view = ownView(ctx, item);
  const single = state.view.chooseMode === 'single';
  const playing = isPlaying(ctx, item);
  // Focus starts on Close (05 KEY-B12): Space or Enter shuts what Space opened. The body is the one scroller and a tab stop, so it scrolls from the keyboard (06 A11Y-73).
  return html`<dialog class="eureka__modal eureka__greedy eureka__preview-modal" id="${id}" aria-labelledby="${titleId}" data-dialog="preview" data-path="${item.path}"><div class="eureka__modal-panel">
    <header class="eureka__preview__header"><h2 id="${titleId}">${shown}</h2><button type="button" class="eureka__preview__close" data-action="dialog-cancel" autofocus>${t('close')}</button></header>
    <div class="eureka__preview__body" role="group" aria-labelledby="${titleId}" tabindex="0">${tag ? hostView(tag, item, view) : view}</div>
    <div class="flex-bar eureka__button-bar eureka__preview__actions">
      ${single && config.allowChoose ? html`<button type="button" class="eureka__primary" data-action="choose" data-path="${item.path}">${t('choose')}${hidden(' ' + shown)}</button>` : ''}
      ${item.animated ? html`<button type="button" data-action="play" data-path="${item.path}" aria-pressed="${String(playing)}">${t(playing ? 'animation.pause' : 'animation.play')}${hidden(' ' + shown)}</button>` : ''}
      <a class="button" href="${item.absoluteURL}" target="${rowTargetName(ctx, item)}">${t('openInNewTab')}${hidden(' ' + shown)}</a>
      ${config.allowDownload ? html`<a class="button" href="${item.absoluteURL}" download="${item.filename}" data-action="download">${t('download')}${hidden(' ' + shown)}</a>` : ''}
    </div>
  </div></dialog>`;
}
