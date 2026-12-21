// Level 1 under a Content Security Policy that refuses inline style attributes (02 HTML-06).
import { test, expect, openDirectory, rows, rowNamed, sourcePanelToggle, directoryTree, v3only } from '../helpers.mjs';

// What `style-src 'self'` means for attributes. The element directive stays open because the reference server's page
// has a <style> element of its own, which is the page's and not the component's.
const POLICY = "style-src-elem 'self' 'unsafe-inline'; style-src-attr 'none'";

test.beforeEach(async ({ page }) => {
  v3only('no style attributes (02 HTML-06)');
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() !== 'document') return route.continue();
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': POLICY } });
  });
  await page.addInitScript(() => {
    window.__refused = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__refused.push(e.effectiveDirective));
  });
});

const refused = (page) => page.evaluate(() => window.__refused);
/** The policy is in force on this page: an inline style attribute written now is refused and reported. */
async function policyBites(page) {
  await page.evaluate(() => { const probe = document.createElement('div'); probe.setAttribute('style', 'color: red'); document.body.append(probe); });
  await expect.poll(() => refused(page)).toEqual(['style-src-attr']);
}

test('HTML-06 a windowed listing keeps its length: the spacers are sized without a style attribute', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes('narrow'), 'the wide layout');
  await openDirectory(page, 'large');
  const spacer = page.locator('.eureka__table > tbody > tr.eureka__spacer').last();
  await expect(spacer).toBeAttached();
  const m = await spacer.evaluate((tr) => ({ asked: Number(tr.dataset.blockSize), drawn: tr.getBoundingClientRect().height }));
  expect(m.asked).toBeGreaterThan(1000);
  expect(Math.abs(m.drawn - m.asked)).toBeLessThanOrEqual(1);
  // the scroller is as long as the whole folder, not as the rows that are drawn
  const body = page.locator('.eureka__table > tbody');
  const lengths = await body.evaluate((tb) => ({ scroll: tb.scrollHeight, rows: [...tb.querySelectorAll('tr.eureka__row')].reduce((n, r) => n + r.getBoundingClientRect().height, 0) }));
  expect(lengths.scroll).toBeGreaterThan(lengths.rows * 10);
  expect(await refused(page)).toEqual([]);
  await policyBites(page);
});

test('HTML-06 proportions and depth arrive through the CSSOM in every mode, and nothing is refused', async ({ page }) => {
  await openDirectory(page, 'assets/docs/scans');
  const tile = rowNamed(page, 'scan.tif').locator('.eureka__media-skeleton');
  await expect(tile).toHaveAttribute('data-ratio', '4000 / 3000');
  expect(await tile.evaluate((el) => getComputedStyle(el).aspectRatio)).toBe('4000 / 3000');
  await openDirectory(page, 'assets/img');
  const animated = rowNamed(page, 'animation.gif').locator('.eureka__media-animated');
  const ratio = await animated.getAttribute('data-ratio');
  expect(ratio).toMatch(/^\d+ \/ \d+$/);
  expect(await animated.evaluate((el) => getComputedStyle(el).aspectRatio)).toBe(ratio);
  for (const mode of ['list', 'thumb', 'grid', 'masonry', 'table']) {
    await page.evaluate((m) => document.querySelector('eureka-browser').setView(m), mode);
    await expect(page.locator('.eureka')).toHaveAttribute('data-view', mode);
    await expect(rows(page).first()).toBeVisible();
  }
  await sourcePanelToggle(page).click();
  await expect(directoryTree(page)).toBeVisible();
  const depths = await page.locator('.eureka__tree-node').evaluateAll((nodes) => nodes.map((n) => [n.dataset.depth, getComputedStyle(n).getPropertyValue('--depth').trim()]));
  expect(depths.length).toBeGreaterThan(2);
  for (const [asked, set] of depths) expect(set).toBe(asked);
  expect(await page.locator('eureka-browser [style]').evaluateAll((els) => els.filter((el) => !el.style.length).length)).toBe(0); // no empty attribute left behind
  expect(await refused(page)).toEqual([]);
  await policyBites(page);
});
