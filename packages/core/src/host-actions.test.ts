import { describe, expect, it } from 'vitest';
import { bulkHostActions, createKeymap, defaultKeymap, hostActionApplies, hostActionBindings, hostIdOf, hostKeyAction, normalizeHostActions, rowHostActions, type Entry, type HostAction } from './index.js';

const file: Entry = { filename: 'a.jpg', directory: '/', path: 'a.jpg', absoluteURL: '/a.jpg' };
const txt: Entry = { filename: 'b.txt', directory: '/', path: 'b.txt', absoluteURL: '/b.txt' };
const folder: Entry = { foldername: 'pics', directory: 'pics', path: 'pics', absoluteURL: '/pics' };

describe('normalizeHostActions (01 CON-12a)', () => {
  it('keeps valid actions in order and drops bad ones with a warning, never throwing', () => {
    const { actions, warnings } = normalizeHostActions([
      { id: 'copy-url', label: 'Copy URL' },
      { id: 'Bad Id', label: 'x' },
      { id: 'copy-url', label: 'again' },
      { id: 'nolabel', label: '  ' },
      { id: 'odd', label: 'Odd', appliesTo: 'everything' },
      { id: 'odd2', label: 'Odd', scope: 'toolbar' },
      null,
      { id: 'insert', label: 'Insert', scope: 'both', appliesTo: (e: Entry) => !!e.filename }
    ]);
    expect(actions.map((a) => a.id)).toEqual(['copy-url', 'insert']);
    expect(warnings).toHaveLength(6);
    expect(warnings.join('\n')).toMatch(/registered twice/);
  });
  it('accepts nothing, and warns about a non-array', () => {
    expect(normalizeHostActions(undefined)).toEqual({ actions: [], warnings: [] });
    expect(normalizeHostActions({}).warnings).toHaveLength(1);
  });
});

describe('applicability and scope', () => {
  const a = (o: Partial<HostAction>): HostAction => ({ id: 'x', label: 'X', ...o });
  it('defaults to files; folder and both; a predicate, and a throwing predicate counts as no', () => {
    expect(hostActionApplies(a({}), file)).toBe(true);
    expect(hostActionApplies(a({}), folder)).toBe(false);
    expect(hostActionApplies(a({ appliesTo: 'folder' }), folder)).toBe(true);
    expect(hostActionApplies(a({ appliesTo: 'folder' }), file)).toBe(false);
    expect(hostActionApplies(a({ appliesTo: 'both' }), folder) && hostActionApplies(a({ appliesTo: 'both' }), file)).toBe(true);
    expect(hostActionApplies(a({ appliesTo: (e) => e.path.endsWith('.jpg') }), txt)).toBe(false);
    expect(hostActionApplies(a({ appliesTo: () => { throw new Error('x'); } }), file)).toBe(false);
  });
  it('row actions exclude bulk-only ones; bulk actions carry the chosen entries they apply to and drop when none', () => {
    const list = [a({ id: 'r' }), a({ id: 'b', scope: 'bulk' }), a({ id: 'both', scope: 'both', appliesTo: (e) => e.path.endsWith('.jpg') })];
    expect(rowHostActions(list, file).map((x) => x.id)).toEqual(['r', 'both']);
    expect(rowHostActions(list, txt).map((x) => x.id)).toEqual(['r']);
    const bulk = bulkHostActions(list, [file, txt]);
    expect(bulk.map((x) => [x.action.id, x.entries.map((e) => e.path)])).toEqual([['b', ['a.jpg', 'b.txt']], ['both', ['a.jpg']]]);
    expect(bulkHostActions(list, [txt]).map((x) => x.action.id)).toEqual(['b']);
    expect(bulkHostActions(list, [])).toEqual([]);
  });
});

describe('shortcut slots (05 KEY-A1a)', () => {
  it('binds free chords as row-scope keymap actions and the keymap matches them in rows only', () => {
    const { bindings, warnings } = hostActionBindings([{ id: 'copy-url', label: 'Copy URL', keys: ['Alt+Shift+C'] }], defaultKeymap);
    expect(warnings).toEqual([]);
    expect(bindings).toEqual([{ id: 'host:copy-url', action: 'host:copy-url', scope: 'row', keys: ['Alt+Shift+C'] }]);
    const km = createKeymap({ extra: bindings });
    const ev = { key: 'C', code: 'KeyC', ctrlKey: false, altKey: true, shiftKey: true, metaKey: false };
    expect(km.match(ev, { inRow: true, inTextField: false })?.binding.action).toBe('host:copy-url');
    expect(km.match(ev, { inRow: false, inTextField: false })).toBeNull();
    expect(km.describe().at(-1)).toEqual({ id: 'host:copy-url', action: 'host:copy-url', scope: 'row', chords: ['Alt+Shift+C'] });
    expect(hostIdOf(hostKeyAction('copy-url'))).toBe('copy-url');
    expect(hostIdOf('deleteItem')).toBeNull();
  });
  it('drops chords that collide with built-ins (either scope, any case, Mod as Control or Meta), Tab, or an earlier host action', () => {
    const { bindings, warnings } = hostActionBindings([
      { id: 'one', label: 'One', keys: ['Delete', 'alt+shift+u', 'Mod+;', 'Tab', 'Alt+Shift+C'] },
      { id: 'two', label: 'Two', keys: ['Alt+Shift+C', 'Alt+Shift+K'] },
      { id: 'bulky', label: 'Bulk', scope: 'bulk', keys: ['Alt+Shift+B'] }
    ], defaultKeymap);
    expect(bindings.map((b) => [b.action, b.keys])).toEqual([['host:one', ['Alt+Shift+C']], ['host:two', ['Alt+Shift+K']]]);
    expect(warnings).toHaveLength(6);
    expect(warnings[0]).toMatch(/"Delete" collides with deleteItem \(KEY-22\)/);
    expect(warnings[1]).toMatch(/collides with upload/);
    expect(warnings[2]).toMatch(/collides with toggleSourcePanel/);
    expect(warnings[3]).toMatch(/Tab/);
    expect(warnings[4]).toMatch(/collides with host action "one"/);
    expect(warnings[5]).toMatch(/bulk-only/);
  });
  it('respects host overrides of built-ins: a chord a built-in gave up is free', () => {
    const km = createKeymap({ overrides: { renameItem: ['Alt+Shift+R'] } });
    expect(hostActionBindings([{ id: 'x', label: 'X', keys: ['F2'] }], km).warnings).toEqual([]);
    expect(hostActionBindings([{ id: 'x', label: 'X', keys: ['Alt+Shift+R'] }], km).warnings).toHaveLength(1);
  });
});
