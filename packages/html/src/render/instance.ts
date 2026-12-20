// The instance root: Level 0 form (03) or the enhanced <div> (02 §1-2).
import { normalizeGotoPath } from '@markuptips/eureka-core';
import { attr, classes, html, jsonForScript, type Raw } from '../html.js';
import { hydrationState, type Ctx } from '../model.js';
import { notifications, pathBar, chooseBar } from './bars.js';
import { dialogs } from './dialogs.js';
import { contextMenu } from './menu.js';
import { listing } from './listing.js';
import { sourcePanel } from './panel.js';
import { stageHeader, toolbar } from './toolbar.js';
import { hidden } from './icon.js';

export function instance(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  const mode = state.view.mode;
  const cls = classes('eureka', `eureka__view-mode__${mode}`, { 'eureka__choose-multiple': level > 0 && state.view.chooseMode === 'multiple', 'eureka__server-side': level === 0, 'eureka__enlarge-focused-rows': state.config.enlargeFocusedRows, 'eureka__uploading': state.pending.uploading });
  const body = html`<div class="eureka__browse-content"${attr('inert', level > 0 && state.dialog !== null)}>
      ${level > 0 ? sourcePanel(ctx) : ''}
      <div class="eureka__stage">
        ${stageHeader(ctx)}
        ${toolbar(ctx)}
        <div class="eureka__table-wrapper">${listing(ctx)}</div>
      </div>
    </div>`;
  const textLang = state.locale.catalogStatus === 'error' ? 'en' : state.locale.tag; // the language of the text, not the formatting locale (09 I18N-11)
  if (level === 0) {
    const uploaded = ctx.uploaded?.length ? html`<p class="alert-info eureka__notice" role="status">${t('uploaded.nFiles', { n: ctx.uploaded.length, cd: state.listing.path })}</p>` : '';
    const source = state.sources.all.find((s) => String(s.id) === String(state.listing.source))?.name ?? String(state.listing.source ?? '');
    const notFound = ctx.gotoNotFound !== undefined ? html`<p class="alert-info eureka__notice" role="status" id="${ids.id('goto-status')}">${t('goto.notFound', { path: normalizeGotoPath(ctx.gotoNotFound), source })}</p>` : ''; // 03 NOJS-32b
    const error = ctx.error ? html`<p class="alert-danger eureka__notice eureka__dangerous" role="alert" id="${ids.id('error')}" tabindex="-1" autofocus>${ctx.error}</p>` : ''; // 03 NOJS-35: focused on load, so it is the first thing read
    return html`<form class="${cls}" method="post" action="${state.config.basePath}" enctype="multipart/form-data" lang="${textLang}" data-view="${mode}" data-choose="single" data-level="0">
      <input type="hidden" name="eureka__mediaSourceId" value="${String(state.listing.source ?? '')}">
      <input type="hidden" name="eureka__upload-dir" value="${state.listing.path}">
      ${error}${uploaded}${notFound}
      ${body}
      ${chooseBar(ctx)}
    </form>
    <script type="application/json" id="${ids.id('state')}">${jsonForScript(hydrationState(state, { requested: ctx.locationRequested ?? false }))}</script>${ctx.catalog ? html`
    <script type="application/json" id="${ids.id('catalog')}" lang="${state.locale.tag}">${jsonForScript(ctx.catalog)}</script>` : ''}`;
  }
  return html`<div class="${cls}" lang="${textLang}" data-view="${mode}" data-choose="${state.view.chooseMode}" data-level="1"${attr('data-hints', state.view.hints ? null : 'false')} tabindex="-1" role="region" aria-label="${t('media.browser')}">
    ${notifications(ctx)}
    ${body}
    ${pathBar(ctx)}
    ${chooseBar(ctx)}
    ${dialogs(ctx)}
    ${contextMenu(ctx)}
    ${hidden(html`<span aria-live="polite" id="${ids.id('announcer')}" data-announcer></span>`)}
  </div>`;
}
