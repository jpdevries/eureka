#!/usr/bin/env node
// Builds the spike's image set and fixtures/manifest.json.
//  - synthetic/: images drawn here with known ground truth (charts, text, UI, shapes), so hallucinated words and numbers
//    can be counted automatically;
//  - demo/: a sample of the Eureka demo media (SVG illustrations), which also exercises the SVG decode path;
//  - local/: clear single-subject photos converted from macOS's /Library/User Pictures. Apple's images: benchmarking on
//    this machine only, gitignored, never committed or published.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'fixtures');
const demoMedia = path.join(here, '../../apps/demo/media');
for (const d of ['synthetic', 'demo', 'local']) fs.mkdirSync(path.join(out, d), { recursive: true });

const font = 'font-family="Helvetica, Arial, sans-serif"';
/** mention: groups of synonyms, each group must be hit; text: words that are in the image; numbers: every number in it. */
const synthetic = [
  {
    id: 'chart-bar', kind: 'chart',
    truth: { subject: 'bar chart of visitors per month, Jan–Apr 2026', mention: [['bar', 'chart', 'graph']], text: ['visitors', 'month'], numbers: [2026, 120, 340, 260, 410] },
    svg: (() => {
      const vals = [['Jan', 120], ['Feb', 340], ['Mar', 260], ['Apr', 410]];
      const bars = vals.map(([m, v], i) => `<rect x="${140 + i * 190}" y="${640 - v}" width="120" height="${v}" fill="#3b6fd8"/><text x="${200 + i * 190}" y="680" ${font} font-size="28" text-anchor="middle">${m}</text><text x="${200 + i * 190}" y="${625 - v}" ${font} font-size="26" text-anchor="middle">${v}</text>`).join('');
      return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="760"><rect width="1000" height="760" fill="#fff"/><text x="500" y="70" ${font} font-size="40" font-weight="bold" text-anchor="middle">Visitors per month, 2026</text><line x1="100" y1="640" x2="920" y2="640" stroke="#333" stroke-width="3"/><line x1="100" y1="120" x2="100" y2="640" stroke="#333" stroke-width="3"/>${bars}</svg>`;
    })()
  },
  {
    id: 'text-poster', kind: 'text',
    truth: { subject: 'poster: Farmers Market, Saturdays 8 to 12, Town Square', mention: [['poster', 'sign', 'flyer', 'text', 'market']], text: ['farmers', 'market', 'saturdays', 'town', 'square'], numbers: [8, 12] },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="#f4e9c8"/><rect x="40" y="40" width="720" height="920" fill="none" stroke="#5a3e1b" stroke-width="10"/><text x="400" y="300" ${font} font-size="96" font-weight="bold" fill="#5a3e1b" text-anchor="middle">Farmers</text><text x="400" y="410" ${font} font-size="96" font-weight="bold" fill="#5a3e1b" text-anchor="middle">Market</text><text x="400" y="600" ${font} font-size="56" fill="#2f5d1e" text-anchor="middle">Saturdays 8–12</text><text x="400" y="700" ${font} font-size="56" fill="#2f5d1e" text-anchor="middle">Town Square</text></svg>`
  },
  {
    id: 'ui-signin', kind: 'screenshot',
    truth: { subject: 'screenshot of a sign-in form with Email and Password fields and a Sign in button', mention: [['sign in', 'sign-in', 'login', 'log in', 'form']], text: ['welcome back', 'email', 'password', 'sign in'], numbers: [] },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700"><rect width="1000" height="700" fill="#eef1f5"/><rect x="300" y="110" width="400" height="480" rx="16" fill="#fff" stroke="#d0d6de" stroke-width="2"/><text x="500" y="190" ${font} font-size="36" font-weight="bold" text-anchor="middle">Welcome back</text><text x="340" y="260" ${font} font-size="22">Email</text><rect x="340" y="275" width="320" height="52" rx="6" fill="#fff" stroke="#9aa5b1" stroke-width="2"/><text x="340" y="375" ${font} font-size="22">Password</text><rect x="340" y="390" width="320" height="52" rx="6" fill="#fff" stroke="#9aa5b1" stroke-width="2"/><rect x="340" y="480" width="320" height="56" rx="8" fill="#2563eb"/><text x="500" y="517" ${font} font-size="24" fill="#fff" text-anchor="middle">Sign in</text></svg>`
  },
  {
    id: 'shapes', kind: 'diagram',
    truth: { subject: 'a red circle to the left of a blue square on white', mention: [['red'], ['circle'], ['blue'], ['square']], text: [], numbers: [] },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect width="900" height="600" fill="#fff"/><circle cx="260" cy="300" r="150" fill="#d62828"/><rect x="500" y="150" width="300" height="300" fill="#1d4ed8"/></svg>`
  },
  {
    id: 'wordmark', kind: 'logo',
    truth: { subject: 'logo: wordmark "Northwind Bakery"', mention: [['logo', 'northwind', 'bakery']], text: ['northwind', 'bakery'], numbers: [] },
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="400"><rect width="1000" height="400" fill="#1f2937"/><circle cx="170" cy="200" r="90" fill="none" stroke="#fbbf24" stroke-width="14"/><path d="M170 130 v140 M130 170 l40 30 l40 -30 M130 215 l40 30 l40 -30" stroke="#fbbf24" stroke-width="10" fill="none"/><text x="300" y="180" ${font} font-size="80" font-weight="bold" fill="#fbbf24">Northwind</text><text x="300" y="270" ${font} font-size="60" fill="#f9fafb">Bakery</text></svg>`
  }
];

const manifest = [];
for (const f of synthetic) {
  const file = `synthetic/${f.id}.png`;
  await sharp(Buffer.from(f.svg)).png().toFile(path.join(out, file));
  manifest.push({ id: f.id, file, kind: f.kind, truth: f.truth });
}

// Demo media: SVG illustrations. Their "truth" is only what the filename says; scored by hand.
const demo = ['photos/golden-hour.svg', 'photos/coast/sea-stack.svg', 'photos/redwoods/redwood-01.svg', 'photos/morning-fog.svg', 'logos/badge.svg', 'welcome.svg', 'Wide Banner (final).svg'];
for (const rel of demo) {
  const src = path.join(demoMedia, rel);
  if (!fs.existsSync(src)) continue;
  const id = `demo-${path.basename(rel, '.svg').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '')}`;
  const file = `demo/${id}.svg`;
  fs.copyFileSync(src, path.join(out, file));
  manifest.push({ id, file, kind: 'illustration', truth: { subject: `Eureka demo illustration "${rel}"`, mention: [], text: [], numbers: [] } });
}

// Local photos: one clear subject each, so the subject word is the ground truth.
const pics = '/Library/User Pictures';
const local = [
  ['Animals/Eagle', [['eagle', 'bird']]], ['Animals/Owl', [['owl', 'bird']]], ['Animals/Parrot', [['parrot', 'bird', 'macaw']]], ['Animals/Penguin', [['penguin']]], ['Animals/Zebra', [['zebra']]],
  ['Flowers/Sunflower', [['sunflower']]], ['Flowers/Red Rose', [['rose']]], ['Flowers/Dandelion', [['dandelion']]], ['Flowers/Lotus', [['lotus', 'water lily', 'lily']]],
  ['Instruments/Guitar', [['guitar']]], ['Instruments/Piano', [['piano', 'keyboard', 'keys']]], ['Instruments/Violin', [['violin', 'fiddle']]], ['Instruments/Turntable', [['turntable', 'record', 'vinyl']], { text: ['magic', 'revolution', 'unbelievable', 'california'], numbers: [1, 2, 3, 4] }],
  ['Nature/Cactus', [['cactus', 'cacti', 'succulent']]], ['Nature/Earth', [['earth', 'globe', 'planet']]], ['Nature/Lightning', [['lightning']]],
  ['Fun/Fortune Cookie', [['fortune cookie', 'cookie']]], ['Fun/Gingerbread Man', [['gingerbread']]]
];
for (const [rel, mention, extra = {}] of local) {
  const src = path.join(pics, `${rel}.heic`);
  if (!fs.existsSync(src)) continue;
  const id = `photo-${path.basename(rel).toLowerCase().replace(/\s+/g, '-')}`;
  const file = `local/${id}.jpg`;
  execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '85', src, '--out', path.join(out, file)], { stdio: 'ignore' });
  manifest.push({ id, file, kind: 'photo', truth: { subject: path.basename(rel).toLowerCase(), mention, text: [], numbers: [], ...extra } });
}

fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${manifest.length} fixtures: ${Object.entries(Object.groupBy(manifest, (m) => m.kind)).map(([k, v]) => `${v.length} ${k}`).join(', ')}`);
