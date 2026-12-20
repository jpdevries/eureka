// Host-defined actions (01 CON-12a, 02 HTML-68a/HTML-90a, 05 KEY-A1a, 07 STATE-50a): the host extends the row
// toolbar and the choose bar with its own verbs and receives an `eureka-action` event with the entries.
// Pure helpers only: validation, applicability and the keymap slots. The element dispatches; html renders.
import { parseChord, type Binding, type Keymap } from './keymap.js';
import { isFile, isFolder, type Entry, type SourceId } from './types.js';

export type HostActionAppliesTo = 'file' | 'folder' | 'both' | ((entry: Entry) => boolean);
export type HostActionScope = 'row' | 'bulk' | 'both';

export interface HostActionDetail { id: string; scope: 'row' | 'bulk'; source: SourceId | null; entries: Entry[] }
/** `detail` of `eureka-expand` (07 STATE-50c): the one entry whose Quick Preview is about to open, in the shape `eureka-action` uses. */
export interface ExpandDetail { source: SourceId | null; entries: Entry[] }

export interface HostAction {
  /** `^[a-z][a-z0-9-]*$`, unique within the instance; appears in `data-host-action` and in ids. */
  id: string;
  /** The visible verb. The host translates it; Eureka never looks it up in a catalogue. */
  label: string;
  /** A sprite symbol name (`#icon-{icon}`), decorative. */
  icon?: string;
  /** Which entries the action is offered for (default 'file'). */
  appliesTo?: HostActionAppliesTo;
  /** Row toolbar and menu, the choose bar, or both (default 'row'). */
  scope?: HostActionScope;
  /** Chords for the row-scoped shortcut slot (05 KEY-A1a). */
  keys?: readonly string[];
  /** Default handler, called after `eureka-action` unless a listener cancelled it (07 STATE-50a). */
  run?: (entries: Entry[], detail: HostActionDetail) => void;
}

const ID = /^[a-z][a-z0-9-]*$/;
const APPLIES = new Set(['file', 'folder', 'both']);
const SCOPES = new Set(['row', 'bulk', 'both']);

/** The keymap action name a host action's shortcut binds to. */
export const hostKeyAction = (id: string): string => `host:${id}`;
/** The host action id behind a keymap action name, or null for a built-in. */
export const hostIdOf = (action: string): string | null => (action.startsWith('host:') ? action.slice(5) : null);

/** Validate what the host registered (01 CON-12a): bad entries are dropped with a warning, never thrown. */
export function normalizeHostActions(input: unknown): { actions: HostAction[]; warnings: string[] } {
  const actions: HostAction[] = [];
  const warnings: string[] = [];
  if (input === undefined || input === null) return { actions, warnings };
  if (!Array.isArray(input)) return { actions, warnings: ['Eureka: `actions` must be an array; ignored.'] };
  const seen = new Set<string>();
  for (const raw of input) {
    const a = raw as Partial<HostAction> | null;
    const id = a && typeof a.id === 'string' ? a.id : '';
    const name = id ? `"${id}"` : JSON.stringify(a && typeof a === 'object' ? (a as { label?: unknown }).label ?? null : a);
    if (!a || typeof a !== 'object') { warnings.push(`Eureka: host action ${name} is not an object; dropped.`); continue; }
    if (!ID.test(id)) { warnings.push(`Eureka: host action ${name} needs an id matching ${ID}; dropped.`); continue; }
    if (seen.has(id)) { warnings.push(`Eureka: host action "${id}" is registered twice; the second is dropped.`); continue; }
    if (typeof a.label !== 'string' || !a.label.trim()) { warnings.push(`Eureka: host action "${id}" has no label; dropped.`); continue; }
    if (a.appliesTo !== undefined && typeof a.appliesTo !== 'function' && !APPLIES.has(a.appliesTo as string)) { warnings.push(`Eureka: host action "${id}" has an unknown appliesTo ${JSON.stringify(a.appliesTo)}; dropped.`); continue; }
    if (a.scope !== undefined && !SCOPES.has(a.scope)) { warnings.push(`Eureka: host action "${id}" has an unknown scope ${JSON.stringify(a.scope)}; dropped.`); continue; }
    seen.add(id);
    actions.push({ ...a, id, label: a.label } as HostAction);
  }
  return { actions, warnings };
}

/** Does `action` apply to `entry` (01 CON-12a)? A predicate that throws counts as "no". */
export function hostActionApplies(action: HostAction, entry: Entry): boolean {
  const to = action.appliesTo ?? 'file';
  if (typeof to === 'function') { try { return !!to(entry); } catch { return false; } }
  if (to === 'both') return isFile(entry) || isFolder(entry);
  return to === 'file' ? isFile(entry) : isFolder(entry);
}

const inScope = (action: HostAction, scope: 'row' | 'bulk'): boolean => { const s = action.scope ?? 'row'; return s === 'both' || s === scope; };

/** The row-scoped actions offered for one entry, in registration order (02 HTML-68a). */
export function rowHostActions(actions: readonly HostAction[] | undefined, entry: Entry): HostAction[] {
  return (actions ?? []).filter((a) => inScope(a, 'row') && hostActionApplies(a, entry));
}

/** The bulk actions for a chosen set (02 HTML-90a): each with the chosen entries it applies to, omitted when none. */
export function bulkHostActions(actions: readonly HostAction[] | undefined, chosen: readonly Entry[]): Array<{ action: HostAction; entries: Entry[] }> {
  const out: Array<{ action: HostAction; entries: Entry[] }> = [];
  for (const a of actions ?? []) {
    if (!inScope(a, 'bulk')) continue;
    const entries = chosen.filter((e) => hostActionApplies(a, e));
    if (entries.length) out.push({ action: a, entries });
  }
  return out;
}

/** Collision forms of a chord: `Mod` counts as both Control and Meta (05 KEY-A1a). */
function chordForms(chord: string): string[] {
  const c = parseChord(chord);
  const key = c.key.length === 1 ? c.key.toLowerCase() : c.key === 'Spacebar' ? ' ' : c.key;
  const form = (ctrl: boolean, meta: boolean) => `${ctrl ? 'C' : ''}${c.alt ? 'A' : ''}${c.shift ? 'S' : ''}${meta ? 'M' : ''}|${key}`;
  return c.mod ? [form(true, c.meta), form(c.ctrl, true)] : [form(c.ctrl, c.meta)];
}

/** Keys the element handles outside the keymap, which a host chord may not take. */
const RESERVED = ['Tab', 'Shift+Tab'];

/**
 * The keymap bindings for the host actions' shortcut slots (05 KEY-A1a). A chord equal to a built-in binding's,
 * a reserved key, or one an earlier host action took is dropped with a warning; bulk-only actions take no keys.
 */
export function hostActionBindings(actions: readonly HostAction[], builtins: Keymap): { bindings: Binding[]; warnings: string[] } {
  const taken = new Map<string, string>();
  for (const b of builtins.bindings) for (const k of b.keys) for (const f of chordForms(k)) if (!taken.has(f)) taken.set(f, `${b.action} (${b.id})`);
  for (const k of RESERVED) for (const f of chordForms(k)) taken.set(f, 'focus movement (Tab)');
  const bindings: Binding[] = [];
  const warnings: string[] = [];
  for (const a of actions) {
    if (!a.keys?.length) continue;
    if (!inScope(a, 'row')) { warnings.push(`Eureka: host action "${a.id}" is bulk-only, so its keys are ignored.`); continue; }
    const keys: string[] = [];
    for (const k of a.keys) {
      if (typeof k !== 'string' || !k) { warnings.push(`Eureka: host action "${a.id}" has an empty key; ignored.`); continue; }
      const forms = chordForms(k);
      const clash = forms.map((f) => taken.get(f)).find(Boolean);
      if (clash) { warnings.push(`Eureka: host action "${a.id}" key "${k}" collides with ${clash}; ignored.`); continue; }
      for (const f of forms) taken.set(f, `host action "${a.id}"`);
      keys.push(k);
    }
    if (keys.length) bindings.push({ id: hostKeyAction(a.id), action: hostKeyAction(a.id), scope: 'row', keys });
  }
  return { bindings, warnings };
}
