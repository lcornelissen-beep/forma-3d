import { expect, test } from '@playwright/test';

test('units: modelling in mm, architecture in cm', async ({ page }) => {
  test.setTimeout(90_000);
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
  const unitChip = page.getByRole('button', { name: 'mm', exact: true });
  await expect(unitChip).toBeVisible();

  // a typed size without unit is millimeters
  await page.getByRole('button', { name: 'Oben' }).click();
  await page.waitForTimeout(600);
  await page.keyboard.press('r');
  await page.mouse.move(cx - 150, cy - 100);
  await page.mouse.click(cx - 150, cy - 100);
  await page.mouse.move(cx - 100, cy - 50);
  await page.keyboard.type('400;300');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('400 mm × 300 mm');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // architecture shows centimeters
  await page.getByTestId('ws-arch').click();
  await expect(page.getByRole('button', { name: 'cm', exact: true })).toBeVisible();
  await expect(history).toContainText('40,0 cm × 30,0 cm');
  await page.getByTestId('ws-model').click();
  await expect(history).toContainText('400 mm × 300 mm');
});
