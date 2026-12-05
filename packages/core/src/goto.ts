// Go to folder (02 HTML-11a, 03 NOJS-32b): normalising a typed path and resolving it against the folder tree.
import { normalizePath } from './paths.js';
import type { TreeNode } from './types.js';

/** The typed text as a source-relative folder path: trimmed, slashes collapsed, leading and trailing ones dropped; "" and "/" are the root. */
export function normalizeGotoPath(input: string): string {
  return normalizePath(input.trim());
}

/**
 * Where a typed path leads in a (possibly partly loaded) tree whose top level is the root's folders:
 * - `found`: every segment names a folder; `path` is the normalised folder path ("/" for the root).
 * - `unloaded`: the walk reached a folder whose children were cut off (11 MS-43); fetch the branch at `at` and resolve again.
 * - `missing`: a segment names no folder.
 * Segments match folder names exactly, the way the server lists them.
 */
export type GotoResolution = { status: 'found'; path: string } | { status: 'unloaded'; at: string } | { status: 'missing'; path: string };

export function resolveGotoPath(nodes: readonly TreeNode[], input: string): GotoResolution {
  const path = normalizeGotoPath(input);
  if (path === '/') return { status: 'found', path };
  const segs = path.split('/');
  if (segs.some((s) => s === '.' || s === '..')) return { status: 'missing', path };
  let level: readonly TreeNode[] = nodes;
  let at = '/';
  for (let i = 0; i < segs.length; i++) {
    const node = level.find((n) => n.name === segs[i]);
    if (!node) return { status: 'missing', path };
    at = normalizePath(node.cd);
    if (i === segs.length - 1) return { status: 'found', path: at };
    if (!node.children) return { status: 'unloaded', at };
    level = node.children;
  }
  return { status: 'found', path: at };
}

/** The folder whose children would complete `input` (the text up to its last "/"), or null at the root. */
export function gotoParent(input: string): string | null {
  const text = input.trim().replace(/^\/+/, '');
  const i = text.lastIndexOf('/');
  if (i <= 0) return null;
  const parent = normalizePath(text.slice(0, i));
  return parent === '/' ? null : parent;
}

/** Every folder path in the tree, sorted, for the completion list. */
export function folderPaths(nodes: readonly TreeNode[]): string[] {
  const out: string[] = [];
  const walk = (ns: readonly TreeNode[]) => { for (const n of ns) { out.push(normalizePath(n.cd)); if (n.children) walk(n.children); } };
  walk(nodes);
  return out.sort();
}
