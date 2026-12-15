// Draft cache (design §4.5): a stable key, an in-memory LRU by default, any host store behind the same two methods.
import type { SourceId } from '../types.js';
import type { AltTextCache } from './types.js';

/** FNV-1a, enough to tell two prompts apart in a key; not a security hash. */
export function hashString(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** Drafts are reused only for the same file (path, edit time, size) written by the same backend, language and prompt. */
export function altCacheKey(p: { source: SourceId | null; path: string; editedOn: number | string; fileSize: number; backend: string; language: string; prompt: string }): string {
  return [String(p.source ?? ''), p.path, String(p.editedOn), String(p.fileSize), p.backend, p.language, hashString(p.prompt)].join('|');
}

export function createMemoryCache(limit = 500): Required<AltTextCache> {
  const m = new Map<string, string>();
  return {
    get(key) { const v = m.get(key); if (v !== undefined) { m.delete(key); m.set(key, v); } return v; },
    set(key, text) { m.delete(key); m.set(key, text); while (m.size > limit) m.delete(m.keys().next().value as string); },
    delete(key) { m.delete(key); }
  };
}
