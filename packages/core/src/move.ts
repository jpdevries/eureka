// Move and copy (02 HTML-91a, 11 MS-06a): which folders can receive a set of items. The dialog disables the radios this
// refuses and says why; the server refuses the same cases with 400 before touching anything.
import { normalizePath, parentPath, basename } from './paths.js';

/** Why the items cannot go to the folder: none named yet, already there, or a folder into itself (or below itself). */
export type TransferProblem = { reason: 'empty' } | { reason: 'alreadyThere'; folder: string } | { reason: 'intoItself'; folder: string };

/**
 * Why the items at `paths` cannot be moved or copied into `dest`, or null when they can. `dest` is a folder path as typed
 * (normalised here); an empty string names no folder yet, unlike Go to folder, where it is the root (02 HTML-91a).
 * Copying into the items' own folder is refused too: the names are taken, and nothing is renamed to make room (11 MS-06a).
 */
export function transferProblem(paths: readonly string[], dest: string): TransferProblem | null {
  if (dest.trim() === '') return { reason: 'empty' };
  const to = normalizePath(dest.trim());
  for (const raw of paths) { const p = normalizePath(raw); if (to === p || to.startsWith(p + '/')) return { reason: 'intoItself', folder: basename(p) }; }
  for (const raw of paths) if (parentPath(normalizePath(raw)) === to) return { reason: 'alreadyThere', folder: to };
  return null;
}
