import { describe, it, expect } from 'vitest';
import { loadPersisted, persist, type StorageLike } from './persistence.js';
import { createStore, initialState } from './store.js';
import { resolveConfig } from './types.js';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => { data.set(k, v); }, removeItem: (k) => { data.delete(k); } };
}
const stateAt = (path: string, over: Parameters<typeof resolveConfig>[0] = {}) => {
  const store = createStore(initialState({ config: resolveConfig({ mediaSource: 0, currentDirectory: path, ...over }), locale: 'en' }));
  return store.getState();
};

describe('persistence (07 STATE-30, 01 CON-11a)', () => {
  it('remembers the location and the view by default', () => {
    const storage = memoryStorage();
    persist(storage, 'p__', stateAt('/photos'));
    expect(loadPersisted(storage, 'p__').location).toEqual({ source: 0, path: 'photos' }) // paths are stored normalised;
    expect(loadPersisted(storage, 'p__').view?.mode).toBe('table');
  });
  it('with rememberLocation off neither writes nor reads the location, while the view persists', () => {
    const storage = memoryStorage();
    persist(storage, 'p__', stateAt('/photos', { rememberLocation: false, mode: 'grid' }));
    expect(storage.data.has('p__location')).toBe(false);
    expect(loadPersisted(storage, 'p__').view?.mode).toBe('grid');
    // a location stored earlier (by another instance, or before the option was set) is left unread and untouched
    storage.setItem('p__location', JSON.stringify({ source: 0, path: '/elsewhere' }));
    persist(storage, 'p__', stateAt('/recent', { rememberLocation: false }));
    expect(loadPersisted(storage, 'p__', { location: false }).location).toBeUndefined();
    expect(loadPersisted(storage, 'p__').location).toEqual({ source: 0, path: '/elsewhere' });
    // so the instance opens where the host points it
    const persisted = loadPersisted(storage, 'p__', { location: false });
    expect(initialState({ config: resolveConfig({ mediaSource: 0, currentDirectory: '/recent', rememberLocation: false }), persisted }).listing.path).toBe('recent');
  });
});
