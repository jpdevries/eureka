// The row context menu (02 HTML-71, 05 KEY-29): one popover per instance, rendered for the row the
// element marks as its context target (Ctx.contextMenu), with the same actions, hints and
// data-action/data-path attributes as the row toolbar, so the element's click handling applies.
import { displayName, selectVisibleFiles } from '@markuptips/eureka-core';
import { attr, classes, html, type Raw } from '../html.js';
import type { Ctx } from '../model.js';
import { hidden, icon } from './icon.js';
import { kbdHint, keyshortcuts } from './kbd.js';
import { rowActions } from './row.js';

export function contextMenu(ctx: Ctx): Raw {
  const { state, t, ids, level } = ctx;
  const path = ctx.contextMenu?.path;
  if (level === 0 || !path) return html``;
  const item = selectVisibleFiles(state).find((f) => f.path === path);
  if (!item) return html``;
  const n = item.filename;
  const shown = displayName(item); // labels speak the display name; the download keeps the filename (02 HTML-67a)
  const items = rowActions(ctx, item).map((a) => {
    const common = html`role="menuitem" tabindex="-1" class="${classes('eureka__menuitem', a.cls)}" data-action="${a.host ? 'host' : a.kind}"${attr('data-host-action', a.host?.id ?? null)} data-path="${item.path}"${attr('aria-haspopup', a.dialog ? 'dialog' : null)}${a.action ? keyshortcuts(ctx, a.action) : ''}`;
    const body = html`<span class="eureka__menuitem-label">${a.host?.icon ? icon(ctx, a.host.icon) : ''}${a.label}${hidden(' ' + shown)}</span>${a.action ? kbdHint(ctx, a.action) : ''}`;
    return a.href
      ? html`<a ${common} href="${a.href}"${attr('target', a.target ?? null)}${attr('download', a.download ? n : null)}>${body}</a>`
      : html`<button type="button" ${common}>${body}</button>`;
  });
  return html`<div popover="manual" role="menu" id="${ids.id('context-menu')}" class="eureka__context-menu" aria-label="${t('actions.for', { filename: shown })}" data-context-for="${item.path}">${items}</div>`;
}
