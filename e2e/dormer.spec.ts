import { expect, test } from '@playwright/test';

// a house as in a plan: 10 × 8 m, 36.5 cm walls, Kniestock height, gable roof 42°
const house = {
  format: 'forma',
  version: 1,
  name: 'Haus',
  units: 'm',
  features: [
    { id: 'w', type: 'wall', name: 'Außenwand', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 0, y: 8 }], closed: true, thickness: 0.365, height: 3.6, justify: 'center' },
    { id: 'r', type: 'roof', name: 'Satteldach', target: 'w', kind: 'gable', pitch: 42, overhang: 0.5, thickness: 0.25, ridge: 'x', material: 'roofTiles' },
  ],
};

test('dormers: set one on the roof, change its type and size like in the plan', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate((d) => {
    localStorage.clear();
    localStorage.setItem('forma.pin', '1');
    localStorage.setItem('forma.level', 'pro');
    localStorage.setItem('forma.lang', 'de');
    localStorage.setItem('forma.tutorialDone', '1');
    localStorage.setItem('forma.unit.model', 'm');
    localStorage.setItem('forma.unit.arch', 'm');
    localStorage.setItem('forma.autosave.v1', JSON.stringify(d));
  }, house);
  await page.reload();
  const history = page.getByTestId('history');
  await history.getByText('Satteldach').click();
  await page.getByTestId('add-dormer').click();
  await expect(history).toContainText('Gaube 1');
  await expect(history.locator('.has-error')).toHaveCount(0);
  // Satteldachgaube, 2.20 m wide, on the back
  await page.getByTestId('dormer-gable').click();
  await page.getByTestId('dormer-side-back').click();
  await page.getByTestId('dormer-width').fill('2,2');
  await page.getByTestId('dormer-width').press('Enter');
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().find((f: any) => f.type === 'dormer'))).toMatchObject({ kind: 'gable', side: 'back', width: 2.2, pitch: 40 });
  await expect(history.locator('.has-error')).toHaveCount(0);
  // a second one goes on the free front face; the command palette knows "Gaube"
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('Schleppgaube');
  await page.keyboard.press('Enter');
  await expect(history).toContainText('Gaube 2');
  // with nothing selected and one pitched roof the dormer still finds its roof
  await expect.poll(() => page.evaluate(() => (window as any).__forma.features().filter((f: any) => f.type === 'dormer').map((f: any) => f.side))).toEqual(['back', 'front']);
  // too high for the roof: the history says why
  await page.getByTestId('dormer-height').fill('9');
  await page.getByTestId('dormer-height').press('Enter');
  await expect(history.locator('.has-error')).toHaveCount(1);
  await page.keyboard.press('Control+z');
  await expect(history.locator('.has-error')).toHaveCount(0);
  await page.getByRole('button', { name: 'Iso' }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'test-results/dormer.png' });
});
