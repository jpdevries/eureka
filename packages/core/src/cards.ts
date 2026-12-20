// Host-defined cards (01 CON-12b, 02 HTML-66i, 07 STATE-50b, 11 MS-04f): the source names the kind of thing an entry
// is (`card`), the host maps that name to a custom element it defines, and the tile holds that element around the
// picture. Pure helpers only: validation and the lookup. The renderer places the element; the element hands it the entry.
import { isFile, type Entry, type ViewMode } from './types.js';

/** Card name → the tag of a custom element the host defines. */
export type Cards = Readonly<Record<string, string>>;

/** A card name (11 MS-04f): an NSID fits, as does a plain word. */
const NAME = /^[A-Za-z][A-Za-z0-9.-]*$/;
/** A custom element name, ASCII only: it is written into markup as a tag, so nothing else is let through. */
const TAG = /^[a-z][a-z0-9._]*-[a-z0-9._-]*$/;
/** Hyphenated names HTML reserves, which can never be custom elements. */
const RESERVED = new Set(['annotation-xml', 'color-profile', 'font-face', 'font-face-src', 'font-face-uri', 'font-face-format', 'font-face-name', 'missing-glyph']);

/** The modes whose tiles are large enough for a card (02 HTML-66i); table and list keep the picture. */
export const CARD_MODES: ReadonlySet<ViewMode> = new Set<ViewMode>(['thumb', 'grid', 'masonry']);

export const isCardName = (name: unknown): name is string => typeof name === 'string' && name.length <= 317 && NAME.test(name);
export const isCardTag = (tag: unknown): tag is string => typeof tag === 'string' && TAG.test(tag) && !RESERVED.has(tag);

/** Validate what the host registered (01 CON-12b, CON-12c): bad pairs are dropped with a warning, never thrown. `option` names the map in the warnings. */
export function normalizeCards(input: unknown, option: 'cards' | 'previews' = 'cards'): { cards: Record<string, string>; warnings: string[] } {
  const cards: Record<string, string> = Object.create(null) as Record<string, string>;
  const warnings: string[] = [];
  if (input === undefined || input === null) return { cards, warnings };
  if (typeof input !== 'object' || Array.isArray(input)) return { cards, warnings: [`Eureka: \`${option}\` must be an object of card name to custom element tag; ignored.`] };
  for (const [name, tag] of Object.entries(input as Record<string, unknown>)) {
    const what = option === 'previews' ? 'preview' : 'card';
    if (!isCardName(name)) { warnings.push(`Eureka: ${what} name ${JSON.stringify(name)} must match ${NAME}; dropped.`); continue; }
    if (!isCardTag(tag)) { warnings.push(`Eureka: ${what} "${name}" needs the tag of a custom element (lowercase, with a hyphen), not ${JSON.stringify(tag)}; dropped.`); continue; }
    cards[name] = tag;
  }
  return { cards, warnings };
}

/** The tag that draws `entry` in `mode`, or null when it shows its picture: no `card`, no mapping, a folder, table or list. */
export function cardTagFor(cards: Cards | undefined, entry: Entry, mode: ViewMode): string | null {
  if (!cards || !CARD_MODES.has(mode) || !isFile(entry)) return null;
  const name = (entry as { card?: unknown }).card;
  if (!isCardName(name) || !Object.prototype.hasOwnProperty.call(cards, name)) return null;
  const tag = cards[name];
  return isCardTag(tag) ? tag : null;
}

/** The tag that is the Quick Preview's body for `entry` (01 CON-12c), or null when Eureka shows its own view: no `card`, no mapping, a folder. Every mode: a preview needs no tile. */
export function previewTagFor(previews: Cards | undefined, entry: Entry): string | null {
  if (!previews || !isFile(entry)) return null;
  const name = (entry as { card?: unknown }).card;
  if (!isCardName(name) || !Object.prototype.hasOwnProperty.call(previews, name)) return null;
  const tag = previews[name];
  return isCardTag(tag) ? tag : null;
}
