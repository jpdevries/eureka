import { describe, it, expect } from 'vitest';
import { folderPaths, gotoParent, normalizeGotoPath, resolveGotoPath } from './goto.js';
import type { TreeNode } from './types.js';

// assets/img/redwoods is cut off (no `children`), the way a server marks a node past treeDepth (11 MS-43)
const tree: TreeNode[] = [
  { name: 'assets', cd: 'assets', children: [
    { name: 'img', cd: 'assets/img', children: [{ name: 'redwoods', cd: 'assets/img/redwoods' }] },
    { name: 'docs', cd: 'assets/docs', children: [] }
  ] },
  { name: 'uploads', cd: 'uploads', children: [] }
];

describe('go to folder (02 HTML-11a)', () => {
  it('normalises slashes and space', () => {
    expect(normalizeGotoPath('  /assets//img/ ')).toBe('assets/img');
    expect(normalizeGotoPath('')).toBe('/');
    expect(normalizeGotoPath('/')).toBe('/');
  });
  it('finds loaded folders, leading and trailing slashes optional', () => {
    expect(resolveGotoPath(tree, 'assets/img')).toEqual({ status: 'found', path: 'assets/img' });
    expect(resolveGotoPath(tree, '/assets/docs/')).toEqual({ status: 'found', path: 'assets/docs' });
    expect(resolveGotoPath(tree, '')).toEqual({ status: 'found', path: '/' });
    expect(resolveGotoPath(tree, 'assets/img/redwoods')).toEqual({ status: 'found', path: 'assets/img/redwoods' });
  });
  it('asks for a cut-off branch before going deeper', () => {
    expect(resolveGotoPath(tree, 'assets/img/redwoods/2019')).toEqual({ status: 'unloaded', at: 'assets/img/redwoods' });
  });
  it('reports a path that names no folder', () => {
    expect(resolveGotoPath(tree, 'assets/nope')).toEqual({ status: 'missing', path: 'assets/nope' });
    expect(resolveGotoPath(tree, 'Assets')).toEqual({ status: 'missing', path: 'Assets' }); // exact, as the server lists them
    expect(resolveGotoPath(tree, 'assets/docs/deeper')).toEqual({ status: 'missing', path: 'assets/docs/deeper' }); // a loaded leaf
    expect(resolveGotoPath(tree, 'assets/../uploads')).toEqual({ status: 'missing', path: 'assets/../uploads' });
  });
  it('names the folder whose children complete the text', () => {
    expect(gotoParent('assets/img/')).toBe('assets/img');
    expect(gotoParent('/assets/img/red')).toBe('assets/img');
    expect(gotoParent('assets')).toBeNull();
    expect(gotoParent('/as')).toBeNull();
  });
  it('lists every loaded folder, sorted', () => {
    expect(folderPaths(tree)).toEqual(['assets', 'assets/docs', 'assets/img', 'assets/img/redwoods', 'uploads']);
  });
});
