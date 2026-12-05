// Captions for video (02 HTML-66g, 11 MS-04c, 01 CON-06, 07 STATE-10a): WebVTT sidecars play as the video's tracks and
// stay ordinary files in the listing unless the host hides them.
import { test, expect, openDirectory, rows, rowNamed, focusRow, control, dialogMessage, dismissNotification, filterBox, axeCheck, v3only } from '../helpers.mjs';

test.beforeEach(() => { v3only('captions for video (02 HTML-66g)'); });

test('HTML-66g the video row carries a <track> per sidecar, labelled by language and kind, and the browser loads the cues', async ({ page }) => {
  await openDirectory(page, 'video');
  const video = rowNamed(page, 'clip.mp4').locator('video');
  await expect(video).toHaveCount(1);
  const tracks = video.locator('track');
  await expect(tracks).toHaveCount(2);
  await expect(tracks.nth(0)).toHaveAttribute('kind', 'captions');
  await expect(tracks.nth(0)).toHaveAttribute('srclang', 'en');
  await expect(tracks.nth(0)).toHaveAttribute('label', 'English (captions)');
  await expect(tracks.nth(0)).toHaveAttribute('src', '/sources/filesystem/video/clip.en.captions.vtt');
  await expect(tracks.nth(1)).toHaveAttribute('kind', 'subtitles');
  await expect(tracks.nth(1)).toHaveAttribute('label', 'Dutch');
  await expect(video).not.toHaveAttribute('crossorigin', /.*/); // same-origin tracks need no CORS mode
  for (const t of await tracks.all()) await expect(t).not.toHaveAttribute('default', /.*/); // nothing switched on for the user
  // switch the English track on, as the video's captions menu would, and wait for the parsed cues
  const cues = await video.evaluate(async (v) => {
    const track = [...v.textTracks].find((t) => t.language === 'en');
    track.mode = 'showing';
    for (let i = 0; i < 50 && !(track.cues && track.cues.length); i++) await new Promise((r) => setTimeout(r, 100));
    return [...(track.cues ?? [])].map((c) => c.text);
  });
  expect(cues).toContain('Captions from clip.en.captions.vtt');
});

test('CON-06 sidecars stay in the listing by default, say whose captions they are, and can be chosen', async ({ page }) => {
  await openDirectory(page, 'video');
  await expect(rows(page)).toHaveCount(4); // clip.mp4, two sidecars, and an unpaired transcript
  await expect(rowNamed(page, 'clip.en.captions.vtt')).toHaveAccessibleName(/\. Captions \(English\) for clip\.mp4$/);
  await expect(rowNamed(page, 'clip.nl.vtt')).toHaveAccessibleName(/\. Subtitles \(Dutch\) for clip\.mp4$/);
  await expect(rowNamed(page, 'transcript.vtt')).not.toHaveAccessibleName(/ for /);
  const row = await focusRow(page, 'clip.en.captions.vtt');
  for (const verb of ['Download', 'Rename', 'Delete']) await expect(control(row, `${verb} clip.en.captions.vtt`)).toHaveCount(1);
  const msg = await dialogMessage(page, () => control(row, 'Choose clip.en.captions.vtt').click());
  expect(msg).toContain('"filename":"clip.en.captions.vtt"');
  expect(msg).toContain('"captionFor":"clip.mp4"');
});

test('CON-06 hideCaptionFiles leaves paired sidecars out of the listing while the video keeps its tracks', async ({ page }) => {
  await page.goto('/');
  await dismissNotification(page);
  await page.locator('eureka-browser').evaluate((el) => el.setAttribute('hide-caption-files', ''));
  const select = page.getByLabel('Browse Directory');
  await expect(select).toBeVisible();
  await select.selectOption('0||video');
  await expect(rowNamed(page, 'clip.mp4')).toBeVisible();
  await expect(rows(page)).toHaveCount(2); // the video and the unpaired transcript
  await expect(rowNamed(page, 'clip.en.captions.vtt')).toHaveCount(0);
  await expect(rowNamed(page, 'transcript.vtt')).toHaveCount(1);
  await expect(rowNamed(page, 'clip.mp4').locator('video track')).toHaveCount(2);
});

test('STATE-10a is:caption finds the paired sidecars and has:captions the video', async ({ page }) => {
  await openDirectory(page, 'video');
  await filterBox(page).fill('is:caption');
  await expect(rows(page)).toHaveCount(2);
  await expect(rowNamed(page, 'clip.en.captions.vtt')).toHaveCount(1);
  await expect(rowNamed(page, 'clip.nl.vtt')).toHaveCount(1);
  await filterBox(page).fill('-is:caption');
  await expect(rows(page)).toHaveCount(2);
  await expect(rowNamed(page, 'transcript.vtt')).toHaveCount(1);
  await filterBox(page).fill('has:captions');
  await expect(rows(page)).toHaveCount(1);
  await expect(rowNamed(page, 'clip.mp4')).toHaveCount(1);
  await filterBox(page).fill('ext:vtt');
  await expect(rows(page)).toHaveCount(3); // the format, paired or not
});

test('A11Y a folder with a captioned video and its sidecars is axe clean', async ({ page }) => {
  await openDirectory(page, 'video');
  await focusRow(page, 'clip.mp4');
  await axeCheck(page, 'video-with-captions');
});
