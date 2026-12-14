// Keyboard shortcuts for row actions (spec 12 GRID-56c): a chord is written "Alt+Shift+P" (modifiers Ctrl, Alt, Shift,
// Meta; Cmd/Command and Option read as Meta and Alt), matched against a keydown event, and shown as "⌥⇧P" on a Mac or
// "Alt+Shift+P" elsewhere. Letters and digits match by physical key, so Alt+Shift+P is the same chord on a Mac where the
// key event's character is "∏".
export interface Chord { ctrl: boolean; alt: boolean; shift: boolean; meta: boolean; key: string }
const MODS: Record<string, 'ctrl' | 'alt' | 'shift' | 'meta'> = { ctrl: 'ctrl', control: 'ctrl', alt: 'alt', option: 'alt', shift: 'shift', meta: 'meta', cmd: 'meta', command: 'meta' };
const SHORT: Record<string, string> = { ' ': 'Space', Space: 'Space', Enter: 'Enter', Escape: 'Esc', Backspace: '⌫', Delete: 'Del', Home: 'Home', End: 'End', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };

export function parseChord(chord: string): Chord {
  const c: Chord = { ctrl: false, alt: false, shift: false, meta: false, key: '' };
  const parts = chord.trim().split('+');
  if (parts.length > 1 && parts[parts.length - 1] === '') { parts.pop(); parts[parts.length - 1] = '+'; } // "Ctrl++" is Ctrl and "+"
  parts.forEach((p, i) => { const m = MODS[p.toLowerCase()]; if (m && i < parts.length - 1) c[m] = true; else c.key = p; });
  return c;
}
/** The hint for a chord: "⌥⇧P" on a Mac, "Alt+Shift+P" elsewhere; Escape is "Esc", the arrows are arrows. */
export function chordLabel(chord: string, mac: boolean): string {
  const c = parseChord(chord);
  const key = SHORT[c.key] ?? (c.key.length === 1 ? c.key.toUpperCase() : c.key);
  if (mac) return `${c.ctrl ? '⌃' : ''}${c.alt ? '⌥' : ''}${c.shift ? '⇧' : ''}${c.meta ? '⌘' : ''}${key}`;
  return [c.ctrl && 'Ctrl', c.alt && 'Alt', c.shift && 'Shift', c.meta && 'Meta', key].filter(Boolean).join('+');
}
/** Does a key event press this chord: the same modifiers, and the key (a letter or digit by its physical key). */
export function matchesChord(e: { key: string; code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }, chord: string): boolean {
  const c = parseChord(chord);
  if (c.ctrl !== e.ctrlKey || c.alt !== e.altKey || c.shift !== e.shiftKey || c.meta !== e.metaKey) return false;
  if (/^[a-z]$/i.test(c.key)) return e.code === `Key${c.key.toUpperCase()}` || e.key.toLowerCase() === c.key.toLowerCase();
  if (/^[0-9]$/.test(c.key)) return e.code === `Digit${c.key}` || e.key === c.key;
  if (c.key === 'Space') return e.key === ' ';
  return e.key.toLowerCase() === c.key.toLowerCase();
}
/** The `aria-keyshortcuts` value for a list of chords: the chords themselves, space-separated, a bare space spelled "Space". */
export const keyshortcuts = (keys: readonly string[]): string => keys.map((k) => (k === ' ' || k.endsWith('+ ') ? `${k.slice(0, -1)}Space` : k.trim())).join(' ');
