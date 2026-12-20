// The source panel: source selector, directory tree, drop area, tree bar (02 §4).
import { ancestors, normalizePath, selectCan, selectCurrentTree, type TreeNode } from '@markuptips/eureka-core';
import { attr, classes, html, type Raw } from '../html.js';
import type { Ctx } from '../model.js';
import { hidden, icon } from './icon.js';
import { kbdHint, keyshortcuts } from './kbd.js';

/**
 * One directory (HTML-32). The directory's name is the tree item: the tree is one tab stop, moved through with the arrow
 * keys (05 KEY-B13), and Enter goes into the directory. The disclosure beside it is for the pointer: it is out of the tab
 * order and hidden from assistive technology, which reads the open state from the item's `aria-expanded`. The children
 * list follows the row, is the item's `group` through `aria-owns`, and is shown while the disclosure is open.
 */
function node(ctx: Ctx, n: TreeNode, depth: number, pos: number, size: number, tab: string): Raw {
  const { state, t, ids } = ctx;
  const cd = normalizePath(n.cd);
  const current = state.listing.path === cd;
  const open = cd === '/' || state.tree.open.includes(cd); // ancestors of the current directory are added to tree.open by the store
  const children = n.children ?? [];
  const unloaded = cd !== '/' && n.children === undefined; // past the depth the server returned: expandable, fetched on open (11 MS-43)
  const expandable = children.length > 0 || unloaded;
  const group = ids.item('treegroup', cd);
  const toggle = expandable
    ? html`<details class="eureka__tree-toggle" id="${ids.item('treetoggle', cd)}" data-cd="${cd}" aria-hidden="true"${attr('open', open)}><summary tabindex="-1">${icon(ctx, 'folder', 'eureka__icon-closed')}${icon(ctx, 'folder-open', 'eureka__icon-open')}${hidden(t('tree.toggle', { name: n.name }))}</summary></details>`
    : html`<span class="eureka__tree-leaf" id="${ids.item('treeleaf', cd)}">${icon(ctx, current ? 'folder-open' : 'folder')}</span>`; // both carry an id so that the redraw which swaps one for the other never moves the item beside them, which would drop its focus (05 KEY-B13)
  return html`<div class="${classes('eureka__tree-node', { 'eureka__tree-node--open': open || !expandable, 'eureka__tree-node--unloaded': unloaded, active: current })}" data-cd="${cd}" style="--depth: ${depth}"${depth === 0 ? html` role="tree" aria-label="${t('tree.label')}"` : ''}>
    <div class="eureka__tree-row">${toggle}<span class="eureka__tree-link" role="treeitem" id="${ids.item('tree', cd)}" tabindex="${cd === tab ? 0 : -1}" data-action="navigate" data-cd="${cd}" data-source="${String(state.listing.source ?? '')}" aria-level="${depth + 1}" aria-posinset="${pos}" aria-setsize="${size}"${attr('aria-expanded', expandable ? String(open) : null)}${attr('aria-owns', children.length ? group : null)}${attr('aria-current', current ? 'page' : null)}>${n.name}</span></div>
    ${children.length ? html`<div class="eureka__tree-children" role="group" id="${group}">${children.map((c, i) => node(ctx, c, depth + 1, i + 1, children.length, tab))}</div>` : ''}
  </div>`;
}

/**
 * The tree's one tab stop (05 KEY-B13): the item the keyboard was last on while it is shown, else the current directory,
 * else the nearest ancestor of it that is shown (the root always is).
 */
function treeTabStop(ctx: Ctx, root: TreeNode): string {
  const { state } = ctx;
  const shown = new Set<string>();
  const walk = (n: TreeNode): void => { const cd = normalizePath(n.cd); shown.add(cd); if (cd === '/' || state.tree.open.includes(cd)) n.children?.forEach(walk); };
  walk(root);
  if (ctx.treeFocus !== undefined && shown.has(ctx.treeFocus)) return ctx.treeFocus;
  return ancestors(state.listing.path).reverse().find((p) => shown.has(p)) ?? '/';
}

export function sourcePanel(ctx: Ctx): Raw {
  const { state, t, ids } = ctx;
  const can = selectCan(state); // instance config AND the current source's capabilities (01 CON-04)
  const cd = state.listing.path;
  const open = state.view.panelOpen;
  const tree = selectCurrentTree(state);
  const root: TreeNode = { name: './', cd: '/', children: tree };
  const createFile = state.config.handlers.createFile ? state.config.handlers.createFile(state.listing.source ?? '', cd) : null;
  return html`<aside class="eureka__pathbrowser" id="${ids.id('pathbrowser')}" aria-label="${t('mediaSourceTree')}"${attr('hidden', !open)}>
    <div class="eureka__media-source-selector">
      <h2><label for="${ids.id('source-select')}">${hidden(t('choose') + ' ' + t('grammar.a') + ' ')}${t('media.source')}</label></h2>
      <select id="${ids.id('source-select')}" name="eureka__media-source" data-control="source">${state.sources.all.map((s) => html`<option value="${s.id}"${attr('selected', String(s.id) === String(state.listing.source))}>${s.name}</option>`)}</select>
    </div>
    <nav class="eureka__tree" aria-label="${t('tree.label')}">${node(ctx, root, 0, 1, 1, treeTabStop(ctx, root))}</nav>
    ${can.upload && state.config.doDragNDrop ? html`<button type="button" class="eureka__drop-area" data-action="upload" aria-label="${t(state.pending.uploading ? 'upload.dragFilesUploading' : 'upload.dragFilestoUpload', { cd })}. ${t('pastImageFromClipboardMessage')}" data-drop-zone><span class="eureka__drop-area-zone">${icon(ctx, state.pending.uploading ? 'circle-o-notch' : 'upload')}</span></button>` : ''}
    <div class="eureka__tree-bar flex-bar">
      ${can.createDirectory ? html`<button type="button" title="${t('directory.createNewIn', { cd })}" data-action="create-directory"${keyshortcuts(ctx, 'createDirectory')}>${hidden(t('directory.createNewIn', { cd }))}${icon(ctx, 'plus-square')}${kbdHint(ctx, 'createDirectory')}</button>` : ''}
      ${createFile ? html`<a class="button eureka__create-file-button" href="${createFile.href}"${attr('target', createFile.target)} title="${t('upload.createFileIn', { cd })}" data-action="create-file">${hidden(t('upload.createFileIn', { cd }))}${icon(ctx, 'file-text-o')}</a>` : ''}
      ${can.upload ? html`<button type="button" title="${t('upload.filesTo', { cd })}" data-action="upload"${keyshortcuts(ctx, 'upload')}>${hidden(t('upload.filesTo', { cd }))}${icon(ctx, 'upload')}${kbdHint(ctx, 'upload')}</button>` : ''}
    </div>
  </aside>`;
}
