// Row actions (GRID-55, GRID-56c): the form carries the shortcut, primary and dangerous flags; chords parse, match and label.
import { describe, it, expect } from 'vitest';
import { cellContent, renderAction } from './render.js';
import { chordLabel, keyshortcuts, matchesChord, parseChord } from './keys.js';
import { CELL_COLUMNS, COLUMNS, generateRows, withCells } from './data.js';

describe('the action form', () => {
  it('says its keys, whether it is primary, and marks a dangerous button', () => {
    expect(renderAction({ label: 'Pause', action: '/a/', fields: { id: 'r1' }, keys: ['Alt+Shift+P', 'Ctrl+P'], primary: true }, 'EXC-0001'))
      .toBe('<form method="post" action="/a/" class="a11y-table__action" data-keys="Alt+Shift+P Ctrl+P" data-primary><input type="hidden" name="id" value="r1"><button type="submit">Pause<span class="visually-hidden"> EXC-0001</span></button></form>');
    expect(renderAction({ label: 'Close', action: '/a/', method: 'get', dangerous: true }, ''))
      .toBe('<form method="get" action="/a/" class="a11y-table__action"><button type="submit" class="dangerous">Close</button></form>');
  });
  it('is the demo\'s: Pause and Resume primary on Alt+Shift+P, Close dangerous on Alt+Shift+X', () => {
    const rows = withCells(generateRows(40));
    const paused = rows.find((r) => r.cells.status === 'paused')!;
    expect(paused.actions!.act).toEqual([
      { label: 'Resume', action: '/actions/', method: 'post', fields: { id: paused.id, do: 'resume' }, keys: ['Alt+Shift+P'], primary: true },
      { label: 'Close', action: '/actions/', method: 'post', fields: { id: paused.id, do: 'close' }, keys: ['Alt+Shift+X'], dangerous: true }
    ]);
    const html = cellContent(paused, CELL_COLUMNS[2]!, 'en-US', [...COLUMNS, ...CELL_COLUMNS]);
    expect(html).toContain('data-keys="Alt+Shift+P" data-primary');
    expect(html).toContain('<button type="submit" class="dangerous">Close');
  });
});

describe('chords', () => {
  it('parse modifiers and the key, "+" included', () => {
    expect(parseChord('Alt+Shift+P')).toEqual({ ctrl: false, alt: true, shift: true, meta: false, key: 'P' });
    expect(parseChord('Cmd+Enter')).toEqual({ ctrl: false, alt: false, shift: false, meta: true, key: 'Enter' });
    expect(parseChord('Ctrl++')).toEqual({ ctrl: true, alt: false, shift: false, meta: false, key: '+' });
  });
  it('match a key event by physical key for letters and digits, so the Mac\'s Alt characters do not matter', () => {
    const ev = (o: Partial<KeyboardEvent>) => ({ key: '', code: '', ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...o });
    expect(matchesChord(ev({ key: '∏', code: 'KeyP', altKey: true, shiftKey: true }), 'Alt+Shift+P')).toBe(true);
    expect(matchesChord(ev({ key: 'P', code: 'KeyP', altKey: true, shiftKey: true }), 'Alt+Shift+P')).toBe(true);
    expect(matchesChord(ev({ key: 'p', code: 'KeyP', altKey: true }), 'Alt+Shift+P')).toBe(false); // Shift missing
    expect(matchesChord(ev({ key: 'p', code: 'KeyP', altKey: true, shiftKey: true, ctrlKey: true }), 'Alt+Shift+P')).toBe(false); // an extra modifier
    expect(matchesChord(ev({ key: 'Delete', code: 'Delete' }), 'Delete')).toBe(true);
    expect(matchesChord(ev({ key: '1', code: 'Digit1', ctrlKey: true }), 'Ctrl+1')).toBe(true);
    expect(matchesChord(ev({ key: ' ', code: 'Space' }), 'Space')).toBe(true);
  });
  it('label as glyphs on a Mac and words elsewhere, and declare as aria-keyshortcuts', () => {
    expect(chordLabel('Alt+Shift+P', true)).toBe('⌥⇧P');
    expect(chordLabel('Alt+Shift+P', false)).toBe('Alt+Shift+P');
    expect(chordLabel('Ctrl+Meta+ArrowDown', true)).toBe('⌃⌘↓');
    expect(chordLabel('Escape', false)).toBe('Esc');
    expect(keyshortcuts(['Alt+Shift+P', 'Ctrl+ '])).toBe('Alt+Shift+P Ctrl+Space');
  });
});
