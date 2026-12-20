// Move, copy and rename with caption sidecars (11 MS-06a, MS-06b). Drivers move one item; this keeps a video and the
// WebVTT files paired with it together, from the paired listing every driver returns (MS-04c), so all four agree.
import { basename, joinPath, mediaKind, normalizePath, parentPath, renamedSidecar, sidecarsOf, type Entry } from '@markuptips/eureka-core';
import { PathError, transferTarget, type MediaSource } from './fs-source.js';

/** The sidecars that go with the item at `rel` (none unless it is a video with paired tracks). */
async function travelling(source: MediaSource, rel: string, exclusive: boolean): Promise<{ listing: Entry[]; names: string[] }> {
  if (mediaKind(basename(rel)) !== 'video') return { listing: [], names: [] };
  const listing = await source.listDirectory(parentPath(rel));
  return { listing, names: sidecarsOf(listing, basename(rel), { exclusive }).map((e) => e.filename!) };
}

/**
 * Move or copy the item at `path` into the folder `to` (11 MS-06a); a video takes its sidecars along (MS-06b), except, on a
 * move, one another video staying behind also uses. Every name is checked free at the destination before anything moves.
 * Returns the listing of the directory the item was in.
 */
export async function transferItem(source: MediaSource, path: string, to: string, { copy = false }: { copy?: boolean } = {}): Promise<Entry[]> {
  const rel = normalizePath(path), toRel = normalizePath(to);
  transferTarget(rel, toRel, copy); // 400s before any request to the backend
  const { names } = await travelling(source, rel, !copy);
  if (names.length) {
    const there = new Set((await source.listDirectory(toRel)).map((e) => e.filename ?? e.foldername));
    for (const n of [basename(rel), ...names]) if (there.has(n)) throw new PathError(`${n} already exists in ${toRel}`, 409);
  }
  const run = (p: string) => (copy ? source.copy(p, toRel) : source.move(p, toRel));
  let out = await run(rel);
  for (const n of names) out = await run(joinPath(parentPath(rel), n));
  return out;
}

/**
 * Rename the item at `path` to `name` (11 MS-06); a video's sidecars paired with it alone follow the new stem
 * (`clip.en.vtt` → `talk.en.vtt`, MS-06b) when the new name is still a video's. A taken sidecar name refuses the whole
 * rename with 409 before anything changes.
 */
export async function renameItem(source: MediaSource, path: string, name: string): Promise<Entry[]> {
  const rel = normalizePath(path), old = basename(rel), dir = parentPath(rel);
  const { listing, names } = await travelling(source, rel, true);
  const pairs = names.map((n) => [n, renamedSidecar(n, old, name)] as const).filter((x): x is readonly [string, string] => x[1] !== null);
  if (!pairs.length) return source.rename(rel, name);
  const taken = new Set(listing.map((e) => e.filename ?? e.foldername));
  for (const [, n] of pairs) if (taken.has(n)) throw new PathError(`${n} already exists`, 409);
  let out = await source.rename(rel, name);
  for (const [from, n] of pairs) out = await source.rename(joinPath(dir, from), n);
  return out;
}
