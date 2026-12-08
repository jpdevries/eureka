import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const test = base;
export { expect };
export const ENGINES = ['vanilla', 'tanstack'];

/** Waits for the element to finish hydrating (it sets data-ready to the engine's name). */
export async function ready(page, engine) {
  const el = page.locator('a11y-table[data-ready]');
  await el.waitFor();
  if (engine) await expect(el).toHaveAttribute('data-ready', engine);
  return el;
}

/** Runs axe over the page and returns its violations (empty when clean). */
export async function violations(page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
  return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join('; ')})`);
}

/** A description of the focused element: tag, role-ish name, and text. */
export const focused = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return `${a.tagName.toLowerCase()}${a.name ? '[' + a.name + ']' : ''}${a.dataset?.column ? '[' + a.dataset.column + ']' : ''}:${(a.textContent || '').trim().slice(0, 24)}`;
});

/** Waits for the next rendered view after `action`. */
export async function afterView(page, action) {
  await page.evaluate(() => { window.__nextView = new Promise((resolve) => document.querySelector('a11y-table').addEventListener('a11y-table-view', (e) => resolve(e.detail), { once: true })); });
  await action();
  return page.evaluate(() => window.__nextView);
}
/** Resolves with the detail of the next `event` on the element, installed before `action` runs. */
export async function afterEvent(page, event, action) {
  await page.evaluate((event) => { window.__nextEvent = new Promise((resolve) => document.querySelector('a11y-table').addEventListener(event, (e) => resolve(e.detail), { once: true })); }, event);
  await action();
  return page.evaluate(() => window.__nextEvent);
}

export const status = (page) => page.getByRole('status');
export const firstCell = (page, column) => page.locator(`tbody tr:first-child td[data-column="${column}"]`);
