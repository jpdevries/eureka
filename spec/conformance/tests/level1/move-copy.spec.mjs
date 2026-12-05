// Move and copy (issue #137): the API (11 MS-06a, MS-06b, api/openapi.yaml), Move to… / Copy to… on rows and in the
// choose bar (02 HTML-68, HTML-90b), the dialog by keyboard (02 HTML-91a, 05 KEY-23a/b, KEY-B3a), errors, and caption
// sidecars travelling with their video.
import { test, expect, openDirectory, rows, rowNamed, focusRow, control, chooseModeRadio, axeCheck, chord, dismissNotification, v3only } from '../helpers.mjs';

test.beforeEach(() => { v3only('move and copy (02 HTML-91a)'); });

const API = '/assets/components/eureka/media/sources';
const put = (request, q) => request.put(`${API}/0?${q}`);
const listed = async (request, dir) => (await (await request.get(`${API}/0?path=${encodeURIComponent(dir)}`)).json()).map((e) => e.filename ?? e.foldername);
const dialog = (page) => page.getByRole('dialog');
const destination = (page) => dialog(page).getByRole('combobox', { name: /^Destination folder/ });

test.describe('API (11 MS-06a)', () => {
  test('PUT path+to moves an item and answers the listing it left; copy=true copies a folder whole', async ({ request }) => {
    const moved = await put(request, 'path=assets%2Fimg%2Fnotes.txt&to=uploads');
    expect(moved.status()).toBe(200);
    expect((await moved.json()).map((e) => e.filename ?? e.foldername)).not.toContain('notes.txt');
    expect(await listed(request, 'uploads')).toEqual(['notes.txt']);
    const copied = await put(request, 'path=assets%2Fdocs&to=uploads&copy=true');
    expect(copied.status()).toBe(200);
    expect(await listed(request, 'uploads/docs')).toEqual(['scans', 'spec.pdf', 'budget.xlsx']);
    expect(await listed(request, 'uploads/docs/scans')).toContain('scan.tif');
    expect(await listed(request, 'assets')).toContain('docs');
  });
  test('a taken name is 409, a folder into itself or a move to where it is 400, a missing item or folder 404, a read-only source 403', async ({ request }) => {
    await put(request, 'path=assets%2Fimg%2Fnotes.txt&to=uploads&copy=true');
    expect((await put(request, 'path=assets%2Fimg%2Fnotes.txt&to=uploads')).status()).toBe(409);
    expect((await put(request, 'path=assets&to=assets%2Fimg')).status()).toBe(400);
    expect((await put(request, 'path=assets%2Fimg%2Fnotes.txt&to=assets%2Fimg')).status()).toBe(400);
    expect((await put(request, 'path=assets%2Fimg%2Fghost.txt&to=uploads')).status()).toBe(404);
    expect((await put(request, 'path=assets%2Fimg%2Fnotes.txt&to=nowhere')).status()).toBe(404);
    expect((await request.put(`${API}/1?path=assets%2Fimg%2Fnotes.txt&to=uploads`)).status()).toBe(403);
    expect(await listed(request, 'assets/img')).toContain('notes.txt');
  });
  test('MS-06b a video takes its paired sidecars along; an unpaired WebVTT stays', async ({ request }) => {
    expect((await put(request, 'path=video%2Fclip.mp4&to=uploads')).status()).toBe(200);
    expect(await listed(request, 'video')).toEqual(['transcript.vtt']);
    expect((await listed(request, 'uploads')).sort()).toEqual(['clip.en.captions.vtt', 'clip.mp4', 'clip.nl.vtt']);
  });
});

test('HTML-68,91a KEY-23a Move to… by keyboard: the field, the folder radios, the named button, focus and the announcement', async ({ page }) => {
  await openDirectory(page, 'assets/img');
  const row = await focusRow(page, 'notes.txt');
  await expect(control(row, 'Move to… notes.txt')).toHaveAttribute('aria-haspopup', 'dialog');
  await page.keyboard.press(chord('moveItem'));
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('heading', { name: 'Move notes.txt to…' })).toBeVisible();
  await expect(destination(page)).toBeFocused();
  const submit = dialog(page).getByRole('button', { name: /^Move/ });
  await expect(submit).toBeDisabled(); // no folder yet
  await expect(dialog(page).getByRole('radio', { name: 'assets/img', exact: true })).toBeDisabled(); // where it already is
  await axeCheck(page, 'move dialog');
  // pick from the tree: Tab into the radio group, arrow down to uploads
  await page.keyboard.press('Tab');
  await expect(dialog(page).getByRole('radio', { name: './', exact: true })).toBeFocused();
  const uploads = dialog(page).getByRole('radio', { name: 'uploads', exact: true });
  for (let i = 0; i < 12 && !(await uploads.isChecked()); i++) await page.keyboard.press('ArrowDown');
  await expect(uploads).toBeChecked();
  await expect(destination(page)).toHaveValue('uploads'); // the radio writes into the field
  await expect(submit).toHaveAccessibleName('Move notes.txt to uploads');
  const req = page.waitForRequest((r) => r.method() === 'PUT' && /path=assets%2Fimg%2Fnotes\.txt&to=uploads/.test(r.url()));
  await page.keyboard.press('Enter');
  await req;
  await expect(dialog(page)).toHaveCount(0);
  await expect(rowNamed(page, 'notes.txt')).toHaveCount(0);
  await expect(page.getByRole('status').getByText('Moved notes.txt to uploads.')).toBeVisible();
  await expect(rowNamed(page, 'schildpad.jpg')).toBeFocused(); // KEY-B3a: the row that took its place (the next in name order)
});

test('HTML-91a typing a path: completion past the loaded tree, an unknown folder keeps the dialog, self-nesting is refused', async ({ page }) => {
  await openDirectory(page, 'assets');
  const row = await focusRow(page, 'img');
  await control(row, 'Move to… img').click();
  await expect(destination(page)).toBeFocused();
  await expect(dialog(page).getByRole('radio', { name: 'assets/img/redwoods', exact: true })).toBeDisabled(); // inside the folder being moved
  await destination(page).fill('assets/img/redwoods');
  await expect(destination(page)).toHaveAccessibleName(/Cannot move img into itself/);
  await expect(destination(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page).getByRole('button', { name: /^Move/ })).toBeDisabled();
  await destination(page).fill('nowhere/at/all');
  await destination(page).press('Enter');
  await expect(destination(page)).toHaveAccessibleName(/There is no folder nowhere\/at\/all in filesystem\./);
  await expect(dialog(page)).toBeVisible();
  await expect(destination(page)).toBeFocused();
  await destination(page).fill('/uploads/');
  const req = page.waitForRequest((r) => r.method() === 'PUT' && /path=assets%2Fimg&to=uploads/.test(r.url()));
  await destination(page).press('Enter');
  await req;
  await expect(page.locator('tr[data-kind="folder"]')).toHaveCount(1); // docs is left
});

test('HTML-91a Copy to… leaves the row, and focus returns to the control that opened the dialog', async ({ page, request }) => {
  await openDirectory(page, 'assets/img');
  const row = await focusRow(page, 'schildpad.jpg');
  await page.keyboard.press(chord('copyItem'));
  await expect(dialog(page).getByRole('heading', { name: 'Copy schildpad.jpg to…' })).toBeVisible();
  await destination(page).fill('uploads');
  await dialog(page).getByRole('button', { name: 'Copy schildpad.jpg to uploads' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('status').getByText('Copied schildpad.jpg to uploads.')).toBeVisible();
  await expect(rowNamed(page, 'schildpad.jpg')).toHaveCount(1);
  await expect(row).toBeFocused();
  expect(await listed(request, 'uploads')).toEqual(['schildpad.jpg']);
});

test('HTML-91a a name the folder holds is an alert, and the item stays', async ({ page, request }) => {
  await put(request, 'path=assets%2Fimg%2Fschildpad.jpg&to=uploads&copy=true');
  await openDirectory(page, 'assets/img');
  const row = await focusRow(page, 'schildpad.jpg');
  await control(row, 'Move to… schildpad.jpg').click();
  await destination(page).fill('uploads');
  await dialog(page).getByRole('button', { name: 'Move schildpad.jpg to uploads' }).click();
  await expect(page.getByRole('alert')).toContainText('Could not move schildpad.jpg: There is already an item named schildpad.jpg in uploads');
  await expect(dialog(page)).toHaveCount(0);
  await expect(rowNamed(page, 'schildpad.jpg')).toHaveCount(1);
});

test('HTML-90b bulk Move moves every chosen item into the picked folder', async ({ page, request }) => {
  await openDirectory(page, 'assets/img');
  await focusRow(page, 'schildpad.jpg');
  await chooseModeRadio(page, 'multiple').check();
  await page.getByRole('checkbox', { name: 'Choose notes.txt' }).check();
  await page.getByRole('checkbox', { name: 'Choose archive.zip' }).check();
  await page.getByRole('button', { name: 'Move 2 items to…' }).click();
  await expect(dialog(page).getByRole('heading', { name: 'Move 2 items to…' })).toBeVisible();
  await dialog(page).getByRole('radio', { name: 'uploads', exact: true }).check();
  await dialog(page).getByRole('button', { name: 'Move 2 items to uploads' }).click();
  await expect(rowNamed(page, 'notes.txt')).toHaveCount(0);
  await expect(rowNamed(page, 'archive.zip')).toHaveCount(0);
  await expect(rows(page)).toHaveCount(9);
  await expect(page.getByRole('status').getByText('Moved 2 items to uploads.')).toBeVisible();
  expect((await listed(request, 'uploads')).sort()).toEqual(['archive.zip', 'notes.txt']);
});

test('MS-06b moving a video from its row takes the captions along and says so', async ({ page, request }) => {
  await openDirectory(page, 'video');
  const row = await focusRow(page, 'clip.mp4');
  await control(row, 'Move to… clip.mp4').click();
  await destination(page).fill('uploads');
  await dialog(page).getByRole('button', { name: 'Move clip.mp4 to uploads' }).click();
  await expect(page.getByRole('status').getByText('Moved clip.mp4 to uploads. Its captions went along.')).toBeVisible();
  await expect(rows(page)).toHaveCount(1); // transcript.vtt pairs with nothing and stays
  await expect(rowNamed(page, 'transcript.vtt')).toBeVisible();
  expect((await listed(request, 'uploads')).sort()).toEqual(['clip.en.captions.vtt', 'clip.mp4', 'clip.nl.vtt']);
});

test('CON-04 a source without move offers no Move to…, Copy to… or bulk move', async ({ page }) => {
  await page.goto('/?source=1&path=assets%2Fimg');
  await dismissNotification(page);
  const row = await focusRow(page, 'notes.txt');
  await expect(control(row, 'Move to… notes.txt')).toHaveCount(0);
  await expect(control(row, 'Copy to… notes.txt')).toHaveCount(0);
  await page.keyboard.press(chord('moveItem'));
  await expect(dialog(page)).toHaveCount(0);
});
