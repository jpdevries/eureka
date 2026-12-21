import { createElement, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import type { AltAcceptDetail, EurekaApi, HostAction, PartialConfig } from '@markuptips/eureka-core';
import { defineEurekaBrowser, type EurekaBrowserElement } from './define.js';
import type { EurekaBrowserAttributes, EurekaBrowserProps } from './types.js';

/** React prop → element attribute. Strings are written as given; `true` writes an empty attribute; `false`/undefined write nothing. */
const ATTRIBUTE_OF: Record<keyof EurekaBrowserAttributes, string> = {
  api: 'api', assets: 'assets', lang: 'lang', source: 'source', path: 'path', mode: 'mode', storagePrefix: 'storage-prefix', uid: 'uid', basePath: 'base-path', worker: 'worker', i18n: 'i18n', learnMore: 'learn-more',
  treeOpen: 'tree-open', history: 'history', noStorage: 'no-storage', noRememberLocation: 'no-remember-location', noUploads: 'no-uploads', noDnd: 'no-dnd', noRename: 'no-rename', noDelete: 'no-delete', noMove: 'no-move', noDownload: 'no-download', noQuickPreview: 'no-quick-preview', noCrop: 'no-crop', noMasonry: 'no-masonry', noFullscreen: 'no-fullscreen', noWelcome: 'no-welcome', noChoose: 'no-choose', noChooseMultiple: 'no-choose-multiple', confirmDelete: 'confirm-delete', alwaysWelcome: 'always-welcome', thumbnails: 'thumbnails', treeDepth: 'tree-depth', noListFolders: 'no-list-folders', hideCaptionFiles: 'hide-caption-files', windowing: 'windowing', noWindowing: 'no-windowing', altSuggestions: 'alt-suggestions'
};

export function attributesFromProps(props: EurekaBrowserAttributes): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(ATTRIBUTE_OF) as Array<keyof EurekaBrowserAttributes>) {
    const v = props[key];
    if (v === undefined || v === null || v === false) continue;
    out[ATTRIBUTE_OF[key]] = v === true ? '' : String(v);
  }
  return out;
}

type Listener = (e: Event) => void;

/**
 * `<EurekaBrowser>`: the Eureka media browser in a React tree.
 *
 * It renders the `<eureka-browser>` element (07 STATE-50/52), maps its events to
 * handler props, sets `config` as a property, and registers the element on
 * first use. Only attributes go through JSX, so React 19's custom-element
 * handling never has to guess between a property and an attribute.
 */
export function EurekaBrowser(props: EurekaBrowserProps) {
  const { config, actions, cards, previews, api, onAction, onExpand, onChoose, onClose, onNavigate, onError, onStateChange, onAltStatus, onAltSuggestion, onAltAccept, onAltReject, onAltError, markup, children, define = true, tag = 'eureka-browser', id, className, style, hidden, ref, ...attributeProps } = props;
  const elementRef = useRef<EurekaBrowserElement | null>(null);
  useImperativeHandle(ref, () => elementRef.current as EurekaBrowserElement, []);

  // Handlers are read through a ref so that a new arrow function per render does not re-bind listeners.
  const handlers = useRef({ onAction, onExpand, onChoose, onClose, onNavigate, onError, onStateChange, onAltStatus, onAltSuggestion, onAltAccept, onAltReject, onAltError });
  handlers.current = { onAction, onExpand, onChoose, onClose, onNavigate, onError, onStateChange, onAltStatus, onAltSuggestion, onAltAccept, onAltReject, onAltError };

  useEffect(() => { if (define) void defineEurekaBrowser(tag); }, [define, tag]);

  useEffect(() => {
    const el = elementRef.current;
    if (!el) return;
    const on = (name: string, call: (e: CustomEvent) => void): [string, Listener] => [name, (e) => call(e as CustomEvent)];
    const bindings: Array<[string, Listener]> = [
      on('eureka-action', (e) => handlers.current.onAction?.(e.detail, e)),
      on('eureka-expand', (e) => handlers.current.onExpand?.(e.detail, e)),
      on('eureka-choose', (e) => handlers.current.onChoose?.(e.detail.items, e)),
      on('eureka-close', (e) => handlers.current.onClose?.(e)),
      on('eureka-navigate', (e) => handlers.current.onNavigate?.(e.detail, e)),
      on('eureka-error', (e) => handlers.current.onError?.(e.detail, e)),
      on('eureka-statechange', (e) => handlers.current.onStateChange?.(e.detail.state, e)),
      on('eureka-alt-status', (e) => handlers.current.onAltStatus?.(e.detail, e)),
      on('eureka-alt-suggestion', (e) => handlers.current.onAltSuggestion?.(e.detail, e)),
      on('eureka-alt-reject', (e) => handlers.current.onAltReject?.(e.detail, e)),
      on('eureka-alt-error', (e) => handlers.current.onAltError?.(e.detail, e))
    ];
    for (const [name, fn] of bindings) el.addEventListener(name, fn);
    return () => { for (const [name, fn] of bindings) el.removeEventListener(name, fn); };
  }, []);

  // onAltAccept is the save (07 STATE-50d): it becomes `callbacks.altAccept`, which is what makes the dialog offer Save.
  // Read through the handlers ref, so only adding or removing it restarts the instance, never a new arrow function.
  const saves = !!onAltAccept && !config?.callbacks?.altAccept;
  const effective = useMemo<PartialConfig | undefined>(() => (saves
    ? { ...(config ?? {}), callbacks: { ...(config?.callbacks ?? {}), altAccept: (_entry, _text, detail) => handlers.current.onAltAccept?.(detail as Omit<AltAcceptDetail, 'waitUntil'>) } }
    : config), [config, saves]);

  // `config` is a property (it carries functions); set it before the element upgrades too, the element lifts it.
  useEffect(() => {
    const el = elementRef.current as (EurekaBrowserElement & { config?: PartialConfig }) | null;
    if (!el) return;
    if (el.config !== effective) el.config = effective;
  }, [effective]);

  // `actions` is a property too (01 CON-12a): it may hold functions, and setting it re-renders without a restart.
  useEffect(() => {
    const el = elementRef.current as (EurekaBrowserElement & { actions?: HostAction[] }) | null;
    if (!el) return;
    if (el.actions !== actions) el.actions = actions;
  }, [actions]);

  // `cards` is a property as well (01 CON-12b): a map of card name to custom element tag, applied without a restart.
  useEffect(() => {
    const el = elementRef.current as (EurekaBrowserElement & { cards?: Record<string, string> }) | null;
    if (!el) return;
    if (el.cards !== cards) el.cards = cards;
  }, [cards]);

  // `previews` likewise (01 CON-12c): card name to the custom element that is the Quick Preview's body.
  useEffect(() => {
    const el = elementRef.current as (EurekaBrowserElement & { previews?: Record<string, string> }) | null;
    if (!el) return;
    if (el.previews !== previews) el.previews = previews;
  }, [previews]);

  // `api` as an object is a property (07 STATE-51a): the host's own client. As a string it stays an attribute.
  const apiObject = api !== null && typeof api === 'object' ? api : undefined;
  const apiSet = useRef<EurekaApi | undefined>(undefined);
  useEffect(() => {
    const el = elementRef.current as (EurekaBrowserElement & { api?: EurekaApi | string | null }) | null;
    if (!el) return;
    if (apiObject) { if (el.api !== apiObject) el.api = apiObject; }
    else if (apiSet.current && el.api === apiSet.current) el.api = null; // ours is still in force: clear it, and the attribute (if any) answers again
    apiSet.current = apiObject;
  }, [apiObject]);

  const attrs = attributesFromProps({ ...attributeProps, ...(typeof api === 'string' ? { api } : {}) });
  const domProps: Record<string, unknown> = { ...attrs, ref: elementRef };
  if (id !== undefined) domProps.id = id;
  if (className !== undefined) domProps.className = className;
  if (style !== undefined) domProps.style = style;
  if (hidden) domProps.hidden = true;
  if (markup !== undefined) domProps.dangerouslySetInnerHTML = { __html: markup };
  return createElement(tag, domProps, markup === undefined ? children : undefined);
}
