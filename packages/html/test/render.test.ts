import { describe, it, expect } from 'vitest';
import { createKeymap, defaultKeymap, hostActionBindings, reduce } from '@markuptips/eureka-core';
import { html, raw, escapeHtml, jsonForScript, renderLevel0, renderEnhanced, renderDocument, contextFromPage, instance, sourcePanel, type PageInput } from '../src/index.js';

const t0 = Date.UTC(2017, 3, 2, 14, 25);
const file = (dir: string, filename: string, fileSize: number, dims?: [number, number], daysAgo = 0) => ({ filename, directory: dir, path: `${dir}/${filename}`, absoluteURL: `/sources/filesystem/${dir}/${encodeURIComponent(filename)}`, editedOn: t0 - daysAgo * 86400000, dimensions: dims, fileSize });
const input: PageInput = {
  sources: [{ id: 0, name: 'filesystem' }, { id: 1, name: 'cloud' }],
  source: { id: 0, name: 'filesystem' },
  path: 'assets/img',
  entries: [
    { foldername: 'redwoods', directory: 'assets/img/redwoods', path: 'assets/img/redwoods', absoluteURL: '/sources/filesystem/assets/img/redwoods', editedOn: t0, fileSize: 4096 },
    file('assets/img', 'schildpad.jpg', 37888, [336, 125], 1),
    file('assets/img', 'Wide Banner <final>.jpg', 98000, [2400, 400], 9),
    file('assets/img', 'archive.zip', 12000000)
  ],
  tree: [{ name: 'assets', cd: 'assets', children: [{ name: 'img', cd: 'assets/img', children: [{ name: 'redwoods', cd: 'assets/img/redwoods', children: [] }] }] }, { name: 'uploads', cd: 'uploads', children: [] }],
  lang: 'en-US', basePath: '/assets/components/eureka/', timeZone: 'UTC'
};

describe('single-mode selection and the tile menu (07 STATE-11, 02 HTML-63, HTML-71a)', () => {
  const entries: PageInput['entries'] = [
    { filename: 'a.png', directory: '/', path: 'a.png', absoluteURL: '/s/a.png', editedOn: 0, fileSize: 1 },
    { filename: 'b.png', directory: '/', path: 'b.png', absoluteURL: '/s/b.png', editedOn: 0, fileSize: 1 }
  ];
  const input: PageInput = { sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: '/', entries, tree: [], lang: 'en', basePath: '/' };
  it('every file row carries aria-selected; the selected one is true and the choose bar names it', () => {
    const ctx = contextFromPage({ ...input, config: { callbacks: { choose: () => {} } } }, 1);
    ctx.state = reduce(reduce(ctx.state, { type: 'selection/focus', path: 'a.png' }), { type: 'selection/select', path: 'b.png' });
    const out = instance(ctx).value;
    expect(/<tr[^>]*data-path="a\.png"[^>]*>/.exec(out)![0]).toContain('aria-selected="false"');
    expect(/<tr[^>]*data-path="b\.png"[^>]*>/.exec(out)![0]).toContain('aria-selected="true"');
    expect(/<button[^>]*id="eureka__choose-button"[^>]*>[\s\S]*?<\/button>/.exec(out)![0]).toContain('b.png'); // Choose commits the selected item, not the focused one
    expect(out).toContain('data-choose="single"');
  });
  it('each file tile has a menu button; only the focused row\'s is in the tab order; Level 0 has none', () => {
    const ctx = contextFromPage(input, 1);
    ctx.state = reduce(ctx.state, { type: 'selection/focus', path: 'b.png' });
    const out = instance(ctx).value;
    const menus = [...out.matchAll(/<button[^>]*class="eureka__tile-menu"[^>]*>/g)].map((m) => m[0]);
    expect(menus).toHaveLength(2);
    expect(menus[0]).toContain('data-path="a.png"'); expect(menus[0]).toContain('tabindex="-1"');
    expect(menus[1]).toContain('data-path="b.png"'); expect(menus[1]).toContain('tabindex="0"'); expect(menus[1]).toContain('aria-haspopup="menu"'); expect(menus[1]).toContain('aria-label="Actions for b.png"');
    expect(renderLevel0(input)).not.toContain('eureka__tile-menu');
  });
});

describe('folders as items (02 HTML-62, 03 NOJS-32a)', () => {
  const entries: PageInput['entries'] = [
    { filename: 'pic.png', directory: 'photos', path: 'photos/pic.png', absoluteURL: '/s/photos/pic.png', editedOn: 0, fileSize: 1 },
    { foldername: 'trips', directory: 'photos/trips', path: 'photos/trips', absoluteURL: '/s/photos/trips', editedOn: 1700000000000, fileSize: 0 }
  ];
  const input: PageInput = { sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: 'photos', entries, tree: [], lang: 'en', basePath: '/' };
  it('Level 0: the folder row comes first and its tile is a submit button carrying eureka__open', () => {
    const out = renderLevel0(input);
    const rows = [...out.matchAll(/<tr [^>]*data-path="([^"]+)"[^>]*data-kind="([^"]+)"/g)].map((m) => [m[1], m[2]]);
    expect(rows).toEqual([['photos/trips', 'folder'], ['photos/pic.png', 'image']]);
    const folder = /<tr[^>]*data-kind="folder"[^>]*>[\s\S]*?<\/tr>/.exec(out)![0];
    expect(folder).toContain('aria-label="trips, folder"');
    expect(folder).toContain('<button type="submit" class="eureka__folder-tile" name="eureka__open" value="0||photos/trips" aria-label="Open folder trips">');
    expect(folder).not.toContain('type="radio"'); expect(folder).not.toContain('eureka__chosen');
    expect(out).toContain('data-count="1"'); // files only
  });
  it('Level 1: the tile navigates, the toolbar offers Open, Rename, Move to…, Copy to… and Delete only, and a read-only source drops all but Open', () => {
    const out = renderEnhanced(input);
    const folder = /<tr[^>]*data-kind="folder"[^>]*>[\s\S]*?<\/tr>/.exec(out)![0];
    expect(folder).toContain('data-action="navigate" data-cd="photos/trips"');
    expect(folder).toContain('tabindex="0"'); // first row: the roving tab stop
    const actions = [...folder.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
    expect(actions).toEqual(['navigate', 'navigate', 'rename', 'move', 'copy', 'delete']); // the tile and the Open button both navigate
    expect(folder).not.toContain('chooseItem'); expect(folder).not.toContain('download');
    const ro = renderEnhanced({ ...input, sources: [{ id: 0, name: 's', capabilities: { rename: false, delete: false, move: false } }], source: { id: 0, name: 's', capabilities: { rename: false, delete: false, move: false } } });
    const roFolder = /<tr[^>]*data-kind="folder"[^>]*>[\s\S]*?<\/tr>/.exec(ro)![0];
    expect([...roFolder.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1])).toEqual(['navigate', 'navigate']);
    const off = renderEnhanced({ ...input, config: { listFolders: false } });
    expect(off).not.toContain('data-kind="folder"');
  });
});

describe('no style attributes (02 HTML-06)', () => {
  it('neither level writes one, in any mode, so a Content Security Policy without unsafe-inline has nothing to refuse', () => {
    const tiff = { ...file('assets/img', 'scan.tiff', 5000, [4000, 3000], 3), absolutePreviewURL: '/sources/filesystem/assets/img/scan.tiff' };
    const many: PageInput = { ...input, entries: [...input.entries, tiff] };
    expect(renderLevel0(many)).not.toMatch(/\sstyle=/);
    for (const mode of ['table', 'list', 'thumb', 'grid', 'masonry'] as const) expect(renderEnhanced({ ...many, config: { mode } })).not.toMatch(/\sstyle=/);
  });
});

describe('an entry without a date (02 HTML-69, 11 MS-03a)', () => {
  const dated = Date.UTC(2026, 10, 2);
  const input: PageInput = {
    sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: '/', tree: [], lang: 'en-US', basePath: '/', timeZone: 'UTC',
    entries: [
      { filename: 'undated.txt', directory: '/', path: 'undated.txt', absoluteURL: '/s/undated.txt', editedOn: 0, fileSize: 90 },
      { filename: 'broken.txt', directory: '/', path: 'broken.txt', absoluteURL: '/s/broken.txt', editedOn: 'not a date', fileSize: 90 },
      { filename: 'dated.txt', directory: '/', path: 'dated.txt', absoluteURL: '/s/dated.txt', editedOn: dated, fileSize: 90 }
    ]
  };
  const rowOf = (out: string, path: string): string => new RegExp(`<tr[^>]*data-path="${path.replace('.', '\\.')}"[\\s\\S]*?</tr>`).exec(out)![0];
  it('shows an empty Edited On cell and says nothing of a date, at both levels', () => {
    for (const out of [renderLevel0(input), instance(contextFromPage(input, 1)).value]) {
      expect(out).not.toContain('1970');
      for (const path of ['undated.txt', 'broken.txt']) {
        const row = rowOf(out, path);
        expect(row).toContain('<td class="eureka__edited-on"></td>'); expect(row).not.toContain('<time');
        expect(/aria-label="([^"]*)"/.exec(row)![1]).toBe(`${path} weighs 90\u00a0B`);
      }
      const row = rowOf(out, 'dated.txt');
      expect(row).toContain(`<time datetime="${new Date(dated).toISOString()}"`); expect(/aria-label="([^"]*)"/.exec(row)![1]).toContain('was edited on Monday, November 02, 2026');
    }
  });
});

describe('Crop follows the upload capability (01 CON-04)', () => {
  const crops = (out: string): number => (out.match(/class="[^"]*eureka__crop-btn/g) ?? []).length;
  it('is offered for raster images where the result can be saved, and nowhere else', () => {
    expect(crops(renderEnhanced(input))).toBe(2); // the two JPEGs, not the folder or the archive
    const readOnly = { id: 0, name: 'filesystem', capabilities: { upload: false } };
    expect(crops(renderEnhanced({ ...input, sources: [readOnly], source: readOnly }))).toBe(0); // the source takes no uploads
    expect(crops(renderEnhanced({ ...input, config: { allowUploads: false } }))).toBe(0); // the instance offers none
    expect(crops(renderEnhanced({ ...input, config: { allowCrop: false } }))).toBe(0);
  });
});

describe('documents and videos (02 HTML-66d)', () => {
  const page = (entries: PageInput['entries']) => renderLevel0({ sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: '/', entries, tree: [], lang: 'en', basePath: '/' });
  it('a PDF with a preview is a lazy image, without one the icon; never an inline viewer', () => {
    const withPreview = page([{ filename: 'deck.pdf', directory: '/', path: 'deck.pdf', absoluteURL: '/s/deck.pdf', absolutePreviewURL: '/s/__preview/deck.pdf', editedOn: 0, fileSize: 9, renditions: [{ url: '/s/__preview/deck.pdf?w=220', width: 220, type: 'image/jpeg' }] }]);
    expect(withPreview).not.toContain('<object'); expect(withPreview).not.toContain('application/pdf');
    const img = /<img class="eureka__media-preview eureka__media-pdf"[^>]*>/.exec(withPreview)![0];
    expect(img).toContain('loading="lazy"'); expect(img).toContain('src="/s/__preview/deck.pdf"'); expect(img).toContain('srcset="/s/__preview/deck.pdf?w=220 220w"');
    const without = page([{ filename: 'deck.pdf', directory: '/', path: 'deck.pdf', absoluteURL: '/s/deck.pdf', absolutePreviewURL: '/s/deck.pdf', editedOn: 0, fileSize: 9 }]);
    expect(without).not.toContain('<object'); expect(without).toContain('eureka__pdf-placeholder'); expect(without).toContain('deck.pdf</span>');
  });
  it('an image the browser cannot decode is a skeleton tile in its own proportions, never an <img> of the original (HTML-66e)', () => {
    const tiff = page([{ filename: 'scan.tif', directory: '/', path: 'scan.tif', absoluteURL: '/s/scan.tif', absolutePreviewURL: '/s/scan.tif', editedOn: 0, fileSize: 9, dimensions: [4000, 3000] }]);
    expect(tiff).not.toContain('<img'); expect(tiff).toContain('class="eureka__file-placeholder eureka__media-skeleton" data-ratio="4000 / 3000"');
    const previewed = page([{ filename: 'scan.tif', directory: '/', path: 'scan.tif', absoluteURL: '/s/scan.tif', absolutePreviewURL: '/s/__preview/scan.tif', editedOn: 0, fileSize: 9, dimensions: [4000, 3000] }]);
    expect(previewed).toContain('<img src="/s/__preview/scan.tif"'); expect(previewed).not.toContain('eureka__media-skeleton');
    const paged = page([{ filename: 'scan.tif', directory: '/', path: 'scan.tif', absoluteURL: '/s/scan.tif', absolutePreviewURL: '/s/scan.tif', editedOn: 0, fileSize: 9, dimensions: [4000, 3000], pages: 3 }]);
    expect(paged).toContain('<td class="eureka__dimensions">4000x3000 <small class="eureka__pages">3 pages</small></td>'); // a multi-page original (11 MS-76)
    expect(tiff).not.toContain('eureka__pages');
  });
  it('any other file the source pictures shows that picture in its proportions; without one, the icon', () => {
    const entry = { filename: 'Sourdough.youtube', directory: '/', path: 'Sourdough.youtube', absoluteURL: 'https://www.youtube.com/watch?v=abc', editedOn: 0, fileSize: 0 };
    const pictured = page([{ ...entry, absolutePreviewURL: '/s/__preview/Sourdough.youtube', dimensions: [1280, 720], renditions: [{ url: '/s/__preview/Sourdough.youtube?w=320', width: 320, height: 180, type: 'image/jpeg' }, { url: '/s/__preview/Sourdough.youtube?w=1280', width: 1280, height: 720, type: 'image/jpeg' }] }]);
    const img = /<img class="eureka__media-preview"[^>]*>/.exec(pictured)![0];
    expect(img).toContain('src="/s/__preview/Sourdough.youtube"'); expect(img).toContain('width="1280" height="720"'); expect(img).toContain('srcset="/s/__preview/Sourdough.youtube?w=320 320w, /s/__preview/Sourdough.youtube?w=1280 1280w"'); expect(img).toContain('loading="lazy"');
    expect(pictured).not.toContain('<video'); // a hosted video is not played in the row: its absoluteURL is a page, not a file
    const plain = page([entry]);
    expect(plain).not.toContain('<img'); expect(plain).toContain('eureka__file-placeholder'); expect(plain).toContain('#icon-file-video-o'); expect(plain).toContain('Sourdough.youtube</span>');
  });
  it('a video takes a poster and preload="none" only when the source offers a preview', () => {
    const posterless = page([{ filename: 'clip.mp4', directory: '/', path: 'clip.mp4', absoluteURL: '/s/clip.mp4', editedOn: 0, fileSize: 9 }]);
    expect(/<video[^>]*>/.exec(posterless)![0]).toContain('preload="metadata"'); expect(posterless).not.toContain('poster=');
    const withPoster = page([{ filename: 'clip.mp4', directory: '/', path: 'clip.mp4', absoluteURL: '/s/clip.mp4', absolutePreviewURL: '/s/__preview/clip.mp4', editedOn: 0, fileSize: 9 }]);
    const video = /<video[^>]*>/.exec(withPoster)![0];
    expect(video).toContain('poster="/s/__preview/clip.mp4"'); expect(video).toContain('preload="none"'); expect(withPoster).toContain('<source src="/s/clip.mp4">');
  });
});

describe('renditions (02 HTML-66a)', () => {
  it('puts modern formats in <source> and the last-listed format in the fallback <img> srcset', () => {
    const entry = { filename: 'big.tif', directory: '/', path: 'big.tif', absoluteURL: '/s/big.tif', absolutePreviewURL: '/s/__preview/big.tif', editedOn: 0, fileSize: 1, dimensions: [3000, 2000] as [number, number],
      renditions: [{ url: '/p?w=220&f=webp', width: 220, type: 'image/webp' }, { url: '/p?w=220&f=jpeg', width: 220, type: 'image/jpeg' }, { url: '/p?w=440&f=jpeg', width: 440, type: 'image/jpeg' }] };
    const out = renderLevel0({ sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: '/', entries: [entry], tree: [], lang: 'en', basePath: '/' });
    const source = /<source[^>]*>/.exec(out)![0];
    expect(source).toContain('type="image/webp"'); expect(source).toContain('f=webp 220w'); expect(source).not.toContain('f=jpeg');
    const img = /<img[^>]*big\.tif[^>]*>/.exec(out)![0];
    expect(img).toContain('f=jpeg 220w'); expect(img).toContain('f=jpeg 440w'); expect(img).not.toContain('f=webp');
    const jpegOnly = renderLevel0({ sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: '/', entries: [{ ...entry, renditions: entry.renditions.slice(1) }], tree: [], lang: 'en', basePath: '/' });
    expect(jpegOnly).not.toContain('<picture>'); // one format: a plain <img srcset>
    expect(/<img[^>]*big\.tif[^>]*>/.exec(jpegOnly)![0]).toContain('srcset=');
  });
});

describe('html templating', () => {
  it('escapes interpolations and keeps raw', () => {
    expect(html`<b>${'<i>&"'}</b>`.value).toBe('<b>&lt;i&gt;&amp;&quot;</b>');
    expect(html`${raw('<i>')}${[1, 'a', null, false]}`.value).toBe('<i>1a');
    expect(escapeHtml("it's")).toBe('it&#39;s');
    expect(jsonForScript({ a: '</script>' }).value).toBe('{"a":"\\u003c/script>"}');
  });
});

describe('Level 0 render (03)', () => {
  const out = renderLevel0(input);
  it('is a multipart POST form with the hidden context fields', () => {
    expect(out).toMatch(/^<form class="eureka eureka__view-mode__table eureka__server-side" method="post" action="\/assets\/components\/eureka\/" enctype="multipart\/form-data"/);
    expect(out).toContain('<input type="hidden" name="eureka__mediaSourceId" value="0">');
    expect(out).toContain('<input type="hidden" name="eureka__upload-dir" value="assets/img">');
    expect(out).not.toContain('role="grid"'); // Level 0 is a plain table; the grid pattern needs the arrow keys (HTML-60)
    expect(out).not.toContain('listing-help');
  });
  it('renders the directory selector with every source and directory, current selected', () => {
    expect(out).toContain('name="eureka__media-browser_0__browsing"');
    expect(out).toContain('<optgroup label="filesystem" data-source="0">');
    expect(out).toContain('<option value="0||assets/img" selected>assets/img</option>');
    expect(out).toContain('<option value="1||/">./</option>');
    expect(out).toContain('>Set Directory</button>');
  });
  it('renders one radio per file, labelled by the filename cell, and no actions column', () => {
    expect(out.match(/type="radio" id="eureka__row__[^"]+__radio" name="eureka__chosen_item"/g)).toHaveLength(3);
    expect(out).toContain('<label for="eureka__row__schildpad__002ejpg__radio">schildpa<wbr>d.jpg</label>');
    expect(out).toContain('value="Wide Banner &lt;final&gt;.jpg"');
    expect(out).not.toContain('eureka__context-row');
    expect(out).not.toContain('eureka__th-actions');
  });
  it('carries the generated description and a time element', () => {
    expect(out).toContain('aria-label="schildpad.jpg displays at 336x125, weighs 37\u00a0KB, and was edited on Saturday, April 01, 2017 at Coordinated Universal Time"');
    expect(out).toContain('<time datetime="2017-04-01T14:25:00.000Z" title="Saturday, April 01, 2017 at Coordinated Universal Time">04/01/17</time>');
  });
  it('links images for expand with the filename in the name, and places non-images by icon', () => {
    expect(out).toContain('aria-label="Open schildpad.jpg in a new tab"');
    expect(out).toContain('<img src="/sources/filesystem/assets/img/schildpad.jpg" alt="" loading="lazy" decoding="async" width="336" height="125">');
    expect(out).toContain('icon-file-archive-o');
  });
  it('has the upload control naming its destination and the choose bar', () => {
    expect(out).toContain('name="eureka__uploadFiles" multiple>');
    expect(out).toMatch(/<label for="eureka__upload">Upload files<span class="visually-hidden"> to assets\/img<\/span>:<\/label>/);
    expect(out).toContain('>Cancel<span class="visually-hidden">: Close Media Browser</span></button>');
    expect(out).toContain('id="eureka__choose-button"');
    expect(out).toContain('name="eureka__action" value="choose"');
  });
  it('embeds hydration state', () => {
    const m = /<script type="application\/json" id="eureka__state">(.*?)<\/script>/s.exec(out)!;
    const state = JSON.parse(m[1]!);
    expect(state.listing).toMatchObject({ source: 0, path: 'assets/img' });
    expect(state.listing.entries).toHaveLength(4);
    expect(state.tree.bySource['0']).toHaveLength(2);
  });
  it('shows an upload notice', () => {
    expect(renderLevel0({ ...input, uploaded: ['a.png', 'b.png'] })).toContain('Uploaded 2 files to assets/img');
  });
});

describe('the directory tree is an ARIA tree with one tab stop (02 HTML-32, 05 KEY-B13)', () => {
  const ctx = contextFromPage(input, 1); // at assets/img: assets and assets/img are open
  const items = (out: string) => [...out.matchAll(/<span class="eureka__tree-link" role="treeitem"([^>]*)>([^<]*)<\/span>/g)].map((m) => ({ attrs: m[1]!, name: m[2]! }));
  const stop = (out: string) => items(out).filter((i) => i.attrs.includes('tabindex="0"')).map((i) => i.name);
  it('the root node is the tree, a directory is a tree item with its level, place and open state, and its children are its group', () => {
    const out = sourcePanel(ctx).value;
    expect(out).toMatch(/<nav class="eureka__tree" aria-label="Directories"><div class="eureka__tree-node[^"]*" data-cd="\/" data-depth="0" role="tree" aria-label="Directories">/);
    expect(out.match(/role="tree"/g)).toHaveLength(1);
    const all = items(out);
    expect(all.map((i) => i.name)).toEqual(['./', 'assets', 'img', 'redwoods', 'uploads']);
    const by = Object.fromEntries(all.map((i) => [i.name, i.attrs]));
    expect(by['./']).toContain('aria-level="1" aria-posinset="1" aria-setsize="1" aria-expanded="true" aria-owns="eureka__treegroup____002f"');
    expect(by.assets).toContain('aria-level="2" aria-posinset="1" aria-setsize="2" aria-expanded="true" aria-owns="eureka__treegroup__assets"');
    expect(by.img).toContain('aria-level="3" aria-posinset="1" aria-setsize="1" aria-expanded="true"');
    expect(by.img).toContain('aria-current="page"');
    expect(by.redwoods).toContain('aria-level="4"');
    expect(by.redwoods).not.toContain('aria-expanded'); // no subdirectories: nothing to open
    expect(by.redwoods).not.toContain('aria-owns');
    expect(by.uploads).toContain('aria-level="2" aria-posinset="2" aria-setsize="2"');
    expect(out).toContain('<div class="eureka__tree-children" role="group" id="eureka__treegroup__assets">');
    expect(out).not.toMatch(/<button[^>]*eureka__tree-link/); // a button may not be a tree item
  });
  it('the disclosure is the pointer\'s control: hidden from assistive technology and out of the tab order', () => {
    const out = sourcePanel(ctx).value;
    const toggles = [...out.matchAll(/<details class="eureka__tree-toggle"[^>]*>\s*<summary([^>]*)>/g)];
    expect(toggles).toHaveLength(3); // ./, assets, img
    for (const m of toggles) { expect(m[0]).toContain('aria-hidden="true"'); expect(m[1]).toContain('tabindex="-1"'); }
  });
  it('exactly one item is the tab stop: the current directory', () => {
    expect(stop(sourcePanel(ctx).value)).toEqual(['img']);
  });
  it('the item the keyboard was last on is the tab stop while it is shown', () => {
    expect(stop(sourcePanel({ ...ctx, treeFocus: 'uploads' }).value)).toEqual(['uploads']);
    const closed = { ...ctx, state: reduce(ctx.state, { type: 'tree/toggle', path: 'assets/img', open: false }), treeFocus: 'assets/img/redwoods' };
    expect(stop(sourcePanel(closed).value)).toEqual(['img']); // redwoods is no longer shown
  });
  it('with the current directory inside a closed one, the nearest shown ancestor is the tab stop', () => {
    const closed = { ...ctx, state: reduce(ctx.state, { type: 'tree/toggle', path: 'assets', open: false }) };
    expect(stop(sourcePanel(closed).value)).toEqual(['assets']);
    const elsewhere = contextFromPage({ ...input, path: 'not/in/the/tree' }, 1);
    expect(stop(sourcePanel(elsewhere).value)).toEqual(['./']);
  });
  it('a directory not expanded yet can be opened: it says so with aria-expanded and owns no group', () => {
    const lazy = contextFromPage({ ...input, path: '/', tree: [{ name: 'assets', cd: 'assets' }] }, 1);
    const [, assets] = items(sourcePanel(lazy).value);
    expect(assets!.attrs).toContain('aria-expanded="false"');
    expect(assets!.attrs).not.toContain('aria-owns');
  });
});

describe('enhanced render (02)', () => {
  const out = renderEnhanced({ ...input, config: { callbacks: { choose: () => {}, close: () => {} } } });
  it('has the regions in order with the required roles and names', () => {
    const order = ['eureka__notification-wrapper', 'class="eureka__pathbrowser"', 'eureka__stage__filter-view', 'role="toolbar" aria-label="Listing controls"', 'class="eureka__table"', 'class="eureka__pathbar"', 'eureka__choose-bar'];
    let last = -1;
    for (const marker of order) { const i = out.indexOf(marker); expect(i, marker).toBeGreaterThan(last); last = i; }
    expect(out).toContain('role="region" aria-label="Media Browser"');
    expect(out).toContain('aria-label="Media Source Panel" hidden');
    expect(out).toMatch(/<table class="eureka__table" id="eureka__table" data-count="\d+" role="grid" aria-describedby="eureka__listing-help">/);
    expect(out).toContain('id="eureka__listing-help">Use the up and down arrow keys');
    expect(out).toContain('<nav class="eureka__tree" aria-label="Directories">');
    expect(out).toContain('aria-current="page"');
    expect(out).toContain('<caption class="visually-hidden" id="eureka__caption">Contents of assets/img, 3 items</caption>');
  });
  it('names controls by action and object', () => {
    expect(out).toContain('role="toolbar" aria-label="Actions for schildpad.jpg"');
    expect(out).toContain('>Choose<span class="visually-hidden"> schildpad.jpg</span><kbd class="eureka__kbd" aria-hidden="true">Enter</kbd></button>');
    expect(out).toContain('download="schildpad.jpg"');
    expect(out).not.toContain('Crop<span class="visually-hidden"> archive.zip');
    expect(out).toContain('<legend>Choose Items</legend>');
    expect(out).toContain('<label for="eureka__view-grid" title="Grid Layout">');
    expect(out).toContain('aria-expanded="false"');
  });
  it('uses a roving tabindex and sortable header buttons', () => {
    expect(out.match(/<tr[^>]*tabindex="0"/g)!.length).toBe(1); // the first row only; the root is a programmatic focus target (tabindex="-1")
    for (const toolbar of out.match(/<div class="eureka__button-bar eureka__context-buttons"[\s\S]*?<\/div>/g)!) expect(toolbar.match(/tabindex="0"/g)!.length).toBe(1); // one tab stop per toolbar (KEY-B2)
    expect(out).toMatch(/data-action="toggle-panel" aria-keyshortcuts="Control\+;">Toggle Source Panel<kbd class="eureka__kbd" aria-hidden="true">Ctrl\+;<\/kbd><\/button>/);
    expect(out).toContain('aria-label="Media Source Panel" hidden');
    expect(out).toMatch(/<table class="eureka__table" id="eureka__table" data-count="\d+" role="grid" aria-describedby="eureka__listing-help">/);
    expect(out).toContain('id="eureka__listing-help">Use the up and down arrow keys');
    expect(out).toContain('data-level="1" tabindex="-1"');
    expect(out).toContain('<th scope="col" class="eureka__th-filename" aria-sort="ascending">');
    expect(out).toContain('data-sort-by="fileSize" aria-pressed="false"');
  });
  it('renders the shortcuts reference from the keymap when that dialog is open', () => {
    const withDialog = renderEnhanced(input).replace(/$/, '');
    expect(withDialog).toContain('data-action="shortcuts" aria-haspopup="dialog"');
    const ctx = contextFromPage(input, 1);
    const open = instance({ ...ctx, state: { ...ctx.state, dialog: { kind: 'shortcuts' } } }).value;
    expect(open).toContain('<h2 id="eureka__dialog-title" tabindex="-1" autofocus>Keyboard Shortcuts</h2>'); // opens at the top (HTML-95)
    expect(open).not.toMatch(/data-action="dialog-cancel" autofocus/);
    expect(open).toContain('<caption>Anywhere in the browser</caption>');
    expect(open).toContain('<th scope="row">Rename the item</th><td><span class="eureka__chord"><kbd>F2</kbd></span></td>');
    expect(open).toContain('<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd>');
    expect(open).toContain('<kbd>Alt</kbd>+<kbd>0</kbd></span> to <span class="eureka__chord"><kbd>Alt</kbd>+<kbd>9</kbd>');
    expect(open).not.toContain('Create a file'); // no createFile handler configured
    expect(open).not.toContain('context menu');
    expect(open).toContain('Into the item'); // table: ArrowRight enters the toolbar (KEY-B2)
    expect(open).not.toContain('Item to the right');
    const tiles = instance({ ...ctx, state: { ...ctx.state, view: { ...ctx.state.view, mode: 'masonry' }, dialog: { kind: 'shortcuts' } } }).value;
    expect(tiles).toContain('<th scope="row">Item to the right</th>'); // tiles: every arrow moves (05 KEY-B1a)
    expect(tiles).toContain('<th scope="row">Item to the left</th>');
    expect(tiles).not.toContain('Into the item');
    expect(tiles).toContain('id="eureka__listing-help">Use the arrow keys to move between items, Shift+F10');
  });
  it('renders the request locale from a catalog and embeds it for the element (09 I18N-12)', () => {
    const catalog = { 'media.contents': '[Media Content]', 'listing.caption': '[Contents of {cd}]' };
    const out = renderLevel0({ ...input, lang: 'xx', catalog });
    expect(out).toContain('lang="xx"');
    expect(out).toContain('[Media Content]</h2>');
    expect(out).toContain('[Contents of assets/img]');
    expect(out).toContain('Dimensions'); // missing messages fall back to English (I18N-03)
    expect(out).toContain('<script type="application/json" id="eureka__catalog" lang="xx">{"media.contents":"[Media Content]"');
    expect(renderLevel0(input)).not.toContain('eureka__catalog'); // English needs no catalog
    expect(renderLevel0({ ...input, lang: 'nl' })).toContain('lang="en"'); // no catalog: the text is English, and says so
  });
  it('hints the shortcut on controls with a binding, hidden from AT, and exposes it as aria-keyshortcuts (HTML-96)', () => {
    const out = renderEnhanced(input);
    expect(out).toMatch(/data-action="choose"[^>]*aria-keyshortcuts="Enter"[^>]*>Choose<span class="visually-hidden"> schildpad\.jpg<\/span><kbd class="eureka__kbd" aria-hidden="true">Enter<\/kbd><\/button>/);
    expect(out).toMatch(/data-action="rename"[^>]*aria-keyshortcuts="F2"/);
    expect(out).toMatch(/data-action="delete"[^>]*aria-keyshortcuts="Delete Backspace"[^>]*>Delete<span class="visually-hidden"> schildpad\.jpg<\/span><kbd class="eureka__kbd" aria-hidden="true">Del<\/kbd>/);
    // single mode: Alt+Space and Space both preview (05 KEY-21, KEY-21a); the hint shows the first
    expect(out).toMatch(/data-action="expand"[^>]*aria-haspopup="dialog"[^>]*aria-keyshortcuts="Alt\+Space Space"[^>]*>Expand<span class="visually-hidden"> schildpad\.jpg<\/span><kbd class="eureka__kbd" aria-hidden="true">Alt\+Space<\/kbd>/);
    expect(out).toMatch(/data-action="toggle-panel" aria-keyshortcuts="Control\+;">Toggle Source Panel<kbd class="eureka__kbd" aria-hidden="true">Ctrl\+;<\/kbd>/);
    expect(out).toMatch(/name="eureka__filter"[^>]*aria-keyshortcuts="Alt\+Shift\+S \/"/);
    expect(out).toMatch(/data-action="download"[^>]*aria-keyshortcuts="Alt\+Shift\+D"[^>]*>Download<span class="visually-hidden"> schildpad\.jpg<\/span><kbd class="eureka__kbd" aria-hidden="true">Alt\+Shift\+D<\/kbd>/);
    expect(out).not.toMatch(/data-action="crop"[^>]*aria-keyshortcuts/); // no binding, no hint
    expect(renderLevel0(input)).not.toContain('eureka__kbd');
    expect(renderLevel0(input)).not.toContain('aria-keyshortcuts');
  });
  it('renders the Quick Preview as a dialog named by the item, with its own view or the host\'s element (HTML-97)', () => {
    const ctx = contextFromPage(input, 1);
    const at = (target: string, more: object = {}) => instance({ ...ctx, ...more, state: { ...ctx.state, dialog: { kind: 'preview', target } } }).value;
    const open = at('assets/img/schildpad.jpg');
    expect(open).toMatch(/<dialog class="eureka__modal eureka__greedy eureka__preview-modal" id="eureka__dialog" aria-labelledby="eureka__dialog-title" data-dialog="preview" data-path="assets\/img\/schildpad\.jpg">/);
    expect(open).toMatch(/<h2 id="eureka__dialog-title">schildpad\.jpg<\/h2>/);
    expect(open).toMatch(/<button[^>]*data-action="dialog-cancel"[^>]*autofocus[^>]*>/); // focus starts on Close (05 KEY-B12)
    expect(open).toMatch(/<div class="eureka__preview__body" role="group" aria-labelledby="eureka__dialog-title" tabindex="0">\s*<div class="eureka__preview__media"><img src="\/sources\/filesystem\/assets\/img\/schildpad\.jpg"[^>]*width="336" height="125"/);
    expect(open).toMatch(/<dl class="eureka__preview__details">/);
    expect(open).toMatch(/data-action="choose" data-path="assets\/img\/schildpad\.jpg"/);
    expect(open).toMatch(/<a[^>]*href="\/sources\/filesystem\/assets\/img\/schildpad\.jpg" target="eureka__row__schildpad__002ejpg"[^>]*>Open in a new tab<span class="visually-hidden"> schildpad\.jpg<\/span>/);
    expect(open).not.toContain('eureka__preview__content');
    // a file with no picture: its icon and name, never a broken image
    expect(at('assets/img/archive.zip')).not.toMatch(/eureka__preview__media"><img/);
    // multiple mode: choosing is the choose bar's
    const several = instance({ ...ctx, state: { ...ctx.state, view: { ...ctx.state.view, chooseMode: 'multiple' }, dialog: { kind: 'preview', target: 'assets/img/schildpad.jpg' } } }).value;
    expect(several.slice(several.indexOf('eureka__preview-modal'))).not.toMatch(/data-action="choose"/);
    // the host's element wraps the own view, which is its fallback (HTML-97b)
    const card = { ...input, entries: input.entries.map((e) => ('filename' in e && e.filename === 'schildpad.jpg' ? { ...e, card: 'photo' } : e)) };
    const cctx = contextFromPage(card, 1);
    const hosted = instance({ ...cctx, previews: { photo: 'photo-preview' }, state: { ...cctx.state, dialog: { kind: 'preview', target: 'assets/img/schildpad.jpg' } } }).value;
    expect(hosted).toMatch(/<photo-preview class="eureka__preview__content" data-card="photo" data-path="assets\/img\/schildpad\.jpg">\s*<div class="eureka__preview__media">/);
    // an item that is not in the listing draws no dialog
    expect(at('assets/img/gone.jpg')).not.toContain('eureka__preview-modal');
  });
  it('with quickPreview off, Expand is the plain link to a tab and the shortcuts dialog says so (HTML-68, KEY-B10)', () => {
    const ctx = contextFromPage({ ...input, config: { quickPreview: false } }, 1);
    const out = instance(ctx).value;
    expect(out).toMatch(/data-action="expand"[^>]*aria-keyshortcuts="Alt\+Space"/);
    expect(out).not.toMatch(/data-action="expand"[^>]*aria-haspopup/);
    const keys = instance({ ...ctx, state: { ...ctx.state, dialog: { kind: 'shortcuts' } } }).value;
    expect(keys).toContain('<th scope="row">Open the item in a new tab</th>');
    expect(keys).not.toContain('Preview the item');
    const on = contextFromPage(input, 1);
    const onKeys = instance({ ...on, state: { ...on.state, dialog: { kind: 'shortcuts' } } }).value;
    expect(onKeys).toMatch(/<th scope="row">Preview the item<\/th><td><span class="eureka__chord"><kbd>Alt<\/kbd>\+<kbd>Space<\/kbd><\/span><span class="eureka__chord-or">, <\/span><span class="eureka__chord"><kbd>Space<\/kbd><\/span><\/td>/); // one row, both chords
    expect(renderLevel0(input)).not.toContain('aria-haspopup="dialog"'); // Level 0: the link, as before
  });
  it('renders the row context menu as a manual popover with the row actions when a target is set (HTML-71)', () => {
    const ctx = contextFromPage(input, 1);
    expect(instance(ctx).value).not.toContain('popover=');
    const open = instance({ ...ctx, contextMenu: { path: 'assets/img/schildpad.jpg' } }).value;
    expect(open).toContain('<div popover="manual" role="menu" id="eureka__context-menu" class="eureka__context-menu" aria-label="Actions for schildpad.jpg" data-context-for="assets/img/schildpad.jpg">');
    expect(open).toMatch(/<a role="menuitem" tabindex="-1" class="eureka__menuitem" data-action="expand" data-path="assets\/img\/schildpad\.jpg" aria-haspopup="dialog" aria-keyshortcuts="Alt\+Space Space" href="[^"]+" target="eureka__row__schildpad__002ejpg">/);
    expect(open).not.toContain('rel="noopener"');
    expect(open).toMatch(/<button type="button" role="menuitem" tabindex="-1" class="eureka__menuitem dangerous" data-action="delete" data-path="assets\/img\/schildpad\.jpg" aria-keyshortcuts="Delete Backspace">/);
    expect(open).toContain('class="eureka__row eureka__context-anchor"');
    expect(open).toContain('<span class="eureka__menuitem-label">Rename<span class="visually-hidden"> schildpad.jpg</span></span><kbd class="eureka__kbd" aria-hidden="true">F2</kbd>');
    expect(instance({ ...contextFromPage(input, 0), contextMenu: { path: 'assets/img/schildpad.jpg' } }).value).not.toContain('popover='); // Level 0 has no menu
  });
  it('names everything in a row by appending to the row id, and Expand targets that name (HTML-64, HTML-68)', () => {
    const out = renderEnhanced(input);
    expect(out).toContain('<tr id="eureka__row__schildpad__002ejpg"');
    expect(out).toContain('id="eureka__row__schildpad__002ejpg__media"');
    expect(out).toContain('id="eureka__row__schildpad__002ejpg__filename"');
    expect(out).toMatch(/<a class="button eureka__action" id="eureka__row__schildpad__002ejpg__expand" href="[^"]+" target="eureka__row__schildpad__002ejpg" data-action="expand"/);
    const ctx = contextFromPage(input, 1);
    const focused = instance({ ...ctx, state: { ...ctx.state, selection: { ...ctx.state.selection, focused: 'assets/img/schildpad.jpg' } } }).value;
    expect(focused).toContain('id="eureka__row__schildpad__002ejpg__pathbar-expand"');
    expect(out).not.toContain('target="_blank"');
    expect(renderLevel0(input)).toContain('id="eureka__row__schildpad__002ejpg__radio"');
  });
  it('shows animated media still until played, with a badge and a Play action (HTML-66b)', () => {
    const anim = { ...input, entries: input.entries.map((e) => (e.filename === 'schildpad.jpg' ? { ...e, filename: 'loop.svg', path: 'assets/img/loop.svg', absoluteURL: '/x/loop.svg', animated: true } : e)) };
    const out = renderEnhanced(anim);
    expect(out).toMatch(/<object class="eureka__media-object" data="[^"]+" type="image\/svg\+xml" aria-hidden="true" tabindex="-1" data-animated data-playing="false" width="336" height="125" data-ratio="336 \/ 125"><img /);
    expect(out).toMatch(/<button type="button" class="eureka__badge eureka__badge--animated" data-action="play" data-path="assets\/img\/loop\.svg" tabindex="-1" aria-pressed="false" aria-label="Play loop\.svg"><svg[^>]*class="icon icon-caret-right"/);
    expect(out).toMatch(/data-action="play"[^>]*aria-keyshortcuts="Alt\+P"[^>]*>Play<span class="visually-hidden"> loop\.svg<\/span><kbd class="eureka__kbd" aria-hidden="true">Alt\+P<\/kbd>/);
    const ctx = contextFromPage(anim, 1);
    const playing = instance({ ...ctx, playing: new Set(['assets/img/loop.svg']) }).value;
    expect(playing).toContain('data-playing="true"');
    expect(playing).toMatch(/data-action="play"[^>]*>Pause</);
    expect(playing).toMatch(/eureka__badge--animated"[^>]*aria-pressed="true" aria-label="Pause loop\.svg"><svg[^>]*class="icon icon-pause"/);
    expect(instance(ctx).value).not.toContain('eureka__animate'); // no listing-wide switch: playback is per item
    const gif = renderEnhanced({ ...input, entries: input.entries.map((e) => (e.filename === 'schildpad.jpg' ? { ...e, filename: 'loop.gif', path: 'assets/img/loop.gif', absoluteURL: '/x/loop.gif', animated: true } : e)) });
    expect(gif).toMatch(/<span class="eureka__media-animated" data-playing="false"[^>]*><img [^>]+><canvas class="eureka__media-still" aria-hidden="true"/);
    expect(renderLevel0(anim)).not.toContain('<object'); // Level 0: the plain image
    expect(renderLevel0(anim)).toContain('<span class="eureka__badge eureka__badge--animated">');
  });
  it('shows text files as rendered previews when the API supplies one, the icon otherwise (HTML-66c)', () => {
    const asText = (preview?: string) => ({ ...input, entries: input.entries.map((e) => (e.filename === 'schildpad.jpg' ? { ...e, filename: 'notes.txt', path: 'assets/img/notes.txt', absoluteURL: '/x/notes.txt', absolutePreviewURL: preview ?? '/x/notes.txt', dimensions: undefined } : e)) });
    const withPreview = asText('/sources/x/__thumb/assets/img/notes.txt');
    expect(renderEnhanced(withPreview)).toContain('<img class="eureka__media-text" src="/sources/x/__thumb/assets/img/notes.txt" alt="" loading="lazy" decoding="async" width="320" height="400">');
    expect(renderLevel0(withPreview)).toContain('class="eureka__media-text"'); // Level 0 shows it too
    const plain = renderEnhanced(asText()); // previews as itself: no image, the icon
    expect(plain).toMatch(/<p class="eureka__file-placeholder eureka__text-placeholder">.*notes\.txt/);
    expect(plain).not.toContain('data-text-path');
    const clientInput = { ...asText(), config: { ...(input.config ?? {}), thumbnails: 'client' as const } };
    expect(renderEnhanced(clientInput)).toContain('data-text-path="assets/img/notes.txt"');
    const ctx = contextFromPage(clientInput, 1);
    expect(instance({ ...ctx, textThumbnails: new Map([['assets/img/notes.txt', 'blob:x']]) }).value).toContain('class="eureka__media-text" src="blob:x"');
    expect(renderEnhanced({ ...withPreview, config: { ...(input.config ?? {}), thumbnails: 'none' as const } })).not.toContain('eureka__media-text');
  });
  it('puts the shortcuts button beside the heading at Level 1 only', () => {
    expect(renderEnhanced(input)).toContain('Media Content</h2><button type="button" class="eureka__help-button"');
    expect(renderEnhanced(input)).toMatch(/eureka__help-button[^>]*title="Keyboard Shortcuts"><span class="visually-hidden">Keyboard Shortcuts<\/span><svg[^>]*class="icon icon-keyboard"/);
    expect(renderLevel0(input)).not.toContain('eureka__help-button');
  });
  it('does not render Level 0 fields or obsolete elements', () => {
    expect(out).not.toContain('eureka__chosen_item');
    expect(out).not.toContain('<menu');
    expect(out).not.toContain('role="listbox"'); // v2's listbox toolbars; role="grid" on the listing is intentional at Level 1+ (HTML-60)
    expect(out).not.toContain('role="menubar"');
  });
});

describe('document shell', () => {
  it('wraps the body with lang, stylesheet and scripts', () => {
    const doc = renderDocument({ lang: 'nl', body: '<p>x</p>', stylesheets: ['/a.css'], scripts: ['/e.js'] });
    expect(doc).toMatch(/^<!doctype html>\n<html lang="nl">/);
    expect(doc).toContain('<link rel="stylesheet" href="/a.css">');
    expect(doc).toContain('<div id="root" class="eureka-root"><p>x</p></div>');
    expect(doc).toContain('<script type="module" src="/e.js"></script>');
    expect(doc).toContain('<main>'); // no id unless asked
  });
  it('gives <main> an id for a host skip link', () => {
    expect(renderDocument({ lang: 'en', body: '', mainId: 'content' })).toContain('<main id="content">');
  });
});

describe('Refresh (02 HTML-11b)', () => {
  it('Level 1: an icon button after Go to folder, named for the folder, with its shortcut', () => {
    const out = instance(contextFromPage(input, 1)).value;
    const btn = /<button type="button" id="eureka__refresh"[^>]*>[\s\S]*?<\/button>/.exec(out)![0];
    expect(btn).toContain('class="eureka__refresh"'); expect(btn).toContain('data-action="refresh"'); expect(btn).toContain('title="Refresh"');
    expect(btn).toContain('aria-keyshortcuts="Alt+Shift+R"'); expect(btn).not.toContain('aria-disabled');
    expect(btn).toContain('#icon-refresh');
    expect(btn).toContain('Refresh assets/img'); // the visible word first (WCAG 2.5.3)
    expect(out.indexOf('class="eureka__goto"')).toBeLessThan(out.indexOf('id="eureka__refresh"'));
    expect(out.indexOf('id="eureka__refresh"')).toBeLessThan(out.indexOf('eureka__sort-select'));
  });
  it('while a refresh runs it is aria-disabled and turning, and the rows stay', () => {
    const ctx = contextFromPage(input, 1);
    ctx.state = reduce(ctx.state, { type: 'listing/refreshing' });
    const out = instance(ctx).value;
    const btn = /<button type="button" id="eureka__refresh"[^>]*>/.exec(out)![0];
    expect(btn).toContain('eureka__refresh--busy'); expect(btn).toContain('aria-disabled="true"');
    expect(out).toContain('schildpad.jpg'); expect(out).not.toContain('eureka__empty-row');
  });
  it('Level 0 has none', () => {
    expect(renderLevel0(input)).not.toContain('eureka__refresh');
  });
});

describe('Go to folder (02 HTML-11a, 03 NOJS-32b)', () => {
  it('Level 0: a field in the root form with completion from the server tree and its own Go button', () => {
    const out = renderLevel0(input);
    const box = /<div class="eureka__goto">[\s\S]*?<\/div>/.exec(out)![0];
    expect(box).not.toContain('<form'); // part of the one POST form (NOJS-01)
    expect(box).toMatch(/<label for="eureka__goto">Go to folder:<\/label>/);
    expect(box).toMatch(/<input type="text" id="eureka__goto" name="eureka__goto" list="eureka__goto-list" value=""/);
    expect(box).toContain('enterkeyhint="go"'); expect(box).not.toContain('autofocus'); expect(box).not.toContain('aria-keyshortcuts');
    expect([...box.matchAll(/<option value="([^"]+)">/g)].map((m) => m[1])).toEqual(['assets', 'assets/img', 'assets/img/redwoods', 'uploads']);
    expect(box).toContain('<button type="submit" name="eureka__action" value="goto">Go</button>');
    expect(box).toContain('Type a folder path in filesystem, such as assets/img, then press Enter.');
    expect(out.indexOf('eureka__media-directory-selector')).toBeLessThan(out.indexOf('eureka__goto')); // after the selector (02 §2)
    expect(out).not.toContain('eureka__goto-status');
  });
  it('Level 0 after an unknown path: the notice, the typed text, autofocus and the notice as description', () => {
    const out = renderLevel0({ ...input, gotoNotFound: '/assets/nope/' });
    expect(out).toContain('<p class="alert-info eureka__notice" role="status" id="eureka__goto-status">There is no folder assets/nope in filesystem.</p>');
    const field = /<input[^>]*name="eureka__goto"[^>]*>/.exec(out)![0];
    expect(field).toContain('value="/assets/nope/"'); expect(field).toContain(' autofocus'); expect(field).toContain('aria-describedby="eureka__goto-status eureka__goto-help"');
    expect(field).not.toContain('aria-invalid');
    expect(out).not.toContain('role="alert"');
  });
  it('a refused no-JS action is an alert the page focuses, first in the form (03 NOJS-35)', () => {
    const out = renderLevel0({ ...input, error: 'evil.exe is not a file type the filesystem source accepts (.png, image/*)' });
    const alert = '<p class="alert-danger eureka__notice eureka__dangerous" role="alert" id="eureka__error" tabindex="-1" autofocus>evil.exe is not a file type the filesystem source accepts (.png, image/*)</p>';
    expect(out).toContain(alert);
    expect(out.indexOf(alert)).toBeLessThan(out.indexOf('<div')); // before everything else in the form
    expect(renderLevel0(input)).not.toContain('role="alert"');
  });
  it('the upload input offers the current source\'s accepted types (01 CON-04a)', () => {
    const accepting = { ...input, sources: [{ id: 0, name: 'filesystem', accept: ['.csv', 'text/csv'] }, { id: 1, name: 'cloud' }], source: { id: 0, name: 'filesystem', accept: ['.csv', 'text/csv'] } };
    expect(renderLevel0(accepting)).toContain('name="eureka__uploadFiles" multiple accept=".csv,text/csv"');
    expect(renderLevel0(input)).not.toContain(' accept=');
    expect(renderEnhanced(accepting)).toContain('accept=".csv,text/csv"');
  });
  it('Level 1: its own form with the shortcut hint, in the toolbar whether or not the panel is open', () => {
    const ctx = contextFromPage(input, 1);
    const before = instance({ ...ctx, goto: 'assets/i' }).value;
    const box = /<div class="eureka__goto">[\s\S]*?<\/form><\/div>/.exec(before)![0];
    expect(box).toContain('<form action="#" data-form="goto">');
    expect(box).toContain('value="assets/i"'); expect(box).toContain('aria-keyshortcuts="Alt+Shift+G"'); expect(box).toContain('<kbd class="eureka__kbd" aria-hidden="true">');
    expect(box).toContain('<button type="submit">Go</button>');
    ctx.state = reduce(ctx.state, { type: 'view/togglePanel' });
    const toolbar = /<div class="eureka__tree-toggle eureka__toolbar"[\s\S]*?<\/div>\s*<div class="eureka__table-wrapper">/.exec(instance(ctx).value)![0];
    expect(toolbar).toContain('class="eureka__goto"');
  });
});

describe('text tracks and caption sidecars (02 HTML-66g)', () => {
  const v = (filename: string, extra: Record<string, unknown> = {}) => ({ filename, directory: 'video', path: `video/${filename}`, absoluteURL: `/sources/fs/video/${filename}`, editedOn: 0, fileSize: 10, ...extra });
  const page = (entries: PageInput['entries'], config: PageInput['config'] = {}, lang = 'en'): PageInput => ({ sources: [{ id: 0, name: 'fs' }], source: { id: 0, name: 'fs' }, path: 'video', entries, tree: [], lang, basePath: '/', timeZone: 'UTC', config });
  const tracks = [{ src: '/sources/fs/video/clip.en.captions.vtt', kind: 'captions' as const, srclang: 'en' }, { src: '/sources/fs/video/clip.vtt' }];
  const entries = [v('clip.en.captions.vtt', { captionFor: 'clip.mp4' }), v('clip.mp4', { tracks }), v('clip.vtt', { captionFor: 'clip.mp4' }), v('lonely.vtt')];
  const videoOf = (out: string) => /<video[^>]*>[\s\S]*?<\/video>/.exec(out)![0];
  it('renders a <track> per track after the <source>, labelled in the instance locale, at Level 0 too', () => {
    for (const out of [renderLevel0(page(entries)), renderEnhanced(page(entries))]) {
      const video = videoOf(out);
      expect(video).toMatch(/<source src="\/sources\/fs\/video\/clip\.mp4"><track /);
      expect(video).toContain('<track kind="captions" src="/sources/fs/video/clip.en.captions.vtt" srclang="en" label="English (captions)">');
      expect(video).toContain('<track kind="subtitles" src="/sources/fs/video/clip.vtt" label="Subtitles">');
      expect(video).not.toContain('crossorigin'); // same-origin proxy route
      expect(video).not.toContain(' default');
    }
    expect(videoOf(renderLevel0(page(entries, {}, 'nl')))).toContain('label="Engels (captions)"'); // language from Intl; the kind from the catalog, English here
  });
  it('marks the <video> crossorigin when a track is absolute, and honours default and label from the API', () => {
    const remote = [v('clip.mp4', { tracks: [{ src: 'https://cdn.example.com/clip.en.vtt', srclang: 'en', default: true, label: 'English (CMS)' }] })];
    const video = videoOf(renderLevel0(page(remote)));
    expect(video).toMatch(/<video[^>]* crossorigin="anonymous"/);
    expect(video).toContain('<track kind="subtitles" src="https://cdn.example.com/clip.en.vtt" srclang="en" label="English (CMS)" default>');
  });
  it('lists sidecars as choosable rows that say whose captions they are, unless the host hides them', () => {
    const shown = renderLevel0(page(entries));
    const row = /<tr[^>]*data-path="video\/clip\.en\.captions\.vtt"[^>]*>/.exec(shown)![0];
    expect(row).toMatch(/aria-label="clip\.en\.captions\.vtt weighs [^"]*\. Captions \(English\) for clip\.mp4"/);
    expect(shown).toContain('name="eureka__chosen_item" value="clip.en.captions.vtt"');
    expect(/<tr[^>]*data-path="video\/clip\.vtt"[^>]*>/.exec(shown)![0]).toContain('Subtitles for clip.mp4');
    const hidden = renderLevel0(page(entries, { hideCaptionFiles: true }));
    expect(hidden).not.toContain('data-path="video/clip.en.captions.vtt"');
    expect(hidden).not.toContain('data-path="video/clip.vtt"');
    expect(hidden).toContain('data-path="video/lonely.vtt"'); // unpaired files never hide
    expect(videoOf(hidden)).toContain('<track kind="captions"'); // the video keeps its tracks
  });
});

describe('host actions (01 CON-12a, 02 HTML-68a, HTML-90a, 05 KEY-A1a)', () => {
  const actionsList = [
    { id: 'copy-url', label: 'Copy URL', icon: 'link', keys: ['Alt+Shift+C'] },
    { id: 'open-folder', label: 'Reveal', appliesTo: 'folder' as const },
    { id: 'optimise', label: 'Optimise', scope: 'bulk' as const, appliesTo: (e: { filename?: string }) => !!e.filename?.endsWith('.jpg') }
  ];
  const withActions = (level: 0 | 1 = 1) => {
    const ctx = contextFromPage({ ...input, config: { callbacks: { choose: () => {} } } }, level);
    const keymap = createKeymap({ extra: hostActionBindings(actionsList, defaultKeymap).bindings });
    return { ...ctx, actions: actionsList, keymap, state: reduce(ctx.state, { type: 'selection/focus', path: 'assets/img/schildpad.jpg' }) };
  };
  it('appends row-scoped actions to the file toolbar, in the roving tabindex, with hint, icon and "{label} {filename}"', () => {
    const out = instance(withActions()).value;
    const toolbar = /<div[^>]*role="toolbar" aria-label="Actions for schildpad\.jpg"[\s\S]*?<\/div>/.exec(out)![0];
    expect(toolbar).toMatch(/data-action="download"[\s\S]*data-action="host"/); // after the built-ins
    expect(toolbar).toMatch(/<button type="button" class="eureka__action eureka__host-action" id="eureka__row__schildpad__002ejpg__host-copy-url" data-action="host" data-host-action="copy-url" data-path="assets\/img\/schildpad\.jpg" tabindex="-1" aria-keyshortcuts="Alt\+Shift\+C"><svg aria-hidden="true" focusable="false" class="icon icon-link">[\s\S]*?<\/svg>Copy URL<span class="visually-hidden"> schildpad\.jpg<\/span><kbd class="eureka__kbd" aria-hidden="true">Alt\+Shift\+C<\/kbd><\/button>/);
    expect(toolbar).not.toContain('optimise'); // bulk only
    expect(toolbar).not.toContain('open-folder'); // folders only
  });
  it('offers folder actions on folder rows only', () => {
    const out = instance(withActions()).value;
    const folderRow = /<tr[^>]*data-kind="folder"[\s\S]*?<\/tr>/.exec(out)![0];
    expect(folderRow).toContain('data-host-action="open-folder"');
    expect(folderRow).not.toContain('data-host-action="copy-url"');
  });
  it('puts the same actions in the row menu as menu items', () => {
    const out = instance({ ...withActions(), contextMenu: { path: 'assets/img/schildpad.jpg' } }).value;
    const menu = /<div popover="manual" role="menu"[\s\S]*?<\/div>/.exec(out)![0];
    expect(menu).toMatch(/<button type="button" role="menuitem" tabindex="-1" class="eureka__menuitem eureka__host-action" data-action="host" data-host-action="copy-url" data-path="assets\/img\/schildpad\.jpg" aria-keyshortcuts="Alt\+Shift\+C">/);
  });
  it('shows bulk actions in the choose bar for the chosen items they apply to, before Choose, and none with nothing applicable', () => {
    const ctx = withActions();
    let state = reduce(ctx.state, { type: 'view/setChooseMode', mode: 'multiple' });
    state = reduce(reduce(state, { type: 'selection/toggle', path: 'assets/img/schildpad.jpg', checked: true }), { type: 'selection/toggle', path: 'assets/img/Wide Banner <final>.jpg', checked: true });
    const bar = /<div class="eureka__button-bar eureka__choose-bar">[\s\S]*?<\/div>/.exec(instance({ ...ctx, state }).value)![0];
    expect(bar).toMatch(/<button type="button" class="eureka__host-action" data-action="host" data-host-action="optimise">Optimise<span class="visually-hidden"> 2 items<\/span><\/button>[\s\S]*id="eureka__choose-button"/);
    expect(bar).not.toContain('copy-url'); // row only
    const zip = reduce(reduce(ctx.state, { type: 'view/setChooseMode', mode: 'multiple' }), { type: 'selection/toggle', path: 'assets/img/archive.zip', checked: true });
    expect(instance({ ...ctx, state: zip }).value).not.toContain('data-host-action="optimise"');
  });
  it('renders the choose bar for bulk actions even without choose or close callbacks', () => {
    const ctx = contextFromPage(input, 1);
    const state = reduce(ctx.state, { type: 'selection/focus', path: 'assets/img/schildpad.jpg' });
    expect(instance({ ...ctx, state }).value).not.toContain('eureka__choose-bar');
    expect(instance({ ...ctx, state, actions: actionsList }).value).toMatch(/eureka__choose-bar[\s\S]*Optimise<span class="visually-hidden"> schildpad\.jpg<\/span>/);
  });
  it('lists host shortcuts in the shortcuts dialog under the row scope, by label', () => {
    const ctx = withActions();
    const out = instance({ ...ctx, state: { ...ctx.state, dialog: { kind: 'shortcuts' } } }).value;
    const rowTable = /<caption>With an item focused<\/caption>[\s\S]*?<\/table>/.exec(out)![0];
    expect(rowTable).toMatch(/<th scope="row">Copy URL<\/th><td>/);
    const without = instance({ ...ctx, actions: [], state: { ...ctx.state, dialog: { kind: 'shortcuts' } } }).value;
    expect(without).not.toContain('Copy URL'); // a binding whose action is gone is not listed
  });
  it('renders nothing at Level 0', () => {
    const out = instance(withActions(0)).value;
    expect(out).not.toContain('data-host-action');
    expect(out).not.toContain('Copy URL');
  });
});

describe('move and copy (02 HTML-68, HTML-90b, HTML-91a, HTML-91b)', () => {
  const focused = (state = contextFromPage({ ...input, config: { callbacks: { choose: () => {} } } }, 1)) => { state.state = reduce(state.state, { type: 'selection/focus', path: 'assets/img/schildpad.jpg' }); return state; };
  it('rows offer Move to… and Copy to… after Rename, opening a dialog, with their shortcuts; Level 0 and a source without move offer neither', () => {
    const out = instance(focused()).value;
    const row = /<tr[^>]*data-path="assets\/img\/schildpad\.jpg"[^>]*>[\s\S]*?<\/tr>/.exec(out)![0];
    const actions = [...row.matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]);
    expect(actions.slice(actions.indexOf('rename'), actions.indexOf('rename') + 4)).toEqual(['rename', 'move', 'copy', 'delete']);
    const move = /<button[^>]*data-action="move"[^>]*>[\s\S]*?<\/button>/.exec(row)![0];
    expect(move).toContain('aria-haspopup="dialog"');
    expect(move).toContain('aria-keyshortcuts="Alt+Shift+M"');
    expect(move).toContain('Move to…<span class="visually-hidden"> schildpad.jpg</span>');
    expect(row).toMatch(/<tr[^>]*draggable="true"/); // 02 HTML-91b
    expect(renderLevel0(input)).not.toContain('data-action="move"');
    const ro = { ...input, sources: [{ id: 0, name: 's', capabilities: { move: false } }], source: { id: 0, name: 's', capabilities: { move: false } } };
    const roOut = instance(focused(contextFromPage(ro, 1))).value;
    expect(roOut).not.toContain('data-action="move"');
    expect(roOut).not.toContain('draggable="true"');
  });
  it('the choose bar offers bulk Move and Copy for two or more chosen items', () => {
    const ctx = focused();
    let s = reduce(ctx.state, { type: 'view/setChooseMode', mode: 'multiple' });
    s = reduce(s, { type: 'selection/toggle', path: 'assets/img/schildpad.jpg', checked: true });
    expect(instance({ ...ctx, state: s }).value).not.toContain('data-action="move-many"');
    s = reduce(s, { type: 'selection/toggle', path: 'assets/img/archive.zip', checked: true });
    const bar = /<div class="eureka__button-bar eureka__choose-bar">[\s\S]*?<\/div>/.exec(instance({ ...ctx, state: s }).value)![0];
    expect(bar).toContain('<button type="button" data-action="move-many" aria-haspopup="dialog">Move 2 items to…</button>');
    expect(bar).toContain('data-action="copy-many"');
  });
  it('the dialog: a destination field with the folder list, the tree as radios, disabled where the items cannot go, and a named primary button', () => {
    const ctx = focused();
    ctx.state = reduce(ctx.state, { type: 'dialog/open', kind: 'move', targets: ['assets/img/redwoods', 'assets/img/schildpad.jpg'] });
    let out = instance(ctx).value;
    const dialog = /<dialog[\s\S]*?<\/dialog>/.exec(out)![0];
    expect(dialog).toContain('class="eureka__modal eureka__move-modal"');
    expect(dialog).toContain('data-dialog="move"');
    expect(dialog).toMatch(/<h2[^>]*>Move 2 items to…<\/h2>/);
    expect(dialog).toMatch(/<input type="text"[^>]*name="eureka__move-to" list="eureka__move-list"[^>]*autofocus/);
    expect(dialog).toContain('<option value="assets/img/redwoods"></option>');
    const radio = (cd: string) => new RegExp(`<input type="radio"[^>]*value="${cd.replace(/\//g, '\\/')}"[^>]*>`).exec(dialog)![0];
    expect(radio('/')).not.toContain('disabled');
    expect(radio('assets/img')).toContain('disabled'); // where the items are
    expect(radio('assets/img/redwoods')).toContain('disabled'); // a folder into itself
    expect(radio('uploads')).not.toContain('disabled');
    expect(radio('assets/img')).toContain('aria-label="assets/img"'); // named by its path
    expect(/<button type="submit"[^>]*>/.exec(dialog)![0]).toContain('disabled');
    ctx.state = reduce(ctx.state, { type: 'dialog/input', value: 'uploads' });
    out = instance(ctx).value;
    expect(radio('uploads').includes('checked')).toBe(false); // the old markup
    expect(/<input type="radio"[^>]*value="uploads"[^>]*>/.exec(out)![0]).toContain('checked');
    expect(/<button type="submit"[^>]*>[\s\S]*?<\/button>/.exec(/<dialog[\s\S]*?<\/dialog>/.exec(out)![0])![0]).toMatch(/^<button type="submit" class="growable eureka__primary">Move<span class="visually-hidden"> 2 items to uploads<\/span><\/button>$/);
    ctx.state = reduce(ctx.state, { type: 'dialog/input', value: 'assets/img/redwoods/x' });
    out = instance(ctx).value;
    expect(out).toMatch(/<label for="eureka__dialog-input" aria-live="polite">Destination folder\. Cannot move redwoods into itself<\/label>/);
    expect(out).toContain('aria-invalid="true"');
    out = instance({ ...ctx, state: reduce(ctx.state, { type: 'dialog/input', value: 'nowhere' }), moveMissing: 'nowhere' }).value;
    expect(out).toContain('Destination folder. There is no folder nowhere in filesystem.');
  });
  it('the shortcuts reference lists Move and Copy only while moving is offered', () => {
    const ctx = focused();
    ctx.state = reduce(ctx.state, { type: 'dialog/open', kind: 'shortcuts' });
    expect(instance(ctx).value).toContain('Move the item to another folder');
    ctx.state = { ...ctx.state, config: { ...ctx.state.config, allowMove: false } };
    expect(instance(ctx).value).not.toContain('Move the item to another folder');
  });
});

describe('windowed listing (10 PERF-12b, 02 HTML-60b)', () => {
  const many: PageInput['entries'] = Array.from({ length: 60 }, (_, i) => ({ filename: `f${String(i).padStart(2, '0')}.png`, directory: '/', path: `f${String(i).padStart(2, '0')}.png`, absoluteURL: `/s/f${i}.png`, editedOn: 0, fileSize: i }));
  const page: PageInput = { sources: [{ id: 0, name: 's' }], source: { id: 0, name: 's' }, path: '/', entries: many, tree: [], lang: 'en', basePath: '/' };
  const rowPaths = (out: string) => [...out.matchAll(/<tr id="[^"]+" class="eureka__row[^"]*"[^>]*data-path="([^"]+)"/g)].map((m) => m[1]);
  it('renders only the window ranges, with a spacer before each and after the last, and full-listing counts', () => {
    const ctx = { ...contextFromPage(page, 1), window: { ranges: [[0, 4], [40, 44]] as const, spacers: [0, 900, 1200] } };
    const out = instance(ctx).value;
    expect(rowPaths(out)).toEqual(['f00.png', 'f01.png', 'f02.png', 'f03.png', 'f40.png', 'f41.png', 'f42.png', 'f43.png']);
    const spacers = [...out.matchAll(/<tr class="eureka__spacer" id="([^"]+)" aria-hidden="true" data-block-size="(\d+)"><\/tr>/g)].map((m) => [m[1], m[2]]);
    expect(spacers).toEqual([['eureka__spacer-1', '900'], ['eureka__spacer-2', '1200']]); // a spacer of 0 is left out
    expect(out).toContain('aria-rowcount="61"'); // 60 items and the header row
    expect(out).toMatch(/data-path="f40.png"[^>]*aria-rowindex="42"/);
    expect(out).toContain('Contents of /, 60 items'); // the caption counts every item
    expect(out).toContain('class="eureka__windowed"');
  });
  it('without a window, and always at Level 0, every row renders with no row indexes', () => {
    expect(rowPaths(instance(contextFromPage(page, 1)).value)).toHaveLength(60);
    const level0 = renderLevel0(page);
    expect(level0).not.toContain('aria-rowcount'); expect(level0).not.toContain('eureka__spacer');
  });
});


describe('display name and text alternative (02 HTML-64, HTML-66c, HTML-67a)', () => {
  const recipe = { filename: '3kabc.json', directory: 'assets/img', path: 'assets/img/3kabc.json', absoluteURL: '/x/3kabc.json', absolutePreviewURL: '/sources/x/__thumb/assets/img/3kabc.json?v=1', editedOn: t0, fileSize: 2048, title: 'One Pan Mexican Quinoa', alt: 'By alice.example. 30 minutes, serves 4.' };
  const page: PageInput = { ...input, entries: [recipe] };
  it('the preview image carries the alt, and the name cell and every label say the title', () => {
    for (const out of [renderEnhanced(page), renderLevel0(page)]) {
      expect(out).toContain('<img class="eureka__media-text" src="/sources/x/__thumb/assets/img/3kabc.json?v=1" alt="By alice.example. 30 minutes, serves 4." loading="lazy" decoding="async" width="320" height="400">');
      expect(out).toMatch(/aria-label="One Pan Mexican Quinoa weighs 2\u00a0KB, and was edited on [^"]+\. By alice\.example\. 30 minutes, serves 4\."/);
      expect(out).toMatch(/<td class="eureka__td-filename"[^>]*>(<label[^>]*>)?One Pan <wbr>Mexican <wbr>Quinoa/);
      expect(out).not.toMatch(/eureka__td-filename"[^>]*>(<label[^>]*>)?3kabc/);
    }
    const enhanced = renderEnhanced(page);
    expect(enhanced).toContain('aria-label="Actions for One Pan Mexican Quinoa"');
    expect(enhanced).toContain('aria-label="Choose One Pan Mexican Quinoa"');
    expect(enhanced).toMatch(/data-action="download"[^>]*>|download="3kabc\.json"/); // the download keeps the filename
    expect(enhanced).toMatch(/id="[^"]*row__3kabc[^"]*"/); // ids stay derived from the filename (HTML-64)
    expect(renderLevel0(page)).toMatch(/<input type="radio"[^>]*value="3kabc\.json"/); // the form still submits the filename (03 NOJS-14)
  });
  it('without a title or an alt nothing changes', () => {
    const { title: _t, alt: _a, ...plain } = recipe;
    const out = renderEnhanced({ ...input, entries: [plain] });
    expect(out).toContain('alt="" loading="lazy" decoding="async" width="320" height="400">');
    expect(out).toContain('aria-label="Actions for 3kabc.json"');
  });
});

describe('host-defined cards (01 CON-12b, 02 HTML-66i)', () => {
  const recipe = { filename: '3kabc.json', directory: 'assets/img', path: 'assets/img/3k"abc.json', absoluteURL: '/x/3kabc.json', absolutePreviewURL: '/sources/x/__thumb/assets/img/3kabc.json?v=1', editedOn: t0, fileSize: 2048, dimensions: [360, 480] as [number, number], title: 'One Pan Mexican Quinoa', alt: 'A recipe card.', card: 'exchange.recipe.recipe' };
  const photo = { ...file('assets/img', 'schildpad.jpg', 37888, [336, 125], 1), card: 'photo' };
  const page: PageInput = { ...input, entries: [recipe, photo, file('assets/img', 'plain.txt', 10)] };
  const render = (mode: string, cards: Record<string, string> | undefined, level: 0 | 1 = 1) => {
    const ctx = contextFromPage(page, level);
    ctx.state = reduce(ctx.state, { type: 'view/setMode', mode } as Parameters<typeof reduce>[1]);
    if (cards) ctx.cards = cards;
    return instance(ctx).value;
  };
  const cards = { 'exchange.recipe.recipe': 'recipe-card' };
  it('in thumb, grid and masonry a mapped entry\'s picture sits inside the host\'s element, with its name, path and proportions', () => {
    for (const mode of ['thumb', 'grid', 'masonry']) {
      const out = render(mode, cards);
      expect(out).toContain('<recipe-card class="eureka__card" data-card="exchange.recipe.recipe" data-path="assets/img/3k&quot;abc.json" data-ratio="360 / 480"><img class="eureka__media-text" src="/sources/x/__thumb/assets/img/3kabc.json?v=1" alt="A recipe card." loading="lazy" decoding="async" width="320" height="400"></recipe-card>');
      expect(out.match(/eureka__card/g)).toHaveLength(1); // the photo's card is not mapped and plain.txt names none
      expect(out).toMatch(/aria-label="One Pan Mexican Quinoa displays at 360x480[^"]*\. A recipe card\."/); // the row is described as before
    }
  });
  it('table and list keep the picture alone, as does Level 0 and an instance with no map', () => {
    for (const out of [render('table', cards), render('list', cards), render('grid', undefined), render('grid', cards, 0)]) expect(out).not.toContain('eureka__card');
  });
  it('a card without dimensions sets no ratio (the stylesheet falls back to 4 / 5)', () => {
    expect(render('grid', { photo: 'photo-card' })).toContain('<photo-card class="eureka__card" data-card="photo" data-path="assets/img/schildpad.jpg" data-ratio="336 / 125"><img src=');
    const { dimensions: _d, ...bare } = recipe;
    const ctx = contextFromPage({ ...input, entries: [bare] }, 1);
    ctx.state = reduce(ctx.state, { type: 'view/setMode', mode: 'grid' } as Parameters<typeof reduce>[1]);
    ctx.cards = cards;
    expect(instance(ctx).value).toContain('<recipe-card class="eureka__card" data-card="exchange.recipe.recipe" data-path="assets/img/3k&quot;abc.json"><img');
  });
});
