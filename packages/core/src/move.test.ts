import { describe, it, expect } from 'vitest';
import { transferProblem } from './move.js';
import { renamedSidecar, sidecarsOf, pairCaptionTracks } from './tracks.js';
import { initialState, reduce, transferTreeNode, selectCan } from './store.js';
import { resolveConfig, type Entry, type TreeNode } from './types.js';

describe('transferProblem (02 HTML-91a, 11 MS-06a)', () => {
  it('names no folder for an empty field, and accepts any other folder', () => {
    expect(transferProblem(['a/one.txt'], '')).toEqual({ reason: 'empty' });
    expect(transferProblem(['a/one.txt'], '  ')).toEqual({ reason: 'empty' });
    expect(transferProblem(['a/one.txt'], '/')).toBeNull();
    expect(transferProblem(['a/one.txt'], ' /b/ ')).toBeNull();
  });
  it('refuses the folder the items are in, and a folder into itself or below itself', () => {
    expect(transferProblem(['a/one.txt'], 'a/')).toEqual({ reason: 'alreadyThere', folder: 'a' });
    expect(transferProblem(['one.txt'], '/')).toEqual({ reason: 'alreadyThere', folder: '/' });
    expect(transferProblem(['a/b'], 'a/b')).toEqual({ reason: 'intoItself', folder: 'b' });
    expect(transferProblem(['a/b', 'a/x.txt'], 'a/b/c')).toEqual({ reason: 'intoItself', folder: 'b' });
    expect(transferProblem(['a/b'], 'a/bc')).toBeNull(); // a sibling sharing a prefix is fine
  });
});

describe('caption sidecars travelling (11 MS-06b)', () => {
  const f = (name: string): Entry => ({ filename: name, directory: 'v', path: `v/${name}`, absoluteURL: `/s/v/${name}`, editedOn: 0, fileSize: 1 });
  const listing = pairCaptionTracks([f('clip.en.vtt'), f('clip.mp4'), f('clip.nl.captions.vtt'), f('notes.vtt')]);
  it('are the sidecars a video\'s tracks point at', () => {
    expect(sidecarsOf(listing, 'clip.mp4').map((e) => e.filename)).toEqual(['clip.en.vtt', 'clip.nl.captions.vtt']);
    expect(sidecarsOf(listing, 'notes.vtt')).toEqual([]);
    expect(sidecarsOf(listing, 'missing.mp4')).toEqual([]);
  });
  it('exclusive: a sidecar another video also uses stays behind', () => {
    const two = pairCaptionTracks([f('clip.en.vtt'), f('clip.mp4'), f('clip.webm')]);
    expect(sidecarsOf(two, 'clip.webm').map((e) => e.filename)).toEqual(['clip.en.vtt']);
    expect(sidecarsOf(two, 'clip.webm', { exclusive: true })).toEqual([]);
  });
  it('follow a renamed video to its new stem while it stays a video', () => {
    expect(renamedSidecar('clip.en.vtt', 'clip.mp4', 'talk.mp4')).toBe('talk.en.vtt');
    expect(renamedSidecar('clip.vtt', 'clip.mp4', 'talk.webm')).toBe('talk.vtt');
    expect(renamedSidecar('clip.vtt', 'clip.mp4', 'clip.webm')).toBeNull(); // same stem: nothing to rename
    expect(renamedSidecar('clip.vtt', 'clip.mp4', 'talk.txt')).toBeNull(); // no longer a video
  });
});

describe('store: move and copy (07 §4)', () => {
  const file = (dir: string, name: string): Entry => ({ filename: name, directory: dir, path: `${dir}/${name}`, absoluteURL: '', editedOn: 0, fileSize: 1 });
  const folder = (p: string): Entry => ({ foldername: p.split('/').pop()!, directory: p, path: p, absoluteURL: '', editedOn: 0, fileSize: 0 });
  const tree: TreeNode[] = [{ name: 'a', cd: 'a', children: [{ name: 'b', cd: 'a/b', children: [{ name: 'c', cd: 'a/b/c', children: [] }] }] }, { name: 'dest', cd: 'dest', children: [] }, { name: 'deep', cd: 'deep' }];
  function at(): ReturnType<typeof initialState> {
    let s = initialState({ config: resolveConfig({ currentDirectory: 'a' }) });
    s = reduce(s, { type: 'sources/loaded', sources: [{ id: 0, name: 'fs' }, { id: 1, name: 'ro', capabilities: { move: false } }] });
    s = reduce(s, { type: 'tree/loaded', source: 0, nodes: tree });
    s = reduce(s, { type: 'listing/loaded', source: 0, path: 'a', entries: [folder('a/b'), file('a', 'one.txt'), file('a', 'two.txt')] });
    s = reduce(s, { type: 'tree/toggle', path: 'a/b', open: true });
    return s;
  }
  it('is pessimistic: moving marks pending, moved drops the items, their selection and moves the tree branch', () => {
    let s = at();
    s = reduce(s, { type: 'view/setChooseMode', mode: 'multiple' });
    s = reduce(s, { type: 'selection/toggle', path: 'a/one.txt', checked: true });
    s = reduce(s, { type: 'selection/toggle', path: 'a/two.txt', checked: true });
    s = reduce(s, { type: 'selection/focus', path: 'a/one.txt' });
    s = reduce(s, { type: 'dialog/open', kind: 'move', targets: ['a/b', 'a/one.txt'] });
    s = reduce(s, { type: 'items/moving', paths: ['a/b', 'a/one.txt'], to: 'dest' });
    expect(s.pending.moving).toEqual(['a/b', 'a/one.txt']);
    expect(s.listing.entries).toHaveLength(3); // nothing removed until the server answers (STATE-21)
    s = reduce(s, { type: 'items/moved', paths: ['a/b', 'a/one.txt'], to: 'dest' });
    expect(s.pending.moving).toEqual([]);
    expect(s.dialog).toBeNull();
    expect(s.listing.entries.map((e) => e.path)).toEqual(['a/two.txt']);
    expect(s.selection.checked).toEqual(['a/two.txt']);
    expect(s.selection.focused).toBeNull();
    const nodes = s.tree.bySource['0']!;
    expect(nodes[0]!.children).toEqual([]);
    expect(nodes[1]).toEqual({ name: 'dest', cd: 'dest', children: [{ name: 'b', cd: 'dest/b', children: [{ name: 'c', cd: 'dest/b/c', children: [] }] }] });
    expect(s.tree.open).toContain('dest/b');
    expect(s.tree.open).not.toContain('a/b');
  });
  it('a copy keeps the items and adds an unloaded node; an unloaded destination is left to load', () => {
    let s = reduce(at(), { type: 'items/moved', paths: ['a/b'], to: 'dest', copy: true });
    expect(s.listing.entries).toHaveLength(3);
    expect(s.tree.bySource['0']![1]!.children).toEqual([{ name: 'b', cd: 'dest/b' }]);
    expect(findChildren(s.tree.bySource['0']!, 'a')).toHaveLength(1);
    s = reduce(at(), { type: 'items/moved', paths: ['a/b'], to: 'deep' });
    expect(s.tree.bySource['0']![2]).toEqual({ name: 'deep', cd: 'deep' });
    expect(transferTreeNode(tree, 'a/b', '/', false).nodes.map((n) => n.cd)).toEqual(['a', 'b', 'deep', 'dest']);
  });
  it('a failure clears pending and takes the fresh listing it came with; selectCan follows the move capability', () => {
    let s = reduce(at(), { type: 'items/moving', paths: ['a/one.txt'], to: 'dest' });
    s = reduce(s, { type: 'items/moveFailed', paths: ['a/one.txt'], error: '409', entries: [file('a', 'two.txt')] });
    expect(s.pending.moving).toEqual([]);
    expect(s.listing.entries.map((e) => e.path)).toEqual(['a/two.txt']);
    expect(selectCan(s).move).toBe(true);
    expect(selectCan(reduce(s, { type: 'source/select', id: 1 })).move).toBe(false);
    expect(selectCan({ ...s, config: { ...s.config, allowMove: false } }).move).toBe(false);
  });
});
function findChildren(nodes: TreeNode[], cd: string): TreeNode[] { return nodes.find((n) => n.cd === cd)?.children ?? []; }
