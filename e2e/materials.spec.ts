import { expect, test } from '@playwright/test';

test('materials, glass windows, sun position and image export', async ({ page }) => {
  test.setTimeout(120_000);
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

  // Room with a window and a door
  await page.keyboard.press('w');
  await click(cx - 250, cy - 150);
  await page.mouse.move(cx - 150, cy - 150);
  await type('6');
  await page.mouse.move(cx + 245, cy);
  await type('4');
  await page.mouse.move(cx, cy + 180);
  await type('6');
  await click(cx - 250, cy - 150);
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await click(cx + 245, cy);
  await page.keyboard.press('d');
  await click(cx - 100, cy + 180);
  await expect(history).toContainText('Tür 1');

  // Brick walls, oak floor slab
  await page.keyboard.press('v');
  await history.getByText('Wand 1').click();
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-brick').click();
  await expect(page.getByTestId('material-brick')).toHaveAttribute('aria-checked', 'true');
  await page.getByTestId('wall-add-floor').click();
  // the window belongs to the wall; the new slab has its own
  await page.getByTestId('material-open').click();
  await page.getByTestId('material-oak').click();
  await page.getByTestId('material-close').click();
  await expect(history.locator('.has-error')).toHaveCount(0);

  // Afternoon sun
  await page.getByTestId('sun-toggle').click();
  await page.getByTestId('sun-enable').check();
  await page.getByTestId('sun-hour').fill('16');
  await expect(page.getByTestId('sun-panel')).toContainText('16:00');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.getByTestId('zoom-fit').click();
  await page.waitForTimeout(300);
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/95-materials.png' });

  // PNG export at 2× resolution
  const dl = page.waitForEvent('download');
  await page.getByTestId('export-image').click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('Unbenannt.png');
});
