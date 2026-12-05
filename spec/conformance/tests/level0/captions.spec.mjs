// Level 0: captions play without JavaScript, and sidecars are choosable through the form (02 HTML-66g, 03 NOJS-14).
import { test, expect, v3only } from '../helpers.mjs';

test('HTML-66g the no-script page renders <track> children and lists sidecars as choosable radios', async ({ page }) => {
  v3only('captions for video (02 HTML-66g)');
  await page.goto('/nojs?path=video');
  const tracks = page.locator('tr[data-path="video/clip.mp4"] video track');
  await expect(tracks).toHaveCount(2);
  await expect(tracks.first()).toHaveAttribute('label', 'English (captions)');
  const radio = page.locator('input[type="radio"][name="eureka__chosen_item"][value="clip.en.captions.vtt"]');
  await expect(radio).toHaveCount(1);
  await expect(page.locator('tr[data-path="video/clip.en.captions.vtt"]')).toHaveAttribute('aria-label', /Captions \(English\) for clip\.mp4$/);
});
