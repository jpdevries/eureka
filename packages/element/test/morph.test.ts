// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { applyDataStyles, fragmentFrom, morphChildren } from '../src/morph.js';

const host = (markup: string) => { const d = document.createElement('div'); d.innerHTML = markup; return d; };
const apply = (d: HTMLElement, markup: string) => morphChildren(d, fragmentFrom(markup));

describe('morphChildren', () => {
  it('updates text and attributes in place', () => {
    const d = host('<p class="a" title="x">hello</p>');
    const p = d.firstElementChild!;
    apply(d, '<p class="b">bye</p>');
    expect(d.firstElementChild).toBe(p);
    expect(p.className).toBe('b');
    expect(p.hasAttribute('title')).toBe(false);
    expect(p.textContent).toBe('bye');
  });
  it('keeps keyed elements across a reorder', () => {
    const d = host('<table><tbody><tr id="a"><td>a</td></tr><tr id="b"><td>b</td></tr><tr id="c"><td>c</td></tr></tbody></table>');
    const [a, b, c] = Array.from(d.querySelectorAll('tr'));
    apply(d, '<table><tbody><tr id="c"><td>c</td></tr><tr id="a"><td>a!</td></tr></tbody></table>');
    const rows = Array.from(d.querySelectorAll('tr'));
    expect(rows).toEqual([c, a]);
    expect(b!.isConnected).toBe(false);
    expect(a!.textContent).toBe('a!');
  });
  it('replaces an element when the tag changes and adopts new siblings', () => {
    const d = host('<form class="eureka"></form><script type="application/json" id="p_state">{}</script>');
    apply(d, '<div class="eureka"><span>x</span></div>');
    expect(d.children.length).toBe(1);
    expect(d.firstElementChild!.tagName).toBe('DIV');
    expect(d.querySelector('script')).toBeNull();
  });
  it('reconciles form control state from the rendered attributes', () => {
    const d = host('<input id="f" type="search" value="a"><input id="c" type="checkbox"><select id="s"><option value="1">1</option><option value="2" selected>2</option></select><details id="d"></details>');
    const f = d.querySelector<HTMLInputElement>('#f')!, c = d.querySelector<HTMLInputElement>('#c')!, s = d.querySelector<HTMLSelectElement>('#s')!, det = d.querySelector<HTMLDetailsElement>('#d')!;
    f.value = 'typed'; // what the user typed, not yet in state
    apply(d, '<input id="f" type="search" value="typed"><input id="c" type="checkbox" checked><select id="s"><option value="1" selected>1</option><option value="2">2</option></select><details id="d" open></details>');
    expect(f.value).toBe('typed');
    expect(c.checked).toBe(true);
    expect(s.value).toBe('1');
    expect(det.open).toBe(true);
  });
  it('leaves a dialog\'s open state alone (the element drives showModal)', () => {
    const d = host('<dialog id="m" open><p>x</p></dialog>');
    apply(d, '<dialog id="m"><p>y</p></dialog>');
    expect(d.querySelector('dialog')!.hasAttribute('open')).toBe(true);
    expect(d.querySelector('dialog p')!.textContent).toBe('y');
  });
});

describe('keep placeholders (PERF-11)', () => {
  it('leaves a kept row untouched and resolves a missing one from the memo', () => {
    const d = host('<table><tbody><tr id="a"><td>a</td></tr><tr id="b"><td>b</td></tr></tbody></table>');
    const a = d.querySelector('#a')!;
    a.setAttribute('data-touched', '1'); // would be removed by a real morph of this row
    morphChildren(d, fragmentFrom('<table><tbody><tr id="a" data-eureka-keep></tr><tr id="c" data-eureka-keep></tr><tr id="b"><td>b!</td></tr></tbody></table>'), { resolveKeep: (id) => (id === 'c' ? '<tr id="c"><td>c</td></tr>' : undefined) });
    const rows = Array.from(d.querySelectorAll('tr'));
    expect(rows.map((r) => r.id)).toEqual(['a', 'c', 'b']);
    expect(rows[0]).toBe(a);
    expect(a.getAttribute('data-touched')).toBe('1');
    expect(rows[1]!.textContent).toBe('c');
    expect(rows[2]!.textContent).toBe('b!');
  });
});

describe('styles from data attributes (02 HTML-06)', () => {
  it('sets proportions, depth and spacer sizes through the CSSOM, and leaves a value that is already there alone', () => {
    const d = host('<p class="eureka__media-skeleton" data-ratio="4000 / 3000"></p><span class="eureka__media-animated" data-ratio="336 / 125"></span>'
      + '<div class="eureka__folder-picker__item" data-depth="2"></div><table><tbody><tr class="eureka__spacer" id="s" data-block-size="1200"></tr></tbody></table>');
    applyDataStyles(d);
    const [skeleton, animated, item] = [...d.children] as HTMLElement[];
    const spacer = d.querySelector<HTMLElement>('#s')!;
    expect(skeleton!.style.getPropertyValue('--eureka-media-ratio')).toBe('4000 / 3000');
    expect(animated!.style.getPropertyValue('aspect-ratio')).toBe('336 / 125');
    expect(animated!.style.getPropertyValue('--eureka-media-ratio')).toBe('');
    expect(item!.style.getPropertyValue('--depth')).toBe('2');
    expect(spacer.style.getPropertyValue('block-size')).toBe('1200px');
    applyDataStyles(d);
    expect(spacer.style.getPropertyValue('block-size')).toBe('1200px');
  });
  it('ignores a value that is not a ratio or a count', () => {
    const d = host('<p class="eureka__media-skeleton" data-ratio="1; color: red"></p><div data-depth="2em"></div><div data-block-size="-4"></div>');
    applyDataStyles(d);
    for (const el of d.children) expect(el.hasAttribute('style')).toBe(false);
  });
  it('a morph keeps them in step and never wipes what the element set through the CSSOM', () => {
    const d = host('<table><tbody><tr class="eureka__spacer" id="s" data-block-size="1200"></tr><tr id="r"><td><p id="k" class="eureka__media-skeleton" data-ratio="4 / 3"></p></td></tr></tbody></table><div id="menu"></div>');
    applyDataStyles(d);
    const spacer = d.querySelector<HTMLElement>('#s')!, skeleton = d.querySelector<HTMLElement>('#k')!, menu = d.querySelector<HTMLElement>('#menu')!;
    menu.style.setProperty('left', '12px'); // the row menu's position
    apply(d, '<table><tbody><tr class="eureka__spacer" id="s" data-block-size="800"></tr><tr id="r"><td><p id="k" class="eureka__media-skeleton"></p></td></tr></tbody></table><div id="menu"></div>');
    expect(d.querySelector('#s')).toBe(spacer);
    expect(spacer.style.getPropertyValue('block-size')).toBe('800px');
    expect(skeleton.style.getPropertyValue('--eureka-media-ratio')).toBe(''); // its proportions are no longer known
    expect(skeleton.hasAttribute('style')).toBe(false);
    expect(menu.style.getPropertyValue('left')).toBe('12px');
  });
});

describe('a host card (02 HTML-66i)', () => {
  it('keeps the card\'s children and its own attributes; only what Eureka wrote is kept in step', () => {
    const d = host('<div id="cell"><x-card class="eureka__card" data-card="note" data-path="a.json" data-ratio="3 / 4"><img alt=""></x-card><button>menu</button></div>');
    const card = d.querySelector<HTMLElement>('x-card')!;
    applyDataStyles(d);
    expect(card.style.getPropertyValue('--eureka-media-ratio')).toBe('3 / 4');
    card.style.setProperty('outline', '1px solid'); // the host's own inline style
    card.innerHTML = '<p>drawn by the host</p>';
    card.setAttribute('face', 'back');
    card.classList.add('mine');
    apply(d, '<div id="cell"><x-card class="eureka__card" data-card="post" data-path="a.json" data-ratio="1 / 1"><img alt="new"></x-card><button>Menu</button></div>');
    expect(d.querySelector('x-card')).toBe(card);
    expect(card.innerHTML).toBe('<p>drawn by the host</p>');
    expect(card.getAttribute('face')).toBe('back');
    expect(card.classList.contains('mine')).toBe(true);
    expect(card.dataset.card).toBe('post');
    expect(card.style.getPropertyValue('--eureka-media-ratio')).toBe('1 / 1');
    expect(card.style.getPropertyValue('outline')).not.toBe(''); // kept
    expect(d.querySelector('button')!.textContent).toBe('Menu'); // siblings still morph
  });
  it('replaces a card drawn for another path, so one element only ever has one entry', () => {
    const d = host('<div id="cell"><x-card class="eureka__card" data-card="note" data-path="a/notes.txt"><img alt=""></x-card></div>');
    const card = d.querySelector<HTMLElement>('x-card')!;
    card.innerHTML = '<p>drawn for a/notes.txt</p>';
    apply(d, '<div id="cell"><x-card class="eureka__card" data-card="note" data-path="b/notes.txt"><img alt="b"></x-card></div>');
    expect(d.querySelector('x-card')).not.toBe(card);
    expect(d.querySelector('x-card')!.innerHTML).toBe('<img alt="b">');
  });
  it('replaces the card when another tag, or none, applies', () => {
    const d = host('<div id="cell"><x-card class="eureka__card" data-path="a.json"><img alt=""></x-card></div>');
    apply(d, '<div id="cell"><y-card class="eureka__card" data-path="a.json"><img alt=""></y-card></div>');
    expect(d.querySelector('x-card')).toBeNull(); expect(d.querySelector('y-card')).not.toBeNull();
    apply(d, '<div id="cell"><img alt="plain"></div>');
    expect(d.querySelector('.eureka__card')).toBeNull(); expect(d.querySelector('img')!.alt).toBe('plain');
  });
});

describe('a host preview (02 HTML-97b)', () => {
  it('leaves the host\'s subtree alone while the same item is previewed, and replaces it for another', () => {
    const d = host('<div class="eureka__preview__body"><x-preview class="eureka__preview__content" data-card="note" data-path="a.json"><img alt=""></x-preview></div>');
    const el = d.querySelector<HTMLElement>('x-preview')!;
    el.innerHTML = '<a href="/a">drawn by the host</a>';
    el.setAttribute('open', '');
    apply(d, '<div class="eureka__preview__body"><x-preview class="eureka__preview__content" data-card="note" data-path="a.json"><img alt="again"></x-preview></div>');
    expect(d.querySelector('x-preview')).toBe(el);
    expect(el.innerHTML).toBe('<a href="/a">drawn by the host</a>');
    expect(el.hasAttribute('open')).toBe(true);
    apply(d, '<div class="eureka__preview__body"><x-preview class="eureka__preview__content" data-card="note" data-path="b.json"><img alt="b"></x-preview></div>');
    expect(d.querySelector('x-preview')).not.toBe(el);
    expect(d.querySelector('x-preview')!.innerHTML).toBe('<img alt="b">');
    apply(d, '<div class="eureka__preview__body"><div class="eureka__preview__media"><img alt="own"></div></div>');
    expect(d.querySelector('.eureka__preview__content')).toBeNull();
  });
});
