import type { AltAcceptDetail, AltBuiltInBackend, EurekaApi, AltErrorDetail, AltRejectDetail, AltStatusDetail, AltSuggestionDetail, ExpandDetail, FileEntry, HostAction, HostActionDetail, PartialConfig, SourceId, State, ViewMode } from '@markuptips/eureka-core';
import type { CSSProperties, ReactNode, Ref } from 'react';
import type { EurekaBrowserElement } from './define.js';

/** Attribute-backed options of `<eureka-browser>` (see @markuptips/eureka). Changing one restarts the instance. */
export interface EurekaBrowserAttributes {
  /** Base URL of the REST API; `media/` is appended. */
  api?: string;
  /** Base URL of the stylesheet's assets (the icon sprite). */
  assets?: string;
  lang?: string;
  /** Initial media source id. */
  source?: SourceId;
  /** Initial directory. */
  path?: string;
  /** Initial view mode. */
  mode?: ViewMode;
  /** Storage and DOM id prefix (default `eureka__`). */
  storagePrefix?: string;
  /** Distinguishes several instances on one page. */
  uid?: string;
  basePath?: string;
  /** Worker bundle URL, or `inline` to run the engine on the main thread. */
  worker?: string;
  /** Base URL for message catalogs (`{i18n}/{locale}.json`). */
  i18n?: string;
  learnMore?: string;
  treeOpen?: boolean;
  /** Levels of the folder tree fetched at once; deeper folders load when opened (default 3). */
  treeDepth?: number;
  /** Keep the location in the page URL (`?source=&path=`, the focused row as the fragment) and walk folders with Back (07 STATE-53). */
  history?: boolean;
  /** Above this many items, render only the rows near the viewport (spec 10 PERF-12a). Default 300. */
  windowing?: number;
  /** Render every row however long the listing (spec 10 PERF-12e). */
  noWindowing?: boolean;
  noStorage?: boolean;
  /** Always open at `source`/`path`: the location is neither restored nor stored, while view preferences still are (01 CON-11a). */
  noRememberLocation?: boolean;
  noUploads?: boolean;
  noDnd?: boolean;
  noRename?: boolean;
  noDelete?: boolean;
  /** No Move to… / Copy to…, bulk move or dragging rows onto folders (02 HTML-91a). */
  noMove?: boolean;
  noDownload?: boolean;
  /** Expand opens the file in a tab, not the Quick Preview (02 HTML-97). */
  noQuickPreview?: boolean;
  noCrop?: boolean;
  noMasonry?: boolean;
  /** Folders only in the tree, not as items in the listing. */
  noListFolders?: boolean;
  /** Leave caption sidecars paired with a video out of the listing; the video keeps its tracks. */
  hideCaptionFiles?: boolean;
  /**
   * Alt text suggestions (01 CON-12d), off unless set. The value says where pictures are described: `"on-device"` is the
   * model built into the visitor's browser. Pass `config.altSuggestions` for options or a backend of your own.
   */
  altSuggestions?: AltBuiltInBackend;
  noFullscreen?: boolean;
  noWelcome?: boolean;
  noChoose?: boolean;
  noChooseMultiple?: boolean;
  confirmDelete?: boolean;
  alwaysWelcome?: boolean;
  /** Text thumbnails: 'server' (previews the API supplies), 'client' (also rendered in the worker), 'none'. */
  thumbnails?: 'server' | 'client' | 'none';
}

export interface EurekaNavigateDetail { source: SourceId; path: string }
export interface EurekaErrorDetail { message: string; cause?: unknown }
export type { HostAction, HostActionDetail, ExpandDetail };

export interface EurekaBrowserProps extends Omit<EurekaBrowserAttributes, 'api'> {
  /**
   * Base URL of the REST API (`media/` is appended), or the host's own client (07 STATE-51a): an object with the
   * methods of `EurekaApi`, set as the element's `api` property, for a backend that is not the REST API. With an object
   * the engine runs on the main thread. Keep the object stable between renders: a new one restarts the instance.
   */
  api?: string | EurekaApi;
  /** Anything attributes cannot express (headers, intervals, handlers, keymap...). Memoize it: a new object restarts the instance. */
  config?: PartialConfig;
  /**
   * Host-defined actions on rows and the choose bar (01 CON-12a), set as the element's `actions` property, so changing
   * them re-renders without restarting the instance. Memoize the array all the same.
   */
  actions?: HostAction[];
  /**
   * Host-defined cards (01 CON-12b): an entry's `card` name to the tag of a custom element the host defines, set as the
   * element's `cards` property. Keep the object stable between renders (a constant or `useMemo`).
   */
  cards?: Record<string, string>;
  /**
   * Host-defined previews (01 CON-12c): an entry's `card` name to the tag of the custom element that is the Quick
   * Preview's body, set as the element's `previews` property. Keep the object stable between renders.
   */
  previews?: Record<string, string>;
  /** A Quick Preview is about to open (07 STATE-50c `eureka-expand`). Call `event.preventDefault()` to show your own; hand focus back with the element's `focusItem(path)`. */
  onExpand?: (detail: ExpandDetail, event: CustomEvent<ExpandDetail>) => void;
  /** A host action was activated (07 STATE-50a `eureka-action`). Call `event.preventDefault()` to skip the action's own `run`. */
  onAction?: (detail: HostActionDetail, event: CustomEvent<HostActionDetail>) => void;
  /** The chosen items (07 STATE-50 `eureka-choose`). One item in single-choose mode. */
  onChoose?: (items: FileEntry[], event: CustomEvent<{ items: FileEntry[] }>) => void;
  onClose?: (event: CustomEvent) => void;
  onNavigate?: (detail: EurekaNavigateDetail, event: CustomEvent<EurekaNavigateDetail>) => void;
  onError?: (detail: EurekaErrorDetail, event: CustomEvent<EurekaErrorDetail>) => void;
  /** Once per render of the browser (`eureka-statechange`). Prefer `useEurekaState` for reading state. */
  onStateChange?: (state: State, event: CustomEvent<{ state: State }>) => void;
  /** Alt text suggestions (07 STATE-50d): the backend's availability and download progress (`eureka-alt-status`). */
  onAltStatus?: (detail: AltStatusDetail, event: CustomEvent<AltStatusDetail>) => void;
  /** A draft is ready for review (`eureka-alt-suggestion`). It is not saved. */
  onAltSuggestion?: (detail: AltSuggestionDetail, event: CustomEvent<AltSuggestionDetail>) => void;
  /**
   * Save accepted alt text (`callbacks.altAccept`): persist `detail.text` (empty when `detail.decorative`) through your media
   * source. Return a promise; the dialog waits for it and shows its error. Without this, the dialog offers Copy, not Save.
   */
  onAltAccept?: (detail: Omit<AltAcceptDetail, 'waitUntil'>) => void | Promise<unknown>;
  /** A draft was dismissed (`eureka-alt-reject`). */
  onAltReject?: (detail: AltRejectDetail, event: CustomEvent<AltRejectDetail>) => void;
  onAltError?: (detail: AltErrorDetail, event: CustomEvent<AltErrorDetail>) => void;
  /**
   * Server-rendered Level 0 markup to enhance (the string `renderLevel0` of @markuptips/eureka-html returns).
   * Keep it referentially stable; React resets the element's children whenever it changes.
   */
  markup?: string;
  /** Children are rendered inside the element until it starts; ignored when `markup` is given. */
  children?: ReactNode;
  /** Import and register the element when it is not defined yet (default true). Set false when the host loads `eureka-browser.js` itself. */
  define?: boolean;
  /** Tag name, when the element was registered under another name. */
  tag?: string;
  id?: string;
  className?: string;
  style?: CSSProperties;
  hidden?: boolean;
  ref?: Ref<EurekaBrowserElement>;
}
