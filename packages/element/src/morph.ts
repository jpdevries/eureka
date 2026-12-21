// A small keyed DOM morph: updates `from` in place so it matches `to`, reusing
// nodes wherever it can. Elements with an id are matched by id regardless of
// position (so a row keeps its node when the listing is re-sorted, and the
// focused element stays focused); everything else is matched by position and
// tag. Form control state is reconciled from the rendered attributes; a
// `<dialog>`'s `open` state is left to the element.

export interface MorphOptions {
  /** Markup for a keep-placeholder (`data-eureka-keep`) whose node is missing, by id; the placeholder is replaced with it. */
  resolveKeep?: (id: string) => string | undefined;
}

export function morphChildren(from: ParentNode & Node, to: ParentNode & Node, options: MorphOptions = {}): void {
  const fromById = new Map<string, Element>();
  for (let c = from.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (c as Element).id) fromById.set((c as Element).id, c as Element);
  const toIds = new Set<string>();
  for (let c = to.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && (c as Element).id) toIds.add((c as Element).id);

  let fromNode: ChildNode | null = from.firstChild;
  let toNode: ChildNode | null = to.firstChild;
  while (toNode) {
    const nextTo: ChildNode | null = toNode.nextSibling;
    // drop keyed nodes that no longer exist
    while (fromNode && fromNode.nodeType === 1 && (fromNode as Element).id && !toIds.has((fromNode as Element).id)) {
      const gone: ChildNode = fromNode; fromNode = fromNode.nextSibling; from.removeChild(gone);
    }
    const toId = toNode.nodeType === 1 ? (toNode as Element).id : '';
    let match: ChildNode | null = null;
    if (toId) match = fromById.get(toId) ?? null;
    else if (fromNode && !(fromNode.nodeType === 1 && (fromNode as Element).id) && sameKind(fromNode, toNode)) match = fromNode;
    const keep = toNode.nodeType === 1 && (toNode as Element).hasAttribute('data-eureka-keep');
    if (match) {
      if (match !== fromNode) from.insertBefore(match, fromNode);
      if (!keep) morphNode(match, toNode, options); // a keep-placeholder means "unchanged": leave the node alone
      fromNode = match.nextSibling;
    } else if (keep) {
      const markup = options.resolveKeep?.(toId);
      const replacement = markup ? fragmentFrom(markup, from.ownerDocument ?? document).firstElementChild : null;
      from.insertBefore(replacement ?? toNode, fromNode);
    } else {
      from.insertBefore(toNode, fromNode); // adopt the new node (moves it out of `to`)
    }
    toNode = nextTo;
  }
  while (fromNode) { const n: ChildNode | null = fromNode.nextSibling; from.removeChild(fromNode); fromNode = n; }
}

function sameKind(a: Node, b: Node): boolean {
  return a.nodeType === b.nodeType && (a.nodeType !== 1 || (a as Element).tagName === (b as Element).tagName);
}

export function morphNode(from: ChildNode, to: ChildNode, options: MorphOptions = {}): void {
  if (from.nodeType !== 1) { if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue; return; }
  const f = from as Element, t = to as Element;
  if (f.tagName !== t.tagName) { f.replaceWith(t); return; }
  if (t.classList.contains('eureka__card')) {
    // one element, one entry (07 STATE-50b): a card drawn for another path is replaced, never handed a different entry
    if (!f.classList.contains('eureka__card') || f.getAttribute('data-path') !== t.getAttribute('data-path')) { f.replaceWith(t); return; }
    morphCard(f, t); return;
  }
  if (t.classList.contains('eureka__preview__content')) {
    // the Quick Preview's host element (02 HTML-97b): written once, then the host's; one for another item is replaced
    if (!f.classList.contains('eureka__preview__content') || f.getAttribute('data-path') !== t.getAttribute('data-path')) f.replaceWith(t);
    return;
  }
  morphAttributes(f, t);
  syncControl(f, t);
  if (t.tagName !== 'TEXTAREA') morphChildren(f, t, options);
}

/**
 * A host's card element (02 HTML-66i): only what Eureka wrote is kept in step (the class, `data-card`, `data-path`
 * and the ratio); its children and every other attribute are the host's, so a redraw neither removes what the card
 * added nor restores what it took out.
 */
function morphCard(from: Element, to: Element): void {
  if (!from.classList.contains('eureka__card')) from.classList.add('eureka__card');
  const name = to.getAttribute('data-card'); if (name !== null && from.getAttribute('data-card') !== name) from.setAttribute('data-card', name);
  const ratio = to.getAttribute('data-ratio');
  if (ratio === null) from.removeAttribute('data-ratio'); else if (from.getAttribute('data-ratio') !== ratio) from.setAttribute('data-ratio', ratio);
  styleFromData(from as HTMLElement);
}

/**
 * Markup carries no `style` attribute (02 HTML-06): a Content Security Policy whose `style-src` has no 'unsafe-inline'
 * refuses the attribute, from the parser and from `setAttribute` alike. The few values that differ per element travel as
 * data attributes, and are set here through the CSSOM, which such a policy allows:
 * `data-ratio="W / H"` (media proportions), `data-depth="N"` (a tree level), `data-block-size="N"` (a spacer, in px).
 */
const DATA_STYLED = '[data-ratio], [data-depth], [data-block-size]';
const RATIO = /^\d+(?:\.\d+)? \/ \d+(?:\.\d+)?$/, COUNT = /^\d+$/;

/** Set the styles the data attributes of `root`'s descendants ask for; cheap to repeat, since a value already there is left alone. */
export function applyDataStyles(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>(DATA_STYLED)) styleFromData(el);
}

function styleFromData(el: HTMLElement): void {
  const style = el.style;
  if (!style) return;
  const put = (prop: string, value: string | null): void => {
    if (value === null) { if (style.getPropertyValue(prop)) style.removeProperty(prop); }
    else if (style.getPropertyValue(prop) !== value) style.setProperty(prop, value);
  };
  const ratio = el.getAttribute('data-ratio'), depth = el.getAttribute('data-depth'), size = el.getAttribute('data-block-size');
  const r = ratio !== null && RATIO.test(ratio) ? ratio : null;
  if (el.classList.contains('eureka__card')) { put('--eureka-media-ratio', r); return; } // a host's element (02 HTML-66i): every other inline style on it is the host's
  // an animated picture's wrapper takes the proportions itself; a skeleton reads them through the custom property
  const own = el.classList.contains('eureka__media-animated') || el.classList.contains('eureka__media-object');
  put('aspect-ratio', own ? r : null);
  put('--eureka-media-ratio', own ? null : r);
  put('--depth', depth !== null && COUNT.test(depth) ? depth : null);
  put('block-size', size !== null && COUNT.test(size) ? `${size}px` : null);
  if (!el.getAttribute('style')) el.removeAttribute('style'); // nothing left: no empty attribute behind
}

const KEEP: Record<string, Set<string>> = { DIALOG: new Set(['open']) };

function morphAttributes(from: Element, to: Element): void {
  const keep = KEEP[from.tagName];
  for (const a of Array.from(to.attributes)) if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
  // `style` is never in the markup (02 HTML-06), so it is not the markup's to remove: what the data attributes ask for is
  // kept in step below, and anything else on it was set through the CSSOM by the element (the row menu's position)
  let styled = false;
  for (const a of Array.from(from.attributes)) {
    if (a.name === 'style' && !to.hasAttribute('style')) { styled = true; continue; }
    if (!to.hasAttribute(a.name) && !keep?.has(a.name)) from.removeAttribute(a.name);
  }
  if (styled || from.matches(DATA_STYLED)) styleFromData(from as HTMLElement);
}

function syncControl(from: Element, to: Element): void {
  switch (from.tagName) {
    case 'INPUT': {
      const f = from as HTMLInputElement, t = to as HTMLInputElement;
      if (f.type === 'checkbox' || f.type === 'radio') { if (f.checked !== t.hasAttribute('checked')) f.checked = t.hasAttribute('checked'); }
      else if (f.type !== 'file') { const v = t.getAttribute('value') ?? ''; if (f.value !== v) f.value = v; }
      break;
    }
    case 'TEXTAREA': { const f = from as HTMLTextAreaElement, v = to.textContent ?? ''; if (f.value !== v) f.value = v; if (f.defaultValue !== v) f.defaultValue = v; break; }
    case 'OPTION': { const f = from as HTMLOptionElement, sel = to.hasAttribute('selected'); if (f.selected !== sel) f.selected = sel; break; }
    case 'DETAILS': { const f = from as HTMLDetailsElement, open = to.hasAttribute('open'); if (f.open !== open) f.open = open; break; }
  }
}

/** Parse markup into a detached fragment. */
export function fragmentFrom(markup: string, doc: Document = document): DocumentFragment {
  const tpl = doc.createElement('template');
  tpl.innerHTML = markup;
  return tpl.content;
}
