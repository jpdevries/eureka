// Dialogs (02 HTML-91/92, 06 A11Y-70): native <dialog>, rendered only when open.
import { basename, cssSafe, defaultKeymap, displayName, folderPaths, formatFileSize, hostIdOf, normalizeGotoPath, parseChord, selectCurrentTree, selectFolders, selectFiles, transferProblem, type FileEntry, type TreeNode, type Translator, selectCan } from '@markuptips/eureka-core';
import { attr, html, type Raw } from '../html.js';
import type { Ctx } from '../model.js';
import { hidden } from './icon.js';
import { liveBindings } from './kbd.js';
import { media } from './row.js';
import { previewDialog } from './preview.js';

export function dialogs(ctx: Ctx): Raw {
  const { state, t, ids } = ctx;
  const d = state.dialog;
  if (!d || ctx.level === 0) return html``;
  const cd = state.listing.path;
  const titleId = ids.id('dialog-title');
  // focusTitle: a long dialog opens with focus on its title so it starts at the top (HTML-95); the others focus a control.
  const shell = (cls: string, title: string, body: Raw, focusTitle = false) => html`<dialog class="eureka__modal ${cls}" id="${ids.id('dialog')}" aria-labelledby="${titleId}" data-dialog="${d.kind}"><div class="eureka__modal-panel"><h2 id="${titleId}"${attr('tabindex', focusTitle ? '-1' : null)}${attr('autofocus', focusTitle)}>${title}</h2>${body}</div></dialog>`;
  const buttons = (primary: Raw) => html`<div class="flex-bar eureka__button-bar">${html`<button type="button" class="growable" data-action="dialog-cancel">${t('cancel')}</button>`}${primary}</div>`;
  switch (d.kind) {
    case 'preview': { const item = selectFiles(state).find((f) => f.path === d.target); return item ? previewDialog(ctx, item, ids.id('dialog'), titleId) : html``; }
    case 'shortcuts': return shell('eureka__shortcuts-modal', t('shortcuts'), shortcuts(ctx, html`<div class="flex-bar eureka__button-bar"><button type="button" class="growable eureka__primary" data-action="dialog-cancel">${t('shortcuts.close')}</button></div>`), true);
    case 'createDirectory': {
      const existing = selectFolders(state).map((f) => f.foldername ?? '');
      const value = (d.input ?? '').trim();
      const taken = value !== '' && existing.includes(value);
      return shell('eureka__create-directory-modal', t('directory.create'), html`<form method="dialog" data-form="create-directory">
        <label for="${ids.id('dialog-input')}" aria-live="polite">${t('directory.createNewIn', { cd })}${taken ? html`. ${t('directory.exists', { name: value })}` : ''}</label>
        <input type="text" id="${ids.id('dialog-input')}" name="name" autocomplete="off" required autofocus placeholder="${t('directory.untitled')}" value="${d.input ?? ''}"${attr('aria-invalid', taken ? 'true' : null)}>
        ${buttons(html`<button type="submit" class="growable eureka__primary"${attr('disabled', value === '' || taken)}>${t('create')}${hidden(' ' + t('directory'))}</button>`)}</form>`);
    }
    case 'rename': {
      const target = d.target ?? '';
      const current = basename(target);
      const siblings = [...selectFiles(state), ...selectFolders(state)].map((e) => e.filename ?? e.foldername ?? '').filter((n) => n !== current);
      const value = (d.input ?? current).trim();
      const same = value === current;
      const taken = !same && siblings.includes(value);
      const problem = same ? t('rename.cannot', { filename: current }) : taken ? t('rename.exists', { name: value }) : '';
      return shell('eureka__rename-modal', t('rename.item', { item: current }), html`<form method="dialog" data-form="rename" data-path="${target}" data-current="${current}">
        <label for="${ids.id('dialog-input')}" aria-live="polite">${t('new.name')}${problem ? html`. ${problem}` : ''}</label>
        <input type="text" id="${ids.id('dialog-input')}" name="name" value="${d.input ?? current}" autocomplete="off" required autofocus${attr('aria-invalid', problem ? 'true' : null)}>
        ${buttons(html`<button type="submit" class="growable eureka__primary"${attr('disabled', value === '' || same || taken)}>${t('rename')}${hidden(' ' + current)}</button>`)}</form>`);
    }
    case 'confirmDelete': {
      const target = d.target ?? '';
      const names = target ? [basename(target)] : [];
      return shell('eureka__confirm-modal', t('delete'), html`<form method="dialog" data-form="confirm-delete" data-path="${target}">
        <p>${t('deleteAreYouSureMessage', { filename: names.join(', ') || t('listing.count', { n: state.selection.checked.length }) })}</p>
        ${buttons(html`<button type="submit" class="growable dangerous">${t('delete')}${hidden(' ' + names.join(', '))}</button>`)}</form>`);
    }
    case 'move': case 'copy': return moveDialog(ctx, shell, buttons);
    case 'altText': return altDialog(ctx, shell, buttons);
    case 'crop': {
      const target = d.target ?? '';
      const item = selectFiles(state).find((f) => f.path === target) as FileEntry | undefined;
      const [w, h] = item?.dimensions ?? [0, 0];
      const defaults: Record<string, number | string> = { X: 0, Y: 0, width: w || '', height: h || '' };
      return shell('eureka__greedy eureka__crop-modal', t('croppingItem', { item: basename(target) }), html`<form method="dialog" data-form="crop" data-path="${target}">
        <div class="eureka__crop-stage" data-crop-stage>${item ? media(ctx, item, { controls: false }) : ''}</div>
        <fieldset class="eureka__crop-bounding-box"><legend>${t('crop.boundingBox')}</legend>
          ${(['X', 'Y', 'width', 'height'] as const).map((k) => html`<label for="${ids.id('crop-' + k)}">${t('crop.' + k)}</label><input type="number" id="${ids.id('crop-' + k)}" name="${k.toLowerCase()}" min="0" step="1" value="${defaults[k]}"${attr('max', k === 'X' || k === 'width' ? w || null : h || null)}>`)}
        </fieldset>
        <label for="${ids.id('crop-save-as')}">${t('saveAs')}</label><input type="text" id="${ids.id('crop-save-as')}" name="saveAs" value="${basename(target)}">
        ${buttons(html`<button type="submit" class="growable eureka__primary"${attr('disabled', state.pending.cropping)}>${t('crop')}</button>`)}</form>`);
    }
  }
}

/**
 * Move to… and Copy to… (02 HTML-91a): one field for the destination, with the Go to folder completion list, and the
 * loaded tree as a native radio group that writes into it. The field is the value; the radio matching it is checked.
 */
function moveDialog(ctx: Ctx, shell: (cls: string, title: string, body: Raw) => Raw, buttons: (primary: Raw) => Raw): Raw {
  const { state, t, ids } = ctx;
  const d = state.dialog!;
  const copy = d.kind === 'copy';
  const paths = d.targets ?? (d.target ? [d.target] : []);
  const item = paths.length === 1 ? basename(paths[0]!) : t('listing.count', { n: paths.length });
  const value = d.input ?? '';
  const dest = value.trim() === '' ? '' : normalizeGotoPath(value);
  const problem = transferProblem(paths, value);
  const missing = ctx.moveMissing !== undefined && normalizeGotoPath(ctx.moveMissing) === dest ? ctx.moveMissing : undefined;
  const source = state.sources.all.find((s) => String(s.id) === String(state.listing.source))?.name ?? String(state.listing.source ?? '');
  const reason = missing !== undefined ? t('goto.notFound', { path: dest, source })
    : problem?.reason === 'alreadyThere' ? t('move.alreadyThere', { item, folder: problem.folder })
    : problem?.reason === 'intoItself' ? t('move.intoItself', { folder: problem.folder })
    : '';
  const tree = selectCurrentTree(state);
  const radios: Raw[] = [];
  const walk = (nodes: readonly TreeNode[], depth: number) => {
    for (const n of nodes) {
      const cd = normalizeGotoPath(n.cd);
      radios.push(folderRadio(ctx, cd, n.name, depth, paths, dest));
      if (n.children) walk(n.children, depth + 1);
    }
  };
  radios.push(folderRadio(ctx, '/', './', 0, paths, dest));
  walk(tree, 1);
  const busy = state.pending.moving.length > 0;
  const enabled = problem === null && missing === undefined && !busy;
  const verb = t(copy ? 'copy.submit' : 'move.submit');
  return shell('eureka__move-modal', t(copy ? 'copy.title' : 'move.title', { item }), html`<form method="dialog" data-form="move"${attr('data-copy', copy)}>
    <label for="${ids.id('dialog-input')}" aria-live="polite">${t('move.destination')}${reason ? html`. ${reason}` : ''}</label>
    <input type="text" id="${ids.id('dialog-input')}" name="eureka__move-to" list="${ids.id('move-list')}" value="${value}" autocomplete="off" spellcheck="false" autocapitalize="off" enterkeyhint="go" autofocus${attr('aria-invalid', reason ? 'true' : null)}>
    <datalist id="${ids.id('move-list')}">${['/', ...folderPaths(tree)].map((p) => html`<option value="${p}"></option>`)}</datalist>
    <fieldset class="eureka__folder-picker"><legend>${t('move.folders')}</legend><div class="eureka__folder-picker__list">${radios}</div></fieldset>
    ${buttons(html`<button type="submit" class="growable eureka__primary"${attr('disabled', !enabled)}>${verb}${hidden(' ' + (enabled ? t('move.submitTo', { item, folder: dest }) : item))}</button>`)}</form>`);
}

/**
 * Alt text (02 HTML-93). Before the model is on the device: what will be downloaded, that the picture stays in the
 * browser, and a Download button (the click Chrome needs). After: the picture, its current alt text, a field holding
 * the draft, the draft's status, and Save, Mark as decorative and Suggest again. Without a host that saves, Copy
 * replaces Save, so nothing pretends to be stored.
 */
function altDialog(ctx: Ctx, shell: (cls: string, title: string, body: Raw) => Raw, buttons: (primary: Raw) => Raw): Raw {
  const { state, t, ids } = ctx;
  const d = state.dialog!;
  const alt = ctx.alt;
  const item = selectFiles(state).find((f) => f.path === d.target);
  if (!alt || !item) return html``;
  const name = displayName(item); // 02 HTML-67a
  const title = t('alt.title', { filename: name });
  const statusId = ids.id('alt-status');
  if (alt.availability === 'downloadable' || alt.availability === 'downloading') {
    const downloading = alt.availability === 'downloading';
    const percent = Math.round((alt.progress ?? 0) * 100);
    return shell('eureka__alt-modal', title, html`<div class="eureka__alt-consent" data-form="alt-consent">
      <p>${t(alt.locality === 'device' ? 'alt.consent.device' : 'alt.consent.remote', { model: alt.label })}</p>
      <p>${alt.size ? t('alt.consent.size', { size: formatFileSize(alt.size, state.locale.tag) }) : t('alt.consent.sizeUnknown')}</p>
      ${downloading ? html`<progress max="100" value="${percent}" aria-labelledby="${statusId}"></progress>` : ''}
      <p id="${statusId}" role="status" class="eureka__alt-status">${downloading ? t('alt.downloading', { percent }) : ''}</p>
      ${alt.error ? html`<p role="alert" class="eureka__alt-error">${t('alt.downloadFailed', { message: alt.error })}</p>` : ''}
      ${buttons(html`<button type="button" class="growable eureka__primary" data-action="alt-download" data-path="${item.path}"${attr('disabled', downloading)} autofocus>${t('alt.download')}</button>`)}</div>`);
  }
  const draft = alt.drafts.get(item.path);
  const writing = draft?.state === 'writing';
  const value = d.input ?? (draft?.state === 'ready' ? draft.text : item.alt ?? '');
  const n = [...value].length;
  const hintId = ids.id('alt-hint'), countId = ids.id('alt-count');
  const status = alt.notice ? alt.notice : writing ? t('alt.writing') : draft?.state === 'ready' ? t('alt.ready') : draft?.state === 'error' ? t('alt.failed', { message: draft.message }) : '';
  const current = item.alt === undefined ? t('alt.current.none') : item.alt === '' ? t('alt.current.decorative') : t('alt.current', { alt: item.alt });
  const busy = writing || alt.saving;
  const primary = alt.canSave
    ? html`<button type="button" class="growable" data-action="alt-decorative" data-path="${item.path}" aria-describedby="${ids.id('alt-decorative-hint')}"${attr('disabled', alt.saving)}>${t('alt.decorative')}</button><button type="submit" class="growable eureka__primary"${attr('disabled', busy || value.trim() === '')}>${t('alt.save')}${hidden(' ' + name)}</button>`
    : html`<button type="button" class="growable eureka__primary" data-action="alt-copy"${attr('disabled', busy || value.trim() === '')}>${t('alt.copy')}</button>`;
  return shell('eureka__alt-modal', title, html`<form method="dialog" data-form="alt" data-path="${item.path}">
    <div class="eureka__alt-preview" aria-hidden="true">${media(ctx, item, { controls: false })}</div>
    <p class="eureka__alt-current">${current}</p>
    ${alt.locality === 'remote' ? html`<p class="eureka__alt-remote">${t('alt.consent.remote', { model: alt.label })}</p>` : ''}
    <label for="${ids.id('dialog-input')}">${t('alt.field')}</label>
    <textarea id="${ids.id('dialog-input')}" name="alt" rows="3" maxlength="${alt.maxLength * 4}" autofocus aria-describedby="${hintId} ${countId}"${attr('aria-busy', writing ? 'true' : null)}>${value}</textarea>
    <p id="${hintId}" class="eureka__alt-hint">${t('alt.hint')}</p>
    <p id="${countId}" class="${n > alt.maxLength ? 'eureka__alt-count eureka__alt-count--over' : 'eureka__alt-count'}">${t(n > alt.maxLength ? 'alt.count.over' : 'alt.count', { n, max: alt.maxLength })}</p>
    <p id="${statusId}" role="status" class="eureka__alt-status">${status}</p>
    ${alt.error ? html`<p role="alert" class="eureka__alt-error">${t('alt.saveFailed', { message: alt.error })}</p>` : ''}
    ${alt.canSave ? html`<p id="${ids.id('alt-decorative-hint')}" class="eureka__alt-hint">${t('alt.decorative.hint')}</p>` : html`<p class="eureka__alt-hint">${t('alt.noSave')}</p>`}
    <div class="flex-bar eureka__button-bar"><button type="button" class="growable" data-action="alt-suggest" data-path="${item.path}"${attr('disabled', busy)}>${t(draft || item.alt ? 'alt.suggestAgain' : 'alt.suggest')}</button></div>
    ${buttons(primary)}</form>`);
}

/** One destination in the folder picker (02 HTML-91a): named by its path, indented by depth, disabled where the items cannot go. */
function folderRadio(ctx: Ctx, cd: string, name: string, depth: number, paths: readonly string[], dest: string): Raw {
  const id = ctx.ids.id('move-folder__' + (cd === '/' ? 'root' : cssSafe(cd)));
  // named by its whole path, which ends with the visible name (WCAG 2.5.3), so two folders called "img" read apart
  return html`<div class="eureka__folder-picker__item" style="--depth: ${depth}"><input type="radio" id="${id}" name="eureka__move-folder" value="${cd}" aria-label="${cd === '/' ? name : cd}"${attr('checked', dest !== '' && dest === cd)}${attr('disabled', transferProblem(paths, cd) !== null)}><label for="${id}">${name}</label></div>`;
}

const KEY_NAMES: Record<string, string> = { ' ': 'key.space', Enter: 'key.enter', Escape: 'key.escape', Backspace: 'key.backspace', Delete: 'key.delete', Home: 'key.home', End: 'key.end', PageUp: 'key.pageUp', PageDown: 'key.pageDown', ArrowUp: 'key.arrowUp', ArrowDown: 'key.arrowDown', ArrowLeft: 'key.arrowLeft', ArrowRight: 'key.arrowRight' };

/** A chord as <kbd> elements with platform key names ("Alt+Shift+S" → Alt Shift S; Option on a Mac). */
export function chordLabel(chord: string, t: Translator, mac = false): Raw {
  const c = parseChord(chord);
  const parts: string[] = [];
  if (c.ctrl) parts.push(t('key.control'));
  if (c.alt) parts.push(t(mac ? 'key.option' : 'key.alt'));
  if (c.shift) parts.push(t('key.shift'));
  if (c.meta) parts.push(t(mac ? 'key.command' : 'key.meta'));
  parts.push(KEY_NAMES[c.key] ? t(KEY_NAMES[c.key]!) : c.key.length === 1 ? c.key.toUpperCase() : c.key);
  return html`<span class="eureka__chord">${parts.map((p, i) => html`${i ? '+' : ''}<kbd>${p}</kbd>`)}</span>`;
}

/** The shortcuts reference (05 KEY-A5), generated from the keymap data the instance runs on. */
function shortcuts(ctx: Ctx, footer: Raw): Raw {
  const { state: { config }, t } = ctx;
  const mac = ctx.platform === 'mac';
  const keymap = ctx.keymap ?? defaultKeymap;
  const hide = new Set<string>();
  if (!config.handlers.createFile) hide.add('createFile');
  const can = selectCan(ctx.state);
  if (!can.upload) hide.add('upload');
  if (!can.rename) hide.add('renameItem');
  if (!can.delete) hide.add('deleteItem');
  if (!can.createDirectory) hide.add('createDirectory');
  if (!can.move) { hide.add('moveItem'); hide.add('copyItem'); }
  if (!config.allowDownload) hide.add('downloadItem');
  if (!config.allowChoose) { hide.add('chooseItem'); hide.add('chooseSingle'); }
  if (!config.allowChooseMultiple) { hide.add('chooseMultiple'); hide.add('invertSelection'); hide.add('toggleItemChecked'); }
  const tiles = ['thumb', 'grid', 'masonry'].includes(ctx.state.view.mode); // 05 KEY-B1a: across the tiles; table and list have the toolbar instead (KEY-B2)
  if (!tiles) { hide.add('itemRight'); hide.add('itemLeft'); }
  const chords = (keys: string[]) => keys.length > 4
    ? html`${chordLabel(keys[0]!, t, mac)} ${t('key.to')} ${chordLabel(keys[keys.length - 1]!, t, mac)}`
    : html`${keys.map((k, i) => html`${i ? html`<span class="eureka__chord-or">, </span>` : ''}${chordLabel(k, t, mac)}`)}`;
  // host shortcut slots (05 KEY-A1a) are described by the action's own label, and only while the action is registered
  const hostLabel = (action: string) => { const id = hostIdOf(action); return id === null ? null : ctx.level > 0 ? ctx.actions?.find((a) => a.id === id)?.label ?? '' : ''; };
  // an action with a binding per choose mode (05 KEY-21a) is one row, with the chords live in the current mode
  const described = liveBindings(ctx).reduce<Array<{ action: string; scope: 'instance' | 'row'; chords: string[] }>>((list, b) => {
    const same = list.find((x) => x.action === b.action && x.scope === b.scope);
    if (same) same.chords.push(...b.chords); else list.push({ action: b.action, scope: b.scope, chords: [...b.chords] });
    return list;
  }, []);
  const label = (action: string) => t(action === 'expandItem' && !config.quickPreview ? 'shortcut.expandItem.tab' : 'shortcut.' + action); // 05 KEY-B10
  const rowsFor = (scope: 'instance' | 'row') => described.filter((b) => b.scope === scope && !hide.has(b.action) && hostLabel(b.action) !== '').map((b) => html`<tr><th scope="row">${hostLabel(b.action) ?? label(b.action)}</th><td>${chords(b.chords)}</td></tr>`);
  const extra = html`<tr><th scope="row">${t('shortcut.rowActions')}</th><td>${chordLabel('ArrowRight', t, mac)}<span class="eureka__chord-or">, </span>${chordLabel('ArrowLeft', t, mac)}</td></tr>`; // KEY-B2 focus movement, not a keymap binding
  const treeKeys = [['shortcut.treeMove', 'ArrowDown', 'ArrowUp'], ['shortcut.treeOpen', 'ArrowRight', 'ArrowLeft'], ['shortcut.treeEnds', 'Home', 'End'], ['shortcut.treeGo', 'Enter']]; // 05 KEY-B13 focus movement, not keymap bindings
  return html`<p>${t('shortcuts.intro')}</p>
    <table class="eureka__shortcuts"><caption>${t('shortcuts.scope.instance')}</caption><tbody>${rowsFor('instance')}</tbody></table>
    <table class="eureka__shortcuts"><caption>${t('shortcuts.scope.row')}</caption><tbody>${rowsFor('row')}${tiles ? '' : extra}</tbody></table>
    <table class="eureka__shortcuts"><caption>${t('shortcuts.scope.tree')}</caption><tbody>${treeKeys.map(([label, ...keys]) => html`<tr><th scope="row">${t(label!)}</th><td>${chords(keys)}</td></tr>`)}</tbody></table>
    <section class="eureka__filter-syntax" aria-labelledby="${ctx.ids.id('filter-syntax')}"><h3 id="${ctx.ids.id('filter-syntax')}">${t('filter.syntax')}</h3><p>${t('filter.syntax.intro')}</p>
      <ul>${['type', 'ext', 'is', 'size', 'modified', 'created', 'pixels', 'location'].map((k) => html`<li><code>${k === 'pixels' ? 'width: height: px: min: orientation: ratio:' : k === 'location' ? 'has: near: within:' : k + ':'}</code> ${t('filter.q.' + k)}</li>`)}</ul></section>
    ${footer}`;
}
