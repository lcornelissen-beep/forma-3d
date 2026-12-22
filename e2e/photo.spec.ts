import { expect, test } from '@playwright/test';

test('photorealistic view: path traced passes accumulate, save image, back to editing', async ({ page }) => {
  // path tracing runs on the CPU in headless Chrome; with parallel workers it needs more time
  test.setTimeout(480_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
  });
  await page.reload();
  const canvas = page.getByTestId('viewport-canvas');
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const click = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    await page.mouse.click(x, y);
  };
  const type = async (v: string) => {
    await page.keyboard.type(v);
    await page.keyboard.press('Enter');
  };
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);

  // small house: room, door, two windows, gable roof
  await page.keyboard.press('w');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 150, cy - 150);
  await type('6');
  await page.mouse.move(cx + 245, cy);
  await type('4');
  await page.mouse.move(cx, cy + 180);
  await type('6');
  await click(cx - 250, cy - 150);
  await expect(history).toContainText('Wand 1');
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await click(cx + 245, cy);
  await click(cx - 60, cy + 180);
  await expect(history).toContainText('Fenster 2');
  await page.keyboard.press('d');
  await click(cx + 120, cy + 180);
  await expect(history).toContainText('Tür 1');
  await page.keyboard.press('v');
  await history.getByText('Wand 1').click();
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-plaster').click();
  await page.getByTestId('material-close').click();
  await page.getByTestId('wall-add-roof').click();
  await expect(history).toContainText('Dach 1');
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-brick').click();
  await page.getByTestId('material-close').click();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(600);
  await page.getByTestId('sun-toggle').click();
  await page.getByTestId('sun-enable').check();
  await page.getByTestId('sun-hour').fill('10');
  await page.getByTestId('sun-toggle').click();

  // photorealistic view
  await page.getByTestId('photo-toggle').click();
  await expect(page.getByTestId('photo-bar')).toBeVisible();
  await expect(page.getByTestId('history')).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-photo', '');
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-photo-samples')), { timeout: 300_000 }) // software GL in headless Chrome: the auto floor slab + ceiling make each pass slower
    .toBeGreaterThanOrEqual(24);
  await expect(page.getByTestId('photo-bar')).toContainText('Durchgänge');
  await page.screenshot({ path: 'test-results/98-photo.png' });
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('photo-save').click()]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);

  // Esc returns to editing with all panels
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('photo-bar')).toHaveCount(0);
  await expect(page.getByTestId('history')).toBeVisible();
  await expect(canvas).not.toHaveAttribute('data-photo', '');
});

test('photo view: light presets, own HDR panorama and denoise switch', async ({ page }) => {
  test.setTimeout(480_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem(
      'forma.autosave.v1',
      JSON.stringify({ format: 'forma', version: 1, name: 'Block', units: 'm', features: [{ id: 'r', type: 'rect', name: 'R', x: 0, y: 0, w: 1, h: 1 }, { id: 'p', type: 'pushpull', name: 'P', target: 'r', distance: 1 }] }),
    );
  });
  await page.reload();
  const canvas = page.getByTestId('viewport-canvas');
  await expect(page.getByTestId('history')).toContainText('P');
  await page.getByTestId('photo-toggle').click();
  await expect(page.getByTestId('photo-bar')).toBeVisible();
  await expect(page.getByTestId('photo-denoise')).toBeChecked();
  await expect.poll(async () => Number(await canvas.getAttribute('data-photo-samples')), { timeout: 300_000 }).toBeGreaterThanOrEqual(2);

  // other light: studio preset restarts the passes
  await page.getByTestId('photo-env-studio').click();
  await expect(canvas).toHaveAttribute('data-photo-env', 'studio');
  await expect(page.getByTestId('photo-env-studio')).toHaveClass(/on/);
  await expect.poll(async () => Number(await canvas.getAttribute('data-photo-samples')), { timeout: 300_000 }).toBeGreaterThanOrEqual(2);
  // own HDR panorama (tiny flat Radiance file: warm top, blue bottom)
  const w = 16;
  const h = 8;
  const head = Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`, 'latin1');
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px.set(y < h / 2 ? [200, 170, 120, 129] : [90, 120, 200, 128], (y * w + x) * 4);
  await page.getByTestId('photo-hdr-file').setInputFiles({ name: 'test.hdr', mimeType: 'application/octet-stream', buffer: Buffer.concat([head, px]) });
  await expect(page.getByTestId('photo-env-custom')).toHaveClass(/on/, { timeout: 60_000 });
  await expect(canvas).toHaveAttribute('data-photo-env', 'custom');
  await page.getByTestId('photo-denoise').uncheck();
  await expect.poll(async () => Number(await canvas.getAttribute('data-photo-samples')), { timeout: 300_000 }).toBeGreaterThanOrEqual(2);
  await page.screenshot({ path: 'test-results/98-photo-hdr.png' });

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('photo-bar')).toHaveCount(0);
});
