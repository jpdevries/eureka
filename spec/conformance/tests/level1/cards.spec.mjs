// Level 1: host-defined cards (01 CON-12b, 02 HTML-66i, 07 STATE-50b, STATE-52a, 11 MS-04f). The fixture's schildpad.jpg
// names the card `fixture.photo` and notes.txt names `fixture.note`; the host here maps only the first.
import { test, expect, openDirectory, focusRow, rowNamed, setView, axeCheck, v3only } from '../helpers.mjs';

const card = (page) => page.locator('photo-card.eureka__card');

/** Map the card on the element; the tag stays undefined until `define` runs. */
async function mapCards(page) {
  await page.evaluate(() => { document.querySelector('eureka-browser').cards = { 'fixture.photo': 'photo-card' }; });
}
/** The host's element: draws real text from the entry, keeps the picture as its front, turns over on `flip()`. */
async function define(page) {
  await page.evaluate(() => {
    window.__handed = [];
    customElements.define('photo-card', class extends HTMLElement {
      #entry;
      get entry() { return this.#entry; }
      set entry(v) {
        this.#entry = v; window.__handed.push(v.path);
        if (!this.querySelector('.back')) { const p = document.createElement('p'); p.className = 'back'; p.hidden = true; this.append(p); }
        this.querySelector('.back').textContent = `${v.filename} is ${v.dimensions.join(' by ')}`;
      }
      flip() { const back = this.querySelector('.back'); back.hidden = !back.hidden; this.querySelector('img').hidden = !back.hidden; this.toggleAttribute('data-back', !back.hidden); }
    });
  });
}

test.beforeEach(async ({ page }) => {
  v3only('host-defined cards');
  await openDirectory(page, 'assets/img');
});

test('CON-12b,HTML-66i in grid mode a mapped entry\'s picture sits inside the host\'s element; the rest stay pictures', async ({ page }) => {
  await mapCards(page);
  await expect(card(page)).toHaveCount(0); // table mode keeps the picture
  await setView(page, 'grid');
  await expect(card(page)).toHaveCount(1);
  await expect(card(page)).toHaveAttribute('data-card', 'fixture.photo');
  await expect(card(page)).toHaveAttribute('data-path', 'assets/img/schildpad.jpg');
  expect(await card(page).evaluate((el) => el.parentElement.classList.contains('eureka__td-media'))).toBe(true);
  await expect(card(page).locator('img')).toBeVisible(); // the fallback while the tag is undefined
  await expect(page.locator('.eureka__card')).toHaveCount(1); // notes.txt names a card the host did not map
  await expect(rowNamed(page, 'schildpad.jpg')).toHaveAttribute('aria-label', /^schildpad\.jpg displays at 336x125/); // the row is described as any row
  for (const mode of ['thumb', 'masonry']) { await setView(page, mode); await expect(card(page)).toHaveCount(1); }
  await setView(page, 'list');
  await expect(card(page)).toHaveCount(0);
});

test('HTML-66i the card has the picture\'s box, so nothing moves when the element upgrades', async ({ page }) => {
  await setView(page, 'grid');
  const tile = rowNamed(page, 'schildpad.jpg');
  const next = rowNamed(page, 'hawaii-sunset.jpg');
  await expect(tile.locator('img')).toBeVisible();
  const plain = { tile: await tile.boundingBox(), next: await next.boundingBox() };
  await mapCards(page);
  await expect(card(page)).toHaveCount(1);
  const box = await card(page).boundingBox();
  expect(box.width / box.height).toBeCloseTo(336 / 125, 1);
  expect(await card(page).evaluate((el) => getComputedStyle(el).containerType)).toBe('inline-size');
  const mapped = { tile: await tile.boundingBox(), next: await next.boundingBox() };
  expect(Math.abs(mapped.tile.height - plain.tile.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(mapped.next.y - plain.next.y)).toBeLessThanOrEqual(1);
  await define(page);
  await expect(card(page).locator('.back')).toHaveCount(1);
  const upgraded = { tile: await tile.boundingBox(), next: await next.boundingBox() };
  expect(Math.abs(upgraded.tile.height - plain.tile.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(upgraded.next.y - plain.next.y)).toBeLessThanOrEqual(1);
});

test('STATE-50b the element is handed its entry once defined, and a redraw leaves what it drew alone', async ({ page }) => {
  await mapCards(page);
  await setView(page, 'grid');
  await expect(card(page)).toHaveCount(1);
  expect(await card(page).evaluate((el) => Object.prototype.hasOwnProperty.call(el, 'entry'))).toBe(false);
  await define(page);
  await expect.poll(() => page.evaluate(() => window.__handed)).toEqual(['assets/img/schildpad.jpg']);
  await expect(card(page).locator('.back')).toHaveText('schildpad.jpg is 336 by 125');
  await page.evaluate(() => { document.querySelector('photo-card').flip(); });
  // redraws: focus moves to the row and away, and the view changes between two modes that both show cards
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowLeft');
  await expect(card(page)).toHaveAttribute('data-back', '');
  await expect(card(page).locator('.back')).toBeVisible();
  expect(await page.evaluate(() => window.__handed)).toEqual(['assets/img/schildpad.jpg']); // the same object is handed once
});

test('HTML-66i the row keeps its focus, its choosing and its tab stops; the card adds none', async ({ page }) => {
  await mapCards(page);
  await define(page);
  await setView(page, 'grid');
  await expect(card(page).locator('.back')).toHaveCount(1);
  expect(await card(page).evaluate((el) => [el.tabIndex, el.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])').length])).toEqual([-1, 0]);
  await page.evaluate(() => { const el = document.querySelector('eureka-browser'); window.__chosen = []; el.addEventListener('eureka-choose', (e) => window.__chosen.push(e.detail.items.map((i) => i.path))); });
  await card(page).click();
  await expect(rowNamed(page, 'schildpad.jpg')).toBeFocused(); // a click on the card focuses its row, as on a picture
  await card(page).dblclick();
  await expect.poll(() => page.evaluate(() => window.__chosen)).toEqual([['assets/img/schildpad.jpg']]);
  await axeCheck(page, 'grid with a host card');
});

test('STATE-52a,HTML-68a what a card does is a host action, which finds the card with cardFor', async ({ page }) => {
  await mapCards(page);
  await define(page);
  await page.evaluate(() => {
    const el = document.querySelector('eureka-browser');
    el.actions = [{ id: 'turn-over', label: 'Turn over', keys: ['Alt+Shift+O'], appliesTo: (e) => e.card === 'fixture.photo', run: (entries) => { for (const e of entries) el.cardFor(e.path)?.flip(); } }];
  });
  expect(await page.evaluate(() => document.querySelector('eureka-browser').cardFor('assets/img/schildpad.jpg'))).toBeNull(); // table mode shows no card
  await setView(page, 'grid');
  await expect(card(page).locator('.back')).toHaveCount(1);
  expect(await page.evaluate(() => { const el = document.querySelector('eureka-browser'); return [el.cardFor('assets/img/schildpad.jpg')?.localName, el.cardFor('assets/img/notes.txt'), el.cardFor('nowhere.jpg')]; })).toEqual(['photo-card', null, null]);
  await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press('Alt+Shift+O');
  await expect(card(page).locator('.back')).toBeVisible();
  await expect(card(page).locator('.back')).toHaveText('schildpad.jpg is 336 by 125'); // real text, not a picture of text
  await page.keyboard.press('Alt+Shift+O');
  await expect(card(page).locator('img')).toBeVisible();
});
