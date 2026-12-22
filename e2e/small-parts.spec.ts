import { expect, test } from '@playwright/test';

// Leonard's case: in mm, a plate drawn with the mouse must be part-sized, so an M8 hole is clearly visible
test('small parts in mm: plate by mouse, height from the pop-up, M8 hole in proportion', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
  });
  await page.reload();
  const box = (await page.getByTestId('viewport-canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const history = page.getByTestId('history');
  const quick = page.getByTestId('quick-panel');

  // two clicks about 300 × 200 px apart make a plate of a few centimeters, not meters
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(900);
  await page.keyboard.press('r');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx + 150, cy + 100);
  await page.mouse.click(cx + 150, cy + 100);
  await expect(history).toContainText('Rechteck 1');
  const rect = await page.evaluate(() => (window as any).__forma.features()[0] as { w: number; h: number });
  expect(rect.w).toBeGreaterThan(0.03);
  expect(rect.w).toBeLessThan(0.3);
  // the height suggestions fit the plate (mm), not a house
  await expect(quick).toContainText('mm');
  await expect(quick).not.toContainText('1000 mm');
  await page.keyboard.type('10');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('10 mm');

  // hole in the middle of the plate: M8 through
  await page.keyboard.press('Escape');
  await page.keyboard.press('h');
  await page.mouse.move(cx, cy);
  await page.mouse.click(cx, cy);
  await expect(history).toContainText('Bohrung 1');
  await page.getByTestId('hole-size-M8').click();
  await page.getByTestId('quick-done').click();
  await expect(page.getByTestId('kernel-pending')).toHaveCount(0, { timeout: 60_000 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: 'test-results/small-part-hole.png' });

  // dimensions of the selected plate stay readable and close to the part
  await page.keyboard.press('v');
  await history.getByText('Rechteck 1').click();
  await expect(page.getByTestId('dim-rect-w')).toBeVisible();
  await page.screenshot({ path: 'test-results/small-part-dims.png' });
});
