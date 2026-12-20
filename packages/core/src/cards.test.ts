import { describe, expect, it } from 'vitest';
import { cardTagFor, normalizeCards, previewTagFor } from './cards.js';
import type { Entry } from './types.js';

const file = (card?: unknown): Entry => ({ directory: '/', path: 'a.json', filename: 'a.json', absoluteURL: '/a.json', editedOn: 0, fileSize: 1, ...(card === undefined ? {} : { card }) } as Entry);
const folder: Entry = { directory: 'd', path: 'd', foldername: 'd', absoluteURL: '/d', editedOn: 0, fileSize: 0, card: 'recipe' } as Entry;

describe('host-defined cards (01 CON-12b, 11 MS-04f)', () => {
  it('keeps valid pairs and drops the rest with a warning, never throwing', () => {
    const { cards, warnings } = normalizeCards({ recipe: 'recipe-card', 'exchange.recipe.recipe': 'x-recipe', 'app.bsky.graph.listitem': 'list-item', '9lives': 'cat-card', 'has space': 'x-y', plain: 'div', upper: 'Recipe-Card', reserved: 'font-face', markup: 'x-y onload=alert(1)', number: 7 });
    expect({ ...cards }).toEqual({ recipe: 'recipe-card', 'exchange.recipe.recipe': 'x-recipe', 'app.bsky.graph.listitem': 'list-item' });
    expect(warnings).toHaveLength(7);
    expect(warnings.join('\n')).toMatch(/card name "9lives" must match/);
    expect(warnings.join('\n')).toMatch(/card "plain" needs the tag of a custom element/);
  });
  it('takes nothing from a value that is not a plain object', () => {
    expect(normalizeCards(undefined)).toEqual({ cards: {}, warnings: [] });
    expect(normalizeCards(['recipe-card']).warnings).toEqual(['Eureka: `cards` must be an object of card name to custom element tag; ignored.']);
    expect(normalizeCards('recipe-card').warnings).toHaveLength(1);
  });
  it('gives the tag for a mapped file in thumb, grid and masonry, and nothing in table or list', () => {
    const cards = { recipe: 'recipe-card' };
    for (const mode of ['thumb', 'grid', 'masonry'] as const) expect(cardTagFor(cards, file('recipe'), mode)).toBe('recipe-card');
    for (const mode of ['table', 'list'] as const) expect(cardTagFor(cards, file('recipe'), mode)).toBeNull();
  });
  it('shows the picture for an entry with no card, an unmapped one, a folder, or a name that is not one', () => {
    const cards = { recipe: 'recipe-card' };
    expect(cardTagFor(cards, file(), 'grid')).toBeNull();
    expect(cardTagFor(cards, file('post'), 'grid')).toBeNull();
    expect(cardTagFor(cards, folder, 'grid')).toBeNull();
    expect(cardTagFor(cards, file('toString'), 'grid')).toBeNull(); // not an own key of the map
    expect(cardTagFor(cards, file(7), 'grid')).toBeNull();
    expect(cardTagFor(undefined, file('recipe'), 'grid')).toBeNull();
    expect(cardTagFor({ recipe: 'div' }, file('recipe'), 'grid')).toBeNull(); // an unvalidated map never yields a plain tag
  });
});

describe('host-defined previews (01 CON-12c)', () => {
  it('validates the map as cards are, and names itself in the warnings', () => {
    const { cards, warnings } = normalizeCards({ recipe: 'recipe-preview', plain: 'div' }, 'previews');
    expect({ ...cards }).toEqual({ recipe: 'recipe-preview' });
    expect(warnings.join('\n')).toMatch(/preview/);
    expect(normalizeCards(['x-y'], 'previews').warnings[0]).toContain('`previews`');
  });
  it('gives the tag for a mapped file whatever the view mode, and nothing for a folder or an unmapped card', () => {
    const previews = { recipe: 'recipe-preview' };
    expect(previewTagFor(previews, file('recipe'))).toBe('recipe-preview');
    expect(previewTagFor(previews, file('post'))).toBeNull();
    expect(previewTagFor(previews, file())).toBeNull();
    expect(previewTagFor(previews, folder)).toBeNull();
    expect(previewTagFor(previews, file('toString'))).toBeNull();
    expect(previewTagFor(undefined, file('recipe'))).toBeNull();
    expect(previewTagFor({ recipe: 'div' }, file('recipe'))).toBeNull();
  });
});
